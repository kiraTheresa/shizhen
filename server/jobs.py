"""Two independent queues persisted in SQLite. Single uvicorn process."""

import json
import logging
import threading

from .store import changed, connection
from .vision import CLIP_VERSION, OCR_VERSION, engines


def claim(kind):
    with connection(True) as db:
        row = db.execute(f"""SELECT id,owner,{kind}_ticket AS ticket FROM shots
                       WHERE {kind}='queued' AND trash=0 ORDER BY rowid LIMIT 1""").fetchone()
        if row is None:
            return
        db.execute(f"UPDATE shots SET {kind}='running' WHERE id=?", (row["id"],))
        changed(db, row["owner"])
        return dict(row)


def compute(kind, job):
    with connection() as db:
        row = db.execute(
            f"""SELECT original FROM assets JOIN shots USING(id)
                        WHERE id=? AND trash=0 AND {kind}_ticket=? AND {kind}='running'""",
            (job["id"], job["ticket"]),
        ).fetchone()
        if not row:
            return
    try:
        if kind == "ocr":
            lines = engines.ocr(row["original"])
            update = dict(
                lines=json.dumps(lines, ensure_ascii=False),
                ocr_version=OCR_VERSION,
                ocr="ready",
            )
        else:
            vector, category = engines.encode(row["original"])
            update = dict(
                vector=vector.tobytes(),
                suggestion=category,
                clip_version=CLIP_VERSION,
                clip="ready",
            )
    except Exception:
        logging.getLogger(__name__).exception("Failed to process %s job %s", kind, job["id"])
        update = {kind: "failed"}
    with connection(True) as db:
        fields = ",".join(f"{k}=?" for k in update)
        result = db.execute(
            f"""UPDATE shots SET {fields} WHERE id=? AND trash=0
                           AND {kind}_ticket=? AND {kind}='running'""",
            (*update.values(), job["id"], job["ticket"]),
        )
        if result.rowcount:
            changed(db, job["owner"])


class Queues:
    def __init__(self):
        self.stop = threading.Event()
        self.events = {k: threading.Event() for k in ("ocr", "clip")}
        self.threads = [
            threading.Thread(target=self.run, args=(kind,), daemon=True) for kind in self.events
        ]

    def notify(self):
        for event in self.events.values():
            event.set()

    def run(self, kind):
        while not self.stop.is_set():
            try:
                self.events[kind].clear()
                job = claim(kind)
                if job:
                    compute(kind, job)
                else:
                    self.events[kind].wait(20)
            except Exception:
                logging.getLogger(__name__).exception("Worker %s", kind)
                self.stop.wait(2)

    def close(self):
        self.stop.set()
        self.notify()
        for thread in self.threads:
            thread.join()
