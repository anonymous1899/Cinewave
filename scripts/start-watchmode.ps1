param([string]$Python = '', [int]$Port = 8000, [switch]$SetupOnly)
$ErrorActionPreference = 'Stop'
$projectDir = Split-Path $PSScriptRoot -Parent
$backendDir = Join-Path $projectDir 'backend'
if (!(Test-Path -LiteralPath (Join-Path $backendDir '.env')) -and !$env:WATCHMODE_API_KEY) { throw 'Create backend/.env from backend/.env.example and set WATCHMODE_API_KEY.' }
$runtimePath = Join-Path $projectDir '.backend/.venv/Scripts/python.exe'
if (!(Test-Path -LiteralPath $runtimePath)) {
  $runtimePath = Join-Path $backendDir '.venv/Scripts/python.exe'
  if (!(Test-Path -LiteralPath $runtimePath)) {
    if (!$Python) {
      $bundled = Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'
      $Python = if (Test-Path -LiteralPath $bundled) { $bundled } else { 'python' }
    }
    & $Python -m venv (Join-Path $backendDir '.venv')
    if ($LASTEXITCODE -ne 0) { throw 'Python environment setup failed.' }
  }
}
& $runtimePath -m pip install -r (Join-Path $backendDir 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'Watchmode backend dependency installation failed.' }
if (!$SetupOnly) {
  Push-Location $projectDir
  try { & $runtimePath -m uvicorn backend.watchmode_server:app --host 0.0.0.0 --port $Port } finally { Pop-Location }
}
