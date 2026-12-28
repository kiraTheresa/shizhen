"""End-to-end HTTP tests using a disposable SQLite file and separate cookie jars."""

import json
import threading
import time
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from server import app, store
from server.vision import MODEL, ROOT, engines

HEADERS = {"X-Shizhen": "1"}
CREDENTIALS = {"name": "课堂实验", "password": "only-in-tests"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DB", tmp_path / "fresh.sqlite")
    with TestClient(app.app, headers=HEADERS) as client:
        yield client


def post(client, route, **kwargs):
    response = client.post("/api/" + route, json=kwargs)
    assert response.is_success, response.text
    return response.json()


def library(c):
    return c.get("/api/library").json()


def demo(c):
    post(c, "start")
    return library(c)["shots"]


def batch(c, action, *ids, label=None):
    return post(c, "batch", ids=ids, action=action, label=label)


def one(c, ident):
    return next(s for s in library(c)["shots"] if s["id"] == ident)


def wait_for(c, ident, **expected):
    end = time.monotonic() + 120
    while time.monotonic() < end:
        s = one(c, ident)
        if all(s[k] == v for k, v in expected.items()):
            return s
        time.sleep(0.05)
    pytest.fail(f"job timeout {expected!r}")


def upload(c, filename, number):
    data = (ROOT / "samples" / f"{number:02d}.png").read_bytes()
    r = c.post("/api/upload", files={"file": (filename, data, "image/png")})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def test_campus_route_and_original(client):
    shots = demo(client)
    assert len(shots) == 16
    hits = post(client, "search", q="校园网")
    assert len(hits) == 1
    hit = hits[0]
    guide = one(client, hit["id"])
    assert all("校园网" in guide["lines"][i]["text"] for i in hit["lines"])
    x, y, w, h = guide["lines"][hit["lines"][0]]["box"]
    assert 0 < x < x + w <= 1 and 0 < y < y + h <= 1
    config = shots[shots.index(guide) - 1]
    assert (
        datetime.fromisoformat(config["captured"]) - datetime.fromisoformat(guide["captured"])
    ).total_seconds() == 27
    assert any(line["text"] == "vpn.example.org" for line in config["lines"])
    assert (
        client.get(f"/api/media/{config['id']}/download").content
        == (ROOT / "samples/03.png").read_bytes()
    )
    assert post(client, "search", q="ECONNREFUSED")[0]["why"] == "命中原文"
    assert post(client, "search", q="EC0NNREFUSED")[0]["why"].startswith("近似")
    assert (
        post(client, "search", q="课程设计", mode="exact", ids=[shots[1]["id"]])[0]["why"]
        == "标签 · 课程设计"
    )


def test_session_sync_isolation_and_atomic_batch(client):
    assert client.get("/api/library").status_code == 401
    shots = demo(client)
    a, b = shots[0]["id"], shots[1]["id"]
    post(client, "login", **CREDENTIALS, signup=True, keep=True)
    second = TestClient(app.app, headers=HEADERS)
    post(second, "login", **CREDENTIALS)
    other = TestClient(app.app, headers=HEADERS)
    post(other, "login", name="另一个人", password="only-in-tests", signup=True)
    assert not library(other)["shots"]
    for size in ("original", "thumb", "download"):
        assert other.get(f"/api/media/{a}/{size}").status_code == 404
    assert other.post("/api/search", json={"ref": a}).status_code == 404
    foreign = post(other, "label", kind="topics", name="个人")["id"]
    assert (
        client.post("/api/batch", json=dict(ids=[a], action="attach", label=foreign)).status_code
        == 404
    )
    assert (
        client.post("/api/batch", json=dict(ids=[a, "absent"], action="trash")).status_code == 409
    )
    assert not one(second, a)["trash"]
    label = post(second, "label", kind="topics", name="版本")["id"]
    batch(client, "attach", a, b, label=label)
    assert label in one(second, b)["topics"]
    assert label not in one(second, shots[2]["id"])["topics"]
    batch(second, "detach", b, label=label)
    assert label not in one(client, b)["topics"] and label in one(client, a)["topics"]
    batch(second, "trash", a)
    assert one(client, a)["trash"]
    assert client.get(f"/api/media/{a}/original").status_code == 404
    assert client.get(f"/api/bin/{a}/original").is_success
    assert other.get(f"/api/bin/{a}/original").status_code == 404
    assert not post(client, "search", q="Orbit", ids=[a], mode="exact")
    post(client, "label", kind="topics", id=label, delete=True)
    batch(second, "restore", a)
    assert label not in one(client, a)["topics"]
    assert one(client, a)["topics"] == shots[0]["topics"]
    assert second.post("/api/batch", json=dict(ids=[a], action="purge")).status_code == 409
    batch(client, "trash", a)
    batch(second, "purge", a)
    assert a not in [s["id"] for s in library(client)["shots"]]
    assert client.get(f"/api/bin/{a}/original").status_code == 404
    with store.connection() as db:
        assert not db.execute("select 1 from assets where id=?", (a,)).fetchone()
        assert not db.execute("select 1 from links where shot=?", (a,)).fetchone()
    post(second, "logout")
    assert second.get("/api/library").status_code == 401
    assert client.get("/api/library").is_success


def test_manual_changes_survive_rebuild(client, monkeypatch):
    shots = demo(client)
    a, b = shots[1]["id"], shots[10]["id"]
    assert shots[1]["group"] == shots[10]["group"] and shots[1]["group"]
    batch(client, "split", b)
    post(client, "edit", id=b, note="请核对借阅", category="文档")
    tag = post(client, "label", kind="tags", name="临时")["id"]
    batch(client, "attach", b, label=tag)
    post(client, "label", kind="tags", id=tag, name="定稿")
    assert post(client, "search", q="定稿", mode="exact")[0]["id"] == b
    monkeypatch.setattr(engines, "ocr", lambda data: [])
    import numpy as np

    monkeypatch.setattr(engines, "encode", lambda data: (np.zeros(512, dtype="f"), "设计"))
    for kind in ("clip", "ocr"):
        batch(client, kind, b)
    item = wait_for(client, b, ocr="ready", clip="ready")
    assert item["suggestion"] == "设计" and item["category"] == "文档"
    assert (
        item["note"] == "请核对借阅"
        and tag in item["tags"]
        and item["topics"] == shots[10]["topics"]
    )
    assert item["group"] is None and item["manual_group"] == ""
    batch(client, "merge", a, b)
    group = one(client, b)["group"]
    batch(client, "clip", b)
    assert wait_for(client, b, clip="ready")["group"] == one(client, a)["group"] == group
    assert group
    post(client, "label", id=tag, kind="tags", delete=True)
    assert tag not in one(client, b)["tags"]


def test_ocr_failure_retry_and_purge_while_running(client, monkeypatch):
    post(client, "login", signup=True, **CREDENTIALS)
    import numpy as np

    monkeypatch.setattr(engines, "encode", lambda data: (np.zeros(512, dtype="f"), "文档"))

    def error(data):
        raise RuntimeError("injected OCR failure")

    monkeypatch.setattr(engines, "ocr", error)
    a = upload(client, "未知时间.png", 4)
    assert wait_for(client, a, ocr="failed", clip="ready")["captured"] is None
    assert client.get(f"/api/media/{a}/original").is_success
    tag = post(client, "label", kind="tags", name="急用")["id"]
    batch(client, "attach", a, label=tag)
    assert post(client, "search", q="急用")[0]["id"] == a
    monkeypatch.setattr(
        engines, "ocr", lambda data: [dict(text="已恢复", box=[0, 0, 1, 1], confidence=1)]
    )
    batch(client, "ocr", a)
    wait_for(client, a, ocr="ready")
    assert post(client, "search", q="已恢复")[0]["id"] == a
    started, release = threading.Event(), threading.Event()

    def block(data):
        started.set()
        release.wait(8)
        return []

    monkeypatch.setattr(engines, "ocr", block)
    batch(client, "ocr", a)
    try:
        assert started.wait(4)
        batch(client, "trash", a)
        batch(client, "purge", a)
    finally:
        release.set()
    # A later job finishing proves the older task reached its guarded write.
    b = upload(client, "截图2026-12-18 下午2.42.15.png", 3)
    assert wait_for(client, b, ocr="ready")["captured"] == "2026-12-18T14:42:15"
    assert [s["id"] for s in library(client)["shots"]] == [b]


def test_bad_inputs_and_permissions(client):
    demo(client)
    assert client.post("/api/upload", files={"file": ("x.png", b"not an image")}).status_code == 422
    assert client.post("/api/label", json={"name": "   ", "kind": "tags"}).status_code == 422
    assert client.post("/api/start", headers={"x-shizhen": "0"}).status_code == 403
    assert client.get("/api/library", headers={"host": "untrusted.example.org"}).status_code == 400
    assert not client.get("/data/library.sqlite3").is_success
    assert not client.get("/samples/02.png").is_success
    assert len(library(client)["shots"]) == 16


@pytest.mark.skipif(
    not (MODEL / "pytorch_model.bin").is_file(),
    reason="download the local Chinese CLIP weights first",
)
def test_real_models_two_sessions_and_external_image(client):
    post(client, "login", signup=True, **CREDENTIALS)
    computer = TestClient(app.app, headers=HEADERS)
    post(computer, "login", **CREDENTIALS)
    ids = [
        upload(client, f"Screenshot_20261227_{t}.png", n)
        for n, t in [(4, "102100"), (3, "102127"), (11, "112100"), (2, "113500"), (6, "140000")]
    ]
    for ident in ids:
        wait_for(computer, ident, ocr="ready", clip="ready")
    hits = post(computer, "search", q="校园网")
    assert len(hits) == 1 and hits[0]["id"] == ids[0] and hits[0]["lines"]
    config = one(computer, ids[1])
    assert "vpn.example.org" in [line["text"] for line in config["lines"]]
    assert post(computer, "search", q="几条曲线在右端挤在一起")[0]["id"] == ids[4]
    desc = post(computer, "search", q="三张表横向排列的关系图")
    assert {s["id"] for s in desc[:2]} == set(ids[2:4])
    hits = post(computer, "search", ref=ids[2])
    assert hits[0]["id"] == ids[3] and ids[2] not in [h["id"] for h in hits]
    assert one(computer, ids[2])["group"] == one(computer, ids[3])["group"]
    new = one(computer, ids[3])
    assert {"副本编号", "馆藏副本"} <= {line["text"] for line in new["lines"]}
    image = (ROOT / "samples/11.png").read_bytes()
    result = computer.post(
        "/api/reference",
        data={"scope": json.dumps([ids[3], ids[4]])},
        files={"file": ("old.png", image, "image/png")},
    )
    assert result.json()[0]["id"] == ids[3]
    assert len(library(client)["shots"]) == 5


def test_guest_switch_and_account_upgrade(client):
    original = demo(client)
    post(client, "login", signup=True, **CREDENTIALS)
    assert library(client)["shots"] == []
    post(client, "logout")
    assert demo(client) == original
    post(client, "login", signup=True, name="新账号", password="only-in-tests", keep=True)
    assert library(client)["shots"] == original
    post(client, "logout")
    assert demo(client)[0]["id"] != original[0]["id"]
    post(client, "login", name="新账号", password="only-in-tests")
    assert library(client)["shots"] == original
