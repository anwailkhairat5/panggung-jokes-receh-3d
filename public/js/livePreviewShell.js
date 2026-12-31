// Shared Mobile Fullscreen Live Preview Viewer (WebRTC 22fps 3D Video + Binary WebP Fallback + 2D Canvas Backup)
// AND Native-Feeling Touch-Draggable Slide-Up / Slide-Down Bottom Sheet Drawer!

import { MiniStagePreview2D } from "./miniStagePreview.js";

export class StagePreviewViewer {
  constructor({ videoEl, imgEl, canvas2dEl, badgeEl }) {
    this.videoEl = videoEl;
    this.imgEl = imgEl;
    this.badgeEl = badgeEl;
    this.mini2d = canvas2dEl ? new MiniStagePreview2D(canvas2dEl) : null;
    this.webrtcVideoActive = false;
    this.lastBlobUrl = null;

    if (this.videoEl) {
      this.videoEl.addEventListener("loadeddata", () => {
        this.webrtcVideoActive = true;
        this.videoEl.classList.add("ready");
        if (this.imgEl) this.imgEl.classList.remove("ready");
        if (this.badgeEl) this.badgeEl.textContent = "🟢 LIVE 3D (HD)";
      });
    }
  }

  attachWebRtcVideo(stream) {
    if (!this.videoEl || !stream) return;
    this.videoEl.srcObject = stream;
    this.videoEl.play().catch(() => {});
  }

  pushFallbackFrame(arrayBuffer) {
    if (this.webrtcVideoActive || !this.imgEl || !arrayBuffer) return;
    try {
      const blob = new Blob([arrayBuffer], { type: "image/webp" });
      const url = URL.createObjectURL(blob);
      const prev = this.lastBlobUrl;
      this.lastBlobUrl = url;
      this.imgEl.onload = () => {
        this.imgEl.classList.add("ready");
        if (prev) URL.revokeObjectURL(prev);
      };
      this.imgEl.src = url;
      if (this.badgeEl) this.badgeEl.textContent = "🟢 LIVE 3D";
    } catch (_) {}
  }

  setState(state) {
    this.mini2d?.setState(state);
  }

  setMouth(slotIndex, amp) {
    this.mini2d?.setMouth(slotIndex, amp);
  }
}

export class SlideUpDrawer {
  constructor({ sheetEl, handleEl, backdropEl, peekBtnEl, onToggle = () => {} }) {
    this.sheetEl = sheetEl;
    this.handleEl = handleEl;
    this.backdropEl = backdropEl;
    this.peekBtnEl = peekBtnEl;
    this.onToggle = onToggle;
    this.isOpen = false;

    this._dragging = false;
    this._startY = 0;
    this._deltaY = 0;

    this._bindEvents();
    this.close({ instant: true });
  }

  open() {
    this.isOpen = true;
    this.sheetEl?.classList.add("open");
    if (this.sheetEl) this.sheetEl.style.transform = "";
    this.backdropEl?.classList.add("open");
    this.peekBtnEl?.classList.add("hidden");
    this.onToggle(true);
  }

  close({ instant = false } = {}) {
    this.isOpen = false;
    if (instant && this.sheetEl) {
      this.sheetEl.style.transition = "none";
      this.sheetEl.classList.remove("open");
      this.sheetEl.style.transform = "";
      requestAnimationFrame(() => { if (this.sheetEl) this.sheetEl.style.transition = ""; });
    } else {
      this.sheetEl?.classList.remove("open");
      if (this.sheetEl) this.sheetEl.style.transform = "";
    }
    this.backdropEl?.classList.remove("open");
    this.peekBtnEl?.classList.remove("hidden");
    this.onToggle(false);
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  _bindEvents() {
    this.peekBtnEl?.addEventListener("click", () => this.open());
    this.backdropEl?.addEventListener("click", () => this.close());

    // Swipe-Up on bottom peek pill to open smoothly!
    let peekStartY = 0;
    this.peekBtnEl?.addEventListener("pointerdown", (e) => { peekStartY = e.clientY; });
    this.peekBtnEl?.addEventListener("pointerup", (e) => {
      if (peekStartY - e.clientY > 24) this.open();
    });

    // Real Thumb Drag-Down gesture on the drawer handle!
    if (this.handleEl && this.sheetEl) {
      this.handleEl.addEventListener("pointerdown", (e) => {
        this._dragging = true;
        this._startY = e.clientY;
        this._deltaY = 0;
        this.sheetEl.style.transition = "none";
        try { this.handleEl.setPointerCapture(e.pointerId); } catch (_) {}
      });

      this.handleEl.addEventListener("pointermove", (e) => {
        if (!this._dragging) return;
        this._deltaY = Math.max(0, e.clientY - this._startY);
        this.sheetEl.style.transform = `translateY(${this._deltaY}px)`;
      });

      const endDrag = () => {
        if (!this._dragging) return;
        this._dragging = false;
        this.sheetEl.style.transition = "";
        if (this._deltaY > 65) {
          this.close();
        } else if (this._deltaY < 8) {
          // Simple tap on handle toggles cleanly!
          this.close();
        } else {
          this.open();
        }
      };
      this.handleEl.addEventListener("pointerup", endDrag);
      this.handleEl.addEventListener("pointercancel", endDrag);
    }
  }
}
