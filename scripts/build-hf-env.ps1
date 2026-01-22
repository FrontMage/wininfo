param(
  [string]$Python = "python",
  [string]$EnvDir = "",
  [string]$HubVersion = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($EnvDir)) {
  $EnvDir = Join-Path $repoRoot "bin\cc-hf-env"
}

function Get-HubVersion([string]$PythonExe) {
  $pipShow = & $PythonExe -m pip show huggingface_hub 2>$null
  if ($LASTEXITCODE -ne 0 -or -not $pipShow) {
    throw "huggingface_hub is not installed in $PythonExe. Install it or pass -HubVersion."
  }
  $match = $pipShow | Select-String -Pattern "^Version:" | Select-Object -First 1
  if (-not $match) {
    throw "Unable to parse huggingface_hub version from pip show output."
  }
  return $match.Line.Split(':', 2)[1].Trim()
}

if ([string]::IsNullOrWhiteSpace($HubVersion)) {
  $HubVersion = Get-HubVersion $Python
}

if (Test-Path $EnvDir) {
  Remove-Item -Recurse -Force $EnvDir
}

& $Python -m venv $EnvDir

$envPython = Join-Path $EnvDir "Scripts\python.exe"
& $envPython -m pip install --upgrade pip
& $envPython -m pip install "huggingface_hub==$HubVersion" hf_transfer

$meta = @{
  python = $Python
  huggingface_hub = $HubVersion
  created = (Get-Date).ToString("s")
} | ConvertTo-Json -Compress
$meta | Out-File -Encoding ASCII (Join-Path $EnvDir "cc-hf-env.json")

Write-Host "OK: $EnvDir (huggingface_hub $HubVersion)"
