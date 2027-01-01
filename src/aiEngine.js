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
  detectCommentIntent,
  resolveEffectiveAiJudges,
  normalizeJudgePersonaKey
} from "./comedyPresets.js";

let geminiCooldownUntil = 0;
let groqCooldownUntil = 0;
let openaiCooldownUntil = 0;
let offlineRotator = 0;

// 1) HARDCODED CLICHÉ & ROBOTIC AI-SLOP BLACKLIST — Strictly banned in both LLM prompts & offline fallback!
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
  "perut saya kram",
  "lelucon yang sangat",
  "candaan yang sangat",
  "sangat kreatif dan",
  "menghibur sekali",
  "sebagai juri saya",
  "penampilan yang luar biasa"
];

// 2) ROLLING ANTI-REPETITION & MULTI-TURN CONVERSATION MEMORY (Remembers last 5 live stage rounds!)
const MAX_RECENT_LINES = 12;
const MAX_STAGE_TURNS = 5;
const recentJudgeLines = [];
const recentStageTurns = [];

export function getRecentJudgeLines() {
  return [...recentJudgeLines];
}

export function resetJudgeMemory() {
  recentJudgeLines.length = 0;
  recentStageTurns.length = 0;
}

function recordJudgeLines(lines = [], turnMeta = null) {
  for (const raw of lines) {
    const clean = String(raw || "").trim();
    if (!clean) continue;
    recentJudgeLines.push(clean);
    if (recentJudgeLines.length > MAX_RECENT_LINES) {
      recentJudgeLines.shift();
    }
  }
  if (turnMeta && turnMeta.comment) {
    recentStageTurns.push({
      speaker: String(turnMeta.speaker || "Penonton").trim(),
      comment: String(turnMeta.comment || "").trim().slice(0, 140),
      intent: String(turnMeta.intent || "joke_or_pantun"),
      replies: Array.isArray(turnMeta.replies) ? turnMeta.replies.slice(0, 3) : []
    });
    if (recentStageTurns.length > MAX_STAGE_TURNS) {
      recentStageTurns.shift();
    }
  }
}

// 4) FREE-FORM SITUATIONAL CHEMISTRY CUES (Loose inspiration, NOT robotic rigid templates!)
export const REACTION_ANGLES = [
  "Reaksi spontan apa adanya sesuai isi komentar penonton, boleh nyeletuk bebas atau lempar pertanyaan balik",
  "Bahas nyambung dengan pengalaman nyata sehari-hari atau nimbrung komentar juri sebelah",
  "Tanggapi timing, pelesetan, atau niat asli penonton dengan gaya ngobrol santai tanpa basa-basi kaku",
  "Boleh godain juri sebelah, pura-pura mikir dulu, atau lempar balasan tak terduga yang cerdas",
  "Bicara bebas kayak obrolan podcast komedi asli, boleh agak santai bercerita atau nyeletuk cepat",
  "Bantah atau komporin pendapat juri lain di meja biar suasana panggung makin hidup"
];

