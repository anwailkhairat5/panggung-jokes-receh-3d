// Strict TikTok LIVE Community Guidelines Safety & Anti-Restricted Moderation Filter (Client + Server Shared)
// Blocks/censors: SARA, Body Shaming, Profanity/Vulgarity, Online Gambling (Judol/Slot), & Off-Platform Transactions/Links.

function normalizeForScan(text = "") {
  return String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/4/g, "a")
    .replace(/0/g, "o")
    .replace(/[1!|]/g, "i")
    .replace(/3/g, "e")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/[@]/g, "a")
    .replace(/[$]/g, "s")
    .replace(/[_\-*.,/\\~`^+=()[\]{}<>?"':;]+/g, " ")
    .replace(/(.)\1{2,}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function compactForScan(normalized = "") {
  return normalized.replace(/\s+/g, "");
}

const SAFETY_RULES = [
  {
    category: "kata_kasar",
    label: "Kata Kasar / Vulgar",
    wordRegex: /\b(anjing|anjg|anj|babi|bangsat|bgst|bajingan|brengsek|tolol|tll|goblok|gblk|bego|idiot|dungu|kontol|kntl|memek|mmk|pepek|jembut|ngentot|entot|jancok|jancuk|asu|kampret|keparat|bacot|bacod|cocot|congok|cangkem|taik|tai|perek|lonte|pelacur|jalang|banci|bencong|mampus|modar|bunuh|bacok|bantai|tusuk|tikam|cekik|pecundang|stfu|fuck|fck|shit|bitch|asshole|bastard|moron|retard|sampah masyarakat|dasar sampah|ga guna|gak guna|nggak guna|tidak guna|beban keluarga|beban hidup)\b/i
  },
  {
    category: "body_shaming",
    label: "Penghinaan Fisik (Body Shaming)",
    wordRegex: /\b(gendut|gembrot|ndut|obesitas|bantet|cebol|pendek banget|kerempeng|kurus kering|tulang doang|pesek|tonggos|jenong|botak|pitak|ompong|buluk|dekil|kucel|jelek banget|muka jelek|muka aneh|muka kek|wajah jelek|item banget|ireng|hitam dekil|kulit dekil|cacat|bongkok|pincang|buta|tuli|bisu|autis|bau badan|bau ketek|burik|muka burik|komuk jelek)\b/i
  },
  {
    category: "sara_kebencian",
    label: "SARA / Ujaran Kebencian",
    wordRegex: /\b(kafir|murtad|penistaan|hina agama|agama sesat|zionis|israel|palestina|rasis|sara|cina komunis|pribumi|non pribumi|cino|aseng|komunis|pki|fpi|hti|teroris|radikal|prabowo|anies|ganjar|jokowi|gibran|fufufafa|megawati|pdip|gerindra|pilpres|pemilu|pilkada)\b/i
  },
  {
    category: "nsfw_asusila",
    label: "Konten Dewasa / Asusila",
    wordRegex: /\b(bikin anak|buat anak|sange|mesum|bokep|porno|porn|seks|sex|bugil|telanjang|coli|onani|masturbasi|tobrut|toket|tetek|payudara|open bo|vcs|wikwik|genjot|cabul|perkosa|rape|nude|horny|nafsu|birahi|desah|colmek|sepong|blowjob|dick|pussy|boobs|tits)\b/i
  },
  {
    category: "perjudian",
    label: "Promosi Perjudian (Judol / Slot)",
    wordRegex: /\b(judol|judi online|judi|slot gacor|slot online|situs slot|link slot|main slot|jp slot|gacor|maxwin|zeus gacor|gates of olympus|mahjong ways|togel|sbobet|casino|kasino|scatter|pragmatic|depo|withdraw|wd gacor|pola gacor|rtp live|situs resmi|bandar bola|parlay|pinjol|narkoba|sabu|ganja|bundir|bunuh diri|suicide)\b/i
  },
  {
    category: "transaksi_luar_aplikasi",
    label: "Ajakan Transaksi / Link di Luar Aplikasi",
    wordRegex: /(https?:\/\/|www\.|wa\.me|t\.me|bit\.ly|tinyurl|linktr\.ee|08[0-9]{7,}|628[0-9]{7,}|\.com\b|\.id\b|\.xyz\b|\.site\b|\.net\b|\b(whatsapp|chat wa|hubungi wa|nomor wa|no wa|dm ig|cek bio|link bio|klik bio|transfer|tf dana|tf ovo|kirim dana|gopay|shopeepay|qris|no rek|rekening|bca|bri|bni|mandiri|jual akun|beli akun|beli followers|jasa joki|top up murah|order lewat|beli di luar|telegram|tele me|open order|checkout di)\b)/i
  }
];

const COMPACT_BLOCKLIST = [
  "judol", "adminjudol", "slotgacor", "maxwin", "bokep", "ngentot",
  "kontol", "memek", "jancok", "jancuk", "bangsat", "anjing", "goblok",
  "bikinanak", "bunuhdiri", "openbo", "tfqris", "chatwa", "linkgacor",
  "bodyshaming", "mukajelek", "mukaburik", "kafir", "fufufafa"
];

export function checkIncomingComment(comment = "", nickname = "", username = "") {
  const rawComment = String(comment || "").trim();
  if (!rawComment) {
    return { safe: false, blocked: true, category: "empty", reason: "Komentar kosong" };
  }

  const norm = normalizeForScan(rawComment);
  const compact = compactForScan(norm);

  for (const rule of SAFETY_RULES) {
    if (rule.wordRegex.test(rawComment) || rule.wordRegex.test(norm)) {
      return {
        safe: false,
        blocked: true,
        category: rule.category,
        reason: `Diblokir moderasi LIVE: ${rule.label}`
      };
    }
  }

  for (const term of COMPACT_BLOCKLIST) {
    if (compact.includes(term)) {
      return {
        safe: false,
        blocked: true,
        category: "obfuscated_unsafe",
        reason: "Diblokir moderasi LIVE: Kata terlarang tersamarkan"
      };
    }
  }

  const normIdentity = normalizeForScan(`${nickname} ${username}`);
  const compactIdentity = compactForScan(normIdentity);
  for (const term of COMPACT_BLOCKLIST) {
    if (compactIdentity.includes(term)) {
      return {
        safe: false,
        blocked: true,
        category: "unsafe_username",
        reason: "Diblokir moderasi LIVE: Nama/username melanggar panduan"
      };
    }
  }

  return { safe: true, blocked: false, category: "clean", reason: "" };
}

export function censorUnsafeText(text = "") {
  const check = checkIncomingComment(text);
  if (check.safe) return String(text);
  return "[Komentar disaring oleh Moderasi Keamanan LIVE]";
}

const AI_HARSH_REGEX = /\b(bodoh|tolol|goblok|bego|gendut|gembrot|bantet|pesek|buluk|dekil|burik|jelek banget|cacat|ompong|botak|anjing|babi|bangsat|mampus|sampah|pecundang|judol|slot|gacor|maxwin|transfer|whatsapp|rekening|kafir|prabowo|anies|jokowi|gibran)\b/i;

const SAFE_AI_FALLBACKS = [
  "Wah menarik banget nih jokes-nya! Kreatif dan bikin suasana panggung makin hidup!",
  "Haha ada-ada saja plesetannya! Boleh juga idenya, langsung kita kasih skor ya!",
  "Keren banget keberaniannya naik panggung malam ini! Yuk kita lihat total nilainya!"
];

export function sanitizeAiResult(result, displayName = "Peserta", honorific = "Kak") {
  if (!result || typeof result !== "object") return result;
  const out = { ...result };

  const replyNorm = normalizeForScan(out.reply || "");
  if (!out.reply || AI_HARSH_REGEX.test(out.reply) || AI_HARSH_REGEX.test(replyNorm)) {
    const tpl = SAFE_AI_FALLBACKS[Math.floor(Math.random() * SAFE_AI_FALLBACKS.length)];
    out.reply = tpl.replace(/\{call\}/g, honorific || "Kak").replace(/\{name\}/g, displayName || "Peserta");
  }

  const reasonNorm = normalizeForScan(out.reason || "");
  if (out.reason && (AI_HARSH_REGEX.test(out.reason) || AI_HARSH_REGEX.test(reasonNorm))) {
    out.reason = "KOMEDI SERU!";
  }

  return out;
}
