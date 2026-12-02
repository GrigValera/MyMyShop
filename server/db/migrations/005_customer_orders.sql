CREATE TABLE customer_orders (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES customer_identities(actor_id),
  request_key TEXT NOT NULL,
  request_payload TEXT NOT NULL,
  placed_at TEXT NOT NULL,
  details TEXT NOT NULL,
  UNIQUE (actor_id, request_key)
);
CREATE INDEX customer_orders_by_actor ON customer_orders(actor_id, placed_at);

CREATE TABLE ordered_stock (
  order_id TEXT NOT NULL REFERENCES customer_orders(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, source, product_id)
);
CREATE INDEX ordered_stock_by_product ON ordered_stock(source, product_id);
