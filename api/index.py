"""SubTrack FastAPI entrypoint for Vercel."""

import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time
from threading import BoundedSemaphore
from urllib.parse import urlencode

import httpx
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, RedirectResponse

from backend import analytics, mail
from backend.icons import lookup, nightly
from backend.models import Credentials, IconNames, Update
from backend.store import path, storage

# Avoid HTTP client logs exposing private storage object paths.
logging.getLogger("httpx").setLevel(logging.WARNING)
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


def credential_key(handle):
    # New accounts use a single conditional write for uniqueness and credentials.
    # Legacy email records still point at a separate username record.
    return path("emails" if "@" in handle else "credentials", handle)


def user_for(request, db):
    secret = request.cookies.get(SESSION)
    if not secret:
        raise HTTPException(401)
    user, _ = db.read(session_key(secret))
    if not user or user["until"] <= now():
        raise HTTPException(401)
    if user["id"].startswith("local:"):
        entry, _ = db.read(credential_key(user["login"]))
        if not entry or entry.get("revision", 0) != user.get("revision", 0):
            raise HTTPException(401)
        user["verifiedEmail"] = (
            entry.get("email") if entry.get("verified", True) else None
        )
        user["name"] = entry.get("name")
        user["emailAddress"] = entry.get("email")
    return user


