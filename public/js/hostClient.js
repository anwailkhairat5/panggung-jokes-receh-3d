// Panggung Jokes Receh 3D v6 — Host Mobile Remote with Native Local HD 3D Stage, 360° Customizer,
// Strict 3-Stage Judging + Forced Gold 10, 9-Tier Gift Coin Simulator & Live ElevenLabs Credit Monitor (/host)

import { LiveMicVoiceEngine } from "./rtcVoice.js";
import { ComedyAudioEngine } from "./audio.js";
import { SlideUpDrawer } from "./livePreviewShell.js";
import { NativeStagePreview3D } from "./nativeStagePreview.js";
import { CharacterCustomizer3D, buildDefaultAppearance } from "./customizer3d.js";
import { bindLocalGfxModal } from "./localGfxPrefs.js";
import { AudioLibraryCutterUI } from "./audioCutter.js?v=837";
import { checkIncomingComment } from "./safetyFilter.js";
import {
  JUDGE_CHARACTER_CATALOG,
  CUSTOMIZER_OPTIONS,
  SIMULATOR_JOKE_SAMPLES,
  mapScoreToJudgeExpression
} from "./comedyPresets.js?v=837";

const $ = (id) => document.getElementById(id);

const preview3D = new NativeStagePreview3D($("scene-canvas"));
preview3D.mount();

const drawer = new SlideUpDrawer({
  sheetEl: $("host-sheet"),
  handleEl: $("host-sheet-handle"),
  backdropEl: $("host-sheet-backdrop"),
  peekBtnEl: $("btn-host-peek"),
  onToggle: (open) => {
    $("host-bottom-dock")?.classList.toggle("hidden", open);
  }
});

let socket = null;
let appConfig = {};
let audioLibraryState = { items: [], assignments: {} };
let hostAudioCutter = null;
const hostGameAudio = new ComedyAudioEngine();
hostGameAudio.setMuted(true); // Muted by default on /host so laptop speakers don't double; 1-tap 🔇/🔊 to monitor!
let hostGameAudioMuted = true;
let roomState = { mode: "live_panel", roomCode: "RC-LIVE", judgingActive: false, forceGolden10: false, talkingPhase: false, talkingSlotIndex: -1, turnMode: "manual", talkTurnEndsAt: 0, urls: {}, judges: [] };
let stageState = { queue: [], current: null, stats: {}, blockedLog: [], paused: false };
let hostSelectedAvatar = "bang_budi";
let hostAppearance = buildDefaultAppearance("bang_budi");
let hostSeated = false;
let hostSlotIndex = -1;
let hostPickedScore = null;
let hostVoted = false;
let hostTalkInterval = null;
let lastJuriQrUrl = "";
let hostCust3D = null;

const voice = new LiveMicVoiceEngine({
  myPeerId: () => socket?.id || null,
  sendSignal: (targetSocketId, signal) => socket?.emit("rtc_signal", { targetSocketId, signal }),
  shouldPlayRemoteAudio: () => true,
  antiEchoDuck: true,
  onLocalMouth: (amp, speaking, shouldRelay) => {
    const vu = $("host-vu-fill");
    const ico = $("host-mouth-ico");
    const bars = $("host-mic-vu")?.children;
    const live = voice.micActive && !voice.localMuted;
    if (vu) vu.style.width = `${Math.round(amp * 100)}%`;
    if (ico) ico.textContent = amp > 0.42 ? "😮" : (amp > 0.08 ? "😃" : "😐");
    if (bars && bars.length) {
      const w = [0.55, 0.85, 1.0, 0.8, 0.5];
      for (let i = 0; i < bars.length; i++) {
        bars[i].style.height = `${live ? Math.max(3, Math.min(13, Math.round(3 + amp * 12 * w[i]))) : 3}px`;
      }
    }
    if (hostSeated && hostSlotIndex >= 0) {
      preview3D.setJudgeMouth(hostSlotIndex, amp);
      if (shouldRelay && socket?.connected) {
        socket.volatile.emit("m", new Uint8Array([Math.round(amp * 255)]));
      }
    }
  },
  onStatusChange: ({ micActive, muted, error }) => {
    const live = micActive && !muted;
    const btn = $("btn-host-mic");
    const topBtn = $("btn-host-mic-top");
    const topLbl = $("host-mic-top-lbl");
    const errEl = $("host-mic-err");
    if (btn) {
      btn.className = `btn ${live ? "green" : ""}`.trim();
      btn.textContent = live ? "🎙️ Mic HP ON (LIVE)" : "🔇 Mic HP Mati";
    }
    if (topBtn) topBtn.classList.toggle("on", live);
    if (topLbl) topLbl.textContent = live ? "🎙️ Mic ON" : "🎙️ Mic HP";
    if (errEl) {
      if (error) {
        errEl.innerHTML = `${escapeHtml(error)} <button type="button" class="btn gold" style="padding:4px 9px;margin-left:6px;font-size:11px;" id="btn-host-mic-retry">🔄 Coba Lagi</button>`;
        errEl.classList.remove("hidden");
        $("btn-host-mic-retry")?.addEventListener("click", () => voice.startMic());
      } else {
        errEl.classList.add("hidden");
      }
    }
    if (hostSeated && socket?.connected) {
      socket.emit("judge_update", { isHost: true, muted: !live });
    }
  }
});

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m]));
}

function renderElevenLabsCredits(info = {}) {
  const remEl = $("host-el-rem");
  const barEl = $("host-el-bar");
  if (!remEl) return;
  if (!info.ok) {
    remEl.textContent = info.error || "API Key belum aktif / Mode Gratis";
    if (barEl) barEl.style.width = "0%";
    return;
  }
  const rem = Number(info.remaining ?? 0);
  const lim = Math.max(1, Number(info.limit ?? 10000));
  const pct = Math.max(0, Math.min(100, Math.round((rem / lim) * 100)));
  remEl.textContent = `Sisa: ${rem.toLocaleString("id-ID")} / ${lim.toLocaleString("id-ID")} (${pct}%) • ${info.tier || ""}`;
  if (barEl) barEl.style.width = `${pct}%`;
}

