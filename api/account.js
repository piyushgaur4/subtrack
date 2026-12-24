import { handler, session, trusted, readCookie } from "../server/auth.js";
import { validItems } from "../validate.js";
export async function account(req, res, db) {
  if (!readCookie(req, "subtrack")) return res.status(401).end();
  const hash = session(req);
  if (req.method === "GET") {
    const user = await db.read(hash);
    if (!user) return res.status(401).end();
    return res.json({
      email: "@" + user.login,
      version: user.version,
      items: user.items,
    });
  }
  if (req.method !== "PUT") return res.status(405).end();
  if (!trusted(req) || req.headers["content-type"] !== "application/json")
    return res.status(403).end();
  const { version, items } = req.body || {};
  if (!Number.isSafeInteger(version) || version < 1 || !validItems(items))
    return res.status(400).end();
  const updated = await db.write(hash, version, items);
  if (updated) return res.json({ version: updated });
  return res.status((await db.read(hash)) ? 409 : 401).end();
}
export default handler(account);
