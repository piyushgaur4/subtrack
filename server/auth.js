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
export function trusted(req) {
  return (
    req.headers.origin === process.env.APP_ORIGIN &&
    req.headers["x-subtrack"] === "1"
  );
}
export function handler(fn) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    try {
      const origin = new URL(process.env.APP_ORIGIN);
      if (
        origin.protocol !== "https:" ||
        origin.origin !== process.env.APP_ORIGIN ||
        req.headers.host !== origin.host ||
        !process.env.GITHUB_CLIENT_ID ||
        !process.env.GITHUB_CLIENT_SECRET ||
        !process.env.DATABASE_URL
      )
        return res
          .status(503)
          .json({
            error:
              "Configure the production origin, GitHub OAuth and database.",
          });
      return await fn(req, res, database(), origin.origin);
    } catch {
      return res
        .status(503)
        .json({ error: "Service unavailable. Check server configuration." });
    }
  };
}
