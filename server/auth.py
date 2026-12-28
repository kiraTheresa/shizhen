import hashlib
import hmac
import secrets
import sqlite3

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from .store import connection, fixtures, seed, uid

router = APIRouter()
COOKIE = "shizhen_session"
GUEST = "shizhen_demo"


def session(db, request, cookie=COOKIE):
    return db.execute(
        """SELECT users.id,name FROM sessions JOIN users ON sessions.owner=users.id
                         WHERE token=? AND expires>unixepoch()""",
        (request.cookies.get(cookie, ""),),
    ).fetchone()


def current(request: Request):
    with connection() as db:
        row = session(db, request)
        if not row:
            raise HTTPException(401, "请重新登录")
        return row["id"]


def grant(db, request, response, owner):
    token = secrets.token_urlsafe(36)
    old = session(db, request)
    if old and old["name"] is None and old["id"] != owner:
        # Switching accounts must not strand imports in a nameless gallery.
        response.set_cookie(
            GUEST,
            request.cookies[COOKIE],
            max_age=2592000,
            httponly=True,
            samesite="strict",
            secure=request.url.scheme == "https",
        )
    else:
        db.execute("DELETE FROM sessions WHERE token=?", (request.cookies.get(COOKIE, ""),))
    db.execute("INSERT INTO sessions VALUES(?,?,unixepoch()+2592000)", (token, owner))
    response.set_cookie(
        COOKIE,
        token,
        max_age=2592000,
        httponly=True,
        samesite="strict",
        secure=request.url.scheme == "https",
    )


@router.post("/start")
def start(request: Request, response: Response):
    with connection() as db:
        if session(db, request):
            return {"ok": True}
    fixtures()
    with connection(True) as db:
        guest = session(db, request, GUEST)
        if guest and guest["name"] is None:
            owner = guest["id"]
            db.execute("DELETE FROM sessions WHERE token=?", (request.cookies[GUEST],))
            response.delete_cookie(GUEST)
        else:
            owner = uid()
            db.execute("INSERT INTO users(id) VALUES(?)", (owner,))
            seed(db, owner)
        grant(db, request, response, owner)
    request.app.state.jobs.notify()
    return {"ok": True}


class Login(BaseModel):
    name: str = Field(min_length=1, max_length=32)
    password: str = Field(min_length=8, max_length=128)
    signup: bool = False
    keep: bool = False


def secret(password, salt):
    return salt + hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1, dklen=32)


@router.post("/login")
def login(form: Login, request: Request, response: Response):
    name = form.name.strip()
    if not name:
        raise HTTPException(422, "请输入账号")
    if form.signup:
        password = secret(form.password, secrets.token_bytes(16))
        try:
            with connection(True) as db:
                old = session(db, request)
                if form.keep and old and not old["name"]:
                    owner = old["id"]
                    db.execute(
                        "UPDATE users SET name=?,secret=? WHERE id=?",
                        (name, password, owner),
                    )
                else:
                    owner = uid()
                    db.execute(
                        "INSERT INTO users(id,name,secret) VALUES(?,?,?)",
                        (owner, name, password),
                    )
                grant(db, request, response, owner)
        except sqlite3.IntegrityError:
            raise HTTPException(409, "此账号已存在，请登录或换个名称")
    else:
        with connection() as db:
            user = db.execute("SELECT id, secret FROM users WHERE name=?", (name,)).fetchone()
        saved = user["secret"] if user else bytes(48)
        if not hmac.compare_digest(saved, secret(form.password, saved[:16])) or not user:
            raise HTTPException(403, "账号或密码错误")
        with connection(True) as db:
            grant(db, request, response, user["id"])
    return {"ok": True}


@router.post("/logout")
def logout(request: Request, response: Response):
    with connection(True) as db:
        db.execute("DELETE FROM sessions WHERE token=?", (request.cookies.get(COOKIE, ""),))
    response.delete_cookie(COOKIE)
    return {"ok": True}
