// Comedy Club Audio Engine — Hardware-Looped PCM BGM (Zero setTimeout Glitch!),
// Phase-Accumulated Psychoacoustic Comedy SFX, Vacuum-Pause Ducking, Real-Time TTS Lip-Sync Analyser & Custom SFX Studio

export class ComedyAudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.dataArray = null;
    this.bgmGain = null;
    this.bgmSource = null;
    this.bgmBufferCache = new Map();
    this.customBufferCache = new Map();
    this.customAudio = {};
    this.audioLibrary = { items: [], assignments: {}, giftNameMap: {} };
    this.bgmScene = "stage"; // "menu" | "stage"
    this._activeBgmKey = "";
    this.onSfxTriggered = null; // Optional sync callback for Master Stage -> /juri & /host!

    this.muted = false;
    this.bgmEnabled = true;
    this.sfxEnabled = true;
    this.bgmVolume = 0.72;
    this.sfxVolume = 0.90;
    this.hostMicMode = false;
    this.vacuumDucked = false;
    this.isSpeaking = false;
    this.simulatedTalkStart = 0;

    this.currentAudioEl = null;
    this.currentMediaSrc = null;
    this.currentBufferSrc = null;
    this._speechCancelCb = null;
    this.ttsPrefetchCache = new Map(); // key -> Promise<{ arrayBuffer, contentType } | null>
    this.activeSfxNodes = new Set();
    this.sfxSeq = 0;
    this.previewSource = null;
    this.isShuttingDown = false;

    this.bindCleanShutdown();
  }

  bindCleanShutdown() {
    if (typeof window === "undefined") return;
    const stopAll = () => this.shutdown();
    window.addEventListener("pagehide", stopAll);
    window.addEventListener("beforeunload", stopAll);
  }

  shutdown() {
    this.isShuttingDown = true;
    this.muted = true;
    this.stopSpeech();
    this.stopAllSfx();
    this.stopPreview();
    this.stopBgm();
    if (this.ctx && this.ctx.state !== "closed") {
      try { this.ctx.close().catch(() => {}); } catch (_) {}
    }
    this.ctx = null;
  }

  ensureContext() {
    if (this.isShuttingDown) return null;
    if (!this.ctx || this.ctx.state === "closed") {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.65;
      this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.0001;
      this.bgmGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended" && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    this.ensureContext();
    this.syncBgm();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopBgm();
      this.stopAllSfx();
    } else {
      this.syncBgm();
    }
  }

  setHostMicMode(enabled) {
    this.hostMicMode = Boolean(enabled);
    this.updateBgmGain();
  }

  setVolumes({ bgmVolume, sfxVolume } = {}) {
    if (bgmVolume !== undefined) {
      this.bgmVolume = Math.max(0, Math.min(1, Number(bgmVolume)));
      this.updateBgmGain(0.15);
    }
    if (sfxVolume !== undefined) {
      this.sfxVolume = Math.max(0, Math.min(1.25, Number(sfxVolume)));
    }
  }

  setCustomAudio(map = {}) {
    this.customAudio = map || {};
    this.syncBgm();
  }

  setAudioLibrary(lib = null) {
    if (!lib || typeof lib !== "object") return;
    this.audioLibrary = {
      items: Array.isArray(lib.items) ? lib.items : [],
      assignments: lib.assignments && typeof lib.assignments === "object" ? lib.assignments : {},
      giftNameMap: lib.giftNameMap && typeof lib.giftNameMap === "object" ? lib.giftNameMap : {}
    };
    this.syncBgm();
  }

  findGiftNameSfxItemId(giftName = "") {
    const clean = String(giftName || "").trim().toLowerCase();
    if (!clean) return null;
    const map = this.audioLibrary?.giftNameMap || {};
    const exact = map[clean];
    if (exact?.itemId && this.getLibraryItemById(exact.itemId)) return exact.itemId;
    // Partial match fallback (e.g. rule "rose" matches "Rose x5" or "TikTok Rose")
    for (const [k, rule] of Object.entries(map)) {
      if (!k || !rule?.itemId) continue;
      if ((clean.includes(k) || k.includes(clean)) && this.getLibraryItemById(rule.itemId)) {
        return rule.itemId;
      }
    }
    return null;
  }

  setBgmScene(scene = "stage") {
    const next = scene === "menu" ? "menu" : "stage";
    if (this.bgmScene === next && this.bgmSource) return;
    this.bgmScene = next;
    this.syncBgm();
  }

  getAssignedLibraryItem(slotId) {
    const id = this.audioLibrary?.assignments?.[slotId];
    if (!id) return null;
    return (this.audioLibrary.items || []).find((x) => x.id === id) || null;
  }

  getLibraryItemById(itemId) {
    if (!itemId) return null;
    return (this.audioLibrary?.items || []).find((x) => x.id === itemId) || null;
  }

  // Smooth dramatic dip before punchline (NEVER hard-mutes or stops BGM!)
  setVacuumSilence(active) {
    this.vacuumDucked = Boolean(active);
    this.updateBgmGain(active ? 0.12 : 0.22);
  }

  updateBgmGain(rampSec = 0.25) {
    if (!this.ctx || !this.bgmGain) return;
    let target = this.bgmVolume * 0.24;
    if (this.muted || !this.bgmEnabled) target = 0.0001;
    else {
      if (this.isSpeaking) target *= 0.34;
      else if (this.vacuumDucked) target *= 0.55;
      if (this.hostMicMode) target *= 0.55;
    }
    try {
      this.bgmGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.bgmGain.gain.setTargetAtTime(Math.max(0.0001, target), this.ctx.currentTime, rampSec * 0.4);
    } catch (_) {}
  }

  // ============================================================================
  // HARDWARE-LOOPED PCM BGM GENERATOR (Warm Stand-Up Comedy Club Jazz-Funk Groove!)
  // Rendered ONCE into an AudioBuffer so OS audio thread loops seamlessly with ZERO jitter!
  // ============================================================================
  renderComedyClubBgmBuffer(ctx) {
    if (this.bgmBufferCache.has("club")) return this.bgmBufferCache.get("club");
    const sr = ctx.sampleRate || 44100;
    const bpm = 112;
    const beatSec = 60 / bpm;
    const bars = 4;
    const totalSec = bars * 4 * beatSec;
    const len = Math.floor(totalSec * sr);
    const buf = ctx.createBuffer(2, len, sr);
    const L = buf.getChannelData(0);
    const R = buf.getChannelData(1);

    // Walking jazz bass notes (Cmaj9 -> Am7 -> Dm9 -> G13)
    const bassFreqs = [
      130.81, 146.83, 164.81, 196.00,
      110.00, 130.81, 146.83, 164.81,
      146.83, 174.61, 196.00, 220.00,
      196.00, 164.81, 146.83, 123.47
    ];
    // Warm Rhodes chord voicings
    const chords = [
      [261.63, 329.63, 392.00, 493.88],
      [220.00, 261.63, 329.63, 392.00],
      [293.66, 349.23, 440.00, 523.25],
      [246.94, 329.63, 392.00, 440.00]
    ];

    let bassPhase = 0;
    const chordPhases = [0, 0, 0, 0];

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const beatF = t / beatSec;
      const beatIdx = Math.floor(beatF) % 16;
      const beatLocal = beatF - Math.floor(beatF);
      const barIdx = Math.floor(beatIdx / 4) % 4;
      const barLocal = (t - barIdx * 4 * beatSec) / (4 * beatSec);

      // Warm plucked upright bass (phase accumulated!)
      const bf = bassFreqs[beatIdx];
      bassPhase += (2 * Math.PI * bf) / sr;
      const bassEnv = Math.exp(-beatLocal * 4.2) * Math.min(1, beatLocal * 45);
      const bass = (Math.sin(bassPhase) * 0.72 + Math.sin(bassPhase * 2) * 0.22) * bassEnv * 0.34;

      // Soft Rhodes electric piano comping
      const ch = chords[barIdx];
      let rhodes = 0;
      const compEnv = Math.exp(-barLocal * 2.8) * Math.min(1, barLocal * 22);
      for (let k = 0; k < 4; k++) {
        chordPhases[k] += (2 * Math.PI * ch[k]) / sr;
        rhodes += Math.sin(chordPhases[k]) * 0.14;
      }
      rhodes *= compEnv * 0.42;

      // Crisp brushed hi-hat swing on off-beats
      const sub = (beatF * 2) % 1;
      const hatEnv = Math.exp(-sub * 28) * ((Math.floor(beatF * 2) % 2 === 1) ? 0.08 : 0.045);
      const noise = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const hat = noise * hatEnv;

      // Soft brushed snare rim on beats 2 & 4
      let brush = 0;
      if (beatIdx % 2 === 1 && beatLocal < 0.12) {
        brush = noise * Math.exp(-beatLocal * 36) * 0.09;
      }

      const mixL = Math.tanh((bass + rhodes * 1.06 + hat * 0.8 + brush * 1.1) * 0.95);
      const mixR = Math.tanh((bass + rhodes * 0.94 + hat * 1.2 + brush * 0.9) * 0.95);
      L[i] = mixL * 0.72;
      R[i] = mixR * 0.72;
    }

    this.bgmBufferCache.set("club", buf);
    return buf;
  }

  stopBgm() {
    this._activeBgmKey = "";
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch (_) {}
      try { this.bgmSource.disconnect(); } catch (_) {}
      this.bgmSource = null;
    }
  }

  async syncBgm() {
    if (this.muted || !this.bgmEnabled || this.isShuttingDown) {
      this.stopBgm();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    // Resolve Active BGM from v7.1 Audio Library (Main Menu BGM vs Live Stage BGM!)
    const libBgm = this.bgmScene === "menu"
      ? (this.getAssignedLibraryItem("bgm_menu") || this.getAssignedLibraryItem("bgm_club"))
      : this.getAssignedLibraryItem("bgm_club");
    const legacyBgm = this.customAudio?.bgm_club;
    const chosen = libBgm || (legacyBgm?.enabled && legacyBgm?.url ? legacyBgm : null);

    if (chosen?.url) {
      const bgmKey = `${chosen.id || "legacy"}|${chosen.url}|${chosen.startSec || 0}|${chosen.endSec || 0}`;
      if (this.bgmSource && this._activeBgmKey === bgmKey) {
        this.updateBgmGain();
        return;
      }
      try {
        const buf = await this.loadCustomBuffer(chosen.url);
        if (this.muted || !this.bgmEnabled || this.isShuttingDown) return;
        this.stopBgm();
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lStart = Math.max(0, Math.min(buf.duration - 0.15, Number(chosen.startSec || 0)));
        const lEnd = Math.min(buf.duration, Math.max(lStart + 0.2, Number(chosen.endSec || buf.duration)));
        src.loopStart = lStart;
        src.loopEnd = lEnd;
        src.connect(this.bgmGain);
        src.start(0, lStart);
        this.bgmSource = src;
        this._activeBgmKey = bgmKey;
        this.updateBgmGain();
        return;
      } catch (_) {}
    }

    if (this.bgmSource && this._activeBgmKey === "builtin_club") {
      this.updateBgmGain();
      return;
    }

    this.stopBgm();
    const buf = this.renderComedyClubBgmBuffer(ctx);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.bgmGain);
    src.start(0);
    this.bgmSource = src;
    this._activeBgmKey = "builtin_club";
    this.updateBgmGain();
  }

  async loadCustomBuffer(url) {
    if (this.customBufferCache.has(url)) return this.customBufferCache.get(url);
    const ctx = this.ensureContext();
    const res = await fetch(url);
    const arr = await res.arrayBuffer();
    const buf = await ctx.decodeAudioData(arr);
    this.customBufferCache.set(url, buf);
    return buf;
  }

  // ============================================================================
  // PHASE-ACCUMULATED PSYCHOACOUSTIC COMEDY SFX (Anti-Overlap Tracked!)
  // ============================================================================
  stopAllSfx() {
    for (const node of this.activeSfxNodes) {
      try { node.stop?.(); } catch (_) {}
      try { node.disconnect?.(); } catch (_) {}
    }
    this.activeSfxNodes.clear();
  }

  renderBuiltInSfxBuffer(ctx, slotId, { score = 8 } = {}) {
    const sr = ctx.sampleRate || 44100;
    const makeBuf = (sec) => ctx.createBuffer(2, Math.floor(sec * sr), sr);
    const pseudoNoise = (i) => {
      const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      return (x - Math.floor(x)) * 2 - 1;
    };

    if (slotId === "ba_dum_tss") {
      // Iconic Stand-Up Comedy Rimshot: Snare ("Ba") -> Tom ("Dum") -> Crisp Crash Cymbal ("Tss!")
      const buf = makeBuf(1.35);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph1 = 0, ph2 = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        let v = 0;
        // Hit 1: Snare pop at 0.00s
        if (t < 0.16) {
          const f = 220 * Math.exp(-t * 14) + 140;
          ph1 += (2 * Math.PI * f) / sr;
          v += (Math.sin(ph1) * 0.6 + pseudoNoise(i) * 0.55) * Math.exp(-t * 24) * 0.85;
        }
        // Hit 2: Floor tom thump at 0.17s
        if (t >= 0.17 && t < 0.42) {
          const dt = t - 0.17;
          const f = 145 * Math.exp(-dt * 11) + 74;
          ph2 += (2 * Math.PI * f) / sr;
          v += Math.sin(ph2) * Math.exp(-dt * 13) * 0.92;
        }
        // Hit 3: Shimmering crash cymbal "Tss!" at 0.36s
        if (t >= 0.36) {
          const dt = t - 0.36;
          const metallic = Math.sin(dt * 3400) * 0.25 + Math.sin(dt * 5170) * 0.2 + pseudoNoise(i) * 0.72;
          v += metallic * Math.exp(-dt * 3.4) * Math.min(1, dt * 120) * 0.52;
        }
        L[i] = Math.tanh(v) * 0.82;
        R[i] = Math.tanh(v * 0.96) * 0.82;
      }
      return buf;
    }

    if (slotId === "buzzer_red") {
      // Dramatic Game-Show Red Buzzer + 5-Layer Sub-Bass Drop (155Hz -> 26Hz, make-disney-animation!)
      const buf = makeBuf(1.15);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let phSub = 0, phSaw1 = 0, phSaw2 = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const fSub = 26 + 129 * Math.exp(-t * 6.5);
        phSub += (2 * Math.PI * fSub) / sr;
        phSaw1 += (2 * Math.PI * 118) / sr;
        phSaw2 += (2 * Math.PI * 125.5) / sr; // Detuned gritty game-show buzz!
        const saw1 = 2 * ((phSaw1 / (2 * Math.PI)) % 1) - 1;
        const saw2 = 2 * ((phSaw2 / (2 * Math.PI)) % 1) - 1;
        const env = Math.min(1, t * 90) * (t < 0.75 ? 1.0 : Math.exp(-(t - 0.75) * 9.0));
        const sub = Math.sin(phSub) * Math.exp(-t * 2.8) * 0.65;
        const buzz = (saw1 + saw2) * 0.28 * env;
        const sample = Math.tanh((sub + buzz) * 1.15) * 0.78;
        L[i] = sample;
        R[i] = sample;
      }
      return buf;
    }

    if (slotId === "buzzer_green" || slotId === "score_pop") {
      // Bright Marimba/Bell Pop — pitch scales musically with judge score (1..10)!
      const buf = makeBuf(0.65);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const baseHz = slotId === "buzzer_green" ? 659.25 : 380 + Math.max(1, Math.min(10, score)) * 52;
      let ph1 = 0, ph2 = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        ph1 += (2 * Math.PI * baseHz) / sr;
        ph2 += (2 * Math.PI * baseHz * 1.5) / sr;
        const env = Math.min(1, t * 140) * Math.exp(-t * 7.2);
        const chime = (Math.sin(ph1) * 0.65 + Math.sin(ph2) * 0.35) * env;
        L[i] = chime * 0.74;
        R[i] = chime * 0.74;
      }
      return buf;
    }

    if (slotId === "cricket_garing") {
      // Classic Dry Comedy Crickets ("Krik-krik-krik... Krik-krik-krik...")
      const buf = makeBuf(2.3);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const cycle = t % 1.05;
        const chirpWindow = cycle < 0.42 ? 1 : 0;
        const pulse = Math.pow(Math.max(0, Math.sin(cycle * Math.PI * 22)), 2) * chirpWindow;
        const freq = 4250 + Math.sin(t * 90) * 140;
        ph += (2 * Math.PI * freq) / sr;
        const sig = Math.sin(ph) * pulse * 0.38;
        L[i] = sig * 0.9;
        R[i] = sig * 1.1;
      }
      return buf;
    }

    if (slotId === "laugh_crowd" || slotId === "applause") {
      // Warm Comedy Club Audience Laughter / Applause Envelope
      const buf = makeBuf(2.2);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let phForm = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const env = Math.min(1, t * 5.0) * Math.exp(-Math.max(0, t - 0.6) * 1.55);
        const nL = pseudoNoise(i);
        const nR = pseudoNoise(i + 997);
        if (slotId === "applause") {
          const clapMod = 0.55 + 0.45 * Math.sin(t * 48) * Math.cos(t * 31);
          L[i] = nL * env * clapMod * 0.34;
          R[i] = nR * env * clapMod * 0.34;
        } else {
          // Layered joyful rhythmic ha-ha-ha crowd bursts!
          const haBurst = 0.45 + 0.55 * Math.pow(Math.max(0, Math.sin(t * Math.PI * 6.8)), 1.6);
          phForm += (2 * Math.PI * (340 + Math.sin(t * 20) * 85)) / sr;
          const vocal = (Math.sin(phForm) * 0.42 + nL * 0.58) * haBurst * env;
          L[i] = Math.tanh(vocal * 1.1) * 0.44;
          R[i] = Math.tanh((Math.sin(phForm * 1.03) * 0.42 + nR * 0.58) * haBurst * env * 1.1) * 0.44;
        }
      }
      return buf;
    }

    if (slotId === "tomato_splat") {
      // Aerodynamic Throw Whoosh -> Juicy Comedic Splat!
      const buf = makeBuf(0.95);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        let s = 0;
        if (t < 0.32) {
          const f = 680 - t * 1400;
          ph += (2 * Math.PI * Math.max(120, f)) / sr;
          s = (Math.sin(ph) * 0.35 + pseudoNoise(i) * 0.25) * Math.sin((t / 0.32) * Math.PI) * 0.55;
        } else {
          const dt = t - 0.32;
          const f = 190 * Math.exp(-dt * 12) + 48;
          ph += (2 * Math.PI * f) / sr;
          s = (Math.sin(ph) * 0.72 + pseudoNoise(i) * 0.65) * Math.exp(-dt * 11) * 0.92;
        }
        L[i] = Math.tanh(s) * 0.76;
        R[i] = Math.tanh(s * 0.95) * 0.76;
      }
      return buf;
    }

    if (slotId === "coin_ding") {
      // Crisp TikTok Coin Chime + Shimmer
      const buf = makeBuf(0.55);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph1 = 0, ph2 = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const f1 = t < 0.08 ? 1318.5 : 1760.0;
        ph1 += (2 * Math.PI * f1) / sr;
        ph2 += (2 * Math.PI * f1 * 2.0) / sr;
        const env = Math.min(1, t * 180) * Math.exp(-t * 8.5);
        const s = (Math.sin(ph1) * 0.65 + Math.sin(ph2) * 0.35) * env * 0.72;
        L[i] = s;
        R[i] = s;
      }
      return buf;
    }

    if (slotId === "lightning_boost") {
      // VIP 10+ Coin Electric Skip Zap + Upward Whoosh!
      const buf = makeBuf(0.85);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const u = t / 0.85;
        const f = 220 + Math.pow(u, 1.8) * 1400;
        ph += (2 * Math.PI * f) / sr;
        const env = Math.sin(u * Math.PI) * Math.exp(-Math.max(0, t - 0.35) * 3.5);
        const zap = (Math.sin(ph) * 0.55 + pseudoNoise(i) * 0.42) * env;
        L[i] = Math.tanh(zap) * 0.76;
        R[i] = Math.tanh(zap * 0.96) * 0.76;
      }
      return buf;
    }

    if (slotId === "sultan_overdrive" || slotId === "golden_siren") {
      // Epic 500++ SULTAN OVERDRIVE / Unanimous Golden Buzzer Royal Brass + Sub Boom + Sparkle Harp!
      const buf = makeBuf(2.4);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const chord = slotId === "golden_siren"
        ? [523.25, 659.25, 783.99, 1046.50, 1318.51]
        : [261.63, 392.00, 523.25, 659.25, 1046.50];
      const phs = chord.map(() => 0);
      let phSub = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const fSub = 42 + 88 * Math.exp(-t * 5.2);
        phSub += (2 * Math.PI * fSub) / sr;
        let mix = Math.sin(phSub) * Math.exp(-t * 2.1) * 0.55;
        for (let k = 0; k < chord.length; k++) {
          const st = k * 0.09;
          if (t < st) continue;
          const dt = t - st;
          phs[k] += (2 * Math.PI * chord[k]) / sr;
          const env = Math.min(1, dt * 45) * Math.exp(-dt * 1.15);
          mix += (Math.sin(phs[k]) * 0.55 + Math.sin(phs[k] * 2) * 0.28 + Math.sin(phs[k] * 3) * 0.12) * env * 0.28;
        }
        L[i] = Math.tanh(mix) * 0.84;
        R[i] = Math.tanh(mix * 0.98) * 0.84;
      }
      return buf;
    }

    if (slotId === "follow_alert") {
      // Bright Sparkly Social Follow Chime (3-note rising bell + shimmer!)
      const buf = makeBuf(1.1);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const notes = [659.25, 880.00, 1318.51];
      const ph = [0, 0, 0];
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        let mix = 0;
        for (let k = 0; k < notes.length; k++) {
          const st = k * 0.11;
          if (t < st) continue;
          const dt = t - st;
          ph[k] += (2 * Math.PI * notes[k]) / sr;
          const env = Math.min(1, dt * 80) * Math.exp(-dt * 4.2);
          mix += (Math.sin(ph[k]) * 0.65 + Math.sin(ph[k] * 2) * 0.25 + Math.sin(ph[k] * 3) * 0.1) * env * 0.42;
        }
        L[i] = Math.tanh(mix) * 0.82;
        R[i] = Math.tanh(mix * 0.96) * 0.82;
      }
      return buf;
    }

    if (slotId === "drum_roll") {
      // Tense Snare Drum Roll Crescendo + Cymbal Hit!
      const buf = makeBuf(1.85);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        let s = 0;
        if (t < 1.55) {
          const hitRate = 18 + (t / 1.55) * 14;
          const beat = Math.pow(Math.abs(Math.sin(t * Math.PI * hitRate)), 4);
          const cresc = 0.25 + 0.75 * (t / 1.55);
          s = (pseudoNoise(i) * 0.65 + Math.sin(t * 2 * Math.PI * 195) * 0.35) * beat * cresc * 0.7;
        } else {
          const dt = t - 1.55;
          s = (pseudoNoise(i) * 0.7 + Math.sin(dt * 2 * Math.PI * 160) * 0.5) * Math.exp(-dt * 6.5) * 0.9;
        }
        L[i] = Math.tanh(s) * 0.82;
        R[i] = Math.tanh(s * 0.97) * 0.82;
      }
      return buf;
    }

    if (slotId === "airhorn_mlg") {
      // Classic Hype Comedy Airhorn ("BWAH-BWAH-BWAAAAH!")
      const buf = makeBuf(1.35);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph1 = 0, ph2 = 0, ph3 = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const gate = (t < 0.16) || (t >= 0.22 && t < 0.38) || (t >= 0.44 && t < 1.25);
        const fBase = 485 + Math.sin(t * 42) * 5;
        ph1 += (2 * Math.PI * fBase) / sr;
        ph2 += (2 * Math.PI * (fBase * 1.26)) / sr;
        ph3 += (2 * Math.PI * (fBase * 1.5)) / sr;
        const raw = ((ph1 % (2 * Math.PI)) / Math.PI - 1) * 0.45 + Math.sin(ph2) * 0.35 + Math.sin(ph3) * 0.25;
        const env = gate ? (t > 1.0 ? Math.max(0, 1 - (t - 1.0) / 0.25) : 1) : 0;
        const v = Math.tanh(raw * 1.6) * env * 0.68;
        L[i] = v; R[i] = v;
      }
      return buf;
    }

    if (slotId === "sad_trombone") {
      // Classic Comedy Fail Trombone ("Waa - Waa - Waa - Waaaa...")
      const buf = makeBuf(1.9);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const segs = [
        { s: 0.00, e: 0.34, f: 311.13 },
        { s: 0.38, e: 0.72, f: 293.66 },
        { s: 0.76, e: 1.10, f: 277.18 },
        { s: 1.14, e: 1.85, f: 261.63, slide: true }
      ];
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const seg = segs.find((x) => t >= x.s && t <= x.e);
        if (!seg) continue;
        const dt = t - seg.s;
        const dur = seg.e - seg.s;
        const freq = seg.slide ? (seg.f - dt * 28 + Math.sin(dt * 34) * 5) : seg.f;
        ph += (2 * Math.PI * Math.max(80, freq)) / sr;
        const env = Math.min(1, dt * 28) * Math.min(1, (dur - dt) * 14);
        const brass = (Math.sin(ph) * 0.55 + Math.sin(ph * 2) * 0.3 + Math.sin(ph * 3) * 0.18) * env * 0.72;
        L[i] = Math.tanh(brass); R[i] = Math.tanh(brass * 0.98);
      }
      return buf;
    }

    if (slotId === "vine_boom") {
      // Deep Dramatic Plot-Twist Sub-Bass Boom!
      const buf = makeBuf(1.25);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const freq = 38 + 95 * Math.exp(-t * 14);
        ph += (2 * Math.PI * freq) / sr;
        const punch = Math.sin(ph) * Math.exp(-t * 2.6);
        const snap = pseudoNoise(i) * Math.exp(-t * 45) * 0.45;
        const v = Math.tanh((punch * 1.45 + snap) * 1.1) * 0.9;
        L[i] = v; R[i] = v;
      }
      return buf;
    }

    if (slotId === "crowd_gasp") {
      // Dramatic Audience Inhale Gasp ("HAAAH!")
      const buf = makeBuf(0.75);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const u = t / 0.75;
        const env = Math.sin(Math.pow(u, 0.7) * Math.PI);
        const f = 320 + u * 480;
        ph += (2 * Math.PI * f) / sr;
        const sig = (pseudoNoise(i) * 0.55 + Math.sin(ph) * 0.32) * env * 0.65;
        L[i] = sig; R[i] = sig * 0.95;
      }
      return buf;
    }

    if (slotId === "crowd_boo") {
      // Playful Comedy Crowd Boo ("Boooooo!")
      const buf = makeBuf(1.45);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const freqs = [152, 166, 184, 205];
      const ph = freqs.map(() => 0);
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const u = t / 1.45;
        const env = Math.min(1, t * 8) * Math.exp(-Math.max(0, t - 0.55) * 2.4);
        let mix = 0;
        for (let k = 0; k < freqs.length; k++) {
          const f = freqs[k] * (1 - u * 0.14 + Math.sin(t * (3 + k)) * 0.015);
          ph[k] += (2 * Math.PI * f) / sr;
          mix += (Math.sin(ph[k]) * 0.5 + Math.sin(ph[k] * 2) * 0.25) * 0.26;
        }
        mix += pseudoNoise(i) * 0.08;
        L[i] = Math.tanh(mix * env * 1.4) * 0.75;
        R[i] = Math.tanh(mix * env * 1.35) * 0.75;
      }
      return buf;
    }

    if (slotId === "record_scratch") {
      // Vinyl Turntable Record Scratch ("Zzzzt-WIK!")
      const buf = makeBuf(0.55);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const sweep = 240 + 1350 * Math.abs(Math.sin(t * 17)) * Math.exp(-t * 2.2);
        ph += (2 * Math.PI * sweep) / sr;
        const env = Math.min(1, t * 50) * Math.exp(-t * 4.5);
        const s = (Math.sin(ph) * 0.65 + pseudoNoise(i) * 0.45) * env * 0.8;
        L[i] = Math.tanh(s); R[i] = Math.tanh(s * 0.95);
      }
      return buf;
    }

    if (slotId === "bruh_bonk") {
      // Cartoon Hollow Wood-Block BONK!
      const buf = makeBuf(0.42);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let ph = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        const f = 540 * Math.exp(-t * 9.5) + 195;
        ph += (2 * Math.PI * f) / sr;
        const env = Math.min(1, t * 180) * Math.exp(-t * 12);
        const v = (Math.sin(ph) * 0.75 + Math.sin(ph * 2.4) * 0.35) * env * 0.9;
        L[i] = Math.tanh(v); R[i] = Math.tanh(v);
      }
      return buf;
    }

    if (slotId === "cash_register") {
      // Classic "Cha-Ching!" Cash Register Bell + Coins!
      const buf = makeBuf(1.1);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let p1 = 0, p2 = 0;
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        let mix = 0;
        if (t < 0.16) {
          mix += pseudoNoise(i) * Math.sin((t / 0.16) * Math.PI) * 0.55;
        }
        if (t >= 0.14) {
          const dt = t - 0.14;
          p1 += (2 * Math.PI * 2217.46) / sr;
          p2 += (2 * Math.PI * 4434.92) / sr;
          const env = Math.min(1, dt * 120) * Math.exp(-dt * 4.4);
          mix += (Math.sin(p1) * 0.6 + Math.sin(p2) * 0.32) * env * 0.75;
        }
        L[i] = Math.tanh(mix) * 0.82;
        R[i] = Math.tanh(mix * 0.96) * 0.82;
      }
      return buf;
    }

    if (slotId === "golden_fanfare" || slotId === "vip_entrance") {
      // Radiant Brass/Synth Comedy Winner Arpeggio Fanfare!
      const buf = makeBuf(1.75);
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const notes = slotId === "vip_entrance"
        ? [392.00, 493.88, 587.33, 783.99]
        : [523.25, 659.25, 783.99, 1046.50];
      const phases = [0, 0, 0, 0];
      for (let i = 0; i < L.length; i++) {
        const t = i / sr;
        let mix = 0;
        for (let k = 0; k < notes.length; k++) {
          const start = k * 0.13;
          if (t < start) continue;
          const dt = t - start;
          phases[k] += (2 * Math.PI * notes[k]) / sr;
          const env = Math.min(1, dt * 65) * Math.exp(-dt * (k === 3 ? 1.8 : 4.2));
          mix += (Math.sin(phases[k]) * 0.65 + Math.sin(phases[k] * 2) * 0.25) * env * 0.36;
        }
        L[i] = Math.tanh(mix) * 0.78;
        R[i] = Math.tanh(mix * 0.98) * 0.78;
      }
      return buf;
    }

    // Default: Panned Aerodynamic Jump / Wipe Whoosh!
    const buf = makeBuf(0.45);
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    let ph = 0;
    for (let i = 0; i < L.length; i++) {
      const t = i / sr;
      const u = t / 0.45;
      const f = 180 + Math.sin(u * Math.PI) * 520;
      ph += (2 * Math.PI * f) / sr;
      const env = Math.sin(u * Math.PI);
      const sig = (Math.sin(ph) * 0.4 + pseudoNoise(i) * 0.35) * env * 0.55;
      L[i] = sig * (1 - u * 0.6);
      R[i] = sig * (0.4 + u * 0.6);
    }
    return buf;
  }

  async playLibraryItem(itemId, { bypassMute = false, keepOverlap = false, syncBroadcast = false } = {}) {
    if (syncBroadcast) {
      try { this.onSfxTriggered?.({ itemId }); } catch (_) {}
    }
    if (!bypassMute && (this.muted || !this.sfxEnabled)) return;
    const item = this.getLibraryItemById(itemId);
    if (!item?.url) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!keepOverlap) this.stopAllSfx();
    const mySeq = ++this.sfxSeq;
    try {
      const buf = await this.loadCustomBuffer(item.url);
      if (mySeq !== this.sfxSeq && !keepOverlap) return;
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = Math.min(1.5, Math.max(0.0, Number(item.volume ?? 1) * this.sfxVolume));
      src.buffer = buf;
      src.connect(gain);
      gain.connect(ctx.destination);
      const startSec = Math.max(0, Math.min(buf.duration - 0.08, Number(item.startSec || 0)));
      const endSec = Math.min(buf.duration, Math.max(startSec + 0.08, Number(item.endSec || buf.duration)));
      const dur = Math.max(0.08, endSec - startSec);
      this.activeSfxNodes.add(src);
      src.onended = () => this.activeSfxNodes.delete(src);
      src.start(0, startSec, dur);
    } catch (_) {}
  }

  async playSfx(slotId, { score = 8, bypassMute = false, keepOverlap = false, syncBroadcast = true } = {}) {
    if (syncBroadcast) {
      try { this.onSfxTriggered?.({ slotId, score }); } catch (_) {}
    }
    if (!bypassMute && (this.muted || !this.sfxEnabled)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!keepOverlap) this.stopAllSfx();
    const mySeq = ++this.sfxSeq;

    try {
      // 1) Check v7.1 Audio Library Slot Assignment (Trimmed Custom SFX!)
      const libItem = this.getAssignedLibraryItem(slotId);
      const legacyCustom = this.customAudio?.[slotId];
      const custom = libItem || (legacyCustom?.enabled && legacyCustom?.url ? legacyCustom : null);
      if (custom?.url) {
        const buf = await this.loadCustomBuffer(custom.url);
        if (mySeq !== this.sfxSeq && !keepOverlap) return;
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        gain.gain.value = Math.min(1.5, Math.max(0.0, Number(custom.volume ?? 1) * this.sfxVolume));
        src.buffer = buf;
        src.connect(gain);
        gain.connect(ctx.destination);
        const startSec = Math.max(0, Math.min(buf.duration - 0.08, Number(custom.startSec || 0)));
        const endSec = Math.min(buf.duration, Math.max(startSec + 0.08, Number(custom.endSec || buf.duration)));
        const dur = Math.max(0.08, endSec - startSec);
        this.activeSfxNodes.add(src);
        src.onended = () => this.activeSfxNodes.delete(src);
        src.start(0, startSec, dur);
        return;
      }

      const giftFallbackMap = {
        gift_alert: "coin_ding",
        gift_tier_skip_1: "coin_ding",
        gift_tier_skip_5: "cash_register",
        gift_tier_skip_20: "lightning_boost",
        gift_tier_vip_top1: "vip_entrance",
        gift_tier_vip_aura: "vip_entrance",
        gift_tier_auto_golden: "golden_fanfare",
        gift_tier_queue_nuke: "golden_fanfare",
        gift_tier_stage_king: "sultan_overdrive",
        gift_tier_sultan_god: "sultan_overdrive"
      };
      const fallbackSlot = giftFallbackMap[slotId] || slotId;
      const buf = this.renderBuiltInSfxBuffer(ctx, fallbackSlot, { score });
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1.3, this.sfxVolume));
      src.buffer = buf;
      src.connect(gain);
      gain.connect(ctx.destination);
      this.activeSfxNodes.add(src);
      src.onended = () => this.activeSfxNodes.delete(src);
      src.start(0);
    } catch (_) {}
  }

  previewBuiltInSlot(slotId) {
    this.stopPreview();
    const ctx = this.ensureContext();
    if (!ctx) return;
    const buf = slotId === "bgm_club"
      ? this.renderComedyClubBgmBuffer(ctx)
      : this.renderBuiltInSfxBuffer(ctx, slotId, { score: 9 });
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    this.previewSource = src;
    src.start(0, 0, Math.min(buf.duration, 5.0));
  }

  stopPreview() {
    if (this.previewSource) {
      try { this.previewSource.stop(); } catch (_) {}
      this.previewSource = null;
    }
  }

  // ============================================================================
  // ANTI-CUT-OFF FULL-BUFFER TTS ENGINE (Downloads 100% MP3 ArrayBuffer -> Decodes to PCM RAM -> Zero Mid-Sentence Cut!)
  // ============================================================================
  makeTtsCacheKey({ text = "", emotion = "friendly", role = "judge", judgeIndex = 0, gender = "male", speakerSeed = "" }) {
    return `${role}|${judgeIndex}|${gender}|${speakerSeed}|${emotion}|${String(text).trim()}`;
  }

  prefetchTts({ text, emotion = "friendly", role = "judge", judgeIndex = 0, gender = "male", speakerSeed = "" }) {
    const clean = String(text || "").trim();
    if (!clean || this.muted) return Promise.resolve(null);
    const key = this.makeTtsCacheKey({ text: clean, emotion, role, judgeIndex, gender, speakerSeed });
    if (this.ttsPrefetchCache.has(key)) return this.ttsPrefetchCache.get(key);

    const promise = fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: clean, emotion, role, judgeIndex, gender, speakerSeed })
    })
      .then(async (res) => {
        if (!res.ok) return null;
        // Download FULL binary audio buffer before decoding so ElevenLabs audio NEVER cuts off mid-sentence!
        const arrayBuffer = await res.arrayBuffer();
        if (!arrayBuffer || arrayBuffer.byteLength < 120) return null;
        return {
          arrayBuffer,
          contentType: res.headers.get("content-type") || "audio/mpeg",
          provider: res.headers.get("x-tts-provider") || "tts"
        };
      })
      .catch(() => null);

    this.ttsPrefetchCache.set(key, promise);
    if (this.ttsPrefetchCache.size > 12) {
      const oldestKey = this.ttsPrefetchCache.keys().next().value;
      this.ttsPrefetchCache.delete(oldestKey);
    }
    return promise;
  }

  clearTtsPrefetchCache() {
    this.ttsPrefetchCache.clear();
  }

  stopSpeech() {
    this.isSpeaking = false;
    this.updateBgmGain();
    if (this._speechCancelCb) {
      const cb = this._speechCancelCb;
      this._speechCancelCb = null;
      try { cb(); } catch (_) {}
    }
    if (this.currentBufferSrc) {
      try { this.currentBufferSrc.onended = null; } catch (_) {}
      try { this.currentBufferSrc.stop(); } catch (_) {}
      try { this.currentBufferSrc.disconnect(); } catch (_) {}
      this.currentBufferSrc = null;
    }
    if (this.currentAudioEl) {
      try {
        this.currentAudioEl.onended = null;
        this.currentAudioEl.onerror = null;
        this.currentAudioEl.pause();
        this.currentAudioEl.src = "";
      } catch (_) {}
      this.currentAudioEl = null;
    }
    if (typeof window !== "undefined" && window.__pjrActiveAudio) {
      window.__pjrActiveAudio = null;
    }
    if (this.currentMediaSrc) {
      try { this.currentMediaSrc.disconnect(); } catch (_) {}
      this.currentMediaSrc = null;
    }
    try { window.speechSynthesis?.cancel(); } catch (_) {}
  }

  getLipSyncAmplitude() {
    if (!this.isSpeaking) return 0;
    const hasActiveWebAudio = Boolean(this.currentBufferSrc || (this.currentAudioEl && !this.currentAudioEl.paused));
    if (!this.muted && this.analyser && this.dataArray && hasActiveWebAudio) {
      this.analyser.getByteFrequencyData(this.dataArray);
      let sum = 0;
      const bins = Math.min(28, this.dataArray.length);
      for (let i = 1; i < bins; i++) sum += this.dataArray[i];
      const avg = sum / Math.max(1, bins - 1) / 255;
      return Math.min(1, Math.pow(avg * 2.6, 0.85));
    }
    const t = (performance.now() - this.simulatedTalkStart) / 1000;
    const syl = Math.abs(Math.sin(t * 14.5)) * (0.55 + 0.45 * Math.sin(t * 6.2));
    return Math.min(1, syl * 0.92);
  }

  getSpectrumBars(barCount = 24) {
    const out = new Float32Array(barCount);
    const hasActiveWebAudio = Boolean(this.currentBufferSrc || (this.currentAudioEl && !this.currentAudioEl.paused));
    if (!this.muted && this.analyser && this.dataArray && this.isSpeaking && hasActiveWebAudio) {
      this.analyser.getByteFrequencyData(this.dataArray);
      const maxBin = Math.min(48, this.dataArray.length);
      for (let b = 0; b < barCount; b++) {
        const idx = 1 + Math.floor((b / barCount) * (maxBin - 1));
        out[b] = Math.min(1, (this.dataArray[idx] / 255) * 1.35);
      }
      return out;
    }
    if (this.isSpeaking) {
      const t = performance.now() / 1000;
      for (let b = 0; b < barCount; b++) {
        out[b] = Math.min(1, Math.abs(Math.sin(t * 12.5 + b * 0.48)) * (0.38 + 0.52 * Math.sin((b / barCount) * Math.PI)));
      }
    }
    return out;
  }

  async speak({ text, emotion = "friendly", role = "judge", judgeIndex = 0, gender = "male", speakerSeed = "", onAudioReady = null }) {
    const clean = String(text || "").trim();
    if (!clean) return;

    this.stopSpeech();

    // If muted in Host Dashboard Mirror Mode (when OBS ?obs=1 is Master), fire onAudioReady immediately & animate silently!
    if (this.muted) {
      onAudioReady?.();
      this.isSpeaking = true;
      this.simulatedTalkStart = performance.now();
      this.updateBgmGain(0.12);
      const estMs = Math.max(1200, Math.min(5400, clean.length * 64));
      await new Promise((r) => {
        const tid = setTimeout(r, estMs);
        this._speechCancelCb = () => { clearTimeout(tid); r(); };
      });
      this._speechCancelCb = null;
      this.isSpeaking = false;
      this.updateBgmGain();
      return;
    }

    const key = this.makeTtsCacheKey({ text: clean, emotion, role, judgeIndex, gender, speakerSeed });
    let prefetched = null;
    try {
      const p = this.ttsPrefetchCache.get(key) || this.prefetchTts({ text: clean, emotion, role, judgeIndex, gender, speakerSeed });
      this.ttsPrefetchCache.delete(key);
      prefetched = await p;
    } catch (_) {}

    // Fire text UI reveal & character lip-sync at the EXACT millisecond full buffer starts playing!
    onAudioReady?.();
    this.isSpeaking = true;
    this.simulatedTalkStart = performance.now();
    this.updateBgmGain(0.12);

    try {
      if (!prefetched?.arrayBuffer) throw new Error("TTS buffer empty");
      const ctx = this.ensureContext();
      if (ctx && ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }

      // PRIMARY PATH (100% Anti-Cut-Off): Decode FULL MP3 ArrayBuffer into PCM AudioBuffer & play via AudioBufferSourceNode!
      let playedViaWebAudio = false;
      if (ctx && this.analyser) {
        try {
          const decoded = await ctx.decodeAudioData(prefetched.arrayBuffer.slice(0));
          await new Promise((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              clearTimeout(safetyTimer);
              this._speechCancelCb = null;
              if (this.currentBufferSrc === src) this.currentBufferSrc = null;
              try { src.disconnect(); } catch (_) {}
              resolve();
            };
            const src = ctx.createBufferSource();
            src.buffer = decoded;
            src.connect(this.analyser);
            this.analyser.connect(ctx.destination);
            this.currentBufferSrc = src;
            src.onended = finish;
            this._speechCancelCb = finish;
            // Generous safety timeout strictly > full audio duration + 3.0s so speech NEVER clips early!
            const safetyTimer = setTimeout(finish, Math.max(4000, Math.ceil(decoded.duration * 1000) + 3000));
            src.start(0);
          });
          playedViaWebAudio = true;
        } catch (_) {
          playedViaWebAudio = false;
        }
      }

      // FALLBACK PATH (Persistent Full-Blob HTMLAudioElement anchored outside GC!)
      if (!playedViaWebAudio) {
        const blob = new Blob([prefetched.arrayBuffer], { type: prefetched.contentType || "audio/mpeg" });
        const url = URL.createObjectURL(blob);
        await new Promise((resolve) => {
          let settled = false;
          const audio = new Audio();
          audio.preload = "auto";
          audio.crossOrigin = "anonymous";
          audio.src = url;
          this.currentAudioEl = audio;
          if (typeof window !== "undefined") window.__pjrActiveAudio = audio;

          const done = () => {
            if (settled) return;
            settled = true;
            this._speechCancelCb = null;
            try { URL.revokeObjectURL(url); } catch (_) {}
            if (this.currentAudioEl === audio) this.currentAudioEl = null;
            if (typeof window !== "undefined" && window.__pjrActiveAudio === audio) window.__pjrActiveAudio = null;
            resolve();
          };
          this._speechCancelCb = done;
          audio.onended = done;
          audio.onerror = done;
          audio.play().catch(() => {
            setTimeout(done, Math.max(1800, clean.length * 70));
          });
        });
      }
    } catch (_) {
      await new Promise((resolve) => {
        if (typeof window.speechSynthesis === "undefined") {
          setTimeout(resolve, Math.max(1300, clean.length * 64));
          return;
        }
        const webSpeechClean = clean
          .replace(/\[.*?\]/g, "")
          .replace(/\b(?:w+k+w*k+|k+w+k+w*)\b/gi, "hahaha")
          .replace(/\bhe+he+(?:he+)*\b/gi, "hihihi")
          .replace(/\s+/g, " ")
          .trim();
        const u = new SpeechSynthesisUtterance(webSpeechClean || clean);
        u.lang = "id-ID";
        u.pitch = gender === "female" ? 1.15 : 0.92;
        u.rate = 1.04;
        u.onend = resolve;
        u.onerror = resolve;
        window.speechSynthesis.speak(u);
      });
    } finally {
      this._speechCancelCb = null;
      this.isSpeaking = false;
      this.updateBgmGain();
      if (prefetched?.provider === "elevenlabs" && typeof this.onElevenLabsSpeechEnded === "function") {
        try { this.onElevenLabsSpeechEnded(); } catch (_) {}
      }
    }
  }
}
