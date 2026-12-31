// Ultra-Lightweight 2D Canvas Live Stage Preview (< 3KB, Zero 3D/WebGL Overhead!)
// Used on /host and /juri mobile browsers so phones open in < 1s and stay buttery smooth!

import { JUDGE_CHARACTER_CATALOG } from "./comedyPresets.js";

export class MiniStagePreview2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext("2d") : null;
    this.judges = [];
    this.contestant = null;
    this.judgingActive = false;
    this.mouths = [0, 0, 0];
    this.rafId = null;
    this.startLoop();
  }

  setState({ judges, contestant, judgingActive }) {
    if (judges !== undefined) this.judges = Array.isArray(judges) ? judges : [];
    if (contestant !== undefined) this.contestant = contestant;
    if (judgingActive !== undefined) this.judgingActive = Boolean(judgingActive);
  }

  setMouth(slotIndex, amp) {
    if (slotIndex >= 0 && slotIndex < 3) {
      this.mouths[slotIndex] = Math.max(0, Math.min(1, Number(amp || 0)));
    }
  }

  startLoop() {
    if (!this.ctx || !this.canvas) return;
    const draw = (now) => {
      this.rafId = requestAnimationFrame(draw);
      const t = now / 1000;
      const ctx = this.ctx;
      const w = this.canvas.width;
      const h = this.canvas.height;

      // Deep stage backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#1c0e36");
      bg.addColorStop(0.6, "#0d071b");
      bg.addColorStop(1, "#1e0d12");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Crimson stage curtains on left & right edges
      ctx.fillStyle = "#881337";
      ctx.fillRect(0, 0, 22, h);
      ctx.fillRect(w - 22, 0, 22, h);

      // Overhead warm spotlight cone
      const spot = ctx.createRadialGradient(w * 0.5, 16, 6, w * 0.5, 86, 130);
      spot.addColorStop(0, this.judgingActive ? "rgba(251,191,36,0.34)" : "rgba(56,189,248,0.28)");
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(22, 0, w - 44, h);

      // Top Stage Zone: Active Contestant or Standby Mic
      if (this.contestant) {
        const bounce = Math.sin(t * 5.2) * 2.5;
        ctx.save();
        ctx.translate(w * 0.5, 42 + bounce);
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = "#090412";
        ctx.font = "900 15px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(this.contestant.nickname || "P").slice(0, 1).toUpperCase(), 0, 1);

        ctx.fillStyle = "#fef08a";
        ctx.font = "800 11px system-ui, sans-serif";
        ctx.fillText(`🎤 ${String(this.contestant.nickname || "").slice(0, 22)}`, 0, 29);
        ctx.restore();
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.font = "700 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("🎤 Panggung Standby — Menunggu Peserta", w * 0.5, 42);
      }

      // Judging Active Halo Badge
      if (this.judgingActive) {
        ctx.fillStyle = "rgba(245, 158, 11, 0.25)";
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(w * 0.5 - 82, 6, 164, 18, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fef08a";
        ctx.font = "900 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("⚖️ SESI PENILAIAN AKTIF!", w * 0.5, 18.5);
      }

      // Mahogany Judge Desk Foreground (0, 1, 2, or 3 Dynamic Judges!)
      const deskY = h - 40;
      ctx.fillStyle = "#3f1c14";
      ctx.beginPath();
      ctx.roundRect(36, deskY, w - 72, 34, 8);
      ctx.fill();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 2;
      ctx.stroke();

      const count = this.judges.length;
      if (count === 0) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "800 11px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("🪑 Kursi Juri Kosong (0/3) — Klik Join Juri", w * 0.5, deskY + 20);
        return;
      }

      const spacing = count === 1 ? 0 : (count === 2 ? 105 : 94);
      const startX = w * 0.5 - ((count - 1) * spacing) / 2;

      for (let i = 0; i < count; i++) {
        const j = this.judges[i];
        const cx = startX + i * spacing;
        const cy = deskY - 22;
        const amp = this.mouths[i] || 0;
        const speaking = amp > 0.06 || j.speaking;
        const cat = JUDGE_CHARACTER_CATALOG.find((c) => c.id === j.avatarId);
        const col = cat?.color || "#fbbf24";

        // Active speaker spotlight ring
        if (speaking) {
          ctx.fillStyle = "rgba(52, 211, 153, 0.28)";
          ctx.beginPath();
          ctx.arc(cx, cy, 24 + amp * 7, 0, Math.PI * 2);
          ctx.fill();
        }

        // Character head bubble
        ctx.fillStyle = "#ffe0c2";
        ctx.beginPath();
        ctx.arc(cx, cy, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = speaking ? "#34d399" : col;
        ctx.lineWidth = speaking ? 3 : 2;
        ctx.stroke();

        // Eyes
        ctx.fillStyle = "#181312";
        ctx.beginPath();
        ctx.arc(cx - 5, cy - 3, 2.2, 0, Math.PI * 2);
        ctx.arc(cx + 5, cy - 3, 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Live animated mouth driven directly by 2-byte binary lip-sync!
        ctx.fillStyle = "#be123c";
        ctx.beginPath();
        ctx.ellipse(cx, cy + 6, 4.5 + amp * 3.5, 1.8 + amp * 5.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Nameplate on desk
        ctx.fillStyle = "#fef08a";
        ctx.font = "900 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(String(j.name || `JURI ${i + 1}`).slice(0, 12), cx, deskY + 14);

        // Score / Mic status
        ctx.fillStyle = j.score ? "#6ee7b7" : (j.muted ? "#94a3b8" : "#38bdf8");
        ctx.font = "800 9.5px system-ui, sans-serif";
        const sub = j.score ? `SKOR ${j.score}/10` : (speaking ? "🔊 BICARA" : (j.muted ? "🔇 MUTE" : "🎙️ ON"));
        ctx.fillText(sub, cx, deskY + 27);
      }
    };
    this.rafId = requestAnimationFrame(draw);
  }
}
