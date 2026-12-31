// Generates high-craft custom Windows Desktop App Icon (512x512 PNG + Multi-Resolution app-icon.ico)
import { spawn } from "child_process";
import fs from "fs";
import path from "path";

const ROOT = "C:\\Users\\mp2tm\\.gemini\\antigravity\\scratch\\jokes-receh-live";
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const OUT_PNG = path.join(ROOT, "public", "app-icon.png");
const OUT_ICO = path.join(ROOT, "app-icon.ico");
const TMP_HTML = path.join(ROOT, "scripts", "_icon_render.html");

const ICON_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 512px; height: 512px; background: transparent; overflow: hidden; }
  svg { display: block; width: 512px; height: 512px; }
</style></head>
<body>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <!-- Deep Theatrical Stage Squircle Background -->
    <radialGradient id="bgGrad" cx="50%" cy="32%" r="72%">
      <stop offset="0%" stop-color="#3a165e"/>
      <stop offset="48%" stop-color="#1b0a33"/>
      <stop offset="100%" stop-color="#090412"/>
    </radialGradient>
    <!-- Golden Spotlight Cone -->
    <linearGradient id="spotRay" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="#fde047" stop-opacity="0.72"/>
      <stop offset="55%" stop-color="#f59e0b" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
    </linearGradient>
    <!-- Crimson Velvet Curtain Left & Right -->
    <linearGradient id="curtainL" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#9f1239"/>
      <stop offset="55%" stop-color="#be123c"/>
      <stop offset="100%" stop-color="#4c0519"/>
    </linearGradient>
    <linearGradient id="curtainR" x1="100%" y1="0%" x2="0%" y2="0%">
      <stop offset="0%" stop-color="#9f1239"/>
      <stop offset="55%" stop-color="#be123c"/>
      <stop offset="100%" stop-color="#4c0519"/>
    </linearGradient>
    <!-- Chrome Metallic Microphone Grille -->
    <radialGradient id="chromeHead" cx="38%" cy="30%" r="65%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="28%" stop-color="#e2e8f0"/>
      <stop offset="68%" stop-color="#94a3b8"/>
      <stop offset="100%" stop-color="#334155"/>
    </radialGradient>
    <!-- Warm Gold Ring / Trim -->
    <linearGradient id="goldTrim" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="45%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#b45309"/>
    </linearGradient>
    <!-- Microphone Body Brushed Metal -->
    <linearGradient id="micBody" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="30%" stop-color="#64748b"/>
      <stop offset="55%" stop-color="#f8fafc"/>
      <stop offset="82%" stop-color="#475569"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <!-- Border Neon Ring -->
    <linearGradient id="borderGlow" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fde047"/>
      <stop offset="50%" stop-color="#f43f5e"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
    <!-- Wooden Stage Floor -->
    <linearGradient id="stageWood" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#7c2d12"/>
      <stop offset="100%" stop-color="#2c0d07"/>
    </linearGradient>
    <clipPath id="squircleClip">
      <rect x="20" y="20" width="472" height="472" rx="108" ry="108"/>
    </clipPath>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="10" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#000" flood-opacity="0.65"/>
    </filter>
  </defs>

  <!-- Main Clipped Icon Canvas -->
  <g clip-path="url(#squircleClip)">
    <rect x="20" y="20" width="472" height="472" fill="url(#bgGrad)"/>

    <!-- Subtle Stage Brick Glow Texture -->
    <g opacity="0.16" stroke="#f472b6" stroke-width="2" fill="none">
      <line x1="20" y1="120" x2="492" y2="120"/><line x1="20" y1="180" x2="492" y2="180"/>
      <line x1="20" y1="240" x2="492" y2="240"/><line x1="20" y1="300" x2="492" y2="300"/>
      <line x1="20" y1="360" x2="492" y2="360"/>
    </g>

    <!-- Warm Golden Volumetric Spotlight Cone from Top -->
    <polygon points="185,20 327,20 456,435 56,435" fill="url(#spotRay)"/>
    <ellipse cx="256" cy="408" rx="168" ry="38" fill="#fbbf24" opacity="0.22" filter="url(#glow)"/>

    <!-- Polished Stage Deck Bottom -->
    <path d="M20,398 Q256,374 492,398 L492,492 L20,492 Z" fill="url(#stageWood)"/>
    <path d="M20,398 Q256,374 492,398" fill="none" stroke="url(#goldTrim)" stroke-width="8"/>

    <!-- Pleated Crimson Velvet Curtains Framing Left & Right -->
    <path d="M20,20 L132,20 Q92,200 116,385 L20,412 Z" fill="url(#curtainL)"/>
    <path d="M52,20 Q34,190 54,395" stroke="#fb7185" stroke-opacity="0.35" stroke-width="10" fill="none"/>
    <path d="M492,20 L380,20 Q420,200 396,385 L492,412 Z" fill="url(#curtainR)"/>
    <path d="M460,20 Q478,190 458,395" stroke="#fb7185" stroke-opacity="0.35" stroke-width="10" fill="none"/>

    <!-- Neon Magenta & Cyan Rim Halo Behind Mic -->
    <circle cx="256" cy="210" r="118" fill="none" stroke="#ec4899" stroke-width="7" opacity="0.55" filter="url(#glow)"/>
    <circle cx="256" cy="210" r="102" fill="none" stroke="#38bdf8" stroke-width="5" opacity="0.65" filter="url(#glow)"/>

    <!-- HERO 3D STAND-UP MICROPHONE (Slightly Tilted Dynamic Comedy Silhouette!) -->
    <g transform="translate(256, 250) rotate(-10)" filter="url(#shadow)">
      <!-- Weighted Mic Base & Stand Pole -->
      <ellipse cx="14" cy="176" rx="74" ry="20" fill="#0f172a" stroke="#64748b" stroke-width="4"/>
      <rect x="3" y="80" width="22" height="96" rx="10" fill="url(#micBody)"/>

      <!-- Gold Shock Mount Cage Ring -->
      <ellipse cx="0" cy="48" rx="68" ry="18" fill="none" stroke="url(#goldTrim)" stroke-width="10"/>
      <line x1="-60" y1="18" x2="-60" y2="52" stroke="url(#goldTrim)" stroke-width="7" stroke-linecap="round"/>
      <line x1="60" y1="18" x2="60" y2="52" stroke="url(#goldTrim)" stroke-width="7" stroke-linecap="round"/>

      <!-- Mic Handle Stem -->
      <path d="M-32,12 L32,12 L22,92 L-22,92 Z" fill="url(#micBody)"/>
      <!-- Glowing Green On-Air Switch LED -->
      <rect x="-8" y="34" width="16" height="32" rx="8" fill="#0f172a"/>
      <circle cx="0" cy="44" r="6" fill="#34d399" filter="url(#glow)"/>

      <!-- Classic Retro/Studio Chrome Mesh Capsule -->
      <rect x="-66" y="-138" width="132" height="156" rx="66" fill="url(#chromeHead)" stroke="#ffffff" stroke-opacity="0.5" stroke-width="3"/>
      <!-- Precision Mesh Ribs -->
      <g stroke="#1e293b" stroke-width="6" stroke-linecap="round" opacity="0.55">
        <line x1="-54" y1="-98" x2="54" y2="-98"/>
        <line x1="-61" y1="-74" x2="61" y2="-74"/>
        <line x1="-63" y1="-50" x2="63" y2="-50"/>
        <line x1="-61" y1="-26" x2="61" y2="-26"/>
        <line x1="-50" y1="-2"  x2="50" y2="-2"/>
      </g>
      <!-- Center Gold Trim Band -->
      <rect x="-68" y="-56" width="136" height="14" rx="7" fill="url(#goldTrim)"/>
      <!-- Specular Studio Highlight -->
      <ellipse cx="-24" cy="-98" rx="18" ry="34" fill="#ffffff" opacity="0.52" transform="rotate(-14 -24 -98)"/>
    </g>

    <!-- Glowing Red LIVE Broadcast Dot (Top Right) -->
    <circle cx="408" cy="102" r="24" fill="#ef4444" filter="url(#glow)"/>
    <circle cx="408" cy="102" r="14" fill="#fca5a5"/>

    <!-- Playful Golden Comedy Sparkles -->
    <g fill="#fef08a" filter="url(#glow)">
      <path d="M118,128 L126,148 L146,156 L126,164 L118,184 L110,164 L90,156 L110,148 Z"/>
      <path d="M394,254 L400,268 L414,274 L400,280 L394,294 L388,280 L374,274 L388,268 Z"/>
      <circle cx="144" cy="286" r="7" fill="#38bdf8"/>
      <circle cx="372" cy="176" r="6" fill="#f472b6"/>
    </g>
  </g>

  <!-- Crisp Beveled Squircle Outer Frame -->
  <rect x="20" y="20" width="472" height="472" rx="108" ry="108" fill="none" stroke="url(#borderGlow)" stroke-width="10"/>
  <rect x="28" y="28" width="456" height="456" rx="100" ry="100" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="3"/>
