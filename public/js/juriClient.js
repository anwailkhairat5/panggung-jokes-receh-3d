// Panggung Jokes Receh 3D v6 — Guest Judge Direct 360° Customizer + Native Local HD 3D Preview + Strict 3-Stage Flow (/juri)
// Bypasses Main Menu -> 360° Character Customizer -> Fullscreen Native HD 3D -> 2-Step Judging / Forced Gold 10 -> Talking Turn!

import { LiveMicVoiceEngine } from "./rtcVoice.js";
import { ComedyAudioEngine } from "./audio.js";
import { SlideUpDrawer } from "./livePreviewShell.js";
import { NativeStagePreview3D } from "./nativeStagePreview.js";
import { CharacterCustomizer3D, buildDefaultAppearance } from "./customizer3d.js";
import { bindLocalGfxModal } from "./localGfxPrefs.js";
import {
  JUDGE_CHARACTER_CATALOG,
  CUSTOMIZER_OPTIONS,
  mapScoreToJudgeExpression
} from "./comedyPresets.js";

const params = new URLSearchParams(window.location.search);
const ROOM_CODE = (params.get("r") || params.get("room") || "").trim().toUpperCase();
const INVITE_TOKEN = (params.get("t") || params.get("token") || "").trim();

const $ = (id) => document.getElementById(id);

const preview3D = new NativeStagePreview3D($("scene-canvas"));

// v7.1 Game Audio Engine on Guest Phone (TTS Peserta + SFX + BGM Pelan, unlocked on Join click!)
const gameAudio = new ComedyAudioEngine();
gameAudio.setVolumes({ bgmVolume: 0.24, sfxVolume: 0.85 });
let gameAudioMuted = false;
let remoteContestantAmp = 0;
let remoteContestantSpeaking = false;

// Lightweight synced lip-sync updater (runs ONLY when contestant or synced TTS is actually speaking — zero idle rAF overhead!)
setInterval(() => {
  const localTtsAmp = (gameAudio.isSpeaking && !gameAudioMuted) ? gameAudio.getLipSyncAmplitude() : 0;
  const effAmp = Math.max(remoteContestantAmp, localTtsAmp);
  if (effAmp > 0.02 || remoteContestantSpeaking) {
    preview3D.setContestantMouth(effAmp, true);
  }
}, 40);

let latestRoomUrls = {};

function isInsecureNonLocalhost() {
  return !window.isSecureContext && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
}

function updateSecureMicUpgradeBanner(urls = {}) {
  if (urls && Object.keys(urls).length) latestRoomUrls = { ...latestRoomUrls, ...urls };
  const joinBar = $("juri-https-join-banner");
  const liveBar = $("juri-https-live-banner");

  if (!isInsecureNonLocalhost()) {
    joinBar?.classList.add("hidden");
    liveBar?.classList.add("hidden");
    return;
  }

  const msg = "🔒 Mic diblokir di HTTP (Not Secure). Buka link HTTPS hosting agar fitur Voice aktif.";
  for (const [bar, msgId, btnId] of [
    [joinBar, "juri-https-join-msg", "juri-https-join-btn"],
    [liveBar, "juri-https-live-msg", "juri-https-live-btn"]
  ]) {
    if (!bar) continue;
    bar.classList.remove("hidden");
    if ($(msgId)) $(msgId).textContent = msg;
    $(btnId)?.classList.add("hidden");
  }
}

const drawer = new SlideUpDrawer({
  sheetEl: $("juri-sheet"),
  handleEl: $("juri-sheet-handle"),
  backdropEl: $("juri-sheet-backdrop"),
  peekBtnEl: $("btn-juri-peek")
});

let socket = null;
let joined = false;
let wantsSeated = false;
let wantedMicLive = false;
let lastJoinName = "JURI TAMU";
let editingInGame = false;
let mySlotIndex = -1;
let selectedAvatarId = "bu_sinta";
let myAppearance = buildDefaultAppearance("bu_sinta");
let customizer3D = null;

let judgingActive = false;
let forceGolden10 = false;
let judgingEndsAt = 0;
let countdownTimer = null;
let talkTurnTimer = null;
let pickedScore = null;
let hasVotedThisRound = false;
let talkingPhase = false;
let talkingSlotIndex = -1;
let talkTurnMode = "manual";
let talkTurnEndsAt = 0;

