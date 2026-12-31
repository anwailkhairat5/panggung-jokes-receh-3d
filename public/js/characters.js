// Studio-Grade Stylized 3D Characters (Designer-Toy / Nendoroid + Disney 12-Principles Articulated Rig)
// Includes: Contestant Rig (TikTok Avatar Badge + Conformal Photo Medallion + Lip-Sync + Eyebrows + Follow-Through Hair)
// and 3 Distinct Judge Rigs: Juri 1 Bang Budi (Receh), Juri 2 Bu Sinta (Kritis), Juri 3 Om Dika (Kocak)

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createSSSSkinMaterial, createFresnelFabricMaterial, applyHighQualityFiltering } from "./pbrMaterials.js";
import { DisneySecondaryRig, applySquashStretch, EASE, evalMicroTremor } from "./disneyAnim.js";

function hashString(str = "") {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

// High-segment rounded box (6-8 bevel segments -> silky specular curves, zero blocky facets!)
function rbox(w, h, d, radius = 0.08, segs = 7) {
  const maxR = Math.min(w, h, d) * 0.44;
  const g = new RoundedBoxGeometry(w, h, d, segs, Math.min(radius, maxR));
  g.computeVertexNormals();
  return g;
}

function glossyMat(color, roughness = 0.22, metalness = 0.28, clearcoat = 0.65) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    clearcoat,
    clearcoatRoughness: 0.18,
    flatShading: false
  });
}

function hairMat(color, rimColor = "#ffd8a8") {
  const m = createFresnelFabricMaterial(color, {
    roughness: 0.42,
    metalness: 0.07,
    rimColor,
    rimPower: 2.8,
    rimStrength: 0.26,
    useWeave: false
  });
  m.flatShading = false;
  return m;
}

