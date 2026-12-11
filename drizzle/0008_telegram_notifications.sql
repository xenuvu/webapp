CREATE TABLE IF NOT EXISTS class_telegram_messages (
  chat_id TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  session_token TEXT NOT NULL,
  sealed_code TEXT NOT NULL,
  expires INTEGER NOT NULL,
  PRIMARY KEY (chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS class_telegram_messages_expires_idx ON class_telegram_messages(expires);
CREATE TABLE IF NOT EXISTS telegram_github_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  sha TEXT NOT NULL,
  lease_until INTEGER NOT NULL DEFAULT 0
);
