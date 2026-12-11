CREATE TABLE telegram_status_deletions (
  chat_id TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  last_error INTEGER,
  PRIMARY KEY (chat_id,message_id)
);
