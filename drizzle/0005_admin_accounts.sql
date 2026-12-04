ALTER TABLE atlas_logins ADD COLUMN session_id TEXT;
--> statement-breakpoint
ALTER TABLE atlas_logins ADD COLUMN revoked INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE atlas_logins ADD COLUMN device TEXT;
--> statement-breakpoint
ALTER TABLE atlas_logins ADD COLUMN location TEXT;
--> statement-breakpoint
ALTER TABLE atlas_logins ADD COLUMN network TEXT;
--> statement-breakpoint
UPDATE atlas_logins SET session_id=lower(hex(randomblob(16))) WHERE session_id IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX atlas_logins_session_id ON atlas_logins(session_id);
--> statement-breakpoint
CREATE TABLE atlas_admin_users (alias TEXT PRIMARY KEY, email TEXT NOT NULL, created INTEGER NOT NULL, CHECK(alias <> 'admin'));
--> statement-breakpoint
CREATE TABLE atlas_admin_challenge_v2 (alias TEXT PRIMARY KEY, nonce TEXT NOT NULL UNIQUE, digest TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE atlas_admin_sessions_v2 (digest TEXT PRIMARY KEY, session_id TEXT NOT NULL UNIQUE, alias TEXT NOT NULL, signed_in INTEGER NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, ip_address TEXT, device TEXT, location TEXT, network TEXT);
--> statement-breakpoint
CREATE TABLE atlas_admin_throttle (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
