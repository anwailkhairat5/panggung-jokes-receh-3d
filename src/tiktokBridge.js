// TikTok LIVE Bridge using tiktok-live-connector v2 (tiktok-live-proto/v3 schemas)
// Hardened v8.17: Single-flight connectGen lock, awaited disconnect, ended-room detection,
// zombie WebSocket watchdog, instant non-streakable + accurate streakable combo GIFT detection,
// high-crowd burst shedding (gifts NEVER dropped!), and full proto-v3 user/comment/gift extraction.
import dns from "node:dns";
import net from "node:net";
dns.setDefaultResultOrder("ipv4first");
if (typeof net.setDefaultAutoSelectFamily === "function") net.setDefaultAutoSelectFamily(false);
import { TikTokLiveConnection, WebcastEvent, ControlEvent, SignConfig, getRandomPresets } from "tiktok-live-connector";
import { checkIncomingComment } from "./safetyFilter.js";

function extractUser(data) {
  const u = data?.user || data?.common?.user || {};
  const uniqueId = u.displayId || u.uniqueId || data?.uniqueId || "penonton";
  const nickname = u.nickname || data?.nickname || uniqueId;
  // Prefer medium/large avatar when available so both Photo-Head 3D and Vision Gender Check get crisp faces!
  const avatar =
    u?.avatarMedium?.urlList?.[0] ||
    u?.avatarLarge?.urlList?.[0] ||
    u?.avatarThumb?.urlList?.[0] ||
    u?.profilePicture?.url?.[0] ||
    u?.profilePicture?.urls?.[0] ||
    u?.profilePictureUrl ||
    data?.profilePictureUrl ||
    "";
  const bio = String(
    u.bioDescription || u.bio || u.signature || data?.bioDescription || data?.signature || ""
  ).trim().slice(0, 180);
  const rawGender = u.gender ?? data?.gender ?? "";
  return { username: uniqueId, nickname, avatar, bio, rawGender, platform: "tiktok" };
}

function addBoundedSet(set, key, maxSize = 2000) {
  if (set.has(key)) return false;
  set.add(key);
  if (set.size > maxSize) {
    const oldest = set.values().next().value;
    set.delete(oldest);
  }
  return true;
}

