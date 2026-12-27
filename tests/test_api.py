import copy

import pytest
from fastapi.testclient import TestClient

from api.index import SESSION, app, session_key, storage
from backend.store import path

ORIGIN = "https://example.org"
HEADERS = {"origin": ORIGIN, "x-subtrack": "1"}


class Memory:
    def __init__(self):
        self.rows = {}

    def read(self, k):
        return copy.deepcopy(self.rows.get(k, (None, None)))

    def save(self, k, data, etag=None):
        _, old = self.read(k)
        if old != etag:
            return False
        self.rows[k] = (data, (old or 0) + 1)
        return True

    def delete(self, k):
        self.rows.pop(k, None)


@pytest.fixture
def fixture(monkeypatch):
    monkeypatch.setenv("APP_ORIGIN", ORIGIN)
    db = Memory()
    app.dependency_overrides[storage] = lambda: db
    with (
        TestClient(app, base_url=ORIGIN, headers=HEADERS) as a,
        TestClient(app, base_url=ORIGIN, headers=HEADERS) as b,
    ):
        a.test_db = b.test_db = db
        yield a, b, db
    app.dependency_overrides.clear()


def auth(c, action="signup", handle="example", secret="example test phrase"):
    # Seed a pre-migration account to exercise username compatibility.
    if action == "signup":
        from api.index import derive

        c.test_db.save(
            path("credentials", handle),
            {"salt": "test", "verifier": derive(secret, "test")},
        )
        action = "signin"
    return c.post(
        "/api/password", json={"handle": handle, "action": action, "pass": secret}
    )


def test_private_data(fixture):
    a, b, db = fixture
    assert a.get("/api/health").json()["backend"] == "FastAPI"
    assert a.get("/api/account").status_code == 401
    assert a.get("/api/nightly").status_code == 403
    assert a.get("/api/callback?state=invalid&code=example").status_code == 400
    r = auth(a)
    assert (
        r.status_code == 204
        and "HttpOnly" in r.headers["set-cookie"]
        and "Secure" in r.headers["set-cookie"]
    )
    assert auth(b, handle="another").status_code == 204
    item = {
        "id": "1",
        "account": "Work",
        "price": 299,
        "name": "Vi",
        "cycle": "Every 28 days",
        "start": "2026-12-24",
    }
    body = {"items": [item], "version": 1}
    assert (
        a.put(
            "/api/account", json=body, headers={"Origin": "https://example.net"}
        ).status_code
        == 403
    )
    assert a.put("/api/account", json=body).json()["version"] == 2
    assert a.put("/api/account", json=body).status_code == 409
    assert b.get("/api/account").json()["items"] is None
    assert b.put("/api/account", json={**body, "user": "example"}).status_code == 400
    assert a.post("/api/logout").status_code == 204
    assert a.get("/api/account").status_code == 401
    assert auth(a, "signin", secret="a wrong password").status_code == 401
    assert auth(a, "signin").status_code == 204
    assert a.get("/api/account").json()["items"] == [{**item, "lookup": False}]
    body["version"] = 2
    item["start"] = "2027-02-30"
    assert a.put("/api/account", json=body).status_code == 400
    db.rows[session_key(a.cookies[SESSION])][0]["until"] = 0
    assert a.get("/api/account").status_code == 401


def test_validation(fixture):
    a, _, _ = fixture
    r = auth(a, secret="short")
    assert r.status_code == 400 and "short" not in r.text
    assert a.get("/api/account").headers["cache-control"] == "private, no-store"
    assert path("accounts", "abc").endswith(
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad.json"
    )


def test_loans(fixture):
    a, b, _ = fixture
    auth(a)
    auth(b, handle="another")
    loan = {
        "id": "abc",
        "type": "Car",
        "name": "Car",
        "amount": 5000.25,
        "start": "2025-01-31",
        "end": "2025-03-15",
        "months": 3,
        "payments": ["imported", "2025-02-28"],
    }
    body = {"items": [], "loans": [loan], "version": 1}
    for bad in [
        {"months": 1},
        {"end": "2025-04-15"},
        {"end": "2025-03-32"},
        {"payments": ["2025-02-30"]},
        {"amount": 0},
        {"amount": 1.111},
    ]:
        assert (
            a.put("/api/account", json={**body, "loans": [{**loan, **bad}]}).status_code
            == 400
        )
    assert a.put("/api/account", json=body).status_code == 200
    assert a.put("/api/account", json=body).status_code == 409
    assert b.get("/api/account").json()["loans"] == []
    assert a.put("/api/account", json={"items": [], "version": 2}).status_code == 200
    a.post("/api/logout")
    assert auth(a, "signin").status_code == 204
    assert a.get("/api/account").json()["loans"] == [loan]
    assert (
        a.put("/api/account", json={"items": [], "loans": [], "version": 3}).status_code
        == 200
    )
    assert a.get("/api/account").json()["loans"] == []


