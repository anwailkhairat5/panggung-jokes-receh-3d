// Panggung Jokes Receh 3D — Guest Judge Real-Time Web App Client
// Connects invited friends via ?room=CODE&token=TOKEN, syncs 3D character selection,
// streams WebRTC voice to LIVE OBS stage + other judges, drives 30Hz real-time mouth lip-sync,
// and triggers 3D reactions, buzzers & score paddles!

import { LiveMicVoiceEngine } from "./rtcVoice.js";
import { JUDGE_CHARACTER_CATALOG } from "./comedyPresets.js";

const params = new URLSearchParams(window.location.search);
const ROOM_CODE = (params.get("room") || "").trim().toUpperCase();
const INVITE_TOKEN = (params.get("token") || "").trim();

const $ = (id) => document.getElementById(id);

let ws = null;
let myPeerId = null;
let joined = false;
let selectedAvatarId = "bu_sinta";
let pickedScore = null;
let catalog = JUDGE_CHARACTER_CATALOG;

const voice = new LiveMicVoiceEngine({
  myPeerId: () => myPeerId,
  sendSignal: (targetPeerId, signal) => sendWs({ type: "rtc_signal", payload: { targetPeerId, signal } }),
  shouldPlayRemoteAudio: () => true,
  onLocalMouth: (amp, speaking, shouldRelay) => {
    const vu = $("vu-fill");
    const dot = $("mouth-dot");
    if (vu) vu.style.width = `${Math.round(amp * 100)}%`;
    if (dot) {
      dot.textContent = amp > 0.42 ? "😮" : (amp > 0.08 ? "😃" : "😐");
      dot.style.transform = `scale(${1 + amp * 0.24})`;
    }
    if (joined && shouldRelay) {
      sendWs({ type: "judge_mouth", payload: { amp, speaking } });
    }
  },
  onStatusChange: ({ micActive, muted, error }) => {
    const btn = $("btn-toggle-mic");
    const errEl = $("mic-error");
    if (btn) {
      const live = micActive && !muted;
      btn.classList.toggle("live", live);
      btn.textContent = live ? "🎙️ MIC AKTIF (ON AIR) — Klik untuk Mute" : "🔇 Mic Mati — Klik untuk Ngomong LIVE";
    }
    if (errEl) {
      if (error) {
        errEl.textContent = error;
        errEl.classList.remove("hidden");
      } else {
        errEl.classList.add("hidden");
      }
    }
    if (joined) {
      sendWs({ type: "judge_update", payload: { muted: !micActive || muted } });
    }
  }
});

function sendWs(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function setConnStatus(text, cls = "") {
  const b = $("conn-badge");
  if (!b) return;
  b.textContent = text;
  b.className = `status-chip ${cls}`.trim();
}

function showFatal(msg) {
  const f = $("fatal-banner");
  if (f) {
    f.textContent = msg;
    f.classList.remove("hidden");
  }
  $("join-card")?.classList.add("hidden");
  $("live-controls")?.classList.add("hidden");
}

function renderAvatarGrids() {
  const html = catalog.map((c) => `
    <button type="button" class="avatar-card ${c.id === selectedAvatarId ? "selected" : ""}" data-avatar-id="${c.id}">
      <div class="avatar-emoji">${c.emoji}</div>
      <div class="avatar-name">${c.label}</div>
      <div class="avatar-tag">${c.tag}</div>
    </button>
  `).join("");

  ["join-avatar-grid", "live-avatar-grid"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.innerHTML = html;
    el.onclick = (e) => {
      const btn = e.target.closest("[data-avatar-id]");
      if (!btn) return;
      selectedAvatarId = btn.dataset.avatarId;
      renderAvatarGrids();
      if (joined) {
        sendWs({ type: "judge_update", payload: { avatarId: selectedAvatarId } });
      }
    };
  });
}