export class TikTokBridge {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.connection = null;
    this._connectSeq = 0;
    this._connectGen = 0;
    this._connectedAt = 0;
    this._lastPacketAt = 0;
    this._watchdogTimer = null;
    this._statusEmitTimer = null;
    this._lastStatusEmitAt = 0;
    this._chatBurstWindowAt = 0;
    this._chatBurstCount = 0;
    this.seenMsgIds = new Set();
    this.seenGiftMsgIds = new Set();
    this.recentUserChatAt = new Map();
    this.pendingGifts = new Map();
    this.shouldStayConnected = false;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    this.autoReconnect = true;
    this.lastEulerApiKey = "";
    this.lastSessionId = "";
    this.lastTargetIdc = "";
    this.state = {
      connected: false,
      connecting: false,
      autoReconnect: true,
      username: "",
      roomId: "",
      viewerCount: 0,
      totalLikes: 0,
      chatCount: 0,
      giftCount: 0,
      giftCoinsTotal: 0,
      packetCount: 0,
      lastError: ""
    };
  }

  getStatus() {
    return { ...this.state, autoReconnect: this.autoReconnect };
  }

  setAutoReconnect(enabled) {
    this.autoReconnect = Boolean(enabled);
    this.state.autoReconnect = this.autoReconnect;
    if (!this.autoReconnect) {
      this.shouldStayConnected = false;
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      if (!this.state.connected) {
        this.state.connecting = false;
      }
    }
    this.emitStatus(true);
  }

  // Coalesce high-frequency counter updates (500ms) while flushing state transitions immediately!
  emitStatus(immediate = false) {
    const now = Date.now();
    if (immediate || now - this._lastStatusEmitAt >= 500) {
      clearTimeout(this._statusEmitTimer);
      this._statusEmitTimer = null;
      this._lastStatusEmitAt = now;
      try {
        this.onEvent({ type: "tiktok_status", payload: this.getStatus() });
      } catch (_) {}
      return;
    }
    if (!this._statusEmitTimer) {
      this._statusEmitTimer = setTimeout(() => {
        this._statusEmitTimer = null;
        this._lastStatusEmitAt = Date.now();
        try {
          this.onEvent({ type: "tiktok_status", payload: this.getStatus() });
        } catch (_) {}
      }, Math.max(50, 500 - (now - this._lastStatusEmitAt)));
    }
  }

  startWatchdog(username, myGen) {
    clearInterval(this._watchdogTimer);
    this._watchdogTimer = setInterval(() => {
      if (this._connectGen !== myGen || !this.state.connected || !this.connection) {
        clearInterval(this._watchdogTimer);
        this._watchdogTimer = null;
        return;
      }
      const ws = this.connection._wsClientInstance;
      const wsDead = ws ? (ws.readyState !== 1) : (this.connection.isConnected === false);
      const silentMs = Date.now() - (this._lastPacketAt || this._connectedAt || Date.now());
      // If WebSocket closed silently or received zero packets for 90s -> treat as zombie and reconnect!
      if (wsDead || silentMs > 90000) {
        console.warn(`[TikTok WATCHDOG] Koneksi zombie terdeteksi @${username} (wsDead=${wsDead}, silentMs=${silentMs}) -> menyambung ulang...`);
        clearInterval(this._watchdogTimer);
        this._watchdogTimer = null;
        this.state.connected = false;
        this.state.lastError = "Koneksi WebSocket TikTok terhenti diam-diam — menyambung ulang otomatis...";
        this.emitStatus(true);
        this.cleanupConnectionOnly().catch(() => {});
        if (this.shouldStayConnected && this.autoReconnect) {
          this.scheduleAutoReconnect(username);
        }
      }
    }, 15000);
  }

  stopWatchdog() {
    clearInterval(this._watchdogTimer);
    this._watchdogTimer = null;
  }

  clearPendingGifts() {
    for (const entry of this.pendingGifts.values()) {
      clearTimeout(entry.timer);
      clearTimeout(entry.cleanupTimer);
    }
    this.pendingGifts.clear();
  }

  async connect(rawUsername, { eulerApiKey = "", sessionId = "", ttTargetIdc = "", isAutoReconnect = false, autoReconnect = undefined } = {}) {
    const username = String(rawUsername || "").trim().replace(/^@+/, "");
    if (!username) {
      throw new Error("Username TikTok tidak boleh kosong");
    }
    if (autoReconnect !== undefined) {
      this.autoReconnect = Boolean(autoReconnect);
    }

    // Monotonic generation lock: any overlapping earlier connect() attempt automatically aborts itself!
    const myGen = ++this._connectSeq;
    this._connectGen = myGen;

    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.stopWatchdog();
    this.clearPendingGifts();
    if (!isAutoReconnect) {
      this.reconnectAttempts = 0;
    }
    this.shouldStayConnected = true;
    this.lastEulerApiKey = eulerApiKey || "";
    this.lastSessionId = String(sessionId || "").trim();
    this.lastTargetIdc = String(ttTargetIdc || "").trim();

    await this.cleanupConnectionOnly();
    if (this._connectGen !== myGen) return this.getStatus();

    this.state = {
      connected: false,
      connecting: true,
      autoReconnect: this.autoReconnect,
      username,
      roomId: "",
      viewerCount: 0,
      totalLikes: 0,
      chatCount: 0,
      giftCount: 0,
      giftCoinsTotal: 0,
      packetCount: 0,
      lastError: ""
    };
    this.emitStatus(true);

    const buildConnOpts = (useEulerKey = true) => {
      const key = useEulerKey && eulerApiKey && eulerApiKey.trim() ? eulerApiKey.trim() : undefined;
      SignConfig.apiKey = key;
      const opts = {
        processInitialData: true,
        enableExtendedGiftInfo: true,
        // Disable fetchRoomInfoOnConnect to avoid 3-5s Euler HTTP 401 stalls on free keys
        fetchRoomInfoOnConnect: false,
        clientPresets: getRandomPresets(),
        webClientOptions: { timeout: 10000 }
      };
      if (key) opts.apiKey = key;
      if (this.lastSessionId && this.lastTargetIdc) {
        if (!process.env.WHITELIST_AUTHENTICATED_SESSION_ID_HOST) {
          process.env.WHITELIST_AUTHENTICATED_SESSION_ID_HOST = "tiktok.eulerstream.com";
        }
        opts.authenticateWs = true;
        opts.session = {
          cookie: {
            sessionId: this.lastSessionId,
            ttTargetIdc: this.lastTargetIdc
          }
        };
      }
      return opts;
    };

    const attemptConnect = async (useEulerKey, label) => {
      await this.cleanupConnectionOnly();
      if (this._connectGen !== myGen) {
        const abortErr = new Error("CONNECT_SUPERSEDED");
        abortErr.superseded = true;
        throw abortErr;
      }

      const conn = new TikTokLiveConnection(username, buildConnOpts(useEulerKey));
      this.connection = conn;
      this._connectedAt = Date.now();
      this._lastPacketAt = Date.now();
      let streamEndedDuringConnect = false;
      this.attachListeners(conn, username, myGen, () => { streamEndedDuringConnect = true; });

      const info = await Promise.race([
        conn.connect(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("Koneksi ke TikTok LIVE timeout (15 detik) — coba klik Hubungkan lagi")), 15000))
      ]);

      // Abort cleanly if a newer connect() or disconnect() superseded this attempt while in flight!
      if (this._connectGen !== myGen || this.connection !== conn) {
        try { await conn.disconnect(); } catch (_) {}
        const abortErr = new Error("CONNECT_SUPERSEDED");
        abortErr.superseded = true;
        throw abortErr;
      }

      if (streamEndedDuringConnect) {
        try { await conn.disconnect(); } catch (_) {}
        if (this.connection === conn) this.connection = null;
        throw new Error(`Room LIVE @${username} sudah berakhir (stream ended) — pastikan sedang LIVE lalu klik Hubungkan lagi.`);
      }

      this.reconnectAttempts = 0;
      this._connectedAt = Date.now();
      this._lastPacketAt = Date.now();
      this.state.connected = true;
      this.state.connecting = false;
      this.state.roomId = String(info?.roomId || "");
      this.state.viewerCount = Number(info?.roomInfo?.user_count || 0);
      this.state.lastError = "";
      console.log(`[TikTok CONNECTED ${label}] @${username} (roomId: ${this.state.roomId})`);
      this.startWatchdog(username, myGen);
      this.emitStatus(true);
      return this.getStatus();
    };

    try {
      return await attemptConnect(Boolean(eulerApiKey && eulerApiKey.trim()), "primary");
    } catch (err) {
      if (err?.superseded || this._connectGen !== myGen) {
        return this.getStatus();
      }
      let msg = err?.message || "Gagal terhubung ke TikTok LIVE (pastikan akun sedang LIVE)";
      const isDeviceBlocked = /DEVICE_BLOCKED|415|unexpected-response/i.test(msg);
      const isKeyErr = /(api\s*key|unauthorized|forbidden|401|403|429|euler)/i.test(msg);

      if (!isAutoReconnect && (isDeviceBlocked || (eulerApiKey && isKeyErr))) {
        try {
          console.warn(`[TikTok RETRY] ${msg} -> mencoba device fingerprint baru untuk @${username}...`);
          await new Promise((r) => setTimeout(r, 1500));
          if (this._connectGen !== myGen) return this.getStatus();
          return await attemptConnect(false, "fresh-device-retry");
        } catch (err2) {
          if (err2?.superseded || this._connectGen !== myGen) return this.getStatus();
          msg = err2?.message || msg;
          if (isDeviceBlocked && eulerApiKey && eulerApiKey.trim() && /DEVICE_BLOCKED|415/i.test(msg)) {
            try {
              await new Promise((r) => setTimeout(r, 1800));
              if (this._connectGen !== myGen) return this.getStatus();
              return await attemptConnect(true, "fresh-device-key-retry");
            } catch (err3) {
              if (err3?.superseded || this._connectGen !== myGen) return this.getStatus();
              msg = err3?.message || msg;
            }
          }
        }
      }

      if (/DEVICE_BLOCKED/i.test(msg)) {
        msg = "TikTok memblokir WebSocket sementara (DEVICE_BLOCKED) — ganti jaringan/hotspot HP atau tunggu 1–2 menit lalu klik Hubungkan lagi (atau isi cookie sessionid di Pengaturan).";
      } else if (/(user\s+)?isn'?t online|not live|stream has ended|sudah berakhir/i.test(msg)) {
        msg = `@${username} belum terdeteksi LIVE / room sebelumnya sudah berakhir (jika baru tekan Go LIVE, tunggu 5 detik lalu klik Hubungkan lagi).`;
      }
      if (this._connectGen !== myGen) return this.getStatus();
      this.stopWatchdog();
      this.state.connected = false;
      this.state.connecting = false;
      this.state.lastError = msg;
      this.connection = null;
      this.emitStatus(true);
      const channelExplicitlyOffline = /belum terdeteksi live|(user\s+)?isn'?t online|not live|stream has ended|sudah berakhir|room not found/i.test(msg);
      if (isAutoReconnect && this.autoReconnect && !channelExplicitlyOffline) {
        this.scheduleAutoReconnect(username);
        return this.getStatus();
      }
      this.shouldStayConnected = false;
      throw new Error(msg);
    }
  }

  attachListeners(conn, username, myGen, onImmediateEnd) {
    const isActive = () => this._connectGen === myGen && this.connection === conn;
    const markPacket = () => {
      this._lastPacketAt = Date.now();
      this.state.packetCount = (this.state.packetCount || 0) + 1;
    };

    if (ControlEvent.WEBSOCKET_CONNECTED) {
      conn.on(ControlEvent.WEBSOCKET_CONNECTED, () => {
        if (!isActive()) return;
        markPacket();
      });
    }
    if (ControlEvent.WEBSOCKET_DATA) {
      conn.on(ControlEvent.WEBSOCKET_DATA, () => {
        if (!isActive()) return;
        markPacket();
      });
    }
    if (ControlEvent.DECODED_DATA) {
      conn.on(ControlEvent.DECODED_DATA, () => {
        if (!isActive()) return;
        markPacket();
      });
    }

    conn.on(WebcastEvent.CHAT, (data) => {
      if (!isActive()) return;
      try {
        markPacket();
        const user = extractUser(data);
        const comment = String(data?.content ?? data?.comment ?? data?.text ?? "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
        if (!comment) return;

        // Skip very old cached comments from initial batch (>25s before connect), keep live/fresh comments!
        const createTimeMs = Number(data?.common?.createTime || 0);
        if (createTimeMs > 1000000000000 && this._connectedAt > 0 && createTimeMs < this._connectedAt - 25000) {
          return;
        }

        const msgId = String(data?.common?.msgId || data?.msgId || "");
        if (msgId && !addBoundedSet(this.seenMsgIds, msgId, 2500)) return;

        // Crowd-protection burst cap: max 30 chat evaluations/sec per server so 1000+ viewers never freeze CPU!
        const now = Date.now();
        if (now - this._chatBurstWindowAt >= 1000) {
          this._chatBurstWindowAt = now;
          this._chatBurstCount = 0;
        }
        this._chatBurstCount += 1;
        if (this._chatBurstCount > 30) return;

        const userKey = user.username.toLowerCase();
        const lastChatAt = this.recentUserChatAt.get(userKey) || 0;
        if (now - lastChatAt < 900) {
          this.onEvent({ type: "tiktok_viewer_active", payload: { username: user.username, source: "chat", timestamp: now } });
          return;
        }
        this.recentUserChatAt.set(userKey, now);
        if (this.recentUserChatAt.size > 2000) {
          const firstKey = this.recentUserChatAt.keys().next().value;
          this.recentUserChatAt.delete(firstKey);
        }

        // TikTok LIVE Community Guidelines Safety Filter — hard-drop unsafe comments immediately (NEVER enter queue!)
        const safety = checkIncomingComment(comment, user.nickname, user.username);
        if (!safety.safe) {
          console.log(`[TikTok SAFETY DROP] (${safety.category}) @${user.username}: ${comment.slice(0, 60)}`);
          return;
        }

        this.state.chatCount = (this.state.chatCount || 0) + 1;
        console.log(`[TikTok CHAT #${this.state.chatCount}] ${user.nickname} (@${user.username}): ${comment.slice(0, 100)}`);
        this.emitStatus(false);
        this.onEvent({
          type: "tiktok_chat",
          payload: {
            id: msgId ? `tt_${msgId}` : `tt_${now}_${Math.random().toString(36).slice(2, 7)}`,
            ...user,
            comment,
            timestamp: now
          }
        });
      } catch (err) {
        console.warn("[TikTok CHAT HANDLER ERR]", err?.message || err);
      }
    });

    // HARDENED PROTO V3 GIFT DETECTION (100% Priority — NEVER shed under crowd load!)
    // Handles BOTH non-streakable big gifts (instant 0ms emit!) AND streakable combo gifts (exact delta coins, zero dropped repeats!)
    conn.on(WebcastEvent.GIFT, (data) => {
      if (!isActive()) return;
      try {
        markPacket();
        const createTimeMs = Number(data?.common?.createTime || 0);
        if (createTimeMs > 1000000000000 && this._connectedAt > 0 && createTimeMs < this._connectedAt - 25000) {
          return;
        }

        const msgId = String(data?.common?.msgId || data?.msgId || "");
        if (msgId && !addBoundedSet(this.seenGiftMsgIds, msgId, 2500)) return;

        const giftObj = data?.gift || data?.giftDetails || data?.extendedGiftInfo || {};
        const extObj = data?.extendedGiftInfo || {};
        const user = extractUser(data);
        if (!checkIncomingComment("ok", user.nickname, user.username).safe) {
          console.log(`[TikTok GIFT SAFETY DROP] unsafe identity @${user.username}`);
          return;
        }

        const giftId = String(data?.giftId || giftObj.id || extObj.id || "gift");
        const groupId = String(data?.groupId || "");
        const rawRepeat = Math.max(1, Number(data?.repeatCount || data?.comboCount || 1));
        const rawGroup = Math.max(1, Number(data?.groupCount || 1));
        const repeatCount = (rawRepeat === 1 && rawGroup > 1) ? rawGroup : rawRepeat;
        const diamondUnit = Math.max(
          1,
          Number(
            giftObj.diamondCount ??
            giftObj.diamond_count ??
            extObj.diamondCount ??
            extObj.diamond_count ??
            data?.diamondCount ??
            1
          )
        );
        const totalCoins = Math.max(1, Math.floor(diamondUnit * repeatCount));
        const giftName = String(
          giftObj.name ||
          giftObj.giftName ||
          extObj.name ||
          extObj.giftName ||
          data?.giftName ||
          "Gift"
        ).trim();

        // Proto v3: gift.type === 1 or gift.combo === true indicates streakable combo gift;
        // non-streakable gifts (Galaxy, Lion, Crown, etc.) emit with repeatEnd === 0 and MUST fire immediately!
        const giftType = Number(giftObj.type ?? extObj.type ?? data?.giftType ?? 0);
        const isStreakable = giftType === 1 || giftObj.combo === true || Boolean(groupId && (data?.repeatEnd === 0 || data?.repeatEnd === 1));
        const repeatEnded = data?.repeatEnd === 1 || data?.repeatEnd === true || !isStreakable;

        const emitGift = (payload) => {
          this.state.giftCount = (this.state.giftCount || 0) + 1;
          this.state.giftCoinsTotal = (this.state.giftCoinsTotal || 0) + Number(payload.coins || 0);
          console.log(`[TikTok GIFT #${this.state.giftCount}] ${payload.nickname} (@${payload.username}) -> ${payload.giftName} x${payload.repeatCount} (+${payload.coins} koin, total combo=${payload.comboTotalCoins || payload.coins})`);
          this.emitStatus(false);
          this.onEvent({ type: "tiktok_gift", payload });
        };

        const basePayload = {
          id: msgId ? `gift_${msgId}` : `gift_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          ...user,
          giftId,
          giftName,
          diamondUnit,
          repeatCount,
          coins: totalCoins,
          fromTikTok: true,
          timestamp: Date.now()
        };

        // Fast path: non-streakable single gift -> emit IMMEDIATELY with 0ms delay!
        if (!isStreakable) {
          emitGift({ ...basePayload, comboTotalCoins: totalCoins });
          return;
        }

        // Streakable combo gift: track exact delta by (user + giftId + groupId)
        const comboKey = `${user.username.toLowerCase()}:${giftId}:${groupId || "single"}`;
        let existing = this.pendingGifts.get(comboKey);

        // If a brand-new combo started on the same key (repeatCount reset lower than previous!), flush & reset cleanly!
        if (existing && repeatCount < existing.lastRepeatCount) {
          clearTimeout(existing.timer);
          clearTimeout(existing.cleanupTimer);
          const leftover = Math.max(0, existing.payload.coins - existing.emittedCoins);
          if (leftover > 0) {
            emitGift({ ...existing.payload, coins: leftover, comboTotalCoins: existing.payload.coins });
          }
          this.pendingGifts.delete(comboKey);
          existing = null;
        }

        if (existing) clearTimeout(existing.timer);
        const prevEmitted = existing?.emittedCoins || 0;

        const emitDelta = (entryPayload, alreadyEmitted) => {
          const deltaCoins = Math.max(0, entryPayload.coins - alreadyEmitted);
          if (deltaCoins <= 0) return alreadyEmitted;
          emitGift({ ...entryPayload, coins: deltaCoins, comboTotalCoins: entryPayload.coins });
          return entryPayload.coins;
        };

        if (repeatEnded) {
          if (existing?.cleanupTimer) clearTimeout(existing.cleanupTimer);
          this.pendingGifts.delete(comboKey);
          emitDelta(basePayload, prevEmitted);
        } else {
          // Bound pendingGifts map size under massive gift storms (max 400 active combos)
          if (!existing && this.pendingGifts.size >= 400) {
            const oldestKey = this.pendingGifts.keys().next().value;
            const oldest = this.pendingGifts.get(oldestKey);
            if (oldest) {
              clearTimeout(oldest.timer);
              clearTimeout(oldest.cleanupTimer);
              const delta = Math.max(0, oldest.payload.coins - oldest.emittedCoins);
              if (delta > 0) emitGift({ ...oldest.payload, coins: delta, comboTotalCoins: oldest.payload.coins });
              this.pendingGifts.delete(oldestKey);
            }
          }
          const entry = {
            payload: basePayload,
            lastRepeatCount: repeatCount,
            emittedCoins: prevEmitted,
            timer: null,
            cleanupTimer: existing?.cleanupTimer || null
          };
          // If combo jumped significantly (+10 coins or first tick after 800ms), flush delta promptly!
          if (totalCoins - prevEmitted >= 30) {
            entry.emittedCoins = emitDelta(basePayload, prevEmitted);
          }
          entry.timer = setTimeout(() => {
            const cur = this.pendingGifts.get(comboKey);
            if (!cur) return;
            cur.emittedCoins = emitDelta(cur.payload, cur.emittedCoins || 0);
            clearTimeout(cur.cleanupTimer);
            cur.cleanupTimer = setTimeout(() => {
              if (this.pendingGifts.get(comboKey) === cur) this.pendingGifts.delete(comboKey);
            }, 8000);
          }, 800);
          this.pendingGifts.set(comboKey, entry);
        }
      } catch (err) {
        console.warn("[TikTok GIFT HANDLER ERR]", err?.message || err);
      }
    });

    conn.on(WebcastEvent.LIKE, (data) => {
      if (!isActive()) return;
      try {
        markPacket();
        const user = extractUser(data);
        const total = Number(data?.total ?? data?.totalLikeCount ?? 0);
        const count = Math.max(1, Number(data?.count ?? data?.likeCount ?? 1));
        if (total > this.state.totalLikes) {
          this.state.totalLikes = total;
        } else {
          this.state.totalLikes += count;
        }
        this.onEvent({
          type: "tiktok_like",
          payload: {
            username: user.username,
            nickname: user.nickname,
            avatar: user.avatar,
            bio: user.bio,
            totalLikes: this.state.totalLikes,
            likeCount: count
          }
        });
      } catch (_) {}
    });

    const emitActiveSignal = (source) => (data) => {
      if (!isActive()) return;
      try {
        markPacket();
        const user = extractUser(data);
        if (user?.username && user.username !== "penonton") {
          this.onEvent({
            type: "tiktok_viewer_active",
            payload: { username: user.username, source, timestamp: Date.now() }
          });
        }
      } catch (_) {}
    };
    if (WebcastEvent.MEMBER) conn.on(WebcastEvent.MEMBER, emitActiveSignal("member"));
    const seenFollowAt = new Map();
    const emitFollowDeduped = (data) => {
      const user = extractUser(data);
      const uKey = String(user?.username || user?.nickname || "").toLowerCase().trim();
      if (!uKey || uKey === "penonton") return;
      const now = Date.now();
      const prev = seenFollowAt.get(uKey) || 0;
      if (now - prev < 15000) return;
      seenFollowAt.set(uKey, now);
      if (seenFollowAt.size > 400) {
        const firstKey = seenFollowAt.keys().next().value;
        seenFollowAt.delete(firstKey);
      }
      this.onEvent({
        type: "tiktok_follow",
        payload: {
          username: user.username,
          nickname: user.nickname,
          avatar: user.avatar,
          timestamp: now
        }
      });
      this.onEvent({
        type: "tiktok_viewer_active",
        payload: { username: user.username, source: "follow", timestamp: now }
      });
    };

    if (WebcastEvent.FOLLOW) {
      conn.on(WebcastEvent.FOLLOW, (data) => {
        if (!isActive()) return;
        try {
          markPacket();
          emitFollowDeduped(data);
        } catch (_) {}
      });
    }
    if (WebcastEvent.SOCIAL) {
      conn.on(WebcastEvent.SOCIAL, (data) => {
        if (!isActive()) return;
        try {
          const action = Number(data?.action ?? data?.actionType ?? 0);
          const dt = String(
            data?.displayType ||
            data?.common?.displayText?.key ||
            data?.common?.displayText?.defaultPattern ||
            data?.label ||
            ""
          ).toLowerCase();
          // TikTok Webcast SocialMessage: action === 1 is ALWAYS Follow (even on localized Indonesian text!)
          const isFollow = action === 1 || /follow|mengikuti|ikuti/.test(dt);
          if (!isFollow) return;
          markPacket();
          emitFollowDeduped(data);
        } catch (_) {}
      });
    }
    if (WebcastEvent.SHARE) conn.on(WebcastEvent.SHARE, emitActiveSignal("share"));

    conn.on(WebcastEvent.ROOM_USER, (data) => {
      if (!isActive()) return;
      try {
        markPacket();
        const viewers = Number(data?.total ?? data?.viewerCount ?? 0);
        this.state.viewerCount = viewers;
        const topList = data?.ranksList || data?.topViewers || [];
        if (Array.isArray(topList) && topList.length > 0) {
          const activeNames = topList
            .map((item) => item?.user?.displayId || item?.user?.uniqueId || item?.uniqueId || "")
            .filter(Boolean);
          if (activeNames.length > 0) {
            this.onEvent({
              type: "tiktok_viewer_active",
              payload: { usernames: activeNames, source: "room_user", timestamp: Date.now() }
            });
          }
        }
        this.emitStatus(false);
      } catch (_) {}
    });

    conn.on(WebcastEvent.STREAM_END, (evt) => {
      if (!isActive()) return;
      const msSinceConnect = Date.now() - (this._connectedAt || 0);
      console.log(`[TikTok STREAM_END] @${username} (action=${evt?.action}, after=${msSinceConnect}ms)`);
      if (typeof onImmediateEnd === "function" && !this.state.connected) {
        onImmediateEnd();
      }
      this.stopWatchdog();
      this.clearPendingGifts();
      this.state.connected = false;
      this.state.connecting = false;
      this.state.lastError = `LIVE @${username} berakhir (Stream End) — klik Hubungkan setelah Go LIVE lagi.`;
      this.shouldStayConnected = false;
      this.emitStatus(true);
    });

    conn.on(ControlEvent.DISCONNECTED, (info) => {
      if (!isActive()) return;
      console.log(`[TikTok DISCONNECTED] @${username} (code=${info?.code ?? "?"} reason=${info?.reason || ""})`);
      this.stopWatchdog();
      this.clearPendingGifts();
      this.state.connected = false;
      this.state.connecting = false;
      if (!this.shouldStayConnected || !this.autoReconnect) {
        this.shouldStayConnected = false;
        this.resetLiveSessionMetrics();
        if (!this.state.lastError) {
          this.state.lastError = "Koneksi TikTok terputus — klik Hubungkan untuk menyambung lagi.";
        }
        this.emitStatus(true);
        return;
      }
      this.emitStatus(true);
      this.scheduleAutoReconnect(username);
    });

    conn.on(ControlEvent.ERROR, (err) => {
      if (!isActive()) return;
      const msg = err?.info || err?.message || String(err);
      console.warn(`[TikTok ERROR] @${username}: ${msg}`);
      this.state.lastError = msg;
      this.emitStatus(true);
    });
  }

  scheduleAutoReconnect(username) {
    if (!this.shouldStayConnected || !this.autoReconnect) return;
    this.reconnectAttempts += 1;
    if (this.reconnectAttempts > 10) {
      this.shouldStayConnected = false;
      this.state.connecting = false;
      this.resetLiveSessionMetrics();
      this.state.lastError = "Koneksi terputus terlalu lama — klik Hubungkan manual saat LIVE siap.";
      this.emitStatus(true);
      return;
    }
    const delayMs = Math.min(45000, 8000 + this.reconnectAttempts * 4000);
    console.log(`[TikTok AUTO-RECONNECT] #${this.reconnectAttempts} for @${username} in ${delayMs}ms...`);
    this.state.connecting = true;
    this.state.lastError = `Koneksi TikTok terputus — menyambung ulang otomatis (#${this.reconnectAttempts})...`;
    this.emitStatus(true);
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (!this.shouldStayConnected || !this.autoReconnect) return;
      this.connect(username, {
        eulerApiKey: this.lastEulerApiKey,
        sessionId: this.lastSessionId,
        ttTargetIdc: this.lastTargetIdc,
        isAutoReconnect: true
      }).catch(() => {});
    }, delayMs);
  }

  async reconnectNow() {
    if (!this.shouldStayConnected || !this.autoReconnect || this.state.connected || !this.state.username) {
      return this.getStatus();
    }
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    try {
      return await this.connect(this.state.username, {
        eulerApiKey: this.lastEulerApiKey,
        sessionId: this.lastSessionId,
        ttTargetIdc: this.lastTargetIdc,
        isAutoReconnect: true
      });
    } catch (_) {
      return this.getStatus();
    }
  }

  async cleanupConnectionOnly() {
    this.stopWatchdog();
    this.clearPendingGifts();
    if (this.connection) {
      const old = this.connection;
      this.connection = null;
      try {
        await Promise.race([
          Promise.resolve(old.disconnect()),
          new Promise((r) => setTimeout(r, 2500))
        ]);
      } catch (_) {}
    }
  }

  resetLiveSessionMetrics() {
    this.state.viewerCount = 0;
    this.state.totalLikes = 0;
    this.state.chatCount = 0;
    this.state.giftCount = 0;
    this.state.giftCoinsTotal = 0;
    this.state.roomId = "";
  }

  async disconnect() {
    this._connectGen = ++this._connectSeq;
    this.shouldStayConnected = false;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    await this.cleanupConnectionOnly();
    this.state.connected = false;
    this.state.connecting = false;
    this.state.lastError = "";
    this.resetLiveSessionMetrics();
    this.emitStatus(true);
  }
}
