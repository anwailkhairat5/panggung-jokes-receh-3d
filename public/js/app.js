// Panggung Jokes Receh 3D v6 — Final All-in-One 1-Page SPA Game Controller
// Main Menu 3D -> 360° Character Customizer -> Stage -> Strict 3-Stage Judge Flow -> 9-Tier Gift Sultan Engine
// Live ElevenLabs Credit Monitor + Dual-TTS + Velocity Motion Blur + Audio-Only WebRTC + <5ms Binary Lip-Sync

import { ComedyStage3D } from "./scene3d.js";
import { ComedyAudioEngine } from "./audio.js";
import { LiveMicVoiceEngine } from "./rtcVoice.js";
import { CharacterCustomizer3D, buildDefaultAppearance } from "./customizer3d.js";
import { JUDGE_AVATAR_PRESETS } from "./characters.js";
import { AudioLibraryCutterUI } from "./audioCutter.js?v=837";
import {
  JUDGES_ROSTER,
  JUDGE_CHARACTER_CATALOG,
  CUSTOMIZER_OPTIONS,
  JUDGE_EXPRESSION_BUTTONS,
  VERDICT_META,
  SIMULATOR_JOKE_SAMPLES,
  AUDIO_EVENT_SLOTS,
  mapScoreToJudgeExpression,
  resolveEffectiveAiJudges
} from "./comedyPresets.js?v=837";

const params = new URLSearchParams(window.location.search);
const IS_OBS = params.get("obs") === "1";
const IS_DESKTOP = params.get("desktop") === "1";
const DEBUG_POSE = params.get("debugPose") || "";

if (IS_OBS) document.body.classList.add("obs-mode");

const canvas = document.getElementById("scene-canvas");
const stage = new ComedyStage3D(canvas, {
  obsMode: IS_OBS,
  debugPose: Boolean(DEBUG_POSE)
});
const audio = new ComedyAudioEngine();

let appConfig = {};
const OBS_LAYOUT_TARGETS = {
  topBanner: { id: "broadcast-pill", label: "Banner Atas" },
  liveFeed: { id: "live-proof-feed", label: "Live Feed" },
  jokeCard: { id: "joke-card", label: "Kartu Jokes" },
  judgeSpeech: { id: "judge-speech-box", label: "Dialog Juri" },
  scoreboard: { id: "scoreboard-hud", label: "Papan Skor" },
  giftAlert: { id: "gift-alert", label: "Alert Gift" },
  followAlert: { id: "follow-alert", label: "Alert Follow" }
};
let selectedObsLayoutKey = "topBanner";
let _obsLayoutSaveTimer = null;
let _obsDummyPreviewActive = false;
let audioLibraryState = { items: [], assignments: {}, giftNameMap: {} };
let serverAudioSlots = AUDIO_EVENT_SLOTS;
let audioCutterUI = null;
let socket = null;
let clientBuildId = null;
let obsCount = 0;
let activeShowToken = 0;
let appScreen = (IS_OBS || DEBUG_POSE) ? "stage" : "main_menu"; // "main_menu" | "stage"
let latestStageState = { queue: [], current: null, stats: {}, leaderboard: [], sultanHallOfFame: [], paused: false };
let liveRoomState = {
  mode: "live_panel",
  roomCode: "RC-LIVE",
  judgingActive: false,
  judgingEndsAt: 0,
  forceGolden10: false,
  talkingPhase: false,
  talkingSlotIndex: -1,
  urls: {},
  judges: []
};

let pcHostSeatedSlot = -1;
let pcHostAppearance = buildDefaultAppearance("bang_budi");
let pcHostAvatarId = "bang_budi";
let pcHostName = "HOST UTAMA";
let pcHostRole = "Host Utama";

let customizerEngine = null;
let customizerMode = "join"; // "join" | "edit"
let custTempAvatarId = "bang_budi";
let custTempAppearance = buildDefaultAppearance("bang_budi");

let pendingManualEntryId = null;
let verdictWaitResolver = null;
let liveRoundFinishResolver = null;
let phaseTimerInterval = null;
let lastRenderedHostQr = "";
let lastRenderedJuriQr = "";
let qrLocalUseHttps = true;

const $ = (id) => document.getElementById(id);

const unlockBanner = $("audio-unlock-banner");
const btnUnlockAudio = $("btn-unlock-audio");
const jokeCard = $("joke-card");
const jokeAvatar = $("joke-avatar");
const jokeMeta = $("joke-meta");
const jokeSetupEl = $("joke-setup");
const jokePunchlineEl = $("joke-punchline");
const jokeVipBadge = $("joke-vip-badge");

const judgeSpeechBox = $("judge-speech-box");
const judgeContextChip = $("judge-context-chip");
const judgeSpeakerName = $("judge-speaker-name");
const judgeSpeakerRole = $("judge-speaker-role");
const judgeReplyText = $("judge-reply-text");
const judgeSpeakingWave = $("judge-speaking-wave");

const scoreBoardHud = $("scoreboard-hud");
const scoreTrioGrid = $("score-trio-grid");
const scoreMeterFill = $("score-meter-fill");
const scoreTotalText = $("score-total-text");
const scoreVerdictBanner = $("score-verdict-banner");

const giftAlert = $("gift-alert");
const giftAlertTitle = $("gift-alert-title");
const giftAlertSub = $("gift-alert-sub");
const followAlert = $("follow-alert");
const followAlertAvatar = $("follow-alert-avatar");
const followAlertTitle = $("follow-alert-title");
const followAlertSub = $("follow-alert-sub");

// ============================================================================
// WEBRTC AUDIO-ONLY P2P ENGINE (Receives HP Judges + Sends PC Host Mic!)
// Anti-Echo Rule: When OBS (?obs=1) is connected on the same PC, OBS plays remote voices cleanly
// (receiveOnly: true) while Desktop mutes remote playback by default so voices NEVER double/echo!
// ============================================================================
const voiceEngine = new LiveMicVoiceEngine({
  myPeerId: () => socket?.id || null,
  sendSignal: (targetSocketId, signal) => socket?.emit("rtc_signal", { targetSocketId, signal }),
  shouldPlayRemoteAudio: () => IS_OBS || obsCount === 0 || Boolean(appConfig.desktopMonitorVoiceWithObs),
  receiveOnly: IS_OBS,
  antiEchoDuck: !IS_OBS,
  onLocalMouth: (amp, speaking, shouldRelay) => {
    if (pcHostSeatedSlot >= 0) {
      stage.setLiveJudgeMouth(pcHostSeatedSlot, amp, speaking);
    }
    if (shouldRelay && socket?.connected && pcHostSeatedSlot >= 0) {
      const byte = Math.max(0, Math.min(255, Math.round(amp * 255)));
      socket.emit("m", new Uint8Array([byte]));
    }
  },
  onStatusChange: ({ micActive, muted, error }) => {
    const btn = $("btn-pc-mic");
    if (btn) {
      const on = micActive && !muted;
      const full = btn.querySelector(".lbl-full");
      const short = btn.querySelector(".lbl-short");
      if (full) full.textContent = on ? "Mic ON" : "Mic Mati";
      if (short) short.textContent = on ? "Mic ON" : "Mic";
      if (!full && !short) btn.textContent = on ? "🎙️ Mic ON" : "🎙️ Mic Mati";
      btn.classList.toggle("mic-on", on);
      btn.classList.toggle("mic-off", !on);
    }
    if (socket?.connected && pcHostSeatedSlot >= 0) {
      socket.emit("judge_update", { isHost: true, muted: !micActive || muted });
    }
    if (error) showGiftToast({ title: "🎙️ Info Mikrofon", subtitle: error });
  }
});

// Lightweight JSON Stage Sync (< 90 bytes per camera/mood event — Native Local HD 3D on /host & /juri!)
function emitStageSync(partial = {}) {
  if (!socket?.connected) return;
  if (!IS_OBS && obsCount > 0) return;
  socket.emit("stage_sync", partial);
}
stage.onPerfSample = (perf) => {
  if (IS_OBS && socket?.connected) socket.emit("obs_perf", perf);
};
stage.onShotChanged = (shot) => emitStageSync({ shot });
const origSetCameraShot = stage.setCameraShot.bind(stage);
stage.setCameraShot = (shotName, opts = {}) => {
  origSetCameraShot(shotName, opts);
  if (!opts._fromSync) emitStageSync({ shot: shotName });
};
const origSetStageMood = stage.setStageMood.bind(stage);
stage.setStageMood = (colorHex, opts = {}) => {
  origSetStageMood(colorHex, opts);
  emitStageSync({ mood: colorHex, chaos: Boolean(opts?.chaos) });
};

function syncMirrorMute() {
  const shouldMute = !IS_OBS && obsCount > 0;
  audio.setMuted(shouldMute);
  stage.setObsConnected(shouldMute);
  voiceEngine.syncRemotePlaybackMute();
  $("mirror-mode-pill")?.classList.toggle("hidden", !shouldMute);
}

function unlockAllAudio() {
  audio.unlock();
  voiceEngine.ensureAudioContext();
  voiceEngine.resumeAllRemoteAudio();
  unlockBanner?.classList.add("hidden");
}
btnUnlockAudio?.addEventListener("click", unlockAllAudio);
window.addEventListener("pointerdown", unlockAllAudio, { once: true });
window.addEventListener("pointerdown", () => voiceEngine.resumeAllRemoteAudio(), { passive: true });
window.addEventListener("keydown", () => voiceEngine.resumeAllRemoteAudio(), { passive: true });

if (IS_OBS || DEBUG_POSE) {
  unlockBanner?.classList.add("hidden");
  audio.unlock();
}

const DESKTOP_SAFE_HUD_KEY = "pjr_desktop_safe_hud_v1";
const DESKTOP_SAFE_DOCK_KEY = "pjr_desktop_safe_dock_v1";
const DESKTOP_SAFE_QUEUE_KEY = "pjr_desktop_safe_queue_v1";
const HUD_HIDDEN_KEY = "pjr_hud_hidden_v1";

function readLocalBool(key, fallback = false) {
  try {
    const v = localStorage.getItem(key);
    if (v === "1" || v === "true") return true;
    if (v === "0" || v === "false") return false;
  } catch (_) {}
  return fallback;
}

// ============================================================================
// SPA ROUTING: MAIN MENU 3D <-> IN-GAME STAGE (ZERO NEW TABS!)
// ============================================================================
function setAppScreen(nextScreen) {
  appScreen = IS_OBS ? "stage" : nextScreen;
  const inMenu = appScreen === "main_menu" && !IS_OBS && !DEBUG_POSE;

  document.body.classList.toggle("in-main-menu", inMenu);
  $("main-menu-overlay")?.classList.toggle("hidden", !inMenu);
  $("ingame-corner-bar")?.classList.toggle("hidden", inMenu || IS_OBS || Boolean(DEBUG_POSE));
  $("ingame-corner-right")?.classList.toggle("hidden", inMenu || IS_OBS || Boolean(DEBUG_POSE));
  $("host-queue-drawer")?.classList.toggle("hidden", inMenu || IS_OBS || Boolean(DEBUG_POSE));
  $("live-proof-feed")?.classList.toggle("hidden", inMenu || Boolean(DEBUG_POSE) || appConfig.showLiveActivityFeed === false);
  $("joke-cta-ticker")?.classList.toggle("hidden", inMenu || Boolean(DEBUG_POSE));
  $("pc-host-dock")?.classList.toggle("hidden", inMenu || IS_OBS || Boolean(DEBUG_POSE));
  $("stage-hud-top")?.classList.toggle("hidden", inMenu);
  if (inMenu) document.body.classList.remove("hud-hidden");
  else applyDesktopSafeHudState();
  applyObsUiLayout(appConfig.obsUiLayout || {});
  stage.setMenuOrbitMode(inMenu);
  audio.setBgmScene(inMenu ? "menu" : "stage");
}

// Broadcast Master Stage SFX triggers to Guest Judge phones (/juri) automatically!
audio.onSfxTriggered = ({ slotId, itemId, score }) => {
  if (!socket?.connected) return;
  if (!IS_OBS && obsCount > 0) return;
  socket.emit("stage_sfx_play", { slotId, itemId, score });
};

// Auto-refresh ElevenLabs credit balance right after every ElevenLabs TTS finishes playing (Host Desktop only!)
let _elCreditRefreshTimer = null;
function scheduleElevenLabsCreditsRefresh(delayMs = 450) {
  if (IS_OBS || DEBUG_POSE) return;
  clearTimeout(_elCreditRefreshTimer);
  _elCreditRefreshTimer = setTimeout(() => {
    fetch("/api/elevenlabs/credits")
      .then((r) => r.json())
      .then((info) => renderElevenLabsCredits(info))
      .catch(() => {});
  }, delayMs);
}
audio.onElevenLabsSpeechEnded = () => scheduleElevenLabsCreditsRefresh(350);

// Start in Main Menu 3D unless ?obs=1 or ?debugPose
setAppScreen((IS_OBS || DEBUG_POSE) ? "stage" : "main_menu");

// ============================================================================
// LIVE ANTI-PRE-RECORDED TELEMETRY (Clock + Real Audio Spectrum Visualizer)
// ============================================================================
const sessionStartedAt = Date.now();
const vizCanvas = $("live-audio-viz");
const vizCtx = vizCanvas ? vizCanvas.getContext("2d") : null;
const vizBarCount = 24;
const vizSmooth = new Float32Array(vizBarCount);

function drawLiveAudioVisualizer() {
  if (!vizCtx || !vizCanvas) return;
  const w = vizCanvas.width;
  const h = vizCanvas.height;
  vizCtx.clearRect(0, 0, w, h);

  const ttsBars = audio.getSpectrumBars(vizBarCount);
  const rtcBars = voiceEngine.getCombinedSpectrumBars(vizBarCount);
  const t = performance.now() / 1000;

  let mouthPeak = 0;
  for (let k = 0; k < 3; k++) {
    if ((stage.liveJudgeMouths?.[k] || 0) > mouthPeak) mouthPeak = stage.liveJudgeMouths[k];
  }

  const gap = 3;
  const barW = Math.max(3, (w - gap * (vizBarCount + 1)) / vizBarCount);
  const grad = vizCtx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, "#38bdf8");
  grad.addColorStop(0.55, "#fbbf24");
  grad.addColorStop(1, "#f43f5e");
  vizCtx.fillStyle = grad;

  for (let i = 0; i < vizBarCount; i++) {
    const ambient = 0.08 + 0.07 * Math.abs(Math.sin(t * 2.6 + i * 0.44) * Math.cos(t * 1.19 + i * 0.31));
    const liveSim = mouthPeak > 0.05 ? mouthPeak * (0.45 + 0.52 * Math.abs(Math.sin(t * 14.2 + i * 0.58))) : 0;
    const target = Math.min(1, Math.max(ambient, ttsBars[i] || 0, rtcBars[i] || 0, liveSim));
    vizSmooth[i] += (target - vizSmooth[i]) * (target > vizSmooth[i] ? 0.55 : 0.22);

    const bh = Math.max(3, vizSmooth[i] * (h - 4));
    const x = gap + i * (barW + gap);
    const y = h - bh - 2;
    vizCtx.beginPath();
    vizCtx.roundRect(x, y, barW, bh, 2);
    vizCtx.fill();
  }
}

function updateLiveClock() {
  const clockEl = $("live-clock");
  if (!clockEl) return;
  const elapsedSec = Math.floor((Date.now() - sessionStartedAt) / 1000);
  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const ss = String(elapsedSec % 60).padStart(2, "0");
  const now = new Date();
  const dateStr = now.toLocaleDateString("id-ID", { day: "2-digit", month: "short" });
  const timeStr = now.toLocaleTimeString("id-ID", { hour12: false });
  clockEl.textContent = `${dateStr} • ${timeStr} • ${mm}:${ss}`;
}

// Anti-Reproduced LIVE Proof Feed (Real-time incoming TikTok Chat/Like/Gift stream!)
const liveProofFeedBuffer = [];
function renderLiveProofFeed() {
  const wrap = $("live-proof-feed");
  const listEl = $("lpf-items");
  if (!wrap || !listEl) return;
  const inMenu = appScreen === "main_menu" && !IS_OBS && !DEBUG_POSE;
  wrap.classList.toggle("hidden", inMenu || Boolean(DEBUG_POSE) || appConfig.showLiveActivityFeed === false);
  if (liveProofFeedBuffer.length === 0) {
    listEl.innerHTML = `<div class="lpf-row muted">💬 Ketik jokes recehmu di komentar untuk langsung naik panggung!</div>`;
    return;
  }
  const latest = liveProofFeedBuffer.slice(-3);
  listEl.innerHTML = latest.map((it) => {
    const ts = new Date(it.ts || Date.now()).toLocaleTimeString("id-ID", { hour12: false });
    const u = escapeHtml(it.user || "penonton");
    const t = escapeHtml(it.text || "");
    if (it.kind === "gift") {
      return `<div class="lpf-row gift"><span class="lpf-ts">${ts}</span>🎁 <span class="lpf-u">@${u}</span> kirim ${t} (+${Number(it.coins || 1)}🪙)</div>`;
    }
    if (it.kind === "like") {
      return `<div class="lpf-row like"><span class="lpf-ts">${ts}</span>❤️ <span class="lpf-u">@${u}</span> ${t}</div>`;
    }
    if (it.kind === "follow") {
      return `<div class="lpf-row follow"><span class="lpf-ts">${ts}</span>🎉 <span class="lpf-u">@${u}</span> ${t}</div>`;
    }
    if (it.kind === "join") {
      return `<div class="lpf-row"><span class="lpf-ts">${ts}</span>👋 <span class="lpf-u">@${u}</span> ${t}</div>`;
    }
    return `<div class="lpf-row"><span class="lpf-ts">${ts}</span>💬 <span class="lpf-u">@${u}</span>: ${t}</div>`;
  }).join("");
}

function pushLiveProofItem(item) {
  if (!item) return;
  liveProofFeedBuffer.push(item);
  while (liveProofFeedBuffer.length > 6) liveProofFeedBuffer.shift();
  renderLiveProofFeed();
}

function updateLiveProofStats(st = {}) {
  if ($("lpf-viewers") && st.viewerCount !== undefined) {
    $("lpf-viewers").textContent = `👁️ ${Number(st.viewerCount || 0).toLocaleString("id-ID")}`;
  }
  if ($("lpf-likes") && st.totalLikes !== undefined) {
    $("lpf-likes").textContent = `❤️ ${Number(st.totalLikes || 0).toLocaleString("id-ID")}`;
  }
}

function setJudgeContextChip(viewerHandle = "", viewerJoke = "") {
  if (!judgeContextChip) return;
  const cleanHandle = String(viewerHandle || "").trim();
  const cleanJoke = String(viewerJoke || "").trim();
  if (!cleanHandle && !cleanJoke) {
    judgeContextChip.classList.add("hidden");
    return;
  }
  const shortJoke = cleanJoke.length > 48 ? `${cleanJoke.slice(0, 48)}…` : cleanJoke;
  judgeContextChip.innerHTML = `💬 Menanggapi <strong>${escapeHtml(cleanHandle || "Penonton")}</strong>${shortJoke ? `: "${escapeHtml(shortJoke)}"` : ""}`;
  judgeContextChip.classList.remove("hidden");
}
setInterval(updateLiveClock, 500);
updateLiveClock();

let currentSpeakingRole = "none";
let mirrorSpeakingRole = "none";
let mirrorSpeakingAmp = 0;
let lastContestantLipSentMs = 0;
let lastContestantLipByte = -1;
let lastContestantWasSpeaking = false;
let lastMasterLipSentMs = 0;
let lastMasterLipRole = "none";
let lastMasterLipAmp = 0;
let editingBotJudgeIdx = 0;

function isShowMaster() {
  return IS_OBS || obsCount === 0;
}

function getActiveAiRoster() {
  return resolveEffectiveAiJudges(appConfig.customAiJudges);
}

function emitShowCue(cue = {}) {
  if (!socket?.connected || !isShowMaster()) return;
  socket.emit("show_cue", cue);
}

function animBridgeLoop() {
  const masterNow = isShowMaster();
  const amp = masterNow ? audio.getLipSyncAmplitude() : mirrorSpeakingAmp;
  const effRole = masterNow ? currentSpeakingRole : mirrorSpeakingRole;
  stage.setSpeaking(effRole, amp);

  const nowMs = performance.now();
  // 1) Relay 30Hz Master Lip-Sync (contestant AND AI judges!) to Desktop Mirror so mouths match frame-for-frame!
  if (socket?.connected && masterNow) {
    const activeAmp = (currentSpeakingRole !== "none" && audio.isSpeaking) ? amp : 0;
    const activeRole = activeAmp > 0.01 ? currentSpeakingRole : "none";
    if (
      (nowMs - lastMasterLipSentMs >= 33 && (Math.abs(activeAmp - lastMasterLipAmp) >= 0.02 || activeRole !== lastMasterLipRole)) ||
      (activeRole === "none" && lastMasterLipRole !== "none")
    ) {
      lastMasterLipSentMs = nowMs;
      lastMasterLipRole = activeRole;
      lastMasterLipAmp = activeAmp;
      socket.volatile.emit("master_lipsync", { role: activeRole, amp: Number(activeAmp.toFixed(3)) });
    }
  }

  // 2) Real-Time 30Hz Binary Contestant Mouth Lip-Sync Relay ("c") -> /juri & /host!
  if (socket?.connected && masterNow) {
    const isContestantNow = currentSpeakingRole === "contestant" && audio.isSpeaking;
    const byte = isContestantNow ? Math.max(0, Math.min(255, Math.round(amp * 255))) : 0;
    if (
      (isContestantNow && (nowMs - lastContestantLipSentMs >= 33) && Math.abs(byte - lastContestantLipByte) >= 4) ||
      (!isContestantNow && (lastContestantWasSpeaking || lastContestantLipByte > 0))
    ) {
      lastContestantLipSentMs = nowMs;
      lastContestantLipByte = byte;
      lastContestantWasSpeaking = isContestantNow;
      socket.volatile.emit("c", new Uint8Array([byte, isContestantNow ? 1 : 0]));
    }
  }

  if (judgeSpeakingWave) {
    const judgeTalkingNow = masterNow
      ? (audio.isSpeaking && currentSpeakingRole.startsWith("judge_"))
      : (mirrorSpeakingAmp > 0.04 && mirrorSpeakingRole.startsWith("judge_"));
    judgeSpeakingWave.classList.toggle("hidden", !judgeTalkingNow);
  }
  drawLiveAudioVisualizer();
  requestAnimationFrame(animBridgeLoop);
}
requestAnimationFrame(animBridgeLoop);

