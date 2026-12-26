"""Email verification for local SubTrack accounts. Never log codes or addresses."""

import hmac
import os
import re
import secrets
import smtplib
import ssl
from email.message import EmailMessage
from typing import Literal

from fastapi import HTTPException
from pydantic import Field, field_validator, model_validator

from backend.models import Model
from backend.store import path

SUBJECTS = {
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
    purpose: Literal["link", "login", "reset"]
    email: str = Field(max_length=254)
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
        need = (self.purpose == "link" and not self.code) or (
            self.purpose == "reset" and self.code is not None
        )
        if bool(self.password) != need:
            raise ValueError("Check password")
        return self


def send(address, purpose, code):
    msg = EmailMessage()
    msg["From"] = f"SubTrack Accounts <{os.environ['SMTP_USER']}>"
    msg["To"] = address
    msg["Subject"] = "SubTrack · " + SUBJECTS[purpose]
    msg.set_content(
        f"{SUBJECTS[purpose]} with this SubTrack code:\n\n{code}\n\nIt expires in 10 minutes. Never share this code. If you didn't request it, ignore this message."
    )
    with smtplib.SMTP_SSL(
        os.environ["SMTP_HOST"], 465, timeout=12, context=ssl.create_default_context()
    ) as server:
        server.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        server.send_message(msg)


def deliver(address, purpose, code):
    try:
        send(address, purpose, code)
    except (OSError, smtplib.SMTPException):
        print("OTP delivery failed")


def signature(key, nonce, code):
    return hmac.digest(
        os.environ["OTP_SECRET"].encode(), f"{key}:{nonce}:{code}".encode(), "sha256"
    ).hex()


def challenge(db, action, handle, revision, now, tasks):
    key = path(
        "otp",
        f"{action.purpose}:{action.email}:{handle if action.purpose == 'link' else ''}",
    )
    record, etag = db.read(key)
    if not action.code:
        if record and now < record["sent"] + 60000:
            raise HTTPException(429)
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
        if not db.save(key, record, etag):
            raise HTTPException(429)
        if handle:
            tasks.add_task(deliver, action.email, action.purpose, code)
        return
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
