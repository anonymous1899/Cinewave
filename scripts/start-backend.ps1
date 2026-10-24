param([string]$Python = '', [int]$Port = 8000, [switch]$SetupOnly)
$ErrorActionPreference = 'Stop'
$projectDir = Split-Path $PSScriptRoot -Parent
$backendDir = Join-Path $projectDir '.backend'
$revision = 'cc3b937c6583dd071bf3d27a7dd458e30d59342a'
function Check-Exit([string]$Step) { if ($LASTEXITCODE -ne 0) { throw "$Step failed (exit $LASTEXITCODE)." } }
if (!(Test-Path -LiteralPath (Join-Path $backendDir '.git'))) {
  & git clone https://github.com/solo12345689/moviebox-internal-api.git $backendDir
  Check-Exit 'Backend download'
}
& git -C $backendDir checkout --detach $revision
Check-Exit 'Selecting reviewed backend revision'
if (!$Python) {
  $bundledPython = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
  if (Test-Path -LiteralPath $bundledPython) { $Python = $bundledPython } else { $Python = 'python' }
}
$venvPython = Join-Path $backendDir '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $venvPython)) {
  & $Python -m venv (Join-Path $backendDir '.venv')
  Check-Exit 'Python environment creation (requires Python 3.10+)'
}
& $venvPython -m pip install -r (Join-Path $backendDir 'requirements.txt') -r (Join-Path $projectDir 'backend/requirements.txt')
Check-Exit 'Backend dependencies'
Write-Host "Backend ready. Phone address: http://YOUR-COMPUTER-LAN-IP:$Port"
if (!$SetupOnly) {
  if (!$env:CORS_ORIGINS) { $env:CORS_ORIGINS = 'http://localhost:8081,http://127.0.0.1:8081,http://localhost:8082,http://127.0.0.1:8082,http://localhost:8083,http://127.0.0.1:8083' }
  Push-Location $projectDir
  try { & $venvPython -m uvicorn backend.moviebox_server:app --host 0.0.0.0 --port $Port; Check-Exit 'Backend' } finally { Pop-Location }
}
