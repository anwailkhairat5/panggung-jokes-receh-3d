// Cinematic PBR Procedural Texture Suite + Custom GLSL Shaders (SSS Skin, Fresnel Rim, Volumetric God Rays)
// Implements: Normal Maps (Sobel tangent-space), Roughness Maps, AO Maps (with uv2), Displacement Maps,
// Alpha Masking (Mic Grille / Particles), Procedural Wood/Velvet/Brick/Brushed Metal, SSS & Fresnel Rim.

import * as THREE from "three";

let GLOBAL_MAX_ANISO = 16;

export function setTextureAnisotropy(maxAniso = 16) {
  GLOBAL_MAX_ANISO = Math.max(1, Math.min(16, Number(maxAniso) || 16));
}

// Apply crisp high-anisotropy trilinear mipmap filtering to ANY texture (eliminates distance shimmer & jagged text!)
export function applyHighQualityFiltering(tex, { isColor = false } = {}) {
  if (!tex) return tex;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = GLOBAL_MAX_ANISO;
  tex.needsUpdate = true;
  return tex;
}

// Copy UV -> UV2 automatically so Three.js aoMap renders authentic crevice ambient occlusion!
export function ensureAOuv2(geometry) {
  if (geometry?.attributes?.uv && !geometry.attributes.uv2) {
    geometry.setAttribute("uv2", new THREE.BufferAttribute(geometry.attributes.uv.array, 2));
  }
  return geometry;
}

// Convert a grayscale heightfield canvas into a crisp Sobel tangent-space Normal Map texture
function heightCanvasToNormalTexture(heightCanvas, strength = 2.6, repeatX = 1, repeatY = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext("2d");
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement("canvas");
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext("2d");
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x, y) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen; ny *= invLen; nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return applyHighQualityFiltering(tex, { isColor: false });
}

function wrapCanvasTex(canvas, { isColor = false, repeatX = 1, repeatY = 1 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return applyHighQualityFiltering(tex, { isColor });
}

// Pseudo-random deterministic noise helper
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// ============================================================================
// 1. EXPOSED COMEDY-CLUB BRICK WALL PBR (Diffuse + Normal + Roughness + AO + Displacement)
// ============================================================================
export function createBrickWallPBR(repeatX = 3.2, repeatY = 2.0) {
  const w = 512, h = 512;
  const colC = document.createElement("canvas"); colC.width = w; colC.height = h;
  const hgtC = document.createElement("canvas"); hgtC.width = w; hgtC.height = h;
  const rghC = document.createElement("canvas"); rghC.width = w; rghC.height = h;
  const aoC  = document.createElement("canvas"); aoC.width  = w; aoC.height  = h;

  const col = colC.getContext("2d");
  const hgt = hgtC.getContext("2d");
  const rgh = rghC.getContext("2d");
  const ao  = aoC.getContext("2d");

  // Mortar background
  col.fillStyle = "#3a2e2a"; col.fillRect(0, 0, w, h);
  hgt.fillStyle = "#242424"; hgt.fillRect(0, 0, w, h);
  rgh.fillStyle = "#e8e8e8"; rgh.fillRect(0, 0, w, h);
  ao.fillStyle  = "#5a5a5a"; ao.fillRect(0, 0, w, h);

  const rows = 8;
  const cols = 4;
  const brickH = h / rows;
  const brickW = w / cols;
  const mortar = 7;

  const palette = ["#8b3a2b", "#7c3024", "#9a4532", "#6e2920", "#843526", "#a14c38"];

  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * (brickW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * brickW + offset + mortar * 0.5;
      const by = row * brickH + mortar * 0.5;
      const bw = brickW - mortar;
      const bh = brickH - mortar;
      const rnd = hash2(c + 11, row + 3);
      const baseColor = palette[Math.floor(rnd * palette.length)];

      // Brick face color with slight warm vertical kiln gradient
      const grad = col.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, baseColor);
      grad.addColorStop(1, "#5c2119");
      col.fillStyle = grad;
      col.beginPath();
      col.roundRect(bx, by, bw, bh, 5);
      col.fill();

      // Subtle gritty surface speckles
      for (let s = 0; s < 24; s++) {
        const sx = bx + hash2(c * 13 + s, row * 7) * bw;
        const sy = by + hash2(c * 5, row * 19 + s) * bh;
        col.fillStyle = s % 2 === 0 ? "rgba(255,210,180,0.08)" : "rgba(20,8,5,0.16)";
        col.fillRect(sx, sy, 4 + (s % 5), 3);
      }

      // Heightfield (raised brick bevel)
      const hVal = Math.round(188 + rnd * 52);
      hgt.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
      hgt.beginPath();
      hgt.roundRect(bx + 2, by + 2, bw - 4, bh - 4, 4);
      hgt.fill();

      // Roughness variation (bricks slightly smoother than rough chalky mortar)
      const rVal = Math.round(158 + rnd * 46);
      rgh.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rgh.beginPath();
      rgh.roundRect(bx, by, bw, bh, 4);
      rgh.fill();

      // Ambient Occlusion (bright center, shadowed crevice near mortar)
      ao.fillStyle = "#f2f2f2";
      ao.beginPath();
      ao.roundRect(bx + 3, by + 3, bw - 6, bh - 6, 4);
      ao.fill();
    }
  }

  return {
    map: wrapCanvasTex(colC, { isColor: true, repeatX, repeatY }),
    normalMap: heightCanvasToNormalTexture(hgtC, 3.2, repeatX, repeatY),
    roughnessMap: wrapCanvasTex(rghC, { repeatX, repeatY }),
    aoMap: wrapCanvasTex(aoC, { repeatX, repeatY }),
    displacementMap: wrapCanvasTex(hgtC, { repeatX, repeatY })
  };
}

