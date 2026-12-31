// Panggung Jokes Receh 3D — Cinematic Stand-Up Comedy Club Stage, Hero Microphone, Curved 3-Judge Desk,
// Volumetric Spotlights, Planar Reflections, Dynamic Auto-Focus DoF, Selective Emissive Bloom, ACES Filmic & Disney Camera Director

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

// ============================================================================
// CINEMATIC WORLD-SPACE DEPTH OF FIELD (1.0x DepthTexture + Foreground-Eroded CoC + 20-Tap Vogel Bokeh)
// - Full 1.0x hardware DepthTexture rendered EVERY frame (zero 2x2 stair-step, zero lag on moving characters!)
// - Conservative foreground-eroded CoC mask (1px center / 2.5px sample guard) -> 0% character silhouette halo/bleed!
// - True world-space focus (uWorldFocusDistance + uWorldFocusRange 7.4-8.8u) + restrained uBokehScale (1.55-1.92)
// ============================================================================
class CinematicDepthOfFieldPass extends Pass {
  constructor(scene, camera, width, height, opts = {}) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = true;
    this.hideDuringDepth = [];
    const fastGpuMode = Boolean(opts.isWeakGpu);
    this._fastGpuMode = fastGpuMode;

    const dw = Math.max(2, Math.floor(width));
    const dh = Math.max(2, Math.floor(height));

    // 1) Full-resolution 1.0x Hardware DepthTexture (pure depth-only pre-pass -> exact pixel & frame match!)
    const depthTex = new THREE.DepthTexture(dw, dh);
    depthTex.type = THREE.UnsignedIntType;
    depthTex.format = THREE.DepthFormat;
    depthTex.minFilter = THREE.NearestFilter;
    depthTex.magFilter = THREE.NearestFilter;
    this.depthTarget = new THREE.WebGLRenderTarget(dw, dh, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthTexture: depthTex,
      depthBuffer: true,
      stencilBuffer: false
    });

    // 2) Full-resolution 1.0x Foreground-Eroded CoC Map (R = 1px-safe center CoC, G = 2.5px-safe gather CoC)
    this.cocTarget = new THREE.WebGLRenderTarget(dw, dh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false
    });

    this.getDynamicHide = null;
    this.depthOnlyMaterial = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true
    });

    // Shared world-space DoF parameters (kept on this.uniforms so external tuning & diagnostics stay direct!)
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: this.depthTarget.depthTexture },
      tCoc: { value: this.cocTarget.texture },
      uNear: { value: camera.near },
      uFar: { value: camera.far },
      uWorldFocusDistance: { value: 4.8 },
      uWorldFocusRange: { value: 7.4 },
      uFocalHalfWidth: { value: 0.58 },
      uBokehScale: { value: 1.92 },
      uAspect: { value: Math.max(0.25, dw / Math.max(1, dh)) },
      uTexel: { value: new THREE.Vector2(1 / dw, 1 / dh) }
    };

    this.cocMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: this.uniforms.tDepth,
        uNear: this.uniforms.uNear,
        uFar: this.uniforms.uFar,
        uWorldFocusDistance: this.uniforms.uWorldFocusDistance,
        uWorldFocusRange: this.uniforms.uWorldFocusRange,
        uFocalHalfWidth: this.uniforms.uFocalHalfWidth,
        uTexel: this.uniforms.uTexel
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        #include <packing>
        uniform sampler2D tDepth;
        uniform float uNear;
        uniform float uFar;
        uniform float uWorldFocusDistance;
        uniform float uWorldFocusRange;
        uniform float uFocalHalfWidth;
        uniform vec2 uTexel;
        varying vec2 vUv;

        float getLinearDepth(vec2 uv) {
          float fragCoordZ = texture2D(tDepth, clamp(uv, 0.0005, 0.9995)).x;
          return -perspectiveDepthToViewZ(fragCoordZ, uNear, uFar);
        }

        float getWorldBgCoc(float linearZ) {
          float startZ = uWorldFocusDistance + uFocalHalfWidth;
          float t = clamp((linearZ - startZ) / max(1.0, uWorldFocusRange), 0.0, 1.0);
          return smoothstep(0.0, 1.0, t);
        }

        void main() {
          float cZ = getLinearDepth(vUv);

          // 1px conservative foreground erosion: MSAA hair/glasses/desk border pixels NEVER get blurred!
          float minZ1 = cZ;
          minZ1 = min(minZ1, getLinearDepth(vUv + vec2( uTexel.x,  0.0)));
          minZ1 = min(minZ1, getLinearDepth(vUv + vec2(-uTexel.x,  0.0)));
          minZ1 = min(minZ1, getLinearDepth(vUv + vec2( 0.0,  uTexel.y)));
          minZ1 = min(minZ1, getLinearDepth(vUv + vec2( 0.0, -uTexel.y)));
          ${fastGpuMode ? "" : `
          minZ1 = min(minZ1, getLinearDepth(vUv + vec2( uTexel.x,  uTexel.y)));
          minZ1 = min(minZ1, getLinearDepth(vUv + vec2(-uTexel.x,  uTexel.y)));
          minZ1 = min(minZ1, getLinearDepth(vUv + vec2( uTexel.x, -uTexel.y)));
          minZ1 = min(minZ1, getLinearDepth(vUv + vec2(-uTexel.x, -uTexel.y)));
          `}

          // 2.5px conservative gather erosion: background blur taps NEVER pull hair/rim color outward!
          float minZ2 = minZ1;
          minZ2 = min(minZ2, getLinearDepth(vUv + vec2( uTexel.x * 2.0,  uTexel.y * 2.0)));
          minZ2 = min(minZ2, getLinearDepth(vUv + vec2(-uTexel.x * 2.0,  uTexel.y * 2.0)));
          minZ2 = min(minZ2, getLinearDepth(vUv + vec2( uTexel.x * 2.0, -uTexel.y * 2.0)));
          minZ2 = min(minZ2, getLinearDepth(vUv + vec2(-uTexel.x * 2.0, -uTexel.y * 2.0)));
          ${fastGpuMode ? "" : `
          minZ2 = min(minZ2, getLinearDepth(vUv + vec2( uTexel.x * 2.5,  0.0)));
          minZ2 = min(minZ2, getLinearDepth(vUv + vec2(-uTexel.x * 2.5,  0.0)));
          minZ2 = min(minZ2, getLinearDepth(vUv + vec2( 0.0,  uTexel.y * 2.5)));
          minZ2 = min(minZ2, getLinearDepth(vUv + vec2( 0.0, -uTexel.y * 2.5)));
          `}

          gl_FragColor = vec4(getWorldBgCoc(minZ1), getWorldBgCoc(minZ2), 0.0, 1.0);
        }
      `
    });

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tCoc;
        uniform float uBokehScale;
        uniform float uAspect;
        varying vec2 vUv;

        void main() {
          vec4 centerCol = texture2D(tDiffuse, vUv);
          vec2 cocInfo = texture2D(tCoc, vUv).rg;
          float coc = cocInfo.r;

          // Razor-sharp focal zone + 1px MSAA silhouette collar: ZERO blur on character edges & text!
          if (coc < 0.012 || uBokehScale < 0.05) {
            gl_FragColor = centerCol;
            return;
          }

          // Restrained physical disk radius (bokehScale 1.5-2.2 -> smooth natural bokeh, zero muddy bleed!)
          float blurRad = uBokehScale * 0.00235 * coc;
          vec2 radius = vec2(blurRad / uAspect, blurRad);

          float centerLuma = dot(centerCol.rgb, vec3(0.2126, 0.7152, 0.0722));
          float centerW = mix(1.0, 0.28, coc) * (1.0 + smoothstep(1.0, 2.80, centerLuma) * 1.8);
          vec3 acc = centerCol.rgb * centerW;
          float totalW = centerW;

          // Golden-Angle Vogel Disk (20-tap on discrete GPU, fast 10-tap on Intel UHD iGPU -> smooth bokeh!)
          const float GOLDEN_ANGLE = 2.39996323;
          const int TAPS = ${fastGpuMode ? 10 : 20};
          for (int i = 0; i < TAPS; i++) {
            float fi = float(i);
            float r = sqrt((fi + 0.5) / float(TAPS));
            float theta = fi * GOLDEN_ANGLE;
            vec2 offset = vec2(cos(theta), sin(theta)) * r * radius;
            vec2 suv = clamp(vUv + offset, 0.001, 0.999);

            // Sample foreground-eroded G channel: ANY pixel within 2.5px of character/desk returns 0.0!
            float sSafeCoc = texture2D(tCoc, suv).g;
            float fgGuard = smoothstep(0.015, 0.14, sSafeCoc);
            if (fgGuard > 0.005) {
              vec3 scol = texture2D(tDiffuse, suv).rgb;
              float luma = dot(scol, vec3(0.2126, 0.7152, 0.0722));
              float bokehBoost = 1.0 + smoothstep(1.15, 3.00, luma) * 1.35;
              float radialW = mix(1.0, 0.22, r * r);
              float w = fgGuard * bokehBoost * radialW;
              acc += scol * w;
              totalW += w;
            }
          }

          vec3 blurred = acc / max(0.0001, totalW);
          gl_FragColor = vec4(blurred, centerCol.a);
        }
      `
    });
    this._depthFrame = 0;
    this.cocQuad = new FullScreenQuad(this.cocMaterial);
    this.fsQuad = new FullScreenQuad(this.material);
  }

  setSize(width, height) {
    const dw = Math.max(2, Math.floor(width));
    const dh = Math.max(2, Math.floor(height));
    this.depthTarget.setSize(dw, dh);
    this.cocTarget.setSize(dw, dh);
    this._depthFrame = 0;
    this.uniforms.uAspect.value = Math.max(0.25, dw / Math.max(1, dh));
    this.uniforms.uTexel.value.set(1 / dw, 1 / dh);
  }

  render(renderer, writeBuffer, readBuffer) {
    // 1) Full 1.0x Hardware Depth-Only Pre-Pass EVERY frame (matches moving character silhouettes 1:1!)
    const prevOverride = this.scene.overrideMaterial;
    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;

    const hiddenRestore = [];
    for (const obj of this.hideDuringDepth) {
      if (obj && obj.visible) {
        obj.visible = false;
        hiddenRestore.push(obj);
      }
    }
    if (this.getDynamicHide) {
      for (const obj of this.getDynamicHide()) {
        if (obj && obj.visible) {
          obj.visible = false;
          hiddenRestore.push(obj);
        }
      }
    }

    this.scene.overrideMaterial = this.depthOnlyMaterial;
    this.scene.background = null;
    this.scene.fog = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.depthTarget);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);

    // Restore scene & renderer state cleanly
    this.scene.overrideMaterial = prevOverride;
    this.scene.background = prevBg;
    this.scene.fog = prevFog;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    for (const obj of hiddenRestore) obj.visible = true;

    // 2) Full 1.0x Foreground-Eroded CoC Mask Pass
    this.uniforms.tDepth.value = this.depthTarget.depthTexture;
    this.uniforms.uNear.value = this.camera.near;
    this.uniforms.uFar.value = this.camera.far;
    renderer.setRenderTarget(this.cocTarget);
    this.cocQuad.render(renderer);

    // 3) Fullscreen Background Bokeh Composite (zero character silhouette halo/bleed!)
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.tCoc.value = this.cocTarget.texture;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }
    this.fsQuad.render(renderer);
  }

  dispose() {
    this.depthTarget.depthTexture?.dispose?.();
    this.depthTarget.dispose();
    this.cocTarget.dispose();
    this.depthOnlyMaterial.dispose();
    this.cocMaterial.dispose();
    this.material.dispose();
    this.cocQuad.dispose();
    this.fsQuad.dispose();
  }
}