def begin(db, uid, login, response, revision=0):
    token = secrets.token_urlsafe(32)
    if not db.save(
        session_key(token),
        {"id": uid, "login": login, "revision": revision, "until": now() + WEEK * 1000},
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
async def with_reference(request: Request, call_next):
    if request.url.path == "/api/account" and request.method in ("GET", "PUT"):
        ref = secrets.token_hex(8)
        request.state.ref = ref
        result = await protect(request, call_next)
        result.headers["X-Save-Reference"] = ref
        if result.status_code >= 400 and result.status_code != 401:
            print(
                json.dumps(
                    {
                        "event": "account_sync",
                        "ref": ref,
                        "operation": request.method,
                        "status": result.status_code,
                        "reason": getattr(request.state, "reason", "request"),
                    }
                ),
                flush=True,
            )
        return result
    if request.method != "POST" or request.url.path != "/api/mail":
        return await protect(request, call_next)
    ref = secrets.token_hex(8)
    request.state.ref = ref
    result = await protect(request, call_next)
    result.headers["X-OTP-Reference"] = ref
    result.headers["Cache-Control"] = "private, no-store"
    mail.event(
        ref,
        getattr(request.state, "purpose", "unknown"),
        "response",
        status=result.status_code,
    )
    return result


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


def derive(secret, salt):
    if not workers.acquire(timeout=2):
        raise HTTPException(429)
    try:
        return hashlib.scrypt(
            secret.encode(),
            salt=salt.encode(),
            n=131072,
            r=8,
            p=1,
            maxmem=192 * 1024 * 1024,
            dklen=64,
        ).hex()
    finally:
        workers.release()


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
    if "@" in handle:
        binding, _ = db.read(path("emails", handle))
        handle = binding["handle"] if binding else handle
    key = credential_key(handle)
    entry, _ = db.read(key)
    if "@" in credentials.handle and (
        not entry or entry.get("email") != credentials.handle
    ):
        entry = None
    salt = (entry or {}).get("salt") or secrets.token_urlsafe(32)
    verifier = derive(credentials.secret, salt)
    if not entry or not hmac.compare_digest(verifier, entry.get("verifier", "")):
        raise HTTPException(401)
    return begin(
        db,
        "local:" + handle,
        handle,
        Response(status_code=204),
        (entry or {}).get("revision", 0),
    )


@app.get("/api/mail")
def mail_status():
    return {"enabled": mail.enabled()}


def register(db, action, tasks, ref):
    address = action.email
    key = path("emails", address)
    if db.read(key)[0]:
        raise HTTPException(409)
    if not action.code:
        throttle(db, "mail-send:" + address, 5)
    verified = action.purpose == "signup"
    entry = {
        "handle": address,
        "email": address,
        "name": action.name,
        "verified": verified,
        "registeredAt": now(),
    }
    if verified:
        mail.challenge(db, action, address, 0, now(), tasks, ref)
        if not action.code:
            return Response(status_code=202)
    else:
        salt = secrets.token_urlsafe(32)
        entry.update(salt=salt, verifier=derive(action.password, salt))
    if not db.save(key, entry):
        raise HTTPException(409)
    # A welcome failure must never undo registration or trigger a second signup.
    accepted = mail.deliver(address, "welcome", None, ref)
    response = Response(
        status_code=201,
        headers={"X-Welcome-Status": "accepted" if accepted else "failed"},
    )
    return begin(db, "local:" + address, address, response)


@app.post("/api/mail")
def email_action(
    request: Request,
    action: mail.EmailAction,
    tasks: BackgroundTasks,
    db=storage_dependency,
):
    request.state.purpose = action.purpose
    mail.event(
        request.state.ref, action.purpose, "verify" if action.code else "request"
    )
    if not mail.enabled():
        raise HTTPException(503)
    ip = (
        request.headers.get("x-vercel-forwarded-for")
        or request.headers.get("x-forwarded-for")
        or "local"
    )
    throttle(db, "mail-ip:" + ip.split(",")[0].strip(), 30)
    if action.purpose in ("signup", "register"):
        return register(db, action, tasks, request.state.ref)
    index = path("emails", action.email)
    binding, _ = db.read(index)
    if action.purpose == "link":
        user = user_for(request, db)
        handle = user["login"]
        if not user["id"].startswith("local:") or user["verifiedEmail"]:
            raise HTTPException(403)
        if binding and binding["handle"] != handle:
            raise HTTPException(409)
    else:
        handle = binding["handle"] if binding else None
    key = credential_key(handle or "!")
    entry, etag = db.read(key)
    revision = (entry or {}).get("revision", 0)
    if action.purpose == "link":
        if (
            not entry
            or (
                entry.get("email")
                and (entry.get("verified", True) or entry["email"] != action.email)
            )
            or revision != user.get("revision", 0)
        ):
            raise HTTPException(403)
        if not action.code and not action.resend_token:
            throttle(db, "user:" + handle, 10)
            if not hmac.compare_digest(
                derive(action.password, entry["salt"]), entry["verifier"]
            ):
                raise HTTPException(401)
    elif not entry or entry.get("email") != action.email:
        handle = None
    if not action.code:
        throttle(db, "mail-send:" + action.email, 5)
    token = mail.challenge(
        db, action, handle, revision, now(), tasks, request.state.ref
    )
    if not action.code:
        return Response(
            status_code=202, headers={"X-Resend-Token": token} if token else {}
        )
    if action.purpose == "login":
        return begin(db, "local:" + handle, handle, Response(status_code=204), revision)
    if action.purpose == "link":
        if not binding and not db.save(index, {"handle": handle}):
            raise HTTPException(409)
        entry["email"] = action.email
        entry["verified"] = True
    else:
        salt = secrets.token_urlsafe(32)
        entry.update(
            salt=salt,
            verifier=derive(action.password, salt),
            revision=revision + 1,
            verified=True,
        )
    if not db.save(key, entry, etag):
        raise HTTPException(409)
    return Response(status_code=204)


@app.get("/api/admin/overview")
def admin_overview(request: Request, db=storage_dependency):
    user = user_for(request, db)
    if not analytics.allowed(user):
        raise HTTPException(403)
    return analytics.overview(db, now())


@app.get("/api/account")
def account(request: Request, db=storage_dependency):
    user = user_for(request, db)
    row, _ = db.read(path("accounts", user["id"]))
    return {
        "isAdmin": analytics.allowed(user),
        "accountKey": digest("account:" + user["id"]),
        "local": user["id"].startswith("local:"),
        "verifiedEmail": user.get("verifiedEmail"),
        "mailEnabled": mail.enabled(),
        "email": user.get("name") or "@" + user["login"],
        "emailAddress": user.get("emailAddress"),
        "version": row["version"] if row else 1,
        "items": row["items"] if row else None,
        "loans": (row or {}).get("loans", []),
    }


@app.put("/api/account")
def save(request: Request, update: Update, db=storage_dependency):
    user = user_for(request, db)
    if update.accountKey is not None and update.accountKey != digest(
        "account:" + user["id"]
    ):
        raise HTTPException(403)
    key = path("accounts", user["id"])
    row, etag = db.read(key)
    if (row["version"] if row else 1) != update.version:
        request.state.reason = "version"
        raise HTTPException(409, "Account version changed")
    data = update.model_dump(exclude_none=True, by_alias=True)
    data.setdefault("loans", (row or {}).get("loans", []))
    if (
        len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())
        > 2000000
    ):
        raise HTTPException(413)
    data["lastSavedAt"] = now()
    data["version"] += 1
    if not db.save(key, data, etag):
        request.state.reason = getattr(db, "conflict", "storage")
        raise HTTPException(409, "Conditional write conflict")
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
