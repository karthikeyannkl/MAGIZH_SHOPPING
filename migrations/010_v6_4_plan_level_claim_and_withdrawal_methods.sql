-- ===========================================================================
-- MIGRATION 010: V6.4 Plan-Wise Level Claim & 2-Method Central Withdrawal
-- Purely additive schema — preserves all existing member, plan, wallet,
-- referral, slot, upgrade, and withdrawal records.
-- ===========================================================================

-- 1. Admin-Configurable Central Withdrawal Methods (Single Active Row + Audit)
CREATE TABLE IF NOT EXISTS mg_central_withdrawal_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  shopping_cash_bonus_percent REAL NOT NULL DEFAULT 20.0,
  bank_split_percent REAL NOT NULL DEFAULT 70.0,
  shopping_cash_split_percent REAL NOT NULL DEFAULT 30.0,
  option1_enabled INTEGER NOT NULL DEFAULT 1,
  option2_enabled INTEGER NOT NULL DEFAULT 1,
  min_withdrawal_amount REAL NOT NULL DEFAULT 1000.0,
  auto_approve_enabled INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT DEFAULT 'System',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mg_central_withdrawal_config_audit (
  audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  previous_config_json TEXT,
  new_config_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  reason TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

-- 2. Plan-Specific Level Completion Claim / Upgrade Decision Ledger (1 Decision per Plan Enrollment Level)
CREATE TABLE IF NOT EXISTS mg_plan_level_claim_decisions (
  decision_id INTEGER PRIMARY KEY AUTOINCREMENT,
  decision_tx_id TEXT UNIQUE NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  member_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  enrollment_id TEXT NOT NULL,
  level_number INTEGER NOT NULL,
  completed_slots INTEGER NOT NULL,
  eligible_incentive_amount REAL NOT NULL,
  decision_type TEXT NOT NULL, -- 'UPGRADE_NEXT_LEVEL' | 'CLAIM_TO_CENTRAL'
  next_level_number INTEGER DEFAULT 0,
  upgrade_amount_allocated REAL DEFAULT 0.0,
  remaining_to_central_amount REAL DEFAULT 0.0,
  shopping_cash_credited REAL DEFAULT 0.0,
  mg_coin_credited REAL DEFAULT 0.0,
  central_claim_tx_ids_json TEXT DEFAULT '[]',
  upgrade_tx_code TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_plan_level_decisions_member_plan
  ON mg_plan_level_claim_decisions (member_id, plan_id, level_number);

CREATE INDEX IF NOT EXISTS idx_plan_level_decisions_enrollment
  ON mg_plan_level_claim_decisions (enrollment_id, level_number);
