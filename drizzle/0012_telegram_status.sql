CREATE TABLE telegram_status_messages (
  chat_id TEXT NOT NULL,
  topic_id INTEGER NOT NULL,
  message_id INTEGER,
  digest TEXT,
  checked_at INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  last_error INTEGER,
  PRIMARY KEY (chat_id,topic_id)
);
