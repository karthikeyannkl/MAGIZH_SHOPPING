-- =========================================================================
-- MAGIZH SHOPPING UNIFIED APP – MIGRATION 002
-- Configurable Upline Commissions (Product Purchase MG Coin + Level Upgrade Shopping Cash)
-- Atomic Checkout Wallet Debit & Reversal Idempotency Ledger
-- Additive-Only: Zero Modification to Existing Records or Balances
-- =========================================================================

-- 1. CONFIGURABLE COMMISSION RULES (NO HARDCODED PERCENTAGES IN BUSINESS LOGIC)
CREATE TABLE IF NOT EXISTS mg_commission_config (
  config_type TEXT PRIMARY KEY CHECK(config_type IN ('PRODUCT_PURCHASE_MG_COIN', 'LEVEL_UPGRADE_SHOPPING_CASH')),
  title TEXT NOT NULL,
  destination_wallet TEXT NOT NULL CHECK(destination_wallet IN ('MG_COIN', 'SHOPPING_CASH')),
  l1_percent REAL NOT NULL DEFAULT 2.0,
  l2_percent REAL NOT NULL DEFAULT 3.0,
  l3_percent REAL NOT NULL DEFAULT 5.0,
  l4_percent REAL NOT NULL DEFAULT 10.0,
  l1_enabled INTEGER NOT NULL DEFAULT 1,
  l2_enabled INTEGER NOT NULL DEFAULT 1,
  l3_enabled INTEGER NOT NULL DEFAULT 1,
  l4_enabled INTEGER NOT NULL DEFAULT 1,
  calculation_base_policy TEXT NOT NULL,
  calculation_base_description TEXT NOT NULL,
  policy_approved INTEGER NOT NULL DEFAULT 1,
  policy_approved_by TEXT,
  policy_approved_at TEXT,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 2. IMMUTABLE COMMISSION CONFIGURATION AUDIT LOG
CREATE TABLE IF NOT EXISTS mg_commission_config_audit (
  audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  config_type TEXT NOT NULL,
  previous_config_json TEXT,
  new_config_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_comm_cfg_audit_type ON mg_commission_config_audit(config_type);

-- 3. IMMUTABLE UPLINE COMMISSION LEDGER (PRODUCT PURCHASE MG COIN + LEVEL UPGRADE SHOPPING CASH)
CREATE TABLE IF NOT EXISTS mg_upline_commission_ledger (
  commission_id INTEGER PRIMARY KEY AUTOINCREMENT,
  commission_type TEXT NOT NULL CHECK(commission_type IN ('PRODUCT_PURCHASE_MG_COIN', 'LEVEL_UPGRADE_SHOPPING_CASH')),
  source_id TEXT NOT NULL,
  buyer_member_id TEXT NOT NULL,
  beneficiary_member_id TEXT NOT NULL,
  upline_level INTEGER NOT NULL CHECK(upline_level BETWEEN 1 AND 4),
  commission_percent REAL NOT NULL,
  calculation_base_policy TEXT NOT NULL,
  calculation_base_amount REAL NOT NULL,
  credited_amount REAL NOT NULL,
  destination_wallet TEXT NOT NULL CHECK(destination_wallet IN ('MG_COIN', 'SHOPPING_CASH')),
  status TEXT NOT NULL DEFAULT 'CREDITED' CHECK(status IN ('CREDITED', 'REVERSED')),
  reversed_at TEXT,
  reversal_reason TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(commission_type, source_id, beneficiary_member_id, upline_level)
);

CREATE INDEX IF NOT EXISTS idx_mg_upline_comm_source ON mg_upline_commission_ledger(commission_type, source_id);
CREATE INDEX IF NOT EXISTS idx_mg_upline_comm_beneficiary ON mg_upline_commission_ledger(beneficiary_member_id);

-- 4. ATOMIC SHOPPING CHECKOUT WALLET DEBIT & REVERSAL IDEMPOTENCY TABLE
CREATE TABLE IF NOT EXISTS mg_checkout_wallet_debits (
  debit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT UNIQUE NOT NULL,
  order_number TEXT NOT NULL,
  shopping_user_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  wallet_type TEXT NOT NULL CHECK(wallet_type IN ('SHOPPING_CASH', 'MG_COIN')),
  debited_amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'DEBITED' CHECK(status IN ('DEBITED', 'REVERSED')),
  reversed_at TEXT,
  reversal_reason TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_checkout_debit_member ON mg_checkout_wallet_debits(member_id);
