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
        yield a, b, db
    app.dependency_overrides.clear()


def auth(c, action="signup", handle="example", secret="example test phrase"):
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
        "months": 3,
        "payments": ["imported", "2025-02-28"],
    }
    body = {"items": [], "loans": [loan], "version": 1}
    for bad in [
        {"months": 1},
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