function sleep(ms, token = null) {
  return new Promise((resolve) => {
    const start = performance.now();
    const check = () => {
      if (token !== null && token !== activeShowToken) return resolve(false);
      if (performance.now() - start >= ms) return resolve(true);
      setTimeout(check, 40);
    };
    check();
  });
}

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m]));
}

function setResponsiveTextClass(el, text) {
  if (!el) return;
  el.classList.remove("is-long", "is-xlong");
  const len = String(text || "").length;
  if (len > 115) el.classList.add("is-xlong");
  else if (len > 62) el.classList.add("is-long");
}

function showFollowToast({ username = "penonton", nickname = "", avatar = "" } = {}) {
  if (!followAlert) return;
  const handle = `@${String(username || nickname || "penonton").replace(/^@/, "")}`;
  const display = nickname && nickname.toLowerCase() !== String(username || "").toLowerCase()
    ? `${nickname} (${handle})`
    : handle;
  if (followAlertAvatar) {
    const initChar = escapeHtml((nickname || username || "F").trim().charAt(0).toUpperCase() || "F");
    const src = avatar && /^https?:\/\//i.test(avatar) ? `/api/avatar-proxy?url=${encodeURIComponent(avatar)}` : "";
    followAlertAvatar.innerHTML = src
      ? `<span>${initChar}</span><img src="${src}" alt="" onerror="this.remove();" />`
      : `<span>${initChar}</span>`;
  }
  if (followAlertTitle) followAlertTitle.textContent = `🎉 ${display} BARU FOLLOW!`;
  if (followAlertSub) followAlertSub.textContent = "Makasih sudah follow! Kirim jokes recehmu di komentar!";
  followAlert.classList.remove("hidden");
  clearTimeout(showFollowToast._t);
  showFollowToast._t = setTimeout(() => followAlert.classList.add("hidden"), 3800);
}

function showGiftToast({ title, subtitle, godTier = false }) {
  if (appConfig.hideGiftAlertInObs && IS_OBS) return;
  if (!giftAlert) return;
  giftAlertTitle.textContent = title || "🎁 GIFT LIVE!";
  giftAlertSub.textContent = subtitle || "";
  giftAlert.classList.toggle("sultan-overdrive", Boolean(godTier));
  giftAlert.classList.remove("hidden");
  clearTimeout(showGiftToast._t);
  showGiftToast._t = setTimeout(() => giftAlert.classList.add("hidden"), godTier ? 5200 : 3800);
}

function hideStageOverlays() {
  jokeCard?.classList.add("hidden");
  jokeCard?.classList.remove("sultan-vip-frame", "sultan-god-frame");
  judgeSpeechBox?.classList.add("hidden");
  scoreBoardHud?.classList.add("hidden");
  scoreVerdictBanner?.classList.add("hidden");
  $("stage-phase-banner")?.classList.add("hidden");
}

function renderAvatarChip(el, nickname, avatarUrl) {
  if (!el) return;
  if (avatarUrl) {
    const src = /^https?:\/\//i.test(avatarUrl) ? `/api/avatar-proxy?url=${encodeURIComponent(avatarUrl)}` : avatarUrl;
    el.innerHTML = `<img src="${src}" alt="" />`;
  } else {
    el.textContent = String(nickname || "P").slice(0, 1).toUpperCase();
  }
}

function applyDesktopSafeHudState() {
  if (IS_OBS || DEBUG_POSE) {
    document.body.classList.remove("desktop-safe-hud", "desktop-safe-show-dock", "desktop-safe-show-queue");
    return;
  }
  const safeOn = typeof appConfig?.desktopSafeHud === "boolean"
    ? appConfig.desktopSafeHud
    : readLocalBool(DESKTOP_SAFE_HUD_KEY, false);
  const showDock = typeof appConfig?.desktopSafeShowDock === "boolean"
    ? appConfig.desktopSafeShowDock
    : readLocalBool(DESKTOP_SAFE_DOCK_KEY, false);
  const showQueue = typeof appConfig?.desktopSafeShowQueue === "boolean"
    ? appConfig.desktopSafeShowQueue
    : readLocalBool(DESKTOP_SAFE_QUEUE_KEY, true);

  document.body.classList.toggle("desktop-safe-hud", Boolean(safeOn));
  document.body.classList.toggle("desktop-safe-show-dock", Boolean(showDock));
  document.body.classList.toggle("desktop-safe-show-queue", Boolean(showQueue));
  $("lbl-desktop-safe-hud")?.classList.toggle("active", Boolean(safeOn));

  if ($("chk-desktop-safe-hud")) $("chk-desktop-safe-hud").checked = Boolean(safeOn);
  if ($("chk-desktop-safe-hud-bar")) $("chk-desktop-safe-hud-bar").checked = Boolean(safeOn);
  if ($("chk-desktop-safe-hud-hover")) $("chk-desktop-safe-hud-hover").checked = Boolean(safeOn);
  if ($("chk-desktop-safe-show-dock")) $("chk-desktop-safe-show-dock").checked = Boolean(showDock);
  if ($("chk-desktop-safe-show-queue")) $("chk-desktop-safe-show-queue").checked = Boolean(showQueue);

  if (appScreen !== "main_menu") {
    const savedHidden = !safeOn && readLocalBool(HUD_HIDDEN_KEY, false);
    document.body.classList.toggle("hud-hidden", savedHidden);
  }
  const pill = $("live-judge-pill");
  if (pill && liveRoomState?.mode !== "live_panel") {
    pill.textContent = safeOn ? "3 JURI LIVE" : "3 JURI AI";
  }
  try { renderHostQueueDrawer(); } catch (_) {}
}

function setDesktopSafeHud(enabled) {
  const val = Boolean(enabled);
  try { localStorage.setItem(DESKTOP_SAFE_HUD_KEY, val ? "1" : "0"); } catch (_) {}
  if (val) {
    try { localStorage.setItem(HUD_HIDDEN_KEY, "0"); } catch (_) {}
    document.body.classList.remove("hud-hidden");
  }
  saveConfigPatch({ desktopSafeHud: val });
  applyDesktopSafeHudState();
}

function setDesktopSafeShowDock(enabled) {
  const val = Boolean(enabled);
  try { localStorage.setItem(DESKTOP_SAFE_DOCK_KEY, val ? "1" : "0"); } catch (_) {}
  saveConfigPatch({ desktopSafeShowDock: val });
  applyDesktopSafeHudState();
}

function setDesktopSafeShowQueue(enabled) {
  const val = Boolean(enabled);
  try { localStorage.setItem(DESKTOP_SAFE_QUEUE_KEY, val ? "1" : "0"); } catch (_) {}
  saveConfigPatch({ desktopSafeShowQueue: val });
  applyDesktopSafeHudState();
}

function applyViewerDisplayPrefs() {
  const showAv = appConfig.showViewerAvatar !== false;
  const showUser = appConfig.showViewerUsername !== false;
  jokeAvatar?.classList.toggle("hidden", !showAv);
  jokeMeta?.classList.toggle("hidden", !showUser);
  applyDesktopSafeHudState();
}

// ============================================================================
// OBS / TIKTOK LIVE UI SCALE & POSITION LAYOUT MANAGER (Real-Time Synced!)
// ============================================================================
function normalizeObsUiLayout(raw = {}) {
  const out = { previewDummy: Boolean(raw?.previewDummy) };
  for (const key of Object.keys(OBS_LAYOUT_TARGETS)) {
    const it = (raw && typeof raw[key] === "object" && raw[key]) ? raw[key] : {};
    out[key] = {
      scale: Math.max(0.5, Math.min(1.5, Number(it.scale ?? 1) || 1)),
      x: Math.max(-40, Math.min(40, Number(it.x ?? 0) || 0)),
      y: Math.max(-60, Math.min(60, Number(it.y ?? 0) || 0))
    };
  }
  return out;
}

function applyObsUiLayout(rawLayout = appConfig.obsUiLayout) {
  const layout = normalizeObsUiLayout(rawLayout || {});
  document.body.classList.toggle("obs-preview-active", Boolean(layout.previewDummy) && !IS_OBS);
  for (const [key, meta] of Object.entries(OBS_LAYOUT_TARGETS)) {
    const el = $(meta.id);
    if (!el) continue;
    const cfg = layout[key];
    el.style.setProperty("--obs-scale", String(cfg.scale));
    el.style.setProperty("--obs-x", `${cfg.x}cqw`);
    el.style.setProperty("--obs-y", `${cfg.y}cqw`);
    el.classList.toggle("obs-layout-preview", Boolean(layout.previewDummy));
  }

  // Toggle dummy preview cards cleanly so Host can position ALL 6 elements on Desktop & OBS live!
  const wantDummy = Boolean(layout.previewDummy) && (IS_OBS || appScreen !== "main_menu");
  if (wantDummy && !_obsDummyPreviewActive) {
    _obsDummyPreviewActive = true;
    if (jokeCard?.classList.contains("hidden")) {
      jokeCard.dataset.obsDummyShown = "1";
      if (jokeMeta) jokeMeta.textContent = "Contoh Penonton (@contoh_live)";
      if (jokeSetupEl) jokeSetupEl.textContent = "\"Kenapa ayam nyebrang jalan?\"";
      if (jokePunchlineEl) {
        jokePunchlineEl.textContent = "👉 \"Karena mau tes tata letak OBS!\"";
        jokePunchlineEl.classList.remove("hidden");
      }
      jokeCard.classList.remove("hidden");
    }
    if (judgeSpeechBox?.classList.contains("hidden")) {
      judgeSpeechBox.dataset.obsDummyShown = "1";
      setJudgeContextChip("@contoh_live", "Kenapa ayam nyebrang jalan?");
      if (judgeSpeakerName) judgeSpeakerName.textContent = "BANG BUDI";
      if (judgeSpeakerRole) judgeSpeakerRole.textContent = "Si Receh • Skor 9/10";
      if (judgeReplyText) judgeReplyText.textContent = "\"Wkwkwk tata letak OBS-nya udah pas banget nih!\"";
      judgeSpeechBox.classList.remove("hidden");
    }
    if (scoreBoardHud?.classList.contains("hidden")) {
      scoreBoardHud.dataset.obsDummyShown = "1";
      renderScoreboardBoxes([
        { name: "BANG BUDI", score: 9 },
        { name: "BU SINTA", score: 7 },
        { name: "OM DIKA", score: 8 }
      ]);
      if (scoreTotalText) scoreTotalText.textContent = "TOTAL 24/30 • RECEH 80%";
      scoreBoardHud.classList.remove("hidden");
    }
    if (giftAlert?.classList.contains("hidden")) {
      giftAlert.dataset.obsDummyShown = "1";
      if (giftAlertTitle) giftAlertTitle.textContent = "💎 PREVIEW ALERT GIFT";
      if (giftAlertSub) giftAlertSub.textContent = "Geser slider Posisi & Skala untuk mengatur letak alert!";
      giftAlert.classList.remove("hidden");
    }
    if (followAlert?.classList.contains("hidden")) {
      followAlert.dataset.obsDummyShown = "1";
      if (followAlertAvatar) followAlertAvatar.innerHTML = "<span>F</span>";
      if (followAlertTitle) followAlertTitle.textContent = "🎉 @contoh_follower BARU FOLLOW!";
      if (followAlertSub) followAlertSub.textContent = "Preview Alert Follow — geser Posisi & Skala di tab Alert Follow!";
      followAlert.classList.remove("hidden");
    }
  } else if (!wantDummy && _obsDummyPreviewActive) {
    _obsDummyPreviewActive = false;
    for (const el of [jokeCard, judgeSpeechBox, scoreBoardHud, giftAlert, followAlert]) {
      if (el && el.dataset.obsDummyShown === "1") {
        delete el.dataset.obsDummyShown;
        el.classList.add("hidden");
      }
    }
  }
}

function syncObsLayoutEditorControls() {
  const layout = normalizeObsUiLayout(appConfig.obsUiLayout || {});
  const cur = layout[selectedObsLayoutKey] || { scale: 1, x: 0, y: 0 };
  const meta = OBS_LAYOUT_TARGETS[selectedObsLayoutKey] || OBS_LAYOUT_TARGETS.topBanner;

  document.querySelectorAll("#obs-el-tabs .obs-el-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.obsEl === selectedObsLayoutKey);
  });
  if ($("obs-el-active-lbl")) $("obs-el-active-lbl").textContent = meta.label;
  if ($("rng-obs-scale")) $("rng-obs-scale").value = String(cur.scale.toFixed(2));
  if ($("val-obs-scale")) $("val-obs-scale").textContent = `${Math.round(cur.scale * 100)}%`;
  if ($("rng-obs-x")) $("rng-obs-x").value = String(cur.x);
  if ($("val-obs-x")) $("val-obs-x").textContent = `${cur.x > 0 ? "+" : ""}${cur.x}`;
  if ($("rng-obs-y")) $("rng-obs-y").value = String(cur.y);
  if ($("val-obs-y")) $("val-obs-y").textContent = `${cur.y > 0 ? "+" : ""}${cur.y}`;
  if ($("chk-obs-layout-preview")) $("chk-obs-layout-preview").checked = Boolean(layout.previewDummy);
}

function commitObsLayoutChange(nextLayout, immediate = false, { allowResetObs = false } = {}) {
  const ts = Date.now();
  appConfig = { ...appConfig, obsUiLayout: nextLayout, _hostSavedAt: ts };
  persistHostConfigBackup(appConfig, { touchTimestamp: true, allowResetObs });
  applyObsUiLayout(nextLayout);
  syncObsLayoutEditorControls();
  clearTimeout(_obsLayoutSaveTimer);
  const send = () => {
    fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ obsUiLayout: nextLayout, _hostSavedAt: ts })
    }).catch(() => {});
  };
  if (immediate) send();
  else _obsLayoutSaveTimer = setTimeout(send, 85);
}

function renderScoreboardBoxes(list) {
  if (!scoreTrioGrid) return;
  if (!list || list.length === 0) {
    scoreTrioGrid.innerHTML = `<div class="mini-judge"><small>Panel Juri</small><strong>STANDBY</strong></div>`;
    return;
  }
  scoreTrioGrid.innerHTML = list.map((j, idx) => `
    <div class="mini-judge">
      <small>${escapeHtml(j.name || j.shortName || `Juri ${idx + 1}`)}</small>
      <strong id="mini-score-${idx}">${j.score ? j.score : "-"}</strong>
    </div>
  `).join("");
}

function updateSultanHallOfFameBanner(list = []) {
  const el = $("sultan-hof-banner");
  const txt = $("sultan-hof-text");
  if (!el || !txt) return;
  if (!Array.isArray(list) || list.length === 0) {
    el.classList.add("hidden");
    el.classList.remove("is-marquee");
    return;
  }
  const top = list[0];
  const label = `TOP SULTAN: ${top.nickname} (@${top.username} • ${top.coins} Koin)`;
  txt.textContent = label;
  el.classList.toggle("is-marquee", label.length > 34);
  el.classList.remove("hidden");
}

function updatePhaseBannerCountdown() {
  clearInterval(phaseTimerInterval);
  const banner = $("stage-phase-banner");
  const textEl = $("stage-phase-text");
  const timerEl = $("stage-phase-timer");
  const pcTimer = $("pc-judge-countdown");
  const pcTalkTimer = $("pc-talk-timer");

  if (liveRoomState.judgingActive && liveRoomState.judgingEndsAt) {
    banner?.classList.remove("hidden");
    timerEl?.classList.remove("hidden");
    pcTalkTimer?.classList.add("hidden");
    if (textEl) {
      textEl.textContent = liveRoomState.forceGolden10
        ? "🏆 VIP GIFT 100+ — WAJIB GOLDEN 10/10!"
        : "⚖️ SESI PENILAIAN JURI (KAMERA TERKUNCI)";
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((liveRoomState.judgingEndsAt - Date.now()) / 1000));
      if (timerEl) timerEl.textContent = `${rem}s`;
      if (pcTimer) pcTimer.textContent = `${rem} dtk`;
      if (rem <= 0) clearInterval(phaseTimerInterval);
    };
    tick();
    phaseTimerInterval = setInterval(tick, 250);
  } else if (liveRoomState.talkingPhase && liveRoomState.talkingSlotIndex >= 0) {
    const speaker = (liveRoomState.judges || [])[liveRoomState.talkingSlotIndex];
    banner?.classList.remove("hidden");
    if (textEl) textEl.textContent = `🎙️ GILIRAN KOMENTAR JURI #${liveRoomState.talkingSlotIndex + 1}: ${speaker?.name || "JURI"}`;
    if (liveRoomState.turnMode === "auto" && liveRoomState.talkTurnEndsAt) {
      timerEl?.classList.remove("hidden");
      pcTalkTimer?.classList.remove("hidden");
      const tickTurn = () => {
        const rem = Math.max(0, Math.ceil((liveRoomState.talkTurnEndsAt - Date.now()) / 1000));
        if (timerEl) timerEl.textContent = `${rem}s`;
        if (pcTalkTimer) pcTalkTimer.textContent = `${rem} dtk`;
        if (rem <= 0) clearInterval(phaseTimerInterval);
      };
      tickTurn();
      phaseTimerInterval = setInterval(tickTurn, 250);
    } else {
      timerEl?.classList.add("hidden");
      pcTalkTimer?.classList.add("hidden");
    }
  } else {
    banner?.classList.add("hidden");
    pcTalkTimer?.classList.add("hidden");
  }
}

// ============================================================================
// v7.1 PC HOST STREAMLINED AUTO-POPUP 1-10 SCORE DOCK (Auto-Expression from Score!)
// ============================================================================
function renderPcHostJudgingDock() {
  if (IS_OBS) return;
  const judges = liveRoomState.judges || [];
  const myJudgeIdx = judges.findIndex((j) => j.socketId === socket?.id || j.isHost);
  pcHostSeatedSlot = judges.findIndex((j) => j.socketId === socket?.id);
  const myJudge = myJudgeIdx >= 0 ? judges[myJudgeIdx] : null;

  const judgePanel = $("pc-judge-panel");
  const talkBar = $("pc-talk-bar");

  // Stage 2: Direct Auto-Popup 1-10 Score Panel (NO manual expression step!)
  if (liveRoomState.judgingActive && myJudge && liveRoomState.mode === "live_panel") {
    judgePanel?.classList.remove("hidden");
    const scoreRow = $("pc-score-row");
    const waitRow = $("pc-waiting-row");
    const stepTitle = $("pc-judge-step-title");
    const hintEl = $("pc-score-hint");

    if (myJudge.voted) {
      const m = mapScoreToJudgeExpression(myJudge.score);
      if (stepTitle) stepTitle.textContent = `✅ NILAI ${myJudge.score}/10 TERKIRIM (${m.label})`;
      scoreRow?.classList.add("hidden");
      hintEl?.classList.add("hidden");
      waitRow?.classList.remove("hidden");
    } else {
      waitRow?.classList.add("hidden");
      scoreRow?.classList.remove("hidden");
      hintEl?.classList.toggle("hidden", Boolean(liveRoomState.forceGolden10));
      if (stepTitle) {
        stepTitle.textContent = liveRoomState.forceGolden10
          ? "🏆 VIP 100+ KOIN — KLIK AUTO GOLDEN 10!"
          : "⭐ PILIH NILAI JURI (1 – 10) • EKSPRESI OTOMATIS";
      }
      if (scoreRow) {
        if (liveRoomState.forceGolden10) {
          scoreRow.classList.add("forced-gold");
          scoreRow.innerHTML = `<button class="score-pick-btn gold-forced" data-score="10">🏆 10 / 10 — GOLDEN VIP GIFT!</button>`;
        } else {
          scoreRow.classList.remove("forced-gold");
          scoreRow.innerHTML = Array.from({ length: 10 }, (_, i) => i + 1)
            .map((n) => `<button class="score-pick-btn" data-score="${n}">${n}</button>`)
            .join("");
        }
        scoreRow.querySelectorAll("[data-score]").forEach((btn) => {
          btn.onclick = () => socket?.emit("judge_vote", { isHost: true, kind: "score", value: Number(btn.dataset.score) });
        });
      }
    }
  } else {
    judgePanel?.classList.add("hidden");
  }

  // Stage 3: Sequential Judge Talking Turn Bar
  if (liveRoomState.talkingPhase && liveRoomState.talkingSlotIndex >= 0) {
    const activeSpeaker = judges[liveRoomState.talkingSlotIndex];
    const isMyTurn = activeSpeaker && (activeSpeaker.socketId === socket?.id || activeSpeaker.isHost);
    talkBar?.classList.remove("hidden");
    const lbl = $("pc-talk-label");
    const doneBtn = $("btn-pc-talk-done");
    if (lbl) {
      lbl.textContent = isMyTurn
        ? `🎙️ GILIRAN KAMU BERKOMENTAR! (${activeSpeaker.name})`
        : `🎙️ Giliran Juri #${liveRoomState.talkingSlotIndex + 1}: ${activeSpeaker?.name || "Juri"}`;
    }
    if (doneBtn) {
      doneBtn.textContent = isMyTurn ? "✅ SELESAI BERKOMENTAR" : "⏭️ Lanjut Juri Berikutnya";
    }
  } else {
    talkBar?.classList.add("hidden");
  }
}