def test_email_login_and_reset(fixture, monkeypatch):
    a, b, _db = fixture
    sent = []
    monkeypatch.delenv("OTP_SECRET", raising=False)
    assert not a.get("/api/mail").json()["enabled"]
    for k in ("OTP_SECRET", "SMTP_USER", "SMTP_HOST", "SMTP_PASSWORD"):
        monkeypatch.setenv(k, "x" * 40)
    monkeypatch.setattr("backend.mail.send", lambda *args: sent.append(args))
    address = "me@example.org"

    def post(client, purpose, **fields):
        return client.post(
            "/api/mail", json={"purpose": purpose, "email": address, **fields}
        ).status_code

    assert auth(a).status_code == 204
    assert post(b, "link", password="example test phrase") == 401
    assert post(a, "link", password="incorrect password") == 401
    assert post(a, "link", password="example test phrase") == 202
    code = sent[-1][2]
    assert post(a, "link", code=code) == 204
    assert a.get("/api/account").json()["verifiedEmail"] == address
    assert post(b, "login") == 202
    code = sent[-1][2]
    assert post(b, "login") == 429
    assert post(b, "login", code=code) == 204
    assert b.get("/api/account").json()["email"] == "@example"
    assert post(b, "login", code=code) == 400
    assert post(b, "reset") == 202
    code = sent[-1][2]
    assert post(b, "reset", code=code, password="my changed password") == 204
    assert a.get("/api/account").status_code == 401
    assert b.get("/api/account").status_code == 401
    assert auth(a, "signin").status_code == 401
    assert auth(b, "signin", secret="my changed password").status_code == 204
    assert b.get("/api/account").json()["verifiedEmail"] == address
    address = "unknown@example.org"
    assert post(a, "login") == 202
    assert len(sent) == 3


def test_expiry_and_attempts(fixture, monkeypatch):
    a, _b, _db = fixture
    for k in ("OTP_SECRET", "SMTP_USER", "SMTP_HOST", "SMTP_PASSWORD"):
        monkeypatch.setenv(k, "x" * 40)
    sent = []
    monkeypatch.setattr("backend.mail.send", lambda *args: sent.append(args))
    assert auth(a).status_code == 204
    body = {"email": "a@example.org", "purpose": "link"}

    def post(**fields):
        return a.post("/api/mail", json={**body, **fields}).status_code

    assert post(password="example test phrase") == 202
    code = sent[-1][2]
    for _ in range(5):
        assert post(code="111111" if code != "111111" else "222222") == 400
    assert post(code=code) == 400
    body["email"] = "b@example.org"
    assert post(password="example test phrase") == 202
    from api.index import now

    later = now() + 601000
    monkeypatch.setattr("api.index.now", lambda: later)
    assert post(code=sent[-1][2]) == 400


def test_mail_audit(fixture, monkeypatch, capsys):
    import json
    import smtplib

    a, b, _ = fixture
    for k in ("OTP_SECRET", "SMTP_USER", "SMTP_HOST", "SMTP_PASSWORD"):
        monkeypatch.setenv(k, "secret" * 8)
    sent = []
    address = "personal@example.org"

    def fail(to, purpose, code):
        sent.append(code)
        raise smtplib.SMTPAuthenticationError(535, f"{address} {code} secret")

    monkeypatch.setattr("backend.mail.send", fail)

    def post(c, purpose, **fields):
        r = c.post("/api/mail", json={"email": address, "purpose": purpose, **fields})
        lines = capsys.readouterr().out
        assert address not in lines and "secret" not in lines and "phrase" not in lines
        rows = [
            json.loads(line) for line in lines.splitlines() if "subtrack.otp" in line
        ]
        assert rows and all(row["ref"] == r.headers["X-OTP-Reference"] for row in rows)
        assert all(row["purpose"] == purpose for row in rows)
        return r, {row["event"]: row for row in rows}

    r, events = post(b, "login")
    assert r.status_code == 202 and "skipped_unverified" in events and not sent
    assert auth(a).status_code == 204
    r, events = post(a, "link", password="example test phrase")
    assert r.status_code == 502
    assert events["smtp_failed"]["smtp_status"] == 535
    assert events["smtp_failed"]["reason"] == "SMTPAuthenticationError"
    assert "smtp_accepted" not in events
    address = "other@example.org"
    monkeypatch.setattr(
        "backend.mail.send", lambda to, purpose, code: sent.append(code)
    )
    r, events = post(a, "link", password="example test phrase")
    assert r.status_code == 202 and "smtp_accepted" in events
    r, _ = post(a, "link", code=sent[-1])
    assert r.status_code == 204
    r, events = post(b, "login")
    assert r.status_code == 202 and "smtp_accepted" in events
    r, events = post(b, "login")
    assert r.status_code == 429 and events["response"]["status"] == 429