// Audio-Only WebRTC (ZERO video streaming! Strict Mix-Minus + Hardware AEC + Anti-Echo Ducking!)
const voice = new LiveMicVoiceEngine({
  myPeerId: () => socket?.id || null,
  sendSignal: (targetSocketId, signal) => socket?.emit("rtc_signal", { targetSocketId, signal }),
  shouldPlayRemoteAudio: () => true,
  antiEchoDuck: true,
  onLocalMouth: (amp, speaking, shouldRelay) => {
    const micBtn = $("btn-juri-mic");
    const vuBars = $("juri-mic-vu")?.children;
    const live = voice.micActive && !voice.localMuted;
    if (micBtn && live) {
      micBtn.style.transform = `scale(${1 + amp * 0.06})`;
    } else if (micBtn) {
      micBtn.style.transform = "";
    }
    if (vuBars && vuBars.length) {
      const weights = [0.55, 0.85, 1.0, 0.8, 0.5];
      for (let i = 0; i < vuBars.length; i++) {
        const h = live ? Math.max(3, Math.min(14, Math.round(3 + amp * 13 * weights[i]))) : 3;
        vuBars[i].style.height = `${h}px`;
      }
    }
    if (joined && mySlotIndex >= 0) {
      preview3D.setJudgeMouth(mySlotIndex, amp);
      if (shouldRelay && socket?.connected) {
        socket.volatile.emit("m", new Uint8Array([Math.round(amp * 255)]));
      }
    }
  },
  onStatusChange: ({ micActive, muted, connectedPeers = 0, error }) => {
    const btn = $("btn-juri-mic");
    const lbl = $("juri-mic-lbl");
    const errEl = $("juri-mic-err");
    const errTxt = $("juri-mic-err-text");
    const live = micActive && !muted;
    if (btn) {
      btn.classList.toggle("on", live);
      btn.title = live
        ? "Mix-Minus aktif: suara kamu terkirim ke panggung & juri lain, TIDAK diputar di perangkat ini"
        : "Klik 1x untuk aktifkan Mikrofon (Mix-Minus)";
    }
    if (lbl) {
      lbl.textContent = live
        ? (connectedPeers > 0 ? `🎙️ Mic ON (${connectedPeers})` : "🎙️ Mic ON")
        : (micActive ? "🔇 Mic Mute" : "🎙️ Aktifkan Mic");
    }
    if (errEl) {
      if (error) {
        if (errTxt) errTxt.textContent = error;
        else errEl.textContent = error;
        errEl.classList.remove("hidden");
      } else {
        errEl.classList.add("hidden");
      }
    }
    if (joined && socket?.connected) {
      socket.emit("judge_update", { muted: !live });
    }
    // Duck local game BGM softly while Guest mic is live so speaker BGM never bleeds back into phone mic!
    try { gameAudio.setHostMicMode(live); } catch (_) {}
  }
});

function showVoteToast(text) {
  const el = $("juri-vote-toast");
  if (!el) return;
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(showVoteToast._t);
  showVoteToast._t = setTimeout(() => el.classList.add("hidden"), 2200);
}

function setChip(text, cls = "") {
  const el = $("juri-conn-chip");
  if (!el) return;
  el.textContent = text;
  el.className = `chip ${cls}`.trim();
}

function showFatal(msg) {
  const f = $("juri-fatal");
  if (f) { f.textContent = msg; f.classList.remove("hidden"); }
  $("juri-join-card")?.classList.add("hidden");
  $("juri-live-screen")?.classList.add("hidden");
  $("juri-join-screen")?.classList.remove("hidden");
}

// ============================================================================
// 360° 3D CHARACTER CUSTOMIZER (Setup & In-Game Edit Without Leaving Room!)
// ============================================================================
function mountCustomizer3D() {
  destroyCustomizer3D();
  const cv = $("juri-customizer-canvas");
  if (!cv) return;
  customizer3D = new CharacterCustomizer3D(cv);
  customizer3D.rebuildCharacter(selectedAvatarId, myAppearance, true);
}

function destroyCustomizer3D() {
  if (customizer3D) {
    customizer3D.destroy();
    customizer3D = null;
  }
}

