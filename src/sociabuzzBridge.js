// Real-Time SociaBuzz Tribe Bridge (Ably Realtime Alert Listener + Direct Webhook Helper)
// Users simply paste their SociaBuzz Alert Box URL (e.g. https://sociabuzz.com/pro/tribe/alert1/v3/6233293871...)
// Zero ngrok / zero port-forwarding / zero manual server setup required!

import Ably from "ably";
import { normalizeIdrAmount, mapIdrToGameTier, formatIdr } from "./donationUtils.js";
import { checkIncomingComment } from "./safetyFilter.js";

export function extractSociaBuzzAlertId(input = "") {
  const raw = String(input || "").trim();
  if (!raw) return "";
  if (/^\d{5,15}$/.test(raw)) return raw;
  const m = raw.match(/\/alert\d*\/(?:v\d+\/)?(\d{5,15})/i) || raw.match(/(\d{7,15})/);
  return m ? m[1] : "";
}

export class SociaBuzzBridge {
  constructor(onEvent, getLanguageMode = () => "auto") {
    this.onEvent = onEvent;
    this.getLanguageMode = getLanguageMode;
    this.realtime = null;
    this.channel = null;
    this.alertUrl = "";
    this.alertId = "";
    this.connected = false;
    this.connecting = false;
    this.donationCount = 0;
    this.totalIdr = 0;
    this.lastError = "";
    this.seenUuids = new Set();
  }

  getStatus() {
    return {
      connected: this.connected,
      connecting: this.connecting,
      alertId: this.alertId,
      alertUrl: this.alertUrl,
      donationCount: this.donationCount,
      totalIdr: this.totalIdr,
      lastError: this.lastError
    };
  }

  emitStatus(extra = {}) {
    this.onEvent?.({
      type: "sociabuzz_status",
      payload: { ...this.getStatus(), ...extra }
    });
  }