def test_resend(fixture, monkeypatch):
    a, b, db = fixture
    for key in ("OTP_SECRET", "SMTP_USER", "SMTP_HOST", "SMTP_PASSWORD"):
        monkeypatch.setenv(key, "s" * 48)
    sent = []
    monkeypatch.setattr(
        "backend.mail.send", lambda to, purpose, code: sent.append(code)
    )
    clock = [1800000000000]
    monkeypatch.setattr("api.index.now", lambda: clock[0])
    codes = iter([123456, 234567, 345678, 456789, 567890, 678901])
    monkeypatch.setattr("backend.mail.secrets.randbelow", lambda n: next(codes))
    assert auth(a).status_code == 204

    def post(c, purpose, **fields):
        return c.post(
            "/api/mail",
            json={"email": "test@example.org", "purpose": purpose, **fields},
        )

    first = post(a, "link", password="example test phrase")
    token = first.headers["X-Resend-Token"]
    assert token not in repr(db.rows)
    clock[0] += 59000
    blocked = post(a, "link", resend_token=token)
    assert blocked.status_code == 429 and blocked.headers["retry-after"] == "1"
    clock[0] += 1000
    assert post(b, "link", resend_token=token).status_code == 401
    assert post(a, "link", resend_token=token).status_code == 202
    assert post(a, "link", code=sent[0]).status_code == 400
    assert post(a, "link", code=sent[1]).status_code == 204
    assert post(b, "login").status_code == 202
    clock[0] += 60000
    assert post(b, "login").status_code == 202
    assert post(b, "login", code=sent[2]).status_code == 400
    assert post(b, "login", code=sent[3]).status_code == 204
    clock[0] += 900000
    assert post(b, "reset").status_code == 202
    clock[0] += 60000
    assert post(b, "reset").status_code == 202
    assert (
        post(b, "reset", code=sent[4], password="new example password").status_code
        == 400
    )
    assert (
        post(b, "reset", code=sent[5], password="new example password").status_code
        == 204
    )


@pytest.fixture
def outbox(monkeypatch):
    messages = []
    for k in ("OTP_SECRET", "SMTP_HOST", "SMTP_PASSWORD"):
        monkeypatch.setenv(k, "s" * 48)
    monkeypatch.setenv("SMTP_USER", "sender@example.org")

    class SMTP:
        def __init__(self, *args, **kwargs):
            pass

        def login(self, *args):
            pass

        def send_message(self, msg):
            messages.append(msg)

        def close(self):
            pass

    monkeypatch.setattr("backend.mail.smtplib.SMTP_SSL", SMTP)
    return messages


def test_signup_password(fixture, outbox):
    a, b, db = fixture
    body = {
        "purpose": "register",
        "name": "Asha G",
        "email": "Asha@Example.org",
        "password": "strong test password",
    }
    assert a.post("/api/mail", json={**body, "name": " "}).status_code == 400
    assert (
        a.post(
            "/api/password",
            json={"handle": "foo", "action": "signup", "pass": body["password"]},
        ).status_code
        == 400
    )
    result = a.post("/api/mail", json=body)
    assert (
        result.status_code == 201 and result.headers["X-Welcome-Status"] == "accepted"
    )
    assert len(outbox) == 1 and outbox[0]["Subject"] == "Welcome to SubTrack"
    assert outbox[0]["To"] == "asha@example.org"
    assert body["password"] not in repr(db.rows) + outbox[0].get_content()
    assert a.get("/api/account").json()["email"] == "Asha G"
    assert (
        b.post("/api/mail", json={**body, "email": "asha@example.org"}).status_code
        == 409
    )
    assert (
        b.post(
            "/api/mail",
            json={"purpose": "signup", "email": body["email"], "name": "Other"},
        ).status_code
        == 409
    )
    assert len(outbox) == 1
    assert auth(b, "signin", "asha@example.org", body["password"]).status_code == 204
    assert b.get("/api/account").json()["emailAddress"] == "asha@example.org"


