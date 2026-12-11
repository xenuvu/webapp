ALTER TABLE class_telegram_messages ADD COLUMN topic_id INTEGER NOT NULL DEFAULT 0;

CREATE TABLE class_telegram_pins (
  chat_id TEXT NOT NULL,
  topic_id INTEGER NOT NULL,
  pinned_message_id INTEGER,
  pending_unpin_id INTEGER,
  lease_until INTEGER NOT NULL DEFAULT 0,
  last_error INTEGER,
  PRIMARY KEY (chat_id,topic_id)
);
