// Panggung Jokes Receh 3D — Real-Time Web Audio API Mic Lip-Sync + Single-Transceiver WebRTC Voice Mesh (v8.8)
// Game-style open-mic voice chat across Desktop Host, OBS/TikTok LIVE Studio, Mobile /host, and Invited Guest Judges (/juri):
// - STRICT MIX-MINUS: Own mic NEVER plays back on own speakers (dead-end AnalyserNode only).
// - STRICT SINGLE TRANSCEIVER (mid: "0", sendrecv):
//   * Offerer (myId > remoteId) creates the ONE audio transceiver and sends the initial offer.
//   * Answerer (myId < remoteId) NEVER adds a local transceiver before setRemoteDescription(offer), preventing
//     Chromium "The order of m-lines doesn't match" errors 100%!
// - INSTANT ZERO-RENEGOTIATION MIC TOGGLE: replaceTrack() on the pre-negotiated sendrecv transceiver streams immediately!

const RTC_CONFIG = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" }
  ],
  bundlePolicy: "max-bundle"
};

export class LiveMicVoiceEngine {
  constructor({
    myPeerId = () => null,
    sendSignal = () => {},
    shouldPlayRemoteAudio = () => true,
    receiveOnly = false,
    antiEchoDuck = false,
    onLocalMouth = () => {},
    onStatusChange = () => {},
    onPeersChange = () => {}
  } = {}) {
    this.getMyPeerId = myPeerId;
    this.sendSignal = sendSignal;
    this.shouldPlayRemoteAudio = shouldPlayRemoteAudio;
    this.receiveOnly = Boolean(receiveOnly);
    this.antiEchoDuck = Boolean(antiEchoDuck);
    this.onLocalMouth = onLocalMouth;
    this.onStatusChange = onStatusChange;
    this.onPeersChange = onPeersChange;
    this._remoteDuckUntil = 0;
    this._remoteGainFactor = 1.0;

    this.audioCtx = null;
    this.localStream = null;
    this.localAnalyser = null;
    this.localFreqData = null;
    this.localTimeData = null;
    this.localMuted = true;
    this.micActive = false;
    this.sensitivity = 1.4;
    this.noiseGate = 0.032;
    this.smoothedAmp = 0;
    this.lastSentMs = 0;
    this.lastSentAmp = -1;
    this.rafId = null;

    // Simulated test speech mode (for testing lip-sync on PCs without a physical mic)
    this.testTalkUntil = 0;

    // peerId -> { pc, audioEl, remoteStreamId, analyser, freqData, makingOffer, offeredOnce, sigQueue, pendingIce: [], retryTimer }
    this.peers = new Map();
    this.spectrumScratch = new Float32Array(28);

    if (typeof window !== "undefined") {
      window.__RTC_VOICE__ = this;
    }
  }

  ensureAudioContext() {
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AC();
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  // Call on ANY user click/tap so remote WebRTC <audio> elements are never stuck paused by browser autoplay rules!
  resumeAllRemoteAudio() {
    try { this.ensureAudioContext(); } catch (_) {}
    const play = this.shouldPlayRemoteAudio();
    for (const [peerId, entry] of this.peers.entries()) {
      if (!entry.audioEl) continue;
      const allow = play && !entry.isObsPeer && peerId !== this.getMyPeerId();
      entry.audioEl.muted = !allow;
      entry.audioEl.volume = allow ? this._remoteGainFactor : 0;
      if (allow && entry.audioEl.paused && entry.audioEl.srcObject) {
        entry.audioEl.play().catch(() => {});
      }
    }
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.4, Math.min(3.5, Number(val) || 1.4));
  }

  getConnectedPeerCount() {
    let n = 0;
    for (const entry of this.peers.values()) {
      const st = entry.pc?.connectionState;
      const ice = entry.pc?.iceConnectionState;
      if (st === "connected" || ice === "connected" || ice === "completed") n++;
    }
    return n;
  }