// ============================================================================
// 2. POLISHED STAGE HARDWOOD FLOOR PBR (Diffuse + Normal + Roughness + AO + Displacement)
// ============================================================================
export function createStageWoodPBR(repeatX = 3.5, repeatY = 2.6) {
  const w = 512, h = 512;
  const colC = document.createElement("canvas"); colC.width = w; colC.height = h;
  const hgtC = document.createElement("canvas"); hgtC.width = w; hgtC.height = h;
  const rghC = document.createElement("canvas"); rghC.width = w; rghC.height = h;
  const aoC  = document.createElement("canvas"); aoC.width  = w; aoC.height  = h;

  const col = colC.getContext("2d");
  const hgt = hgtC.getContext("2d");
  const rgh = rghC.getContext("2d");
  const ao  = aoC.getContext("2d");

  const planks = 8;
  const plankH = h / planks;

  for (let p = 0; p < planks; p++) {
    const py = p * plankH;
    const tone = hash2(p * 3.1, 7.2);
    const r = Math.round(92 + tone * 34);
    const g = Math.round(52 + tone * 22);
    const b = Math.round(28 + tone * 14);

    col.fillStyle = `rgb(${r},${g},${b})`;
    col.fillRect(0, py, w, plankH);

    // Polished varnish roughness: glossy centers (~0.18-0.28) with subtle satin grain streak variation
    const baseRgh = Math.round(48 + tone * 34);
    rgh.fillStyle = `rgb(${baseRgh},${baseRgh},${baseRgh})`;
    rgh.fillRect(0, py, w, plankH);

    hgt.fillStyle = "#d8d8d8";
    hgt.fillRect(0, py, w, plankH);

    ao.fillStyle = "#f4f4f4";
    ao.fillRect(0, py, w, plankH);

    // Wood fiber grain lines
    for (let y = 2; y < plankH - 2; y += 3) {
      const wave = Math.sin((p * 17 + y) * 0.25) * 0.5 + 0.5;
      col.fillStyle = wave > 0.5 ? "rgba(32, 14, 5, 0.20)" : "rgba(210, 152, 92, 0.10)";
      col.fillRect(0, py + y, w, 1.6);
      const hv = Math.round(198 + wave * 34);
      hgt.fillStyle = `rgb(${hv},${hv},${hv})`;
      hgt.fillRect(0, py + y, w, 1.5);
    }

    // Horizontal plank bevel seam (dark crevice for AO + Displacement + High Roughness)
    col.fillStyle = "#1c0e06";
    col.fillRect(0, py, w, 3);
    hgt.fillStyle = "#202020";
    hgt.fillRect(0, py, w, 3);
    rgh.fillStyle = "#d8d8d8";
    rgh.fillRect(0, py, w, 4);
    ao.fillStyle = "#4c4c4c";
    ao.fillRect(0, py, w, 4);

    // Vertical end-joint seam staggered per plank
    const vx = Math.floor(((p * 173 + 95) % (w - 40)) + 20);
    col.fillStyle = "#1c0e06"; col.fillRect(vx, py, 3, plankH);
    hgt.fillStyle = "#262626"; hgt.fillRect(vx, py, 3, plankH);
    ao.fillStyle  = "#585858"; ao.fillRect(vx, py, 3, plankH);
  }

  return {
    map: wrapCanvasTex(colC, { isColor: true, repeatX, repeatY }),
    normalMap: heightCanvasToNormalTexture(hgtC, 2.0, repeatX, repeatY),
    roughnessMap: wrapCanvasTex(rghC, { repeatX, repeatY }),
    aoMap: wrapCanvasTex(aoC, { repeatX, repeatY }),
    displacementMap: wrapCanvasTex(hgtC, { repeatX, repeatY })
  };
}

