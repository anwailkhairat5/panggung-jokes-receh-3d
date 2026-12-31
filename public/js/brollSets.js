// 3D Cutaway B-Roll Comedy Worlds (Pixar/Disney-Grade Detail!)
// - Golden Comedy Trophy Stage
// - Moonlit Garing Desert: High-Detail Articulated 3D Cartoon Cricket (googly blinking eyes, curved antennae,
//   vibrating veined translucent wings, spring-loaded jointed jumping hind legs, sweat drop), floating "KRIK... KRIK..."
//   comic bubbles, rolling tumbleweed with dust puffs, glowing fireflies, starry night dome & ribbed saguaro cacti!
// - Comedy Tomato Arena: High-Detail Sculpted Heirloom Tomatoes (ribbed clearcoat fruit + 5-leaf green calyx + stem),
//   explosive radial red juice droplets + yellow tomato seeds + irregular glossy splat decals + giant pulsing red buzzer!

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { applySquashStretch, EASE } from "./disneyAnim.js";

export const BROLL_ORIGIN = new THREE.Vector3(90, 0, 0);

function mat(color, roughness = 0.55, metalness = 0.08, emissive = null, emissiveIntensity = 0) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: false });
  if (emissive) {
    m.emissive = new THREE.Color(emissive);
    m.emissiveIntensity = emissiveIntensity;
  }
  return m;
}

// Procedural High-DPI Comic Text Sprite ("KRIK...", "KRIK! ♪", "SPLAT!", "GARING!")
export function makeComicCalloutTexture(text = "KRIK...", { bg = "rgba(15,23,42,0.92)", border = "#7dd3fc", fg = "#e0f2fe" } = {}) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 200;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 512, 200);

  ctx.save();
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect(22, 24, 468, 128, 44);
  ctx.fill();
  ctx.stroke();

  // Speech bubble pointer tail
  ctx.beginPath();
  ctx.moveTo(220, 150);
  ctx.lineTo(185, 190);
  ctx.lineTo(265, 150);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.font = "900 66px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 8;
  ctx.fillStyle = fg;
  ctx.fillText(text, 256, 90);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Procedural Glossy Irregular Tomato Splat Decal Texture (with drips & tomato seeds!)
export function makeTomatoSplatTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 512, 512);

  // Irregular multi-lobed splash silhouette
  const g = ctx.createRadialGradient(256, 256, 24, 256, 256, 210);
  g.addColorStop(0, "#ef4444");
  g.addColorStop(0.55, "#dc2626");
  g.addColorStop(0.88, "#991b1b");
  g.addColorStop(1, "rgba(127,29,29,0.0)");
  ctx.fillStyle = g;

  ctx.beginPath();
  const lobes = 14;
  for (let i = 0; i <= 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    const r = 135 + Math.sin(a * lobes) * 32 + Math.cos(a * 5 + 1.1) * 28 + Math.sin(a * 9) * 16;
    const x = 256 + Math.cos(a) * r;
    const y = 256 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  // Satellite splatter droplets
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + (i % 3) * 0.14;
    const dist = 175 + (i % 4) * 18;
    const rx = 10 + (i % 3) * 6;
    const ry = 7 + (i % 2) * 5;
    ctx.fillStyle = i % 2 === 0 ? "#dc2626" : "#b91c1c";
    ctx.beginPath();
    ctx.ellipse(256 + Math.cos(a) * dist, 256 + Math.sin(a) * dist, rx, ry, a, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glossy specular wet highlights on pulp
  ctx.fillStyle = "rgba(255,255,255,0.34)";
  ctx.beginPath(); ctx.ellipse(222, 214, 34, 16, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(290, 268, 22, 10, 0.3, 0, Math.PI * 2); ctx.fill();

  // Yellow heirloom tomato seeds scattered inside splat
  ctx.fillStyle = "#fde047";
  ctx.strokeStyle = "#ca8a04";
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = i * 1.15;
    const d = 32 + (i % 4) * 26;
    const sx = 256 + Math.cos(a) * d;
    const sy = 256 + Math.sin(a) * d;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 7, 4, a + 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// High-Detail Sculpted 3D Heirloom Tomato (Proportional slightly oblate fresh red fruit + 5-leaf bright green star calyx + stem!)
export function createDetailedTomatoMesh(radius = 0.095) {
  const tg = new THREE.Group();
  const tomM = new THREE.MeshPhysicalMaterial({
    color: "#dc2626",
    emissive: new THREE.Color("#7f1d1d"),
    emissiveIntensity: 0.12,
    roughness: 0.18,
    metalness: 0.03,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12
  });
  const leafM = new THREE.MeshPhysicalMaterial({
    color: "#16a34a",
    emissive: new THREE.Color("#14532d"),
    emissiveIntensity: 0.12,
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.35
  });

  // Sculpted naturally oblate/flattened heirloom tomato body (32x24 high-seg!)
  const bodyGeo = new THREE.SphereGeometry(radius, 32, 24);
  const pos = bodyGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const rib = 1.0 + 0.048 * Math.cos(angle * 6);
    const topDimple = y > radius * 0.58 ? 0.84 : 1.0;
    pos.setXYZ(i, x * 1.18 * rib, y * 0.78 * topDimple, z * 1.18 * rib);
  }
  bodyGeo.computeVertexNormals();
  const body = new THREE.Mesh(bodyGeo, tomM);
  body.castShadow = true;
  tg.add(body);

  // 5-Pointed Bright Green Star Calyx Sepals hugging the top dimple
  const calyx = new THREE.Group();
  calyx.position.y = radius * 0.68;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leafGeo = new THREE.ConeGeometry(radius * 0.22, radius * 0.72, 8);
    leafGeo.rotateZ(-Math.PI * 0.45);
    const leaf = new THREE.Mesh(leafGeo, leafM);
    leaf.position.set(Math.cos(a) * radius * 0.32, 0.008, Math.sin(a) * radius * 0.32);
    leaf.rotation.y = -a;
    calyx.add(leaf);
  }
  // Curved stem using TubeGeometry
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02 * radius, radius * 0.26, 0),
    new THREE.Vector3(0.16 * radius, radius * 0.46, 0.05 * radius)
  ]);
  const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 12, radius * 0.085, 10, false), leafM);
  calyx.add(stem);
  tg.add(calyx);

  return tg;
}