function renderCustomizerUI() {
  const grid = $("juri-avatar-grid");
  if (grid) {
    grid.innerHTML = JUDGE_CHARACTER_CATALOG.map((c) => `
      <button type="button" class="av-card ${c.id === selectedAvatarId ? "selected" : ""}" data-av="${c.id}">
        <div class="av-em">${c.emoji}</div>
        <div class="av-nm">${c.label}</div>
      </button>
    `).join("");
    grid.onclick = (e) => {
      const btn = e.target.closest("[data-av]");
      if (!btn) return;
      selectedAvatarId = btn.dataset.av;
      myAppearance = buildDefaultAppearance(selectedAvatarId);
      if ($("juri-crown-chk")) $("juri-crown-chk").checked = Boolean(myAppearance.hasCrown);
      renderCustomizerUI();
      customizer3D?.rebuildCharacter(selectedAvatarId, myAppearance, true);
    };
  }

  const outfitRow = $("juri-outfit-row");
  if (outfitRow) {
    outfitRow.innerHTML = CUSTOMIZER_OPTIONS.outfitPalettes.map((p) => `
      <button type="button" class="swatch-dot ${myAppearance.outfitPrimary === p.primary ? "active" : ""}"
        style="background:linear-gradient(135deg,${p.primary},${p.secondary});"
        data-op="${p.primary}" data-os="${p.secondary}" data-oa="${p.accent}"></button>
    `).join("");
    outfitRow.onclick = (e) => {
      const b = e.target.closest("[data-op]");
      if (!b) return;
      myAppearance.outfitPrimary = b.dataset.op;
      myAppearance.outfitSecondary = b.dataset.os;
      myAppearance.accentColor = b.dataset.oa;
      renderCustomizerUI();
      customizer3D?.rebuildCharacter(selectedAvatarId, myAppearance, false);
    };
  }

  const hairRow = $("juri-hair-row");
  if (hairRow) {
    hairRow.innerHTML = CUSTOMIZER_OPTIONS.hairStyles.map((h) => `
      <button type="button" class="opt-pill ${myAppearance.hairStyle === h.id ? "active" : ""}" data-hs="${h.id}">${h.label}</button>
    `).join("");
    hairRow.onclick = (e) => {
      const b = e.target.closest("[data-hs]");
      if (!b) return;
      myAppearance.hairStyle = b.dataset.hs;
      renderCustomizerUI();
      customizer3D?.rebuildCharacter(selectedAvatarId, myAppearance, false);
    };
  }

  const hairColRow = $("juri-hair-color-row");
  if (hairColRow) {
    hairColRow.innerHTML = CUSTOMIZER_OPTIONS.hairColors.map((c) => `
      <button type="button" class="swatch-dot ${myAppearance.hairColor === c.hex ? "active" : ""}"
        style="background:${c.hex};" data-hc="${c.hex}"></button>
    `).join("");
    hairColRow.onclick = (e) => {
      const b = e.target.closest("[data-hc]");
      if (!b) return;
      myAppearance.hairColor = b.dataset.hc;
      renderCustomizerUI();
      customizer3D?.rebuildCharacter(selectedAvatarId, myAppearance, false);
    };
  }

  const glRow = $("juri-glasses-row");
  if (glRow) {
    glRow.innerHTML = CUSTOMIZER_OPTIONS.glassesStyles.map((g) => `
      <button type="button" class="opt-pill ${myAppearance.glassesStyle === g.id ? "active" : ""}" data-gs="${g.id}">${g.label}</button>
    `).join("");
    glRow.onclick = (e) => {
      const b = e.target.closest("[data-gs]");
      if (!b) return;
      myAppearance.glassesStyle = b.dataset.gs;
      renderCustomizerUI();
      customizer3D?.rebuildCharacter(selectedAvatarId, myAppearance, false);
    };
  }

  const nkRow = $("juri-neck-row");
  if (nkRow) {
    nkRow.innerHTML = CUSTOMIZER_OPTIONS.neckAccessories.map((n) => `
      <button type="button" class="opt-pill ${myAppearance.neckAccessory === n.id ? "active" : ""}" data-na="${n.id}">${n.label}</button>
    `).join("");
    nkRow.onclick = (e) => {
      const b = e.target.closest("[data-na]");
      if (!b) return;
      myAppearance.neckAccessory = b.dataset.na;
      renderCustomizerUI();
      customizer3D?.rebuildCharacter(selectedAvatarId, myAppearance, false);
    };
  }

  const emoRow = $("juri-emo-row");
  if (emoRow) {
    emoRow.innerHTML = CUSTOMIZER_OPTIONS.defaultEmotions.map((em) => `
      <button type="button" class="opt-pill ${myAppearance.defaultEmotion === em.id ? "active" : ""}" data-em="${em.id}">${em.label}</button>
    `).join("");
    emoRow.onclick = (e) => {
      const b = e.target.closest("[data-em]");
      if (!b) return;
      myAppearance.defaultEmotion = b.dataset.em;
      renderCustomizerUI();
      customizer3D?.triggerPreviewEmotion(b.dataset.em);
    };
  }
}

$("juri-crown-chk")?.addEventListener("change", (e) => {
  myAppearance.hasCrown = Boolean(e.target.checked);
  customizer3D?.rebuildCharacter(selectedAvatarId, myAppearance, false);
});

