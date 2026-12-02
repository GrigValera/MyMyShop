CREATE TABLE customer_addresses (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES customer_identities(actor_id) ON DELETE CASCADE,
  city TEXT NOT NULL,
  street TEXT NOT NULL
);
CREATE INDEX customer_addresses_actor ON customer_addresses(actor_id);

CREATE TABLE customer_reviews (
  actor_id TEXT NOT NULL REFERENCES customer_identities(actor_id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (actor_id, product_id)
);