def test_signup_code(fixture, outbox):
    a, b, db = fixture
    address = "user@example.org"
    data = {"email": address, "name": "Sam", "purpose": "signup"}
    assert a.post("/api/mail", json=data).status_code == 202
    assert len(outbox) == 1 and outbox[0]["To"] == address
    code = outbox[0].get_content().splitlines()[2]
    assert code.isdigit() and len(code) == 6
    assert a.get("/api/account").status_code == 401
    assert db.read(path("emails", address))[0] is None
    bad = "000000" if code != "000000" else "111111"
    assert a.post("/api/mail", json={**data, "code": bad}).status_code == 400
    assert len(outbox) == 1
    assert a.post("/api/mail", json={**data, "code": code}).status_code == 201
    assert len(outbox) == 2 and outbox[1]["Subject"] == "Welcome to SubTrack"
    assert a.get("/api/account").json()["verifiedEmail"] == address
    assert b.post("/api/mail", json={**data, "code": code}).status_code == 409
    assert len(outbox) == 2
    assert auth(b, "signin", address).status_code == 401
    login = {"email": address, "purpose": "login"}
    assert b.post("/api/mail", json=login).status_code == 202
    assert (
        b.post(
            "/api/mail",
            json={**login, "code": outbox[-1].get_content().splitlines()[2]},
        ).status_code
        == 204
    )
    assert b.get("/api/account").json()["email"] == "Sam"
    reset = {"email": address, "purpose": "reset"}
    assert b.post("/api/mail", json=reset).status_code == 202
    assert (
        b.post(
            "/api/mail",
            json={
                **reset,
                "code": outbox[-1].get_content().splitlines()[2],
                "password": "changed password",
            },
        ).status_code
        == 204
    )
    assert auth(a, "signin", address, "changed password").status_code == 204


def test_signup_failure(fixture, outbox, monkeypatch):
    a, _, db = fixture

    def fail(*args):
        raise OSError

    monkeypatch.setattr("backend.mail.send", fail)
    body = {"purpose": "signup", "name": "Sam", "email": "sam@example.org"}
    assert a.post("/api/mail", json=body).status_code == 502
    assert db.read(path("emails", body["email"]))[0] is None
    res = a.post(
        "/api/mail", json={**body, "purpose": "register", "password": "test passphrase"}
    )
    assert res.status_code == 201 and res.headers["X-Welcome-Status"] == "failed"
    assert a.get("/api/account").status_code == 200


def test_finance_roundtrip(fixture):
    a, b, _ = fixture
    auth(a)
    auth(b, handle="other")
    loan = {
        "id": "x",
        "type": "Business",
        "name": "Loan",
        "start": "2025-04-01",
        "months": 12,
        "payments": ["imported"],
        "amount": 8884.88,
        "rate": 12,
        "principal": 100000,
        "notes": "Business expansion",
        "lender": "Bank",
        "changes": [
            {"kind": "part", "from": 1, "date": "2025-04-15", "value": 5000},
            {"kind": "once", "from": 2, "value": 400},
            {"kind": "monthly", "from": 2, "to": 4, "value": 1000},
            {"kind": "rate", "from": 5, "value": 9, "term": 12},
        ],
    }

    def save(record):
        return a.put(
            "/api/account", json={"version": 1, "loans": [record], "items": []}
        ).status_code

    for change in [
        {"kind": "part", "from": 2, "date": "2025-04-15", "value": 1},
        {"kind": "monthly", "from": 3, "to": 1, "value": 99},
        {"kind": "rate", "from": 4, "value": -1},
        loan["changes"][3],
    ]:
        assert save({**loan, "changes": [*loan["changes"], change]}) == 400
    assert save({**loan, "amount": 10}) == 400
    assert (
        save(
            {
                **loan,
                "changes": [
                    {"kind": "part", "from": 1, "date": "2025-04-15", "value": 99000}
                ],
            }
        )
        == 400
    )
    assert save(loan) == 200
    assert a.get("/api/account").json()["loans"] == [loan]
    assert b.get("/api/account").json()["loans"] == []


