// Multi-Provider Fast, Expressive & Zero-Silence Comedy TTS Engine
// Supports Distinct Voices for Contestants (Male/Female) + 3 Distinct Judges (Receh / Kritis / Kocak)
// Providers: ElevenLabs (v4 turbo / v3 / multilingual v2) | TikTok Viral TTS | Edge Neural | Gemini Native TTS | OpenAI TTS | Google HTTP Backup

import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { detectTextLanguage } from "./langUtils.js";
import { JUDGES_ROSTER, resolveEffectiveAiJudges } from "./comedyPresets.js";

const GEMINI_EMOTION_PROMPTS = {
  friendly: "warm, lively, upbeat, natural comedic Indonesian stand-up show tone",
  laughing: "bursting with amused laughter, joyful comedic Indonesian with a big smile in the voice",
  shocked:  "dramatically surprised, wild-eyed theatrical comedic Indonesian reaction",
  angry:    "deadpan, stern, playfully sharp comedy judge Indonesian (witty, never genuinely mean)",
  thinking: "curious, skeptical, slightly deadpan Indonesian stand-up comedy timing",
  setup:    "animated stand-up comedian delivering a setup with playful anticipation in Indonesian",
  punchline:"energetic comedic punchline delivery with crisp timing and cheerfulness in Indonesian"
};

const OPENAI_EMOTION_INSTRUCTIONS = {
  friendly: "Speak in natural, warm, lively Indonesian like a stand-up comedy show host.",
  laughing: "Speak in cheerful, amused, laughing Indonesian comedy judge tone.",
  shocked:  "Speak in wildly surprised, dramatic, theatrical comedic Indonesian.",
  angry:    "Speak in sharp, deadpan, playfully strict Indonesian comedy judge tone.",
  thinking: "Speak in curious, skeptical, comedic timing Indonesian.",
  setup:    "Speak like a stand-up comedian building up a funny Indonesian riddle.",
  punchline:"Deliver this Indonesian joke punchline with upbeat comedic flair!"
};

export const AVAILABLE_VOICES = [
  { id: "cgSgspJ2msm6clMCkdW9", label: "ElevenLabs: Expressive Studio (Rekomendasi)", provider: "elevenlabs" },
  { id: "id_001", label: "TikTok Viral: Wanita Ceria Ekspresif (Gratis Unlimited)", provider: "tiktok_tts" },
  { id: "id-ID-GadisNeural", label: "Edge Neural: Gadis (Wanita Indonesia — Gratis)", provider: "edge" },
  { id: "id-ID-ArdiNeural", label: "Edge Neural: Ardi (Pria Indonesia — Gratis)", provider: "edge" },
  { id: "Aoede", label: "Gemini Natural: Aoede (Wanita)", provider: "gemini_tts" },
  { id: "Charon", label: "Gemini Natural: Charon (Pria)", provider: "gemini_tts" },
  { id: "coral", label: "OpenAI: Coral (Ekspresif)", provider: "openai_tts" }
];

// Whitelist of official ElevenLabs v3/v4 audio emotion tags (EVERY other bracketed tag is strictly stripped!)
const ELEVENLABS_ALLOWED_AUDIO_TAGS = new Set([
  "laughs",
  "laughs hysterically",
  "giggles",
  "chuckles",
  "sighs",
  "gasps",
  "whispers",
  "snorts",
  "coughs",
  "clears throat"
]);

