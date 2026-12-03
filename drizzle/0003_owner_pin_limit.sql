CREATE TABLE atlas_owner_limit (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  attempts INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
