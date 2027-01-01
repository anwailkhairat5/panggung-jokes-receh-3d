// Panggung Jokes Receh 3D — 3-Judge Character Specs, Theme Presets & Simulator Joke Bank

export const JUDGES_ROSTER = [
  {
    id: "juri_1",
    index: 0,
    avatarId: "bang_budi",
    name: "BANG BUDI",
    shortName: "Bang Budi",
    roleTitle: "Si Receh",
    archetype: "receh",
    gender: "male",
    badgeColor: "#f59e0b",
    ledColor: "#fbbf24",
    personality: "Persona A — Si Receh / Mudah Terhibur: Sangat gampang ketawa ngakak mendengar jokes receh, wajah ceria, sering ketawa lepas sampai tepuk meja.",
    defaultScoreBias: +1.7,
    elevenVoiceDefault: "pNInz6obpgDQGcFmaJgB",
    openaiVoiceDefault: "echo",
    edgeVoiceDefault: "id-ID-ArdiNeural"
  },
  {
    id: "juri_2",
    index: 1,
    avatarId: "bu_sinta",
    name: "BU SINTA",
    shortName: "Bu Sinta",
    roleTitle: "Juri Sarkas",
    archetype: "jutek",
    gender: "female",
    badgeColor: "#ef4444",
    ledColor: "#f43f5e",
    personality: "Persona C — Juri Jutek / Sarkas / Deadpan: Dingin, susah ketawa, sok kritis, ekspresi datar tapi sindirannya lucu dan cerdas.",
    defaultScoreBias: -1.4,
    elevenVoiceDefault: "cgSgspJ2msm6clMCkdW9",
    openaiVoiceDefault: "coral",
    edgeVoiceDefault: "id-ID-GadisNeural"
  },
  {
    id: "juri_3",
    index: 2,
    avatarId: "om_dika",
    name: "OM DIKA",
    shortName: "Om Dika",
    roleTitle: "Anak Gaul",
    archetype: "gaul",
    gender: "male",
    badgeColor: "#a855f7",
    ledColor: "#c084fc",
    personality: "Persona B — Anak Gaul / Hype Jaksel-Tongkrongan: Ramah, santai, ekspresif, selalu pakai bahasa gaul kekinian (jujurly, valid, vibes, no debat).",
    defaultScoreBias: +0.9,
    elevenVoiceDefault: "IKne3meq5aSn9XLyUdCD",
    openaiVoiceDefault: "ash",
    edgeVoiceDefault: "id-ID-ArdiNeural"
  }
];

// Judge Desk Visual Themes (Live-switchable in Settings!)
export const DESK_THEMES = {
  classic_gold: {
    label: "Klasik Mahoni & Emas (Default)",
    mahogany: "#5c2a1b",
    walnut: "#2a120b",
    top: "#1b1429",
    trim: "#d4af37",
    led: "#f59e0b"
  },
  cyber_neon: {
    label: "Cyber Neon Ungu & Cyan",
    mahogany: "#1e1b4b",
    walnut: "#0f172a",
    top: "#090d1f",
    trim: "#38bdf8",
    led: "#06b6d4"
  },
  royal_velvet: {
    label: "Royal Merah Beludru & Emas",
    mahogany: "#6b1223",
    walnut: "#380812",
    top: "#1c0910",
    trim: "#fbbf24",
    led: "#f43f5e"
  },
  midnight_ice: {
    label: "Midnight Silver & Biru Es",
    mahogany: "#1e293b",
    walnut: "#0f172a",
    top: "#0b1120",
    trim: "#cbd5e1",
    led: "#60a5fa"
  },
  studio_rose: {
    label: "Glam Rose Gold & Plum",
    mahogany: "#4a1942",
    walnut: "#260b23",
    top: "#1a0b1e",
    trim: "#f9a8d4",
    led: "#ec4899"
  }
};

// Selectable AI Bot Judge Personality Archetypes (4 Core Contrasting Personas + Legacy Aliases!)
export const AI_JUDGE_PERSONALITY_PRESETS = {
  receh: {
    label: "🤣 Persona A — Si Receh / Mudah Terhibur",
    defaultRole: "Si Receh",
    defaultEmotion: "giggle",
    scoreBias: +1.7,
    voiceTag: "[ngakak]",
    elevenTag: "[laughs]",
    promptDesc: "Si Receh / Mudah Terhibur: Sangat gampang ketawa ngakak mendengar jokes receh, wajah ceria, sering ketawa lepas sampai tepuk meja. Sisipkan tawa alami (Wkwkwk/Bengek/Hahaha) dan royal memberi nilai (7-10)."
  },
  gaul: {
    label: "😎 Persona B — Anak Gaul / Hype Jaksel",
    defaultRole: "Anak Gaul",
    defaultEmotion: "friendly",
    scoreBias: +0.9,
    voiceTag: "[nada gaul]",
    elevenTag: "",
    promptDesc: "Anak Gaul / Hype Jaksel-Tongkrongan: Ramah, santai, ekspresif, selalu pakai bahasa gaul kekinian (jujurly, valid banget bro, vibes-nya dapet, asli no debat). Antusias memberi nilai (6-10)."
  },
  jutek: {
    label: "🧐 Persona C — Juri Jutek / Sarkas / Deadpan",
    defaultRole: "Juri Sarkas",
    defaultEmotion: "deadpan",
    scoreBias: -1.4,
    voiceTag: "[nada datar sarkas]",
    elevenTag: "",
    promptDesc: "Juri Jutek / Sarkas / Deadpan: Dingin, susah ketawa, sok kritis, sindiran singkat cerdas tapi tetap lucu dan sopan (2-7)."
  },
  absurd: {
    label: "🤪 Persona D — Si Absurd / Bapak-Bapak Santai",
    defaultRole: "Si Absurd",
    defaultEmotion: "friendly",
    scoreBias: +0.4,
    voiceTag: "[nada santai nyengir]",
    elevenTag: "[giggles]",
    promptDesc: "Si Absurd / Bapak-Bapak Logat Santai: Menanggapi jokes receh dengan logika aneh, teori ngawur, atau candaan santai khas bapak-bapak (5-9)."
  },
  // Backwards-compatible aliases for older saved config.json files
  kritis: {
    label: "🧐 Persona C — Juri Jutek / Sarkas / Deadpan",
    canonical: "jutek",
    defaultRole: "Juri Sarkas",
    defaultEmotion: "deadpan",
    scoreBias: -1.4,
    voiceTag: "[nada datar sarkas]",
    elevenTag: "",
    promptDesc: "Juri Jutek / Sarkas / Deadpan: Dingin, susah ketawa, sok kritis, sindiran singkat cerdas tapi tetap lucu dan sopan (2-7)."
  },
  sarkas: {
    label: "🧐 Persona C — Juri Jutek / Sarkas / Deadpan",
    canonical: "jutek",
    defaultRole: "Juri Sarkas",
    defaultEmotion: "deadpan",
    scoreBias: -1.4,
    voiceTag: "[nada datar sarkas]",
    elevenTag: "",
    promptDesc: "Juri Jutek / Sarkas / Deadpan: Dingin, susah ketawa, sok kritis, sindiran singkat cerdas tapi tetap lucu dan sopan (2-7)."
  },
  kocak: {
    label: "😎 Persona B — Anak Gaul / Hype Jaksel",
    canonical: "gaul",
    defaultRole: "Anak Gaul",
    defaultEmotion: "friendly",
    scoreBias: +0.9,
    voiceTag: "[nada gaul]",
    elevenTag: "",
    promptDesc: "Anak Gaul / Hype Jaksel-Tongkrongan: Ramah, santai, ekspresif, selalu pakai bahasa gaul kekinian (jujurly, valid banget bro, vibes-nya dapet, asli no debat)."
  },
  genz: {
    label: "😎 Persona B — Anak Gaul / Hype Jaksel",
    canonical: "gaul",
    defaultRole: "Anak Gaul",
    defaultEmotion: "friendly",
    scoreBias: +0.9,
    voiceTag: "[nada gaul]",
    elevenTag: "",
    promptDesc: "Anak Gaul / Hype Jaksel-Tongkrongan: Ramah, santai, ekspresif, selalu pakai bahasa gaul kekinian (jujurly, valid banget bro, vibes-nya dapet, asli no debat)."
  },
  bijak: {
    label: "🤪 Persona D — Si Absurd / Bapak-Bapak Santai",
    canonical: "absurd",
    defaultRole: "Si Absurd",
    defaultEmotion: "friendly",
    scoreBias: +0.4,
    voiceTag: "[nada santai nyengir]",
    elevenTag: "[giggles]",
    promptDesc: "Si Absurd / Bapak-Bapak Logat Santai: Menanggapi jokes receh dengan logika aneh, teori ngawur, atau candaan santai khas bapak-bapak (5-9)."
  }
};

