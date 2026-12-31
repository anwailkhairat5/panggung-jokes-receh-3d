// Panggung Jokes Receh 3D v7.1 — Electron Main Process (Forced Full GPU Hardware Acceleration + Zero Background Throttling)
import { app, BrowserWindow, shell } from "electron";
import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

// ============================================================================
// FORCE FULL GPU HARDWARE ACCELERATION BEFORE app.whenReady() (Anti-Lag 60 FPS!)
// ============================================================================
app.commandLine.appendSwitch("force_high_performance_gpu");
app.commandLine.appendSwitch("use-angle", "d3d11");
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("enable-zero-copy");
app.commandLine.appendSwitch("enable-webgl");
app.commandLine.appendSwitch("enable-accelerated-2d-canvas");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

let mainWindow = null;
let serverProc = null;

const CLOUD_BASE_URL = process.env.CLOUD_APP_URL || "https://panggung-jokes-receh-3d.hostless.app";
const FORCE_LOCAL = process.argv.includes("--local");
let activeStageUrl = "http://localhost:3001/?desktop=1";

async function isUrlHealthy(url, timeoutMs = 2500) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return r.ok;
  } catch (_) {
    return false;
  }
}

async function isServerHealthy() {
  return isUrlHealthy("http://127.0.0.1:3001/api/health", 900);
}

async function ensureBackendServer() {
  if (!FORCE_LOCAL && (await isUrlHealthy(`${CLOUD_BASE_URL}/api/health`, 3000))) {
    activeStageUrl = `${CLOUD_BASE_URL}/?desktop=1`;
    return true;
  }
  activeStageUrl = "http://localhost:3001/?desktop=1";
  if (await isServerHealthy()) return true;
  serverProc = spawn(process.execPath.includes("electron") ? "node" : process.execPath, ["server.js"], {
    cwd: ROOT_DIR,
    stdio: "ignore",
    windowsHide: true
  });
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await isServerHealthy()) return true;
  }
  return false;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 860,
    minWidth: 420,
    minHeight: 680,
    title: "Panggung Jokes Receh 3D — TikTok LIVE Studio",
    icon: path.join(ROOT_DIR, "app-icon.ico"),
    backgroundColor: "#07040e",
    autoHideMenuBar: true,
    webPreferences: {
      // CRITICAL: Keep 60 FPS WebGL smooth even when unfocused or captured by OBS / TikTok LIVE Studio!
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  // Keep 100% 1-Page SPA inside Electron, while safely routing external ElevenLabs API Key links to system browser!
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/([a-z0-9-]+\.)?elevenlabs\.io(\/|$)/i.test(String(url || ""))) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: "deny" };
  });
  mainWindow.loadURL(activeStageUrl);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  await ensureBackendServer();
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (serverProc && !serverProc.killed) {
    try { serverProc.kill(); } catch (_) {}
  }
  if (process.platform !== "darwin") app.quit();
});
