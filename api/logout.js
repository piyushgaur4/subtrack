import { handler, cookie, trusted, session } from "../server/auth.js";
export default handler(async (req, res, db) => {
  if (req.method !== "POST" || !trusted(req)) return res.status(403).end();
  await db.end(session(req));
  res.setHeader("Set-Cookie", cookie("subtrack", "", 0));
  res.status(204).end();
});
