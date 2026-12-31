$ErrorActionPreference = "Stop"
$projDir = $PSScriptRoot
$outZip = Join-Path $projDir "Panggung-Jokes-Receh-3D-Universal.zip"
$stageDir = Join-Path $env:TEMP ("jokes-receh-universal-" + [guid]::NewGuid().ToString("N").Substring(0, 8))

Write-Host "Menyiapkan paket universal bersih (tanpa API Key, .env, & akun pribadi)..." -ForegroundColor Cyan
New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

$rootFiles = @(
  "server.js",
  "render.yaml",
  "package.json",
  "package-lock.json",
  "PanggungJokesReceh.exe",
  "INSTALL-DESKTOP-SHORTCUT.ps1",
  "MULAI-LIVE.bat",
  "launcher.vbs",
  "launcher.ps1",
  "BUAT-PAKET-SHARE.bat",
  "build-share-zip.ps1",
  "app-icon.ico",
  "config.example.json",
  ".env.example",
  ".gitignore",
  "PANDUAN-PAKAI.txt",
  "README.md"
)

foreach ($f in $rootFiles) {
  $src = Join-Path $projDir $f
  if (Test-Path $src) {
    Copy-Item -Path $src -Destination (Join-Path $stageDir $f) -Force
  }
}

Copy-Item -Path (Join-Path $projDir "src") -Destination (Join-Path $stageDir "src") -Recurse -Force
Copy-Item -Path (Join-Path $projDir "public") -Destination (Join-Path $stageDir "public") -Recurse -Force
if (Test-Path (Join-Path $projDir "electron")) {
  Copy-Item -Path (Join-Path $projDir "electron") -Destination (Join-Path $stageDir "electron") -Recurse -Force
}
if (Test-Path (Join-Path $projDir "desktop")) {
  Copy-Item -Path (Join-Path $projDir "desktop") -Destination (Join-Path $stageDir "desktop") -Recurse -Force
}

$stageUploads = Join-Path $stageDir "public\uploads"
if (Test-Path $stageUploads) { Remove-Item -Path $stageUploads -Recurse -Force }

if (Test-Path $outZip) { Remove-Item -Path $outZip -Force }
Compress-Archive -Path (Join-Path $stageDir "*") -DestinationPath $outZip -CompressionLevel Optimal
Remove-Item -Path $stageDir -Recurse -Force

$sizeKb = [math]::Round((Get-Item $outZip).Length / 1KB, 1)
Write-Host ""
Write-Host "BERHASIL! Paket universal siap dibagikan:" -ForegroundColor Green
Write-Host "  $outZip ($sizeKb KB)" -ForegroundColor Yellow
Write-Host "  (config.json, .env, stage-state.json & uploads pribadi TIDAK ikut dimasukkan)" -ForegroundColor Gray