function renderAvatarGrid() {
  const el = $("host-avatar-grid");
  if (!el) return;
  el.innerHTML = JUDGE_CHARACTER_CATALOG.map((c) => `
    <button type="button" class="av-card ${c.id === hostSelectedAvatar ? "selected" : ""}" data-av="${c.id}">
      <div class="em">${c.emoji}</div>
      <div class="nm">${c.label}</div>
    </button>
  `).join("");
  el.onclick = (e) => {
    const btn = e.target.closest("[data-av]");
    if (!btn) return;
    hostSelectedAvatar = btn.dataset.av;
    hostAppearance = buildDefaultAppearance(hostSelectedAvatar);
    renderAvatarGrid();
    if (hostSeated) socket?.emit("judge_update", { isHost: true, avatarId: hostSelectedAvatar, appearance: hostAppearance });
  };
}

function renderHostStrictJudgingPad() {
  const scoreStep = $("host-score-step");
  const scorePad = $("host-score-pad");
  const stepLbl = $("host-judge-step-lbl");
  const scoreLbl = $("host-score-step-lbl");
  const waitMsg = $("host-wait-msg");
  const isJudging = Boolean(roomState.judgingActive);
  const forced10 = Boolean(roomState.forceGolden10);

  if (!isJudging) {
    scoreStep?.classList.add("hidden");
    waitMsg?.classList.add("hidden");
    if (stepLbl) stepLbl.textContent = "⏳ Menunggu peserta selesai — panel nilai 1–10 muncul otomatis!";
    return;
  }

  if (hostVoted) {
    scoreStep?.classList.add("hidden");
    waitMsg?.classList.remove("hidden");
    const m = mapScoreToJudgeExpression(hostPickedScore);
    if (stepLbl) stepLbl.textContent = `✅ NILAI ${hostPickedScore}/10 TERKIRIM (${m.label})`;
    return;
  }

  waitMsg?.classList.add("hidden");
  scoreStep?.classList.remove("hidden");
  if (stepLbl) {
    stepLbl.textContent = forced10
      ? "🏆 VIP 100+ KOIN — KLIK AUTO GOLDEN 10!"
      : "⭐ PILIH NILAI JURI (1 – 10) • EKSPRESI OTOMATIS:";
  }
  if (scoreLbl) scoreLbl.classList.toggle("hidden", forced10);

  if (scorePad) {
    if (forced10) {
      scorePad.classList.add("forced-gold");
      scorePad.innerHTML = `<button type="button" class="sc-btn gold-forced" data-sc="10">🏆 10 / 10 — AUTO GOLDEN VIP!</button>`;
    } else {
      scorePad.classList.remove("forced-gold");
      scorePad.innerHTML = Array.from({ length: 10 }, (_, i) => i + 1)
        .map((sc) => `<button type="button" class="sc-btn ${hostPickedScore === sc ? "picked" : ""}" data-sc="${sc}">${sc}</button>`)
        .join("");
    }
    scorePad.onclick = (e) => {
      const btn = e.target.closest("[data-sc]");
      if (!btn || !hostSeated) return;
      hostPickedScore = Number(btn.dataset.sc);
      hostVoted = true;
      socket?.emit("judge_vote", { isHost: true, kind: "score", value: hostPickedScore });
      renderHostStrictJudgingPad();
      setTimeout(() => drawer.close(), 320);
    };
  }
}

// ============================================================================
// 360° 3D CHARACTER CUSTOMIZER MODAL FOR HOST
// ============================================================================
function openHostCustomizer() {
  $("host-cust-modal")?.classList.remove("hidden");
  if ($("hc-crown-chk")) $("hc-crown-chk").checked = Boolean(hostAppearance.hasCrown);
  renderHostCustOptions();
  requestAnimationFrame(() => {
    const cv = $("host-cust-canvas");
    if (!cv) return;
    hostCust3D?.destroy();
    hostCust3D = new CharacterCustomizer3D(cv);
    hostCust3D.rebuildCharacter(hostSelectedAvatar, hostAppearance, true);
  });
}

function closeHostCustomizer() {
  $("host-cust-modal")?.classList.add("hidden");
  if (hostCust3D) { hostCust3D.destroy(); hostCust3D = null; }
}

function renderHostCustOptions() {
  const or = $("hc-outfit-row");
  if (or) {
    or.innerHTML = CUSTOMIZER_OPTIONS.outfitPalettes.map((p) => `
      <button type="button" class="swatch-dot ${hostAppearance.outfitPrimary === p.primary ? "active" : ""}"
        style="background:linear-gradient(135deg,${p.primary},${p.secondary});"
        data-op="${p.primary}" data-os="${p.secondary}" data-oa="${p.accent}"></button>
    `).join("");
    or.onclick = (e) => {
      const b = e.target.closest("[data-op]");
      if (!b) return;
      hostAppearance.outfitPrimary = b.dataset.op;
      hostAppearance.outfitSecondary = b.dataset.os;
      hostAppearance.accentColor = b.dataset.oa;
      renderHostCustOptions();
      hostCust3D?.rebuildCharacter(hostSelectedAvatar, hostAppearance, false);
    };
  }
  const hr = $("hc-hair-row");
  if (hr) {
    hr.innerHTML = CUSTOMIZER_OPTIONS.hairStyles.map((h) => `
      <button type="button" class="opt-pill ${hostAppearance.hairStyle === h.id ? "active" : ""}" data-hs="${h.id}">${h.label}</button>
    `).join("");
    hr.onclick = (e) => {
      const b = e.target.closest("[data-hs]");
      if (!b) return;
      hostAppearance.hairStyle = b.dataset.hs;
      renderHostCustOptions();
      hostCust3D?.rebuildCharacter(hostSelectedAvatar, hostAppearance, false);
    };
  }
  const hcr = $("hc-hair-col-row");
  if (hcr) {
    hcr.innerHTML = CUSTOMIZER_OPTIONS.hairColors.map((c) => `
      <button type="button" class="swatch-dot ${hostAppearance.hairColor === c.hex ? "active" : ""}" style="background:${c.hex};" data-hc="${c.hex}"></button>
    `).join("");
    hcr.onclick = (e) => {
      const b = e.target.closest("[data-hc]");
      if (!b) return;
      hostAppearance.hairColor = b.dataset.hc;
      renderHostCustOptions();
      hostCust3D?.rebuildCharacter(hostSelectedAvatar, hostAppearance, false);
    };
  }
  const gr = $("hc-glasses-row");
  if (gr) {
    gr.innerHTML = CUSTOMIZER_OPTIONS.glassesStyles.map((g) => `
      <button type="button" class="opt-pill ${hostAppearance.glassesStyle === g.id ? "active" : ""}" data-gs="${g.id}">${g.label}</button>
    `).join("");
    gr.onclick = (e) => {
      const b = e.target.closest("[data-gs]");
      if (!b) return;
      hostAppearance.glassesStyle = b.dataset.gs;
      renderHostCustOptions();
      hostCust3D?.rebuildCharacter(hostSelectedAvatar, hostAppearance, false);
    };
  }
  const nr = $("hc-neck-row");
  if (nr) {
    nr.innerHTML = CUSTOMIZER_OPTIONS.neckAccessories.map((n) => `
      <button type="button" class="opt-pill ${hostAppearance.neckAccessory === n.id ? "active" : ""}" data-na="${n.id}">${n.label}</button>
    `).join("");
    nr.onclick = (e) => {
      const b = e.target.closest("[data-na]");
      if (!b) return;
      hostAppearance.neckAccessory = b.dataset.na;
      renderHostCustOptions();
      hostCust3D?.rebuildCharacter(hostSelectedAvatar, hostAppearance, false);
    };
  }
  const er = $("hc-emo-row");
  if (er) {
    er.innerHTML = CUSTOMIZER_OPTIONS.defaultEmotions.map((em) => `
      <button type="button" class="opt-pill ${hostAppearance.defaultEmotion === em.id ? "active" : ""}" data-em="${em.id}">${em.label}</button>
    `).join("");
    er.onclick = (e) => {
      const b = e.target.closest("[data-em]");
      if (!b) return;
      hostAppearance.defaultEmotion = b.dataset.em;
      renderHostCustOptions();
      hostCust3D?.triggerPreviewEmotion(b.dataset.em);
    };
  }
}