// TTS Tag Translator & Sanitizer (Guaranteed ZERO raw [...] tags spoken on ANY engine!)
// - engineType: "elevenlabs_v3" | "elevenlabs_v4" | "elevenlabs_v2" | "edge" | "free" | "webspeech" | "openai" | "gemini"
export function prepareTextForTTS(rawText = "", engineType = "free", { lang = "id" } = {}) {
  let s = String(rawText || "").replace(/[<>"]/g, "");
  const isElevenNextGen = /eleven(?:labs)?[_\s-]?v[34]/i.test(String(engineType || ""));

  if (isElevenNextGen) {
    // 1) Translate Indonesian expression tags -> official ElevenLabs emotion tags
    s = s
      .replace(/\[\s*(?:ketawa\s+brutal|ngakak\s+brutal|ketawa\s+histeris|laughs?\s+hysterically)[^\]]*\]/gi, "[laughs hysterically]")
      .replace(/\[\s*(?:ngakak|ketawa(?:\s+lepas)?|tawa[^\]]*|laughs?)\s*\]/gi, "[laughs]")
      .replace(/\[\s*(?:cekikikan[^\]]*|giggles?|nyengir[^\]]*)\s*\]/gi, "[giggles]")
      .replace(/\[\s*(?:hela\s+napas[^\]]*|menghela\s+napas[^\]]*|desah[^\]]*|sighs?)\s*\]/gi, "[sighs]")
      .replace(/\[\s*(?:kaget[^\]]*|terkejut[^\]]*|gasps?)\s*\]/gi, "[gasps]")
      .replace(/\[\s*(?:berbisik[^\]]*|bisik[^\]]*|whispers?)\s*\]/gi, "[whispers]");

    // 2) Strip ALL non-whitelisted [...] brackets (e.g. [nada gaul], [nada datar sarkas], [tepuk meja])
    s = s.replace(/\[([^\]]*)\]/g, (_m, inner) => {
      const key = String(inner || "").trim().toLowerCase();
      return ELEVENLABS_ALLOWED_AUDIO_TAGS.has(key) ? `[${key}]` : "";
    });
  } else {
    // Free / Edge TTS / Web Speech / ElevenLabs v2 / Flash: Strip 100% of ALL [...] brackets!
    s = s.replace(/\[.*?\]/g, "");
  }

  s = s.replace(/\s+/g, " ").trim();
  return lang === "en" ? polishEnglishTextForSpeech(s) : polishIndonesianTextForSpeech(s);
}

// Backward-compatible wrapper used internally
export function prepareSpeechText(rawText = "", { lang = "id", allowElevenAudioTags = false } = {}) {
  return prepareTextForTTS(rawText, allowElevenAudioTags ? "elevenlabs_v4" : "free", { lang });
}

