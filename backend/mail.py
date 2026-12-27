"""Email verification for local SubTrack accounts. Never log codes or addresses."""

import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import ssl
import time
from email.message import EmailMessage
from typing import Literal

from fastapi import HTTPException
from pydantic import Field, field_validator, model_validator

from backend.models import Model
from backend.store import path

SUBJECTS = {
    "signup": "Create your SubTrack account",
    "link": "Verify your email",
    "login": "Sign in",
    "reset": "Reset your password",
}


def enabled():
    return bool(
        all(os.getenv(k) for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"))
        and len(os.getenv("OTP_SECRET", "")) >= 32
    )


class EmailAction(Model):
    purpose: Literal["link", "login", "reset", "signup", "register"]
    name: str | None = Field(default=None, min_length=1, max_length=80)
    email: str = Field(max_length=254)
    resend_token: str | None = Field(
        default=None, pattern=r"^[a-f0-9]{64}$", repr=False
    )
    code: str | None = Field(default=None, pattern=r"^[0-9]{6}$", repr=False)
    password: str | None = Field(
        default=None, min_length=12, max_length=128, repr=False
    )

    @field_validator("email")
    @classmethod
    def normalize(cls, v):
        v = v.strip().lower()
        if (
            not re.fullmatch(
                r"[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}",
                v,
            )
            or len(v.split("@")[0]) > 64
        ):
            raise ValueError("Invalid email")
        return v

    @model_validator(mode="after")
    def check_password(self):
        if self.purpose in ("signup", "register"):
            if not self.name or not self.name.strip() or not self.name.isprintable():
                raise ValueError("Enter your name")
            self.name = self.name.strip()
            if self.purpose == "register" and self.code:
                raise ValueError("Unexpected code")
        elif self.name is not None:
            raise ValueError("Unexpected name")
        if self.resend_token and (self.purpose != "link" or self.code):
            raise ValueError("Unexpected resend token")
        need = (
            self.purpose == "register"
            or (self.purpose == "link" and not self.code and not self.resend_token)
            or (self.purpose == "reset" and self.code is not None)
        )
        if bool(self.password) != need:
            raise ValueError("Check password")
        return self


def send(address, purpose, code):
    msg = EmailMessage()
    msg["From"] = f"SubTrack Accounts <{os.environ['SMTP_USER']}>"
    msg["To"] = address
    if purpose == "welcome":
        msg["Subject"] = "Welcome to SubTrack"
        msg.set_content(
            "Welcome to SubTrack! Your account is ready. Add your first subscription or loan and track your next payment.\n\nOpen SubTrack: "
            + os.environ["APP_ORIGIN"]
            + "\n\nIf you did not create this account, use Forgot password on the sign-in page to secure it."
        )
    else:
        msg["Subject"] = "SubTrack · " + SUBJECTS[purpose]
        msg.set_content(
            f"{SUBJECTS[purpose]} with this SubTrack code:\n\n{code}\n\nIt expires in 10 minutes. Never share this code. If you didn't request it, ignore this message."
        )
    server = smtplib.SMTP_SSL(
        os.environ["SMTP_HOST"], 465, timeout=12, context=ssl.create_default_context()
    )
    try:
        server.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        server.send_message(msg)
    finally:
        # A failed QUIT after DATA was accepted must not report a failed send.
        server.close()


def event(ref, purpose, outcome, **details):
    print(
        json.dumps(
            {
                "component": "subtrack.otp",
                "ref": ref,
                "purpose": purpose,
                "event": outcome,
                **details,
            },
            separators=(",", ":"),
        ),
        flush=True,
    )


def deliver(address, purpose, code, ref):
    start = time.monotonic()
    event(ref, purpose, "smtp_started")
    try:
        send(address, purpose, code)
    except Exception as exc:  # noqa: BLE001 - never expose provider messages or addresses
        status = getattr(exc, "smtp_code", None)
        if isinstance(exc, smtplib.SMTPRecipientsRefused) and exc.recipients:
            status = next(iter(exc.recipients.values()))[0]
        event(
            ref,
            purpose,
            "smtp_failed",
            reason=type(exc).__name__,
            smtp_status=status if isinstance(status, int) else None,
            elapsed_ms=int((time.monotonic() - start) * 1000),
        )
        return False
    event(
        ref, purpose, "smtp_accepted", elapsed_ms=int((time.monotonic() - start) * 1000)
    )
    return True


def signature(key, nonce, code):
    return hmac.digest(
        os.environ["OTP_SECRET"].encode(), f"{key}:{nonce}:{code}".encode(), "sha256"
    ).hex()


def challenge(db, action, handle, revision, now, tasks, ref):
    key = path(
        "otp",
        f"{action.purpose}:{action.email}:{handle if action.purpose == 'link' else ''}",
    )
    record, etag = db.read(key)
    if not action.code:
        if action.resend_token and (
            not record
            or record["revision"] != revision
            or record.get("authorized_until", 0) <= now
            or not hmac.compare_digest(
                record.get("resend_hash", ""),
                hashlib.sha256(action.resend_token.encode()).hexdigest(),
            )
        ):
            raise HTTPException(403)
        if record and now < record["sent"] + 60000:
            raise HTTPException(
                429,
                headers={
                    "Retry-After": str((record["sent"] + 60000 - now + 999) // 1000)
                },
            )
        authorized_until = (
            record["authorized_until"] if action.resend_token else now + 600000
        )
        token = secrets.token_hex(32) if action.purpose == "link" else None
        code = f"{secrets.randbelow(1000000):06d}"
        nonce = secrets.token_hex(16)
        record = {
            "sent": now,
            "nonce": nonce,
            "hash": signature(key, nonce, code),
            "tries": 5,
            "revision": revision,
            "handle": handle,
        }
        if token:
            record["authorized_until"] = authorized_until
            record["resend_hash"] = hashlib.sha256(token.encode()).hexdigest()
        if not db.save(key, record, etag):
            raise HTTPException(429)
        if not handle:
            event(ref, action.purpose, "skipped_unverified")
        elif action.purpose in ("link", "signup"):
            if not deliver(action.email, action.purpose, code, ref):
                raise HTTPException(502)
        else:
            event(ref, action.purpose, "queued")
            tasks.add_task(deliver, action.email, action.purpose, code, ref)
        return token
    if not record or record["sent"] + 600000 <= now or record["tries"] <= 0:
        raise HTTPException(400)
    ok = bool(
        handle
        and record["handle"] == handle
        and record["revision"] == revision
        and hmac.compare_digest(
            record["hash"], signature(key, record["nonce"], action.code)
        )
    )
    record["tries"] = 0 if ok else record["tries"] - 1
    if not db.save(key, record, etag) or not ok:
        raise HTTPException(400)