export function normalizeJudgePersonaKey(raw = "receh") {
  const k = String(raw || "receh").toLowerCase();
  const info = AI_JUDGE_PERSONALITY_PRESETS[k];
  if (!info) return "receh";
  return info.canonical || k;
}

export function resolveEffectiveAiJudges(customAiJudges = []) {
  const arr = Array.isArray(customAiJudges) ? customAiJudges : [];
  const coreOrder = ["receh", "jutek", "gaul", "absurd"];
  const usedDefaultPersonas = new Set();

  return JUDGES_ROSTER.map((base, idx) => {
    const ov = (arr[idx] && typeof arr[idx] === "object") ? arr[idx] : {};
    const hostExplicit = Boolean(ov.personalityPreset && AI_JUDGE_PERSONALITY_PRESETS[ov.personalityPreset]);
    let pKey = hostExplicit ? normalizeJudgePersonaKey(ov.personalityPreset) : normalizeJudgePersonaKey(base.archetype);

    // Anti-duplicate guard: never let 2 non-overridden seats share the same persona!
    if (!hostExplicit && usedDefaultPersonas.has(pKey)) {
      pKey = coreOrder.find((k) => !usedDefaultPersonas.has(k)) || pKey;
    }
    usedDefaultPersonas.add(pKey);

    const presetInfo = AI_JUDGE_PERSONALITY_PRESETS[pKey] || AI_JUDGE_PERSONALITY_PRESETS.receh;
    const gender = (ov.gender === "female" || ov.gender === "male") ? ov.gender : base.gender;
    const customPers = String(ov.customPersonality || "").trim();
    const fullPersonality = customPers ? `${presetInfo.promptDesc} Catatan khusus: ${customPers}` : presetInfo.promptDesc;
    const name = String(ov.name || base.name).trim() || base.name;
    const roleTitle = String(ov.roleTitle || base.roleTitle).trim() || presetInfo.defaultRole;
    const ap = (ov.appearance && typeof ov.appearance === "object") ? { ...ov.appearance } : {};
    ap.isFemale = gender === "female";
    ap.archetype = pKey;
    if (gender === "female") ap.hasMustache = false;
    if (!ap.defaultEmotion) ap.defaultEmotion = presetInfo.defaultEmotion || "friendly";

    return {
      ...base,
      index: idx,
      name,
      shortName: name,
      roleTitle,
      gender,
      avatarId: ov.avatarId || base.avatarId,
      badgeColor: ov.badgeColor || base.badgeColor,
      archetype: pKey,
      personalityPreset: pKey,
      defaultEmotion: ap.defaultEmotion,
      customPersonality: customPers,
      personality: fullPersonality,
      defaultScoreBias: presetInfo.scoreBias,
      appearance: ap
    };
  });
}

// 6 Selectable 3D Judge Character Avatars for Admin Live & Invited Web Guest Judges!
export const JUDGE_CHARACTER_CATALOG = [
  { id: "bang_budi",   label: "Bang Budi",    tag: "Batik • Kumis • Kacamata", emoji: "😄", color: "#f59e0b", archetype: "receh" },
  { id: "bu_sinta",    label: "Bu Sinta",     tag: "Blazer • Bob • Cat-Eye",   emoji: "🧐", color: "#ef4444", archetype: "kritis" },
  { id: "om_dika",     label: "Om Dika",      tag: "Jas Ungu • Rambut Spike",  emoji: "🤯", color: "#a855f7", archetype: "kocak" },
  { id: "raka_street", label: "Raka Komika",  tag: "Jaket Teal • Kacamata",    emoji: "😎", color: "#06b6d4", archetype: "kocak" },
  { id: "sari_glam",   label: "Sari Stand-Up",tag: "Blazer Rose • Ponytail",   emoji: "✨", color: "#ec4899", archetype: "receh" },
  { id: "boss_sultan", label: "Boss Sultan",  tag: "Tuksedo Emas • Mahkota",   emoji: "👑", color: "#eab308", archetype: "kritis" }
];

// Full 3D Character Customizer Options (Shared by Host SPA, /host, & /juri!)
const CUSTOMIZER_OUTFITS = [
  { id: "amber",   label: "Batik Emas",   primary: "#d97706", secondary: "#fef3c7", accent: "#fbbf24" },
  { id: "noir",    label: "Blazer Hitam", primary: "#1e1b2e", secondary: "#be123c", accent: "#f43f5e" },
  { id: "purple",  label: "Jas Ungu",     primary: "#7e22ce", secondary: "#fef9c3", accent: "#facc15" },
  { id: "teal",    label: "Jaket Cyan",   primary: "#0891b2", secondary: "#f0fdfa", accent: "#f59e0b" },
  { id: "rose",    label: "Glam Rose",    primary: "#be185d", secondary: "#fff1f2", accent: "#fde047" },
  { id: "sultan",  label: "Tuksedo VIP",  primary: "#1c1917", secondary: "#fef08a", accent: "#eab308" },
  { id: "emerald", label: "Jas Emerald",  primary: "#059669", secondary: "#ecfdf5", accent: "#34d399" },
  { id: "cobalt",  label: "Suit Biru",    primary: "#2563eb", secondary: "#eff6ff", accent: "#38bdf8" }
];

