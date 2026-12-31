// Senior Disney Animator Motion Engine — 12 Principles of Animation (Integrated from MarcelinoBudiman/make-disney-animation)
// STRICT RULE: Zero linear interpolation for motion paths! All trajectories use exact cubic-bezier curves,
// damped harmonic spring physics, volume-preserving squash & stretch, anticipation + vacuum pauses,
// curved 3D arcs, weight/gravity settling, and asymmetric staggered follow-through.

import * as THREE from "three";

export function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

// Exact Cubic-Bezier solver (Newton-Raphson + bisection fallback)
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t) => (3 * ax * t + 2 * bx) * t + cx;

  return function evalBezier(x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const dx = sampleX(t) - x;
      if (Math.abs(dx) < 1e-5) return sampleY(t);
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-5) break;
      t -= dx / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 10; i++) {
      const sx = sampleX(t);
      if (Math.abs(sx - x) < 1e-5) break;
      if (sx < x) lo = t;
      else hi = t;
      t = 0.5 * (lo + hi);
    }
    return sampleY(t);
  };
}

// Curated Disney Timing & Easing Curves (Non-Linear Organic Feel)
export const EASE = {
  anticipate:     cubicBezier(0.68, -0.55, 0.27, 1.55), // Wind-up pull back -> snappy release -> overshoot
  overshootPop:   cubicBezier(0.34, 1.56, 0.64, 1.0),   // Scoreboard cards, punchline flourish, pop-in
  snapSettle:     cubicBezier(0.16, 1.0, 0.3, 1.0),     // Fast burst -> silky cushioned rest
  weightDrop:     cubicBezier(0.55, 0.06, 0.68, 0.19),  // Gravity acceleration downward
  weightRebound:  cubicBezier(0.22, 1.28, 0.36, 1.0),   // Heavy squash recovery
  cinematicCam:   cubicBezier(0.42, 0.0, 0.14, 1.0),    // Speedramp camera dolly & focus pull
  slowInOut:      cubicBezier(0.45, 0.05, 0.55, 0.95),  // Organic breathing & subtle swaying
  comedySnap:     cubicBezier(0.2, 1.42, 0.38, 0.98)    // Expressive cartoon reaction snap
};

// Damped Harmonic Oscillator (Spring Physics — sub-stepped for rock-solid stability at any FPS)
export class Spring1D {
  constructor(initial = 0, stiffness = 170, damping = 18, mass = 1) {
    this.value = initial;
    this.target = initial;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
    this.mass = mass;
  }

  setTarget(t) {
    this.target = t;
  }

  impulse(v) {
    this.velocity += v;
  }

  snap(v) {
    this.value = v;
    this.target = v;
    this.velocity = 0;
  }