function syncRoomToStage(room) {
  if (!room) return;
  liveRoomState = { ...liveRoomState, ...room };
  const isLive = liveRoomState.mode === "live_panel";
  const roster = isLive ? (liveRoomState.judges || []) : getActiveAiRoster();

  if (!DEBUG_POSE) {
    stage.syncJudgePanelLayout(roster);
  }

  const pill = $("live-judge-pill");
  const safeLiveLabel = IS_OBS || Boolean(appConfig.desktopSafeHud);
  if (pill) pill.textContent = isLive ? `${roster.length}/3 JURI` : (safeLiveLabel ? "3 JURI LIVE" : "3 JURI AI");
  if ($("qr-room-badge")) $("qr-room-badge").textContent = `Room: ${liveRoomState.roomCode} • ${roster.length}/3 Juri`;

  document.querySelectorAll("#judge-mode-row [data-jmode]").forEach((b) => {
    b.classList.toggle("active", b.dataset.jmode === liveRoomState.mode);
  });

  if (isLive && !scoreBoardHud?.classList.contains("hidden") && (liveRoomState.judgingActive || liveRoomState.talkingPhase)) {
    renderScoreboardBoxes(roster);
  }

  updatePhaseBannerCountdown();
  renderPcHostJudgingDock();
  refreshQrPanelUrls();
}

// ============================================================================
// STAND-UP PERFORMANCE CHOREOGRAPHY (Strict Master->Mirror Lockstep + 1-Ahead TTS!)
// ============================================================================
function applyMasterShowCue(cue = {}) {
  if (!cue || !cue.type) return;
  if (cue.type === "test_vfx") {
    if (cue.kind === "cricket") {
      audio.playSfx("cricket_garing");
      stage.setCameraShot("wide_stage", { duration: 0.55, _fromSync: true });
      stage.spawnStageCricketGaring(2);
    } else if (cue.kind === "tomato") {
      audio.playSfx("tomato_splat");
      stage.setCameraShot(stage.contestant ? "contestant_closeup" : "wide_stage", { duration: 0.55, _fromSync: true });
      stage.spawnTomatoRain(4);
    } else if (cue.kind === "trophy") {
      stage.showBRoll("golden_trophy");
      audio.playSfx("golden_siren", { keepOverlap: true });
      clearTimeout(applyMasterShowCue._trophyT);
      applyMasterShowCue._trophyT = setTimeout(() => stage.hideBRoll("wide_stage"), 3800);
    }
    return;
  }
  if (isShowMaster()) return;
  const t = cue.type;
  if (t === "enter") {
    hideStageOverlays();
    mirrorSpeakingRole = "none";
    mirrorSpeakingAmp = 0;
    stage.setStageMood(cue.chaosMode ? "#ec4899" : "#f59e0b", { chaos: Boolean(cue.chaosMode) });
    const c = cue.contestant || {};
    if (c.godTier) {
      stage.triggerCameraShake(0.24, 0.9);
      stage.spawnCoinMeteorShower(38);
      stage.spawnFireworksBurst(3);
    } else if (c.stageTakeover || c.isVip) {
      stage.spawnConfettiBurst(26);
    }
    stage.enterContestant(c);
  } else if (t === "setup_start") {
    const c = cue.contestant || {};
    if (cue.shot) stage.setCameraShot(cue.shot, { duration: 0.95, _fromSync: true });
    if (cue.mood) stage.setStageMood(cue.mood, { chaos: Boolean(cue.chaos) });
    renderAvatarChip(jokeAvatar, c.nickname, c.avatar);
    if (jokeMeta) jokeMeta.textContent = `${c.nickname || "Penonton"} (@${c.username || "live"})`;
    applyViewerDisplayPrefs();
    if (jokeVipBadge) {
      const showBadge = Boolean(c.isVip || c.giftBadge);
      jokeVipBadge.textContent = c.giftBadge || "👑 VIP";
      jokeVipBadge.classList.toggle("hidden", !showBadge);
    }
    jokeCard?.classList.toggle("sultan-god-frame", Boolean(c.godTier));
    jokeCard?.classList.toggle("sultan-vip-frame", Boolean(c.stageTakeover && !c.godTier));
    if (jokeSetupEl) {
      jokeSetupEl.textContent = `"${cue.setupText || ""}"`;
      setResponsiveTextClass(jokeSetupEl, cue.setupText || "");
    }
    if (jokePunchlineEl) {
      jokePunchlineEl.textContent = "";
      jokePunchlineEl.classList.add("hidden");
    }
    jokeCard?.classList.remove("hidden");
    stage.contestant?.setMode("setup", "friendly");
  } else if (t === "setup_end") {
    mirrorSpeakingRole = "none";
    mirrorSpeakingAmp = 0;
  } else if (t === "vacuum_pause") {
    stage.contestant?.setMode("vacuum_pause", "friendly");
  } else if (t === "punch_start") {
    if (cue.shot) stage.setCameraShot(cue.shot, { duration: 0.72, _fromSync: true });
    if (jokePunchlineEl) {
      jokePunchlineEl.textContent = `👉 "${cue.punchText || ""}"`;
      setResponsiveTextClass(jokePunchlineEl, cue.punchText || "");
      jokePunchlineEl.classList.remove("hidden", "punchline-pop");
      void jokePunchlineEl.offsetWidth;
      jokePunchlineEl.classList.add("punchline-pop");
    }
    stage.contestant?.setMode("punchline", "laugh");
  } else if (t === "punch_end") {
    mirrorSpeakingRole = "none";
    mirrorSpeakingAmp = 0;
  } else if (t === "contestant_listen") {
    stage.contestant?.setMode("listening", "friendly");
  } else if (t === "judges_focus") {
    stage.setCameraShot(cue.shot || "judges_panel", { duration: cue.duration || 1.15, _fromSync: true });
  } else if (t === "judge_react") {
    stage.triggerJudgeReaction(cue.judgeIndex, { reaction: cue.reaction, buzzer: cue.buzzer });
  } else if (t === "scoreboard_open") {
    renderScoreboardBoxes(cue.judges || []);
    scoreBoardHud?.classList.remove("hidden");
    if (scoreMeterFill) scoreMeterFill.style.width = "0%";
    if (scoreTotalText) scoreTotalText.textContent = cue.statusText || "MENILAI...";
  } else if (t === "score_reveal") {
    stage.revealJudgeScore(cue.judgeIndex, cue.score);
    const msEl = $(`mini-score-${cue.judgeIndex}`);
    if (msEl) msEl.textContent = `${cue.score}`;
  } else if (t === "verdict_reveal") {
    const fe = cue.finalEval || {};
    const vMeta = VERDICT_META[fe.verdictId] || VERDICT_META.receh_boleh;
    stage.updateTotalScoreBoard({ total: fe.totalScore, meter: fe.recehMeter, label: fe.verdictTitle || vMeta.title, color: vMeta.color });
    stage.setStageMood(vMeta.color, { chaos: Boolean(cue.chaosMode || fe.unanimousGolden) });
    if (scoreMeterFill) { scoreMeterFill.style.width = `${fe.recehMeter}%`; scoreMeterFill.style.background = vMeta.badgeBg; }
    if (scoreTotalText) {
      const sumTxt = fe.maxSum ? `${fe.rawSum}/${fe.maxSum}` : `${fe.totalScore}/30`;
      scoreTotalText.textContent = `TOTAL ${sumTxt}  •  RECEH ${fe.recehMeter}%`;
    }
    if (scoreVerdictBanner) {
      scoreVerdictBanner.textContent = `${fe.verdictTitle} — ${fe.verdictSubtitle}`;
      scoreVerdictBanner.style.background = vMeta.badgeBg;
      scoreVerdictBanner.classList.remove("hidden");
    }
    if (cue.unanimousGolden) stage.triggerUnanimousGoldenCelebration();
    else if (fe.verdictId === "golden_receh") stage.spawnConfettiBurst(38);
    else if (fe.verdictId === "garing") {
      stage.setCameraShot("verdict_hero", { duration: 0.65, _fromSync: true });
      stage.contestant?.setMode("cringe", "confused");
      stage.spawnStageCricketGaring(2);
    } else if (fe.verdictId === "roast_bubar") {
      stage.setCameraShot("verdict_hero", { duration: 0.65, _fromSync: true });
      stage.contestant?.setMode("cringe", "cringe");
      stage.spawnTomatoRain(5);
    }
  } else if (t === "hide_pre_judge_hud") {
    jokeCard?.classList.add("hidden");
    scoreBoardHud?.classList.add("hidden");
  } else if (t === "judge_speak_start") {
    stage.setCameraShot(cue.shot || `judge_${cue.judgeIndex || 0}`, { duration: 0.85, _fromSync: true });
    setJudgeContextChip(cue.viewerHandle || "", cue.viewerJoke || "");
    if (judgeSpeakerName) judgeSpeakerName.textContent = cue.name || "JURI";
    if (judgeSpeakerRole) {
      judgeSpeakerRole.textContent = `${cue.roleTitle || "Juri"} • Skor ${cue.score}/10`;
      judgeSpeakerRole.style.color = cue.badgeColor || "#fbbf24";
    }
    if (judgeReplyText) {
      judgeReplyText.textContent = `"${cue.comment || ""}"`;
      setResponsiveTextClass(judgeReplyText, cue.comment || "");
    }
    judgeSpeechBox?.classList.remove("hidden");
  } else if (t === "judge_speak_end") {
    mirrorSpeakingRole = "none";
    mirrorSpeakingAmp = 0;
  } else if (t === "judge_speech_hide") {
    judgeSpeechBox?.classList.add("hidden");
  } else if (t === "climax_start") {
    jokeCard?.classList.add("hidden");
    scoreBoardHud?.classList.remove("hidden");
    stage.setCameraShot("verdict_hero", { duration: 1.05, _fromSync: true });
    if (cue.verdictId === "golden_receh") {
      stage.contestant?.setMode("celebrate", "laugh");
      stage.spawnConfettiBurst(44);
    } else if (cue.verdictId === "roast_bubar") {
      stage.contestant?.setMode("cringe", "cringe");
      stage.spawnTomatoRain(4);
    } else if (cue.verdictId === "garing") {
      stage.contestant?.setMode("cringe", "confused");
      stage.spawnStageCricketGaring(2);
    } else {
      stage.contestant?.setMode("celebrate", "friendly");
    }
  } else if (t === "broll_show") {
    stage.showBRoll(cue.variant);
  } else if (t === "broll_hide") {
    stage.hideBRoll(cue.returnShot || "verdict_hero");
  } else if (t === "exit") {
    scoreBoardHud?.classList.add("hidden");
    stage.exitContestant(cue.verdictId || "receh_boleh");
  } else if (t === "round_cleanup") {
    mirrorSpeakingRole = "none";
    mirrorSpeakingAmp = 0;
    stage.stageLedScreen.setIdle();
    stage.resetJudgeDeskForNewRound();
    stage.setStageMood("#f59e0b", { chaos: false });
  }
}

// Non-repeating contextual comedy SFX rotator (persists across rounds & uses ALL custom/built-in SFX slots!)
const _lastAutoSfxByBucket = {};
function pickRandomComedySfx(bucket, pool = ["ba_dum_tss"]) {
  if (!Array.isArray(pool) || pool.length === 0) return "ba_dum_tss";
  const last = _lastAutoSfxByBucket[bucket];
  const candidates = pool.length > 1 ? pool.filter((s) => s !== last) : pool;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
  _lastAutoSfxByBucket[bucket] = chosen;
  return chosen;
}

