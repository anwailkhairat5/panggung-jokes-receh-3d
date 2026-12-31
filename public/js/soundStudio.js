// Comedy Sound Studio Modal — Per-Scene Custom SFX & BGM Upload, Waveform Preview, Revert & Reset All

export const SOUND_SLOTS = [
  { id: "bgm_club", group: "bgm", icon: "🎷", label: "BGM Comedy Club Lounge", hint: "Musik latar jazz-funk santai panggung (loop halus, otomatis duck saat bicara)", maxSec: 180 },
  { id: "ba_dum_tss", group: "sfx", icon: "🥁", label: "Rimshot: Ba-Dum-Tss!", hint: "Diputar tepat setelah peserta melempar punchline", maxSec: 3.0 },
  { id: "laugh_crowd", group: "sfx", icon: "😂", label: "Tawa Penonton Ngakak", hint: "Saat juri dan penonton ngakak berat", maxSec: 5.0 },
  { id: "applause", group: "sfx", icon: "👏", label: "Tepuk Tangan Hangat", hint: "Saat peserta naik panggung atau dapat nilai bagus", maxSec: 4.5 },
  { id: "cricket_garing", group: "sfx", icon: "🦗", label: "Jangkrik Garing (Krik-Krik)", hint: "KHUSUS saat jokes garing / skor rendah", maxSec: 4.5 },
  { id: "buzzer_red", group: "sfx", icon: "🔴", label: "Buzzer Merah Juri", hint: "KHUSUS saat juri memencet tombol buzzer merah", maxSec: 3.0 },
  { id: "buzzer_green", group: "sfx", icon: "🟢", label: "Buzzer Hijau / Golden Ding", hint: "Saat juri sangat suka & menekan buzzer hijau", maxSec: 2.5 },
  { id: "tomato_splat", group: "sfx", icon: "🍅", label: "Lempar Tomat / Bantal Komedi", hint: "KHUSUS saat hujan tomat 3D melayang ke panggung", maxSec: 3.5 },
  { id: "golden_fanfare", group: "sfx", icon: "🏆", label: "Fanfare Golden Receh (80+)", hint: "KHUSUS perayaan skor tinggi Raja Receh", maxSec: 5.0 },
  { id: "vip_entrance", group: "sfx", icon: "👑", label: "VIP Spotlight Entrance", hint: "Saat penonton VIP/Gift naik panggung", maxSec: 3.5 }
];

export function initSoundStudio({ audio, getConfig, onConfigUpdated }) {
  const modal = document.getElementById("sound-studio-modal");
  const btnOpen = document.getElementById("btn-open-sound-studio");
  const btnClose = document.getElementById("btn-close-sound-studio");
  const listEl = document.getElementById("sound-slot-list");
  const btnResetAll = document.getElementById("btn-reset-all-audio");
  const fileInput = document.getElementById("sound-studio-file-input");

  if (!modal || !btnOpen || !listEl) return { refresh: () => {} };

  let pendingSlotId = null;

  function render() {
    const customMap = getConfig()?.customAudio || {};
    listEl.innerHTML = SOUND_SLOTS.map((slot) => {
      const custom = customMap[slot.id];
      const badge = custom?.enabled
        ? `<span class="slot-badge custom">Custom: ${custom.fileName || "audio"}</span>`
        : `<span class="slot-badge default">Bawaan</span>`;
      return `
        <div class="sound-slot-row" data-slot="${slot.id}">
          <div class="sound-slot-info">
            <div class="sound-slot-title">${slot.icon} ${slot.label} ${badge}</div>
            <div class="sound-slot-hint">${slot.hint}</div>
          </div>
          <div class="sound-slot-actions">
            <button class="btn-mini" data-action="preview" data-slot="${slot.id}">▶ Test</button>
            <button class="btn-mini primary" data-action="upload" data-slot="${slot.id}">📁 Ganti</button>
            ${custom?.enabled ? `<button class="btn-mini danger" data-action="revert" data-slot="${slot.id}">↩ Bawaan</button>` : ""}
          </div>
        </div>`;
    }).join("");
  }

  listEl.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const slotId = btn.dataset.slot;

    if (action === "preview") {
      const custom = getConfig()?.customAudio?.[slotId];
      if (custom?.enabled) audio.playSfx(slotId, { bypassMute: true });
      else audio.previewBuiltInSlot(slotId);
    } else if (action === "upload") {
      pendingSlotId = slotId;
      fileInput.value = "";
      fileInput.click();
    } else if (action === "revert") {
      const res = await fetch("/api/audio/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId })
      });
      const j = await res.json();
      if (j.ok) {
        onConfigUpdated?.({ customAudio: j.customAudio });
        render();
      }
    }
  });

  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file || !pendingSlotId) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await fetch("/api/audio/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slotId: pendingSlotId,
          fileName: file.name,
          dataBase64: reader.result
        })
      });
      const j = await res.json();
      if (j.ok) {
        onConfigUpdated?.({ customAudio: j.customAudio });
        render();
      }
    };
    reader.readAsDataURL(file);
  });

  btnOpen.addEventListener("click", () => {
    render();
    modal.classList.remove("hidden");
  });

  btnClose?.addEventListener("click", () => {
    audio.stopPreview();
    modal.classList.add("hidden");
  });

  btnResetAll?.addEventListener("click", async () => {
    await fetch("/api/audio/reset", { method: "POST" });
    onConfigUpdated?.({ customAudio: {} });
    render();
  });

  return { refresh: render };
}