  step(dt) {
    const safeDt = Math.min(0.05, Math.max(0.0005, dt));
    const subSteps = Math.max(1, Math.ceil(safeDt / 0.008));
    const h = safeDt / subSteps;
    for (let i = 0; i < subSteps; i++) {
      const force = -this.stiffness * (this.value - this.target) - this.damping * this.velocity;
      const accel = force / this.mass;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

export class Spring3D {
  constructor(initial = new THREE.Vector3(), stiffness = 110, damping = 17) {
    this.x = new Spring1D(initial.x, stiffness, damping);
    this.y = new Spring1D(initial.y, stiffness, damping);
    this.z = new Spring1D(initial.z, stiffness, damping);
    this.vec = new THREE.Vector3(initial.x, initial.y, initial.z);
  }

  setTarget(v) {
    this.x.setTarget(v.x);
    this.y.setTarget(v.y);
    this.z.setTarget(v.z);
  }

  impulse(vx, vy, vz) {
    this.x.impulse(vx);
    this.y.impulse(vy);
    this.z.impulse(vz);
  }

  snap(v) {
    this.x.snap(v.x);
    this.y.snap(v.y);
    this.z.snap(v.z);
    this.vec.copy(v);
  }

  step(dt) {
    this.vec.set(this.x.step(dt), this.y.step(dt), this.z.step(dt));
    return this.vec;
  }
}

// Principle #1: Volume-Preserving Squash & Stretch (scaleX * scaleY * scaleZ === 1.0)
export function applySquashStretch(object3D, stretchY = 1.0, baseScale = 1.0) {
  const sy = Math.max(0.62, Math.min(1.42, stretchY));
  const invRoot = 1.0 / Math.sqrt(sy);
  object3D.scale.set(invRoot * baseScale, sy * baseScale, invRoot * baseScale);
}

// Principle #7: Curved Quadratic 3D Arc (NEVER straight-line linear interpolation!)
export function evalQuadraticArc(outVec, start, control, end, easedT) {
  const u = easedT;
  const inv = 1 - u;
  outVec.set(
    inv * inv * start.x + 2 * inv * u * control.x + u * u * end.x,
    inv * inv * start.y + 2 * inv * u * control.y + u * u * end.y,
    inv * inv * start.z + 2 * inv * u * control.z + u * u * end.z
  );
  return outVec;
}

// Parabolic Jump Trajectory with Disney Anticipation -> Launch Stretch -> Apex Hang -> Weighted Squash Landing
// Returns { pos, stretchY, pitch, headDropY, shoulderDropY, phase }
export function evalDisneyJumpArc(uRaw, startPos, endPos, apexHeight = 1.15) {
  const u = clamp01(uRaw);
  const pos = new THREE.Vector3();

  // Phase A (0.00 - 0.22): Anticipation Crouch + Subtle Coiled Micro-Tremor
  if (u < 0.22) {
    const p = EASE.slowInOut(u / 0.22);
    const tremor = Math.sin(u * 185) * 0.012 * p;
    pos.copy(startPos);
    pos.x += tremor;
    return {
      pos,
      stretchY: 1.0 - 0.21 * p,        // Deep crouch squash (0.79)
      pitch: 0.24 * p,                 // Lean forward into jump
      headDropY: -0.055 * p,
      shoulderDropY: -0.045 * p,
      armRaise: -0.45 * p,             // Arms swing back for launch momentum!
      phase: "anticipation"
    };
  }

  // Phase B (0.22 - 0.76): Explosive Parabolic Arc with Hang-Time Ease + Volume Stretch
  if (u < 0.76) {
    const airU = (u - 0.22) / 0.54;
    // Slight slow-out near apex for hang-time readability!
    const horizT = EASE.slowInOut(airU);
    const midControl = new THREE.Vector3(
      (startPos.x + endPos.x) * 0.5,
      Math.max(startPos.y, endPos.y) + apexHeight * 1.9,
      (startPos.z + endPos.z) * 0.5 + 0.35 // Subtle curved horizontal arc toward camera!
    );
    evalQuadraticArc(pos, startPos, midControl, endPos, horizT);

    // Velocity derivative peaks at takeoff (airU ~ 0) & descent (airU ~ 1), flattens at apex (airU ~ 0.5)
    const takeoffBurst = Math.exp(-airU * 6.0);
    const descentStretch = Math.pow(Math.max(0, (airU - 0.52) / 0.48), 1.6);
    const stretchY = 1.0 + 0.22 * takeoffBurst + 0.14 * descentStretch - 0.04 * Math.sin(airU * Math.PI);
    const pitch = -0.22 * (1 - airU) + 0.20 * airU;

    return {
      pos,
      stretchY,
      pitch,
      headDropY: 0.035 * Math.sin(airU * Math.PI),
      shoulderDropY: 0.03 * Math.sin(airU * Math.PI),
      armRaise: 1.15 * Math.sin(airU * Math.PI), // Expressive mid-air arc arms!
      phase: "airborne"
    };
  }

  // Phase C (0.76 - 1.00): Heavy Gravity Impact -> Delayed Head & Shoulder Compression -> Settle
  const landU = (u - 0.76) / 0.24;
  pos.copy(endPos);

  // Pelvis compresses immediately on touchdown, then rebounds cleanly past 1.0 to 1.04 and settles
  const impactSquash = Math.sin(landU * Math.PI) * Math.exp(-landU * 1.6);
  const reboundWave = Math.sin(Math.max(0, landU - 0.35) * Math.PI * 1.54) * 0.06 * (1 - landU);
  const stretchY = 1.0 - 0.24 * impactSquash + reboundWave;

  // CRITICAL DISNEY WEIGHT RULE: Head & shoulders follow-through drop SLIGHTLY LATER than pelvis!
  const delayedShoulderU = clamp01((landU - 0.09) / 0.91);
  const delayedHeadU = clamp01((landU - 0.15) / 0.85);
  const shoulderDropY = -0.095 * Math.sin(delayedShoulderU * Math.PI) * Math.exp(-delayedShoulderU * 1.2);
  const headDropY = -0.115 * Math.sin(delayedHeadU * Math.PI) * Math.exp(-delayedHeadU * 1.1);

  return {
    pos,
    stretchY,
    pitch: 0.18 * impactSquash - 0.05 * reboundWave,
    headDropY,
    shoulderDropY,
    armRaise: -0.25 * impactSquash,
    phase: "landing_settle"
  };
}

// Micro-tremor helper for high-tension anticipation (60-140Hz feel scaled to visual frame rhythm)
export function evalMicroTremor(timeSec, intensity = 1.0, freq = 52) {
  return (Math.sin(timeSec * freq) * 0.65 + Math.cos(timeSec * freq * 1.63) * 0.35) * intensity;
}

// Multi-Bone Asymmetric Secondary Physics Rig (Guarantees Follow-Through & Overlapping Action!)
// Every element has a DIFFERENT stiffness, damping, and phase lag so motion NEVER looks robotic!
export class DisneySecondaryRig {
  constructor(seed = 0) {
    const j = (seed % 7) * 0.04;
    this.squashSpring   = new Spring1D(1.0, 210 + j * 40, 15.5); // Fast elastic body squash
    this.shoulderSpring = new Spring1D(0.0, 135 + j * 30, 11.5); // Slower heavy shoulder compression
    this.headDropSpring = new Spring1D(0.0, 108 + j * 25, 9.8);  // Delayed weighted head follow-through
    this.headYawSpring  = new Spring1D(0.0, 95, 11.2);
    this.headPitchSpring= new Spring1D(0.0, 105, 10.6);
    this.hairPitchSpring= new Spring1D(0.0, 68, 6.2);            // Loose bouncy hair lag
    this.hairRollSpring = new Spring1D(0.0, 62, 5.8);
    this.leftArmSpring  = new Spring1D(0.0, 118, 11.0);          // Asymmetric left/right arm speeds
    this.rightArmSpring = new Spring1D(0.0, 142, 12.4);
    this.browSpring     = new Spring1D(0.0, 240, 16.0);
    this.jawSpring      = new Spring1D(0.0, 320, 20.0);
    this.phaseOffset    = (seed * 1.37) % (Math.PI * 2);
  }

  // Trigger a gravity settle pulse (e.g., when finishing speech or landing!)
  triggerWeightSettle(strength = 1.0) {
    this.squashSpring.impulse(-1.45 * strength);
    this.shoulderSpring.impulse(-0.62 * strength);
    this.headDropSpring.impulse(-0.78 * strength);
    this.hairPitchSpring.impulse(1.15 * strength);
  }

  // Trigger an exaggerated laugh/shock burst with asymmetric arm & hair overlap
  triggerComedyBurst(strength = 1.0) {
    this.squashSpring.impulse(2.1 * strength);
    this.headPitchSpring.impulse(-1.4 * strength);
    this.hairPitchSpring.impulse(2.2 * strength);
    this.leftArmSpring.impulse(1.8 * strength);
    this.rightArmSpring.impulse(2.3 * strength);
  }

  step(dt) {
    return {
      squash: this.squashSpring.step(dt),
      shoulderY: this.shoulderSpring.step(dt),
      headDropY: this.headDropSpring.step(dt),
      headYaw: this.headYawSpring.step(dt),
      headPitch: this.headPitchSpring.step(dt),
      hairPitch: this.hairPitchSpring.step(dt),
      hairRoll: this.hairRollSpring.step(dt),
      leftArm: this.leftArmSpring.step(dt),
      rightArm: this.rightArmSpring.step(dt),
      brow: this.browSpring.step(dt),
      jaw: this.jawSpring.step(dt)
    };
  }
}

// v7.2 Broadcast TV / Concert Dynamic Camera Director (Anti-Pusing, Zero Dip-Down, Smooth Horizontal Panning & Slow ±15°–20° Front Tracking)
export class DisneyCameraDirector {
  constructor() {
    this.currentPos = new THREE.Vector3(0, 2.04, 4.18);
    this.targetPos = new THREE.Vector3(0, 2.04, 4.18);
    this.currentLook = new THREE.Vector3(0, 1.48, -0.58);
    this.targetLook = new THREE.Vector3(0, 1.48, -0.58);
    this.currentFov = 54;
    this.targetFov = 54;

    // Eye-level horizontal yaw + monotonic pitch orientation (MATHEMATICALLY prevents dip-down at the floor during 180° pans!)
    const initDir = new THREE.Vector3().subVectors(this.targetLook, this.targetPos);
    this.currentDist = Math.max(0.5, initDir.length());
    this.targetDist = this.currentDist;
    this.currentYaw = Math.atan2(initDir.x, initDir.z);
    this.targetYaw = this.currentYaw;
    this.currentPitch = Math.asin(THREE.MathUtils.clamp(initDir.y / this.currentDist, -0.42, 0.42));
    this.targetPitch = this.currentPitch;

    // Smooth THREE.MathUtils.damp responsiveness (lambda: calm & broadcast-cinematic!)
    this.posLambda = 3.2;
    this.rotLambda = 3.6;
    this.fovLambda = 3.5;

    // Slow Cinematic Front-Arc Slider Tracking (strictly limited to ±15°..±20° front arc, NEVER full orbit!)
    this.slowTrackAmp = 0.28; // radians (~16°)
    this.slowTrackSpeed = 0.15; // Math.sin(time * 0.15) — ultra-calm, zero nausea!
    this.trackBaseRadius = Math.hypot(this.targetPos.x - this.targetLook.x, this.targetPos.z - this.targetLook.z);
    this.trackBaseAngle = Math.atan2(this.targetPos.x - this.targetLook.x, this.targetPos.z - this.targetLook.z);

    // Subtle impact recoil (clamped gentle punch, zero vertical nausea!)
    this.recoilAmp = 0;
    this.recoilTime = 0;
    this.recoilFreq = 26;

    // Scratch vectors (zero per-frame GC allocation)
    this._dirTmp = new THREE.Vector3();
    this._desiredPos = new THREE.Vector3();
    this._finalLook = new THREE.Vector3();

    // Compatibility shim for callers reading fovSpring
    this.fovSpring = {
      value: this.currentFov,
      setTarget: (v) => { this.targetFov = v; },
      snap: (v) => { this.currentFov = v; this.targetFov = v; this.fovSpring.value = v; }
    };
  }

  _syncAnglesFromEndpoints(pos, look) {
    this._dirTmp.subVectors(look, pos);
    const dist = Math.max(0.5, this._dirTmp.length());
    const yaw = Math.atan2(this._dirTmp.x, this._dirTmp.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(this._dirTmp.y / dist, -0.42, 0.42));
    return { dist, yaw, pitch };
  }

  snapTo(pos, look, fov = 52, { trackAmp = 0.18 } = {}) {
    this.currentPos.copy(pos);
    this.targetPos.copy(pos);
    this.currentLook.copy(look);
    this.targetLook.copy(look);
    this.currentFov = fov;
    this.targetFov = fov;
    this.fovSpring.value = fov;

    const a = this._syncAnglesFromEndpoints(pos, look);
    this.currentDist = this.targetDist = a.dist;
    this.currentYaw = this.targetYaw = a.yaw;
    this.currentPitch = this.targetPitch = a.pitch;

    this.slowTrackAmp = Math.max(0, Math.min(0.35, Number(trackAmp) || 0));
    this.trackBaseRadius = Math.hypot(pos.x - look.x, pos.z - look.z);
    this.trackBaseAngle = Math.atan2(pos.x - look.x, pos.z - look.z);
  }

  // Smooth Eye-Level Horizontal Pan & Dolly Transition (ZERO Dip-Down! Uses THREE.MathUtils.damp!)
  flyTo(targetPos, targetLook, { duration = 1.15, fov = 50, trackAmp = 0.18 } = {}) {
    this.targetPos.copy(targetPos);
    this.targetLook.copy(targetLook);
    this.targetFov = fov;

    const a = this._syncAnglesFromEndpoints(targetPos, targetLook);
    this.targetDist = a.dist;
    this.targetYaw = a.yaw;
    this.targetPitch = a.pitch;

    // Derive smooth damping lambda from desired transition duration (slower & gentler for wide pans!)
    const dur = Math.max(0.45, Math.min(2.4, Number(duration) || 1.15));
    const yawGap = Math.abs(Math.atan2(Math.sin(this.targetYaw - this.currentYaw), Math.cos(this.targetYaw - this.currentYaw)));
    const isLargePan = yawGap > 1.4; // Stage <-> Judges horizontal sweep
    this.posLambda = isLargePan ? Math.max(2.3, 3.1 / dur) : Math.max(2.6, 3.8 / dur);
    this.rotLambda = isLargePan ? Math.max(2.6, 3.4 / dur) : Math.max(3.0, 4.4 / dur);
    this.fovLambda = Math.max(2.6, 3.6 / dur);

    // Clamp Slow Front-Arc Tracking strictly within ±20° (0.35 rad) — NEVER full orbit!
    this.slowTrackAmp = Math.max(0, Math.min(0.35, Number(trackAmp) || 0));
    this.trackBaseRadius = Math.hypot(targetPos.x - targetLook.x, targetPos.z - targetLook.z);
    this.trackBaseAngle = Math.atan2(targetPos.x - targetLook.x, targetPos.z - targetLook.z);
  }

  // Gentle damped recoil punch on major comedy impacts (no vertical plunge!)
  triggerImpactRecoil(strength = 0.12) {
    this.recoilAmp = Math.max(this.recoilAmp, Math.min(0.14, strength * 0.75));
    this.recoilTime = 0;
  }

  update(camera, dt, elapsedSec, fovOffset = 0) {
    // 1) Compute Slow Cinematic Front-Arc Slider position around targetLook (Math.sin(t * 0.15), ±15°..±20° max!)
    if (this.slowTrackAmp > 0.001 && this.trackBaseRadius > 0.4) {
      const angleOffset = Math.sin(elapsedSec * this.slowTrackSpeed) * this.slowTrackAmp;
      const trackAngle = this.trackBaseAngle + angleOffset;
      this._desiredPos.set(
        this.targetLook.x + Math.sin(trackAngle) * this.trackBaseRadius,
        this.targetPos.y, // STRICT EYE-LEVEL Y LOCK — ZERO vertical dip!
        this.targetLook.z + Math.cos(trackAngle) * this.trackBaseRadius
      );
      const tracked = this._syncAnglesFromEndpoints(this._desiredPos, this.targetLook);
      this.targetYaw = tracked.yaw;
      this.targetPitch = tracked.pitch;
      this.targetDist = tracked.dist;
    } else {
      this._desiredPos.copy(this.targetPos);
    }

    // 2) Smooth Eye-Level Position Glide via THREE.MathUtils.damp (NO downward dip, NO parabolic jump!)
    this.currentPos.x = THREE.MathUtils.damp(this.currentPos.x, this._desiredPos.x, this.posLambda, dt);
    this.currentPos.y = THREE.MathUtils.damp(this.currentPos.y, this._desiredPos.y, this.posLambda, dt);
    this.currentPos.z = THREE.MathUtils.damp(this.currentPos.z, this._desiredPos.z, this.posLambda, dt);

    // 3) Smooth Horizontal Panning Yaw + Strictly Monotonic Eye-Level Pitch (NEVER plunges toward floor!)
    let dYaw = Math.atan2(Math.sin(this.targetYaw - this.currentYaw), Math.cos(this.targetYaw - this.currentYaw));
    // Deterministic smooth clockwise preference when nearly 180° opposite (Stage <-> Judges pan)
    if (Math.abs(Math.abs(dYaw) - Math.PI) < 0.04) dYaw = Math.PI;
    const stepYaw = THREE.MathUtils.damp(0, dYaw, this.rotLambda, dt);
    this.currentYaw += stepYaw;
    this.currentPitch = THREE.MathUtils.damp(this.currentPitch, this.targetPitch, this.rotLambda, dt);
    this.currentDist = THREE.MathUtils.damp(this.currentDist, this.targetDist, this.posLambda, dt);

    // Reconstruct smooth eye-level lookAt point from horizontal yaw + monotonic pitch!
    const cosP = Math.cos(this.currentPitch);
    this.currentLook.set(
      this.currentPos.x + Math.sin(this.currentYaw) * cosP * this.currentDist,
      this.currentPos.y + Math.sin(this.currentPitch) * this.currentDist,
      this.currentPos.z + Math.cos(this.currentYaw) * cosP * this.currentDist
    );

    // 4) Smooth FOV Damping
    this.currentFov = THREE.MathUtils.damp(this.currentFov, this.targetFov, this.fovLambda, dt);
    this.fovSpring.value = this.currentFov;

    // 5) Ultra-subtle organic steadicam micro-life (keeps stream 100% live & non-static without any nausea!)
    const calmBreathX = Math.sin(elapsedSec * 0.27) * 0.014;
    const calmBreathY = Math.cos(elapsedSec * 0.21) * 0.006;

    let shakeX = 0, shakeY = 0;
    if (this.recoilAmp > 0.001) {
      this.recoilTime += dt;
      const decay = Math.exp(-this.recoilTime * 9.5);
      shakeX = Math.sin(this.recoilTime * this.recoilFreq) * this.recoilAmp * decay;
      shakeY = Math.cos(this.recoilTime * this.recoilFreq * 1.19) * this.recoilAmp * 0.45 * decay;
      if (decay < 0.02) this.recoilAmp = 0;
    }

    camera.position.set(
      this.currentPos.x + calmBreathX + shakeX,
      this.currentPos.y + calmBreathY + shakeY,
      this.currentPos.z
    );
    camera.lookAt(this.currentLook.x, this.currentLook.y, this.currentLook.z);

    const nextFov = Math.max(24, Math.min(78, this.currentFov + fovOffset));
    if (Math.abs(camera.fov - nextFov) > 0.03) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    return this.currentDist;
  }
}
