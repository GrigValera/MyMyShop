ALTER TABLE actors RENAME TO actors_legacy;
CREATE TABLE actors (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('customer', 'demo', 'test')),
  created_at TEXT NOT NULL
);
INSERT INTO actors SELECT * FROM actors_legacy;

CREATE TABLE actor_profiles_new (
  actor_id TEXT PRIMARY KEY REFERENCES actors(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  updated_at TEXT NOT NULL
);
INSERT INTO actor_profiles_new SELECT * FROM actor_profiles;
DROP TABLE actor_profiles;
ALTER TABLE actor_profiles_new RENAME TO actor_profiles;

CREATE TABLE sessions_new (
  token_hash TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES actors(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
INSERT INTO sessions_new SELECT * FROM sessions;
DROP TABLE sessions;
ALTER TABLE sessions_new RENAME TO sessions;
CREATE INDEX sessions_actor_id_idx ON sessions(actor_id);
CREATE INDEX sessions_expires_at_idx ON sessions(expires_at);

CREATE TABLE demo_identities_new (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  actor_id TEXT NOT NULL UNIQUE REFERENCES actors(id) ON DELETE CASCADE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
INSERT INTO demo_identities_new SELECT * FROM demo_identities;
DROP TABLE demo_identities;
ALTER TABLE demo_identities_new RENAME TO demo_identities;
DROP TABLE actors_legacy;

CREATE TABLE customer_identities (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  actor_id TEXT NOT NULL UNIQUE REFERENCES actors(id) ON DELETE CASCADE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
