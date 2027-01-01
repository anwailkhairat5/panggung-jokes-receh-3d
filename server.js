import dotenv from "dotenv";
const HAD_HOST_PORT = Boolean(process.env.PORT);
dotenv.config();
import dns from "node:dns";
import net from "node:net";
dns.setDefaultResultOrder("ipv4first");
if (typeof net.setDefaultAutoSelectFamily === "function") net.setDefaultAutoSelectFamily(false);

import fs from "fs";
import os from "os";
import path from "path";
import http from "http";
import https from "https";
import crypto from "node:crypto";
import { fileURLToPath } from "url";
import express from "express";
import cors from "cors";
import { Server as SocketIOServer } from "socket.io";
import QRCode from "qrcode";
import selfsigned from "selfsigned";

import { TikTokBridge } from "./src/tiktokBridge.js";
import { YouTubeBridge } from "./src/youtubeBridge.js";
import { SociaBuzzBridge } from "./src/sociabuzzBridge.js";
import { evaluateJoke, computeVerdictFromScores, resetAiCooldowns } from "./src/aiEngine.js";
import { synthesizeSpeech, getElevenLabsCredits, resetTtsCooldowns, AVAILABLE_VOICES } from "./src/ttsEngine.js";
import { checkIncomingComment } from "./src/safetyFilter.js";
import { detectGender } from "./src/genderUtils.js";
import {
  JUDGES_ROSTER,
  JUDGE_CHARACTER_CATALOG,
  JUDGE_SHOW_PRESETS,
  SIMULATOR_JOKE_SAMPLES,
  CUSTOMIZER_OPTIONS,
  JUDGE_EXPRESSION_BUTTONS,
  GIFT_COIN_TIERS,
  AUDIO_EVENT_SLOTS,
  classifyIncomingJokeHeuristic,
  resolveEffectiveAiJudges,
  resolveGiftCoinTier,
  mapScoreToJudgeExpression
} from "./src/comedyPresets.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BUNDLED_AUDIO_DIR = path.join(__dirname, "public", "uploads", "audio");
const BUNDLED_AUDIO_LIBRARY_PATH = path.join(__dirname, "audio-library.json");

// Detect writable data directory (fixes EROFS on read-only cloud containers like Hostless!)
function resolveWritableDataDir() {
  if (process.env.DATA_DIR) {
    try {
      fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
      return process.env.DATA_DIR;
    } catch (_) {}
  }
  try {
    const probe = path.join(__dirname, `.write-probe-${process.pid}`);
    fs.writeFileSync(probe, "1");
    fs.unlinkSync(probe);
    return __dirname;
  } catch (err) {
    const fallback = path.join(os.tmpdir(), "jokes-receh-data");
    try { fs.mkdirSync(fallback, { recursive: true }); } catch (_) {}
    console.warn(`[DATA_DIR] Root read-only (${err.code || err.message}), memakai folder tulis: ${fallback}`);
    return fallback;
  }
}

const DATA_DIR = resolveWritableDataDir();
const IS_WRITABLE_ROOT = DATA_DIR === __dirname;
const CONFIG_PATH = path.join(DATA_DIR, "config.json");
const STATE_PATH = path.join(DATA_DIR, "stage-state.json");
const AUDIO_LIBRARY_PATH = path.join(DATA_DIR, "audio-library.json");
const CERTS_DIR = path.join(DATA_DIR, "certs");
const KEY_PEM_PATH = path.join(CERTS_DIR, "key.pem");
const CERT_PEM_PATH = path.join(CERTS_DIR, "cert.pem");
const CERT_IP_META_PATH = path.join(CERTS_DIR, "san-ip.txt");
const UPLOAD_AUDIO_DIR = IS_WRITABLE_ROOT
  ? BUNDLED_AUDIO_DIR
  : path.join(DATA_DIR, "uploads", "audio");
const SERVER_BUILD_ID = `jokes-receh-v8.39-${Date.now().toString(36)}`;

// Process-level crash shields so a viral crowd / transient network glitch NEVER kills the LIVE server!
process.on("unhandledRejection", (reason) => {
  console.error("[SERVER SHIELD unhandledRejection]", reason?.message || reason);
});
process.on("uncaughtException", (err) => {
  if (err?.code === "EADDRINUSE") {
    console.error(`[SERVER FATAL] Port sudah dipakai (${err.message})`);
    process.exit(1);
  }
  console.error("[SERVER SHIELD uncaughtException]", err?.stack || err?.message || err);
});

// Detect Cloud Hosting (Render / Railway / Fly / Production PORT) vs Local PC
const IS_CLOUD = Boolean(
  process.env.RENDER ||
  process.env.RAILWAY_ENVIRONMENT ||
  process.env.RAILWAY_PUBLIC_DOMAIN ||
  process.env.FLY_APP_NAME ||
  process.env.KOYEB_APP_NAME ||
  process.env.DYNO ||
  process.env.NODE_ENV === "production" ||
  HAD_HOST_PORT
);

const PORT = Number(process.env.PORT || 3001);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);

try { fs.mkdirSync(UPLOAD_AUDIO_DIR, { recursive: true }); } catch (_) {}
if (!IS_CLOUD) { try { fs.mkdirSync(CERTS_DIR, { recursive: true }); } catch (_) {} }

const DEFAULT_CONFIG = {
  showTitle: process.env.SHOW_TITLE || "PANGGUNG JOKES RECEH",
  showSubtitle: process.env.SHOW_SUBTITLE || "LIVE STAND-UP COMEDY 3D",
  ledIdleTitle: "OPEN MIC LIVE!",
  ledIdleSubtitle: "KIRIM JOKES RECEHMU DI KOMENTAR!",
  deskBoardTitle: "PANGGUNG JOKES RECEH",
  deskBoardSubtitle: "SIAP NGAKAK!",
  deskTheme: "classic_gold",
  customAiJudges: [],
  judgePresetId: "trio_komedi",
  judgeMode: "live_panel", // "live_panel" (0-3 dynamic real judges!) | "ai" (3 AI TTS judges)
  adminJudgeName: "HOST ADMIN",
  adminJudgeRole: "Host Utama",
  adminJudgeAvatarId: "bang_budi",
  adminJudgeAppearance: null,
  adminMicSensitivity: 1.4,
  showLiveTelemetry: true,  // Clean compact date/clock + audio visualizer inside top bar
  showLiveActivityFeed: true, // Anti-Reproduced LIVE Proof: Real-time scrolling TikTok Chat/Like/Gift feed on stage!
  onlyJokesMode: true, // Auto-Filter Default ON: Only accept Jokes / Pantun / Tebak-Tebakan (auto-skip plain greetings!)
  desktopMonitorVoiceWithObs: false, // Anti-Echo: Mute Desktop WebRTC playback when OBS ?obs=1 already plays it on PC!
  desktopSafeHud: false, // Persistent Desktop Landscape Safe-HUD mode for capturing Desktop directly to TikTok LIVE!
  desktopSafeShowDock: false, // Optional: keep bottom action dock visible inside Desktop Safe-HUD mode
  desktopSafeShowQueue: true, // Optional (Default ON): show clean read-only Antrean Live broadcast widget inside Desktop Safe-HUD mode
  obsUiLayout: {
    topBanner: { scale: 1, x: 0, y: 0 },
    liveFeed: { scale: 1, x: 0, y: 0 },
    jokeCard: { scale: 1, x: 0, y: 0 },
    judgeSpeech: { scale: 1, x: 0, y: 0 },
    scoreboard: { scale: 1, x: 0, y: 0 },
    giftAlert: { scale: 1, x: 0, y: 0 },
    followAlert: { scale: 1, x: 0, y: 0 },
    previewDummy: false
  },
  showTopBanner: true,
  showViewerAvatar: true,
  showViewerUsername: true,
  tiktokUsername: process.env.TIKTOK_USERNAME || "",
  tiktokSessionId: process.env.TIKTOK_SESSION_ID || "",
  tiktokTargetIdc: process.env.TIKTOK_TARGET_IDC || "",
  youtubeTarget: process.env.YOUTUBE_TARGET || "",
  sociabuzzAlertUrl: process.env.SOCIABUZZ_ALERT_URL || "",
  sociabuzzAutoConnect: false,
  eulerApiKey: process.env.EULER_API_KEY || "",
  aiProvider: process.env.AI_PROVIDER || "auto",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  groqApiKey: process.env.GROQ_API_KEY || "",
  openaiApiKey: process.env.OPENAI_API_KEY || "",
  openaiBaseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
  aiModel: process.env.AI_MODEL || "openai/gpt-oss-120b",
  systemPrompt: "",
  ttsProvider: process.env.TTS_PROVIDER || "elevenlabs",
  contestantTtsProvider: process.env.CONTESTANT_TTS_PROVIDER || process.env.TTS_PROVIDER || "elevenlabs",
  judgeTtsProvider: process.env.JUDGE_TTS_PROVIDER || process.env.TTS_PROVIDER || "elevenlabs",
  ttsVoice: process.env.TTS_VOICE || "id-ID-GadisNeural",
  contestantVoiceEnabled: true,
  judgeVoiceEnabled: true,
  bgmVolume: 0.72,
  sfxVolume: 0.9,
  judgingCountdownSec: 20,
  judgeTurnMode: "manual", // "manual" (tekan Selesai) | "auto" (timer otomatis pindah juri)
  judgeTurnAutoSec: 12,
  elevenlabsApiKey: process.env.ELEVENLABS_API_KEY || "",
  elevenlabsVoiceId: process.env.ELEVENLABS_VOICE_ID || "cgSgspJ2msm6clMCkdW9",
  elevenlabsVoiceJuri1: process.env.ELEVENLABS_VOICE_JURI1 || "",
  elevenlabsVoiceJuri2: process.env.ELEVENLABS_VOICE_JURI2 || "",
  elevenlabsVoiceJuri3: process.env.ELEVENLABS_VOICE_JURI3 || "",
  elevenlabsModel: process.env.ELEVENLABS_MODEL || "eleven_v4_turbo",
  languageMode: "auto",
  scoringMode: "auto",
  manualTimeoutSec: 12,
  autoReconnectTikTok: true,
  graphicsQuality: "ultra",
  motionBlurEnabled: true,
  dprScale: 1.5,
  enablePlanarReflection: true,
  enableDoF: true,
  enableVolumetricLights: true,
  enableBloom: true,
  enableDustParticles: true,
  bloomStrength: 0.14,
  cameraFovOffset: 0,
  cameraDistanceOffset: 0,
  fypSafeMode: true,
  silentGiftBanner: false,
  hideGiftAlertInObs: false,
  hostMicMode: false,
  minCommentLength: 2,
  autoNextDelayMs: 650,
  customAudio: {},
  _hostSavedAt: 0
};

let configLoadedFromDisk = false;

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = fs.readFileSync(CONFIG_PATH, "utf-8").replace(/^\uFEFF/, "");
      const merged = { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
      // Never lose Env API keys if config.json had empty strings!
      if (!merged.elevenlabsApiKey && process.env.ELEVENLABS_API_KEY) merged.elevenlabsApiKey = process.env.ELEVENLABS_API_KEY;
      if (!merged.geminiApiKey && process.env.GEMINI_API_KEY) merged.geminiApiKey = process.env.GEMINI_API_KEY;
      if (!merged.groqApiKey && process.env.GROQ_API_KEY) merged.groqApiKey = process.env.GROQ_API_KEY;
      if (!merged.openaiApiKey && process.env.OPENAI_API_KEY) merged.openaiApiKey = process.env.OPENAI_API_KEY;
      if (!merged.eulerApiKey && process.env.EULER_API_KEY) merged.eulerApiKey = process.env.EULER_API_KEY;
      configLoadedFromDisk = true;
      return merged;
    }
  } catch (err) {
    console.warn("Gagal membaca config.json, memakai default:", err.message);
  }
  configLoadedFromDisk = false;
  return { ...DEFAULT_CONFIG };
}

function saveConfig(cfg) {
  configLoadedFromDisk = true;
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf-8");
  } catch (err) {
    console.warn("Gagal menyimpan config.json:", err.message);
  }
}

let appConfig = loadConfig();

function loadAudioLibrary() {
  const defaultAssignments = {};
  for (const s of AUDIO_EVENT_SLOTS) defaultAssignments[s.id] = null;
  const candidatePaths = AUDIO_LIBRARY_PATH === BUNDLED_AUDIO_LIBRARY_PATH
    ? [AUDIO_LIBRARY_PATH]
    : [AUDIO_LIBRARY_PATH, BUNDLED_AUDIO_LIBRARY_PATH];
  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
        return {
          items: Array.isArray(parsed.items) ? parsed.items : [],
          assignments: { ...defaultAssignments, ...(parsed.assignments || {}) },
          giftNameMap: parsed.giftNameMap && typeof parsed.giftNameMap === "object" ? parsed.giftNameMap : {}
        };
      }
    } catch (err) {
      console.warn(`Gagal membaca ${path.basename(p)}:`, err.message);
    }
  }
  return { items: [], assignments: defaultAssignments, giftNameMap: {} };
}

function saveAudioLibrary() {
  try {
    fs.writeFileSync(AUDIO_LIBRARY_PATH, JSON.stringify(audioLibrary, null, 2), "utf-8");
  } catch (err) {
    console.warn("Gagal menyimpan audio-library.json:", err.message);
  }
}

let audioLibrary = loadAudioLibrary();

function loadStageState() {
  const fresh = {
    stats: { totalPerformed: 0, goldenCount: 0, garingCount: 0, roastCount: 0 },
    leaderboard: [],
    sultanHallOfFame: [],
    chaosRoundsLeft: 0
  };
  try {
    if (fs.existsSync(STATE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_PATH, "utf-8"));
      return {
        stats: { ...fresh.stats, ...(parsed.stats || {}) },
        leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 12) : [],
        sultanHallOfFame: Array.isArray(parsed.sultanHallOfFame) ? parsed.sultanHallOfFame.slice(0, 10) : [],
        chaosRoundsLeft: Number(parsed.chaosRoundsLeft || 0)
      };
    }
  } catch (_) {}
  return fresh;
}

// Async debounced atomic save (never blocks event loop during high-crowd LIVE traffic!)
let _saveStateTimer = null;
let _saveStateWriting = false;
let _saveStateQueued = false;
function saveStageState() {
  if (_saveStateTimer) return;
  _saveStateTimer = setTimeout(async () => {
    _saveStateTimer = null;
    if (_saveStateWriting) { _saveStateQueued = true; return; }
    _saveStateWriting = true;
    try {
      const payload = JSON.stringify({
        stats: stageState.stats,
        leaderboard: stageState.leaderboard.slice(0, 12),
        sultanHallOfFame: stageState.sultanHallOfFame.slice(0, 10),
        chaosRoundsLeft: stageState.chaosRoundsLeft
      }, null, 2);
      const tmpPath = `${STATE_PATH}.tmp`;
      await fs.promises.writeFile(tmpPath, payload, "utf-8");
      await fs.promises.rename(tmpPath, STATE_PATH);
    } catch (_) {
    } finally {
      _saveStateWriting = false;
      if (_saveStateQueued) {
        _saveStateQueued = false;
        saveStageState();
      }
    }
  }, 1500);
}

const persisted = loadStageState();
const stageState = {
  paused: false,
  queue: [],
  current: null,
  phase: "idle", // "idle" | "performing" | "judging_locked" | "judge_talking" | "awaiting_manual" | "verdict"
  liveSync: {
    shot: "wide_stage",
    mood: "#f59e0b",
    chaos: false,
    contestantMode: "idle",
    contestantEmotion: "friendly",
    isComedianSpeaking: false,
    contestantAmp: 0,
    cameraLocked: false
  },
  stats: persisted.stats,
  leaderboard: persisted.leaderboard,
  sultanHallOfFame: persisted.sultanHallOfFame,
  chaosRoundsLeft: persisted.chaosRoundsLeft,
  totalLikes: 0,
  recentLog: [],
  blockedLog: []
};