function polishIndonesianTextForSpeech(text = "") {
  return String(text)
    .replace(/[<>"]/g, "")
    .replace(/\b(?:w+k+w*k+|k+w+k+w*)\b/gi, "hahaha")
    .replace(/\bhe+he+(?:he+)*\b/gi, "hihihi")
    .replace(/\bawkward\b/gi, "canggung")
    .replace(/\bvvip\b/gi, "Vi Vi Ai Pi")
    .replace(/\bvip\b/gi, "Vi Ai Pi")
    .replace(/\bktp\b/gi, "Ka Te Pe")
    .replace(/\bwfh\b/gi, "We Ef Ha")
    .replace(/\bnpc\b/gi, "En Pi Si")
    .replace(/\botw\b/gi, "O Te We")
    .replace(/\bAI\b/g, "E Ai")
    .replace(/\bLED\b/g, "El I Di")
    .replace(/\s+/g, " ")
    .trim();
}

function polishEnglishTextForSpeech(text = "") {
  return String(text).replace(/[<>"]/g, "").replace(/\s+/g, " ").trim();
}

function hashSeed(str = "") {
  let h = 2166136261;
  const s = String(str || "default");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

// Rich Non-Generic Multi-Voice Contestant Personas (Strictly Gender-Locked!)
// Every TikTok viewer gets a distinct personality & voice timbre instead of the same generic TTS voice!
const ELEVENLABS_FEMALE_CONTESTANTS = [
  { id: "cgSgspJ2msm6clMCkdW9", label: "Jessica-Ceria",   speed: 1.03, styleBoost: 0.10 },
  { id: "EXAVITQu4vr4xnSDxMaL", label: "Sarah-Hangat",    speed: 0.98, styleBoost: 0.04 },
  { id: "FGY2WhTYpPnrIDTdsKH5", label: "Laura-Kocak",     speed: 1.06, styleBoost: 0.16 },
  { id: "Xb7hH8MSUJpSbSDYk0k2", label: "Alice-Witty",     speed: 1.00, styleBoost: 0.08 },
  { id: "pFZP5JQG7iQjIQuC4Bku", label: "Lily-Enerjik",    speed: 1.05, styleBoost: 0.14 },
  { id: "jBpfuIE2acCO8z3wKNLl", label: "Gigi-Playful",    speed: 1.08, styleBoost: 0.18 }
];
const ELEVENLABS_MALE_CONTESTANTS = [
  { id: "TX3LPaxmHKxFdv7VOQHJ", label: "Liam-Santai",     speed: 1.03, styleBoost: 0.10 },
  { id: "IKne3meq5aSn9XLyUdCD", label: "Charlie-Tongkr",  speed: 1.06, styleBoost: 0.15 },
  { id: "iP95p4xoKVk53GoZ742B", label: "Chris-Natural",   speed: 1.00, styleBoost: 0.08 },
  { id: "nPczCjzI2devNBz1zQrb", label: "Brian-Story",     speed: 0.96, styleBoost: 0.06 },
  { id: "cjVigY5qzO86Huf0OWal", label: "Eric-Ngegas",     speed: 1.07, styleBoost: 0.16 },
  { id: "pNInz6obpgDQGcFmaJgB", label: "Adam-Deadpan",    speed: 0.95, styleBoost: 0.04 }
];

const EDGE_FEMALE_PERSONAS_ID = [
  { voice: "id-ID-GadisNeural",  rate: "+7%",  pitch: "+8Hz",  label: "Gadis-GenZ" },
  { voice: "id-ID-GadisNeural",  rate: "-3%",  pitch: "-10Hz", label: "Gadis-Santai" },
  { voice: "id-ID-GadisNeural",  rate: "+12%", pitch: "+15Hz", label: "Gadis-Imut" },
  { voice: "ms-MY-YasminNeural", rate: "+5%",  pitch: "+6Hz",  label: "Yasmin-Unik" },
  { voice: "id-ID-GadisNeural",  rate: "+1%",  pitch: "-4Hz",  label: "Gadis-Witty" },
  { voice: "tiktok:id_001",      rate: "+0%",  pitch: "+0Hz",  label: "TikTok-Ceria" }
];
const EDGE_MALE_PERSONAS_ID = [
  { voice: "id-ID-ArdiNeural",   rate: "+7%",  pitch: "+9Hz",  label: "Ardi-Tongkrongan" },
  { voice: "id-ID-ArdiNeural",   rate: "-6%",  pitch: "-14Hz", label: "Ardi-Bapak2" },
  { voice: "id-ID-ArdiNeural",   rate: "+12%", pitch: "+15Hz", label: "Ardi-Heboh" },
  { voice: "ms-MY-OsmanNeural",  rate: "+4%",  pitch: "-6Hz",  label: "Osman-Unik" },
  { voice: "id-ID-ArdiNeural",   rate: "-2%",  pitch: "-8Hz",  label: "Ardi-Deadpan" },
  { voice: "id-ID-ArdiNeural",   rate: "+3%",  pitch: "+2Hz",  label: "Ardi-Santai" }
];

const GEMINI_FEMALE_VOICES = ["Aoede", "Kore", "Leda", "Zephyr"];
const GEMINI_MALE_VOICES = ["Charon", "Fenrir", "Orus", "Puck"];
const OPENAI_FEMALE_VOICES = ["coral", "nova", "shimmer", "sage"];
const OPENAI_MALE_VOICES = ["onyx", "echo", "ash", "ballad"];

function tagAudioMime(buf, mimeType = "audio/mpeg", actualGender = "", usedVoice = "") {
  buf.mimeType = mimeType;
  if (actualGender) buf.actualGender = actualGender;
  if (usedVoice) buf.usedVoice = usedVoice;
  return buf;
}

function pcm16ToWavBuffer(pcmBuf, sampleRate = 24000, actualGender = "") {
  const header = Buffer.alloc(44);
  const dataLen = pcmBuf.length;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataLen, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataLen, 40);
  return tagAudioMime(Buffer.concat([header, pcmBuf]), "audio/wav", actualGender);
}

let geminiTtsCooldownUntil = 0;
let elevenLabsExhaustedUntil = 0;
let openAiTtsExhaustedUntil = 0;
let tiktokTtsCooldownUntil = 0;

// CRITICAL FIX: Serialize ALL ElevenLabs requests (max 1 concurrent) to prevent HTTP 429 concurrent_limit_exceeded!
let elevenLabsQueueTail = Promise.resolve();
function runElevenLabsSerialized(fn) {
  const next = elevenLabsQueueTail.then(fn, fn);
  elevenLabsQueueTail = next.catch(() => {});
  return next;
}

// In-memory LRU TTS cache + in-flight deduplication (0 duplicate ElevenLabs credit spend when /juri plays synced TTS!)
const ttsBufferCache = new Map();
const inFlightTts = new Map();
function getCachedTts(key) {
  if (!ttsBufferCache.has(key)) return null;
  const val = ttsBufferCache.get(key);
  ttsBufferCache.delete(key);
  ttsBufferCache.set(key, val);
  return val;
}
function setCachedTts(key, buf) {
  ttsBufferCache.set(key, buf);
  if (ttsBufferCache.size > 32) {
    const oldest = ttsBufferCache.keys().next().value;
    ttsBufferCache.delete(oldest);
  }
}

export function resetTtsCooldowns() {
  elevenLabsExhaustedUntil = 0;
  geminiTtsCooldownUntil = 0;
  openAiTtsExhaustedUntil = 0;
  tiktokTtsCooldownUntil = 0;
}

function splitTextChunks(text, maxLen = 220) {
  if (text.length <= maxLen) return [text];
  const parts = [];
  let rem = text;
  while (rem.length > maxLen) {
    let cut = rem.lastIndexOf(". ", maxLen);
    if (cut < 60) cut = rem.lastIndexOf("? ", maxLen);
    if (cut < 60) cut = rem.lastIndexOf(", ", maxLen);
    if (cut < 60) cut = rem.lastIndexOf(" ", maxLen);
    if (cut < 40) cut = maxLen;
    parts.push(rem.slice(0, cut + 1).trim());
    rem = rem.slice(cut + 1).trim();
  }
  if (rem) parts.push(rem);
  return parts;
}

async function synthesizeTikTokTTS({ text, voice = "id_001" }) {
  if (Date.now() < tiktokTtsCooldownUntil) throw new Error("TikTok TTS in cooldown");
  const chunks = splitTextChunks(text, 220);
  const buffers = [];
  try {
    for (const part of chunks) {
      const res = await fetch("https://tiktok-tts.weilnet.workers.dev/api/generation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(3200),
        body: JSON.stringify({ text: part, voice: voice || "id_001" })
      });
      if (!res.ok) throw new Error(`TikTok TTS HTTP ${res.status}`);
      const j = await res.json();
      if (!j?.success || !j?.data) throw new Error(`TikTok TTS error: ${j?.error || "empty"}`);
      buffers.push(Buffer.from(j.data, "base64"));
    }
  } catch (err) {
    tiktokTtsCooldownUntil = Date.now() + 5 * 60 * 1000;
    throw err;
  }
  const combined = Buffer.concat(buffers);
  if (combined.length < 200) throw new Error("TikTok TTS empty audio");
  return tagAudioMime(combined, "audio/mpeg", "female");
}

async function synthesizeGeminiTTS({ text, apiKey, voiceName, isMale = false, emotion = "friendly", lang = "id" }) {
  if (!apiKey) throw new Error("Gemini API key belum diisi");
  const FEMALE_GEMINI = ["Aoede", "Kore", "Leda", "Zephyr"];
  const MALE_GEMINI = ["Charon", "Fenrir", "Orus", "Puck"];
  let chosen = String(voiceName || "").trim();
  if (isMale && !MALE_GEMINI.includes(chosen)) chosen = "Charon";
  if (!isMale && !FEMALE_GEMINI.includes(chosen)) chosen = "Aoede";

  const style = GEMINI_EMOTION_PROMPTS[emotion] || GEMINI_EMOTION_PROMPTS.friendly;
  const prompt = lang === "en"
    ? `Read aloud in a lively comedic English tone (${emotion}), speaking ONLY this exact sentence: ${text}`
    : `Read aloud in ${style}, speaking ONLY this exact Indonesian sentence: ${text}`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(5500),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: chosen } } }
      }
    })
  });

  if (!res.ok) {
    if (res.status === 429 || res.status === 403) geminiTtsCooldownUntil = Date.now() + 15 * 60 * 1000;
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini TTS HTTP ${res.status}: ${errText.slice(0, 100)}`);
  }

  const data = await res.json();
  const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) throw new Error("Gemini TTS empty payload");
  const pcmBuf = Buffer.from(inline.data, "base64");
  const rateMatch = String(inline.mimeType || "").match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  return pcm16ToWavBuffer(pcmBuf, sampleRate, isMale ? "male" : "female");
}

const ELEVENLABS_V2_SETTINGS = {
  friendly:  { stability: 0.48, similarity_boost: 0.78, style: 0.45, speed: 1.0,  use_speaker_boost: true },
  thinking:  { stability: 0.58, similarity_boost: 0.80, style: 0.38, speed: 0.96, use_speaker_boost: true },
  angry:     { stability: 0.36, similarity_boost: 0.78, style: 0.68, speed: 1.04, use_speaker_boost: true },
  shocked:   { stability: 0.24, similarity_boost: 0.76, style: 0.80, speed: 1.07, use_speaker_boost: true },
  laughing:  { stability: 0.22, similarity_boost: 0.76, style: 0.84, speed: 1.04, use_speaker_boost: true },
  setup:     { stability: 0.44, similarity_boost: 0.78, style: 0.52, speed: 0.99, use_speaker_boost: true },
  punchline: { stability: 0.28, similarity_boost: 0.78, style: 0.76, speed: 1.05, use_speaker_boost: true }
};

const ELEVENLABS_V3_TAGS = {
  friendly: "",
  thinking: "",
  angry: "[sighs] ",
  shocked: "[gasps] ",
  laughing: "[laughs] ",
  setup: "",
  punchline: "[chuckles] "
};

async function synthesizeElevenLabs({ text, apiKey, voiceId, modelId = "eleven_v4_turbo", emotion = "friendly", actualGender = "", voiceLabel = "", speedOverride = null, styleBoost = 0 }) {
  if (!apiKey) throw new Error("ElevenLabs API key belum diisi");
  return runElevenLabsSerialized(async () => {
    const vid = (voiceId || "cgSgspJ2msm6clMCkdW9").trim();
    const chosenModel = modelId || "eleven_v4_turbo";
    const isNextGen = /^eleven_v[34]/i.test(chosenModel);

    let expressiveText = text;
    let voiceSettings;

    if (isNextGen) {
      const tag = ELEVENLABS_V3_TAGS[emotion] || "";
      if (tag && !expressiveText.startsWith("[")) expressiveText = `${tag}${expressiveText}`;
      const creativeMood = ["angry", "shocked", "laughing", "punchline"].includes(emotion);
      voiceSettings = { stability: creativeMood ? 0.0 : 0.5, similarity_boost: 0.78 };
    } else {
      // ElevenLabs v2 / Flash MUST strip 100% of [...] tags so they are never read literally!
      expressiveText = expressiveText.replace(/\[.*?\]/g, "").replace(/\s+/g, " ").trim();
      const base = ELEVENLABS_V2_SETTINGS[emotion] || ELEVENLABS_V2_SETTINGS.friendly;
      voiceSettings = {
        ...base,
        speed: speedOverride ? Math.max(0.85, Math.min(1.15, speedOverride)) : base.speed,
        style: Math.max(0.1, Math.min(0.95, (base.style || 0.45) + styleBoost))
      };
    }

    // Download FULL MP3 payload cleanly (14s timeout so long sentences never truncate!)
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(vid)}?output_format=mp3_44100_128`, {
      method: "POST",
      signal: AbortSignal.timeout(14000),
      headers: {
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
        "xi-api-key": apiKey
      },
      body: JSON.stringify({ text: expressiveText, model_id: chosenModel, voice_settings: voiceSettings })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`ElevenLabs HTTP ${res.status}: ${errText.slice(0, 140)}`);
    }
    const fullBuf = Buffer.from(await res.arrayBuffer());
    if (fullBuf.length < 400) throw new Error("ElevenLabs returned empty audio buffer");
    const tagged = tagAudioMime(fullBuf, "audio/mpeg", actualGender || "female", voiceLabel || vid);
    tagged.usedProvider = "elevenlabs";
    return tagged;
  });
}

