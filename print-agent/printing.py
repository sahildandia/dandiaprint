"""Windows printing via win32print + SumatraPDF (silent PDF printing with duplex/colour/paper/range flags).

SumatraPDF-portable (https://www.sumatrapdfreader.org) must be placed next to the agent as SumatraPDF.exe
or installed at its default location.
"""
import os
import subprocess
from pathlib import Path

import win32print

SUMATRA_CANDIDATES = [
    Path(__file__).with_name("SumatraPDF.exe"),
    Path(os.environ.get("APPDATA", "")) / "SahilPrintAgent" / "SumatraPDF.exe",
    Path(os.environ.get("LOCALAPPDATA", "")) / "SumatraPDF" / "SumatraPDF.exe",
    Path("C:/Program Files/SumatraPDF/SumatraPDF.exe"),
]
PAPER = {"A4": "A4", "A3": "A3", "A5": "A5", "Letter": "letter", "Legal": "legal"}


def default_printer_name() -> str | None:
    try:
        return win32print.GetDefaultPrinter()
    except Exception:
        return None


def _sumatra() -> str:
    for p in SUMATRA_CANDIDATES:
        if p.exists():
            return str(p)
    raise RuntimeError("SumatraPDF.exe not found next to the agent")


def list_printers() -> list[dict]:
    out = []
    for p in win32print.EnumPrinters(win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS, None, 1):
        name = p[2]
        state = printer_state(name)
        color = duplex = False
        try:
            import win32con
            caps = win32print.DeviceCapabilities(name, "", win32con.DC_DUPLEX)
            duplex = bool(caps)
            color = bool(win32print.DeviceCapabilities(name, "", win32con.DC_COLORDEVICE))
        except Exception:
            pass
        out.append({"name": name, "online": state == "ok", "status": state, "color": color, "duplex": duplex, "paper_sizes": ["A4"]})
    return out


def printer_state(name: str) -> str:
    """Return 'ok' or a human-readable problem."""
    try:
        h = win32print.OpenPrinter(name)
    except Exception:
        return "printer not found"
    try:
        info = win32print.GetPrinter(h, 2)
        s, attrs = info["Status"], info["Attributes"]
        if attrs & win32print.PRINTER_ATTRIBUTE_WORK_OFFLINE:
            return "offline"
        flags = {
            win32print.PRINTER_STATUS_OFFLINE: "offline",
            win32print.PRINTER_STATUS_PAPER_JAM: "paper jam",
            win32print.PRINTER_STATUS_PAPER_OUT: "out of paper",
            win32print.PRINTER_STATUS_ERROR: "error",
            win32print.PRINTER_STATUS_DOOR_OPEN: "door open",
            win32print.PRINTER_STATUS_NOT_AVAILABLE: "not available",
            win32print.PRINTER_STATUS_USER_INTERVENTION: "needs attention",
            win32print.PRINTER_STATUS_PAUSED: "paused",
        }
        for bit, label in flags.items():
            if s & bit:
                return label
        return "ok"
    finally:
        win32print.ClosePrinter(h)


def _job_ids(printer: str) -> set[int]:
    h = win32print.OpenPrinter(printer)
    try:
        return {j["JobId"] for j in win32print.EnumJobs(h, 0, 999, 1)}
    finally:
        win32print.ClosePrinter(h)


def print_pdf(path: str, printer: str, s: dict) -> int:
    """Submit via SumatraPDF and return the new spooler JobId."""
    settings = [
        "color" if s["color"] == "color" else "monochrome",
        "duplexlong" if s["sides"] == "double" else "simplex",
        f"paper={PAPER.get(s['paper_size'], 'A4')}",
        f"{s['copies']}x",
        "landscape" if s["orientation"] == "landscape" else "portrait",
    ]
    if s.get("page_range"):
        settings.append(s["page_range"].replace(" ", ""))
    before = _job_ids(printer)
    subprocess.run(
        [_sumatra(), "-print-to", printer, "-print-settings", ",".join(settings), "-silent", path],
        check=True, timeout=120,
    )
    import time
    for _ in range(20):  # wait for the job to appear in the spooler
        new = _job_ids(printer) - before
        if new:
            return max(new)
        time.sleep(0.5)
    raise RuntimeError("Windows spooler did not accept the job")


def spool_job_state(printer: str, job_id: int) -> str:
    """'printing' | 'error' | 'queued' | 'gone'."""
    try:
        h = win32print.OpenPrinter(printer)
    except Exception:
        return "error"
    try:
        for j in win32print.EnumJobs(h, 0, 999, 1):
            if j["JobId"] == job_id:
                st = j["Status"]
                if st & (win32print.JOB_STATUS_ERROR | win32print.JOB_STATUS_OFFLINE | win32print.JOB_STATUS_PAPEROUT | win32print.JOB_STATUS_USER_INTERVENTION):
                    return "error"
                if st & (win32print.JOB_STATUS_PRINTING | win32print.JOB_STATUS_SPOOLING):
                    return "printing"
                return "queued"
        return "gone"
    finally:
        win32print.ClosePrinter(h)
