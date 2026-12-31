// Panggung Jokes Receh 3D v7.1 — Reusable Custom BGM/SFX Library Manager + Canvas Waveform Audio Cutter
// Used inside Settings > Audio on BOTH Laptop SPA (/) AND Remote Host (/host) — Host Only!
// Supports: Multi-file upload (.mp3/.wav/.ogg), Waveform Trimmer (draggable Start/End handles + numeric seconds),
// Preview Cut, Loop Test (BGM), Save Permanent Trim, Active Slot Assignments, Custom Soundboard Pins & Stop All SFX!

import { AUDIO_EVENT_SLOTS as FALLBACK_AUDIO_EVENT_SLOTS } from "./comedyPresets.js?v=837";

function esc(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function fmtSec(sec) {
  const n = Math.max(0, Number(sec) || 0);
  if (n >= 60) {
    const m = Math.floor(n / 60);
    const r = (n % 60).toFixed(1).padStart(4, "0");
    return `${m}:${r}`;
  }
  return `${n.toFixed(2)}s`;
}

export class AudioLibraryCutterUI {
  constructor({
    containerEl,
    soundboardTargetEl = null,
    getLibrary = () => ({ items: [], assignments: {}, giftNameMap: {} }),
    getSlots = () => FALLBACK_AUDIO_EVENT_SLOTS,
    onLibraryUpdated = () => {},
    onTriggerSfx = () => {},
    onTestSlot = null,
    onStopAllSfx = () => {},
    ensureAudioCtx = () => {
      const AC = window.AudioContext || window.webkitAudioContext;
      return new AC();
    }
  }) {
    this.containerEl = containerEl;
    this.soundboardTargetEl = soundboardTargetEl;
    this.getLibrary = getLibrary;
    this.getSlots = getSlots;
    this.onLibraryUpdated = onLibraryUpdated;
    this.onTriggerSfx = onTriggerSfx;
    this.onTestSlot = onTestSlot;
    this.onStopAllSfx = onStopAllSfx;
    this.ensureAudioCtx = ensureAudioCtx;

    // Editor state
    this.editorOpen = false;
    this.editingItemId = null; // null = new upload, string = edit existing library item
    this.pendingBase64 = null;
    this.pendingFileName = "";
    this.decodedBuffer = null;
    this.peaks = [];
    this.durationSec = 0;
    this.startSec = 0;
    this.endSec = 0;
    this.nameVal = "";
    this.categoryVal = "sfx";
    this.assignSlotVal = "";
    this.pinnedVal = true;

    // Preview playback state
    this.previewSrc = null;
    this.previewStartedAt = 0;
    this.previewLoop = false;
    this.previewRaf = 0;
    this.draggingHandle = null; // "start" | "end" | null

    this.filterCat = "all"; // "all" | "bgm" | "sfx"
    this.slotGroupFilter = "all"; // "all" | "bgm" | "comedy" | "stage" | "gift"
    this.buildShell();
    this.render();
  }

  activeSlots() {
    const dynamic = typeof this.getSlots === "function" ? this.getSlots() : null;
    if (Array.isArray(dynamic) && dynamic.length >= FALLBACK_AUDIO_EVENT_SLOTS.length) return dynamic;
    return FALLBACK_AUDIO_EVENT_SLOTS;
  }

  buildShell() {
    if (!this.containerEl) return;
    this.containerEl.innerHTML = `
      <div class="ac-wrap">
        <!-- 1. UPLOAD & QUICK ACTIONS -->
        <div class="ac-top-bar">
          <div style="font-size:12.5px;font-weight:900;color:#fef08a;">🎛️ Library BGM &amp; SFX Kustom + Audio Cutter</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="ac-btn gold" data-ac="upload-bgm">🎵 Upload BGM</button>
            <button type="button" class="ac-btn blue" data-ac="upload-sfx">💥 Upload SFX</button>
            <button type="button" class="ac-btn red" data-ac="stop-all">🛑 Stop All SFX</button>
            <button type="button" class="ac-btn subtle" data-ac="reset-def">↩ Reset Default</button>
          </div>
          <input type="file" data-ac="file-inp" accept=".mp3,.wav,.ogg,.m4a,.webm,audio/*" style="display:none;" />
        </div>

        <!-- 2. MINI AUDIO CUTTER / WAVEFORM EDITOR (Hidden until uploading or clicking ✂️ Cut!) -->
        <div class="ac-editor hidden" data-ac="editor">
          <div class="ac-ed-head">
            <strong data-ac="ed-title">✂️ Mini Audio Editor (Waveform Cutter)</strong>
            <button type="button" class="ac-btn subtle xs" data-ac="ed-close">✕ Tutup</button>
          </div>
          <div class="ac-ed-meta">
            <label>Nama Audio
              <input type="text" data-ac="ed-name" maxlength="42" placeholder="Nama BGM / SFX..." />
            </label>
            <label>Kategori
              <select data-ac="ed-cat">
                <option value="sfx">💥 SFX (Efek Suara)</option>
                <option value="bgm">🎵 BGM (Musik Latar)</option>
              </select>
            </label>
            <label data-ac="ed-slot-wrap">Pasang Langsung ke Event (Opsional)
              <select data-ac="ed-slot"></select>
            </label>
          </div>

          <div class="ac-wave-box">
            <canvas data-ac="wave-canvas" width="600" height="108"></canvas>
            <div class="ac-wave-hint">👆 Geser garis EMAS kiri (Start) &amp; kanan (End) untuk potong bagian klimaks!</div>
          </div>

          <div class="ac-trim-row">
            <label>Start (dtk)
              <input type="number" step="0.05" min="0" data-ac="ed-start" />
            </label>
            <label>End (dtk)
              <input type="number" step="0.05" min="0.1" data-ac="ed-end" />
            </label>
            <div class="ac-dur-pill" data-ac="ed-dur">Durasi Potongan: 0.00s</div>
          </div>

          <label class="ac-pin-check">
            <input type="checkbox" data-ac="ed-pin" checked />
            <span>📌 Pasang juga ke Tombol Custom Soundboard Cepat</span>
          </label>

          <div class="ac-ed-actions">
            <button type="button" class="ac-btn blue" data-ac="ed-preview">▶ Preview Potongan</button>
            <button type="button" class="ac-btn subtle" data-ac="ed-loop">🔁 Loop Test</button>
            <button type="button" class="ac-btn subtle" data-ac="ed-stop">⏹ Stop</button>
            <button type="button" class="ac-btn gold" data-ac="ed-save">💾 Simpan Potongan</button>
          </div>
          <div class="ac-msg" data-ac="ed-msg"></div>
        </div>

        <!-- 3. PILIH BGM & SFX EVENT OTOMATIS (31 Slot Assignments + Per-Tier Gift + Test Button!) -->
        <div class="ac-section">
          <div class="ac-sec-head" style="flex-wrap:wrap;gap:6px;">
            <div class="ac-sec-title">🎯 Pilih Lagu BGM &amp; SFX Event Otomatis (<span data-ac="slot-count">31</span> Slot)</div>
            <div class="ac-filter-pills">
              <button type="button" class="ac-pill active" data-ac-sgrp="all">Semua</button>
              <button type="button" class="ac-pill" data-ac-sgrp="bgm">🎵 BGM</button>
              <button type="button" class="ac-pill" data-ac-sgrp="comedy">🎭 Komedi</button>
              <button type="button" class="ac-pill" data-ac-sgrp="stage">🚨 Panggung</button>
              <button type="button" class="ac-pill" data-ac-sgrp="gift">🎁 Per-Tier Gift</button>
            </div>
          </div>
          <div class="ac-assign-grid" data-ac="assign-grid"></div>
        </div>

        <!-- 3B. SFX KHUSUS PER-NAMA GIFT TIKTOK (Rose, TikTok, Finger Heart, Doughnut, Galaxy, dll.) -->
        <div class="ac-section ac-gift-box">
          <div class="ac-sec-title">🎁 SFX Khusus Per-Nama Gift TikTok (Tiap Gift Beda Suara!)</div>
          <div class="ac-gift-hint">Pilih/ketik nama gift TikTok (misal <strong>Rose</strong>, <strong>TikTok</strong>, <strong>Finger Heart</strong>, <strong>Doughnut</strong>, <strong>Galaxy</strong>) lalu pasangkan audio kustom dari Library:</div>
          <div class="ac-gift-chips">
            <button type="button" class="ac-pill" data-ac-gchip="Rose">🌹 Rose</button>
            <button type="button" class="ac-pill" data-ac-gchip="TikTok">🎵 TikTok</button>
            <button type="button" class="ac-pill" data-ac-gchip="GG">⚡ GG</button>
            <button type="button" class="ac-pill" data-ac-gchip="Finger Heart">💖 Finger Heart</button>
            <button type="button" class="ac-pill" data-ac-gchip="Doughnut">🍩 Doughnut</button>
            <button type="button" class="ac-pill" data-ac-gchip="Hand Heart">🫶 Hand Heart</button>
            <button type="button" class="ac-pill" data-ac-gchip="Galaxy">🌌 Galaxy</button>
            <button type="button" class="ac-pill" data-ac-gchip="Lion">🦁 Lion</button>
          </div>
          <div class="ac-gift-form">
            <input type="text" data-ac="gift-rule-name" maxlength="42" placeholder="Nama Gift (mis: Rose)" />
            <select data-ac="gift-rule-item"></select>
            <button type="button" class="ac-btn gold xs" data-ac="gift-rule-add">➕ Pasang</button>
          </div>
          <div class="ac-gift-rules-list" data-ac="gift-rules-list"></div>
        </div>

        <!-- 4. DAFTAR LIBRARY BGM & SFX TERSIMPAN -->
        <div class="ac-section">
          <div class="ac-sec-head">
            <div class="ac-sec-title">📚 Library Audio Tersimpan (<span data-ac="lib-count">0</span>)</div>
            <div class="ac-filter-pills">
              <button type="button" class="ac-pill active" data-ac-filter="all">Semua</button>
              <button type="button" class="ac-pill" data-ac-filter="bgm">BGM</button>
              <button type="button" class="ac-pill" data-ac-filter="sfx">SFX</button>
            </div>
          </div>
          <div class="ac-lib-list" data-ac="lib-list"></div>
        </div>

        <!-- 5. CUSTOM SOUNDBOARD CEPAT -->
        <div class="ac-section">
          <div class="ac-sec-head">
            <div class="ac-sec-title">⚡ Custom Soundboard Cepat</div>
            <button type="button" class="ac-btn red xs" data-ac="stop-all">🛑 Stop All SFX</button>
          </div>
          <div class="ac-sb-grid" data-ac="sb-grid"></div>
        </div>
      </div>
    `;

    this.bindEvents();
  }

  q(sel) {
    return this.containerEl?.querySelector(`[data-ac="${sel}"]`);
  }

  bindEvents() {
    const fileInp = this.q("file-inp");
    const canvas = this.q("wave-canvas");

    this.containerEl.addEventListener("click", async (e) => {
      const sGrpBtn = e.target.closest("[data-ac-sgrp]");
      if (sGrpBtn) {
        this.slotGroupFilter = sGrpBtn.dataset.acSgrp || "all";
        this.containerEl.querySelectorAll("[data-ac-sgrp]").forEach((b) => b.classList.toggle("active", b.dataset.acSgrp === this.slotGroupFilter));
        this.renderAssignments();
        return;
      }

      const gChip = e.target.closest("[data-ac-gchip]");
      if (gChip) {
        const inp = this.q("gift-rule-name");
        if (inp) { inp.value = gChip.dataset.acGchip || ""; inp.focus(); }
        return;
      }

      const fBtn = e.target.closest("[data-ac-filter]");
      if (fBtn) {
        this.filterCat = fBtn.dataset.acFilter;
        this.containerEl.querySelectorAll("[data-ac-filter]").forEach((b) => b.classList.toggle("active", b.dataset.acFilter === this.filterCat));
        this.renderLibraryList();
        return;
      }

      const btn = e.target.closest("[data-ac]");
      if (!btn) return;
      const act = btn.dataset.ac;

      if (act === "upload-bgm" || act === "upload-sfx") {
        this.categoryVal = act === "upload-bgm" ? "bgm" : "sfx";
        if (fileInp) { fileInp.value = ""; fileInp.click(); }
      } else if (act === "slot-test") {
        const sid = btn.dataset.slot;
        if (sid) {
          if (this.onTestSlot) this.onTestSlot(sid);
          else this.onTriggerSfx?.({ slotId: sid });
        }
      } else if (act === "gift-rule-add") {
        const gName = String(this.q("gift-rule-name")?.value || "").trim();
        const itemId = String(this.q("gift-rule-item")?.value || "").trim();
        if (gName && itemId) await this.saveGiftRule(gName, itemId, false);
      } else if (act === "gift-rule-del") {
        const gName = String(btn.dataset.gname || "").trim();
        if (gName) await this.saveGiftRule(gName, null, true);
      } else if (act === "stop-all") {
        this.stopPreview();
        this.onStopAllSfx?.();
      } else if (act === "reset-def") {
        await this.resetToDefault();
      } else if (act === "ed-close") {
        this.closeEditor();
      } else if (act === "ed-preview") {
        this.playPreview(false);
      } else if (act === "ed-loop") {
        this.playPreview(true);
      } else if (act === "ed-stop") {
        this.stopPreview();
      } else if (act === "ed-save") {
        await this.saveEditor();
      } else if (act === "item-play") {
        this.onTriggerSfx?.({ itemId: btn.dataset.id });
      } else if (act === "item-cut") {
        await this.openExistingForCut(btn.dataset.id);
      } else if (act === "item-pin") {
        await this.togglePin(btn.dataset.id);
      } else if (act === "item-del") {
        await this.deleteItem(btn.dataset.id);
      } else if (act === "sb-fire") {
        this.onTriggerSfx?.({ itemId: btn.dataset.id });
      }
    });

    this.containerEl.addEventListener("change", async (e) => {
      const sel = e.target.closest("[data-ac-assign]");
      if (sel) {
        await this.assignSlot(sel.dataset.acAssign, sel.value || null);
        return;
      }
      if (e.target === this.q("ed-start")) {
        const v = Math.max(0, Math.min(this.endSec - 0.1, Number(e.target.value) || 0));
        this.startSec = v;
        this.syncTrimInputs();
        this.drawWaveform();
      } else if (e.target === this.q("ed-end")) {
        const v = Math.max(this.startSec + 0.1, Math.min(this.durationSec, Number(e.target.value) || this.durationSec));
        this.endSec = v;
        this.syncTrimInputs();
        this.drawWaveform();
      } else if (e.target === this.q("ed-cat")) {
        this.categoryVal = e.target.value;
        this.populateEditorSlots();
      }
    });

    fileInp?.addEventListener("change", async () => {
      const file = fileInp.files?.[0];
      if (!file) return;
      await this.openNewFileForCut(file, this.categoryVal);
    });

    // Interactive Waveform Handle Dragging (Mouse + Touch!)
    if (canvas) {
      const getSecFromEvent = (evt) => {
        const rect = canvas.getBoundingClientRect();
        const cx = evt.clientX ?? evt.touches?.[0]?.clientX ?? rect.left;
        const ratio = Math.max(0, Math.min(1, (cx - rect.left) / Math.max(1, rect.width)));
        return ratio * this.durationSec;
      };
      canvas.addEventListener("pointerdown", (evt) => {
        if (!this.durationSec) return;
        const sec = getSecFromEvent(evt);
        const distStart = Math.abs(sec - this.startSec);
        const distEnd = Math.abs(sec - this.endSec);
        this.draggingHandle = distStart <= distEnd ? "start" : "end";
        try { canvas.setPointerCapture?.(evt.pointerId); } catch (_) {}
        this.applyHandleDrag(sec);
      });
      canvas.addEventListener("pointermove", (evt) => {
        if (!this.draggingHandle) return;
        this.applyHandleDrag(getSecFromEvent(evt));
      });
      const endDrag = () => { this.draggingHandle = null; };
      canvas.addEventListener("pointerup", endDrag);
      canvas.addEventListener("pointercancel", endDrag);
    }
  }

  applyHandleDrag(sec) {
    if (this.draggingHandle === "start") {
      this.startSec = Math.max(0, Math.min(this.endSec - 0.1, sec));
    } else if (this.draggingHandle === "end") {
      this.endSec = Math.max(this.startSec + 0.1, Math.min(this.durationSec, sec));
    }
    this.syncTrimInputs();
    this.drawWaveform();
  }

  setMsg(text, isErr = false) {
    const el = this.q("ed-msg");
    if (!el) return;
    el.textContent = text || "";
    el.style.color = isErr ? "#fca5a5" : "#6ee7b7";
  }

  populateEditorSlots() {
    const sel = this.q("ed-slot");
    if (!sel) return;
    const cat = this.categoryVal;
    const filtered = this.activeSlots().filter((s) => s.category === cat);
    sel.innerHTML = `<option value="">— Simpan di Library saja —</option>` + filtered.map((s) =>
      `<option value="${s.id}">${s.icon} ${esc(s.label)}</option>`
    ).join("");
    if (this.assignSlotVal) sel.value = this.assignSlotVal;
  }

  extractPeaks(audioBuffer, barCount = 140) {
    const ch = audioBuffer.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / barCount));
    const peaks = [];
    for (let i = 0; i < barCount; i++) {
      let max = 0;
      const start = i * step;
      const end = Math.min(ch.length, start + step);
      for (let j = start; j < end; j++) {
        const v = Math.abs(ch[j]);
        if (v > max) max = v;
      }
      peaks.push(max);
    }
    return peaks;
  }

  async openNewFileForCut(file, category = "sfx") {
    this.stopPreview();
    this.editingItemId = null;
    this.pendingFileName = file.name;
    this.categoryVal = category;
    this.nameVal = file.name.replace(/\.[^.]+$/, "").slice(0, 42);
    this.assignSlotVal = "";
    this.pinnedVal = category === "sfx";
    this.q("editor")?.classList.remove("hidden");
    this.q("editor")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    this.q("ed-title").textContent = `✂️ Potong & Simpan Audio Baru (${file.name})`;
    this.q("ed-slot-wrap")?.classList.remove("hidden");
    this.setMsg("Memuat & memindai gelombang suara (waveform)...");

    try {
      const arrayBuf = await file.arrayBuffer();
      // Base64 encode for server upload
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      this.pendingBase64 = dataUrl;

      const ctx = this.ensureAudioCtx();
      this.decodedBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));
      this.durationSec = this.decodedBuffer.duration;
      this.startSec = 0;
      this.endSec = this.durationSec;
      this.peaks = this.extractPeaks(this.decodedBuffer, 140);

      this.q("ed-name").value = this.nameVal;
      this.q("ed-cat").value = this.categoryVal;
      this.q("ed-pin").checked = this.pinnedVal;
      this.populateEditorSlots();
      this.syncTrimInputs();
      this.drawWaveform();
      this.setMsg(`Siap dipotong! Total durasi ${fmtSec(this.durationSec)}.`);
    } catch (err) {
      this.setMsg(`Gagal decode audio: ${err?.message || err}`, true);
    }
  }

  async openExistingForCut(itemId) {
    const lib = this.getLibrary();
    const item = (lib.items || []).find((x) => x.id === itemId);
    if (!item) return;

    this.stopPreview();
    this.editingItemId = item.id;
    this.pendingBase64 = null;
    this.pendingFileName = item.fileName;
    this.categoryVal = item.category || "sfx";
    this.nameVal = item.name;
    this.pinnedVal = Boolean(item.pinnedSoundboard);
    this.q("editor")?.classList.remove("hidden");
    this.q("editor")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    this.q("ed-title").textContent = `✂️ Edit Potongan: ${item.name}`;
    this.q("ed-slot-wrap")?.classList.add("hidden");
    this.setMsg("Memuat waveform audio...");

    try {
      const res = await fetch(item.url);
      const arr = await res.arrayBuffer();
      const ctx = this.ensureAudioCtx();
      this.decodedBuffer = await ctx.decodeAudioData(arr);
      this.durationSec = this.decodedBuffer.duration;
      this.startSec = Math.max(0, Math.min(this.durationSec - 0.1, Number(item.startSec || 0)));
      this.endSec = Math.max(this.startSec + 0.1, Math.min(this.durationSec, Number(item.endSec || this.durationSec)));
      this.peaks = this.extractPeaks(this.decodedBuffer, 140);

      this.q("ed-name").value = this.nameVal;
      this.q("ed-cat").value = this.categoryVal;
      this.q("ed-pin").checked = this.pinnedVal;
      this.syncTrimInputs();
      this.drawWaveform();
      this.setMsg("Geser handle Start/End lalu klik Simpan Potongan!");
    } catch (err) {
      this.setMsg(`Gagal memuat audio: ${err?.message || err}`, true);
    }
  }

  closeEditor() {
    this.stopPreview();
    this.decodedBuffer = null;
    this.pendingBase64 = null;
    this.editingItemId = null;
    this.q("editor")?.classList.add("hidden");
  }

  syncTrimInputs() {
    const sInp = this.q("ed-start");
    const eInp = this.q("ed-end");
    const dEl = this.q("ed-dur");
    if (sInp) { sInp.max = String(Math.max(0, this.durationSec - 0.1).toFixed(2)); sInp.value = this.startSec.toFixed(2); }
    if (eInp) { eInp.max = String(this.durationSec.toFixed(2)); eInp.value = this.endSec.toFixed(2); }
    if (dEl) dEl.textContent = `Potongan: ${fmtSec(Math.max(0.1, this.endSec - this.startSec))} / ${fmtSec(this.durationSec)}`;
  }

  playPreview(loop = false) {
    if (!this.decodedBuffer) return;
    this.stopPreview();
    const ctx = this.ensureAudioCtx();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});

    const src = ctx.createBufferSource();
    src.buffer = this.decodedBuffer;
    const sSec = Math.max(0, Math.min(this.durationSec - 0.08, this.startSec));
    const eSec = Math.max(sSec + 0.08, Math.min(this.durationSec, this.endSec));
    const dur = eSec - sSec;
    src.connect(ctx.destination);

    this.previewLoop = Boolean(loop);
    this.previewSrc = src;
    this.previewStartedAt = ctx.currentTime;

    if (loop) {
      src.loop = true;
      src.loopStart = sSec;
      src.loopEnd = eSec;
      src.start(0, sSec);
    } else {
      src.onended = () => {
        if (this.previewSrc === src) this.stopPreview();
      };
      src.start(0, sSec, dur);
    }

    const animatePlayhead = () => {
      if (!this.previewSrc) return;
      const elapsed = ctx.currentTime - this.previewStartedAt;
      const posSec = this.previewLoop ? (sSec + (elapsed % dur)) : Math.min(eSec, sSec + elapsed);
      this.drawWaveform(posSec);
      this.previewRaf = requestAnimationFrame(animatePlayhead);
    };
    this.previewRaf = requestAnimationFrame(animatePlayhead);
  }

  stopPreview() {
    cancelAnimationFrame(this.previewRaf);
    this.previewRaf = 0;
    if (this.previewSrc) {
      try { this.previewSrc.onended = null; this.previewSrc.stop(); this.previewSrc.disconnect(); } catch (_) {}
      this.previewSrc = null;
    }
    this.drawWaveform(null);
  }

  drawWaveform(playheadSec = null) {
    const canvas = this.q("wave-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = "#080514";
    ctx.fillRect(0, 0, w, h);

    const dur = Math.max(0.1, this.durationSec || 1);
    const xStart = (this.startSec / dur) * w;
    const xEnd = (this.endSec / dur) * w;

    // Selected active highlight window
    ctx.fillStyle = "rgba(251, 191, 36, 0.16)";
    ctx.fillRect(xStart, 0, Math.max(2, xEnd - xStart), h);

    // Waveform bars
    const bars = this.peaks.length || 1;
    const barW = w / bars;
    for (let i = 0; i < bars; i++) {
      const bx = i * barW;
      const inRange = bx >= xStart && bx <= xEnd;
      const bh = Math.max(4, (this.peaks[i] || 0.05) * (h * 0.84));
      ctx.fillStyle = inRange ? "#38bdf8" : "rgba(148, 163, 184, 0.28)";
      ctx.fillRect(bx + 0.5, (h - bh) * 0.5, Math.max(1.5, barW - 1.5), bh);
    }

    // Dimmed inactive left/right edges
    ctx.fillStyle = "rgba(5, 3, 12, 0.55)";
    ctx.fillRect(0, 0, xStart, h);
    ctx.fillRect(xEnd, 0, w - xEnd, h);

    // Start & End golden trim handles
    for (const [hx, lbl] of [[xStart, "START"], [xEnd, "END"]]) {
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(Math.max(0, Math.min(w - 3, hx - 1.5)), 0, 3, h);
      ctx.fillStyle = "#fef08a";
      ctx.font = "bold 10px sans-serif";
      const tx = lbl === "START" ? Math.min(w - 40, hx + 4) : Math.max(4, hx - 28);
      ctx.fillText(lbl, tx, 13);
    }

    // Animated playhead
    if (playheadSec !== null && Number.isFinite(playheadSec)) {
      const px = (playheadSec / dur) * w;
      ctx.fillStyle = "#34d399";
      ctx.fillRect(px - 1, 0, 2.5, h);
    }
  }

  async saveEditor() {
    const name = String(this.q("ed-name")?.value || this.nameVal || "Audio Kustom").trim();
    const category = this.q("ed-cat")?.value || this.categoryVal;
    const pinnedSoundboard = Boolean(this.q("ed-pin")?.checked);
    const assignSlot = this.q("ed-slot")?.value || null;
    this.stopPreview();
    this.setMsg("Menyimpan permanen & sinkronisasi ke semua perangkat...");

    try {
      let res;
      if (this.editingItemId) {
        res = await fetch("/api/audio/library/update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: this.editingItemId,
            name,
            category,
            durationSec: this.durationSec,
            startSec: this.startSec,
            endSec: this.endSec,
            pinnedSoundboard
          })
        });
      } else {
        res = await fetch("/api/audio/library/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            category,
            fileName: this.pendingFileName,
            dataBase64: this.pendingBase64,
            durationSec: this.durationSec,
            startSec: this.startSec,
            endSec: this.endSec,
            assignSlot,
            pinnedSoundboard
          })
        });
      }
      const j = await res.json();
      if (!j.ok) throw new Error(j.error || "Gagal menyimpan");
      this.onLibraryUpdated?.(j.library);
      this.closeEditor();
      this.render();
    } catch (err) {
      this.setMsg(`Error: ${err.message}`, true);
    }
  }

  async assignSlot(slotId, itemId) {
    const r = await fetch("/api/audio/library/assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slotId, itemId: itemId || null })
    }).then((x) => x.json()).catch(() => null);
    if (r?.ok) {
      this.onLibraryUpdated?.(r.library);
      this.render();
    }
  }

  async saveGiftRule(giftName, itemId, remove = false) {
    const r = await fetch("/api/audio/library/gift-rule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ giftName, itemId: itemId || null, remove })
    }).then((x) => x.json()).catch(() => null);
    if (r?.ok) {
      if (!remove && this.q("gift-rule-name")) this.q("gift-rule-name").value = "";
      this.onLibraryUpdated?.(r.library);
      this.render();
    }
  }

  async togglePin(itemId) {
    const lib = this.getLibrary();
    const item = (lib.items || []).find((x) => x.id === itemId);
    if (!item) return;
    const r = await fetch("/api/audio/library/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: itemId, pinnedSoundboard: !item.pinnedSoundboard })
    }).then((x) => x.json()).catch(() => null);
    if (r?.ok) {
      this.onLibraryUpdated?.(r.library);
      this.render();
    }
  }

  async deleteItem(itemId) {
    const r = await fetch("/api/audio/library/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: itemId })
    }).then((x) => x.json()).catch(() => null);
    if (r?.ok) {
      if (this.editingItemId === itemId) this.closeEditor();
      this.onLibraryUpdated?.(r.library);
      this.render();
    }
  }

  async resetToDefault() {
    const r = await fetch("/api/audio/library/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearItems: false })
    }).then((x) => x.json()).catch(() => null);
    if (r?.ok) {
      this.onLibraryUpdated?.(r.library);
      this.render();
    }
  }

  render() {
    this.renderAssignments();
    this.renderGiftRules();
    this.renderLibraryList();
    this.renderSoundboard();
  }

  renderAssignments() {
    const el = this.q("assign-grid");
    if (!el) return;
    const lib = this.getLibrary();
    const items = lib.items || [];
    const assigns = lib.assignments || {};
    const allSlots = this.activeSlots();
    if (this.q("slot-count")) this.q("slot-count").textContent = String(allSlots.length);

    const visibleSlots = this.slotGroupFilter === "all"
      ? allSlots
      : allSlots.filter((s) => (s.group || (s.category === "bgm" ? "bgm" : "comedy")) === this.slotGroupFilter);

    el.innerHTML = visibleSlots.map((slot) => {
      const choices = items.filter((it) => it.category === slot.category || slot.category === "sfx");
      const current = assigns[slot.id] || "";
      const testBtn = slot.category === "sfx"
        ? `<button type="button" class="ac-slot-play" data-ac="slot-test" data-slot="${slot.id}" title="Tes suara ${esc(slot.label)}">▶</button>`
        : "";
      return `
        <div class="ac-assign-row">
          <span>${slot.icon} ${esc(slot.label)}</span>
          <div class="ac-slot-ctrl">
            <select data-ac-assign="${slot.id}">
              <option value="">✨ Default Bawaan</option>
              ${choices.map((it) => `<option value="${it.id}" ${it.id === current ? "selected" : ""}>${it.category === "bgm" ? "🎵" : "💥"} ${esc(it.name)} (${fmtSec(it.startSec)}–${fmtSec(it.endSec)})</option>`).join("")}
            </select>
            ${testBtn}
          </div>
        </div>
      `;
    }).join("");
  }

  renderGiftRules() {
    const sel = this.q("gift-rule-item");
    const listEl = this.q("gift-rules-list");
    const lib = this.getLibrary();
    const items = lib.items || [];
    const map = lib.giftNameMap || {};
    if (sel) {
      const prev = sel.value;
      sel.innerHTML = items.length
        ? `<option value="">— Pilih SFX dari Library —</option>` + items.map((it) =>
            `<option value="${it.id}">${it.category === "bgm" ? "🎵" : "💥"} ${esc(it.name)} (${fmtSec(it.startSec)}–${fmtSec(it.endSec)})</option>`
          ).join("")
        : `<option value="">(Upload SFX dulu di atas)</option>`;
      if (prev) sel.value = prev;
    }
    if (!listEl) return;
    const entries = Object.values(map).filter((r) => r && r.giftName && r.itemId);
    if (entries.length === 0) {
      listEl.innerHTML = `<div class="ac-empty">Belum ada aturan nama gift khusus. Jika kosong, gift otomatis pakai SFX Per-Tier Gift di atas.</div>`;
      return;
    }
    listEl.innerHTML = entries.map((rule) => {
      const item = items.find((x) => x.id === rule.itemId);
      const audioLabel = item ? `${item.name} (${fmtSec(item.startSec)}–${fmtSec(item.endSec)})` : "(Audio terhapus)";
      return `
        <div class="ac-gift-rule-row">
          <div class="ac-item-info">
            <div class="ac-item-name">🎁 ${esc(rule.giftName)}</div>
            <div class="ac-item-sub">→ 🔊 ${esc(audioLabel)}</div>
          </div>
          <div class="ac-item-btns">
            ${item ? `<button type="button" class="ac-btn subtle xs" data-ac="item-play" data-id="${item.id}" title="Tes SFX">▶</button>` : ""}
            <button type="button" class="ac-btn red xs" data-ac="gift-rule-del" data-gname="${esc(rule.giftName)}" title="Hapus aturan">🗑</button>
          </div>
        </div>
      `;
    }).join("");
  }

  renderLibraryList() {
    const el = this.q("lib-list");
    const cnt = this.q("lib-count");
    if (!el) return;
    const lib = this.getLibrary();
    const all = lib.items || [];
    if (cnt) cnt.textContent = String(all.length);
    const list = this.filterCat === "all" ? all : all.filter((x) => x.category === this.filterCat);

    if (list.length === 0) {
      el.innerHTML = `<div class="ac-empty">Belum ada file kustom di kategori ini. Klik <strong>🎵 Upload BGM</strong> atau <strong>💥 Upload SFX</strong> di atas!</div>`;
      return;
    }

    el.innerHTML = list.map((it) => `
      <div class="ac-item-row">
        <div class="ac-item-info">
          <div class="ac-item-name">${it.category === "bgm" ? "🎵" : "💥"} ${esc(it.name)}</div>
          <div class="ac-item-sub">Potongan: <strong>${fmtSec(it.startSec)} – ${fmtSec(it.endSec)}</strong> (Total ${fmtSec(it.durationSec)})</div>
        </div>
        <div class="ac-item-btns">
          <button type="button" class="ac-btn subtle xs" data-ac="item-play" data-id="${it.id}" title="Putar">▶</button>
          <button type="button" class="ac-btn blue xs" data-ac="item-cut" data-id="${it.id}" title="Potong / Edit Waveform">✂️ Cut</button>
          <button type="button" class="ac-btn ${it.pinnedSoundboard ? "gold" : "subtle"} xs" data-ac="item-pin" data-id="${it.id}" title="Pin ke Soundboard">📌</button>
          <button type="button" class="ac-btn red xs" data-ac="item-del" data-id="${it.id}" title="Hapus">🗑</button>
        </div>
      </div>
    `).join("");
  }

  renderSoundboard() {
    const lib = this.getLibrary();
    const pinned = (lib.items || []).filter((x) => x.pinnedSoundboard);
    const html = pinned.length
      ? pinned.map((it) => `<button type="button" class="ac-sb-btn" data-ac="sb-fire" data-id="${it.id}">🔊 ${esc(it.name)}</button>`).join("")
      : `<div class="ac-empty" style="grid-column:1/-1;">Belum ada SFX di-pin. Upload SFX atau klik 📌 pada item di Library untuk menambah tombol Soundboard!</div>`;

    const el = this.q("sb-grid");
    if (el) el.innerHTML = html;

    if (this.soundboardTargetEl) {
      this.soundboardTargetEl.innerHTML = pinned.length
        ? pinned.map((it) => `<button type="button" class="btn" data-lib-sfx="${it.id}">🔊 ${esc(it.name)}</button>`).join("") +
          `<button type="button" class="btn red" data-stop-all-sfx="1">🛑 Stop SFX</button>`
        : `<button type="button" class="btn red" data-stop-all-sfx="1" style="grid-column:1/-1;">🛑 Stop All SFX</button>`;
    }
  }
}