function renderScorePad() {
  const pad = $("score-pad");
  if (!pad) return;
  pad.innerHTML = Array.from({ length: 10 }, (_, i) => {
    const sc = i + 1;
    return `<button type="button" class="btn-score ${pickedScore === sc ? "picked" : ""}" data-score="${sc}">${sc}</button>`;
  }).join("");
  pad.onclick = (e) => {
    const btn = e.target.closest("[data-score]");
    if (!btn || !joined) return;
    pickedScore = Number(btn.dataset.score);
    renderScorePad();
    sendWs({ type: "judge_action", payload: { action: "score", value: pickedScore } });
  };
}

function updateContestantDisplay(contestant, evaluation = null) {
  const who = $("live-contestant-who");
  const setupEl = $("live-contestant-setup");
  const punchEl = $("live-contestant-punch");
  if (!contestant) {
    if (who) who.textContent = "Menunggu peserta berikutnya...";
    if (setupEl) setupEl.textContent = "Panggung sedang siap menyambut peserta selanjutnya.";
    if (punchEl) punchEl.classList.add("hidden");
    return;
  }
  if (who) who.textContent = `🎤 ${contestant.nickname} (@${contestant.username})${contestant.isVip ? " • 👑 VIP" : ""}`;
  const ev = evaluation || contestant.evaluation;
  if (setupEl) setupEl.textContent = `"${ev?.setup || contestant.comment}"`;
  if (punchEl) {
    if (ev?.punchline) {
      punchEl.textContent = `👉 "${ev.punchline}"`;
      punchEl.classList.remove("hidden");
    } else {
      punchEl.classList.add("hidden");
    }
  }
}

function renderRoomRoster(room) {
  if (!room) return;
  if ($("room-code-label")) $("room-code-label").textContent = `Room: ${room.roomCode} • Maks ${room.maxJudges} Juri`;
  if ($("slot-counter")) $("slot-counter").textContent = `${room.judges.length}/${room.maxJudges} Juri`;
  if ($("roster-count")) $("roster-count").textContent = `${room.judges.length}`;

  const list = $("roster-list");
  if (!list) return;
  list.innerHTML = room.judges.map((j, idx) => {
    const av = catalog.find((c) => c.id === j.avatarId);
    const isMe = j.peerId === myPeerId;
    return `
      <div class="roster-row ${j.speaking ? "speaking" : ""}">
        <div>
          <strong>#${idx + 1} ${av?.emoji || "🎭"} ${escapeHtml(j.name)}${isMe ? " (Kamu)" : ""}</strong>
          <div style="font-size:11px;color:var(--muted);">${escapeHtml(j.roleTitle)} • ${av?.label || j.avatarId}</div>
        </div>
        <div style="text-align:right;font-size:11px;font-weight:800;">
          <div>${j.muted ? "🔇 Mute" : (j.speaking ? "🔊 Bicara" : "🎙️ On")}</div>
          ${j.score ? `<div style="color:var(--gold);">Skor: ${j.score}/10</div>` : ""}
        </div>
      </div>
    `;
  }).join("");
}

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m]));
}