// ============================================================================
// v7.1 DIRECT AUTO-POPUP 1-10 JUDGING DRAWER (Ekspresi Otomatis dari Nilai!)
// ============================================================================
function renderStrictJudgingDrawer() {
  const scoreBox = $("juri-score-box");
  const waitBox = $("juri-wait-box");
  const standby = $("juri-standby-note");
  const scorePad = $("juri-score-pad");
  const scoreLbl = $("juri-score-lbl");
  const legend = $("juri-score-legend");

  if (!judgingActive) {
    standby?.classList.remove("hidden");
    scoreBox?.classList.add("hidden");
    waitBox?.classList.add("hidden");
    return;
  }

  standby?.classList.add("hidden");

  if (hasVotedThisRound) {
    scoreBox?.classList.add("hidden");
    waitBox?.classList.remove("hidden");
    return;
  }

  waitBox?.classList.add("hidden");
  scoreBox?.classList.remove("hidden");
  legend?.classList.toggle("hidden", forceGolden10);

  if (scoreLbl) {
    scoreLbl.textContent = forceGolden10
      ? "🏆 VIP GIFT 100+ KOIN — WAJIB TEKAN AUTO GOLDEN 10!"
      : "⭐ PILIH SKOR NILAI (1 – 10) • EKSPRESI OTOMATIS:";
  }
  if (scorePad) {
    if (forceGolden10) {
      scorePad.classList.add("forced-gold");
      scorePad.innerHTML = `<button type="button" class="sc-btn gold-forced" data-sc="10">🏆 10 / 10 — AUTO GOLDEN VIP!</button>`;
    } else {
      scorePad.classList.remove("forced-gold");
      scorePad.innerHTML = Array.from({ length: 10 }, (_, i) => i + 1)
        .map((sc) => `<button type="button" class="sc-btn ${pickedScore === sc ? "picked" : ""}" data-sc="${sc}">${sc}</button>`)
        .join("");
    }
    scorePad.onclick = (e) => {
      const btn = e.target.closest("[data-sc]");
      if (!btn || !joined) return;
      pickedScore = Number(btn.dataset.sc);
      hasVotedThisRound = true;
      const mapped = mapScoreToJudgeExpression(pickedScore);
      socket?.emit("judge_vote", { kind: "score", value: pickedScore });
      renderStrictJudgingDrawer();
      showVoteToast(`✅ Nilai ${pickedScore}/10 (${mapped.label})`);
      setTimeout(() => drawer.close(), 320);
    };
  }
}

function updateCountdownBadge() {
  clearInterval(countdownTimer);
  const pill = $("juri-countdown-pill");
  if (!judgingActive || !judgingEndsAt) {
    pill?.classList.add("hidden");
    return;
  }
  pill?.classList.remove("hidden");
  const tick = () => {
    const rem = Math.max(0, Math.ceil((judgingEndsAt - Date.now()) / 1000));
    if (pill) pill.textContent = `${rem}s`;
    if (rem <= 0) clearInterval(countdownTimer);
  };
  tick();
  countdownTimer = setInterval(tick, 250);
}

function updateTalkingTurnBanner() {
  clearInterval(talkTurnTimer);
  const banner = $("juri-talk-banner");
  const timerPill = $("juri-talk-timer");
  const isMyTurn = joined && talkingPhase && mySlotIndex >= 0 && talkingSlotIndex === mySlotIndex;
  banner?.classList.toggle("hidden", !isMyTurn);
  $("juri-joke-float")?.classList.toggle("hidden", isMyTurn || !$("juri-c-who")?.textContent);

  if (isMyTurn && talkTurnMode === "auto" && talkTurnEndsAt) {
    timerPill?.classList.remove("hidden");
    const tick = () => {
      const rem = Math.max(0, Math.ceil((talkTurnEndsAt - Date.now()) / 1000));
      if (timerPill) timerPill.textContent = `${rem}s`;
      if (rem <= 0) clearInterval(talkTurnTimer);
    };
    tick();
    talkTurnTimer = setInterval(tick, 250);
  } else {
    timerPill?.classList.add("hidden");
  }
}

function applyJudgingState(room, { autoSlide = true } = {}) {
  const nextActive = Boolean(room?.judgingActive);
  const changed = judgingActive !== nextActive;
  judgingActive = nextActive;
  forceGolden10 = Boolean(room?.forceGolden10);
  judgingEndsAt = Number(room?.judgingEndsAt || 0);
  talkingPhase = Boolean(room?.talkingPhase);
  talkingSlotIndex = Number(room?.talkingSlotIndex ?? -1);
  if (room?.turnMode) talkTurnMode = room.turnMode;
  if (room?.talkTurnEndsAt !== undefined) talkTurnEndsAt = Number(room.talkTurnEndsAt || 0);

  const me = (room?.judges || [])[mySlotIndex];
  if (me && judgingActive) {
    if (me.voted) { hasVotedThisRound = true; pickedScore = me.score; }
  }

  const peekBtn = $("btn-juri-peek");
  const peekTxt = $("juri-peek-text");
  const title = $("juri-sheet-title");

  if (peekBtn) peekBtn.classList.toggle("judging-glow", judgingActive && !hasVotedThisRound);
  if (peekTxt) {
    peekTxt.textContent = judgingActive
      ? (hasVotedThisRound ? "⏳ Menunggu Juri Lain Menilai..." : (forceGolden10 ? "▲ 🏆 VIP 100+ — TEKAN GOLDEN 10!" : "▲ ⭐ PILIH NILAI 1–10!"))
      : "▲ Menunggu Sesi Penilaian";
  }
  if (title) {
    title.textContent = judgingActive
      ? (forceGolden10 ? "🏆 VIP GIFT 100+ — GOLDEN 10!" : "⭐ PILIH NILAI JURI (1 – 10)")
      : "⚖️ Panel Penilaian Juri";
  }

  if (judgingActive && changed && autoSlide && joined) {
    pickedScore = null;
    hasVotedThisRound = false;
    drawer.open();
  } else if (!judgingActive && changed && autoSlide) {
    pickedScore = null;
    hasVotedThisRound = false;
    drawer.close();
  }

  renderStrictJudgingDrawer();
  updateCountdownBadge();
  updateTalkingTurnBanner();
}