async function runContestantPerformance({ contestant, evaluation, awaitManual = false, chaosMode = false }) {
  // CRITICAL SYNC FIX: When Desktop is Mirroring OBS (obsCount > 0 && !IS_OBS),
  // NEVER run an independent local fake-timed timeline — obey OBS Master's exact `show_cue` events!
  if (!isShowMaster()) return;

  const token = ++activeShowToken;
  const aborted = () => token !== activeShowToken;

  hideStageOverlays();
  audio.stopSpeech();
  audio.clearTtsPrefetchCache();
  stage.setStageMood(chaosMode ? "#ec4899" : "#f59e0b", { chaos: chaosMode });

  const isLiveHumanPanel = liveRoomState.mode === "live_panel";
  const setupText = evaluation.setup || contestant.comment;
  const punchText = evaluation.punchline || "";
  const preJudges = evaluation.judges || [];
  const activeAiRoster = getActiveAiRoster();

  const contestantSeed = String(contestant.username || contestant.nickname || contestant.id || "");

  // CRITICAL ELEVENLABS FIX: Prefetch ONLY 1 line ahead (NEVER 5 parallel requests -> ZERO HTTP 429!)
  if (appConfig.contestantVoiceEnabled !== false) {
    audio.prefetchTts({ text: setupText, emotion: "setup", role: "contestant", gender: contestant.gender || "male", speakerSeed: contestantSeed });
  }

  // 1) ENTRANCE
  emitShowCue({ type: "enter", contestant, chaosMode });
  if (contestant.godTier) {
    audio.playSfx("sultan_overdrive");
    stage.triggerCameraShake(0.24, 0.9);
    stage.spawnCoinMeteorShower(38);
    stage.spawnFireworksBurst(3);
  } else if (contestant.stageTakeover || contestant.isVip) {
    audio.playSfx("vip_entrance");
    stage.spawnConfettiBurst(26);
  } else {
    audio.playSfx("whoosh_jump");
  }

  await stage.enterContestant(contestant);
  if (aborted()) return;

  audio.playSfx("applause", { keepOverlap: true });
  await sleep(160, token);
  if (aborted()) return;

  // 2) STAGE 1: CONTESTANT SETUP + MULTI-ANGLE VARIATION (Serong Kanan / Serong Kiri / Medium Tengah!)
  const setupAngles = ["contestant_closeup", "contestant_closeup_left", "stage_medium"];
  const pickedSetupShot = setupAngles[Math.floor(Math.random() * setupAngles.length)];
  stage.setCameraShot(pickedSetupShot, { duration: 0.95 });
  stage.setStageMood(contestant.godTier ? "#fbbf24" : "#38bdf8", { chaos: Boolean(chaosMode || contestant.godTier) });

  renderAvatarChip(jokeAvatar, contestant.nickname, contestant.avatar);
  if (jokeMeta) jokeMeta.textContent = `${contestant.nickname} (@${contestant.username})`;
  applyViewerDisplayPrefs();

  if (jokeVipBadge) {
    const showBadge = Boolean(contestant.isVip || contestant.giftBadge);
    jokeVipBadge.textContent = contestant.giftBadge || "👑 VIP";
    jokeVipBadge.classList.toggle("hidden", !showBadge);
  }
  jokeCard?.classList.toggle("sultan-god-frame", Boolean(contestant.godTier));
  jokeCard?.classList.toggle("sultan-vip-frame", Boolean(contestant.stageTakeover && !contestant.godTier));

  const emitContestantAnim = (anim) => {
    if (socket?.connected && (IS_OBS || obsCount === 0)) socket.emit("contestant_anim", anim);
  };
  const emitStageTts = (ttsPayload) => {
    if (socket?.connected && (IS_OBS || obsCount === 0)) socket.emit("stage_tts_play", ttsPayload);
  };

  const revealSetupUi = () => {
    if (aborted()) return;
    if (jokeSetupEl) {
      jokeSetupEl.textContent = `"${setupText}"`;
      setResponsiveTextClass(jokeSetupEl, setupText);
    }
    if (jokePunchlineEl) {
      jokePunchlineEl.textContent = "";
      jokePunchlineEl.classList.add("hidden");
    }
    jokeCard?.classList.remove("hidden");
    stage.contestant?.setMode("setup", "friendly");
    emitShowCue({
      type: "setup_start",
      contestant,
      setupText,
      shot: pickedSetupShot,
      mood: contestant.godTier ? "#fbbf24" : "#38bdf8",
      chaos: Boolean(chaosMode || contestant.godTier)
    });
    emitContestantAnim({ isComedianSpeaking: true, mode: "setup", emotion: "friendly" });
    if (appConfig.contestantVoiceEnabled !== false) {
      emitStageTts({ text: setupText, emotion: "setup", role: "contestant", gender: contestant.gender || "male", speakerSeed: contestantSeed });
    }

    // Prefetch ONLY the punchline now while setup is playing (1-ahead!)
    if (punchText && appConfig.contestantVoiceEnabled !== false) {
      audio.prefetchTts({ text: punchText, emotion: "punchline", role: "contestant", gender: contestant.gender || "male", speakerSeed: contestantSeed });
    }
  };

  if (appConfig.contestantVoiceEnabled !== false) {
    currentSpeakingRole = "contestant";
    await audio.speak({ text: setupText, emotion: "setup", role: "contestant", gender: contestant.gender || "male", speakerSeed: contestantSeed, onAudioReady: revealSetupUi });
    currentSpeakingRole = "none";
    emitShowCue({ type: "setup_end" });
    emitContestantAnim({ isComedianSpeaking: false, mode: "setup", emotion: "friendly", amp: 0 });
  } else {
    revealSetupUi();
    await sleep(Math.max(1300, setupText.length * 50), token);
    emitShowCue({ type: "setup_end" });
    emitContestantAnim({ isComedianSpeaking: false, mode: "setup", emotion: "friendly", amp: 0 });
  }
  if (aborted()) return;

  // 3) VACUUM PAUSE (1.0s dramatic comedic beat!) + 4) PUNCHLINE (Pop-up + separate emphatic TTS!)
  if (punchText) {
    audio.setVacuumSilence(true);
    stage.contestant?.setMode("vacuum_pause", "friendly");
    emitShowCue({ type: "vacuum_pause" });
    emitContestantAnim({ isComedianSpeaking: false, mode: "vacuum_pause", emotion: "friendly", amp: 0 });
    await sleep(1000, token);
    audio.setVacuumSilence(false);
    if (aborted()) return;

    const punchPool = ["contestant_punchline", "contestant_punchline_right", "stage_low_hero", "ots_judge", "stage_side_left", "stage_side_right"];
    const punchShot = punchPool[Math.floor(Math.random() * punchPool.length)];
    stage.setCameraShot(punchShot, { duration: 0.72 });
    stage.triggerCrowdReaction?.("cheer", 3.4);
    const revealPunchUi = () => {
      if (aborted()) return;
      if (jokePunchlineEl) {
        jokePunchlineEl.textContent = `👉 "${punchText}"`;
        setResponsiveTextClass(jokePunchlineEl, punchText);
        jokePunchlineEl.classList.remove("hidden", "punchline-pop");
        void jokePunchlineEl.offsetWidth;
        jokePunchlineEl.classList.add("punchline-pop");
      }
      stage.contestant?.setMode("punchline", "laugh");
      emitShowCue({ type: "punch_start", punchText, shot: punchShot });
      emitContestantAnim({ isComedianSpeaking: true, mode: "punchline", emotion: "laugh" });
      if (appConfig.contestantVoiceEnabled !== false) {
        emitStageTts({ text: punchText, emotion: "punchline", role: "contestant", gender: contestant.gender || "male", speakerSeed: contestantSeed });
      }
    };

    if (appConfig.contestantVoiceEnabled !== false) {
      currentSpeakingRole = "contestant";
      await audio.speak({ text: punchText, emotion: "punchline", role: "contestant", gender: contestant.gender || "male", speakerSeed: contestantSeed, onAudioReady: revealPunchUi });
      currentSpeakingRole = "none";
      emitShowCue({ type: "punch_end" });
      emitContestantAnim({ isComedianSpeaking: false, mode: "punchline", emotion: "laugh", amp: 0 });
    } else {
      revealPunchUi();
      await sleep(Math.max(1150, punchText.length * 50), token);
      emitShowCue({ type: "punch_end" });
      emitContestantAnim({ isComedianSpeaking: false, mode: "punchline", emotion: "laugh", amp: 0 });
    }
    if (aborted()) return;
  }

  const meterHint = Number(evaluation?.recehMeter ?? 55);
  const punchSfxPool = meterHint >= 68
    ? ["ba_dum_tss", "airhorn_mlg", "vine_boom", "crowd_gasp", "cash_register"]
    : (meterHint >= 38
      ? ["ba_dum_tss", "vine_boom", "bruh_bonk", "crowd_gasp", "record_scratch"]
      : ["record_scratch", "sad_trombone", "bruh_bonk", "vine_boom", "ba_dum_tss"]);
  audio.playSfx(pickRandomComedySfx("punchline", punchSfxPool));
  stage.contestant?.setMode("listening", "friendly");
  emitShowCue({ type: "contestant_listen" });
  emitContestantAnim({ isComedianSpeaking: false, mode: "listening", emotion: "friendly", amp: 0 });
  await sleep(420, token);
  if (aborted()) return;

  // ============================================================================
  // BRANCH A: LIVE MULTI-JUDGE STRICT 3-STAGE FLOW
  // ============================================================================
  if (isLiveHumanPanel) {
    if (IS_OBS || obsCount === 0) {
      socket?.emit("contestant_speech_done", { entryId: contestant.id });
    }

    const activeJudges = liveRoomState.judges || [];
    if (activeJudges.length > 0) {
      stage.setCameraShot("judges_panel", { duration: 1.15 });
      emitShowCue({ type: "judges_focus", shot: "judges_panel", duration: 1.15 });
      renderScoreboardBoxes(activeJudges);
      scoreBoardHud?.classList.remove("hidden");
      if (scoreMeterFill) scoreMeterFill.style.width = "0%";
      if (scoreTotalText) scoreTotalText.textContent = "⚖️ JURI SEDANG MEMBERI EKSPRESI & NILAI...";
      emitShowCue({ type: "scoreboard_open", judges: activeJudges, statusText: "⚖️ JURI SEDANG MEMBERI EKSPRESI & NILAI..." });
    } else {
      stage.setCameraShot("wide_stage", { duration: 0.65 });
      emitShowCue({ type: "judges_focus", shot: "wide_stage", duration: 0.65 });
    }

    const liveEval = await new Promise((resolve) => {
      liveRoundFinishResolver = resolve;
    });
    liveRoundFinishResolver = null;
    if (aborted()) return;

    const finalLiveEval = liveEval || evaluation;
    const vMeta = VERDICT_META[finalLiveEval.verdictId] || VERDICT_META.receh_boleh;
    stage.updateTotalScoreBoard({
      total: finalLiveEval.totalScore,
      meter: finalLiveEval.recehMeter,
      label: finalLiveEval.verdictTitle || vMeta.title,
      color: vMeta.color
    });
    stage.setStageMood(vMeta.color, { chaos: Boolean(chaosMode || finalLiveEval.unanimousGolden) });

    if (scoreMeterFill) {
      scoreMeterFill.style.width = `${finalLiveEval.recehMeter}%`;
      scoreMeterFill.style.background = vMeta.badgeBg;
    }
    if (scoreTotalText) {
      const sumTxt = finalLiveEval.maxSum ? `${finalLiveEval.rawSum}/${finalLiveEval.maxSum}` : `${finalLiveEval.totalScore}/30`;
      scoreTotalText.textContent = `TOTAL ${sumTxt}  •  RECEH ${finalLiveEval.recehMeter}%`;
    }
    if (scoreVerdictBanner) {
      scoreVerdictBanner.textContent = `${finalLiveEval.verdictTitle} — ${finalLiveEval.verdictSubtitle}`;
      scoreVerdictBanner.style.background = vMeta.badgeBg;
      scoreVerdictBanner.classList.remove("hidden");
    }
    emitShowCue({ type: "verdict_reveal", finalEval: finalLiveEval, chaosMode, unanimousGolden: Boolean(finalLiveEval.unanimousGolden) });

    jokeCard?.classList.add("hidden");
    await playClimaxAndExit(contestant, finalLiveEval, token, aborted);
    return;
  }

  // ============================================================================
  // BRANCH B: 3 AI JUDGES AUTOMATIC FLOW (Sequential 1-Ahead TTS -> Zero 429!)
  // ============================================================================
  let finalEval = evaluation;
  if (contestant.forceGolden10 && Array.isArray(finalEval.judges)) {
    finalEval.judges.forEach((j) => { j.score = 10; j.buzzer = "green"; j.reaction = "laugh_wild"; });
    finalEval.totalScore = 30;
    finalEval.recehMeter = 100;
    finalEval.verdictId = "golden_receh";
    finalEval.verdictTitle = "GOLDEN RECEH!";
    finalEval.verdictSubtitle = "VIP 100+ KOIN — AUTO 30/30 SEMPURNA!";
  }

  if (awaitManual) {
    pendingManualEntryId = contestant.id;
    stage.setCameraShot("judges_panel", { duration: 1.15 });
    emitShowCue({ type: "judges_focus", shot: "judges_panel", duration: 1.15 });
    const resolvedEval = await new Promise((resolve) => { verdictWaitResolver = resolve; });
    verdictWaitResolver = null;
    pendingManualEntryId = null;
    if (aborted()) return;
    if (resolvedEval) finalEval = resolvedEval;
  } else {
    stage.setCameraShot("judges_panel", { duration: 1.15 });
    emitShowCue({ type: "judges_focus", shot: "judges_panel", duration: 1.15 });
  }

  const judgesData = finalEval.judges || [];
  // Prefetch ONLY Judge 0 right now (1-ahead!)
  if (appConfig.judgeVoiceEnabled !== false && judgesData[0]?.comment) {
    const j0 = judgesData[0];
    const emo0 = j0.score >= 8 ? "laughing" : (j0.score <= 4 ? "angry" : "friendly");
    audio.prefetchTts({ text: j0.comment, emotion: emo0, role: "judge", judgeIndex: 0, gender: activeAiRoster[0].gender });
  }

  await sleep(280, token);
  if (aborted()) return;

  const staggerMs = [0, 180, 380];
  judgesData.forEach((jd, idx) => {
    setTimeout(() => {
      if (aborted()) return;
      emitShowCue({ type: "judge_react", judgeIndex: idx, reaction: jd.reaction, buzzer: jd.buzzer });
      stage.triggerJudgeReaction(idx, {
        reaction: jd.reaction,
        buzzer: jd.buzzer,
        onBuzzerHit: (_jIdx, bType) => {
          audio.playSfx(bType === "red" ? "buzzer_red" : "buzzer_green", { keepOverlap: true });
        }
      });
    }, staggerMs[idx]);
  });

  await sleep(760, token);
  if (aborted()) return;

  const sbJudges = activeAiRoster.map((j) => ({ name: j.shortName, score: null }));
  renderScoreboardBoxes(sbJudges);
  scoreBoardHud?.classList.remove("hidden");
  if (scoreMeterFill) scoreMeterFill.style.width = "0%";
  if (scoreTotalText) scoreTotalText.textContent = "MENILAI...";
  emitShowCue({ type: "scoreboard_open", judges: sbJudges, statusText: "MENILAI..." });
  if (contestant?.isVip || Math.random() < 0.45) {
    audio.playSfx("drum_roll", { keepOverlap: true });
  }

  for (let i = 0; i < 3; i++) {
    const jd = judgesData[i] || { score: 6 };
    stage.revealJudgeScore(i, jd.score);
    emitShowCue({ type: "score_reveal", judgeIndex: i, score: jd.score });
    audio.playSfx("score_pop", { score: jd.score, keepOverlap: true });
    const msEl = $(`mini-score-${i}`);
    if (msEl) msEl.textContent = `${jd.score}`;
    await sleep(340, token);
    if (aborted()) return;
  }

  const vMeta = VERDICT_META[finalEval.verdictId] || VERDICT_META.receh_boleh;
  stage.updateTotalScoreBoard({ total: finalEval.totalScore, meter: finalEval.recehMeter, label: finalEval.verdictTitle || vMeta.title, color: vMeta.color });
  stage.setStageMood(vMeta.color, { chaos: chaosMode });

  if (scoreMeterFill) { scoreMeterFill.style.width = `${finalEval.recehMeter}%`; scoreMeterFill.style.background = vMeta.badgeBg; }
  if (scoreTotalText) scoreTotalText.textContent = `TOTAL ${finalEval.totalScore}/30  •  RECEH ${finalEval.recehMeter}%`;
  if (scoreVerdictBanner) {
    scoreVerdictBanner.textContent = `${finalEval.verdictTitle} — ${finalEval.verdictSubtitle}`;
    scoreVerdictBanner.style.background = vMeta.badgeBg;
    scoreVerdictBanner.classList.remove("hidden");
  }

  const isUnanGold = judgesData.length === 3 && judgesData.every((j) => Number(j.score) === 10);
  emitShowCue({ type: "verdict_reveal", finalEval, chaosMode, unanimousGolden: isUnanGold });

  let verdictShowMs = 600;
  if (isUnanGold) {
    stage.triggerUnanimousGoldenCelebration();
    audio.playSfx("golden_siren", { keepOverlap: true });
    verdictShowMs = 1100;
  } else if (finalEval.verdictId === "golden_receh") {
    const winSfx = pickRandomComedySfx("verdict_gold", ["laugh_crowd", "airhorn_mlg", "applause", "cash_register"]);
    audio.playSfx(winSfx, { keepOverlap: true });
    stage.spawnConfettiBurst(38);
    verdictShowMs = 850;
  } else if (finalEval.verdictId === "garing") {
    // Cut camera to stage first so viewers clearly see the crickets hopping past the contestant!
    stage.setCameraShot("verdict_hero", { duration: 0.65 });
    stage.contestant?.setMode("cringe", "confused");
    const drySfx = pickRandomComedySfx("verdict_garing", ["cricket_garing", "sad_trombone", "record_scratch"]);
    audio.playSfx(drySfx);
    stage.spawnStageCricketGaring(2);
    verdictShowMs = 2100;
  } else if (finalEval.verdictId === "roast_bubar") {
    // Cut camera to contestant FIRST so viewers watch the full tomato throw & splat impact before judges speak!
    stage.setCameraShot("verdict_hero", { duration: 0.65 });
    stage.contestant?.setMode("cringe", "cringe");
    audio.playSfx("tomato_splat", { keepOverlap: true });
    const roastAccent = pickRandomComedySfx("verdict_roast", ["crowd_boo", "sad_trombone", "bruh_bonk"]);
    setTimeout(() => { if (!aborted()) audio.playSfx(roastAccent, { keepOverlap: true }); }, 420);
    stage.spawnTomatoRain(5);
    verdictShowMs = 2250;
  } else {
    const okSfx = pickRandomComedySfx("verdict_ok", ["applause", "laugh_crowd", "buzzer_green", "ba_dum_tss"]);
    audio.playSfx(okSfx, { keepOverlap: true });
  }

  await sleep(verdictShowMs, token);
  if (aborted()) return;

  jokeCard?.classList.add("hidden");
  scoreBoardHud?.classList.add("hidden");
  emitShowCue({ type: "hide_pre_judge_hud" });

  const viewerHandle = contestant?.username ? `@${String(contestant.username).replace(/^@/, "")}` : (contestant?.nickname || "Penonton");
  const viewerJoke = String(contestant?.comment || "").trim();

  for (let jIdx = 0; jIdx < 3; jIdx++) {
    const jSpec = activeAiRoster[jIdx];
    const jData = judgesData[jIdx] || { comment: "Mantap recehnya!", score: 7 };
    if (!jData?.comment) continue;

    const jShot = `judge_${jIdx}`;
    stage.setCameraShot(jShot, { duration: 0.85 });
    const jEmotion = jData.score >= 8 ? "laughing" : (jData.score <= 4 ? (jIdx === 2 ? "shocked" : "angry") : "friendly");

    const revealJudgeUi = () => {
      if (aborted()) return;
      setJudgeContextChip(viewerHandle, viewerJoke);
      if (judgeSpeakerName) judgeSpeakerName.textContent = jSpec.name;
      if (judgeSpeakerRole) {
        judgeSpeakerRole.textContent = `${jSpec.roleTitle} • Skor ${jData.score}/10`;
        judgeSpeakerRole.style.color = jSpec.badgeColor;
      }
      if (judgeReplyText) {
        judgeReplyText.textContent = `"${jData.comment}"`;
        setResponsiveTextClass(judgeReplyText, jData.comment);
      }
      judgeSpeechBox?.classList.remove("hidden");
      emitShowCue({
        type: "judge_speak_start",
        judgeIndex: jIdx,
        shot: jShot,
        name: jSpec.name,
        roleTitle: jSpec.roleTitle,
        badgeColor: jSpec.badgeColor,
        score: jData.score,
        comment: jData.comment,
        viewerHandle,
        viewerJoke
      });

      // Prefetch ONLY next single judge line while current judge speaks (Zero ElevenLabs 429!)
      const nextIdx = jIdx + 1;
      if (nextIdx < 3 && appConfig.judgeVoiceEnabled !== false && judgesData[nextIdx]?.comment) {
        const nj = judgesData[nextIdx];
        const nSpec = activeAiRoster[nextIdx];
        const nEmo = nj.score >= 8 ? "laughing" : (nj.score <= 4 ? (nj.persona === "jutek" ? "angry" : "shocked") : "friendly");
        audio.prefetchTts({ text: nj.ttsText || nj.comment, emotion: nEmo, role: "judge", judgeIndex: nextIdx, gender: nSpec.gender });
      }
    };

    if (appConfig.judgeVoiceEnabled !== false) {
      currentSpeakingRole = `judge_${jIdx}`;
      await audio.speak({ text: jData.ttsText || jData.comment, emotion: jEmotion, role: "judge", judgeIndex: jIdx, gender: jSpec.gender, onAudioReady: revealJudgeUi });
      currentSpeakingRole = "none";
      emitShowCue({ type: "judge_speak_end", judgeIndex: jIdx });
    } else {
      revealJudgeUi();
      await sleep(1650, token);
      emitShowCue({ type: "judge_speak_end", judgeIndex: jIdx });
    }
    if (aborted()) return;
    await sleep(140, token);
    if (aborted()) return;
  }

  judgeSpeechBox?.classList.add("hidden");
  emitShowCue({ type: "judge_speech_hide" });
  await playClimaxAndExit(contestant, finalEval, token, aborted);
}

async function playClimaxAndExit(contestant, finalEval, token, aborted) {
  scoreBoardHud?.classList.remove("hidden");
  stage.setCameraShot("verdict_hero", { duration: 1.05 });
  emitShowCue({ type: "climax_start", verdictId: finalEval.verdictId, unanimousGolden: Boolean(finalEval.unanimousGolden) });

  if (finalEval.verdictId === "golden_receh") {
    stage.contestant?.setMode("celebrate", "laugh");
    audio.playSfx(finalEval.unanimousGolden ? "golden_siren" : "golden_fanfare");
    stage.spawnConfettiBurst(44);
    await sleep(850, token);
    if (aborted()) return;
    stage.showBRoll("golden_trophy");
    emitShowCue({ type: "broll_show", variant: "golden_trophy" });
    await sleep(1650, token);
    if (aborted()) return;
    stage.hideBRoll("verdict_hero");
    emitShowCue({ type: "broll_hide", returnShot: "verdict_hero" });
  } else if (finalEval.verdictId === "roast_bubar") {
    stage.contestant?.setMode("cringe", "cringe");
    stage.spawnTomatoRain(4);
    audio.playSfx("tomato_splat");
    await sleep(2300, token);
    if (aborted()) return;
  } else if (finalEval.verdictId === "garing") {
    stage.contestant?.setMode("cringe", "confused");
    stage.spawnStageCricketGaring(2);
    audio.playSfx("cricket_garing");
    await sleep(2600, token);
    if (aborted()) return;
  } else {
    stage.contestant?.setMode("celebrate", "friendly");
    audio.playSfx("applause");
    await sleep(950, token);
    if (aborted()) return;
  }

  scoreBoardHud?.classList.add("hidden");
  audio.playSfx("whoosh_jump", { keepOverlap: true });
  emitShowCue({ type: "exit", verdictId: finalEval.verdictId });
  await stage.exitContestant(finalEval.verdictId);
  if (aborted()) return;

  stage.stageLedScreen.setIdle();
  stage.resetJudgeDeskForNewRound();
  stage.setStageMood("#f59e0b", { chaos: false });
  emitShowCue({ type: "round_cleanup" });

  if (IS_OBS || obsCount === 0) {
    socket?.emit("performance_done", { entryId: contestant.id });
  }
}

// ============================================================================
// 360° 3D CHARACTER CUSTOMIZER MODAL CONTROLLER (Join Game & In-Game Edit!)
// ============================================================================
function openCustomizerModal(mode = "join") {
  customizerMode = mode;
  custTempAvatarId = pcHostAvatarId || "bang_budi";
  custTempAppearance = { ...buildDefaultAppearance(custTempAvatarId), ...(pcHostAppearance || {}) };

  if ($("cust-modal-title")) {
    $("cust-modal-title").textContent = mode === "edit" ? "🎨 Edit Karakter & Nama In-Game" : "🎭 Kustom Karakter 3D Juri Utama";
  }
  if ($("btn-cust-confirm")) {
    $("btn-cust-confirm").textContent = mode === "edit" ? "💾 Simpan Perubahan" : "🚀 Masuk ke Panggung";
  }
  if ($("inp-cust-name")) $("inp-cust-name").value = pcHostName;
  if ($("inp-cust-role")) $("inp-cust-role").value = pcHostRole;
  if ($("chk-cust-crown")) $("chk-cust-crown").checked = Boolean(custTempAppearance.hasCrown);

  $("customizer-modal")?.classList.remove("hidden");
  renderCustomizerControls();

  requestAnimationFrame(() => {
    const cv = $("customizer-canvas");
    if (!cv) return;
    if (customizerEngine) {
      customizerEngine.destroy();
      customizerEngine = null;
    }
    customizerEngine = new CharacterCustomizer3D(cv);
    customizerEngine.rebuildCharacter(custTempAvatarId, custTempAppearance, true);
  });
}

function closeCustomizerModal() {
  $("customizer-modal")?.classList.add("hidden");
  if (customizerEngine) {
    customizerEngine.destroy();
    customizerEngine = null;
  }
}

function renderCustomizerControls() {
  const baseGrid = $("cust-base-grid");
  if (baseGrid) {
    baseGrid.innerHTML = JUDGE_CHARACTER_CATALOG.map((c) => `
      <button class="cust-opt-btn ${custTempAvatarId === c.id ? "active" : ""}" data-base="${c.id}">
        ${c.emoji} ${escapeHtml(c.label)}
      </button>
    `).join("");
    baseGrid.querySelectorAll("[data-base]").forEach((b) => {
      b.onclick = () => {
        custTempAvatarId = b.dataset.base;
        custTempAppearance = buildDefaultAppearance(custTempAvatarId);
        if ($("chk-cust-crown")) $("chk-cust-crown").checked = Boolean(custTempAppearance.hasCrown);
        renderCustomizerControls();
        customizerEngine?.rebuildCharacter(custTempAvatarId, custTempAppearance, true);
      };
    });
  }

  const outfitRow = $("cust-outfit-row");
  if (outfitRow) {
    outfitRow.innerHTML = CUSTOMIZER_OPTIONS.outfitPalettes.map((p) => `
      <button class="cust-swatch ${custTempAppearance.outfitPrimary === p.primary ? "active" : ""}"
        title="${p.label}" style="background:linear-gradient(135deg,${p.primary},${p.secondary});"
        data-op="${p.primary}" data-os="${p.secondary}" data-oa="${p.accent}"></button>
    `).join("");
    outfitRow.querySelectorAll("[data-op]").forEach((b) => {
      b.onclick = () => {
        custTempAppearance.outfitPrimary = b.dataset.op;
        custTempAppearance.outfitSecondary = b.dataset.os;
        custTempAppearance.accentColor = b.dataset.oa;
        renderCustomizerControls();
        customizerEngine?.rebuildCharacter(custTempAvatarId, custTempAppearance, false);
      };
    });
  }

  const hairGrid = $("cust-hair-grid");
  if (hairGrid) {
    hairGrid.innerHTML = CUSTOMIZER_OPTIONS.hairStyles.map((h) => `
      <button class="cust-opt-btn ${custTempAppearance.hairStyle === h.id ? "active" : ""}" data-hs="${h.id}">${h.label}</button>
    `).join("");
    hairGrid.querySelectorAll("[data-hs]").forEach((b) => {
      b.onclick = () => {
        custTempAppearance.hairStyle = b.dataset.hs;
        renderCustomizerControls();
        customizerEngine?.rebuildCharacter(custTempAvatarId, custTempAppearance, false);
      };
    });
  }

  const hairColRow = $("cust-hair-color-row");
  if (hairColRow) {
    hairColRow.innerHTML = CUSTOMIZER_OPTIONS.hairColors.map((c) => `
      <button class="cust-swatch ${custTempAppearance.hairColor === c.hex ? "active" : ""}"
        title="${c.label}" style="background:${c.hex};" data-hc="${c.hex}"></button>
    `).join("");
    hairColRow.querySelectorAll("[data-hc]").forEach((b) => {
      b.onclick = () => {
        custTempAppearance.hairColor = b.dataset.hc;
        renderCustomizerControls();
        customizerEngine?.rebuildCharacter(custTempAvatarId, custTempAppearance, false);
      };
    });
  }

  const glassRow = $("cust-glasses-row");
  if (glassRow) {
    glassRow.innerHTML = CUSTOMIZER_OPTIONS.glassesStyles.map((g) => `
      <button class="cust-opt-btn ${custTempAppearance.glassesStyle === g.id ? "active" : ""}" data-gs="${g.id}">${g.label}</button>
    `).join("");
    glassRow.querySelectorAll("[data-gs]").forEach((b) => {
      b.onclick = () => {
        custTempAppearance.glassesStyle = b.dataset.gs;
        renderCustomizerControls();
        customizerEngine?.rebuildCharacter(custTempAvatarId, custTempAppearance, false);
      };
    });
  }

  const neckRow = $("cust-neck-row");
  if (neckRow) {
    neckRow.innerHTML = CUSTOMIZER_OPTIONS.neckAccessories.map((n) => `
      <button class="cust-opt-btn ${custTempAppearance.neckAccessory === n.id ? "active" : ""}" data-na="${n.id}">${n.label}</button>
    `).join("");
    neckRow.querySelectorAll("[data-na]").forEach((b) => {
      b.onclick = () => {
        custTempAppearance.neckAccessory = b.dataset.na;
        renderCustomizerControls();
        customizerEngine?.rebuildCharacter(custTempAvatarId, custTempAppearance, false);
      };
    });
  }

  const emoRow = $("cust-emotion-row");
  if (emoRow) {
    emoRow.innerHTML = CUSTOMIZER_OPTIONS.defaultEmotions.map((e) => `
      <button class="cust-opt-btn ${custTempAppearance.defaultEmotion === e.id ? "active" : ""}" data-em="${e.id}">${e.label}</button>
    `).join("");
    emoRow.querySelectorAll("[data-em]").forEach((b) => {
      b.onclick = () => {
        custTempAppearance.defaultEmotion = b.dataset.em;
        renderCustomizerControls();
        customizerEngine?.triggerPreviewEmotion(b.dataset.em);
      };
    });
  }
}

$("chk-cust-crown")?.addEventListener("change", (e) => {
  custTempAppearance.hasCrown = Boolean(e.target.checked);
  customizerEngine?.rebuildCharacter(custTempAvatarId, custTempAppearance, false);
});

$("btn-cust-close")?.addEventListener("click", closeCustomizerModal);
$("btn-cust-cancel")?.addEventListener("click", closeCustomizerModal);
$("btn-cust-confirm")?.addEventListener("click", () => {
  unlockAllAudio();
  pcHostName = ($("inp-cust-name")?.value || "HOST UTAMA").trim().slice(0, 18) || "HOST UTAMA";
  pcHostRole = ($("inp-cust-role")?.value || "Host Utama").trim().slice(0, 18) || "Host Utama";
  pcHostAvatarId = custTempAvatarId;
  pcHostAppearance = { ...custTempAppearance };

  if (customizerMode === "edit" && pcHostSeatedSlot >= 0) {
    socket?.emit("judge_update", {
      isHost: true,
      name: pcHostName,
      roleTitle: pcHostRole,
      avatarId: pcHostAvatarId,
      appearance: pcHostAppearance
    });
  } else {
    socket?.emit("judge_join", {
      isHost: true,
      name: pcHostName,
      roleTitle: pcHostRole,
      avatarId: pcHostAvatarId,
      appearance: pcHostAppearance
    });
  }
  closeCustomizerModal();
  setAppScreen("stage");
});