export const CUSTOMIZER_OPTIONS = {
  outfits: CUSTOMIZER_OUTFITS,
  outfitPalettes: CUSTOMIZER_OUTFITS,
  hairStyles: [
    { id: "quiff",    label: "Pompadour" },
    { id: "curly",    label: "Keriting" },
    { id: "spiky",    label: "Spike" },
    { id: "bob",      label: "Bob Salon" },
    { id: "ponytail", label: "Ponytail" }
  ],
  hairColors: [
    { id: "#1c1917", hex: "#1c1917", label: "Hitam" },
    { id: "#3b2314", hex: "#3b2314", label: "Coklat" },
    { id: "#b45309", hex: "#b45309", label: "Pirang" },
    { id: "#dc2626", hex: "#dc2626", label: "Merah" },
    { id: "#7c3aed", hex: "#7c3aed", label: "Ungu" },
    { id: "#0284c7", hex: "#0284c7", label: "Biru" },
    { id: "#e2e8f0", hex: "#e2e8f0", label: "Silver" },
    { id: "#ec4899", hex: "#ec4899", label: "Pink" }
  ],
  glassesStyles: [
    { id: "none",  label: "Tanpa Kacamata" },
    { id: "round", label: "Bulat" },
    { id: "cat",   label: "Cat-Eye" },
    { id: "cool",  label: "Sunglasses" }
  ],
  neckAccessories: [
    { id: "none",   label: "Polos" },
    { id: "bowtie", label: "Dasi Kupu" },
    { id: "tie",    label: "Dasi Formal" }
  ],
  accessories: [
    { id: "none",   label: "Polos",          glassesStyle: "none",  hasCrown: false, neckAccessory: "none" },
    { id: "round",  label: "Kacamata Bulat", glassesStyle: "round", hasCrown: false, neckAccessory: "bowtie" },
    { id: "cat",    label: "Kacamata Cat",   glassesStyle: "cat",   hasCrown: false, neckAccessory: "none" },
    { id: "cool",   label: "Sunglasses",     glassesStyle: "cool",  hasCrown: false, neckAccessory: "tie" },
    { id: "crown",  label: "Mahkota VIP",    glassesStyle: "none",  hasCrown: true,  neckAccessory: "bowtie" },
    { id: "sultan", label: "Mahkota+Kaca",   glassesStyle: "round", hasCrown: true,  neckAccessory: "tie" }
  ],
  defaultEmotions: [
    { id: "friendly", label: "😄 Ramah" },
    { id: "laugh",    label: "🤣 Ceria" },
    { id: "deadpan",  label: "🧐 Kritis" },
    { id: "shocked",  label: "🤯 Heboh" },
    { id: "confused", label: "🤔 Santuy" }
  ]
};

// Mandatory Step-1 Expression Buttons (kept for optional quick reaction pad / backwards compatibility)
export const JUDGE_EXPRESSION_BUTTONS = [
  { id: "laugh_wild",       emoji: "🤣", icon: "🤣", label: "Ngakak" },
  { id: "clap",             emoji: "👏", icon: "👏", label: "Tepuk Tangan" },
  { id: "standing_ovation", emoji: "🤩", icon: "🤩", label: "Standing!" },
  { id: "confused",         emoji: "🤔", icon: "🤔", label: "Bingung" },
  { id: "facepalm",         emoji: "🤦", icon: "🤦", label: "Tepok Jidat" },
  { id: "cross_arms",       emoji: "😐", icon: "😐", label: "Garing / X" }
];

// v7.1 Automatic Score -> Expressive Judge Animation Mapping (Zero Manual Expression Click!)
export function mapScoreToJudgeExpression(score) {
  const s = Math.max(1, Math.min(10, Math.round(Number(score) || 5)));
  if (s <= 3) {
    return {
      tier: "garing",
      reaction: s <= 2 ? "facepalm" : "cross_arms",
      buzzer: s <= 2 ? "red" : null,
      label: s <= 2 ? "🤦 Tepok Jidat / Garing!" : "😐 Cemberut / Garing"
    };
  }
  if (s <= 6) {
    return {
      tier: "flat",
      reaction: s === 6 ? "confused" : "shake_head",
      buzzer: null,
      label: "🤔 Datar / Bingung"
    };
  }
  if (s <= 8) {
    return {
      tier: "good",
      reaction: "smile_nod",
      buzzer: null,
      label: "😊 Senyum Lebar / Angguk Puas"
    };
  }
  return {
    tier: "epic",
    reaction: s === 10 ? "standing_ovation" : "laugh_wild",
    buzzer: "green",
    label: s === 10 ? "🤩 Standing Ovation / Ngakak!" : "🤣 Ngakak / Heboh!"
  };
}