function updateContestantInfo(contestant, evaluation = null) {
  preview3D.syncContestant(contestant);
  const box = $("juri-joke-float");
  if (!contestant) {
    if ($("juri-c-who")) $("juri-c-who").textContent = "";
    box?.classList.add("hidden");
    return;
  }
  const ev = evaluation || contestant.evaluation;
  if ($("juri-c-who")) $("juri-c-who").textContent = `🎤 ${contestant.nickname} (@${contestant.username})${contestant.giftBadge ? ` • ${contestant.giftBadge}` : (contestant.isVip ? " • 👑 VIP" : "")}`;
  if ($("juri-c-setup")) $("juri-c-setup").textContent = `"${ev?.setup || contestant.comment}"`;
  const punch = $("juri-c-punch");
  if (punch) {
    if (ev?.punchline) {
      punch.textContent = `👉 "${ev.punchline}"`;
      punch.classList.remove("hidden");
    } else {
      punch.classList.add("hidden");
    }
  }
  if (!(talkingPhase && talkingSlotIndex === mySlotIndex)) {
    box?.classList.remove("hidden");
  }
}

function syncRoom(room) {
  if (!room) return;
  if (room.urls) updateSecureMicUpgradeBanner(room.urls, { autoRedirect: true });
  const judges = room.judges || [];
  mySlotIndex = judges.findIndex((j) => j.socketId === socket?.id);
  preview3D.syncRoom(room);

  if ($("juri-room-lbl")) $("juri-room-lbl").textContent = `Room ${room.roomCode} • ${judges.length}/3 Juri`;
  if ($("juri-slots-lbl")) $("juri-slots-lbl").textContent = `${judges.length}/3 Juri`;
  if (mySlotIndex >= 0 && $("juri-seat-badge")) $("juri-seat-badge").textContent = `Juri #${mySlotIndex + 1}`;
  applyJudgingState(room, { autoSlide: true });
}