// Cumulative Coin Bank for viewers who send gifts BEFORE commenting (bounded to max 2000 entries + 2h TTL)!
const MAX_COIN_BANK_ENTRIES = 2000;
const COIN_BANK_TTL_MS = 2 * 60 * 60 * 1000;
const viewerCoinBank = new Map(); // usernameLower -> { username, nickname, avatar, coins, updatedAt }

function pruneCoinBank() {
  const now = Date.now();
  for (const [k, v] of viewerCoinBank.entries()) {
    if (now - Number(v?.updatedAt || 0) > COIN_BANK_TTL_MS) {
      viewerCoinBank.delete(k);
    }
  }
  if (viewerCoinBank.size > MAX_COIN_BANK_ENTRIES) {
    // Evict lowest-coin oldest entries first so big VIP/Sultan gifters are NEVER dropped!
    const entries = [...viewerCoinBank.entries()].sort((a, b) => (a[1].coins - b[1].coins) || (a[1].updatedAt - b[1].updatedAt));
    const dropCount = viewerCoinBank.size - MAX_COIN_BANK_ENTRIES;
    for (let i = 0; i < dropCount; i++) viewerCoinBank.delete(entries[i][0]);
  }
}
setInterval(() => pruneCoinBank(), 10 * 60 * 1000).unref();

const MAX_QUEUE_SIZE = 80;
let _stageDispatching = false;
let _snapshotTimer = null;
let _lastSnapshotAt = 0;
let _likesEmitTimer = null;
let _lastModToastAt = 0;
let _lastQueueJoinedEmitAt = 0;
let _minorGiftFxWindowAt = 0;
let _minorGiftFxCount = 0;

let nextEntryId = 1;
let autoNextTimer = null;
let manualFallbackTimer = null;

function pushLog(type, text, meta = {}) {
  const rec = { id: Date.now() + Math.random(), type, text, meta, at: Date.now() };
  stageState.recentLog.unshift(rec);
  if (stageState.recentLog.length > 40) stageState.recentLog.length = 40;
  if (type === "filter") {
    stageState.blockedLog.unshift(rec);
    if (stageState.blockedLog.length > 20) stageState.blockedLog.length = 20;
  }
}

function randomCode(len = 4) {
  return crypto.randomBytes(len).toString("hex").toUpperCase().slice(0, len);
}

function getLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const info of nets[name] || []) {
      if (info.family === "IPv4" && !info.internal) {
        candidates.push({ name, address: info.address });
      }
    }
  }
  // Prefer typical Wi-Fi / LAN ranges (192.168.x.x or 10.x.x.x) over virtual adapters
  const wifi = candidates.find((c) => /^192\.168\./.test(c.address) || /wi-?fi|wlan/i.test(c.name));
  return (wifi || candidates[0])?.address || "127.0.0.1";
}

// ============================================================================
// REAL-TIME MULTI-JUDGE ROOM (0 -> 1 -> 2 -> 3 DYNAMIC SEATS + JUDGING SESSION!)
// Starts at 0 JUDGES (Standby) until Host (/host) or Guest (/juri) clicks Join!
// ============================================================================
const judgeRoom = {
  roomCode: `RC-${randomCode(4)}`,
  inviteToken: randomCode(8),
  maxJudges: 3,
  judgingActive: false,     // Stage 2: Synchronized Expression -> Score locked phase!
  judgingEndsAt: 0,         // Countdown timer deadline (ms) for Auto-AI Fallback
  judgingTimer: null,
  forceGolden10: false,     // True for Gift >= 100 coins -> ONLY glowing Gold 10 button!
  talkingPhase: false,      // Stage 3: Sequential close-up talking turns (Juri 1 -> 2 -> 3)
  talkingSlotIndex: -1,
  talkTurnEndsAt: 0,
  talkTurnTimer: null,
  judges: []                // Starts EMPTY (0 judges on stage!) — grows 0 -> 1 -> 2 -> 3 on join!
};

let httpsReady = false;
let lastObsPerf = null;

function buildAccessUrls() {
  const lanIp = getLanIp();
  const juriQuery = `?r=${encodeURIComponent(judgeRoom.roomCode)}&t=${encodeURIComponent(judgeRoom.inviteToken)}`;
  const localBase = `http://localhost:${PORT}`;
  const lanBase = httpsReady ? `https://${lanIp}:${HTTPS_PORT}` : `http://${lanIp}:${PORT}`;

  return {
    lanIp,
    port: PORT,
    httpsPort: httpsReady ? HTTPS_PORT : null,
    isCloud: IS_CLOUD,
    stagePath: "/",
    obsPath: "/?obs=1",
    hostPath: "/host",
    juriPath: `/juri${juriQuery}`,
    stageUrl: `${localBase}/`,
    obsUrl: `http://127.0.0.1.nip.io:${PORT}/?obs=1`,
    hostUrl: `${lanBase}/host`,
    juriUrl: `${lanBase}/juri${juriQuery}`,
    hostHttpsUrl: httpsReady ? `https://${lanIp}:${HTTPS_PORT}/host` : "",
    juriHttpsUrl: httpsReady ? `https://${lanIp}:${HTTPS_PORT}/juri${juriQuery}` : ""
  };
}

function getRoomPublicPayload() {
  return {
    mode: appConfig.judgeMode || "live_panel",
    roomCode: judgeRoom.roomCode,
    inviteToken: judgeRoom.inviteToken,
    maxJudges: judgeRoom.maxJudges,
    judgingActive: judgeRoom.judgingActive,
    judgingEndsAt: judgeRoom.judgingEndsAt || 0,
    forceGolden10: Boolean(judgeRoom.forceGolden10),
    talkingPhase: Boolean(judgeRoom.talkingPhase),
    talkingSlotIndex: judgeRoom.talkingSlotIndex,
    talkTurnEndsAt: judgeRoom.talkTurnEndsAt || 0,
    turnMode: appConfig.judgeTurnMode || "manual",
    urls: buildAccessUrls(),
    judges: judgeRoom.judges.map((j, idx) => ({
      slotIndex: idx,
      socketId: j.socketId,
      isHost: Boolean(j.isHost),
      name: j.name,
      roleTitle: j.roleTitle,
      avatarId: j.avatarId,
      appearance: j.appearance || null,
      muted: Boolean(j.muted),
      speaking: Boolean(j.speaking),
      expressionPicked: j.expressionPicked || null,
      score: j.score,
      voted: Boolean(j.voted),
      talkDone: Boolean(j.talkDone),
      voteTag: j.voteTag || null,
      reaction: j.reaction || "listening"
    }))
  };
}

// ============================================================================
// EXPRESS APP + 3 CLEAN SEPARATED ROLE ROUTES (/, /host, /juri)
// ============================================================================
const app = express();
app.set("trust proxy", 1);
app.use(cors());
app.use(express.json({ limit: "40mb" }));

app.get("/favicon.ico", (_req, res) => {
  const ico = path.join(__dirname, "app-icon.ico");
  if (fs.existsSync(ico)) res.sendFile(ico);
  else res.status(204).end();
});

// Clean short routes for the 3 separated roles!
app.get(["/host", "/h"], (_req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.sendFile(path.join(__dirname, "public", "host.html"));
});
app.get(["/juri", "/j", "/judge.html"], (_req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.sendFile(path.join(__dirname, "public", "juri.html"));
});

app.use("/vendor/three", express.static(path.join(__dirname, "node_modules/three"), {
  maxAge: "7d",
  immutable: true
}));
const sendNoCacheJs = (absPath) => (_req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.sendFile(absPath);
};
app.get("/js/genderUtils.js", sendNoCacheJs(path.join(__dirname, "src/genderUtils.js")));
app.get("/js/comedyPresets.js", sendNoCacheJs(path.join(__dirname, "src/comedyPresets.js")));
app.get("/js/safetyFilter.js", sendNoCacheJs(path.join(__dirname, "src/safetyFilter.js")));

// Serve newly uploaded audio from writable DATA_DIR first, then fall back to bundled public/uploads/audio
if (UPLOAD_AUDIO_DIR !== BUNDLED_AUDIO_DIR) {
  app.use("/uploads/audio", express.static(UPLOAD_AUDIO_DIR, { maxAge: "1h" }));
}

app.use(express.static(path.join(__dirname, "public"), {
  setHeaders(res, filePath) {
    if (/\.(html|css|js)$/i.test(filePath)) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    }
  }
}));

// HTTP server (used directly by Render / Railway cloud edge + local Desktop/OBS)
// + Auto Local HTTPS server (key.pem & cert.pem via selfsigned) when running locally for Wi-Fi HP Mic!
const httpServer = http.createServer(app);
let httpsServer = null;

async function ensureLocalSslCerts() {
  const lanIp = getLanIp();
  try {
    if (fs.existsSync(KEY_PEM_PATH) && fs.existsSync(CERT_PEM_PATH)) {
      const savedIp = fs.existsSync(CERT_IP_META_PATH) ? fs.readFileSync(CERT_IP_META_PATH, "utf-8").trim() : "";
      if (savedIp === lanIp) {
        return {
          key: fs.readFileSync(KEY_PEM_PATH, "utf-8"),
          cert: fs.readFileSync(CERT_PEM_PATH, "utf-8")
        };
      }
    }
    const attrs = [{ name: "commonName", value: lanIp || "localhost" }];
    const pems = await selfsigned.generate(attrs, {
      keySize: 2048,
      days: 3650,
      algorithm: "sha256",
      extensions: [
        {
          name: "subjectAltName",
          altNames: [
            { type: 2, value: "localhost" },
            { type: 2, value: "127.0.0.1.nip.io" },
            { type: 7, ip: "127.0.0.1" },
            ...(lanIp && lanIp !== "127.0.0.1" ? [{ type: 7, ip: lanIp }] : [])
          ]
        }
      ]
    });
    fs.mkdirSync(CERTS_DIR, { recursive: true });
    fs.writeFileSync(KEY_PEM_PATH, pems.private, "utf-8");
    fs.writeFileSync(CERT_PEM_PATH, pems.cert, "utf-8");
    fs.writeFileSync(CERT_IP_META_PATH, lanIp, "utf-8");
    return { key: pems.private, cert: pems.cert };
  } catch (err) {
    console.warn("[Local HTTPS] Gagal membuat sertifikat SSL lokal:", err.message);
    return null;
  }
}

const io = new SocketIOServer({
  cors: { origin: "*" },
  transports: ["websocket", "polling"],
  pingInterval: 20000,
  pingTimeout: 60000
});
io.attach(httpServer);

const peerMeta = new Map(); // socketId -> { socketId, role: "stage"|"host"|"juri", isObs }

function getObsCount() {
  let c = 0;
  for (const m of peerMeta.values()) if (m.isObs) c++;
  return c;
}

function getMobileWatcherCount() {
  let c = 0;
  for (const m of peerMeta.values()) if (m.role === "host" || m.role === "juri") c++;
  return c;
}

function getSafePublicConfig() {
  const safe = { ...appConfig };
  const rawElKey = String(appConfig.elevenlabsApiKey || "").trim();
  safe.hasElevenLabsKey = Boolean(rawElKey);
  safe.elevenlabsKeyHint = rawElKey.length >= 8
    ? `${rawElKey.slice(0, 4)}...${rawElKey.slice(-4)}`
    : (rawElKey ? "****" : "");
  delete safe.elevenlabsApiKey;
  delete safe.geminiApiKey;
  delete safe.groqApiKey;
  delete safe.openaiApiKey;
  delete safe.eulerApiKey;
  delete safe.tiktokSessionId;
  delete safe.cloudflareTunnelToken;
  return safe;
}

function getStageSnapshotPayload() {
  return {
    paused: stageState.paused,
    phase: stageState.phase,
    queue: stageState.queue,
    current: stageState.current,
    stats: stageState.stats,
    leaderboard: stageState.leaderboard,
    sultanHallOfFame: stageState.sultanHallOfFame,
    coinBankCount: viewerCoinBank.size,
    blockedLog: stageState.blockedLog.slice(0, 10),
    chaosRoundsLeft: stageState.chaosRoundsLeft,
    totalLikes: stageState.totalLikes,
    obsCount: getObsCount()
  };
}

function broadcastElevenLabsCreditsToHost(credits) {
  if (!credits) return;
  for (const [sid, meta] of peerMeta.entries()) {
    if ((meta.role === "host" || meta.role === "stage") && !meta.isObs) {
      io.to(sid).emit("elevenlabs_credits", credits);
    }
  }
}

async function refreshAndEmitElevenLabsCredits() {
  if (!appConfig.elevenlabsApiKey) {
    broadcastElevenLabsCreditsToHost({ configured: false });
    return { configured: false };
  }
  const info = await getElevenLabsCredits(appConfig.elevenlabsApiKey);
  broadcastElevenLabsCreditsToHost(info);
  return info;
}

function broadcastAudioLibrary() {
  io.emit("audio_library_updated", audioLibrary);
}

function broadcastRoomState() {
  io.emit("room_state", getRoomPublicPayload());
}

// Coalesced high-crowd safe snapshot emitter (max ~5Hz under chat floods; immediate on critical transitions!)
function broadcastStageSnapshot(immediate = false) {
  const now = Date.now();
  if (immediate || now - _lastSnapshotAt >= 180) {
    clearTimeout(_snapshotTimer);
    _snapshotTimer = null;
    _lastSnapshotAt = now;
    io.emit("stage_snapshot", getStageSnapshotPayload());
    return;
  }
  if (!_snapshotTimer) {
    _snapshotTimer = setTimeout(() => {
      _snapshotTimer = null;
      _lastSnapshotAt = Date.now();
      io.emit("stage_snapshot", getStageSnapshotPayload());
    }, Math.max(40, 180 - (now - _lastSnapshotAt)));
  }
}

function broadcastLikesCoalesced() {
  if (_likesEmitTimer) return;
  _likesEmitTimer = setTimeout(() => {
    _likesEmitTimer = null;
    io.emit("likes_update", { totalLikes: stageState.totalLikes });
  }, 500);
}

function canEmitMinorGiftFx(coins) {
  // Always emit VIP/Major gifts (>= 30 coins) immediately! Rate-limit tiny 1-29 coin popups to max 3/sec in viral storms
  if (Number(coins || 0) >= 30) return true;
  const now = Date.now();
  if (now - _minorGiftFxWindowAt >= 1000) {
    _minorGiftFxWindowAt = now;
    _minorGiftFxCount = 0;
  }
  if (_minorGiftFxCount >= 3) return false;
  _minorGiftFxCount += 1;
  return true;
}

function recordLeaderboard(entry, evalData) {
  const key = String(entry.username || entry.nickname || "").toLowerCase();
  const existingIdx = stageState.leaderboard.findIndex((r) => String(r.username || "").toLowerCase() === key);
  const record = {
    username: entry.username,
    nickname: entry.nickname,
    avatar: entry.avatar || "",
    totalScore: evalData.totalScore,
    recehMeter: evalData.recehMeter,
    verdictId: evalData.verdictId,
    joke: entry.comment,
    at: Date.now()
  };
  if (existingIdx >= 0) {
    if (record.totalScore >= stageState.leaderboard[existingIdx].totalScore) {
      stageState.leaderboard[existingIdx] = record;
    }
  } else {
    stageState.leaderboard.push(record);
  }
  stageState.leaderboard.sort((a, b) => b.totalScore - a.totalScore || b.recehMeter - a.recehMeter);
  if (stageState.leaderboard.length > 10) stageState.leaderboard.length = 10;
  saveStageState();
}

function preEvaluateQueueHead() {
  const head = stageState.queue[0];
  if (!head || head._preEvalPromise || head._preEval) return;
  head._preEvalPromise = evaluateJoke({
    nickname: head.nickname,
    username: head.username,
    comment: head.comment,
    bio: head.bio || "",
    rawGender: head.gender || "",
    isVip: Boolean(head.isVip),
    bonusScore: Number(head.bonusScore || 0),
    config: appConfig
  })
    .then((ev) => { head._preEval = ev; return ev; })
    .catch(() => null);
}

