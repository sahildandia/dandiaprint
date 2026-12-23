import { readFileSync } from "node:fs";
import path from "node:path";
import type { ZipEntry } from "@/lib/zip";

function readAgentFile(filename: string, fallback: string): string {
  const candidates = [
    path.join(process.cwd(), "print-agent", filename),
    path.resolve(process.cwd(), "..", "print-agent", filename),
  ];
  for (const p of candidates) {
    try {
      return readFileSync(/*turbopackIgnore: true*/ p, "utf8");
    } catch {
      /* try next candidate */
    }
  }
  return fallback;
}

const FALLBACK_REQUIREMENTS = "requests>=2.32\npywin32>=306\n";

const START_BAT = `@echo off
title SahilPrint Print Agent
echo Starting SahilPrint Print Agent setup...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer.ps1"
if errorlevel 1 (
  echo.
  echo Setup encountered an issue. Please read the message above.
  pause
)
`;

const SIMULATE_BAT = `@echo off
title SahilPrint Print Agent (Test Simulator)
echo Starting SahilPrint Print Agent in Virtual Test Simulator mode...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer.ps1" -Simulate
if errorlevel 1 (
  echo.
  echo Setup encountered an issue. Please read the message above.
  pause
)
`;

const UNINSTALL_BAT = `@echo off
title Uninstall SahilPrint Print Agent
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "Unregister-ScheduledTask -TaskName 'SahilPrintAgent' -Confirm:$false -ErrorAction SilentlyContinue; ^
   $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'SahilPrint Agent.lnk'; ^
   Remove-Item $lnk -Force -ErrorAction SilentlyContinue; ^
   $dir = Join-Path $env:APPDATA 'SahilPrintAgent'; ^
   Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue; ^
   Write-Host 'SahilPrint Print Agent has been uninstalled.' -ForegroundColor Green"
pause
`;