function connectSocket() {
  if (!ROOM_CODE || !INVITE_TOKEN) {
    showFatal("Link Invite Juri tidak lengkap! Scan QR Invite atau minta link terbaru dari Host LIVE.");
    setChip("Link Salah", "err");
    return;
  }
  socket = window.io({ query: { role: "juri" }, transports: ["websocket", "polling"] });

  socket.on("connect", () => {
    setChip("Terhubung", "live");
    if ($("juri-live-badge")) $("juri-live-badge").textContent = "🟢 HD 3D";
    // Auto-rejoin seat & WebRTC voice mesh cleanly if Socket.IO briefly reconnected (mobile Wi-Fi / WebGL compile)!
    if (wantsSeated && !joined) {
      socket.emit("judge_join", {
        isHost: false,
        roomCode: ROOM_CODE,
        token: INVITE_TOKEN,
        name: lastJoinName || "JURI TAMU",
        roleTitle: "Juri Tamu",
        avatarId: selectedAvatarId,
        appearance: { ...myAppearance }
      });
    }
  });
  socket.on("disconnect", () => {
    setChip("Menghubungkan ulang...", "err");
    if (joined) {
      wantedMicLive = voice.micActive && !voice.localMuted;
      joined = false;
    }
  });

  socket.on("init", (p) => {
    preview3D.applyConfig(p.config);
    if (p.config) {
      gameAudio.setCustomAudio(p.config.customAudio || {});
      gameAudio.setVolumes({
        bgmVolume: Math.min(0.32, Number(p.config.bgmVolume ?? 0.72) * 0.38),
        sfxVolume: Number(p.config.sfxVolume ?? 0.90) * 0.92
      });
    }
    if (p.audioLibrary) gameAudio.setAudioLibrary(p.audioLibrary);
    syncRoom(p.room);
    updateContestantInfo(p.stage?.current);
    if (p.liveSync) preview3D.applyStageSync(p.liveSync, true);
  });

  socket.on("config_updated", (cfg) => {
    preview3D.applyConfig(cfg);
    if (cfg) {
      gameAudio.setCustomAudio(cfg.customAudio || {});
      gameAudio.setVolumes({
        bgmVolume: Math.min(0.32, Number(cfg.bgmVolume ?? 0.72) * 0.38),
        sfxVolume: Number(cfg.sfxVolume ?? 0.90) * 0.92
      });
    }
  });
  socket.on("audio_library_updated", (lib) => gameAudio.setAudioLibrary(lib));
  socket.on("room_state", (room) => syncRoom(room));
  socket.on("stage_sync", (sync) => preview3D.applyStageSync(sync));
  socket.on("contestant_anim", (anim) => {
    if (anim?.isComedianSpeaking !== undefined) remoteContestantSpeaking = Boolean(anim.isComedianSpeaking);
    if (anim?.amp !== undefined) remoteContestantAmp = Number(anim.amp) || 0;
    preview3D.applyContestantAnim(anim);
  });
  socket.on("camera_focus", ({ shot } = {}) => { if (shot) preview3D.applyStageSync({ shot }); });
  socket.on("judge_spotlight", ({ slotIndex } = {}) => preview3D.handleJudgeSpotlight(slotIndex || 0));
  socket.on("unanimous_golden_buzzer", () => {
    preview3D.handleUnanimousGolden();
    showVoteToast("🏆✨ UNANIMOUS GOLDEN BUZZER 10/10!");
  });
  socket.on("judge_talk_turn", ({ slotIndex, turnMode, endsAt } = {}) => {
    talkingPhase = true;
    talkingSlotIndex = Number(slotIndex ?? -1);
    if (turnMode) talkTurnMode = turnMode;
    talkTurnEndsAt = Number(endsAt || 0);
    preview3D.applyStageSync({ shot: `judge_${talkingSlotIndex}` });
    updateTalkingTurnBanner();
  });
  socket.on("judge_vote", (v) => preview3D.handleVote(v));
  socket.on("gift_event", (g) => preview3D.handleGift(g));
  socket.on("stage_skip", () => { remoteContestantAmp = 0; remoteContestantSpeaking = false; gameAudio.stopSpeech(); preview3D.resetStage(); updateContestantInfo(null); });
  socket.on("stage_reset", () => { remoteContestantAmp = 0; remoteContestantSpeaking = false; gameAudio.stopSpeech(); preview3D.resetStage(); updateContestantInfo(null); });
  socket.on("stage_snapshot", (st) => { if (!st?.current) updateContestantInfo(null); });
  socket.on("contestant_start", ({ contestant, evaluation }) => updateContestantInfo(contestant, evaluation));
  socket.on("judging_session", ({ active, endsAt, forceGolden10: fg }) => {
    if (active) preview3D.applyStageSync({ shot: "judges_panel" });
    applyJudgingState({ judgingActive: active, judgingEndsAt: endsAt, forceGolden10: fg }, { autoSlide: true });
    if (active && joined && !hasVotedThisRound) drawer.open();
  });

  // v7.1 Game Audio Sync on Guest Phone (TTS Peserta + Built-in/Custom SFX + Stop All!)
  socket.on("stage_tts_play", (tts) => {
    if (!joined || gameAudioMuted || !tts?.text) return;
    gameAudio.speak({
      text: tts.text,
      emotion: tts.emotion || "friendly",
      role: tts.role || "contestant",
      judgeIndex: Number(tts.judgeIndex || 0),
      gender: tts.gender || "male",
      speakerSeed: String(tts.speakerSeed || "")
    }).catch(() => {});
  });
  socket.on("stage_sfx_play", ({ slotId, itemId, score, action } = {}) => {
    if (!joined || gameAudioMuted) return;
    if (action === "stop_all") { gameAudio.stopAllSfx(); return; }
    if (itemId) { gameAudio.playLibraryItem(itemId, { keepOverlap: true, syncBroadcast: false }); return; }
    if (slotId) { gameAudio.playSfx(slotId, { score: score ?? 8, keepOverlap: true, syncBroadcast: false }); }
  });

  // 2-byte binary mouth lip-sync ("m" = judges, "c" = contestant stand-up!)
  socket.on("m", (buf) => {
    const arr = new Uint8Array(buf);
    if (arr.length >= 2) preview3D.setJudgeMouth(arr[0], arr[1] / 255);
  });
  socket.on("c", (buf) => {
    const arr = new Uint8Array(buf);
    if (arr.length >= 2) {
      remoteContestantAmp = arr[0] / 255;
      remoteContestantSpeaking = Boolean(arr[1]);
      preview3D.setContestantMouth(remoteContestantAmp, remoteContestantSpeaking);
    }
  });

  socket.on("judge_join_error", ({ error }) => {
    showFatal(error || "Tidak bisa masuk ke kursi juri.");
    setChip("Ditolak", "err");
  });

  socket.on("judge_joined_ok", (res) => {
    joined = true;
    editingInGame = false;
    mySlotIndex = res.slotIndex ?? 0;
    destroyCustomizer3D();
    $("juri-join-screen")?.classList.add("hidden");
    $("juri-live-screen")?.classList.remove("hidden");
    if ($("juri-seat-badge")) $("juri-seat-badge").textContent = `Juri #${mySlotIndex + 1}`;

    // CRITICAL VOICE-FIRST ORDER: Start WebRTC voice handshake BEFORE heavy 3D shader compilation
    // so SDP/ICE finishes in <100ms instead of stalling behind WebGL init!
    if (wantedMicLive && voice.micActive && voice.localMuted) {
      voice.setMuted(false);
    }
    for (const p of (res.peers || [])) {
      if (p.socketId && p.socketId !== socket.id) {
        voice.connectToPeer(p.socketId, { isObs: Boolean(p.isObs) });
      }
    }

    syncRoom(res.room);
    updateContestantInfo(res.currentContestant);
    if (res.room?.judgingActive) drawer.open();
    else drawer.close({ instant: true });

    // Give WebRTC SDP/ICE/DTLS a 240ms voice-first window before synchronous 3D shader compilation!
    setTimeout(() => {
      preview3D.mount();
      if (res.room) preview3D.syncRoom(res.room);
      if (res.currentContestant) preview3D.syncContestant(res.currentContestant);
    }, 240);
  });

  socket.on("judge_left_ok", ({ room }) => {
    joined = false;
    wantsSeated = false;
    wantedMicLive = false;
    editingInGame = false;
    mySlotIndex = -1;
    voice.setMuted(true);
    drawer.close({ instant: true });
    $("juri-live-screen")?.classList.add("hidden");
    $("juri-join-screen")?.classList.remove("hidden");
    $("btn-juri-cancel-edit")?.classList.add("hidden");
    if ($("btn-juri-join")) $("btn-juri-join").textContent = "🚀 Masuk ke Kursi Juri!";
    mountCustomizer3D();
    setChip("Terhubung", "live");
    syncRoom(room);
  });

  socket.on("judge_kicked", ({ reason }) => {
    joined = false;
    wantsSeated = false;
    wantedMicLive = false;
    voice.stopAll();
    showFatal(reason || "Anda dikeluarkan dari kursi juri oleh Host LIVE.");
    setChip("Dikeluarkan", "err");
  });

  socket.on("stage_peer_ready", ({ stageSocketId, isObs }) => {
    if (joined && stageSocketId && stageSocketId !== socket.id) {
      voice.connectToPeer(stageSocketId, { isObs: Boolean(isObs) });
    }
  });
  socket.on("rtc_peers_list", ({ peers }) => {
    if (!joined) return;
    for (const p of (peers || [])) {
      if (p.socketId && p.socketId !== socket.id) {
        voice.connectToPeer(p.socketId, { isObs: Boolean(p.isObs) });
      }
    }
  });
  socket.on("rtc_peer_joined", ({ socketId, isObs }) => {
    if (joined && socketId && socketId !== socket.id) {
      voice.connectToPeer(socketId, { isObs: Boolean(isObs) });
    }
  });
  socket.on("rtc_signal", async ({ fromSocketId, signal }) => {
    await voice.handleSignal(fromSocketId, signal);
  });
  socket.on("rtc_peer_left", ({ socketId }) => {
    voice.removePeer(socketId);
  });
}

