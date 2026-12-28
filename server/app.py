"""拾帧 · local single-process demo. Author: 6.3 Astra."""

import json
import os
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Literal
from urllib.parse import quote

from fastapi import Depends, FastAPI, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import auth, search, store
from .jobs import Queues
from .store import changed, connection, library, uid
from .vision import PROMPTS, ROOT, engines


@asynccontextmanager
async def lifespan(app):
    store.initialize()
    jobs = app.state.jobs = Queues()
    for thread in jobs.threads:
        thread.start()
    yield
    jobs.close()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=[
        "localhost",
        "127.0.0.1",
        "testserver",
        *os.getenv("SHIZHEN_HOSTS", "").split(","),
    ],
)


@app.middleware("http")
async def boundaries(request, call_next):
    if request.method not in ("GET", "HEAD"):
        if request.headers.get("X-Shizhen") != "1":
            return JSONResponse({"detail": "请求来源无效"}, 403)
        if int(request.headers.get("content-length", 0)) > 21 * 1024**2:
            return JSONResponse({"detail": "单张截图不能超过 20 MB"}, 413)
    res = await call_next(request)
    res.headers["Cache-Control"] = "no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'"
    )
    return res


app.include_router(auth.router, prefix="/api")
owner = Depends(auth.current)


@app.get("/api/health")
def health():
    return {"app": "shizhen", "version": "0.1.0"}


@app.get("/api/revision")
def revision(user=owner):
    with connection() as db:
        return dict(db.execute("SELECT id,revision FROM users WHERE id=?", (user,)).fetchone())


@app.get("/api/library")
def list_library(user=owner):
    with connection() as db:
        profile = dict(
            db.execute("SELECT id,name,revision FROM users WHERE id=?", (user,)).fetchone()
        )
        labels, shots = library(db, user)
    search.group(shots)
    for shot in shots:
        del shot["vector"]
    return dict(profile=profile, labels=labels, shots=shots, categories=list(PROMPTS))


@app.get("/api/{scope}/{ident}/{size}")
def image(
    scope: Literal["media", "bin"],
    ident: str,
    size: Literal["thumb", "original", "download"],
    user=owner,
):
    column = "thumb" if size == "thumb" else "original"
    with connection() as db:
        item = db.execute(
            f"""SELECT {column},mime,name FROM shots JOIN assets USING(id)
                         WHERE owner=? AND id=? AND trash=?""",
            (user, ident, int(scope == "bin")),
        ).fetchone()
    if not item:
        raise HTTPException(404, "找不到这张截图")
    headers = {}
    if size == "download":
        headers["Content-Disposition"] = "attachment; filename*=UTF-8''" + quote(
            item["name"], safe=""
        )
    return Response(
        item[column],
        media_type="image/webp" if size == "thumb" else item["mime"],
        headers=headers,
    )


def read_file(file):
    data = file.file.read(20 * 1024**2 + 1)
    if len(data) > 20 * 1024**2:
        raise HTTPException(413, "单张截图不能超过 20 MB")
    return store.inspect_image(data, (file.filename or "截图").split("/")[-1][-200:])


@app.post("/api/upload")
def upload(request: Request, file: UploadFile, user=owner):
    image = read_file(file)
    with connection(True) as db:
        ident = store.insert(db, user, image)
    request.app.state.jobs.notify()
    return {"id": ident, "captured": image["captured"]}


def candidates(user):
    with connection() as db:
        labels, shots = library(db, user)
    return labels, [s for s in shots if not s["trash"]]


class Query(BaseModel):
    q: str = Field("", max_length=200)
    mode: Literal["auto", "visual", "exact"] = "auto"
    ids: list[str] | None = None
    ref: str | None = None


@app.post("/api/search")
def query(form: Query, user=owner):
    labels, shots = candidates(user)
    ref = None
    if form.ref:
        source = next((s for s in shots if s["id"] == form.ref), None)
        if source is None:
            raise HTTPException(404, "参考图已不可用")
        ref = search.vector(source)
        if ref is None:
            raise HTTPException(409, "请先完成参考图的画面解析")
    elif not form.q.strip():
        return []
    allowed = set(form.ids) if form.ids is not None else None
    hits = [s for s in shots if s["id"] != form.ref and (allowed is None or s["id"] in allowed)]
    return search.find("" if form.ref else form.q, form.mode, hits, labels, ref)


@app.post("/api/reference")
def reference(file: UploadFile, scope: str | None = Form(None), user=owner):
    data = read_file(file)
    try:
        vec, _ = engines.encode(data["original"])
    except Exception as exc:
        raise HTTPException(503, "参考图编码失败，请检查本地模型") from exc
    labels, shots = candidates(user)
    if scope is not None:
        try:
            allowed = set(json.loads(scope))
        except (ValueError, TypeError) as exc:
            raise HTTPException(422, "筛选范围无效") from exc
        shots = [s for s in shots if s["id"] in allowed]
    return search.find("", "visual", shots, labels, vec)