async function synthesizeOpenAI({ text, apiKey, baseUrl, voice, emotion }) {
  if (!apiKey) throw new Error("OpenAI API key belum diisi");
  const root = (baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const selectedVoice = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer"].includes(voice)
    ? voice
    : "coral";
  const voiceGender = ["onyx", "echo", "ash"].includes(selectedVoice) ? "male" : "female";

  const res = await fetch(`${root}/audio/speech`, {
    method: "POST",
    signal: AbortSignal.timeout(5500),
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice: selectedVoice,
      input: text,
      instructions: OPENAI_EMOTION_INSTRUCTIONS[emotion] || OPENAI_EMOTION_INSTRUCTIONS.friendly,
      response_format: "mp3"
    })
  });

  if (!res.ok) {
    if (res.status === 429 || res.status === 401 || res.status === 402) openAiTtsExhaustedUntil = Date.now() + 15 * 60 * 1000;
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenAI TTS HTTP ${res.status}: ${errText.slice(0, 120)}`);
  }
  return tagAudioMime(Buffer.from(await res.arrayBuffer()), "audio/mpeg", voiceGender);
}

async function runEdgeOnce({ text, edgeVoice, rate = "+0%", pitch = "+0Hz", timeoutMs = 4800 }) {
  const tts = new MsEdgeTTS();
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => { try { tts.close(); } catch (_) {} };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Edge TTS timeout"));
    }, timeoutMs);

    (async () => {
      try {
        await tts.setMetadata(edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        if (settled) return;
        const opts = (rate !== "+0%" || pitch !== "+0Hz") ? { rate, pitch } : undefined;
        const { audioStream } = opts ? tts.toStream(text, opts) : tts.toStream(text);
        const chunks = [];
        audioStream.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        audioStream.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          cleanup();
          const buf = Buffer.concat(chunks);
          if (buf.length < 100) reject(new Error("Edge TTS empty"));
          else resolve(tagAudioMime(buf, "audio/mpeg"));
        });
        audioStream.on("error", (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          cleanup();
          reject(err);
        });
      } catch (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        reject(err);
      }
    })();
  });
}

async function synthesizeEdge({ text, voice = "id-ID-GadisNeural", gender = null, lang = "id", rate = "+0%", pitch = "+0Hz", voiceLabel = "" }) {
  const isMale = gender ? gender === "male" : /ardi|osman|guy|andrew|male/i.test(String(voice || ""));
  const preferredVoice = (voice && !voice.startsWith("tiktok:")) ? voice : null;
  const fallbackChain = lang === "en"
    ? (isMale ? ["en-US-GuyNeural", "en-US-AndrewNeural"] : ["en-US-JennyNeural", "en-US-AriaNeural"])
    : (isMale ? ["id-ID-ArdiNeural", "ms-MY-OsmanNeural"] : ["id-ID-GadisNeural", "ms-MY-YasminNeural"]);
  const chain = preferredVoice
    ? [preferredVoice, ...fallbackChain.filter((v) => v !== preferredVoice)]
    : fallbackChain;
  const primary = chain[0];
  let lastErr = null;
  for (const v of chain) {
    try {
      const buf = await runEdgeOnce({ text, edgeVoice: v, rate, pitch, timeoutMs: v === primary ? 5200 : 4000 });
      const tagged = tagAudioMime(buf, "audio/mpeg", isMale ? "male" : "female", voiceLabel || `${v}(${rate},${pitch})`);
      tagged.usedProvider = "edge";
      return tagged;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Edge TTS failed");
}

async function synthesizeGoogleHttpBackup(text, lang = "id") {
  const chunks = splitTextChunks(text, 185);
  const tl = lang === "en" ? "en" : "id";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const buffers = [];
      for (const part of chunks) {
        const url = `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=${tl}&q=${encodeURIComponent(part)}`;
        const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5500) });
        if (!res.ok) throw new Error(`Google HTTP TTS ${res.status}`);
        buffers.push(Buffer.from(await res.arrayBuffer()));
      }
      const buf = Buffer.concat(buffers);
      if (buf.length >= 200) return tagAudioMime(buf, "audio/mpeg", "female");
    } catch (_) {}
  }
  throw new Error("Google HTTP TTS failed");
}

export async function getElevenLabsCredits(apiKey) {
  if (!apiKey) return { configured: false, ok: false, error: "API Key belum diatur" };
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": apiKey },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) {
      const errLabel = (res.status === 401 || res.status === 403)
        ? "API Key Invalid / Habis"
        : `HTTP ${res.status}`;
      return { configured: true, ok: false, status: res.status, error: errLabel };
    }
    const d = await res.json();
    const count = Number(d.character_count || 0);
    const limit = Number(d.character_limit || 0);
    const remaining = Math.max(0, limit - count);
    return {
      configured: true,
      ok: true,
      tier: d.tier || "free",
      characterCount: count,
      characterLimit: limit,
      limit,
      remaining
    };
  } catch (err) {
    return { configured: true, ok: false, error: err.message };
  }
}

function resolveJudgeVoiceId(judgeIndex, config = {}, resolvedGender = null) {
  const idx = Number(judgeIndex);
  if (idx === 0 && config.elevenlabsVoiceJuri1) return config.elevenlabsVoiceJuri1.trim();
  if (idx === 1 && config.elevenlabsVoiceJuri2) return config.elevenlabsVoiceJuri2.trim();
  if (idx === 2 && config.elevenlabsVoiceJuri3) return config.elevenlabsVoiceJuri3.trim();
  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const judge = roster[idx] || JUDGES_ROSTER[idx];
  const effGender = resolvedGender || judge?.gender || "male";
  if (effGender === "female") {
    const fPool = [config.elevenlabsVoiceId || "cgSgspJ2msm6clMCkdW9", "EXAVITQu4vr4xnSDxMaL", "FGY2WhTYpPnrIDTdsKH5"];
    return String(fPool[idx % fPool.length]).trim();
  }
  const mPool = ["pNInz6obpgDQGcFmaJgB", "TX3LPaxmHKxFdv7VOQHJ", "IKne3meq5aSn9XLyUdCD"];
  return mPool[idx % mPool.length];
}

export async function synthesizeSpeech({
  text,
  provider = "elevenlabs",
  voice = "id-ID-GadisNeural",
  emotion = "friendly",
  role = "judge", // "contestant" | "judge"
  judgeIndex = 0,
  gender = null,
  speakerSeed = "",
  lang = "auto",
  config = {}
}) {
  const effectiveLang = (lang === "en" || lang === "id")
    ? lang
    : (config.languageMode === "en" ? "en" : (config.languageMode === "id" ? "id" : detectTextLanguage(text, "id")));
  const cleanText = prepareTextForTTS(text, "free", { lang: effectiveLang });
  const elevenModel = config.elevenlabsModel || "eleven_v4_turbo";
  const elevenEngineType = /eleven_v[34]/i.test(elevenModel) ? elevenModel : "elevenlabs_v2";
  const elevenText = prepareTextForTTS(text, elevenEngineType, { lang: effectiveLang });
  if (!cleanText) throw new Error("Empty text for TTS");

  const effectiveRoster = resolveEffectiveAiJudges(config?.customAiJudges);
  const judgeSpec = role === "judge" ? (effectiveRoster[Number(judgeIndex)] || effectiveRoster[0]) : null;
  const judgeArchetype = judgeSpec?.archetype || (judgeIndex === 0 ? "receh" : judgeIndex === 1 ? "jutek" : "gaul");
  const resolvedGender = gender || judgeSpec?.gender || "male";
  const isMale = resolvedGender === "male";

  // Persona-matched prosody for free Edge Neural judge voices (so 3 judges NEVER sound monotone!)
  const personaProsody = {
    receh:  { rate: "+7%",  pitch: "+9Hz" },
    gaul:   { rate: "+10%", pitch: "+6Hz" },
    jutek:  { rate: "-5%",  pitch: "-7Hz" },
    absurd: { rate: "-2%",  pitch: "-3Hz" }
  }[judgeArchetype] || { rate: "+4%", pitch: "+4Hz" };

  // Deterministic per-contestant persona hash so each TikTok account gets a unique, non-generic voice strictly matching their gender!
  const seedHash = hashSeed(speakerSeed || cleanText);
  const elPool = isMale ? ELEVENLABS_MALE_CONTESTANTS : ELEVENLABS_FEMALE_CONTESTANTS;
  const elPersona = elPool[seedHash % elPool.length];
  const edgePool = isMale ? EDGE_MALE_PERSONAS_ID : EDGE_FEMALE_PERSONAS_ID;
  const edgePersona = role === "contestant" && effectiveLang !== "en"
    ? edgePool[seedHash % edgePool.length]
    : {
        voice: isMale
          ? (effectiveLang === "en" ? "en-US-GuyNeural" : "id-ID-ArdiNeural")
          : (effectiveLang === "en" ? "en-US-JennyNeural" : "id-ID-GadisNeural"),
        rate: role === "judge" ? personaProsody.rate : "+0%",
        pitch: role === "judge" ? personaProsody.pitch : "+0Hz",
        label: role === "judge" ? `Judge-${judgeArchetype}` : "Default"
      };
  const tiktokFemaleVoice = effectiveLang === "en" ? "en_us_001" : "id_001";

  // Dual Independent TTS Routing: Separate setting for Contestant/Comment vs AI Judge!
  const roleProvider = role === "contestant"
    ? (config.contestantTtsProvider || provider || "elevenlabs")
    : (config.judgeTtsProvider || provider || "elevenlabs");
  const effectiveProvider = roleProvider === "free" ? "edge" : roleProvider;

  const personaTag = role === "contestant" ? `${seedHash % 6}` : `j${judgeIndex}`;
  const cacheKey = `${effectiveProvider}|${role}|${personaTag}|${resolvedGender}|${emotion}|${effectiveLang}|${cleanText}`;
  const cached = getCachedTts(cacheKey);
  if (cached) return cached;
  if (inFlightTts.has(cacheKey)) return await inFlightTts.get(cacheKey);

  const synthPromise = (async () => {
  // 1) ElevenLabs Primary (serialized 1-by-1 — 6 distinct male & 6 distinct female contestant voices!)
  if ((effectiveProvider === "elevenlabs" || effectiveProvider === "hybrid") && config.elevenlabsApiKey && Date.now() >= elevenLabsExhaustedUntil) {
    try {
      const vid = role === "judge" ? resolveJudgeVoiceId(judgeIndex, config, resolvedGender) : elPersona.id;
      const out = await synthesizeElevenLabs({
        text: elevenText,
        apiKey: config.elevenlabsApiKey,
        voiceId: vid,
        modelId: elevenModel,
        emotion,
        actualGender: isMale ? "male" : "female",
        voiceLabel: role === "judge" ? `Eleven-Judge${judgeIndex}` : `Eleven-${elPersona.label}`,
        speedOverride: role === "contestant" ? elPersona.speed : null,
        styleBoost: role === "contestant" ? elPersona.styleBoost : 0
      });
      setCachedTts(cacheKey, out);
      return out;
    } catch (err) {
      if (/401|402|quota_exceeded|invalid_request/i.test(err.message || "")) {
        elevenLabsExhaustedUntil = Date.now() + 15 * 60 * 1000;
      }
      console.warn("[TTS ElevenLabs fallback]", err.message);
    }
  }

  // 2) OpenAI TTS (4 distinct male & 4 distinct female voices!)
  if (effectiveProvider === "openai_tts" && config.openaiApiKey && Date.now() >= openAiTtsExhaustedUntil) {
    try {
      const oPool = isMale ? OPENAI_MALE_VOICES : OPENAI_FEMALE_VOICES;
      const openaiVoice = judgeSpec?.openaiVoiceDefault || oPool[seedHash % oPool.length];
      const out = await synthesizeOpenAI({
        text: cleanText,
        apiKey: config.openaiApiKey,
        baseUrl: config.openaiBaseUrl,
        voice: openaiVoice,
        emotion
      });
      out.usedVoice = `OpenAI-${openaiVoice}`;
      out.usedProvider = "openai_tts";
      setCachedTts(cacheKey, out);
      return out;
    } catch (err) {
      console.warn("[TTS OpenAI fallback]", err.message);
    }
  }

  // 3) Gemini Native TTS (4 distinct male & 4 distinct female voices!)
  if (effectiveProvider === "gemini_tts" && config.geminiApiKey && Date.now() >= geminiTtsCooldownUntil) {
    try {
      const gPool = isMale ? GEMINI_MALE_VOICES : GEMINI_FEMALE_VOICES;
      const gVoice = role === "judge"
        ? (isMale ? (judgeIndex === 2 ? "Puck" : "Charon") : "Aoede")
        : gPool[seedHash % gPool.length];
      const out = await synthesizeGeminiTTS({
        text: cleanText,
        apiKey: config.geminiApiKey,
        voiceName: gVoice,
        isMale,
        emotion,
        lang: effectiveLang
      });
      out.usedVoice = `Gemini-${gVoice}`;
      out.usedProvider = "gemini_tts";
      setCachedTts(cacheKey, out);
      return out;
    } catch (err) {
      console.warn("[TTS Gemini fallback]", err.message);
    }
  }

  // 4) TikTok Viral Voice (ONLY for female contestants when selected in persona pool or tiktok_tts mode!)
  if ((effectiveProvider === "tiktok_tts" || edgePersona.voice === "tiktok:id_001") && !isMale && effectiveLang !== "en" && Date.now() >= tiktokTtsCooldownUntil) {
    try {
      const out = await synthesizeTikTokTTS({ text: cleanText, voice: tiktokFemaleVoice });
      out.usedVoice = "TikTok-Ceria";
      out.usedProvider = "tiktok_tts";
      setCachedTts(cacheKey, out);
      return out;
    } catch (err) {
      console.warn("[TTS TikTok fallback -> Edge]", err.message);
    }
  }

  // 5) Free Unlimited Edge Neural (Strictly Gender-Locked + 6 Varied Pitch/Rate/Timbre Personas per Gender!)
  try {
    const out = await synthesizeEdge({
      text: cleanText,
      voice: edgePersona.voice,
      gender: resolvedGender,
      lang: effectiveLang,
      rate: edgePersona.rate,
      pitch: edgePersona.pitch,
      voiceLabel: `Edge-${edgePersona.label}`
    });
    setCachedTts(cacheKey, out);
    return out;
  } catch (err) {
    console.warn("[TTS Edge fallback]", err.message);
  }

  // 6) Secondary Cloud Fallbacks so Mode Gratis NEVER goes silent!
  if (!isMale && effectiveLang !== "en" && Date.now() >= tiktokTtsCooldownUntil) {
    try {
      const out = await synthesizeTikTokTTS({ text: cleanText, voice: tiktokFemaleVoice });
      out.usedVoice = "TikTok-Backup";
      out.usedProvider = "tiktok_tts";
      setCachedTts(cacheKey, out);
      return out;
    } catch (_) {}
  }
  const backup = await synthesizeGoogleHttpBackup(cleanText, effectiveLang);
  backup.usedVoice = "Google-Backup";
  backup.usedProvider = "google";
  setCachedTts(cacheKey, backup);
  return backup;
  })();

  inFlightTts.set(cacheKey, synthPromise);
  try {
    return await synthPromise;
  } finally {
    inFlightTts.delete(cacheKey);
  }
}
