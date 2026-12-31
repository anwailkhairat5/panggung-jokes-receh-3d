$ErrorActionPreference = "SilentlyContinue"
$projDir = $PSScriptRoot
$port = if ($env:PORT) { [int]$env:PORT } else { 3001 }
$url = "http://localhost:$port"

function Find-NodeExe {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source -and (Test-Path $cmd.Source)) { return $cmd.Source }
  $candidates = @(
    "$env:ProgramFiles\nodejs\node.exe",
    "${env:ProgramFiles(x86)}\nodejs\node.exe",
    "$env:LOCALAPPDATA\Programs\nodejs\node.exe"
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) { return $c }
  }
  return $null
}

function Test-ServerPort {
  try {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $ar = $tcp.BeginConnect("127.0.0.1", $port, $null, $null)
    $ok = $ar.AsyncWaitHandle.WaitOne(250, $false)
    if ($ok -and $tcp.Connected) { $tcp.Close(); return $true }
    $tcp.Close()
  } catch {}
  return $false
}

$nodeExe = Find-NodeExe
if (-not $nodeExe) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show(
    "Node.js belum terpasang di komputer ini.`nSilakan install Node.js (LTS) di https://nodejs.org lalu klik 2x MULAI-LIVE.bat lagi.",
    "Panggung Jokes Receh 3D — Butuh Node.js",
    "OK",
    "Information"
  ) | Out-Null
  Start-Process "https://nodejs.org"
  exit 1
}

if (-not (Test-Path (Join-Path $projDir "node_modules\express"))) {
  $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
  $npmPath = if ($npmCmd) { $npmCmd.Source } else { Join-Path (Split-Path $nodeExe -Parent) "npm.cmd" }
  if (Test-Path $npmPath) {
    Start-Process -FilePath $npmPath -ArgumentList "install" -WorkingDirectory $projDir -Wait
  }
}

if (-not (Test-ServerPort)) {
  Start-Process -FilePath $nodeExe -ArgumentList "server.js" -WorkingDirectory $projDir -WindowStyle Hidden
  for ($i = 0; $i -lt 50; $i++) {
    if (Test-ServerPort) { break }
    Start-Sleep -Milliseconds 150
  }
}

$browsers = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
)

$launched = $false
foreach ($b in $browsers) {
  if ($b -and (Test-Path $b)) {
    Start-Process -FilePath $b -ArgumentList "--app=$url", "--start-maximized"
    $launched = $true
    break
  }
}
if (-not $launched) { Start-Process $url }
