# Register SahilPrint Print Agent to start automatically at Windows logon
param([switch]$Simulate)

$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$pythonw = Join-Path $dir ".venv\Scripts\pythonw.exe"
if (-not (Test-Path $pythonw)) {
  throw "Virtual environment not found. Run .\setup.ps1 first."
}

$script = Join-Path $dir "agent.py"
$arg = if ($Simulate) { "`"$script`" --simulate" } else { "`"$script`"" }

$action = New-ScheduledTaskAction -Execute $pythonw -Argument $arg -WorkingDirectory $dir
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable

Register-ScheduledTask -TaskName "SahilPrintAgent" -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Registered Task Scheduler job 'SahilPrintAgent' (runs at logon)." -ForegroundColor Green
Write-Host "To start it right now: Start-ScheduledTask -TaskName SahilPrintAgent"
Write-Host "To remove it later:    Unregister-ScheduledTask -TaskName SahilPrintAgent -Confirm:`$false"