let lastAngleSeed = -1;
function pickThreeDistinctAngles(intentInfo = null, roster = JUDGES_ROSTER) {
  const intent = intentInfo?.intent || "joke_or_pantun";
  const matched = Array.isArray(intentInfo?.matchedJudges) ? intentInfo.matchedJudges : [];
  const tIdx = Number(intentInfo?.targetJudgeIndex ?? -1);
  const tName = intentInfo?.targetJudgeName || "juri sebelah";

  if (intent === "praise_judge" && matched.length >= 2) {
    return [0, 1, 2].map((i) => {
      const isHit = matched.some((m) => m.index === i);
      return isHit
        ? `Kamu (${roster[i]?.name}) disebut langsung! Baca baik-baik apakah kamu lagi dipuji atau malah kena sindir di kalimat penonton, lalu balas secara personal & bebas!`
        : `Nimbrung lihat ${tName} barusan dibahas penonton — godain mereka pakai nama aslinya & bikin suasana meja makin seru!`;
    });
  }
  if (intent === "praise_judge") {
    return [0, 1, 2].map((i) =>
      i === tIdx
        ? `Kamu (${roster[i]?.name}) yang dipuji langsung! Bereaksi personal bebas seperti manusia beneran (salting / ge-er / curiga mau nyogok nilai / balas goda) — JANGAN anggap ini jokes!`
        : `Godain ${tName} yang barusan dipuji penonton pakai namanya, ledek atau tuduh penonton lagi cari muka!`
    );
  }
  if (intent === "roast_judge") {
    return [0, 1, 2].map((i) =>
      i === tIdx
        ? `Kamu (${roster[i]?.name}) yang kena sindir langsung! Bela diri & balas ledek penonton secara lepas dan lucu, jangan dianggap jokes biasa!`
        : `Ketawain atau komporin ${tName} yang barusan kena roast penonton pakai namanya!`
    );
  }
  if (intent === "riddle_unanswered") {
    return [
      "Benar-benar COBA MENEBAK jawaban tebak-tebakan ini dengan logika kreatif/kocakmu sendiri, lalu tanya balik ke penonton bener nggak!",
      "Tanggapi tebakan Juri 1 (boleh ejek atau sanggah), lalu kasih tebakan versimu sendiri yang beda & desak penonton kasih tahu jawabannya!",
      "Ikut mikir keras atau lempar tebakan paling kocak/absurd, lalu pancing penonton buat nulis jawabannya di komentar berikutnya!"
    ];
  }
  if (intent === "question_advice") {
    return [
      "Jawab langsung pertanyaan/curhat penonton dengan tulus, hangat, kocak, dan kasih solusi nyata yang kepikiran di kepalamu",
      "Kasih sudut pandang atau solusi praktis/realistis versi karaktermu (boleh agak nyelekit tapi tetap bantu & relate!)",
      "Timpalin saran dua juri tadi, kasih tips santai + lempar pertanyaan balik yang bikin penonton merasa didengerin!"
    ];
  }
  if (intent === "casual_chat") {
    return [
      "Balas ngobrol akrab & spontan kayak host manusia asli di panggung LIVE, boleh nanya balik ke penonton",
      "Ikut nimbrung obrolan Juri 1 & penonton dengan gaya khasmu yang cair",
      "Bercandain juri sebelah lalu ajak penonton lanjut ngobrol atau lempar tebak-tebakan seru!"
    ];
  }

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

// Strip stage-direction tags, markdown asterisks (*word*), and stray CJK leaks while allowing free natural speech
function cleanSubtitleAndCapWords(text = "", maxWords = 52) {
  let out = banChatLaughSlang(
    String(text || "")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/[*_`~]+/g, "")
      .replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g, " ")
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
  const stripTag = (s) => String(s || "").replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const recentLower = recentSet.map((s) => stripTag(s));
  const nonRepeated = candidates.filter((c) => {
    const low = stripTag(c);
    const prefix = low.split(/\s+/).slice(0, 3).join(" ");
    return !containsBlacklistedCliche(low) && !recentLower.some((r) => r === low || (prefix.length >= 6 && r.startsWith(prefix)));
  });
  const list = nonRepeated.length > 0 ? nonRepeated : candidates;
  return list[Math.floor(Math.random() * list.length)] || candidates[0];
}

function formatNaturalJudgeName(raw = "") {
  const clean = String(raw || "").trim();
  if (!clean) return "juri sebelah";
  return clean
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ""))
    .join(" ");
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

  if (/(jawa|ngapak|jogja|solo|suroboyo|medok|semarang)/i.test(low)) {
    const jawaPool = score >= 7
      ? [
          `Walah ${call} ${name}, soal ${kw1} niki jan lucu tenan lho, mantap!`,
          `Niki lho ${call} ${name}, soal ${kw1} iso gawe ngguyu ngakak tenan!`
        ]
      : [
          `Waduh ${call} ${name}, soal ${kw1} niki kok rada garing yo, ngapunten!`,
          `Alon-alon ${call} ${name}, soal ${kw1} durung kena ning ati, coba maneh!`
        ];
    return jawaPool[Math.abs(offlineRotator + score) % jawaPool.length];
  }
  if (/(sunda|bandung|barudak|euy|pisan)/i.test(low)) {
    return score >= 7
      ? `Euleuh ${call} ${name}, soal ${kw1} ieu mah lucu pisan euy, mantap!`
      : `Aduh ${call} ${name}, soal ${kw1} teh rada garing euy, hampura nya!`;
  }
  if (/(betawi|jakarta|gue|lo|abang|mpok)/i.test(low)) {
    return score >= 7
      ? `Buset dah ${name}, soal ${kw1} lo beneran pecah bet dah!`
      : `Et dah ${name}, soal ${kw1} begini doang mah masih kurang nendang!`;
  }
  if (/(inggris|english|bule|jaksel)/i.test(low)) {
    return score >= 7
      ? `Honestly ${name}, soal ${kw1} ini literally so funny, valid banget!`
      : `Wait ${name}, soal ${kw1} ini kinda dry sih, which is kurang kena!`;
  }
  if (/(wibu|anime|jepang|sensei|sugoi|nani)/i.test(low)) {
    return score >= 7
      ? `Sugoi ${name}-san! Soal ${kw1} ini beneran anime plot twist banget!`
      : `Nani?! ${name}-san, soal ${kw1} ini masih kurang power-nya deh!`;
  }
  if (/(galak|kejam|pedas|roast|judes|marah)/i.test(low)) {
    return score >= 7
      ? `Hmph ${name}, lumayan sih soal ${kw1}, tapi jangan besar kepala dulu!`
      : `Astaga ${name}, soal ${kw1} segaring ini berani naik panggung?`;
  }
  if (/(sopan|lembut|ramah|baik|penyemangat|bijak)/i.test(low)) {
    return score >= 7
      ? `Wah makasih ${call} ${name}, bahasan soal ${kw1} ini beneran bikin suasana jadi hangat!`
      : `Semangat terus ya ${call} ${name}, ide soal ${kw1} sudah kreatif kok, tinggal diasah lagi!`;
  }
  return baseLine;
}

function buildSituationalOfflinePool(persona, intentInfo, { idx, judgeName, otherName, call, name, kw1, kw2, score }) {
  const intent = intentInfo?.intent || "joke_or_pantun";
  const isTarget = intentInfo?.targetJudgeIndex === idx;
  const targetName = formatNaturalJudgeName(intentInfo?.targetJudgeName || otherName || "juri sebelah");
  const coJudgeName = formatNaturalJudgeName(otherName || "juri sebelah");

  if (intent === "praise_judge") {
    if (isTarget) {
      if (persona === "jutek") {
        return [
          `Eitss ${call} ${name}, jangan coba-coba nyogok saya pakai pujian ya... tapi makasih deh.`,
          `Hmph, pujianmu nggak bakal beli nilai saya, ${name}... eh tapi jujur mata kamu jeli juga.`
        ];
      }
      if (persona === "gaul") {
        return [
          `[nada gaul] Waduh ${name}, jujurly gue langsung salting nih dipuji gitu! Emang paling ngerti dah!`,
          `[nada gaul] Eh gila ${call} ${name}, bisa aja bikin gue terbang! Lagi butuh nilai bagus ya bro?`
        ];
      }
      return [
        `[ngakak] Hahahaha! Waduh ${call} ${name}, gue langsung ge-er nih! Tenang, hatiku udah meleleh!`,
        `[cekikikan] Hihihi aduh makasih lho ${call} ${name}, awas nanti juri sebelah pada sirik nih!`
      ];
    }
    if (persona === "jutek") {
      return [
        `Wah ${name}, ini lagi ikut panggung komedi atau lagi nyogok ${targetName} biar dapet skor gede?`,
        `Tuh lihat muka ${targetName} langsung melayang dipuji ${call} ${name}. Profesional dikit dong!`
      ];
    }
    if (persona === "gaul") {
      return [
        `[nada gaul] Woy lihat ${targetName} langsung salting brutal bro! Fix ${name} lagi main strategi nyogok nih!`,
        `[nada gaul] Jujurly ${targetName} udah senyum-senyum sendiri tuh! Aku kapan dipuji nih ${call} ${name}?`
      ];
    }
    return [
      `[ngakak] Hahahaha! Lihat tuh ${targetName} langsung salting dipuji ${call} ${name}! Taktik nyogok ya?`,
      `[cekikikan] Hihihi waduh ${targetName} mukanya langsung merah merona nih, hati-hati luluh!`
    ];
  }

  if (intent === "roast_judge") {
    if (isTarget) {
      if (persona === "jutek") {
        return [
          `Enak aja ${call} ${name} nyindir saya! Saya bukan galak, standar humor saya aja yang berkelas!`,
          `Wah berani juga kamu nge-roast saya langsung di depan mic, ${name}! Sini tunjukin jokes beneranmu!`
        ];
      }
      if (persona === "gaul") {
        return [
          `[nada gaul] Woy ${name}, kok malah gue yang kena serang sih bro?! Santai dong, juri juga punya perasaan!`,
          `[nada gaul] Waduh kena mental nih gue! Awas ya ${call} ${name}, habis ini gue balas roast!`
        ];
      }
      return [
        `[ngakak] Hahahaha! Lho kok malah aku yang disindir ${call} ${name}?! Berani banget lu naik panggung!`,
        `[cekikikan] Waduh ${call} ${name}, aku cuma duduk manis di sini lho kok ikut kena semprot juga!`
      ];
    }
    if (persona === "jutek") {
      return [
        `Tumben saya setuju sama penonton. Tuh ${targetName}, dengerin evaluasi jujur dari ${call} ${name}!`,
        `Nah kan ${targetName}, bukan cuma saya doang yang mikir gitu. Bagus juga keberanianmu, ${name}.`
      ];
    }
    if (persona === "gaul") {
      return [
        `[nada gaul] Asli no debat, ${targetName} langsung kena mental bro! Emang berani banget si ${name}!`,
        `[nada gaul] Sabar ya ${targetName}, sekali-kali juri yang di-roast penonton biar panggung makin panas!`
      ];
    }
    return [
      `[ketawa brutal] BUAHAHAHAHA! Kena mental langsung tuh ${targetName}! Emang berani banget si ${name}!`,
      `[ngakak] Hahahaha! Aduh ${targetName}, langsung dibalikin sama ${call} ${name} tuh!`
    ];
  }

  if (intent === "riddle_unanswered") {
    if (persona === "receh") {
      return [
        `[cekikikan] Hihihi bentar ${call} ${name}, soal ${kw1} ya? Jangan-jangan jawabannya ada hubungannya sama ${kw2}? Kasih tau dong!`,
        `[ngakak] Hahaha gue nyerah mikir soal ${kw1}! Cepet tulis jawabannya di chat dong ${name}, penasaran banget!`
      ];
    }
    if (persona === "jutek") {
      return [
        `Bentar, jangan bilang tebak-tebakan ${kw1} ini jawabannya pelesetan maksa lagi. Apaan sih jawabannya, ${name}?`,
        `Saya tebak ujungnya pasti ngawur soal ${kw1}. Coba deh ${call} ${name}, apa jawaban benerannya?`
      ];
    }
    return [
      `[nada gaul] Jujurly otak gue nge-lag mikirin ${kw1} ini bro! Tebakan gue salah mulu, spill jawabannya dong ${name}!`,
      `[cekikikan] Hihihi jangan gantung kita dong ${call} ${name}! Soal ${kw1} tadi jawabannya apaan nih?`
    ];
  }

  if (intent === "question_advice") {
    if (persona === "receh") {
      return [
        `[cekikikan] Sabar ya ${call} ${name}! Soal ${kw1}, langkah pertama tarik napas, makan enak dulu, baru ketawa bareng kita!`,
        `[ngakak] Hahaha tenang ${call} ${name}, urusan ${kw1} jangan dipikir sendirian! Cerita aja lagi di sini biar plong!`
      ];
    }
    if (persona === "jutek") {
      return [
        `Dengerin saya ${call} ${name}: soal ${kw1} itu jangan kebanyakan overthinking. Beresin satu-satu, sisanya biarin aja.`,
        `Realistis aja ya ${name}, kalau soal ${kw1} bikin capek, istirahat dulu semalam. Besok baru ambil keputusan tegas.`
      ];
    }
    return [
      `[nada gaul] Relate banget sih ${name} soal ${kw1}! Saran gue jalanin santai aja dulu, yang penting mental aman bro!`,
      `[nada gaul] Santai ${call} ${name}, urusan ${kw1} pasti ada jalannya. Emang sekarang posisi kamu lagi gimana nih?`
    ];
  }

  if (intent === "casual_chat") {
    if (persona === "jutek") {
      return [
        `Halo juga ${call} ${name}. Meja juri aman kok, asal ${coJudgeName} nggak kebanyakan ketawa sendiri.`,
        `Malam ${name}. Kalau udah siap, langsung aja lempar tebak-tebakan paling mantapmu ke sini.`
      ];
    }
    return [
      `[ngakak] Halo ${call} ${name}! Ramai banget nih malam ini, kamu lagi santai di mana sekarang?`,
      `[nada gaul] Yo ${call} ${name}, welcome di panggung! Ada cerita seru atau tebak-tebakan buat kita nggak nih?`
    ];
  }

  return buildPersonaOfflinePool(persona, { call, name, kw1, kw2, score });
}

function evaluateOffline({ nickname, username, comment, gender, honorific, isVip = false, bonusScore = 0, judgePresetId = "trio_komedi", config = {} }) {
  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const name = cleanDisplayFirstName(nickname, username);
  const call = honorific || (gender === "female" ? "Mbak" : "Mas");
  const text = String(comment || "").trim();
  const lower = text.toLowerCase();
  const { setup, punchline } = splitJokeSetupPunchline(text);
  const jokeCheck = classifyIncomingJokeHeuristic(text, roster);
  const intentInfo = detectCommentIntent(text, roster);
  const isJoke = Boolean(jokeCheck.isJoke);
  const keywords = extractJokeKeywords(text);
  const kw1 = keywords[0] || "itu";
  const kw2 = keywords[1] || kw1;

  let quality = 6.2;
  const hasQuestion = /\?/.test(text);
  const hasPunWord = /(pause|tarik|ber-?uang|kopi-?lih|sate-?lah|lirik|ayam|ikan|kucing|sapi|cicak|nyamuk|gajah|kuda|bebek|kambing|bakso|warteg|ojol|mantan|gaji|tanggal tua|utang|listrik|wifi|korek|bantal|kasur|kulkas|kipas|sendal|helm|paustad)/i.test(lower);
  const isVeryDry = intentInfo.intent === "joke_or_pantun" && (/(batu biasa|gak lucu|garing|tes|test|halo|hai|p|cek|hadir|absen|nyimak|burung\.\.\.)/i.test(lower) || text.length < 14);
  const hasDoubleBeat = Boolean(punchline && punchline.length >= 4);

  if (intentInfo.intent === "praise_judge" || intentInfo.intent === "roast_judge" || intentInfo.intent === "question_advice" || intentInfo.intent === "riddle_unanswered") {
    quality = 7.4;
  } else {
    if (hasQuestion && hasDoubleBeat) quality += 1.6;
    if (hasPunWord) quality += 1.5;
    if (isVeryDry) quality -= 3.2;
  }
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
    let scoreJitter = idx === 0 ? (rot % 2 === 0 ? 0.5 : 0) : idx === 1 ? (hasPunWord ? 0.3 : -0.4) : (rot % 2 === 0 ? 0.8 : -0.5);
    if (intentInfo.intent === "praise_judge" && intentInfo.targetJudgeIndex === idx) scoreJitter += 1.2;
    if (intentInfo.intent === "roast_judge" && intentInfo.targetJudgeIndex === idx) scoreJitter -= 1.0;

    const score = adjustScoreByCustomPersonality(clampScore(quality + bias + scoreJitter), spec.customPersonality);
    const otherJudge = roster[(idx + 1) % roster.length]?.name || "juri sebelah";
    const pool = buildSituationalOfflinePool(pKey, intentInfo, {
      idx,
      judgeName: spec.name,
      otherName: otherJudge,
      call,
      name,
      kw1,
      kw2,
      score
    });
    const pickedRaw = pickFreshLine(pool, [...recentJudgeLines, ...pickedThisTurn]);
    const rawTag = extractLeadingExpressionTag(pickedRaw);
    const rawLine = applyCustomPersonalityOffline(
      pickedRaw,
      spec.customPersonality,
      { call, name, kw1, score }
    );
    const cleanLine = cleanSubtitleAndCapWords(rawLine, 48);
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

  recordJudgeLines(pickedThisTurn, {
    speaker: `${call} ${name}`,
    comment: text,
    intent: intentInfo.intent,
    replies: judges.map((j) => ({ name: j.name, comment: j.comment }))
  });
  const calc = computeVerdictFromScores(judges.map((j) => j.score), bonusScore);

  let leadJudgeIndex = 0;
  if (intentInfo.targetJudgeIndex >= 0 && intentInfo.targetJudgeIndex <= 2) {
    leadJudgeIndex = intentInfo.targetJudgeIndex;
  } else {
    const jutekIdx = judges.findIndex((j) => j.persona === "jutek");
    const recehIdx = judges.findIndex((j) => j.persona === "receh");
    if ((calc.verdictId === "roast_bubar" || calc.verdictId === "garing") && jutekIdx >= 0) leadJudgeIndex = jutekIdx;
    else if (calc.verdictId === "golden_receh" && recehIdx >= 0) leadJudgeIndex = recehIdx;
    else leadJudgeIndex = offlineRotator % 3;
  }

  return {
    isJoke,
    intent: intentInfo.intent,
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
      receh: `${idx + 1}. ${judgeName} (seat ${idx + 1}, EASY-LAUGHER / WARM COMEDY FAN): Expressive, big-hearted, cracks up easily, speaks like a real funny friend at a comedy club (use natural laughs like "Hahaha" / "[laughs]" when genuinely amused, vary your reactions!). Loose vibe: ${angle}.`,
      gaul: `${idx + 1}. ${judgeName} (seat ${idx + 1}, GEN-Z / HYPE HANGOUT FRIEND): Super casual, quick-witted, plugged into internet culture & slang, playful banter with co-judges. Loose vibe: ${angle}.`,
      jutek: `${idx + 1}. ${judgeName} (seat ${idx + 1}, SHARP DEADPAN / WITTY CRITIC): Dry humor, sharp tongue, secretly warm when genuinely moved or impressed, never robotic — talks like a clever sarcastic friend! Loose vibe: ${angle}.`,
      absurd: `${idx + 1}. ${judgeName} (seat ${idx + 1}, QUIRKY UNCLE / ABSURD THINKER): Chill, unpredictable sideways logic, funny tangents, loves weird riddles and dad-wisdom. Loose vibe: ${angle}.`
    };
    return map[persona] || map.receh;
  }

  const map = {
    receh: `${idx + 1}. ${judgeName} (Kursi ${idx + 1}, JIWA RECEH & HANGAT): Orangnya asyik, ekspresif, gampang ketawa kalau memang lucu, ceplas-ceplos hangat kayak temen tongkrongan paling heboh. Variasikan ekspresi tawa alami (kadang "[ketawa brutal] BUAHAHAHAHA!", kadang "[ngakak] Hahahaha!", kadang "[cekikikan] Hihihi...", atau langsung nyeletuk tanpa tawa kalau lagi mikir/serius/ngasih saran!). Dilarang nulis "wkwkwk"/"hehehe". Inspirasi bebas: ${angle}.`,
    gaul: `${idx + 1}. ${judgeName} (Kursi ${idx + 1}, ANAK GAUL / GEN-Z HYPE): Santai, ceplas-ceplos pakai bahasa gaul Indonesia kekinian yang natural (nggak lebay dipaksain tiap kata — pakai *jujur, asli, valid, relate, kocak, bro, cuy, gokil, spill, fomo, vibes* pas cocok aja!), cepat tangkap meme/tren, suka nyenggol juri sebelah. Inspirasi bebas: ${angle}.`,
    jutek: `${idx + 1}. ${judgeName} (Kursi ${idx + 1}, KRITIS SARKAS / DEADPAN CERDAS): Gaya bicaranya tenang, tajam, blak-blakan, susah bikin dia ketawa tapi omongannya selalu cerdas, menusuk lucu, dan tetap peduli kalau penonton lagi curhat beneran (boleh sesekali pakai "[hela napas berat] Haaah..." pas beneran garing atau jengkel). Inspirasi bebas: ${angle}.`,
    absurd: `${idx + 1}. ${judgeName} (Kursi ${idx + 1}, SI ABSURD / PEMIKIR NGAWUR SANTAI): Santai kayak bapak-bapak warkop yang punya logika ajaib & teori aneh tapi sering bikin orang ketawa karena mikirnya di luar kotak! Inspirasi bebas: ${angle}.`
  };
  return map[persona] || map.receh;
}

function buildSystemPrompt({ config, preset, lang, angles }) {
  const custom = String(config?.systemPrompt || "").trim();
  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const showName = String(config?.showTitle || "PANGGUNG JOKES RECEH 3D").trim();
  const blacklistText = CLICHE_BLACKLIST.slice(0, 12).map((p) => `"${p}"`).join(", ");
  const seatSummary = roster.map((j, i) => `Kursi ${i + 1}: ${j.name} (${j.gender === "female" ? "Wanita" : "Pria"}, ${j.roleTitle})`).join(" | ");

  const judgeDirectives = roster
    .map((j, idx) => {
      const pKey = normalizeJudgePersonaKey(j.archetype);
      const baseLine = getPersonaPromptSpec(pKey, j.name, idx, angles[idx], lang);
      if (!j.customPersonality) return baseLine;
      return lang === "en"
        ? `${baseLine}\n   >>> HOST CUSTOM PERSONALITY (TOP PRIORITY): "${j.customPersonality}". Embody this naturally without sounding repetitive!`
        : `${baseLine}\n   >>> WATAK KUSTOM DARI HOST (PRIORITAS #1): "${j.customPersonality}". Hidupkan watak ini secara natural dan bervariasi (jangan diulang-ulang secara kaku)!`;
    })
    .join("\n");

  const base = lang === "en"
    ? `You are 3 REAL, LIVING, FREE-SPEAKING human comedy-show judges sitting side-by-side live on "${showName}" (${seatSummary}).
FORGET EVERY ROBOTIC AI HABIT. Talk like 3 real witty friends hosting a live podcast/stand-up show!
- SPEAK FREELY & NATURALLY: 1 to 3 flowing spoken sentences (roughly 12-40 words — short punchy quips OR fuller banter/advice/guessing when the moment calls for it!). DO NOT robotically recite "Score 8!" in every line — the screen already displays your score!
- DEEP SITUATIONAL INTELLIGENCE:
  1. Compliment/flirt to a judge -> target judge reacts genuinely (flattered/flustered/suspicious of bribery/playful comeback); co-judges tease them by name! NEVER treat it as a joke!
  2. Roast/teasing a judge -> target judge fires back playfully with ego/wit; co-judges laugh or pile on!
  3. Unanswered riddle -> GENUINELY TRY TO GUESS with clever/funny guesses, argue over guesses, and ask the viewer for the answer!
  4. Real question / venting / asking advice -> genuinely LISTEN, give real relatable + funny solutions or ask a follow-up question!
  5. Callback memory -> if the viewer is answering an earlier riddle or continuing a previous topic from stage history, REACT TO THAT CONTINUITY!
  6. Real joke/pun -> react specifically to the actual twist/wordplay, riff on it, or debate each other!
THE 3 DISTINCT HUMANS AT THE DESK:
${judgeDirectives}
- BANNED AI CLICHÉS: ${blacklistText}.
- TRUE DIALOGUE CHEMISTRY: Judge 2 hears Judge 1 and responds directly to them; Judge 3 hears both and jumps in naturally!
- Keep 100% safe for TikTok/YouTube LIVE Community Guidelines.`
    : `Kamu memerankan 3 MANUSIA ASLI YANG HIDUP, CERDAS, SPONTAN, DAN BEBAS BERBICARA di meja juri acara live "${showName}".
POSISI DUDUK DI MEJA JURI (Kalian bertiga sahabat satu panggung yang saling kenal dekat, saling dengar, dan suka saling ledek!):
${seatSummary}

SIAPA 3 MANUSIA DI MEJA INI (Masing-masing punya otak, selera humor, ego, dan gaya bicara sendiri):
${judgeDirectives}

ATURAN EMAS — BICARA BEBAS SEPERTI MANUSIA NYATA (BUKAN AI KAKU!):
1. **LEPASKAN GAYA ROBOT / TEMPLATE!**
   - Berbicaralah mengalir santai seperti obrolan tongkrongan, podcast komedi (ala Vindes/PWK/Stand Up Indo), atau juri TV sungguhan!
   - Pakai bahasa lisan Indonesia yang natural: *eh bentar, lah kok, lho, sumpah dah, jujur nih, sih, dong, tuh, deh, kan, ya ampun, astaga, enak aja, masa iya sih*.
   - **JANGAN SEBUTKAN ANGKA SKOR TERUS-TERUSAN DI KALIMAT** (papan skor di layar sudah nampilin angka!). Boleh sebut skor cuma sesekali kalau emang pas buat bercanda ("Udah deh nilai gede nih buat lo!"), selebihnya ngobrol aja bebas!
   - **PANJANG KALIMAT BEBAS & FLEKSIBEL (1–3 kalimat mengalir, sekitar 12–42 kata):** Kalau lagi nyeletuk singkat boleh 10–15 kata; kalau lagi nebak tebak-tebakan, ngasih solusi curhat, ngebela diri, atau debat sama juri sebelah, silakan ngomong lebih lega & ekspresif sampai 35–42 kata!
2. **OTAK PINTAR & PEKA SITUASI NYATA (PAHAMI MAKSUD ASLI PENONTON!):**
   - **Dipuji / Digombalin:** Juri yang dipuji langsung bereaksi manusiawi (salting, ge-er, pura-pura jual mahal, curiga penonton lagi nyogok nilai, atau balas goda!). Juri lain langsung ngecengin pakai namanya! DILARANG KERAS bilang "jokes kamu lucu"!
   - **Disindir / Di-roast:** Juri yang kena sindir langsung ngebela diri atau balas nyindir balik dengan cerdas & kocak! Juri lain ketawa ngakak atau malah ikutan nge-roast temennya sendiri!
   - **Campuran (Muji 1 juri sambil nyindir juri lain):** Setiap juri bereaksi sesuai nasibnya masing-masing — yang dipuji bangga/salting, yang disindir protes nggak terima!
   - **Tebak-Tebakan Tanpa Jawaban:** Para juri WAJIB mikir & BENAR-BENAR MENEBAK dengan tebakan kreatif/ngawur yang berbeda-beda, saling bantah tebakan, lalu tanya balik ke penonton apa jawaban aslinya! DILARANG pura-pura udah tahu jawabannya!
   - **Curhat / Bertanya / Minta Solusi atau Saran:** Dengarkan baik-baik masalah penonton! Jawab pakai logika manusia beneran — kasih empati, solusi praktis yang masuk akal tapi tetap santai/ada bumbu humor khas tiap juri, dan boleh tanya balik biar ngobrolnya lanjut!
   - **Nyambung ke Ronde Sebelumnya (Ingatan Panggung):** Lihat riwayat obrolan sebelumnya di bawah! Kalau penonton barusan ternyata lagi ngejawab tebak-tebakan dari ronde sebelumnya, atau balik lagi nyindir juri yang sama, REAKSI KAGET / INGET ("OHHH INI JAWABAN IKAN TADI?! ASTAGA BARU NGEH GUE!")!
   - **Jokes / Pantun / Plesetan Sungguhan:** Tangkap makna ganda/twist-nya secara cerdas! Bedah pelesetannya, bikin jokes susulan (*riffing*), atau berdebat lucu kenapa menurut juri satu lucu tapi menurut juri lain maksa!
3. **DIALOG BERSAMBUNG ANTAR-JURI (CHEMISTRY NYATA):**
   - Juri 1 ngomong duluan ke penonton.
   - Juri 2 **mendengar** ucapan Juri 1 — boleh nyamber, ngeledek, setuju, atau bantah ucapan Juri 1 pakai namanya!
   - Juri 3 **mendengar** Juri 1 & Juri 2 — ikut nimbrung obrolan mereka bertiga plus penonton!
4. **DILARANG KERAS:**
   - Klise & bahasa AI kaku: ${blacklistText}.
   - Dilarang nulis singkatan chat "wkwkwk", "wkwk", "hehehe", "hehe" — kalau mau ketawa di teks, tulis natural kayak "Hahaha", "Hahahaha", "BUAHAHAHAHA", "Hihihi" (boleh diawali tag ekspresi seperti \`[ngakak]\`, \`[ketawa brutal]\`, \`[cekikikan]\`, \`[hela napas berat]\` pas cocok saja, JANGAN dipaksa di setiap kalimat!).
5. **PEMECAHAN SETUP/PUNCHLINE & "isJoke":**
   - Pertahankan kalimat asli penonton. Hanya isi \`punchline\` jika komentarnya memang punya 2 bagian jelas (sampiran+isi pantun atau pertanyaan+jawaban jokes). Kalau pujian/sindiran/curhat/tebak-tebakan belum ada jawaban, set \`"punchline": ""\` dan tetap \`"isJoke": true\`. Hanya \`"isJoke": false\` untuk spam kosong ("p", "tes", "absen").
6. Tetap 100% aman untuk Community Guidelines TikTok LIVE (no SARA, no body shaming kasar, no kata kotor/vulgar, no judi/link luar).`;

  const presetNote = preset?.systemHint ? `\nSuasana Acara: ${preset.systemHint}` : "";
  const extra = custom ? `\nCatatan Tambahan Host: ${custom}` : "";
  return `${base}${presetNote}${extra}

Balas HANYA dengan JSON valid (tanpa markdown \`\`\`, tanpa teks pengantar):
{
  "isJoke": true,
  "intent": "joke_or_pantun | praise_judge | roast_judge | riddle_unanswered | question_advice | casual_chat",
  "setup": "teks asli penonton (atau bagian setup jika jokes 2 bagian)",
  "punchline": "bagian punchline jika jokes 2 bagian, atau string kosong \"\" jika bukan",
  "leadJudgeIndex": 0,
  "judges": [
    { "score": 8, "reaction": "laugh", "buzzer": "green", "comment": "komentar bebas hidup & natural juri 1 (1-3 kalimat luwes)" },
    { "score": 6, "reaction": "cross_arms", "buzzer": "none", "comment": "komentar bebas hidup & natural juri 2 (nyautin penonton & juri 1!)" },
    { "score": 9, "reaction": "laugh_wild", "buzzer": "green", "comment": "komentar bebas hidup & natural juri 3 (nimbrung obrolan meja & penonton!)" }
  ]
}
Nilai reaction valid: "laugh", "laugh_wild", "giggle", "clap", "confused", "deadpan", "cross_arms", "shake_head", "facepalm", "shocked", "buzzer_red", "standing_ovation".
Nilai buzzer valid: "none", "green", "red".`;
}

function buildUserPrompt({ honorific, name, username, isVip, comment, keywords, angles, roster = [], intentInfo = null }) {
  const situationLine = intentInfo?.summary
    ? `KONTEKS SITUASI SEKARANG: [${intentInfo.intent}] ${intentInfo.summary}`
    : "";

  const customNotes = (roster || [])
    .map((j, idx) => (j.customPersonality ? `- ${j.name} (Kursi ${idx + 1}): "${j.customPersonality}"` : ""))
    .filter(Boolean);
  const customBlock = customNotes.length > 0
    ? `\n\nWATAK KUSTOM HOST (Hidupkan secara natural, jangan kaku/diulang persis):\n${customNotes.join("\n")}`
    : "";

  const stageHistoryBlock = recentStageTurns.length > 0
    ? `\n\nINGATAN OBROLAN PANGGUNG TERAKHIR (Gunakan kalau komentar sekarang nyambung / menjawab ronde sebelumnya!):\n${recentStageTurns
        .map((t, i) => `${i + 1}. ${t.speaker}: "${t.comment}" -> Reaksi juri: ${t.replies.map((r) => `${r.name} bilang "${r.comment}"`).join(" | ")}`)
        .join("\n")}`
    : "";

  const antiRepeatBlock = recentJudgeLines.length > 0
    ? `\n\nHINDARI MENGULANG PEMBUKAAN / GAYA KALIMAT DARI KOMENTAR TERAKHIR INI:\n${recentJudgeLines.slice(-6).map((l) => `- "${l}"`).join("\n")}`
    : "";

  return `Penonton yang barusan naik panggung: ${honorific} ${name} (@${username})${isVip ? " [PENONTON VIP SULTAN]" : ""}
Yang diucapkan penonton: "${comment}"
${situationLine}
Inspirasi alur interaksi giliran ini (bebas dikembangkan sealami mungkin!):
- ${roster[0]?.name || "Juri 1"}: ${angles[0]}
- ${roster[1]?.name || "Juri 2"}: ${angles[1]}
- ${roster[2]?.name || "Juri 3"}: ${angles[2]}${customBlock}${stageHistoryBlock}${antiRepeatBlock}

Berikan reaksi 3 juri yang benar-benar terasa hidup, cerdas, bebas, spontan, dan saling sahut-sahutan seperti manusia beneran dalam format JSON valid.`;
}

function parseJsonLoose(raw = "") {
  const txt = String(raw || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  const fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : txt;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("JSON tidak ditemukan");
  return JSON.parse(candidate.slice(start, end + 1));
}

async function callGemini({ systemPrompt, userPrompt, apiKey }) {
  if (!apiKey) throw new Error("Gemini API key kosong");
  // Live verified Gemini 3 / Flash-Lite models (old 1.5/2.0/2.5 retired with HTTP 404 for new keys)
  const models = [
    "gemini-3.1-flash-lite-preview",
    "gemini-3.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash"
  ];
  let lastErr = null;
  for (const model of models) {
    const attempt = async (opts = { withThinkingOff: true, withPenalties: false }) => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const generationConfig = {
        temperature: 1.0,
        maxOutputTokens: 1600,
        responseMimeType: "application/json"
      };
      if (opts.withThinkingOff) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }
      if (opts.withPenalties) {
        generationConfig.frequencyPenalty = 0.55;
        generationConfig.presencePenalty = 0.55;
      }
      const res = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(9000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig
        })
      });
      if (!res.ok) {
        if (res.status === 400 && opts.withThinkingOff) {
          return attempt({ withThinkingOff: false, withPenalties: false });
        }
        if (res.status === 429 || res.status === 403) geminiCooldownUntil = Date.now() + 3 * 60 * 1000;
        throw new Error(`Gemini HTTP ${res.status} (${model})`);
      }
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts.map((p) => (p && !p.thought && typeof p.text === "string" ? p.text : "")).join("") || parts?.[0]?.text || "";
      return { parsed: parseJsonLoose(text), source: `gemini:${model}` };
    };
    try {
      return await attempt({ withThinkingOff: true, withPenalties: false });
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Gemini gagal");
}