class Label(BaseModel):
    id: str | None = None
    kind: Literal["tags", "topics"]
    name: str = Field("", max_length=32)
    delete: bool = False


@app.post("/api/label")
def label(form: Label, user=owner):
    name = form.name.strip()
    if not name and not form.delete:
        raise HTTPException(422, "名称不能为空")
    ident = form.id or uid()
    with connection(True) as db:
        try:
            if form.id or form.delete:
                where = " WHERE id=? AND kind=? AND owner=?"
                args = (ident, form.kind, user)
                if form.delete:
                    result = db.execute("DELETE FROM labels" + where, args)
                else:
                    result = db.execute("UPDATE labels SET name=?" + where, (name, *args))
                if not result.rowcount:
                    raise HTTPException(404, "目标已不存在")
            else:
                db.execute("INSERT INTO labels VALUES(?,?,?,?)", (ident, user, form.kind, name))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "已存在同名项目")
        changed(db, user)
    return {"id": ident}


class Edit(BaseModel):
    id: str
    note: str | None = Field(None, max_length=3000)
    category: str | None = None
    captured: datetime | None = None


@app.post("/api/edit")
def edit(form: Edit, user=owner):
    updates = {}
    if form.note is not None:
        updates["note"] = form.note
    if "category" in form.model_fields_set:
        if form.category is not None and form.category not in PROMPTS:
            raise HTTPException(422, "未知分类")
        updates["category"] = form.category
    if "captured" in form.model_fields_set:
        updates["captured"] = (
            form.captured.replace(tzinfo=None).isoformat(timespec="seconds")
            if form.captured
            else None
        )
        updates["source"] = "手动" if form.captured else None
    if not updates:
        raise HTTPException(422, "没有更新内容")
    with connection(True) as db:
        sql = ",".join(f"{key}=?" for key in updates)
        if not db.execute(
            f"UPDATE shots SET {sql} WHERE owner=? AND id=? AND trash=0",
            (*updates.values(), user, form.id),
        ).rowcount:
            raise HTTPException(404, "找不到这张截图")
        changed(db, user)
    return {"ok": True}


class Batch(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=5000)
    action: Literal[
        "attach", "detach", "trash", "restore", "purge", "merge", "split", "ocr", "clip"
    ]
    label: str | None = None


@app.post("/api/batch")
def batch(form: Batch, request: Request, user=owner):
    action = form.action
    ids = set(form.ids)
    inside = int(action in ("restore", "purge"))
    with connection(True) as db:
        marks = ",".join("?" for _ in ids)
        args = (user, inside, *ids)
        where = f"owner=? AND trash=? AND id IN ({marks})"
        count = db.execute(f"SELECT COUNT(*) FROM shots WHERE {where}", args).fetchone()[0]
        if count != len(ids):
            raise HTTPException(409, "所选截图已变动，本次未处理，请刷新后重新选择")
        if action in ("attach", "detach"):
            if not db.execute(
                "SELECT 1 FROM labels WHERE id=? AND owner=?", (form.label, user)
            ).fetchone():
                raise HTTPException(404, "标签或专题不存在")
            sql = (
                "INSERT OR IGNORE INTO links VALUES(?,?)"
                if action == "attach"
                else "DELETE FROM links WHERE shot=? AND label=?"
            )
            db.executemany(sql, [(i, form.label) for i in ids])
        elif action == "purge":
            db.execute(f"DELETE FROM shots WHERE {where}", args)
        elif action in ("trash", "restore"):
            # Invalidate claimed work on deletion. The worker cannot write stale data after restore.
            db.execute(
                f"""UPDATE shots SET trash=?,ocr_ticket=ocr_ticket+1,clip_ticket=clip_ticket+1,
                         ocr=CASE WHEN ocr='running' THEN 'queued' ELSE ocr END,
                         clip=CASE WHEN clip='running' THEN 'queued' ELSE clip END WHERE {where}""",
                (int(action == "trash"), *args),
            )
        elif action in ("merge", "split"):
            if action == "merge" and len(ids) < 2:
                raise HTTPException(422, "至少选择两张截图才能合并")
            db.execute(
                f"UPDATE shots SET manual_group=? WHERE {where}",
                (uid() if action == "merge" else "", *args),
            )
        else:
            db.execute(
                f"""UPDATE shots SET {action}='queued',{action}_ticket={action}_ticket+1
                       WHERE {where}""",
                args,
            )
        changed(db, user)
    if action in ("restore", "ocr", "clip"):
        request.app.state.jobs.notify()
    return {"count": count}


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="ui")