// ============================================================================
// HAMBURGER MENU (☰) & LIVE SETTINGS / SIMULATOR / ELEVENLABS CREDIT MONITOR
// ============================================================================
function renderElevenLabsCredits(info = {}) {
  const remEl = $("el-credit-remaining");
  const tierEl = $("el-credit-tier");
  const barEl = $("el-credit-bar");
  const hudPill = $("host-el-credit-pill");
  const hudText = $("host-el-credit-text");

  if (hudPill) {
    hudPill.classList.remove("warn", "danger-blink");
  }

  if (!info.ok) {
    const isUnconfigured = info.configured === false;
    const errText = isUnconfigured
      ? "API Key belum diatur (Mode Gratis)"
      : (info.error || "API Key Invalid / Habis");
    if (remEl) remEl.textContent = errText;
    if (tierEl) tierEl.textContent = isUnconfigured ? "BELUM DIATUR" : "INVALID / HABIS";
    if (barEl) {
      barEl.style.width = "0%";
      barEl.style.background = isUnconfigured ? "#fbbf24" : "#ef4444";
    }
    if (hudPill && hudText) {
      hudText.textContent = isUnconfigured
        ? "Kredit 11Labs: Belum Diatur"
        : "Kredit 11Labs: Invalid / Habis!";
      hudPill.classList.add(isUnconfigured ? "warn" : "danger-blink");
    }
    return;
  }

  const rem = Math.max(0, Number(info.remaining ?? 0));
  const lim = Math.max(1, Number(info.characterLimit ?? info.limit ?? 10000));
  const pct = Math.max(0, Math.min(100, Math.round((rem / lim) * 100)));
  const remFmt = rem.toLocaleString("id-ID");
  const limFmt = lim.toLocaleString("id-ID");

  if (remEl) remEl.textContent = `Sisa: ${remFmt} / ${limFmt} karakter (${pct}%)`;
  if (tierEl) tierEl.textContent = `${String(info.tier || "STANDARD").toUpperCase()}`;
  if (barEl) {
    barEl.style.width = `${pct}%`;
    barEl.style.background = rem < 200 ? "#ef4444" : (rem < 1000 ? "#fbbf24" : "#34d399");
  }
  if (hudPill && hudText) {
    hudText.textContent = `Kredit 11Labs: ${remFmt} / ${limFmt}`;
    if (rem < 200) hudPill.classList.add("danger-blink");
    else if (rem < 1000) hudPill.classList.add("warn");
  }
}

const HOST_CONFIG_BACKUP_KEY = "pjr_host_config_backup_v1";
const HOST_OBS_LAYOUT_BACKUP_KEY = "pjr_obs_layout_backup_v1";
const HOST_CONFIG_BACKUP_FIELDS = [
  "showTitle", "showSubtitle", "ledIdleTitle", "ledIdleSubtitle",
  "deskBoardTitle", "deskBoardSubtitle", "deskTheme", "customAiJudges",
  "judgePresetId", "judgeMode", "adminJudgeName", "adminJudgeRole",
  "adminJudgeAvatarId", "adminJudgeAppearance",
  "tiktokUsername", "autoReconnectTikTok", "aiProvider", "aiModel",
  "contestantTtsProvider", "judgeTtsProvider", "elevenlabsModel",
  "contestantVoiceEnabled", "judgeVoiceEnabled",
  "bgmVolume", "sfxVolume", "hostMicMode", "desktopMonitorVoiceWithObs",
  "graphicsQuality", "motionBlurEnabled", "enableDoF", "enableBloom",
  "enablePlanarReflection", "dprScale", "cameraFovOffset", "cameraDistanceOffset",
  "showViewerAvatar", "showViewerUsername", "showTopBanner",
  "showLiveTelemetry", "showLiveActivityFeed", "onlyJokesMode",
  "desktopSafeHud", "desktopSafeShowDock", "desktopSafeShowQueue",
  "judgingCountdownSec", "judgeTurnMode", "judgeTurnAutoSec", "obsUiLayout",
  "_hostSavedAt"
];

function hasCustomObsUiLayout(layout) {
  if (!layout || typeof layout !== "object") return false;
  for (const key of Object.keys(OBS_LAYOUT_TARGETS)) {
    const it = layout[key];
    if (!it || typeof it !== "object") continue;
    if (Math.abs(Number(it.scale ?? 1) - 1) > 0.005) return true;
    if (Math.abs(Number(it.x ?? 0)) > 0.05) return true;
    if (Math.abs(Number(it.y ?? 0)) > 0.05) return true;
  }
  return false;
}

function persistHostConfigBackup(cfg = appConfig, { touchTimestamp = false, allowResetObs = false } = {}) {
  if (IS_OBS || DEBUG_POSE || !cfg || typeof cfg !== "object") return;
  try {
    let existing = {};
    try { existing = JSON.parse(localStorage.getItem(HOST_CONFIG_BACKUP_KEY) || "{}") || {}; } catch (_) {}
    const next = { ...existing };
    for (const k of HOST_CONFIG_BACKUP_FIELDS) {
      if (cfg[k] !== undefined) {
        if (k === "obsUiLayout" && cfg[k] && typeof cfg[k] === "object") {
          const cleanObs = { ...normalizeObsUiLayout(cfg[k]), previewDummy: false };
          // Guard: NEVER wipe a saved custom OBS layout with all-default zeros unless explicitly reset!
          if (!allowResetObs && !hasCustomObsUiLayout(cleanObs) && hasCustomObsUiLayout(existing.obsUiLayout)) {
            continue;
          }
          next[k] = cleanObs;
          try {
            localStorage.setItem(HOST_OBS_LAYOUT_BACKUP_KEY, JSON.stringify({
              obsUiLayout: cleanObs,
              savedAt: Date.now()
            }));
          } catch (_) {}
        } else {
          next[k] = cfg[k];
        }
      }
    }
    if (touchTimestamp) {
      next._hostSavedAt = Number(cfg._hostSavedAt || Date.now());
    }
    localStorage.setItem(HOST_CONFIG_BACKUP_KEY, JSON.stringify(next));
  } catch (_) {}
}

function loadHostConfigBackup() {
  if (IS_OBS || DEBUG_POSE) return null;
  try {
    let parsed = null;
    const raw = localStorage.getItem(HOST_CONFIG_BACKUP_KEY);
    if (raw) {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object" && Object.keys(obj).length > 0) parsed = obj;
    }
    // Also check dedicated redundant OBS layout key so edited layout is NEVER lost
    try {
      const obsRaw = localStorage.getItem(HOST_OBS_LAYOUT_BACKUP_KEY);
      if (obsRaw) {
        const obsObj = JSON.parse(obsRaw);
        if (obsObj?.obsUiLayout && hasCustomObsUiLayout(obsObj.obsUiLayout)) {
          if (!parsed) parsed = {};
          if (!hasCustomObsUiLayout(parsed.obsUiLayout)) {
            parsed.obsUiLayout = { ...normalizeObsUiLayout(obsObj.obsUiLayout), previewDummy: false };
          }
          parsed._hostSavedAt = Math.max(Number(parsed._hostSavedAt || 0), Number(obsObj.savedAt || 0));
        }
      }
    } catch (_) {}
    return parsed;
  } catch (_) {
    return null;
  }
}

function saveConfigPatch(patch) {
  const ts = Date.now();
  const payload = { ...patch, _hostSavedAt: ts };
  appConfig = { ...appConfig, ...payload };
  persistHostConfigBackup(appConfig, { touchTimestamp: true });
  stage.applyGraphicsSettings(appConfig);
  audio.setVolumes({ bgmVolume: appConfig.bgmVolume, sfxVolume: appConfig.sfxVolume });
  audio.setHostMicMode(appConfig.hostMicMode);
  applyViewerDisplayPrefs();
  fetch("/api/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }).catch(() => {});
}

function syncSettingsControlsFromConfig() {
  document.querySelectorAll("#gfx-quality-row [data-quality]").forEach((b) => {
    b.classList.toggle("active", b.dataset.quality === String(appConfig.graphicsQuality || "ultra").toLowerCase());
  });
  if ($("chk-motion-blur")) $("chk-motion-blur").checked = appConfig.motionBlurEnabled !== false;
  if ($("chk-enable-dof")) $("chk-enable-dof").checked = appConfig.enableDoF !== false && String(appConfig.graphicsQuality || "ultra").toLowerCase() !== "low";
  if ($("chk-enable-bloom")) $("chk-enable-bloom").checked = appConfig.enableBloom !== false;
  if ($("chk-enable-refl")) $("chk-enable-refl").checked = appConfig.enablePlanarReflection !== false;
  if ($("rng-dpr-scale")) $("rng-dpr-scale").value = String(appConfig.dprScale ?? 1.0);
  if ($("val-dpr-scale")) $("val-dpr-scale").textContent = `${Number(appConfig.dprScale ?? 1.0).toFixed(2)}x`;
  if ($("rng-fov-off")) $("rng-fov-off").value = String(appConfig.cameraFovOffset ?? 0);
  if ($("val-fov-off")) $("val-fov-off").textContent = `${Number(appConfig.cameraFovOffset ?? 0)}°`;
  if ($("rng-cam-dist")) $("rng-cam-dist").value = String(appConfig.cameraDistanceOffset ?? 0);
  if ($("val-cam-dist")) $("val-cam-dist").textContent = `${Number(appConfig.cameraDistanceOffset ?? 0).toFixed(1)}m`;

  const bgmPct = Math.round(Number(appConfig.bgmVolume ?? 0.72) * 100);
  const sfxPct = Math.round(Number(appConfig.sfxVolume ?? 0.90) * 100);
  if ($("rng-bgm-vol")) $("rng-bgm-vol").value = String(bgmPct);
  if ($("val-bgm-vol")) $("val-bgm-vol").textContent = `${bgmPct}%`;
  if ($("rng-sfx-vol")) $("rng-sfx-vol").value = String(sfxPct);
  if ($("val-sfx-vol")) $("val-sfx-vol").textContent = `${sfxPct}%`;
  if ($("chk-host-mic-duck")) $("chk-host-mic-duck").checked = Boolean(appConfig.hostMicMode);
  if ($("chk-desktop-monitor-voice")) $("chk-desktop-monitor-voice").checked = Boolean(appConfig.desktopMonitorVoiceWithObs);

  if ($("sel-ai-provider")) $("sel-ai-provider").value = appConfig.aiProvider || "auto";
  if ($("sel-judge-countdown")) $("sel-judge-countdown").value = String(appConfig.judgingCountdownSec || 20);
  if ($("sel-judge-turn-mode")) $("sel-judge-turn-mode").value = appConfig.judgeTurnMode || "manual";
  if ($("sel-judge-turn-sec")) $("sel-judge-turn-sec").value = String(appConfig.judgeTurnAutoSec || 12);
  if ($("sel-contestant-tts")) $("sel-contestant-tts").value = appConfig.contestantTtsProvider || "elevenlabs";
  if ($("sel-judge-tts")) $("sel-judge-tts").value = appConfig.judgeTtsProvider || "elevenlabs";

  if ($("chk-show-avatar")) $("chk-show-avatar").checked = appConfig.showViewerAvatar !== false;
  if ($("chk-show-username")) $("chk-show-username").checked = appConfig.showViewerUsername !== false;
  if ($("chk-show-banner")) $("chk-show-banner").checked = appConfig.showTopBanner !== false;
  if ($("chk-show-telemetry")) $("chk-show-telemetry").checked = appConfig.showLiveTelemetry !== false;
  if ($("chk-only-jokes-mode")) $("chk-only-jokes-mode").checked = appConfig.onlyJokesMode !== false;
  if ($("chk-show-activity-feed")) $("chk-show-activity-feed").checked = appConfig.showLiveActivityFeed !== false;
  applyDesktopSafeHudState();
  if ($("inp-el-apikey")) {
    $("inp-el-apikey").placeholder = appConfig.hasElevenLabsKey
      ? `🔑 Key aktif tersimpan (${appConfig.elevenlabsKeyHint || "****"}) — tempel baru jika ingin ganti...`
      : "Tempel ElevenLabs API Key baru (tersimpan otomatis di Desktop ini)...";
  }
  syncObsLayoutEditorControls();

  if ($("inp-tiktok-user") && document.activeElement !== $("inp-tiktok-user")) {
    $("inp-tiktok-user").value = appConfig.tiktokUsername || "";
  }
  if ($("inp-show-title") && document.activeElement !== $("inp-show-title")) {
    $("inp-show-title").value = appConfig.showTitle || "PANGGUNG JOKES RECEH";
  }
  if ($("inp-show-subtitle") && document.activeElement !== $("inp-show-subtitle")) {
    $("inp-show-subtitle").value = appConfig.showSubtitle || "LIVE STAND-UP COMEDY 3D";
  }
  if ($("inp-led-title") && document.activeElement !== $("inp-led-title")) {
    $("inp-led-title").value = appConfig.ledIdleTitle || "OPEN MIC LIVE!";
  }
  if ($("inp-led-sub") && document.activeElement !== $("inp-led-sub")) {
    $("inp-led-sub").value = appConfig.ledIdleSubtitle || "KIRIM JOKES RECEHMU DI KOMENTAR!";
  }
  if ($("inp-desk-title") && document.activeElement !== $("inp-desk-title")) {
    $("inp-desk-title").value = appConfig.deskBoardTitle || "PANGGUNG JOKES RECEH";
  }
  if ($("inp-desk-sub") && document.activeElement !== $("inp-desk-sub")) {
    $("inp-desk-sub").value = appConfig.deskBoardSubtitle || "SIAP NGAKAK!";
  }
  if ($("sel-desk-theme")) {
    $("sel-desk-theme").value = appConfig.deskTheme || "classic_gold";
  }
  loadBotJudgeEditorSlot(editingBotJudgeIdx);
  if (appConfig.adminJudgeName) pcHostName = appConfig.adminJudgeName;
  if (appConfig.adminJudgeRole) pcHostRole = appConfig.adminJudgeRole;
  if (appConfig.adminJudgeAvatarId) pcHostAvatarId = appConfig.adminJudgeAvatarId;
  if (appConfig.adminJudgeAppearance) pcHostAppearance = appConfig.adminJudgeAppearance;
}

function loadBotJudgeEditorSlot(idx = 0) {
  editingBotJudgeIdx = Math.max(0, Math.min(2, Number(idx) || 0));
  document.querySelectorAll("#bot-judge-tabs .bot-tab").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.bidx) === editingBotJudgeIdx);
  });
  const roster = getActiveAiRoster();
  const j = roster[editingBotJudgeIdx] || roster[0];
  if (!j) return;
  const preset = JUDGE_AVATAR_PRESETS[j.avatarId] || JUDGE_AVATAR_PRESETS.bang_budi;
  const ap = { ...preset, ...(j.appearance || {}) };

  if ($("inp-bot-name") && document.activeElement !== $("inp-bot-name")) $("inp-bot-name").value = j.name || "";
  if ($("inp-bot-role") && document.activeElement !== $("inp-bot-role")) $("inp-bot-role").value = j.roleTitle || "";
  if ($("sel-bot-gender")) $("sel-bot-gender").value = j.gender || "male";
  if ($("sel-bot-personality")) $("sel-bot-personality").value = j.personalityPreset || j.archetype || "receh";
  if ($("inp-bot-custom-pers") && document.activeElement !== $("inp-bot-custom-pers")) $("inp-bot-custom-pers").value = j.customPersonality || "";
  if ($("sel-bot-avatar")) $("sel-bot-avatar").value = j.avatarId || "bang_budi";
  if ($("sel-bot-hair")) $("sel-bot-hair").value = ap.hairStyle || "quiff";
  if ($("sel-bot-glasses")) $("sel-bot-glasses").value = ap.glassesStyle || "none";
  if ($("sel-bot-neck")) $("sel-bot-neck").value = ap.neckAccessory || "none";
  if ($("inp-bot-outfit")) $("inp-bot-outfit").value = ap.outfitPrimary || "#d97706";
  if ($("inp-bot-haircol")) $("inp-bot-haircol").value = ap.hairColor || "#261a14";
  if ($("chk-bot-crown")) $("chk-bot-crown").checked = Boolean(ap.hasCrown);
  if ($("chk-bot-mustache")) $("chk-bot-mustache").checked = j.gender !== "female" && Boolean(ap.hasMustache);
}

function openSettingsTab(tabKey = "live") {
  $("hamburger-modal")?.classList.remove("hidden");
  document.querySelectorAll("#drawer-tabs .d-tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === tabKey);
  });
  document.querySelectorAll(".drawer-scroll .d-pane").forEach((p) => {
    p.classList.toggle("active", p.dataset.pane === tabKey);
  });
  if (tabKey === "live") renderMenuQueueList();
}

function renderHostQueueDrawer() {
  if (IS_OBS || DEBUG_POSE) return;
  const listEl = $("hq-list");
  const countEl = $("hq-count");
  const tabCountEl = $("hq-tab-count");
  const q = latestStageState.queue || [];
  if (countEl) countEl.textContent = String(q.length);
  if (tabCountEl) tabCountEl.textContent = String(q.length);
  if (!listEl) return;

  const isSafeBroadcast = document.body.classList.contains("desktop-safe-hud");
  if (q.length === 0) {
    listEl.innerHTML = isSafeBroadcast
      ? `<div class="hq-empty">Belum ada peserta mengantre.<br/>Tulis jokes atau tebak-tebakan di komentar untuk naik panggung!</div>`
      : `<div class="hq-empty">Belum ada penonton mengantre.<br/>Komentar TikTok / Simulator akan muncul di sini.</div>`;
    return;
  }

  listEl.innerHTML = q.map((item, idx) => {
    const rawName = String(item.nickname || item.username || "Penonton");
    const handle = item.username ? `@${String(item.username).replace(/^@/, "")}` : rawName;
    const initial = escapeHtml(rawName.trim().charAt(0).toUpperCase() || "P");
    const avatarSrc = item.avatar && /^https?:\/\//i.test(item.avatar)
      ? `/api/avatar-proxy?url=${encodeURIComponent(item.avatar)}`
      : "";
    const avatarHtml = avatarSrc
      ? `<span>${initial}</span><img src="${avatarSrc}" alt="" loading="lazy" onerror="this.remove();" />`
      : `<span>${initial}</span>`;
    const giftCoins = Number(item.giftCoins || 0);
    const giftBadge = giftCoins > 0
      ? (isSafeBroadcast
        ? `<span class="hq-gift-badge">⭐ VIP</span>`
        : `<span class="hq-gift-badge">💎 +${giftCoins.toLocaleString("id-ID")} Koin</span>`)
      : "";
    return `
      <div class="hq-card ${item.isVip || item.highlighted || giftCoins > 0 ? "vip" : ""}">
        <div class="hq-card-top">
          <span class="hq-rank">#${idx + 1}</span>
          <div class="hq-avatar">${avatarHtml}</div>
          <div class="hq-user-wrap">
            <div class="hq-user-row">
              <span class="hq-username" title="${escapeHtml(rawName)} (${escapeHtml(handle)})">${escapeHtml(handle)}</span>
              ${giftBadge}
            </div>
          </div>
        </div>
        <div class="hq-joke" title="${escapeHtml(item.comment || "")}">${escapeHtml(item.comment || "")}</div>
        <div class="hq-actions">
          <button class="hq-btn-pin" data-hq-prom="${escapeHtml(item.id)}" title="Panggil Maju Sekarang (Pin Top #1)">⚡ Maju #1</button>
          <button class="hq-btn-del" data-hq-rem="${escapeHtml(item.id)}" title="Hapus dari antrean">🗑️</button>
        </div>
      </div>
    `;
  }).join("");

  listEl.querySelectorAll("[data-hq-prom]").forEach((b) => {
    b.onclick = () => fetch("/api/queue/promote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: b.dataset.hqProm })
    }).catch(() => {});
  });
  listEl.querySelectorAll("[data-hq-rem]").forEach((b) => {
    b.onclick = () => fetch("/api/queue/remove", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: b.dataset.hqRem })
    }).catch(() => {});
  });
}