  getPeerStates() {
    const out = {};
    for (const [id, entry] of this.peers.entries()) {
      out[id] = {
        connectionState: entry.pc?.connectionState || "unknown",
        iceConnectionState: entry.pc?.iceConnectionState || "unknown",
        signalingState: entry.pc?.signalingState || "unknown",
        hasRemoteAudio: Boolean(entry.audioEl?.srcObject),
        remoteMuted: Boolean(entry.audioEl?.muted),
        remotePaused: Boolean(entry.audioEl?.paused),
        sendingTrack: Boolean(entry.pc?.getSenders?.().some((s) => s.track?.kind === "audio" && s.track.readyState === "live")),
        transceiverDirections: (entry.pc?.getTransceivers?.() || []).map(
          (t) => `${t.mid ?? "-"}:${t.direction}/${t.currentDirection || "none"}:${t.sender?.track ? "S" : "-"}:${t.receiver?.track ? "R" : "-"}`
        )
      };
    }
    return out;
  }

  // Strict Mix-Minus self-audit: verifies local mic stream is NEVER attached to any local <audio> element!
  getSelfMixMinusAudit() {
    const myId = this.getMyPeerId();
    const localId = this.localStream?.id || null;
    let leaked = false;
    for (const [peerId, entry] of this.peers.entries()) {
      if (peerId === myId) leaked = true;
      if (localId && entry.audioEl?.srcObject?.id === localId) leaked = true;
    }
    return {
      ok: !leaked,
      leaked,
      localMicActive: this.micActive,
      localMuted: this.localMuted,
      selfPeerPresent: this.peers.has(myId)
    };
  }

  _emitStatus(error = null) {
    this.onStatusChange({
      micActive: this.micActive,
      muted: this.localMuted,
      connectedPeers: this.getConnectedPeerCount(),
      totalPeers: this.peers.size,
      error
    });
  }

