CREATE TABLE IF NOT EXISTS subtrack_accounts(
 id text PRIMARY KEY,
 login text NOT NULL,
 items jsonb DEFAULT NULL CHECK (items IS NULL OR jsonb_typeof(items)='array'),
 version integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subtrack_sessions(
 token_hash text PRIMARY KEY,
 account_id text NOT NULL REFERENCES subtrack_accounts(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS subtrack_session_expiry ON subtrack_sessions(expires_at);
REVOKE ALL ON subtrack_accounts,subtrack_sessions FROM PUBLIC;
CREATE TABLE IF NOT EXISTS subtrack_icons(
 account_id text NOT NULL REFERENCES subtrack_accounts(id) ON DELETE CASCADE,
 name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
 image text,
 attempts smallint NOT NULL DEFAULT 0,
 PRIMARY KEY(account_id,name)
);
REVOKE ALL ON subtrack_icons FROM PUBLIC;
CREATE TABLE IF NOT EXISTS subtrack_credentials(
 handle text PRIMARY KEY,
 salt text NOT NULL,
 verifier text NOT NULL
);
CREATE TABLE IF NOT EXISTS subtrack_limits(
 key_hash text PRIMARY KEY,
 expires_at timestamptz NOT NULL,
 n integer NOT NULL
);
REVOKE ALL ON subtrack_credentials,subtrack_limits FROM PUBLIC;