// v8.37 Custom BGM & SFX Slot Registry — 31 Customizable Slots (BGM + Comedy + Stage/Follow + 9 Gift Tiers!)
export const AUDIO_EVENT_SLOTS = [
  // BGM
  { id: "bgm_menu",              category: "bgm", group: "bgm",    icon: "🏠", label: "BGM Main Menu" },
  { id: "bgm_club",              category: "bgm", group: "bgm",    icon: "🎷", label: "BGM Panggung LIVE" },
  // Komedi & Reaksi
  { id: "laugh_crowd",           category: "sfx", group: "comedy", icon: "😂", label: "Ketawa Penonton" },
  { id: "cricket_garing",        category: "sfx", group: "comedy", icon: "🦗", label: "Jangkrik / Garing" },
  { id: "ba_dum_tss",            category: "sfx", group: "comedy", icon: "🥁", label: "Ba-Dum-Tss (Rimshot)" },
  { id: "applause",              category: "sfx", group: "comedy", icon: "👏", label: "Tepuk Tangan" },
  { id: "drum_roll",             category: "sfx", group: "comedy", icon: "🪘", label: "Drum Roll (Tegang)" },
  { id: "airhorn_mlg",           category: "sfx", group: "comedy", icon: "📯", label: "Airhorn / Hype Horn" },
  { id: "sad_trombone",          category: "sfx", group: "comedy", icon: "🎺", label: "Sad Trombone (Womp-Womp)" },
  { id: "vine_boom",             category: "sfx", group: "comedy", icon: "💥", label: "Vine Boom / Plot Twist" },
  { id: "crowd_gasp",            category: "sfx", group: "comedy", icon: "😱", label: "Penonton Kaget (Gasp!)" },
  { id: "crowd_boo",             category: "sfx", group: "comedy", icon: "👎", label: "Penonton Soraki (Booo!)" },
  { id: "record_scratch",        category: "sfx", group: "comedy", icon: "💿", label: "Record Scratch (Stop!)" },
  { id: "bruh_bonk",             category: "sfx", group: "comedy", icon: "🔨", label: "Bonk / Kartun Kepentok" },
  { id: "cash_register",         category: "sfx", group: "comedy", icon: "💰", label: "Cha-Ching! (Koin Sultan)" },
  // Panggung, Buzzer & Follow
  { id: "follow_alert",          category: "sfx", group: "stage",  icon: "👤", label: "Notifikasi Follow Baru" },
  { id: "golden_siren",          category: "sfx", group: "stage",  icon: "🏆", label: "Golden Buzzer / Piala" },
  { id: "sultan_overdrive",      category: "sfx", group: "stage",  icon: "💎", label: "Sultan Takeover" },
  { id: "buzzer_red",            category: "sfx", group: "stage",  icon: "🔴", label: "Buzzer Merah" },
  { id: "buzzer_green",          category: "sfx", group: "stage",  icon: "🟢", label: "Buzzer Hijau / Setuju" },
  { id: "tomato_splat",          category: "sfx", group: "stage",  icon: "🍅", label: "Lempar Tomat" },
  // Gift Umum + 9 Tingkatan Gift Berbeda (1 Koin s/d 500++ Koin)
  { id: "gift_alert",            category: "sfx", group: "gift",   icon: "🎁", label: "Gift Umum (Default Semua Gift)" },
  { id: "gift_tier_skip_1",      category: "sfx", group: "gift",   icon: "🌹", label: "Gift 1–4 Koin (Rose / Salip +1)" },
  { id: "gift_tier_skip_5",      category: "sfx", group: "gift",   icon: "🔥", label: "Gift 5–9 Koin (Salip +5)" },
  { id: "gift_tier_skip_20",     category: "sfx", group: "gift",   icon: "⚡", label: "Gift 10–29 Koin (Boost +20)" },
  { id: "gift_tier_vip_top1",    category: "sfx", group: "gift",   icon: "👑", label: "Gift 30–49 Koin (Auto VIP #1)" },
  { id: "gift_tier_vip_aura",    category: "sfx", group: "gift",   icon: "✨", label: "Gift 50–99 Koin (VIP Aura)" },
  { id: "gift_tier_auto_golden", category: "sfx", group: "gift",   icon: "🏆", label: "Gift 100–199 Koin (Auto Golden 10)" },
  { id: "gift_tier_queue_nuke",  category: "sfx", group: "gift",   icon: "💥", label: "Gift 200–399 Koin (Reset Antrean)" },
  { id: "gift_tier_stage_king",  category: "sfx", group: "gift",   icon: "👑", label: "Gift 400–499 Koin (Stage Takeover)" },
  { id: "gift_tier_sultan_god",  category: "sfx", group: "gift",   icon: "💎", label: "Gift 500++ Koin (Sultan God Tier)" }
];

// Exact 9-Tier Cumulative Gift Coin Privilege System (+1 to 500++ Sultan God Tier Overdrive!)
export const GIFT_COIN_TIERS = [
  { min: 500, id: "sultan_god",   label: "500++ SULTAN OVERDRIVE", rankJump: 9999, autoTop1: true,  resetQueue: true,  forceGolden10: true,  spotlightAura: true,  stageTakeover: true,  godTier: true,  color: "#fde047", badge: "👑💎 SULTAN GOD TIER" },
  { min: 400, id: "stage_king",   label: "400+ STAGE TAKEOVER",    rankJump: 9999, autoTop1: true,  resetQueue: true,  forceGolden10: true,  spotlightAura: true,  stageTakeover: true,  godTier: false, color: "#f59e0b", badge: "👑 STAGE TAKEOVER" },
  { min: 200, id: "queue_nuke",   label: "200+ RESET ANTREAN 0",   rankJump: 9999, autoTop1: true,  resetQueue: true,  forceGolden10: true,  spotlightAura: true,  stageTakeover: false, godTier: false, color: "#ec4899", badge: "💥 RESET ANTREAN #1" },
  { min: 100, id: "auto_golden",  label: "100+ AUTO GOLDEN 10/10", rankJump: 9999, autoTop1: true,  resetQueue: false, forceGolden10: true,  spotlightAura: true,  stageTakeover: false, godTier: false, color: "#fbbf24", badge: "🏆 AUTO GOLDEN 10" },
  { min: 50,  id: "vip_aura",     label: "50+ VIP SPOTLIGHT AURA", rankJump: 9999, autoTop1: true,  resetQueue: false, forceGolden10: false, spotlightAura: true,  stageTakeover: false, godTier: false, color: "#a855f7", badge: "✨ VIP AURA #1" },
  { min: 30,  id: "vip_top1",     label: "30+ AUTO PESERTA #1",    rankJump: 9999, autoTop1: true,  resetQueue: false, forceGolden10: false, spotlightAura: false, stageTakeover: false, godTier: false, color: "#38bdf8", badge: "👑 VIP #1" },
  { min: 10,  id: "skip_20",      label: "10+ SKIP 20 ANTREAN",    rankJump: 20,   autoTop1: false, resetQueue: false, forceGolden10: false, spotlightAura: false, stageTakeover: false, godTier: false, color: "#22d3ee", badge: "⚡ BOOST +20" },
  { min: 5,   id: "skip_5",       label: "5+ SALIP 5 POSISI",      rankJump: 5,    autoTop1: false, resetQueue: false, forceGolden10: false, spotlightAura: false, stageTakeover: false, godTier: false, color: "#34d399", badge: "🔥 SALIP +5" },
  { min: 1,   id: "skip_1",       label: "1+ SALIP 1 POSISI",      rankJump: 1,    autoTop1: false, resetQueue: false, forceGolden10: false, spotlightAura: false, stageTakeover: false, godTier: false, color: "#fb923c", badge: "🪙 SALIP +1" }
];

export function resolveGiftCoinTier(totalCoins = 0) {
  const c = Math.max(0, Math.floor(Number(totalCoins || 0)));
  for (const t of GIFT_COIN_TIERS) {
    if (c >= t.min) return t;
  }
  return null;
}

export const JUDGE_SHOW_PRESETS = [
  {
    id: "trio_komedi",
    label: "Trio Komedi Klasik (Default)",
    description: "Bang Budi (Receh), Bu Sinta (Kritis), Om Dika (Kocak)",
    systemHint: "Bang Budi mudah ngakak dan suka plesetan bapak-bapak; Bu Sinta tegas, kritis, dan deadpan elegan; Om Dika super heboh, dramatis, dan tak terduga."
  },
  {
    id: "bapak_bapak",
    label: "Mode Bapak-Bapak Komplek",
    description: "Semua juri ekstra demen plesetan & tebak-tebakan receh",
    systemHint: "Ketiga juri sedang dalam mood ronda komplek santai — lebih apresiatif pada plesetan klasik tapi Bu Sinta tetap menyindir halus dengan lucu."
  },
  {
    id: "roast_santai",
    label: "Mode Komika Stand-Up (Kritis & Tajam)",
    description: "Standar lebih tinggi, banyak momen krik-krik & buzzer merah lucu",
    systemHint: "Ketiga juri menilai seperti panggung kompetisi stand-up comedy — joke klise langsung dapat komentar pedas lucu tapi tetap 100% sopan & aman TikTok LIVE."
  },
  {
    id: "warkop_malam",
    label: "Mode Tongkrongan Warkop",
    description: "Santai, akrab, penuh candaan hangat ala kopi malam",
    systemHint: "Gaya komentar santai, akrab, pakai bahasa tongkrongan Indonesia sehari-hari yang ramah dan mengundang tawa."
  }
];

