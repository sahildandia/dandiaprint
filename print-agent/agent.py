"""SahilPrint Print Agent for Windows 10/11.

Outbound-only: polls the SahilPrint backend, downloads authorised PDFs via short-lived URLs,
sends them to the Windows Print Spooler (or runs a virtual printer in --simulate mode) and reports status.

Honesty note: "accepted_by_spooler" means Windows queued the job. "printed_unconfirmed" means the
spooler queue drained without error. Neither proves paper came out; the shop confirms collection.
"""
import argparse
import hashlib
import json
import logging
import os
import sys
import tempfile
import time
from logging.handlers import RotatingFileHandler
from pathlib import Path

import requests

VERSION = "1.1.0"
SIM_PRINTER_NAME = "SahilPrint Virtual Printer (Simulated)"
APP_DIR = Path(os.environ.get("APPDATA", str(Path.home()))) / "SahilPrintAgent"
CONFIG = APP_DIR / "config.json"
APP_DIR.mkdir(parents=True, exist_ok=True)

log = logging.getLogger("agent")
log.setLevel(logging.INFO)
_h = RotatingFileHandler(APP_DIR / "agent.log", maxBytes=1_000_000, backupCount=3)
_h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
log.addHandler(_h)
log.addHandler(logging.StreamHandler())


def _printing():
    import printing  # lazy import so --simulate works without pywin32 / SumatraPDF
    return printing


def load_config() -> dict:
    return json.loads(CONFIG.read_text()) if CONFIG.exists() else {}


def save_config(c: dict) -> None:
    CONFIG.write_text(json.dumps(c, indent=2))


def pair(
    cfg: dict,
    url: str | None = None,
    code: str | None = None,
    simulate: bool = False,
    auto_printer: bool = False,
) -> dict:
    base = (url or input("SahilPrint server URL [http://localhost:3000]: ").strip() or "http://localhost:3000").rstrip("/")
    pair_code = (code or input("Pairing code from Shop Dashboard > Printers: ").strip()).upper()
    if not pair_code:
        sys.exit("Pairing code is required.")

    r = requests.post(
        f"{base}/api/agent/pair",
        json={"code": pair_code, "name": os.environ.get("COMPUTERNAME", "Shop PC")},
        timeout=20,
    )
    if r.status_code != 200:
        sys.exit(f"Pairing failed: {r.text}")

    cfg.update(base=base, token=r.json()["token"])
    if simulate:
        cfg["printer"] = SIM_PRINTER_NAME
        cfg["simulate"] = True
        print(f"Paired in SIMULATE mode using '{SIM_PRINTER_NAME}'.")
    else:
        printers = _printing().list_printers()
        if auto_printer:
            default_name = _printing().default_printer_name()
            names = [p["name"] for p in printers]
            if default_name and default_name in names:
                cfg["printer"] = default_name
            elif printers:
                cfg["printer"] = printers[0]["name"]
            else:
                cfg["printer"] = None
            print(f"Auto-selected printer: {cfg['printer'] or 'None (select one in Shop Dashboard)'}")
        else:
            for i, p in enumerate(printers):
                print(f"  [{i}] {p['name']} ({p['status']})")
            if printers:
                choice = input("Choose printer number [0]: ").strip() or "0"
                cfg["printer"] = printers[int(choice)]["name"]
            else:
                cfg["printer"] = None
                print("No Windows printers found. You can select one later or run with --simulate.")
        cfg["simulate"] = False

    save_config(cfg)
    print(f"Saved config to {CONFIG}")
    print("Run `python agent.py` (or `python agent.py --simulate`) to start.")
    return cfg