function isHostInsecureNonLocalhost() {
  return !window.isSecureContext && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
}

function updateHostHttpsBanner() {
  const bar = $("host-https-banner");
  if (!bar) return;
  if (!isHostInsecureNonLocalhost()) {
    bar.classList.add("hidden");
    return;
  }
  bar.classList.remove("hidden");
  if ($("host-https-msg")) {
    $("host-https-msg").textContent = "🔒 Mic HP butuh HTTPS. Buka aplikasi melalui alamat HTTPS hosting (Render/Railway).";
  }
  $("host-https-btn")?.classList.add("hidden");
}

function renderRoomUI(room) {
  if (!room) return;
  if (room.urls) updateHostHttpsBanner(room.urls);
  const wasJudging = Boolean(roomState.judgingActive);
  roomState = room;
  const judges = room.judges || [];
  const mySeatIdx = judges.findIndex((j) => j.socketId === socket?.id || j.isHost);
  hostSeated = mySeatIdx >= 0;
  hostSlotIndex = mySeatIdx;

  if (!wasJudging && room.judgingActive) {
    hostPickedScore = null;
    hostVoted = false;
    if (hostSeated) drawer.open();
  } else if (wasJudging && !room.judgingActive) {
    hostPickedScore = null;
    hostVoted = false;
  }

  const me = judges[mySeatIdx];
  if (me && room.judgingActive) {
    if (me.voted) { hostVoted = true; hostPickedScore = me.score; }
  }

  preview3D.syncRoom(room);

  if ($("top-stats-line")) $("top-stats-line").textContent = `${judges.length}/3 Juri • Q:${(stageState.queue || []).length}`;
  if ($("host-seat-status")) $("host-seat-status").textContent = hostSeated ? `🟢 Kursi #${mySeatIdx + 1}` : "Belum duduk (0/3)";

  $("btn-host-join-seat")?.classList.toggle("hidden", hostSeated);
  $("btn-host-leave-seat")?.classList.toggle("hidden", !hostSeated);
  $("host-judge-actions")?.classList.toggle("hidden", !hostSeated);

  if ($("judging-state-badge")) {
    $("judging-state-badge").textContent = room.judgingActive
      ? (room.forceGolden10 ? "🏆 VIP 100+ GOLDEN 10!" : "🟢 PENILAIAN AKTIF!")
      : (room.talkingPhase ? `🎙️ KOMENTAR JURI #${(room.talkingSlotIndex ?? 0) + 1}` : "Standby");
  }

  // Stage 3 Talking Turn Banner (supports Manual & Auto Timer mode!)
  clearInterval(hostTalkInterval);
  const talkBar = $("host-talk-banner");
  if (room.talkingPhase && room.talkingSlotIndex >= 0) {
    const sp = judges[room.talkingSlotIndex];
    const isMine = sp && (sp.socketId === socket?.id || sp.isHost);
    const baseTxt = isMine ? "🎙️ GILIRAN KAMU BERKOMENTAR!" : `🎙️ Giliran Juri #${room.talkingSlotIndex + 1}: ${sp?.name || "Juri"}`;
    const updateTxt = () => {
      if (!$("host-talk-text")) return;
      if (room.turnMode === "auto" && room.talkTurnEndsAt) {
        const rem = Math.max(0, Math.ceil((room.talkTurnEndsAt - Date.now()) / 1000));
        $("host-talk-text").textContent = `${baseTxt} (${rem}s)`;
      } else {
        $("host-talk-text").textContent = baseTxt;
      }
    };
    updateTxt();
    if (room.turnMode === "auto" && room.talkTurnEndsAt) hostTalkInterval = setInterval(updateTxt, 300);
    if ($("btn-host-talk-done")) $("btn-host-talk-done").textContent = isMine ? "✅ Selesai" : "⏭ Lanjut";
    talkBar?.classList.remove("hidden");
  } else {
    talkBar?.classList.add("hidden");
  }

  renderHostStrictJudgingPad();

  $("btn-m-live")?.classList.toggle("green", room.mode === "live_panel");
  $("btn-m-ai")?.classList.toggle("green", room.mode === "ai");

  if ($("juri-room-code")) $("juri-room-code").textContent = room.roomCode;
  if ($("host-roster-count")) $("host-roster-count").textContent = `${judges.length}/3 Juri`;

  const juriPath = room.urls?.juriPath
    || `/juri?r=${encodeURIComponent(room.roomCode || "")}&t=${encodeURIComponent(room.inviteToken || "")}`;
  const isLoopback = /^(localhost|127\.0\.0\.1|\[::1\]|127\.0\.0\.1\.nip\.io)$/i.test(window.location.hostname);
  const isPrivateLan = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname);
  let shareOrigin = window.location.origin.replace(/\/+$/, "");
  if ((isLoopback || isPrivateLan) && room.urls?.httpsPort && room.urls?.lanIp && room.urls.lanIp !== "127.0.0.1") {
    shareOrigin = `https://${room.urls.lanIp}:${room.urls.httpsPort}`;
  } else if (isLoopback && room.urls?.lanIp && room.urls.lanIp !== "127.0.0.1") {
    shareOrigin = `http://${room.urls.lanIp}:${window.location.port || room.urls.port || 3001}`;
  }
  const juriUrl = `${shareOrigin}${juriPath}`;
  if ($("host-juri-url-txt")) $("host-juri-url-txt").textContent = juriUrl;
  if ($("btn-copy-juri")) $("btn-copy-juri").disabled = false;
  if (juriUrl !== lastJuriQrUrl) {
    lastJuriQrUrl = juriUrl;
    if ($("host-juri-qr")) $("host-juri-qr").src = `/api/qr.png?text=${encodeURIComponent(juriUrl)}`;
  }

  const rEl = $("host-roster-list");
  if (rEl) {
    rEl.innerHTML = judges.length
      ? judges.map((j, idx) => {
          const av = JUDGE_CHARACTER_CATALOG.find((c) => c.id === j.avatarId);
          return `
            <div class="q-item ${j.speaking ? "live" : ""}">
              <div class="q-head">
                <strong>#${idx + 1} ${av?.emoji || "🎭"} ${escapeHtml(j.name)} ${j.isHost ? "(HOST)" : ""}</strong>
                <span style="font-size:11px;font-weight:800;color:${j.speaking ? "#6ee7b7" : "#94a3b8"};">
                  ${j.speaking ? "🔊 Bicara" : (j.muted ? "🔇 Mute" : "🎙️ On")} ${j.score ? `• Skor ${j.score}` : ""}
                </span>
              </div>
              ${!j.isHost ? `<div class="q-actions"><button class="btn red" data-kick="${j.socketId}">👢 Kick Juri</button></div>` : ""}
            </div>
          `;
        }).join("")
      : `<div style="font-size:12px;color:var(--muted);font-style:italic;">Kursi juri kosong (0/3).</div>`;

    rEl.onclick = async (e) => {
      const btn = e.target.closest("[data-kick]");
      if (!btn) return;
      await fetch("/api/room/kick", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ socketId: btn.dataset.kick }) });
    };
  }
}