export const SIMULATOR_JOKE_SAMPLES = [
  {
    label: "🐟 Ikan yang bisa berhenti",
    nickname: "Budi Santuy",
    username: "budisantuy99",
    gender: "male",
    comment: "Ikan apa yang paling sering berhenti di lampu merah? Ikan... pause!"
  },
  {
    label: "🐔 Ayam yang bikin kaget",
    nickname: "Nadia Cute",
    username: "nadiacute_",
    gender: "female",
    comment: "Kenapa ayam kalau berkokok matanya merem? Karena dia sudah hafal liriknya!"
  },
  {
    label: "🚪 Pintu paling kuat",
    nickname: "Raka Goks",
    username: "rakagoks",
    gender: "male",
    comment: "Pintu apa yang didorong sepuluh orang nggak kebuka-buka? Pintu yang tulisannya TARIK!"
  },
  {
    label: "☕ Kopi paling sedih",
    nickname: "Sari Kopi",
    username: "sarikopi24",
    gender: "female",
    comment: "Kopi apa yang paling menyakitkan? Kopi-lih dia daripada aku..."
  },
  {
    label: "🦒 Jerapah masuk kulkas",
    nickname: "Dimas Receh",
    username: "dimasreceh",
    gender: "male",
    comment: "Hewan apa yang paling kaya sedunia? Ber-uang!"
  },
  {
    label: "🎸 Garing Parah (Tes Krik-Krik)",
    nickname: "Agus Polos",
    username: "aguspolos",
    gender: "male",
    comment: "Kenapa meja punya empat kaki? Soalnya kalau punya sayap namanya burung..."
  },
  {
    label: "🍅 Super Garing (Tes Buzzer)",
    nickname: "Doni Random",
    username: "donirandom",
    gender: "male",
    comment: "Batu apa yang nggak bisa ngomong? Ya batu biasa lah."
  },
  {
    label: "🏆 Sate paling sopan",
    nickname: "Rina Ketawa",
    username: "rinaketawa",
    gender: "female",
    comment: "Sate apa yang selalu minta maaf duluan? Sate-lah sekian lama aku salah!"
  }
];

export const SIMULATOR_AVATAR_PRESETS = [
  { label: "Preset 1 (Komedian Neon)", url: "" },
  { label: "Preset 2 (DiceBear Adventurer)", url: "https://api.dicebear.com/9.x/adventurer/png?seed=BudiKomedi&size=256" },
  { label: "Preset 3 (DiceBear Lorelei)", url: "https://api.dicebear.com/9.x/lorelei/png?seed=NadiaStandup&size=256" },
  { label: "Preset 4 (DiceBear Fun Emoji)", url: "https://api.dicebear.com/9.x/fun-emoji/png?seed=RakaReceh&size=256" }
];

export const VERDICT_META = {
  golden_receh: {
    id: "golden_receh",
    title: "GOLDEN RECEH!",
    subtitle: "NGAKAK PARAH — RAJA KOMEDI!",
    color: "#fbbf24",
    badgeBg: "linear-gradient(135deg, #f59e0b, #fde047)",
    broll: "golden_trophy"
  },
  receh_boleh: {
    id: "receh_boleh",
    title: "RECEH TAPI BOLEH!",
    subtitle: "LUMAN NGAKAK, MASUK AKAL!",
    color: "#34d399",
    badgeBg: "linear-gradient(135deg, #059669, #34d399)",
    broll: "none"
  },
  garing: {
    id: "garing",
    title: "KRIK... KRIK... GARING!",
    subtitle: "JANGKRIK IKUT BINGUNG!",
    color: "#38bdf8",
    badgeBg: "linear-gradient(135deg, #0284c7, #38bdf8)",
    broll: "desert_garing"
  },
  roast_bubar: {
    id: "roast_bubar",
    title: "BUZZER MERAH! BUBAR!",
    subtitle: "TERLALU GARING — KENA ROAST!",
    color: "#fb7185",
    badgeBg: "linear-gradient(135deg, #dc2626, #fb7185)",
    broll: "tomato_arena"
  }
};

function capFirst(s = "") {
  const str = String(s || "").trim();
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : "";
}

