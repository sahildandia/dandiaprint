# SahilPrint Print Agent (Windows 10/11)

Outbound-only background agent that pairs with a SahilPrint shop, polls for paid print jobs, downloads PDFs via short-lived signed URLs, prints them silently via the Windows Print Spooler, and reports live status.

## Quick Setup (PowerShell)

```powershell
cd print-agent
.\setup.ps1
```

`setup.ps1` checks for Python 3.11+ (installs via `winget` if needed), creates `.venv`, installs `requirements.txt`, and checks for `SumatraPDF.exe`.

---

## Mode A: Real Physical Printer (Windows 10/11)

1. Make sure your printer is installed in Windows and shows Ready (and `SumatraPDF.exe` is installed or placed in this folder).
2. Log in to SahilPrint → **Shop Dashboard → Printers** and click **Generate pairing code**.
3. Pair this PC:
   ```powershell
   .\.venv\Scripts\python.exe agent.py --pair
   ```
   (Or non-interactively: `.\.venv\Scripts\python.exe agent.py --pair --url http://localhost:3000 --code YOURCODE`)
4. Start the agent:
   ```powershell
   .\.venv\Scripts\python.exe agent.py
   ```
5. *(Optional)* Start automatically when Windows boots:
   ```powershell
   .\install-autostart.ps1
   ```

---

## Mode B: Virtual Agent Mode (No Physical Printer Needed)

Tests the entire real network flow — pairing, heartbeats, job claiming, **real PDF download + SHA-256 verification**, and live status updates — without needing a printer or SumatraPDF:

```powershell
.\.venv\Scripts\python.exe agent.py --pair --simulate --url http://localhost:3000 --code YOURCODE
.\.venv\Scripts\python.exe agent.py --simulate
```

---

## Notes
- Config & logs: `%APPDATA%\SahilPrintAgent\config.json` and `agent.log`.
- Outbound HTTPS only; shop printers are never exposed to the internet.
- Job states: `accepted_by_spooler` = Windows queued it; `printed_unconfirmed` = spooler drained without error. Physical output is confirmed by the shopkeeper at collection.