  async connect(alertUrlOrId) {
    const alertId = extractSociaBuzzAlertId(alertUrlOrId);
    if (!alertId) {
      throw new Error("Link Alert SociaBuzz tidak valid! Paste link Alert Box SociaBuzz Tribe kamu (contoh: https://sociabuzz.com/pro/tribe/alert1/v3/6233293871...).");
    }

    await this.disconnect();
    this.alertUrl = String(alertUrlOrId || "").trim();
    this.alertId = alertId;
    this.connecting = true;
    this.lastError = "";
    this.emitStatus({ message: `Menghubungkan ke SociaBuzz Tribe (#${alertId})...` });

    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (ok, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        if (ok) resolve(val);
        else reject(val);
      };

      const timeoutId = setTimeout(() => {
        this.connecting = false;
        this.lastError = "Timeout menghubungkan ke server realtime SociaBuzz";
        this.emitStatus({ error: this.lastError });
        done(false, new Error(this.lastError));
      }, 15000);

      try {
        const clientId = `${alertId}_overlay`;
        this.realtime = new Ably.Realtime({
          authUrl: "https://sociabuzz.com/pro/ably/auth",
          authParams: { clientId },
          autoConnect: true
        });

        this.realtime.connection.on("connected", () => {
          this.connected = true;
          this.connecting = false;
          this.lastError = "";
          console.log(`[SociaBuzz] Connected to Ably channel #${alertId}`);
          this.emitStatus({ message: `Terhubung ke SociaBuzz Tribe (#${alertId})` });
          done(true, this.getStatus());
        });

        this.realtime.connection.on("disconnected", () => {
          this.connected = false;
          this.emitStatus({ message: "Koneksi SociaBuzz terputus sementara, menyambung ulang..." });
        });

        this.realtime.connection.on("failed", (stateChange) => {
          const reason = stateChange?.reason?.message || "Gagal autentikasi ke SociaBuzz Realtime";
          this.connected = false;
          this.connecting = false;
          this.lastError = reason;
          this.emitStatus({ error: reason });
          done(false, new Error(reason));
        });

        this.channel = this.realtime.channels.get(alertId);
        this.channel.subscribe((msg) => {
          if (!msg || msg.name === "alert.hide") return;
          let data = msg.data;
          if (typeof data === "string") {
            try {
              data = JSON.parse(data);
            } catch (_) {
              return;
            }
          }
          if (!data || typeof data !== "object") return;
          // Accept real donations ("notif"), replays ("replay"), and dashboard Test Alert notifications!
          if (data.message && !["notif", "replay", "test"].includes(String(data.message).toLowerCase())) {
            return;
          }
          if (data.recipient_id && String(data.recipient_id) !== String(alertId)) {
            return;
          }
          this.handleIncomingDonation(data, "sociabuzz_realtime");
        });
      } catch (err) {
        this.connecting = false;
        this.lastError = err.message || "Gagal memulai koneksi SociaBuzz";
        this.emitStatus({ error: this.lastError });
        done(false, err);
      }
    });
  }

  handleIncomingDonation(data, sourceTag = "sociabuzz") {
    const uuid = String(data.uuid || data.transaction_id || data.id || "").trim();
    if (uuid) {
      if (this.seenUuids.has(uuid)) return null;
      this.seenUuids.add(uuid);
      if (this.seenUuids.size > 400) {
        const first = this.seenUuids.values().next().value;
        this.seenUuids.delete(first);
      }
    }

    const isEn = String(this.getLanguageMode?.() || "auto").toLowerCase() === "en";
    const supporter = String(data.fullname || data.supporter || data.name || (isEn ? "SociaBuzz Supporter" : "Donatur SociaBuzz")).trim() || (isEn ? "SociaBuzz Supporter" : "Donatur SociaBuzz");
    const rawNote = String(data.note || data.message_text || (typeof data.message === "string" && !["notif", "replay", "test"].includes(data.message) ? data.message : "") || "").trim();
    const note = rawNote && checkIncomingComment(rawNote, supporter, supporter).safe ? rawNote : "";
    const currency = String(data.real_currency || data.unit || data.currency || "IDR").trim();
    const rawAmount = Number(data.amount || data.amount_settled || 0);
    const idrAmount = normalizeIdrAmount(rawAmount, currency);
    const isIdrCur = /rp|idr/i.test(currency);
    const displayAmount = isEn && isIdrCur
      ? `$${Math.max(0.1, idrAmount / 16000).toFixed(2)}`
      : (data.real_amount
        ? `${data.real_currency || "Rp"}${data.real_amount}`
        : formatIdr(idrAmount || rawAmount));

    const mapped = mapIdrToGameTier(idrAmount);
    this.donationCount += 1;
    this.totalIdr += idrAmount;

    const cleanUsername = supporter.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || "supporter_sb";
    const eventPayload = {
      id: `sb_${uuid || Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      platform: "sociabuzz",
      source: sourceTag,
      username: cleanUsername,
      nickname: supporter,
      avatar: "",
      giftName: isEn ? `SociaBuzz Tip ${displayAmount}` : `SociaBuzz ${displayAmount}`,
      giftId: 990001,
      repeatCount: 1,
      diamondCount: mapped.totalCoins,
      coins: mapped.totalCoins,
      totalCoins: mapped.totalCoins,
      donationAmount: rawAmount,
      donationIdr: idrAmount,
      donationDisplay: displayAmount,
      note,
      timestamp: Date.now()
    };

    console.log(`[SociaBuzz DONASI] ${supporter} (${displayAmount} -> ${mapped.totalCoins} koin / ${mapped.tier}): "${note}"`);
    this.emitStatus();
    this.onEvent?.({
      type: "tiktok_gift",
      payload: eventPayload
    });
    return eventPayload;
  }

  async disconnect() {
    this.connected = false;
    this.connecting = false;
    try {
      if (this.channel) {
        this.channel.unsubscribe();
        this.channel = null;
      }
      if (this.realtime) {
        this.realtime.close();
        this.realtime = null;
      }
    } catch (_) {}
    this.emitStatus({ message: "Koneksi SociaBuzz diputus" });
  }
}