def test_home_loan_save_and_account_switch(fixture):
    a, b, _ = fixture
    auth(a)
    auth(b, handle="other")
    key = a.get("/api/account").json()["accountKey"]
    loan = {
        "id": "mortgage",
        "name": "Home loan",
        "type": "Home",
        "start": "2025-05-05",
        "principal": 6000000,
        "rate": 8.45,
        "amount": 58908.65,
        "months": 180,
        "payments": [],
        "changes": [],
        "lender": "",
        "notes": "",
    }
    data = {"version": 1, "items": [], "loans": [loan], "accountKey": key}
    assert b.put("/api/account", json=data).status_code == 403
    assert a.put("/api/account", json=data).status_code == 200
    assert a.get("/api/account").json()["loans"] == [loan]
    assert a.put("/api/account", json=data).status_code == 409
    assert b.get("/api/account").json()["loans"] == []


def test_blob_uses_strong_etag_for_conditional_writes(monkeypatch):
    import httpx

    from backend.store import BlobStore

    monkeypatch.setenv("SUBTRACK_BLOB_ID", "test")
    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", "test")
    db = BlobStore()
    db.client.close()

    def transport(req):
        if req.method == "GET":
            strong = req.headers["accept-encoding"] == "identity"
            assert req.url.params["cache"] == "0"
            return httpx.Response(
                200,
                json={"padding": "x" * 1600},
                headers={"etag": '"abc"' if strong else 'W/"abc"'},
            )
        assert req.headers["x-if-match"] == '"abc"'
        return httpx.Response(200)

    with httpx.Client(transport=httpx.MockTransport(transport)) as client:
        db.client = client
        data, etag = db.read("accounts/test.json")
        assert db.save("accounts/test.json", data, etag)


def test_admin_access_and_counts(fixture, monkeypatch, outbox):
    a, b, db = fixture
    db.keys = lambda namespace: [k for k in db.rows if k.startswith(namespace + "/")]
    url = "/api/admin/overview"
    assert b.get(url).status_code == 401
    address = "owner@example.org"
    monkeypatch.setenv("ADMIN_EMAIL", address)
    assert auth(b).status_code == 204
    assert b.get(url).status_code == 403
    assert not b.get("/api/account").json()["isAdmin"]
    db.save(path("emails", "old@example.org"), {"handle": "example"})
    body = {"name": "Owner", "purpose": "signup", "email": address}
    assert a.post("/api/mail", json=body).status_code == 202
    code = outbox[0].get_content().splitlines()[2]
    assert a.post("/api/mail", json={**body, "code": code}).status_code == 201
    assert a.get("/api/account").json()["isAdmin"]
    loan = {
        "id": "x",
        "type": "Car",
        "amount": 100,
        "name": "Car",
        "months": 12,
        "start": "2025-04-01",
        "payments": [],
    }
    assert (
        b.put(
            "/api/account", json={"version": 1, "items": [], "loans": [loan]}
        ).status_code
        == 200
    )
    res = a.get(url)
    assert (
        res.status_code == 200 and res.headers["cache-control"] == "private, no-store"
    )
    data = res.json()
    assert data["accounts"] == 2 and data["legacy"] == 1 and data["emailAccounts"] == 1
    assert data["verified"] == data["passwordless"] == data["new7"] == 1
    assert data["loans"] == data["loanUsers"] == data["withData"] == data["saved7"] == 1
    assert data["subscriptions"] == data["both"] == 0
    assert all(isinstance(x, int) for x in data.values())
    monkeypatch.delenv("ADMIN_EMAIL")
    assert a.get(url).status_code == 403
    monkeypatch.setenv("ADMIN_EMAIL", "other@example.org")
    assert a.get(url).status_code == 403


def test_unverified_not_admin(fixture, monkeypatch, outbox):
    a, _, _ = fixture
    monkeypatch.setenv("ADMIN_EMAIL", "owner@example.org")
    body = {
        "purpose": "register",
        "email": "owner@example.org",
        "name": "Admin",
        "password": "example passphrase",
    }
    assert a.post("/api/mail", json=body).status_code == 201
    assert not a.get("/api/account").json()["isAdmin"]
    assert a.get("/api/admin/overview").status_code == 403


