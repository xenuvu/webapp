CREATE TABLE atlas_admin_challenge (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  nonce TEXT NOT NULL,
  digest TEXT NOT NULL,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE atlas_admin_sessions (
  digest TEXT PRIMARY KEY,
  expires INTEGER NOT NULL
);