// --- Bind Guest Events ---
$("btn-juri-join")?.addEventListener("click", async () => {
  // CRITICAL MOBILE AUTOPLAY UNLOCK: Unlock Game AudioContext + Voice AudioContext on Join tap!
  gameAudio.setBgmScene("stage");
  gameAudio.setMuted(gameAudioMuted);
  gameAudio.unlock();
  voice.ensureAudioContext();
  voice.resumeAllRemoteAudio();

  const name = $("juri-name-inp")?.value.trim() || "JURI TAMU";
  if (editingInGame && joined) {
    socket?.emit("judge_update", {
      name,
      avatarId: selectedAvatarId,
      appearance: { ...myAppearance }
    });
    editingInGame = false;
    destroyCustomizer3D();
    $("juri-join-screen")?.classList.add("hidden");
    $("juri-live-screen")?.classList.remove("hidden");
    showVoteToast("✅ Karakter 3D diperbarui live!");
    return;
  }

  // 1-CLICK MIC ACTIVATION: Request browser microphone permission right inside Join click gesture (HTTPS/localhost)!
  wantsSeated = true;
  lastJoinName = name;
  const autoMic = $("juri-automic-chk")?.checked !== false;
  if (autoMic) wantedMicLive = true;
  if (autoMic && !isInsecureNonLocalhost() && !voice.micActive) {
    voice.startMic().then((r) => {
      if (r?.ok) socket?.emit("rtc_request_peers");
    }).catch(() => {});
  }

  socket?.emit("judge_join", {
    isHost: false,
    roomCode: ROOM_CODE,
    token: INVITE_TOKEN,
    name,
    roleTitle: "Juri Tamu",
    avatarId: selectedAvatarId,
    appearance: { ...myAppearance }
  });
});

