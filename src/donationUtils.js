// Shared Multi-Currency Donation -> Game Tier Converter (SociaBuzz Tribe + YouTube Super Chat / Saweria)

const CURRENCY_TO_IDR = {
  IDR: 1,
  RP: 1,
  USD: 16000,
  $: 16000,
  US$: 16000,
  SGD: 12000,
  S$: 12000,
  MYR: 3600,
  RM: 3600,
  EUR: 17500,
  "€": 17500,
  GBP: 20500,
  "£": 20500,
  AUD: 10500,
  A$: 10500,
  CAD: 11500,
  CA$: 11500,
  PHP: 280,
  "₱": 280,
  JPY: 105,
  "¥": 105,
  KRW: 11.5,
  "₩": 11.5,
  THB: 460,
  "฿": 460,
  INR: 190,
  "₹": 190
};

export function parseCurrencyString(rawText = "") {
  const s = String(rawText || "").trim();
  if (!s) return { amount: 0, currency: "IDR", idrAmount: 0, display: "Rp0" };

  let currency = "IDR";
  const upper = s.toUpperCase();
  if (/RP|IDR/.test(upper)) currency = "IDR";
  else if (/US\$|USD/.test(upper)) currency = "USD";
  else if (/S\$|SGD/.test(upper)) currency = "SGD";
  else if (/A\$|AUD/.test(upper)) currency = "AUD";
  else if (/CA\$|CAD/.test(upper)) currency = "CAD";
  else if (/MYR|\bRM\b/.test(upper)) currency = "MYR";
  else if (/EUR|€/.test(upper)) currency = "EUR";
  else if (/GBP|£/.test(upper)) currency = "GBP";
  else if (/PHP|₱/.test(upper)) currency = "PHP";
  else if (/JPY|¥/.test(upper)) currency = "JPY";
  else if (/KRW|₩/.test(upper)) currency = "KRW";
  else if (/THB|฿/.test(upper)) currency = "THB";
  else if (/INR|₹/.test(upper)) currency = "INR";
  else if (/\$/.test(upper)) currency = "USD";

  // Extract numeric part cleanly (handle Indonesian "10.000" vs English "10,000.50")
  const numMatch = s.match(/[\d.,]+/);
  let amount = 0;
  if (numMatch) {
    let numStr = numMatch[0];
    if (currency === "IDR" || currency === "JPY" || currency === "KRW") {
      // Remove thousand separators (. or ,), drop trailing ,00 or .00
      numStr = numStr.replace(/[.,]00$/, "").replace(/[.,]/g, "");
      amount = Number(numStr) || 0;
    } else {
      // Standard decimal currency (e.g. 5.00 or 1,250.50)
      if (/,\d{2}$/.test(numStr) && !numStr.includes(".")) {
        numStr = numStr.replace(",", ".");
      } else {
        numStr = numStr.replace(/,/g, "");
      }
      amount = parseFloat(numStr) || 0;
    }
  }

  const rate = CURRENCY_TO_IDR[currency] || 1;
  const idrAmount = Math.round(amount * rate);
  return { amount, currency, idrAmount, display: s };
}

export function normalizeIdrAmount(amount, currency = "IDR") {
  const num = Number(amount) || 0;
  const cur = String(currency || "IDR").toUpperCase().replace(/[^A-Z$€£¥₩₱฿₹]/g, "") || "IDR";
  const rate = CURRENCY_TO_IDR[cur] || 1;
  return Math.round(num * rate);
}

/**
 * Maps any real-world donation (SociaBuzz IDR/USD, YouTube Super Chat, Saweria)
 * to our 3D HRD game coin tiers so every special animation triggers cleanly!
 *
 * Tier Mapping (IDR):
 *   >= Rp100.000 -> 1000+ (Jadi HRD Sementara — 10x+ interview!)
 *   >= Rp75.000  -> 400+  (Sultan VVIP Yacht)
 *   >= Rp50.000  -> 200+  (Kebakaran + Reset Antrean + Auto Wawancara)
 *   >= Rp25.000  -> 100+  (Party Ruang Disko Khusus)
 *   >= Rp10.000  -> 30+   (Jalur Ordal + Telepon Pusat)
 *   >= Rp5.000   -> 10+   (Jalur Cepat Antrean #1)
 *   <  Rp5.000   -> 1+    (Salip Antrean)
 */
export function mapIdrToGameTier(idrAmount = 0) {
  const idr = Math.max(0, Number(idrAmount) || 0);
  if (idr >= 100000) {
    // Scale extra coins cleanly above 100k so bigger donations get more HRD turns!
    const coins = 1000 + Math.floor((idr - 100000) / 10000) * 100;
    return { totalCoins: coins, tier: "hrd_takeover", label: "👑 JADI HRD (DONASI SULTAN)" };
  }
  if (idr >= 75000) return { totalCoins: 400, tier: "ceo_sultan", label: "💎 SULTAN VVIP" };
  if (idr >= 50000) return { totalCoins: 200, tier: "fire_reset", label: "🔥 KEBAKARAN KANTOR" };
  if (idr >= 25000) return { totalCoins: 100, tier: "party_sultan", label: "🕺 PARTY KANTOR" };
  if (idr >= 10000) return { totalCoins: 30, tier: "vip_ordal", label: "📞 JALUR ORDAL" };
  if (idr >= 5000) return { totalCoins: 10, tier: "vip_first", label: "⚡ JALUR CEPAT #1" };
  return { totalCoins: 1, tier: "skip_queue", label: "⚡ SALIP ANTREAN" };
}

export function formatIdr(idr = 0) {
  return "Rp" + Math.round(Number(idr) || 0).toLocaleString("id-ID");
}