// ============================================================================
// 3. DEEP CRIMSON VELVET CURTAIN PBR (Diffuse + Normal + Roughness + AO)
// ============================================================================
export function createVelvetCurtainPBR(repeatX = 2.0, repeatY = 2.0) {
  const w = 256, h = 256;
  const colC = document.createElement("canvas"); colC.width = w; colC.height = h;
  const hgtC = document.createElement("canvas"); hgtC.width = w; hgtC.height = h;
  const rghC = document.createElement("canvas"); rghC.width = w; rghC.height = h;
  const aoC  = document.createElement("canvas"); aoC.width  = w; aoC.height  = h;

  const col = colC.getContext("2d");
  const hgt = hgtC.getContext("2d");
  const rgh = rghC.getContext("2d");
  const ao  = aoC.getContext("2d");

  for (let x = 0; x < w; x++) {
    const pleat = Math.sin((x / w) * Math.PI * 10) * 0.5 + 0.5;
    const r = Math.round(78 + pleat * 82);
    const g = Math.round(10 + pleat * 16);
    const b = Math.round(20 + pleat * 24);
    col.fillStyle = `rgb(${r},${g},${b})`;
    col.fillRect(x, 0, 1, h);

    const hv = Math.round(70 + pleat * 175);
    hgt.fillStyle = `rgb(${hv},${hv},${hv})`;
    hgt.fillRect(x, 0, 1, h);

    // Velvet crest catches soft sheen (lower roughness), troughs are deep matte
    const rv = Math.round(230 - pleat * 60);
    rgh.fillStyle = `rgb(${rv},${rv},${rv})`;
    rgh.fillRect(x, 0, 1, h);

    const av = Math.round(115 + pleat * 140);
    ao.fillStyle = `rgb(${av},${av},${av})`;
    ao.fillRect(x, 0, 1, h);
  }

  // Fine plush velvet micro-fibers
  for (let i = 0; i < 1800; i++) {
    const fx = hash2(i, 1.3) * w;
    const fy = hash2(2.7, i) * h;
    col.fillStyle = i % 2 === 0 ? "rgba(255,140,160,0.06)" : "rgba(20,0,6,0.10)";
    col.fillRect(fx, fy, 1.5, 4);
  }

  return {
    map: wrapCanvasTex(colC, { isColor: true, repeatX, repeatY }),
    normalMap: heightCanvasToNormalTexture(hgtC, 2.2, repeatX, repeatY),
    roughnessMap: wrapCanvasTex(rghC, { repeatX, repeatY }),
    aoMap: wrapCanvasTex(aoC, { repeatX, repeatY })
  };
}

// ============================================================================
// 4. BRUSHED METAL PBR (Hero Microphone Body, Stand, Truss)
// ============================================================================
export function createBrushedMetalPBR() {
  const w = 256, h = 256;
  const colC = document.createElement("canvas"); colC.width = w; colC.height = h;
  const hgtC = document.createElement("canvas"); hgtC.width = w; hgtC.height = h;
  const rghC = document.createElement("canvas"); rghC.width = w; rghC.height = h;

  const col = colC.getContext("2d");
  const hgt = hgtC.getContext("2d");
  const rgh = rghC.getContext("2d");

  col.fillStyle = "#c8cfd8"; col.fillRect(0, 0, w, h);
  hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
  rgh.fillStyle = "#525252"; rgh.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y++) {
    const s = hash2(y * 1.9, 4.1);
    const v = Math.round(178 + s * 52);
    col.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    col.fillRect(0, y, w, 1);

    const hv = Math.round(105 + s * 65);
    hgt.fillStyle = `rgb(${hv},${hv},${hv})`;
    hgt.fillRect(0, y, w, 1);

    const rv = Math.round(52 + s * 54);
    rgh.fillStyle = `rgb(${rv},${rv},${rv})`;
    rgh.fillRect(0, y, w, 1);
  }

  return {
    map: wrapCanvasTex(colC, { isColor: true, repeatX: 2, repeatY: 2 }),
    normalMap: heightCanvasToNormalTexture(hgtC, 1.3, 2, 2),
    roughnessMap: wrapCanvasTex(rghC, { repeatX: 2, repeatY: 2 })
  };
}