function resetJudgingTurnFlags() {
  clearTimeout(judgeRoom.judgingTimer);
  clearTimeout(judgeRoom.talkTurnTimer);
  judgeRoom.judgingTimer = null;
  judgeRoom.talkTurnTimer = null;
  judgeRoom.judgingActive = false;
  judgeRoom.judgingEndsAt = 0;
  judgeRoom.forceGolden10 = false;
  judgeRoom.talkingPhase = false;
  judgeRoom.talkingSlotIndex = -1;
  judgeRoom.talkTurnEndsAt = 0;
  stageState.liveSync.cameraLocked = false;
  stageState.liveSync.isComedianSpeaking = false;
  stageState.liveSync.contestantAmp = 0;
  for (const j of judgeRoom.judges) {
    j.score = null;
    j.expressionPicked = null;
    j.voted = false;
    j.talkDone = false;
    j.voteTag = null;
    j.reaction = "listening";
  }
}

// Strictly 1-Contestant-On-Stage Dispatcher (re-entrancy guarded under 500+ concurrent chats/sec!)
async function processNextContestant() {
  clearTimeout(autoNextTimer);
  clearTimeout(manualFallbackTimer);
  if (stageState.paused) return;
  if (stageState.current || _stageDispatching) return;
  if (stageState.queue.length === 0) {
    stageState.phase = "idle";
    resetJudgingTurnFlags();
    broadcastRoomState();
    broadcastStageSnapshot(true);
    return;
  }

  _stageDispatching = true;
  let next = null;
  try {
    next = stageState.queue.shift();
    if (!next) return;
    stageState.current = next;
    stageState.phase = "performing";
    resetJudgingTurnFlags();
    judgeRoom.forceGolden10 = Boolean(next.forceGolden10);
    if (stageState.chaosRoundsLeft > 0) {
      next.chaosMode = true;
      stageState.chaosRoundsLeft -= 1;
    }
    broadcastRoomState();
    broadcastStageSnapshot(true);
    preEvaluateQueueHead();
  } finally {
    _stageDispatching = false;
  }

  let evaluation = next._preEval || null;
  if (!evaluation && next._preEvalPromise) {
    try { evaluation = await next._preEvalPromise; } catch (_) {}
  }
  if (!evaluation) {
    try {
      evaluation = await evaluateJoke({
        nickname: next.nickname,
        username: next.username,
        comment: next.comment,
        bio: next.bio || "",
        rawGender: next.gender || "",
        isVip: Boolean(next.isVip),
        bonusScore: Number(next.bonusScore || 0),
        config: appConfig
      });
    } catch (_) {
      evaluation = await evaluateJoke({
        nickname: next.nickname,
        username: next.username,
        comment: next.comment,
        rawGender: next.gender || "",
        config: { ...appConfig, aiProvider: "offline" }
      });
    }
  }

  if (!stageState.current || stageState.current.id !== next.id) return;

  // LLM-verified Only-Jokes Auto-Filter: if AI confirmed isJoke === false & viewer has no Gift VIP, skip cleanly without wasting stage time!
  if (appConfig.onlyJokesMode !== false && evaluation && evaluation.isJoke === false && !next.giftCoins && !next.isVip) {
    pushLog("filter", `[Auto-Skip Non-Joke] @${next.username}: "${next.comment.slice(0, 48)}"`);
    stageState.current = null;
    stageState.phase = "idle";
    broadcastStageSnapshot(false);
    setTimeout(() => processNextContestant(), 80);
    return;
  }

  next.evaluation = evaluation;
  if (!next.genderConfident && (evaluation.gender === "male" || evaluation.gender === "female")) {
    next.gender = evaluation.gender;
  }
  next.gender = next.gender || evaluation.gender || "male";
  next.honorific = next.gender === "female" ? "Mbak" : "Mas";
  next.startedAt = Date.now();

  pushLog("stage", `${next.nickname} naik panggung (${evaluation.totalScore}/30 — ${evaluation.verdictTitle})`, {
    username: next.username,
    score: evaluation.totalScore
  });

  if (appConfig.judgeMode === "ai" && appConfig.scoringMode === "manual") {
    stageState.phase = "awaiting_manual";
    io.emit("contestant_start", {
      contestant: next,
      evaluation,
      awaitManual: true,
      manualTimeoutSec: Number(appConfig.manualTimeoutSec || 12),
      chaosMode: Boolean(next.chaosMode)
    });
    broadcastStageSnapshot();
    const timeoutSec = Number(appConfig.manualTimeoutSec || 0);
    if (timeoutSec > 0) {
      manualFallbackTimer = setTimeout(() => {
        if (stageState.current && stageState.current.id === next.id && stageState.phase === "awaiting_manual") {
          commitVerdict(next.id, evaluation.judges.map((j) => j.score));
        }
      }, (timeoutSec + 6) * 1000);
    }
  } else {
    commitVerdict(next.id, evaluation.judges.map((j) => j.score), true);
  }
}

function commitVerdict(entryId, scoresOverride = null, initialAuto = false) {
  clearTimeout(manualFallbackTimer);
  const current = stageState.current;
  if (!current || current.id !== entryId) return;

  const evalData = current.evaluation;
  if (Array.isArray(scoresOverride) && scoresOverride.length === 3) {
    evalData.judges.forEach((j, idx) => {
      const s = Math.max(1, Math.min(10, Math.round(Number(scoresOverride[idx]) || j.score)));
      j.score = s;
      if (s <= 3 && idx >= 1) j.buzzer = "red";
      else if (s >= 9) j.buzzer = "green";
    });
    const calc = computeVerdictFromScores(evalData.judges.map((j) => j.score), current.bonusScore || 0);
    evalData.totalScore = calc.totalScore;
    evalData.recehMeter = calc.recehMeter;
    evalData.verdictId = calc.verdictId;
    evalData.verdictTitle = calc.verdict.title;
    evalData.verdictSubtitle = calc.verdict.subtitle;
    evalData.brollHint = calc.verdict.broll;
  }

  stageState.phase = (initialAuto && appConfig.judgeMode === "live_panel") ? "performing" : "verdict";
  if (appConfig.judgeMode === "ai") {
    stageState.stats.totalPerformed += 1;
    if (evalData.verdictId === "golden_receh") stageState.stats.goldenCount += 1;
    else if (evalData.verdictId === "garing") stageState.stats.garingCount += 1;
    else if (evalData.verdictId === "roast_bubar") stageState.stats.roastCount += 1;
    recordLeaderboard(current, evalData);
  }

  if (initialAuto) {
    io.emit("contestant_start", {
      contestant: current,
      evaluation: evalData,
      awaitManual: false,
      chaosMode: Boolean(current.chaosMode)
    });
  } else {
    io.emit("verdict_reveal", { entryId: current.id, evaluation: evalData });
  }
  broadcastStageSnapshot();
  armRoundWatchdog(current.id);
}

// ============================================================================
// SELF-HEALING ROUND WATCHDOG (Zero Infinite Deadlocks if OBS/Desktop Reloads!)
// If no show_cue / master_lipsync heartbeat arrives for 20s (or >75s total in AI mode),
// automatically release the stuck contestant and advance the queue!
// ============================================================================
let roundHeartbeatTimer = null;
let roundHardCapTimer = null;
let _watchedEntryId = null;

function clearRoundWatchdog() {
  clearTimeout(roundHeartbeatTimer);
  clearTimeout(roundHardCapTimer);
  roundHeartbeatTimer = null;
  roundHardCapTimer = null;
  _watchedEntryId = null;
}

function armRoundWatchdog(entryId, idleMs = 20000) {
  clearRoundWatchdog();
  if (!entryId) return;
  _watchedEntryId = entryId;
  const isWaitingForHumans = appConfig.judgeMode === "live_panel" && (judgeRoom.judges.length > 0);
  const effectiveIdle = isWaitingForHumans ? 45000 : idleMs;
  roundHeartbeatTimer = setTimeout(() => {
    if (stageState.current && stageState.current.id === entryId) {
      if (judgeRoom.judgingActive || judgeRoom.talkingPhase) return;
      console.warn(`[WATCHDOG] Round ${entryId} idle >${effectiveIdle}ms without stage heartbeat — auto-advancing queue!`);
      finishCurrentContestant(entryId);
    }
  }, effectiveIdle);
  if (!isWaitingForHumans) {
    roundHardCapTimer = setTimeout(() => {
      if (stageState.current && stageState.current.id === entryId) {
        console.warn(`[WATCHDOG] Round ${entryId} exceeded 75s ceiling — auto-advancing queue!`);
        finishCurrentContestant(entryId);
      }
    }, 75000);
  }
}

function touchRoundHeartbeat() {
  const curId = stageState.current?.id;
  if (!curId || curId !== _watchedEntryId) return;
  clearTimeout(roundHeartbeatTimer);
  const isWaitingForHumans = appConfig.judgeMode === "live_panel" && (judgeRoom.judges.length > 0);
  const effectiveIdle = isWaitingForHumans ? 45000 : 20000;
  roundHeartbeatTimer = setTimeout(() => {
    if (stageState.current && stageState.current.id === curId) {
      if (judgeRoom.judgingActive || judgeRoom.talkingPhase) return;
      console.warn(`[WATCHDOG] Round ${curId} stalled mid-round — auto-advancing queue!`);
      finishCurrentContestant(curId);
    }
  }, effectiveIdle);
}

function finishCurrentContestant(entryId = null) {
  if (!stageState.current) return;
  if (entryId && stageState.current.id !== entryId) return;
  clearRoundWatchdog();
  clearTimeout(manualFallbackTimer);
  clearTimeout(autoNextTimer);
  stageState.current = null;
  stageState.phase = "idle";
  resetJudgingTurnFlags();
  broadcastRoomState();
  broadcastStageSnapshot();

  const delay = Math.max(350, Number(appConfig.autoNextDelayMs || 650));
  if (!stageState.paused && stageState.queue.length > 0) {
    preEvaluateQueueHead();
    autoNextTimer = setTimeout(() => processNextContestant(), delay);
  }
}

function recordSultanHallOfFame({ username, nickname, avatar, totalCoins }) {
  const key = String(username || nickname || "").toLowerCase();
  const idx = stageState.sultanHallOfFame.findIndex((s) => String(s.username || "").toLowerCase() === key);
  const rec = {
    username: String(username || "sultan").replace(/^@+/, ""),
    nickname: String(nickname || username || "Sultan").trim(),
    avatar: String(avatar || "").trim(),
    coins: Math.max(Number(totalCoins || 0), idx >= 0 ? Number(stageState.sultanHallOfFame[idx].coins || 0) : 0),
    at: Date.now()
  };
  if (idx >= 0) stageState.sultanHallOfFame[idx] = rec;
  else stageState.sultanHallOfFame.push(rec);
  stageState.sultanHallOfFame.sort((a, b) => b.coins - a.coins);
  if (stageState.sultanHallOfFame.length > 8) stageState.sultanHallOfFame.length = 8;
  saveStageState();
}

function applyGiftTierToEntry(entry, totalCoins, { emitFx = true, giftName = "Gift" } = {}) {
  const tier = resolveGiftCoinTier(totalCoins);
  entry.giftCoins = Math.max(Number(entry.giftCoins || 0), Math.floor(Number(totalCoins || 0)));
  if (!tier) return null;

  entry.giftTier = tier.id;
  entry.giftBadge = tier.badge;
  entry.giftColor = tier.color;
  entry.highlighted = entry.giftCoins >= 5;
  entry.isVip = entry.isVip || tier.autoTop1;
  entry.spotlightAura = Boolean(tier.spotlightAura);
  entry.forceGolden10 = Boolean(tier.forceGolden10);
  entry.stageTakeover = Boolean(tier.stageTakeover);
  entry.godTier = Boolean(tier.godTier);
  if (tier.godTier) entry.chaosMode = true;

  if (tier.godTier) {
    recordSultanHallOfFame({ username: entry.username, nickname: entry.nickname, avatar: entry.avatar, totalCoins: entry.giftCoins });
  }

  // Reposition in stageState.queue according to exact 9-tier rules!
  const qIdx = stageState.queue.findIndex((q) => q.id === entry.id);
  if (qIdx >= 0) {
    if (tier.resetQueue) {
      // 200+ / 400+ / 500++: RESET ALL OTHER QUEUE TO 0 -> ONLY THIS USER IS #1!
      stageState.queue = [entry];
    } else if (tier.autoTop1) {
      stageState.queue.splice(qIdx, 1);
      stageState.queue.unshift(entry);
    } else if (tier.rankJump > 0) {
      stageState.queue.splice(qIdx, 1);
      const targetIdx = Math.max(0, qIdx - tier.rankJump);
      stageState.queue.splice(targetIdx, 0, entry);
    }
  }

  if (emitFx && canEmitMinorGiftFx(entry.giftCoins)) {
    let title = `${tier.badge} — ${entry.nickname}`;
    let subtitle = `Akumulasi ${entry.giftCoins} Koin (${giftName})!`;
    if (tier.godTier) {
      title = `👑💎 SULTAN GOD TIER OVERDRIVE (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} RESET ANTREAN 0 • STANDING OVATION • FORCED GOLDEN 10/10!`;
    } else if (tier.stageTakeover) {
      title = `👑 STAGE TAKEOVER (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} Karpet Merah Emas + Mahkota + Reset Antrean 0 + Golden 10!`;
    } else if (tier.resetQueue) {
      title = `💥 RESET ANTREAN JADI 0 (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} langsung Top #1 + Forced Auto Golden 10/10!`;
    } else if (tier.forceGolden10) {
      title = `🏆 AUTO GOLDEN BUTTON 10/10 (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} Auto #1 & skor juri terkunci 10 emas!`;
    } else if (tier.spotlightAura) {
      title = `✨ VIP SPOTLIGHT & AURA (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} melesat ke Peserta #1 dengan aura menyala!`;
    } else if (tier.autoTop1) {
      title = `👑 AUTO PESERTA #1 VIP (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} langsung duduk di kursi antrean #1!`;
    } else if (tier.rankJump >= 20) {
      title = `⚡ KILAT BOOST SKIP 20 (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} melompati 20 peserta di antrean!`;
    } else if (tier.rankJump >= 5) {
      title = `🔥 SALIP +5 POSISI (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} naik 5 posisi & di-highlight di antrean!`;
    } else {
      title = `🪙 SALIP +1 POSISI (${entry.giftCoins} KOIN)!`;
      subtitle = `${entry.nickname} naik 1 urutan di antrean!`;
    }

    io.emit("gift_event", {
      tier: tier.id,
      coins: entry.giftCoins,
      giftName,
      rankJump: tier.rankJump,
      autoTop1: tier.autoTop1,
      resetQueue: tier.resetQueue,
      forceGolden10: tier.forceGolden10,
      spotlightAura: tier.spotlightAura,
      stageTakeover: tier.stageTakeover,
      godTier: tier.godTier,
      nickname: entry.nickname,
      username: entry.username,
      avatar: entry.avatar,
      title,
      subtitle
    });
  }
  return tier;
}

