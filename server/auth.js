import { blobDatabase } from "./blob.js";
import { randomBytes, createHash } from "node:crypto";
import { database } from "./db.js";
export const random = () => randomBytes(32).toString("base64url");
export const digest = (value) =>
  createHash("sha256").update(value).digest("base64url");
export const cookie = (name, value, seconds) =>
  "__Host-" +
  name +
  "=" +
  value +
  "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" +
  seconds;
export function readCookie(req, name) {
  const prefix = "__Host-" + name + "=";
  return (req.headers.cookie || "")
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(prefix))
    ?.slice(prefix.length);
}
export const session = (req) => digest(readCookie(req, "subtrack") || "");
const originURL = () =>
  process.env.APP_ORIGIN ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL
    : "");
export function trusted(req) {
  return (
    req.headers.origin === originURL() && req.headers["x-subtrack"] === "1"
  );
}
export function handler(fn) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    try {
      const origin = new URL(originURL());
      if (
        origin.protocol !== "https:" ||
        origin.origin !== originURL() ||
        req.headers.host !== origin.host ||
        (!process.env.DATABASE_URL &&
          !process.env.BLOB_READ_WRITE_TOKEN &&
          !process.env.BLOB_STORE_ID)
      )
        return res.status(503).json({
          error: "Configure the production origin and database.",
        });
      return await fn(
        req,
        res,
        process.env.DATABASE_URL ? database() : blobDatabase(),
        origin.origin,
      );
    } catch {
      return res
        .status(503)
        .json({ error: "Service unavailable. Check server configuration." });
    }
  };
}