const INSTALLER_PS1 = `param([switch]$Simulate)
$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$setupPath = Join-Path $scriptDir "agent-setup.json"
if (-not (Test-Path $setupPath)) {
  throw "agent-setup.json is missing. Please re-download the installer from your Shop Dashboard."
}

$setup = Get-Content $setupPath -Raw | ConvertFrom-Json
$serverUrl = ([string]$setup.serverUrl).TrimEnd("/")
$shopName = [string]$setup.shopName
$pairingCode = [string]$setup.pairingCode

$appDir = Join-Path $env:APPDATA "SahilPrintAgent"
$venvDir = Join-Path $appDir "venv"
$venvPy = Join-Path $venvDir "Scripts\\python.exe"
$venvPyw = Join-Path $venvDir "Scripts\\pythonw.exe"
$cfgPath = Join-Path $appDir "config.json"

New-Item -ItemType Directory -Force -Path $appDir | Out-Null

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "   SahilPrint Print Agent - 1-Click Windows Setup" -ForegroundColor Cyan
Write-Host "   Shop:   $shopName" -ForegroundColor White
Write-Host "   Server: $serverUrl" -ForegroundColor White
if ($Simulate) {
  Write-Host "   Mode:   Virtual Test Simulator (no physical printer)" -ForegroundColor Yellow
} else {
  Write-Host "   Mode:   Automatic Windows Printer" -ForegroundColor Green
}
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

function Find-RealPython {
  # Check common per-user & system install paths first (works immediately after install without reboot)
  $candidates = @()
  $candidates += Get-ChildItem "$env:LOCALAPPDATA\\Programs\\Python\\Python3*\\python.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -ExpandProperty FullName
  $candidates += Get-ChildItem "C:\\Program Files\\Python3*\\python.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -ExpandProperty FullName

  foreach ($cmd in @("py", "python")) {
    $found = Get-Command $cmd -ErrorAction SilentlyContinue
    if ($found -and $found.Source -notmatch "WindowsApps") {
      $candidates += $found.Source
    }
  }

  foreach ($exe in $candidates) {
    try {
      $ver = & $exe -c "import sys; print(1 if sys.version_info >= (3, 10) else 0)" 2>$null
      if ($LASTEXITCODE -eq 0 -and "$ver".Trim() -eq "1") {
        return $exe
      }
    } catch {}
  }
  return $null
}

# Step 1: Ensure Python 3.12 is installed
Write-Host "[1/5] Checking Python..." -ForegroundColor Cyan
$py = Find-RealPython
if (-not $py) {
  Write-Host "      Python not found. Installing Python 3.12 automatically..." -ForegroundColor Yellow
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    try {
      winget install -e --id Python.Python.3.12 --scope user --silent --accept-source-agreements --accept-package-agreements | Out-Null
    } catch {}
    $py = Find-RealPython
  }
  if (-not $py) {
    Write-Host "      Downloading official Python 3.12 installer..." -ForegroundColor Yellow
    $pySetup = Join-Path $env:TEMP "python-3.12.8-amd64.exe"
    Invoke-WebRequest -Uri "https://www.python.org/ftp/python/3.12.8/python-3.12.8-amd64.exe" -OutFile $pySetup -UseBasicParsing
    Start-Process -FilePath $pySetup -ArgumentList "/quiet InstallAllUsers=0 PrependPath=1 Include_test=0" -Wait
    Remove-Item $pySetup -Force -ErrorAction SilentlyContinue
    $py = Find-RealPython
  }
  if (-not $py) {
    throw "Could not install Python automatically. Please install Python 3.12 from https://www.python.org/downloads/ and re-run Start-SahilPrint-Agent.bat."
  }
}
Write-Host "      OK: $py" -ForegroundColor Green

# Step 2: Copy agent files & install dependencies
Write-Host "[2/5] Installing Print Agent components..." -ForegroundColor Cyan
Copy-Item (Join-Path $scriptDir "agent.py") (Join-Path $appDir "agent.py") -Force
Copy-Item (Join-Path $scriptDir "printing.py") (Join-Path $appDir "printing.py") -Force
Copy-Item (Join-Path $scriptDir "requirements.txt") (Join-Path $appDir "requirements.txt") -Force

if (-not (Test-Path $venvPy)) {
  & $py -m venv $venvDir
}
& $venvPy -m pip install --quiet --upgrade pip | Out-Null
& $venvPy -m pip install --quiet -r (Join-Path $appDir "requirements.txt") | Out-Null
Write-Host "      OK: Dependencies ready." -ForegroundColor Green

# Step 3: Ensure SumatraPDF is available (real printing only)
if (-not $Simulate) {
  Write-Host "[3/5] Checking PDF printing engine (SumatraPDF)..." -ForegroundColor Cyan
  $sumatraTargets = @(
    (Join-Path $appDir "SumatraPDF.exe"),
    (Join-Path $env:LOCALAPPDATA "SumatraPDF\\SumatraPDF.exe"),
    "C:\\Program Files\\SumatraPDF\\SumatraPDF.exe"
  )
  $sumatra = $sumatraTargets | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $sumatra) {
    Write-Host "      Downloading SumatraPDF portable..." -ForegroundColor Yellow
    try {
      $zipPath = Join-Path $env:TEMP "SumatraPDF-portable.zip"
      $tmpDir = Join-Path $env:TEMP "SumatraPDF-extract"
      if (Test-Path $tmpDir) { Remove-Item $tmpDir -Recurse -Force }
      Invoke-WebRequest -Uri "https://www.sumatrapdfreader.org/dl/rel/3.5.2/SumatraPDF-3.5.2-64.zip" -OutFile $zipPath -UseBasicParsing
      Expand-Archive -Path $zipPath -DestinationPath $tmpDir -Force
      $exe = Get-ChildItem $tmpDir -Filter "SumatraPDF*.exe" | Select-Object -First 1
      if ($exe) {
        Copy-Item $exe.FullName (Join-Path $appDir "SumatraPDF.exe") -Force
        $sumatra = Join-Path $appDir "SumatraPDF.exe"
      }
      Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
      Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
    } catch {
      Write-Host "      Note: Could not download SumatraPDF automatically. Install it later if needed." -ForegroundColor Yellow
    }
  }
  if ($sumatra) { Write-Host "      OK: $sumatra" -ForegroundColor Green }
} else {
  Write-Host "[3/5] Skipping SumatraPDF (Virtual Test Simulator mode)." -ForegroundColor Gray
}

# Step 4: Pair automatically with pre-baked pairing code
Write-Host "[4/5] Connecting to $shopName..." -ForegroundColor Cyan
$alreadyPaired = $false
if (Test-Path $cfgPath) {
  try {
    $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json
    if ($cfg.token -and ($cfg.base.TrimEnd("/") -eq $serverUrl)) {
      $headers = @{ Authorization = "Bearer $($cfg.token)" }
      $null = Invoke-RestMethod -Method Post -Uri "$serverUrl/api/agent/heartbeat" -Headers $headers -ContentType "application/json" -Body '{"version":"1.1.0","printers":[]}' -TimeoutSec 10
      $alreadyPaired = $true
    }
  } catch {
    $alreadyPaired = $false
  }
}

$agentScript = Join-Path $appDir "agent.py"
if (-not $alreadyPaired) {
  $pairArgs = @($agentScript, "--pair", "--auto-printer", "--url", $serverUrl, "--code", $pairingCode)
  if ($Simulate) { $pairArgs += "--simulate" }
  & $venvPy @pairArgs
  if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "The pre-filled pairing code expired or was already used." -ForegroundColor Yellow
    $newCode = Read-Host "Paste a fresh pairing code from Shop Dashboard > Printers"
    $pairArgs = @($agentScript, "--pair", "--auto-printer", "--url", $serverUrl, "--code", $newCode)
    if ($Simulate) { $pairArgs += "--simulate" }
    & $venvPy @pairArgs
    if ($LASTEXITCODE -ne 0) {
      throw "Pairing failed. Please re-download the agent from your Shop Dashboard."
    }
  }
} else {
  Write-Host "      Already paired with $shopName!" -ForegroundColor Green
}

# Step 5: Register auto-start at Windows login + Desktop shortcut
Write-Host "[5/5] Setting up automatic startup & Desktop shortcut..." -ForegroundColor Cyan
try {
  $taskArg = if ($Simulate) { "\`"$agentScript\`" --simulate" } else { "\`"$agentScript\`"" }
  $action = New-ScheduledTaskAction -Execute $venvPyw -Argument $taskArg -WorkingDirectory $appDir
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  $settings = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable
  Register-ScheduledTask -TaskName "SahilPrintAgent" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null

  $ws = New-Object -ComObject WScript.Shell
  $lnkPath = Join-Path ([Environment]::GetFolderPath("Desktop")) "SahilPrint Agent.lnk"
  $sc = $ws.CreateShortcut($lnkPath)
  $sc.TargetPath = $venvPy
  $sc.Arguments = $taskArg
  $sc.WorkingDirectory = $appDir
  $sc.Description = "SahilPrint Print Agent for $shopName"
  $sc.Save()
  Write-Host "      OK: Added Desktop shortcut & Windows login auto-start." -ForegroundColor Green
} catch {
  Write-Host "      Note: Could not register Task Scheduler (you can still run from this window)." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Green
Write-Host "   CONNECTED! Your shop is ready for auto-printing." -ForegroundColor Green
Write-Host "   Keep this window open (or restart PC to run silently)." -ForegroundColor White
Write-Host "   Logs: $appDir\\agent.log" -ForegroundColor Gray
Write-Host "=====================================================" -ForegroundColor Green
Write-Host ""

$runArgs = @($agentScript)
if ($Simulate) { $runArgs += "--simulate" }
& $venvPy @runArgs
`;