function enqueueViewer({
  username = "penonton",
  nickname = "",
  avatar = "",
  comment = "",
  gender = "",
  bio = "",
  platform = "simulator",
  priority = false,
  isVip = false,
  bonusScore = 0,
  bypassSpamLock = false
}) {
  const cleanComment = String(comment || "").trim().slice(0, 260);
  if (cleanComment.length < Number(appConfig.minCommentLength || 2)) return null;

  const cleanUser = String(username || "penonton").replace(/^@+/, "").trim().slice(0, 48) || "penonton";
  const userKey = cleanUser.toLowerCase();
  const banked = viewerCoinBank.get(userKey);
  const hasGiftPrivilege = Boolean(priority || isVip || (banked && banked.coins > 0));

  // Fast O(1) crowd-shedding: when queue is full (80), drop non-gift overflow cleanly without choking CPU/WS!
  if (stageState.queue.length >= MAX_QUEUE_SIZE && !hasGiftPrivilege) {
    return { queueFull: true, reason: "Antrean penuh (80 peserta) — kirim Gift untuk langsung naik!" };
  }

  // ANTI-SPAM LOCK BEFORE expensive moderation/gender checks (protects CPU under viral spam!)
  if (!bypassSpamLock) {
    const alreadyQueued = stageState.queue.some((q) => String(q.username || "").toLowerCase() === userKey);
    const alreadyOnStage = stageState.current && String(stageState.current.username || "").toLowerCase() === userKey;
    if (alreadyQueued || alreadyOnStage) {
      return { spamLocked: true, reason: `Komentar pertama @${cleanUser} sudah terkunci di antrean!` };
    }
  }

  const safe = checkIncomingComment(cleanComment, nickname, username);
  if (!safe || !safe.safe || safe.blocked) {
    const reason = safe?.reason || "Diblokir filter keamanan LIVE";
    pushLog("filter", `${nickname || username}: ${reason}`, { comment: cleanComment.slice(0, 60) });
    const now = Date.now();
    if (now - _lastModToastAt >= 500) {
      _lastModToastAt = now;
      io.emit("moderation_blocked", { nickname: nickname || username, reason, category: safe?.category || "unsafe" });
    }
    broadcastStageSnapshot(false);
    return { blocked: true, reason };
  }

  // AUTO-FILTER "HANYA TERIMA JOKES / PANTUN" (onlyJokesMode: default ON!)
  // Auto-skips plain greetings ("halo bang", "absen dari medan", "p", emoji) WITHOUT locking the user!
  // Still allows genuine viewer-to-judge interactions (praise, roast, riddles, questions/advice) so judges feel alive!
  if (appConfig.onlyJokesMode !== false) {
    const activeRoster = resolveEffectiveAiJudges(appConfig.customAiJudges);
    const jokeCheck = classifyIncomingJokeHeuristic(cleanComment, activeRoster);
    if (!jokeCheck.isJoke) {
      if (banked && banked.coins > 0) {
        // VIP Gift Exception: keep their banked coins intact and show a friendly live prompt!
        io.emit("gift_need_comment", {
          username: cleanUser,
          nickname: String(nickname || cleanUser).trim(),
          totalCoins: banked.coins,
          message: `Ketik tebak-tebakan atau pantunmu @${cleanUser} untuk pakai privilege Gift (${banked.coins} Koin) & naik panggung!`
        });
        pushLog("filter", `[VIP Reminder] @${cleanUser} kirim sapaan biasa — diingatkan ketik jokes/pantun.`);
        return { skippedNonJoke: true, vipReminded: true, reason: jokeCheck.reason };
      }
      if (!priority && !isVip) {
        pushLog("filter", `[Auto-Skip Sapaan] @${cleanUser}: "${cleanComment.slice(0, 42)}" (${jokeCheck.reason})`);
        return { skippedNonJoke: true, reason: jokeCheck.reason };
      }
    }
  }

  const gRes = gender === "male" || gender === "female"
    ? { gender, confident: true }
    : detectGender({
        nickname: nickname || cleanUser,
        username: cleanUser,
        bio,
        comment: cleanComment,
        rawGender: gender
      });

  const entry = {
    id: `c-${nextEntryId++}-${Date.now().toString(36)}`,
    username: cleanUser,
    nickname: String(nickname || cleanUser || "Penonton").trim().slice(0, 48),
    avatar: String(avatar || "").trim().slice(0, 500),
    comment: cleanComment,
    gender: gRes.gender || "male",
    genderConfident: Boolean(gRes.confident),
    bio: String(bio || "").slice(0, 180),
    platform,
    isVip: Boolean(isVip),
    bonusScore: Number(bonusScore || 0),
    giftCoins: 0,
    giftTier: null,
    giftBadge: "",
    giftColor: "",
    highlighted: false,
    spotlightAura: false,
    forceGolden10: false,
    stageTakeover: false,
    godTier: false,
    enqueuedAt: Date.now()
  };

  if (priority) stageState.queue.unshift(entry);
  else stageState.queue.push(entry);

  // Check Viewer Coin Bank: apply any coins banked from gifts sent BEFORE commenting!
  if (banked && banked.coins > 0) {
    viewerCoinBank.delete(userKey);
    applyGiftTierToEntry(entry, banked.coins, { emitFx: true, giftName: "Tabungan Gift" });
  }

  // Keep queue bounded at MAX_QUEUE_SIZE (evict tail non-gift entries first so VIPs stay protected!)
  while (stageState.queue.length > MAX_QUEUE_SIZE) {
    let dropIdx = -1;
    for (let i = stageState.queue.length - 1; i >= 0; i--) {
      if (!stageState.queue[i].giftCoins && !stageState.queue[i].isVip) { dropIdx = i; break; }
    }
    stageState.queue.splice(dropIdx >= 0 ? dropIdx : stageState.queue.length - 1, 1);
  }

  pushLog("queue", `${entry.nickname} masuk antrean${entry.giftBadge ? ` (${entry.giftBadge})` : ""}: "${cleanComment.slice(0, 48)}"`);
  const nowQ = Date.now();
  if (hasGiftPrivilege || nowQ - _lastQueueJoinedEmitAt >= 250) {
    _lastQueueJoinedEmitAt = nowQ;
    io.emit("queue_joined", { entry });
  }
  broadcastStageSnapshot(false);

  if (!stageState.current && !stageState.paused) {
    processNextContestant();
  } else {
    preEvaluateQueueHead();
  }
  return entry;
}

// Unified 9-Tier Cumulative Gift Coin Handler (TikTok LIVE + Simulator!)
function handleGiftCoins({ username = "sultan", nickname = "Penonton VIP", avatar = "", coins = 1, giftName = "Gift", message = "" }) {
  const cleanUser = String(username || nickname || "sultan").replace(/^@+/, "").trim() || "sultan";
  const cleanNick = String(nickname || cleanUser).trim();
  const userKey = cleanUser.toLowerCase();
  const delta = Math.max(1, Math.floor(Number(coins || 1)));

  pushLog("gift", `${cleanNick} (@${cleanUser}) kirim ${giftName} (+${delta} Koin)`);

  // Case A: User is already in queue -> accumulate coins & immediately apply 9-tier rank/reset/privilege!
  const queued = stageState.queue.find((q) => String(q.username || "").toLowerCase() === userKey);
  if (queued) {
    const newTotal = Number(queued.giftCoins || 0) + delta;
    applyGiftTierToEntry(queued, newTotal, { emitFx: true, giftName });
    broadcastStageSnapshot();
    return { status: "applied_to_queue", totalCoins: newTotal, tier: queued.giftTier };
  }

  // Case B: User is CURRENTLY on stage performing -> upgrade live stage privilege immediately!
  if (stageState.current && String(stageState.current.username || "").toLowerCase() === userKey) {
    const cur = stageState.current;
    const newTotal = Number(cur.giftCoins || 0) + delta;
    applyGiftTierToEntry(cur, newTotal, { emitFx: true, giftName });
    if (cur.forceGolden10) judgeRoom.forceGolden10 = true;
    broadcastRoomState();
    broadcastStageSnapshot();
    return { status: "applied_to_current", totalCoins: newTotal, tier: cur.giftTier };
  }

  // Case C: Gift came WITH an explicit joke message (e.g., Super Chat / Donasi) -> enqueue + apply!
  if (message && String(message).trim().length >= 2) {
    const existingBank = viewerCoinBank.get(userKey)?.coins || 0;
    viewerCoinBank.set(userKey, { username: cleanUser, nickname: cleanNick, avatar, coins: existingBank + delta, updatedAt: Date.now() });
    const entry = enqueueViewer({ username: cleanUser, nickname: cleanNick, avatar, comment: message, platform: "gift" });
    return { status: "enqueued_with_gift", totalCoins: existingBank + delta, entry };
  }

  // Case D: Viewer sent Gift BEFORE commenting -> BANK coins (bounded 2000 + TTL), trigger appreciation VFX + prompt!
  const prev = viewerCoinBank.get(userKey);
  const bankedTotal = (prev?.coins || 0) + delta;
  viewerCoinBank.set(userKey, { username: cleanUser, nickname: cleanNick, avatar, coins: bankedTotal, updatedAt: Date.now() });
  if (viewerCoinBank.size > MAX_COIN_BANK_ENTRIES) pruneCoinBank();
  const tier = resolveGiftCoinTier(bankedTotal);

  if (tier?.godTier) {
    recordSultanHallOfFame({ username: cleanUser, nickname: cleanNick, avatar, totalCoins: bankedTotal });
  }

  if (canEmitMinorGiftFx(bankedTotal)) {
    io.emit("gift_event", {
      bankedOnly: true,
      tier: tier?.id || "skip_1",
      coins: bankedTotal,
      deltaCoins: delta,
      giftName,
      spotlightAura: Boolean(tier?.spotlightAura),
      stageTakeover: Boolean(tier?.stageTakeover),
      godTier: Boolean(tier?.godTier),
      nickname: cleanNick,
      username: cleanUser,
      avatar,
      title: `🎁 ${giftName} (+${delta} Koin • Tabungan: ${bankedTotal} Koin)`,
      subtitle: `Terima kasih Gift-nya @${cleanUser}! Ketik jokes kamu di komentar untuk pakai privilege Gift-mu!`
    });
  }
  broadcastStageSnapshot(false);
  return { status: "banked_waiting_comment", totalCoins: bankedTotal, tier: tier?.id || "skip_1" };
}

function handleGiftEffect({ username = "sultan", nickname = "Penonton VIP", avatar = "", tier = "skip", giftName = "Gift", coins = null, message = "" }) {
  if (coins !== null && coins !== undefined && Number(coins) > 0) {
    return handleGiftCoins({ username, nickname, avatar, coins: Number(coins), giftName, message });
  }
  const legacyMap = { skip: 1, tier1: 1, boost: 10, tier2: 10, tomato: 30, tier3: 30, vip: 100, tier4: 100, chaos: 500, tier5: 500 };
  const mappedCoins = legacyMap[String(tier || "skip").toLowerCase()] || 1;
  return handleGiftCoins({ username, nickname, avatar, coins: mappedCoins, giftName, message });
}

const recentLiveActivity = [];
let _lastLikeActivityAt = 0;
let _lastJoinActivityAt = 0;
let _lastActivityEmitAt = 0;

