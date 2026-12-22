# SahilPrint Print Agent (Windows 10/11)

1. Install Python 3.11+, then `pip install -r requirements.txt`.
2. Download SumatraPDF (portable) and put `SumatraPDF.exe` in this folder.
3. In the Shop Dashboard → Printers, click **Generate pairing code**.
4. Run `python agent.py --pair`, enter the server URL and code, pick the printer.
5. Run `python agent.py`. To start at boot, register a Task Scheduler task "At log on" running
   `pythonw.exe C:\path\agent.py` (or wrap with NSSM as a Windows service).

Outbound HTTPS only; the printer is never exposed. Logs: `%APPDATA%\SahilPrintAgent\agent.log`.
Job states: `accepted_by_spooler` = Windows queued it; `printed_unconfirmed` = spooler drained without error.
Physical output is confirmed by the shopkeeper at collection. **Requires testing with a real printer.**