export function buildAgentZipFiles(opts: {
  serverUrl: string;
  shopName: string;
  shopSlug: string;
  pairingCode: string;
}): ZipEntry[] {
  const agentPy = readAgentFile("agent.py", "# Missing agent.py");
  const printingPy = readAgentFile("printing.py", "# Missing printing.py");
  const requirementsTxt = readAgentFile("requirements.txt", FALLBACK_REQUIREMENTS);

  const readme = `SahilPrint Print Agent - 1-Click Windows Package
Shop: ${opts.shopName} (${opts.shopSlug})
Server: ${opts.serverUrl}

HOW TO INSTALL & START (No technical knowledge required):
1. Right-click this ZIP file and choose "Extract All...".
2. Open the extracted folder and double-click:
      Start-SahilPrint-Agent.bat
3. Wait about 1 minute while it installs everything and connects your shop automatically.
4. Once you see "CONNECTED!", your Shop Dashboard will show "Online" and paid orders will print automatically!

TESTING WITHOUT A PHYSICAL PRINTER?
Double-click "Start-Test-Simulator.bat" instead. It downloads real PDFs and simulates printing cleanly.

UNINSTALLING:
Double-click "Uninstall-SahilPrint-Agent.bat".

SECURITY NOTE:
Your one-time pairing code inside agent-setup.json is valid for 60 minutes.
Do not share this ZIP file with anyone else.
`;

  return [
    { name: "Start-SahilPrint-Agent.bat", content: START_BAT.replace(/\r?\n/g, "\r\n") },
    { name: "Start-Test-Simulator.bat", content: SIMULATE_BAT.replace(/\r?\n/g, "\r\n") },
    { name: "Uninstall-SahilPrint-Agent.bat", content: UNINSTALL_BAT.replace(/\r?\n/g, "\r\n") },
    { name: "installer.ps1", content: INSTALLER_PS1.replace(/\r?\n/g, "\r\n") },
    {
      name: "agent-setup.json",
      content: JSON.stringify(
        {
          serverUrl: opts.serverUrl.replace(/\/+$/, ""),
          shopName: opts.shopName,
          shopSlug: opts.shopSlug,
          pairingCode: opts.pairingCode,
        },
        null,
        2,
      ),
    },
    { name: "agent.py", content: agentPy },
    { name: "printing.py", content: printingPy },
    { name: "requirements.txt", content: requirementsTxt },
    { name: "README.txt", content: readme.replace(/\r?\n/g, "\r\n") },
  ];
}