function pushLiveActivity({ kind = "chat", user = "Penonton", text = "", coins = 0 }) {
  const now = Date.now();
  if (kind === "like") {
    if (now - _lastLikeActivityAt < 1400) return;
    _lastLikeActivityAt = now;
  } else if (kind === "join") {
    if (now - _lastJoinActivityAt < 2500) return;
    _lastJoinActivityAt = now;
  } else if (now - _lastActivityEmitAt < 140 && kind === "chat") {
    return;
  }
  _lastActivityEmitAt = now;
  const item = {
    id: `act_${now.toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    kind,
    user: String(user || "Penonton").replace(/^@/, "").slice(0, 24),
    text: String(text || "").trim().slice(0, 72),
    coins: Number(coins || 0),
    ts: now
  };
  recentLiveActivity.push(item);
  while (recentLiveActivity.length > 6) recentLiveActivity.shift();
  io.emit("live_activity", item);
}

function clearLiveActivityFeed() {
  recentLiveActivity.length = 0;
  stageState.totalLikes = 0;
  io.emit("live_activity_reset");
  io.emit("likes_update", { totalLikes: 0 });
}

function getFreshLiveActivity() {
  const cutoff = Date.now() - 5 * 60 * 1000;
  while (recentLiveActivity.length > 0 && (recentLiveActivity[0]?.ts || 0) < cutoff) {
    recentLiveActivity.shift();
  }
  return recentLiveActivity;
}

let _lastFollowEmitAt = 0;
const _recentFollowedUsers = new Map();

function handleNewFollower({ username = "penonton", nickname = "", avatar = "" } = {}) {
  const cleanUser = String(username || nickname || "penonton").replace(/^@+/, "").trim().slice(0, 48) || "penonton";
  const cleanNick = String(nickname || cleanUser).trim().slice(0, 48);
  const now = Date.now();
  const uKey = cleanUser.toLowerCase();
  // Deduplicate identical follow packet within 12s (TikTok sometimes sends both FOLLOW and SOCIAL!)
  if (_recentFollowedUsers.has(uKey) && now - _recentFollowedUsers.get(uKey) < 12000) return null;
  _recentFollowedUsers.set(uKey, now);
  if (_recentFollowedUsers.size > 400) {
    const oldest = _recentFollowedUsers.keys().next().value;
    if (oldest) _recentFollowedUsers.delete(oldest);
  }

  pushLiveActivity({ kind: "follow", user: cleanUser, text: "baru follow! 🎉" });
  pushLog("follow", `🎉 ${cleanNick} (@${cleanUser}) baru saja follow!`);

  if (now - _lastFollowEmitAt >= 900) {
    _lastFollowEmitAt = now;
    const payload = {
      username: cleanUser,
      nickname: cleanNick,
      avatar: String(avatar || "").trim().slice(0, 500),
      ts: now
    };
    io.emit("follow_event", payload);
    return payload;
  }
  return { username: cleanUser, nickname: cleanNick, ts: now };
}

// --- Platform Bridges (TikTok LIVE, YouTube Vertical LIVE, SociaBuzz) ---
// Hardened v8.17: defensive try/catch + coalesced likes so 1000+ viewers spamming likes/chats NEVER stall Node.js!
let _wasTikTokConnected = false;
const tiktokBridge = new TikTokBridge((evt) => {
  if (!evt) return;
  try {
    if (evt.type === "tiktok_status") {
      const st = evt.payload || {};
      if (!st.connected && !st.connecting && (_wasTikTokConnected || recentLiveActivity.length > 0 || stageState.totalLikes > 0)) {
        clearLiveActivityFeed();
      }
      _wasTikTokConnected = Boolean(st.connected);
      io.emit("tiktok_status", st);
    }
    else if (evt.type === "tiktok_chat" || evt.type === "comment") {
      const p = evt.payload || {};
      const check = checkIncomingComment(p.comment || "");
      if (check.allowed) {
        pushLiveActivity({ kind: "chat", user: p.username || p.nickname, text: check.cleanedText || p.comment });
      }
      enqueueViewer({ username: p.username, nickname: p.nickname, avatar: p.avatar, comment: p.comment, bio: p.bio, gender: p.rawGender, platform: "tiktok" });
    } else if (evt.type === "tiktok_gift" || evt.type === "gift") {
      const p = evt.payload || {};
      const coins = Number(p.coins || p.totalCoins || p.diamondCount || 1);
      pushLiveActivity({ kind: "gift", user: p.username || p.nickname, text: p.giftName || "Gift TikTok", coins });
      handleGiftCoins({ username: p.username, nickname: p.nickname, avatar: p.avatar, coins, giftName: p.giftName || "Gift TikTok" });
    } else if (evt.type === "tiktok_like" || evt.type === "like") {
      const p = evt.payload || {};
      const cnt = Number(p.likeCount || 1);
      stageState.totalLikes += cnt;
      pushLiveActivity({ kind: "like", user: p.username || p.nickname || "Penonton", text: `tap-tap +${cnt} like` });
      broadcastLikesCoalesced();
    } else if (evt.type === "tiktok_follow") {
      const p = evt.payload || {};
      handleNewFollower({ username: p.username, nickname: p.nickname, avatar: p.avatar });
    } else if (evt.type === "tiktok_viewer_active") {
      const p = evt.payload || {};
      const u = p.username || (Array.isArray(p.usernames) ? p.usernames[0] : "");
      if (u && p.source !== "chat" && p.source !== "follow") {
        pushLiveActivity({ kind: "join", user: u, text: "bergabung ke LIVE" });
      }
    }
  } catch (err) {
    console.warn("[TikTok BRIDGE DISPATCH ERR]", err?.message || err);
  }
});

const youtubeBridge = new YouTubeBridge((evt) => {
  if (!evt) return;
  if (evt.type === "youtube_status") io.emit("youtube_status", evt.payload);
  else if (evt.type === "comment") {
    const p = evt.payload || {};
    enqueueViewer({ username: p.username, nickname: p.nickname, avatar: p.avatar, comment: p.comment, platform: "youtube" });
  } else if (evt.type === "gift" || evt.type === "donation") {
    const p = evt.payload || {};
    handleGiftCoins({ username: p.username, nickname: p.nickname, avatar: p.avatar, coins: Number(p.totalCoins || p.coins || 30), giftName: p.giftName || "Super Chat", message: p.comment || "" });
  }
}, () => appConfig.languageMode || "auto");

const sociabuzzBridge = new SociaBuzzBridge((evt) => {
  if (!evt) return;
  if (evt.type === "sociabuzz_status") io.emit("sociabuzz_status", evt.payload);
  else if (evt.type === "gift" || evt.type === "donation") {
    const p = evt.payload || {};
    handleGiftCoins({ username: p.username || p.nickname, nickname: p.nickname || "Donatur", coins: Number(p.totalCoins || p.coins || 30), giftName: p.giftName || "Donasi", message: p.comment || "" });
  }
}, () => appConfig.languageMode || "auto");

// ============================================================================
// SOCKET.IO REAL-TIME ENGINE (< 50ms Binary Lip-Sync + 0-3 Dynamic Judges + WebRTC Relay)
// ============================================================================
function listActiveRtcPeers(excludeSocketId) {
  const list = [];
  for (const [sid, m] of peerMeta.entries()) {
    if (sid !== excludeSocketId) list.push({ socketId: sid, role: m.role, isObs: m.isObs });
  }
  return list;
}

function startJudgingPhase() {
  const cur = stageState.current;
  if (!cur) return;
  const activeCount = judgeRoom.judges.length;
  if (activeCount === 0) {
    // 0 human judges seated -> fall straight through smoothly
    finalizeLiveJudgingRound(cur.id);
    return;
  }

  clearTimeout(judgeRoom.judgingTimer);
  judgeRoom.judgingActive = true;
  judgeRoom.talkingPhase = false;
  judgeRoom.talkingSlotIndex = -1;
  judgeRoom.forceGolden10 = Boolean(cur.forceGolden10);
  const timeoutSec = Math.max(8, Math.min(60, Number(appConfig.judgingCountdownSec || 20)));
  judgeRoom.judgingEndsAt = Date.now() + timeoutSec * 1000;

  for (const j of judgeRoom.judges) {
    j.expressionPicked = null;
    j.score = null;
    j.voted = false;
    j.talkDone = false;
    j.voteTag = null;
    j.reaction = "listening";
  }

  stageState.phase = "judging_locked";
  stageState.liveSync.shot = "judges_panel";
  stageState.liveSync.cameraLocked = true;

  broadcastRoomState();
  broadcastStageSnapshot();
  io.emit("stage_sync", stageState.liveSync);
  io.emit("judging_session", {
    active: true,
    endsAt: judgeRoom.judgingEndsAt,
    timeoutSec,
    forceGolden10: judgeRoom.forceGolden10,
    contestant: cur
  });

  // Countdown Auto-AI Fallback so the show NEVER stalls if a judge misses the timer!
  judgeRoom.judgingTimer = setTimeout(() => {
    if (!judgeRoom.judgingActive) return;
    const evalJudges = cur.evaluation?.judges || [];
    judgeRoom.judges.forEach((j, idx) => {
      if (!j.voted) {
        const aiRef = evalJudges[idx] || { score: 7 };
        const autoScore = judgeRoom.forceGolden10 ? 10 : Math.max(1, Math.min(10, Number(aiRef.score || 7)));
        const mapped = mapScoreToJudgeExpression(autoScore);
        j.score = autoScore;
        j.expressionPicked = mapped.reaction;
        j.reaction = mapped.reaction;
        j.voted = true;
        j.voteTag = autoScore === 10 ? "golden" : (autoScore >= 7 ? "laugh" : "ai_auto");
        io.emit("judge_vote", { slotIndex: idx, judgeName: j.name, kind: "reaction", value: mapped.reaction, buzzer: mapped.buzzer, autoAi: true });
        io.emit("judge_vote", { slotIndex: idx, judgeName: j.name, kind: "score", value: autoScore, autoExpression: mapped.reaction, buzzer: mapped.buzzer, autoAi: true });
      }
    });
    pushLog("stage", "Timer penilaian selesai — AI mengisi sisa nilai juri secara otomatis!");
    completeJudgingAndStartTalking();
  }, timeoutSec * 1000 + 350);
}

function checkAllJudgesVoted() {
  if (!judgeRoom.judgingActive) return;
  const active = judgeRoom.judges.slice(0, 3);
  if (active.length === 0) return;
  if (active.every((j) => j.voted && typeof j.score === "number")) {
    completeJudgingAndStartTalking();
  }
}

function completeJudgingAndStartTalking() {
  clearTimeout(judgeRoom.judgingTimer);
  judgeRoom.judgingTimer = null;
  judgeRoom.judgingActive = false;
  judgeRoom.judgingEndsAt = 0;

  const active = judgeRoom.judges.slice(0, 3);
  const allTen = active.length >= 1 && active.every((j) => Number(j.score) === 10);

  if (allTen) {
    pushLog("stage", `🏆 UNANIMOUS GOLDEN BUZZER! Semua ${active.length} juri memberi skor 10/10!`);
    io.emit("unanimous_golden_buzzer", {
      judgeCount: active.length,
      scores: active.map((j) => ({ name: j.name, score: j.score })),
      contestant: stageState.current
    });
  }

  broadcastRoomState();
  broadcastStageSnapshot();

  // Brief celebratory pause before sequential Judge 1 -> 2 -> 3 talking close-ups!
  setTimeout(() => {
    if (!stageState.current || stageState.phase === "idle") return;
    startJudgeTalkingPhase();
  }, allTen ? 2000 : 750);
}

function startJudgeTalkingPhase() {
  const active = judgeRoom.judges.slice(0, 3);
  if (active.length === 0) {
    finalizeLiveJudgingRound(stageState.current?.id || null);
    return;
  }
  judgeRoom.talkingPhase = true;
  judgeRoom.talkingSlotIndex = 0;
  stageState.phase = "judge_talking";
  stageState.liveSync.cameraLocked = false;
  emitCurrentTalkingTurn();
}

function emitCurrentTalkingTurn() {
  clearTimeout(judgeRoom.talkTurnTimer);
  judgeRoom.talkTurnTimer = null;
  const active = judgeRoom.judges.slice(0, 3);
  const idx = judgeRoom.talkingSlotIndex;
  if (idx < 0 || idx >= active.length) {
    finalizeLiveJudgingRound(stageState.current?.id || null);
    return;
  }
  const j = active[idx];
  const turnMode = appConfig.judgeTurnMode === "auto" ? "auto" : "manual";
  const autoSec = Math.max(4, Math.min(60, Number(appConfig.judgeTurnAutoSec || 12)));
  judgeRoom.talkTurnEndsAt = turnMode === "auto" ? (Date.now() + autoSec * 1000) : 0;

  stageState.liveSync.shot = `judge_${idx}`;
  broadcastRoomState();
  broadcastStageSnapshot();
  io.emit("stage_sync", stageState.liveSync);
  io.emit("judge_talk_turn", {
    slotIndex: idx,
    totalJudges: active.length,
    turnMode,
    autoSec,
    endsAt: judgeRoom.talkTurnEndsAt,
    judge: { slotIndex: idx, socketId: j.socketId, name: j.name, isHost: j.isHost, score: j.score }
  });

  if (turnMode === "auto") {
    judgeRoom.talkTurnTimer = setTimeout(() => {
      if (judgeRoom.talkingPhase && judgeRoom.talkingSlotIndex === idx) {
        advanceJudgeTalkingTurn(idx);
      }
    }, autoSec * 1000 + 250);
  }
}

function advanceJudgeTalkingTurn(fromSlotIndex = null) {
  if (!judgeRoom.talkingPhase) return;
  if (fromSlotIndex !== null && fromSlotIndex !== judgeRoom.talkingSlotIndex) return;
  clearTimeout(judgeRoom.talkTurnTimer);
  judgeRoom.talkTurnTimer = null;
  judgeRoom.talkTurnEndsAt = 0;
  const curJ = judgeRoom.judges[judgeRoom.talkingSlotIndex];
  if (curJ) curJ.talkDone = true;
  judgeRoom.talkingSlotIndex += 1;
  if (judgeRoom.talkingSlotIndex >= judgeRoom.judges.length) {
    finalizeLiveJudgingRound(stageState.current?.id || null);
  } else {
    emitCurrentTalkingTurn();
  }
}

function finalizeLiveJudgingRound(entryId = null) {
  const cur = stageState.current;
  const activeJudges = judgeRoom.judges.slice(0, 3);
  const scores = activeJudges.length > 0
    ? activeJudges.map((j) => Number(j.score || (judgeRoom.forceGolden10 ? 10 : (j.voteTag === "golden" ? 10 : (j.voteTag === "laugh" ? 8 : (j.voteTag === "garing" ? 3 : 7))))))
    : [7];
  const allTen = activeJudges.length >= 1 && scores.every((s) => s === 10);
  const forcedTen = Boolean(cur?.forceGolden10);

  resetJudgingTurnFlags();

  if (!cur || (entryId && cur.id !== entryId)) {
    broadcastRoomState();
    return;
  }

  const avg = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length);
  const calc = computeVerdictFromScores(
    (allTen || forcedTen) ? [10, 10, 10] : [Math.round(avg), Math.round(avg), Math.round(avg)],
    cur.bonusScore || 0
  );
  const liveEval = {
    ...(cur.evaluation || {}),
    totalScore: (allTen || forcedTen) ? 30 : Math.max(3, Math.min(30, Math.round(avg * 3))),
    rawSum: scores.reduce((a, b) => a + b, 0),
    maxSum: Math.max(1, activeJudges.length) * 10,
    unanimousGolden: allTen || forcedTen,
    recehMeter: (allTen || forcedTen) ? 100 : calc.recehMeter,
    verdictId: (allTen || forcedTen) ? "golden_receh" : calc.verdictId,
    verdictTitle: (allTen || forcedTen) ? "GOLDEN RECEH!" : calc.verdict.title,
    verdictSubtitle: (allTen || forcedTen) ? "10/10 SEMPURNA — GOLDEN BUZZER!" : calc.verdict.subtitle,
    liveScores: activeJudges.map((j, idx) => ({ name: j.name, score: scores[idx] }))
  };

  stageState.phase = "verdict";
  stageState.stats.totalPerformed += 1;
  if (liveEval.verdictId === "golden_receh") stageState.stats.goldenCount += 1;
  else if (liveEval.verdictId === "garing") stageState.stats.garingCount += 1;
  else if (liveEval.verdictId === "roast_bubar") stageState.stats.roastCount += 1;
  recordLeaderboard(cur, liveEval);

  broadcastRoomState();
  broadcastStageSnapshot();
  io.emit("live_round_finish", { entryId: cur.id, evaluation: liveEval });
}

io.on("connection", (socket) => {
  const q = socket.handshake.query || {};
  const role = String(q.role || "stage"); // "stage" | "host" | "juri"
  const isObs = String(q.obs || "0") === "1";

  peerMeta.set(socket.id, { socketId: socket.id, role, isObs });

  socket.emit("init", {
    socketId: socket.id,
    buildId: SERVER_BUILD_ID,
    configIsFreshDefault: !configLoadedFromDisk,
    config: getSafePublicConfig(),
    judges: JUDGES_ROSTER,
    characterCatalog: JUDGE_CHARACTER_CATALOG,
    customizerOptions: CUSTOMIZER_OPTIONS,
    expressionButtons: JUDGE_EXPRESSION_BUTTONS,
    giftTiers: GIFT_COIN_TIERS,
    audioEventSlots: AUDIO_EVENT_SLOTS,
    audioLibrary,
    room: getRoomPublicPayload(),
    presets: JUDGE_SHOW_PRESETS,
    samples: SIMULATOR_JOKE_SAMPLES,
    voices: AVAILABLE_VOICES,
    tiktokStatus: tiktokBridge.getStatus(),
    youtubeStatus: youtubeBridge.getStatus(),
    sociabuzzStatus: sociabuzzBridge.getStatus(),
    recentLiveActivity: getFreshLiveActivity(),
    liveSync: stageState.liveSync,
    stage: getStageSnapshotPayload()
  });

  // Push ElevenLabs real-time credit balance ONLY to non-OBS Host / Stage (NEVER to OBS or Guest /juri!)
  if ((role === "host" || role === "stage") && !isObs) {
    getElevenLabsCredits(appConfig.elevenlabsApiKey).then((c) => socket.emit("elevenlabs_credits", c)).catch(() => {});
  }

  io.emit("obs_clients", { obsCount: getObsCount() });
  if (role === "stage") {
    socket.broadcast.emit("stage_peer_ready", { stageSocketId: socket.id, isObs });
    socket.broadcast.emit("rtc_peer_joined", { socketId: socket.id, role: "stage", isObs });
  } else if (role === "host") {
    socket.broadcast.emit("rtc_peer_joined", { socketId: socket.id, role: "host", isObs: false });
  }

  // --- JOIN JUDGE SEAT (Host from / or /host OR Guest from /juri -> dynamically grows 0 -> 1 -> 2 -> 3!) ---
  socket.on("judge_join", (payload = {}, ack) => {
    const { isHost, roomCode, token, name, roleTitle, avatarId, appearance } = payload;

    // Validate token for Guest Judges (/juri)
    if (!isHost) {
      if (String(roomCode || "").toUpperCase() !== judgeRoom.roomCode || String(token || "") !== judgeRoom.inviteToken) {
        const err = "Link invite tidak valid atau sudah diperbarui oleh Host!";
        socket.emit("judge_join_error", { error: err });
        if (typeof ack === "function") ack({ ok: false, error: err });
        return;
      }
    }

    // Check if already seated on this socket
    const existingIdx = judgeRoom.judges.findIndex((j) => j.socketId === socket.id || (isHost && j.isHost));
    if (existingIdx >= 0) {
      const ex = judgeRoom.judges[existingIdx];
      ex.socketId = socket.id;
      if (name) {
        const sc = checkIncomingComment(name);
        if (sc.safe) ex.name = String(name).trim().slice(0, 18).toUpperCase();
      }
      if (roleTitle) ex.roleTitle = String(roleTitle).trim().slice(0, 18);
      if (avatarId && JUDGE_CHARACTER_CATALOG.some((c) => c.id === avatarId)) ex.avatarId = avatarId;
      if (appearance && typeof appearance === "object") ex.appearance = { ...(ex.appearance || {}), ...appearance };
      if (isHost) {
        appConfig.adminJudgeName = ex.name;
        appConfig.adminJudgeRole = ex.roleTitle;
        appConfig.adminJudgeAvatarId = ex.avatarId;
        appConfig.adminJudgeAppearance = ex.appearance || null;
        saveConfig(appConfig);
      }
      broadcastRoomState();
      io.emit("judge_spotlight", { slotIndex: existingIdx, name: ex.name, reason: "update" });
      const res = { ok: true, slotIndex: existingIdx, judge: ex, room: getRoomPublicPayload(), peers: listActiveRtcPeers(socket.id) };
      socket.emit("judge_joined_ok", res);
      socket.broadcast.emit("rtc_peer_joined", {
        socketId: socket.id,
        role: peerMeta.get(socket.id)?.role || "juri",
        isObs: Boolean(peerMeta.get(socket.id)?.isObs),
        isHost: Boolean(isHost)
      });
      if (typeof ack === "function") ack(res);
      return;
    }

    if (judgeRoom.judges.length >= judgeRoom.maxJudges) {
      const err = "Kursi juri sudah penuh (Maksimal 3 Juri di panggung)!";
      socket.emit("judge_join_error", { error: err });
      if (typeof ack === "function") ack({ ok: false, error: err });
      return;
    }

    if (appConfig.judgeMode !== "live_panel") {
      appConfig.judgeMode = "live_panel";
      saveConfig(appConfig);
      io.emit("config_updated", getSafePublicConfig());
    }

    const rawName = String(name || (isHost ? (appConfig.adminJudgeName || "HOST UTAMA") : "JURI TAMU")).trim().slice(0, 18);
    const safeName = checkIncomingComment(rawName);
    const cleanName = (safeName.safe ? rawName : (isHost ? "HOST UTAMA" : "JURI TAMU")).toUpperCase();

    const defaultAvs = ["bang_budi", "bu_sinta", "om_dika", "raka_street", "sari_glam", "boss_sultan"];
    const chosenAvatar = JUDGE_CHARACTER_CATALOG.some((c) => c.id === avatarId)
      ? avatarId
      : defaultAvs[judgeRoom.judges.length % defaultAvs.length];

    const entry = {
      socketId: socket.id,
      isHost: Boolean(isHost),
      name: cleanName,
      roleTitle: String(roleTitle || (isHost ? "Host Utama" : "Juri Tamu")).trim().slice(0, 18),
      avatarId: chosenAvatar,
      appearance: (appearance && typeof appearance === "object") ? { ...appearance } : null,
      muted: true,
      speaking: false,
      mouthAmp: 0,
      expressionPicked: null,
      score: null,
      voted: false,
      talkDone: false,
      voteTag: null,
      reaction: "wave_greet",
      connectedAt: Date.now()
    };

    if (isHost) {
      judgeRoom.judges.unshift(entry);
      appConfig.adminJudgeName = entry.name;
      appConfig.adminJudgeRole = entry.roleTitle;
      appConfig.adminJudgeAvatarId = entry.avatarId;
      appConfig.adminJudgeAppearance = entry.appearance || null;
      saveConfig(appConfig);
    } else {
      judgeRoom.judges.push(entry);
    }

    const slotIndex = judgeRoom.judges.indexOf(entry);
    pushLog("room", `${entry.name} duduk di Kursi Juri #${slotIndex + 1} (${judgeRoom.judges.length}/3)`);
    broadcastRoomState();
    // Auto-spotlight newly joined judge for a welcoming camera pan + wave animation!
    io.emit("judge_spotlight", { slotIndex, name: entry.name, reason: "join" });

    const res = {
      ok: true,
      slotIndex,
      judge: entry,
      room: getRoomPublicPayload(),
      peers: listActiveRtcPeers(socket.id),
      currentContestant: stageState.current
    };
    socket.emit("judge_joined_ok", res);
    socket.broadcast.emit("rtc_peer_joined", {
      socketId: socket.id,
      role: peerMeta.get(socket.id)?.role || "juri",
      isObs: Boolean(peerMeta.get(socket.id)?.isObs),
      isHost: Boolean(isHost)
    });
    if (typeof ack === "function") ack(res);
  });

  // --- LEAVE JUDGE SEAT (Steps down smoothly: 3 -> 2 -> 1 -> 0!) ---
  socket.on("judge_leave", () => {
    const idx = judgeRoom.judges.findIndex((j) => j.socketId === socket.id);
    if (idx < 0) return;
    const left = judgeRoom.judges.splice(idx, 1)[0];
    pushLog("room", `${left.name} turun dari kursi juri (${judgeRoom.judges.length}/3 aktif)`);
    socket.emit("judge_left_ok", { room: getRoomPublicPayload() });
    broadcastRoomState();
  });

  // --- UPDATE JUDGE CHARACTER / APPEARANCE / NAME / MUTE IN-GAME WITHOUT LEAVING ROOM! ---
  socket.on("judge_update", (payload = {}) => {
    const idx = judgeRoom.judges.findIndex((x) => x.socketId === socket.id || (payload.isHost && x.isHost));
    if (idx < 0) return;
    const j = judgeRoom.judges[idx];
    let visualChanged = false;
    if (payload.name !== undefined) {
      const check = checkIncomingComment(payload.name);
      if (check.safe) {
        const nextN = String(payload.name).trim().slice(0, 18).toUpperCase() || j.name;
        if (nextN !== j.name) visualChanged = true;
        j.name = nextN;
      }
    }
    if (payload.roleTitle !== undefined) {
      j.roleTitle = String(payload.roleTitle).trim().slice(0, 18) || j.roleTitle;
    }
    if (payload.avatarId && JUDGE_CHARACTER_CATALOG.some((c) => c.id === payload.avatarId)) {
      if (j.avatarId !== payload.avatarId) visualChanged = true;
      j.avatarId = payload.avatarId;
    }
    if (payload.appearance && typeof payload.appearance === "object") {
      j.appearance = { ...(j.appearance || {}), ...payload.appearance };
      visualChanged = true;
    }
    if (payload.muted !== undefined) {
      j.muted = Boolean(payload.muted);
      if (j.muted) { j.speaking = false; j.mouthAmp = 0; }
    }
    if (j.isHost) {
      appConfig.adminJudgeName = j.name;
      appConfig.adminJudgeRole = j.roleTitle;
      appConfig.adminJudgeAvatarId = j.avatarId;
      appConfig.adminJudgeAppearance = j.appearance || null;
      saveConfig(appConfig);
    }
    broadcastRoomState();
    if (visualChanged) {
      io.emit("judge_spotlight", { slotIndex: idx, name: j.name, reason: "customize" });
    }
  });

  // --- ULTRA-LOW-LATENCY 2-BYTE BINARY MOUTH LIP-SYNC ("m") ---
  // Client sends Uint8Array([ampByte]) (0..255) -> Server stamps slotIndex -> relays 2-byte Buffer([slotIndex, ampByte])!
  socket.on("m", (raw) => {
    const idx = judgeRoom.judges.findIndex((x) => x.socketId === socket.id);
    if (idx < 0) return;
    let ampByte = 0;
    if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
      ampByte = raw[0] || 0;
    } else if (typeof raw === "number") {
      ampByte = Math.max(0, Math.min(255, Math.round(raw * 255)));
    }
    const amp = ampByte / 255;
    const j = judgeRoom.judges[idx];
    const speaking = amp > 0.06 && !j.muted;
    const prevSpeaking = j.speaking;
    j.mouthAmp = amp;
    j.speaking = speaking;

    // 2-byte binary broadcast to Stage & all mobile 3D previews (< 5ms latency!)
    socket.broadcast.volatile.emit("m", Buffer.from([idx, ampByte]));
    if (prevSpeaking !== speaking) {
      io.emit("judge_speaking", { slotIndex: idx, speaking });
    }
  });

  // --- v7.1 REAL-TIME CONTESTANT MOUTH LIP-SYNC ("c") & GESTURE ANIMATION SYNC TO /juri & /host! ---
  socket.on("c", (raw) => {
    let ampByte = 0;
    let speakingFlag = 0;
    if (Buffer.isBuffer(raw) || raw instanceof Uint8Array) {
      ampByte = raw[0] || 0;
      speakingFlag = raw[1] ? 1 : 0;
    } else if (typeof raw === "number") {
      ampByte = Math.max(0, Math.min(255, Math.round(raw * 255)));
      speakingFlag = ampByte > 14 ? 1 : 0;
    }
    stageState.liveSync.contestantAmp = ampByte / 255;
    stageState.liveSync.isComedianSpeaking = Boolean(speakingFlag);
    socket.broadcast.volatile.emit("c", Buffer.from([ampByte, speakingFlag]));
  });

  socket.on("contestant_anim", (anim = {}) => {
    if (!anim || typeof anim !== "object") return;
    if (anim.isComedianSpeaking !== undefined) stageState.liveSync.isComedianSpeaking = Boolean(anim.isComedianSpeaking);
    if (anim.mode) stageState.liveSync.contestantMode = String(anim.mode);
    if (anim.emotion) stageState.liveSync.contestantEmotion = String(anim.emotion);
    if (anim.amp !== undefined) stageState.liveSync.contestantAmp = Math.max(0, Math.min(1, Number(anim.amp) || 0));
    socket.broadcast.emit("contestant_anim", {
      isComedianSpeaking: stageState.liveSync.isComedianSpeaking,
      mode: stageState.liveSync.contestantMode,
      emotion: stageState.liveSync.contestantEmotion,
      amp: stageState.liveSync.contestantAmp
    });
  });

  // --- v7.1 GAME AUDIO SYNC TO GUEST PHONES (/juri & /host) — Zero Extra ElevenLabs Cost via RAM Cache! ---
  socket.on("stage_tts_play", (payload = {}) => {
    if (!payload?.text) return;
    socket.broadcast.emit("stage_tts_play", {
      text: String(payload.text).slice(0, 420),
      emotion: String(payload.emotion || "friendly"),
      role: String(payload.role || "contestant"),
      judgeIndex: Number(payload.judgeIndex || 0),
      gender: String(payload.gender || "male"),
      speakerSeed: String(payload.speakerSeed || "")
    });
  });

  socket.on("stage_sfx_play", (payload = {}) => {
    if (!payload) return;
    socket.broadcast.emit("stage_sfx_play", {
      slotId: payload.slotId ? String(payload.slotId) : null,
      itemId: payload.itemId ? String(payload.itemId) : null,
      score: payload.score !== undefined ? Number(payload.score) : undefined,
      action: payload.action ? String(payload.action) : null
    });
  });

  // --- STAGE 2: AUTO-POPUP 1-10 SCORE PANEL IMMEDIATELY AFTER CONTESTANT FINISHES SPEAKING! ---
  socket.on("contestant_speech_done", ({ entryId } = {}) => {
    if (!stageState.current) return;
    if (entryId && stageState.current.id !== entryId) return;
    if (appConfig.judgeMode === "live_panel" && !judgeRoom.judgingActive && !judgeRoom.talkingPhase && (stageState.phase === "performing" || stageState.phase === "verdict")) {
      startJudgingPhase();
    }
  });

  socket.on("judge_expression", (payload = {}) => {
    const idx = judgeRoom.judges.findIndex((x) => x.socketId === socket.id || (payload.isHost && x.isHost));
    if (idx < 0) return;
    const j = judgeRoom.judges[idx];
    const expr = String(payload.expression || "laugh_wild");
    j.expressionPicked = expr;
    j.reaction = expr;
    io.emit("judge_vote", { slotIndex: idx, judgeName: j.name, kind: "reaction", value: expr });
    broadcastRoomState();
  });

  socket.on("judge_vote", (payload = {}) => {
    const idx = judgeRoom.judges.findIndex((x) => x.socketId === socket.id || (payload.isHost && x.isHost));
    if (idx < 0) return;
    const j = judgeRoom.judges[idx];
    const { kind, value } = payload;

    // Guest judges can only submit votes/scores while Sesi Penilaian is active!
    if (!j.isHost && !judgeRoom.judgingActive && (kind === "score" || kind === "golden" || kind === "garing")) {
      return;
    }

    let autoExprMeta = null;
    if (kind === "score") {
      // Enforce Forced 10/10 for Gift >= 100 Coins + AUTOMATICALLY drive judge expression from score!
      const finalScore = judgeRoom.forceGolden10 ? 10 : Math.max(1, Math.min(10, Math.round(Number(value || 7))));
      autoExprMeta = mapScoreToJudgeExpression(finalScore);
      j.score = finalScore;
      j.voted = true;
      j.expressionPicked = autoExprMeta.reaction;
      j.reaction = autoExprMeta.reaction;
      j.voteTag = finalScore === 10 ? "golden" : (finalScore >= 7 ? "laugh" : (finalScore <= 3 ? "garing" : "flat"));
    } else if (kind === "golden") {
      autoExprMeta = mapScoreToJudgeExpression(10);
      j.voteTag = "golden";
      j.score = 10;
      j.voted = true;
      j.expressionPicked = autoExprMeta.reaction;
      j.reaction = autoExprMeta.reaction;
    } else if (kind === "laugh") {
      j.voteTag = "laugh";
      j.expressionPicked = "laugh_wild";
      j.reaction = "laugh_wild";
      if (judgeRoom.forceGolden10) { j.score = 10; j.voted = true; }
    } else if (kind === "garing") {
      if (judgeRoom.forceGolden10) return; // Blocked when Forced Golden 10 is active!
      j.voteTag = "garing";
      j.expressionPicked = "facepalm";
      j.reaction = "facepalm";
    } else if (kind === "reaction") {
      j.expressionPicked = String(value || "laugh_wild");
      j.reaction = j.expressionPicked;
    } else if (kind === "buzzer") {
      if (judgeRoom.forceGolden10 && value === "red") return;
      j.reaction = value === "red" ? "facepalm" : "laugh_wild";
    }

    io.emit("judge_vote", {
      slotIndex: idx,
      judgeName: j.name,
      kind,
      value: kind === "score" ? j.score : value,
      autoExpression: autoExprMeta?.reaction || j.reaction,
      buzzer: autoExprMeta?.buzzer || null,
      expressionLabel: autoExprMeta?.label || null
    });
    broadcastRoomState();

    if (judgeRoom.judgingActive && (kind === "score" || kind === "golden")) {
      checkAllJudgesVoted();
    }
  });

  // --- STAGE 3: SEQUENTIAL JUDGE TALKING TURN DONE ("Selesai Berkomentar") ---
  socket.on("judge_talk_done", (payload = {}) => {
    if (!judgeRoom.talkingPhase) return;
    if (payload?.forceHost) {
      advanceJudgeTalkingTurn(null);
      return;
    }
    const idx = judgeRoom.judges.findIndex((x) => x.socketId === socket.id || (payload?.isHost && x.isHost));
    if (idx === judgeRoom.talkingSlotIndex) {
      advanceJudgeTalkingTurn(idx);
    }
  });

  // --- HOST REMOTE CONTROLS (/host & PC Host!) ---
  socket.on("judging_session", ({ active } = {}) => {
    const nextActive = Boolean(active);
    if (nextActive) {
      if (stageState.current) {
        startJudgingPhase();
      } else {
        // Allow Host to test/open manual judging even on standby
        judgeRoom.judgingActive = true;
        judgeRoom.forceGolden10 = false;
        judgeRoom.judgingEndsAt = Date.now() + Number(appConfig.judgingCountdownSec || 20) * 1000;
        for (const j of judgeRoom.judges) { j.score = null; j.expressionPicked = null; j.voted = false; j.voteTag = null; }
        stageState.phase = "judging_locked";
        stageState.liveSync.shot = "judges_panel";
        stageState.liveSync.cameraLocked = true;
        broadcastRoomState();
        broadcastStageSnapshot();
        io.emit("stage_sync", stageState.liveSync);
        io.emit("judging_session", { active: true, endsAt: judgeRoom.judgingEndsAt, forceGolden10: false });
      }
    } else {
      finalizeLiveJudgingRound();
    }
  });

  socket.on("live_round_finish", ({ entryId } = {}) => {
    finalizeLiveJudgingRound(entryId || null);
  });

  socket.on("host_sfx", ({ slotId, itemId, action } = {}) => {
    if (action === "stop_all") {
      io.emit("host_sfx", { action: "stop_all" });
      io.emit("stage_sfx_play", { action: "stop_all" });
      return;
    }
    if (slotId || itemId) {
      io.emit("host_sfx", { slotId: slotId ? String(slotId) : null, itemId: itemId ? String(itemId) : null });
      io.emit("stage_sfx_play", { slotId: slotId ? String(slotId) : null, itemId: itemId ? String(itemId) : null });
    }
  });

  socket.on("camera_focus", (payload = {}) => {
    // Camera is locked on Judges Desk during Stage 2 until all judges finish voting (unless Host forces!)
    if (stageState.liveSync.cameraLocked && !payload?.force) return;
    if (payload?.shot) stageState.liveSync.shot = String(payload.shot);
    io.emit("camera_focus", payload);
    io.emit("stage_sync", stageState.liveSync);
  });

  // --- TINY JSON STAGE SYNC (< 90 bytes — keeps Native Local HD 3D on /host & /juri 100% locked to /) ---
  socket.on("stage_sync", (sync = {}) => {
    if (!sync || typeof sync !== "object") return;
    if (sync.shot && (!stageState.liveSync.cameraLocked || sync.force)) stageState.liveSync.shot = String(sync.shot);
    if (sync.mood) stageState.liveSync.mood = String(sync.mood);
    if (sync.chaos !== undefined) stageState.liveSync.chaos = Boolean(sync.chaos);
    if (sync.contestantMode) stageState.liveSync.contestantMode = String(sync.contestantMode);
    if (sync.contestantEmotion) stageState.liveSync.contestantEmotion = String(sync.contestantEmotion);
    if (sync.isComedianSpeaking !== undefined) stageState.liveSync.isComedianSpeaking = Boolean(sync.isComedianSpeaking);
    socket.broadcast.emit("stage_sync", stageState.liveSync);
  });

  socket.on("obs_perf", (perf = {}) => {
    lastObsPerf = { ...perf, updatedAt: Date.now() };
  });

  // --- v8.5 EXACT MASTER -> MIRROR SHOW TIMELINE & LIP-SYNC RELAY (Zero Delay / Zero Desync!) ---
  socket.on("show_cue", (cue = {}) => {
    if (!cue || typeof cue !== "object" || !cue.type) return;
    touchRoundHeartbeat();
    socket.broadcast.emit("show_cue", cue);
  });

  socket.on("master_lipsync", (payload = {}) => {
    if (!payload || typeof payload !== "object") return;
    touchRoundHeartbeat();
    socket.broadcast.emit("master_lipsync", {
      role: String(payload.role || "none"),
      amp: Math.max(0, Math.min(1, Number(payload.amp || 0)))
    });
  });

  socket.on("performance_done", ({ entryId } = {}) => {
    finishCurrentContestant(entryId || null);
  });

  socket.on("manual_score", ({ entryId, scores } = {}) => {
    commitVerdict(entryId, scores, false);
  });

  // --- WEBRTC AUDIO-ONLY P2P SIGNALING RELAY ---
  socket.on("rtc_request_peers", () => {
    socket.emit("rtc_peers_list", { peers: listActiveRtcPeers(socket.id) });
  });

  socket.on("rtc_signal", ({ targetSocketId, signal } = {}) => {
    if (targetSocketId && signal) {
      io.to(targetSocketId).emit("rtc_signal", { fromSocketId: socket.id, signal });
    }
  });

  socket.on("disconnect", () => {
    peerMeta.delete(socket.id);
    const idx = judgeRoom.judges.findIndex((j) => j.socketId === socket.id);
    if (idx >= 0) {
      const left = judgeRoom.judges.splice(idx, 1)[0];
      pushLog("room", `${left.name} keluar (${judgeRoom.judges.length}/3 juri di panggung)`);
      io.emit("rtc_peer_left", { socketId: socket.id });
      broadcastRoomState();
    } else {
      io.emit("rtc_peer_left", { socketId: socket.id });
    }
    io.emit("obs_clients", { obsCount: getObsCount() });
    // If an active stage/OBS client disconnected mid-round, shorten watchdog to recover within 6s!
    if (stageState.current && (role === "stage") && !judgeRoom.judgingActive && !judgeRoom.talkingPhase) {
      armRoundWatchdog(stageState.current.id, 6500);
    }
  });
});

