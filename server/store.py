"""SQLite-backed personal libraries. Original bytes never live under the web root."""

import base64
import hashlib
import io
import json
import os
import re
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from PIL import Image, UnidentifiedImageError

from .vision import CLIP_VERSION, OCR_VERSION, ROOT, pixels

DB = Path(os.environ.get("SHIZHEN_DB", ROOT / "data" / "library.sqlite3")).resolve()
ZONE = ZoneInfo("Asia/Shanghai")
Image.MAX_IMAGE_PIXELS = 36_000_000


def uid():
    return secrets.token_hex(16)


def now():
    return datetime.now(ZONE).replace(tzinfo=None).isoformat(timespec="seconds")


@contextmanager
def connection(write=False):
    db = sqlite3.connect(DB, timeout=15)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield db
        db.commit()
    finally:
        db.close()


def initialize():
    DB.parent.mkdir(parents=True, exist_ok=True)
    with connection() as db:
        db.executescript("""
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS users(
            id TEXT PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, secret BLOB,
            revision INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS sessions(
            token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
            expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS labels(
            id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
            kind TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE, UNIQUE(owner,kind,name));
        CREATE TABLE IF NOT EXISTS shots(
            id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
            name TEXT NOT NULL, width INTEGER, height INTEGER, mime TEXT,
            captured TEXT, source TEXT, imported TEXT NOT NULL, trash INTEGER DEFAULT 0,
            note TEXT DEFAULT '', category TEXT, manual_group TEXT,
            suggestion TEXT, vector BLOB, clip_version TEXT, lines TEXT DEFAULT '[]', ocr_version TEXT,
            ocr TEXT DEFAULT 'queued', clip TEXT DEFAULT 'queued',
            ocr_ticket INTEGER DEFAULT 0, clip_ticket INTEGER DEFAULT 0);
        CREATE INDEX IF NOT EXISTS by_owner ON shots(owner, trash, captured);
        CREATE TABLE IF NOT EXISTS assets(
            id TEXT PRIMARY KEY REFERENCES shots ON DELETE CASCADE,
            original BLOB NOT NULL, thumb BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS links(
            shot TEXT REFERENCES shots ON DELETE CASCADE,
            label TEXT REFERENCES labels ON DELETE CASCADE, PRIMARY KEY(shot,label));
        UPDATE shots SET ocr='queued' WHERE ocr='running';
        UPDATE shots SET clip='queued' WHERE clip='running';
        DELETE FROM sessions WHERE expires <= unixepoch();
        """)


def changed(db, owner):
    db.execute("UPDATE users SET revision=revision+1 WHERE id=?", (owner,))


def capture_time(name, exif):
    for key in (36867, 36868):
        try:
            value = exif.get(key) or exif.get_ifd(34665).get(key)
            if value:
                return datetime.strptime(value, "%Y:%m:%d %H:%M:%S").isoformat(), "EXIF"
        except (ValueError, TypeError, KeyError, OSError):
            pass
    match = re.search(
        r"(?<!\d)(20\d{2})[-_]?(\d{2})[-_]?(\d{2})[ T_\-]*(上午|下午|AM|PM)?\s*(\d{1,2})[.:_-]?(\d{2})[.:_-]?(\d{2})(?!\d)",
        name,
    )
    if match:
        y, m, d, period, h, mm, s = match.groups()
        hour = int(h)
        if period:
            hour = hour % 12 + (12 if period in ("下午", "PM") else 0)
        try:
            return datetime(int(y), int(m), int(d), hour, int(mm), int(s)).isoformat(), "文件名"
        except ValueError:
            pass
    return None, None


