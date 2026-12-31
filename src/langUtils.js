// Lightweight, Accurate Bilingual Language Detector (Indonesian <-> English) for LIVE Chat

const ID_WORDS = new Set([
  "saya", "aku", "ak", "gw", "gue", "gua", "w", "sy", "mau", "pengen", "ingin", "kerja", "bekerja",
  "lamar", "melamar", "ngelamar", "jadi", "menjadi", "bisa", "jago", "ahli", "punya", "ada",
  "bu", "ibu", "mbak", "mba", "pak", "bapak", "mas", "bang", "kak", "kakak", "min", "om", "tante",
  "gak", "ga", "nggak", "ngga", "enggak", "tidak", "tak", "tdk", "jangan", "jgn", "bukan",
  "tidur", "rebahan", "mager", "males", "malas", "kopi", "ngopi", "masak", "makan", "gaji", "kasbon",
  "kantor", "magang", "terima", "diterima", "tolak", "ditolak", "tolong", "dong", "nih", "sih",
  "banget", "bgt", "aja", "doang", "udah", "sudah", "belum", "blm", "lagi", "buat", "dari", "yang",
  "yg", "untuk", "utk", "ini", "itu", "sama", "sm", "dengan", "dgn", "kalau", "kalo", "kl", "biar",
  "supaya", "karena", "karna", "krn", "tapi", "tp", "atau", "dan", "di", "ke", "nya", "sini", "situ",
  "permisi", "halo", "hai", "selamat", "pagi", "siang", "sore", "malam", "terimakasih", "makasih",
  "ordal", "satpam", "maling", "nyuri", "curi", "berkas", "nyapu", "ngepel", "galau", "mantan",
  "boleh", "blh", "siap", "semangat", "gokil", "keren", "mantap", "anjay", "wkwk", "wkwkwk"
]);

const EN_WORDS = new Set([
  "i", "im", "i'm", "ive", "i've", "id", "i'd", "my", "me", "mine", "you", "your", "you're", "we", "our",
  "want", "wanna", "need", "hire", "hired", "fire", "fired", "job", "work", "working", "worker",
  "apply", "applying", "applicant", "interview", "resume", "experience", "skill", "skills", "salary",
  "money", "cash", "pay", "paid", "rich", "boss", "manager", "ceo", "intern", "internship", "office",
  "company", "position", "role", "please", "pls", "plz", "thanks", "thank", "hello", "hey", "hi",
  "bro", "bruh", "dude", "man", "sir", "maam", "ma'am", "miss", "mr", "mrs", "ms", "bestie",
  "can", "could", "will", "would", "should", "must", "have", "has", "had", "am", "is", "are", "was", "were",
  "be", "been", "being", "do", "does", "did", "don't", "dont", "cant", "can't", "wont", "won't",
  "the", "this", "that", "these", "those", "and", "but", "or", "because", "if", "when", "why", "how",
  "what", "who", "where", "very", "really", "super", "good", "great", "best", "pro", "expert", "master",
  "make", "making", "cook", "cooking", "coffee", "barista", "clean", "cleaning", "mop", "sweep",
  "sleep", "sleeping", "lazy", "nap", "steal", "stealing", "rob", "robbery", "crime", "police", "jail",
  "fly", "flying", "jump", "roof", "window", "fight", "punch", "annoying", "cry", "crying", "sad",
  "heartbroken", "girlfriend", "boyfriend", "single", "love", "marry", "coding", "developer", "engineer",
  "designer", "editor", "student", "degree", "graduate", "years", "fulltime", "parttime", "remote", "from", "with", "for", "about", "into", "just", "only", "here", "there", "now", "today"
]);

export function detectTextLanguage(text = "", fallback = "id") {
  const clean = String(text || "").toLowerCase().trim();
  if (!clean) return fallback;

  const tokens = clean.replace(/[^a-z'\s]/g, " ").split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return fallback;

  let idScore = 0;
  let enScore = 0;

  for (const tok of tokens) {
    if (ID_WORDS.has(tok)) idScore += 1.4;
    if (EN_WORDS.has(tok)) enScore += 1.2;
    // Indonesian affixes / slang indicators
    if (/^(ng|ny|meng|meny|ber|ter|di)[a-z]{3,}/.test(tok) && !EN_WORDS.has(tok)) idScore += 0.7;
    if (/(nya|kan|lah|kah|dong|banget)$/.test(tok) && tok.length >= 5) idScore += 0.9;
    // Strong English suffixes
    if (/(ing|tion|ment|ness|able|ible|ful|less|ous|'m|'re|'ve|'ll|n't)$/.test(tok) && tok.length >= 4 && !ID_WORDS.has(tok)) {
      enScore += 0.8;
    }
  }

  if (enScore >= 1.8 && enScore > idScore * 1.15) return "en";
  if (idScore >= 1.2 && idScore >= enScore) return "id";
  if (enScore > 0 && idScore === 0) return "en";
  return fallback;
}

export function resolveCommentLanguage(comment = "", languageMode = "auto") {
  const mode = String(languageMode || "auto").toLowerCase();
  if (mode === "en") return "en";
  if (mode === "id") return "id";
  return detectTextLanguage(comment, "id");
}