class Agent:
    def __init__(self, cfg: dict, simulate: bool = False):
        self.cfg = cfg
        self.simulate = simulate or bool(cfg.get("simulate"))
        self.s = requests.Session()
        self.s.headers["Authorization"] = f"Bearer {cfg['token']}"
        self.base = cfg["base"].rstrip("/")
        self.in_flight: dict[str, dict] = {}
        self.paused = False
        self.last_hb = 0.0

    def post(self, path: str, body: dict) -> requests.Response:
        return self.s.post(f"{self.base}{path}", json=body, timeout=20)

    def heartbeat(self):
        if self.simulate:
            printers = [{
                "name": SIM_PRINTER_NAME,
                "online": True,
                "status": "ok",
                "color": True,
                "duplex": True,
                "paper_sizes": ["A4", "A3"],
            }]
        else:
            printers = _printing().list_printers()

        r = self.post("/api/agent/heartbeat", {"version": VERSION, "printers": printers})
        if r.status_code == 401:
            sys.exit("Agent token revoked. Re-pair this PC.")
        r.raise_for_status()
        d = r.json()
        self.paused = d.get("paused", False)
        if not self.simulate and d.get("defaultPrinter") and d["defaultPrinter"] != self.cfg.get("printer"):
            self.cfg["printer"] = d["defaultPrinter"]
            save_config(self.cfg)
        self.last_hb = time.time()

    def report(self, job_id: str, status: str, **extra):
        for attempt in range(5):
            try:
                self.post(f"/api/agent/jobs/{job_id}", {"status": status, **extra}).raise_for_status()
                return True
            except Exception as e:
                log.warning("report %s %s failed: %s", job_id, status, e)
                time.sleep(2 ** attempt)
        return False

    def handle(self, job: dict):
        jid = job["id"]
        if not job.get("url"):
            return self.report(jid, "failed", error="No download URL provided by server")

        printer = SIM_PRINTER_NAME if self.simulate else self.cfg.get("printer")
        if not printer:
            return self.report(jid, "failed", error="No printer selected on the shop PC")

        if not self.simulate:
            state = _printing().printer_state(printer)
            if state != "ok":
                return self.report(jid, "failed", error=f"Printer problem: {state}")

        path = Path(tempfile.gettempdir()) / f"sp_{jid}.pdf"
        try:
            resp = requests.get(job["url"], timeout=60)
            resp.raise_for_status()
            data = resp.content
            if job.get("sha256") and hashlib.sha256(data).hexdigest() != job["sha256"]:
                return self.report(jid, "failed", error="File integrity check failed")
            if not data.startswith(b"%PDF"):
                return self.report(jid, "failed", error="Not a valid PDF")

            if self.simulate:
                log.info(
                    "SIMULATE job %s verified (%d bytes, settings=%s)",
                    jid,
                    len(data),
                    job.get("settings"),
                )
                self.report(jid, "accepted_by_spooler", spooler_job_id=f"SIM-{jid[:6]}")
                time.sleep(2)
                self.report(jid, "printing")
                time.sleep(2)
                self.report(jid, "printed_unconfirmed")
                log.info("SIMULATE job %s completed (printed_unconfirmed)", jid)
                return

            path.write_bytes(data)
            spool_id = _printing().print_pdf(str(path), printer, job["settings"])
            self.in_flight[jid] = {"printer": printer, "spool": spool_id}
            self.report(jid, "accepted_by_spooler", spooler_job_id=str(spool_id))
        except Exception as e:
            log.exception("job %s failed", jid)
            self.report(jid, "failed", error=str(e)[:300])
        finally:
            try:
                if jid not in self.in_flight:
                    path.unlink(missing_ok=True)
            except OSError:
                pass

    def check_in_flight(self):
        if self.simulate:
            return
        for jid, info in list(self.in_flight.items()):
            st = _printing().spool_job_state(info["printer"], info["spool"])
            if st == "printing" and not info.get("printing_reported"):
                info["printing_reported"] = True
                self.report(jid, "printing")
            elif st == "error":
                self.report(jid, "failed", error="Spooler reported a job error (paper jam / offline?)")
                self.cleanup(jid)
            elif st == "gone":
                self.report(jid, "printed_unconfirmed")
                self.cleanup(jid)

    def cleanup(self, jid: str):
        self.in_flight.pop(jid, None)
        Path(tempfile.gettempdir(), f"sp_{jid}.pdf").unlink(missing_ok=True)

    def run(self):
        mode = "SIMULATE (virtual printer)" if self.simulate else f"LIVE printer='{self.cfg.get('printer')}'"
        log.info("Agent %s started [%s] -> %s", VERSION, mode, self.base)
        backoff = 1
        while True:
            try:
                if time.time() - self.last_hb > 15:
                    self.heartbeat()
                self.check_in_flight()
                if not self.paused:
                    r = self.s.get(f"{self.base}/api/agent/jobs", timeout=20)
                    if r.status_code == 401:
                        sys.exit("Agent token revoked.")
                    r.raise_for_status()
                    for job in r.json().get("jobs", []):
                        self.handle(job)
                backoff = 1
                time.sleep(3)
            except requests.RequestException as e:
                log.warning("network error: %s (retry in %ss)", e, backoff)
                time.sleep(backoff)
                backoff = min(backoff * 2, 60)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="SahilPrint Windows Print Agent")
    ap.add_argument("--pair", action="store_true", help="Pair this PC with your shop")
    ap.add_argument("--url", help="SahilPrint server URL (used with --pair)")
    ap.add_argument("--code", help="One-time pairing code (used with --pair)")
    ap.add_argument("--simulate", action="store_true", help="Run with a virtual printer (no hardware needed)")
    ap.add_argument("--auto-printer", action="store_true", help="Automatically choose the Windows default printer")
    args = ap.parse_args()

    cfg = load_config()
    if args.pair or "token" not in cfg:
        cfg = pair(cfg, url=args.url, code=args.code, simulate=args.simulate, auto_printer=args.auto_printer)
        if args.pair:
            sys.exit(0)
    Agent(cfg, simulate=args.simulate).run()
