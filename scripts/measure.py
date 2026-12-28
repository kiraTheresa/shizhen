"""Local timing probe: HTTP handlers in-process, new database, no precomputed sample data."""

import json
from datetime import datetime, timedelta
from math import ceil
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter, sleep

from fastapi.testclient import TestClient

from server import store
from server.app import app
from server.vision import ROOT


def measure(client):
    def call(url, **args):
        response = client.post("/api/" + url, **args)
        response.raise_for_status()
        return response.json()

    def gallery():
        return client.get("/api/library").json()["shots"]

    call("login", json=dict(name="本地测量", password="temporary-user", signup=True))
    folder = ROOT / "samples"
    samples = json.loads((folder / "index.json").read_text())
    ids = {}
    tic = perf_counter()

    def elapsed():
        return round(perf_counter() - tic, 3)

    for sample in samples:
        days, clock = sample["time"].split()
        day = (datetime.now(store.ZONE) - timedelta(days=int(days))).date()
        filename = f"Screenshot_{day}_{clock.replace(':', '')}.png"
        result = call(
            "upload",
            files={"file": (filename, (folder / sample["file"]).read_bytes(), "image/png")},
        )
        ids[sample["file"]] = result["id"]
        if len(ids) == 1:
            assert client.get("/api/media/" + result["id"] + "/original").status_code == 200
            print("first_visible_seconds", elapsed(), flush=True)
    assert len(gallery()) == len(samples)
    print("all_visible_seconds", elapsed(), flush=True)
    ready = set()
    while elapsed() < 180:
        shots = gallery()
        for key in ["clip", "ocr"]:
            assert not any(s[key] == "failed" for s in shots)
            if key not in ready and all(s[key] == "ready" for s in shots):
                print("all_" + key + "_seconds", elapsed(), flush=True)
                ready.add(key)
        if len(ready) == 2:
            break
        sleep(0.05)
    assert len(ready) == 2
    for label, query, target in [
        ("exact", dict(q="校园网"), "04.png"),
        ("description", dict(q="三张表横向排列的关系图"), "02.png"),
        ("image", dict(ref=ids["11.png"]), "02.png"),
    ]:

        def search():
            return [hit["id"] for hit in call("search", json=query)]

        rank = search().index(ids[target]) + 1
        durations = []
        for _ in range(50):
            start = perf_counter()
            search()
            durations.append((perf_counter() - start) * 1000)
        print(
            label,
            "rank",
            rank,
            "p50_ms",
            round(median(durations), 2),
            "p95_ms",
            round(sorted(durations)[ceil(0.95 * len(durations)) - 1], 2),
        )


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        store.DB = Path(tmp) / "timing.db"
        with TestClient(app, headers={"X-Shizhen": "1"}) as c:
            measure(c)