function renderMenuQueueList() {
  const listEl = $("menu-queue-list");
  const countEl = $("menu-queue-count");
  const q = latestStageState.queue || [];
  if (countEl) countEl.textContent = String(q.length);
  if (!listEl) return;
  if (q.length === 0) {
    listEl.innerHTML = `<div class="mini-note">Belum ada antrean. Kirim komentar di Simulator atau hubungkan TikTok LIVE!</div>`;
    return;
  }
  listEl.innerHTML = q.map((item, idx) => `
    <div class="mq-item ${item.isVip || item.highlighted ? "vip" : ""}">
      <div style="min-width:0;flex:1;">
        <strong>#${idx + 1} ${escapeHtml(item.nickname)}</strong>
        ${item.giftCoins ? `<span style="color:#fde047;font-weight:900;"> (${item.giftCoins}🪙)</span>` : ""}
        <div style="font-size:11px;color:#b5aad0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.comment)}</div>
      </div>
      <div style="display:flex;gap:4px;">
        <button class="spa-btn primary xs" data-qprom="${item.id}" title="Majukan ke #1">⬆️</button>
        <button class="spa-btn danger xs" data-qrem="${item.id}" title="Hapus">✕</button>
      </div>
    </div>
  `).join("");
  listEl.querySelectorAll("[data-qprom]").forEach((b) => {
    b.onclick = () => fetch("/api/queue/promote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.dataset.qprom }) });
  });
  listEl.querySelectorAll("[data-qrem]").forEach((b) => {
    b.onclick = () => fetch("/api/queue/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.dataset.qrem }) });
  });
}

function bindAllSpaUiControls() {
  // --- MAIN MENU 3D BUTTONS ---
  $("btn-menu-play-game")?.addEventListener("click", () => {
    unlockAllAudio();
    openCustomizerModal("join");
  });
  $("btn-menu-play-ai")?.addEventListener("click", async () => {
    unlockAllAudio();
    appConfig.judgeMode = "ai";
    persistHostConfigBackup(appConfig);
    await fetch("/api/room/mode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "ai" }) });
    setAppScreen("stage");
  });
  $("btn-menu-settings")?.addEventListener("click", () => {
    unlockAllAudio();
    $("hamburger-modal")?.classList.remove("hidden");
  });
  $("btn-menu-invite")?.addEventListener("click", () => {
    unlockAllAudio();
    $("qr-modal")?.classList.remove("hidden");
    refreshQrPanelUrls();
  });
  $("btn-menu-director-standby")?.addEventListener("click", async () => {
    unlockAllAudio();
    appConfig.judgeMode = "live_panel";
    persistHostConfigBackup(appConfig);
    await fetch("/api/room/mode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "live_panel" }) });
    setAppScreen("stage");
  });

  // --- IN-GAME TOP CORNER BUTTONS & 1-CLICK HIDE/SHOW HUD CLEAN MODE ---
  $("btn-open-hamburger")?.addEventListener("click", () => {
    $("hamburger-modal")?.classList.remove("hidden");
    renderMenuQueueList();
  });
  $("btn-open-obs-layout")?.addEventListener("click", () => {
    openSettingsTab("display");
    syncObsLayoutEditorControls();
    setTimeout(() => {
      document.querySelector(".obs-layout-box")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 90);
  });
  $("btn-toggle-hud")?.addEventListener("click", () => {
    document.body.classList.add("hud-hidden");
    try { localStorage.setItem(HUD_HIDDEN_KEY, "1"); } catch (_) {}
  });
  $("btn-restore-hud")?.addEventListener("click", () => {
    document.body.classList.remove("hud-hidden");
    try { localStorage.setItem(HUD_HIDDEN_KEY, "0"); } catch (_) {}
  });
  $("btn-safe-hover-menu")?.addEventListener("click", () => {
    $("hamburger-modal")?.classList.remove("hidden");
    renderMenuQueueList();
  });
  $("chk-desktop-safe-hud-bar")?.addEventListener("change", (e) => setDesktopSafeHud(e.target.checked));
  $("chk-desktop-safe-hud-hover")?.addEventListener("change", (e) => setDesktopSafeHud(e.target.checked));
  $("chk-desktop-safe-hud")?.addEventListener("change", (e) => setDesktopSafeHud(e.target.checked));
  $("chk-desktop-safe-show-dock")?.addEventListener("change", (e) => setDesktopSafeShowDock(e.target.checked));
  $("chk-desktop-safe-show-queue")?.addEventListener("change", (e) => setDesktopSafeShowQueue(e.target.checked));

  // Convenient Host Hotkeys: F2 or Ctrl+Shift+H toggles Desktop Safe-HUD Mode cleanly!
  window.addEventListener("keydown", (e) => {
    if (IS_OBS || DEBUG_POSE) return;
    if (e.key === "F2" || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "h")) {
      e.preventDefault();
      setDesktopSafeHud(!document.body.classList.contains("desktop-safe-hud"));
    }
  });
  $("btn-close-hamburger")?.addEventListener("click", () => $("hamburger-modal")?.classList.add("hidden"));
  $("btn-quick-customize")?.addEventListener("click", () => {
    openCustomizerModal(pcHostSeatedSlot >= 0 ? "edit" : "join");
  });
  $("btn-open-qr")?.addEventListener("click", () => {
    $("qr-modal")?.classList.remove("hidden");
    refreshQrPanelUrls();
  });
  $("host-el-credit-pill")?.addEventListener("click", () => {
    openSettingsTab("ai");
    setTimeout(() => $("inp-el-apikey")?.focus(), 120);
  });

  // --- HOST COLLAPSIBLE LIVE QUEUE DRAWER ---
  const queueDrawer = $("host-queue-drawer");
  const queueArrow = $("hq-collapse-arrow");
  const setQueueDrawerCollapsed = (collapsed) => {
    if (!queueDrawer) return;
    queueDrawer.classList.toggle("collapsed", collapsed);
    if (queueArrow) queueArrow.textContent = collapsed ? "◀" : "▶";
    try { localStorage.setItem("pjr_hq_collapsed", collapsed ? "1" : "0"); } catch (_) {}
  };
  let initialCollapsed = window.innerWidth <= 768;
  try {
    const saved = localStorage.getItem("pjr_hq_collapsed");
    if (saved === "1" || saved === "0") initialCollapsed = saved === "1";
  } catch (_) {}
  setQueueDrawerCollapsed(initialCollapsed);

  $("btn-toggle-queue-drawer")?.addEventListener("click", () => {
    setQueueDrawerCollapsed(!queueDrawer?.classList.contains("collapsed"));
  });
  $("btn-hq-clear-all")?.addEventListener("click", () => {
    const qLen = (latestStageState.queue || []).length;
    if (qLen === 0) return;
    fetch("/api/stage/clear-queue", { method: "POST" }).catch(() => {});
  });
  $("btn-close-qr")?.addEventListener("click", () => $("qr-modal")?.classList.add("hidden"));

  // --- STAGE BRANDING, DESK & 3 BOT JUDGE STUDIO CONTROLS ---
  const saveBrandingPatch = () => {
    saveConfigPatch({
      showTitle: ($("inp-show-title")?.value || "PANGGUNG JOKES RECEH").trim() || "PANGGUNG JOKES RECEH",
      showSubtitle: ($("inp-show-subtitle")?.value || "LIVE STAND-UP COMEDY 3D").trim() || "LIVE STAND-UP COMEDY 3D",
      ledIdleTitle: ($("inp-led-title")?.value || "OPEN MIC LIVE!").trim() || "OPEN MIC LIVE!",
      ledIdleSubtitle: ($("inp-led-sub")?.value || "KIRIM JOKES RECEHMU DI KOMENTAR!").trim() || "KIRIM JOKES RECEHMU DI KOMENTAR!",
      deskBoardTitle: ($("inp-desk-title")?.value || "PANGGUNG JOKES RECEH").trim() || "PANGGUNG JOKES RECEH",
      deskBoardSubtitle: ($("inp-desk-sub")?.value || "SIAP NGAKAK!").trim() || "SIAP NGAKAK!",
      deskTheme: $("sel-desk-theme")?.value || "classic_gold"
    });
    showGiftToast({ title: "✅ Tampilan Panggung & Meja Diperbarui!", subtitle: "Papan Neon, Header Atas, Layar LED & Meja Juri langsung tersinkron!" });
  };
  $("btn-save-stage-branding")?.addEventListener("click", saveBrandingPatch);
  $("sel-desk-theme")?.addEventListener("change", saveBrandingPatch);

  document.querySelectorAll("#bot-judge-tabs .bot-tab").forEach((btn) => {
    btn.addEventListener("click", () => loadBotJudgeEditorSlot(Number(btn.dataset.bidx || 0)));
  });
  $("sel-bot-avatar")?.addEventListener("change", () => {
    const preset = JUDGE_AVATAR_PRESETS[$("sel-bot-avatar").value];
    if (!preset) return;
    if ($("sel-bot-hair")) $("sel-bot-hair").value = preset.hairStyle || "quiff";
    if ($("sel-bot-glasses")) $("sel-bot-glasses").value = preset.glassesStyle || "none";
    if ($("sel-bot-neck")) $("sel-bot-neck").value = preset.neckAccessory || "none";
    if ($("inp-bot-outfit")) $("inp-bot-outfit").value = preset.outfitPrimary || "#d97706";
    if ($("inp-bot-haircol")) $("inp-bot-haircol").value = preset.hairColor || "#261a14";
    if ($("chk-bot-crown")) $("chk-bot-crown").checked = Boolean(preset.hasCrown);
  });
  $("btn-save-bot-judge")?.addEventListener("click", () => {
    const current = getActiveAiRoster().map((j) => ({
      name: j.name,
      roleTitle: j.roleTitle,
      gender: j.gender,
      avatarId: j.avatarId,
      badgeColor: j.badgeColor,
      personalityPreset: j.personalityPreset,
      customPersonality: j.customPersonality,
      appearance: { ...(j.appearance || {}) }
    }));
    const gender = $("sel-bot-gender")?.value === "female" ? "female" : "male";
    const avatarId = $("sel-bot-avatar")?.value || current[editingBotJudgeIdx].avatarId;
    const basePreset = JUDGE_AVATAR_PRESETS[avatarId] || JUDGE_AVATAR_PRESETS.bang_budi;
    current[editingBotJudgeIdx] = {
      ...current[editingBotJudgeIdx],
      name: ($("inp-bot-name")?.value || current[editingBotJudgeIdx].name).trim().toUpperCase(),
      roleTitle: ($("inp-bot-role")?.value || current[editingBotJudgeIdx].roleTitle).trim(),
      gender,
      avatarId,
      personalityPreset: $("sel-bot-personality")?.value || "receh",
      customPersonality: ($("inp-bot-custom-pers")?.value || "").trim(),
      appearance: {
        ...basePreset,
        isFemale: gender === "female",
        hasMustache: gender !== "female" && Boolean($("chk-bot-mustache")?.checked),
        hairStyle: $("sel-bot-hair")?.value || basePreset.hairStyle,
        hairColor: $("inp-bot-haircol")?.value || basePreset.hairColor,
        outfitPrimary: $("inp-bot-outfit")?.value || basePreset.outfitPrimary,
        glassesStyle: $("sel-bot-glasses")?.value || "none",
        neckAccessory: $("sel-bot-neck")?.value || "none",
        hasCrown: Boolean($("chk-bot-crown")?.checked)
      }
    };
    saveConfigPatch({ customAiJudges: current });
    if (liveRoomState.mode !== "live_panel") {
      stage.syncJudgePanelLayout(resolveEffectiveAiJudges(current), { force: true });
    }
    const cpNote = current[editingBotJudgeIdx].customPersonality;
    showGiftToast({
      title: `🤖 Bot Juri #${editingBotJudgeIdx + 1} Disimpan!`,
      subtitle: cpNote
        ? `${current[editingBotJudgeIdx].name} — Watak kustom aktif: "${cpNote.slice(0, 46)}"`
        : `${current[editingBotJudgeIdx].name} (${gender === "female" ? "Wanita" : "Pria"}) langsung tampil di meja!`
    });
  });
  $("btn-reset-ai-judges")?.addEventListener("click", () => {
    saveConfigPatch({ customAiJudges: [] });
    if (liveRoomState.mode !== "live_panel") {
      stage.syncJudgePanelLayout(resolveEffectiveAiJudges([]), { force: true });
    }
    loadBotJudgeEditorSlot(editingBotJudgeIdx);
  });
  $("btn-test-cricket-vfx")?.addEventListener("click", () => {
    $("hamburger-modal")?.classList.add("hidden");
    socket?.emit("show_cue", { type: "test_vfx", kind: "cricket" });
    applyMasterShowCue({ type: "test_vfx", kind: "cricket" });
  });
  $("btn-test-tomato-vfx")?.addEventListener("click", () => {
    $("hamburger-modal")?.classList.add("hidden");
    socket?.emit("show_cue", { type: "test_vfx", kind: "tomato" });
    applyMasterShowCue({ type: "test_vfx", kind: "tomato" });
  });
  $("btn-test-trophy-vfx")?.addEventListener("click", () => {
    $("hamburger-modal")?.classList.add("hidden");
    socket?.emit("show_cue", { type: "test_vfx", kind: "trophy" });
    applyMasterShowCue({ type: "test_vfx", kind: "trophy" });
  });

  // --- HAMBURGER FOOTER SHORTCUTS ---
  $("btn-menu-edit-char")?.addEventListener("click", () => {
    $("hamburger-modal")?.classList.add("hidden");
    openCustomizerModal(pcHostSeatedSlot >= 0 ? "edit" : "join");
  });
  $("btn-menu-open-invite")?.addEventListener("click", () => {
    $("hamburger-modal")?.classList.add("hidden");
    $("qr-modal")?.classList.remove("hidden");
    refreshQrPanelUrls();
  });
  $("btn-menu-back-main")?.addEventListener("click", () => {
    $("hamburger-modal")?.classList.add("hidden");
    setAppScreen("main_menu");
  });

  // --- HAMBURGER TABS ---
  document.querySelectorAll("#drawer-tabs .d-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#drawer-tabs .d-tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".drawer-scroll .d-pane").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      document.querySelector(`.drawer-scroll .d-pane[data-pane="${tab.dataset.tab}"]`)?.classList.add("active");
    });
  });

  // --- TIKTOK LIVE CONNECT (Single-Flight Button Guard + Live Error & Chat Counter!) ---
  const formatTikTokStatusPill = (st) => {
    if (!st) return { text: "Offline", online: false };
    if (st.connected) {
      const v = Number(st.viewerCount || 0);
      const c = Number(st.chatCount || 0);
      const g = Number(st.giftCount || 0);
      return { text: `Terhubung @${st.username} (${v} • ${c} chat • ${g} gift)`, online: true };
    }
    if (st.connecting) return { text: `Menghubungkan @${st.username || ""}...`, online: false };
    return { text: st.lastError || st.error || "Offline", online: false };
  };
  let tiktokConnectBusy = false;
  $("btn-tiktok-connect")?.addEventListener("click", async () => {
    if (tiktokConnectBusy) return;
    const username = $("inp-tiktok-user")?.value.trim();
    if (!username) return;
    const btn = $("btn-tiktok-connect");
    const pill = $("tiktok-conn-pill");
    tiktokConnectBusy = true;
    if (btn) btn.disabled = true;
    if (pill) { pill.textContent = "Menghubungkan..."; pill.classList.remove("online"); }
    try {
      const r = await fetch("/api/tiktok/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username })
      }).then((x) => x.json()).catch((e) => ({ ok: false, error: e.message }));
      if (pill) {
        const view = r.status ? formatTikTokStatusPill(r.status) : { text: r.ok ? `Terhubung @${username.replace(/^@/, "")}` : (r.error || "Gagal"), online: Boolean(r.ok) };
        pill.textContent = view.text;
        pill.classList.toggle("online", view.online);
      }
    } finally {
      tiktokConnectBusy = false;
      if (btn) btn.disabled = false;
    }
  });
  $("btn-tiktok-disconnect")?.addEventListener("click", async () => {
    await fetch("/api/tiktok/disconnect", { method: "POST" });
    const pill = $("tiktok-conn-pill");
    if (pill) { pill.textContent = "Offline"; pill.classList.remove("online"); }
  });

  // --- OFFLINE COMMENT SIMULATOR ---
  $("btn-sim-random")?.addEventListener("click", () => {
    const pick = SIMULATOR_JOKE_SAMPLES[Math.floor(Math.random() * SIMULATOR_JOKE_SAMPLES.length)];
    if ($("inp-sim-comment") && pick) $("inp-sim-comment").value = pick.comment;
  });
  $("btn-sim-follow")?.addEventListener("click", () => {
    const nickname = $("inp-sim-nick")?.value.trim() || "Penggemar Receh";
    const username = $("inp-sim-user")?.value.trim().replace(/^@/, "") || "follower_baru";
    fetch("/api/simulate/follow", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, username })
    }).catch(() => {});
  });
  $("btn-sim-send")?.addEventListener("click", async () => {
    const nickname = $("inp-sim-nick")?.value.trim() || "Penonton";
    const username = $("inp-sim-user")?.value.trim() || nickname.toLowerCase().replace(/[^a-z0-9_]/g, "");
    const comment = $("inp-sim-comment")?.value.trim() || "";
    const fb = $("sim-feedback");
    if (!comment) {
      if (fb) fb.textContent = "⚠️ Tulis jokes dulu!";
      return;
    }
    const res = await fetch("/api/simulate/comment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, username, comment })
    }).then((r) => r.json()).catch(() => ({ ok: false, error: "Gagal kirim" }));

    if (fb) {
      if (res.ok) fb.textContent = `✅ ${nickname} masuk antrean!`;
      else if (res.spamLocked) fb.textContent = `🔒 Anti-Spam Lock: ${res.error}`;
      else fb.textContent = `⛔ ${res.error || "Diblokir filter"}`;
    }
    if (res.ok && $("inp-sim-comment")) $("inp-sim-comment").value = "";
  });

  // --- 9-TIER CUMULATIVE GIFT COIN SIMULATOR ---
  document.querySelectorAll("#gift-coin-btn-grid [data-coins]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const coins = Number(btn.dataset.coins || 1);
      const username = $("inp-gift-user")?.value.trim() || "budireceh99";
      const nickname = $("inp-gift-nick")?.value.trim() || "Sultan Budi";
      await fetch("/api/simulate/gift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, nickname, coins, giftName: `Gift ${coins} Koin` })
      });
    });
  });

  // --- QUEUE ACTIONS ---
  $("btn-menu-pause")?.addEventListener("click", async () => {
    const nextPaused = !latestStageState.paused;
    await fetch("/api/stage/pause", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paused: nextPaused }) });
  });
  $("btn-menu-clear-q")?.addEventListener("click", () => fetch("/api/stage/clear-queue", { method: "POST" }));
  $("btn-menu-reset-stage")?.addEventListener("click", () => fetch("/api/stage/reset", { method: "POST" }));

  // --- GRAPHICS SETTINGS ---
  document.querySelectorAll("#gfx-quality-row [data-quality]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#gfx-quality-row [data-quality]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const q = btn.dataset.quality;
      const patch = { graphicsQuality: q };
      if (q === "low") {
        patch.enableDoF = false;
        patch.enableBloom = false;
        patch.enablePlanarReflection = false;
        patch.motionBlurEnabled = false;
      } else if (q === "medium") {
        patch.enableDoF = false;
        patch.enablePlanarReflection = false;
        patch.motionBlurEnabled = false;
      } else {
        patch.enableDoF = true;
        patch.enableBloom = true;
        patch.enablePlanarReflection = true;
        patch.motionBlurEnabled = true;
      }
      saveConfigPatch(patch);
      syncSettingsControlsFromConfig();
    });
  });
  $("chk-motion-blur")?.addEventListener("change", (e) => saveConfigPatch({ motionBlurEnabled: e.target.checked }));
  $("chk-enable-dof")?.addEventListener("change", (e) => saveConfigPatch({ enableDoF: e.target.checked }));
  $("chk-enable-bloom")?.addEventListener("change", (e) => saveConfigPatch({ enableBloom: e.target.checked }));
  $("chk-enable-refl")?.addEventListener("change", (e) => saveConfigPatch({ enablePlanarReflection: e.target.checked }));
  $("chk-frame-916")?.addEventListener("change", (e) => {
    document.body.classList.toggle("frame-916", e.target.checked);
    setTimeout(() => stage.handleResize(), 40);
  });
  $("rng-dpr-scale")?.addEventListener("input", (e) => {
    const v = Number(e.target.value);
    if ($("val-dpr-scale")) $("val-dpr-scale").textContent = `${v.toFixed(2)}x`;
    saveConfigPatch({ dprScale: v });
  });
  $("rng-fov-off")?.addEventListener("input", (e) => {
    const v = Number(e.target.value);
    if ($("val-fov-off")) $("val-fov-off").textContent = `${v}°`;
    saveConfigPatch({ cameraFovOffset: v });
  });
  $("rng-cam-dist")?.addEventListener("input", (e) => {
    const v = Number(e.target.value);
    if ($("val-cam-dist")) $("val-cam-dist").textContent = `${v.toFixed(1)}m`;
    saveConfigPatch({ cameraDistanceOffset: v });
  });

  // --- AUDIO SETTINGS ---
  $("rng-bgm-vol")?.addEventListener("input", (e) => {
    const pct = Number(e.target.value);
    if ($("val-bgm-vol")) $("val-bgm-vol").textContent = `${pct}%`;
    saveConfigPatch({ bgmVolume: pct / 100 });
  });
  $("rng-sfx-vol")?.addEventListener("input", (e) => {
    const pct = Number(e.target.value);
    if ($("val-sfx-vol")) $("val-sfx-vol").textContent = `${pct}%`;
    saveConfigPatch({ sfxVolume: pct / 100 });
  });
  $("chk-host-mic-duck")?.addEventListener("change", (e) => saveConfigPatch({ hostMicMode: e.target.checked }));
  $("chk-desktop-monitor-voice")?.addEventListener("change", (e) => {
    saveConfigPatch({ desktopMonitorVoiceWithObs: e.target.checked });
    voiceEngine.syncRemotePlaybackMute();
  });
  document.querySelectorAll(".sfx-pad[data-sfx]").forEach((b) => {
    b.addEventListener("click", () => {
      unlockAllAudio();
      socket?.emit("host_sfx", { slotId: b.dataset.sfx });
    });
  });
  $("btn-pc-stop-all-sfx")?.addEventListener("click", () => {
    audio.stopAllSfx();
    socket?.emit("host_sfx", { action: "stop_all" });
  });

  // Mount v8.37 Custom BGM/SFX Library & Waveform Cutter (31 Slots + Per-Tier Gift + Per-Gift Name SFX!)
  const AUDIO_ASSIGN_BACKUP_KEY = "pjr_audio_assign_backup_v1";
  const saveAudioAssignBackup = (lib) => {
    if (IS_OBS || DEBUG_POSE || !lib) return;
    try {
      localStorage.setItem(AUDIO_ASSIGN_BACKUP_KEY, JSON.stringify({
        assignments: lib.assignments || {},
        giftNameMap: lib.giftNameMap || {},
        savedAt: Date.now()
      }));
    } catch (_) {}
  };
  window.__saveAudioAssignBackup = saveAudioAssignBackup;

  if (!IS_OBS && $("pc-audio-library-mount")) {
    audioCutterUI = new AudioLibraryCutterUI({
      containerEl: $("pc-audio-library-mount"),
      getLibrary: () => audioLibraryState,
      getSlots: () => serverAudioSlots,
      onLibraryUpdated: (lib) => {
        audioLibraryState = lib || { items: [], assignments: {}, giftNameMap: {} };
        audio.setAudioLibrary(audioLibraryState);
        saveAudioAssignBackup(audioLibraryState);
      },
      onTriggerSfx: ({ itemId, slotId }) => {
        unlockAllAudio();
        if (itemId) socket?.emit("host_sfx", { itemId });
        else if (slotId) socket?.emit("host_sfx", { slotId });
      },
      onTestSlot: (slotId) => {
        unlockAllAudio();
        audio.playSfx(slotId, { bypassMute: true, keepOverlap: true, syncBroadcast: false });
      },
      onStopAllSfx: () => {
        audio.stopAllSfx();
        socket?.emit("host_sfx", { action: "stop_all" });
      },
      ensureAudioCtx: () => audio.ensureContext()
    });
  }

  // --- AI & DUAL INDEPENDENT TTS + ELEVENLABS LIVE CREDIT & KEY SWAP ---
  document.querySelectorAll("#judge-mode-row [data-jmode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await fetch("/api/room/mode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: btn.dataset.jmode }) });
    });
  });
  $("sel-ai-provider")?.addEventListener("change", (e) => saveConfigPatch({ aiProvider: e.target.value }));
  $("sel-judge-countdown")?.addEventListener("change", (e) => saveConfigPatch({ judgingCountdownSec: Number(e.target.value) }));
  $("sel-judge-turn-mode")?.addEventListener("change", (e) => saveConfigPatch({ judgeTurnMode: e.target.value }));
  $("sel-judge-turn-sec")?.addEventListener("change", (e) => saveConfigPatch({ judgeTurnAutoSec: Number(e.target.value) }));
  $("sel-contestant-tts")?.addEventListener("change", (e) => saveConfigPatch({ contestantTtsProvider: e.target.value }));
  $("sel-judge-tts")?.addEventListener("change", (e) => saveConfigPatch({ judgeTtsProvider: e.target.value }));

  $("btn-open-el-apikeys")?.addEventListener("click", () => {
    window.open("https://elevenlabs.io/app/settings/api-keys", "_blank", "noopener,noreferrer");
  });
  $("btn-refresh-el-credits")?.addEventListener("click", async () => {
    if ($("el-credit-remaining")) $("el-credit-remaining").textContent = "Mengecek saldo...";
    const info = await fetch("/api/elevenlabs/credits").then((r) => r.json()).catch(() => ({ ok: false }));
    renderElevenLabsCredits(info);
  });
  $("btn-swap-el-key")?.addEventListener("click", async () => {
    const apiKey = $("inp-el-apikey")?.value.trim() || "";
    const msgEl = $("el-key-msg");
    if (msgEl) msgEl.textContent = "⏳ Menyimpan API key & mengecek saldo...";
    try {
      if (apiKey) localStorage.setItem("pjr_host_el_key", apiKey);
      else localStorage.removeItem("pjr_host_el_key");
    } catch (_) {}
    const res = await fetch("/api/elevenlabs/update-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey })
    }).then((r) => r.json()).catch(() => ({ ok: false }));
    if (res.credits) renderElevenLabsCredits(res.credits);
    if (msgEl) {
      msgEl.textContent = res.credits?.ok
        ? "✅ API Key aktif & tersimpan permanen di Desktop ini (anti-hilang saat refresh/restart)!"
        : (apiKey ? "⚠️ Disimpan lokal, tapi ElevenLabs menolak key (cek kuota/key valid)." : "ℹ️ API Key dihapus (Mode Gratis aktif).");
    }
    if ($("inp-el-apikey")) $("inp-el-apikey").value = "";
  });

  // --- DISPLAY & MODERATION PREFS ---
  $("chk-show-avatar")?.addEventListener("change", (e) => saveConfigPatch({ showViewerAvatar: e.target.checked }));
  $("chk-show-username")?.addEventListener("change", (e) => saveConfigPatch({ showViewerUsername: e.target.checked }));
  $("chk-show-banner")?.addEventListener("change", (e) => saveConfigPatch({ showTopBanner: e.target.checked }));
  $("chk-show-telemetry")?.addEventListener("change", (e) => saveConfigPatch({ showLiveTelemetry: e.target.checked }));
  $("chk-only-jokes-mode")?.addEventListener("change", (e) => saveConfigPatch({ onlyJokesMode: e.target.checked }));
  $("chk-show-activity-feed")?.addEventListener("change", (e) => {
    saveConfigPatch({ showLiveActivityFeed: e.target.checked });
    renderLiveProofFeed();
  });

  // --- OBS / TIKTOK LIVE UI SCALE & POSITION EDITOR ---
  document.querySelectorAll("#obs-el-tabs .obs-el-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedObsLayoutKey = btn.dataset.obsEl || "topBanner";
      syncObsLayoutEditorControls();
    });
  });
  const onObsSliderInput = () => {
    const layout = normalizeObsUiLayout(appConfig.obsUiLayout || {});
    layout[selectedObsLayoutKey] = {
      scale: Number($("rng-obs-scale")?.value ?? 1),
      x: Number($("rng-obs-x")?.value ?? 0),
      y: Number($("rng-obs-y")?.value ?? 0)
    };
    commitObsLayoutChange(layout, false);
  };
  $("rng-obs-scale")?.addEventListener("input", onObsSliderInput);
  $("rng-obs-x")?.addEventListener("input", onObsSliderInput);
  $("rng-obs-y")?.addEventListener("input", onObsSliderInput);
  $("chk-obs-layout-preview")?.addEventListener("change", (e) => {
    const layout = normalizeObsUiLayout(appConfig.obsUiLayout || {});
    layout.previewDummy = Boolean(e.target.checked);
    commitObsLayoutChange(layout, true);
  });
  $("btn-obs-layout-reset-one")?.addEventListener("click", () => {
    const layout = normalizeObsUiLayout(appConfig.obsUiLayout || {});
    layout[selectedObsLayoutKey] = { scale: 1, x: 0, y: 0 };
    commitObsLayoutChange(layout, true);
  });
  $("btn-obs-layout-reset-all")?.addEventListener("click", () => {
    const fresh = normalizeObsUiLayout({ previewDummy: false });
    commitObsLayoutChange(fresh, true, { allowResetObs: true });
    if ($("obs-layout-sync-status")) $("obs-layout-sync-status").textContent = "♻️ Semua posisi & skala UI dikembalikan ke default.";
  });
  $("btn-obs-layout-sync")?.addEventListener("click", () => {
    const ts = Date.now();
    const backup = loadHostConfigBackup() || {};
    const payload = { ...backup, obsUiLayout: normalizeObsUiLayout(appConfig.obsUiLayout || {}), _hostSavedAt: ts };
    persistHostConfigBackup(payload, { touchTimestamp: true });
    fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then(() => {
      if ($("obs-layout-sync-status")) $("obs-layout-sync-status").textContent = "✅ Tata letak & semua setting berhasil dikirim ulang ke server & OBS!";
    }).catch(() => {
      if ($("obs-layout-sync-status")) $("obs-layout-sync-status").textContent = "⚠️ Gagal sinkron ke server — coba klik lagi.";
    });
  });
  $("btn-obs-layout-export")?.addEventListener("click", () => {
    persistHostConfigBackup(appConfig, { touchTimestamp: true });
    const data = loadHostConfigBackup() || {};
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `panggung-jokes-preset-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    if ($("obs-layout-sync-status")) $("obs-layout-sync-status").textContent = "💾 Preset UI & setting berhasil di-download (.json)!";
  });
  $("btn-obs-layout-import")?.addEventListener("click", () => {
    $("inp-obs-layout-import-file")?.click();
  });
  $("inp-obs-layout-import-file")?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      if (!parsed || typeof parsed !== "object") throw new Error("Format preset tidak valid");
      const clean = { _hostSavedAt: Date.now() };
      for (const k of HOST_CONFIG_BACKUP_FIELDS) {
        if (parsed[k] !== undefined && k !== "_hostSavedAt") clean[k] = parsed[k];
      }
      appConfig = { ...appConfig, ...clean };
      persistHostConfigBackup(appConfig, { touchTimestamp: true, allowResetObs: true });
      applyConfigFromServer(appConfig);
      await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clean)
      });
      if ($("obs-layout-sync-status")) $("obs-layout-sync-status").textContent = "✅ Preset berhasil dimuat & langsung diterapkan ke Desktop + OBS!";
    } catch (err) {
      if ($("obs-layout-sync-status")) $("obs-layout-sync-status").textContent = `❌ Gagal import preset: ${err.message}`;
    } finally {
      e.target.value = "";
    }
  });

  // --- PC HOST IN-GAME DOCK BUTTONS ---
  $("btn-pc-mic")?.addEventListener("click", async () => {
    unlockAllAudio();
    if (pcHostSeatedSlot < 0) {
      socket?.emit("judge_join", { isHost: true, name: pcHostName, roleTitle: pcHostRole, avatarId: pcHostAvatarId, appearance: pcHostAppearance });
    }
    const res = await voiceEngine.toggleMute();
    if (res?.ok && voiceEngine.micActive && !voiceEngine.localMuted) {
      socket?.emit("rtc_request_peers");
    }
  });
  $("btn-pc-start-judge")?.addEventListener("click", () => {
    socket?.emit("judging_session", { active: true });
  });
  $("btn-pc-skip")?.addEventListener("click", () => {
    fetch("/api/stage/skip", { method: "POST" });
  });
  $("btn-pc-talk-done")?.addEventListener("click", () => {
    const activeSpeaker = (liveRoomState.judges || [])[liveRoomState.talkingSlotIndex];
    const isMine = activeSpeaker && (activeSpeaker.socketId === socket?.id || activeSpeaker.isHost);
    socket?.emit("judge_talk_done", isMine ? { isHost: true } : { forceHost: true });
  });
  const camPopup = $("pc-cam-popup");
  const camToggle = $("btn-pc-cam-toggle");
  const closeCamPopup = () => {
    camPopup?.classList.add("hidden");
    camToggle?.classList.remove("active");
    camToggle?.setAttribute("aria-expanded", "false");
  };
  camToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = camPopup?.classList.contains("hidden");
    if (willOpen) {
      camPopup?.classList.remove("hidden");
      camToggle.classList.add("active");
      camToggle.setAttribute("aria-expanded", "true");
    } else {
      closeCamPopup();
    }
  });
  document.addEventListener("click", (e) => {
    if (!camPopup || camPopup.classList.contains("hidden")) return;
    if (!e.target?.closest?.("#pc-cam-popup") && !e.target?.closest?.("#btn-pc-cam-toggle")) {
      closeCamPopup();
    }
  });
  document.querySelectorAll(".cam-btn[data-cam]").forEach((btn) => {
    btn.addEventListener("click", () => {
      socket?.emit("camera_focus", { shot: btn.dataset.cam, force: true });
      closeCamPopup();
    });
  });

  // --- QR MODAL BUTTONS (ZERO NEW TAB, AUTO window.location.origin + Local HTTPS/HTTP Toggle!) ---
  $("btn-qr-mode-https")?.addEventListener("click", () => {
    qrLocalUseHttps = true;
    refreshQrPanelUrls();
  });
  $("btn-qr-mode-http")?.addEventListener("click", () => {
    qrLocalUseHttps = false;
    refreshQrPanelUrls();
  });
  $("btn-copy-host-url")?.addEventListener("click", () => {
    const t = $("qr-host-url")?.textContent || `${resolveShareOrigin().origin}/host`;
    navigator.clipboard?.writeText(t).catch(() => {});
    $("btn-copy-host-url").textContent = "✅ Disalin!";
    setTimeout(() => { $("btn-copy-host-url").textContent = "📋 Salin Link Host"; }, 1800);
  });
  $("btn-copy-juri-url")?.addEventListener("click", () => {
    const t = $("qr-juri-url")?.textContent || `${resolveShareOrigin().origin}/juri`;
    navigator.clipboard?.writeText(t).catch(() => {});
    $("btn-copy-juri-url").textContent = "✅ Disalin!";
    setTimeout(() => { $("btn-copy-juri-url").textContent = "📋 Salin Link Invite"; }, 1800);
  });
  $("btn-regen-qr-invite")?.addEventListener("click", () => fetch("/api/room/regenerate-invite", { method: "POST" }));
  $("btn-copy-obs")?.addEventListener("click", () => {
    const obsUrl = resolveObsUrl();
    navigator.clipboard?.writeText(obsUrl).catch(() => {});
    $("btn-copy-obs").textContent = "✅ Link OBS Disalin!";
    setTimeout(() => { $("btn-copy-obs").textContent = "📺 Salin Link OBS"; }, 2000);
  });
}

function resolveObsUrl() {
  const isLoopback = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname);
  if (isLoopback) {
    const port = window.location.port || liveRoomState.urls?.port || 3001;
    return `http://127.0.0.1.nip.io:${port}/?obs=1`;
  }
  return `${window.location.origin.replace(/\/+$/, "")}/?obs=1`;
}

