// Native Local HD 3D Stage Preview Engine for /host & /juri (100% Visual Parity with Desktop App + Local Graphics Overrides!)
// Uses the EXACT SAME ComedyStage3D rendering pipeline (Shadows, Planar Reflection, Bloom, SMAA, Motion Blur, ACES Filmic)
// with per-device localStorage graphics settings (Ultra / High / Medium / Low) that never affect Desktop or other judges!

import { ComedyStage3D } from "./scene3d.js";
import { JUDGES_ROSTER, mapScoreToJudgeExpression, resolveEffectiveAiJudges } from "./comedyPresets.js";
import { loadLocalGfxPrefs } from "./localGfxPrefs.js";

export class NativeStagePreview3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.stage = null;
    this.activeContestantId = null;
    this.localGfx = loadLocalGfxPrefs();
    this.pendingState = {
      config: null,
      room: null,
      liveSync: null,
      contestant: null
    };
  }

  _buildMergedGfxConfig() {
    const srv = this.pendingState.config || {};
    return {
      showTitle: srv.showTitle,
      showSubtitle: srv.showSubtitle,
      ledIdleTitle: srv.ledIdleTitle,
      ledIdleSubtitle: srv.ledIdleSubtitle,
      deskBoardTitle: srv.deskBoardTitle,
      deskBoardSubtitle: srv.deskBoardSubtitle,
      deskTheme: srv.deskTheme,
      cameraFovOffset: srv.cameraFovOffset,
      cameraDistanceOffset: srv.cameraDistanceOffset,
      bloomStrength: srv.bloomStrength ?? 0.2,
      enableDustParticles: srv.enableDustParticles !== false,
      localParityMode: true,
      graphicsQuality: this.localGfx.graphicsQuality,
      enableShadows: this.localGfx.enableShadows,
      enableBloom: this.localGfx.enableBloom,
      enableDoF: this.localGfx.enableDoF,
      enableVolumetricLights: this.localGfx.enableVolumetricLights,
      enablePlanarReflection: this.localGfx.enablePlanarReflection,
      motionBlurEnabled: this.localGfx.motionBlurEnabled,
      dprScale: this.localGfx.dprScale ?? 1.0
    };
  }

  mount() {
    if (this.stage || !this.canvas) return;
    this.stage = new ComedyStage3D(this.canvas, {
      mobileLite: false,
      isMirrorClient: true,
      ...this._buildMergedGfxConfig()
    });
    this.stage.start();

    this.stage.applyGraphicsSettings(this._buildMergedGfxConfig());
    if (this.pendingState.room) this.syncRoom(this.pendingState.room);
    if (this.pendingState.contestant) this.syncContestant(this.pendingState.contestant);
    if (this.pendingState.liveSync) this.applyStageSync(this.pendingState.liveSync, true);

    requestAnimationFrame(() => this.stage?.handleResize());
    window.addEventListener("resize", () => this.stage?.handleResize());
  }

  resize() {
    this.stage?.handleResize();
  }

  applyLocalGfx(prefs) {
    if (!prefs) return;
    this.localGfx = { ...this.localGfx, ...prefs };
    if (this.stage) {
      this.stage.applyGraphicsSettings({ ...this._buildMergedGfxConfig(), _userOverride: true });
    }
  }

  applyConfig(cfg) {
    if (!cfg) return;
    this.pendingState.config = { ...(this.pendingState.config || {}), ...cfg };
    if (!this.stage) return;
    this.stage.applyGraphicsSettings(this._buildMergedGfxConfig());
    if (this.pendingState.room && this.pendingState.room.mode !== "live_panel") {
      this.syncRoom(this.pendingState.room);
    }
  }

  syncRoom(room) {
    if (!room) return;
    this.pendingState.room = room;
    if (!this.stage) return;
    const isLive = room.mode === "live_panel";
    const roster = isLive ? (room.judges || []) : resolveEffectiveAiJudges(this.pendingState.config?.customAiJudges);
    this.stage.syncJudgePanelLayout(roster);
  }

  syncContestant(contestant) {
    this.pendingState.contestant = contestant || null;
    if (!this.stage) return;
    if (!contestant) {
      if (this.activeContestantId) {
        this.activeContestantId = null;
        this.stage.removeContestantImmediate();
        this.stage.setVipCarpet(false, false);
        this.stage.stageLedScreen.setIdle(this.pendingState.config?.showTitle || "PANGGUNG JOKES RECEH");
      }
      return;
    }
    if (this.activeContestantId !== contestant.id) {
      this.activeContestantId = contestant.id;
      this.stage.enterContestant(contestant);
    }
  }

  applyStageSync(sync, instant = false) {
    if (!sync) return;
    this.pendingState.liveSync = { ...(this.pendingState.liveSync || {}), ...sync };
    if (!this.stage) return;
    if (sync.mood) {
      this.stage.setStageMood(sync.mood, { chaos: Boolean(sync.chaos) });
    }
    if (sync.shot) {
      this.stage.setCameraShot(sync.shot, { duration: instant ? 0 : 0.65, instant });
    }
    if (sync.contestantMode && this.stage.contestant) {
      this.stage.contestant.setMode(sync.contestantMode, sync.contestantEmotion || "friendly");
    }
    if (sync.isComedianSpeaking !== undefined) {
      this.stage.setSpeaking(sync.isComedianSpeaking ? "contestant" : "none", Number(sync.contestantAmp || 0));
    }
  }

  setContestantMouth(amp = 0, isSpeaking = false) {
    if (!this.stage) return;
    const cleanAmp = Math.max(0, Math.min(1, Number(amp) || 0));
    this.stage.setSpeaking(isSpeaking || cleanAmp > 0.03 ? "contestant" : "none", cleanAmp);
  }

  applyContestantAnim({ isComedianSpeaking, mode, emotion, amp } = {}) {
    if (!this.stage) return;
    if (mode && this.stage.contestant) {
      this.stage.contestant.setMode(mode, emotion || "friendly");
    }
    if (isComedianSpeaking !== undefined || amp !== undefined) {
      this.setContestantMouth(amp ?? 0, Boolean(isComedianSpeaking));
    }
  }

  setJudgeMouth(slotIndex, amp) {
    this.stage?.setLiveJudgeMouth(slotIndex, amp, amp > 0.06);
  }

  handleJudgeSpotlight(slotIndex = 0) {
    this.stage?.spotlightJudge(slotIndex);
  }

  handleUnanimousGolden() {
    this.stage?.triggerUnanimousGoldenCelebration();
  }

  handleVote({ slotIndex, kind, value, autoExpression = null, buzzer = null }) {
    if (!this.stage || typeof slotIndex !== "number") return;
    if (kind === "golden") {
      this.stage.triggerJudgeReaction(slotIndex, { reaction: "standing_ovation", buzzer: "green" });
      this.stage.revealJudgeScore(slotIndex, 10);
      this.stage.spawnConfettiBurst(26);
    } else if (kind === "laugh") {
      this.stage.triggerJudgeReaction(slotIndex, { reaction: "laugh_wild" });
    } else if (kind === "garing") {
      this.stage.triggerJudgeReaction(slotIndex, { reaction: "facepalm", buzzer: "red" });
    } else if (kind === "score") {
      const mapped = mapScoreToJudgeExpression(value);
      const rx = autoExpression || mapped.reaction;
      const bz = buzzer !== undefined ? buzzer : mapped.buzzer;
      this.stage.triggerJudgeReaction(slotIndex, { reaction: rx, buzzer: bz });
      this.stage.revealJudgeScore(slotIndex, value);
      if (Number(value) >= 9) this.stage.spawnConfettiBurst(18);
    } else if (kind === "reaction") {
      this.stage.triggerJudgeReaction(slotIndex, { reaction: value || "clap", buzzer });
    } else if (kind === "buzzer") {
      this.stage.triggerJudgeReaction(slotIndex, { reaction: value === "red" ? "facepalm" : "laugh_wild", buzzer: value });
    }
  }

  handleGift(g = {}) {
    if (!this.stage) return;
    const coins = Number(g.coins || 1);
    if (g.godTier || coins >= 500) {
      this.stage.setVipCarpet(true, true);
      this.stage.triggerCameraShake(0.25, 1.1);
      this.stage.triggerAllJudgesStandingOvation();
      this.stage.spawnCoinMeteorShower(32);
      this.stage.spawnConfettiBurst(36);
      this.stage.spawnFireworksBurst(3);
    } else if (g.stageTakeover || coins >= 400) {
      this.stage.setVipCarpet(true, false);
      this.stage.spawnFireworksBurst(2);
      this.stage.spawnConfettiBurst(28);
    } else if (g.resetQueue || coins >= 200) {
      this.stage.spawnCoinMeteorShower(18);
      this.stage.spawnConfettiBurst(24);
    } else if (coins >= 50) {
      this.stage.spawnConfettiBurst(20);
    } else if (g.tier === "tomato") {
      this.stage.spawnTomatoRain(3);
    }
  }

  resetStage() {
    this.activeContestantId = null;
    this.pendingState.contestant = null;
    if (!this.stage) return;
    this.stage.hideBRoll("wide_stage");
    this.stage.removeContestantImmediate();
    this.stage.resetJudgeDeskForNewRound();
    this.stage.stageLedScreen.setIdle(this.pendingState.config?.showTitle || "PANGGUNG JOKES RECEH");
  }
}
