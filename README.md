# 🎤 Panggung Jokes Receh 3D — Final All-in-One Edition (v6)

Game simulasi **Stand-Up Comedy 3D Interaktif** untuk **TikTok LIVE** & **YouTube Vertical LIVE** (responsif Portrait `9:16` & Landscape `16:9`) dengan arsitektur **100% 1-Page SPA** (tanpa tab baru), **360° 3D Character Customizer**, **Native Local HD 3D Rendering (60 FPS)**, **Auto-Tunnel HTTPS Cloudflare**, **Sistem Gift 9-Tier Akumulasi Koin (+1 s/d 500++ SULTAN OVERDRIVE)**, dan **Strict 3-Stage Judge Flow**.

## Fitur Utama (v6 All-in-One)
- **100% Single-Page Game App + Desktop Windows (`.exe`)**: Semua navigasi (`Main Menu 3D` → `360° Customizer` → `Stage LIVE` → `☰ Menu & Settings` → `Invite QR Modal`) berjalan mulus di 1 halaman tanpa tab baru. Tersedia shortcut Desktop Windows (`PanggungJokesReceh.exe`).
- **3 Peran Terpisah + Auto-Tunnel Publik HTTPS**:
  - `/` (**Layar Panggung Utama & Host SPA**): Main Menu 3D, 0 Juri saat standby, `?obs=1` 100% bersih untuk OBS / TikTok LIVE Studio.
  - `/host` (**Remote Host + Juri Utama di HP**): Native Local HD 3D preview + Slide-Up/Down control drawer + Live ElevenLabs Credit Monitor + 9-Tier Gift Simulator.
  - `/juri` (**Juri Tamu via QR/Link Invite**): Bypass Main Menu langsung ke 360° Character Customizer → Native HD 3D Preview → Strict 2-Step Slide-Up Judging Drawer → Giliran Berkomentar (`✅ SELESAI BERKOMENTAR`).
- **Native Local HD 3D + Velocity Camera Motion Blur**: Zero video streaming / screen capture (`0` elemen `<video>`). WebRTC khusus audio mic, sinkronisasi state WebSocket super ringan (`< 2 KB/detik`) + lip-sync biner 2-byte. Motion blur hanya aktif saat kamera bergerak cepat dan otomatis `0` (tajam penuh) saat diam.
- **Anti-Spam First-Comment Lock & Sistem Gift 9-Tier Koin**:
  - `+1` (+1 Rank), `+5` (+5 Rank + Highlight), `+10` (Skip 20), `+30` (Auto #1 VIP), `+50` (VIP Spotlight Aura), `+100` (Forced Gold `10/10`), `+200` (Reset Antrean jadi `0` + Gold `10/10`), `+400` (Stage Takeover Karpet Merah/Emas + Mahkota + Kembang Api), `+500++` (**SULTAN GOD TIER OVERDRIVE**: Camera Shake, Disco Emas, Hujan Koin 3D, Standing Ovation, Frame Diamond/Emas Raksasa, + **Top Sultan Hall of Fame Banner**).
- **Strict 3-Stage Judge Flow & Unanimous Golden Buzzer**:
  - Tahap 1: Peserta tampil stand-up + kartu komentar besar kontras tinggi.
  - Tahap 2: Kamera terkunci di meja juri + Countdown Timer + wajib pilih **Ekspresi → Skor 1–10** (atau tombol tunggal `10` emas untuk donor 100+ koin) + AI Auto-Fallback jika waktu habis + **Unanimous Golden Buzzer** jika semua juri memberi `10/10`.
  - Tahap 3: Close-up giliran komentar juri 1 → 2 → 3 berurutan dengan tombol **✅ SELESAI BERKOMENTAR**.
- **Anti-Terpotong ElevenLabs Full-Buffer Audio + Dual Independent TTS + Live Credit Monitor**:
  - Suara peserta dan juri AI bisa diatur terpisah (`ElevenLabs` vs `Mode Gratis`), antrean serial anti-429, pemutaran full `ArrayBuffer` via WebAudio, serta monitor sisa kredit & ganti API Key secara live (khusus Host).
- **Keamanan TikTok LIVE Anti-Restricted**: Filter moderasi ketat (SARA, body shaming, kata kasar, judi online, transaksi luar aplikasi) + micro-life 3D non-looping, jam live & spektrum audio reaktif.

## Menjalankan
```bash
npm install
npm start
```
Atau klik 2x **`PanggungJokesReceh.exe`** / shortcut Desktop **"Panggung Jokes Receh 3D"**.
- **Aplikasi Utama / Host SPA**: `http://localhost:3001/`
- **Layar OBS 9:16 Bersih**: `http://127.0.0.1.nip.io:3001/?obs=1`
- **Remote Host HP (Wi-Fi / Auto-Tunnel HTTPS)**: `http://<LAN-IP>:3001/host` atau scan QR di menu **Invite**.
- **Invite Juri Tamu (Wi-Fi / Auto-Tunnel HTTPS)**: Scan QR di menu **Invite**.
