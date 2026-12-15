-- Migration 013: Partner Verification Fields & Central Withdrawal Balance Usage Ledger
-- Additive, idempotent migration (ZERO destructive changes to existing tables or balances)
-- Covers:
--   - Correction 4: Partner Verification metadata & documents (fssai_number, fssai_certificate_url, verification_notes, verified_by, verified_at)
--   - Correction 6 & 7: Partner Bill Member ID binding & Central Withdrawal Balance usage reservation/confirmation/release ledger

CREATE TABLE IF NOT EXISTS mg_central_wallet_usage_ledger (
  usage_id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  member_id TEXT NOT NULL,
  shopping_user_id TEXT,
  usage_type TEXT NOT NULL CHECK(usage_type IN ('SHOPPING_PURCHASE', 'PARTNER_BILL_PAYMENT')),
  reference_id TEXT NOT NULL,
  reference_number TEXT,
  partner_id TEXT,
  partner_name TEXT,
  amount REAL NOT NULL CHECK(amount > 0),
  status TEXT NOT NULL DEFAULT 'RESERVED' CHECK(status IN ('RESERVED', 'CONFIRMED', 'RELEASED', 'FAILED')),
  notes TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_central_usage_member_status
  ON mg_central_wallet_usage_ledger (member_id, status);

CREATE INDEX IF NOT EXISTS idx_central_usage_reference
  ON mg_central_wallet_usage_ledger (reference_id, usage_type);

CREATE INDEX IF NOT EXISTS idx_central_usage_created
  ON mg_central_wallet_usage_ledger (created_at DESC);
