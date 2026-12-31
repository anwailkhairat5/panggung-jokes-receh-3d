// 3-Judge Stand-Up Comedy AI Brain (Panggung Jokes Receh 3D — v8.22 Expressive 4-Persona + Anti-Cliché + Context-Anchored)
// Multi-Provider Auto-Fallback: Gemini <-> Groq <-> OpenAI <-> Keyword-Anchored 4-Persona Offline Engine

import { detectGender, cleanDisplayFirstName } from "./genderUtils.js";
import { sanitizeAiResult } from "./safetyFilter.js";
import { resolveCommentLanguage } from "./langUtils.js";
import {
  JUDGES_ROSTER,
  JUDGE_SHOW_PRESETS,
  VERDICT_META,
  splitJokeSetupPunchline,
  classifyIncomingJokeHeuristic,
  resolveEffectiveAiJudges,
  normalizeJudgePersonaKey
} from "./comedyPresets.js";

let geminiCooldownUntil = 0;
let groqCooldownUntil = 0;
let openaiCooldownUntil = 0;
let offlineRotator = 0;

// 1) HARDCODED CLICHÉ BLACKLIST — Strictly banned in both LLM prompts & offline fallback!
export const CLICHE_BLACKLIST = [
  "sambil ngopi",
  "lupa daratan",
  "ngakak guling-guling",
  "ngakak guling guling",
  "definisi receh",
  "gokil abis",
  "pecah banget",
  "bikin sakit perut",
  "bapak-bapak banget",
  "bapak bapak banget",
  "perut saya kram"
];

// 2) ROLLING ANTI-REPETITION MEMORY — Last 10 lines spoken across all judges
const MAX_RECENT_LINES = 10;
const recentJudgeLines = [];

export function getRecentJudgeLines() {
  return [...recentJudgeLines];
}

export function resetJudgeMemory() {
  recentJudgeLines.length = 0;
}

function recordJudgeLines(lines = []) {
  for (const raw of lines) {
    const clean = String(raw || "").trim();
    if (!clean) continue;
    recentJudgeLines.push(clean);
    if (recentJudgeLines.length > MAX_RECENT_LINES) {
      recentJudgeLines.shift();
    }
  }
}

// 4) RANDOMIZED REACTION ANGLES — Shuffled per turn so each judge reacts from a fresh angle
export const REACTION_ANGLES = [
  "Tanggapi dengan pertanyaan balik yang absurd",
  "Bandingkan jokes-nya dengan kejadian sehari-hari",
  "Pura-pura mikir keras baru paham",
  "Puji atau ejek dari sudut pandang logika",
  "Kasih reaksi spontan super singkat tanpa basa-basi",
  "Bikin pelesetan singkat dari punchline-nya"
];

let lastAngleSeed = -1;
function pickThreeDistinctAngles() {
  const pool = [...REACTION_ANGLES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const firstIdx = REACTION_ANGLES.indexOf(pool[0]);
  if (firstIdx === lastAngleSeed && pool.length > 3) {
    [pool[0], pool[3]] = [pool[3], pool[0]];
  }
  lastAngleSeed = REACTION_ANGLES.indexOf(pool[0]);
  return [pool[0], pool[1], pool[2]];
}

// 3) CONTEXT-ANCHORED KEYWORD EXTRACTOR — Pulls 1-3 concrete objects/topics from viewer's joke
const ID_STOPWORDS = new Set([
  "kenapa", "mengapa", "kalau", "kalo", "apa", "apakah", "siapa", "dimana", "kapan", "gimana", "bagaimana",
  "yang", "yg", "dan", "atau", "di", "ke", "dari", "pada", "untuk", "buat", "biar", "supaya", "agar",
  "itu", "ini", "ada", "jadi", "bisa", "boleh", "harus", "mau", "ingin", "sudah", "udah", "belum", "lagi",
  "sama", "dengan", "tanpa", "karena", "karna", "soalnya", "tapi", "tetapi", "namun", "cuma", "hanya",
  "tidak", "tak", "nggak", "ngga", "gak", "ga", "bukan", "jangan", "saja", "aja", "kok", "sih", "dong",
  "deh", "nih", "tuh", "kan", "lah", "mah", "ya", "yah", "iya", "halo", "hai", "tes", "test", "cek",
  "aku", "saya", "gw", "gue", "kamu", "lo", "lu", "dia", "mereka", "kita", "kami", "nya", "bang", "kak",
  "mas", "mbak", "bro", "sis", "min", "admin", "juri", "jokes", "joke", "receh", "suka", "selalu", "sering",
  "paling", "banget", "sekali", "terus", "trus", "pas", "saat", "waktu", "punya", "pakai", "pake",
  "what", "why", "how", "when", "where", "the", "and", "for", "with", "that", "this", "from", "they", "have"
]);

export function extractJokeKeywords(comment = "") {
  const clean = String(comment || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return [];
  const words = clean.split(" ").filter((w) => w.length >= 3 && !ID_STOPWORDS.has(w));
  const uniq = [];
  for (const w of words) {
    if (!uniq.includes(w)) uniq.push(w);
  }
  if (uniq.length === 0) {
    return clean.split(" ").filter((w) => w.length >= 2).slice(0, 2);
  }
  if (uniq.length <= 3) return uniq;
  return [uniq[0], uniq[uniq.length - 1], uniq[Math.floor(uniq.length / 2)]];
}

function containsBlacklistedCliche(text = "") {
  const low = String(text || "").toLowerCase();
  return CLICHE_BLACKLIST.some((phrase) => low.includes(phrase));
}

// Replace chat-laugh slang ("wkwkwk", "hehehe") with natural spoken laughter
function banChatLaughSlang(text = "") {
  return String(text || "")
    .replace(/\b(?:w+k+w*k+|k+w+k+w*)\b/gi, "Hahahaha")
    .replace(/\bhe+he+(?:he+)*\b/gi, "Hihihi")
    .replace(/\s+/g, " ")
    .trim();
}

// Extract leading expression tag (e.g. "[ketawa brutal]", "[ngakak]", "[cekikikan]", "[hela napas berat]")
function extractLeadingExpressionTag(rawText = "") {
  const m = String(rawText || "").trim().match(/^(\[[^\]]{2,36}\])\s*/);
  return m ? m[1] : "";
}

// Strip stage-direction tags from visible subtitle while preserving clean natural text (max 15 words!)
function cleanSubtitleAndCapWords(text = "", maxWords = 15) {
  let out = banChatLaughSlang(
    String(text || "")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
  for (const phrase of CLICHE_BLACKLIST) {
    const re = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    out = out.replace(re, "").replace(/\s{2,}/g, " ").trim();
  }
  out = out.replace(/^[,.\-–—:;\s]+/, "").replace(/[,;:\s]+$/, "").trim();
  const words = out.split(/\s+/).filter(Boolean);
  if (words.length > maxWords) {
    out = words.slice(0, maxWords).join(" ").replace(/[,;:\-]+$/, "");
    if (!/[.!?]$/.test(out)) out += "!";
  }
  return out;
}

// Preserve expressive tag for TTS (ElevenLabs v3/v4 translates [ketawa brutal]/[ngakak]/[cekikikan]/[hela napas berat];
// Free Edge/WebSpeech strips 100% of [...] brackets and speaks natural "BUAHAHAHAHA!" / "Hahahaha!" / "Hihihi!" / "Haaah...")
function buildTtsExpressiveLine(cleanLine = "", persona = "receh", score = 7, rawTag = "") {
  const clean = banChatLaughSlang(cleanLine);
  if (!clean) return "";
  if (rawTag) {
    return `${rawTag} ${clean}`;
  }
  if (persona === "receh") {
    if (score >= 9) return `[ketawa brutal] ${clean}`;
    if (score >= 7) return `[ngakak] ${clean}`;
    if (score >= 5) return `[cekikikan] ${clean}`;
  }
  if (persona === "jutek" && score <= 4) {
    return `[hela napas berat] ${clean}`;
  }
  if (persona === "absurd" && score >= 7) {
    return `[cekikikan] ${clean}`;
  }
  return clean;
}

export function resetAiCooldowns() {
  geminiCooldownUntil = 0;
  groqCooldownUntil = 0;
  openaiCooldownUntil = 0;
}

function clampScore(v, fallback = 6) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(10, n));
}

