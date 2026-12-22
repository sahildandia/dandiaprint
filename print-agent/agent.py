"""SahilPrint Print Agent for Windows 10/11.

Outbound-only: polls the SahilPrint backend, downloads authorised PDFs via short-lived URLs,
sends them to the Windows Print Spooler and reports status.

Honesty note: "accepted_by_spooler" means Windows queued the job. "printed_unconfirmed" means the
spooler queue drained without error. Neither proves paper came out; the shop confirms collection.
"""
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

import printing

VERSION = "1.0.0"
APP_DIR = Path(os.environ.get("APPDATA", str(Path.home()))) / "SahilPrintAgent"
CONFIG = APP_DIR / "config.json"
APP_DIR.mkdir(parents=True, exist_ok=True)

log = logging.getLogger("agent")
log.setLevel(logging.INFO)
_h = RotatingFileHandler(APP_DIR / "agent.log", maxBytes=1_000_000, backupCount=3)
_h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
log.addHandler(_h)
log.addHandler(logging.StreamHandler())


def load_config() -> dict:
    return json.loads(CONFIG.read_text()) if CONFIG.exists() else {}


def save_config(c: dict) -> None:
    CONFIG.write_text(json.dumps(c, indent=2))


def pair(cfg: dict) -> dict:
    base = input("SahilPrint server URL [https://sahilprint.vercel.app]: ").strip() or "https://sahilprint.vercel.app"
    code = input("Pairing code from Shop Dashboard > Printers: ").strip()
    r = requests.post(f"{base}/api/agent/pair", json={"code": code, "name": os.environ.get("COMPUTERNAME", "Shop PC")}, timeout=20)
    if r.status_code != 200:
        sys.exit(f"Pairing failed: {r.text}")
    cfg.update(base=base, token=r.json()["token"])
    printers = printing.list_printers()
    for i, p in enumerate(printers):
        print(f"  [{i}] {p['name']}")
    cfg["printer"] = printers[int(input("Choose printer number: "))]["name"] if printers else None
    save_config(cfg)
    print("Paired. Run again (or install as startup task) to start printing.")
    return cfg


class Agent:
    def __init__(self, cfg: dict):
        self.cfg = cfg
        self.s = requests.Session()
        self.s.headers["Authorization"] = f"Bearer {cfg['token']}"
        self.base = cfg["base"]
        self.in_flight: dict[str, dict] = {}   # job_id -> {spooler_id, printer, reported}
        self.paused = False
        self.last_hb = 0.0

    def post(self, path: str, body: dict) -> requests.Response:
        return self.s.post(f"{self.base}{path}", json=body, timeout=20)

    def heartbeat(self):
        printers = printing.list_printers()
        r = self.post("/api/agent/heartbeat", {"version": VERSION, "printers": printers})
        if r.status_code == 401:
            sys.exit("Agent token revoked. Re-pair this PC.")
        d = r.json()
        self.paused = d.get("paused", False)
        if d.get("defaultPrinter"):
            self.cfg["printer"] = d["defaultPrinter"]
        self.last_hb = time.time()

    def report(self, job_id: str, status: str, **extra):
        for attempt in range(5):
            try:
                self.post(f"/api/agent/jobs/{job_id}", {"status": status, **extra}).raise_for_status()
                return True
            except Exception as e:  # network blip: retry with backoff
                log.warning("report %s %s failed: %s", job_id, status, e)
                time.sleep(2 ** attempt)
        return False

    def handle(self, job: dict):
        jid = job["id"]
        printer = self.cfg.get("printer")
        if not printer:
            return self.report(jid, "failed", error="No printer selected on the shop PC")
        state = printing.printer_state(printer)
        if state != "ok":
            return self.report(jid, "failed", error=f"Printer problem: {state}")
        path = Path(tempfile.gettempdir()) / f"sp_{jid}.pdf"
        try:
            data = requests.get(job["url"], timeout=60).content
            if job.get("sha256") and hashlib.sha256(data).hexdigest() != job["sha256"]:
                return self.report(jid, "failed", error="File integrity check failed")
            if not data.startswith(b"%PDF"):
                return self.report(jid, "failed", error="Not a valid PDF")
            path.write_bytes(data)
            spool_id = printing.print_pdf(str(path), printer, job["settings"])
            self.in_flight[jid] = {"printer": printer, "spool": spool_id}
            self.report(jid, "accepted_by_spooler", spooler_job_id=str(spool_id))
        except Exception as e:
            log.exception("job %s failed", jid)
            self.report(jid, "failed", error=str(e)[:300])
        finally:
            # Do not keep customer documents; spooler has its own copy once submitted.
            time.sleep(0)
            try:
                if jid not in self.in_flight:
                    path.unlink(missing_ok=True)
            except OSError:
                pass

    def check_in_flight(self):
        for jid, info in list(self.in_flight.items()):
            st = printing.spool_job_state(info["printer"], info["spool"])
            if st == "printing" and not info.get("printing_reported"):
                info["printing_reported"] = True
                self.report(jid, "printing")
            elif st == "error":
                self.report(jid, "failed", error="Spooler reported a job error (paper jam / offline?)")
                self.cleanup(jid)
            elif st == "gone":  # drained from queue without error
                self.report(jid, "printed_unconfirmed")
                self.cleanup(jid)

    def cleanup(self, jid: str):
        self.in_flight.pop(jid, None)
        Path(tempfile.gettempdir(), f"sp_{jid}.pdf").unlink(missing_ok=True)

    def run(self):
        log.info("Agent %s started", VERSION)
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
                    for job in r.json().get("jobs", []):
                        self.handle(job)
                backoff = 1
                time.sleep(3)
            except requests.RequestException as e:
                log.warning("network error: %s (retry in %ss)", e, backoff)
                time.sleep(backoff)
                backoff = min(backoff * 2, 60)


if __name__ == "__main__":
    cfg = load_config()
    if "--pair" in sys.argv or "token" not in cfg:
        cfg = pair(cfg)
        if "--pair" in sys.argv:
            sys.exit(0)
    Agent(cfg).run()