function formatSetupPunctuation(setup = "", isQuestion = false) {
  let s = String(setup || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = capFirst(s);
  if (isQuestion) {
    return `${s.replace(/[.,!?;:\s]+$/, "")}?`;
  }
  if (/[?!]$/.test(s) || /\.\.\.$/.test(s)) return s;
  return `${s.replace(/[,;:\s.]+$/, "")}...`;
}

function formatPunchlinePunctuation(punchline = "") {
  let p = String(punchline || "").replace(/\s+/g, " ").trim();
  if (!p) return "";
  p = capFirst(p);
  if (/[?!]$/.test(p)) return p;
  return `${p.replace(/[,;:\s.]+$/, "")}!`;
}

// Situational & Social Context Classifier:
// Understands whether a viewer is praising a judge, roasting/teasing a judge,
// asking an unanswered riddle (judges should GUESS!), asking a question / venting / seeking advice,
// casually chatting with the judges, or delivering a real stand-up joke / pantun!
export function detectCommentIntent(rawText = "", roster = JUDGES_ROSTER) {
  const clean = String(rawText || "").replace(/\s+/g, " ").trim();
  const low = clean.toLowerCase();
  const effectiveRoster = Array.isArray(roster) && roster.length > 0 ? roster : JUDGES_ROSTER;

  // 1) Detect ALL judges explicitly addressed by viewer (supports custom renamed judges & mixed praise+roast!)
  const matchedJudges = [];
  const stopTitles = new Set(["bang", "bu", "ibu", "om", "pak", "mas", "mbak", "kak", "juri", "si", "mr", "ms", "host"]);

  for (let i = 0; i < effectiveRoster.length; i++) {
    const j = effectiveRoster[i];
    const fullName = String(j?.name || "").trim();
    if (!fullName) continue;
    const fullLow = fullName.toLowerCase();
    const tokens = fullLow.split(/\s+/).filter((t) => t.length >= 3 && !stopTitles.has(t));
    const aliases = [fullLow, ...tokens];
    if (i === 0) aliases.push("juri 1", "juri satu", "juri kiri", "j1");
    if (i === 1) aliases.push("juri 2", "juri dua", "juri tengah", "j2");
    if (i === 2) aliases.push("juri 3", "juri tiga", "juri kanan", "j3");
    if (j.gender === "female") aliases.push("juri cewek", "juri cewe", "juri wanita", "mbak juri", "ibu juri", "bu juri");

    const hit = aliases.some((alias) => {
      if (!alias || alias.length < 2) return false;
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(low);
    });
    if (hit) {
      matchedJudges.push({ index: i, name: fullName });
    }
  }

  const targetJudgeIndex = matchedJudges.length > 0 ? matchedJudges[0].index : -1;
  const targetJudgeName = matchedJudges.length > 0 ? matchedJudges[0].name : "";
  const mentionedNamesText = matchedJudges.map((m) => m.name).join(" & ");
  const mentionsAnyJudge = matchedJudges.length > 0 || /\b(?:juri|juri2|juri-juri|para\s+juri|kalian|panel|meja\s+juri|kalian\s+bertiga)\b/i.test(low);

  // Check if text is clearly a classic pantun or explicit Q&A riddle (don't let a normal comma block social intents!)
  const split = splitJokeSetupPunchline(clean);
  const hasTwoPartPunch = Boolean(split.punchline && split.punchline.length >= 3);
  const isClassicPantun = /\b(?:ikan\s+hiu|jalan[\s-]jalan\s+ke|buah\s+duku|buah\s+mangga|beli\s+\w+\s+di|makan\s+\w+\s+sama|cakep)\b/i.test(low);
  const isExplicitRiddleWithAnswer = Boolean(
    hasTwoPartPunch &&
    (/\?/.test(split.setup) || /\b(?:karena|krn|soalnya|sebab|jawabannya|jawab:)\b/i.test(split.punchline)) &&
    !mentionsAnyJudge
  );

  const praiseRe = /\b(?:cantik|ganteng|cakep|manis|keren|kece|baik\s+banget|ramah|ngefans|fans|idol|idola|sayang|gemes|lucu\s+banget\s+juri|senyum(?:nya)?|gaya\s+rambut|bajunya\s+bagus|outfit|batiknya|blazernya|pinter|pintar|cerdas|asik|seru\s+banget|the\s+best|terbaik|juara\s+banget|suka\s+sama|jatuh\s+cinta|naksir|bikin\s+salting|manis\s+banget|keren\s+banget|gokil\s+juri|jago\s+banget)\b/i;
  const roastRe = /\b(?:galak|jutek|pelit|garing|sok\s+\w+|baper|tua|gendut|botak|kumis|kacamata(?:nya)?\s+(?:miring|tebel|aneh)|aneh|nggak\s+jelas|gak\s+jelas|ga\s+jelas|cemberut|marah\s+mulu|serem|ibu\s+kos|bapak\s+kos|pelit\s+nilai|curang|kaku|robot|kayak\s+ai|bot\s+ya|ai\s+ya|ngaco|ngawur|tidur|ngantuk|jelek|lebay|cringe|rese|nyebelin|sombong|muka\s+datar|nggak\s+bisa\s+ketawa|ga\s+bisa\s+ketawa|kurang\s+tidur|malah\s+ngelawak|gaje)\b/i;

  // 2A) Mixed Praise + Roast directed at judges in the SAME message!
  if (mentionsAnyJudge && praiseRe.test(low) && roastRe.test(low) && !isClassicPantun) {
    return {
      intent: "praise_judge",
      targetJudgeIndex,
      targetJudgeName: mentionedNamesText || "Para Juri",
      matchedJudges,
      directedAtAllJudges: matchedJudges.length !== 1,
      summary: `Penonton barusan MEMUJI sekaligus MENYINDIR langsung ke ${mentionedNamesText || "para juri"} (BUKAN jokes biasa!). Setiap juri yang disebut WAJIB bereaksi personal sesuai apakah dia dipuji atau kena sindir!`
    };
  }

  // 2B) Praise / Flattery / Compliment directed at a judge (or all judges)
  if (mentionsAnyJudge && praiseRe.test(low) && !isClassicPantun && !isExplicitRiddleWithAnswer) {
    return {
      intent: "praise_judge",
      targetJudgeIndex,
      targetJudgeName: targetJudgeName || "Para Juri",
      matchedJudges,
      directedAtAllJudges: targetJudgeIndex < 0,
      summary: targetJudgeName
        ? `Penonton sedang MEMUJI / MENGGOMBAL langsung ke ${targetJudgeName} (BUKAN melempar jokes!).`
        : "Penonton sedang MEMUJI para juri langsung (BUKAN melempar jokes!)."
    };
  }

  // 3) Teasing / Roasting / Playful Criticism directed at a judge (or all judges)
  if (mentionsAnyJudge && roastRe.test(low) && !isClassicPantun && !isExplicitRiddleWithAnswer) {
    return {
      intent: "roast_judge",
      targetJudgeIndex,
      targetJudgeName: targetJudgeName || "Para Juri",
      matchedJudges,
      directedAtAllJudges: targetJudgeIndex < 0,
      summary: targetJudgeName
        ? `Penonton sedang MENYINDIR / NGE-ROAST langsung ke ${targetJudgeName} (BUKAN jokes tentang hal lain!).`
        : "Penonton sedang MENYINDIR / NGE-ROAST para juri langsung (BUKAN jokes biasa!)."
    };
  }

  // 4) Unanswered Riddle / Tebak-Tebakan (viewer asks a riddle expecting judges to GUESS!)
  const riddleQuestionRe = /\b(?:hewan\s+apa|ikan\s+apa|buah\s+apa|kota\s+apa|negara\s+apa|sayur\s+apa|artis\s+apa|benda\s+apa|makanan\s+apa|minuman\s+apa|pintu\s+apa|sapi\s+apa|ayam\s+apa|kucing\s+apa|kuda\s+apa|burung\s+apa|orang\s+apa|mobil\s+apa|uang\s+apa|apa\s+bedanya|apa\s+persamaannya|tebak\s+dong|coba\s+tebak|([a-z]+)[,\s]+\1\s+apa)\b/i;
  const whyNoAnswerRe = /^(?:kenapa|mengapa|knp)\s+.{6,}$/i;
  const hasAnswerWord = /\b(?:karena|krn|soalnya|sebab|jawabannya|jawab:|ya\s+itu|yaitu)\b/i.test(low);
  if (!hasTwoPartPunch && !hasAnswerWord && (riddleQuestionRe.test(low) || (whyNoAnswerRe.test(low) && !/\b(?:juri|kalian|aku|gue|gw)\b/i.test(low)))) {
    return {
      intent: "riddle_unanswered",
      targetJudgeIndex,
      targetJudgeName,
      matchedJudges,
      directedAtAllJudges: true,
      summary: "Penonton melempar TEBAK-TEBAKAN TANPA JAWABAN! Juri WAJIB mencoba MENEBAK jawabannya secara kocak & bertanya balik apa jawaban aslinya."
    };
  }

  // 5) Real Question / Curhat / Asking Advice or Solutions (allow conversational commas!)
  const adviceOrQuestionRe = /\b(?:kasih\s+saran|minta\s+saran|kasih\s+solusi|minta\s+solusi|solusinya|saran\s+dong|tips\s+dong|minta\s+tips|minta\s+pendapat|gimana\s+cara|bagaimana\s+cara|cara\s+biar|biar\s+semangat|gimana\s+dong|enaknya\s+gimana|menurut\s+(?:juri|kalian|bang|bu|om|mas|kamu)|enaknya\s+(?:makan|ngapain|beli|kemana)|lagi\s+galau|galau|curhat|diputusin|putus\s+cinta|dighosting|ghosting|ditolak\s+gebetan|lagi\s+sedih|lagi\s+pusing|pusing\s+mikirin|lagi\s+stres|stres\s+kerja|capek\s+kerja|capek\s+kuliah|lagi\s+capek|bingung\s+mau|lagi\s+bingung|butuh\s+motivasi|rekomendasi|udah\s+makan|sudah\s+makan|lagi\s+ngapain|kalian\s+lagi|kalian\s+akur|boleh\s+nanya|mau\s+nanya|tanya\s+dong)\b/i;
  if (!isClassicPantun && !isExplicitRiddleWithAnswer && (adviceOrQuestionRe.test(low) || (mentionsAnyJudge && /\?$/.test(clean)))) {
    return {
      intent: "question_advice",
      targetJudgeIndex,
      targetJudgeName: targetJudgeName || "Para Juri",
      matchedJudges,
      directedAtAllJudges: targetJudgeIndex < 0,
      summary: "Penonton sedang BERTANYA / CURHAT / MINTA SOLUSI ke juri (BUKAN jokes!). Jawab dengan tulus, nyambung, kocak & solutif seperti manusia asli."
    };
  }

  // 6) Friendly substantive chat directed straight at a judge
  if (mentionsAnyJudge && !hasTwoPartPunch && !isClassicPantun && clean.split(/\s+/).length <= 12) {
    const hasComedyCue = /\b(?:kayak|seperti|ibarat|ternyata|padahal|tapi\s+malah|ujung[\s-]ujungnya|beda(?:nya)?)\b/i.test(low);
    if (!hasComedyCue) {
      return {
        intent: "casual_chat",
        targetJudgeIndex,
        targetJudgeName: targetJudgeName || "Para Juri",
        directedAtAllJudges: targetJudgeIndex < 0,
        summary: targetJudgeName
          ? `Penonton sedang NGOBROL / MENYAPA langsung ke ${targetJudgeName}. Balas akrab dan hidup seperti host acara LIVE beneran!`
          : "Penonton sedang NGOBROL SANTAI dengan para juri. Balas hangat, lucu, dan ajak interaksi!"
      };
    }
  }

  return {
    intent: "joke_or_pantun",
    targetJudgeIndex,
    targetJudgeName,
    directedAtAllJudges: false,
    summary: "Penonton melempar JOKES / PANTUN / KOMEDI untuk dinilai dan dikomentari secara hidup."
  };
}

// Fast 0ms Smart Indonesian Joke / Pantun / Tebak-Tebakan / Interactive Judge Classifier (for Auto-Filter onlyJokesMode!)
export function classifyIncomingJokeHeuristic(rawText = "", roster = JUDGES_ROSTER) {
  const clean = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!clean) return { isJoke: false, intent: "spam", reason: "kosong" };

  // Strip emojis/punctuation to inspect actual alphanumeric words
  const alphaOnly = clean.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const low = alphaOnly.toLowerCase();
  const words = low.split(" ").filter(Boolean);

  // Pure emojis / symbols / single ultra-short word
  if (words.length === 0 || low.length < 4) {
    return { isJoke: false, intent: "spam", reason: "terlalu singkat / emoji saja" };
  }

  // Obvious non-joke greetings, attendance check-ins, mic checks, chat reactions, follow requests
  const nonJokeExactRe = /^(?:halo+|hai+|hey+|hi+|p+|pp+|tes+|test+|cek(?:\s+sound)?|hadir+|absen+|nyimak+|ikut+|join+|next+|gas+|mantap+|keren+|gokil+|lucu+|ngakak+|wkwk+|haha+|hihi+|hehe+|bang+|kak+|min+|bro+|sis+|mas+|mbak+|om+|tante+|salam+|assalamualaikum|pagi+|siang+|sore+|malam+|selamat\s+(?:pagi|siang|sore|malam)|follback|folback|spill|info+|apa\s+kabar|lagi\s+apa|dari\s+mana|orang\s+mana)$/i;
  if (nonJokeExactRe.test(low)) {
    return { isJoke: false, intent: "spam", reason: "sapaan / reaksi singkat" };
  }

  const nonJokePhraseRe = /^(?:(?:halo+|hai+|hey+|assalamualaikum|salam|absen|hadir|nyimak|cek\s+sound|salam\s+kenal|permisi|punten|selamat\s+(?:pagi|siang|sore|malam))(?:\s+(?:bang|kak|bro|min|mas|mbak|gan|om|semua|semuanya|guys|gaes|dari|di|kota|medan|jakarta|bandung|surabaya|jogja|bali|makassar|palembang|bekasi|depok|tangerang|bogor|semarang|malang|solo|lampung|riau|aceh|papua|kalimantan|sulawesi|jawa|sumatra|hadir|absen|nyimak|ya|dong|nih|nihh|kakak|abang|bos|cu[yk]))*)$/i;
  if (nonJokePhraseRe.test(low)) {
    return { isJoke: false, intent: "spam", reason: "sapaan / absen daerah" };
  }

  if (/^(?:absen|hadir|salam)\s+(?:dari|dr|di)\s+/i.test(low) && words.length <= 6 && !/[?,]/.test(clean)) {
    return { isJoke: false, intent: "spam", reason: "absen daerah" };
  }
  if (/^(?:bang|kak|min|mas|bro)\s+(?:sapa|baca|follback|folback|spill|nama|asal|tinggal|umur|game\s+apa|apk\s+apa|pakai\s+apa|pake\s+apa|link|cara\s+main)/i.test(low) && words.length <= 8) {
    return { isJoke: false, intent: "spam", reason: "pertanyaan teknis obrolan biasa" };
  }

  // Detect real viewer-to-judge social interactions (praise, roast, riddles, advice/questions, banter!)
  const intentInfo = detectCommentIntent(clean, roster);
  if (
    intentInfo.intent === "praise_judge" ||
    intentInfo.intent === "roast_judge" ||
    intentInfo.intent === "riddle_unanswered" ||
    intentInfo.intent === "question_advice" ||
    (intentInfo.intent === "casual_chat" && words.length >= 3)
  ) {
    return { isJoke: true, intent: intentInfo.intent, reason: intentInfo.summary };
  }

  // Positive signals: Pantun, Tebak-Tebakan, Twist, Question-Answer, Comma split, or multi-word comedy setup
  const hasRiddleSignal = /\?|([a-z]+)[,\s]+\1\s+apa|\b(?:kenapa|mengapa|knp|apa\s+bedanya|apa\s+persamaannya|hewan\s+apa|buah\s+apa|ikan\s+apa|kota\s+apa|negara\s+apa|sayur\s+apa|artis\s+apa|benda\s+apa|makanan\s+apa|minuman\s+apa|pintu\s+apa|sapi\s+apa|ayam\s+apa|kucing\s+apa|kuda\s+apa|burung\s+apa|ikan\s+hiu|jalan[\s-]jalan\s+ke|buah\s+duku|buah\s+mangga|beli\s+\w+\s+di|makan\s+\w+\s+sama|cakep|jawabannya|jawab:|kayak\s+|seperti\s+|ibarat\s+|eh\s+ternyata|padahal\s+|tapi\s+malah|ujung[\s-]ujungnya|beda(?:nya)?)\b/i.test(clean);
  if (hasRiddleSignal) {
    return { isJoke: true, intent: "joke_or_pantun", reason: "pola komedi / pantun / tebak-tebakan" };
  }

  // Comma-separated 2-clause text (e.g. short pantun/gombalan)
  const commaIdx = clean.indexOf(",");
  if (commaIdx >= 5 && commaIdx <= clean.length - 5 && words.length >= 4) {
    return { isJoke: true, intent: "joke_or_pantun", reason: "kalimat 2 klausa / pantun" };
  }

  // Short casual chat (< 4 words without any comedy pattern) -> likely non-joke chatter
  if (words.length < 4) {
    return { isJoke: false, intent: "spam", reason: "komentar terlalu singkat (bukan jokes)" };
  }

  return { isJoke: true, intent: "joke_or_pantun", reason: "cerita / one-liner komedi" };
}

