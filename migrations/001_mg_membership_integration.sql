-- =========================================================================
-- MAGIZH SHOPPING + MG MEMBERSHIP UNIFIED DATABASE MIGRATION (001)
-- Additive-Only Schema: Zero Modification to Existing Shopping Tables
-- Maps Existing Shopping Users (users.id) 1-to-1 with MG Member Profiles
-- =========================================================================

-- 1. MG MEMBERS PROFILE & SHOPPING USER MAPPING TABLE
CREATE TABLE IF NOT EXISTS mg_members (
  id TEXT PRIMARY KEY,
  shopping_user_id TEXT UNIQUE NOT NULL,
  member_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  sponsor_id TEXT,
  membership_status TEXT NOT NULL DEFAULT 'REGISTERED' CHECK(membership_status IN ('REGISTERED', 'PAYMENT_SUBMITTED', 'ACTIVE', 'REJECTED')),
  membership_activated_at TEXT,
  mg_level INTEGER NOT NULL DEFAULT 1,
  address_line1 TEXT DEFAULT '',
  address_line2 TEXT DEFAULT '',
  city TEXT DEFAULT '',
  state TEXT DEFAULT '',
  pincode TEXT DEFAULT '',
  bank_holder_name TEXT DEFAULT '',
  bank_name TEXT DEFAULT '',
  bank_account_number TEXT DEFAULT '',
  bank_ifsc TEXT DEFAULT '',
  upi_id TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mg_members_shopping_uid ON mg_members(shopping_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mg_members_member_id ON mg_members(member_id);
CREATE INDEX IF NOT EXISTS idx_mg_members_sponsor ON mg_members(sponsor_id);

-- 2. MG MEMBERSHIP ACTIVATION APPLICATIONS (₹1,100 PROOF & SCREENSHOT)
CREATE TABLE IF NOT EXISTS mg_membership_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_code TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL,
  shopping_user_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  sponsor_id TEXT,
  fee_amount REAL NOT NULL DEFAULT 1100.0,
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  payment_utr TEXT NOT NULL,
  payment_screenshot_url TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED')),
  admin_notes TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_apps_status ON mg_membership_applications(status);
CREATE INDEX IF NOT EXISTS idx_mg_apps_member ON mg_membership_applications(member_id);

-- 3. MG MEMBERSHIP LEVELS CONFIGURATION (L1–L7 + FUTURE CONFIGURABLE L8+)
CREATE TABLE IF NOT EXISTS mg_membership_levels (
  level_number INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  upgrade_amount REAL NOT NULL,
  required_qualifying_count INTEGER NOT NULL DEFAULT 5,
  max_slots_per_member INTEGER NOT NULL DEFAULT 5,
  incentive_amount_per_slot REAL NOT NULL,
  total_level_incentive REAL NOT NULL,
  referral_qualification_required INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 4. INDEPENDENT LEVEL SENIORITY QUEUE (WITH STRICT INCREMENTAL SLOT COUNTER)
CREATE TABLE IF NOT EXISTS mg_member_seniority_queue (
  queue_id INTEGER PRIMARY KEY AUTOINCREMENT,
  level_number INTEGER NOT NULL,
  member_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seniority_number INTEGER NOT NULL,
  approval_timestamp TEXT NOT NULL,
  active_slots_earned INTEGER NOT NULL DEFAULT 0,
  current_slot_progress INTEGER NOT NULL DEFAULT 0,
  counted_in_slot_engine INTEGER NOT NULL DEFAULT 0,
  is_active_head INTEGER NOT NULL DEFAULT 0,
  queue_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(queue_status IN ('ACTIVE', 'COMPLETED', 'CLOSED')),
  created_at TEXT NOT NULL,
  UNIQUE(level_number, seniority_number),
  UNIQUE(level_number, member_id)
);

CREATE INDEX IF NOT EXISTS idx_mg_seniority_lookup ON mg_member_seniority_queue(level_number, queue_status, is_active_head);
CREATE INDEX IF NOT EXISTS idx_mg_seniority_member ON mg_member_seniority_queue(member_id);

-- 5. SENIORITY 5-SLOT PROGRESSION LEDGER
CREATE TABLE IF NOT EXISTS mg_seniority_slot_ledger (
  slot_id INTEGER PRIMARY KEY AUTOINCREMENT,
  level_number INTEGER NOT NULL,
  seniority_queue_id INTEGER NOT NULL,
  member_id TEXT NOT NULL,
  slot_number INTEGER NOT NULL,
  required_qualifying_count INTEGER NOT NULL,
  completed_qualifying_count INTEGER NOT NULL,
  slot_opened_at TEXT NOT NULL,
  incentive_amount REAL NOT NULL,
  eligibility_status TEXT NOT NULL DEFAULT 'ELIGIBLE' CHECK(eligibility_status IN ('PROGRESS_INCOMPLETE', 'AWAITING_ELIGIBILITY', 'ELIGIBLE', 'FAILED')),
  admin_review_status TEXT NOT NULL DEFAULT 'APPROVED' CHECK(admin_review_status IN ('PENDING', 'APPROVED', 'FLAGGED', 'REJECTED')),
  payment_status TEXT NOT NULL DEFAULT 'APPROVED_FOR_PAYMENT' CHECK(payment_status IN ('PENDING', 'APPROVED_FOR_PAYMENT', 'CASH_PAID')),
  cash_payment_date TEXT,
  cash_payment_utr TEXT,
  admin_remarks TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(level_number, member_id, slot_number)
);

CREATE INDEX IF NOT EXISTS idx_mg_slot_lookup ON mg_seniority_slot_ledger(member_id, level_number);

-- 6. FOUR-TIER REFERRAL INCENTIVE LEDGER (L1=₹20, L2=₹30, L3=₹50, L4=₹100)
CREATE TABLE IF NOT EXISTS mg_four_tier_referral_ledger (
  transaction_id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_activation_id TEXT NOT NULL,
  new_member_id TEXT NOT NULL,
  beneficiary_member_id TEXT NOT NULL,
  referral_tier INTEGER NOT NULL CHECK(referral_tier BETWEEN 1 AND 4),
  incentive_amount REAL NOT NULL,
  commission_status TEXT NOT NULL DEFAULT 'CREDITED' CHECK(commission_status IN ('PENDING', 'CREDITED', 'PAID')),
  created_at TEXT NOT NULL,
  UNIQUE(source_activation_id, beneficiary_member_id, referral_tier)
);

CREATE INDEX IF NOT EXISTS idx_mg_referral_beneficiary ON mg_four_tier_referral_ledger(beneficiary_member_id);

-- 7. INCENTIVE WITHDRAWAL & LEVEL UPGRADE REQUESTS
CREATE TABLE IF NOT EXISTS mg_incentive_withdrawal_requests (
  request_id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_code TEXT UNIQUE NOT NULL,
  member_id TEXT NOT NULL,
  current_level INTEGER NOT NULL,
  chosen_option TEXT NOT NULL CHECK(chosen_option IN ('OPTION_A_UPGRADE', 'OPTION_B_CLOSE')),
  total_approved_incentive REAL NOT NULL,
  next_level_upgrade_amount REAL NOT NULL DEFAULT 0.0,
  requested_cash_withdrawal REAL NOT NULL,
  bank_account_holder TEXT,
  bank_account_number TEXT,
  bank_ifsc TEXT,
  bank_name TEXT,
  upi_id TEXT,
  admin_review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK(admin_review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  cash_paid_status TEXT NOT NULL DEFAULT 'UNPAID' CHECK(cash_paid_status IN ('UNPAID', 'PAID')),
  payment_reference_utr TEXT,
  payment_timestamp TEXT,
  admin_id TEXT,
  admin_remarks TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_withdrawals_status ON mg_incentive_withdrawal_requests(cash_paid_status);
CREATE INDEX IF NOT EXISTS idx_mg_withdrawals_member ON mg_incentive_withdrawal_requests(member_id);

-- 8. SEPARATE MG 3-WALLET BALANCES (NEVER MERGED WITH SHOPPING ORDER LEDGER)
CREATE TABLE IF NOT EXISTS mg_unified_wallets (
  wallet_id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  member_id TEXT UNIQUE NOT NULL,
  shopping_cash_balance REAL NOT NULL DEFAULT 0.0,
  mg_coin_balance REAL NOT NULL DEFAULT 0.0,
  withdrawal_cash_balance REAL NOT NULL DEFAULT 0.0,
  lifetime_earnings REAL NOT NULL DEFAULT 0.0,
  updated_at TEXT NOT NULL
);

-- 9. SEPARATE MG WALLET TRANSACTION HISTORY (IDEMPOTENT ACTIVATION BONUS GUARD)
CREATE TABLE IF NOT EXISTS mg_unified_wallet_transactions (
  tx_id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id TEXT NOT NULL,
  wallet_type TEXT NOT NULL CHECK(wallet_type IN ('SHOPPING_CASH', 'MG_COIN', 'WITHDRAWAL_CASH')),
  type TEXT NOT NULL CHECK(type IN ('CREDIT', 'DEBIT')),
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  balance_after REAL NOT NULL,
  reference_id TEXT,
  description TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_wallet_tx_member ON mg_unified_wallet_transactions(member_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mg_unique_activation_bonus
  ON mg_unified_wallet_transactions(member_id, wallet_type, category)
  WHERE category = 'MEMBERSHIP_ACTIVATION_BONUS';

-- 10. RETAIL SALES PROFIT & SOLVENCY ACCOUNTING LEDGER
CREATE TABLE IF NOT EXISTS mg_retail_sales_profit_ledger (
  ledger_id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL,
  order_date TEXT NOT NULL,
  product_sales_gross REAL NOT NULL,
  product_cost_cogs REAL NOT NULL,
  gross_profit REAL NOT NULL,
  operating_expenses REAL NOT NULL,
  net_retail_profit REAL NOT NULL,
  sales_incentive_budget_pool REAL NOT NULL,
  created_at TEXT NOT NULL
);

-- 11. ADMIN CONFIGURATION AUDIT TRAIL
CREATE TABLE IF NOT EXISTS mg_admin_configuration_audit (
  audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  previous_value_json TEXT,
  new_value_json TEXT,
  admin_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- 12. ADMIN DUAL BANK PAYMENT CONFIGURATION (PRIMARY ACCOUNT SELECTION + QR)
CREATE TABLE IF NOT EXISTS mg_admin_payment_config (
  id INTEGER PRIMARY KEY DEFAULT 1,
  primary_account TEXT NOT NULL DEFAULT '1',
  bank_name TEXT NOT NULL DEFAULT '',
  account_holder_name TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  ifsc_code TEXT NOT NULL DEFAULT '',
  branch TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  qr_code_url TEXT DEFAULT '',
  bank_name_1 TEXT NOT NULL DEFAULT '',
  account_holder_name_1 TEXT NOT NULL DEFAULT '',
  account_number_1 TEXT NOT NULL DEFAULT '',
  ifsc_code_1 TEXT NOT NULL DEFAULT '',
  branch_1 TEXT NOT NULL DEFAULT '',
  upi_id_1 TEXT NOT NULL DEFAULT '',
  qr_code_url_1 TEXT DEFAULT '',
  bank_name_2 TEXT NOT NULL DEFAULT '',
  account_holder_name_2 TEXT NOT NULL DEFAULT '',
  account_number_2 TEXT NOT NULL DEFAULT '',
  ifsc_code_2 TEXT NOT NULL DEFAULT '',
  branch_2 TEXT NOT NULL DEFAULT '',
  upi_id_2 TEXT NOT NULL DEFAULT '',
  qr_code_url_2 TEXT DEFAULT '',
  updated_at TEXT NOT NULL
);

-- 13. MEMBER BANK ACCOUNTS (UP TO 2 ACCOUNTS WITH PRIMARY SELECTION)
CREATE TABLE IF NOT EXISTS mg_member_bank_accounts (
  bank_id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  account_slot INTEGER NOT NULL DEFAULT 1 CHECK(account_slot IN (1, 2)),
  account_holder_name TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  ifsc_code TEXT NOT NULL DEFAULT '',
  upi_id TEXT DEFAULT '',
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(member_id, account_slot)
);

CREATE INDEX IF NOT EXISTS idx_mg_member_banks_member ON mg_member_bank_accounts(member_id);

-- 14. MEMBER BANK DETAILS IMMUTABLE AUDIT HISTORY
CREATE TABLE IF NOT EXISTS mg_member_bank_audit_history (
  audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id TEXT NOT NULL,
  account_slot INTEGER NOT NULL DEFAULT 1,
  action_type TEXT NOT NULL CHECK(action_type IN ('CREATED', 'UPDATED', 'PRIMARY_CHANGED')),
  previous_details_json TEXT,
  new_details_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_member_bank_audit_member ON mg_member_bank_audit_history(member_id);
