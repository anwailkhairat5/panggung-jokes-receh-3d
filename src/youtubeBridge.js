// YouTube Live Chat + Super Chat + Super Stickers + Memberships Bridge (Zero Google API Key!)
// Accepts YouTube Live URL, Video ID (11 chars), @Handle, or Channel ID (UC...)

import { LiveChat } from "youtube-chat";
import { parseCurrencyString, mapIdrToGameTier } from "./donationUtils.js";
import { checkIncomingComment } from "./safetyFilter.js";

export function parseYouTubeTarget(input = "") {
  const raw = String(input || "").trim();
  if (!raw) return null;

  // 1) Direct live/watch/shorts/youtu.be URL -> extract 11-char videoId
  const urlVideoMatch =
    raw.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
    raw.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/) ||
    raw.match(/youtube\.com\/(?:live|shorts|embed)\/([a-zA-Z0-9_-]{11})/i);
  if (urlVideoMatch) {
    return { liveId: urlVideoMatch[1], display: urlVideoMatch[1] };
  }

  // 2) Channel ID (UC...)
  const chMatch = raw.match(/(UC[a-zA-Z0-9_-]{20,26})/);
  if (chMatch) {
    return { channelId: chMatch[1], display: chMatch[1] };
  }

  // 3) Handle (@channelname or youtube.com/@channelname)
  const handleMatch = raw.match(/@([a-zA-Z0-9._-]{2,40})/);
  if (handleMatch) {
    return { handle: `@${handleMatch[1]}`, display: `@${handleMatch[1]}` };
  }

  // 4) Raw 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) {
    return { liveId: raw, display: raw };
  }

  // Fallback: treat as handle
  const clean = raw.replace(/^@+/, "").trim();
  return clean ? { handle: `@${clean}`, display: `@${clean}` } : null;
}

