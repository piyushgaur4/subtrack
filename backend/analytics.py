"""Only aggregate figures cross the admin API boundary."""

import os
from concurrent.futures import ThreadPoolExecutor

DAY = 86400000


def allowed(user):
    owner = os.getenv("ADMIN_EMAIL", "").strip().lower()
    return bool(
        owner and user["id"].startswith("local:") and user.get("verifiedEmail") == owner
    )


def overview(db, now):
    legacy = set(db.keys("credentials"))
    emails = set(db.keys("emails"))
    accounts = set(db.keys("accounts"))

    def identity(key):
        row, _ = db.read(key)
        if not row:
            raise RuntimeError("Incomplete registration snapshot")
        # A legacy link is an index entry, not another registered account.
        if "@" not in row["handle"]:
            return None
        return (
            bool(row.get("verified")),
            bool(row.get("verifier")),
            row.get("registeredAt"),
        )

    def usage(key):
        row, _ = db.read(key)
        if not row:
            raise RuntimeError("Incomplete account snapshot")
        return (
            len(row.get("items") or []),
            len(row.get("loans") or []),
            row.get("lastSavedAt"),
        )

    with ThreadPoolExecutor(max_workers=5) as pool:
        registered = [x for x in pool.map(identity, emails) if x is not None]
        activity = list(pool.map(usage, accounts))
    saved = sum(bool(s or l) for s, l, _ in activity)
    total = len(legacy) + len(registered)
    return {
        "accounts": total,
        "legacy": len(legacy),
        "emailAccounts": len(registered),
        "verified": sum(v for v, _, _ in registered),
        "passwordless": sum(not pw for _, pw, _ in registered),
        "new7": sum(bool(t and now - 7 * DAY <= t <= now) for _, _, t in registered),
        "knownRegistrationDates": sum(t is not None for _, _, t in registered),
        "withData": saved,
        "subscriptions": sum(s for s, _, _ in activity),
        "loans": sum(l for _, l, _ in activity),
        "subscriptionUsers": sum(s > 0 for s, _, _ in activity),
        "loanUsers": sum(l > 0 for _, l, _ in activity),
        "both": sum(bool(s and l) for s, l, _ in activity),
        "saved7": sum(bool(t and now - 7 * DAY <= t <= now) for _, _, t in activity),
        "asOf": now,
    }