// ============================================================================
// 5. ALPHA-MASKED METALLIC MICROPHONE GRILLE (True Cutout Wire Mesh!)
// ============================================================================
export function createMicGrilleAlphaPBR() {
  const w = 256, h = 256;
  const colC = document.createElement("canvas"); colC.width = w; colC.height = h;
  const alpC = document.createElement("canvas"); alpC.width = w; alpC.height = h;
  const hgtC = document.createElement("canvas"); hgtC.width = w; hgtC.height = h;

  const col = colC.getContext("2d");
  const alp = alpC.getContext("2d");
  const hgt = hgtC.getContext("2d");

  // Transparent background holes
  col.fillStyle = "#22262e"; col.fillRect(0, 0, w, h);
  alp.fillStyle = "#000000"; alp.fillRect(0, 0, w, h);
  hgt.fillStyle = "#000000"; hgt.fillRect(0, 0, w, h);

  // Woven diagonal metallic wire mesh
  const step = 16;
  col.strokeStyle = "#dfe6ef";
  col.lineWidth = 4.4;
  alp.strokeStyle = "#ffffff";
  alp.lineWidth = 5.0;
  hgt.strokeStyle = "#ffffff";
  hgt.lineWidth = 4.6;

  for (let i = -w; i < w * 2; i += step) {
    for (const ctx of [col, alp, hgt]) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i + h, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }
  }

  return {
    map: wrapCanvasTex(colC, { isColor: true, repeatX: 4, repeatY: 3 }),
    alphaMap: wrapCanvasTex(alpC, { repeatX: 4, repeatY: 3 }),
    normalMap: heightCanvasToNormalTexture(hgtC, 2.5, 4, 3)
  };
}

// ============================================================================
// 6. SUBTLE SKIN PORE & FABRIC WEAVE MICRO-MAPS
// ============================================================================
export function createSkinMicroMaps() {
  const w = 128, h = 128;
  const hgtC = document.createElement("canvas"); hgtC.width = w; hgtC.height = h;
  const hgt = hgtC.getContext("2d");
  hgt.fillStyle = "#808080";
  hgt.fillRect(0, 0, w, h);
  for (let i = 0; i < 600; i++) {
    const x = hash2(i, 9.1) * w;
    const y = hash2(3.7, i) * h;
    const v = Math.round(112 + hash2(i, i) * 32);
    hgt.fillStyle = `rgb(${v},${v},${v})`;
    hgt.fillRect(x, y, 2, 2);
  }
  return {
    normalMap: heightCanvasToNormalTexture(hgtC, 0.55, 3, 3)
  };
}

export function createFabricWeaveMaps() {
  const w = 128, h = 128;
  const hgtC = document.createElement("canvas"); hgtC.width = w; hgtC.height = h;
  const rghC = document.createElement("canvas"); rghC.width = w; rghC.height = h;
  const hgt = hgtC.getContext("2d");
  const rgh = rghC.getContext("2d");

  hgt.fillStyle = "#787878"; hgt.fillRect(0, 0, w, h);
  rgh.fillStyle = "#b0b0b0"; rgh.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      const diag = ((x + y) / 4) % 2 === 0;
      hgt.fillStyle = diag ? "#9c9c9c" : "#626262";
      hgt.fillRect(x, y, 3, 2);
      rgh.fillStyle = diag ? "#9e9e9e" : "#c6c6c6";
      rgh.fillRect(x, y, 3, 3);
    }
  }
  return {
    normalMap: heightCanvasToNormalTexture(hgtC, 0.9, 6, 6),
    roughnessMap: wrapCanvasTex(rghC, { repeatX: 6, repeatY: 6 })
  };
}

let cachedSkinMicro = null;
let cachedFabricMicro = null;