def test_list_account_keys(monkeypatch):
    import httpx

    from backend.store import BlobStore

    monkeypatch.setenv("SUBTRACK_BLOB_ID", "test")
    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", "test")
    db = BlobStore()
    db.client.close()

    def transport(req):
        assert req.url.params["prefix"] == "emails/"
        second = "cursor" in req.url.params
        key = path("emails", "second" if second else "first")
        return httpx.Response(
            200,
            json={
                "blobs": [{"pathname": key}, {"pathname": "other.json"}],
                "hasMore": not second,
                "cursor": "more",
            },
        )

    with httpx.Client(transport=httpx.MockTransport(transport)) as client:
        db.client = client
        assert list(db.keys("emails")) == [
            path("emails", "first"),
            path("emails", "second"),
        ]


def test_assumed_emi_history(fixture):
    client, _, _ = fixture
    auth(client)
    loan = {
        "id": "testloan",
        "name": "Home loan",
        "type": "Home",
        "start": "2025-05-05",
        "months": 180,
        "amount": 58908.65,
        "payments": ["assumed"] * 20,
        "autoPaid": True,
    }
    for version in (1, 2):
        body = {"items": [], "loans": [loan], "version": version}
        assert client.put("/api/account", json=body).status_code == 200
        assert client.get("/api/account").json()["loans"] == [loan]
        loan.update(autoPaid=False, payments=[])


def test_historical_rate_and_loan_icon(fixture):
    client, _, _ = fixture
    auth(client)
    loan = {
        "id": "home", "name": "Home loan", "type": "Home",
        "start": "2025-05-05", "months": 180, "amount": 58908.65,
        "principal": 6000000, "rate": 8.45, "payments": ["assumed"] * 20,
        "changes": [{"kind": "rate", "from": 5, "value": 7.75, "term": 180}],
    }
    for version, icon in enumerate(["Samsung", "data:image/png;base64,QQ=="], 1):
        body = {"items": [], "loans": [{**loan, "icon": icon}], "version": version}
        assert client.put("/api/account", json=body).status_code == 200
        assert client.get("/api/account").json()["loans"] == body["loans"]
    body["version"] = 3
    body["loans"][0]["icon"] = "data:text/html;base64,QQ=="
    assert client.put("/api/account", json=body).status_code == 400


def test_keep_emi_rate_cut(fixture):
    client, _, _ = fixture
    auth(client)
    change = {"kind": "rate", "mode": "tenure", "from": 21, "value": 8.25, "term": 180}
    loan = {
        "id": "home", "name": "Home loan", "type": "Home",
        "start": "2025-05-05", "months": 180, "amount": 58908.65,
        "principal": 6000000, "rate": 8.45, "payments": ["assumed"] * 20,
        "changes": [change],
    }
    body = {"items": [], "loans": [loan], "version": 1}
    assert client.put("/api/account", json=body).status_code == 200
    assert client.get("/api/account").json()["loans"] == [loan]
    body["version"] = 2
    for invalid in ({"value": 15}, {"mode": "bad"}, {"kind": "once"}):
        loan["changes"] = [{**change, **invalid}]
        assert client.put("/api/account", json=body).status_code == 400
    loan["changes"] = [change]
    loan["payments"] = ["assumed"] * 178
    assert client.put("/api/account", json=body).status_code == 400
    loan["payments"].pop()
    assert client.put("/api/account", json=body).status_code == 200


def test_extended_loan_after_rate_hike(fixture):
    client, _, _ = fixture
    auth(client)
    loan = {
        "id": "home", "name": "Home loan", "type": "Home",
        "start": "2025-05-05", "months": 180, "amount": 59084.37,
        "principal": 6000000, "rate": 8.5, "payments": ["assumed"] * 186,
        "changes": [
            {"kind": "rate", "mode": "tenure", "from": n, "value": rate}
            for n, rate in [(2, 8.25), (3, 7.75), (21, 9)]
        ],
    }
    body = {"items": [], "loans": [loan], "version": 1}
    assert client.put("/api/account", json=body).status_code == 400
    loan["payments"].pop()
    assert client.put("/api/account", json=body).status_code == 200
    assert client.get("/api/account").json()["loans"] == [loan]
