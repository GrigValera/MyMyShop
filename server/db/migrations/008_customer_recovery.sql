CREATE TABLE customer_recovery_codes (
  actor_id TEXT PRIMARY KEY REFERENCES customer_identities(actor_id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL
);
