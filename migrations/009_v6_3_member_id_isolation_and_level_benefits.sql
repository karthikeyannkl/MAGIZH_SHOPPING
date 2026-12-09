-- Migration 009: V6.3 Member-ID Order Isolation & Plan-Wise Level Benefit Configuration
-- Safe idempotent indexes (additive columns applied via PRAGMA table_info check in mgSchema.js)

CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
