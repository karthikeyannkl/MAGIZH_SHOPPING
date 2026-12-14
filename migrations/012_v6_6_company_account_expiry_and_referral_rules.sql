-- ============================================================================
-- MIGRATION 012: MAGIZH SHOPPING V6.6 FINAL BUSINESS RULE CORRECTIONS
-- 1. Reserved Company System Account (MG786369 - MAGIZH SHOPPING)
-- 2. Per-Batch Membership Wallet Credit Tracking & Expiry Ledger
-- 3. Company Referral Income Ledger (Separate from Member Wallets)
-- 4. Company Expired Shopping Cash Ledger (₹) & Expired MG Coin Ledger (Coins)
-- 5. Level 6 & Level 7 Referral Configuration Support (L1-L7)
-- 6. Approved Plan Validity Alignment:
--    Starter = 3 Months (90d), Growth = 6 Months (180d),
--    Premium = 12 Months (365d), Elite = Lifetime (No Expiry)
-- ============================================================================

CREATE TABLE IF NOT EXISTS mg_company_accounts (
  company_member_id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'COMPANY_RESERVED_SYSTEM',
  is_system_account INTEGER NOT NULL DEFAULT 1,
  is_withdrawable_via_member_flow INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO mg_company_accounts (
  company_member_id, company_name, account_type,
  is_system_account, is_withdrawable_via_member_flow, status, notes, created_at, updated_at
) VALUES (
  'MG786369',
  'MAGIZH SHOPPING',
  'COMPANY_RESERVED_SYSTEM',
  1,
  0,
  'ACTIVE',
  'Reserved System Company Account for unallocated/ineligible plan referral routing and expired membership wallet accounting (not an ordinary customer account; never withdrawable via member withdrawal flows).',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
);

-- Per-credit batch/source tracking strictly for Membership-origin Shopping Cash & MG Coins
CREATE TABLE IF NOT EXISTS mg_membership_credit_batches (
  batch_id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  plan_code TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT '',
  enrollment_id TEXT NOT NULL,
  wallet_type TEXT NOT NULL CHECK (wallet_type IN ('SHOPPING_CASH', 'MG_COIN')),
  credit_origin TEXT NOT NULL DEFAULT 'MEMBERSHIP_ACTIVATION',
  original_amount REAL NOT NULL DEFAULT 0.0,
  used_amount REAL NOT NULL DEFAULT 0.0,
  expired_amount REAL NOT NULL DEFAULT 0.0,
  remaining_amount REAL NOT NULL DEFAULT 0.0,
  credited_at TEXT NOT NULL,
  original_expires_at TEXT,
  effective_expires_at TEXT,
  is_lifetime INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FULLY_USED', 'EXPIRED')),
  expired_at TEXT,
  expiry_tx_id TEXT,
  extended_by_plan_id TEXT,
  extended_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mcb_member_wallet_status
  ON mg_membership_credit_batches (member_id, wallet_type, status, effective_expires_at);
CREATE INDEX IF NOT EXISTS idx_mcb_expiry_scan
  ON mg_membership_credit_batches (status, is_lifetime, effective_expires_at);

-- Separate Company Referral Income Ledger (NEVER mixed with customer wallets)
CREATE TABLE IF NOT EXISTS mg_company_referral_ledger (
  entry_id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  company_member_id TEXT NOT NULL DEFAULT 'MG786369',
  source_tx_id TEXT NOT NULL,
  source_event_type TEXT NOT NULL DEFAULT 'PLAN_ACTIVATION',
  downline_member_id TEXT NOT NULL,
  ineligible_sponsor_id TEXT,
  plan_id TEXT NOT NULL,
  plan_code TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT '',
  referral_level INTEGER NOT NULL,
  eligible_base_amount REAL NOT NULL DEFAULT 0.0,
  commission_percent REAL NOT NULL DEFAULT 0.0,
  amount REAL NOT NULL DEFAULT 0.0,
  routing_reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comp_ref_company_date
  ON mg_company_referral_ledger (company_member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comp_ref_plan_member
  ON mg_company_referral_ledger (plan_id, downline_member_id);

-- Separate Company Expired Shopping Cash Accounting Ledger (in Rupees; NEVER classified as referral income)
CREATE TABLE IF NOT EXISTS mg_company_expired_shopping_cash_ledger (
  entry_id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  company_member_id TEXT NOT NULL DEFAULT 'MG786369',
  batch_id INTEGER NOT NULL,
  batch_code TEXT NOT NULL,
  member_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  plan_code TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT '',
  enrollment_id TEXT NOT NULL DEFAULT '',
  original_credit REAL NOT NULL DEFAULT 0.0,
  redeemed_amount REAL NOT NULL DEFAULT 0.0,
  expired_amount REAL NOT NULL DEFAULT 0.0,
  expiry_date TEXT NOT NULL,
  processed_at TEXT NOT NULL,
  member_wallet_tx_id INTEGER,
  notes TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_comp_exp_sc_date
  ON mg_company_expired_shopping_cash_ledger (processed_at DESC, plan_id, member_id);

-- Separate Company Expired MG Coin Accounting Ledger (strictly Coin quantity; NEVER treated as cash/rupees)
CREATE TABLE IF NOT EXISTS mg_company_expired_mg_coin_ledger (
  entry_id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  company_member_id TEXT NOT NULL DEFAULT 'MG786369',
  batch_id INTEGER NOT NULL,
  batch_code TEXT NOT NULL,
  member_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  plan_code TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT '',
  enrollment_id TEXT NOT NULL DEFAULT '',
  original_coins REAL NOT NULL DEFAULT 0.0,
  redeemed_coins REAL NOT NULL DEFAULT 0.0,
  expired_coins REAL NOT NULL DEFAULT 0.0,
  expiry_date TEXT NOT NULL,
  processed_at TEXT NOT NULL,
  member_wallet_tx_id INTEGER,
  notes TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_comp_exp_mc_date
  ON mg_company_expired_mg_coin_ledger (processed_at DESC, plan_id, member_id);