export function computeVerdictFromScores(scores = [7, 6, 7], bonusPoints = 0) {
  const s1 = clampScore(scores[0], 7);
  const s2 = clampScore(scores[1], 6);
  const s3 = clampScore(scores[2], 7);
  const rawTotal = s1 + s2 + s3;
  const baseMeter = Math.round(((rawTotal - 3) / 27) * 100);
  const recehMeter = Math.max(0, Math.min(100, baseMeter + Number(bonusPoints || 0)));

  let verdictId = "receh_boleh";
  if (recehMeter >= 78) verdictId = "golden_receh";
  else if (recehMeter >= 48) verdictId = "receh_boleh";
  else if (recehMeter >= 24) verdictId = "garing";
  else verdictId = "roast_bubar";

  return {
    totalScore: rawTotal,
    recehMeter,
    verdictId,
    verdict: VERDICT_META[verdictId]
  };
}

function normalizeReactionByPersona(raw, persona, score) {
  const valid = new Set(["laugh", "laugh_wild", "giggle", "clap", "confused", "deadpan", "cross_arms", "shake_head", "facepalm", "shocked", "buzzer_red", "standing_ovation"]);
  const clean = String(raw || "").trim().toLowerCase();
  if (valid.has(clean)) {
    // Keep Persona A (receh) cheerful unless score is truly awful
    if (persona === "receh" && score >= 5 && (clean === "deadpan" || clean === "cross_arms")) return "giggle";
    return clean;
  }
  if (persona === "receh") return score >= 8 ? "laugh_wild" : score >= 5 ? "laugh" : "giggle";
  if (persona === "jutek") return score >= 8 ? "clap" : score >= 5 ? "cross_arms" : score <= 3 ? "buzzer_red" : "shake_head";
  if (persona === "gaul") return score >= 8 ? "standing_ovation" : score >= 6 ? "laugh" : score <= 3 ? "facepalm" : "clap";
  return score >= 8 ? "shocked" : score >= 5 ? "giggle" : "confused";
}

function pickFreshLine(candidates = [], recentSet = []) {
  const recentLower = recentSet.map((s) => s.toLowerCase());
  const nonRepeated = candidates.filter((c) => {
    const low = c.toLowerCase();
    const prefix = low.split(/\s+/).slice(0, 3).join(" ");
    return !containsBlacklistedCliche(low) && !recentLower.some((r) => r === low || (prefix.length >= 6 && r.startsWith(prefix)));
  });
  const list = nonRepeated.length > 0 ? nonRepeated : candidates;
  return list[Math.floor(Math.random() * list.length)] || candidates[0];
}

