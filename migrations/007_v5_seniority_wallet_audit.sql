-- =============================================================================
-- MIGRATION 007: V5 IMMUTABLE SENIORITY PAYOUT LEDGER & TRACEABILITY
-- Strictly additive & idempotent. Preserves all existing member & wallet data.
-- =============================================================================

CREATE TABLE IF NOT EXISTS mg_seniority_payout_ledger (
  payout_id INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT NOT NULL UNIQUE,
  plan_id TEXT NOT NULL,
  level_number INTEGER NOT NULL,
  slot_number INTEGER NOT NULL,
  trigger_queue_id INTEGER,
  trigger_member_id TEXT,
  trigger_event_type TEXT NOT NULL DEFAULT 'PLAN_ACTIVATION',
  recipient_queue_id INTEGER NOT NULL,
  recipient_enrollment_id TEXT NOT NULL,
  recipient_member_id TEXT NOT NULL,
  recipient_seniority_number INTEGER NOT NULL,
  incentive_amount REAL NOT NULL,
  wallet_type TEXT NOT NULL DEFAULT 'WITHDRAWAL_CASH',
  wallet_tx_id INTEGER,
  balance_after REAL NOT NULL DEFAULT 0.0,
  status TEXT NOT NULL DEFAULT 'CREDITED',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sen_payout_plan_lvl ON mg_seniority_payout_ledger(plan_id, level_number);
CREATE INDEX IF NOT EXISTS idx_sen_payout_recipient ON mg_seniority_payout_ledger(recipient_member_id);
CREATE INDEX IF NOT EXISTS idx_sen_payout_trigger ON mg_seniority_payout_ledger(trigger_member_id);
