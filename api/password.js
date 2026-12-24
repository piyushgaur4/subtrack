import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookie, digest, random, trusted, handler } from "../server/auth.js";
const derive = (password, salt) =>
  promisify(scrypt)(password, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  });
export async function password(req, res, db) {
  if (
    req.method !== "POST" ||
    !trusted(req) ||
    req.headers["content-type"] !== "application/json"
  )
    return res.status(403).end();
  const { handle, pass, action } = req.body || {};
  if (
    typeof handle !== "string" ||
    !/^[a-z0-9_-]{3,32}$/.test(handle) ||
    typeof pass !== "string" ||
    pass.length < 12 ||
    pass.length > 128 ||
    !["signup", "signin"].includes(action)
  )
    return res.status(400).end();
  const ip = (
    req.headers["x-vercel-forwarded-for"] ||
    req.headers["x-forwarded-for"] ||
    "local"
  )
    .split(",")[0]
    .trim();
  if (
    !(await db.allowed(digest("ip:" + ip), 25)) ||
    !(await db.allowed(digest("user:" + handle), 10))
  )
    return res.status(429).end();
  const record = action === "signin" ? await db.credential(handle) : null;
  const salt = record?.salt || random();
  const key = await derive(pass, salt);
  if (action === "signup") {
    if (!(await db.create(handle, salt, key.toString("hex"))))
      return res.status(409).end();
  } else if (
    !record ||
    !timingSafeEqual(key, Buffer.from(record.verifier, "hex"))
  )
    return res.status(401).end();
  const secret = random();
  await db.begin(digest(secret), "local:" + handle, handle);
  res.setHeader("Set-Cookie", cookie("subtrack", secret, 604800));
  return res.status(204).end();
}
export default handler(password);
