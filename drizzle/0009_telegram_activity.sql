ALTER TABLE class_telegram_messages ADD COLUMN disabled_by TEXT;

CREATE TABLE IF NOT EXISTS telegram_github_streams (
  stream TEXT PRIMARY KEY,
  cursor TEXT NOT NULL,
  lease_until INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO telegram_github_streams (stream,cursor)
SELECT 'main',sha FROM telegram_github_state WHERE id=1;

CREATE TABLE IF NOT EXISTS telegram_github_sent (
  event_key TEXT PRIMARY KEY,
  sent_at INTEGER NOT NULL
);
