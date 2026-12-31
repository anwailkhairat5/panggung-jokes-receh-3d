# Pasang Shortcut Desktop Windows ("Panggung Jokes Receh 3D") lengkap dengan Ikon Kustom!
$ErrorActionPreference = "Stop"
$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ExePath = Join-Path $AppDir "PanggungJokesReceh.exe"
$IconPath = Join-Path $AppDir "app-icon.ico"

if (-not (Test-Path $ExePath)) {
  throw "PanggungJokesReceh.exe tidak ditemukan di $AppDir"
}

$desktopPaths = @([Environment]::GetFolderPath("Desktop"))
$fallbackDesktop = Join-Path $env:USERPROFILE "Desktop"
if ((Test-Path $fallbackDesktop) -and ($desktopPaths -notcontains $fallbackDesktop)) {
  $desktopPaths += $fallbackDesktop
}

$wsh = New-Object -ComObject WScript.Shell
foreach ($desk in $desktopPaths) {
  $lnkPath = Join-Path $desk "Panggung Jokes Receh 3D.lnk"
  $sc = $wsh.CreateShortcut($lnkPath)
  $sc.TargetPath = $ExePath
  $sc.WorkingDirectory = $AppDir
  $sc.IconLocation = "$IconPath,0"
  $sc.Description = "Panggung Jokes Receh 3D — Aplikasi Stand-Up Comedy Interaktif TikTok LIVE"
  $sc.Save()
  Write-Host "SHORTCUT TERPASANG: $lnkPath"
}