  async startMic() {
    this.resumeAllRemoteAudio();
    if (this.receiveOnly) {
      return { ok: false, error: "OBS mode bersifat receive-only (tanpa mic)." };
    }
    if (this.localStream && this.micActive) {
      this.setMuted(false);
      await this._bindLocalTrackToAllPeers();
      return { ok: true };
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const errMsg = "Browser memblokir akses mikrofon di koneksi HTTP (Not Secure). Buka link HTTPS hosting agar Mic aktif!";
      this._emitStatus(errMsg);
      return { ok: false, error: errMsg, insecureContext: !window.isSecureContext };
    }
    try {
      // Force full hardware AEC + Noise Suppression + AGC on mobile & desktop browsers!
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          googEchoCancellation: true,
          googAutoGainControl: true,
          googNoiseSuppression: true,
          googHighpassFilter: true,
          channelCount: 1
        },
        video: false
      });
      this.localStream = stream;
      this.micActive = true;
      this.localMuted = false;

      // STRICT MIX-MINUS RULE: Connect local mic ONLY to dead-end AnalyserNode (NEVER to ctx.destination or any local <audio>!)
      try {
        const ctx = this.ensureAudioContext();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.58;
        src.connect(analyser);
        // Zero-gain guard: explicitly NOT connected to ctx.destination!
        this.localAnalyser = analyser;
        this.localFreqData = new Uint8Array(analyser.frequencyBinCount);
        this.localTimeData = new Uint8Array(analyser.fftSize);
      } catch (e) {
        console.warn("[RTC] Local mic analyser init warning:", e?.message || e);
      }

      await this._bindLocalTrackToAllPeers();
      this._startAnalyserLoop();
      this._emitStatus(null);
      return { ok: true };
    } catch (err) {
      const msg = err?.name === "NotAllowedError"
        ? "Izin mikrofon ditolak browser. Klik ikon gembok di address bar lalu izinkan Microphone."
        : (err?.name === "NotFoundError"
          ? "Mikrofon tidak terdeteksi di perangkat ini."
          : `Gagal akses mic: ${err?.message || err}`);
      this._emitStatus(msg);
      return { ok: false, error: msg };
    }
  }

  setMuted(muted) {
    this.localMuted = Boolean(muted);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.localMuted;
      }
    }
    if (this.localMuted) {
      this.smoothedAmp = 0;
      this.onLocalMouth(0, false, true);
    }
    this._emitStatus(null);
  }

  async toggleMute() {
    this.resumeAllRemoteAudio();
    if (!this.micActive) {
      return await this.startMic();
    }
    this.setMuted(!this.localMuted);
    if (!this.localMuted) {
      await this._bindLocalTrackToAllPeers();
    }
    return { ok: true, muted: this.localMuted };
  }

  triggerTestSpeech(durationMs = 2600) {
    this.testTalkUntil = performance.now() + durationMs;
    this._startAnalyserLoop();
  }

  _startAnalyserLoop() {
    if (this.rafId) return;
    const step = () => {
      this.rafId = requestAnimationFrame(step);
      const now = performance.now();

      let rawAmp = 0;
      if (this.micActive && !this.localMuted && this.localAnalyser && this.localTimeData) {
        this.localAnalyser.getByteTimeDomainData(this.localTimeData);
        let sumSq = 0;
        for (let i = 0; i < this.localTimeData.length; i++) {
          const v = (this.localTimeData[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / this.localTimeData.length);
        const gated = Math.max(0, rms - this.noiseGate);
        rawAmp = Math.min(1, Math.pow(gated * 7.2 * this.sensitivity, 0.78));
      } else if (now < this.testTalkUntil) {
        const t = now / 1000;
        rawAmp = Math.min(1, Math.abs(Math.sin(t * 15.5)) * (0.52 + 0.48 * Math.sin(t * 6.3)) * 0.92);
      }

      const alpha = rawAmp > this.smoothedAmp ? 0.58 : 0.28;
      this.smoothedAmp += (rawAmp - this.smoothedAmp) * alpha;
      if (this.smoothedAmp < 0.015) this.smoothedAmp = 0;

      const speaking = this.smoothedAmp > 0.065;
      // Anti-Acoustic-Echo Ducking (Mobile /juri & /host): softly attenuate incoming peer audio ONLY while
      // local user is actively speaking so speaker-bleed from PC Host NEVER bounces back as an echo!
      if (this.antiEchoDuck) {
        if (this.micActive && !this.localMuted && speaking) {
          this._remoteDuckUntil = now + 340;
        }
        const targetGain = now < this._remoteDuckUntil ? 0.16 : 1.0;
        if (Math.abs(targetGain - this._remoteGainFactor) > 0.01) {
          this._remoteGainFactor += (targetGain - this._remoteGainFactor) * (targetGain < this._remoteGainFactor ? 0.45 : 0.14);
          const play = this.shouldPlayRemoteAudio();
          for (const [pid, entry] of this.peers.entries()) {
            if (!entry.audioEl || entry.isObsPeer || pid === this.getMyPeerId()) continue;
            entry.audioEl.volume = play ? Math.max(0, Math.min(1, this._remoteGainFactor)) : 0;
          }
        }
      }

      const shouldRelay = (now - this.lastSentMs >= 33) && (Math.abs(this.smoothedAmp - this.lastSentAmp) > 0.018 || (this.smoothedAmp === 0 && this.lastSentAmp > 0));
      if (shouldRelay) {
        this.lastSentMs = now;
        this.lastSentAmp = this.smoothedAmp;
      }
      this.onLocalMouth(this.smoothedAmp, speaking, shouldRelay);
    };
    this.rafId = requestAnimationFrame(step);
  }

  getCombinedSpectrumBars(barCount = 24) {
    const out = new Float32Array(barCount);

    if (this.micActive && !this.localMuted && this.localAnalyser && this.localFreqData) {
      this.localAnalyser.getByteFrequencyData(this.localFreqData);
      const maxBin = Math.min(44, this.localFreqData.length);
      for (let b = 0; b < barCount; b++) {
        const idx = 1 + Math.floor((b / barCount) * (maxBin - 1));
        const val = Math.min(1, (this.localFreqData[idx] / 255) * 1.15 * Math.min(1.8, this.sensitivity));
        if (val > out[b]) out[b] = val;
      }
    }

    for (const entry of this.peers.values()) {
      if (!entry.analyser || !entry.freqData) continue;
      entry.analyser.getByteFrequencyData(entry.freqData);
      const maxBin = Math.min(44, entry.freqData.length);
      for (let b = 0; b < barCount; b++) {
        const idx = 1 + Math.floor((b / barCount) * (maxBin - 1));
        const val = Math.min(1, (entry.freqData[idx] / 255) * 1.35);
        if (val > out[b]) out[b] = val;
      }
    }

    if (performance.now() < this.testTalkUntil) {
      const t = performance.now() / 1000;
      for (let b = 0; b < barCount; b++) {
        const v = Math.abs(Math.sin(t * 14 + b * 0.55)) * (0.35 + 0.55 * Math.sin((b / barCount) * Math.PI));
        if (v > out[b]) out[b] = v;
      }
    }

    return out;
  }

  // ============================================================================
  // STRICT SINGLE-TRANSCEIVER DETERMINISTIC MESH (Zero Glare & Zero M-Line Errors!)
  // Rule: Larger socket ID is ALWAYS the Offerer; smaller socket ID is ALWAYS the Answerer!
  // Answerer NEVER creates its own transceiver before receiving the Offerer's Offer.
  // ============================================================================
  _isOfferer(remotePeerId) {
    const mine = String(this.getMyPeerId() || "");
    return mine > String(remotePeerId || "");
  }

  _getLiveAudioTrack() {
    if (!this.localStream) return null;
    const t = this.localStream.getAudioTracks()[0] || null;
    if (t && t.readyState === "live") {
      t.enabled = !this.localMuted;
      return t;
    }
    return null;
  }

  _getOrCreatePeer(remotePeerId, meta = {}) {
    if (this.peers.has(remotePeerId)) {
      const existing = this.peers.get(remotePeerId);
      if (meta && typeof meta.isObs === "boolean") {
        existing.isObsPeer = meta.isObs;
        if (existing.isObsPeer && existing.audioEl) {
          existing.audioEl.muted = true;
          existing.audioEl.volume = 0;
        }
      }
      return existing;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry = {
      pc,
      audioEl: null,
      remoteStreamId: null,
      isObsPeer: Boolean(meta?.isObs),
      analyser: null,
      freqData: null,
      makingOffer: false,
      offeredOnce: false,
      retryTimer: null,
      sigQueue: Promise.resolve(),
      pendingIce: []
    };
    this.peers.set(remotePeerId, entry);

    pc.onicecandidate = (evt) => {
      if (evt.candidate) {
        const c = evt.candidate;
        this.sendSignal(remotePeerId, {
          type: "ice",
          candidate: {
            candidate: c.candidate,
            sdpMid: c.sdpMid,
            sdpMLineIndex: c.sdpMLineIndex,
            usernameFragment: c.usernameFragment
          }
        });
      }
    };

    pc.ontrack = (evt) => {
      if (evt.track?.kind !== "audio") return;
      const stream = evt.streams?.[0] || new MediaStream([evt.track]);
      this._attachRemoteStream(remotePeerId, entry, stream, evt.track);
    };

    const notifyConn = () => {
      if (pc.connectionState === "connected" || pc.iceConnectionState === "connected") {
        if (entry.retryTimer) { clearTimeout(entry.retryTimer); entry.retryTimer = null; }
        this._bindLocalTrackToEntry(entry).catch(() => {});
        this.syncRemotePlaybackMute();
      }
      this.onPeersChange(this.getConnectedPeerCount(), this.peers.size);
      this._emitStatus(null);
      if (pc.connectionState === "closed") {
        this.removePeer(remotePeerId);
      }
    };
    pc.onconnectionstatechange = notifyConn;
    pc.oniceconnectionstatechange = notifyConn;

    return entry;
  }

  // Strictly replaceTrack() on the ALREADY-NEGOTIATED transceiver — NEVER calls addTransceiver() on an answerer!
  async _bindLocalTrackToEntry(entry) {
    const pc = entry?.pc;
    if (!pc || pc.signalingState === "closed") return;
    const track = this._getLiveAudioTrack();
    if (!track) return;
    const tx = (pc.getTransceivers?.() || []).find(
      (t) => !t.stopped && (t.receiver?.track?.kind === "audio" || t.sender?.track?.kind === "audio")
    );
    if (!tx) return; // Answerer hasn't received Offer yet — handleSignal(offer) will bind right before createAnswer()!
    if (tx.direction !== "sendrecv") {
      try { tx.direction = "sendrecv"; } catch (_) {}
    }
    if (tx.sender.track !== track) {
      try {
        await tx.sender.replaceTrack(track);
      } catch (err) {
        console.warn("[RTC] replaceTrack warning:", err?.message || err);
      }
    }
  }

  async _bindLocalTrackToAllPeers() {
    for (const entry of this.peers.values()) {
      await this._bindLocalTrackToEntry(entry);
    }
  }

  async _sendInitialOffer(remotePeerId, entry) {
    const pc = entry?.pc;
    if (!pc || pc.signalingState === "closed" || entry.makingOffer) return;
    if (pc.signalingState !== "stable") return;
    try {
      entry.makingOffer = true;
      entry.offeredOnce = true;

      // Offerer creates EXACTLY ONE audio transceiver (mid: "0"); OBS is strictly recvonly!
      let tx = (pc.getTransceivers?.() || []).find((t) => !t.stopped);
      if (!tx) {
        const track = this.receiveOnly ? null : this._getLiveAudioTrack();
        const init = { direction: this.receiveOnly ? "recvonly" : "sendrecv" };
        if (track && this.localStream) init.streams = [this.localStream];
        tx = pc.addTransceiver("audio", init);
        if (track) await tx.sender.replaceTrack(track);
      } else if (!this.receiveOnly) {
        await this._bindLocalTrackToEntry(entry);
      }

      const offer = await pc.createOffer();
      if (pc.signalingState !== "stable") return;
      await pc.setLocalDescription(offer);
      const ld = pc.localDescription;
      this.sendSignal(remotePeerId, { type: "sdp", description: { type: ld.type, sdp: ld.sdp } });
    } catch (err) {
      console.warn("[RTC] offer error:", err?.message || err);
    } finally {
      entry.makingOffer = false;
    }
  }

  _attachRemoteStream(remotePeerId, entry, stream, track = null) {
    // STRICT MIX-MINUS GUARD: Never play back our own peer ID, local stream, local mic track, or OBS peer!
    const myId = this.getMyPeerId();
    const localTrackIds = new Set((this.localStream?.getAudioTracks?.() || []).map((t) => t.id));
    const hasLocalTrack = Boolean(
      (track && localTrackIds.has(track.id)) ||
      (stream?.getAudioTracks?.() || []).some((t) => localTrackIds.has(t.id))
    );
    if (!stream || !remotePeerId || remotePeerId === myId || (this.localStream && stream.id === this.localStream.id) || hasLocalTrack) {
      if (entry.audioEl) {
        entry.audioEl.muted = true;
        entry.audioEl.volume = 0;
      }
      return;
    }

    if (entry.isObsPeer) {
      if (entry.audioEl) {
        entry.audioEl.muted = true;
        entry.audioEl.volume = 0;
      }
      return;
    }

    if (!entry.audioEl) {
      const audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.dataset.rtcPeer = String(remotePeerId);
      audioEl.style.display = "none";
      document.body.appendChild(audioEl);
      entry.audioEl = audioEl;
    }

    const needRebind = entry.remoteStreamId !== stream.id || entry.audioEl.srcObject !== stream;
    entry.remoteStreamId = stream.id;
    if (needRebind) {
      entry.audioEl.srcObject = stream;
    }
    const play = this.shouldPlayRemoteAudio() && !entry.isObsPeer && remotePeerId !== myId;
    entry.audioEl.volume = play ? this._remoteGainFactor : 0;
    entry.audioEl.muted = !play;
    if (play) {
      entry.audioEl.play().catch(() => {});
    }

    if (track) {
      track.onunmute = () => {
        if (!entry.audioEl) return;
        const allow = this.shouldPlayRemoteAudio() && !entry.isObsPeer && remotePeerId !== this.getMyPeerId();
        entry.audioEl.muted = !allow;
        entry.audioEl.volume = allow ? this._remoteGainFactor : 0;
        if (allow && entry.audioEl.paused) {
          entry.audioEl.play().catch(() => {});
        }
      };
    }

    if (needRebind) {
      try {
        const ctx = this.ensureAudioContext();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.62;
        src.connect(analyser);
        entry.analyser = analyser;
        entry.freqData = new Uint8Array(analyser.frequencyBinCount);
      } catch (_) {}
    }
  }

  syncRemotePlaybackMute() {
    const play = this.shouldPlayRemoteAudio();
    const myId = this.getMyPeerId();
    for (const [peerId, entry] of this.peers.entries()) {
      if (!entry.audioEl) continue;
      const allow = play && !entry.isObsPeer && peerId !== myId;
      entry.audioEl.muted = !allow;
      entry.audioEl.volume = allow ? this._remoteGainFactor : 0;
      if (allow && entry.audioEl.paused && entry.audioEl.srcObject) {
        entry.audioEl.play().catch(() => {});
      }
    }
  }

  async connectToPeer(remotePeerId, meta = {}) {
    if (!remotePeerId || remotePeerId === this.getMyPeerId()) return;
    const entry = this._getOrCreatePeer(remotePeerId, meta);
    const pc = entry.pc;

    // Already connected -> just make sure local track is bound (0ms replaceTrack, no renegotiation!)
    if (pc.connectionState === "connected" || pc.iceConnectionState === "connected") {
      await this._bindLocalTrackToEntry(entry);
      return;
    }

    if (this._isOfferer(remotePeerId)) {
      // Offerer sends initial offer ONCE (idempotent!)
      if (!entry.offeredOnce && !entry.makingOffer && pc.signalingState === "stable") {
        await this._sendInitialOffer(remotePeerId, entry);
      }
    } else {
      // Answerer NEVER sends an offer (eliminates 100% of glare & m-line order errors!).
      // Instead, ask the Offerer politely via a tiny "poke" signal if Offer hasn't arrived yet!
      this.sendSignal(remotePeerId, { type: "poke" });
      if (!entry.retryTimer) {
        entry.retryTimer = setTimeout(() => {
          entry.retryTimer = null;
          if (!this.peers.has(remotePeerId)) return;
          if (!pc.remoteDescription && pc.signalingState === "stable") {
            this.sendSignal(remotePeerId, { type: "poke" });
          }
        }, 2200);
      }
    }
  }

  handleSignal(fromPeerId, signal) {
    if (!fromPeerId || !signal || fromPeerId === this.getMyPeerId()) return Promise.resolve();
    const entry = this._getOrCreatePeer(fromPeerId);
    entry.sigQueue = entry.sigQueue
      .then(() => this._processSignalSerial(fromPeerId, entry, signal))
      .catch((err) => { console.warn("[RTC] sigQueue error:", err?.message || err); });
    return entry.sigQueue;
  }

  async _processSignalSerial(fromPeerId, entry, signal) {
    if (!this.peers.has(fromPeerId)) return;
    const pc = entry.pc;
    if (!pc || pc.signalingState === "closed") return;

    try {
      // Answerer poked us ("I'm ready, send your Offer if not yet connected!")
      if (signal.type === "poke") {
        if (!this._isOfferer(fromPeerId)) return;
        if (pc.connectionState === "connected" || pc.iceConnectionState === "connected") return;
        if (pc.signalingState === "stable" && !entry.makingOffer) {
          await this._sendInitialOffer(fromPeerId, entry);
        } else if (pc.signalingState === "have-local-offer" && pc.localDescription) {
          // Resend our existing local offer cleanly if answerer missed it while compiling shaders!
          const ld = pc.localDescription;
          this.sendSignal(fromPeerId, { type: "sdp", description: { type: ld.type, sdp: ld.sdp } });
        }
        return;
      }

      if (signal.type === "sdp" && signal.description) {
        const desc = signal.description;

        if (desc.type === "offer") {
          // Only Answerer processes Offers (prevents 100% of glare collisions!)
          if (this._isOfferer(fromPeerId)) return;
          if (pc.connectionState === "connected" && pc.remoteDescription?.sdp === desc.sdp) return;

          if (pc.signalingState === "have-local-offer") {
            await pc.setLocalDescription({ type: "rollback" });
          }
          await pc.setRemoteDescription(desc);

          // Bind our active local mic track onto the ONE offer-created transceiver (mid: "0") BEFORE creating answer!
          // If this peer is OBS (receiveOnly), keep direction strictly "recvonly"!
          const tx = (pc.getTransceivers?.() || []).find((t) => !t.stopped);
          if (tx) {
            if (this.receiveOnly) {
              try { tx.direction = "recvonly"; } catch (_) {}
            } else {
              if (tx.direction !== "sendrecv") {
                try { tx.direction = "sendrecv"; } catch (_) {}
              }
              const track = this._getLiveAudioTrack();
              if (track && tx.sender.track !== track) {
                try { await tx.sender.replaceTrack(track); } catch (_) {}
              }
            }
          }

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          const ld = pc.localDescription;
          this.sendSignal(fromPeerId, { type: "sdp", description: { type: ld.type, sdp: ld.sdp } });
        } else if (desc.type === "answer") {
          if (pc.signalingState !== "have-local-offer") return;
          await pc.setRemoteDescription(desc);
          await this._bindLocalTrackToEntry(entry);
        }

        while (entry.pendingIce.length > 0) {
          const cand = entry.pendingIce.shift();
          try { await pc.addIceCandidate(cand); } catch (_) {}
        }
      } else if (signal.type === "ice" && signal.candidate) {
        if (pc.remoteDescription && pc.remoteDescription.type) {
          try { await pc.addIceCandidate(signal.candidate); } catch (_) {}
        } else {
          entry.pendingIce.push(signal.candidate);
        }
      }
    } catch (err) {
      console.warn("[RTC] handleSignal error:", err?.message || err);
    }
  }

  removePeer(remotePeerId) {
    const entry = this.peers.get(remotePeerId);
    if (!entry) return;
    if (entry.retryTimer) {
      clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }
    try { entry.pc.close(); } catch (_) {}
    if (entry.audioEl) {
      try {
        entry.audioEl.pause();
        entry.audioEl.srcObject = null;
        entry.audioEl.remove();
      } catch (_) {}
    }
    this.peers.delete(remotePeerId);
    this.onPeersChange(this.getConnectedPeerCount(), this.peers.size);
    this._emitStatus(null);
  }

  stopAll() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const id of Array.from(this.peers.keys())) {
      this.removePeer(id);
    }
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) {
        try { t.stop(); } catch (_) {}
      }
      this.localStream = null;
    }
    this.micActive = false;
    this.localMuted = true;
    this._emitStatus(null);
  }
}
