-- Migration 008: V6.2 Central Incentive Claims, Immutable Central Ledger & Unified Withdrawal Requests
-- Zero double-claim (UNIQUE source_ref_id), zero double-withdraw, ₹1,000 min withdrawal, Option A / B / C.

CREATE TABLE IF NOT EXISTS mg_incentive_claims (
  claim_id INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_tx_id TEXT UNIQUE NOT NULL,
  member_id TEXT NOT NULL,
  plan_id TEXT DEFAULT NULL,
  level_number INTEGER NOT NULL DEFAULT 0,
  source_type TEXT NOT NULL,
  source_ref_id TEXT UNIQUE NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'CLAIMED',
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_incentive_claims_member ON mg_incentive_claims(member_id, status);
CREATE INDEX IF NOT EXISTS idx_mg_incentive_claims_type ON mg_incentive_claims(member_id, source_type);

CREATE TABLE IF NOT EXISTS mg_central_withdrawal_ledger (
  entry_id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_code TEXT UNIQUE NOT NULL,
  member_id TEXT NOT NULL,
  entry_type TEXT NOT NULL,
  direction TEXT NOT NULL,
  amount REAL NOT NULL,
  balance_after REAL NOT NULL,
  plan_id TEXT DEFAULT NULL,
  level_number INTEGER NOT NULL DEFAULT 0,
  reference_code TEXT DEFAULT NULL,
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_central_wd_ledger_member ON mg_central_withdrawal_ledger(member_id, entry_id DESC);
CREATE INDEX IF NOT EXISTS idx_mg_central_wd_ledger_type ON mg_central_withdrawal_ledger(member_id, entry_type);

CREATE TABLE IF NOT EXISTS mg_central_withdrawal_requests (
  request_id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_code TEXT UNIQUE NOT NULL,
  member_id TEXT NOT NULL,
  choice_type TEXT NOT NULL,
  plan_id TEXT DEFAULT NULL,
  enrollment_id TEXT DEFAULT NULL,
  from_level INTEGER NOT NULL DEFAULT 0,
  to_level INTEGER NOT NULL DEFAULT 0,
  upgrade_allocation_amount REAL NOT NULL DEFAULT 0.0,
  withdrawal_amount REAL NOT NULL DEFAULT 0.0,
  total_debited_amount REAL NOT NULL DEFAULT 0.0,
  bank_account_holder TEXT DEFAULT '',
  bank_name TEXT DEFAULT '',
  bank_account_number TEXT DEFAULT '',
  bank_ifsc TEXT DEFAULT '',
  upi_id TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING',
  payment_utr TEXT DEFAULT NULL,
  admin_id TEXT DEFAULT NULL,
  admin_remarks TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  paid_at TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_central_wd_req_member ON mg_central_withdrawal_requests(member_id, status);
CREATE INDEX IF NOT EXISTS idx_mg_central_wd_req_status ON mg_central_withdrawal_requests(status, request_id DESC);