function flattenMessageRuns(runs = []) {
  if (!Array.isArray(runs)) return String(runs || "").trim();
  return runs
    .map((r) => {
      if (typeof r === "string") return r;
      if (r?.text) return r.text;
      if (r?.emojiText) return r.emojiText;
      if (r?.alt) return r.alt;
      return "";
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

export class YouTubeBridge {
  constructor(onEvent, getLanguageMode = () => "auto") {
    this.onEvent = onEvent;
    this.getLanguageMode = getLanguageMode;
    this.liveChat = null;
    this.targetInput = "";
    this.liveId = "";
    this.connected = false;
    this.connecting = false;
    this.autoReconnect = true;
    this.manualDisconnect = false;
    this.reconnectTimer = null;
    this.chatCount = 0;
    this.superChatCount = 0;
    this.lastError = "";
    this.seenIds = new Set();
  }

  getStatus() {
    return {
      connected: this.connected,
      connecting: this.connecting,
      targetInput: this.targetInput,
      liveId: this.liveId,
      chatCount: this.chatCount,
      superChatCount: this.superChatCount,
      autoReconnect: this.autoReconnect,
      lastError: this.lastError
    };
  }

  emitStatus(extra = {}) {
    this.onEvent?.({
      type: "youtube_status",
      payload: { ...this.getStatus(), ...extra }
    });
  }

  async connect(input) {
    const parsed = parseYouTubeTarget(input);
    if (!parsed) {
      throw new Error("Masukkan link YouTube LIVE, Video ID, atau @Handle channel YouTube kamu!");
    }

    await this.disconnect(true);
    this.manualDisconnect = false;
    this.targetInput = String(input || "").trim();
    this.connecting = true;
    this.lastError = "";
    this.emitStatus({ message: `Menghubungkan ke YouTube LIVE (${parsed.display})...` });

    const opts = parsed.liveId
      ? { liveId: parsed.liveId }
      : parsed.channelId
        ? { channelId: parsed.channelId }
        : { handle: parsed.handle };

    const lc = new LiveChat(opts);
    this.liveChat = lc;

    lc.on("start", (liveId) => {
      this.connected = true;
      this.connecting = false;
      this.liveId = liveId || parsed.liveId || "";
      this.lastError = "";
      console.log(`[YouTube LIVE] Connected to liveId=${this.liveId}`);
      this.emitStatus({ message: `Terhubung ke YouTube LIVE (${this.liveId})` });
    });

    lc.on("end", (reason) => {
      this.connected = false;
      this.connecting = false;
      this.emitStatus({ message: `YouTube LIVE selesai (${reason || "ended"})` });
      if (!this.manualDisconnect && this.autoReconnect && this.targetInput) {
        this.scheduleReconnect();
      }
    });

    lc.on("error", (err) => {
      const msg = err?.message || String(err || "YouTube chat error");
      console.warn("[YouTube LIVE error]", msg);
      this.lastError = msg;
      this.emitStatus({ error: msg });
    });

    lc.on("chat", (item) => {
      if (!item) return;
      const msgId = String(item.id || "").trim();
      if (msgId) {
        if (this.seenIds.has(msgId)) return;
        this.seenIds.add(msgId);
        if (this.seenIds.size > 600) {
          const first = this.seenIds.values().next().value;
          this.seenIds.delete(first);
        }
      }

      const isEn = String(this.getLanguageMode?.() || "auto").toLowerCase() === "en";
      const nickname = String(item.author?.name || (isEn ? "YT Viewer" : "Penonton YT")).trim() || (isEn ? "YT Viewer" : "Penonton YT");
      const username = nickname.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 22) || "yt_viewer";
      const avatar = item.author?.thumbnail?.url || "";
      const comment = flattenMessageRuns(item.message);

      // 1) Super Chat / Super Sticker -> trigger VIP / Ordal / Party / Fire / HRD Takeover!
      if (item.superchat) {
        if (!checkIncomingComment("ok", nickname, username).safe) {
          console.log(`[YouTube SAFETY DROP] unsafe superchat identity @${username}`);
          return;
        }
        const safeNote = comment && checkIncomingComment(comment, nickname, username).safe ? comment : "";
        this.superChatCount += 1;
        const parsedMoney = parseCurrencyString(item.superchat.amount || "");
        const mapped = mapIdrToGameTier(parsedMoney.idrAmount);
        this.emitStatus();
        this.onEvent?.({
          type: "tiktok_gift",
          payload: {
            id: `yt_sc_${msgId || Date.now()}`,
            platform: "youtube",
            source: "youtube_superchat",
            username,
            nickname,
            avatar,
            giftName: `Super Chat ${item.superchat.amount || ""}`.trim(),
            giftId: 980001,
            repeatCount: 1,
            diamondCount: mapped.totalCoins,
            coins: mapped.totalCoins,
            totalCoins: mapped.totalCoins,
            donationIdr: parsedMoney.idrAmount,
            donationDisplay: item.superchat.amount || "",
            note: safeNote,
            timestamp: Date.now()
          }
        });
        return;
      }

      // 2) New Membership / Milestone -> reward with Ordal (30+ coins)
      if (item.isMembership && !comment) {
        this.superChatCount += 1;
        this.emitStatus();
        this.onEvent?.({
          type: "tiktok_gift",
          payload: {
            id: `yt_mem_${msgId || Date.now()}`,
            platform: "youtube",
            source: "youtube_membership",
            username,
            nickname,
            avatar,
            giftName: "YouTube Membership",
            giftId: 980002,
            repeatCount: 1,
            diamondCount: 30,
            coins: 30,
            totalCoins: 30,
            note: isEn ? "Just joined as a YouTube Channel Member!" : "Baru gabung jadi Member Channel YouTube!",
            timestamp: Date.now()
          }
        });
        return;
      }

      if (!comment) return;
      const ytSafety = checkIncomingComment(comment, nickname, username);
      if (!ytSafety.safe) {
        console.log(`[YouTube SAFETY DROP] (${ytSafety.category}) @${username}: ${comment}`);
        return;
      }
      this.chatCount += 1;
      this.onEvent?.({
        type: "tiktok_chat",
        payload: {
          id: `yt_${msgId || Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          platform: "youtube",
          username,
          nickname,
          comment,
          avatar,
          timestamp: Date.now()
        }
      });
    });

    const ok = await lc.start();
    if (!ok) {
      this.connecting = false;
      this.connected = false;
      const errMsg = this.lastError || `Channel/Video "${parsed.display}" belum sedang LIVE di YouTube (atau live chat dinonaktifkan).`;
      this.lastError = errMsg;
      this.emitStatus({ error: errMsg });
      throw new Error(errMsg);
    }

    return this.getStatus();
  }

  scheduleReconnect() {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(async () => {
      if (this.manualDisconnect || this.connected || !this.targetInput) return;
      try {
        await this.connect(this.targetInput);
      } catch (_) {
        if (!this.manualDisconnect && this.autoReconnect) {
          this.scheduleReconnect();
        }
      }
    }, 10000);
  }

  async disconnect(silent = false) {
    this.manualDisconnect = true;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.connected = false;
    this.connecting = false;
    try {
      if (this.liveChat) {
        this.liveChat.stop();
        this.liveChat = null;
      }
    } catch (_) {}
    if (!silent) {
      this.emitStatus({ message: "Koneksi YouTube LIVE diputus" });
    }
  }
}
