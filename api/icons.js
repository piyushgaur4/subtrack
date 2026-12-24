import { handler, session, trusted } from "../server/auth.js";
import { neon } from "@neondatabase/serverless";
export default handler(async (req, res, db) => {
  if (req.method !== "POST" || !trusted(req)) return res.status(403).end();
  const account = await db.read(session(req));
  if (!account) return res.status(401).end();
  const names = req.body?.names;
  if (!Array.isArray(names) || names.length > 50) return res.status(400).end();
  if (!process.env.DATABASE_URL) return res.json({});
  const sql = neon(process.env.DATABASE_URL);
  const available = (account.items || [])
    .filter((s) => s.lookup === true && !s.icon && names.includes(s.name))
    .map((s) => s.name);
  if (!available.length) return res.json({});
  if (process.env.OPENAI_API_KEY && process.env.CRON_SECRET)
    await sql`INSERT INTO subtrack_icons(account_id,name) SELECT ${account.id},unnest(${available}::text[]) ON CONFLICT DO NOTHING`;
  const rows =
    await sql`SELECT name,image FROM subtrack_icons WHERE account_id=${account.id} AND name=ANY(${available}::text[]) AND image IS NOT NULL`;
  res.json(Object.fromEntries(rows.map((r) => [r.name, r.image])));
});