function resolveShareOrigin() {
  const rawOrigin = window.location.origin.replace(/\/+$/, "");
  const isLoopback = /^(localhost|127\.0\.0\.1|\[::1\]|127\.0\.0\.1\.nip\.io)$/i.test(window.location.hostname);
  const isPrivateLan = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname);
  const u = liveRoomState.urls || {};
  const lanIp = u.lanIp || "";
  const httpsPort = u.httpsPort || null;

  // 1) Cloud Hosting (Render / Railway / Custom HTTPS domain): ALWAYS use window.location.origin automatically!
  if (!isLoopback && !isPrivateLan) {
    return { origin: rawOrigin, mode: "cloud", isHttps: rawOrigin.startsWith("https://"), lanIp: location.host };
  }
  // 2) Local PC with Auto Local HTTPS (selfsigned certs/key.pem & certs/cert.pem on :3443) -> HP Mic works on Wi-Fi!
  if (httpsPort && lanIp && lanIp !== "127.0.0.1" && qrLocalUseHttps) {
    return { origin: `https://${lanIp}:${httpsPort}`, mode: "local_https", isHttps: true, hasHttpsOption: true, lanIp, httpsPort };
  }
  // 3) Local HTTP LAN fallback (zero certificate prompt, but browser blocks mic on HTTP)
  const port = window.location.port || u.port || 3001;
  if ((isLoopback || isPrivateLan) && lanIp && lanIp !== "127.0.0.1") {
    return { origin: `http://${lanIp}:${port}`, mode: "local_http", isHttps: false, hasHttpsOption: Boolean(httpsPort), lanIp, httpsPort };
  }
  return { origin: rawOrigin, mode: rawOrigin.startsWith("https://") ? "local_https" : "local_http", isHttps: rawOrigin.startsWith("https://"), hasHttpsOption: Boolean(httpsPort), lanIp: lanIp || window.location.hostname };
}

function refreshQrPanelUrls() {
  const info = resolveShareOrigin();
  const origin = info.origin;
  const juriPath = liveRoomState.urls?.juriPath
    || (liveRoomState.roomCode && liveRoomState.inviteToken
      ? `/juri?r=${encodeURIComponent(liveRoomState.roomCode)}&t=${encodeURIComponent(liveRoomState.inviteToken)}`
      : "/juri");

  const hostUrl = `${origin}/host`;
  const juriUrl = `${origin}${juriPath}`;
  const obsUrl = resolveObsUrl();

  if ($("qr-obs-url")) $("qr-obs-url").textContent = obsUrl;
  if ($("qr-host-url")) $("qr-host-url").textContent = hostUrl;
  if ($("qr-juri-url")) $("qr-juri-url").textContent = juriUrl;

  const showLocalToggles = info.mode !== "cloud" && info.hasHttpsOption;
  $("btn-qr-mode-https")?.classList.toggle("hidden", !showLocalToggles);
  $("btn-qr-mode-http")?.classList.toggle("hidden", !showLocalToggles);
  $("btn-qr-mode-https")?.classList.toggle("active", info.mode === "local_https");
  $("btn-qr-mode-http")?.classList.toggle("active", info.mode === "local_http");
  $("qr-origin-badge")?.classList.toggle("hidden", showLocalToggles);

  if ($("qr-origin-badge") && !showLocalToggles) {
    $("qr-origin-badge").textContent = info.mode === "cloud"
      ? `🔒 HTTPS Hosting Aktif (${location.host})`
      : `📶 Wi-Fi Lokal HTTP (${info.lanIp}:${window.location.port || 3001})`;
  }
  if ($("qr-lan-info")) {
    if (info.mode === "cloud") {
      $("qr-lan-info").textContent = `🟢 Domain HTTPS Hosting Aktif (${origin}) — Teman dari mana saja (Wi-Fi/4G/5G) langsung masuk & Mic 100% AKTIF!`;
    } else if (info.mode === "local_https") {
      $("qr-lan-info").textContent = `🟢 Wi-Fi HTTPS Aktif (${origin}) — Mic 100% AKTIF! (Klik Advanced → Proceed 1x saat layar sertifikat muncul)`;
    } else {
      $("qr-lan-info").textContent = `⚡ Wi-Fi HTTP Langsung Masuk (${origin}) — Tanpa layar Advanced, cocok tes cepat di 1 Wi-Fi (Mic nonaktif di HTTP).`;
    }
  }
  const warnBox = $("qr-localhost-warn");
  if (warnBox) {
    warnBox.classList.toggle("hidden", info.mode === "cloud");
    if (info.mode === "local_https") {
      warnBox.innerHTML = `<strong>🔒 Mode Wi-Fi HTTPS Lokal (Mic Aktif • 1x Klik Konfirmasi):</strong><span>Di Chrome/HP akan muncul <em>"Your connection is not private"</em> (normal untuk SSL lokal). Klik <strong>1) Advanced / Lanjutan</strong> → <strong>2) Proceed to ${info.lanIp} (unsafe) / Lanjutkan ke situs</strong>, lalu halaman &amp; Mic langsung aktif! Untuk link internet tanpa layar ini (beda rumah/4G), deploy ke <strong>Render</strong>.</span>`;
    } else if (info.mode === "local_http") {
      warnBox.innerHTML = `<strong>⚡ Mode Wi-Fi HTTP Lokal (Langsung Terbuka Tanpa Warning):</strong><span>Hanya untuk teman di <strong>1 Wi-Fi yang sama</strong> (browser memblokir Mic di HTTP). Pindah ke tab <strong>Wi-Fi HTTPS</strong> agar Mic aktif, atau deploy ke <strong>Render</strong> untuk teman beda Wi-Fi/4G.</span>`;
    }
  }

  const hostImg = $("qr-host-img");
  const juriImg = $("qr-juri-img");
  if (hostUrl !== lastRenderedHostQr && hostImg) {
    lastRenderedHostQr = hostUrl;
    hostImg.src = `/api/qr.png?text=${encodeURIComponent(hostUrl)}`;
  }
  if (juriUrl !== lastRenderedJuriQr && juriImg) {
    lastRenderedJuriQr = juriUrl;
    juriImg.src = `/api/qr.png?text=${encodeURIComponent(juriUrl)}`;
  }
}

// ============================================================================
// SOCKET.IO REAL-TIME ENGINE (<5ms Binary Lip-Sync + 3-Stage Flow + 9-Tier Gift VFX)
// ============================================================================
function applyConfigFromServer(cfg) {
  appConfig = { ...appConfig, ...cfg };
  stage.applyGraphicsSettings(appConfig);
  audio.setVolumes({ bgmVolume: appConfig.bgmVolume, sfxVolume: appConfig.sfxVolume });
  audio.setHostMicMode(appConfig.hostMicMode);
  audio.setCustomAudio(appConfig.customAudio || {});
  applyViewerDisplayPrefs();
  syncSettingsControlsFromConfig();

  if ($("banner-title")) $("banner-title").textContent = appConfig.showTitle || "PANGGUNG JOKES RECEH";
  if ($("banner-sub")) $("banner-sub").textContent = appConfig.showSubtitle || "LIVE STAND-UP COMEDY 3D";
  $("live-telemetry-row")?.classList.toggle("hidden", !IS_OBS && appConfig.showLiveTelemetry === false);
  $("broadcast-pill")?.classList.toggle("hidden", appConfig.showTopBanner === false);
  applyObsUiLayout(appConfig.obsUiLayout || {});
  voiceEngine.syncRemotePlaybackMute();
  renderLiveProofFeed();
  if (liveRoomState.mode !== "live_panel" && !DEBUG_POSE) {
    stage.syncJudgePanelLayout(getActiveAiRoster());
  }
}

function updateStatsUI(st) {
  latestStageState = st;
  const stats = st.stats || {};
  if ($("count-performed")) $("count-performed").textContent = stats.totalPerformed || 0;
  if ($("count-golden")) $("count-golden").textContent = stats.goldenCount || 0;
  if ($("count-queue")) $("count-queue").textContent = (st.queue || []).length;
  if ($("btn-menu-pause")) $("btn-menu-pause").textContent = st.paused ? "▶ Lanjut" : "⏸ Jeda";
  updateSultanHallOfFameBanner(st.sultanHallOfFame || []);
  renderMenuQueueList();
  renderHostQueueDrawer();
}