// High-Detail Articulated Pixar/Disney 3D Cartoon Cricket (Head, Googly Blinking Eyes, Sweat Drop, Curved Antennae, Vibrating Wings, Jointed Jumping Hind Legs!)
export function createDetailedCricketRig(scale = 1.0) {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const shellM = new THREE.MeshPhysicalMaterial({
    color: "#65a30d",
    emissive: new THREE.Color("#1a2e05"),
    emissiveIntensity: 0.22,
    roughness: 0.26,
    metalness: 0.12,
    clearcoat: 0.78,
    clearcoatRoughness: 0.16
  });
  const bellyM = new THREE.MeshStandardMaterial({ color: "#bef264", roughness: 0.45 });
  const darkLegM = new THREE.MeshPhysicalMaterial({ color: "#3f6212", roughness: 0.34, clearcoat: 0.5 });
  const wingM = new THREE.MeshPhysicalMaterial({
    color: "#d9f99d",
    emissive: new THREE.Color("#84cc16"),
    emissiveIntensity: 0.15,
    roughness: 0.22,
    transparent: true,
    opacity: 0.76,
    side: THREE.DoubleSide
  });
  const whiteM = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.15 });
  const pupilM = new THREE.MeshStandardMaterial({ color: "#09090b", roughness: 0.1 });
  const sweatM = new THREE.MeshPhysicalMaterial({
    color: "#38bdf8",
    emissive: new THREE.Color("#0ea5e9"),
    emissiveIntensity: 0.65,
    roughness: 0.08,
    clearcoat: 1.0
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Segmented Abdomen + Thorax + Pronotum Shield
  const abdomen = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.28, 14, 28), shellM);
  abdomen.rotation.z = Math.PI * 0.5 + 0.14;
  abdomen.position.set(0.14, 0.16, 0);
  abdomen.castShadow = true;
  bodyPivot.add(abdomen);

  // Subtle ribbed abdomen bands
  for (let i = 0; i < 4; i++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.105 - i * 0.01, 0.012, 10, 24), bellyM);
    band.rotation.y = Math.PI * 0.5;
    band.position.set(0.08 + i * 0.068, 0.155 - i * 0.008, 0);
    bodyPivot.add(band);
  }

  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.125, 24, 20), darkLegM);
  thorax.scale.set(1.1, 0.96, 0.95);
  thorax.position.set(-0.07, 0.18, 0);
  thorax.castShadow = true;
  bodyPivot.add(thorax);

  // Expressive Head + Big Googly Pixar Eyes + Nervous Comic Sweat Drop!
  const headPivot = new THREE.Group();
  headPivot.position.set(-0.22, 0.22, 0);
  bodyPivot.add(headPivot);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 20), shellM);
  headMesh.scale.set(0.95, 1.05, 1.05);
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  const pupils = [];
  const eyelids = [];
  for (const s of [-1, 1]) {
    const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.052, 20, 16), whiteM);
    eyeW.position.set(-0.068, 0.036, s * 0.062);
    headPivot.add(eyeW);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 14), pupilM);
    pupil.position.set(-0.108, 0.036, s * 0.072);
    headPivot.add(pupil);
    pupils.push(pupil);

    const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), whiteM);
    catchlight.position.set(-0.126, 0.050, s * 0.062);
    headPivot.add(catchlight);

    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      shellM
    );
    lid.position.copy(eyeW.position);
    lid.rotation.z = 0.2;
    lid.scale.y = 0.15;
    headPivot.add(lid);
    eyelids.push(lid);
  }

  // Awkward crooked smile mouth
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.105, -0.028, -0.042),
    new THREE.Vector3(-0.112, -0.038, 0),
    new THREE.Vector3(-0.105, -0.022, 0.042)
  ]);
  headPivot.add(new THREE.Mesh(new THREE.TubeGeometry(stemOrSmooth(smileCurve), 12, 0.008, 8, false), pupilM));

  // Nervous glossy blue anime sweat drop on temple!
  const sweatDrop = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.068, 14), sweatM);
  sweatDrop.rotation.z = Math.PI;
  sweatDrop.position.set(-0.02, 0.095, 0.115);
  headPivot.add(sweatDrop);

  // Sweeping Long Curved Antennae (follow-through bounce!)
  const antennae = [];
  for (const s of [-1, 1]) {
    const antPivot = new THREE.Group();
    antPivot.position.set(-0.06, 0.09, s * 0.042);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.12, 0.15, s * 0.08),
      new THREE.Vector3(-0.06, 0.28, s * 0.16),
      new THREE.Vector3(0.08, 0.34, s * 0.21)
    ]);
    const antMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0085, 10, false), darkLegM);
    antPivot.add(antMesh);
    headPivot.add(antPivot);
    antennae.push({ pivot: antPivot, side: s });
  }

  // Translucent Folded Veined Wings (vibrate rapidly during chirp!)
  const wings = [];
  for (const s of [-1, 1]) {
    const wp = new THREE.Group();
    wp.position.set(0.02, 0.25, s * 0.045);
    const wGeo = new THREE.SphereGeometry(0.18, 20, 14);
    wGeo.scale(1.55, 0.18, 0.56);
    const wm = new THREE.Mesh(wGeo, wingM);
    wm.position.set(0.14, 0, s * 0.02);
    wp.add(wm);
    bodyPivot.add(wp);
    wings.push({ pivot: wp, side: s });
  }

  // 4 Front/Mid Articulated Walking Legs
  for (const [lx, lz] of [[-0.12, -0.09], [-0.12, 0.09], [0.02, -0.10], [0.02, 0.10]]) {
    const side = Math.sign(lz);
    const legC = new THREE.CatmullRomCurve3([
      new THREE.Vector3(lx, 0.14, lz),
      new THREE.Vector3(lx - 0.03, 0.11, lz + side * 0.09),
      new THREE.Vector3(lx - 0.05, 0.01, lz + side * 0.14)
    ]);
    bodyPivot.add(new THREE.Mesh(new THREE.TubeGeometry(legC, 12, 0.014, 8, false), darkLegM));
  }

  // 2 Large Spring-Loaded Jumping Hind Legs (Rub together on chirp!)
  const hindLegs = [];
  for (const s of [-1, 1]) {
    const hp = new THREE.Group();
    hp.position.set(0.14, 0.16, s * 0.10);
    const femur = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.22, 10, 16), shellM);
    femur.position.set(0.06, 0.11, s * 0.05);
    femur.rotation.z = -0.45;
    femur.rotation.x = s * 0.22;
    const tibia = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.26, 8, 14), darkLegM);
    tibia.position.set(0.19, 0.02, s * 0.10);
    tibia.rotation.z = 0.52;
    hp.add(femur, tibia);
    bodyPivot.add(hp);
    hindLegs.push({ pivot: hp, side: s });
  }

  const update = (dt, t, { chirping = false, hopPhase = 0 } = {}) => {
    const hop = Math.max(0, Math.sin(hopPhase));
    bodyPivot.position.y = Math.pow(hop, 1.8) * 0.34;
    applySquashStretch(bodyPivot, chirping ? (0.96 + Math.sin(t * 28) * 0.04) : (0.92 + hop * 0.20));

    // Wings vibrate rapidly & hind legs rub during "KRIK... KRIK..." chirp!
    const vib = chirping ? Math.sin(t * 72) : 0;
    for (const w of wings) {
      w.pivot.rotation.y = w.side * (chirping ? (0.28 + vib * 0.16) : 0.06);
      w.pivot.rotation.z = chirping ? (0.24 + Math.abs(vib) * 0.12) : 0.02;
    }
    for (const h of hindLegs) {
      h.pivot.rotation.z = chirping ? (Math.sin(t * 34) * 0.24) : (-hop * 0.42);
      h.pivot.rotation.y = h.side * (chirping ? Math.sin(t * 34) * 0.12 : 0);
    }

    // Antennae springy follow-through
    for (const a of antennae) {
      a.pivot.rotation.z = Math.sin(t * 5.2 + a.side) * 0.16 + (chirping ? vib * 0.08 : 0);
      a.pivot.rotation.x = Math.cos(t * 3.8) * 0.10;
    }

    // Awkward side-to-side eye dart + blink + sliding sweat drop!
    const blinkCycle = t % 3.1;
    const isBlink = blinkCycle > 2.94;
    for (const lid of eyelids) lid.scale.y = isBlink ? 1.02 : 0.14;
    const dart = Math.sin(t * 1.4) > 0.65 ? 0.014 : (Math.sin(t * 1.4) < -0.65 ? -0.014 : 0);
    for (const p of pupils) p.position.y = 0.036 + dart * 0.35;

    sweatDrop.position.y = 0.105 - ((t * 0.45) % 1) * 0.06;
    sweatDrop.scale.setScalar(0.85 + Math.sin(t * 8) * 0.12);
    headPivot.rotation.y = Math.sin(t * 1.8) * 0.18;
  };

  return { root, update };
}