export function splitJokeSetupPunchline(rawText = "") {
  const clean = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!clean) return { setup: "...", punchline: "" };

  // 1) Explicit question mark split (classic Indonesian tebak-tebakan!)
  const qIdx = clean.indexOf("?");
  if (qIdx >= 4 && qIdx < clean.length - 2) {
    const setup = formatSetupPunctuation(clean.slice(0, qIdx + 1), true);
    const punchRaw = clean.slice(qIdx + 1).replace(/^[\s\-–—:.,!]+/, "").trim();
    if (punchRaw.length >= 2) {
      return { setup, punchline: formatPunchlinePunctuation(punchRaw) };
    }
  }

  // 2) Explicit separator: " / ", " — ", " - ", "...", " jawab: ", " jawabannya "
  const sepMatch = clean.match(/^(.{6,}?)(?:\s*(?:\/|—|–|\.\.\.|jawab(?:annya)?\s*[:\-]?)\s*)(.{2,})$/i);
  if (sepMatch) {
    const isQ = /\b(?:apa|kenapa|mengapa|knp|siapa|dimana|gimana|bagaimana)\b/i.test(sepMatch[1]);
    return {
      setup: formatSetupPunctuation(sepMatch[1], isQ),
      punchline: formatPunchlinePunctuation(sepMatch[2])
    };
  }

  // 3) Sentence boundary split (period or exclamation in the middle of the sentence)
  const sentMatch = clean.match(/^(.{6,}?[.!])\s+(.{3,})$/);
  if (sentMatch) {
    return {
      setup: formatSetupPunctuation(sentMatch[1], /\?$/.test(sentMatch[1])),
      punchline: formatPunchlinePunctuation(sentMatch[2])
    };
  }

  // 4) Pantun / Gombal / Comma-separated split (e.g. "ikan hiu makan tomat, i love you so much...")
  const commaIdx = clean.indexOf(",");
  if (commaIdx >= 6 && commaIdx <= clean.length - 4) {
    const before = clean.slice(0, commaIdx).trim();
    const after = clean.slice(commaIdx + 1).replace(/^[\s\-–—:.,!]+/, "").trim();
    // Avoid splitting on just "Mangga, mangga apa..." (repeated first word is a riddle intro, handled in step 5!)
    const isRiddleRepeatComma = /^([a-zA-Z]+)$/.test(before) && after.toLowerCase().startsWith(before.toLowerCase());
    if (!isRiddleRepeatComma && before.split(/\s+/).length >= 2 && after.length >= 3) {
      const isQ = /\b(?:apa|kenapa|mengapa|knp|siapa)\b/i.test(before);
      return {
        setup: formatSetupPunctuation(before, isQ),
        punchline: formatPunchlinePunctuation(after)
      };
    }
  }

  // 5) Unpunctuated Indonesian classic tebak-tebakan pattern:
  //    e.g. "mangga mangga apa yang bisa berenang manggabai" ->
  //    setup: "Mangga, mangga apa yang bisa berenang?", punchline: "Manggabai!"
  const punRepeatMatch = clean.match(/^([a-zA-Z]+)[,\s]+\1\s+(apa(?:\s+yang|\s+yg)?\s+.+)$/i);
  if (punRepeatMatch) {
    const subject = punRepeatMatch[1];
    const subjectLow = subject.toLowerCase();
    const stem = subjectLow.slice(0, Math.max(3, Math.min(5, subjectLow.length - 1)));
    const restWords = punRepeatMatch[2].split(/\s+/).filter(Boolean);
    for (let cut = restWords.length - 1; cut >= Math.max(2, restWords.length - 3); cut--) {
      const candidate = restWords.slice(cut).join(" ");
      const firstAnsLow = restWords[cut].toLowerCase().replace(/[^a-z]/g, "");
      if (firstAnsLow.includes(stem) || firstAnsLow.startsWith(subjectLow.slice(0, 3))) {
        const qBody = restWords.slice(0, cut).join(" ").replace(/[?!.,]+$/, "");
        if (qBody.split(/\s+/).length >= 2) {
          return {
            setup: `${capFirst(subject)}, ${subjectLow} ${qBody}?`,
            punchline: formatPunchlinePunctuation(candidate)
          };
        }
      }
    }
  }

  // 6) Unpunctuated "kenapa ... karena ..." riddle pattern
  const kenapaMatch = clean.match(/^((?:kenapa|mengapa|knp)\s+.{5,}?)\s+((?:karena|krn|soalnya|sebab)\s+.{3,})$/i);
  if (kenapaMatch) {
    return {
      setup: formatSetupPunctuation(kenapaMatch[1], true),
      punchline: formatPunchlinePunctuation(kenapaMatch[2])
    };
  }

  // 7) Unpunctuated Premis & Twist pattern:
  //    e.g. "gajian cuma numpang lewat doang kayak mantan minta balikan"
  const twistMatch = clean.match(/^(.{10,}?)\s+((?:kayak|kaya|seperti|ibarat|eh\s+ternyata|ternyata|padahal|tapi\s+malah|ujung[\s-]ujungnya|tau[\s-]tau)\s+.{4,})$/i);
  if (twistMatch) {
    return {
      setup: formatSetupPunctuation(twistMatch[1], false),
      punchline: formatPunchlinePunctuation(twistMatch[2])
    };
  }

  // 8) NEVER blindly chop a one-liner or short story in the middle by character/word count!
  return { setup: capFirst(clean), punchline: "" };
}