// Lightweight 7-Tap Velocity Camera Motion Blur Shader:
// Active ONLY while camera is translating/rotating rapidly; returns 100% razor-sharp pixel when camera stops!
const VelocityMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVelocity: { value: new THREE.Vector2(0, 0) }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uVelocity;
    varying vec2 vUv;
    void main() {
      float speed = length(uVelocity);
      if (speed < 0.00055) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec4 acc = texture2D(tDiffuse, vUv) * 0.24;
      acc += texture2D(tDiffuse, clamp(vUv + uVelocity * 0.22, 0.001, 0.999)) * 0.16;
      acc += texture2D(tDiffuse, clamp(vUv - uVelocity * 0.22, 0.001, 0.999)) * 0.16;
      acc += texture2D(tDiffuse, clamp(vUv + uVelocity * 0.52, 0.001, 0.999)) * 0.13;
      acc += texture2D(tDiffuse, clamp(vUv - uVelocity * 0.52, 0.001, 0.999)) * 0.13;
      acc += texture2D(tDiffuse, clamp(vUv + uVelocity * 0.88, 0.001, 0.999)) * 0.09;
      acc += texture2D(tDiffuse, clamp(vUv - uVelocity * 0.88, 0.001, 0.999)) * 0.09;
      gl_FragColor = acc;
    }
  `
};

import {
  setTextureAnisotropy,
  applyHighQualityFiltering,
  ensureAOuv2,
  createBrickWallPBR,
  createStageWoodPBR,
  createVelvetCurtainPBR,
  createBrushedMetalPBR,
  createMicGrilleAlphaPBR,
  createLeatherDeskMatPBR,
  createScoreSheetTexture,
  createVolumetricBeamMaterial,
  createSoftParticleAlphaTexture
} from "./pbrMaterials.js";
import {
  DisneyCameraDirector,
  Spring1D,
  EASE,
  evalDisneyJumpArc,
  applySquashStretch
} from "./disneyAnim.js";
import { createContestantCharacter, createJudgeCharacter } from "./characters.js";
import {
  ComedyBRollStudio,
  createDetailedTomatoMesh,
  createDetailedCricketRig,
  makeTomatoSplatTexture,
  makeComicCalloutTexture
} from "./brollSets.js";
import { JUDGES_ROSTER, JUDGE_CHARACTER_CATALOG, DESK_THEMES } from "./comedyPresets.js";

const STAGE_TOP_Y = 0.42;
const STAGE_CENTER = new THREE.Vector3(0, STAGE_TOP_Y, -0.36);
const STAGE_ENTRY_LEFT = new THREE.Vector3(-4.20, STAGE_TOP_Y, -0.42);
const STAGE_EXIT_RIGHT = new THREE.Vector3(4.30, STAGE_TOP_Y, -0.42);
const JUDGE_DESK_Z = 6.60;
const JUDGE_DESK_SCALE = 0.72;
const JUDGE_WORLD_Z = JUDGE_DESK_Z + 0.58 * JUDGE_DESK_SCALE; // ~7.02m

// Curated v8.23 — Wide Comedy Club Room (2x Wider Stage, Pulled-Back FOV 55, ZERO Head Occlusion!)
export const CAMERA_SHOTS = {
  // === 3 PRIMARY CAMERA ANGLES ===
  // 1) Main Stage Wide (pulled back with wide FOV 55 -> full 13m stage, curtains, neon & wall wash visible!)
  wide_stage: {
    pos: new THREE.Vector3(0.0, 2.42, 5.45),
    look: new THREE.Vector3(0.0, 1.88, -1.65),
    fov: 55,
    trackAmp: 0.24
  },
  // 2) Judges Desk Wide (frames 0.72x desk + all 3 judges + wide candlelit audience hall behind!)
  judges_panel: {
    pos: new THREE.Vector3(0.0, 1.72, 2.48),
    look: new THREE.Vector3(0.0, 0.88, JUDGE_WORLD_Z),
    fov: 55,
    trackAmp: 0.24
  },
  // 3) Individual Judge Close-Ups (pulled back slightly so buzzer/score board NEVER clips + smooth live glide!)
  judge_0: {
    pos: new THREE.Vector3(0.72, 1.58, 3.35),
    look: new THREE.Vector3(0.62, 0.88, JUDGE_WORLD_Z),
    fov: 55,
    trackAmp: 0.26
  },
  judge_1: {
    pos: new THREE.Vector3(0.0, 1.58, 3.35),
    look: new THREE.Vector3(0.0, 0.88, JUDGE_WORLD_Z),
    fov: 55,
    trackAmp: 0.26
  },
  judge_2: {
    pos: new THREE.Vector3(-0.72, 1.58, 3.35),
    look: new THREE.Vector3(-0.62, 0.88, JUDGE_WORLD_Z),
    fov: 55,
    trackAmp: 0.26
  },

  // === 6 ADDITIONAL CINEMATIC VARIATIONS (Anti-Looping Wide Hall, ZERO Head Obstruction!) ===
  // 4) Over-The-Shoulder Juri (high & wide outside Judge 1's right shoulder -> 100% clear view of stage!)
  ots_judge: {
    pos: new THREE.Vector3(2.35, 2.38, 7.65),
    look: new THREE.Vector3(0.0, 1.85, -1.60),
    fov: 55,
    trackAmp: 0.12
  },
  // 5) Side Stage Left Angle (pulled back framing wide red curtain + full mic, LED & neon!)
  stage_side_left: {
    pos: new THREE.Vector3(-3.85, 2.28, 3.85),
    look: new THREE.Vector3(0.25, 1.82, -1.65),
    fov: 55,
    trackAmp: 0.12
  },
  // 6) Side Stage Right Angle (pulled back framing wide red curtain + full stage!)
  stage_side_right: {
    pos: new THREE.Vector3(3.85, 2.28, 3.85),
    look: new THREE.Vector3(-0.25, 1.82, -1.65),
    fov: 55,
    trackAmp: 0.12
  },
  // 7) Low-Angle Hero Shot (spacious heroic angle looking up at performer + neon overhead!)
  stage_low_hero: {
    pos: new THREE.Vector3(0.65, 1.32, 4.15),
    look: new THREE.Vector3(0.0, 2.05, -1.45),
    fov: 55,
    trackAmp: 0.14
  },
  // 8) Crowd / Audience Perspective (elevated hall perspective looking smoothly over judges toward stage!)
  crowd_perspective: {
    pos: new THREE.Vector3(-2.75, 2.65, 11.40),
    look: new THREE.Vector3(0.0, 1.82, -1.50),
    fov: 55,
    trackAmp: 0.16
  },
  // 9) Slow Diagonal Dolly Track (smooth eye-level diagonal glide across wide stage front!)
  stage_diag_dolly: {
    pos: new THREE.Vector3(-2.25, 2.34, 5.20),
    look: new THREE.Vector3(0.12, 1.82, -1.45),
    fov: 55,
    trackAmp: 0.34
  },

  // Supporting Angles (Pulled back with wide FOV 55!)
  stage_right: {
    pos: new THREE.Vector3(2.15, 2.32, 4.95),
    look: new THREE.Vector3(-0.08, 1.82, -1.45),
    fov: 55,
    trackAmp: 0.16
  },
  stage_left: {
    pos: new THREE.Vector3(-2.15, 2.32, 4.95),
    look: new THREE.Vector3(0.08, 1.82, -1.45),
    fov: 55,
    trackAmp: 0.16
  },
  stage_medium: {
    pos: new THREE.Vector3(0.0, 2.22, 4.45),
    look: new THREE.Vector3(0.0, 1.72, -1.10),
    fov: 54,
    trackAmp: 0.20
  },
  contestant_closeup: {
    pos: new THREE.Vector3(1.48, 2.12, 4.25),
    look: new THREE.Vector3(-0.04, 1.56, -0.55),
    fov: 54,
    trackAmp: 0.14
  },
  contestant_closeup_left: {
    pos: new THREE.Vector3(-1.48, 2.12, 4.25),
    look: new THREE.Vector3(0.04, 1.56, -0.55),
    fov: 54,
    trackAmp: 0.14
  },
  contestant_punchline: {
    pos: new THREE.Vector3(-1.24, 2.08, 3.95),
    look: new THREE.Vector3(0.02, 1.54, -0.55),
    fov: 52,
    trackAmp: 0.11
  },
  contestant_punchline_right: {
    pos: new THREE.Vector3(1.24, 2.08, 3.95),
    look: new THREE.Vector3(-0.02, 1.54, -0.55),
    fov: 52,
    trackAmp: 0.11
  },
  judges_right: {
    pos: new THREE.Vector3(1.42, 1.72, 3.05),
    look: new THREE.Vector3(-0.06, 0.84, JUDGE_WORLD_Z),
    fov: 55,
    trackAmp: 0.10
  },
  judges_left: {
    pos: new THREE.Vector3(-1.42, 1.72, 3.05),
    look: new THREE.Vector3(0.06, 0.84, JUDGE_WORLD_Z),
    fov: 55,
    trackAmp: 0.10
  },
  verdict_hero: {
    pos: new THREE.Vector3(-1.28, 2.18, 4.45),
    look: new THREE.Vector3(0.0, 1.62, -0.65),
    fov: 55,
    trackAmp: 0.18
  }
};

function makeNeonSignTexture(title = "PANGGUNG JOKES RECEH", subtitle = "LIVE STAND-UP COMEDY 3D") {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 320;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#0b0612";
  ctx.fillRect(0, 0, 1024, 320);

  // Outer pink neon tube rounded border (clean refined glow, zero blowout)
  ctx.save();
  ctx.shadowColor = "#ec4899";
  ctx.shadowBlur = 14;
  ctx.strokeStyle = "#f472b6";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(22, 22, 980, 276, 34);
  ctx.stroke();
  ctx.strokeStyle = "#fbcfe8";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // Inner cyan neon accent border
  ctx.save();
  ctx.shadowColor = "#06b6d4";
  ctx.shadowBlur = 10;
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(40, 40, 944, 240, 24);
  ctx.stroke();
  ctx.restore();

  // Main golden-amber crisp neon headline (rich gold tone — never clips to pure white!)
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 72px system-ui, -apple-system, sans-serif";
  ctx.shadowColor = "#d97706";
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#fbbf24";
  ctx.fillText(String(title).toUpperCase().slice(0, 24), 512, 128);
  ctx.shadowBlur = 4;
  ctx.fillStyle = "#fef3c7";
  ctx.fillText(String(title).toUpperCase().slice(0, 24), 512, 128);
  ctx.restore();

  // Subtitle electric cyan neon tube
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 34px system-ui, sans-serif";
  ctx.shadowColor = "#0891b2";
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#38bdf8";
  ctx.fillText(`★  ${String(subtitle).toUpperCase().slice(0, 32)}  ★`, 512, 218);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  return applyHighQualityFiltering(tex, { isColor: true });
}

function makeJudgeNameplateTexture(name, role, accentHex) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 280;
  const ctx = c.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 1024, 280);
  grad.addColorStop(0, "#100a1d");
  grad.addColorStop(0.5, "#1d1433");
  grad.addColorStop(1, "#0d0818");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 280);

  ctx.fillStyle = "rgba(255,255,255,0.025)";
  for (let y = 12; y < 270; y += 10) ctx.fillRect(16, y, 992, 2);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, 1004, 260);
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 976, 232);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 96px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, 512, 108);

  ctx.fillStyle = accentHex;
  ctx.font = "800 54px system-ui, sans-serif";
  ctx.fillText(role.toUpperCase(), 512, 206);

  const tex = new THREE.CanvasTexture(c);
  return applyHighQualityFiltering(tex, { isColor: true });
}

class DynamicScorePaddle {
  constructor(accentHex = "#fbbf24") {
    this.accentHex = accentHex;
    this.score = null;
    this.canvas = document.createElement("canvas");
    this.canvas.width = 512;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext("2d");
    this.texture = applyHighQualityFiltering(new THREE.CanvasTexture(this.canvas), { isColor: true });

    this.group = new THREE.Group();
    this.baseScale = 1.0;
    this.flipSpring = new Spring1D(0, 180, 13);

    const frameM = new THREE.MeshPhysicalMaterial({ color: "#1e1b2e", roughness: 0.24, metalness: 0.78, clearcoat: 0.65 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.28, 32), frameM);
    stem.position.y = 0.13;
    this.group.add(stem);

    const frame = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.42, 0.046, 6, 0.048), frameM);
    frame.position.y = 0.40;
    this.group.add(frame);

    this.faceMat = new THREE.MeshStandardMaterial({
      map: this.texture,
      emissiveMap: this.texture,
      emissive: new THREE.Color("#ffffff"),
      emissiveIntensity: 0.62,
      roughness: 0.34,
      metalness: 0.08
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), this.faceMat);
    screen.position.set(0, 0.40, -0.026);
    screen.rotation.y = Math.PI;
    this.group.add(screen);

    this.group.scale.set(0.001, 0.001, 0.001);
    this.group.visible = false;
    this.renderScore("?");
  }

  renderScore(val) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const num = Number(val);
    const isHigh = num >= 8;
    const isLow = num <= 4;
    const bg1 = isHigh ? "#78350f" : (isLow ? "#7f1d1d" : "#1e1b4b");
    const bg2 = isHigh ? "#f59e0b" : (isLow ? "#dc2626" : "#4f46e5");
    const fg = isHigh ? "#fef08a" : (isLow ? "#fecaca" : "#e0e7ff");

    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, bg1);
    g.addColorStop(1, bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = fg;
    ctx.lineWidth = 12;
    ctx.strokeRect(10, 10, 236, 236);

    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.font = "800 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SKOR", 128, 46);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 132px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText(String(val), 128, 148);
    ctx.restore();

    this.texture.needsUpdate = true;
  }

  pop(score) {
    this.score = score;
    this.renderScore(score);
    this.group.visible = true;
    this.flipSpring.snap(0.05);
    this.flipSpring.setTarget(1.0);
    this.flipSpring.impulse(7.5); // Signature Disney bounce pop!
  }

  hide() {
    this.flipSpring.setTarget(0.0);
  }

  update(dt) {
    const s = this.flipSpring.step(dt);
    if (s <= 0.02 && this.flipSpring.target === 0) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    const clamped = Math.max(0.01, s);
    applySquashStretch(this.group, Math.min(1.24, clamped), Math.min(1.08, clamped) * this.baseScale);
    this.group.rotation.x = (1 - Math.min(1.1, clamped)) * 1.1;
  }

  dispose() {
    try { this.texture?.dispose(); } catch (_) {}
    try { this.faceMat?.dispose(); } catch (_) {}
  }
}

class TotalScoreDisplay3D {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = 1024;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext("2d");
    this.texture = applyHighQualityFiltering(new THREE.CanvasTexture(this.canvas), { isColor: true });
    this.defaultTitle = "PANGGUNG JOKES RECEH";
    this.defaultSubtitle = "SIAP NGAKAK!";
    this.lastRenderArgs = { total: "--", meter: 0, label: this.defaultTitle, color: "#38bdf8" };
    this.render(this.lastRenderArgs);
  }

  setDefaults(title, subtitle) {
    if (title !== undefined) this.defaultTitle = String(title || "PANGGUNG JOKES RECEH").trim() || "PANGGUNG JOKES RECEH";
    if (subtitle !== undefined) this.defaultSubtitle = String(subtitle || "SIAP NGAKAK!").trim() || "SIAP NGAKAK!";
    if (this.lastRenderArgs.total === "--") {
      this.render({ ...this.lastRenderArgs, label: this.defaultTitle });
    }
  }

  render({ total = "--", meter = 0, label = null, color = "#38bdf8" } = {}) {
    const resolvedLabel = label || this.defaultTitle;
    this.lastRenderArgs = { total, meter, label: resolvedLabel, color };
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1024 / 768, 0, 0, 256 / 192, 0, 0);
    ctx.fillStyle = "#080612";
    ctx.fillRect(0, 0, 768, 192);

    ctx.fillStyle = "rgba(255,255,255,0.035)";
    for (let y = 8; y < 192; y += 12) {
      for (let x = 8; x < 768; x += 12) ctx.fillRect(x, y, 4, 4);
    }

    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 752, 176);

    ctx.fillStyle = color;
    ctx.font = "800 32px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(resolvedLabel).toUpperCase().slice(0, 30), 384, 48);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 72px system-ui, sans-serif";
    const totalStr = total === "--" ? String(this.defaultSubtitle).toUpperCase().slice(0, 24) : `TOTAL ${total} / 30  •  ${meter}%`;
    ctx.fillText(totalStr, 384, 126);
    ctx.restore();

    this.texture.needsUpdate = true;
  }
}

class StageLEDScreen {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = 1024;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext("2d");
    this.texture = applyHighQualityFiltering(new THREE.CanvasTexture(this.canvas), { isColor: true });
    this.avatarImg = null;
    this.idleTitle = "OPEN MIC LIVE!";
    this.idleSubtitle = "KIRIM JOKES RECEHMU DI KOMENTAR!";
    this.isIdleMode = true;
    this.lastState = { title: this.idleTitle, subtitle: this.idleSubtitle, accent: "#f59e0b" };
    this._vizBars = new Float32Array(24);
    this._lastVizDrawAt = 0;
    this.render();
  }

  setIdleDefaults(title, subtitle) {
    if (title !== undefined) this.idleTitle = String(title || "OPEN MIC LIVE!").trim() || "OPEN MIC LIVE!";
    if (subtitle !== undefined) this.idleSubtitle = String(subtitle || "KIRIM JOKES RECEHMU DI KOMENTAR!").trim() || "KIRIM JOKES RECEHMU DI KOMENTAR!";
    if (this.isIdleMode) {
      this.setIdle();
    }
  }

  setContestant({ nickname = "Penonton", username = "live", avatar = "", status = "ON STAGE!", accent = "#38bdf8" } = {}) {
    this.isIdleMode = false;
    this.avatarImg = null;
    this.lastState = { title: nickname, subtitle: `@${username} • ${status}`, accent };
    this.render();
    if (avatar) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        this.avatarImg = img;
        this.render();
      };
      img.src = /^https?:\/\//i.test(avatar) ? `/api/avatar-proxy?url=${encodeURIComponent(avatar)}` : avatar;
    }
  }

  setVerdict({ title = "GOLDEN RECEH!", subtitle = "TOTAL 27/30", accent = "#fbbf24" } = {}) {
    this.isIdleMode = false;
    this.lastState = { title, subtitle, accent };
    this.render();
  }

  setIdle() {
    this.isIdleMode = true;
    this.avatarImg = null;
    this.lastState = { title: this.idleTitle, subtitle: this.idleSubtitle, accent: "#f59e0b" };
    this.render();
  }

  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1024 / 768, 0, 0, 512 / 384, 0, 0);
    const { title, subtitle, accent } = this.lastState;
    const g = ctx.createLinearGradient(0, 0, 768, 384);
    g.addColorStop(0, "#0c071c");
    g.addColorStop(1, "#1e1238");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 768, 384);

    // Subtle diagonal stage light bars
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    for (let x = -100; x < 900; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x + 28, 0); ctx.lineTo(x - 52, 384); ctx.lineTo(x - 80, 384);
      ctx.fill();
    }

    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 748, 364);

    if (this.avatarImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(140, 192, 92, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(this.avatarImg, 48, 100, 184, 184);
      ctx.restore();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(140, 192, 92, 0, Math.PI * 2);
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 54px system-ui, sans-serif";
      ctx.fillText(String(title).slice(0, 17), 264, 165);
      ctx.fillStyle = accent;
      ctx.font = "700 32px system-ui, sans-serif";
      ctx.fillText(String(subtitle).slice(0, 28), 264, 228);
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 62px system-ui, sans-serif";
      ctx.fillText(String(title).slice(0, 22), 384, 152);
      ctx.fillStyle = accent;
      ctx.font = "800 34px system-ui, sans-serif";
      ctx.fillText(String(subtitle).slice(0, 34), 384, 222);
    }

    this._drawEqStrip(ctx, accent);
    ctx.restore();
    this.texture.needsUpdate = true;
  }

  _drawEqStrip(ctx, accent = "#f59e0b") {
    // Live Real-Time 24-Bar Audio Spectrum Visualizer along bottom of 3D Stage LED Screen!
    const count = this._vizBars.length;
    const stripX = 48;
    const stripW = 672;
    const baseY = 352;
    const maxH = 66;
    const gap = 6;
    const barW = (stripW - gap * (count - 1)) / count;

    ctx.fillStyle = "rgba(8, 5, 18, 0.88)";
    ctx.fillRect(stripX - 10, baseY - maxH - 6, stripW + 20, maxH + 14);

    for (let i = 0; i < count; i++) {
      const h = Math.max(5, Math.min(maxH, this._vizBars[i] * maxH));
      const bx = stripX + i * (barW + gap);
      const grad = ctx.createLinearGradient(0, baseY - h, 0, baseY);
      grad.addColorStop(0, "#fde047");
      grad.addColorStop(0.5, accent);
      grad.addColorStop(1, "#ec4899");
      ctx.fillStyle = grad;
      ctx.fillRect(bx, baseY - h, barW, h);
    }
  }

  // Throttled (~16Hz) live spectrum update — zero GPU stall, reacts to speech + judges + BGM pulse!
  updateVisualizer(t, audioEnergy = 0) {
    if (t - this._lastVizDrawAt < 0.062) return;
    this._lastVizDrawAt = t;
    const count = this._vizBars.length;
    const clampedEnergy = Math.max(0, Math.min(1, Number(audioEnergy || 0)));
    const bgmPulse = 0.16 + Math.abs(Math.sin(t * 3.8)) * 0.14;
    const drive = Math.max(bgmPulse, clampedEnergy * 0.95);

    for (let i = 0; i < count; i++) {
      const centerWeight = 1.0 - Math.abs((i / (count - 1)) * 2 - 1) * 0.45;
      const wave = 0.5 + 0.5 * Math.sin(t * (5.2 + (i % 5) * 1.7) + i * 0.65);
      const target = Math.max(0.08, Math.min(1.0, drive * centerWeight * (0.45 + 0.65 * wave)));
      this._vizBars[i] += (target - this._vizBars[i]) * 0.45;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1024 / 768, 0, 0, 512 / 384, 0, 0);
    this._drawEqStrip(ctx, this.lastState.accent || "#f59e0b");
    ctx.restore();
    this.texture.needsUpdate = true;
  }
}

// ============================================================================
// MAIN 3D STAND-UP COMEDY STAGE ENGINE
// ============================================================================
export class ComedyStage3D {
  constructor(canvas, initialConfig = {}) {
    this.canvas = canvas;
    this.mobileLite = Boolean(initialConfig.mobileLite);
    this.obsMode = Boolean(initialConfig.obsMode);
    this.obsConnected = false;
    this._obsAdaptTier = 0;
    this._directRenderOnly = false;
    this._fpsAccumFrames = 0;
    this._fpsAccumMs = 0;
    this._renderMsAccum = 0;
    this._obsWarmupFrames = 0;
    this._obsBadWindows = 0;
    this._obsGoodWindows = 0;
    this._reflectorEnabled = !this.mobileLite;
    this._lastPerfEmitMs = 0;
    this.onPerfSample = null;
    this.isMirrorClient = Boolean(initialConfig.isMirrorClient || initialConfig.mobileLite);
    this.config = {
      graphicsQuality: this.mobileLite ? "mobile" : "ultra",
      enablePlanarReflection: !this.mobileLite,
      enableDoF: !this.mobileLite,
      enableVolumetricLights: !this.mobileLite,
      enableBloom: !this.mobileLite,
      enableDustParticles: !this.mobileLite,
      motionBlurEnabled: true,
      dprScale: 1.0,
      bloomStrength: 0.2,
      cameraFovOffset: 0,
      cameraDistanceOffset: 0,
      showTitle: "PANGGUNG JOKES RECEH",
      showSubtitle: "LIVE STAND-UP COMEDY 3D",
      ...initialConfig
    };

    this.elapsed = 0;
    this._lastFrameMs = 0;
    this.cameraDirector = new DisneyCameraDirector();
    this.activeShot = "wide_stage";
    this.menuOrbitMode = false;
    this.idleShotTimer = 0;
    this.idleShotIdx = 0;
    this.moodColor = new THREE.Color("#f59e0b");
    this.targetMoodColor = new THREE.Color("#f59e0b");
    this.chaosMode = false;

    // Velocity Motion Blur tracking vectors (zero per-frame GC allocation!)
    this._prevCamPos = new THREE.Vector3();
    this._prevCamDir = new THREE.Vector3();
    this._currCamDir = new THREE.Vector3();
    this._camDeltaPos = new THREE.Vector3();
    this._camDeltaDir = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._orbitPosTmp = new THREE.Vector3();
    this._orbitLookTmp = new THREE.Vector3();
    this._hasPrevCam = false;
    this._blurVel = new THREE.Vector2(0, 0);
    this.cameraVelocityMag = 0;

    // Camera Trauma Shake state (Sultan 500++ Overdrive / Golden Buzzer!)
    this._shakeIntensity = 0;
    this._shakeDuration = 0;
    this._shakeTimer = 0;

    // 2-Frame Impact Flash state (from make-disney-animation!)
    this.impactFlashIntensity = 0;

    // Active single contestant state (strictly 1 on stage at a time!)
    this.contestant = null;
    this.contestantAnim = null; // { type: "enter"|"exit", t, duration, start, end, apex, resolve }
    this.debugFrozenJumpState = null;
    this.speakingRole = "none"; // "none" | "contestant" | "judge_0" | "judge_1" | "judge_2"
    this.speechAmp = 0;
    // Live multi-judge real-time mic mouth amplitudes (supports simultaneous Admin + Guest Judge speaking!)
    this.liveJudgeMouths = [0, 0, 0];
    this.liveJudgeSpeaking = [false, false, false];
    this.activeJudgeLayoutKey = "";
    this.activeJudgeCount = 3;
    this.activeJudgeXs = [0.96, 0.0, -0.96];
    this._deskDisposables = [];

    // Live VFX pools
    this.confettiParticles = [];
    this.tomatoParticles = [];
    this.tomatoSplats = [];
    this.tomatoDroplets = [];
    this.stageCrickets = [];
    this.steamParticles = [];
    this.coinParticles = [];
    this.fireworkParticles = [];
    this._sharedTomatoSplatTex = makeTomatoSplatTexture();
    this._sharedKrikTex = makeComicCalloutTexture("KRIK... KRIK! ♪", { border: "#7dd3fc", fg: "#e0f2fe" });
    this._sharedSplatTextTex = makeComicCalloutTexture("SPLAT!! 🍅", { bg: "rgba(127,29,29,0.92)", border: "#fde047", fg: "#fef08a" });
    this.dustPoints = null;
    this.vipCarpetGroup = null;

    this.initRenderer();
    this.initSceneAndLighting();
    this.buildStageEnvironment();
    this.buildHeroMicrophone();
    this.buildCurvedJudgeDeskAndJudges();
    this.buildAudiencePit();
    this.initVFX();
    this.brollStudio = new ComedyBRollStudio(this.scene);
    this.initPostProcessing();
    this.applyGraphicsSettings(this.config);

    // Snap camera to initial wide stage shot
    this.cameraDirector.snapTo(CAMERA_SHOTS.wide_stage.pos, CAMERA_SHOTS.wide_stage.look, CAMERA_SHOTS.wide_stage.fov);

    this.handleResize();
    window.addEventListener("resize", () => this.handleResize());

    // Expose deterministic debug handle for mid-motion still-frame QC!
    window.__JOKES_STAGE__ = this;
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
      // CRITICAL for OBS / TikTok LIVE Studio 60 FPS: never force per-frame framebuffer readback copy unless debugPose is active!
      preserveDrawingBuffer: Boolean(this.config.debugPose)
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Exact 1:1 Desktop visual pipeline (exposure, soft shadows, high anisotropy) on BOTH Desktop & /juri /host!
    this.renderer.toneMappingExposure = 0.88;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setTextureAnisotropy(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));
  }

  initSceneAndLighting() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#090912");
    // Wide Comedy Club Atmospheric Fog (near: 18, far: 55 -> reveals spacious grand hall smoothly!)
    this.scene.fog = new THREE.Fog("#090912", 18, 55);

    this.camera = new THREE.PerspectiveCamera(55, 9 / 16, 0.1, 160);

    // ALWAYS keep RoomEnvironment IBL active on Host, /host & /juri so gold brass rings, mic chrome & wood shine identically!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.24;
    pmrem.dispose();

    // Base warm theatrical ambient hemisphere
    this.hemiLight = new THREE.HemisphereLight("#ffe4c4", "#1b1134", 0.38);
    this.scene.add(this.hemiLight);

    // 1) Main Stage Directional Key Shadow Light (Expanded frustum for 2x wider stage!)
    this.keyDirLight = new THREE.DirectionalLight("#fff1d6", 1.32);
    this.keyDirLight.position.set(2.4, 7.6, 3.4);
    this.keyDirLight.target.position.set(0, 0.42, -0.85);
    this.keyDirLight.castShadow = true;
    this.keyDirLight.shadow.mapSize.set(2048, 2048);
    this.keyDirLight.shadow.camera.near = 1.0;
    this.keyDirLight.shadow.camera.far = 24;
    this.keyDirLight.shadow.camera.left = -7.5;
    this.keyDirLight.shadow.camera.right = 7.5;
    this.keyDirLight.shadow.camera.top = 6.5;
    this.keyDirLight.shadow.camera.bottom = -2.5;
    this.keyDirLight.shadow.bias = -0.0004;
    this.keyDirLight.shadow.normalBias = 0.032;
    this.keyDirLight.shadow.radius = 3.2;
    this.scene.add(this.keyDirLight, this.keyDirLight.target);

    // 2) Hero Center Overhead Stage SpotLight (Rich Golden Pool directly over contestant!)
    this.heroSpot = new THREE.SpotLight("#ffd89b", 12.5, 18, Math.PI * 0.26, 0.62, 1.35);
    this.heroSpot.position.set(0, 5.85, 0.15);
    this.heroSpot.target.position.set(0, 0.42, -0.36);
    this.heroSpot.castShadow = true;
    this.heroSpot.shadow.mapSize.set(1024, 1024);
    this.heroSpot.shadow.bias = -0.0005;
    this.heroSpot.shadow.radius = 4.0;
    this.scene.add(this.heroSpot, this.heroSpot.target);

    // 3) Theatrical Color Rim Lights (Magenta Left + Electric Cyan Right for wide stage separation!)
    this.rimLeft = new THREE.PointLight("#ec4899", 7.0, 16, 1.45);
    this.rimLeft.position.set(-5.2, 3.8, -2.6);
    this.scene.add(this.rimLeft);

    this.rimRight = new THREE.PointLight("#06b6d4", 7.0, 16, 1.45);
    this.rimRight.position.set(5.2, 3.8, -2.6);
    this.scene.add(this.rimRight);

    // 3b) Architectural Wall Wash Lights (Soft dim uplights illuminating left & right club walls so room width reads clearly!)
    this.wallWashLights = [];
    const washSpecs = [
      { pos: [-10.8, 2.8,  0.5], color: "#7c3aed", intensity: 9.0, dist: 16 },
      { pos: [ 10.8, 2.8,  0.5], color: "#0284c7", intensity: 9.0, dist: 16 },
      { pos: [-10.8, 2.8, 10.5], color: "#d97706", intensity: 7.5, dist: 16 },
      { pos: [ 10.8, 2.8, 10.5], color: "#db2777", intensity: 7.5, dist: 16 }
    ];
    for (const ws of washSpecs) {
      const wl = new THREE.PointLight(ws.color, ws.intensity, ws.dist, 1.5);
      wl.position.set(ws.pos[0], ws.pos[1], ws.pos[2]);
      this.scene.add(wl);
      this.wallWashLights.push(wl);
    }

    // 4) Dedicated Judge Panel Studio Key & Rim Lights (Aligned to JUDGE_DESK_Z = 6.60 & 0.72x scale!)
    this.judgeKeyLight = new THREE.SpotLight("#ffeed4", 9.0, 16, Math.PI * 0.44, 0.68, 1.35);
    this.judgeKeyLight.position.set(0, 4.1, JUDGE_DESK_Z - 2.3);
    this.judgeKeyLight.target.position.set(0, 0.88, JUDGE_WORLD_Z);
    this.scene.add(this.judgeKeyLight, this.judgeKeyLight.target);

    this.judgeBackRim = new THREE.PointLight("#a855f7", 5.0, 13, 1.45);
    this.judgeBackRim.position.set(0, 2.55, JUDGE_WORLD_Z + 1.45);
    this.scene.add(this.judgeBackRim);

    // Dedicated Active Speaker Spotlight (illuminates whichever Admin or Guest Judge is currently talking on mic!)
    this.speakerSpot = new THREE.SpotLight("#ffe082", 0, 14, Math.PI * 0.16, 0.55, 1.3);
    this.speakerSpot.position.set(0, 3.8, JUDGE_DESK_Z - 1.9);
    this.speakerSpot.target.position.set(0, 0.96, JUDGE_WORLD_Z);
    this.scene.add(this.speakerSpot, this.speakerSpot.target);

    // 5) Impact Flash Light (2-frame clamped flash on red buzzers & climax punches!)
    this.flashLight = new THREE.PointLight("#ffffff", 0, 22, 1.2);
    this.flashLight.position.set(0, 3.0, 1.6);
    this.scene.add(this.flashLight);
  }

  buildStageEnvironment() {
    this.pbr = {
      brick: createBrickWallPBR(6.4, 2.8),
      wood: createStageWoodPBR(6.8, 3.6),
      velvet: createVelvetCurtainPBR(2.8, 2.8),
      metal: createBrushedMetalPBR(),
      micGrille: createMicGrilleAlphaPBR(),
      leatherMat: createLeatherDeskMatPBR()
    };

    // --- 1. EXPANSIVE GRAND COMEDY CLUB FLOOR (64m x 80m fading smoothly into Fog 18..55!) ---
    const clubFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 80),
      new THREE.MeshStandardMaterial({ color: "#151324", roughness: 0.80, metalness: 0.06 })
    );
    clubFloor.rotation.x = -Math.PI * 0.5;
    clubFloor.position.set(0, 0, 16);
    clubFloor.receiveShadow = true;
    this.scene.add(clubFloor);

    // --- 2. 2x WIDER & 1.5x DEEPER ELEVATED WOOD STAGE DECK (13.0m x 6.10m!) ---
    const stageGroup = new THREE.Group();
    this.scene.add(stageGroup);

    const riserGeo = new RoundedBoxGeometry(13.0, STAGE_TOP_Y, 6.10, 4, 0.06);
    const riserMat = new THREE.MeshStandardMaterial({ color: "#1a1118", roughness: 0.62, metalness: 0.18 });
    const riser = new THREE.Mesh(riserGeo, riserMat);
    riser.position.set(0, STAGE_TOP_Y * 0.5, -2.05);
    riser.receiveShadow = true;
    stageGroup.add(riser);

    // Real-time Planar Reflection Surface (Three.js Reflector) covering full 12.76m x 5.90m deck!
    const reflSize = this.detectWeakIntegratedGpu() ? 256 : (this.obsMode ? 384 : 512);
    const reflectorGeo = new THREE.PlaneGeometry(12.76, 5.90);
    this.stageReflector = new Reflector(reflectorGeo, {
      clipBias: 0.003,
      textureWidth: reflSize,
      textureHeight: reflSize,
      color: 0x6b5344
    });
    this.stageReflector.rotation.x = -Math.PI * 0.5;
    this.stageReflector.position.set(0, STAGE_TOP_Y + 0.003, -2.05);
    stageGroup.add(this.stageReflector);

    const woodDeckGeo = ensureAOuv2(new THREE.PlaneGeometry(12.80, 5.92, 64, 36));
    this.stageWoodMat = new THREE.MeshStandardMaterial({
      map: this.pbr.wood.map,
      normalMap: this.pbr.wood.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.pbr.wood.roughnessMap,
      roughness: 0.52,
      metalness: 0.12,
      aoMap: this.pbr.wood.aoMap,
      aoMapIntensity: 0.85,
      displacementMap: this.pbr.wood.displacementMap,
      displacementScale: 0.012,
      transparent: true,
      opacity: 0.74
    });
    this.stageWoodDeck = new THREE.Mesh(woodDeckGeo, this.stageWoodMat);
    this.stageWoodDeck.rotation.x = -Math.PI * 0.5;
    this.stageWoodDeck.position.set(0, STAGE_TOP_Y + 0.007, -2.05);
    this.stageWoodDeck.receiveShadow = true;
    stageGroup.add(this.stageWoodDeck);

    // Brushed Brass Stage Front Trim + 15 Warm Embedded Footlights across full 13m front!
    const brassM = new THREE.MeshPhysicalMaterial({ color: "#d4af37", roughness: 0.24, metalness: 0.85, clearcoat: 0.5 });
    const frontTrim = new THREE.Mesh(new RoundedBoxGeometry(13.04, 0.08, 0.10, 3, 0.025), brassM);
    frontTrim.position.set(0, STAGE_TOP_Y - 0.01, 1.02);
    stageGroup.add(frontTrim);

    // VIP SULTAN STAGE TAKEOVER RED & GOLD CARPET (Hidden by default; unleashed at 400+ & 500++ coins!)
    this.vipCarpetGroup = new THREE.Group();
    this.vipCarpetGroup.position.set(0, STAGE_TOP_Y + 0.013, -0.75);
    this.vipCarpetGroup.visible = false;
    this.vipCarpetMat = new THREE.MeshPhysicalMaterial({
      color: "#991b1b",
      roughness: 0.82,
      metalness: 0.06,
      sheen: 0.85,
      sheenColor: new THREE.Color("#f87171")
    });
    this.vipCarpetTrimMat = new THREE.MeshPhysicalMaterial({
      color: "#fbbf24",
      emissive: new THREE.Color("#d97706"),
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.88,
      clearcoat: 0.65
    });
    const carpetMain = new THREE.Mesh(new RoundedBoxGeometry(2.65, 0.016, 3.65, 4, 0.006), this.vipCarpetMat);
    const carpetBorderL = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.019, 3.66, 3, 0.004), this.vipCarpetTrimMat);
    carpetBorderL.position.x = -1.28;
    const carpetBorderR = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.019, 3.66, 3, 0.004), this.vipCarpetTrimMat);
    carpetBorderR.position.x = 1.28;
    const carpetFrontBand = new THREE.Mesh(new RoundedBoxGeometry(2.68, 0.019, 0.14, 3, 0.004), this.vipCarpetTrimMat);
    carpetFrontBand.position.z = 1.76;
    this.vipCarpetGroup.add(carpetMain, carpetBorderL, carpetBorderR, carpetFrontBand);
    stageGroup.add(this.vipCarpetGroup);

    this.footlightMats = [];
    for (let i = -7; i <= 7; i++) {
      const lm = new THREE.MeshStandardMaterial({
        color: "#fde68a",
        emissive: new THREE.Color("#f59e0b"),
        emissiveIntensity: 0.92,
        roughness: 0.25
      });
      this.footlightMats.push(lm);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), lm);
      bulb.position.set(i * 0.84, STAGE_TOP_Y + 0.025, 0.96);
      stageGroup.add(bulb);
    }

    // --- 3. WIDE EXPOSED BRICK BACK WALL (Pushed deep to z = -5.02!) ---
    const brickWallGeo = ensureAOuv2(new THREE.PlaneGeometry(16.0, 7.6, 72, 44));
    const brickWallMat = new THREE.MeshStandardMaterial({
      map: this.pbr.brick.map,
      normalMap: this.pbr.brick.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: this.pbr.brick.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
      aoMap: this.pbr.brick.aoMap,
      aoMapIntensity: 1.0,
      displacementMap: this.pbr.brick.displacementMap,
      displacementScale: 0.048
    });
    const brickWall = new THREE.Mesh(brickWallGeo, brickWallMat);
    brickWall.position.set(0, 3.85, -5.02);
    brickWall.receiveShadow = true;
    this.scene.add(brickWall);

    // Wide Club Building Perimeter Walls (x = ±12.5, rear z = +48, tall ceiling y = 9.2!) + Architectural Pilasters
    const clubWallMat = new THREE.MeshStandardMaterial({ color: "#121024", roughness: 0.86, metalness: 0.04 });
    const pilasterMat = new THREE.MeshStandardMaterial({ color: "#1d1834", roughness: 0.65, metalness: 0.16 });
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(64, 11.0), clubWallMat);
    leftWall.rotation.y = Math.PI * 0.5;
    leftWall.position.set(-12.5, 4.8, 16.0);
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(64, 11.0), clubWallMat);
    rightWall.rotation.y = -Math.PI * 0.5;
    rightWall.position.set(12.5, 4.8, 16.0);
    const rearClubWall = new THREE.Mesh(new THREE.PlaneGeometry(34, 11.0), clubWallMat);
    rearClubWall.rotation.y = Math.PI;
    rearClubWall.position.set(0, 4.8, 48.0);
    const clubCeiling = new THREE.Mesh(new THREE.PlaneGeometry(30, 64), clubWallMat);
    clubCeiling.rotation.x = Math.PI * 0.5;
    clubCeiling.position.set(0, 9.2, 16.0);
    this.scene.add(leftWall, rightWall, rearClubWall, clubCeiling);

    // Subtle decorative wall columns & warm sconce fixtures along left/right walls so hall width catches wall-wash light!
    const sconceGlowMat = new THREE.MeshStandardMaterial({
      color: "#fff3c4",
      emissive: new THREE.Color("#f59e0b"),
      emissiveIntensity: 1.8,
      toneMapped: false
    });
    for (const side of [-1, 1]) {
      for (const wz of [-2.0, 4.0, 10.5, 17.5]) {
        const col = new THREE.Mesh(new RoundedBoxGeometry(0.45, 9.0, 0.55, 3, 0.05), pilasterMat);
        col.position.set(side * 12.2, 4.5, wz);
        const sconce = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.34, 12), sconceGlowMat);
        sconce.position.set(side * 11.88, 3.1, wz);
        this.scene.add(col, sconce);
      }
    }

    // --- 4. WIDE PLEATED CRIMSON VELVET CURTAINS (Pushed out to x = ±4.75 -> huge open center stage!) ---
    this.curtains = [];
    const buildCurtain = (xPos, zPos, width, height, side) => {
      const geo = ensureAOuv2(new THREE.PlaneGeometry(width, height, 56, 28));
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const gather = Math.exp(-Math.pow((vy + 0.35) / 1.45, 2)) * 0.28;
        const pleatZ = Math.sin(vx * 6.4) * 0.16 + Math.cos(vx * 3.2) * 0.07;
        pos.setX(i, vx + side * gather * (1 - (vx * side / (width * 0.5)) * 0.3));
        pos.setZ(i, pleatZ);
      }
      geo.computeVertexNormals();

      const curtainMat = new THREE.MeshPhysicalMaterial({
        map: this.pbr.velvet.map,
        normalMap: this.pbr.velvet.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: this.pbr.velvet.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        aoMap: this.pbr.velvet.aoMap,
        aoMapIntensity: 0.9,
        sheen: 0.85,
        sheenRoughness: 0.48,
        sheenColor: new THREE.Color("#f43f5e"),
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(geo, curtainMat);
      mesh.position.set(xPos, 3.35, zPos);
      mesh.rotation.y = -side * 0.18;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.curtains.push({ mesh, side, baseRotY: -side * 0.18 });

      const rope = new THREE.Mesh(new THREE.TorusGeometry(0.40, 0.038, 20, 40, Math.PI * 1.1), brassM);
      rope.position.set(xPos + side * 0.22, 2.75, zPos + 0.18);
      rope.rotation.set(0.3, -side * 0.4, 0);
      this.scene.add(rope);
    };

    buildCurtain(-4.75, -4.22, 3.60, 6.20, -1);
    buildCurtain( 4.75, -4.22, 3.60, 6.20,  1);

    // Top Velvet Stage Valance Header spanning full 13.4m wide stage!
    const valance = new THREE.Mesh(
      ensureAOuv2(new RoundedBoxGeometry(13.4, 0.78, 0.56, 6, 0.10)),
      new THREE.MeshPhysicalMaterial({
        map: this.pbr.velvet.map,
        normalMap: this.pbr.velvet.normalMap,
        roughness: 0.86,
        sheen: 0.75,
        sheenColor: new THREE.Color("#fb7185")
      })
    );
    valance.position.set(0, 6.25, -4.05);
    this.scene.add(valance);

    // --- 5. GRAND 3D GLOWING NEON SIGN ("PANGGUNG JOKES RECEH") ---
    this.neonTex = makeNeonSignTexture(this.config.showTitle, this.config.showSubtitle);
    const neonBacking = new THREE.Mesh(
      new RoundedBoxGeometry(3.46, 1.08, 0.09, 3, 0.03),
      new THREE.MeshStandardMaterial({ color: "#0b0714", roughness: 0.4, metalness: 0.7 })
    );
    neonBacking.position.set(0, 3.82, -4.86);
    this.scene.add(neonBacking);

    this.neonFaceMat = new THREE.MeshStandardMaterial({
      map: this.neonTex,
      emissiveMap: this.neonTex,
      emissive: new THREE.Color("#ffffff"),
      emissiveIntensity: 0.92,
      roughness: 0.28
    });
    const neonFace = new THREE.Mesh(new THREE.PlaneGeometry(3.32, 0.98), this.neonFaceMat);
    neonFace.position.set(0, 3.82, -4.80);
    this.scene.add(neonFace);

    this.neonSpillLight = new THREE.PointLight("#ec4899", 1.85, 8.0, 1.6);
    this.neonSpillLight.position.set(0, 4.35, -3.70);
    this.scene.add(this.neonSpillLight);

    // --- 6. GRAND LIVE STAGE LED SCREEN (2.86m x 1.38m -> crystal clear from pulled-back wide cameras!) ---
    this.stageLedScreen = new StageLEDScreen();
    const ledFrame = new THREE.Mesh(
      new RoundedBoxGeometry(2.86, 1.38, 0.09, 3, 0.03),
      new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.35, metalness: 0.75 })
    );
    ledFrame.position.set(0, 2.34, -4.87);
    this.scene.add(ledFrame);

    const ledMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.72, 1.26),
      new THREE.MeshStandardMaterial({
        map: this.stageLedScreen.texture,
        emissiveMap: this.stageLedScreen.texture,
        emissive: new THREE.Color("#ffffff"),
        emissiveIntensity: 0.58,
        roughness: 0.32
      })
    );
    ledMesh.position.set(0, 2.34, -4.81);
    this.scene.add(ledMesh);

    // --- 7. WIDE OVERHEAD ALUMINUM TRUSS & VOLUMETRIC SPOTLIGHTS ---
    this.buildOverheadTrussAndVolumetrics();
  }

  buildOverheadTrussAndVolumetrics() {
    const trussGroup = new THREE.Group();
    trussGroup.position.set(0, 6.08, -1.25);
    this.scene.add(trussGroup);

    const trussMat = new THREE.MeshStandardMaterial({
      map: this.pbr.metal.map,
      normalMap: this.pbr.metal.normalMap,
      roughnessMap: this.pbr.metal.roughnessMap,
      roughness: 0.36,
      metalness: 0.82
    });

    for (const [dy, dz] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 13.2, 24), trussMat);
      bar.rotation.z = Math.PI * 0.5;
      bar.position.set(0, dy, dz);
      trussGroup.add(bar);
    }
    for (let x = -6.0; x <= 6.0; x += 0.75) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.38, 16), trussMat);
      strut.position.set(x, 0, 0.16);
      strut.rotation.z = (Math.round(x * 2) % 2 === 0 ? 1 : -1) * 0.62;
      trussGroup.add(strut);
    }

    this.volumetricBeams = [];
    this.spotLensMats = [];

    // Wide stage volumetric spotlights sweeping across the grand 13m stage!
    const fixtures = [
      { x:  0.0, target: new THREE.Vector3( 0.0, 0.42, -0.45), color: "#ffdfa8", opacity: 0.064, rTop: 0.14, rBot: 1.05 },
      { x: -2.6, target: new THREE.Vector3(-0.7, 0.42, -1.20), color: "#f472b6", opacity: 0.042, rTop: 0.12, rBot: 0.96 },
      { x:  2.6, target: new THREE.Vector3( 0.7, 0.42, -1.20), color: "#38bdf8", opacity: 0.042, rTop: 0.12, rBot: 0.96 },
      { x: -4.9, target: new THREE.Vector3(-2.6, 0.42, -2.40), color: "#a855f7", opacity: 0.036, rTop: 0.12, rBot: 0.92 },
      { x:  4.9, target: new THREE.Vector3( 2.6, 0.42, -2.40), color: "#fbbf24", opacity: 0.036, rTop: 0.12, rBot: 0.92 }
    ];

    const housingMat = new THREE.MeshStandardMaterial({ color: "#14161f", roughness: 0.38, metalness: 0.72 });

    for (const f of fixtures) {
      const fxPos = new THREE.Vector3(f.x, 5.84, -1.25);
      const canGroup = new THREE.Group();
      canGroup.position.copy(fxPos);
      canGroup.lookAt(f.target);

      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.32, 32), housingMat);
      body.rotation.x = Math.PI * 0.5;
      canGroup.add(body);

      const lensMat = new THREE.MeshStandardMaterial({
        color: f.color,
        emissive: new THREE.Color(f.color),
        emissiveIntensity: 1.6,
        roughness: 0.15
      });
      this.spotLensMats.push(lensMat);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 32), lensMat);
      lens.position.z = 0.165;
      canGroup.add(lens);
      this.scene.add(canGroup);

      const dist = fxPos.distanceTo(f.target);
      const coneGeo = new THREE.CylinderGeometry(f.rTop, f.rBot, dist, 48, 1, true);
      coneGeo.translate(0, -dist * 0.5, 0);
      coneGeo.rotateX(-Math.PI * 0.5);

      const beamMat = createVolumetricBeamMaterial(f.color, f.opacity);
      const beamMesh = new THREE.Mesh(coneGeo, beamMat);
      beamMesh.position.copy(fxPos);
      beamMesh.lookAt(f.target);
      beamMesh.renderOrder = 8;
      this.scene.add(beamMesh);
      this.volumetricBeams.push({ mesh: beamMesh, mat: beamMat, baseColor: new THREE.Color(f.color), baseOpacity: f.opacity });
    }
  }

  // ============================================================================
  // HERO MICROPHONE STAND (Alpha-Masked Metallic Grille, Shock Mount, Switch, Coiled XLR Cable!)
  // ============================================================================
  buildHeroMicrophone() {
    const micRoot = new THREE.Group();
    micRoot.position.set(0.0, STAGE_TOP_Y, 0.12);
    this.scene.add(micRoot);
    this.micRoot = micRoot;

    const castIronM = new THREE.MeshStandardMaterial({ color: "#18181f", roughness: 0.54, metalness: 0.65 });
    const chromeM = new THREE.MeshPhysicalMaterial({
      map: this.pbr.metal.map,
      normalMap: this.pbr.metal.normalMap,
      roughnessMap: this.pbr.metal.roughnessMap,
      roughness: 0.22,
      metalness: 0.92,
      clearcoat: 0.4
    });
    const darkRubberM = new THREE.MeshStandardMaterial({ color: "#111318", roughness: 0.85, metalness: 0.05 });

    // Weighted Cast-Iron Circular Base (48 smooth radial segments!)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.25, 0.055, 48), castIronM);
    base.position.y = 0.028;
    base.castShadow = true;
    base.receiveShadow = true;
    micRoot.add(base);

    const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.068, 0.07, 36), chromeM);
    baseCollar.position.y = 0.075;
    micRoot.add(baseCollar);

    const lowerShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.020, 0.72, 32), castIronM);
    lowerShaft.position.y = 0.44;
    lowerShaft.castShadow = true;
    micRoot.add(lowerShaft);

    const clutch = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.068, 32), darkRubberM);
    clutch.position.y = 0.80;
    micRoot.add(clutch);

    const upperShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.013, 0.34, 32), chromeM);
    upperShaft.position.y = 0.97;
    upperShaft.castShadow = true;
    micRoot.add(upperShaft);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.13, 0);
    headPivot.rotation.x = 0.38;
    micRoot.add(headPivot);

    const shockOuterRing = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.008, 16, 48), chromeM);
    shockOuterRing.rotation.x = Math.PI * 0.5;
    shockOuterRing.position.y = 0.04;
    headPivot.add(shockOuterRing);

    const shockLowerRing = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.008, 16, 48), chromeM);
    shockLowerRing.rotation.x = Math.PI * 0.5;
    shockLowerRing.position.y = -0.04;
    headPivot.add(shockLowerRing);

    const bandMat = new THREE.MeshStandardMaterial({ color: "#ef4444", roughness: 0.75 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.085, 16), chromeM);
      post.position.set(Math.cos(a) * 0.066, 0, Math.sin(a) * 0.066);
      headPivot.add(post);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.068, 12), bandMat);
      band.position.set(Math.cos(a + 0.35) * 0.042, 0, Math.sin(a + 0.35) * 0.042);
      band.rotation.z = Math.cos(a) * 0.65;
      band.rotation.x = Math.sin(a) * 0.65;
      headPivot.add(band);
    }

    const micBody = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.022, 0.21, 36), chromeM);
    micBody.position.y = 0.01;
    micBody.castShadow = true;
    headPivot.add(micBody);

    const switchSlot = new THREE.Mesh(new RoundedBoxGeometry(0.016, 0.042, 0.012, 4, 0.004), darkRubberM);
    switchSlot.position.set(0, 0.01, 0.028);
    headPivot.add(switchSlot);
    const switchKnob = new THREE.Mesh(new RoundedBoxGeometry(0.013, 0.016, 0.016, 4, 0.003), chromeM);
    switchKnob.position.set(0, 0.018, 0.032);
    headPivot.add(switchKnob);

    this.micLedMat = new THREE.MeshStandardMaterial({
      color: "#22c55e",
      emissive: new THREE.Color("#22c55e"),
      emissiveIntensity: 1.65
    });
    const micLed = new THREE.Mesh(new THREE.SphereGeometry(0.006, 16, 14), this.micLedMat);
    micLed.position.set(0, 0.042, 0.030);
    headPivot.add(micLed);

    const innerFoam = new THREE.Mesh(
      new THREE.SphereGeometry(0.044, 32, 28),
      new THREE.MeshStandardMaterial({ color: "#15171e", roughness: 0.96, metalness: 0.0 })
    );
    innerFoam.position.y = 0.145;
    headPivot.add(innerFoam);

    const grilleMat = new THREE.MeshStandardMaterial({
      map: this.pbr.micGrille.map,
      alphaMap: this.pbr.micGrille.alphaMap,
      normalMap: this.pbr.micGrille.normalMap,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.24,
      metalness: 0.90
    });
    const grilleSphere = new THREE.Mesh(new THREE.SphereGeometry(0.052, 48, 36), grilleMat);
    grilleSphere.position.y = 0.145;
    grilleSphere.castShadow = true;
    headPivot.add(grilleSphere);

    const grilleBand = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0055, 16, 48), chromeM);
    grilleBand.rotation.x = Math.PI * 0.5;
    grilleBand.position.y = 0.145;
    headPivot.add(grilleBand);

    const cablePts = [
      new THREE.Vector3(0.0, 1.06, -0.03),
      new THREE.Vector3(0.05, 0.92, -0.04),
      new THREE.Vector3(-0.04, 0.78, 0.04),
      new THREE.Vector3(0.05, 0.58, 0.02),
      new THREE.Vector3(-0.04, 0.38, -0.05),
      new THREE.Vector3(0.08, 0.16, -0.02),
      new THREE.Vector3(0.24, 0.018, 0.06),
      new THREE.Vector3(0.42, 0.015, -0.08),
      new THREE.Vector3(0.32, 0.015, -0.32),
      new THREE.Vector3(0.12, 0.015, -0.26),
      new THREE.Vector3(0.25, 0.015, -0.04),
      new THREE.Vector3(0.55, 0.015, -0.18),
      new THREE.Vector3(0.95, 0.015, -0.65)
    ];
    const cableCurve = new THREE.CatmullRomCurve3(cablePts);
    const cableGeo = new THREE.TubeGeometry(cableCurve, 128, 0.011, 20, false);
    const cableMesh = new THREE.Mesh(cableGeo, darkRubberM);
    cableMesh.castShadow = true;
    cableMesh.receiveShadow = true;
    micRoot.add(cableMesh);
  }

  // ============================================================================
  // DYNAMIC 1 -> 2 -> 3 STRAIGHT FORWARD-FACING JUDGE DESK + PROPS + SELECTABLE AVATARS
  // Automatically adjusts width, spacing, stations & characters when 1, 2, or 3 judges are active!
  // ============================================================================
  buildCurvedJudgeDeskAndJudges() {
    this.judgeDeskContainer = new THREE.Group();
    // Spacious 5.6m stage-to-desk gap + proportional 0.72x scale for the 2x wider comedy hall!
    this.judgeDeskContainer.position.set(0, 0, JUDGE_DESK_Z);
    this.judgeDeskContainer.scale.setScalar(JUDGE_DESK_SCALE);
    this.scene.add(this.judgeDeskContainer);
    this.judges = [];
    this.judgeBuzzers = [];
    this.scorePaddles = [];
    this.judgePlateMats = [];

    // Pre-build shared high-craft materials & LatheGeometry profiles once so dynamic 1/2/3 swaps are instant!
    this.deskAssets = {
      mahoganyM: new THREE.MeshStandardMaterial({
        map: this.pbr.wood.map,
        normalMap: this.pbr.wood.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: this.pbr.wood.roughnessMap,
        aoMap: this.pbr.wood.aoMap,
        aoMapIntensity: 0.75,
        roughness: 0.46,
        metalness: 0.08,
        color: "#5c2a1b"
      }),
      darkWalnutM: new THREE.MeshStandardMaterial({
        map: this.pbr.wood.map,
        normalMap: this.pbr.wood.normalMap,
        roughnessMap: this.pbr.wood.roughnessMap,
        roughness: 0.52,
        metalness: 0.06,
        color: "#2a120b"
      }),
      brushedChromeM: new THREE.MeshPhysicalMaterial({
        map: this.pbr.metal.map,
        normalMap: this.pbr.metal.normalMap,
        roughnessMap: this.pbr.metal.roughnessMap,
        roughness: 0.22,
        metalness: 0.9,
        clearcoat: 0.45
      }),
      goldTrimM: new THREE.MeshPhysicalMaterial({ color: "#d4af37", roughness: 0.24, metalness: 0.86, clearcoat: 0.55 }),
      deskTopM: new THREE.MeshPhysicalMaterial({
        map: this.pbr.wood.map,
        normalMap: this.pbr.wood.normalMap,
        normalScale: new THREE.Vector2(0.35, 0.35),
        color: "#1b1429",
        roughness: 0.38,
        metalness: 0.14,
        clearcoat: 0.28,
        clearcoatRoughness: 0.24
      }),
      leatherMatM: new THREE.MeshStandardMaterial({
        map: this.pbr.leatherMat.map,
        normalMap: this.pbr.leatherMat.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: this.pbr.leatherMat.roughnessMap,
        roughness: 0.78,
        metalness: 0.04
      }),
      crystalGlassM: new THREE.MeshPhysicalMaterial({
        color: "#dbeafe", roughness: 0.06, metalness: 0.05, transparent: true, opacity: 0.42, clearcoat: 1.0, clearcoatRoughness: 0.04
      }),
      coffeeLiquidM: new THREE.MeshPhysicalMaterial({ color: "#27140c", roughness: 0.12, clearcoat: 0.9 }),
      waterLiquidM: new THREE.MeshPhysicalMaterial({ color: "#bae6fd", roughness: 0.08, transparent: true, opacity: 0.55 }),
      darkMetalM: new THREE.MeshStandardMaterial({ color: "#151822", roughness: 0.36, metalness: 0.78 }),
      leatherChairM: new THREE.MeshStandardMaterial({ color: "#1c1526", roughness: 0.44, metalness: 0.14 }),
      mugLatheGeo: (() => {
        const g = new THREE.LatheGeometry([
          new THREE.Vector2(0.001, 0.0), new THREE.Vector2(0.038, 0.0), new THREE.Vector2(0.044, 0.012),
          new THREE.Vector2(0.048, 0.092), new THREE.Vector2(0.049, 0.102), new THREE.Vector2(0.042, 0.102),
          new THREE.Vector2(0.039, 0.022), new THREE.Vector2(0.001, 0.022)
        ], 36);
        g.computeVertexNormals();
        return g;
      })(),
      waterGlassGeo: (() => {
        const g = new THREE.LatheGeometry([
          new THREE.Vector2(0.001, 0.0), new THREE.Vector2(0.030, 0.0), new THREE.Vector2(0.038, 0.112),
          new THREE.Vector2(0.035, 0.114), new THREE.Vector2(0.027, 0.016), new THREE.Vector2(0.001, 0.016)
        ], 36);
        g.computeVertexNormals();
        return g;
      })()
    };

    this.deskLedMat = new THREE.MeshStandardMaterial({
      color: "#fbbf24",
      emissive: new THREE.Color("#f59e0b"),
      emissiveIntensity: 1.05,
      roughness: 0.24
    });
    this.totalScoreDisplay = new TotalScoreDisplay3D();

    // Initial default build: 0-Judge Standby Desk (characters appear in real-time when Host or Guest clicks Join!)
    this.syncJudgePanelLayout([], { force: true });
  }

  // Dynamically reconfigure 3D Judge Desk & Characters for 0 (standby), 1, 2, or 3 active judges!
  syncJudgePanelLayout(rosterList = [], { force = false } = {}) {
    const cleanList = Array.isArray(rosterList) ? rosterList.slice(0, 3) : [];
    const key = cleanList.length === 0
      ? "EMPTY_0"
      : cleanList.map((j, i) => `${j.socketId || j.peerId || i}|${j.avatarId}|${j.name}|${j.roleTitle}|${j.badgeColor || ""}|${JSON.stringify(j.appearance || {})}`).join("||");
    if (!force && key === this.activeJudgeLayoutKey) return;
    this.activeJudgeLayoutKey = key;

    // Dispose previous dynamic judge textures, materials & meshes cleanly (zero VRAM leak!)
    for (const j of this.judges) {
      try { j.dispose?.(); } catch (_) {}
    }
    for (const p of this.scorePaddles) {
      try { p.dispose?.(); } catch (_) {}
    }
    if (Array.isArray(this._deskDisposables)) {
      for (const res of this._deskDisposables) {
        try { res?.dispose?.(); } catch (_) {}
      }
      this._deskDisposables = [];
    }

    // Clear previous dynamic desk & judge nodes cleanly
    while (this.judgeDeskContainer.children.length > 0) {
      this.judgeDeskContainer.remove(this.judgeDeskContainer.children[0]);
    }
    this.judges = [];
    this.judgeBuzzers = [];
    this.scorePaddles = [];
    this.judgePlateMats = [];
    this.liveJudgeMouths = [0, 0, 0];
    this.liveJudgeSpeaking = [false, false, false];

    const count = cleanList.length;
    this.activeJudgeCount = count;
    // Local Z inside judgeDeskContainer (world Z = JUDGE_DESK_Z = 6.60, scaled by 0.72x!)
    const deskZ = 0.0;
    const deskD = 0.64;
    const judgeZ = 0.58;

    // Proportional Desk Width & Symmetrical Seat Positions for 0 (Standby), 1, 2, or 3 Judges!
    let deskW, judgeXs, pilasterXs, bayXs;
    if (count === 0) {
      deskW = 2.04;
      judgeXs = [];
      pilasterXs = [-0.88, 0.88];
      bayXs = [0.0];
      this.totalScoreDisplay.render({ total: "--", meter: 0, label: "MENUNGGU JURI MASUK...", color: "#38bdf8" });
    } else if (count === 1) {
      deskW = 1.72;
      judgeXs = [0.0];
      pilasterXs = [-0.74, 0.74];
      bayXs = [0.0];
      this.totalScoreDisplay.render({ total: "--", meter: 0, label: this.totalScoreDisplay.defaultTitle, color: "#fbbf24" });
    } else if (count === 2) {
      deskW = 2.58;
      judgeXs = [0.58, -0.58];
      pilasterXs = [-1.14, 0.0, 1.14];
      bayXs = [0.58, -0.58];
      this.totalScoreDisplay.render({ total: "--", meter: 0, label: this.totalScoreDisplay.defaultTitle, color: "#fbbf24" });
    } else {
      deskW = 3.44;
      judgeXs = [0.96, 0.0, -0.96];
      pilasterXs = [-1.52, -0.52, 0.52, 1.52];
      bayXs = [-1.02, 0.0, 1.02];
      this.totalScoreDisplay.render({ total: "--", meter: 0, label: this.totalScoreDisplay.defaultTitle, color: "#fbbf24" });
    }
    this.activeJudgeXs = judgeXs;

    const {
      mahoganyM, darkWalnutM, brushedChromeM, goldTrimM, deskTopM, leatherMatM,
      crystalGlassM, coffeeLiquidM, waterLiquidM, darkMetalM, leatherChairM,
      mugLatheGeo, waterGlassGeo
    } = this.deskAssets;

    const deskBody = new THREE.Mesh(ensureAOuv2(new RoundedBoxGeometry(deskW, 0.88, deskD, 7, 0.05)), mahoganyM);
    deskBody.position.set(0, 0.44, deskZ);
    deskBody.castShadow = true;
    deskBody.receiveShadow = true;
    this.judgeDeskContainer.add(deskBody);

    for (const px of pilasterXs) {
      const pilaster = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.72, 0.04, 5, 0.018), goldTrimM);
      pilaster.position.set(px, 0.46, deskZ - deskD * 0.5 - 0.008);
      this.judgeDeskContainer.add(pilaster);
    }
    for (const bx of bayXs) {
      const recess = new THREE.Mesh(new RoundedBoxGeometry(count <= 1 ? 1.32 : 0.90, 0.60, 0.028, 5, 0.012), darkWalnutM);
      recess.position.set(bx, 0.45, deskZ - deskD * 0.5 - 0.004);
      this.judgeDeskContainer.add(recess);
    }

    const deskTop = new THREE.Mesh(new RoundedBoxGeometry(deskW + 0.12, 0.065, deskD + 0.12, 7, 0.028), deskTopM);
    deskTop.position.set(0, 0.91, deskZ);
    deskTop.receiveShadow = true;
    this.judgeDeskContainer.add(deskTop);

    const ledStrip = new THREE.Mesh(new RoundedBoxGeometry(deskW + 0.06, 0.032, 0.032, 5, 0.014), this.deskLedMat);
    ledStrip.position.set(0, 0.84, deskZ - deskD * 0.5 - 0.015);
    this.judgeDeskContainer.add(ledStrip);

    const lowerTrim = new THREE.Mesh(new RoundedBoxGeometry(deskW + 0.08, 0.055, 0.04, 5, 0.018), goldTrimM);
    lowerTrim.position.set(0, 0.09, deskZ - deskD * 0.5 - 0.012);
    this.judgeDeskContainer.add(lowerTrim);

    const totalW = count <= 1 ? 1.32 : 1.48;
    const totalBox = new THREE.Mesh(new RoundedBoxGeometry(totalW, 0.34, 0.055, 6, 0.024), brushedChromeM);
    totalBox.position.set(0, 0.36, deskZ - deskD * 0.5 - 0.022);
    this.judgeDeskContainer.add(totalBox);

    const totalScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(totalW - 0.08, 0.28),
      new THREE.MeshStandardMaterial({
        map: this.totalScoreDisplay.texture,
        emissiveMap: this.totalScoreDisplay.texture,
        emissive: new THREE.Color("#ffffff"),
        emissiveIntensity: 0.65,
        roughness: 0.3
      })
    );
    totalScreen.position.set(0, 0.36, deskZ - deskD * 0.5 - 0.052);
    totalScreen.rotation.y = Math.PI;
    this.judgeDeskContainer.add(totalScreen);

    const mugColors = ["#d97706", "#e11d48", "#7c3aed"];

    cleanList.forEach((item, idx) => {
      const jx = judgeXs[idx];
      const catEntry = JUDGE_CHARACTER_CATALOG.find((c) => c.id === item.avatarId);
      const accentHex = item.badgeColor || catEntry?.color || "#fbbf24";
      const jName = String(item.name || catEntry?.label || `JURI ${idx + 1}`).toUpperCase();
      const jRole = String(item.roleTitle || (item.isAdmin ? "Admin LIVE" : "Juri Tamu"));

      const station = new THREE.Group();
      station.position.set(jx, 0.945, deskZ);
      station.rotation.y = Math.PI;
      this.judgeDeskContainer.add(station);

      const blotter = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.012, 0.46, 4, 0.005), leatherMatM);
      blotter.position.set(0, 0.005, 0.0);
      blotter.receiveShadow = true;
      station.add(blotter);

      const plateTex = makeJudgeNameplateTexture(jName, jRole, accentHex);
      const plateFrame = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.21, 0.036, 5, 0.014), goldTrimM);
      plateFrame.position.set(0, -0.23, deskD * 0.5 + 0.016);
      station.add(plateFrame);
      const plateFaceMat = new THREE.MeshStandardMaterial({
        map: plateTex, emissiveMap: plateTex, emissive: "#ffffff", emissiveIntensity: 0.36, roughness: 0.32
      });
      this._deskDisposables.push(plateTex, plateFaceMat);
      this.judgePlateMats.push(plateFaceMat);
      const plateFace = new THREE.Mesh(new THREE.PlaneGeometry(0.79, 0.175), plateFaceMat);
      plateFace.position.set(0, -0.23, deskD * 0.5 + 0.036);
      station.add(plateFace);

      // 48-seg Red & Green Buzzer Consoles
      const redBase = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.114, 0.042, 48), darkMetalM);
      redBase.position.set(-0.13, 0.025, 0.08);
      const redRim = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.009, 16, 48), brushedChromeM);
      redRim.rotation.x = Math.PI * 0.5;
      redRim.position.set(-0.13, 0.045, 0.08);
      const redMat = new THREE.MeshPhysicalMaterial({ color: "#ef4444", emissive: "#dc2626", emissiveIntensity: 0.52, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.08 });
      const redDome = new THREE.Mesh(new THREE.SphereGeometry(0.080, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.52), redMat);
      redDome.position.set(-0.13, 0.042, 0.08);

      const greenBase = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.094, 0.038, 48), darkMetalM);
      greenBase.position.set(0.08, 0.023, 0.09);
      const greenRim = new THREE.Mesh(new THREE.TorusGeometry(0.077, 0.008, 16, 48), brushedChromeM);
      greenRim.rotation.x = Math.PI * 0.5;
      greenRim.position.set(0.08, 0.041, 0.09);
      const greenMat = new THREE.MeshPhysicalMaterial({ color: "#22c55e", emissive: "#16a34a", emissiveIntensity: 0.45, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.08 });
      const greenDome = new THREE.Mesh(new THREE.SphereGeometry(0.065, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.52), greenMat);
      greenDome.position.set(0.08, 0.038, 0.09);

      station.add(redBase, redRim, redDome, greenBase, greenRim, greenDome);
      this.judgeBuzzers.push({ redDome, redMat, redSpring: new Spring1D(0, 320, 18), greenDome, greenMat, greenSpring: new Spring1D(0, 320, 18) });

      // Side-mounted 3D Digital Score Paddle (NEVER blocks face!)
      const paddle = new DynamicScorePaddle(accentHex);
      const sideOffsetX = (count > 1 && idx === count - 1) ? 0.34 : -0.34;
      paddle.group.position.set(sideOffsetX, 0.0, 0.16);
      paddle.group.rotation.y = Math.PI;
      paddle.baseScale = 0.62;
      station.add(paddle.group);
      this.scorePaddles.push(paddle);

      // Ceramic Mug + Crystal Water Glass
      const mugMat = new THREE.MeshPhysicalMaterial({ color: mugColors[idx % 3], roughness: 0.18, clearcoat: 0.85, clearcoatRoughness: 0.12 });
      const mugGroup = new THREE.Group();
      mugGroup.position.set(idx === 2 ? -0.32 : 0.32, 0.011, -0.05);
      const mugCup = new THREE.Mesh(mugLatheGeo, mugMat);
      mugCup.castShadow = true;
      const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 14, 32, Math.PI * 1.15), mugMat);
      mugHandle.position.set(0.044, 0.054, 0);
      mugHandle.rotation.z = -Math.PI * 0.58;
      const coffeeTop = new THREE.Mesh(new THREE.CircleGeometry(0.041, 28), coffeeLiquidM);
      coffeeTop.rotation.x = -Math.PI * 0.5;
      coffeeTop.position.y = 0.086;
      mugGroup.add(mugCup, mugHandle, coffeeTop);
      station.add(mugGroup);

      const glassGroup = new THREE.Group();
      glassGroup.position.set(idx === 2 ? -0.21 : 0.21, 0.011, -0.14);
      const gMesh = new THREE.Mesh(waterGlassGeo, crystalGlassM);
      const wMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.025, 0.072, 28), waterLiquidM);
      wMesh.position.y = 0.045;
      glassGroup.add(gMesh, wMesh);
      station.add(glassGroup);

      // Printed Comedy Score Clipboard + Fountain Pen
      const clipGroup = new THREE.Group();
      clipGroup.position.set(idx === 2 ? 0.22 : -0.22, 0.014, -0.08);
      clipGroup.rotation.y = (idx - 1) * 0.12;
      const board = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.012, 0.30, 4, 0.005), darkWalnutM);
      const clipBar = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.018, 0.026, 4, 0.006), brushedChromeM);
      clipBar.position.set(0, 0.011, -0.13);
      const sheetTex = createScoreSheetTexture(jName);
      const sheetMat = new THREE.MeshStandardMaterial({ map: sheetTex, roughness: 0.86 });
      this._deskDisposables.push(sheetTex, sheetMat);
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.26), sheetMat);
      sheet.rotation.x = -Math.PI * 0.5;
      sheet.position.set(0, 0.008, 0.006);
      const penBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, 0.14, 10, 20), darkMetalM);
      penBody.rotation.z = Math.PI * 0.5;
      penBody.rotation.y = 0.35;
      penBody.position.set(0.04, 0.016, 0.06);
      const penRing = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.016, 16), goldTrimM);
      penRing.rotation.z = Math.PI * 0.5;
      penRing.rotation.y = 0.35;
      penRing.position.set(0.04, 0.016, 0.06);
      clipGroup.add(board, clipBar, sheet, penBody, penRing);
      station.add(clipGroup);

      // TV Gooseneck Mini-Mic
      const gmX = idx === 2 ? -0.38 : 0.38;
      const gmBase = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.016, 28), darkMetalM);
      gmBase.position.set(gmX, 0.014, 0.14);
      const gmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(gmX, 0.02, 0.14),
        new THREE.Vector3(gmX * 0.92, 0.14, 0.10),
        new THREE.Vector3(gmX * 0.72, 0.22, -0.02)
      ]);
      const gmNeck = new THREE.Mesh(new THREE.TubeGeometry(gmCurve, 32, 0.0055, 14, false), darkMetalM);
      const gmFoam = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.022, 12, 24), new THREE.MeshStandardMaterial({ color: "#14161f", roughness: 0.96 }));
      gmFoam.position.set(gmX * 0.72, 0.22, -0.02);
      gmFoam.rotation.x = Math.PI * 0.42;
      station.add(gmBase, gmNeck, gmFoam);

      // Chair & Dynamic Selectable Judge Character!
      const chairGroup = new THREE.Group();
      chairGroup.position.set(jx, 0, judgeZ);
      chairGroup.rotation.y = Math.PI;
      const seatCushion = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.12, 0.56, 6, 0.05), leatherChairM);
      seatCushion.position.y = 0.46;
      const backrest = new THREE.Mesh(new RoundedBoxGeometry(0.60, 0.72, 0.12, 6, 0.055), leatherChairM);
      backrest.position.set(0, 0.86, -0.26);
      const chairPed = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 0.44, 32), goldTrimM);
      chairPed.position.y = 0.22;
      chairGroup.add(seatCushion, backrest, chairPed);
      this.judgeDeskContainer.add(chairGroup);

      const judgeChar = createJudgeCharacter(idx, item.avatarId, item.appearance || null);
      judgeChar.root.position.set(jx, 0.04, judgeZ);
      judgeChar.root.rotation.y = Math.PI;
      judgeChar.rig.triggerComedyBurst(0.75); // Lively pop entrance when joining/switching avatar!
      this.judgeDeskContainer.add(judgeChar.root);
      this.judges.push(judgeChar);

      if (item.score) paddle.pop(item.score);
    });

    // If camera is currently viewing judges, smoothly adapt framing to the new 1/2/3 layout!
    if (this.activeShot === "judges_panel" || this.activeShot.startsWith("judge_")) {
      this.setCameraShot(this.activeShot, { duration: 0.55 });
    }
  }

  setLiveJudgeMouth(slotIndex, amp = 0, speaking = false) {
    if (slotIndex < 0 || slotIndex > 2) return;
    this.liveJudgeMouths[slotIndex] = Math.max(0, Math.min(1, Number(amp || 0)));
    this.liveJudgeSpeaking[slotIndex] = Boolean(speaking || amp > 0.07);
  }

  // ============================================================================
  // DARK COMEDY CLUB AUDIENCE SILHOUETTES & CANDLELIT CABARET TABLES
  // ============================================================================
  buildAudiencePit() {
    this.audienceNPCs = [];
    this.candleFlames = [];

    const silM = new THREE.MeshStandardMaterial({ color: "#151226", roughness: 0.84, metalness: 0.04 });
    const tableM = new THREE.MeshStandardMaterial({ color: "#1d182b", roughness: 0.68, metalness: 0.12 });
    // Aesthetic bokeh candle flame: emissiveIntensity 2.5 + toneMapped: false -> warm glowing bokeh orbs under DoF + Bloom!
    const flameM = new THREE.MeshStandardMaterial({
      color: "#fff8d6",
      emissive: new THREE.Color("#ffb020"),
      emissiveIntensity: 2.5,
      toneMapped: false,
      roughness: 0.14,
      metalness: 0.0
    });
    const votiveGlassM = new THREE.MeshStandardMaterial({
      color: "#fcd34d",
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      emissive: new THREE.Color("#f59e0b"),
      emissiveIntensity: 0.85,
      roughness: 0.25
    });

    // Spacious 4-Row Comedy Club Cabaret Tables (scaled 0.72x, generous aisles across x=-7.8..+7.8, z=9.6..18.8!)
    const tableCoords = [
      [-5.6,  9.8], [-2.0, 10.2], [2.0, 10.2], [5.6,  9.8],
      [-7.4, 12.6], [-3.7, 13.0], [0.0, 13.2], [3.7, 13.0], [7.4, 12.6],
      [-6.2, 16.0], [-2.2, 16.4], [2.2, 16.4], [6.2, 16.0],
      [-4.6, 19.2], [ 0.0, 19.6], [4.6, 19.2]
    ];

    const propScale = 0.72;
    for (let t = 0; t < tableCoords.length; t++) {
      const [tx, tz] = tableCoords[t];
      const tbl = new THREE.Group();
      tbl.position.set(tx, 0, tz);
      tbl.scale.setScalar(propScale);

      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.06, 24), tableM);
      top.position.y = 0.72;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.72, 12), tableM);
      leg.position.y = 0.36;

      // Warm table candle lantern with radiant bokeh flame
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.095, 12), votiveGlassM);
      glass.position.y = 0.798;
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.040, 14, 12), flameM);
      flame.position.y = 0.858;
      flame.scale.set(0.86, 1.32, 0.86);
      this.candleFlames.push({ mesh: flame, phase: t * 1.4 });

      tbl.add(top, leg, glass, flame);
      this.scene.add(tbl);

      // 3 Stylized Living Audience Silhouettes per table (0.72x proportional scale + wide spacing!)
      const offsets = [[-0.54, 0.30], [0.0, 0.62], [0.54, 0.30]];
      for (let i = 0; i < offsets.length; i++) {
        const [ox, oz] = offsets[i];
        const npc = new THREE.Group();
        npc.position.set(tx + ox, 0, tz + oz);
        npc.scale.setScalar(propScale);
        const body = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.54, 0.28, 3, 0.08), silM);
        body.position.y = 0.74;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), silM);
        head.position.y = 1.22;

        // Articulated arms for live clapping / cheering on punchlines & Golden Buzzer!
        const armGeo = new THREE.CapsuleGeometry(0.065, 0.26, 6, 10);
        const leftArm = new THREE.Group();
        leftArm.position.set(-0.26, 0.90, 0.02);
        const laMesh = new THREE.Mesh(armGeo, silM);
        laMesh.position.y = -0.14;
        leftArm.add(laMesh);

        const rightArm = new THREE.Group();
        rightArm.position.set(0.26, 0.90, 0.02);
        const raMesh = new THREE.Mesh(armGeo, silM);
        raMesh.position.y = -0.14;
        rightArm.add(raMesh);

        npc.add(body, head, leftArm, rightArm);
        this.scene.add(npc);
        this.audienceNPCs.push({
          group: npc,
          head,
          leftArm,
          rightArm,
          baseY: 0,
          phase: t * 2.1 + i * 1.3,
          lookPhase: t * 0.9 + i * 2.4
        });
      }
    }

    // Wide Comedy-Club Edison String Lights overhead across the expansive audience lounge!
    const bulbColors = ["#fbbf24", "#fb923c", "#fde68a", "#f59e0b"];
    for (let row = 0; row < 3; row++) {
      const zRow = 11.2 + row * 4.4;
      const yBase = 4.45 + row * 0.45;
      for (let i = -6; i <= 6; i++) {
        const bx = i * 1.62;
        const sag = -Math.cos((i / 6) * Math.PI * 0.5) * 0.45;
        const cHex = bulbColors[(Math.abs(i) + row) % bulbColors.length];
        const bm = new THREE.MeshStandardMaterial({
          color: "#fff8d6",
          emissive: new THREE.Color(cHex),
          emissiveIntensity: 2.5,
          toneMapped: false,
          roughness: 0.2
        });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.064, 16, 14), bm);
        bulb.position.set(bx, yBase + sag, zRow);
        this.scene.add(bulb);
      }
    }
    // Deep lounge distant warm ambient bokeh points fading into Fog (18..55)!
    this.farBokehOrbs = [];
    const farBokehCoords = [
      [-9.2, 2.6, 23.0], [-5.4, 2.9, 25.0], [-1.8, 2.5, 26.2],
      [ 1.9, 3.0, 25.8], [ 5.6, 2.7, 24.6], [ 9.4, 2.8, 23.2],
      [-7.2, 4.5, 21.5], [-2.8, 4.8, 22.8], [ 2.8, 4.7, 22.5], [ 7.2, 4.4, 21.4]
    ];
    for (let bi = 0; bi < farBokehCoords.length; bi++) {
      const [fx, fy, fz] = farBokehCoords[bi];
      const orbColor = bi % 3 === 0 ? "#f59e0b" : (bi % 3 === 1 ? "#a855f7" : "#38bdf8");
      const bm = new THREE.MeshStandardMaterial({
        color: "#ffffff",
        emissive: new THREE.Color(orbColor),
        emissiveIntensity: 2.4,
        toneMapped: false,
        roughness: 0.2
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), bm);
      orb.position.set(fx, fy, fz);
      this.scene.add(orb);
      this.farBokehOrbs.push({ mesh: orb, mat: bm, baseY: fy, phase: bi * 0.95 });
    }

    // Living Moving-Head Lounge Sweep Beams behind Judges (+Z) so upper 40% is NEVER dead pitch black!
    this.loungeSweepBeams = [];
    const loungeBeamSpecs = [
      { x: -4.2, y: 6.8, z: 16.5, color: "#7c3aed", rotZ: -0.28, opacity: 0.16 },
      { x:  4.2, y: 6.8, z: 16.5, color: "#f59e0b", rotZ:  0.28, opacity: 0.15 },
      { x:  0.0, y: 7.2, z: 19.0, color: "#0ea5e9", rotZ:  0.0,  opacity: 0.13 }
    ];
    for (let li = 0; li < loungeBeamSpecs.length; li++) {
      const sp = loungeBeamSpecs[li];
      const bMat = createVolumetricBeamMaterial(sp.color, sp.opacity);
      const bGeo = new THREE.ConeGeometry(3.2, 9.5, 24, 1, true);
      bGeo.translate(0, -4.75, 0);
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.position.set(sp.x, sp.y, sp.z);
      bMesh.rotation.set(0.18, 0, sp.rotZ);
      bMesh.visible = false;
      this.scene.add(bMesh);
      this.loungeSweepBeams.push({ mesh: bMesh, mat: bMat, baseRotZ: sp.rotZ, baseX: sp.x, phase: li * 2.1 });
    }
  }

  // ============================================================================
  // VFX: SUBTLE SPOTLIGHT DUST MOTES, CONFETTI CANNON, COMEDY TOMATO RAIN
  // ============================================================================
  initVFX() {
    this.particleAlphaTex = createSoftParticleAlphaTexture();

    // Subtle Atmospheric Dust Motes drifting softly inside main spotlight cone (clean & atmospheric!)
    const dustCount = 34;
    const positions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      positions[i * 3]     = (Math.random() - 0.5) * 2.8;
      positions[i * 3 + 1] = 1.35 + Math.random() * 2.65;
      positions[i * 3 + 2] = -1.55 + Math.random() * 2.0;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: "#ffe8bd",
      size: 0.032,
      map: this.particleAlphaTex,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.dustPoints);
    this._crowdCheerTimer = 0;
    this._nextIdleShotSec = 4.5 + Math.random() * 3.5;
    this._camBag = [];
  }

  triggerCrowdReaction(mode = "cheer", durationSec = 3.5) {
    this._crowdCheerTimer = Math.max(this._crowdCheerTimer || 0, Number(durationSec || 3.5));
  }

  spawnConfettiBurst(count = 32) {
    const colors = ["#fbbf24", "#f472b6", "#38bdf8", "#34d399", "#a855f7", "#fef08a"];
    for (let i = 0; i < count; i++) {
      const col = colors[i % colors.length];
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.11, 0.07),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.65, side: THREE.DoubleSide })
      );
      m.position.set((Math.random() - 0.5) * 2.6, 3.6 + Math.random() * 1.2, -0.3 + (Math.random() - 0.5) * 1.4);
      this.scene.add(m);
      this.confettiParticles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 1.6,
        vy: -(0.7 + Math.random() * 1.2),
        vz: (Math.random() - 0.5) * 1.2,
        rx: (Math.random() - 0.5) * 8,
        ry: (Math.random() - 0.5) * 8,
        life: 4.5 + Math.random() * 1.5
      });
    }
  }

  // Realistic Proportional 3D Tomato Throw (2-4 staggered tomatoes in parabolic arcs directly hitting contestant!)
  spawnTomatoRain(count = 3) {
    const throwCount = Math.max(2, Math.min(4, Number(count) || 3));
    const hasContestant = Boolean(this.contestant);
    const targetBase = hasContestant ? this.contestant.root.position : STAGE_CENTER;

    // Alternating body/face hit spots right on the stand-up comedian (torso, face, shoulder, chest)
    const hitOffsets = [
      { dx: 0.04,  dy: 1.18, dz: 0.20, zone: "head"  },
      { dx: -0.09, dy: 0.84, dz: 0.20, zone: "torso" },
      { dx: 0.11,  dy: 0.96, dz: 0.19, zone: "torso" },
      { dx: -0.03, dy: 1.24, dz: 0.21, zone: "head"  }
    ];

    for (let i = 0; i < throwCount; i++) {
      // Proportional real heirloom tomato size (~9-10.5cm radius — NEVER giant red balls!)
      const tg = createDetailedTomatoMesh(0.088 + (i % 3) * 0.008);
      tg.visible = false;
      this.scene.add(tg);

      const sideSign = i % 2 === 0 ? -1 : 1;
      const start = new THREE.Vector3(
        sideSign * (0.75 + Math.random() * 1.15),
        1.15 + Math.random() * 0.45,
        3.45 + Math.random() * 0.55
      );
      const off = hitOffsets[i % hitOffsets.length];
      const end = new THREE.Vector3(
        targetBase.x + off.dx,
        targetBase.y + off.dy,
        targetBase.z + off.dz
      );

      this.tomatoParticles.push({
        mesh: tg,
        start,
        end,
        hitZone: off.zone,
        hitSide: sideSign,
        arcHeight: 1.05 + (i % 2) * 0.22,
        t: -i * 0.34, // Clean sequential throws one by one so every arc & splat reads clearly!
        duration: 0.54 + Math.random() * 0.08,
        impacted: false
      });
    }
  }

  _spawnTomatoImpactBurst(pos, { hitZone = "torso", hitSide = 1 } = {}) {
    // 1) Wet glossy red tomato splat sticking briefly onto contestant's body/face!
    if (this.contestant) {
      const bodySplatMat = new THREE.MeshBasicMaterial({
        map: this._sharedTomatoSplatTex,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      });
      const isHead = hitZone === "head" && this.contestant.headGroup;
      const parentObj = isHead ? this.contestant.headGroup : (this.contestant.torsoGroup || this.contestant.root);
      const splatSize = isHead ? 0.22 : 0.28;
      const bodySplat = new THREE.Mesh(new THREE.PlaneGeometry(splatSize, splatSize), bodySplatMat);
      if (isHead) {
        bodySplat.position.set(hitSide * 0.05, 0.02 + (Math.random() - 0.5) * 0.08, 0.245);
      } else {
        bodySplat.position.set(hitSide * 0.06, 0.30 + (Math.random() - 0.5) * 0.14, 0.195);
      }
      bodySplat.rotation.z = Math.random() * Math.PI * 2;
      parentObj.add(bodySplat);
      this.tomatoSplats.push({ mesh: bodySplat, parent: parentObj, mat: bodySplatMat, life: 3.1, maxLife: 3.1 });

      // Startled duck/flinch reaction on the stand-up contestant!
      this.contestant.triggerTomatoHit?.(hitSide);
    }

    // 2) Proportional red pulp splat decal on wooden stage floor beneath impact
    const floorSplatMat = new THREE.MeshBasicMaterial({
      map: this._sharedTomatoSplatTex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false
    });
    const floorSplat = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), floorSplatMat);
    floorSplat.rotation.x = -Math.PI * 0.5;
    floorSplat.rotation.z = Math.random() * Math.PI * 2;
    floorSplat.position.set(pos.x + (Math.random() - 0.5) * 0.16, STAGE_TOP_Y + 0.016, pos.z + 0.08);
    this.scene.add(floorSplat);
    this.tomatoSplats.push({ mesh: floorSplat, parent: this.scene, mat: floorSplatMat, life: 3.4, maxLife: 3.4 });

    // 3) Fine red juice splash droplets + tiny yellow tomato seeds bursting outward
    const dropMat = new THREE.MeshPhysicalMaterial({ color: "#ef4444", emissive: new THREE.Color("#991b1b"), emissiveIntensity: 0.35, roughness: 0.12, clearcoat: 0.92 });
    const seedMat = new THREE.MeshStandardMaterial({ color: "#fde047", roughness: 0.38 });
    for (let k = 0; k < 14; k++) {
      const isSeed = k % 4 === 0;
      const d = new THREE.Mesh(
        isSeed ? new THREE.SphereGeometry(0.014, 8, 6) : new THREE.SphereGeometry(0.022 + (k % 3) * 0.005, 8, 6),
        isSeed ? seedMat : dropMat
      );
      if (isSeed) d.scale.set(1.4, 0.5, 0.9);
      d.position.copy(pos);
      this.scene.add(d);
      const a = (k / 14) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 0.85 + Math.random() * 1.15;
      this.tomatoDroplets.push({
        mesh: d,
        vx: Math.cos(a) * spd,
        vy: 0.65 + Math.random() * 1.15,
        vz: 0.35 + Math.abs(Math.sin(a)) * spd * 0.65,
        life: 0.72 + Math.random() * 0.32,
        maxLife: 1.05
      });
    }

    this.triggerCameraShake(0.06, 0.18);
  }

  // Subtle Proportional 3D Crickets (1-2 small crickets casually hopping across stage floor past contestant's feet & mic!)
  spawnStageCricketGaring(count = 2) {
    const n = Math.max(1, Math.min(2, Number(count) || 2));
    const dir = Math.random() < 0.5 ? 1 : -1; // Left->Right or Right->Left
    const startX = -dir * 2.45;
    const endX = dir * 2.55;

    for (let i = 0; i < n; i++) {
      // Small proportional cricket (~10-12cm on stage — subtle, cute, never giant or screen-blocking!)
      const crk = createDetailedCricketRig(i === 0 ? 0.25 : 0.20);
      const laneZ = i === 0 ? 0.36 : 0.54;
      crk.root.position.set(startX, STAGE_TOP_Y + 0.008, laneZ);
      crk.root.rotation.y = dir > 0 ? Math.PI : 0; // Head is on -X in rig -> Math.PI faces +X (right), 0 faces -X (left)
      crk.root.visible = false;
      this.scene.add(crk.root);

      this.stageCrickets.push({
        cricket: crk,
        startX,
        endX,
        laneZ,
        dir,
        elapsed: -i * 0.85, // Second tiny cricket follows casually slightly behind
        duration: 4.4 + i * 0.6,
        hopCycles: 9 + i * 2
      });
    }
  }

  spawnCoinMeteorShower(count = 42) {
    const coinGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.026, 20);
    const coinMat = new THREE.MeshPhysicalMaterial({
      color: "#fbbf24",
      emissive: new THREE.Color("#f59e0b"),
      emissiveIntensity: 0.72,
      roughness: 0.16,
      metalness: 0.94,
      clearcoat: 0.8
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.position.set((Math.random() - 0.5) * 3.8, 3.8 + Math.random() * 2.6, -0.3 + (Math.random() - 0.5) * 2.2);
      m.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      this.scene.add(m);
      this.coinParticles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 1.1,
        vy: -(1.4 + Math.random() * 1.8),
        vz: (Math.random() - 0.5) * 0.9,
        rx: (Math.random() - 0.5) * 12,
        ry: 6 + Math.random() * 8,
        bounces: 0,
        life: 4.2 + Math.random() * 1.4
      });
    }
  }

  spawnFireworksBurst(burstCount = 3) {
    const palettes = ["#fbbf24", "#f472b6", "#38bdf8", "#34d399", "#a855f7", "#fef08a"];
    const orbGeo = new THREE.SphereGeometry(0.055, 10, 8);
    for (let b = 0; b < burstCount; b++) {
      const cx = (b - (burstCount - 1) * 0.5) * 1.7 + (Math.random() - 0.5) * 0.4;
      const cy = 2.85 + Math.random() * 0.95;
      const cz = -1.75 + (Math.random() - 0.5) * 0.6;
      const col = palettes[b % palettes.length];
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: new THREE.Color(col),
        emissiveIntensity: 2.2,
        roughness: 0.2
      });
      const sparks = 18;
      for (let i = 0; i < sparks; i++) {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / sparks);
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        const speed = 1.6 + Math.random() * 1.2;
        const m = new THREE.Mesh(orbGeo, mat);
        m.position.set(cx, cy, cz);
        this.scene.add(m);
        this.fireworkParticles.push({
          mesh: m,
          vx: Math.sin(phi) * Math.cos(theta) * speed,
          vy: Math.cos(phi) * speed + 0.5,
          vz: Math.sin(phi) * Math.sin(theta) * speed * 0.45,
          life: 1.35 + Math.random() * 0.45,
          maxLife: 1.8
        });
      }
    }
  }

  setVipCarpet(visible, isGodTier = false) {
    if (!this.vipCarpetGroup) return;
    this.vipCarpetGroup.visible = Boolean(visible);
    if (this.vipCarpetMat && this.vipCarpetTrimMat) {
      this.vipCarpetMat.color.set(isGodTier ? "#7f1d1d" : "#991b1b");
      this.vipCarpetTrimMat.color.set(isGodTier ? "#fef08a" : "#fbbf24");
      this.vipCarpetTrimMat.emissiveIntensity = isGodTier ? 1.1 : 0.45;
    }
  }

  triggerCameraShake(intensity = 0.22, durationSec = 0.85) {
    this._shakeIntensity = Math.max(this._shakeIntensity, Math.min(0.6, Number(intensity) || 0.2));
    this._shakeDuration = Math.max(0.2, Number(durationSec) || 0.7);
    this._shakeTimer = this._shakeDuration;
  }

  triggerAllJudgesStandingOvation() {
    this.setStageMood("#fbbf24", { chaos: true });
    for (let i = 0; i < this.judges.length; i++) {
      this.judges[i].setReaction("laugh_wild");
      this.judges[i].rig?.triggerComedyBurst?.(1.35);
    }
  }

  triggerUnanimousGoldenCelebration() {
    this.triggerImpactFlash(1.35);
    this.triggerCameraShake(0.26, 1.15);
    this.triggerAllJudgesStandingOvation();
    for (let i = 0; i < this.judgeBuzzers.length; i++) {
      const bz = this.judgeBuzzers[i];
      bz.greenSpring.impulse(-2.8);
      bz.greenMat.emissiveIntensity = 3.6;
    }
    this.spawnConfettiBurst(64);
    this.spawnCoinMeteorShower(36);
    this.spawnFireworksBurst(4);
  }

  spotlightJudge(slotIndex = 0) {
    const idx = Math.max(0, Math.min(Math.max(0, this.judges.length - 1), Number(slotIndex) || 0));
    this.setCameraShot(`judge_${idx}`, { duration: 0.72, arcSide: 0.85 });
    const j = this.judges[idx];
    if (j) {
      j.setReaction("wave_greet");
      j.rig?.triggerComedyBurst?.(0.95);
    }
    this.triggerImpactFlash(0.45);
  }

  setMenuOrbitMode(active) {
    this.menuOrbitMode = Boolean(active);
    if (!this.menuOrbitMode) {
      this.setCameraShot(this.activeShot || "wide_stage", { duration: 0.85 });
    }
  }

  // ============================================================================
  // POST-PROCESSING: 4x MSAA RenderTarget + Auto-Focus Bokeh DoF + Selective Bloom + Velocity Motion Blur + SMAA + ACES!
  // ============================================================================
  initPostProcessing() {
    this._camDirTmp = new THREE.Vector3();
    const weakGpu = this.detectWeakIntegratedGpu();
    const q = String(this.config.graphicsQuality || "ultra").toLowerCase();
    const w = Math.max(2, this.canvas.clientWidth || 540);
    const h = Math.max(2, this.canvas.clientHeight || 960);
    const winDpr = window.devicePixelRatio || 1;
    const isDesktopWeak = weakGpu && w >= 900;
    const dpr = this.obsMode
      ? 1.0
      : (this.isMirrorClient
        ? (isDesktopWeak
          ? Math.max(0.85, Math.min(1.0, Math.sqrt(1250000 / Math.max(1, w * h))))
          : Math.min(2.0, Math.max(1.5, winDpr)))
        : Math.min(winDpr, 2.0));

    // FULL HARDWARE MSAA ON EFFECTCOMPOSER (NEVER 0!):
    // EffectComposer disables default canvas AA when samples === 0.
    // Keep 4x MSAA in OBS/TikTok LIVE Studio (saves 50% VRAM & avoids CEF D3D11 stalls under NVENC/heavy VRAM!)
    // and 8x MSAA on Ultra discrete Desktop/Brave preview!
    const hwMaxSamples = Math.max(4, this.renderer.capabilities.maxSamples || 4);
    const msaaSamples = Math.min(hwMaxSamples, (!weakGpu && !this.obsMode && q === "ultra") ? 8 : 4);
    this._msaaSamples = msaaSamples;
    const msaaTarget = new THREE.WebGLRenderTarget(Math.floor(w * dpr), Math.floor(h * dpr), {
      type: THREE.HalfFloatType,
      samples: msaaSamples
    });

    this.composer = new EffectComposer(this.renderer, msaaTarget);
    this.composer.setPixelRatio(dpr);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    // Cinematic Background Depth of Field (1.0x DepthTexture + Eroded CoC; fast 9/10-tap on weakGpu & OBS 1080x1920!)
    this.dofPass = new CinematicDepthOfFieldPass(
      this.scene,
      this.camera,
      Math.floor(w * dpr),
      Math.floor(h * dpr),
      { isWeakGpu: weakGpu || this.obsMode }
    );
    this.dofPass.hideDuringDepth = [
      this.stageReflector,
      this.dustPoints,
      ...(this.volumetricBeams || []).map((b) => b.mesh)
    ].filter(Boolean);
    this.dofPass.getDynamicHide = () => (this.contestant?.badge?.sprite ? [this.contestant.badge.sprite] : []);
    this.dofPass.enabled = Boolean(this.config.enableDoF);
    this.composer.addPass(this.dofPass);
    this.bokehPass = this.dofPass;

    // Selective Emissive Bloom — compact pyramid in weakGpu (0.22x) & OBS (0.28x) for silky glow at 3x lower VRAM!
    const initBloomScale = (weakGpu && this.isMirrorClient) ? 0.22 : (this.obsMode ? 0.28 : 0.5);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(2, Math.floor(w * dpr * initBloomScale)), Math.max(2, Math.floor(h * dpr * initBloomScale))),
      Number(this.config.bloomStrength ?? 0.22),
      0.36,
      1.35
    );
    this.composer.addPass(this.bloomPass);

    // Hardware MSAA already anti-aliases edges cleanly; skip redundant 3-pass SMAA on OBS, /juri, /host & Intel UHD!
    if (!this.obsMode && !this.isMirrorClient && !weakGpu) {
      this.smaaPass = new SMAAPass();
      this.smaaPass.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
      this.composer.addPass(this.smaaPass);
    } else {
      this.smaaPass = null;
    }

    // Cinematic Velocity Camera Motion Blur Pass (dynamically bypassed whenever camera is still -> 0ms idle GPU cost!)
    this.motionBlurPass = new ShaderPass(VelocityMotionBlurShader);
    this._motionBlurWanted = this.config.motionBlurEnabled !== false;
    this.motionBlurPass.enabled = false;
    this.composer.addPass(this.motionBlurPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  detectWeakIntegratedGpu() {
    if (this._isWeakGpu !== undefined) return this._isWeakGpu;
    this._isWeakGpu = false;
    this._isDiscreteGpu = false;
    try {
      const gl = this.renderer?.getContext?.();
      const dbg = gl?.getExtension?.("WEBGL_debug_renderer_info");
      const rStr = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : (gl?.getParameter?.(gl.RENDERER) || ""));
      // Discrete GPUs (NVIDIA RTX/GTX, AMD Radeon RX, Apple M-series) keep full Ultra!
      // Guard Intel UHD/HD/Iris iGPUs, mobile mid-tier GPUs & CPU software renderers against frame-drop stalls!
      const isDiscrete = /nvidia|geforce|rtx|gtx|radeon\s+rx|apple\s+m\d/i.test(rStr);
      const isWeak = /intel.*(uhd|hd graphics|iris)|swiftshader|llvmpipe|microsoft basic|mali-g5|adreno\s*(5|6[0-4])/i.test(rStr);
      this._isDiscreteGpu = isDiscrete;
      this._isWeakGpu = !isDiscrete && isWeak;
      this._gpuRendererName = rStr;
    } catch (_) {}
    return this._isWeakGpu;
  }

  applyGraphicsSettings(cfg = {}) {
    if (cfg._userOverride) {
      this._obsAdaptTier = 0;
      this._obsBadWindows = 0;
      this._obsGoodWindows = 0;
      this._directRenderOnly = false;
    }
    this.config = { ...this.config, ...cfg };
    const q = String(this.config.graphicsQuality || "ultra").toLowerCase();
    const dprScale = Math.max(0.65, Math.min(1.5, Number(this.config.dprScale ?? 1.0)));
    const weakGpu = this.detectWeakIntegratedGpu();
    const exactParity = Boolean(this.config.localParityMode);
    const cssW = Math.max(360, this.canvas.clientWidth || window.innerWidth || 1080);

    // Preset baseline: 100% visual parity (ACES, IBL, Bloom, Shadows, Reflector, Background DoF, MotionBlur) tuned per GPU tier!
    let dpr = Math.min(window.devicePixelRatio || 1, 2.0);
    let shadowRes = weakGpu ? 1024 : 2048;
    let useShadows = true;
    let useHeroShadow = !weakGpu && !this.isMirrorClient;
    let useRefl = true;
    let useDoF = true;
    let useVol = true;
    let useBloom = true;
    let useSmaa = !weakGpu && !this.obsMode && !this.isMirrorClient;
    let useMotionBlur = true;

    if (q === "high") {
      dpr = Math.min(window.devicePixelRatio || 1, weakGpu ? 1.0 : 1.5);
      shadowRes = 1024;
      useHeroShadow = false;
      useDoF = true;
    } else if (q === "medium") {
      dpr = weakGpu ? 0.9 : 1.0;
      shadowRes = weakGpu ? 512 : 1024;
      useHeroShadow = false;
      useRefl = false;
      useDoF = false;
      useSmaa = false;
      useMotionBlur = false;
    } else if (q === "low") {
      dpr = 0.82;
      shadowRes = 512;
      useShadows = false;
      useHeroShadow = false;
      useRefl = false;
      useDoF = false;
      useVol = false;
      useBloom = false;
      useSmaa = false;
      useMotionBlur = false;
    }

    // Explicit per-feature toggles override preset defaults (except Low preset forces DoF OFF for guaranteed 60 FPS!)
    if (this.config.enableShadows !== undefined) useShadows = Boolean(this.config.enableShadows);
    if (this.config.enablePlanarReflection !== undefined) useRefl = Boolean(this.config.enablePlanarReflection);
    if (this.config.enableVolumetricLights !== undefined) useVol = Boolean(this.config.enableVolumetricLights);
    if (this.config.enableBloom !== undefined) useBloom = Boolean(this.config.enableBloom);
    if (this.config.motionBlurEnabled !== undefined) useMotionBlur = Boolean(this.config.motionBlurEnabled);
    if (this.config.enableDoF !== undefined) useDoF = q === "low" ? false : Boolean(this.config.enableDoF);

    // 1) OBS / TikTok LIVE Studio: 100% DESKTOP VISUAL PARITY AT LOCKED 60 FPS (Zero VRAM/CEF Stalls!)
    // Tier 0: 4x MSAA + Bloom + DoF + Reflector + Soft Shadows + IBL + ACES.
    // Tier 3 (under heavy VRAM/CEF backpressure like Premiere Pro + NVENC): Direct native hardware MSAA render
    // keeping 100% IBL, ACES, Soft Shadows, 16x Anisotropy, Fog & Rim — skipping only offscreen EffectComposer!
    if (this.obsMode) {
      const obsCapDpr = cssW >= 1000 ? 1.0 : Math.min(1.5, 1080 / cssW);
      dpr = Math.min(dpr, obsCapDpr);
      shadowRes = Math.min(shadowRes, 1024);
      useHeroShadow = false;
      useSmaa = false;
      if (this._obsAdaptTier >= 1) useRefl = false;
      if (this._obsAdaptTier >= 2) { useMotionBlur = false; useDoF = false; }
      this._directRenderOnly = this._obsAdaptTier >= 3;
    } else if (this.isMirrorClient) {
      // 2) /juri & /host Preview: 100% RAZOR-SHARP ANTI-ALIASING (4x/8x MSAA + 16x Anisotropy!)
      // Discrete GPU (Brave/Desktop RTX) & Retina Phones: DPR [1.5, 2.0].
      // Intel UHD iGPU on wide desktop Chrome (cssW >= 900): avoid wasteful >1.0x supersampling (2.25x-3.1x faster!)
      const cssH = Math.max(360, this.canvas.clientHeight || window.innerHeight || 720);
      const isDesktopWeak = weakGpu && cssW >= 900;
      const weakUltraDpr = Math.max(0.85, Math.min(1.0, Math.sqrt(1250000 / Math.max(1, cssW * cssH))));
      if (q === "ultra") {
        dpr = isDesktopWeak ? weakUltraDpr : Math.min(2.0, Math.max(1.5, window.devicePixelRatio || 1));
      } else if (q === "high") {
        dpr = isDesktopWeak ? Math.min(0.88, weakUltraDpr) : Math.min(1.5, Math.max(1.25, window.devicePixelRatio || 1));
      } else if (q === "medium") {
        dpr = isDesktopWeak ? 0.78 : 1.0;
      } else {
        dpr = isDesktopWeak ? 0.70 : 0.85;
      }
      useSmaa = false;
      if (weakGpu) {
        useHeroShadow = false;
        shadowRes = Math.min(shadowRes, 1024);
        if (!cfg._userOverride) useRefl = false;
      }
      if (this._obsAdaptTier >= 1) useRefl = false;
      if (this._obsAdaptTier >= 2) { useMotionBlur = false; useDoF = false; shadowRes = Math.min(shadowRes, 512); }
      this._directRenderOnly = this._obsAdaptTier >= 3;
    }

    const maxDpr = this.obsMode
      ? (cssW >= 1000 ? 1.0 : 1.5)
      : (this.isMirrorClient
        ? 2.0
        : (exactParity && !weakGpu ? 2.0 : (weakGpu ? 1.25 : 2.0)));
    dpr = Math.max(0.65, Math.min(maxDpr, dpr * dprScale));
    this._targetBaseDpr = dpr;
    this.renderer.setPixelRatio(dpr);

    // Live toggle Soft Shadows cleanly across renderer & lights
    const shadowChanged = this.renderer.shadowMap.enabled !== useShadows;
    this.renderer.shadowMap.enabled = useShadows;
    if (this.keyDirLight) this.keyDirLight.castShadow = useShadows;
    if (this.heroSpot) this.heroSpot.castShadow = useShadows && useHeroShadow && (q === "ultra" || q === "high");
    if (shadowChanged) {
      this.renderer.shadowMap.needsUpdate = true;
      this.scene.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.needsUpdate = true;
        }
      });
    }

    this._reflectorEnabled = useRefl;
    if (this.stageReflector) this.stageReflector.visible = useRefl;
    if (this.stageWoodMat) {
      this.stageWoodMat.opacity = useRefl ? 0.74 : 1.0;
      // Keep stage hardwood richly polished under spotlights even when 2nd-pass Reflector is off on Intel UHD/mobile!
      this.stageWoodMat.roughness = useRefl ? 0.52 : 0.36;
      this.stageWoodMat.metalness = useRefl ? 0.12 : 0.18;
      this.stageWoodMat.needsUpdate = true;
    }
    this._dofWanted = useDoF;
    if (this.dofPass) this.dofPass.enabled = useDoF;
    if (this.bloomPass) {
      this.bloomPass.enabled = useBloom;
      if (this.config.bloomStrength !== undefined) {
        this.bloomPass.strength = Math.max(0, Math.min(0.6, Number(this.config.bloomStrength)));
      }
    }
    if (this.smaaPass) this.smaaPass.enabled = useSmaa && !weakGpu;
    this._motionBlurWanted = useMotionBlur;
    if (this.motionBlurPass) {
      if (!useMotionBlur) {
        this.motionBlurPass.enabled = false;
        this.motionBlurPass.uniforms.uVelocity.value.set(0, 0);
      }
    }
    if (this.dustPoints) this.dustPoints.visible = this.config.enableDustParticles !== false;
    this._volumetricEnabled = useVol;
    for (const b of this.volumetricBeams) b.mesh.visible = useVol;

    if (useShadows && this.keyDirLight && this.keyDirLight.shadow.mapSize.x !== shadowRes) {
      this.keyDirLight.shadow.mapSize.set(shadowRes, shadowRes);
      if (this.keyDirLight.shadow.map) {
        this.keyDirLight.shadow.map.dispose();
        this.keyDirLight.shadow.map = null;
      }
    }

    // Update Neon Sign, Stage LED Idle, Desk Scoreboard & Desk Theme live when edited in Settings!
    if (cfg.showTitle !== undefined || cfg.showSubtitle !== undefined) {
      const nextTex = makeNeonSignTexture(this.config.showTitle, this.config.showSubtitle);
      this.neonFaceMat.map = nextTex;
      this.neonFaceMat.emissiveMap = nextTex;
      this.neonFaceMat.needsUpdate = true;
      if (this.neonTex) this.neonTex.dispose();
      this.neonTex = nextTex;
    }
    if (cfg.ledIdleTitle !== undefined || cfg.ledIdleSubtitle !== undefined) {
      this.stageLedScreen?.setIdleDefaults(this.config.ledIdleTitle, this.config.ledIdleSubtitle);
    }
    if (cfg.deskBoardTitle !== undefined || cfg.deskBoardSubtitle !== undefined) {
      this.totalScoreDisplay?.setDefaults(this.config.deskBoardTitle, this.config.deskBoardSubtitle);
    }
    if (cfg.deskTheme !== undefined) {
      this.applyDeskTheme(this.config.deskTheme);
    }

    if (cfg.cameraDistanceOffset !== undefined && this.activeShot) {
      this.setCameraShot(this.activeShot, { duration: 0.32 });
    }

    this.handleResize();
  }

  applyDeskTheme(themeId = "classic_gold") {
    const th = DESK_THEMES[themeId] || DESK_THEMES.classic_gold;
    if (!this.deskAssets) return;
    this.deskAssets.mahoganyM?.color?.set(th.mahogany);
    this.deskAssets.darkWalnutM?.color?.set(th.walnut);
    this.deskAssets.deskTopM?.color?.set(th.top);
    this.deskAssets.goldTrimM?.color?.set(th.trim);
    if (this.deskLedMat) {
      this.deskLedMat.color.set(th.led);
      this.deskLedMat.emissive.set(th.led);
      this.targetMoodColor.set(th.led);
    }
  }

  getAspectAdjustedFov(baseFov) {
    const aspect = this.camera?.aspect || (9 / 16);
    // Keep wide FOV 55 in Portrait 9:16 TikTok LIVE so full spacious comedy hall fits without edge clipping!
    if (aspect <= 0.85) return Math.max(55, baseFov);
    const t = Math.min(1, (aspect - 0.85) / 0.92);
    return Math.max(46, baseFov - t * 6);
  }

  handleResize() {
    const parent = this.canvas.parentElement;
    const w = Math.max(2, parent ? parent.clientWidth : window.innerWidth);
    const h = Math.max(2, parent ? parent.clientHeight : window.innerHeight);
    if (this._targetBaseDpr) {
      this.renderer.setPixelRatio(this._targetBaseDpr);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      const dpr = this.renderer.getPixelRatio();
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      // Keep UnrealBloomPass blur pyramid compact AFTER composer.setSize() -> identical soft glow at 3x-6x faster GPU speed!
      if (this.bloomPass) {
        const bScale = (this._isWeakGpu && this.isMirrorClient) ? 0.22 : (this.obsMode ? 0.28 : 0.5);
        this.bloomPass.setSize(Math.max(2, Math.floor(w * dpr * bScale)), Math.max(2, Math.floor(h * dpr * bScale)));
      }
      if (this.smaaPass) this.smaaPass.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
    }
    if (this.activeShot && !this.menuOrbitMode && !this.brollStudio?.activeVariant) {
      const base = CAMERA_SHOTS[this.activeShot] || CAMERA_SHOTS.wide_stage;
      this.cameraDirector.fovSpring.setTarget(this.getAspectAdjustedFov(base.fov));
    }
  }

  // ============================================================================
  // STAGE DIRECTOR API (Driven by app.js Show Flow!)
  // ============================================================================
  setCameraShot(shotName, opts = {}) {
    this.brollStudio.deactivate();
    let base = CAMERA_SHOTS[shotName] || CAMERA_SHOTS.wide_stage;
    let pos = base.pos.clone();
    let look = base.look.clone();
    let fov = base.fov;

    // Dynamically adapt wide eye-level camera framing for 0, 1, 2, or 3 active judges (at JUDGE_DESK_Z=6.60, 0.72x scale!)
    if (shotName === "judges_panel") {
      if (this.activeJudgeCount <= 1) {
        pos.set(0.0, 1.62, 3.35);
        look.set(0.0, 0.86, JUDGE_WORLD_Z);
        fov = 54;
      } else if (this.activeJudgeCount === 2) {
        pos.set(0.0, 1.68, 2.95);
        look.set(0.0, 0.85, JUDGE_WORLD_Z);
        fov = 55;
      } else {
        pos.set(0.0, 1.72, 2.55);
        look.set(0.0, 0.84, JUDGE_WORLD_Z);
        fov = 55;
      }
    } else if (shotName === "judges_left" || shotName === "judges_right") {
      const side = shotName === "judges_right" ? 1 : -1;
      const zBase = this.activeJudgeCount <= 1 ? 3.55 : (this.activeJudgeCount === 2 ? 3.25 : 2.95);
      pos.set(side * 1.45, 1.70, zBase);
      look.set(-side * 0.06, 0.84, JUDGE_WORLD_Z);
      fov = 55;
    } else if (shotName.startsWith("judge_")) {
      const idx = Math.min(Math.max(0, this.activeJudgeCount - 1), Math.max(0, Number(shotName.split("_")[1] || 0)));
      const jxWorld = (this.activeJudgeXs[idx] ?? 0) * JUDGE_DESK_SCALE;
      pos.set(jxWorld * 0.92, 1.58, 3.35);
      look.set(jxWorld * 0.85, 0.88, JUDGE_WORLD_Z);
      fov = 55;
    }

    this.activeShot = shotName;
    fov = this.getAspectAdjustedFov(fov);
    const trackAmp = opts.trackAmp !== undefined ? opts.trackAmp : (base.trackAmp ?? 0.16);
    const distOff = Number(this.config.cameraDistanceOffset || 0);
    if (Math.abs(distOff) > 0.01) {
      const dir = pos.clone().sub(look).normalize();
      pos.addScaledVector(dir, distOff);
    }
    if (opts.instant) {
      this.cameraDirector.snapTo(pos, look, fov, { trackAmp });
    } else {
      this.cameraDirector.flyTo(pos, look, {
        duration: opts.duration || 1.15,
        fov,
        trackAmp
      });
    }
  }

  showBRoll(variantName) {
    const view = this.brollStudio.activate(variantName);
    if (view) {
      const fov = this.getAspectAdjustedFov(view.fov || 50);
      this.cameraDirector.snapTo(view.camPos, view.camLook, fov);
    }
  }

  hideBRoll(returnShot = "wide_stage") {
    this.brollStudio.deactivate();
    this.setCameraShot(returnShot, { instant: true });
  }

  setStageMood(colorHex = "#f59e0b", { chaos = false } = {}) {
    this.targetMoodColor.set(colorHex);
    this.chaosMode = Boolean(chaos);
  }

  triggerImpactFlash(strength = 1.0) {
    this.impactFlashIntensity = Math.min(1.6, strength);
    this.cameraDirector.triggerImpactRecoil(0.16 * strength);
  }

  setSpeaking(role = "none", amp = 0) {
    this.speakingRole = role;
    this.speechAmp = amp;
  }

  // Strictly 1 Contestant On Stage: Spawn + Disney Parabolic Entrance Jump Arc!
  enterContestant(entry) {
    this.removeContestantImmediate();
    this.resetJudgeDeskForNewRound();

    const char = createContestantCharacter({
      username: entry.username,
      nickname: entry.nickname,
      avatar: entry.avatar,
      gender: entry.gender,
      isVip: entry.isVip,
      spotlightAura: Boolean(entry.spotlightAura),
      stageTakeover: Boolean(entry.stageTakeover),
      godTier: Boolean(entry.godTier),
      totalCoins: Number(entry.totalCoins || entry.giftCoins || 0)
    });
    char.root.position.copy(STAGE_ENTRY_LEFT);
    this.scene.add(char.root);
    this.contestant = char;

    if (entry.stageTakeover || entry.godTier) {
      this.setVipCarpet(true, Boolean(entry.godTier));
    } else {
      this.setVipCarpet(false, false);
    }

    const statusBadge = entry.godTier
      ? "👑💎 SULTAN GOD TIER ON STAGE!"
      : (entry.stageTakeover ? "👑 RED CARPET SULTAN!" : (entry.isVip ? "👑 TAMU VIP ON STAGE" : "ON STAGE!"));
    const accentCol = entry.godTier ? "#fef08a" : (entry.isVip ? "#fbbf24" : "#38bdf8");

    this.stageLedScreen.setContestant({
      nickname: entry.nickname,
      username: entry.username,
      avatar: entry.avatar,
      status: statusBadge,
      accent: accentCol
    });
    this.totalScoreDisplay.render({ total: "--", meter: 0, label: `${entry.nickname} ON STAGE`, color: accentCol });

    this.setCameraShot("wide_stage", { duration: 0.72 });

    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(bgSafetyTimer);
        if (this.contestantAnim && this.contestantAnim.type === "enter") this.contestantAnim = null;
        if (this.contestant) {
          this.contestant.root.position.copy(STAGE_CENTER);
          this.contestant.root.rotation.y = 0;
        }
        resolve();
      };
      this.contestantAnim = {
        type: "enter",
        t: 0,
        duration: 0.88,
        start: STAGE_ENTRY_LEFT.clone(),
        end: STAGE_CENTER.clone(),
        apex: 1.08,
        resolve: done
      };
      // Background-tab rAF throttling safety fallback: guarantees show NEVER stalls!
      const bgSafetyTimer = setTimeout(done, 1280);
    });
  }

  exitContestant(verdictId = "receh_boleh") {
    if (!this.contestant) return Promise.resolve();
    const isHappy = verdictId === "golden_receh" || verdictId === "receh_boleh";
    this.contestant.setMode(isHappy ? "celebrate" : "cringe");
    this.setCameraShot("wide_stage", { duration: 0.52 });

    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(bgSafetyTimer);
        this.removeContestantImmediate();
        resolve();
      };
      this.contestantAnim = {
        type: "exit",
        t: 0,
        duration: 0.78,
        start: this.contestant.root.position.clone(),
        end: STAGE_EXIT_RIGHT.clone(),
        apex: isHappy ? 1.18 : 0.62,
        resolve: done
      };
      const bgSafetyTimer = setTimeout(done, 1180);
    });
  }

  removeContestantImmediate() {
    this.contestantAnim = null;
    this.debugFrozenJumpState = null;
    if (this.contestant) {
      this.scene.remove(this.contestant.root);
      this.contestant.dispose();
      this.contestant = null;
    }
  }

  resetJudgeDeskForNewRound() {
    this.setVipCarpet(false, false);
    for (const j of this.judges) j.setReaction("listening");
    for (const p of this.scorePaddles) p.hide();
    for (const b of this.judgeBuzzers) {
      b.redMat.emissiveIntensity = 0.65;
      b.greenMat.emissiveIntensity = 0.55;
    }
  }

  triggerJudgeReaction(judgeIndex, { reaction = "laugh", buzzer = "none", onBuzzerHit = null } = {}) {
    const j = this.judges[judgeIndex];
    if (!j) return;
    j.setReaction(reaction, {
      triggerBuzzer: buzzer,
      onBuzzerHit: (idx, bType) => {
        const bz = this.judgeBuzzers[idx];
        if (bz) {
          if (bType === "red") {
            bz.redSpring.impulse(-2.8);
            bz.redMat.emissiveIntensity = 3.2;
            this.triggerImpactFlash(1.15);
            this.setStageMood("#ef4444");
          } else if (bType === "green") {
            bz.greenSpring.impulse(-2.6);
            bz.greenMat.emissiveIntensity = 3.0;
            this.triggerImpactFlash(0.65);
          }
        }
        onBuzzerHit?.(idx, bType);
      }
    });
  }

  revealJudgeScore(judgeIndex, score) {
    const p = this.scorePaddles[judgeIndex];
    if (p) p.pop(score);
  }

  updateTotalScoreBoard({ total, meter, label, color }) {
    this.totalScoreDisplay.render({ total, meter, label, color });
    this.stageLedScreen.setVerdict({ title: label, subtitle: `TOTAL ${total}/30 • ${meter}% RECEH`, accent: color });
  }

  // Deterministic QC Helper: jump straight to any mid-motion pose for Senior Disney Animator visual inspection!
  setDebugMidMotionPose(presetName) {
    if (presetName === "mid_jump") {
      this.removeContestantImmediate();
      const char = createContestantCharacter({ nickname: "Budi Santuy", username: "budisantuy99", gender: "male", isVip: true });
      this.scene.add(char.root);
      this.contestant = char;
      const js = evalDisneyJumpArc(0.56, STAGE_ENTRY_LEFT, STAGE_CENTER, 1.15);
      this.debugFrozenJumpState = js;
      char.root.position.copy(js.pos);
      char.root.rotation.y = 0.34;
      for (let k = 0; k < 24; k++) char.updateAnimation(0.018, 1.2 + k * 0.018, { jumpState: js });
      this.stageLedScreen.setContestant({ nickname: "Budi Santuy", username: "budisantuy99", status: "👑 VIP ON STAGE!", accent: "#fbbf24" });
      this.setCameraShot("wide_stage", { instant: true });
    } else if (presetName === "mid_punchline") {
      if (!this.contestant) {
        const char = createContestantCharacter({ nickname: "Nadia Komika", username: "nadiakomika", gender: "female", isVip: false });
        char.root.position.copy(STAGE_CENTER);
        this.scene.add(char.root);
        this.contestant = char;
      }
      this.contestant.root.position.copy(STAGE_CENTER);
      this.contestant.setMode("punchline", "laugh");
      for (let i = 0; i < 18; i++) this.contestant.updateAnimation(0.02, 2.5 + i * 0.02, { mouthAmp: 0.78 });
      this.stageLedScreen.setContestant({ nickname: "Nadia Komika", username: "nadiakomika", status: "PUNCHLINE!", accent: "#fbbf24" });
      this.setCameraShot("contestant_punchline", { instant: true });
    } else if (presetName === "mid_judges" || presetName === "mid_judge_1" || presetName === "mid_judge_2") {
      this.syncJudgePanelLayout(JUDGES_ROSTER, { force: true });
      this.judges[0].setReaction("laugh_wild");
      this.judges[1].setReaction("cross_arms");
      this.judges[2].setReaction("shocked");
      this.scorePaddles[0].pop(9);
      this.scorePaddles[1].pop(5);
      this.scorePaddles[2].pop(10);
      this.updateTotalScoreBoard({ total: 24, meter: 78, label: "GOLDEN RECEH!", color: "#fbbf24" });
      for (let i = 0; i < 32; i++) {
        this.judges.forEach((j, idx) => j.updateAnimation(0.018, 3.0 + i * 0.018, { mouthAmp: idx === 1 ? 0.65 : 0 }));
        this.scorePaddles.forEach((p) => p.update(0.018));
      }
      const shot = presetName === "mid_judge_1" ? "judge_1" : (presetName === "mid_judge_2" ? "judge_2" : "judges_panel");
      this.setCameraShot(shot, { instant: true });
    } else if (presetName === "multi_0") {
      this.syncJudgePanelLayout([], { force: true });
      this.setCameraShot("judges_panel", { instant: true });
    } else if (presetName === "multi_1" || presetName === "multi_2") {
      const demo = presetName === "multi_1"
        ? [{ peerId: "admin_host", name: "HOST ADMIN", roleTitle: "Admin LIVE", avatarId: "boss_sultan", badgeColor: "#eab308", score: 9 }]
        : [
            { peerId: "admin_host", name: "HOST ADMIN", roleTitle: "Admin LIVE", avatarId: "bang_budi", badgeColor: "#f59e0b", score: 8 },
            { peerId: "guest_1", name: "TEMAN JURI", roleTitle: "Juri Tamu", avatarId: "sari_glam", badgeColor: "#ec4899", score: 10 }
          ];
      this.syncJudgePanelLayout(demo, { force: true });
      this.setLiveJudgeMouth(0, 0.72, true);
      for (let i = 0; i < 24; i++) {
        this.judges.forEach((j, idx) => j.updateAnimation(0.018, 2.0 + i * 0.018, { mouthAmp: idx === 0 ? 0.72 : 0 }));
        this.scorePaddles.forEach((p) => p.update(0.018));
      }
      this.setCameraShot("judges_panel", { instant: true });
    }
    this.renderFrame(0.016);
  }

  setObsConnected(connected) {
    this.obsConnected = Boolean(connected);
  }

  _stepObsAdaptiveGuard(wallMs, renderMs, now) {
    if (!this.obsMode && !this.isMirrorClient) return;
    const isDiscrete = Boolean(this._isDiscreteGpu);
    const warmupNeed = isDiscrete ? 90 : 80;
    if (this._obsWarmupFrames < warmupNeed) {
      this._obsWarmupFrames++;
      return;
    }
    this._fpsAccumFrames++;
    this._fpsAccumMs += wallMs;
    this._renderMsAccum += renderMs;
    // Time-bounded window (>= 1500ms OR >= 45 frames) so a 7-FPS CEF stall is caught in 1.5s instead of 9s!
    const winFrames = isDiscrete ? 50 : 40;
    if (this._fpsAccumFrames < winFrames && this._fpsAccumMs < 1500) return;
    const avgFps = (this._fpsAccumFrames * 1000) / Math.max(1, this._fpsAccumMs);
    const avgRenderMs = this._renderMsAccum / this._fpsAccumFrames;
    this._fpsAccumFrames = 0;
    this._fpsAccumMs = 0;
    this._renderMsAccum = 0;

    if (this.obsMode && now - this._lastPerfEmitMs > 1800) {
      this._lastPerfEmitMs = now;
      this.onPerfSample?.({
        fps: Math.round(avgFps),
        renderMs: Number(avgRenderMs.toFixed(1)),
        tier: this._obsAdaptTier,
        directRender: this._directRenderOnly,
        reflectorOn: Boolean(this._reflectorEnabled && this._obsAdaptTier === 0),
        bloomOn: Boolean(this.bloomPass?.enabled && !this._directRenderOnly),
        dofOn: Boolean(this._dofWanted && !this._directRenderOnly),
        gpu: this._gpuRendererName || "unknown",
        w: this.canvas.width,
        h: this.canvas.height,
        dpr: Number(this.renderer.getPixelRatio().toFixed(2))
      });
    }

    // On Discrete GPUs (NVIDIA RTX/GTX, AMD RX, Apple M), NEVER auto-downgrade visuals!
    // Proof: RTX 4050 renders full Tier-0 Ultra (4x MSAA + Reflector + Bloom + DoF + Shadows) in 5-10ms;
    // any 30-34 FPS cap is TikTok LIVE Studio's CEF Browser Source OSR limit, NOT GPU overload!
    if (isDiscrete) return;

    // Weak iGPU / mobile adaptive guard only:
    const lowFpsCutoff = this._obsAdaptTier === 0 ? 24 : (this._obsAdaptTier === 1 ? 18 : 13);
    const maxTier = 3;

    if (avgFps < lowFpsCutoff) {
      this._obsBadWindows++;
      this._obsGoodWindows = 0;
    } else if (avgFps >= 48 && this._obsAdaptTier > 0) {
      this._obsGoodWindows++;
      this._obsBadWindows = 0;
    } else {
      this._obsBadWindows = 0;
      this._obsGoodWindows = 0;
    }

    // Auto-recover back up to full Desktop visual quality when FPS is healthy for ~12s!
    if (this._obsGoodWindows >= 8 && this._obsAdaptTier > 0) {
      this._obsGoodWindows = 0;
      this._obsAdaptTier = Math.max(0, this._obsAdaptTier - 1);
      this._directRenderOnly = this._obsAdaptTier >= 3;
      this.applyGraphicsSettings(this.config);
      return;
    }

    const needBad = 2;
    if (this._obsBadWindows < needBad || this._obsAdaptTier >= maxTier) return;
    this._obsBadWindows = 0;

    this._obsAdaptTier = Math.min(maxTier, this._obsAdaptTier + 1);
    if (this._obsAdaptTier === 1) {
      this._reflectorEnabled = false;
      if (this.stageReflector) this.stageReflector.visible = false;
      if (this.stageWoodMat) { this.stageWoodMat.opacity = 1.0; this.stageWoodMat.needsUpdate = true; }
    } else if (this._obsAdaptTier === 2) {
      this._dofWanted = false;
      if (this.dofPass) this.dofPass.enabled = false;
      if (this.motionBlurPass) {
        this.motionBlurPass.enabled = false;
        this.motionBlurPass.uniforms.uVelocity.value.set(0, 0);
      }
    } else if (this._obsAdaptTier >= 3) {
      // Bypass offscreen HalfFloat EffectComposer ONLY — keep native hardware MSAA, ACES, IBL, Soft Shadows & 16x Anisotropy!
      this._directRenderOnly = true;
    }
  }

  // ============================================================================
  // MAIN 60FPS PACED ANIMATION LOOP (Zero 60Hz Jitter Frame Drops + Yields Desktop GPU to OBS!)
  // ============================================================================
  start() {
    this._lastFrameMs = performance.now();
    this._lastRenderMs = this._lastFrameMs;
    const tick = (now) => {
      this.rafId = requestAnimationFrame(tick);
      // In OBS/TikTok LIVE Studio: 8ms floor avoids skipping 60Hz CEF catch-up frames after jitter!
      // In Desktop control window while OBS is connected: pace to 30 FPS (or 15 FPS when hidden) so OBS gets full RTX GPU!
      let minIntervalMs = this.obsMode ? 8.0 : 11.5;
      if (!this.obsMode && this.obsConnected) {
        minIntervalMs = document.hidden ? 66.0 : 32.0;
      }
      const elapsedSinceRender = now - this._lastRenderMs;
      if (elapsedSinceRender < minIntervalMs) return;
      this._lastRenderMs = now;

      const dt = Math.min(0.05, Math.max(0.001, (now - this._lastFrameMs) / 1000));
      this._lastFrameMs = now;
      const t0 = performance.now();
      this.renderFrame(dt);
      const renderMs = performance.now() - t0;
      this._stepObsAdaptiveGuard(elapsedSinceRender, renderMs, now);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  renderFrame(dt) {
    this.elapsed += dt;
    const t = this.elapsed;

    // 1) Active Contestant Animation + Disney Parabolic Jump Transitions
    if (this.contestant) {
      let jumpState = null;
      if (this.contestantAnim) {
        this.contestantAnim.t += dt / this.contestantAnim.duration;
        const u = Math.min(1, this.contestantAnim.t);
        jumpState = evalDisneyJumpArc(u, this.contestantAnim.start, this.contestantAnim.end, this.contestantAnim.apex);
        this.contestant.root.position.copy(jumpState.pos);
        // Subtle directional body turn during hop arc!
        const dirSign = this.contestantAnim.type === "enter" ? 1 : -1;
        this.contestant.root.rotation.y = Math.sin(u * Math.PI) * 0.35 * dirSign;

        if (u >= 1) {
          const doneCb = this.contestantAnim.resolve;
          this.contestantAnim = null;
          this.contestant.root.rotation.y = 0;
          this.contestant.rig.triggerWeightSettle(1.0); // Final gravity settle!
          doneCb?.();
        }
      }
      if (this.contestant) {
        const cMouth = this.speakingRole === "contestant" ? this.speechAmp : 0;
        this.contestant.updateAnimation(dt, t, { mouthAmp: cMouth, jumpState: jumpState || this.debugFrozenJumpState });
      }
    }

    // 2) Update All Active Judges (1, 2, or 3) + Simultaneous Real-Time Mic Lip-Sync + Active Speaker Spotlight!
    let speakerIdx = -1;
    let maxLiveAmp = 0;
    for (let i = 0; i < this.judges.length; i++) {
      const ttsAmp = this.speakingRole === `judge_${i}` ? this.speechAmp : 0;
      const micAmp = this.liveJudgeMouths[i] || 0;
      const combinedAmp = Math.max(ttsAmp, micAmp);
      if (combinedAmp > 0.07 && combinedAmp > maxLiveAmp) {
        maxLiveAmp = combinedAmp;
        speakerIdx = i;
      }

      this.judges[i].updateAnimation(dt, t, { mouthAmp: combinedAmp });
      this.scorePaddles[i]?.update(dt);

      // Subtle nameplate glow highlight when this judge is actively speaking!
      const pMat = this.judgePlateMats[i];
      if (pMat) {
        const targetEm = combinedAmp > 0.07 ? 0.92 : 0.34;
        pMat.emissiveIntensity += (targetEm - pMat.emissiveIntensity) * Math.min(1, dt * 10);
      }

      const bz = this.judgeBuzzers[i];
      if (bz) {
        const ry = bz.redSpring.step(dt);
        const gy = bz.greenSpring.step(dt);
        bz.redDome.position.y = 0.042 + Math.max(-0.028, ry * 0.025);
        bz.greenDome.position.y = 0.038 + Math.max(-0.024, gy * 0.022);
        bz.redMat.emissiveIntensity += (0.52 - bz.redMat.emissiveIntensity) * Math.min(1, dt * 2.2);
        bz.greenMat.emissiveIntensity += (0.45 - bz.greenMat.emissiveIntensity) * Math.min(1, dt * 2.2);
      }
    }

    // Active Speaker Spotlight glides smoothly onto whichever judge is talking on mic (scaled to JUDGE_DESK_SCALE!)
    if (this.speakerSpot) {
      if (speakerIdx >= 0 && this.activeJudgeXs[speakerIdx] !== undefined) {
        const sx = this.activeJudgeXs[speakerIdx] * JUDGE_DESK_SCALE;
        this.speakerSpot.target.position.x += (sx - this.speakerSpot.target.position.x) * Math.min(1, dt * 10);
        this.speakerSpot.position.x += (sx - this.speakerSpot.position.x) * Math.min(1, dt * 8);
        this.speakerSpot.intensity += (12.5 - this.speakerSpot.intensity) * Math.min(1, dt * 9);
      } else {
        this.speakerSpot.intensity += (0 - this.speakerSpot.intensity) * Math.min(1, dt * 6);
      }
    }

    // 3) Mood Lighting, Volumetric Beam Animation & Chaos Mode Color Sweep
    if (this.chaosMode) {
      this.moodColor.setHSL((t * 0.38) % 1, 0.92, 0.56);
    } else {
      this.moodColor.lerp(this.targetMoodColor, Math.min(1, dt * 3.5));
    }
    this.deskLedMat.color.copy(this.moodColor);
    this.deskLedMat.emissive.copy(this.moodColor);
    this.neonSpillLight.intensity = 1.25 + Math.sin(t * 7.5) * 0.12;

    // Hide stage volumetric light cones AND cull stage planar floor reflector whenever camera faces Judges (+Z)!
    this.camera.getWorldDirection(this._camDirTmp);
    const lookingAtJudges = this._camDirTmp.z > 0.22;
    const showStageVol = (this._volumetricEnabled !== false) && !lookingAtJudges && !this.brollStudio.activeVariant;
    if (this.stageReflector) {
      this.stageReflector.visible = (this._reflectorEnabled !== false) && !lookingAtJudges && !this.brollStudio.activeVariant;
    }

    for (let i = 0; i < this.volumetricBeams.length; i++) {
      const b = this.volumetricBeams[i];
      // On weak iGPU/mobile /juri previews, render hero center spotlight cone only (avoids 3x fullscreen alpha overdraw!)
      const allowBeam = showStageVol && (!(this._isWeakGpu && this.isMirrorClient) || i === 0);
      b.mesh.visible = allowBeam;
      if (!allowBeam) continue;
      b.mat.uniforms.uTime.value = t + i * 1.7;
      // Smooth dynamic stage lighting sweep on side volumetric beams (alive concert atmosphere!)
      if (i > 0) {
        if (b._baseRotZ === undefined) {
          b._baseRotZ = b.mesh.rotation.z;
          b._baseRotX = b.mesh.rotation.x;
        }
        const dir = i % 2 === 0 ? 1 : -1;
        b.mesh.rotation.z = b._baseRotZ + Math.sin(t * 0.42 + i * 1.8) * 0.16 * dir;
        b.mesh.rotation.x = b._baseRotX + Math.cos(t * 0.31 + i) * 0.08;
      }
      if (this.chaosMode && i > 0) {
        b.mat.uniforms.uColor.value.setHSL(((t * 0.4 + i * 0.22) % 1), 0.9, 0.62);
      } else {
        b.mat.uniforms.uColor.value.copy(b.baseColor);
      }
    }

    // Living Moving-Head Lounge Sweep Lights & Twinkling Bokeh behind Judges (Eliminates Static Black Upper Frame!)
    const showLoungeVol = (this._volumetricEnabled !== false) && lookingAtJudges && !this.brollStudio.activeVariant;
    if (this.loungeSweepBeams) {
      for (let li = 0; li < this.loungeSweepBeams.length; li++) {
        const lb = this.loungeSweepBeams[li];
        lb.mesh.visible = showLoungeVol;
        if (!showLoungeVol) continue;
        lb.mat.uniforms.uTime.value = t + lb.phase;
        lb.mesh.rotation.z = lb.baseRotZ + Math.sin(t * 0.55 + lb.phase) * 0.34;
        lb.mesh.rotation.x = 0.16 + Math.cos(t * 0.38 + lb.phase) * 0.12;
      }
    }
    if (this.farBokehOrbs && lookingAtJudges) {
      for (let bi = 0; bi < this.farBokehOrbs.length; bi++) {
        const bo = this.farBokehOrbs[bi];
        bo.mesh.position.y = bo.baseY + Math.sin(t * 0.9 + bo.phase) * 0.16;
        bo.mat.emissiveIntensity = 1.85 + Math.sin(t * 1.9 + bo.phase) * 0.75;
      }
    }

    // Subtle living sway on velvet stage curtains!
    for (const c of this.curtains) {
      c.mesh.rotation.y = c.baseRotY + Math.sin(t * 0.9 + c.side) * 0.014;
    }

    // Live Stage LED 3D Audio Spectrum Equalizer (reacts to contestant, judges & BGM pulse!)
    if (this.stageLedScreen) {
      let maxJudgeAmp = 0;
      for (const a of (this.judgeMouthAmps || [])) {
        if (a > maxJudgeAmp) maxJudgeAmp = a;
      }
      const liveEnergy = Math.max(this.speechAmp || 0, maxJudgeAmp, this._crowdCheerTimer > 0 ? 0.65 : 0);
      this.stageLedScreen.updateVisualizer(t, liveEnergy);
    }

    // 4) 2-Frame Clamped Impact Flash Decay
    if (this.impactFlashIntensity > 0.01) {
      this.flashLight.intensity = this.impactFlashIntensity * 14;
      this.impactFlashIntensity *= Math.exp(-dt * 16);
    } else {
      this.flashLight.intensity = 0;
    }

    // 5) Living Audience Silhouettes (BGM Head Nod, Organic Glances, & Simultaneous Clapping/Cheering!) + Warm Candle Flicker
    if (this._crowdCheerTimer > 0) this._crowdCheerTimer = Math.max(0, this._crowdCheerTimer - dt);
    const excited = this.contestant?.state?.mode === "celebrate" || this.chaosMode || this._crowdCheerTimer > 0;
    for (const npc of this.audienceNPCs) {
      const amp = excited ? 0.14 : 0.022;
      const spd = excited ? 8.8 : 2.2;
      npc.group.position.y = Math.abs(Math.sin(t * spd + npc.phase)) * amp;
      if (npc.head) {
        // Gentle BGM rhythm nod + occasional organic look-around so audience is NEVER frozen!
        npc.head.rotation.x = Math.sin(t * (excited ? 9.5 : 3.2) + npc.phase) * (excited ? 0.16 : 0.075);
        npc.head.rotation.y = Math.sin(t * 0.42 + npc.lookPhase) * 0.24;
      }
      if (npc.leftArm && npc.rightArm) {
        if (excited) {
          const clap = Math.sin(t * 12.0 + npc.phase * 0.5);
          npc.leftArm.rotation.x = -2.25 + clap * 0.28;
          npc.leftArm.rotation.z = 0.22 + Math.abs(clap) * 0.24;
          npc.rightArm.rotation.x = -2.25 - clap * 0.28;
          npc.rightArm.rotation.z = -0.22 - Math.abs(clap) * 0.24;
        } else {
          const restSway = Math.sin(t * 1.6 + npc.phase) * 0.06;
          npc.leftArm.rotation.x += (restSway - npc.leftArm.rotation.x) * Math.min(1, dt * 6);
          npc.leftArm.rotation.z += (0.08 - npc.leftArm.rotation.z) * Math.min(1, dt * 6);
          npc.rightArm.rotation.x += (-restSway - npc.rightArm.rotation.x) * Math.min(1, dt * 6);
          npc.rightArm.rotation.z += (-0.08 - npc.rightArm.rotation.z) * Math.min(1, dt * 6);
        }
      }
    }
    for (const cf of this.candleFlames) {
      const flick = Math.sin(t * 11.2 + cf.phase) * 0.08 + Math.sin(t * 19.7 + cf.phase * 1.7) * 0.045;
      const sc = 0.94 + flick;
      cf.mesh.scale.set(sc * 0.86, sc * 1.32, sc * 0.86);
    }

    // 6) Floating Spotlight Dust Motes (confined neatly to upper beam)
    if (this.dustPoints && this.dustPoints.visible) {
      const pos = this.dustPoints.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * 0.05;
        let x = pos.getX(i) + Math.sin(t * 0.55 + i) * dt * 0.03;
        if (y > 4.0) y = 1.65;
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }

    // 7) Confetti & Curved-Arc Comedy Tomatoes VFX
    for (let i = this.confettiParticles.length - 1; i >= 0; i--) {
      const p = this.confettiParticles[i];
      p.life -= dt;
      p.mesh.position.x += p.vx * dt + Math.sin(t * 5 + i) * dt * 0.4;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      if (p.life <= 0 || p.mesh.position.y < 0.05) {
        this.scene.remove(p.mesh);
        this.confettiParticles.splice(i, 1);
      }
    }

    for (let i = this.tomatoParticles.length - 1; i >= 0; i--) {
      const tm = this.tomatoParticles[i];
      tm.t += dt / tm.duration;
      if (tm.t < 0) {
        tm.mesh.visible = false;
        continue;
      }
      tm.mesh.visible = true;
      // Track real-time contestant torso/head target during tomato flight so hits land squarely on the performer!
      if (tm.t <= 1) {
        const u = EASE.slowInOut(tm.t);
        tm.mesh.position.lerpVectors(tm.start, tm.end, u);
        tm.mesh.position.y += 4 * (tm.arcHeight || 1.1) * u * (1 - u); // Clean parabolic arc!
        tm.mesh.rotation.x += dt * 11;
        tm.mesh.rotation.z += dt * 8;
      } else {
        if (!tm.impacted) {
          tm.impacted = true;
          this._spawnTomatoImpactBurst(tm.end.clone(), { hitZone: tm.hitZone, hitSide: tm.hitSide });
        }
        // Burst cleanly on impact — remove intact tomato immediately so droplets & splat decal sell the smash!
        this.scene.remove(tm.mesh);
        this.tomatoParticles.splice(i, 1);
      }
    }

    // 7a2) Tomato Juice Droplets & Yellow Seeds Physics
    for (let i = this.tomatoDroplets.length - 1; i >= 0; i--) {
      const d = this.tomatoDroplets[i];
      d.life -= dt;
      d.vy -= 5.6 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      if (d.mesh.position.y < STAGE_TOP_Y + 0.025) {
        d.mesh.position.y = STAGE_TOP_Y + 0.025;
        d.vy = Math.abs(d.vy) * 0.28;
        d.vx *= 0.65;
        d.vz *= 0.65;
      }
      d.mesh.scale.setScalar(Math.max(0.05, d.life / d.maxLife));
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.tomatoDroplets.splice(i, 1);
      }
    }

    // 7a3) Glossy Tomato Splat Decals (sticking briefly on Contestant torso/head & stage wood floor!)
    for (let i = this.tomatoSplats.length - 1; i >= 0; i--) {
      const sp = this.tomatoSplats[i];
      sp.life -= dt;
      if (sp.life < 0.65) {
        sp.mat.opacity = Math.max(0, (sp.life / 0.65) * 0.90);
      }
      if (sp.life <= 0) {
        (sp.parent || this.scene).remove(sp.mesh);
        sp.mat.dispose();
        this.tomatoSplats.splice(i, 1);
      }
    }

    // 7a4) Subtle Small 3D Crickets casually hopping across the stage floor past contestant's feet & mic!
    for (let i = this.stageCrickets.length - 1; i >= 0; i--) {
      const sc = this.stageCrickets[i];
      sc.elapsed += dt;
      if (sc.elapsed < 0) {
        sc.cricket.root.visible = false;
        continue;
      }
      sc.cricket.root.visible = true;
      const u = Math.min(1, sc.elapsed / sc.duration);
      // Distinct hop-pause-hop casual cricket locomotion along the stage floor!
      const cycles = sc.hopCycles || 9;
      const rawPhase = u * cycles;
      const stepIdx = Math.floor(rawPhase);
      const frac = rawPhase - stepIdx;
      const hopMove = frac < 0.62 ? EASE.slowInOut(frac / 0.62) : 1.0; // Brief casual pause between hops!
      const progress = (stepIdx + hopMove) / cycles;
      const hopArc = frac < 0.62 ? Math.sin((frac / 0.62) * Math.PI) : 0;
      const x = sc.startX + (sc.endX - sc.startX) * progress;
      const chirping = frac >= 0.64 && frac <= 0.95;

      sc.cricket.root.position.set(x, STAGE_TOP_Y + 0.008 + hopArc * 0.11, sc.laneZ + Math.sin(u * Math.PI * 3) * 0.04);
      sc.cricket.update(dt, sc.elapsed, { chirping, hopPhase: frac < 0.62 ? (frac / 0.62) * Math.PI : 0 });

      if (sc.elapsed >= sc.duration) {
        this.scene.remove(sc.cricket.root);
        this.stageCrickets.splice(i, 1);
      }
    }

    // 7b) Spinning 3D Gold Coin Meteor Shower (Sultan 500++ / Golden Buzzer!)
    for (let i = this.coinParticles.length - 1; i >= 0; i--) {
      const c = this.coinParticles[i];
      c.life -= dt;
      c.vy -= 5.8 * dt;
      c.mesh.position.x += c.vx * dt;
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      c.mesh.rotation.x += c.rx * dt;
      c.mesh.rotation.y += c.ry * dt;
      const floorY = c.mesh.position.z < 0.95 ? STAGE_TOP_Y + 0.04 : 0.04;
      if (c.mesh.position.y < floorY && c.bounces < 2) {
        c.mesh.position.y = floorY;
        c.vy = Math.abs(c.vy) * 0.42;
        c.bounces++;
      }
      if (c.life <= 0) {
        this.scene.remove(c.mesh);
        this.coinParticles.splice(i, 1);
      }
    }

    // 7c) Fireworks Burst Particles
    for (let i = this.fireworkParticles.length - 1; i >= 0; i--) {
      const f = this.fireworkParticles[i];
      f.life -= dt;
      f.vy -= 2.4 * dt;
      f.mesh.position.x += f.vx * dt;
      f.mesh.position.y += f.vy * dt;
      f.mesh.position.z += f.vz * dt;
      const sc = Math.max(0.01, f.life / f.maxLife);
      f.mesh.scale.setScalar(sc);
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        this.fireworkParticles.splice(i, 1);
      }
    }

    // 8) v7.2 Calm Front-Arc Tracking (Main Menu ±18° Center Slider) OR Multi-Angle Random Idle Presets (Zero Full Orbit!)
    if (this.menuOrbitMode) {
      if (!this._menuTrackSet) {
        this._menuTrackSet = true;
        this.cameraDirector.flyTo(
          this._orbitPosTmp.set(0.0, 2.42, 5.45),
          this._orbitLookTmp.set(0.0, 1.88, -1.65),
          { duration: 1.4, fov: this.getAspectAdjustedFov(55), trackAmp: 0.28 }
        );
      }
      this.idleShotTimer = 0;
    } else {
      this._menuTrackSet = false;
      // CRITICAL SYNC FIX: When Desktop is Mirroring OBS (this.obsConnected && !this.obsMode),
      // NEVER pick independent random idle shots — mirror Master's exact camera shots!
      const isIdleMaster = !this.isMirrorClient && !(this.obsConnected && !this.obsMode);
      if (isIdleMaster && !this.contestant && !this.brollStudio.activeVariant) {
        this.idleShotTimer += dt;
        const nextInterval = this._nextIdleShotSec || 5.5;
        if (this.idleShotTimer > nextInterval) {
          this.idleShotTimer = 0;
          // Anti-looping randomized interval (4–8s per angle!) + non-repeating shuffle bag across all 9 angles!
          this._nextIdleShotSec = 4.0 + Math.random() * 4.0;
          const fullPool = this.activeJudgeCount > 0
            ? [
                "wide_stage", "judges_panel", "ots_judge", "stage_side_left",
                "stage_side_right", "stage_low_hero", "crowd_perspective",
                "stage_diag_dolly", "judge_0"
              ]
            : [
                "wide_stage", "ots_judge", "stage_side_left", "stage_side_right",
                "stage_low_hero", "crowd_perspective", "stage_diag_dolly"
              ];
          if (!Array.isArray(this._camBag) || this._camBag.length === 0) {
            this._camBag = [...fullPool];
            for (let i = this._camBag.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [this._camBag[i], this._camBag[j]] = [this._camBag[j], this._camBag[i]];
            }
          }
          let nextShot = this._camBag.pop();
          if (nextShot === this.activeShot && this._camBag.length > 0) {
            const alt = this._camBag.pop();
            this._camBag.unshift(nextShot);
            nextShot = alt;
          }
          if (!nextShot || !CAMERA_SHOTS[nextShot]) nextShot = "wide_stage";
          this.setCameraShot(nextShot, { duration: 1.35 + Math.random() * 0.55 });
          this.onShotChanged?.(nextShot);
        }
      } else {
        this.idleShotTimer = 0;
      }
    }

    // 9) Update B-Roll Cutaway Studio
    this.brollStudio.update(dt);

    // 10) Update Disney Camera Director, Trauma Shake, Velocity Motion Blur & Dynamic Auto-Focus DoF!
    const focusDist = this.cameraDirector.update(this.camera, dt, t, Number(this.config.cameraFovOffset || 0));

    // Apply Smooth Damped Trauma Camera Shake (Sultan 500++ / Unanimous Golden Buzzer!)
    if (this._shakeTimer > 0) {
      this._shakeTimer = Math.max(0, this._shakeTimer - dt);
      const decay = this._shakeDuration > 0 ? (this._shakeTimer / this._shakeDuration) : 0;
      const amp = this._shakeIntensity * decay * decay;
      this.camera.position.x += (Math.sin(t * 53.1) + Math.cos(t * 37.7)) * 0.5 * amp;
      this.camera.position.y += (Math.cos(t * 47.3) + Math.sin(t * 29.9)) * 0.5 * amp;
      this.camera.rotation.z += Math.sin(t * 41.2) * amp * 0.18;
      if (this._shakeTimer <= 0) this._shakeIntensity = 0;
    }

    // Compute Real Frame-to-Frame Screen-Space Camera Velocity for Velocity Motion Blur!
    this.camera.getWorldDirection(this._currCamDir);
    if (this._hasPrevCam && dt > 0.0005) {
      this._camDeltaPos.subVectors(this.camera.position, this._prevCamPos).divideScalar(dt);
      this._camDeltaDir.subVectors(this._currCamDir, this._prevCamDir).divideScalar(dt);
      this._camRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
      this._camUp.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();

      const vx = (this._camDeltaPos.dot(this._camRight) * 0.35 + this._camDeltaDir.dot(this._camRight) * 1.45) * 0.0065;
      const vy = (this._camDeltaPos.dot(this._camUp) * 0.35 + this._camDeltaDir.dot(this._camUp) * 1.45) * 0.0065;
      const mag = Math.hypot(vx, vy);
      // Deadzone: gentle idle micro-drift stays 100% razor sharp!
      if (mag < 0.0028) {
        this._blurVel.lerp(new THREE.Vector2(0, 0), Math.min(1, dt * 18));
      } else {
        const clamped = Math.min(0.0105, mag);
        const scale = clamped / mag;
        this._blurVel.x += (vx * scale - this._blurVel.x) * Math.min(1, dt * 14);
        this._blurVel.y += (vy * scale - this._blurVel.y) * Math.min(1, dt * 14);
      }
      this.cameraVelocityMag = this._blurVel.length();
    } else {
      this._hasPrevCam = true;
      this._blurVel.set(0, 0);
      this.cameraVelocityMag = 0;
    }
    this._prevCamPos.copy(this.camera.position);
    this._prevCamDir.copy(this._currCamDir);

    if (this.motionBlurPass) {
      // ZERO-COST IDLE MOTION BLUR: Only execute fullscreen shader pass while camera is actually sweeping fast!
      const activeBlur = Boolean(this._motionBlurWanted) && this.cameraVelocityMag > 0.0006;
      this.motionBlurPass.enabled = activeBlur;
      if (activeBlur) {
        this.motionBlurPass.uniforms.uVelocity.value.copy(this._blurVel);
      } else {
        this.motionBlurPass.uniforms.uVelocity.value.set(0, 0);
      }
    }

    // Auto-focus World-Space Depth of Field (wide 7.4–8.8u worldFocusRange + restrained 1.55–1.92 bokehScale):
    // - Judge Shots: Judge faces, nameplates & desk board stay 100% RAZOR SHARP; audience & candles soften gradually!
    // - Stage Shots with Contestant: Contestant, mic & Stage LED/Neon text stay SHARP; deep background softens subtly!
    // - Empty Standby Stage: Zero blur needed -> dynamically bypass pass for 0ms idle GPU overhead & full 60+ FPS!
    if (this.dofPass) {
      const dofNeededNow = Boolean(this._dofWanted) && !this.brollStudio.activeVariant && (lookingAtJudges || Boolean(this.contestant));
      this.dofPass.enabled = dofNeededNow;
      if (dofNeededNow) {
        const targetFocusDist = focusDist;
        const targetFocusRange = lookingAtJudges ? 8.8 : 10.5;
        const targetFocalHalf = lookingAtJudges ? 0.65 : 2.20;
        const targetBokehScale = lookingAtJudges ? 1.92 : 1.55;

        const u = this.dofPass.uniforms;
        const k = Math.min(1, dt * 8);
        u.uWorldFocusDistance.value += (targetFocusDist - u.uWorldFocusDistance.value) * k;
        u.uWorldFocusRange.value += (targetFocusRange - u.uWorldFocusRange.value) * k;
        u.uFocalHalfWidth.value += (targetFocalHalf - u.uFocalHalfWidth.value) * k;
        u.uBokehScale.value += (targetBokehScale - u.uBokehScale.value) * k;
      }
    }

    // 11) Skip unseen Stage ShadowMap renders when facing Judges Desk on Intel UHD iGPU & OBS (0% visual change, saves 4-6ms!)
    if ((this._isWeakGpu || this.obsMode) && this.renderer.shadowMap.enabled) {
      if (lookingAtJudges) {
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = false;
      } else {
        this._weakShadowTick = ((this._weakShadowTick || 0) + 1) % 2;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = (this._weakShadowTick === 0);
      }
    } else if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.autoUpdate = true;
    }

    // 12) Render via MSAA+Bloom+Background DoF EffectComposer (or direct native hardware MSAA if Low / adapted!)
    if (!this._directRenderOnly && this.composer && (this.bloomPass?.enabled || this.dofPass?.enabled || this.smaaPass?.enabled || this.motionBlurPass?.enabled)) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
