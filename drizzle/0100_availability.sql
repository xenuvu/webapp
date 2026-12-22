CREATE TABLE IF NOT EXISTS atlas_availability (id INTEGER PRIMARY KEY CHECK(id=1), started INTEGER NOT NULL, deadline INTEGER NOT NULL CHECK(deadline>started AND deadline<=started+3600));