// ============================================================================
// 7. SUBSURFACE SCATTERING (SSS) + FRESNEL RIM SKIN SHADER
// Gives stylized characters warm living translucency under spotlights + crisp rim separation
// ============================================================================
export function createSSSSkinMaterial(colorHex = "#ffd7b8", {
  sssColor = "#e85d3f",
  sssStrength = 0.16,
  rimColor = "#ffcf7d",
  rimPower = 3.2,
  rimStrength = 0.22
} = {}) {
  if (!cachedSkinMicro) cachedSkinMicro = createSkinMicroMaps();

  const mat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.72,          // Soft velvety matte skin (ZERO plastic mannequin glare!)
    metalness: 0.0,
    sheen: 0.28,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color("#ffe4d0"),
    normalMap: cachedSkinMicro.normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18)
  });

  const sssCol = new THREE.Color(sssColor);
  const rimCol = new THREE.Color(rimColor);

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = { value: sssCol };
    shader.uniforms.uSssStrength = { value: sssStrength };
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimPower = { value: rimPower };
    shader.uniforms.uRimStrength = { value: rimStrength };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uSssColor;
        uniform float uSssStrength;
        uniform vec3 uRimColor;
        uniform float uRimPower;
        uniform float uRimStrength;`
      )
      .replace(
        "#include <dithering_fragment>",
        `
        // Subsurface Scattering (SSS) wrap illumination + warm translucent terminator glow
        vec3 nView = normalize(vNormal);
        vec3 vDir = normalize(vViewPosition);
        float ndotv = clamp(dot(nView, vDir), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uRimPower);

        // Approximate overhead/back spotlight wrap scatter for lifelike skin warmth
        vec3 keyDirView = normalize(vec3(0.25, 0.78, 0.56));
        float wrap = clamp((dot(nView, keyDirView) + 0.55) / 1.55, 0.0, 1.0);
        float terminator = smoothstep(0.05, 0.55, wrap) * (1.0 - smoothstep(0.55, 1.0, wrap));
        vec3 sssTerm = uSssColor * (terminator * 0.85 + pow(1.0 - ndotv, 2.0) * 0.42) * uSssStrength;

        // Stage Fresnel Rim Light separating character cleanly from dark club backdrop
        vec3 rimTerm = uRimColor * fresnel * uRimStrength;

        gl_FragColor.rgb += sssTerm + rimTerm;
        #include <dithering_fragment>`
      );
  };
  mat.customProgramCacheKey = () => `sss-skin-${sssColor}-${rimColor}`;
  return mat;
}

// ============================================================================
// 8. FRESNEL RIM ENHANCER FOR CLOTHING & HAIR MATERIALS
// ============================================================================
export function createFresnelFabricMaterial(colorHex, {
  roughness = 0.64,
  metalness = 0.03,
  rimColor = "#ffd79a",
  rimPower = 3.2,
  rimStrength = 0.22,
  useWeave = true
} = {}) {
  if (useWeave && !cachedFabricMicro) cachedFabricMicro = createFabricWeaveMaps();

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness,
    metalness,
    normalMap: useWeave ? cachedFabricMicro.normalMap : null,
    normalScale: useWeave ? new THREE.Vector2(0.32, 0.32) : new THREE.Vector2(1, 1),
    roughnessMap: useWeave ? cachedFabricMicro.roughnessMap : null
  });

  const rimCol = new THREE.Color(rimColor);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimPower = { value: rimPower };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimPower;
        uniform float uRimStrength;`
      )
      .replace(
        "#include <dithering_fragment>",
        `
        vec3 nV = normalize(vNormal);
        vec3 vD = normalize(vViewPosition);
        float fr = pow(1.0 - clamp(dot(nV, vD), 0.0, 1.0), uRimPower);
        gl_FragColor.rgb += uRimColor * fr * uRimStrength;
        #include <dithering_fragment>`
      );
  };
  mat.customProgramCacheKey = () => `fresnel-fabric-${rimColor}-${rimStrength}`;
  return mat;
}

