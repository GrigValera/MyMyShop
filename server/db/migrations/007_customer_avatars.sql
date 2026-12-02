CREATE TABLE customer_avatars (
  actor_id TEXT PRIMARY KEY REFERENCES customer_identities(actor_id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  content BLOB NOT NULL,
  version TEXT NOT NULL
);