def inspect_image(data, name):
    try:
        with Image.open(io.BytesIO(data), formats=("PNG", "JPEG", "WEBP")) as im:
            if im.width * im.height > Image.MAX_IMAGE_PIXELS or im.is_animated:
                raise HTTPException(422, "请选择不超过 3600 万像素的静态截图")
            mime = Image.MIME[im.format]
            captured, source = capture_time(name, im.getexif())
        image = pixels(data)
        width, height = image.size
        image.thumbnail((740, 540), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        image.save(out, format="WEBP", quality=88)
        return dict(
            name=name,
            width=width,
            height=height,
            mime=mime,
            captured=captured,
            source=source,
            original=data,
            thumb=out.getvalue(),
        )
    except (
        OSError,
        ValueError,
        UnidentifiedImageError,
        Image.DecompressionBombError,
        SyntaxError,
    ) as exc:
        raise HTTPException(422, "无法读取截图，请选择有效的 PNG、JPEG 或 WebP") from exc


def insert(db, owner, image, features=None, note=""):
    ident = uid()
    db.execute(
        """INSERT INTO shots(id,owner,name,width,height,mime,captured,source,imported,note)
                VALUES(:id,:owner,:name,:width,:height,:mime,:captured,:source,:imported,:note)""",
        dict(image, id=ident, owner=owner, imported=now(), note=note),
    )
    db.execute("INSERT INTO assets VALUES(?,?,?)", (ident, image["original"], image["thumb"]))
    if features:
        db.execute(
            """UPDATE shots SET ocr='ready',clip='ready',lines=?,vector=?,suggestion=?,
                   ocr_version=?,clip_version=? WHERE id=?""",
            (
                json.dumps(features["lines"], ensure_ascii=False),
                base64.b64decode(features["vector"]),
                features["category"],
                OCR_VERSION,
                CLIP_VERSION,
                ident,
            ),
        )
    changed(db, owner)
    return ident


@lru_cache(maxsize=1)
def fixtures():
    folder = ROOT / "samples"
    features = (
        json.loads((folder / "features.json").read_text())
        if (folder / "features.json").exists()
        else {}
    )
    cached = (
        features.get("items", {})
        if (features.get("clip"), features.get("ocr")) == (CLIP_VERSION, OCR_VERSION)
        else {}
    )
    examples = []
    for meta in json.loads((folder / "index.json").read_text()):
        data = (folder / meta["file"]).read_bytes()
        examples.append(
            (
                meta,
                inspect_image(data, meta["name"]),
                cached.get(hashlib.sha256(data).hexdigest()),
            )
        )
    return examples


def seed(db, owner):
    labels = {}
    for meta, image, features in fixtures():
        days, clock = meta["time"].split()
        day = (datetime.now(ZONE) - timedelta(days=int(days))).date()
        ident = insert(
            db,
            owner,
            dict(image, captured=f"{day}T{clock}", source="样例"),
            features,
            meta["note"],
        )
        for kind in ("topics", "tags"):
            for name in meta[kind]:
                if (kind, name) not in labels:
                    label = labels[kind, name] = uid()
                    db.execute("INSERT INTO labels VALUES(?,?,?,?)", (label, owner, kind, name))
                db.execute("INSERT INTO links VALUES(?,?)", (ident, labels[kind, name]))


def library(db, owner):
    labels = [
        dict(row)
        for row in db.execute(
            "SELECT id,kind,name FROM labels WHERE owner=? ORDER BY rowid", (owner,)
        )
    ]
    members = {}
    for link in db.execute(
        """SELECT shot,label,kind FROM links JOIN labels ON labels.id=links.label
                         WHERE labels.owner=?""",
        (owner,),
    ):
        members.setdefault(link["shot"], dict(tags=[], topics=[]))[link["kind"]].append(
            link["label"]
        )
    rows = db.execute(
        """SELECT id,name,width,height,captured,source,imported,trash,note,category,
                    manual_group,suggestion,ocr,clip,lines,vector,clip_version,ocr_version FROM shots
                    WHERE owner=? ORDER BY coalesce(captured,imported) DESC, rowid DESC""",
        (owner,),
    )
    shots = []
    for row in rows:
        item = dict(row)
        item["lines"] = json.loads(row["lines"])
        item.update(members.get(row["id"], dict(tags=[], topics=[])))
        shots.append(item)
    return labels, shots
