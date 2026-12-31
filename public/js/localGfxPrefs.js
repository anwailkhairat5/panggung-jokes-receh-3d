// Local Per-Device 3D Graphics Settings for /juri & /host (Saved in localStorage — never modifies Desktop Host or other judges!)

const STORAGE_KEY = "pjr_local_gfx_v1";

export const LOCAL_GFX_PRESETS = {
  ultra: {
    graphicsQuality: "ultra",
    enableShadows: true,
    enableBloom: true,
    enableDoF: true,
    enableVolumetricLights: true,
    enablePlanarReflection: true,
    motionBlurEnabled: true,
    dprScale: 1.0
  },
  high: {
    graphicsQuality: "high",
    enableShadows: true,
    enableBloom: true,
    enableDoF: true,
    enableVolumetricLights: true,
    enablePlanarReflection: true,
    motionBlurEnabled: true,
    dprScale: 1.0
  },
  medium: {
    graphicsQuality: "medium",
    enableShadows: true,
    enableBloom: true,
    enableDoF: false,
    enableVolumetricLights: true,
    enablePlanarReflection: false,
    motionBlurEnabled: false,
    dprScale: 1.0
  },
  low: {
    graphicsQuality: "low",
    enableShadows: false,
    enableBloom: false,
    enableDoF: false,
    enableVolumetricLights: false,
    enablePlanarReflection: false,
    motionBlurEnabled: false,
    dprScale: 1.0
  }
};

export function loadLocalGfxPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const q = LOCAL_GFX_PRESETS[parsed?.graphicsQuality] ? parsed.graphicsQuality : "ultra";
      const base = LOCAL_GFX_PRESETS[q];
      return {
        graphicsQuality: q,
        enableShadows: parsed.enableShadows !== undefined ? Boolean(parsed.enableShadows) : base.enableShadows,
        enableBloom: parsed.enableBloom !== undefined ? Boolean(parsed.enableBloom) : base.enableBloom,
        enableDoF: q === "low" ? false : (parsed.enableDoF !== undefined ? Boolean(parsed.enableDoF) : base.enableDoF),
        enableVolumetricLights: parsed.enableVolumetricLights !== undefined ? Boolean(parsed.enableVolumetricLights) : base.enableVolumetricLights,
        enablePlanarReflection: parsed.enablePlanarReflection !== undefined ? Boolean(parsed.enablePlanarReflection) : base.enablePlanarReflection,
        motionBlurEnabled: parsed.motionBlurEnabled !== undefined ? Boolean(parsed.motionBlurEnabled) : base.motionBlurEnabled,
        dprScale: 1.0
      };
    }
  } catch (_) {}
  return { ...LOCAL_GFX_PRESETS.ultra };
}

export function saveLocalGfxPrefs(prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch (_) {}
}

export function bindLocalGfxModal({
  openBtn,
  modalEl,
  closeBtn,
  presetRow,
  chkShadows,
  chkBloom,
  chkDof,
  chkRefl,
  chkMotionBlur,
  badgeEl,
  onChange
}) {
  let state = loadLocalGfxPrefs();

  const labelMap = {
    ultra: "Ultra HD",
    high: "High",
    medium: "Medium",
    low: "Low 60fps"
  };

  const syncUi = () => {
    presetRow?.querySelectorAll("[data-lgfx]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lgfx === state.graphicsQuality);
    });
    if (chkShadows) chkShadows.checked = Boolean(state.enableShadows);
    if (chkBloom) chkBloom.checked = Boolean(state.enableBloom);
    if (chkDof) chkDof.checked = Boolean(state.enableDoF) && state.graphicsQuality !== "low";
    if (chkRefl) chkRefl.checked = Boolean(state.enablePlanarReflection);
    if (chkMotionBlur) chkMotionBlur.checked = Boolean(state.motionBlurEnabled);
    if (badgeEl) badgeEl.textContent = labelMap[state.graphicsQuality] || "Ultra HD";
  };

  const commit = () => {
    saveLocalGfxPrefs(state);
    syncUi();
    onChange?.({ ...state });
  };

  openBtn?.addEventListener("click", () => {
    syncUi();
    modalEl?.classList.remove("hidden");
  });
  closeBtn?.addEventListener("click", () => modalEl?.classList.add("hidden"));
  modalEl?.addEventListener("click", (e) => {
    if (e.target === modalEl) modalEl.classList.add("hidden");
  });

  presetRow?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-lgfx]");
    if (!btn) return;
    const preset = LOCAL_GFX_PRESETS[btn.dataset.lgfx];
    if (!preset) return;
    state = { ...preset };
    commit();
  });

  chkShadows?.addEventListener("change", () => {
    state.enableShadows = Boolean(chkShadows.checked);
    commit();
  });
  chkBloom?.addEventListener("change", () => {
    const on = Boolean(chkBloom.checked);
    state.enableBloom = on;
    state.enableVolumetricLights = on;
    commit();
  });
  chkDof?.addEventListener("change", () => {
    state.enableDoF = Boolean(chkDof.checked);
    commit();
  });
  chkRefl?.addEventListener("change", () => {
    state.enablePlanarReflection = Boolean(chkRefl.checked);
    commit();
  });
  chkMotionBlur?.addEventListener("change", () => {
    state.motionBlurEnabled = Boolean(chkMotionBlur.checked);
    commit();
  });

  syncUi();
  return {
    getPrefs: () => ({ ...state }),
    syncUi
  };
}
