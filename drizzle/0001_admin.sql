CREATE TABLE atlas_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  paused INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE atlas_logins (
  token TEXT PRIMARY KEY,
  code_generation TEXT NOT NULL,
  name TEXT NOT NULL,
  signed_in INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX atlas_logins_time ON atlas_logins(signed_in);
--> statement-breakpoint
CREATE TABLE atlas_visits (
  day TEXT PRIMARY KEY,
  page_views INTEGER NOT NULL
);
