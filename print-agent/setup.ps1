# SahilPrint Print Agent — Windows 10/11 Setup Script
$ErrorActionPreference = "Stop"

Write-Host "=== SahilPrint Print Agent Setup ===" -ForegroundColor Cyan

# 1. Check for a real Python 3.11+ interpreter (ignore Microsoft Store stub)
function Find-Python {
  foreach ($cmd in @("py", "python")) {
    try {
      $ver = & $cmd -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')" 2>$null
      if ($LASTEXITCODE -eq 0 -and $ver) {
        return $cmd
      }
    } catch {}
  }
  return $null
}

$py = Find-Python
if (-not $py) {
  Write-Host "Python not found (or only Windows Store stub is installed)." -ForegroundColor Yellow
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host "Installing Python 3.12 via winget..." -ForegroundColor Cyan
    winget install -e --id Python.Python.3.12 --scope user --accept-source-agreements --accept-package-agreements
    Write-Host "`nPython installed! Please CLOSE and REOPEN PowerShell, then re-run .\setup.ps1." -ForegroundColor Green
    exit 0
  } else {
    Write-Host "Download Python 3.12 from https://www.python.org/downloads/ (check 'Add python.exe to PATH')." -ForegroundColor Yellow
    exit 1
  }
}

Write-Host "Using Python command: $py" -ForegroundColor Green

# 2. Create virtual environment & install dependencies
if (-not (Test-Path ".venv")) {
  Write-Host "Creating virtual environment (.venv)..." -ForegroundColor Cyan
  & $py -m venv .venv
}

Write-Host "Installing Python dependencies..." -ForegroundColor Cyan
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\pip.exe install -r requirements.txt

# 3. Check for SumatraPDF (required for real physical printing; optional for --simulate)
$sumatraPaths = @(
  ".\SumatraPDF.exe",
  "$env:LOCALAPPDATA\SumatraPDF\SumatraPDF.exe",
  "C:\Program Files\SumatraPDF\SumatraPDF.exe"
)
$hasSumatra = $sumatraPaths | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $hasSumatra) {
  Write-Host "`nSumatraPDF not detected (needed for real printers, NOT needed for --simulate)." -ForegroundColor Yellow
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    $ans = Read-Host "Install SumatraPDF now via winget? [Y/n]"
    if ($ans -eq "" -or $ans -match "^[Yy]") {
      winget install -e --id SumatraPDF.SumatraPDF --accept-source-agreements --accept-package-agreements
    }
  } else {
    Write-Host "Download SumatraPDF portable from https://www.sumatrapdfreader.org/download-free-pdf-viewer and place SumatraPDF.exe in this folder."
  }
} else {
  Write-Host "Found SumatraPDF: $hasSumatra" -ForegroundColor Green
}

Write-Host "`nSetup complete!" -ForegroundColor Green
Write-Host "Next steps:"
Write-Host "  1. Open http://localhost:3000/shop-admin/printers and click 'Generate pairing code'"
Write-Host "  2. Pair (real printer):    .\.venv\Scripts\python.exe agent.py --pair"
Write-Host "     Pair (test simulator):  .\.venv\Scripts\python.exe agent.py --pair --simulate"
Write-Host "  3. Start agent:            .\.venv\Scripts\python.exe agent.py"
Write-Host "     (or with simulator):    .\.venv\Scripts\python.exe agent.py --simulate"
