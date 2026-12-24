import { neon } from "@neondatabase/serverless";
export function database(sql = neon(process.env.DATABASE_URL)) {
  return {
    async allowed(key, limit) {
      await sql`DELETE FROM subtrack_limits WHERE expires_at<=now()`;
      const [result] =
        await sql`INSERT INTO subtrack_limits(key_hash,expires_at,n) VALUES (${key},now()+interval '15 minutes',1) ON CONFLICT(key_hash) DO UPDATE SET n=subtrack_limits.n+1 RETURNING n`;
      return result.n <= limit;
    },
    async credential(handle) {
      const [row] =
        await sql`SELECT salt,verifier FROM subtrack_credentials WHERE handle=${handle}`;
      return row;
    },
    async create(handle, salt, verifier) {
      const rows =
        await sql`INSERT INTO subtrack_credentials(handle,salt,verifier) VALUES(${handle},${salt},${verifier}) ON CONFLICT DO NOTHING RETURNING handle`;
      return rows.length === 1;
    },
    async begin(hash, id, login) {
      await sql.transaction([
        sql`DELETE FROM subtrack_sessions WHERE expires_at<=now()`,
        sql`INSERT INTO subtrack_accounts (id,login) VALUES (${id},${login}) ON CONFLICT(id) DO UPDATE SET login=excluded.login`,
        sql`INSERT INTO subtrack_sessions(token_hash,account_id,expires_at) VALUES (${hash},${id},now()+interval '7 days')`,
      ]);
    },
    async end(hash) {
      await sql`DELETE FROM subtrack_sessions WHERE token_hash=${hash}`;
    },
    async read(hash) {
      const [account] =
        await sql`SELECT a.id,a.login,a.version,a.items FROM subtrack_sessions s JOIN subtrack_accounts a ON a.id=s.account_id WHERE s.token_hash=${hash} AND s.expires_at>now()`;
      return account;
    },
    async write(hash, version, items) {
      const [result] =
        await sql`UPDATE subtrack_accounts a SET items=${JSON.stringify(items)}::jsonb,version=a.version+1 WHERE a.version=${version} AND a.id=(SELECT account_id FROM subtrack_sessions WHERE token_hash=${hash} AND expires_at>now()) RETURNING a.version`;
      return result?.version;
    },
  };
}