const DEPRECATED_GROQ_MODELS = /^(?:llama-3\.3-70b-versatile|llama-3\.1-8b-instant|llama3-|mixtral-|gemma2-)/i;

async function callGroq({ systemPrompt, userPrompt, apiKey, model }) {
  if (!apiKey) throw new Error("Groq API key kosong");
  const customValid =
    model &&
    !/^gemini|^gpt-4|^o[134]/i.test(model) &&
    !DEPRECATED_GROQ_MODELS.test(model) &&
    model !== "openai/gpt-oss-20b"
      ? model
      : null;

  // Live verified Groq backup models (gpt-oss-120b first for highest IQ & pure Indonesian; qwen last as backup):
  const candidates = [
    customValid,
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b"
  ].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i);

  let lastErr = null;
  for (const chosen of candidates) {
    const attempt = async (withExtras = true) => {
      const isGptOss = /gpt-oss/i.test(chosen);
      const body = {
        model: chosen,
        temperature: 1.0,
        max_tokens: 1600,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `${userPrompt}\nOutput JSON valid SAJA tanpa markdown.` }
        ]
      };
      if (isGptOss) {
        body.reasoning_effort = "low";
      }
      if (withExtras && !isGptOss) {
        body.frequency_penalty = 0.45;
        body.presence_penalty = 0.45;
      }

      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        signal: AbortSignal.timeout(8500),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        if (res.status === 400 && withExtras) return attempt(false);
        if (res.status === 429 || res.status === 401) groqCooldownUntil = Date.now() + 3 * 60 * 1000;
        throw new Error(`Groq HTTP ${res.status} (${chosen})`);
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content || "";
      return { parsed: parseJsonLoose(content), source: `groq:${chosen}` };
    };
    try {
      return await attempt(true);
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
    signal: AbortSignal.timeout(7000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: chosen,
      temperature: 1.0,
      frequency_penalty: 0.45,
      presence_penalty: 0.45,
      max_tokens: 1400,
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

function finalizeAiOutput(parsed, { comment, nickname, username, gender, honorific, bonusScore = 0, source, config = {}, keywords = [], intentInfo = null }) {
  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const resolvedIntent = intentInfo || detectCommentIntent(comment, roster);
  const isInteractiveDirect = ["praise_judge", "roast_judge", "riddle_unanswered", "question_advice", "casual_chat"].includes(resolvedIntent.intent);
  const splitRes = isInteractiveDirect
    ? { setup: String(comment || "").trim(), punchline: "" }
    : resolveVerifiedSplit(comment, parsed?.setup, parsed?.punchline);
  const { setup, punchline } = splitRes;
  const heuristicCheck = classifyIncomingJokeHeuristic(comment, roster);
  // Keep judge-directed interactions (praise/roast/riddles/advice) ON stage even if LLM flips isJoke to false!
  const isJoke = isInteractiveDirect
    ? true
    : (typeof parsed?.isJoke === "boolean" ? parsed.isJoke : heuristicCheck.isJoke);
  const kw = keywords[0] || "itu";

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
    const stripped = cleanSubtitleAndCapWords(safeCheck?.reply || "", 52);
    const fallbackByPersona = {
      receh: `Hahahaha! Aduh soal ${kw} itu kena banget sih di gue!`,
      gaul: `Gokil bro, jujur soal ${kw} ini valid abis!`,
      jutek: `Haaah... logika ${kw} barusan agak tipis sih menurut saya.`,
      absurd: `Hihihi, bisa-bisanya kepikiran soal ${kw} kayak gitu ya!`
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

  const displaySpeaker = `${honorific} ${cleanDisplayFirstName(nickname, username)}`.trim();
  recordJudgeLines(
    judges.map((j) => j.comment),
    {
      speaker: displaySpeaker,
      comment,
      intent: String(parsed?.intent || resolvedIntent.intent),
      replies: judges.map((j) => ({ name: j.name, comment: j.comment }))
    }
  );

  const calc = computeVerdictFromScores(judges.map((j) => j.score), bonusScore);
  const leadRaw = Number(parsed?.leadJudgeIndex);
  const leadJudgeIndex = Number.isInteger(leadRaw) && leadRaw >= 0 && leadRaw <= 2
    ? leadRaw
    : (resolvedIntent.targetJudgeIndex >= 0 ? resolvedIntent.targetJudgeIndex : (calc.verdictId === "roast_bubar" || calc.verdictId === "garing" ? 1 : 0));

  return {
    isJoke,
    intent: String(parsed?.intent || resolvedIntent.intent),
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
  const roster = resolveEffectiveAiJudges(config?.customAiJudges);
  const intentInfo = detectCommentIntent(comment, roster);
  const angles = pickThreeDistinctAngles(intentInfo, roster);

  if (config.aiProvider === "offline") {
    return evaluateOffline({ nickname, username, comment, gender, honorific, isVip, bonusScore, judgePresetId: config.judgePresetId, config });
  }

  const preset = JUDGE_SHOW_PRESETS.find((p) => p.id === config.judgePresetId) || JUDGE_SHOW_PRESETS[0];
  const systemPrompt = buildSystemPrompt({ config, preset, lang, angles });
  const userPrompt = buildUserPrompt({ honorific, name, username, isVip, comment, keywords, angles, roster, intentInfo });

  const providerOrder = [];
  const preferred = String(config.aiProvider || "auto").toLowerCase();
  const baseOrder = preferred === "auto"
    ? ["gemini", "groq", "openai"]
    : [preferred, "gemini", "groq", "openai"];
  for (const p of baseOrder) {
    if (["groq", "gemini", "openai"].includes(p) && !providerOrder.includes(p)) {
      providerOrder.push(p);
    }
  }

  const tStart = Date.now();
  for (const prov of providerOrder) {
    try {
      if (prov === "groq" && config.groqApiKey && Date.now() >= groqCooldownUntil) {
        const res = await callGroq({ systemPrompt, userPrompt, apiKey: config.groqApiKey, model: config.aiModel });
        console.log(`[AI LIVE] ${res.source} (${Date.now() - tStart}ms) intent=${intentInfo.intent}`);
        return finalizeAiOutput(res.parsed, { comment, nickname, username, gender, honorific, bonusScore, source: res.source, config, keywords, intentInfo });
      }
      if (prov === "gemini" && config.geminiApiKey && Date.now() >= geminiCooldownUntil) {
        const res = await callGemini({ systemPrompt, userPrompt, apiKey: config.geminiApiKey });
        console.log(`[AI LIVE] ${res.source} (${Date.now() - tStart}ms) intent=${intentInfo.intent}`);
        return finalizeAiOutput(res.parsed, { comment, nickname, username, gender, honorific, bonusScore, source: res.source, config, keywords, intentInfo });
      }
      if (prov === "openai" && config.openaiApiKey && Date.now() >= openaiCooldownUntil) {
        const res = await callOpenAI({ systemPrompt, userPrompt, apiKey: config.openaiApiKey, baseUrl: config.openaiBaseUrl, model: config.aiModel });
        console.log(`[AI LIVE] ${res.source} (${Date.now() - tStart}ms) intent=${intentInfo.intent}`);
        return finalizeAiOutput(res.parsed, { comment, nickname, username, gender, honorific, bonusScore, source: res.source, config, keywords, intentInfo });
      }
    } catch (err) {
      console.warn(`[AI ${prov} fallback]`, err?.message || err);
    }
  }

  return evaluateOffline({ nickname, username, comment, gender, honorific, isVip, bonusScore, judgePresetId: config.judgePresetId, config });
}