function stemOrSmooth(curve) {
  return curve;
}

export class ComedyBRollStudio {
  constructor(parentScene) {
    this.root = new THREE.Group();
    this.root.position.copy(BROLL_ORIGIN);
    this.root.visible = false;
    parentScene.add(this.root);

    this.activeVariant = null;
    this.elapsed = 0;

    this.sets = {
      golden_trophy: this.buildGoldenTrophySet(),
      desert_garing: this.buildDesertGaringSet(),
      tomato_arena: this.buildTomatoArenaSet()
    };

    for (const s of Object.values(this.sets)) {
      s.group.visible = false;
      this.root.add(s.group);
    }

    // Dedicated B-Roll studio 3-point lighting
    this.keyLight = new THREE.DirectionalLight("#fff4d6", 2.5);
    this.keyLight.position.set(3, 6, 4);
    this.root.add(this.keyLight);

    this.fillLight = new THREE.PointLight("#a855f7", 4.2, 18);
    this.fillLight.position.set(-3, 3.2, 2.5);
    this.root.add(this.fillLight);

    this.rimLight = new THREE.PointLight("#38bdf8", 3.6, 16);
    this.rimLight.position.set(2.8, 2.8, -2.2);
    this.root.add(this.rimLight);
  }

  buildGoldenTrophySet() {
    const g = new THREE.Group();

    // 1) Multi-Tier Luxury Award Broadcast Stage Floor (Deep Royal Navy + Velvet Red Ring + Brass Molding!)
    const outerFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 6.0, 0.28, 64),
      new THREE.MeshStandardMaterial({ color: "#0d0a24", roughness: 0.28, metalness: 0.42 })
    );
    outerFloor.position.y = -0.14;
    g.add(outerFloor);

    const carpetStep = new THREE.Mesh(
      new THREE.CylinderGeometry(2.75, 2.95, 0.14, 64),
      new THREE.MeshPhysicalMaterial({ color: "#881337", roughness: 0.78, metalness: 0.05, sheen: 0.65, sheenColor: new THREE.Color("#fb7185") })
    );
    carpetStep.position.y = 0.07;
    g.add(carpetStep);

    const outerGoldRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.85, 0.055, 18, 64),
      mat("#facc15", 0.18, 0.9, "#fbbf24", 1.1)
    );
    outerGoldRing.rotation.x = Math.PI * 0.5;
    outerGoldRing.position.y = 0.14;
    g.add(outerGoldRing);

    // 2) Sculpted 3-Tier Obsidian & Polished Brass Pedestal + Engraved Award Plaque!
    const obsidianM = new THREE.MeshPhysicalMaterial({ color: "#141029", roughness: 0.18, metalness: 0.35, clearcoat: 0.85, clearcoatRoughness: 0.12 });
    const brassM = new THREE.MeshPhysicalMaterial({ color: "#f59e0b", roughness: 0.14, metalness: 0.94, clearcoat: 0.9, clearcoatRoughness: 0.08 });
    const brightGoldM = new THREE.MeshPhysicalMaterial({ color: "#fde047", emissive: new THREE.Color("#92400e"), emissiveIntensity: 0.18, roughness: 0.12, metalness: 0.95, clearcoat: 1.0, clearcoatRoughness: 0.06 });

    const pedBase = new THREE.Mesh(new RoundedBoxGeometry(1.72, 0.22, 1.72, 6, 0.05), obsidianM);
    pedBase.position.y = 0.24;
    const pedMid = new THREE.Mesh(new RoundedBoxGeometry(1.38, 0.62, 1.38, 6, 0.06), obsidianM);
    pedMid.position.y = 0.64;
    const pedCap = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.14, 1.56, 6, 0.04), brassM);
    pedCap.position.y = 0.99;
    const pedTrimBot = new THREE.Mesh(new RoundedBoxGeometry(1.48, 0.05, 1.48, 4, 0.02), brassM);
    pedTrimBot.position.y = 0.36;
    g.add(pedBase, pedMid, pedCap, pedTrimBot);

    // High-DPI Engraved Golden Plaque on Pedestal Front
    const plaqueCanvas = document.createElement("canvas");
    plaqueCanvas.width = 512;
    plaqueCanvas.height = 224;
    const pCtx = plaqueCanvas.getContext("2d");
    const pg = pCtx.createLinearGradient(0, 0, 512, 224);
    pg.addColorStop(0, "#fef08a");
    pg.addColorStop(0.5, "#f59e0b");
    pg.addColorStop(1, "#b45309");
    pCtx.fillStyle = pg;
    pCtx.fillRect(0, 0, 512, 224);
    pCtx.strokeStyle = "#451a03";
    pCtx.lineWidth = 12;
    pCtx.strokeRect(14, 14, 484, 196);
    pCtx.fillStyle = "#290e02";
    pCtx.textAlign = "center";
    pCtx.font = "900 44px system-ui, sans-serif";
    pCtx.fillText("🏆 GOLDEN RECEH", 256, 98);
    pCtx.font = "800 28px system-ui, sans-serif";
    pCtx.fillText("STAND-UP AWARD • 10/10", 256, 154);
    const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
    plaqueTex.colorSpace = THREE.SRGBColorSpace;
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.42),
      new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.24, metalness: 0.72 })
    );
    plaque.position.set(0, 0.65, 0.70);
    g.add(plaque);

    // 3) Museum-Grade Sculpted LatheGeometry Golden Chalice Trophy!
    const trophyGroup = new THREE.Group();
    trophyGroup.position.y = 1.07;

    // Smooth curved Lathe profile: plinth -> stepped foot -> fluted stem -> knop -> graceful flared chalice bowl -> rolled lip
    const lathePts = [
      new THREE.Vector2(0.00, 0.00),
      new THREE.Vector2(0.42, 0.00),
      new THREE.Vector2(0.40, 0.08),
      new THREE.Vector2(0.30, 0.14),
      new THREE.Vector2(0.26, 0.20),
      new THREE.Vector2(0.13, 0.27),
      new THREE.Vector2(0.11, 0.42),
      new THREE.Vector2(0.19, 0.50),
      new THREE.Vector2(0.12, 0.58),
      new THREE.Vector2(0.15, 0.70),
      new THREE.Vector2(0.36, 0.86),
      new THREE.Vector2(0.48, 1.12),
      new THREE.Vector2(0.55, 1.38),
      new THREE.Vector2(0.60, 1.54),
      new THREE.Vector2(0.55, 1.56),
      new THREE.Vector2(0.48, 1.36),
      new THREE.Vector2(0.32, 0.94),
      new THREE.Vector2(0.00, 0.86)
    ];
    const chaliceGeo = new THREE.LatheGeometry(lathePts, 48);
    chaliceGeo.computeVertexNormals();
    const chalice = new THREE.Mesh(chaliceGeo, brightGoldM);
    trophyGroup.add(chalice);

    // Decorative Jewel-Studded Crown Belt around the Cup
    const beltRing = new THREE.Mesh(new THREE.TorusGeometry(0.505, 0.032, 16, 48), brassM);
    beltRing.rotation.x = Math.PI * 0.5;
    beltRing.position.y = 1.24;
    trophyGroup.add(beltRing);
    const gemM = new THREE.MeshPhysicalMaterial({ color: "#38bdf8", emissive: new THREE.Color("#0ea5e9"), emissiveIntensity: 1.4, roughness: 0.08, metalness: 0.2, clearcoat: 1.0, toneMapped: false });
    for (let gi = 0; gi < 8; gi++) {
      const a = (gi / 8) * Math.PI * 2;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), gemM);
      gem.position.set(Math.cos(a) * 0.525, 1.24, Math.sin(a) * 0.525);
      trophyGroup.add(gem);
    }

    // Sweeping Art-Deco S-Curve Handles (Left & Right) via TubeGeometry + CatmullRomCurve3!
    for (const s of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.54, 1.44, 0),
        new THREE.Vector3(s * 0.84, 1.42, 0),
        new THREE.Vector3(s * 0.88, 1.12, 0),
        new THREE.Vector3(s * 0.66, 0.88, 0),
        new THREE.Vector3(s * 0.34, 0.82, 0)
      ]);
      const handle = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.046, 14, false), brassM);
      trophyGroup.add(handle);
      const scrollTip = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 14), brightGoldM);
      scrollTip.position.set(s * 0.84, 1.38, 0);
      trophyGroup.add(scrollTip);
    }

    // Floating Extruded 5-Pointed Golden Star + Classic Golden Comedy Mic Topper!
    const starShape = new THREE.Shape();
    const outerR = 0.30, innerR = 0.13;
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / 10) * Math.PI * 2 - Math.PI * 0.5;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      if (i === 0) starShape.moveTo(sx, sy);
      else starShape.lineTo(sx, sy);
    }
    starShape.closePath();
    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.025,
      bevelSegments: 4
    });
    starGeo.center();
    const starTop = new THREE.Mesh(
      starGeo,
      new THREE.MeshPhysicalMaterial({
        color: "#fef08a",
        emissive: new THREE.Color("#f59e0b"),
        emissiveIntensity: 1.35,
        roughness: 0.12,
        metalness: 0.9,
        clearcoat: 1.0,
        toneMapped: false
      })
    );
    starTop.position.y = 1.92;
    trophyGroup.add(starTop);

    g.add(trophyGroup);

    // 4) Dual Counter-Rotating Golden Broadcast Halo Rings!
    const haloOuter = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.026, 14, 64),
      mat("#fde047", 0.15, 0.9, "#fbbf24", 1.4)
    );
    haloOuter.position.set(0, 2.25, -0.15);
    const haloInner = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.02, 14, 64),
      mat("#38bdf8", 0.15, 0.9, "#38bdf8", 1.2)
    );
    haloInner.position.set(0, 2.25, -0.15);
    g.add(haloOuter, haloInner);

    // 5) Glowing Studio Backdrop + Vertical Gold Columns + Shimmering Confetti!
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(16, 11), mat("#100826", 0.72, 0.12));
    wall.position.set(0, 3.8, -4.2);
    g.add(wall);
    for (const px of [-2.9, -1.65, 1.65, 2.9]) {
      const colBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 6.2, 16),
        mat("#fbbf24", 0.2, 0.8, "#f59e0b", 0.85)
      );
      colBar.position.set(px, 3.1, -3.7);
      g.add(colBar);
    }

    const confetti = [];
    const colors = ["#fbbf24", "#f472b6", "#38bdf8", "#34d399", "#fef08a"];
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.15, 0.02),
        mat(colors[i % colors.length], 0.25, 0.35, colors[i % colors.length], 0.75)
      );
      m.position.set((Math.random() - 0.5) * 5.8, Math.random() * 4.8 + 0.5, (Math.random() - 0.5) * 3.8);
      g.add(m);
      confetti.push({ mesh: m, spd: 0.75 + Math.random() * 1.35, phase: Math.random() * 6.28 });
    }

    return {
      group: g,
      // Pulled back comfortably (NOT too zoomed in!) so full pedestal + ornate chalice + star + halos fit cleanly in 9:16 & 16:9!
      camPos: new THREE.Vector3(0, 2.25, 6.65),
      camLook: new THREE.Vector3(0, 1.68, 0),
      fov: 50,
      update: (dt, t) => {
        trophyGroup.rotation.y = Math.sin(t * 1.35) * 0.65;
        applySquashStretch(trophyGroup, 1.0 + Math.sin(t * 4.8) * 0.045);
        starTop.rotation.y = t * 2.6;
        starTop.position.y = 1.92 + Math.sin(t * 3.2) * 0.06;
        haloOuter.rotation.z = t * 0.7;
        haloOuter.rotation.y = Math.sin(t * 0.9) * 0.35;
        haloInner.rotation.z = -t * 0.95;
        haloInner.rotation.x = Math.cos(t * 1.1) * 0.45;
        for (const c of confetti) {
          c.mesh.position.y -= dt * c.spd;
          c.mesh.rotation.x += dt * 4.2;
          c.mesh.rotation.z += dt * 3.1;
          c.mesh.position.x += Math.sin(t * 2.6 + c.phase) * dt * 0.32;
          if (c.mesh.position.y < 0.15) c.mesh.position.y = 5.1;
        }
      }
    };
  }

  buildDesertGaringSet() {
    const g = new THREE.Group();

    // Sculpted Moonlit Sand Dunes Floor (smooth ripples!)
    const sandGeo = new THREE.CylinderGeometry(6.0, 6.2, 0.28, 48, 1);
    const sand = new THREE.Mesh(sandGeo, mat("#b9986d", 0.90, 0.02));
    sand.position.y = -0.14;
    g.add(sand);

    // Distant Sand Dune Silhouettes
    for (const [dx, dz, rx, ry] of [[-2.1, -2.4, 2.8, 0.75], [2.0, -2.6, 3.1, 0.85], [0, -2.9, 3.6, 0.65]]) {
      const dune = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), mat("#8b6f4e", 0.94, 0.0));
      dune.scale.set(rx, ry, 1.2);
      dune.position.set(dx, -0.25, dz);
      g.add(dune);
    }

    // Starry Night Sky Backdrop (procedural stars + gradient!)
    const skyCanvas = document.createElement("canvas");
    skyCanvas.width = 512; skyCanvas.height = 512;
    const sctx = skyCanvas.getContext("2d");
    const sg = sctx.createLinearGradient(0, 0, 0, 512);
    sg.addColorStop(0, "#030712");
    sg.addColorStop(0.55, "#0c1b3a");
    sg.addColorStop(1, "#1e293b");
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i++) {
      const sx = (Math.sin(i * 78.23) * 0.5 + 0.5) * 512;
      const sy = (Math.cos(i * 31.17) * 0.5 + 0.5) * 340;
      const sr = 0.8 + (i % 3) * 0.9;
      sctx.fillStyle = i % 5 === 0 ? "#bae6fd" : "#fef9c3";
      sctx.beginPath(); sctx.arc(sx, sy, sr, 0, Math.PI * 2); sctx.fill();
    }
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(14, 9), new THREE.MeshBasicMaterial({ map: skyTex }));
    sky.position.set(0, 3.4, -3.6);
    g.add(sky);

    // Glowing Full Moon + Soft Halo Ring
    const moon = new THREE.Mesh(new THREE.SphereGeometry(0.48, 28, 22), mat("#e0f2fe", 0.2, 0.0, "#7dd3fc", 1.8));
    moon.position.set(1.35, 3.05, -2.9);
    const moonHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.95, 36),
      new THREE.MeshBasicMaterial({ color: "#38bdf8", transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    moonHalo.position.copy(moon.position);
    g.add(moon, moonHalo);

    // Detailed Saguaro Cacti with Tiny Desert Flowers
    const cactusM = new THREE.MeshPhysicalMaterial({ color: "#2d6a4f", roughness: 0.72, clearcoat: 0.15 });
    const flowerM = mat("#f472b6", 0.35, 0.0, "#ec4899", 0.7);
    for (const [cx, cz, sc] of [[-1.55, -1.25, 1.05], [1.65, -1.55, 0.86], [-0.45, -2.15, 0.74]]) {
      const cg = new THREE.Group();
      cg.position.set(cx, 0, cz);
      cg.scale.setScalar(sc);
      const trunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 1.15, 12, 24), cactusM);
      trunk.position.y = 0.68;
      const arm1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.45, 10, 18), cactusM);
      arm1.position.set(-0.27, 0.82, 0); arm1.rotation.z = 0.52;
      const arm2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.40, 10, 18), cactusM);
      arm2.position.set(0.25, 0.66, 0); arm2.rotation.z = -0.52;
      const flw = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), flowerM);
      flw.position.set(0, 1.38, 0.04);
      cg.add(trunk, arm1, arm2, flw);
      g.add(cg);
    }

    // Swaying Desert Grass Blades around the Cricket
    const grassBlades = [];
    const grassM = mat("#4d7c0f", 0.75, 0.0);
    for (let i = 0; i < 18; i++) {
      const gx = -1.6 + (i / 17) * 3.2 + (i % 2) * 0.08;
      const gz = 0.25 + (i % 3) * 0.36;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.34 + (i % 3) * 0.09, 6), grassM);
      blade.position.set(gx, 0.16, gz);
      g.add(blade);
      grassBlades.push({ mesh: blade, phase: i * 0.5 });
    }

    // Detailed Multi-Branch Rolling Tumbleweed + Swirling Dust Puffs!
    const tumble = new THREE.Group();
    tumble.position.set(-3.2, 0.48, 0.0);
    const twigM = mat("#785233", 0.88, 0.02);
    for (let i = 0; i < 14; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36 + (i % 3) * 0.04, 0.022, 8, 20), twigM);
      ring.rotation.set(i * 0.65, i * 1.15, i * 0.45);
      tumble.add(ring);
    }
    g.add(tumble);

    const dustPuffs = [];
    const dustM = new THREE.MeshBasicMaterial({ color: "#d6b88d", transparent: true, opacity: 0.45 });
    for (let i = 0; i < 6; i++) {
      const dp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), dustM);
      g.add(dp);
      dustPuffs.push({ mesh: dp, phase: i * 0.4 });
    }

    // HERO ARTICULATED 3D CARTOON CRICKET (Center Foreground!)
    const cricket = createDetailedCricketRig(1.65);
    cricket.root.position.set(0.08, 0.0, 1.05);
    cricket.root.rotation.y = 0.28;
    g.add(cricket.root);

    // Floating Comic Speech Bubbles ("KRIK...", "KRIK! ♪") positioned cleanly below top HUD bar!
    const bubbles = [];
    const bubbleSpecs = [
      { text: "KRIK...", x: -0.68, y: 0.92, delay: 0.0, border: "#7dd3fc", fg: "#e0f2fe" },
      { text: "KRIK! ♪", x: 0.72, y: 1.06, delay: 0.55, border: "#bef264", fg: "#ecfccb" },
      { text: "KRIK...", x: 0.08, y: 1.18, delay: 1.1, border: "#fde047", fg: "#fef9c3" }
    ];
    for (const sp of bubbleSpecs) {
      const tex = makeComicCalloutTexture(sp.text, { border: sp.border, fg: sp.fg });
      const sm = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.95 });
      const spr = new THREE.Sprite(sm);
      spr.position.set(sp.x, sp.y, 1.18);
      spr.scale.set(0.95, 0.38, 1);
      g.add(spr);
      bubbles.push({ sprite: spr, baseX: sp.x, baseY: sp.y, delay: sp.delay });
    }

    // Soft Glowing Midnight Fireflies
    const fireflies = [];
    const ffMat = new THREE.MeshBasicMaterial({ color: "#bef264" });
    for (let i = 0; i < 16; i++) {
      const ff = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), ffMat);
      g.add(ff);
      fireflies.push({ mesh: ff, x: (Math.random() - 0.5) * 4.2, y: 0.4 + Math.random() * 2.1, z: -0.8 + Math.random() * 2.4, ph: Math.random() * 6.28 });
    }

    return {
      group: g,
      camPos: new THREE.Vector3(0.0, 1.42, 4.05),
      camLook: new THREE.Vector3(0.05, 0.78, 0.45),
      update: (dt, t) => {
        // Rolling tumbleweed + trailing dust clouds
        const tx = ((t * 1.95) % 7.4) - 3.7;
        tumble.position.x = tx;
        tumble.position.y = 0.44 + Math.abs(Math.sin(t * 5.2)) * 0.34;
        tumble.rotation.z -= dt * 5.4;
        for (const dp of dustPuffs) {
          const u = ((t * 1.4 + dp.phase) % 1);
          dp.mesh.position.set(tx - 0.25 - u * 0.85, 0.14 + u * 0.38, 0.05 + Math.sin(dp.phase * 5) * 0.18);
          dp.mesh.scale.setScalar(0.5 + u * 1.1);
        }

        // Swaying desert grass
        for (const b of grassBlades) {
          b.mesh.rotation.z = Math.sin(t * 3.1 + b.phase) * 0.22;
        }

        // Alternating Chirp Pulse (0.45s chirp -> 0.30s pause) synced to comic KRIK bubbles!
        const chirpCycle = (t * 1.25) % 1.0;
        const isChirping = chirpCycle < 0.62;
        cricket.update(dt, t, { chirping: isChirping, hopPhase: t * 3.8 });

        for (const b of bubbles) {
          const u = ((t * 0.92 + b.delay) % 1.6) / 1.6;
          const pop = u < 0.22 ? EASE.overshootPop(u / 0.22) : (u > 0.78 ? Math.max(0, 1 - (u - 0.78) / 0.22) : 1.0);
          b.sprite.scale.set(0.96 * pop, 0.39 * pop, 1);
          b.sprite.position.y = b.baseY + u * 0.42;
          b.sprite.position.x = b.baseX + Math.sin(t * 4.5 + b.delay * 3) * 0.06;
        }

        for (const ff of fireflies) {
          ff.mesh.position.set(
            ff.x + Math.sin(t * 1.3 + ff.ph) * 0.35,
            ff.y + Math.cos(t * 1.8 + ff.ph) * 0.22,
            ff.z + Math.sin(t * 1.1 + ff.ph) * 0.25
          );
          const sc = 0.55 + Math.abs(Math.sin(t * 4.2 + ff.ph)) * 0.95;
          ff.mesh.scale.setScalar(sc);
        }
      }
    };
  }

  buildTomatoArenaSet() {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.8, 0.24, 40), mat("#240c12", 0.38, 0.18));
    floor.position.y = -0.12;
    g.add(floor);

    const wall = new THREE.Mesh(new THREE.PlaneGeometry(11, 7.5), mat("#3b0a14", 0.68, 0.08));
    wall.position.set(0, 3.0, -3.0);
    g.add(wall);

    // Hazard Glowing Red Ring on Floor
    const hazRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.065, 14, 48), mat("#ef4444", 0.2, 0.6, "#dc2626", 1.8));
    hazRing.rotation.x = Math.PI * 0.5;
    hazRing.position.y = 0.05;
    g.add(hazRing);

    // Giant Chrome & Glowing Crimson Comedy Red Buzzer Pedestal
    const buzzBase = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.24, 0.38, 36), mat("#1e293b", 0.26, 0.72));
    buzzBase.position.y = 0.19;
    const buzzRim = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.055, 14, 40), mat("#cbd5e1", 0.18, 0.9));
    buzzRim.rotation.x = Math.PI * 0.5;
    buzzRim.position.y = 0.38;
    const buzzDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshPhysicalMaterial({ color: "#ef4444", emissive: new THREE.Color("#dc2626"), emissiveIntensity: 1.5, roughness: 0.14, clearcoat: 0.95 })
    );
    buzzDome.position.y = 0.36;
    g.add(buzzBase, buzzRim, buzzDome);

    // Procedural Splat Decals scattered around the arena floor & back wall!
    const splatTex = makeTomatoSplatTexture();
    const splatMat = new THREE.MeshBasicMaterial({ map: splatTex, transparent: true, depthWrite: false, opacity: 0.92 });
    const splats = [];
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), splatMat);
      if (i < 3) {
        sp.rotation.x = -Math.PI * 0.5;
        sp.position.set((i - 1) * 1.45, 0.025, 0.95 + (i % 2) * 0.45);
      } else {
        sp.position.set((i - 4) * 1.65, 1.4 + (i % 2) * 0.7, -2.92);
      }
      g.add(sp);
      splats.push({ mesh: sp, phase: i * 0.45 });
    }

    // 16 High-Detail Sculpted Heirloom Tomatoes flying in crisscrossing arcs + Juice Droplets!
    const tomatoes = [];
    for (let i = 0; i < 16; i++) {
      const tg = createDetailedTomatoMesh(0.20 + (i % 3) * 0.03);
      g.add(tg);
      tomatoes.push({ mesh: tg, idx: i, phase: i * 0.34 });
    }

    const droplets = [];
    const dropM = new THREE.MeshPhysicalMaterial({ color: "#ef4444", emissive: new THREE.Color("#991b1b"), emissiveIntensity: 0.4, roughness: 0.12, clearcoat: 0.95 });
    const seedM = mat("#fde047", 0.3, 0.0, "#facc15", 0.3);
    for (let i = 0; i < 28; i++) {
      const isSeed = i % 4 === 0;
      const d = new THREE.Mesh(isSeed ? new THREE.SphereGeometry(0.032, 8, 6) : new THREE.SphereGeometry(0.052, 10, 8), isSeed ? seedM : dropM);
      if (isSeed) d.scale.set(1.5, 0.5, 0.9);
      g.add(d);
      droplets.push({ mesh: d, angle: (i / 28) * Math.PI * 2, speed: 1.4 + (i % 5) * 0.45, phase: (i % 7) * 0.25 });
    }

    // Comic "SPLAT!" Burst Sprite (framed cleanly below top HUD bar!)
    const splatBannerTex = makeComicCalloutTexture("SPLAT!! 🍅", { bg: "rgba(127,29,29,0.92)", border: "#fde047", fg: "#fef08a" });
    const splatSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: splatBannerTex, transparent: true }));
    splatSprite.position.set(0, 1.82, 0.4);
    splatSprite.scale.set(1.36, 0.54, 1);
    g.add(splatSprite);

    return {
      group: g,
      camPos: new THREE.Vector3(0, 1.72, 4.18),
      camLook: new THREE.Vector3(0, 1.08, 0),
      update: (dt, t) => {
        const pulse = Math.sin(t * 14) * 0.5 + 0.5;
        buzzDome.material.emissiveIntensity = 1.1 + pulse * 1.8;
        hazRing.material.emissiveIntensity = 1.0 + pulse * 1.5;
        applySquashStretch(buzzDome, 0.92 + pulse * 0.14);

        const sPop = 0.94 + Math.abs(Math.sin(t * 7.5)) * 0.16;
        splatSprite.scale.set(1.36 * sPop, 0.54 * sPop, 1);
        splatSprite.position.y = 1.82 + Math.sin(t * 5.2) * 0.08;

        for (const tm of tomatoes) {
          const cycle = ((t * 1.25 + tm.phase) % 1.35) / 1.35;
          const side = tm.idx % 2 === 0 ? -1 : 1;
          if (cycle < 0.78) {
            const u = cycle / 0.78;
            tm.mesh.position.set(
              side * (2.8 - u * 2.75 + Math.sin(tm.idx * 1.7) * 0.55),
              0.35 + 4 * 1.95 * u * (1 - u),
              1.75 - u * 2.25
            );
            tm.mesh.scale.setScalar(1.0);
            tm.mesh.rotation.x += dt * 8.5;
            tm.mesh.rotation.z += dt * 6.2;
          } else {
            // Squash flat on impact right against the buzzer/arena!
            const su = (cycle - 0.78) / 0.22;
            tm.mesh.scale.set(1.75, Math.max(0.18, 0.35 - su * 0.18), 1.75);
          }
        }

        for (const d of droplets) {
          const u = ((t * 1.65 + d.phase) % 1.0);
          const r = u * d.speed * 1.7;
          d.mesh.position.set(
            Math.cos(d.angle) * r,
            0.55 + u * 1.9 - u * u * 2.25,
            Math.sin(d.angle) * r * 0.65
          );
          d.mesh.scale.setScalar(Math.max(0.05, 1.0 - u * 0.85));
        }

        for (const sp of splats) {
          const sc = 0.85 + Math.sin(t * 4.2 + sp.phase) * 0.12;
          sp.mesh.scale.setScalar(sc);
        }
      }
    };
  }

  activate(variantName) {
    if (!variantName || !this.sets[variantName]) {
      this.deactivate();
      return null;
    }
    this.activeVariant = variantName;
    this.elapsed = 0;
    this.root.visible = true;
    for (const [k, s] of Object.entries(this.sets)) {
      s.group.visible = k === variantName;
    }
    const set = this.sets[variantName];
    return {
      camPos: set.camPos.clone().add(BROLL_ORIGIN),
      camLook: set.camLook.clone().add(BROLL_ORIGIN),
      fov: set.fov || 50
    };
  }

  deactivate() {
    this.activeVariant = null;
    this.root.visible = false;
    for (const s of Object.values(this.sets)) s.group.visible = false;
  }

  update(dt) {
    if (!this.activeVariant || !this.root.visible) return;
    this.elapsed += dt;
    this.sets[this.activeVariant]?.update(dt, this.elapsed);
  }
}
