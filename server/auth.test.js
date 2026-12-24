import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { database } from "./db.js";
import { digest } from "./auth.js";
import { account } from "../api/account.js";
import { callback } from "../api/callback.js";
import { samples } from "../model.js";
test("Postgres account isolation, stale updates, logout, expiry, CSRF and data validation", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(await readFile("schema.sql", "utf8"));
    const sql = (parts, ...values) =>
      pg
        .query(
          parts.reduce((s, v, i) => s + (i ? "$" + i : "") + v, ""),
          values,
        )
        .then((r) => r.rows);
    sql.transaction = (rows) => Promise.all(rows);
    const db = database(sql);
    process.env.APP_ORIGIN = "https://example.org";
    const call = async (id, body, origin = process.env.APP_ORIGIN) => {
      const req = {
        method: body ? "PUT" : "GET",
        headers: {
          origin,
          "content-type": "application/json",
          "x-subtrack": "1",
          cookie: id ? "__Host-subtrack=" + id : "",
        },
        body,
      };
      const res = {
        code: 200,
        status(n) {
          this.code = n;
          return this;
        },
        end() {
          return this.code;
        },
        json(o) {
          return o;
        },
      };
      return account(req, res, db);
    };
    const items = samples(new Date());
    await db.begin(digest("one"), "123", "a");
    await db.begin(digest("two"), "456", "b");
    assert.equal(await call(null), 401);
    assert.equal(
      await call("one", { items, version: 1 }, "https://invalid.example"),
      403,
    );
    assert.equal(
      await call("one", {
        items: [{ ...items[0], start: "2027-02-31" }],
        version: 1,
      }),
      400,
    );
    assert.deepEqual(await call("one", { items, version: 1 }), { version: 2 });
    assert.equal(await call("one", { items: [], version: 1 }), 409);
    assert.equal((await call("two")).items, null);
    assert.deepEqual((await call("one")).items, items);
    await db.end(digest("one"));
    assert.equal(await call("one"), 401);
    await pg.exec(
      "UPDATE subtrack_sessions SET expires_at=now()-interval '1 hour'",
    );
    assert.equal(await call("two"), 401);
  } finally {
    await pg.close();
  }
});
test("OAuth state mismatch stops callback", async () => {
  const res = {
    setHeader() {},
    status(c) {
      return { send: () => c };
    },
  };
  assert.equal(
    await callback(
      {
        method: "GET",
        query: { state: "other", code: "test" },
        headers: { cookie: "__Host-oauth=state.pkce" },
      },
      res,
    ),
    400,
  );
});
