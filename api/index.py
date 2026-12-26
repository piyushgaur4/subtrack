"""SubTrack FastAPI entrypoint for Vercel."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from threading import BoundedSemaphore
from urllib.parse import urlencode

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, RedirectResponse

from backend.icons import lookup, nightly
from backend.models import Credentials, IconNames, Update
from backend.store import path, storage

storage_dependency = Depends(storage)
app = FastAPI(title="SubTrack", docs_url=None, redoc_url=None, openapi_url=None)
SESSION = "__Host-subtrack"
OAUTH = "__Host-oauth"
WEEK = 604800
workers = BoundedSemaphore(2)


def now():
    return int(time.time() * 1000)


def digest(value):
    return (
        base64.urlsafe_b64encode(hashlib.sha256(value.encode()).digest())
        .decode()
        .rstrip("=")
    )


def origin():
    return os.getenv("APP_ORIGIN", "").rstrip("/")


def session_key(secret):
    return path("sessions", digest(secret))


def user_for(request, db):
    secret = request.cookies.get(SESSION)
    if not secret:
        raise HTTPException(401)
    user, _ = db.read(session_key(secret))
    if not user or user["until"] <= now():
        raise HTTPException(401)
    return user


def begin(db, uid, login, response):
    token = secrets.token_urlsafe(32)
    if not db.save(
        session_key(token), {"id": uid, "login": login, "until": now() + WEEK * 1000}
    ):
        raise HTTPException(503)
    response.set_cookie(
        SESSION, token, max_age=WEEK, secure=True, httponly=True, samesite="lax"
    )
    return response


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"error": "Invalid request"}, 400)


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method not in ("GET", "HEAD"):
        if (
            not origin().startswith("https://")
            or request.headers.get("origin") != origin()
            or request.headers.get("x-subtrack") != "1"
        ):
            return Response(status_code=403)
        if (
            request.url.path != "/api/logout"
            and request.headers.get("content-type", "").split(";")[0]
            != "application/json"
        ):
            return Response(status_code=415)
        if len(await request.body()) > 3000000:
            return Response(status_code=413)
    try:
        result = await call_next(request)
    except Exception as exc:  # noqa: BLE001 - sanitize unexpected storage failures
        print(
            "API failure",
            type(exc).__name__,
            getattr(getattr(exc, "response", None), "status_code", None),
        )
        result = JSONResponse({"error": "Service unavailable"}, 503)
    result.headers["Cache-Control"] = "private, no-store"
    result.headers["Referrer-Policy"] = "no-referrer"
    return result


@app.get("/api/health")
def health():
    return {"service": "SubTrack", "backend": "FastAPI"}


def throttle(db, key, limit):
    name = path("limits", digest(key))
    data, etag = db.read(name)
    if not data or data["until"] <= now():
        data = {"n": 0, "until": now() + 900000}
    data["n"] += 1
    if data["n"] > limit or not db.save(name, data, etag):
        raise HTTPException(429)


@app.post("/api/password")
def password(request: Request, credentials: Credentials, db=storage_dependency):
    handle = credentials.handle
    ip = (
        request.headers.get("x-vercel-forwarded-for")
        or request.headers.get("x-forwarded-for")
        or "local"
    )
    throttle(db, "ip:" + ip.split(",")[0].strip(), 25)
    throttle(db, "user:" + handle, 10)
    key = path("credentials", handle)
    entry, _ = db.read(key)
    salt = entry["salt"] if entry else secrets.token_urlsafe(32)
    if not workers.acquire(timeout=2):
        raise HTTPException(429)
    try:
        verifier = hashlib.scrypt(
            credentials.secret.encode(),
            salt=salt.encode(),
            n=131072,
            r=8,
            p=1,
            maxmem=192 * 1024 * 1024,
            dklen=64,
        ).hex()
    finally:
        workers.release()
    if credentials.action == "signup":
        if entry or not db.save(key, {"salt": salt, "verifier": verifier}):
            raise HTTPException(409)
    elif not entry or not hmac.compare_digest(verifier, entry["verifier"]):
        raise HTTPException(401)
    return begin(db, "local:" + handle, handle, Response(status_code=204))


@app.get("/api/account")
def account(request: Request, db=storage_dependency):
    user = user_for(request, db)
    row, _ = db.read(path("accounts", user["id"]))
    return {
        "email": "@" + user["login"],
        "version": row["version"] if row else 1,
        "items": row["items"] if row else None,
        "loans": (row or {}).get("loans", []),
    }


@app.put("/api/account")
def save(request: Request, update: Update, db=storage_dependency):
    user = user_for(request, db)
    key = path("accounts", user["id"])
    row, etag = db.read(key)
    if (row["version"] if row else 1) != update.version:
        raise HTTPException(409)
    data = update.model_dump(exclude_none=True)
    data.setdefault("loans", (row or {}).get("loans", []))
    if (
        len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())
        > 2000000
    ):
        raise HTTPException(413)
    data["version"] += 1
    if not db.save(key, data, etag):
        raise HTTPException(409)
    return {"version": data["version"]}


@app.post("/api/logout")
def logout(request: Request, db=storage_dependency):
    if token := request.cookies.get(SESSION):
        db.delete(session_key(token))
    response = Response(status_code=204)
    response.delete_cookie(SESSION, secure=True, httponly=True, samesite="lax")
    return response


def oauth():
    if (
        not os.getenv("GITHUB_CLIENT_ID")
        or not os.getenv("GITHUB_CLIENT_SECRET")
        or not origin().startswith("https://")
    ):
        raise HTTPException(404)
    return {
        "client_id": os.environ["GITHUB_CLIENT_ID"],
        "redirect_uri": origin() + "/api/callback",
    }


@app.get("/api/login")
def login():
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    params = urlencode(
        {
            **oauth(),
            "state": state,
            "code_challenge": digest(verifier),
            "code_challenge_method": "S256",
            "scope": "",
        }
    )
    response = RedirectResponse(
        "https://github.com/login/oauth/authorize?" + params, 302
    )
    response.set_cookie(
        OAUTH, state + "." + verifier, max_age=600, secure=True, httponly=True
    )
    return response


@app.get("/api/callback")
def callback(request: Request, code: str, state: str, db=storage_dependency):
    expected, _, verifier = request.cookies.get(OAUTH, "").partition(".")
    if not verifier or not state.isascii() or not hmac.compare_digest(expected, state):
        raise HTTPException(400)
    data = {
        **oauth(),
        "code": code,
        "client_secret": os.environ["GITHUB_CLIENT_SECRET"],
        "code_verifier": verifier,
    }
    access = (
        httpx.post(
            "https://github.com/login/oauth/access_token",
            data=data,
            headers={"Accept": "application/json"},
            timeout=8,
        )
        .raise_for_status()
        .json()
        .get("access_token")
    )
    if not access:
        raise HTTPException(401)
    profile = (
        httpx.get(
            "https://api.github.com/user",
            headers={"Authorization": "Bearer " + access, "User-Agent": "SubTrack"},
            timeout=8,
        )
        .raise_for_status()
        .json()
    )
    response = RedirectResponse(origin() + "/", 303)
    response.delete_cookie(OAUTH, secure=True, httponly=True)
    return begin(db, str(int(profile["id"])), profile["login"], response)


@app.post("/api/icons")
def icons(request: Request, data: IconNames, db=storage_dependency):
    return lookup(db, user_for(request, db)["id"], data.names)


@app.get("/api/nightly")
def scheduled(request: Request, db=storage_dependency):
    key = os.getenv("CRON_SECRET")
    if not key or not hmac.compare_digest(
        request.headers.get("authorization", ""), "Bearer " + key
    ):
        raise HTTPException(403)
    return nightly(db)