// In-Game Edit Character & Name without leaving seat!
$("btn-juri-edit-char")?.addEventListener("click", () => {
  editingInGame = true;
  if ($("juri-cust-heading")) $("juri-cust-heading").textContent = "🎨 Edit Karakter & Nama (Tanpa Keluar)";
  if ($("btn-juri-join")) $("btn-juri-join").textContent = "💾 Simpan Perubahan Live";
  $("btn-juri-cancel-edit")?.classList.remove("hidden");
  $("juri-live-screen")?.classList.add("hidden");
  $("juri-join-screen")?.classList.remove("hidden");
  renderCustomizerUI();
  requestAnimationFrame(() => mountCustomizer3D());
});

$("btn-juri-cancel-edit")?.addEventListener("click", () => {
  editingInGame = false;
  destroyCustomizer3D();
  $("juri-join-screen")?.classList.add("hidden");
  $("juri-live-screen")?.classList.remove("hidden");
});

$("btn-juri-game-audio")?.addEventListener("click", () => {
  gameAudioMuted = !gameAudioMuted;
  gameAudio.setMuted(gameAudioMuted);
  const b = $("btn-juri-game-audio");
  if (b) b.textContent = gameAudioMuted ? "🔇" : "🔊";
  showVoteToast(gameAudioMuted ? "🔇 Suara Game di HP Dimatikan" : "🔊 Suara Game di HP Aktif!");
});

async function triggerJuriMicAction(forceStart = false) {
  voice.resumeAllRemoteAudio();
  if (isInsecureNonLocalhost()) {
    let pub = String(latestRoomUrls.juriPublicUrl || "");
    if (!pub.startsWith("https://")) {
      try {
        const info = await fetch("/api/access-info").then((r) => r.json());
        if (info?.urls) {
          updateSecureMicUpgradeBanner(info.urls, { autoRedirect: false });
          pub = String(info.urls.juriPublicUrl || "");
        }
      } catch (_) {}
    }
    if (pub.startsWith("https://")) {
      showVoteToast("🔒 Membuka koneksi HTTPS Aman agar Mic aktif...");
      setTimeout(() => { window.location.href = pub; }, 260);
      return;
    }
  }
  const res = forceStart ? await voice.startMic() : await voice.toggleMute();
  if (res?.ok && voice.micActive && !voice.localMuted) {
    $("juri-mic-err")?.classList.add("hidden");
    socket?.emit("rtc_request_peers");
    showVoteToast("🎙️ Mic ON • Suara terkirim ke Panggung & Juri lain (Mix-Minus)");
  }
}

$("btn-juri-mic")?.addEventListener("click", () => triggerJuriMicAction(false));
$("btn-juri-mic-retry")?.addEventListener("click", () => triggerJuriMicAction(true));

// Unlock remote WebRTC audio playback on ANY tap/click/key so guest hears other judges & host cleanly!
window.addEventListener("pointerdown", () => voice.resumeAllRemoteAudio(), { passive: true });
window.addEventListener("keydown", () => voice.resumeAllRemoteAudio(), { passive: true });

$("btn-juri-leave")?.addEventListener("click", () => {
  voice.setMuted(true);
  socket?.emit("judge_leave");
});

$("btn-juri-talk-done")?.addEventListener("click", () => {
  socket?.emit("judge_talk_done", {});
  showVoteToast("✅ Giliran komentar selesai!");
});

// Local Per-Device Graphics Settings Modal (Saved in localStorage — never touches Host/other judges!)
bindLocalGfxModal({
  openBtn: $("btn-juri-gfx"),
  modalEl: $("juri-gfx-modal"),
  closeBtn: $("btn-juri-gfx-close"),
  presetRow: $("juri-gfx-preset-row"),
  chkShadows: $("chk-juri-shadows"),
  chkBloom: $("chk-juri-bloom"),
  chkDof: $("chk-juri-dof"),
  chkRefl: $("chk-juri-refl"),
  chkMotionBlur: $("chk-juri-mblur"),
  badgeEl: $("juri-gfx-badge"),
  onChange: (prefs) => {
    preview3D.applyLocalGfx(prefs);
    showVoteToast(`⚙️ Grafik Lokal: ${prefs.graphicsQuality.toUpperCase()}`);
  }
});

renderCustomizerUI();
renderStrictJudgingDrawer();
mountCustomizer3D();
connectSocket();