</svg>
</body>
</html>`;

fs.mkdirSync(path.dirname(TMP_HTML), { recursive: true });
fs.writeFileSync(TMP_HTML, ICON_HTML, "utf-8");

// Capture transparent PNGs at multiple resolutions (256, 128, 64, 48, 32, 16) + 512x512 master PNG!
const PORT = 9238;
const PROFILE = path.join(ROOT, "scripts", "_icon_prof");
fs.mkdirSync(PROFILE, { recursive: true });

const proc = spawn(CHROME, [
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  "--headless=new",
  "--no-first-run",
  "--window-size=512,512",
  "about:blank"
], { stdio: "ignore" });

async function buildIcon() {
  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json());
      const page = list.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!wsUrl) throw new Error("Chrome failed to start for icon rendering");

  const ws = new WebSocket(wsUrl);
  await new Promise((r, rej) => { ws.onopen = r; ws.onerror = rej; });
  let id = 1;
  const pending = new Map();
  ws.onmessage = (evt) => {
    const m = JSON.parse(String(evt.data));
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) reject(new Error(m.error.message));
      else resolve(m.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const mid = id++;
    pending.set(mid, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });

  await send("Page.enable");
  await send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });

  const fileUrl = "file:///" + TMP_HTML.replace(/\\/g, "/");
  const captureSize = async (sz) => {
    await send("Emulation.setDeviceMetricsOverride", { width: sz, height: sz, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: fileUrl });
    await new Promise((r) => setTimeout(r, 280));
    await send("Runtime.evaluate", {
      expression: `document.documentElement.style.width='${sz}px';document.documentElement.style.height='${sz}px';document.body.style.width='${sz}px';document.body.style.height='${sz}px';const s=document.querySelector('svg');s.style.width='${sz}px';s.style.height='${sz}px';`
    });
    await new Promise((r) => setTimeout(r, 120));
    const { data } = await send("Page.captureScreenshot", { format: "png", omitBackground: true });
    return Buffer.from(data, "base64");
  };

  // Master 512x512 PNG
  const png512 = await captureSize(512);
  fs.writeFileSync(OUT_PNG, png512);

  // Multi-resolution Windows ICO (PNG-encoded entries — crisp Windows 10/11 standard!)
  const sizes = [256, 128, 64, 48, 32, 16];
  const buffers = [];
  for (const sz of sizes) {
    buffers.push({ sz, buf: await captureSize(sz) });
  }

  // Pack ICO header (6 bytes) + N*16 bytes directory entries + raw PNG payloads
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(buffers.length, 4);

  let offset = 6 + buffers.length * 16;
  const dirEntries = [];
  for (const { sz, buf } of buffers) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(sz >= 256 ? 0 : sz, 0);
    entry.writeUInt8(sz >= 256 ? 0 : sz, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += buf.length;
    dirEntries.push(entry);
  }

  const icoBuf = Buffer.concat([header, ...dirEntries, ...buffers.map((b) => b.buf)]);
  fs.writeFileSync(OUT_ICO, icoBuf);
  console.log(`ICON GENERATED: ${OUT_PNG} (${Math.round(png512.length / 1024)} KB) & ${OUT_ICO} (${Math.round(icoBuf.length / 1024)} KB)`);

  ws.close();
}

try {
  await buildIcon();
} finally {
  proc.kill();
  try { fs.rmSync(TMP_HTML, { force: true }); } catch (_) {}
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {}
}
