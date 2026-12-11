ALTER TABLE telegram_status_messages ADD COLUMN commit_key TEXT;
ALTER TABLE telegram_status_messages ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