// ============================================================================
// 9. VOLUMETRIC LIGHT CONE (GOD RAYS) CUSTOM GLSL SHADER
// Soft view-angle Fresnel edge falloff + animated dust wisps + additive blend
// ============================================================================
export function createVolumetricBeamMaterial(colorHex = "#ffdfa8", opacity = 0.17) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        // Soft silhouette edge fade so cone never looks like hard plastic geometry!
        vec3 vDir = normalize(vViewPos);
        float edge = abs(dot(normalize(vNormalView), vDir));
        float softEdge = pow(clamp(edge, 0.0, 1.0), 1.85);

        // Stronger near fixture top (vUv.y = 1), smoothly fades into stage air near floor (vUv.y = 0)
        float verticalFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.84, vUv.y) * (0.45 + 0.55 * vUv.y);

        // Subtle animated atmospheric dust streaks drifting in spotlight
        float wisps = 0.78 + 0.22 * vnoise(vec2(vUv.x * 8.0 + uTime * 0.12, vUv.y * 5.0 - uTime * 0.18));

        float alpha = softEdge * verticalFade * wisps * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });
}

// ============================================================================
// 10. STITCHED LEATHER DESK MAT & PRINTED SCORE SHEET PBR TEXTURES (Judge Desk Detail!)
// ============================================================================
export function createLeatherDeskMatPBR() {
  const w = 256, h = 256;
  const colC = document.createElement("canvas"); colC.width = w; colC.height = h;
  const hgtC = document.createElement("canvas"); hgtC.width = w; hgtC.height = h;
  const rghC = document.createElement("canvas"); rghC.width = w; rghC.height = h;

  const col = colC.getContext("2d");
  const hgt = hgtC.getContext("2d");
  const rgh = rghC.getContext("2d");

  col.fillStyle = "#181224"; col.fillRect(0, 0, w, h);
  hgt.fillStyle = "#808080"; hgt.fillRect(0, 0, w, h);
  rgh.fillStyle = "#989898"; rgh.fillRect(0, 0, w, h);

  // Fine pebbled leather micro-grain
  for (let i = 0; i < 2400; i++) {
    const x = hash2(i, 3.3) * w;
    const y = hash2(7.7, i) * h;
    const tone = hash2(i * 1.7, i * 0.9);
    col.fillStyle = tone > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.12)";
    col.fillRect(x, y, 2.5, 2.5);
    const hv = Math.round(108 + tone * 48);
    hgt.fillStyle = `rgb(${hv},${hv},${hv})`;
    hgt.fillRect(x, y, 2.5, 2.5);
    const rv = Math.round(125 + tone * 45);
    rgh.fillStyle = `rgb(${rv},${rv},${rv})`;
    rgh.fillRect(x, y, 2.5, 2.5);
  }

  // Gold stitched perimeter border
  col.strokeStyle = "#d4af37";
  col.lineWidth = 3;
  col.setLineDash([8, 6]);
  col.strokeRect(12, 12, w - 24, h - 24);
  col.setLineDash([]);

  return {
    map: wrapCanvasTex(colC, { isColor: true, repeatX: 1, repeatY: 1 }),
    normalMap: heightCanvasToNormalTexture(hgtC, 1.4, 1, 1),
    roughnessMap: wrapCanvasTex(rghC, { repeatX: 1, repeatY: 1 })
  };
}

export function createScoreSheetTexture(judgeName = "JURI") {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 320;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#f8f5ec";
  ctx.fillRect(0, 0, 256, 320);

  // Header band
  ctx.fillStyle = "#1e1b4b";
  ctx.fillRect(14, 16, 228, 36);
  ctx.fillStyle = "#fde047";
  ctx.font = "900 15px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("CATATAN JOKES RECEH", 128, 39);

  ctx.fillStyle = "#475569";
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`Juri: ${judgeName}`, 18, 72);

  // Ruled note lines + red checkmarks & scores
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  for (let y = 96; y < 292; y += 26) {
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(238, y);
    ctx.stroke();
  }

  // Subtle handwritten-look strokes
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (let r = 0; r < 6; r++) {
    const y = 89 + r * 26;
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.quadraticCurveTo(68, y - 5, 118 + (r % 3) * 24, y - 1);
    ctx.stroke();

    // Little score mark on right
    ctx.fillStyle = r % 2 === 0 ? "#16a34a" : "#dc2626";
    ctx.font = "800 14px system-ui, sans-serif";
    ctx.fillText(r % 2 === 0 ? "✓ 9" : "✗ 4", 198, y + 2);
  }

  const tex = new THREE.CanvasTexture(c);
  return applyHighQualityFiltering(tex, { isColor: true });
}

// Soft alpha-masked particle sprite texture (for spotlight dust, confetti, steam, sparkles)
export function createSoftParticleAlphaTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.42, "rgba(255,255,255,0.65)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