function buildPersonaOfflinePool(persona, { call, name, kw1, kw2, score }) {
  if (persona === "receh") {
    // PERSONA A — Si Receh / Mudah Terhibur (ceria, ketawa lepas alami, TANPA wkwkwk/hehehe!)
    if (score >= 8) {
      return [
        `[ketawa brutal] BUAHAHAHAHA! Aduh ${call} ${name}, soal ${kw1} kena banget! Nilai ${score}!`,
        `[ngakak] Hahahaha! Pelesetan ${kw2} tadi bikin gue tepuk meja, skor ${score}!`,
        `[ngakak] Hahahaha! Astaga ${kw1}-nya kepikiran aja, perut gue kram! Langsung ${score}!`,
        `[ketawa brutal] BUAHAHAHAHA! Sumpah ${kw2} itu simpel tapi ngocok tawa gue! Gas ${score}!`
      ];
    }
    if (score >= 5) {
      return [
        `[cekikikan] Hihihi, bisa aja lu ${call} ${name}, bagian ${kw1} bikin nyengir! Skor ${score}!`,
        `[cekikikan] Hahaha boleh nih soal ${kw2}, receh santai yang bikin senyum lebar! Nilai ${score}!`,
        `[cekikikan] Hihihi aduh ${kw1}-nya tipis tapi tetep bikin ketawa kok! Ambil ${score}!`,
        `[ngakak] Hahaha lucu juga dengar ${kw2} tadi, semangat terus ${call} ${name}! Skor ${score}!`
      ];
    }
    return [
      `[cekikikan] Hihihi bentar ${call} ${name}, soal ${kw1} agak hening tapi gue hargai usahanya!`,
      `[cekikikan] Hahaha aduh ${kw2}-nya hampir kena nih, coba lagi ya! Skor ${score} dulu!`
    ];
  }

  if (persona === "gaul") {
    // PERSONA B — Anak Gaul / Hype Jaksel-Tongkrongan (ramah, santai, ekspresif!)
    if (score >= 8) {
      return [
        `[nada gaul] Gokil bro, soal ${kw1} ini valid abis! Langsung skor ${score}!`,
        `[nada gaul] Asli no debat, vibes ${kw2}-nya dapet banget ${call} ${name}! Gas ${score}!`,
        `[nada gaul] Woy gokil, plot twist ${kw1}-nya langsung masuk list tongkrongan! Nilai ${score}!`,
        `[nada gaul] Literally nggak expect bagian ${kw2}, auto hype satu ruangan! Skor ${score}!`
      ];
    }
    if (score >= 5) {
      return [
        `[nada gaul] Lumayan valid sih bro, bagian ${kw1} bikin nyengir pas nongkrong! Skor ${score}!`,
        `[nada gaul] Vibes ${kw2}-nya dapet dikit lah ${call} ${name}, tinggal poles timing! Nilai ${score}.`,
        `[nada gaul] Jujurly masih relate soal ${kw1}, oke deh gue kasih ${score} ya bro!`,
        `[nada gaul] Santai aja ${call} ${name}, ide ${kw2}-nya unik buat pemanasan panggung! Skor ${score}.`
      ];
    }
    return [
      `[nada gaul] Waduh bro, vibes ${kw1}-nya agak dingin nih di tongkrongan, skor ${score} dulu ya!`,
      `[nada gaul] Jujurly gue udah siap hype pas dengar ${kw2}, eh ternyata nanggung. Nilai ${score}!`
    ];
  }

  if (persona === "jutek") {
    // PERSONA C — Juri Jutek / Sarkas / Deadpan (dingin, kritis, sindiran lucu!)
    if (score >= 8) {
      return [
        `Logika ${kw1} itu maksa, tapi sialnya kena di saya. Skor ${score}.`,
        `Jarang saya muji, tapi pelesetan ${kw2} tadi lumayan rapi, ${call} ${name}.`,
        `Bentar... baru ngeh soal ${kw1}. Cerdas juga akalmu, ambil nilai ${score}.`,
        `Aneh sih bawa ${kw1}, tapi timing-nya bersih. Saya kasih ${score}.`
      ];
    }
    if (score >= 5) {
      return [
        `[hela napas berat] Haaah... konsep ${kw1} lumayan, cuma eksekusi ${kw2} masih kurang tajam. Skor ${score}.`,
        `[hela napas berat] Garing tipis soal ${kw1}, tapi yaudahlah kasihan, saya kasih ${score}.`,
        `Nggak jelek, cuma nasib ${kw2} di joke ini agak ketebak. Nilai ${score}.`,
        `Logika ${kw1}-nya tipis, tapi masih lolos standar saya. Skor ${score}.`
      ];
    }
    return [
      `[hela napas berat] Haaah... ini jokes soal ${kw1} atau pengumuman kelurahan? Garing, skor ${score}.`,
      `[hela napas berat] Haaah... kasihan ${kw1} dibawa-bawa buat joke sekering ini, ${call} ${name}. Nilai ${score}.`,
      `[hela napas berat] Haaah... garing banget sumpah, bagian ${kw2} belum masuk punchline. Skor ${score}.`,
      `[hela napas berat] Buzzer merah. Jangan salahkan ${kw1} kalau panggung mendadak sunyi.`
    ];
  }

  // PERSONA D — Si Absurd / Bapak-Bapak Logat Santai (logika aneh / candaan bapak-bapak!)
  if (score >= 8) {
    return [
      `[ngakak] Hahahaha! Nah ini baru selera bapak-bapak komplek! Soal ${kw1} mantap, skor ${score}!`,
      `[cekikikan] Hihihi, bisa-bisanya kepikiran ke ${kw2} sih ${call} ${name}? Jenius ngawur, nilai ${score}!`,
      `[ngakak] Hahahaha! Kalau ${kw1} tahu jadi bahan ${kw2}, pasti dia minta royalti! Skor ${score}!`,
      `Secara filosofis, ${kw1} dan ${kw2} tadi menembus dimensi komedi! Nilai ${score}!`
    ];
  }
  if (score >= 5) {
    return [
      `[cekikikan] Hihihi, bisa-bisanya kepikiran soal ${kw1}... kayak obrolan pos ronda malam! Skor ${score}.`,
      `Saya jadi merenung, apa salah ${kw1} sampai disandingkan sama ${kw2}? Nilai ${score}.`,
      `Unik juga logika ${kw2} ini, cocok buat ice breaking arisan! Skor ${score}.`,
      `Apakah ${kw1} punya KTP sampai bisa begitu? Lumayan lah, nilai ${score}.`
    ];
  }
  return [
    `[hela napas berat] Bahkan ${kw1} di dimensi paralel ikut bingung dengar alasan ${kw2} barusan. Skor ${score}.`,
    `Bentar saya tanya semesta dulu, kenapa ${kw1} harus berakhir segaring ini? Nilai ${score}.`
  ];
}

// Keyword-Anchored, 4-Persona Local Comedy Fallback (100% synced to each judge's chosen persona!)
function adjustScoreByCustomPersonality(score, customPersonality = "") {
  const cp = String(customPersonality || "").toLowerCase();
  if (!cp) return score;
  let delta = 0;
  if (/(galak|kejam|pedas|roast|judes|susah ketawa|pelit nilai|kritikus|tegas|marah)/i.test(cp)) delta -= 1.6;
  if (/(baik|ramah|sopan|lembut|murah hati|gampang ketawa|royal|suka muji|semangat)/i.test(cp)) delta += 1.4;
  return clampScore(score + delta);
}

