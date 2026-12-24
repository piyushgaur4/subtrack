import { test } from "node:test";
import assert from "node:assert/strict";
import { blobDatabase } from "./blob.js";
test("Private object storage separates sessions, credentials and subscriptions", async () => {
  const map = new Map();
  let i = 0;
  const db = blobDatabase({
    async get(name, opts) {
      assert.equal(opts.access, "private");
      assert.equal(opts.useCache, false);
      const row = map.get(name);
      return row
        ? { stream: new Response(row.body).body, blob: { etag: row.etag } }
        : null;
    },
    async put(name, body, opts) {
      assert.equal(opts.access, "private");
      if (map.has(name)) {
        if (!opts.allowOverwrite) throw Error("Already exists");
        assert.equal(opts.ifMatch, map.get(name).etag);
      }
      map.set(name, { body, etag: String(++i) });
    },
    async del(name) {
      map.delete(name);
    },
  });
  assert.equal(await db.create("handle", "salt", "test"), true);
  assert.equal(await db.create("handle", "salt", "changed"), false);
  assert.equal((await db.credential("handle")).verifier, "test");
  assert.equal(await db.allowed("key", 1), true);
  assert.equal(await db.allowed("key", 1), false);
  assert.equal(await db.read("A"), null);
  await db.begin("A", "1", "first");
  await db.begin("B", "2", "second");
  assert.equal(await db.write("A", 1, [1]), 2);
  assert.equal(await db.write("A", 1, [2]), null);
  assert.equal((await db.read("B")).items, null);
  assert.equal(await db.write("A", 2, []), 3);
  await db.end("A");
  assert.equal(await db.read("A"), null);
});