// Expose socket safely for debug pose isolation
if (DEBUG_POSE) window.__DISABLE_MIRROR_SYNC__ = true;
function connectSocketIO() {
  if (DEBUG_POSE) return;
  socket = window.io({
    query: { role: "stage", obs: IS_OBS ? "1" : "0" },
    transports: ["websocket", "polling"]
  });

  socket.on("init", (p) => {
    if (clientBuildId && p.buildId && clientBuildId !== p.buildId) {
      location.reload();
      return;
    }
    clientBuildId = p.buildId;
    applyConfigFromServer(p.config || {});
    if (Array.isArray(p.audioEventSlots) && p.audioEventSlots.length > 0) {
      serverAudioSlots = p.audioEventSlots;
    }
    if (p.audioLibrary) {
      audioLibraryState = p.audioLibrary;
      audio.setAudioLibrary(audioLibraryState);
      audioCutterUI?.render();
    }
    // Auto-restore Host's custom SFX slot assignments & Per-Gift Name SFX rules after cloud restart!
    if (!IS_OBS && !DEBUG_POSE && p.configIsFreshDefault) {
      try {
        const rawAud = localStorage.getItem("pjr_audio_assign_backup_v1");
        if (rawAud) {
          const parsedAud = JSON.parse(rawAud);
          const hasRules = Object.values(parsedAud?.assignments || {}).some(Boolean)
            || Object.keys(parsedAud?.giftNameMap || {}).length > 0;
          if (hasRules) {
            fetch("/api/audio/library/restore-assignments", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                assignments: parsedAud.assignments || {},
                giftNameMap: parsedAud.giftNameMap || {}
              })
            }).catch(() => {});
          }
        }
      } catch (_) {}
    }
    obsCount = Number(p.stage?.obsCount || 0);
    syncMirrorMute();
    updateStatsUI(p.stage || {});
    if (p.room) syncRoomToStage(p.room);
    if (!IS_OBS && !DEBUG_POSE) {
      // 1) Bulletproof Auto-Restore ALL Host custom settings & OBS UI Layout from Desktop localStorage!
      // Works even if server restarted/redeployed AND another endpoint (e.g. update-key/room-mode) already touched config.json!
      const backupCfg = loadHostConfigBackup();
      const backupTs = Number(backupCfg?._hostSavedAt || 0);
      const serverTs = Number(p.config?._hostSavedAt || 0);
      const localHasCustomObs = hasCustomObsUiLayout(backupCfg?.obsUiLayout);
      const serverHasCustomObs = hasCustomObsUiLayout(p.config?.obsUiLayout);
      const shouldRestoreFromDesktop = Boolean(backupCfg) && (
        Boolean(p.configIsFreshDefault)
        || (backupTs > serverTs)
        || (localHasCustomObs && !serverHasCustomObs)
      );

      if (shouldRestoreFromDesktop) {
        const restorePayload = { ...backupCfg, _hostSavedAt: Math.max(backupTs, Date.now()) };
        appConfig = { ...appConfig, ...restorePayload };
        persistHostConfigBackup(appConfig, { touchTimestamp: false });
        applyConfigFromServer(appConfig);
        fetch("/api/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(restorePayload)
        }).catch(() => {});
        if (backupCfg.judgeMode === "ai" || backupCfg.judgeMode === "live_panel") {
          fetch("/api/room/mode", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: backupCfg.judgeMode })
          }).catch(() => {});
        }
      } else if (!backupCfg && p.config && !p.configIsFreshDefault) {
        // Seed local backup ONLY from a genuinely saved server config (never overwrite with blank defaults!)
        persistHostConfigBackup(p.config, { touchTimestamp: false });
      }

      // 2) Auto-restore Host's ElevenLabs API Key from Desktop localStorage if cloud server restarted/redeployed!
      let savedElKey = "";
      try { savedElKey = String(localStorage.getItem("pjr_host_el_key") || "").trim(); } catch (_) {}
      if (!p.config?.hasElevenLabsKey && savedElKey) {
        fetch("/api/elevenlabs/update-key", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ apiKey: savedElKey })
        })
          .then((r) => r.json())
          .then((res) => { if (res?.credits) renderElevenLabsCredits(res.credits); })
          .catch(() => {});
      } else {
        scheduleElevenLabsCreditsRefresh(150);
      }
    }
    if (Array.isArray(p.recentLiveActivity)) {
      liveProofFeedBuffer.length = 0;
      for (const act of p.recentLiveActivity) liveProofFeedBuffer.push(act);
      renderLiveProofFeed();
    }
    if (p.tiktokStatus) {
      updateLiveProofStats(p.tiktokStatus);
      const pill = $("tiktok-conn-pill");
      if (pill) {
        const st = p.tiktokStatus;
        pill.textContent = st.connected
          ? `Terhubung @${st.username} (${Number(st.viewerCount || 0)} • ${Number(st.chatCount || 0)} chat • ${Number(st.giftCount || 0)} gift)`
          : (st.connecting ? `Menghubungkan @${st.username || ""}...` : (st.lastError || st.error || "Offline"));
        pill.classList.toggle("online", Boolean(st.connected));
      }
    }
    socket.emit("rtc_request_peers");
  });

  socket.on("live_activity", (item) => pushLiveProofItem(item));
  socket.on("follow_event", (f) => {
    if (!f) return;
    showFollowToast(f);
    audio.playSfx("follow_alert", { keepOverlap: true });
    stage.spawnConfettiBurst(16);
  });
  socket.on("live_activity_reset", () => {
    liveProofFeedBuffer.length = 0;
    updateLiveProofStats({ viewerCount: 0, totalLikes: 0 });
    renderLiveProofFeed();
  });
  socket.on("likes_update", ({ totalLikes }) => updateLiveProofStats({ totalLikes }));
  socket.on("gift_need_comment", (g) => {
    if (!g) return;
    showGiftToast({
      title: `💎 Terima Kasih Gift-nya @${g.username || g.nickname || "VIP"}!`,
      subtitle: g.message || `Ketik tebak-tebakan atau pantunmu @${g.username || ""} untuk naik panggung!`
    });
  });
  socket.on("elevenlabs_credits", (info) => renderElevenLabsCredits(info));
  socket.on("tiktok_status", (st) => {
    if (st) {
      if (!st.connected && !st.connecting) {
        updateLiveProofStats({ viewerCount: 0, totalLikes: 0 });
      } else {
        updateLiveProofStats(st);
      }
    }
    const pill = $("tiktok-conn-pill");
    if (pill && st) {
      pill.textContent = st.connected
        ? `Terhubung @${st.username} (${Number(st.viewerCount || 0)} • ${Number(st.chatCount || 0)} chat • ${Number(st.giftCount || 0)} gift)`
        : (st.connecting ? `Menghubungkan @${st.username || ""}...` : (st.lastError || st.error || "Offline"));
      pill.classList.toggle("online", Boolean(st.connected));
    }
  });

  socket.on("obs_clients", ({ obsCount: c }) => {
    obsCount = Number(c || 0);
    syncMirrorMute();
  });

  socket.on("config_updated", (cfg) => applyConfigFromServer(cfg || {}));
  socket.on("audio_library_updated", (lib) => {
    audioLibraryState = lib || { items: [], assignments: {} };
    audio.setAudioLibrary(audioLibraryState);
    audioCutterUI?.render();
  });
  socket.on("room_state", (room) => syncRoomToStage(room));
  socket.on("stage_snapshot", (st) => {
    obsCount = Number(st?.obsCount ?? obsCount);
    syncMirrorMute();
    updateStatsUI(st || {});
  });

  // 2-byte binary mouth lip-sync (< 5ms latency!)
  socket.on("m", (buf) => {
    const arr = new Uint8Array(buf);
    if (arr.length >= 2) {
      const slotIdx = arr[0];
      const amp = arr[1] / 255;
      stage.setLiveJudgeMouth(slotIdx, amp, amp > 0.06);
    }
  });

  // Spotlight welcoming pan + wave whenever any judge joins or edits character!
  socket.on("judge_spotlight", ({ slotIndex, name, reason } = {}) => {
    if (appScreen === "stage" || IS_OBS) {
      stage.spotlightJudge(slotIndex || 0);
      if (reason === "join") {
        audio.playSfx("score_pop", { score: 9, keepOverlap: true });
        showGiftToast({ title: `👋 JURI BARU BERGABUNG!`, subtitle: `${name || "Juri"} menempati Kursi #${(slotIndex || 0) + 1}` });
      }
    }
  });

  // Stage 2: Camera locked on Judge Desk + Countdown!
  socket.on("judging_session", ({ active, forceGolden10 } = {}) => {
    if (active) {
      stage.setCameraShot("judges_panel", { duration: 1.15, _fromSync: true });
      renderScoreboardBoxes(liveRoomState.judges || []);
      scoreBoardHud?.classList.remove("hidden");
      if (scoreMeterFill) scoreMeterFill.style.width = "0%";
      if (scoreTotalText) {
        scoreTotalText.textContent = forceGolden10
          ? "🏆 VIP 100+ KOIN — AUTO GOLDEN 10/10!"
          : "⚖️ SESI PENILAIAN DIBUKA — PILIH EKSPRESI & SKOR!";
      }
      audio.playSfx(forceGolden10 ? "vip_entrance" : "score_pop", { score: 9, keepOverlap: true });
    }
  });

  // Unanimous Golden Buzzer (ALL active judges scored 10/10!)
  socket.on("unanimous_golden_buzzer", ({ judgeCount } = {}) => {
    stage.triggerUnanimousGoldenCelebration();
    audio.playSfx("golden_siren", { keepOverlap: true });
    showGiftToast({
      title: `🏆✨ UNANIMOUS GOLDEN BUZZER! (${judgeCount}/${judgeCount} JURI = 10/10)`,
      subtitle: "SEMPURNA! Seluruh juri sepakat menekan tombol Golden 10!",
      godTier: true
    });
  });

  // Stage 3: Sequential Judge 1 -> 2 -> 3 Talking Camera Focus!
  socket.on("judge_talk_turn", ({ slotIndex, judge } = {}) => {
    stage.setCameraShot(`judge_${slotIndex || 0}`, { duration: 0.90, _fromSync: true });
    audio.playSfx("score_pop", { score: 8, keepOverlap: true });
    if (scoreTotalText && judge?.name) {
      scoreTotalText.textContent = `🎙️ GILIRAN KOMENTAR: ${judge.name}`;
    }
    updatePhaseBannerCountdown();
    renderPcHostJudgingDock();
  });

  socket.on("judge_vote", ({ slotIndex, kind, value, autoExpression, buzzer }) => {
    if (typeof slotIndex !== "number") return;
    if (kind === "golden") {
      stage.triggerJudgeReaction(slotIndex, {
        reaction: "standing_ovation",
        buzzer: "green",
        onBuzzerHit: () => audio.playSfx("golden_fanfare", { keepOverlap: true })
      });
      stage.revealJudgeScore(slotIndex, 10);
      stage.spawnConfettiBurst(42);
      const el = $(`mini-score-${slotIndex}`);
      if (el) el.textContent = "10";
    } else if (kind === "laugh") {
      stage.triggerJudgeReaction(slotIndex, { reaction: "laugh_wild" });
      audio.playSfx("laugh_crowd", { keepOverlap: true });
    } else if (kind === "garing") {
      stage.triggerJudgeReaction(slotIndex, {
        reaction: "facepalm",
        buzzer: "red",
        onBuzzerHit: () => audio.playSfx("buzzer_red", { keepOverlap: true })
      });
    } else if (kind === "score") {
      const mapped = mapScoreToJudgeExpression(value);
      const rx = autoExpression || mapped.reaction;
      const bz = buzzer !== undefined ? buzzer : mapped.buzzer;
      stage.triggerJudgeReaction(slotIndex, {
        reaction: rx,
        buzzer: bz,
        onBuzzerHit: bz ? (_i, bType) => audio.playSfx(bType === "red" ? "buzzer_red" : "buzzer_green", { keepOverlap: true }) : null
      });
      stage.revealJudgeScore(slotIndex, value);
      audio.playSfx(Number(value) >= 9 ? "laugh_crowd" : (Number(value) <= 3 ? "cricket_garing" : "score_pop"), { score: value, keepOverlap: true });
      if (Number(value) >= 9) stage.spawnConfettiBurst(24);
      const el = $(`mini-score-${slotIndex}`);
      if (el) el.textContent = `${value}`;
    } else if (kind === "reaction") {
      stage.triggerJudgeReaction(slotIndex, { reaction: value || "clap", buzzer });
    } else if (kind === "buzzer") {
      stage.triggerJudgeReaction(slotIndex, {
        reaction: value === "red" ? "facepalm" : "laugh_wild",
        buzzer: value,
        onBuzzerHit: (_i, bType) => audio.playSfx(bType === "red" ? "buzzer_red" : "buzzer_green", { keepOverlap: true })
      });
    }
  });

  socket.on("host_sfx", ({ slotId, itemId, action } = {}) => {
    if (action === "stop_all") {
      audio.stopAllSfx();
      return;
    }
    if (itemId) {
      audio.playLibraryItem(itemId, { keepOverlap: true, syncBroadcast: false });
      return;
    }
    if (!slotId) return;
    audio.playSfx(slotId, { keepOverlap: true, syncBroadcast: false });
    if (slotId === "tomato_splat") stage.spawnTomatoRain(3);
    if (slotId === "cricket_garing") stage.spawnStageCricketGaring(2);
    if (slotId === "golden_fanfare" || slotId === "golden_siren") stage.spawnConfettiBurst(44);
  });

  socket.on("contestant_start", (payload) => runContestantPerformance(payload));
  // v8.5 EXACT MASTER -> MIRROR LOCKSTEP SYNC (Desktop App matches OBS TikTok LIVE Studio frame-for-frame!)
  socket.on("show_cue", (cue) => applyMasterShowCue(cue));
  socket.on("master_lipsync", ({ role, amp } = {}) => {
    if (isShowMaster()) return;
    mirrorSpeakingRole = String(role || "none");
    mirrorSpeakingAmp = Math.max(0, Math.min(1, Number(amp || 0)));
  });
  socket.on("stage_sync", (sync = {}) => {
    if (isShowMaster()) return;
    if (sync.mood) stage.setStageMood(sync.mood, { chaos: Boolean(sync.chaos) });
    if (sync.shot && !stage.brollStudio?.activeVariant) {
      stage.setCameraShot(sync.shot, { duration: 0.72, _fromSync: true });
    }
  });
  socket.on("verdict_reveal", ({ entryId, evaluation }) => {
    if (verdictWaitResolver && entryId === pendingManualEntryId) verdictWaitResolver(evaluation);
  });
  socket.on("live_round_finish", ({ evaluation }) => {
    if (liveRoundFinishResolver) liveRoundFinishResolver(evaluation);
  });

  socket.on("stage_skip", resetVisualStage);
  socket.on("stage_reset", resetVisualStage);

  // Full 9-Tier Cumulative Gift Coin VFX Engine (+1 to 500++ SULTAN GOD TIER!)
  // Custom SFX Priority: 1) Exact/Partial Gift Name Rule -> 2) Per-Tier Gift Slot -> 3) General Gift/Sultan Slot -> 4) Built-in!
  socket.on("gift_event", (g = {}) => {
    showGiftToast({ title: g.title, subtitle: g.subtitle, godTier: Boolean(g.godTier) });
    const coins = Number(g.coins || 1);
    const tierSlot = g.tier ? `gift_tier_${g.tier}` : "";
    const giftNameItemId = audio.findGiftNameSfxItemId(g.giftName || "");
    const playGiftSfxWithPriority = (defaultSlotId) => {
      if (giftNameItemId) {
        audio.playLibraryItem(giftNameItemId, { keepOverlap: true, syncBroadcast: true });
      } else if (tierSlot && audio.getAssignedLibraryItem(tierSlot)) {
        audio.playSfx(tierSlot, { keepOverlap: true });
      } else {
        audio.playSfx(defaultSlotId, { keepOverlap: true });
      }
    };

    if (g.godTier || coins >= 500) {
      playGiftSfxWithPriority("sultan_overdrive");
      stage.setVipCarpet(true, true);
      stage.triggerCameraShake(0.32, 1.3);
      stage.triggerAllJudgesStandingOvation();
      stage.spawnCoinMeteorShower(56);
      stage.spawnConfettiBurst(64);
      stage.spawnFireworksBurst(5);
      jokeCard?.classList.add("sultan-god-frame");
    } else if (g.stageTakeover || coins >= 400) {
      playGiftSfxWithPriority("sultan_overdrive");
      stage.setVipCarpet(true, false);
      stage.triggerCameraShake(0.18, 0.7);
      stage.spawnFireworksBurst(3);
      stage.spawnConfettiBurst(48);
    } else if (g.resetQueue || coins >= 200) {
      playGiftSfxWithPriority("golden_fanfare");
      stage.triggerImpactFlash(1.1);
      stage.spawnCoinMeteorShower(28);
      stage.spawnConfettiBurst(38);
    } else if (g.forceGolden10 || coins >= 100) {
      playGiftSfxWithPriority("vip_entrance");
      stage.spawnConfettiBurst(36);
      stage.spawnCoinMeteorShower(18);
    } else if (g.spotlightAura || coins >= 50) {
      playGiftSfxWithPriority("vip_entrance");
      stage.spawnConfettiBurst(24);
    } else if (coins >= 10) {
      playGiftSfxWithPriority(audio.getAssignedLibraryItem("gift_alert") ? "gift_alert" : "lightning_boost");
      stage.triggerImpactFlash(0.6);
    } else {
      playGiftSfxWithPriority(audio.getAssignedLibraryItem("gift_alert") ? "gift_alert" : "coin_ding");
    }
  });

  socket.on("camera_focus", ({ shot } = {}) => {
    if (shot) stage.setCameraShot(shot, { duration: 0.72, _fromSync: true });
  });

  // WebRTC Audio-Only Full Voice Mesh (Desktop Host <-> OBS <-> /host <-> /juri, strict Mix-Minus!)
  const wantsVoicePeer = (peerRole, peerIsObs) => {
    if (IS_OBS && peerIsObs) return false; // OBS browser sources never transmit mic to each other
    return peerRole === "host" || peerRole === "juri" || peerRole === "stage";
  };
  socket.on("rtc_peers_list", ({ peers }) => {
    for (const p of (peers || [])) {
      if (p.socketId && p.socketId !== socket.id && wantsVoicePeer(p.role, Boolean(p.isObs))) {
        voiceEngine.connectToPeer(p.socketId, { isObs: Boolean(p.isObs) });
      }
    }
  });
  socket.on("rtc_peer_joined", ({ socketId, role, isObs: peerIsObs }) => {
    if (socketId && socketId !== socket.id && wantsVoicePeer(role, Boolean(peerIsObs))) {
      voiceEngine.connectToPeer(socketId, { isObs: Boolean(peerIsObs) });
    }
  });
  socket.on("stage_peer_ready", ({ stageSocketId, isObs: peerIsObs }) => {
    if (stageSocketId && stageSocketId !== socket.id && wantsVoicePeer("stage", Boolean(peerIsObs))) {
      voiceEngine.connectToPeer(stageSocketId, { isObs: Boolean(peerIsObs) });
    }
  });
  socket.on("rtc_signal", async ({ fromSocketId, signal }) => {
    await voiceEngine.handleSignal(fromSocketId, signal);
  });
  socket.on("rtc_peer_left", ({ socketId }) => {
    voiceEngine.removePeer(socketId);
  });
}

function resetVisualStage() {
  activeShowToken++;
  if (liveRoundFinishResolver) { liveRoundFinishResolver(null); liveRoundFinishResolver = null; }
  audio.stopSpeech();
  audio.stopAllSfx();
  hideStageOverlays();
  stage.hideBRoll("wide_stage");
  stage.removeContestantImmediate();
  stage.resetJudgeDeskForNewRound();
  stage.stageLedScreen.setIdle(appConfig.showTitle || "PANGGUNG JOKES RECEH");
}

bindAllSpaUiControls();
stage.start();
connectSocketIO();

// Deterministic Visual QC Poses
if (DEBUG_POSE) {
  const applyDebug = () => {
    try {
      stage.setDebugMidMotionPose(DEBUG_POSE);
      if (DEBUG_POSE === "mid_punchline") {
        renderAvatarChip(jokeAvatar, "Nadia Cute", "");
        if (jokeMeta) jokeMeta.textContent = "Nadia Cute (@nadiacute_)";
        if (jokeVipBadge) jokeVipBadge.classList.remove("hidden");
        if (jokeSetupEl) jokeSetupEl.textContent = '"Kenapa ayam kalau berkokok matanya merem?"';
        if (jokePunchlineEl) {
          jokePunchlineEl.textContent = '👉 "Karena dia sudah hafal liriknya!"';
          jokePunchlineEl.classList.remove("hidden");
        }
        jokeCard?.classList.remove("hidden");
      } else if (DEBUG_POSE === "multi_0") {
        if ($("live-judge-pill")) $("live-judge-pill").textContent = "0/3 JURI";
        scoreBoardHud?.classList.add("hidden");
      } else if (DEBUG_POSE === "multi_1") {
        if ($("live-judge-pill")) $("live-judge-pill").textContent = "1/3 JURI";
        renderScoreboardBoxes([{ name: "HOST ADMIN", score: 9 }]);
        scoreBoardHud?.classList.remove("hidden");
        if (scoreMeterFill) { scoreMeterFill.style.width = "88%"; scoreMeterFill.style.background = VERDICT_META.golden_receh.badgeBg; }
        if (scoreTotalText) scoreTotalText.textContent = "HOST ADMIN SEDANG BERKOMENTAR LIVE!";
      } else if (DEBUG_POSE === "mid_judges") {
        if ($("live-judge-pill")) $("live-judge-pill").textContent = "3/3 JURI";
        renderScoreboardBoxes([{ name: "Bang Budi", score: 9 }, { name: "Bu Sinta", score: 5 }, { name: "Om Dika", score: 10 }]);
        scoreBoardHud?.classList.remove("hidden");
        if (scoreMeterFill) { scoreMeterFill.style.width = "78%"; scoreMeterFill.style.background = VERDICT_META.golden_receh.badgeBg; }
        if (scoreTotalText) scoreTotalText.textContent = "TOTAL 24/30  •  RECEH 78%";
        if (scoreVerdictBanner) {
          scoreVerdictBanner.textContent = "GOLDEN RECEH! — NGAKAK PARAH!";
          scoreVerdictBanner.style.background = VERDICT_META.golden_receh.badgeBg;
          scoreVerdictBanner.classList.remove("hidden");
        }
      }
    } catch (err) {
      console.error("DEBUG_POSE_ERR:", err);
    }
  };
  requestAnimationFrame(applyDebug);
  setTimeout(applyDebug, 650);
}
