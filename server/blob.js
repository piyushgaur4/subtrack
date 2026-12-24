import { get, put, del, BlobPreconditionFailedError } from "@vercel/blob";
import { createHash } from "node:crypto";
const path = (namespace, key) =>
  namespace + "/" + createHash("sha256").update(key).digest("hex") + ".json";
export function blobDatabase(io = { get, put, del }) {
  async function read(name) {
    const object = await io.get(name, { access: "private", useCache: false });
    if (!object) return null;
    const data = await new Response(object.stream).json();
    return { ...data, etag: object.blob.etag };
  }
  async function write(name, value, etag) {
    try {
      await io.put(name, JSON.stringify(value), {
        access: "private",
        addRandomSuffix: false,
        contentType: "application/json",
        allowOverwrite: !!etag,
        ...(etag ? { ifMatch: etag } : {}),
      });
      return true;
    } catch (e) {
      if (
        e instanceof BlobPreconditionFailedError ||
        (!etag && /already exists/i.test(e.message))
      )
        return false;
      throw e;
    }
  }
  async function who(hash) {
    const session = await read(path("sessions", hash));
    if (!session || session.until <= Date.now()) return null;
    return session;
  }
  return {
    async begin(hash, id, login) {
      if (
        !(await write(path("sessions", hash), {
          id,
          login,
          until: Date.now() + 604800000,
        }))
      )
        throw Error("Session already exists");
    },
    async end(hash) {
      await io.del(path("sessions", hash));
    },
    async allowed(key, limit) {
      const name = path("limits", key),
        current = await read(name);
      const fresh = !current || current.until <= Date.now();
      const n = fresh ? 1 : current.n + 1;
      if (n > limit) return false;
      return write(
        name,
        { n, until: fresh ? Date.now() + 900000 : current.until },
        current?.etag,
      );
    },
    async credential(handle) {
      return read(path("credentials", handle));
    },
    async create(handle, salt, verifier) {
      return write(path("credentials", handle), { salt, verifier });
    },
    async read(hash) {
      const user = await who(hash);
      if (!user) return null;
      const row = await read(path("accounts", user.id));
      return {
        id: user.id,
        login: user.login,
        items: row?.items ?? null,
        version: row?.version ?? 1,
      };
    },
    async write(hash, version, items) {
      const user = await who(hash);
      if (!user) return null;
      const name = path("accounts", user.id),
        row = await read(name);
      if ((row?.version ?? 1) !== version) return null;
      return (await write(name, { items, version: version + 1 }, row?.etag))
        ? version + 1
        : null;
    },
  };
}