function applyCustomPersonalityOffline(baseLine, customPersonality = "", { call, name, kw1, score }) {
  const cp = String(customPersonality || "").trim();
  if (!cp) return baseLine;
  const low = cp.toLowerCase();

  // Extract a custom topic/catchphrase word if host wrote e.g. "sering bahas kopi" / "suka bilang mantap"
  const topicMatch = cp.match(/(?:bahas|ngomongin|soal|suka|bilang|pakai kata|sebut|ngomong)\s+["']?([a-z0-9\s-]{3,22})["']?/i);
  const customHook = topicMatch ? topicMatch[1].replace(/[.,!?;]+$/, "").trim() : "";

  if (/(jawa|ngapak|jogja|solo|suroboyo|medok|semarang)/i.test(low)) {
    const jawaPool = score >= 7
      ? [
          `Walah ${call} ${name}, jokes ${kw1} niki jan lucu tenan lho, mantap!`,
          `Niki lho ${call} ${name}, soal ${kw1} iso gawe ngguyu ngakak tenan!`
        ]
      : [
          `Waduh ${call} ${name}, jokes ${kw1} niki kok rada garing yo, ngapunten!`,
          `Alon-alon ${call} ${name}, soal ${kw1} durung kena ning ati, coba maneh!`
        ];
    return jawaPool[Math.abs(offlineRotator + score) % jawaPool.length];
  }
  if (/(sunda|bandung|barudak|euy|pisan)/i.test(low)) {
    return score >= 7
      ? `Euleuh ${call} ${name}, jokes ${kw1} ieu mah lucu pisan euy, mantap!`
      : `Aduh ${call} ${name}, soal ${kw1} teh rada garing euy, hampura nya!`;
  }
  if (/(betawi|jakarta|gue|lo|abang|mpok)/i.test(low)) {
    return score >= 7
      ? `Buset dah ${name}, jokes ${kw1} lo beneran pecah bet dah!`
      : `Et dah ${name}, jokes ${kw1} begini doang mah masih kurang nendang!`;
  }
  if (/(inggris|english|bule|jaksel)/i.test(low)) {
    return score >= 7
      ? `Honestly ${name}, that ${kw1} joke is literally so funny, valid banget!`
      : `Wait ${name}, soal ${kw1} ini kinda dry sih, which is kurang kena!`;
  }
  if (/(wibu|anime|jepang|sensei|sugoi|nani)/i.test(low)) {
    return score >= 7
      ? `Sugoi ${name}-san! Jokes soal ${kw1} ini beneran anime plot twist banget!`
      : `Nani?! ${name}-san, jokes ${kw1} ini masih kurang power-nya deh!`;
  }
  if (/(galak|kejam|pedas|roast|judes|marah)/i.test(low)) {
    return score >= 7
      ? `Hmph ${name}, lumayan sih soal ${kw1}, tapi jangan besar kepala dulu!`
      : `Astaga ${name}, jokes ${kw1} segaring ini berani naik panggung? Skor ${score}!`;
  }
  if (/(sopan|lembut|ramah|baik|penyemangat|bijak)/i.test(low)) {
    return score >= 7
      ? `Wah terima kasih ${call} ${name}, candaan soal ${kw1} ini menghibur sekali!`
      : `Semangat terus ya ${call} ${name}, ide soal ${kw1} sudah kreatif, tinggal diasah!`;
  }
  if (customHook && !baseLine.toLowerCase().includes(customHook.toLowerCase())) {
    const trimmed = baseLine.replace(/[.!?]+$/, "");
    return `${trimmed}, jadi inget ${customHook}!`;
  }
  return baseLine;
}

function evaluateOffline({ nickname, username, comment, gender, honorific, isVip = false, bonusScore = 0, judgePresetId = "trio_komedi", config = {} }) {
  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const name = cleanDisplayFirstName(nickname, username);
  const call = honorific || (gender === "female" ? "Mbak" : "Mas");
  const text = String(comment || "").trim();
  const lower = text.toLowerCase();
  const { setup, punchline } = splitJokeSetupPunchline(text);
  const jokeCheck = classifyIncomingJokeHeuristic(text);
  const isJoke = Boolean(jokeCheck.isJoke);
  const keywords = extractJokeKeywords(text);
  const kw1 = keywords[0] || "itu";
  const kw2 = keywords[1] || kw1;

  let quality = 6.0;
  const hasQuestion = /\?/.test(text);
  const hasPunWord = /(pause|tarik|ber-?uang|kopi-?lih|sate-?lah|lirik|ayam|ikan|kucing|sapi|cicak|nyamuk|gajah|kuda|bebek|kambing|bakso|warteg|ojol|mantan|gaji|tanggal tua|utang|listrik|wifi|korek|bantal|kasur|kulkas|kipas|sendal|helm|paustad)/i.test(lower);
  const isVeryDry = /(batu biasa|gak lucu|garing|tes|test|halo|hai|p|cek|hadir|absen|nyimak|burung\.\.\.)/i.test(lower) || text.length < 14;
  const hasDoubleBeat = Boolean(punchline && punchline.length >= 4);

  if (hasQuestion && hasDoubleBeat) quality += 1.6;
  if (hasPunWord) quality += 1.5;
  if (isVeryDry) quality -= 3.2;
  if (isVip) quality += 1.4;
  if (judgePresetId === "bapak_bapak") quality += 0.8;
  if (judgePresetId === "roast_santai") quality -= 0.7;

  const rot = (offlineRotator++) % 5;
  const jitter = (rot - 2) * 0.45;
  quality = Math.max(1.5, Math.min(9.5, quality + jitter));

  const pickedThisTurn = [];
  const judges = roster.map((spec, idx) => {
    const pKey = normalizeJudgePersonaKey(spec.archetype);
    const bias = Number(spec.defaultScoreBias ?? 0);
    const scoreJitter = idx === 0 ? (rot % 2 === 0 ? 0.5 : 0) : idx === 1 ? (hasPunWord ? 0.3 : -0.4) : (rot % 2 === 0 ? 0.8 : -0.5);
    const score = adjustScoreByCustomPersonality(clampScore(quality + bias + scoreJitter), spec.customPersonality);
    const pool = buildPersonaOfflinePool(pKey, { call, name, kw1, kw2, score });
    const pickedRaw = pickFreshLine(pool, [...recentJudgeLines, ...pickedThisTurn]);
    const rawTag = extractLeadingExpressionTag(pickedRaw);
    const rawLine = applyCustomPersonalityOffline(
      pickedRaw,
      spec.customPersonality,
      { call, name, kw1, score }
    );
    const cleanLine = cleanSubtitleAndCapWords(rawLine, 15);
    pickedThisTurn.push(cleanLine);

    const reaction = normalizeReactionByPersona("", pKey, score);
    const buzzer = (pKey === "jutek" && score <= 4) || score <= 3 ? "red" : (score >= 8 ? "green" : "none");
    return {
      id: spec.id,
      name: spec.name,
      persona: pKey,
      score,
      reaction,
      buzzer,
      comment: cleanLine,
      ttsText: buildTtsExpressiveLine(cleanLine, pKey, score, rawTag)
    };
  });

  recordJudgeLines(pickedThisTurn);
  const calc = computeVerdictFromScores(judges.map((j) => j.score), bonusScore);

  let leadJudgeIndex = 0;
  const jutekIdx = judges.findIndex((j) => j.persona === "jutek");
  const recehIdx = judges.findIndex((j) => j.persona === "receh");
  if ((calc.verdictId === "roast_bubar" || calc.verdictId === "garing") && jutekIdx >= 0) leadJudgeIndex = jutekIdx;
  else if (calc.verdictId === "golden_receh" && recehIdx >= 0) leadJudgeIndex = recehIdx;
  else leadJudgeIndex = offlineRotator % 3;

  return {
    isJoke,
    setup,
    punchline,
    judges,
    leadJudgeIndex,
    totalScore: calc.totalScore,
    recehMeter: calc.recehMeter,
    verdictId: calc.verdictId,
    verdictTitle: calc.verdict.title,
    verdictSubtitle: calc.verdict.subtitle,
    brollHint: calc.verdict.broll,
    gender,
    honorific: call,
    keywords,
    source: "offline-comedy"
  };
}

function getPersonaPromptSpec(persona, judgeName, idx, angle, lang) {
  if (lang === "en") {
    const map = {
      receh: `${idx + 1}. ${judgeName} (index ${idx}, PERSONA A — EASY LAUGHER): Cheerful, bursts out laughing at dad jokes, slaps desk. Include natural laugh ("Hahaha" / "[laughs]"). Angle: "${angle}".`,
      gaul: `${idx + 1}. ${judgeName} (index ${idx}, PERSONA B — HYPE GEN-Z/SLANG): Friendly, energetic, casual slang ("valid", "vibes", "no cap"). Angle: "${angle}".`,
      jutek: `${idx + 1}. ${judgeName} (index ${idx}, PERSONA C — SARCASTIC DEADPAN): Dry, witty, hard to impress, funny deadpan roast. Angle: "${angle}".`,
      absurd: `${idx + 1}. ${judgeName} (index ${idx}, PERSONA D — ABSURD DAD-JOKE PHILOSOPHER): Chill, quirky weird logic, amused grin. Angle: "${angle}".`
    };
    return map[persona] || map.receh;
  }

  const map = {
    receh: `${idx + 1}. ${judgeName} (index ${idx}, PERSONA A — SI RECEH / MUDAH TERHIBUR): Sangat gampang ketawa ngakak mendengar jokes receh, ceria, tepuk meja. WAJIB pakai format ekspresi tawa alami seperti "[ketawa brutal] BUAHAHAHAHA!", "[ngakak] Hahahaha! Aduh perut gue sakit!", atau "[cekikikan] Hihihi, bisa aja lu!". DILARANG KERAS menulis "wkwkwk" atau "hehehe"! JANGAN jutek! Sudut pandang: "${angle}".`,
    gaul: `${idx + 1}. ${judgeName} (index ${idx}, PERSONA B — ANAK GAUL / HYPE JAKSEL-TONGKRONGAN): Ramah, santai, ekspresif, boleh awali dengan "[nada gaul]" lalu kalimat tongkrongan ("Gokil bro, valid abis!", "Vibes-nya dapet", "Asli no debat"). JANGAN jutek! Sudut pandang: "${angle}".`,
    jutek: `${idx + 1}. ${judgeName} (index ${idx}, PERSONA C — JURI JUTEK / SARKAS / DEADPAN): Dingin, susah ketawa, sok kritis, boleh awali dengan "[hela napas berat] Haaah... garing banget sumpah." atau sindiran singkat cerdas tapi sopan. Sudut pandang: "${angle}".`,
    absurd: `${idx + 1}. ${judgeName} (index ${idx}, PERSONA D — SI ABSURD / BAPAK-BAPAK SANTAI): Suka menanggapi jokes dengan logika aneh, teori konyol, atau candaan santai bapak-bapak (boleh pakai "[cekikikan] Hihihi..." atau "[ngakak] Hahahaha!"). Sudut pandang: "${angle}".`
  };
  return map[persona] || map.receh;
}

function buildSystemPrompt({ config, preset, lang, angles }) {
  const custom = String(config?.systemPrompt || "").trim();
  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const showName = String(config?.showTitle || "PANGGUNG JOKES RECEH 3D").trim();
  const blacklistText = CLICHE_BLACKLIST.slice(0, 8).map((p) => `"${p}"`).join(", ");

  const judgeDirectives = roster
    .map((j, idx) => {
      const pKey = normalizeJudgePersonaKey(j.archetype);
      const baseLine = getPersonaPromptSpec(pKey, j.name, idx, angles[idx], lang);
      if (!j.customPersonality) return baseLine;
      return lang === "en"
        ? `${baseLine}\n   >>> MANDATORY HOST CUSTOM PERSONALITY (TOP PRIORITY — OVERRIDES BASE STYLE IF CONFLICTING): "${j.customPersonality}". You MUST strongly reflect this custom personality in vocabulary, accent/dialect, tone, and topic!`
        : `${baseLine}\n   >>> WATAK KUSTOM WAJIB DARI HOST (PRIORITAS #1 — KALAHKAN GAYA DEFAULT JIKA BENTROK): "${j.customPersonality}". WAJIB tercermin sangat jelas di pilihan kata, logat/bahasa, nada bicara, dan isi komentar juri ini!`;
    })
    .join("\n");

  const base = lang === "en"
    ? `You are the 3-Judge Comedy Panel on "${showName}" (interactive 9:16 TikTok LIVE stand-up game).
100% CONTRASTING PERSONAS (DO NOT MAKE ALL JUDGES SARCASTIC/GRUMPY!):
${judgeDirectives}
STRICT RULES:
- BANNED CLICHÉ PHRASES (NEVER USE): ${blacklistText}.
- CONTEXT-ANCHORED: Every judge MUST explicitly mention or riff on at least 1 specific object/keyword from the viewer's joke.
- BREVITY (TTS BUDGET): Strictly 1-2 short punchy sentences, MAX 12-15 words per judge.
- 100% safe for TikTok/YouTube LIVE Community Guidelines.`
    : `Kamu adalah Panel 3 Juri di acara komedi "${showName}" (game stand-up comedy interaktif TikTok LIVE).

KEPRIBADIAN 3 JURI YANG 100% KONTRAS (DILARANG MEMBUAT SEMUA JURI JUTEK / SERAGAM!):
${judgeDirectives}

ATURAN WAJIB (HARUS DITAATI 100%):
1. DAFTAR KATA TERLARANG (CLICHÉ BLACKLIST — DILARANG KERAS DIPAKAI): ${blacklistText}.
2. DILARANG KERAS MENULIS "wkwkwk", "wkwk", "hehehe", "hehe", ATAU SINGKATAN KETAWA CHAT! Jika juri tertawa atau berekspresi, WAJIB gunakan format ekspresi suara alami seperti:
   - "[ketawa brutal] BUAHAHAHAHA!"
   - "[ngakak] Hahahaha! Aduh perut gue sakit!"
   - "[cekikikan] Hihihi, bisa aja lu!"
   - "[nada gaul] Gokil bro, valid abis!"
   - "[hela napas berat] Haaah... garing banget sumpah."
3. WAJIB NYAMBUNG KE KATA KUNCI JOKES: Setiap juri WAJIB menyebut atau menyindir minimal 1 kata/objek spesifik dari isi jokes penonton (misal kalau jokes tentang kucing, bahas kucing-nya). DILARANG memberi komentar umum!
4. SINGKAT & PADAT (IRIT KREDIT TTS): Maksimal 1–2 kalimat pendek (MAKSIMAL 12–15 KATA per juri), langsung punchy.
5. SMART COMEDY SPLITTER (WAJIB DETEKSI 4 POLA KOMEDI INDONESIA + SET "isJoke": true/false):
   - DILARANG mengubah/menambah isi jokes penonton — pertahankan kata-kata asli pengirim, hanya perbaiki pemenggalan dan tanda baca ("?", "...", "!") agar jeda komedi & intonasi TTS tegas (tidak menggantung).
   - CONTOH NYATA (FEW-SHOT WAJIB DIIKUTI):
     * Pola 1 — Pantun Kilat (Sampiran -> Isi):
       Input: "ikan hiu makan tomat, i love you so much..."
       Output: "isJoke": true, "setup": "Ikan hiu makan tomat...", "punchline": "I love you so much!"
     * Pola 2 — Tebak-Tebakan (Pertanyaan -> Jawaban Pelesetan):
       Input: "mangga mangga apa yang bisa berenang manggabai"
       Output: "isJoke": true, "setup": "Mangga, mangga apa yang bisa berenang?", "punchline": "Manggabai!"
     * Pola 3 — Premis & Twist (Pengantar -> Kejutan/Punchline):
       Input: "gajian cuma numpang lewat doang kayak mantan minta balikan"
       Output: "isJoke": true, "setup": "Gajian cuma numpang lewat doang...", "punchline": "Kayak mantan minta balikan!"
     * Pola 4 — Komentar Biasa / Bukan Jokes (contoh: "halo bang", "absen dari medan", "cek sound"):
       Output: "isJoke": false, "setup": "Halo bang, absen dari Medan!", "punchline": ""
6. 100% aman Community Guidelines TikTok LIVE (tanpa SARA, body shaming, kata kasar/vulgar, judi, atau ajakan transaksi luar).`;

  const presetNote = preset?.systemHint ? `\nMode Acara Aktif: ${preset.systemHint}` : "";
  const extra = custom ? `\nArahan Tambahan Host: ${custom}` : "";
  return `${base}${presetNote}${extra}

Output HARUS berupa JSON valid SAJA tanpa markdown/penjelasan tambahan dengan skema tepat:
{
  "isJoke": true,
  "setup": "bagian sampiran / pertanyaan / premis (akhiri ? atau ...)",
  "punchline": "bagian isi pantun / jawaban / twist (akhiri !, atau kosong string jika bukan 2 bagian)",
  "leadJudgeIndex": 0,
  "judges": [
    { "score": 9, "reaction": "laugh_wild", "buzzer": "green", "comment": "komentar sesuai persona juri 1 max 15 kata menyebut kata kunci jokes" },
    { "score": 5, "reaction": "cross_arms", "buzzer": "none", "comment": "komentar sesuai persona juri 2 max 15 kata menyebut kata kunci jokes" },
    { "score": 8, "reaction": "laugh", "buzzer": "green", "comment": "komentar sesuai persona juri 3 max 15 kata menyebut kata kunci jokes" }
  ]
}
Nilai reaction valid: "laugh", "laugh_wild", "giggle", "clap", "confused", "deadpan", "cross_arms", "shake_head", "facepalm", "shocked", "buzzer_red", "standing_ovation".
Nilai buzzer valid: "none", "green", "red".`;
}

function buildUserPrompt({ honorific, name, username, isVip, comment, keywords, angles, roster = [] }) {
  const kwLine = keywords.length > 0
    ? `Kata kunci objek spesifik yang WAJIB disebut/disindir: [${keywords.join(", ")}]`
    : `Wajib menyindir isi spesifik dari kalimat penonton di atas.`;

  const customNotes = (roster || [])
    .map((j, idx) => (j.customPersonality ? `- Juri ${idx + 1} (${j.name}) WAJIB pakai watak kustom: "${j.customPersonality}"` : ""))
    .filter(Boolean);
  const customBlock = customNotes.length > 0
    ? `\n\nCHECKLIST WATAK KUSTOM WAJIB (JANGAN DIABAIKAN!):\n${customNotes.join("\n")}`
    : "";

  const historyBlock = recentJudgeLines.length > 0
    ? `\n\n10 KOMENTAR JURI TERAKHIR (DILARANG mengulang gaya pembukaan, diksi, atau struktur kalimat yang mirip dengan daftar ini!):\n${recentJudgeLines.map((l, idx) => `${idx + 1}. "${l}"`).join("\n")}`
    : "";

  return `Peserta: ${honorific} ${name} (@${username})${isVip ? " [PENONTON VIP]" : ""}
Joke/Komentar peserta: "${comment}"
${kwLine}
Angle acak giliran ini: Juri 1="${angles[0]}", Juri 2="${angles[1]}", Juri 3="${angles[2]}".${customBlock}${historyBlock}

Berikan evaluasi 3 juri yang 100% kontras sesuai persona & watak kustom masing-masing (maks 12-15 kata/juri, tanpa klise) dalam format JSON.`;
}

function parseJsonLoose(raw = "") {
  const txt = String(raw || "").trim();
  const fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : txt;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("JSON tidak ditemukan");
  return JSON.parse(candidate.slice(start, end + 1));
}

async function callGemini({ systemPrompt, userPrompt, apiKey }) {
  if (!apiKey) throw new Error("Gemini API key kosong");
  const models = ["gemini-2.5-flash", "gemini-2.0-flash-lite", "gemini-2.0-flash", "gemini-1.5-flash"];
  let lastErr = null;
  for (const model of models) {
    const attempt = async (withPenalties) => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const generationConfig = {
        temperature: 0.95,
        maxOutputTokens: 360,
        responseMimeType: "application/json"
      };
      if (withPenalties) {
        generationConfig.frequencyPenalty = 0.7;
        generationConfig.presencePenalty = 0.7;
      }
      const res = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(4800),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig
        })
      });
      if (!res.ok) {
        if (res.status === 400 && withPenalties) return attempt(false);
        if (res.status === 429 || res.status === 403) geminiCooldownUntil = Date.now() + 3 * 60 * 1000;
        throw new Error(`Gemini HTTP ${res.status}`);
      }
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return { parsed: parseJsonLoose(text), source: `gemini:${model}` };
    };
    try {
      return await attempt(true);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Gemini gagal");
}

