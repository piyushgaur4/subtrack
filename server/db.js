import { neon } from "@neondatabase/serverless";
export function database(sql = neon(process.env.DATABASE_URL)) {
  return {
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