// ============================================================================
// REST API ENDPOINTS (QR Code, Config, Room, Queue Moderation, TTS, Live Bridges)
// ============================================================================
app.get("/api/health", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    ok: true,
    buildId: SERVER_BUILD_ID,
    port: PORT,
    httpsPort: httpsReady ? HTTPS_PORT : null,
    isCloud: IS_CLOUD,
    obsCount: getObsCount(),
    obsPerf: lastObsPerf,
    queueLen: stageState.queue.length,
    coinBankSize: viewerCoinBank.size,
    memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    tiktokStatus: tiktokBridge.getStatus()
  });
});

app.get("/api/qr", async (req, res) => {
  const text = String(req.query.text || "").trim();
  if (!text) return res.status(400).json({ ok: false, error: "text kosong" });
  try {
    const dataUrl = await QRCode.toDataURL(text, {
      width: 280,
      margin: 2,
      color: { dark: "#090412", light: "#ffffff" }
    });
    res.json({ ok: true, text, dataUrl });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/qr.png", async (req, res) => {
  const text = String(req.query.text || "").trim();
  if (!text) return res.status(400).send("text kosong");
  try {
    const pngBuf = await QRCode.toBuffer(text, {
      type: "png",
      width: 280,
      margin: 2,
      color: { dark: "#090412", light: "#ffffff" }
    });
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.send(pngBuf);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get("/api/access-info", async (_req, res) => {
  const urls = buildAccessUrls();
  try {
    const [hostQr, juriQr] = await Promise.all([
      QRCode.toDataURL(urls.hostUrl, { width: 260, margin: 2, color: { dark: "#090412", light: "#ffffff" } }),
      QRCode.toDataURL(urls.juriUrl, { width: 260, margin: 2, color: { dark: "#090412", light: "#ffffff" } })
    ]);
    res.json({ ok: true, urls, hostQr, juriQr, room: getRoomPublicPayload() });
  } catch (err) {
    res.json({ ok: true, urls, room: getRoomPublicPayload() });
  }
});

app.get("/api/config", (_req, res) => {
  res.json({
    config: getSafePublicConfig(),
    judges: JUDGES_ROSTER,
    characterCatalog: JUDGE_CHARACTER_CATALOG,
    presets: JUDGE_SHOW_PRESETS,
    samples: SIMULATOR_JOKE_SAMPLES,
    voices: AVAILABLE_VOICES
  });
});

app.post("/api/config", (req, res) => {
  const body = req.body || {};
  const incomingTs = Number(body._hostSavedAt || 0);
  const nextTs = Math.max(Number(appConfig._hostSavedAt || 0), incomingTs || Date.now());
  appConfig = { ...appConfig, ...body, _hostSavedAt: nextTs };
  saveConfig(appConfig);
  resetAiCooldowns();
  resetTtsCooldowns();
  // Bust stale pre-evaluated queue cache whenever Host updates Bot Judge personalities or AI settings!
  if ("customAiJudges" in body || "aiProvider" in body || "systemPrompt" in body || "judgePresetId" in body) {
    for (const qItem of stageState.queue) {
      delete qItem._preEvalPromise;
      delete qItem._preEvalResult;
    }
    preEvaluateQueueHead();
  }
  io.emit("config_updated", getSafePublicConfig());
  broadcastRoomState();
  res.json({ ok: true, config: getSafePublicConfig() });
});

app.get("/api/room/state", (_req, res) => {
  res.json({ ok: true, room: getRoomPublicPayload(), characterCatalog: JUDGE_CHARACTER_CATALOG });
});

app.post("/api/room/mode", (req, res) => {
  const mode = req.body?.mode === "ai" ? "ai" : "live_panel";
  appConfig.judgeMode = mode;
  saveConfig(appConfig);
  io.emit("config_updated", getSafePublicConfig());
  broadcastRoomState();
  res.json({ ok: true, mode, room: getRoomPublicPayload() });
});

app.post("/api/room/regenerate-invite", (_req, res) => {
  judgeRoom.roomCode = `RC-${randomCode(4)}`;
  judgeRoom.inviteToken = randomCode(8);
  broadcastRoomState();
  res.json({ ok: true, room: getRoomPublicPayload() });
});

app.post("/api/room/kick", (req, res) => {
  const { socketId } = req.body || {};
  if (!socketId) return res.status(400).json({ ok: false, error: "socketId kosong" });
  const idx = judgeRoom.judges.findIndex((j) => j.socketId === socketId);
  if (idx < 0) return res.status(404).json({ ok: false, error: "Juri tidak ditemukan" });
  if (judgeRoom.judges[idx].isHost) return res.status(400).json({ ok: false, error: "Tidak bisa mengeluarkan Host Utama" });

  const removed = judgeRoom.judges.splice(idx, 1)[0];
  io.to(socketId).emit("judge_kicked", { reason: "Anda telah dikeluarkan dari kursi juri oleh Host LIVE." });
  const targetSock = io.sockets.sockets.get(socketId);
  if (targetSock) setTimeout(() => { try { targetSock.disconnect(true); } catch (_) {} }, 120);

  pushLog("room", `Host mengeluarkan ${removed.name} dari panggung.`);
  io.emit("rtc_peer_left", { socketId });
  broadcastRoomState();
  res.json({ ok: true, room: getRoomPublicPayload() });
});

// Queue Moderation API (Approve/Prioritize to #1 or Delete/Reject from Queue!)
app.post("/api/queue/promote", (req, res) => {
  const { id } = req.body || {};
  const idx = stageState.queue.findIndex((q) => q.id === id);
  if (idx < 0) return res.status(404).json({ ok: false, error: "Komentar tidak ada di antrean" });
  const [item] = stageState.queue.splice(idx, 1);
  item.isVip = true;
  stageState.queue.unshift(item);
  broadcastStageSnapshot(true);
  if (!stageState.current && !stageState.paused) processNextContestant();
  res.json({ ok: true });
});

app.post("/api/queue/remove", (req, res) => {
  const { id } = req.body || {};
  const idx = stageState.queue.findIndex((q) => q.id === id);
  if (idx >= 0) {
    stageState.queue.splice(idx, 1);
    broadcastStageSnapshot(true);
  }
  res.json({ ok: true });
});

app.get("/api/elevenlabs/credits", async (_req, res) => {
  const info = await refreshAndEmitElevenLabsCredits();
  res.json(info);
});

app.post("/api/elevenlabs/update-key", async (req, res) => {
  const apiKey = String(req.body?.apiKey || "").trim();
  appConfig.elevenlabsApiKey = apiKey;
  saveConfig(appConfig);
  resetTtsCooldowns();
  io.emit("config_updated", getSafePublicConfig());
  const credits = await refreshAndEmitElevenLabsCredits();
  res.json({ ok: true, credits });
});

app.get("/api/avatar-proxy", async (req, res) => {
  const target = String(req.query.url || "").trim();
  if (!/^https?:\/\//i.test(target)) return res.status(400).send("Invalid URL");
  try {
    const r = await fetch(target, { signal: AbortSignal.timeout(4500), headers: { "User-Agent": "Mozilla/5.0" } });
    if (!r.ok) return res.status(502).send("Avatar fetch failed");
    res.setHeader("Content-Type", r.headers.get("content-type") || "image/png");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch (err) {
    res.status(502).send(err.message);
  }
});

app.post("/api/tts", async (req, res) => {
  const { text, emotion = "friendly", role = "judge", judgeIndex = 0, gender = null, speakerSeed = "", lang = "auto" } = req.body || {};
  if (!text || !String(text).trim()) return res.status(400).json({ error: "Text kosong" });
  try {
    const audioBuf = await synthesizeSpeech({
      text: String(text).trim(),
      provider: appConfig.ttsProvider || "elevenlabs",
      voice: appConfig.ttsVoice || "id-ID-GadisNeural",
      emotion,
      role,
      judgeIndex: Number(judgeIndex || 0),
      gender,
      speakerSeed: String(speakerSeed || ""),
      lang,
      config: appConfig
    });
    res.setHeader("Content-Type", audioBuf.mimeType || "audio/mpeg");
    res.setHeader("Content-Length", String(audioBuf.length));
    res.setHeader("X-TTS-Gender", audioBuf.actualGender || "");
    res.setHeader("X-TTS-Provider", audioBuf.usedProvider || "free");
    res.setHeader("X-TTS-Voice", audioBuf.usedVoice || "");
    res.setHeader("Cache-Control", "no-store");
    res.send(audioBuf);
    if (audioBuf.usedProvider === "elevenlabs") {
      refreshAndEmitElevenLabsCredits().catch(() => {});
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/simulate/follow", (req, res) => {
  const { username = "follower_baru", nickname = "Penggemar Receh", avatar = "" } = req.body || {};
  const out = handleNewFollower({ username, nickname, avatar });
  res.json({ ok: true, follow: out });
});

app.post("/api/simulate/comment", (req, res) => {
  const { nickname = "Penonton Test", username = "penonton_test", avatar = "", comment = "", gender = "auto", priority = false, isVip = false, bypassSpamLock = false } = req.body || {};
  if (!String(comment).trim()) return res.status(400).json({ ok: false, error: "Komentar / joke belum diisi" });
  const simCheck = checkIncomingComment(comment);
  if (simCheck.allowed) pushLiveActivity({ kind: "chat", user: username || nickname, text: simCheck.cleanedText || comment });
  const entry = enqueueViewer({
    nickname,
    username: username || nickname.toLowerCase().replace(/[^a-z0-9_]/g, "") || "viewer",
    avatar,
    comment,
    gender: gender === "auto" ? "" : gender,
    platform: "simulator",
    priority: Boolean(priority),
    isVip: Boolean(isVip),
    bypassSpamLock: Boolean(bypassSpamLock)
  });
  if (entry?.blocked) return res.status(400).json({ ok: false, blocked: true, error: entry.reason });
  if (entry?.spamLocked) return res.status(409).json({ ok: false, spamLocked: true, error: entry.reason });
  res.json({ ok: Boolean(entry), entry });
});

app.post("/api/simulate/gift", (req, res) => {
  const { nickname = "Sultan Komedi", username = "sultan_komedi", avatar = "", tier = null, coins = null, giftName = "Gift Simulasi", message = "" } = req.body || {};
  const result = handleGiftEffect({ nickname, username, avatar, tier, coins, giftName, message });
  res.json({ ok: true, result });
});

app.post("/api/stage/manual-score", (req, res) => {
  const { entryId, scores } = req.body || {};
  const id = entryId || stageState.current?.id;
  if (!id || !Array.isArray(scores) || scores.length !== 3) return res.status(400).json({ ok: false, error: "Scores 3 juri tidak valid" });
  commitVerdict(id, scores, false);
  res.json({ ok: true });
});

app.post("/api/stage/skip", (_req, res) => {
  clearRoundWatchdog();
  clearTimeout(manualFallbackTimer);
  clearTimeout(autoNextTimer);
  stageState.current = null;
  stageState.phase = "idle";
  resetJudgingTurnFlags();
  io.emit("stage_skip", {});
  broadcastRoomState();
  broadcastStageSnapshot();
  if (!stageState.paused && stageState.queue.length > 0) {
    setTimeout(() => processNextContestant(), 500);
  }
  res.json({ ok: true });
});

app.post("/api/stage/pause", (req, res) => {
  stageState.paused = Boolean(req.body?.paused);
  broadcastStageSnapshot();
  if (!stageState.paused && !stageState.current && stageState.queue.length > 0) processNextContestant();
  res.json({ ok: true, paused: stageState.paused });
});

app.post("/api/stage/clear-queue", (_req, res) => {
  stageState.queue = [];
  broadcastStageSnapshot(true);
  res.json({ ok: true });
});

app.post("/api/stage/reset", (_req, res) => {
  clearRoundWatchdog();
  clearTimeout(manualFallbackTimer);
  clearTimeout(autoNextTimer);
  stageState.queue = [];
  stageState.current = null;
  stageState.phase = "idle";
  resetJudgingTurnFlags();
  viewerCoinBank.clear();
  stageState.stats = { totalPerformed: 0, goldenCount: 0, garingCount: 0, roastCount: 0 };
  stageState.leaderboard = [];
  stageState.sultanHallOfFame = [];
  clearLiveActivityFeed();
  stageState.chaosRoundsLeft = 0;
  saveStageState();
  io.emit("stage_reset", {});
  broadcastRoomState();
  broadcastStageSnapshot();
  res.json({ ok: true });
});

// Platform Live Connections (single-flight lock prevents double-click overlapping TikTok sockets!)
let tiktokConnectInFlight = null;
let tiktokConnectUser = "";
app.post("/api/tiktok/connect", async (req, res) => {
  const username = String(req.body?.username || appConfig.tiktokUsername || "").replace(/^@+/, "").trim();
  if (!username) return res.status(400).json({ ok: false, error: "Username TikTok kosong" });
  appConfig.tiktokUsername = username;
  saveConfig(appConfig);
  try {
    if (tiktokConnectInFlight && tiktokConnectUser.toLowerCase() === username.toLowerCase()) {
      await tiktokConnectInFlight;
    } else {
      tiktokConnectUser = username;
      tiktokConnectInFlight = tiktokBridge.connect(username, {
        eulerApiKey: appConfig.eulerApiKey,
        sessionId: appConfig.tiktokSessionId,
        ttTargetIdc: appConfig.tiktokTargetIdc,
        autoReconnect: appConfig.autoReconnectTikTok
      }).finally(() => {
        if (tiktokConnectUser.toLowerCase() === username.toLowerCase()) tiktokConnectInFlight = null;
      });
      await tiktokConnectInFlight;
    }
    res.json({ ok: true, status: tiktokBridge.getStatus() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message, status: tiktokBridge.getStatus() });
  }
});
app.post("/api/tiktok/disconnect", async (_req, res) => {
  await tiktokBridge.disconnect();
  clearLiveActivityFeed();
  res.json({ ok: true, status: tiktokBridge.getStatus() });
});

app.post("/api/youtube/connect", async (req, res) => {
  const target = String(req.body?.target || appConfig.youtubeTarget || "").trim();
  if (!target) return res.status(400).json({ ok: false, error: "Target YouTube Live kosong" });
  appConfig.youtubeTarget = target;
  saveConfig(appConfig);
  try { await youtubeBridge.connect(target); res.json({ ok: true, status: youtubeBridge.getStatus() }); }
  catch (err) { res.status(500).json({ ok: false, error: err.message, status: youtubeBridge.getStatus() }); }
});
app.post("/api/youtube/disconnect", async (_req, res) => { await youtubeBridge.disconnect(); res.json({ ok: true, status: youtubeBridge.getStatus() }); });

app.post("/api/sociabuzz/connect", async (req, res) => {
  const alertUrl = String(req.body?.alertUrl || appConfig.sociabuzzAlertUrl || "").trim();
  if (!alertUrl) return res.status(400).json({ ok: false, error: "Link Alert SociaBuzz kosong" });
  appConfig.sociabuzzAlertUrl = alertUrl;
  saveConfig(appConfig);
  try { await sociabuzzBridge.connect(alertUrl); res.json({ ok: true, status: sociabuzzBridge.getStatus() }); }
  catch (err) { res.status(500).json({ ok: false, error: err.message, status: sociabuzzBridge.getStatus() }); }
});
app.post("/api/sociabuzz/disconnect", async (_req, res) => { await sociabuzzBridge.disconnect(); res.json({ ok: true, status: sociabuzzBridge.getStatus() }); });

// ============================================================================
// v7.1 CUSTOM BGM & SFX LIBRARY + PERMANENT TRIM METADATA + REAL-TIME SYNC API
// ============================================================================
app.get("/api/audio/library", (_req, res) => {
  res.json({ ok: true, library: audioLibrary, slots: AUDIO_EVENT_SLOTS });
});

app.post("/api/audio/library/upload", (req, res) => {
  try {
    const {
      name = "",
      category = "sfx",
      fileName = "audio.mp3",
      dataBase64 = "",
      durationSec = 5,
      startSec = 0,
      endSec = null,
      volume = 1.0,
      assignSlot = null,
      pinnedSoundboard = false
    } = req.body || {};

    if (!dataBase64) return res.status(400).json({ ok: false, error: "File audio kosong" });
    const ext = path.extname(fileName).toLowerCase() || ".mp3";
    const safeExt = [".mp3", ".wav", ".ogg", ".m4a", ".webm"].includes(ext) ? ext : ".mp3";
    const cat = category === "bgm" ? "bgm" : "sfx";
    const id = `aud_${Date.now().toString(36)}_${randomCode(3).toLowerCase()}`;
    const outName = `${id}${safeExt}`;
    const rawBuf = Buffer.from(String(dataBase64).replace(/^data:[^;]+;base64,/, ""), "base64");
    if (rawBuf.length < 64) return res.status(400).json({ ok: false, error: "File audio terlalu kecil / tidak valid" });

    fs.writeFileSync(path.join(UPLOAD_AUDIO_DIR, outName), rawBuf);

    const dur = Math.max(0.2, Number(durationSec) || 5);
    const sSec = Math.max(0, Math.min(dur - 0.1, Number(startSec) || 0));
    const eSec = Math.max(sSec + 0.1, Math.min(dur, endSec !== null && endSec !== undefined ? Number(endSec) : dur));
    const cleanName = String(name || path.basename(fileName, ext) || "Audio Kustom").trim().slice(0, 42);

    const item = {
      id,
      name: cleanName,
      category: cat,
      fileName: String(fileName).slice(0, 80),
      url: `/uploads/audio/${outName}`,
      durationSec: Number(dur.toFixed(3)),
      startSec: Number(sSec.toFixed(3)),
      endSec: Number(eSec.toFixed(3)),
      volume: Math.max(0.1, Math.min(1.5, Number(volume) || 1.0)),
      pinnedSoundboard: Boolean(pinnedSoundboard || (cat === "sfx" && !assignSlot)),
      createdAt: Date.now()
    };

    audioLibrary.items.unshift(item);
    if (assignSlot && AUDIO_EVENT_SLOTS.some((s) => s.id === assignSlot)) {
      audioLibrary.assignments[assignSlot] = item.id;
    }
    saveAudioLibrary();
    broadcastAudioLibrary();
    res.json({ ok: true, item, library: audioLibrary });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/audio/library/update", (req, res) => {
  const { id, name, startSec, endSec, durationSec, volume, pinnedSoundboard, category } = req.body || {};
  const item = audioLibrary.items.find((x) => x.id === id);
  if (!item) return res.status(404).json({ ok: false, error: "Audio tidak ditemukan di library" });

  if (name !== undefined && String(name).trim()) item.name = String(name).trim().slice(0, 42);
  if (category === "bgm" || category === "sfx") item.category = category;
  if (durationSec !== undefined && Number(durationSec) > 0.1) item.durationSec = Number(Number(durationSec).toFixed(3));
  const dur = Math.max(0.2, Number(item.durationSec || 5));
  if (startSec !== undefined) item.startSec = Number(Math.max(0, Math.min(dur - 0.1, Number(startSec) || 0)).toFixed(3));
  if (endSec !== undefined) item.endSec = Number(Math.max(item.startSec + 0.1, Math.min(dur, Number(endSec) || dur)).toFixed(3));
  if (volume !== undefined) item.volume = Math.max(0.1, Math.min(1.5, Number(volume) || 1.0));
  if (pinnedSoundboard !== undefined) item.pinnedSoundboard = Boolean(pinnedSoundboard);

  saveAudioLibrary();
  broadcastAudioLibrary();
  res.json({ ok: true, item, library: audioLibrary });
});

app.post("/api/audio/library/assign", (req, res) => {
  const { slotId, itemId = null } = req.body || {};
  if (!slotId || !AUDIO_EVENT_SLOTS.some((s) => s.id === slotId)) {
    return res.status(400).json({ ok: false, error: "Slot audio tidak dikenali" });
  }
  if (itemId && !audioLibrary.items.some((x) => x.id === itemId)) {
    return res.status(404).json({ ok: false, error: "Item library tidak ditemukan" });
  }
  audioLibrary.assignments[slotId] = itemId || null;
  saveAudioLibrary();
  broadcastAudioLibrary();
  res.json({ ok: true, library: audioLibrary });
});

app.post("/api/audio/library/gift-rule", (req, res) => {
  const { giftName = "", itemId = null, remove = false } = req.body || {};
  const cleanName = String(giftName || "").trim().slice(0, 48);
  if (!cleanName) return res.status(400).json({ ok: false, error: "Nama gift kosong" });
  if (!audioLibrary.giftNameMap || typeof audioLibrary.giftNameMap !== "object") {
    audioLibrary.giftNameMap = {};
  }
  const key = cleanName.toLowerCase();
  if (remove || !itemId) {
    delete audioLibrary.giftNameMap[key];
  } else {
    if (!audioLibrary.items.some((x) => x.id === itemId)) {
      return res.status(404).json({ ok: false, error: "Audio tidak ditemukan di library" });
    }
    audioLibrary.giftNameMap[key] = { giftName: cleanName, itemId };
  }
  saveAudioLibrary();
  broadcastAudioLibrary();
  res.json({ ok: true, library: audioLibrary });
});

app.post("/api/audio/library/restore-assignments", (req, res) => {
  const { assignments = {}, giftNameMap = {} } = req.body || {};
  const validItemIds = new Set((audioLibrary.items || []).map((x) => x.id));
  if (assignments && typeof assignments === "object") {
    for (const s of AUDIO_EVENT_SLOTS) {
      const id = assignments[s.id];
      if (id && validItemIds.has(id)) {
        audioLibrary.assignments[s.id] = id;
      }
    }
  }
  if (giftNameMap && typeof giftNameMap === "object") {
    if (!audioLibrary.giftNameMap) audioLibrary.giftNameMap = {};
    for (const [k, rule] of Object.entries(giftNameMap)) {
      if (rule?.itemId && validItemIds.has(rule.itemId)) {
        audioLibrary.giftNameMap[String(k).toLowerCase()] = {
          giftName: String(rule.giftName || k).slice(0, 48),
          itemId: rule.itemId
        };
      }
    }
  }
  saveAudioLibrary();
  broadcastAudioLibrary();
  res.json({ ok: true, library: audioLibrary });
});

app.post("/api/audio/library/delete", (req, res) => {
  const { id } = req.body || {};
  const idx = audioLibrary.items.findIndex((x) => x.id === id);
  if (idx < 0) return res.status(404).json({ ok: false, error: "Audio tidak ditemukan" });
  const [removed] = audioLibrary.items.splice(idx, 1);

  for (const key of Object.keys(audioLibrary.assignments)) {
    if (audioLibrary.assignments[key] === removed.id) audioLibrary.assignments[key] = null;
  }
  if (audioLibrary.giftNameMap) {
    for (const key of Object.keys(audioLibrary.giftNameMap)) {
      if (audioLibrary.giftNameMap[key]?.itemId === removed.id) delete audioLibrary.giftNameMap[key];
    }
  }
  try {
    const fileBase = path.basename(String(removed.url || "").split("?")[0]);
    const abs = path.join(UPLOAD_AUDIO_DIR, fileBase);
    if (fileBase && fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch (_) {}

  saveAudioLibrary();
  broadcastAudioLibrary();
  res.json({ ok: true, library: audioLibrary });
});

app.post("/api/audio/library/reset", (req, res) => {
  const clearItems = Boolean(req.body?.clearItems);
  for (const s of AUDIO_EVENT_SLOTS) audioLibrary.assignments[s.id] = null;
  if (clearItems) {
    for (const it of audioLibrary.items) {
      try {
        const fileBase = path.basename(String(it.url || "").split("?")[0]);
        const abs = path.join(UPLOAD_AUDIO_DIR, fileBase);
        if (fileBase && fs.existsSync(abs)) fs.unlinkSync(abs);
      } catch (_) {}
    }
    audioLibrary.items = [];
  }
  appConfig.customAudio = {};
  saveConfig(appConfig);
  saveAudioLibrary();
  io.emit("config_updated", getSafePublicConfig());
  broadcastAudioLibrary();
  res.json({ ok: true, library: audioLibrary });
});

// Legacy Sound Studio Upload API (kept for backwards compatibility)
app.post("/api/audio/upload", (req, res) => {
  try {
    const { slotId, fileName = "custom.mp3", dataBase64, startSec = 0, endSec = 5, durationSec = 5, volume = 1 } = req.body || {};
    if (!slotId || !/^[a-z0-9_]+$/i.test(slotId)) return res.status(400).json({ ok: false, error: "Slot audio tidak valid" });
    if (!dataBase64) return res.status(400).json({ ok: false, error: "Data audio kosong" });
    const ext = path.extname(fileName).toLowerCase() || ".mp3";
    const safeExt = [".mp3", ".wav", ".ogg", ".m4a", ".webm"].includes(ext) ? ext : ".mp3";
    const outName = `${slotId}${safeExt}`;
    fs.writeFileSync(path.join(UPLOAD_AUDIO_DIR, outName), Buffer.from(String(dataBase64).replace(/^data:[^;]+;base64,/, ""), "base64"));
    const entry = { url: `/uploads/audio/${outName}?t=${Date.now()}`, fileName, startSec: Number(startSec || 0), endSec: Number(endSec || durationSec || 5), durationSec: Number(durationSec || endSec || 5), volume: Number(volume ?? 1), enabled: true };
    appConfig.customAudio = { ...(appConfig.customAudio || {}), [slotId]: entry };
    saveConfig(appConfig);
    io.emit("config_updated", getSafePublicConfig());
    res.json({ ok: true, entry, customAudio: appConfig.customAudio });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/audio/delete", (req, res) => {
  const { slotId } = req.body || {};
  if (slotId && appConfig.customAudio?.[slotId]) {
    delete appConfig.customAudio[slotId];
    saveConfig(appConfig);
    io.emit("config_updated", getSafePublicConfig());
  }
  res.json({ ok: true, customAudio: appConfig.customAudio || {} });
});

app.post("/api/audio/reset", (_req, res) => {
  appConfig.customAudio = {};
  saveConfig(appConfig);
  io.emit("config_updated", getSafePublicConfig());
  res.json({ ok: true });
});

app.get("/api/network-info", (_req, res) => {
  res.json(buildAccessUrls());
});

// Start Server:
// - Cloud Hosting (Render / Railway): standard HTTP on process.env.PORT (HTTPS handled natively by Render!)
// - Local PC: HTTP (:3001 for Desktop & OBS) + Auto Local HTTPS (:3443 with certs/key.pem & certs/cert.pem for Wi-Fi HP Mic + wss://!)
httpServer.listen(PORT, "0.0.0.0", async () => {
  if (!IS_CLOUD) {
    const ssl = await ensureLocalSslCerts();
    if (ssl?.key && ssl?.cert) {
      await new Promise((resolve) => {
        httpsServer = https.createServer({ key: ssl.key, cert: ssl.cert }, app);
        io.attach(httpsServer);
        httpsServer.on("error", (err) => {
          console.warn(`[Local HTTPS] Port ${HTTPS_PORT} tidak tersedia:`, err.message);
          httpsReady = false;
          resolve();
        });
        httpsServer.listen(HTTPS_PORT, "0.0.0.0", () => {
          httpsReady = true;
          broadcastRoomState();
          resolve();
        });
      });
    }
  }
  const urls0 = buildAccessUrls();
  console.log(`\n🎭 PANGGUNG JOKES RECEH 3D v8.2 (${IS_CLOUD ? "Cloud Mode: Render / Railway" : "Local Mode + Auto HTTPS SSL"}) SIAP!`);
  console.log(`   1. Layar Panggung Utama  : ${urls0.stageUrl}`);
  console.log(`   2. Layar OBS 9:16 Bersih : ${urls0.obsUrl}`);
  console.log(`   3. Remote Host (/host)   : ${urls0.hostUrl}`);
  console.log(`   4. Invite Juri (/juri)   : ${urls0.juriUrl}`);
  if (httpsReady) {
    console.log(`   🔒 Auto Local HTTPS SSL  : https://${urls0.lanIp}:${HTTPS_PORT} (certs/key.pem & certs/cert.pem • wss:// aktif!)\n`);
  } else {
    console.log("");
  }
});