async function callGroq({ systemPrompt, userPrompt, apiKey, model }) {
  if (!apiKey) throw new Error("Groq API key kosong");
  const candidates = [
    (model && !/^gemini|^gpt-4/i.test(model) ? model : null),
    "llama-3.3-70b-versatile",
    "llama-3.1-8b-instant"
  ].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i);

  let lastErr = null;
  for (const chosen of candidates) {
    try {
      const body = {
        model: chosen,
        temperature: 0.95,
        frequency_penalty: 0.7,
        presence_penalty: 0.7,
        max_tokens: 360,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `${userPrompt}\nRespond strictly in valid JSON only.` }
        ]
      };
      if (/llama/i.test(chosen)) body.response_format = { type: "json_object" };

      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        signal: AbortSignal.timeout(4800),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        if (res.status === 429 || res.status === 401) groqCooldownUntil = Date.now() + 3 * 60 * 1000;
        throw new Error(`Groq HTTP ${res.status}`);
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content || "";
      return { parsed: parseJsonLoose(content), source: `groq:${chosen}` };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Groq gagal");
}

async function callOpenAI({ systemPrompt, userPrompt, apiKey, baseUrl, model }) {
  if (!apiKey) throw new Error("OpenAI API key kosong");
  const root = (baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const chosen = /^gpt-|^o[134]/i.test(model || "") ? model : "gpt-4o-mini";
  const res = await fetch(`${root}/chat/completions`, {
    method: "POST",
    signal: AbortSignal.timeout(4500),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: chosen,
      temperature: 0.95,
      frequency_penalty: 0.7,
      presence_penalty: 0.7,
      max_tokens: 360,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ]
    })
  });
  if (!res.ok) {
    if (res.status === 429 || res.status === 401) openaiCooldownUntil = Date.now() + 3 * 60 * 1000;
    throw new Error(`OpenAI HTTP ${res.status}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || "";
  return { parsed: parseJsonLoose(content), source: `openai:${chosen}` };
}

function resolveVerifiedSplit(originalComment, parsedSetup, parsedPunchline) {
  const fallback = splitJokeSetupPunchline(originalComment);
  let s = String(parsedSetup || "").replace(/\s+/g, " ").trim();
  const hasExplicitPunchField = typeof parsedPunchline === "string";
  let p = hasExplicitPunchField ? parsedPunchline.replace(/\s+/g, " ").trim() : "";
  if (!s) return fallback;

  // Verify LLM preserved viewer's original words (did not rewrite/hallucinate a completely different joke)
  const norm = (str) => String(str || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const origTokens = norm(originalComment).split(" ").filter((w) => w.length >= 2);
  const combinedNorm = norm(`${s} ${p}`);
  if (origTokens.length >= 2) {
    let matched = 0;
    for (const tok of origTokens) {
      if (combinedNorm.includes(tok)) matched++;
    }
    if (matched / origTokens.length < 0.65) {
      return fallback;
    }
  }

  // Smart Punctuation Fallback: if LLM returned empty punchline BUT original text clearly has a middle comma/period/question
  // (e.g. pantun "ikan hiu makan tomat, i love you so much") and fallback found a clean 2-part split, use it!
  if (!p && fallback.punchline && /[,?.]/.test(originalComment.slice(4, -2))) {
    return fallback;
  }

  // Polish ending punctuation so TTS intonation is crisp & decisive (never hanging!)
  if (p) {
    if (!/[?!]$/.test(s) && !/\.\.\.$/.test(s)) {
      const isQ = /\b(?:apa|kenapa|mengapa|knp|siapa|dimana|gimana|bagaimana)\b/i.test(s);
      s = isQ ? `${s.replace(/[,;:\s.]+$/, "")}?` : `${s.replace(/[,;:\s.]+$/, "")}...`;
    }
    if (!/[?!]$/.test(p)) {
      p = `${p.replace(/[,;:\s.]+$/, "")}!`;
    }
  }

  return { setup: s, punchline: hasExplicitPunchField ? p : fallback.punchline };
}

function finalizeAiOutput(parsed, { comment, nickname, username, gender, honorific, bonusScore = 0, source, config = {}, keywords = [] }) {
  const { setup, punchline } = resolveVerifiedSplit(comment, parsed?.setup, parsed?.punchline);
  const heuristicCheck = classifyIncomingJokeHeuristic(comment);
  const isJoke = typeof parsed?.isJoke === "boolean" ? parsed.isJoke : heuristicCheck.isJoke;
  const kw = keywords[0] || "itu";

  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const rawJudges = Array.isArray(parsed?.judges) ? parsed.judges : [];
  const judges = roster.map((spec, idx) => {
    const pKey = normalizeJudgePersonaKey(spec.archetype);
    const item = rawJudges[idx] || {};
    const defaultSc = pKey === "receh" ? 8 : pKey === "jutek" ? 5 : 7;
    const score = clampScore(item.score, defaultSc);
    const reaction = normalizeReactionByPersona(item.reaction, pKey, score);
    let buzzer = String(item.buzzer || "none").toLowerCase();
    if (!["none", "red", "green"].includes(buzzer)) buzzer = "none";
    if ((pKey === "jutek" && score <= 4) || score <= 3) buzzer = "red";
    if (score >= 9 && buzzer === "none") buzzer = "green";

    const rawReply = String(item.comment || "").trim();
    const rawTag = extractLeadingExpressionTag(rawReply);
    const safeCheck = sanitizeAiResult({ reply: rawReply, reason: "" });
    const stripped = cleanSubtitleAndCapWords(safeCheck?.reply || "", 15);
    const fallbackByPersona = {
      receh: `Hahahaha! Aduh soal ${kw} itu kena banget, skor ${score}!`,
      gaul: `Gokil bro, soal ${kw} ini valid abis, skor ${score}!`,
      jutek: `Haaah... logika ${kw} barusan tipis banget, skor ${score} dulu.`,
      absurd: `Hihihi, bisa-bisanya kepikiran soal ${kw} begitu, skor ${score}!`
    };
    const commentClean = stripped.length >= 4 ? stripped : (fallbackByPersona[pKey] || fallbackByPersona.receh);
    return {
      id: spec.id,
      name: spec.name,
      persona: pKey,
      score,
      reaction,
      buzzer,
      comment: commentClean,
      ttsText: buildTtsExpressiveLine(commentClean, pKey, score, rawTag)
    };
  });

  recordJudgeLines(judges.map((j) => j.comment));

  const calc = computeVerdictFromScores(judges.map((j) => j.score), bonusScore);
  const leadRaw = Number(parsed?.leadJudgeIndex);
  const leadJudgeIndex = Number.isInteger(leadRaw) && leadRaw >= 0 && leadRaw <= 2
    ? leadRaw
    : (calc.verdictId === "roast_bubar" || calc.verdictId === "garing" ? 1 : 0);

  return {
    isJoke,
    setup,
    punchline,
    judges,
    leadJudgeIndex,
    totalScore: calc.totalScore,
    recehMeter: calc.recehMeter,
    verdictId: calc.verdictId,
    verdictTitle: calc.verdict.title,
    verdictSubtitle: calc.verdict.subtitle,
    brollHint: calc.verdict.broll,
    gender,
    honorific,
    keywords,
    source
  };
}

export async function evaluateJoke({
  nickname = "Penonton",
  username = "penonton",
  comment = "",
  bio = "",
  rawGender = "",
  isVip = false,
  bonusScore = 0,
  config = {}
}) {
  const gInfo = detectGender({ nickname, username, bio, comment, rawGender });
  const gender = gInfo.gender || "male";
  const honorific = gender === "female" ? "Mbak" : "Mas";
  const name = cleanDisplayFirstName(nickname, username);
  const lang = resolveCommentLanguage(comment, config.languageMode || "auto");
  const keywords = extractJokeKeywords(comment);
  const angles = pickThreeDistinctAngles();

  if (config.aiProvider === "offline") {
    return evaluateOffline({ nickname, username, comment, gender, honorific, isVip, bonusScore, judgePresetId: config.judgePresetId, config });
  }

  const preset = JUDGE_SHOW_PRESETS.find((p) => p.id === config.judgePresetId) || JUDGE_SHOW_PRESETS[0];
  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const systemPrompt = buildSystemPrompt({ config, preset, lang, angles });
  const userPrompt = buildUserPrompt({ honorific, name, username, isVip, comment, keywords, angles, roster });

  const providerOrder = [];
  const preferred = String(config.aiProvider || "gemini").toLowerCase();
  for (const p of [preferred, "gemini", "groq", "openai"]) {
    if (!providerOrder.includes(p)) providerOrder.push(p);
  }

  for (const prov of providerOrder) {
    try {
      if (prov === "gemini" && config.geminiApiKey && Date.now() >= geminiCooldownUntil) {
        const res = await callGemini({ systemPrompt, userPrompt, apiKey: config.geminiApiKey });
        return finalizeAiOutput(res.parsed, { comment, nickname, username, gender, honorific, bonusScore, source: res.source, config, keywords });
      }
      if (prov === "groq" && config.groqApiKey && Date.now() >= groqCooldownUntil) {
        const res = await callGroq({ systemPrompt, userPrompt, apiKey: config.groqApiKey, model: config.aiModel });
        return finalizeAiOutput(res.parsed, { comment, nickname, username, gender, honorific, bonusScore, source: res.source, config, keywords });
      }
      if (prov === "openai" && config.openaiApiKey && Date.now() >= openaiCooldownUntil) {
        const res = await callOpenAI({ systemPrompt, userPrompt, apiKey: config.openaiApiKey, baseUrl: config.openaiBaseUrl, model: config.aiModel });
        return finalizeAiOutput(res.parsed, { comment, nickname, username, gender, honorific, bonusScore, source: res.source, config, keywords });
      }
    } catch (err) {
      console.warn(`[AI ${prov} fallback]`, err?.message || err);
    }
  }

  return evaluateOffline({ nickname, username, comment, gender, honorific, isVip, bonusScore, judgePresetId: config.judgePresetId, config });
}
