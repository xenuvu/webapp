CREATE TABLE atlas_telegram_maintenance (
  id INTEGER PRIMARY KEY CHECK(id=1),
  pause_until INTEGER NOT NULL DEFAULT 0
);
INSERT INTO atlas_telegram_maintenance (id) VALUES (1);

CREATE TABLE atlas_admin_telegram (
  alias TEXT PRIMARY KEY,
  telegram_id INTEGER UNIQUE,
  username TEXT,
  link_digest TEXT UNIQUE,
  link_expires INTEGER NOT NULL DEFAULT 0,
  can_maintain INTEGER NOT NULL DEFAULT 0,
  can_message INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE telegram_command_poll (
  id INTEGER PRIMARY KEY CHECK(id=1),
  cursor INTEGER NOT NULL DEFAULT 0,
  received_at INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  checked_at INTEGER NOT NULL DEFAULT 0,
  last_status INTEGER
);
INSERT INTO telegram_command_poll (id) VALUES (1);
