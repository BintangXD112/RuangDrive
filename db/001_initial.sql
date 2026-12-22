CREATE SCHEMA IF NOT EXISTS ruang_drive;

CREATE TABLE IF NOT EXISTS ruang_drive.users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ruang_drive.sessions (
  id text PRIMARY KEY,
  owner text NOT NULL REFERENCES ruang_drive.users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS ruang_drive.challenges (
  identity text PRIMARY KEY,
  nonce text NOT NULL,
  email text NOT NULL,
  proof text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS ruang_drive.rate_limits (
  bucket text PRIMARY KEY,
  count integer NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS ruang_drive.google_accounts (
  owner text NOT NULL REFERENCES ruang_drive.users (id) ON DELETE CASCADE,
  id text NOT NULL,
  details jsonb NOT NULL,
  PRIMARY KEY (owner, id)
);

CREATE TABLE IF NOT EXISTS ruang_drive.oauth_states (
  id text PRIMARY KEY,
  session_id text NOT NULL REFERENCES ruang_drive.sessions (id) ON DELETE CASCADE,
  details jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS ruang_drive.uploads (
  owner text NOT NULL,
  account_id text NOT NULL,
  id text NOT NULL,
  details jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (owner, id),
  FOREIGN KEY (owner, account_id) REFERENCES ruang_drive.google_accounts (owner, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS sessions_expires ON ruang_drive.sessions (expires_at);
CREATE INDEX IF NOT EXISTS challenges_expires ON ruang_drive.challenges (expires_at);
CREATE INDEX IF NOT EXISTS rate_limits_expires ON ruang_drive.rate_limits (expires_at);
CREATE INDEX IF NOT EXISTS oauth_states_session ON ruang_drive.oauth_states (session_id);
CREATE INDEX IF NOT EXISTS oauth_states_expires ON ruang_drive.oauth_states (expires_at);
CREATE INDEX IF NOT EXISTS uploads_account ON ruang_drive.uploads (owner, account_id);
CREATE INDEX IF NOT EXISTS uploads_expires ON ruang_drive.uploads (expires_at);
