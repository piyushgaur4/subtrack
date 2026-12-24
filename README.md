# SubTrack

Track subscriptions and mobile recharges in INR across multiple account labels. View monthly totals, the next 30 days of payments and a 12-month forecast. Export a calendar file with optional reminders and hidden merchant names. Calendar exports are snapshots.

The React frontend includes custom billing intervals, a 28-day preset, image uploads, a searchable brand catalog and optional Three.js motion. Vercel Functions handle authentication and per-user storage in private Vercel Blob storage or Neon PostgreSQL. No email inbox or calendar permissions are needed.

## Development

Use Node.js 22 or 24. Run `npm ci`, `npm test` and `npm run build`. Tests use an embedded PostgreSQL instance with synthetic records. The Vite development server alone does not run the API. Use `vercel dev` for functions with a dedicated development project and an HTTPS origin. Keep development and production databases separate.

## Deployment

1. Import the GitHub repository as a Vite project on Vercel. Set the production domain as APP_ORIGIN with HTTPS and no trailing slash.
2. Connect a private Vercel Blob store to production to supply BLOB_READ_WRITE_TOKEN. Alternatively, attach a Neon database and apply schema.sql with the SQL editor or psql. Set DATABASE_URL on the server with TLS enabled.
3. Username and password login works by default. For optional GitHub login, register an OAuth App at https://github.com/settings/developers with the production origin as homepage and the same origin followed by /api/callback as callback URL. Save GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Vercel environment settings and set VITE_GITHUB_LOGIN=true.
4. Redeploy. Test with two accounts. Create a record in one account, sign out and check it is absent from the other.

The browser receives a Secure, HttpOnly, SameSite cookie. The server stores only a hash of each session token, expires it after seven days and revokes it on logout. Password login uses salted scrypt and per-IP and per-handle attempt limits. There is no password recovery. OAuth uses state and PKCE. GitHub access tokens are discarded after profile lookup. Writes use version checks to reject stale updates. The account limit is 500 entries or 2 MB. Browser imports require explicit confirmation on the same origin.

## Optional nightly icons

Automatic lookup requires the PostgreSQL option. The built-in icon catalog and manual uploads work independently. To enable paid AI lookup, configure OPENAI_API_KEY and a random CRON_SECRET on the server and set VITE_ICON_LOOKUP=true at build time. Opted-in missing brand names go to OpenAI and candidate domains go to Google's favicon service. The scheduled function runs at 18:00 UTC, processes up to five names per run and skips uncertain matches. Provider fees and hosting plan limits may apply.

## License

MIT for the project code. Third-party libraries, Inter fonts and Simple Icons retain their respective licenses. Brand names and trademarks belong to their owners.

## Storage

Set only one storage provider. DATABASE_URL takes precedence. Switching providers does not move accounts or subscription records. Keep object storage private. Production credentials belong only in Vercel settings. Never share a production store with untrusted preview branches.