// Smooth organic LatheGeometry curved hair lock (32 radial segments -> zero jagged 8-sided cones!)
function createSculptedHairSpikeGeo(radius = 0.095, height = 0.34, bend = 0.065) {
  const pts = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = radius * Math.sin(Math.pow(1 - t, 0.72) * Math.PI * 0.88) + (1 - t) * 0.012;
    const y = t * height;
    pts.push(new THREE.Vector2(Math.max(0.004, r), y));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const u = y / height;
    pos.setZ(i, pos.getZ(i) - bend * u * u);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// Conformal front-face curved plane hugging RoundedBoxGeometry with zero floating gap or Z-fighting
export function createConformalFaceGeometry(planeW, planeH, headW, headH, headD, headR, zOffset = 0.008) {
  const geom = new THREE.PlaneGeometry(planeW, planeH, 16, 16);
  const pos = geom.attributes.position;
  const flatX = headW * 0.5 - headR;
  const flatY = headH * 0.5 - headR;
  const flatZ = headD * 0.5 - headR;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const dx = Math.max(0, Math.abs(x) - flatX);
    const dy = Math.max(0, Math.abs(y) - flatY);
    const r2 = Math.max(0.0001, headR * headR - dx * dx - dy * dy);
    pos.setZ(i, flatZ + Math.sqrt(r2) + zOffset);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

// ============================================================================
// 1. EXPRESSIVE HIGH-DPI 512x512 STUDIO COMEDY FACE (Eyes, Blinks, Independent Brows, 16-Step Lip-Sync)
// ============================================================================
export class ComedyFace {
  constructor({
    isFemale = false,
    hasMustache = false,
    hasBeard = false,
    irisColor = "#3d2214",
    browColor = "#1f1510",
    lipstickColor = "#e11d48",
    archetype = "contestant"
  } = {}) {
    this.isFemale = isFemale;
    this.hasMustache = hasMustache;
    this.hasBeard = hasBeard;
    this.irisColor = irisColor;
    this.browColor = browColor;
    this.lipstickColor = lipstickColor;
    this.archetype = archetype;

    this.emotion = "friendly";
    this.mouthOpen = 0;
    this.blinking = false;
    this.browLift = 0; // -1 (furrowed) .. +1 (high raised)
    this.lookX = 0;
    this.lastKey = "";

    this.canvas = document.createElement("canvas");
    this.canvas.width = 1024;
    this.canvas.height = 1024;
    this.ctx = this.canvas.getContext("2d");

    this.texture = applyHighQualityFiltering(new THREE.CanvasTexture(this.canvas), { isColor: true });
    this.render();
  }

  update({ emotion = this.emotion, mouthOpen = 0, blinking = false, browLift = 0, lookX = 0 } = {}) {
    const mStep = Math.round(Math.max(0, Math.min(1, mouthOpen)) * 16) / 16;
    const bStep = Math.round(Math.max(-1, Math.min(1, browLift)) * 8) / 8;
    const lStep = Math.round(Math.max(-1, Math.min(1, lookX)) * 4) / 4;
    const key = `${emotion}|${mStep}|${blinking}|${bStep}|${lStep}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.emotion = emotion;
    this.mouthOpen = mStep;
    this.blinking = Boolean(blinking);
    this.browLift = bStep;
    this.lookX = lStep;
    this.render();
  }

  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(2, 0, 0, 2, 0, 0); // Crisp 2x HiDPI 1024x1024 logical coordinate space!
    ctx.clearRect(0, 0, 512, 512);

    // Warm cheek blush (intensifies when laughing!)
    const isLaugh = this.emotion === "laugh" || this.emotion === "laugh_wild" || this.emotion === "standing_ovation";
    const blushAlpha = isLaugh ? 0.48 : (this.emotion === "angry" || this.emotion === "buzzer_red" ? 0.36 : 0.28);
    for (const cx of [104, 408]) {
      const g = ctx.createRadialGradient(cx, 318, 6, cx, 318, 56);
      g.addColorStop(0, `rgba(251, 113, 133, ${blushAlpha})`);
      g.addColorStop(1, "rgba(251, 113, 133, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, 318, 56, 0, Math.PI * 2);
      ctx.fill();
    }

    const eyeY = 236;
    const lx = 152;
    const rx = 360;

    // --- EYES ---
    if (isLaugh || this.emotion === "giggle") {
      // Joyful curved laughing eyes (Duchenne smile arcs!)
      ctx.strokeStyle = "#181312";
      ctx.lineWidth = 20;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(lx, eyeY + 18, 44, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      ctx.beginPath(); ctx.arc(rx, eyeY + 18, 44, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
      // Little laugh tears on wild laugh!
      if (this.emotion === "laugh_wild") {
        ctx.fillStyle = "#7dd3fc";
        ctx.beginPath(); ctx.ellipse(lx - 52, eyeY + 16, 12, 7, -0.4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(rx + 52, eyeY + 16, 12, 7, 0.4, 0, Math.PI * 2); ctx.fill();
      }
    } else if (this.emotion === "facepalm" || this.emotion === "cringe") {
      // Tight squeezed > < cringe eyes!
      ctx.strokeStyle = "#181312";
      ctx.lineWidth = 19;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(lx - 34, eyeY - 22); ctx.lineTo(lx + 24, eyeY); ctx.lineTo(lx - 34, eyeY + 22); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rx + 34, eyeY - 22); ctx.lineTo(rx - 24, eyeY); ctx.lineTo(rx + 34, eyeY + 22); ctx.stroke();
    } else if (this.blinking) {
      ctx.strokeStyle = "#181312";
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(lx, eyeY - 2, 42, Math.PI * 0.14, Math.PI * 0.86); ctx.stroke();
      ctx.beginPath(); ctx.arc(rx, eyeY - 2, 42, Math.PI * 0.14, Math.PI * 0.86); ctx.stroke();
    } else {
      const isShock = this.emotion === "shocked";
      const isDeadpan = this.emotion === "deadpan" || this.emotion === "cross_arms" || this.emotion === "shake_head" || this.emotion === "confused";
      const eyeR = isShock ? 49 : 44;
      const pupilOffX = this.lookX * 11;

      for (const ex of [lx, rx]) {
        // Sclera
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeR, isShock ? eyeR * 1.08 : eyeR * 0.98, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp dark outline
        ctx.strokeStyle = "#1a1412";
        ctx.lineWidth = 8;
        ctx.stroke();

        // Rich layered iris
        const irisR = isShock ? 20 : 28;
        const ig = ctx.createRadialGradient(ex + pupilOffX, eyeY - 6, 4, ex + pupilOffX, eyeY, irisR);
        ig.addColorStop(0, "#120c0a");
        ig.addColorStop(0.55, this.irisColor);
        ig.addColorStop(1, "#1e120c");
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.arc(ex + pupilOffX, eyeY + 2, irisR, 0, Math.PI * 2);
        ctx.fill();

        // Pupil
        ctx.fillStyle = "#0a0706";
        ctx.beginPath();
        ctx.arc(ex + pupilOffX, eyeY + 2, isShock ? 10 : 15, 0, Math.PI * 2);
        ctx.fill();

        // Dual studio catchlights (makes eyes feel instantly alive!)
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(ex + pupilOffX - 11, eyeY - 12, isShock ? 8 : 10, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(ex + pupilOffX + 10, eyeY + 12, 4.5, 0, Math.PI * 2); ctx.fill();

        // Deadpan heavy upper eyelid
        if (isDeadpan || this.emotion === "buzzer_red") {
          ctx.fillStyle = "#f2c3a4";
          ctx.beginPath();
          ctx.rect(ex - eyeR - 5, eyeY - eyeR - 6, (eyeR + 5) * 2, eyeR * 0.84);
          ctx.fill();
          ctx.strokeStyle = "#181312";
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(ex - eyeR - 2, eyeY - eyeR * 0.16);
          ctx.lineTo(ex + eyeR + 2, eyeY - eyeR * 0.16);
          ctx.stroke();
        }

        // Female lashes
        if (this.isFemale) {
          ctx.strokeStyle = "#181312";
          ctx.lineWidth = 9;
          ctx.lineCap = "round";
          const dir = ex < 256 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(ex + dir * (eyeR - 4), eyeY - 12);
          ctx.lineTo(ex + dir * (eyeR + 18), eyeY - 24);
          ctx.stroke();
        }
      }
    }

    // --- EXPRESSIVE EYEBROWS (Asymmetric per emotion + browLift!) ---
    ctx.strokeStyle = this.browColor;
    ctx.lineWidth = this.isFemale ? 13 : 18;
    ctx.lineCap = "round";
    const liftPx = -this.browLift * 24;
    const baseBrowY = 158 + liftPx;

    if (this.emotion === "angry" || this.emotion === "buzzer_red") {
      // Sharp V stern brows
      ctx.beginPath(); ctx.moveTo(lx - 42, baseBrowY - 12); ctx.lineTo(lx + 38, baseBrowY + 18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rx + 42, baseBrowY - 12); ctx.lineTo(rx - 38, baseBrowY + 18); ctx.stroke();
    } else if (this.emotion === "confused" || this.emotion === "cross_arms" || this.emotion === "shake_head") {
      // Classic asymmetric comedic skeptic brow (one raised, one flat!)
      ctx.beginPath(); ctx.moveTo(lx - 40, baseBrowY + 6); ctx.quadraticCurveTo(lx, baseBrowY + 2, lx + 38, baseBrowY + 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rx - 38, baseBrowY - 6); ctx.quadraticCurveTo(rx, baseBrowY - 28, rx + 42, baseBrowY - 8); ctx.stroke();
    } else if (this.emotion === "shocked") {
      // High surprised arcs
      ctx.beginPath(); ctx.arc(lx, baseBrowY + 16, 44, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();
      ctx.beginPath(); ctx.arc(rx, baseBrowY + 16, 44, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(lx - 40, baseBrowY + 4); ctx.quadraticCurveTo(lx, baseBrowY - 14, lx + 38, baseBrowY + 4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(rx - 38, baseBrowY + 4); ctx.quadraticCurveTo(rx, baseBrowY - 14, rx + 40, baseBrowY + 4); ctx.stroke();
    }

    // Optional comedic bapak-bapak mustache (Juri 1 Bang Budi!)
    if (this.hasMustache) {
      ctx.fillStyle = this.browColor;
      ctx.beginPath();
      ctx.moveTo(256, 322);
      ctx.quadraticCurveTo(212, 304, 178, 336);
      ctx.quadraticCurveTo(218, 344, 256, 332);
      ctx.quadraticCurveTo(294, 344, 334, 336);
      ctx.quadraticCurveTo(300, 304, 256, 322);
      ctx.fill();
    }

    // --- ARTICULATED LIP-SYNC MOUTH ---
    const mouthY = this.hasMustache ? 364 : 352;
    const open = this.mouthOpen;

    if (open > 0.06 || isLaugh || this.emotion === "shocked") {
      const mOpen = Math.max(open, isLaugh ? 0.72 : (this.emotion === "shocked" ? 0.82 : 0));
      const mw = this.emotion === "shocked" ? 44 : 56 + mOpen * 26;
      const mh = 18 + mOpen * 54;

      ctx.save();
      ctx.beginPath();
      if (this.emotion === "shocked") {
        ctx.ellipse(256, mouthY + 8, mw * 0.72, mh * 0.85, 0, 0, Math.PI * 2);
      } else {
        // Expressive D-shaped comedy open mouth
        ctx.moveTo(256 - mw, mouthY - 8);
        ctx.quadraticCurveTo(256, mouthY - 14, 256 + mw, mouthY - 8);
        ctx.quadraticCurveTo(256 + mw * 0.92, mouthY + mh, 256, mouthY + mh);
        ctx.quadraticCurveTo(256 - mw * 0.92, mouthY + mh, 256 - mw, mouthY - 8);
      }
      ctx.closePath();
      ctx.fillStyle = "#5c111d";
      ctx.fill();
      ctx.clip();

      // Upper teeth strip
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(256 - mw, mouthY - 12, mw * 2, 18);

      // Cute pink tongue
      ctx.fillStyle = "#fb7185";
      ctx.beginPath();
      ctx.ellipse(256, mouthY + mh * 0.86, mw * 0.62, mh * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = this.isFemale ? this.lipstickColor : "#2b1612";
      ctx.lineWidth = this.isFemale ? 9 : 7;
      ctx.beginPath();
      if (this.emotion === "shocked") {
        ctx.ellipse(256, mouthY + 8, mw * 0.72, mh * 0.85, 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(256 - mw, mouthY - 8);
        ctx.quadraticCurveTo(256, mouthY - 14, 256 + mw, mouthY - 8);
        ctx.quadraticCurveTo(256 + mw * 0.92, mouthY + mh, 256, mouthY + mh);
        ctx.quadraticCurveTo(256 - mw * 0.92, mouthY + mh, 256 - mw, mouthY - 8);
      }
      ctx.stroke();
    } else if (this.emotion === "deadpan" || this.emotion === "cross_arms" || this.emotion === "shake_head") {
      // Flat unimpressed line
      ctx.strokeStyle = this.isFemale ? this.lipstickColor : "#2b1612";
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(212, mouthY + 6);
      ctx.quadraticCurveTo(256, mouthY + 2, 300, mouthY + 10);
      ctx.stroke();
    } else if (this.emotion === "angry" || this.emotion === "buzzer_red" || this.emotion === "facepalm") {
      // Dramatic downward frown
      ctx.strokeStyle = this.isFemale ? this.lipstickColor : "#2b1612";
      ctx.lineWidth = 12;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(208, mouthY + 18);
      ctx.quadraticCurveTo(256, mouthY - 10, 304, mouthY + 18);
      ctx.stroke();
    } else {
      // Warm confident stand-up smile
      ctx.strokeStyle = this.isFemale ? this.lipstickColor : "#2b1612";
      ctx.lineWidth = 12;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(206, mouthY - 2);
      ctx.quadraticCurveTo(256, mouthY + 34, 306, mouthY - 2);
      ctx.stroke();
    }

    // Sweat drop on nervous/confused
    if (this.emotion === "confused" || this.emotion === "cringe") {
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.moveTo(432, 134);
      ctx.quadraticCurveTo(454, 178, 432, 194);
      ctx.quadraticCurveTo(410, 178, 432, 134);
      ctx.fill();
    }

    ctx.restore();
    this.texture.needsUpdate = true;
  }
}

// ============================================================================
// 2. FLOATING 3D OVERHEAD TIKTOK BADGE (Avatar Circle + Display Name + @handle)
// ============================================================================
export function createOverheadNameBadge({ nickname = "Penonton", username = "penonton", avatarUrl = "", isVip = false } = {}) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 144;
  const ctx = c.getContext("2d");

  const tex = applyHighQualityFiltering(new THREE.CanvasTexture(c), { isColor: true });
  tex.anisotropy = 4;

  let loadedImg = null;

  function draw() {
    ctx.clearRect(0, 0, 512, 144);
    // Pill card background
    const grad = ctx.createLinearGradient(0, 12, 512, 132);
    if (isVip) {
      grad.addColorStop(0, "rgba(120, 53, 15, 0.94)");
      grad.addColorStop(1, "rgba(234, 179, 8, 0.92)");
    } else {
      grad.addColorStop(0, "rgba(15, 23, 42, 0.92)");
      grad.addColorStop(1, "rgba(30, 27, 75, 0.90)");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(10, 14, 492, 116, 58);
    ctx.fill();

    ctx.strokeStyle = isVip ? "#fef08a" : "#38bdf8";
    ctx.lineWidth = 6;
    ctx.stroke();

    // Avatar circular frame
    ctx.save();
    ctx.beginPath();
    ctx.arc(72, 72, 44, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (loadedImg) {
      ctx.drawImage(loadedImg, 28, 28, 88, 88);
    } else {
      const ag = ctx.createLinearGradient(28, 28, 116, 116);
      ag.addColorStop(0, "#ec4899");
      ag.addColorStop(1, "#8b5cf6");
      ctx.fillStyle = ag;
      ctx.fillRect(28, 28, 88, 88);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 44px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText((nickname || "P").slice(0, 1).toUpperCase(), 72, 74);
    }
    ctx.restore();

    ctx.strokeStyle = isVip ? "#fde047" : "#f472b6";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(72, 72, 44, 0, Math.PI * 2);
    ctx.stroke();

    // Name & @handle
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 34px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const disp = (isVip ? "👑 " : "") + String(nickname || "Penonton").slice(0, 18);
    ctx.fillText(disp, 134, 56);

    ctx.fillStyle = isVip ? "#fef9c3" : "#7dd3fc";
    ctx.font = "600 24px system-ui, sans-serif";
    ctx.fillText(`@${String(username || "live").slice(0, 22)}`, 134, 96);

    tex.needsUpdate = true;
  }

  draw();

  if (avatarUrl) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      loadedImg = img;
      draw();
    };
    const isRemote = /^https?:\/\//i.test(avatarUrl);
    img.src = isRemote ? `/api/avatar-proxy?url=${encodeURIComponent(avatarUrl)}` : avatarUrl;
  }

  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.02, 0.29, 1);
  sprite.renderOrder = 20;
  return { sprite, texture: tex, dispose: () => { tex.dispose(); mat.dispose(); } };
}

// ============================================================================
// 3. ARTICULATED HUMAN/DESIGNER-TOY RIG BUILDER (Shared Base for Contestants & Judges)
// ============================================================================
function buildArticulatedCharacter({
  skinColor = "#ffd5b4",
  hairColor = "#1f1612",
  outfitPrimary = "#2563eb",
  outfitSecondary = "#f8fafc",
  pantsColor = "#1e293b",
  shoeColor = "#18181b",
  accentColor = "#f59e0b",
  rimColor = "#ffcf7d",
  isFemale = false,
  hasMustache = false,
  glassesStyle = "none", // "none" | "round" | "cat" | "cool"
  hairStyle = "quiff",   // "quiff" | "bob" | "spiky" | "curly" | "ponytail"
  neckAccessory = "none",// "none" | "bowtie" | "tie" | "scarf" | "suspenders"
  hasCrown = false,
  torsoWidth = 0.50,
  torsoDepth = 0.34,
  headScale = 1.0,
  seated = false,
  archetype = "contestant",
  seed = 1
} = {}) {
  const root = new THREE.Group();
  const rig = new DisneySecondaryRig(seed);

  // Pelvis / Squash-Stretch Pivot sits right at ground/seat contact!
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinM = createSSSSkinMaterial(skinColor, { rimColor });
  const fabricMain = createFresnelFabricMaterial(outfitPrimary, { roughness: 0.62, rimColor });
  const fabricSec = createFresnelFabricMaterial(outfitSecondary, { roughness: 0.66, rimColor });
  const pantsM = createFresnelFabricMaterial(pantsColor, { roughness: 0.70, rimColor: "#94a3b8", rimStrength: 0.22 });
  const shoeM = glossyMat(shoeColor, 0.32, 0.12, 0.35);
  const hairM = hairMat(hairColor, rimColor);
  const accentM = glossyMat(accentColor, 0.24, 0.45, 0.65);

  const hipY = seated ? 0.50 : 0.54;

  // --- LEGS (Smooth High-Segment Organic Capsules + Sculpted Shoes with Outsoles!) ---
  const leftLegPivot = new THREE.Group();
  const rightLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.14, hipY, 0);
  rightLegPivot.position.set(0.14, hipY, 0);
  bodyPivot.add(leftLegPivot, rightLegPivot);

  const legGeo = new THREE.CapsuleGeometry(0.088, 0.28, 16, 32);
  const shoeUpperGeo = rbox(0.185, 0.10, 0.27, 0.048, 6);
  const shoeSoleGeo = rbox(0.195, 0.036, 0.285, 0.016, 5);
  const soleM = glossyMat("#f1f5f9", 0.55, 0.02, 0.15);

  for (const [legP] of [[leftLegPivot], [rightLegPivot]]) {
    const legMesh = new THREE.Mesh(legGeo, pantsM);
    legMesh.position.set(0, -0.22, 0);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    legP.add(legMesh);

    const shoeMesh = new THREE.Mesh(shoeUpperGeo, shoeM);
    shoeMesh.position.set(0, -0.44, 0.045);
    shoeMesh.castShadow = true;
    legP.add(shoeMesh);

    const soleMesh = new THREE.Mesh(shoeSoleGeo, soleM);
    soleMesh.position.set(0, -0.495, 0.045);
    legP.add(soleMesh);

    if (seated) {
      legP.rotation.x = -Math.PI * 0.46;
      legP.position.z = 0.06;
    }
  }

  // --- TORSO & TAILORED OUTFIT DETAILS (Collars, Lapels, Buttons, Pocket Square, Belt!) ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, hipY, 0);
  bodyPivot.add(torsoGroup);

  const torsoMesh = new THREE.Mesh(rbox(torsoWidth, 0.56, torsoDepth, 0.14, 7), fabricMain);
  torsoMesh.position.set(0, 0.28, 0);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Shirt V-insert & sculpted curved collar rim around neck
  const shirtPanel = new THREE.Mesh(rbox(torsoWidth * 0.40, 0.38, 0.05, 0.024, 5), fabricSec);
  shirtPanel.position.set(0, 0.34, torsoDepth * 0.5 - 0.008);
  torsoGroup.add(shirtPanel);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.032, 16, 36), fabricSec);
  collarRing.rotation.x = Math.PI * 0.5;
  collarRing.position.set(0, 0.555, 0.01);
  torsoGroup.add(collarRing);

  // Tailored Notched Jacket Lapels + Brass Buttons + Pocket Square!
  for (const s of [-1, 1]) {
    const lapel = new THREE.Mesh(rbox(0.085, 0.30, 0.045, 0.022, 5), fabricMain);
    lapel.position.set(s * (torsoWidth * 0.21), 0.36, torsoDepth * 0.5 + 0.006);
    lapel.rotation.z = s * 0.24;
    torsoGroup.add(lapel);
  }
  for (const by of [0.16, 0.25]) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.014, 24), accentM);
    btn.rotation.x = Math.PI * 0.5;
    btn.position.set(0.055, by, torsoDepth * 0.5 + 0.015);
    torsoGroup.add(btn);
  }
  const pocket = new THREE.Mesh(rbox(0.095, 0.022, 0.02, 0.008, 4), fabricMain);
  pocket.position.set(-torsoWidth * 0.28, 0.34, torsoDepth * 0.5 + 0.012);
  torsoGroup.add(pocket);
  const pSquare = new THREE.Mesh(rbox(0.068, 0.036, 0.016, 0.006, 4), accentM);
  pSquare.position.set(-torsoWidth * 0.28, 0.365, torsoDepth * 0.5 + 0.010);
  pSquare.rotation.z = 0.14;
  torsoGroup.add(pSquare);

  // Sculpted Leather Belt & Beveled Gold Buckle
  const belt = new THREE.Mesh(rbox(torsoWidth + 0.024, 0.068, torsoDepth + 0.024, 0.028, 6), glossyMat("#1c1917", 0.32, 0.18));
  belt.position.set(0, 0.055, 0);
  torsoGroup.add(belt);
  const buckle = new THREE.Mesh(rbox(0.105, 0.076, 0.042, 0.02, 5), accentM);
  buckle.position.set(0, 0.055, torsoDepth * 0.5 + 0.012);
  torsoGroup.add(buckle);

  // Neck Accessories (Sculpted Bowtie, Silk Tie, Suspenders with Brass Clips!)
  let accessoryPivot = null;
  if (neckAccessory === "bowtie") {
    accessoryPivot = new THREE.Group();
    accessoryPivot.position.set(0, 0.505, torsoDepth * 0.5 + 0.034);
    const wingGeo = rbox(0.115, 0.076, 0.042, 0.026, 6);
    const lw = new THREE.Mesh(wingGeo, accentM); lw.position.x = -0.062; lw.rotation.z = 0.18;
    const rw = new THREE.Mesh(wingGeo, accentM); rw.position.x = 0.062; rw.rotation.z = -0.18;
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 24, 20), accentM);
    accessoryPivot.add(lw, rw, knot);
    torsoGroup.add(accessoryPivot);
  } else if (neckAccessory === "tie") {
    accessoryPivot = new THREE.Group();
    accessoryPivot.position.set(0, 0.50, torsoDepth * 0.5 + 0.028);
    const knot = new THREE.Mesh(rbox(0.06, 0.06, 0.04, 0.02, 5), accentM);
    const blade = new THREE.Mesh(rbox(0.072, 0.27, 0.028, 0.014, 5), accentM);
    blade.position.y = -0.145;
    accessoryPivot.add(knot, blade);
    torsoGroup.add(accessoryPivot);
  } else if (neckAccessory === "suspenders") {
    const clipM = glossyMat("#fbbf24", 0.2, 0.85, 0.7);
    for (const s of [-1, 1]) {
      const strap = new THREE.Mesh(rbox(0.056, 0.46, 0.026, 0.012, 5), accentM);
      strap.position.set(s * (torsoWidth * 0.24), 0.29, torsoDepth * 0.5 + 0.016);
      torsoGroup.add(strap);
      const clip = new THREE.Mesh(rbox(0.066, 0.038, 0.032, 0.01, 4), clipM);
      clip.position.set(s * (torsoWidth * 0.24), 0.10, torsoDepth * 0.5 + 0.018);
      torsoGroup.add(clip);
    }
  }

  // --- SHOULDER BAR & ORGANIC CAPSULE ARMS (Seamless Deltoid & Elbow Joints!) ---
  const shoulderGroup = new THREE.Group();
  shoulderGroup.position.set(0, 0.50, 0);
  torsoGroup.add(shoulderGroup);

  const buildArm = (side) => {
    const shPivot = new THREE.Group();
    shPivot.position.set(side * (torsoWidth * 0.5 + 0.065), 0, 0);
    shoulderGroup.add(shPivot);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.086, 28, 24), fabricMain);
    deltoid.castShadow = true;
    shPivot.add(deltoid);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.074, 0.15, 16, 32), fabricMain);
    upper.position.set(0, -0.11, 0);
    upper.castShadow = true;
    shPivot.add(upper);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.22, 0);
    shPivot.add(elbowPivot);

    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.070, 24, 20), fabricMain);
    elbowPivot.add(elbowJoint);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.13, 16, 32), fabricMain);
    forearm.position.set(0, -0.10, 0);
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.068, 0.045, 32), fabricSec);
    cuff.position.set(0, -0.195, 0);
    elbowPivot.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.082, 32, 24), skinM);
    hand.position.set(0, -0.255, 0.01);
    hand.castShadow = true;
    elbowPivot.add(hand);

    return { shPivot, elbowPivot, hand };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- NECK & HEAD GROUP (Ultra-Smooth 8-Segment Bevels + High-Res Ears & Earrings!) ---
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.58, 0);
  torsoGroup.add(neckPivot);

  const neckCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.108, 0.13, 32), skinM);
  neckCyl.position.y = 0.02;
  neckPivot.add(neckCyl);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.36 * headScale, 0);
  headGroup.scale.setScalar(headScale);
  neckPivot.add(headGroup);

  const hw = 0.62, hh = 0.58, hd = 0.56, hr = 0.18;
  const headMesh = new THREE.Mesh(rbox(hw, hh, hd, hr, 8), skinM);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  const earringM = glossyMat("#fde047", 0.15, 0.85, 0.9);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.084, 28, 22), skinM);
    ear.scale.set(0.58, 1.0, 0.72);
    ear.position.set(s * (hw * 0.5 + 0.018), -0.02, -0.01);
    ear.castShadow = true;
    headGroup.add(ear);

    if (isFemale) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 16), earringM);
      stud.position.set(s * (hw * 0.5 + 0.032), -0.095, 0.015);
      headGroup.add(stud);
    }
  }

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 24, 20), skinM);
  nose.scale.set(1.0, 0.85, 1.15);
  nose.position.set(0, -0.03, hd * 0.5 + 0.016);
  headGroup.add(nose);

  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.22, 0.0);
  const chinMesh = new THREE.Mesh(rbox(0.24, 0.08, 0.20, 0.035, 5), skinM);
  chinMesh.position.set(0, -0.02, 0.02);
  jawGroup.add(chinMesh);
  headGroup.add(jawGroup);

  const face = new ComedyFace({
    isFemale,
    hasMustache,
    browColor: hairColor,
    archetype
  });
  const faceGeom = createConformalFaceGeometry(0.50, 0.46, hw, hh, hd, hr, 0.008);
  const faceMat = new THREE.MeshStandardMaterial({
    map: face.texture,
    transparent: true,
    alphaTest: 0.02,
    roughness: 0.65,
    metalness: 0.0
  });
  const faceMesh = new THREE.Mesh(faceGeom, faceMat);
  faceMesh.position.set(0, -0.01, 0);
  headGroup.add(faceMesh);

  // --- ORGANIC MULTI-LAYERED SCULPTED HAIR (32-48 Segments, Zero Blocky Bricks or 8-Sided Cones!) ---
  const hairPivot = new THREE.Group();
  hairPivot.position.set(0, 0.16, -0.02);
  headGroup.add(hairPivot);

  const hairCap = new THREE.Mesh(rbox(hw + 0.055, 0.27, hd + 0.055, 0.135, 8), hairM);
  hairCap.position.set(0, 0.10, -0.02);
  hairCap.castShadow = true;
  hairPivot.add(hairCap);

  const hairBack = new THREE.Mesh(rbox(hw + 0.045, 0.44, 0.24, 0.11, 7), hairM);
  hairBack.position.set(0, -0.12, -hd * 0.5 + 0.06);
  hairBack.castShadow = true;
  hairPivot.add(hairBack);

  const hairAccentGroup = new THREE.Group();
  hairPivot.add(hairAccentGroup);

  if (hairStyle === "curly") {
    // Bang Budi: Rich 15-curl organic satin pompadour + tapered sideburns!
    for (let i = 0; i < 10; i++) {
      const angle = (i / 9 - 0.5) * Math.PI * 0.96;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.108 + (i % 3) * 0.018, 28, 24), hairM);
      puff.position.set(Math.sin(angle) * 0.27, 0.17 + Math.cos(angle) * 0.075, 0.12 + Math.cos(angle) * 0.15);
      puff.castShadow = true;
      hairAccentGroup.add(puff);
    }
    for (let i = 0; i < 5; i++) {
      const topCurl = new THREE.Mesh(new THREE.SphereGeometry(0.102, 28, 24), hairM);
      topCurl.position.set((i - 2) * 0.11, 0.26 + (i === 2 ? 0.03 : 0), 0.04);
      topCurl.castShadow = true;
      hairAccentGroup.add(topCurl);
    }
    for (const s of [-1, 1]) {
      const burn = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.12, 12, 24), hairM);
      burn.position.set(s * (hw * 0.5 + 0.01), -0.06, 0.08);
      hairAccentGroup.add(burn);
    }
  } else if (hairStyle === "bob") {
    // Bu Sinta: Sleek curved salon bob with organic TubeGeometry swept side-bangs!
    for (const s of [-1, 1]) {
      const sideLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.086, 0.34, 16, 32), hairM);
      sideLock.scale.set(0.85, 1.0, 1.45);
      sideLock.position.set(s * (hw * 0.5 + 0.015), -0.13, 0.03);
      sideLock.rotation.z = s * -0.06;
      sideLock.castShadow = true;
      hairAccentGroup.add(sideLock);
    }
    const bangCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.30, 0.08, hd * 0.5 - 0.04),
      new THREE.Vector3(-0.08, 0.13, hd * 0.5 + 0.04),
      new THREE.Vector3( 0.16, 0.09, hd * 0.5 + 0.03),
      new THREE.Vector3( 0.30, 0.01, hd * 0.5 - 0.05)
    ]);
    const bangMesh = new THREE.Mesh(new THREE.TubeGeometry(bangCurve, 36, 0.064, 20, false), hairM);
    bangMesh.scale.set(1.0, 0.85, 0.72);
    bangMesh.castShadow = true;
    hairAccentGroup.add(bangMesh);
  } else if (hairStyle === "spiky") {
    // Om Dika: Smooth 32-segment LatheGeometry curved anime/Pixar spikes (ZERO jagged 8-sided cones!)
    const spikeGeo = createSculptedHairSpikeGeo(0.098, 0.34, 0.065);
    const spikes = [
      [-0.22, 0.16, 0.07, 0.18, 0,  0.40, 0.92],
      [-0.08, 0.19, 0.13, 0.24, 0,  0.14, 1.06],
      [ 0.08, 0.20, 0.12, 0.22, 0, -0.14, 1.08],
      [ 0.23, 0.16, 0.06, 0.18, 0, -0.42, 0.94],
      [ 0.00, 0.18, -0.08, -0.22, 0, 0.0, 0.96]
    ];
    for (const [x, y, z, rx, ry, rz, sc] of spikes) {
      const sp = new THREE.Mesh(spikeGeo, hairM);
      sp.position.set(x, y, z);
      sp.rotation.set(rx, ry, rz);
      sp.scale.setScalar(sc);
      sp.castShadow = true;
      hairAccentGroup.add(sp);
    }
  } else if (hairStyle === "ponytail") {
    const bangCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.28, 0.06, hd * 0.5 - 0.04),
      new THREE.Vector3( 0.00, 0.12, hd * 0.5 + 0.04),
      new THREE.Vector3( 0.28, 0.06, hd * 0.5 - 0.04)
    ]);
    const bangMesh = new THREE.Mesh(new THREE.TubeGeometry(bangCurve, 32, 0.058, 18, false), hairM);
    bangMesh.scale.set(1.0, 0.85, 0.72);
    hairAccentGroup.add(bangMesh);

    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.026, 16, 32), accentM);
    tie.position.set(0, 0.08, -hd * 0.5 - 0.05);
    hairAccentGroup.add(tie);

    const tailGeo = createSculptedHairSpikeGeo(0.115, 0.44, -0.10);
    const tail = new THREE.Mesh(tailGeo, hairM);
    tail.position.set(0, 0.10, -hd * 0.5 - 0.08);
    tail.rotation.x = Math.PI - 0.35;
    tail.castShadow = true;
    hairAccentGroup.add(tail);
  } else {
    // Classic smooth sculpted stand-up comedy pompadour wave!
    const quiffCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, 0.16, 0.04),
      new THREE.Vector3(-0.04, 0.23, 0.16),
      new THREE.Vector3( 0.16, 0.20, 0.18),
      new THREE.Vector3( 0.26, 0.12, 0.08)
    ]);
    const quiff = new THREE.Mesh(new THREE.TubeGeometry(quiffCurve, 36, 0.095, 22, false), hairM);
    quiff.castShadow = true;
    hairAccentGroup.add(quiff);
    for (const s of [-1, 1]) {
      const burn = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.10, 12, 20), hairM);
      burn.position.set(s * (hw * 0.5 + 0.008), -0.05, 0.08);
      hairAccentGroup.add(burn);
    }
  }

  // Ultra-Smooth 48-Segment Designer Glasses + Side Temple Arms!
  if (glassesStyle !== "none") {
    const frameColor = glassesStyle === "cat" ? "#dc2626" : (glassesStyle === "round" ? "#d97706" : "#0f172a");
    const frameM = glossyMat(frameColor, 0.18, 0.65, 0.8);
    const glassM = new THREE.MeshPhysicalMaterial({
      color: glassesStyle === "cool" ? "#1e1b4b" : "#e0f2fe",
      roughness: 0.06,
      metalness: 0.08,
      transparent: true,
      opacity: glassesStyle === "cool" ? 0.72 : 0.20,
      clearcoat: 1.0
    });
    const gz = hd * 0.5 + 0.036;
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.015, 20, 48), frameM);
      ring.position.set(s * 0.132, 0.02, gz);
      if (glassesStyle === "cat") ring.scale.set(1.12, 0.86, 1);
      headGroup.add(ring);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.09, 36), glassM);
      lens.position.set(s * 0.132, 0.02, gz - 0.002);
      if (glassesStyle === "cat") lens.scale.set(1.12, 0.86, 1);
      headGroup.add(lens);

      const temple = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.28, 8, 16), frameM);
      temple.rotation.x = Math.PI * 0.5;
      temple.position.set(s * (hw * 0.5 + 0.018), 0.032, 0.14);
      headGroup.add(temple);
    }
    const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.065, 8, 16), frameM);
    bridge.rotation.z = Math.PI * 0.5;
    bridge.position.set(0, 0.03, gz);
    headGroup.add(bridge);
  }

  // Optional VIP Golden Crown (High-Segment Smooth Metal + Ruby Gems!)
  let crownMesh = null;
  if (hasCrown) {
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.54, 0.04);
    const goldM = glossyMat("#facc15", 0.16, 0.82, 0.85);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.09, 36), goldM);
    crownGroup.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.12, 24), goldM);
      tip.position.set(Math.cos(a) * 0.155, 0.09, Math.sin(a) * 0.155);
      const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 14), glossyMat("#ef4444", 0.1, 0.3, 1.0));
      jewel.position.set(Math.cos(a) * 0.155, 0.155, Math.sin(a) * 0.155);
      crownGroup.add(tip, jewel);
    }
    headGroup.add(crownGroup);
    crownMesh = crownGroup;
  }

  const blinkOffset = (seed * 1.73) % 4.5;

  // Non-repeating randomized micro-behavior scheduler (Anti Pre-Recorded Detection — NEVER loops identically!)
  const microState = {
    nextBlinkAt: 1.4 + Math.random() * 2.8,
    blinkEndAt: 0,
    nextGlanceAt: 1.8 + Math.random() * 3.0,
    targetLookX: 0,
    nextNodAt: 2.5 + Math.random() * 4.0,
    nodPulse: 0,
    nextShiftAt: 3.2 + Math.random() * 4.5,
    postureBiasYaw: 0,
    postureBiasRoll: 0
  };

  function stepMicroLife(dt, elapsedSec) {
    let blinking = false;
    if (elapsedSec >= microState.nextBlinkAt) {
      microState.blinkEndAt = elapsedSec + 0.13;
      // 22% chance of natural double-blink!
      const doubleBlink = Math.random() < 0.22;
      microState.nextBlinkAt = elapsedSec + (doubleBlink ? 0.26 : (2.1 + Math.random() * 3.8));
    }
    if (elapsedSec < microState.blinkEndAt) blinking = true;

    if (elapsedSec >= microState.nextGlanceAt) {
      microState.targetLookX = (Math.random() - 0.5) * 1.5;
      microState.nextGlanceAt = elapsedSec + 1.6 + Math.random() * 3.4;
    }
    if (elapsedSec >= microState.nextNodAt) {
      microState.nodPulse = 0.14 + Math.random() * 0.10;
      microState.nextNodAt = elapsedSec + 2.8 + Math.random() * 4.5;
    }
    microState.nodPulse *= Math.exp(-dt * 4.5);

    if (elapsedSec >= microState.nextShiftAt) {
      microState.postureBiasYaw = (Math.random() - 0.5) * 0.22;
      microState.postureBiasRoll = (Math.random() - 0.5) * 0.08;
      microState.nextShiftAt = elapsedSec + 3.0 + Math.random() * 5.0;
    }

    return {
      blinking,
      lookX: microState.targetLookX,
      nodPitch: microState.nodPulse,
      biasYaw: microState.postureBiasYaw,
      biasRoll: microState.postureBiasRoll
    };
  }

  return {
    root,
    bodyPivot,
    torsoGroup,
    shoulderGroup,
    neckPivot,
    headGroup,
    jawGroup,
    hairPivot,
    hairAccentGroup,
    accessoryPivot,
    leftArm,
    rightArm,
    leftLegPivot,
    rightLegPivot,
    face,
    rig,
    crownMesh,
    blinkOffset,
    stepMicroLife,
    baseHipY: hipY,
    headTopOffset: (seated ? 1.54 : 1.62) + (hasCrown ? 0.25 : 0)
  };
}

// ============================================================================
// 4. CONTESTANT CHARACTER FACTORY (Dynamic per TikTok/YouTube Viewer!)
// ============================================================================
const CONTESTANT_PALETTES = [
  { outfit: "#2563eb", sec: "#f8fafc", pants: "#0f172a", accent: "#f59e0b", hair: "#1e1612" },
  { outfit: "#db2777", sec: "#fff1f2", pants: "#1e1b4b", accent: "#38bdf8", hair: "#2b1912" },
  { outfit: "#059669", sec: "#ecfdf5", pants: "#18181b", accent: "#fbbf24", hair: "#18181b" },
  { outfit: "#7c3aed", sec: "#faf5ff", pants: "#0f172a", accent: "#f472b6", hair: "#3b2314" },
  { outfit: "#ea580c", sec: "#fff7ed", pants: "#1e293b", accent: "#34d399", hair: "#1a1412" },
  { outfit: "#0284c7", sec: "#f0f9ff", pants: "#1e1b4b", accent: "#fb7185", hair: "#291a10" }
];

const SKIN_TONES = ["#ffdbc0", "#f4c49c", "#eab389", "#ffd2b2", "#dfaa82"];

export function createContestantCharacter({
  username = "viewer",
  nickname = "Penonton",
  avatar = "",
  gender = "male",
  isVip = false,
  spotlightAura = false,
  stageTakeover = false,
  godTier = false
} = {}) {
  const h = hashString(`${username}|${nickname}`);
  const isFemale = gender === "female";
  const FEMALE_PALETTES = [
    { outfit: "#ec4899", sec: "#fff1f2", pants: "#3b0764", accent: "#fde047", hair: "#261612" },
    { outfit: "#a855f7", sec: "#faf5ff", pants: "#1e1b4b", accent: "#f472b6", hair: "#3b1f18" },
    { outfit: "#fb7185", sec: "#fff7ed", pants: "#312e81", accent: "#fef08a", hair: "#1a1210" },
    { outfit: "#14b8a6", sec: "#f0fdfa", pants: "#134e4a", accent: "#fda4af", hair: "#451a03" },
    { outfit: "#e11d48", sec: "#ffe4e6", pants: "#1f2937", accent: "#fcd34d", hair: "#181012" },
    { outfit: "#38bdf8", sec: "#f0f9ff", pants: "#1e293b", accent: "#f472b6", hair: "#2d1a14" }
  ];
  const MALE_PALETTES = [
    { outfit: "#2563eb", sec: "#f8fafc", pants: "#1e293b", accent: "#fbbf24", hair: "#1a1412" },
    { outfit: "#059669", sec: "#ecfdf5", pants: "#111827", accent: "#f59e0b", hair: "#221814" },
    { outfit: "#334155", sec: "#e2e8f0", pants: "#0f172a", accent: "#38bdf8", hair: "#141010" },
    { outfit: "#991b1b", sec: "#fef2f2", pants: "#18181b", accent: "#fbbf24", hair: "#291a12" },
    { outfit: "#d97706", sec: "#fffbeb", pants: "#1c1917", accent: "#38bdf8", hair: "#1c1412" },
    { outfit: "#4f46e5", sec: "#eef2ff", pants: "#1e1b4b", accent: "#34d399", hair: "#171210" }
  ];
  const palPool = isFemale ? FEMALE_PALETTES : MALE_PALETTES;
  const pal = palPool[h % palPool.length];
  const skin = SKIN_TONES[(h >> 3) % SKIN_TONES.length];
  const isRoyal = Boolean(isVip || stageTakeover || godTier);

  const femaleHairs = ["ponytail", "bob", "curly"];
  const maleHairs = ["quiff", "spiky", "curly"];
  const femaleGlasses = ["none", "cat", "round", "none"];
  const maleGlasses = ["none", "round", "cool", "none"];
  const maleNeck = ["none", "tie", "bowtie", "suspenders"];

  const char = buildArticulatedCharacter({
    skinColor: skin,
    hairColor: pal.hair,
    outfitPrimary: godTier ? "#f59e0b" : (stageTakeover ? "#b45309" : (isVip ? "#b45309" : pal.outfit)),
    outfitSecondary: isRoyal ? "#fef9c3" : pal.sec,
    pantsColor: isRoyal ? "#1c1917" : pal.pants,
    accentColor: isRoyal ? "#fde047" : pal.accent,
    rimColor: godTier ? "#38bdf8" : (isRoyal ? "#fde047" : (isFemale ? "#f9a8d4" : "#ffd89b")),
    isFemale,
    hasMustache: !isFemale && (h % 4 === 0),
    glassesStyle: godTier ? "cool" : (isFemale ? femaleGlasses[(h >> 2) % femaleGlasses.length] : maleGlasses[(h >> 2) % maleGlasses.length]),
    hairStyle: isFemale ? femaleHairs[h % femaleHairs.length] : maleHairs[h % maleHairs.length],
    neckAccessory: isRoyal ? "bowtie" : (isFemale ? (h % 3 === 0 ? "scarf" : "none") : maleNeck[h % maleNeck.length]),
    torsoWidth: isFemale ? 0.45 : 0.52,
    hasCrown: isRoyal,
    archetype: "contestant",
    seed: h
  });

  // Glowing 3D Aura Ring for Gift >= 50 / 400 / 500++ Sultan VIPs!
  let auraGroup = null;
  if (spotlightAura || stageTakeover || godTier) {
    auraGroup = new THREE.Group();
    const ringColor = godTier ? "#38bdf8" : "#fbbf24";
    const ringMat = new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.56, 48), ringMat);
    ring1.rotation.x = -Math.PI * 0.5;
    ring1.position.y = 0.03;
    auraGroup.add(ring1);

    const haloMat = new THREE.MeshBasicMaterial({ color: "#fde047", transparent: true, opacity: 0.48 });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.018, 12, 48), haloMat);
    halo.rotation.x = Math.PI * 0.5;
    halo.position.y = 0.48;
    auraGroup.add(halo);
    char.root.add(auraGroup);
  }
  char.auraGroup = auraGroup;

  // Note: Contestant TikTok avatar & name are prominently shown in the giant 1080p bottom Joke Card & rear LED screen
  // (No colliding oversized 3D overhead sprite overlapping the top LIVE header!)
  char.badge = { dispose: () => {} };

  // Performance animation state
  char.state = {
    mode: "idle", // "entering" | "idle" | "setup" | "vacuum_pause" | "punchline" | "listening" | "celebrate" | "cringe" | "exiting"
    emotion: "friendly",
    mouthOpen: 0,
    prevSpeaking: false,
    modeTime: 0,
    flinchTimer: 0,
    flinchSide: 1
  };

  // Startled duck/recoil reaction when a thrown tomato hits the contestant!
  char.triggerTomatoHit = (side = 1) => {
    char.state.flinchTimer = 0.85;
    char.state.flinchSide = side >= 0 ? 1 : -1;
    char.rig.triggerWeightSettle(1.15);
    char.rig.squashSpring.impulse(-4.2);
  };

  char.setMode = (mode, emotion = null) => {
    if (char.state.mode !== mode) {
      // Disney Weight & Gravity Rule: when contestant finishes speaking, head & shoulders drop gently to settle!
      if ((char.state.mode === "setup" || char.state.mode === "punchline") && (mode === "listening" || mode === "idle")) {
        char.rig.triggerWeightSettle(0.9);
      }
      if (mode === "punchline") {
        char.rig.triggerComedyBurst(0.85);
      }
      if (mode === "celebrate") {
        char.rig.triggerComedyBurst(1.25);
      }
      char.state.mode = mode;
      char.state.modeTime = 0;
    }
    if (emotion) char.state.emotion = emotion;
  };

  char.updateAnimation = (dt, elapsedSec, { mouthAmp = 0, jumpState = null } = {}) => {
    char.state.modeTime += dt;
    const t = elapsedSec + char.rig.phaseOffset;
    const mode = char.state.mode;

    // Detect speech stop -> Disney gravity settle!
    const speakingNow = mouthAmp > 0.08;
    if (char.state.prevSpeaking && !speakingNow && (mode === "setup" || mode === "punchline")) {
      char.rig.triggerWeightSettle(0.55);
    }
    char.state.prevSpeaking = speakingNow;

    // 1) Organic Breathing Idle Hold (volume-preserving!)
    let targetSquash = 1.0 + Math.sin(t * 2.2) * 0.022;
    let targetShoulderY = Math.sin(t * 2.2 - 0.35) * 0.015;
    let targetHeadDropY = Math.sin(t * 2.2 - 0.7) * 0.012;
    let targetHeadYaw = Math.sin(t * 0.9) * 0.08;
    let targetHeadPitch = Math.sin(t * 1.4) * 0.04;
    let targetLeftArm = 0.08 + Math.sin(t * 1.5) * 0.06;
    let targetRightArm = 0.12 + Math.cos(t * 1.35) * 0.06;
    let targetBrow = 0;
    let torsoPitch = 0;
    let torsoRoll = Math.sin(t * 1.1) * 0.025;

    if (jumpState) {
      // Full Disney Jump Arc override (Anticipation crouch -> Dynamic Asymmetric Leap -> Weighted Landing!)
      targetSquash = jumpState.stretchY;
      targetShoulderY = jumpState.shoulderDropY;
      targetHeadDropY = jumpState.headDropY;
      torsoPitch = jumpState.pitch;
      targetLeftArm = jumpState.armRaise * 1.32;
      targetRightArm = jumpState.armRaise * 1.48; // Asymmetric follow-through!
      if (jumpState.phase === "airborne") {
        // Dynamic asymmetric mid-air stride / tuck silhouette (NEVER stiff straight legs!)
        char.leftLegPivot.rotation.x = -0.68;
        char.rightLegPivot.rotation.x = 0.44;
      } else {
        char.leftLegPivot.rotation.x *= 0.8;
        char.rightLegPivot.rotation.x *= 0.8;
      }
    } else if (mode === "setup") {
      // Animated stand-up storyteller leaning slightly toward the mic!
      const gestureArc = Math.sin(t * 4.4);
      targetSquash = 1.0 + Math.abs(gestureArc) * 0.03 + mouthAmp * 0.035;
      torsoPitch = 0.08 + mouthAmp * 0.05;
      targetHeadYaw = Math.sin(t * 2.3) * 0.18;
      targetHeadPitch = -0.05 + mouthAmp * 0.10;
      targetLeftArm = 0.55 + Math.sin(t * 4.2) * 0.32;
      targetRightArm = 0.85 + Math.sin(t * 3.1 + 0.8) * 0.25; // Right hand holds/gestures near mic!
      targetBrow = 0.35 + mouthAmp * 0.4;
    } else if (mode === "vacuum_pause") {
      // Breathless 0.25s Anticipation Pause before Punchline (lean back slightly, raised eyebrows, subtle coil!)
      const p = EASE.slowInOut(Math.min(1, char.state.modeTime / 0.26));
      targetSquash = 1.0 - 0.08 * p;
      torsoPitch = -0.10 * p;
      targetHeadPitch = -0.12 * p;
      targetBrow = 0.92 * p;
      targetLeftArm = 0.32;
      targetRightArm = 0.40;
      targetHeadYaw = evalMicroTremor(elapsedSec, 0.02, 48);
    } else if (mode === "punchline") {
      // Exaggerated comedic punchline flourish — big curved arm reveal + squash pop!
      const burst = EASE.overshootPop(Math.min(1, char.state.modeTime / 0.35));
      targetSquash = 1.0 + 0.09 * Math.sin(burst * Math.PI) + mouthAmp * 0.04;
      torsoPitch = 0.14 * burst;
      targetHeadPitch = -0.08 + mouthAmp * 0.14;
      targetHeadYaw = Math.sin(t * 3.8) * 0.22;
      targetLeftArm = 1.38 * burst + Math.sin(t * 5.2) * 0.18;
      targetRightArm = 1.52 * burst + Math.cos(t * 4.7) * 0.18;
      targetBrow = 0.85;
    } else if (mode === "listening") {
      // Hopeful nervous look toward the 3 judges waiting for scores!
      targetHeadYaw = Math.sin(t * 1.9) * 0.26;
      targetHeadPitch = 0.06;
      targetLeftArm = 0.22;
      targetRightArm = 0.26;
      targetBrow = 0.2;
    } else if (mode === "celebrate") {
      // Bouncy victory dance on Golden Receh!
      const bounce = Math.abs(Math.sin(t * 7.5));
      targetSquash = 0.92 + bounce * 0.18;
      char.bodyPivot.position.y = bounce * 0.22;
      targetLeftArm = 2.15 + Math.sin(t * 9.0) * 0.26;
      targetRightArm = 2.25 + Math.cos(t * 8.4) * 0.26;
      targetHeadPitch = -0.14 + Math.sin(t * 7.5) * 0.10;
      targetBrow = 0.8;
    } else if (mode === "cringe") {
      // Drooping shoulders & awkward crouch on Garing / Tomato Roast!
      targetSquash = 0.90;
      targetShoulderY = -0.065;
      targetHeadDropY = -0.075;
      torsoPitch = 0.18;
      targetHeadPitch = 0.24;
      targetLeftArm = -0.15;
      targetRightArm = 0.65; // Sheepish hand rubbing neck/face!
      targetBrow = -0.6;
    }

    // Startled duck & shield-face flinch override when hit by thrown tomatoes!
    if (char.state.flinchTimer > 0) {
      char.state.flinchTimer = Math.max(0, char.state.flinchTimer - dt);
      const fp = Math.sin(Math.min(1, char.state.flinchTimer / 0.85) * Math.PI);
      const side = char.state.flinchSide || 1;
      targetSquash = Math.min(targetSquash, 1.0 - 0.20 * fp);
      targetShoulderY -= 0.085 * fp;
      targetHeadDropY -= 0.095 * fp;
      torsoPitch += 0.32 * fp;
      torsoRoll += -0.22 * side * fp;
      targetHeadYaw = -0.42 * side * fp;
      targetHeadPitch = 0.30 * fp;
      targetLeftArm = Math.max(targetLeftArm, 1.65 * fp);
      targetRightArm = Math.max(targetRightArm, 1.78 * fp);
      targetBrow = -0.9;
    }

    if (mode !== "celebrate") {
      char.bodyPivot.position.y *= Math.exp(-dt * 12);
    }

    // Drive Asymmetric Secondary Physics Springs (Zero linear stepping!)
    char.rig.squashSpring.setTarget(targetSquash);
    char.rig.shoulderSpring.setTarget(targetShoulderY);
    char.rig.headDropSpring.setTarget(targetHeadDropY);
    char.rig.headYawSpring.setTarget(targetHeadYaw);
    char.rig.headPitchSpring.setTarget(targetHeadPitch);
    char.rig.leftArmSpring.setTarget(targetLeftArm);
    char.rig.rightArmSpring.setTarget(targetRightArm);
    char.rig.browSpring.setTarget(targetBrow);
    char.rig.jawSpring.setTarget(mouthAmp);
    // Hair & tie follow head acceleration inversely (true Overlapping Action!)
    char.rig.hairPitchSpring.setTarget(-char.rig.headPitchSpring.velocity * 0.06 - torsoPitch * 0.45);
    char.rig.hairRollSpring.setTarget(-char.rig.headYawSpring.velocity * 0.05);

    const s = char.rig.step(dt);

    // Apply volume-preserving squash & stretch
    applySquashStretch(char.bodyPivot, s.squash);
    char.torsoGroup.rotation.x = torsoPitch;
    char.torsoGroup.rotation.z = torsoRoll;
    char.shoulderGroup.position.y = 0.50 + s.shoulderY;
    char.neckPivot.position.y = 0.58 + s.headDropY;

    char.headGroup.rotation.y = s.headYaw;
    char.headGroup.rotation.x = s.headPitch;
    if (!jumpState) {
      const walkSwing = mode === "celebrate" ? Math.sin(t * 7.5) * 0.22 : 0;
      char.leftLegPivot.rotation.x += (walkSwing - char.leftLegPivot.rotation.x) * Math.min(1, dt * 12);
      char.rightLegPivot.rotation.x += (-walkSwing - char.rightLegPivot.rotation.x) * Math.min(1, dt * 12);
    }

    char.jawGroup.position.y = -0.22 - s.jaw * 0.035;
    char.hairPivot.rotation.x = s.hairPitch;
    char.hairPivot.rotation.z = s.hairRoll;

    if (char.accessoryPivot) {
      char.accessoryPivot.rotation.z = -torsoRoll * 2.2 + s.hairRoll * 0.8;
    }

    // Curved outward arc arm articulation (shoulders + elbows!)
    char.leftArm.shPivot.rotation.x = -s.leftArm;
    char.leftArm.shPivot.rotation.z = 0.20 + Math.sin(Math.max(0, s.leftArm)) * 0.28;
    char.leftArm.elbowPivot.rotation.x = -0.35 - Math.max(0, s.leftArm) * 0.45;

    char.rightArm.shPivot.rotation.x = -s.rightArm;
    char.rightArm.shPivot.rotation.z = -0.20 - Math.sin(Math.max(0, s.rightArm)) * 0.28;
    char.rightArm.elbowPivot.rotation.x = -0.38 - Math.max(0, s.rightArm) * 0.48;

    // Non-repeating randomized micro-life (organic eye blinks, glances, natural nods!)
    const micro = char.stepMicroLife(dt, elapsedSec);

    const effEmotion = char.state.flinchTimer > 0.05
      ? "cringe"
      : (mode === "celebrate"
        ? "laugh"
        : (mode === "cringe" ? "cringe" : (mode === "punchline" ? "laugh" : char.state.emotion)));

    char.headGroup.rotation.y += micro.biasYaw * 0.4;
    char.headGroup.rotation.x += micro.nodPitch;

    char.face.update({
      emotion: effEmotion,
      mouthOpen: Math.max(0, Math.min(1, s.jaw)),
      blinking: micro.blinking,
      browLift: s.brow,
      lookX: micro.lookX
    });

    if (char.auraGroup) {
      char.auraGroup.rotation.y += dt * 1.8;
      const pulse = 1.0 + Math.sin(elapsedSec * 5.2) * 0.08;
      char.auraGroup.scale.set(pulse, 1, pulse);
    }
  };

  char.dispose = () => {
    char.badge.dispose();
    char.face.texture.dispose();
  };

  return char;
}

// ============================================================================
// 5. SIX SELECTABLE 3D JUDGE CHARACTERS (Bang Budi, Bu Sinta, Om Dika, Raka, Sari, Boss Sultan)
// ============================================================================
export const JUDGE_AVATAR_PRESETS = {
  bang_budi: {
    skinColor: "#f3c19b", hairColor: "#261a14", outfitPrimary: "#d97706", outfitSecondary: "#fef3c7",
    pantsColor: "#451a03", accentColor: "#b45309", rimColor: "#fde047", isFemale: false,
    hasMustache: true, glassesStyle: "round", hairStyle: "curly", neckAccessory: "suspenders",
    hasCrown: false, torsoWidth: 0.56, torsoDepth: 0.38, archetype: "receh", seed: 101
  },
  bu_sinta: {
    skinColor: "#ffe0c8", hairColor: "#141016", outfitPrimary: "#1e1b2e", outfitSecondary: "#be123c",
    pantsColor: "#0f172a", accentColor: "#f43f5e", rimColor: "#fb7185", isFemale: true,
    hasMustache: false, glassesStyle: "cat", hairStyle: "bob", neckAccessory: "none",
    hasCrown: false, torsoWidth: 0.46, torsoDepth: 0.32, archetype: "kritis", seed: 207
  },
  om_dika: {
    skinColor: "#f8caa4", hairColor: "#1c1917", outfitPrimary: "#7e22ce", outfitSecondary: "#fef9c3",
    pantsColor: "#312e81", accentColor: "#facc15", rimColor: "#c084fc", isFemale: false,
    hasMustache: false, glassesStyle: "none", hairStyle: "spiky", neckAccessory: "bowtie",
    hasCrown: false, torsoWidth: 0.50, torsoDepth: 0.34, archetype: "kocak", seed: 319
  },
  raka_street: {
    skinColor: "#f1be98", hairColor: "#18181b", outfitPrimary: "#0891b2", outfitSecondary: "#f0fdfa",
    pantsColor: "#0f172a", accentColor: "#f59e0b", rimColor: "#38bdf8", isFemale: false,
    hasMustache: false, glassesStyle: "cool", hairStyle: "quiff", neckAccessory: "none",
    hasCrown: false, torsoWidth: 0.50, torsoDepth: 0.34, archetype: "kocak", seed: 413
  },
  sari_glam: {
    skinColor: "#ffdec4", hairColor: "#2c1810", outfitPrimary: "#be185d", outfitSecondary: "#fff1f2",
    pantsColor: "#1e1b4b", accentColor: "#fde047", rimColor: "#f472b6", isFemale: true,
    hasMustache: false, glassesStyle: "none", hairStyle: "ponytail", neckAccessory: "bowtie",
    hasCrown: false, torsoWidth: 0.46, torsoDepth: 0.32, archetype: "receh", seed: 521
  },
  boss_sultan: {
    skinColor: "#f5c7a2", hairColor: "#1a1412", outfitPrimary: "#1c1917", outfitSecondary: "#fef08a",
    pantsColor: "#09090b", accentColor: "#eab308", rimColor: "#fde047", isFemale: false,
    hasMustache: true, glassesStyle: "round", hairStyle: "quiff", neckAccessory: "tie",
    hasCrown: true, torsoWidth: 0.54, torsoDepth: 0.36, archetype: "kritis", seed: 633
  }
};

const DEFAULT_SLOT_AVATARS = ["bang_budi", "bu_sinta", "om_dika"];

export function createJudgeCharacter(judgeIndex = 0, avatarId = null, appearance = null) {
  const chosenId = (avatarId && JUDGE_AVATAR_PRESETS[avatarId])
    ? avatarId
    : (DEFAULT_SLOT_AVATARS[judgeIndex % 3] || "bang_budi");
  const basePreset = JUDGE_AVATAR_PRESETS[chosenId];
  const ap = (appearance && typeof appearance === "object") ? appearance : {};
  const effFemale = ap.isFemale !== undefined ? Boolean(ap.isFemale) : basePreset.isFemale;
  const effMustache = effFemale ? false : (ap.hasMustache !== undefined ? Boolean(ap.hasMustache) : basePreset.hasMustache);
  const opts = {
    ...basePreset,
    isFemale: effFemale,
    hasMustache: effMustache,
    torsoWidth: effFemale ? 0.46 : (basePreset.torsoWidth || 0.52),
    ...(ap.outfitPrimary ? { outfitPrimary: ap.outfitPrimary } : {}),
    ...(ap.outfitSecondary ? { outfitSecondary: ap.outfitSecondary } : {}),
    ...(ap.accentColor ? { accentColor: ap.accentColor } : {}),
    ...(ap.hairStyle ? { hairStyle: ap.hairStyle } : {}),
    ...(ap.hairColor ? { hairColor: ap.hairColor } : {}),
    ...(ap.glassesStyle !== undefined ? { glassesStyle: ap.glassesStyle } : {}),
    ...(ap.neckAccessory !== undefined ? { neckAccessory: ap.neckAccessory } : {}),
    ...(ap.hasCrown !== undefined ? { hasCrown: Boolean(ap.hasCrown) } : {}),
    seated: ap.seated !== undefined ? Boolean(ap.seated) : true,
    seed: basePreset.seed + judgeIndex * 37
  };

  const char = buildArticulatedCharacter(opts);
  char.judgeIndex = judgeIndex;
  char.avatarId = chosenId;
  char.archetype = ap.archetype || opts.archetype;
  const defaultEmoByArch = { receh: "giggle", gaul: "friendly", jutek: "deadpan", kritis: "deadpan", absurd: "friendly" };
  char.defaultEmotion = ap.defaultEmotion || defaultEmoByArch[char.archetype] || "friendly";
  char.dispose = () => {
    try { char.face?.texture?.dispose(); } catch (_) {}
  };

  char.state = {
    reaction: "idle", // "idle" | "listening" | "laugh" | "laugh_wild" | "giggle" | "clap" | "confused" | "deadpan" | "cross_arms" | "shake_head" | "facepalm" | "shocked" | "buzzer_red" | "standing_ovation"
    reactionTime: 0,
    buzzerProgress: -1, // >=0 when executing anticipation -> slam animation!
    buzzerType: "none",
    onBuzzerHit: null,
    buzzerHitFired: false
  };

  char.setReaction = (reaction = "idle", { triggerBuzzer = "none", onBuzzerHit = null } = {}) => {
    char.state.reaction = reaction;
    char.state.reactionTime = 0;
    char.state.buzzerType = triggerBuzzer;
    char.state.onBuzzerHit = onBuzzerHit;
    char.state.buzzerHitFired = false;
    char.state.buzzerProgress = triggerBuzzer !== "none" ? 0 : -1;

    if (reaction === "laugh" || reaction === "laugh_wild" || reaction === "standing_ovation" || reaction === "shocked") {
      char.rig.triggerComedyBurst(reaction === "laugh_wild" ? 1.35 : 0.95);
    } else if (reaction === "facepalm" || reaction === "deadpan") {
      char.rig.triggerWeightSettle(0.85);
    }
  };

  char.updateAnimation = (dt, elapsedSec, { mouthAmp = 0 } = {}) => {
    char.state.reactionTime += dt;
    const t = elapsedSec + char.rig.phaseOffset;
    const rt = char.state.reactionTime;
    const rxn = char.state.reaction;

    // Distinct default idle rhythms per judge!
    let targetSquash = 1.0 + Math.sin(t * (judgeIndex === 0 ? 2.5 : judgeIndex === 1 ? 1.6 : 2.9)) * 0.02;
    let targetShoulderY = Math.sin(t * 2.0) * 0.012;
    let targetHeadDropY = 0;
    let targetHeadYaw = Math.sin(t * 0.75 + judgeIndex) * 0.10;
    let targetHeadPitch = 0;
    let torsoPitch = 0;
    let torsoRoll = 0;
    let torsoLiftY = 0;
    let lArmX = 0.25, lArmZ = 0.16, lElbowX = -0.65;
    let rArmX = 0.25, rArmZ = -0.16, rElbowX = -0.65;
    let targetBrow = 0;
    let faceEmotion = "friendly";

    // Judge personality baselines when idle / listening (synced 1:1 with Persona A/B/C/D — NEVER all jutek!)
    if (rxn === "idle" || rxn === "listening") {
      const pKey = String(char.archetype || (judgeIndex === 0 ? "receh" : judgeIndex === 1 ? "jutek" : "gaul")).toLowerCase();
      if (pKey === "receh") {
        // Persona A — Si Receh: Cheerful wide smile & upbeat rhythmic sway even at idle!
        torsoRoll = Math.sin(t * 2.1) * 0.048;
        targetHeadPitch = Math.sin(t * 2.6) * 0.055;
        targetBrow = 0.36;
        faceEmotion = char.defaultEmotion || "giggle";
      } else if (pKey === "jutek" || pKey === "kritis" || pKey === "sarkas") {
        // Persona C — Juri Jutek/Sarkas: Arms-crossed deadpan critical gaze (only for this persona!)
        lArmX = 0.65; lArmZ = -0.52; lElbowX = -1.15;
        rArmX = 0.62; rArmZ = 0.45;  rElbowX = -1.05;
        targetHeadYaw = Math.sin(t * 0.6) * 0.08;
        targetBrow = -0.22;
        faceEmotion = char.defaultEmotion || (rxn === "listening" ? "confused" : "deadpan");
      } else if (pKey === "absurd" || pKey === "bijak") {
        // Persona D — Si Absurd / Bapak-Bapak Santai: Curious head tilt, amused grin
        torsoRoll = Math.sin(t * 1.4) * 0.035;
        targetHeadYaw = Math.sin(t * 1.1) * 0.14;
        targetHeadPitch = 0.04 + Math.sin(t * 1.8) * 0.04;
        targetBrow = 0.24;
        faceEmotion = char.defaultEmotion || "friendly";
      } else {
        // Persona B — Anak Gaul / Hype: Energetic forward lean, lively friendly expression
        torsoPitch = 0.10 + Math.sin(t * 2.8) * 0.04;
        targetHeadYaw = Math.sin(t * 1.6) * 0.18;
        targetBrow = 0.28;
        faceEmotion = char.defaultEmotion || "friendly";
      }
    } else if (rxn === "wave_greet") {
      // Friendly energetic waving greeting when a judge joins or updates outfit!
      const wave = Math.sin(t * 10.5);
      targetSquash = 1.0 + Math.abs(wave) * 0.05;
      torsoRoll = -0.06 + wave * 0.04;
      rArmX = 2.05;
      rArmZ = -0.35 + wave * 0.32;
      rElbowX = -0.55 + wave * 0.25;
      lArmX = 0.35;
      targetHeadPitch = -0.05;
      targetBrow = 0.55;
      faceEmotion = "laugh";
      if (rt > 3.2) char.state.reaction = "idle";
    } else if (rxn === "laugh" || rxn === "laugh_wild") {
      // Full-body Disney squash-stretch laughing till rocking backward & slapping desk!
      const speed = rxn === "laugh_wild" ? 11.5 : 8.5;
      const bounce = Math.sin(t * speed);
      targetSquash = 1.0 + bounce * (rxn === "laugh_wild" ? 0.14 : 0.10);
      torsoPitch = -0.16 + Math.sin(t * speed * 0.5) * 0.14;
      torsoRoll = Math.sin(t * 4.2) * 0.14;
      targetHeadPitch = -0.22 + bounce * 0.14;
      lArmX = 0.92 + Math.abs(bounce) * 0.45;
      rArmX = 0.96 + Math.abs(Math.cos(t * speed)) * 0.45; // Asymmetric slap!
      lElbowX = -0.75; rElbowX = -0.75;
      targetBrow = 0.7;
      faceEmotion = rxn;
    } else if (rxn === "giggle" || rxn === "clap") {
      const clapWave = Math.sin(t * 10.5);
      targetSquash = 1.0 + Math.abs(clapWave) * 0.05;
      lArmX = 0.95; lArmZ = -0.45 + clapWave * 0.26; lElbowX = -1.1;
      rArmX = 0.95; rArmZ =  0.45 - clapWave * 0.26; rElbowX = -1.1;
      targetHeadPitch = 0.05 * Math.sin(t * 5.2);
      faceEmotion = rxn === "clap" ? "friendly" : "giggle";
    } else if (rxn === "smile_nod") {
      // Score 7-8: Warm satisfied wide smile + rhythmic approving head nod + upbeat clap!
      const nod = Math.sin(t * 6.2);
      targetSquash = 1.0 + Math.max(0, nod) * 0.05;
      targetHeadPitch = 0.08 + nod * 0.14;
      torsoPitch = 0.06 + nod * 0.04;
      lArmX = 0.85; lArmZ = -0.38 + Math.sin(t * 8.5) * 0.18; lElbowX = -1.0;
      rArmX = 0.85; rArmZ =  0.38 - Math.sin(t * 8.5) * 0.18; rElbowX = -1.0;
      targetBrow = 0.45;
      faceEmotion = "giggle";
    } else if (rxn === "cross_arms" || rxn === "deadpan") {
      // Classic Bu Sinta unimpressed arms-crossed posture!
      lArmX = 0.72; lArmZ = -0.62; lElbowX = -1.30;
      rArmX = 0.72; rArmZ =  0.62; rElbowX = -1.30;
      torsoPitch = -0.06;
      targetHeadPitch = 0.08;
      targetHeadYaw = -0.10;
      targetBrow = -0.45;
      faceEmotion = "deadpan";
    } else if (rxn === "shake_head" || rxn === "confused") {
      // Slow disapproving comedic head shake with skeptical eyebrow!
      targetHeadYaw = Math.sin(rt * 6.2) * 0.36 * Math.exp(-rt * 0.35);
      lArmX = 0.68; lArmZ = -0.56; lElbowX = -1.25;
      rArmX = 0.68; rArmZ =  0.56; rElbowX = -1.25;
      targetBrow = -0.35;
      faceEmotion = "confused";
    } else if (rxn === "facepalm") {
      // Iconic Tepok Jidat! Hand swings up in an arc onto forehead + head tilts down with weight!
      const p = EASE.overshootPop(Math.min(1, rt / 0.38));
      rArmX = 2.05 * p;
      rArmZ = 0.42 * p;
      rElbowX = -1.55 * p;
      targetHeadPitch = 0.26 * p;
      targetHeadDropY = -0.06 * p;
      targetSquash = 1.0 - 0.07 * p;
      faceEmotion = "facepalm";
    } else if (rxn === "shocked") {
      // Wild jaw-drop surprise — leaning back, both hands framing cheeks!
      const p = EASE.comedySnap(Math.min(1, rt / 0.32));
      targetSquash = 1.0 + 0.14 * Math.sin(Math.min(1, rt / 0.25) * Math.PI);
      torsoPitch = -0.18 * p;
      torsoLiftY = 0.08 * p;
      lArmX = 1.75 * p; lArmZ = -0.25; lElbowX = -1.35;
      rArmX = 1.75 * p; rArmZ =  0.25; rElbowX = -1.35;
      targetBrow = 1.0;
      faceEmotion = "shocked";
    } else if (rxn === "standing_ovation") {
      // Om Dika / Judge leaps up out of seat cheering wildly!
      const leap = EASE.overshootPop(Math.min(1, rt / 0.36));
      const bounce = Math.abs(Math.sin(t * 7.8));
      torsoLiftY = 0.26 * leap + bounce * 0.08;
      targetSquash = 0.96 + bounce * 0.12;
      lArmX = 2.25 + Math.sin(t * 9.0) * 0.24; lArmZ = 0.35; lElbowX = -0.35;
      rArmX = 2.25 + Math.cos(t * 9.0) * 0.24; rArmZ = -0.35; rElbowX = -0.35;
      targetBrow = 0.9;
      faceEmotion = "laugh_wild";
    } else if (rxn === "buzzer_red") {
      faceEmotion = "buzzer_red";
      targetBrow = -0.85;
    }

    // --- DISNEY BUZZER SLAM SEQUENCE (Anticipation Raise -> 0.14s Apex Pause -> Explosive Slam -> Squash Recoil!) ---
    if (char.state.buzzerProgress >= 0 && char.state.buzzerProgress < 1.2) {
      char.state.buzzerProgress += dt;
      const bp = char.state.buzzerProgress;
      if (bp < 0.34) {
        // Phase 1: Anticipation — arm coils high overhead, body leans back!
        const a = EASE.slowInOut(bp / 0.34);
        rArmX = 2.45 * a;
        rArmZ = -0.18;
        rElbowX = -0.65 * a;
        torsoPitch = -0.18 * a;
        targetSquash = 1.0 + 0.10 * a;
      } else if (bp < 0.48) {
        // Phase 2: Breathless apex hold + micro-tremor right before slamming!
        const trem = evalMicroTremor(elapsedSec, 0.04, 58);
        rArmX = 2.45 + trem;
        torsoPitch = -0.18;
        targetSquash = 1.10;
      } else if (bp < 0.64) {
        // Phase 3: Explosive downward arc SLAM onto the buzzer!
        const sU = EASE.weightDrop((bp - 0.48) / 0.16);
        rArmX = 2.45 - 1.55 * sU;
        rElbowX = -0.65 + 0.35 * sU;
        torsoPitch = -0.18 + 0.44 * sU;
        targetSquash = 1.10 - 0.28 * sU;
        if (sU >= 0.85 && !char.state.buzzerHitFired) {
          char.state.buzzerHitFired = true;
          char.rig.triggerWeightSettle(1.15);
          char.state.onBuzzerHit?.(char.judgeIndex, char.state.buzzerType);
        }
      } else {
        // Phase 4: Rebound settle after pressing buzzer!
        const rU = EASE.weightRebound(Math.min(1, (bp - 0.64) / 0.56));
        rArmX = 0.90 - 0.35 * rU;
        torsoPitch = 0.26 * (1 - rU);
        targetSquash = 0.82 + 0.18 * rU;
      }
    }

    // Add expressive real-time live mic / TTS talking gestures!
    if (mouthAmp > 0.06) {
      const talkBeat = Math.sin(t * 7.4) * mouthAmp;
      targetHeadPitch += mouthAmp * 0.11 + Math.sin(t * 5.2) * 0.04;
      targetHeadYaw += Math.sin(t * 2.9) * 0.14 * mouthAmp;
      targetSquash += mouthAmp * 0.038;
      targetBrow += mouthAmp * 0.45;
      lArmX += 0.32 * mouthAmp + Math.max(0, talkBeat) * 0.35;
      rArmX += 0.24 * mouthAmp + Math.max(0, -talkBeat) * 0.30;
    }

    // Non-repeating randomized micro-life (random blinks, gaze darts, natural nods & posture shifts — Anti Pre-Recorded!)
    const micro = char.stepMicroLife(dt, elapsedSec);
    targetHeadYaw += micro.biasYaw;
    targetHeadPitch += micro.nodPitch;
    torsoRoll += micro.biasRoll;

    char.rig.squashSpring.setTarget(targetSquash);
    char.rig.shoulderSpring.setTarget(targetShoulderY);
    char.rig.headDropSpring.setTarget(targetHeadDropY);
    char.rig.headYawSpring.setTarget(targetHeadYaw);
    char.rig.headPitchSpring.setTarget(targetHeadPitch);
    char.rig.leftArmSpring.setTarget(lArmX);
    char.rig.rightArmSpring.setTarget(rArmX);
    char.rig.browSpring.setTarget(targetBrow);
    char.rig.jawSpring.setTarget(mouthAmp);
    char.rig.hairPitchSpring.setTarget(-char.rig.headPitchSpring.velocity * 0.055 - torsoPitch * 0.4);
    char.rig.hairRollSpring.setTarget(-torsoRoll * 1.4);

    const s = char.rig.step(dt);

    applySquashStretch(char.bodyPivot, s.squash);
    char.bodyPivot.position.y += (torsoLiftY - char.bodyPivot.position.y) * Math.min(1, dt * 10);
    char.torsoGroup.rotation.x = torsoPitch;
    char.torsoGroup.rotation.z = torsoRoll;
    char.shoulderGroup.position.y = 0.50 + s.shoulderY;
    char.neckPivot.position.y = 0.58 + s.headDropY;

    char.headGroup.rotation.y = s.headYaw;
    char.headGroup.rotation.x = s.headPitch;
    char.jawGroup.position.y = -0.22 - s.jaw * 0.035;
    char.hairPivot.rotation.x = s.hairPitch;
    char.hairPivot.rotation.z = s.hairRoll;

    if (char.accessoryPivot) {
      char.accessoryPivot.rotation.z = -torsoRoll * 2.0 + s.hairRoll * 0.8;
    }

    char.leftArm.shPivot.rotation.x = -s.leftArm;
    char.leftArm.shPivot.rotation.z = lArmZ;
    char.leftArm.elbowPivot.rotation.x = lElbowX;

    char.rightArm.shPivot.rotation.x = -s.rightArm;
    char.rightArm.shPivot.rotation.z = rArmZ;
    char.rightArm.elbowPivot.rotation.x = rElbowX;

    char.face.update({
      emotion: faceEmotion,
      mouthOpen: Math.max(0, Math.min(1, s.jaw)),
      blinking: micro.blinking,
      browLift: s.brow,
      lookX: micro.lookX
    });
  };

  return char;
}