function connectWs() {
  if (!ROOM_CODE || !INVITE_TOKEN) {
    showFatal("Link Invite Juri tidak lengkap! Minta Admin Live untuk menyalin link invite dari Dashboard.");
    setConnStatus("Link Tidak Valid", "err");
    return;
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${proto}//${location.host}/?role=guest`);

  ws.onopen = () => setConnStatus("Terhubung", "");

  ws.onmessage = async (evt) => {
    let msg;
    try { msg = JSON.parse(evt.data); } catch (_) { return; }

    if (msg.type === "init") {
      const p = msg.payload || {};
      myPeerId = p.peerId;
      if (Array.isArray(p.characterCatalog) && p.characterCatalog.length) {
        catalog = p.characterCatalog;
      }
      renderAvatarGrids();
      renderRoomRoster(p.room);
      updateContestantDisplay(p.stage?.current);
    } else if (msg.type === "judge_join_error") {
      showFatal(msg.payload?.error || "Gagal bergabung ke room juri.");
      setConnStatus("Ditolak", "err");
    } else if (msg.type === "judge_joined_ok") {
      const p = msg.payload || {};
      joined = true;
      selectedAvatarId = p.judge?.avatarId || selectedAvatarId;
      if ($("live-edit-name")) $("live-edit-name").value = p.judge?.name || "";
      $("join-card")?.classList.add("hidden");
      $("live-controls")?.classList.remove("hidden");
      setConnStatus(`🟢 LIVE Juri #${(p.slotIndex ?? 1) + 1}`, "live");
      renderAvatarGrids();
      renderScorePad();
      renderRoomRoster(p.room);
      updateContestantDisplay(p.currentContestant);

      // Connect WebRTC audio mesh to Stage/OBS & other Judges!
      for (const peer of (p.receiverPeers || [])) {
        voice.connectToPeer(peer.peerId);
      }
    } else if (msg.type === "room_state") {
      renderRoomRoster(msg.payload);
    } else if (msg.type === "contestant_start") {
      pickedScore = null;
      renderScorePad();
      updateContestantDisplay(msg.payload?.contestant, msg.payload?.evaluation);
    } else if (msg.type === "stage_snapshot") {
      if (!msg.payload?.current) updateContestantDisplay(null);
    } else if (msg.type === "stage_peer_ready") {
      if (joined && msg.payload?.stagePeerId) {
        voice.connectToPeer(msg.payload.stagePeerId);
      }
    } else if (msg.type === "rtc_signal") {
      await voice.handleSignal(msg.payload?.fromPeerId, msg.payload?.signal);
    } else if (msg.type === "rtc_peer_left") {
      voice.removePeer(msg.payload?.peerId);
    } else if (msg.type === "judge_kicked") {
      joined = false;
      voice.stopAll();
      showFatal(msg.payload?.reason || "Anda telah dikeluarkan dari panel juri oleh Admin Live.");
      setConnStatus("Dikeluarkan", "err");
    }
  };

  ws.onclose = () => {
    setConnStatus("Terputus", "err");
    if (joined) {
      joined = false;
      setTimeout(() => location.reload(), 2500);
    }
  };
}

// --- Bind UI Events ---
$("btn-join-room")?.addEventListener("click", () => {
  const name = $("inp-judge-name")?.value.trim() || "JURI TAMU";
  const roleTitle = $("inp-judge-role")?.value.trim() || "Juri Tamu";
  sendWs({
    type: "judge_join",
    payload: {
      roomCode: ROOM_CODE,
      token: INVITE_TOKEN,
      name,
      roleTitle,
      avatarId: selectedAvatarId
    }
  });
});

$("btn-toggle-mic")?.addEventListener("click", async () => {
  await voice.toggleMute();
});

$("btn-test-lipsync")?.addEventListener("click", () => {
  voice.triggerTestSpeech(2600);
});

$("rng-sens")?.addEventListener("input", (e) => {
  const v = Number(e.target.value);
  voice.setSensitivity(v);
  if ($("lbl-sens")) $("lbl-sens").textContent = `${v.toFixed(1)}×`;
});

document.querySelectorAll("[data-react]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!joined) return;
    sendWs({ type: "judge_action", payload: { action: "reaction", value: btn.dataset.react } });
  });
});

$("btn-buzzer-red")?.addEventListener("click", () => {
  if (!joined) return;
  sendWs({ type: "judge_action", payload: { action: "buzzer", value: "red" } });
});
$("btn-buzzer-green")?.addEventListener("click", () => {
  if (!joined) return;
  sendWs({ type: "judge_action", payload: { action: "buzzer", value: "green" } });
});

$("btn-save-profile")?.addEventListener("click", () => {
  if (!joined) return;
  const name = $("live-edit-name")?.value.trim();
  if (name) sendWs({ type: "judge_update", payload: { name } });
});

renderAvatarGrids();
renderScorePad();
connectWs();