function renderStageStateUI(st) {
  if (!st) return;
  stageState = st;
  preview3D.syncContestant(st.current);

  if ($("top-stats-line")) $("top-stats-line").textContent = `${(roomState.judges || []).length}/3 Juri • Q:${(st.queue || []).length}`;
  if ($("btn-stage-pause")) $("btn-stage-pause").textContent = st.paused ? "▶ Lanjut" : "⏸ Jeda";

  const cur = st.current;
  const floatJoke = $("host-joke-float");
  if (cur) {
    if ($("pj-who")) $("pj-who").textContent = `🎤 ${cur.nickname} (@${cur.username})${cur.giftBadge ? ` • ${cur.giftBadge}` : ""}`;
    if ($("pj-text")) $("pj-text").textContent = `"${cur.evaluation?.setup || cur.comment}"`;
    if ($("pj-punch")) {
      if (cur.evaluation?.punchline) {
        $("pj-punch").textContent = `👉 "${cur.evaluation.punchline}"`;
        $("pj-punch").classList.remove("hidden");
      } else $("pj-punch").classList.add("hidden");
    }
    floatJoke?.classList.remove("hidden");
  } else {
    floatJoke?.classList.add("hidden");
  }

  const qEl = $("host-queue-list");
  if (qEl) {
    const rows = [];
    if (cur) {
      rows.push(`<div class="q-item live"><div class="q-head"><strong>🎤 ${escapeHtml(cur.nickname)}</strong><span style="color:#fde047;font-weight:900;">ON STAGE</span></div><div class="q-body">"${escapeHtml(cur.comment)}"</div></div>`);
    }
    for (const q of (st.queue || [])) {
      rows.push(`<div class="q-item">
        <div class="q-head"><strong>${q.giftBadge ? `${q.giftBadge} ` : (q.isVip ? "👑 " : "")}${escapeHtml(q.nickname)}</strong><span style="color:#fde047;">${q.giftCoins ? `${q.giftCoins}🪙` : `@${escapeHtml(q.username)}`}</span></div>
        <div class="q-body">"${escapeHtml(q.comment)}"</div>
        <div class="q-actions">
          <button class="btn gold" data-promote="${q.id}">⚡ Naikkan #1</button>
          <button class="btn red" data-remove="${q.id}">🗑 Hapus</button>
        </div>
      </div>`);
    }
    qEl.innerHTML = rows.length ? rows.join("") : `<div style="font-size:12px;color:var(--muted);font-style:italic;">Antrean kosong.</div>`;
    qEl.onclick = async (e) => {
      const p = e.target.closest("[data-promote]");
      if (p) { await fetch("/api/queue/promote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.dataset.promote }) }); return; }
      const r = e.target.closest("[data-remove]");
      if (r) { await fetch("/api/queue/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.dataset.remove }) }); }
    };
  }

  const bEl = $("host-blocked-list");
  if (bEl) {
    const logs = st.blockedLog || [];
    bEl.innerHTML = logs.length
      ? logs.map((l) => `<div class="q-item"><div class="q-body" style="color:#fda4af;">🛡️ ${escapeHtml(l.text)}</div></div>`).join("")
      : `<div style="font-size:12px;color:var(--muted);">Belum ada komentar diblokir.</div>`;
  }
}

function syncSettingsForm(cfg) {
  appConfig = { ...appConfig, ...cfg };
  const setV = (id, v) => { const el = $(id); if (el && v !== undefined && document.activeElement !== el) el.value = v; };
  const setC = (id, v) => { const el = $(id); if (el) el.checked = Boolean(v); };

  if (cfg.adminJudgeAvatarId && !hostSeated) { hostSelectedAvatar = cfg.adminJudgeAvatarId; renderAvatarGrid(); }
  if (cfg.adminJudgeAppearance && !hostSeated) hostAppearance = { ...buildDefaultAppearance(hostSelectedAvatar), ...cfg.adminJudgeAppearance };
  setV("host-name-inp", cfg.adminJudgeName || "HOST UTAMA");
  setV("host-role-inp", cfg.adminJudgeRole || "Host Utama");
  if (cfg.adminMicSensitivity) {
    voice.setSensitivity(cfg.adminMicSensitivity);
    setV("rng-host-sens", cfg.adminMicSensitivity);
    if ($("lbl-host-sens")) $("lbl-host-sens").textContent = `${Number(cfg.adminMicSensitivity).toFixed(1)}×`;
  }

  setV("cfg-contestant-tts", cfg.contestantTtsProvider || "elevenlabs");
  setV("cfg-judge-tts", cfg.judgeTtsProvider || "elevenlabs");
  setV("cfg-ai", cfg.aiProvider || "auto");
  setV("cfg-countdown", String(cfg.judgingCountdownSec || 20));
  setV("cfg-turn-mode", cfg.judgeTurnMode || "manual");
  setV("cfg-turn-sec", String(cfg.judgeTurnAutoSec || 12));
  const bgmP = Math.round(Number(cfg.bgmVolume ?? 0.72) * 100);
  const sfxP = Math.round(Number(cfg.sfxVolume ?? 0.90) * 100);
  setV("cfg-bgm-vol", bgmP); if ($("lbl-s-bgm")) $("lbl-s-bgm").textContent = `${bgmP}%`;
  setV("cfg-sfx-vol", sfxP); if ($("lbl-s-sfx")) $("lbl-s-sfx").textContent = `${sfxP}%`;

  setV("cfg-gfx", cfg.graphicsQuality || "ultra");
  setC("cfg-motion-blur", cfg.motionBlurEnabled !== false);
  setC("cfg-enable-dof", cfg.enableDoF !== false && String(cfg.graphicsQuality || "ultra").toLowerCase() !== "low");
  setC("cfg-show-avatar", cfg.showViewerAvatar !== false);
  setC("cfg-show-username", cfg.showViewerUsername !== false);
  setC("cfg-show-banner", cfg.showTopBanner !== false);
  setC("cfg-show-telemetry", cfg.showLiveTelemetry !== false);
  setV("cfg-fov", Number(cfg.cameraFovOffset || 0));
  if ($("lbl-s-fov")) $("lbl-s-fov").textContent = `${Number(cfg.cameraFovOffset || 0) >= 0 ? "+" : ""}${Number(cfg.cameraFovOffset || 0)}°`;
  setV("cfg-dist", Number(cfg.cameraDistanceOffset || 0));
  if ($("lbl-s-dist")) $("lbl-s-dist").textContent = `${Number(cfg.cameraDistanceOffset || 0) >= 0 ? "+" : ""}${Number(cfg.cameraDistanceOffset || 0).toFixed(1)}m`;

  setV("cfg-tt-user", cfg.tiktokUsername || "");
  setV("cfg-yt-target", cfg.youtubeTarget || "");
  setV("cfg-sb-url", cfg.sociabuzzAlertUrl || "");
}

function showModAlert(text) {
  const el = $("host-mod-alert");
  if (!el) return;
  el.textContent = `🛡️ ${text}`;
  el.classList.remove("hidden");
  clearTimeout(showModAlert._t);
  showModAlert._t = setTimeout(() => el.classList.add("hidden"), 4500);
}

function connectSocket() {
  socket = window.io({ query: { role: "host" }, transports: ["websocket", "polling"] });

  socket.on("connect", () => {
    const p = $("host-conn-pill");
    if (p) { p.textContent = "🟢"; p.className = "conn-dot"; }
    if ($("host-live-badge")) $("host-live-badge").textContent = "🟢 HD 3D";
  });
  socket.on("disconnect", () => {
    const p = $("host-conn-pill");
    if (p) { p.textContent = "🔴"; p.className = "conn-dot err"; }
  });

  socket.on("init", (p) => {
    syncSettingsForm(p.config || {});
    if (p.audioLibrary) {
      audioLibraryState = p.audioLibrary;
      hostGameAudio.setAudioLibrary(audioLibraryState);
      hostAudioCutter?.render();
    }
    preview3D.applyConfig(p.config);
    renderRoomUI(p.room);
    renderStageStateUI(p.stage);
    if (p.liveSync) preview3D.applyStageSync(p.liveSync, true);
    updatePlatStatus(p.tiktokStatus, p.youtubeStatus);
    socket.emit("rtc_request_peers");
  });

  socket.on("elevenlabs_credits", (info) => renderElevenLabsCredits(info));
  socket.on("config_updated", (cfg) => { syncSettingsForm(cfg); preview3D.applyConfig(cfg); });
  socket.on("audio_library_updated", (lib) => {
    audioLibraryState = lib || { items: [], assignments: {} };
    hostGameAudio.setAudioLibrary(audioLibraryState);
    hostAudioCutter?.render();
  });
  socket.on("room_state", (room) => renderRoomUI(room));
  socket.on("stage_sync", (sync) => preview3D.applyStageSync(sync));
  socket.on("contestant_anim", (anim) => preview3D.applyContestantAnim(anim));
  socket.on("camera_focus", ({ shot } = {}) => { if (shot) preview3D.applyStageSync({ shot }); });
  socket.on("judge_spotlight", ({ slotIndex } = {}) => preview3D.handleJudgeSpotlight(slotIndex || 0));
  socket.on("unanimous_golden_buzzer", () => preview3D.handleUnanimousGolden());
  socket.on("judge_vote", (v) => preview3D.handleVote(v));
  socket.on("gift_event", (g) => preview3D.handleGift(g));
  socket.on("stage_skip", () => { hostGameAudio.stopSpeech(); preview3D.resetStage(); });
  socket.on("stage_reset", () => { hostGameAudio.stopSpeech(); preview3D.resetStage(); });
  socket.on("stage_snapshot", (st) => renderStageStateUI(st));
  socket.on("contestant_start", ({ contestant }) => {
    hostPickedScore = null;
    hostVoted = false;
    renderHostStrictJudgingPad();
    preview3D.syncContestant(contestant);
  });
  socket.on("judging_session", ({ active }) => {
    if (active) {
      preview3D.applyStageSync({ shot: "judges_panel" });
      if (hostSeated && !hostVoted) drawer.open();
    }
  });
  socket.on("stage_tts_play", (tts) => {
    if (hostGameAudioMuted || !tts?.text) return;
    hostGameAudio.speak({ text: tts.text, emotion: tts.emotion || "friendly", role: tts.role || "contestant", judgeIndex: Number(tts.judgeIndex || 0), gender: tts.gender || "male", speakerSeed: String(tts.speakerSeed || "") }).catch(() => {});
  });
  socket.on("stage_sfx_play", ({ slotId, itemId, score, action } = {}) => {
    if (hostGameAudioMuted) return;
    if (action === "stop_all") { hostGameAudio.stopAllSfx(); return; }
    if (itemId) { hostGameAudio.playLibraryItem(itemId, { keepOverlap: true, syncBroadcast: false }); return; }
    if (slotId) { hostGameAudio.playSfx(slotId, { score: score ?? 8, keepOverlap: true, syncBroadcast: false }); }
  });
  socket.on("moderation_blocked", (m) => showModAlert(`Diblokir — ${m.nickname}: ${m.reason}`));
  socket.on("tiktok_status", (s) => updatePlatStatus(s, null));
  socket.on("youtube_status", (s) => updatePlatStatus(null, s));

  socket.on("m", (buf) => {
    const arr = new Uint8Array(buf);
    if (arr.length >= 2) preview3D.setJudgeMouth(arr[0], arr[1] / 255);
  });
  socket.on("c", (buf) => {
    const arr = new Uint8Array(buf);
    if (arr.length >= 2) preview3D.setContestantMouth(arr[0] / 255, Boolean(arr[1]));
  });

  socket.on("rtc_peers_list", ({ peers }) => {
    for (const peer of (peers || [])) {
      if (peer.socketId && peer.socketId !== socket.id) {
        voice.connectToPeer(peer.socketId, { isObs: Boolean(peer.isObs) });
      }
    }
  });
  socket.on("stage_peer_ready", ({ stageSocketId, isObs }) => {
    if (stageSocketId && stageSocketId !== socket.id) {
      voice.connectToPeer(stageSocketId, { isObs: Boolean(isObs) });
    }
  });
  socket.on("rtc_peer_joined", ({ socketId, isObs }) => {
    if (socketId && socketId !== socket.id) {
      voice.connectToPeer(socketId, { isObs: Boolean(isObs) });
    }
  });
  socket.on("rtc_signal", async ({ fromSocketId, signal }) => {
    await voice.handleSignal(fromSocketId, signal);
  });
  socket.on("rtc_peer_left", ({ socketId }) => {
    voice.removePeer(socketId);
  });
}

let ttStat = "Offline";
let ytStat = "Offline";
function updatePlatStatus(tt, yt) {
  if (tt) {
    ttStat = tt.connected
      ? `LIVE @${tt.username} (${Number(tt.chatCount || 0)} chat • ${Number(tt.giftCount || 0)} gift)`
      : (tt.connecting ? "Menghubungkan..." : (tt.lastError ? `Offline (${tt.lastError.slice(0, 42)})` : "Offline"));
  }
  if (yt) ytStat = yt.connected ? "LIVE" : "Offline";
  if ($("plat-status-bar")) $("plat-status-bar").textContent = `TikTok: ${ttStat} • YouTube: ${ytStat}`;
}

function bindEvents() {
  document.querySelectorAll(".d-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".d-tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.tab;
      document.querySelectorAll(".tab-pane").forEach((pane) => pane.classList.toggle("hidden", pane.id !== target));
    });
  });

  // 360° Customizer Modal Buttons
  $("btn-open-host-cust")?.addEventListener("click", openHostCustomizer);
  $("btn-open-host-cust-2")?.addEventListener("click", openHostCustomizer);
  $("btn-close-host-cust")?.addEventListener("click", closeHostCustomizer);
  $("hc-crown-chk")?.addEventListener("change", (e) => {
    hostAppearance.hasCrown = Boolean(e.target.checked);
    hostCust3D?.rebuildCharacter(hostSelectedAvatar, hostAppearance, false);
  });
  $("btn-save-host-cust")?.addEventListener("click", () => {
    const name = $("host-name-inp")?.value.trim() || "HOST UTAMA";
    const roleTitle = $("host-role-inp")?.value.trim() || "Host Utama";
    if (hostSeated) {
      socket?.emit("judge_update", { isHost: true, name, roleTitle, avatarId: hostSelectedAvatar, appearance: { ...hostAppearance } });
    } else {
      socket?.emit("judge_join", { isHost: true, name, roleTitle, avatarId: hostSelectedAvatar, appearance: { ...hostAppearance } });
    }
    closeHostCustomizer();
  });

  // Stage 3 Talking Done / Next
  $("btn-host-talk-done")?.addEventListener("click", () => {
    const sp = (roomState.judges || [])[roomState.talkingSlotIndex];
    const isMine = sp && (sp.socketId === socket?.id || sp.isHost);
    socket?.emit("judge_talk_done", isMine ? { isHost: true } : { forceHost: true });
  });

  // Floating Quick Bar Actions
  $("btn-quick-judging")?.addEventListener("click", () => socket?.emit("judging_session", { active: true }));
  $("btn-quick-finish")?.addEventListener("click", () => socket?.emit("judging_session", { active: false }));
  $("btn-quick-skip")?.addEventListener("click", () => fetch("/api/stage/skip", { method: "POST" }));

  // Drawer Judging & Stage Actions
  $("btn-start-judging")?.addEventListener("click", () => { socket?.emit("judging_session", { active: true }); });
  $("btn-end-judging")?.addEventListener("click", () => { socket?.emit("judging_session", { active: false }); drawer.close(); });
  $("btn-stage-pause")?.addEventListener("click", () => fetch("/api/stage/pause", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paused: !stageState.paused }) }));
  $("btn-stage-skip")?.addEventListener("click", () => fetch("/api/stage/skip", { method: "POST" }));
  $("btn-stage-clear")?.addEventListener("click", () => fetch("/api/stage/clear-queue", { method: "POST" }));
  $("btn-stage-reset")?.addEventListener("click", () => fetch("/api/stage/reset", { method: "POST" }));

  // Host Seat & Mic
  const joinHostSeat = () => {
    const name = $("host-name-inp")?.value.trim() || "HOST UTAMA";
    const roleTitle = $("host-role-inp")?.value.trim() || "Host Utama";
    socket?.emit("judge_join", { isHost: true, name, roleTitle, avatarId: hostSelectedAvatar, appearance: { ...hostAppearance } }, (res) => {
      if (res?.ok) {
        for (const p of (res.peers || [])) voice.connectToPeer(p.socketId);
      }
    });
  };
  $("btn-host-join-seat")?.addEventListener("click", joinHostSeat);
  $("btn-host-leave-seat")?.addEventListener("click", () => { voice.setMuted(true); socket?.emit("judge_leave"); });

  const toggleHostMic = async () => {
    voice.resumeAllRemoteAudio();
    if (isHostInsecureNonLocalhost()) {
      const pub = String(roomState?.urls?.hostPublicUrl || "");
      if (pub.startsWith("https://")) {
        window.location.href = pub;
        return;
      }
    }
    if (!hostSeated) joinHostSeat();
    const res = await voice.toggleMute();
    if (res?.ok && voice.micActive && !voice.localMuted) {
      socket?.emit("rtc_request_peers");
    }
  };
  window.addEventListener("pointerdown", () => voice.resumeAllRemoteAudio(), { passive: true });
  $("btn-host-mic")?.addEventListener("click", toggleHostMic);
  $("btn-host-mic-top")?.addEventListener("click", toggleHostMic);
  $("btn-host-test-talk")?.addEventListener("click", () => { if (!hostSeated) joinHostSeat(); voice.triggerTestSpeech(2500); });
  $("rng-host-sens")?.addEventListener("input", (e) => {
    const v = Number(e.target.value);
    voice.setSensitivity(v);
    if ($("lbl-host-sens")) $("lbl-host-sens").textContent = `${v.toFixed(1)}×`;
  });

  document.querySelectorAll("[data-sfx]").forEach((btn) => {
    btn.addEventListener("click", () => socket?.emit("host_sfx", { slotId: btn.dataset.sfx }));
  });
  $("btn-host-stop-sfx")?.addEventListener("click", () => {
    hostGameAudio.stopAllSfx();
    socket?.emit("host_sfx", { action: "stop_all" });
  });
  $("btn-host-game-audio")?.addEventListener("click", () => {
    hostGameAudioMuted = !hostGameAudioMuted;
    hostGameAudio.setMuted(hostGameAudioMuted);
    if (!hostGameAudioMuted) hostGameAudio.unlock();
    const b = $("btn-host-game-audio");
    if (b) b.textContent = hostGameAudioMuted ? "🔇" : "🔊";
  });
  $("host-custom-soundboard")?.addEventListener("click", (e) => {
    const stopBtn = e.target.closest("[data-stop-all-sfx]");
    if (stopBtn) { hostGameAudio.stopAllSfx(); socket?.emit("host_sfx", { action: "stop_all" }); return; }
    const b = e.target.closest("[data-lib-sfx]");
    if (b) socket?.emit("host_sfx", { itemId: b.dataset.libSfx });
  });

  if ($("host-audio-library-mount")) {
    hostAudioCutter = new AudioLibraryCutterUI({
      containerEl: $("host-audio-library-mount"),
      soundboardTargetEl: $("host-custom-soundboard"),
      getLibrary: () => audioLibraryState,
      onLibraryUpdated: (lib) => {
        audioLibraryState = lib || { items: [], assignments: {} };
        hostGameAudio.setAudioLibrary(audioLibraryState);
      },
      onTriggerSfx: ({ itemId }) => socket?.emit("host_sfx", { itemId }),
      onStopAllSfx: () => { hostGameAudio.stopAllSfx(); socket?.emit("host_sfx", { action: "stop_all" }); },
      ensureAudioCtx: () => hostGameAudio.ensureContext()
    });
  }

  document.querySelectorAll("[data-cam]").forEach((btn) => {
    btn.addEventListener("click", () => socket?.emit("camera_focus", { shot: btn.dataset.cam, force: true }));
  });

  // Comment Simulator + Anti-Spam Lock handling
  $("btn-sim-push")?.addEventListener("click", async () => {
    const comment = $("sim-text")?.value.trim();
    const nickname = $("sim-nick")?.value.trim() || "Penonton";
    if (!comment) return;
    const chk = checkIncomingComment(comment, nickname, nickname);
    if (!chk.safe || chk.blocked) { showModAlert(chk.reason); return; }
    const res = await fetch("/api/simulate/comment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname,
        username: nickname.toLowerCase().replace(/[^a-z0-9_]/g, "") || "viewer",
        gender: $("sim-gender")?.value || "auto",
        comment
      })
    });
    const j = await res.json().catch(() => ({}));
    if (j.blocked || j.spamLocked) { showModAlert(j.error); return; }
    $("sim-text").value = "";
    drawer.close();
  });

  // 9-Tier Cumulative Gift Coin Simulator Buttons
  document.querySelectorAll("#host-coin-sim-grid [data-coins]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const coins = Number(btn.dataset.coins || 1);
      const nickname = $("sim-nick")?.value.trim() || "Sultan Budi";
      const username = nickname.toLowerCase().replace(/[^a-z0-9_]/g, "") || "sultan";
      await fetch("/api/simulate/gift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname, username, coins, giftName: `Gift ${coins} Koin` })
      });
    });
  });

  const sw = $("host-sample-wrap");
  if (sw) {
    sw.innerHTML = SIMULATOR_JOKE_SAMPLES.slice(0, 6).map((s, i) => `<button class="sample-btn" data-sidx="${i}">${s.label}</button>`).join("");
    sw.onclick = async (e) => {
      const b = e.target.closest("[data-sidx]");
      if (!b) return;
      const s = SIMULATOR_JOKE_SAMPLES[Number(b.dataset.sidx)];
      if (!s) return;
      await fetch("/api/simulate/comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: s.nickname, username: s.username, gender: s.gender, comment: s.comment })
      });
      drawer.close();
    };
  }

  // Live ElevenLabs Credit Refresh & API Key Swap
  $("btn-host-check-el")?.addEventListener("click", async () => {
    if ($("host-el-rem")) $("host-el-rem").textContent = "Mengecek saldo...";
    const info = await fetch("/api/elevenlabs/credits").then((r) => r.json()).catch(() => ({ ok: false }));
    renderElevenLabsCredits(info);
  });
  $("btn-host-el-swap")?.addEventListener("click", async () => {
    const apiKey = $("inp-host-el-swap")?.value.trim() || "";
    const res = await fetch("/api/elevenlabs/update-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey })
    }).then((r) => r.json()).catch(() => ({ ok: false }));
    if (res.credits) renderElevenLabsCredits(res.credits);
    if ($("inp-host-el-swap")) $("inp-host-el-swap").value = "";
  });

  $("btn-m-live")?.addEventListener("click", () => fetch("/api/room/mode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "live_panel" }) }));
  $("btn-m-ai")?.addEventListener("click", () => fetch("/api/room/mode", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "ai" }) }));
  $("btn-copy-juri")?.addEventListener("click", () => {
    const u = $("host-juri-url-txt")?.textContent || "";
    navigator.clipboard?.writeText(u).catch(() => {});
    $("btn-copy-juri").textContent = "✅ Disalin!";
    setTimeout(() => { $("btn-copy-juri").textContent = "📋 Salin Link Invite"; }, 1800);
  });
  $("btn-regen-code")?.addEventListener("click", () => fetch("/api/room/regenerate-invite", { method: "POST" }));

  $("cfg-bgm-vol")?.addEventListener("input", (e) => { if ($("lbl-s-bgm")) $("lbl-s-bgm").textContent = `${e.target.value}%`; });
  $("cfg-sfx-vol")?.addEventListener("input", (e) => { if ($("lbl-s-sfx")) $("lbl-s-sfx").textContent = `${e.target.value}%`; });
  $("cfg-fov")?.addEventListener("input", (e) => { if ($("lbl-s-fov")) $("lbl-s-fov").textContent = `${Number(e.target.value) >= 0 ? "+" : ""}${e.target.value}°`; });
  $("cfg-dist")?.addEventListener("input", (e) => { if ($("lbl-s-dist")) $("lbl-s-dist").textContent = `${Number(e.target.value) >= 0 ? "+" : ""}${Number(e.target.value).toFixed(1)}m`; });

  $("btn-save-all-cfg")?.addEventListener("click", async () => {
    const body = {
      contestantTtsProvider: $("cfg-contestant-tts").value,
      judgeTtsProvider: $("cfg-judge-tts").value,
      aiProvider: $("cfg-ai").value,
      judgingCountdownSec: Number($("cfg-countdown").value),
      judgeTurnMode: $("cfg-turn-mode").value,
      judgeTurnAutoSec: Number($("cfg-turn-sec").value),
      bgmVolume: Number($("cfg-bgm-vol").value) / 100,
      sfxVolume: Number($("cfg-sfx-vol").value) / 100,
      graphicsQuality: $("cfg-gfx").value,
      motionBlurEnabled: $("cfg-motion-blur").checked,
      enableDoF: $("cfg-gfx").value === "low" ? false : Boolean($("cfg-enable-dof")?.checked),
      showViewerAvatar: $("cfg-show-avatar").checked,
      showViewerUsername: $("cfg-show-username").checked,
      showTopBanner: $("cfg-show-banner").checked,
      showLiveTelemetry: $("cfg-show-telemetry").checked,
      cameraFovOffset: Number($("cfg-fov").value),
      cameraDistanceOffset: Number($("cfg-dist").value),
      tiktokUsername: $("cfg-tt-user").value.trim(),
      youtubeTarget: $("cfg-yt-target").value.trim(),
      sociabuzzAlertUrl: $("cfg-sb-url").value.trim(),
      adminMicSensitivity: Number($("rng-host-sens").value)
    };
    await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    $("btn-save-all-cfg").textContent = "✅ Tersimpan!";
    setTimeout(() => { $("btn-save-all-cfg").textContent = "💾 Simpan Semua Pengaturan ke Laptop"; }, 2000);
  });

  let ttConnBusy = false;
  $("btn-tt-conn")?.addEventListener("click", async () => {
    if (ttConnBusy) return;
    const btn = $("btn-tt-conn");
    ttConnBusy = true;
    if (btn) btn.disabled = true;
    try {
      await fetch("/api/tiktok/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: $("cfg-tt-user").value.trim() }) });
    } finally {
      ttConnBusy = false;
      if (btn) btn.disabled = false;
    }
  });
  $("btn-tt-disc")?.addEventListener("click", () => fetch("/api/tiktok/disconnect", { method: "POST" }));
  $("btn-yt-conn")?.addEventListener("click", () => fetch("/api/youtube/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target: $("cfg-yt-target").value.trim() }) }));
  $("btn-yt-disc")?.addEventListener("click", () => fetch("/api/youtube/disconnect", { method: "POST" }));
  $("btn-sb-conn")?.addEventListener("click", () => fetch("/api/sociabuzz/connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ alertUrl: $("cfg-sb-url").value.trim() }) }));
  $("btn-sb-disc")?.addEventListener("click", () => fetch("/api/sociabuzz/disconnect", { method: "POST" }));
}

bindLocalGfxModal({
  openBtn: $("btn-host-local-gfx"),
  modalEl: $("host-gfx-modal"),
  closeBtn: $("btn-host-gfx-close"),
  presetRow: $("host-gfx-preset-row"),
  chkShadows: $("chk-host-shadows"),
  chkBloom: $("chk-host-bloom"),
  chkDof: $("chk-host-dof"),
  chkRefl: $("chk-host-refl"),
  chkMotionBlur: $("chk-host-mblur"),
  badgeEl: $("host-gfx-badge"),
  onChange: (prefs) => preview3D.applyLocalGfx(prefs)
});

renderAvatarGrid();
renderHostStrictJudgingPad();
bindEvents();
connectSocket();
