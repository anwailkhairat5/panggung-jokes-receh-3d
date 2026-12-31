// Interactive 360-Degree Live-Idle 3D Character Customizer Preview Widget
// Shared across Host SPA (/), Host Mobile (/host), and Guest Judge (/juri)!
// Pure 60 FPS requestAnimationFrame loop (Zero React re-renders, smooth inertia drag-to-rotate!)

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createJudgeCharacter, JUDGE_AVATAR_PRESETS } from "./characters.js";
import { CUSTOMIZER_OPTIONS } from "./comedyPresets.js";

export function buildDefaultAppearance(avatarId = "bang_budi") {
  const base = JUDGE_AVATAR_PRESETS[avatarId] || JUDGE_AVATAR_PRESETS.bang_budi;
  return {
    outfitPrimary: base.outfitPrimary,
    outfitSecondary: base.outfitSecondary,
    accentColor: base.accentColor,
    hairStyle: base.hairStyle,
    hairColor: base.hairColor,
    glassesStyle: base.glassesStyle,
    neckAccessory: base.neckAccessory,
    hasCrown: Boolean(base.hasCrown),
    defaultEmotion: base.archetype === "kritis" ? "deadpan" : "friendly"
  };
}

export class CharacterCustomizer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.disposed = false;
    this.rafId = 0;
    this.character = null;
    this.avatarId = "bang_budi";
    this.appearance = buildDefaultAppearance("bang_budi");

    // 360-degree drag rotation state with silky momentum damping!
    this.rotY = 0.18;
    this.rotVel = 0;
    this.dragging = false;
    this.lastX = 0;
    this.autoShowcase = true;

    this.initScene();
    this.bindDragControls();
    this.rebuildCharacter(this.avatarId, this.appearance, false);
    this.start();
  }

  initScene() {
    const w = Math.max(240, this.canvas.clientWidth || 320);
    const h = Math.max(240, this.canvas.clientHeight || 320);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2.0));
    this.renderer.setSize(w, h, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 30);
    this.camera.position.set(0, 1.38, 2.75);
    this.camera.lookAt(0, 1.08, 0);

    // Warm 3-Point Designer-Toy Turntable Studio Lighting!
    const key = new THREE.DirectionalLight("#fff1d6", 2.1);
    key.position.set(2.2, 3.8, 3.0);
    const fill = new THREE.DirectionalLight("#bae6fd", 0.9);
    fill.position.set(-2.5, 2.0, 2.2);
    const rim = new THREE.DirectionalLight("#f472b6", 1.25);
    rim.position.set(0, 2.6, -2.8);
    const hemi = new THREE.HemisphereLight("#ffe8cc", "#1c1030", 0.65);
    this.scene.add(key, fill, rim, hemi);

    // Glowing Spotlight Pedestal Turntable
    this.turntable = new THREE.Group();
    this.scene.add(this.turntable);

    const pedMat = new THREE.MeshPhysicalMaterial({ color: "#1c1330", roughness: 0.25, metalness: 0.62, clearcoat: 0.7 });
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 0.12, 48), pedMat);
    ped.position.y = -0.06;
    this.turntable.add(ped);

    const glowRingMat = new THREE.MeshBasicMaterial({ color: "#fbbf24" });
    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.018, 12, 48), glowRingMat);
    glowRing.rotation.x = Math.PI * 0.5;
    glowRing.position.y = 0.005;
    this.turntable.add(glowRing);

    this.charHolder = new THREE.Group();
    this.turntable.add(this.charHolder);

    this._onResize = () => this.handleResize();
    window.addEventListener("resize", this._onResize);
    requestAnimationFrame(() => this.handleResize());
    setTimeout(() => this.handleResize(), 120);
  }

  handleResize() {
    if (this.disposed || !this.canvas) return;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w < 20 || h < 20) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  bindDragControls() {
    const el = this.canvas;
    el.style.touchAction = "none";
    el.style.cursor = "grab";

    const down = (e) => {
      this.dragging = true;
      this.autoShowcase = false;
      this.lastX = e.clientX ?? e.touches?.[0]?.clientX ?? 0;
      el.style.cursor = "grabbing";
      try { el.setPointerCapture?.(e.pointerId); } catch (_) {}
    };
    const move = (e) => {
      if (!this.dragging) return;
      const x = e.clientX ?? e.touches?.[0]?.clientX ?? this.lastX;
      const dx = x - this.lastX;
      this.lastX = x;
      this.rotY += dx * 0.014;
      this.rotVel = dx * 0.22;
    };
    const up = () => {
      this.dragging = false;
      el.style.cursor = "grab";
    };

    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    this._unbind = () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }

  rebuildCharacter(avatarId, appearance, celebrateWave = true) {
    if (this.disposed) return;
    this.avatarId = avatarId || "bang_budi";
    this.appearance = { ...buildDefaultAppearance(this.avatarId), ...(appearance || {}) };

    if (this.character) {
      this.charHolder.remove(this.character.root);
      this.character.dispose?.();
      this.character = null;
    }

    const ch = createJudgeCharacter(0, this.avatarId, { ...this.appearance, seated: false });
    ch.root.position.set(0, 0, 0);
    if (celebrateWave) ch.setReaction("wave_greet");
    this.charHolder.add(ch.root);
    this.character = ch;
  }

  triggerPreviewEmotion(emotionId) {
    if (!this.character) return;
    this.character.defaultEmotion = emotionId || "friendly";
    const rxMap = { friendly: "wave_greet", laugh: "laugh_wild", deadpan: "cross_arms", shocked: "shocked", confused: "confused" };
    this.character.setReaction(rxMap[emotionId] || "wave_greet");
  }

  start() {
    let last = performance.now();
    let elapsed = 0;
    const tick = (now) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      elapsed += dt;

      if (!this.dragging) {
        this.rotY += this.rotVel * dt;
        this.rotVel *= Math.exp(-dt * 6.5);
        if (this.autoShowcase) {
          this.rotY = Math.sin(elapsed * 0.55) * 0.42;
        }
      }
      this.turntable.rotation.y = this.rotY;

      if (this.character) {
        this.character.updateAnimation(dt, elapsed, { mouthAmp: 0 });
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this._onResize);
    this._unbind?.();
    this.character?.dispose?.();
    this.envRT?.dispose?.();
    this.renderer?.dispose?.();
  }
}

export { CUSTOMIZER_OPTIONS };
