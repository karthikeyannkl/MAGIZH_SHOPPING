-- =========================================================================
-- MAGIZH SHOPPING – MG MULTI-PLAN MEMBERSHIP SYSTEM
-- MIGRATION 004: NORMALIZED MULTI-PLAN SCHEMA (STRICTLY ADDITIVE)
-- Preserves 100% of existing ₹1,100 tables, Member IDs, Wallets & Ledgers.
-- =========================================================================

-- 1. MASTER MEMBERSHIP PLANS (ADMIN CONFIGURABLE, UNLIMITED PLANS)
CREATE TABLE IF NOT EXISTS mg_membership_plans (
  plan_id TEXT PRIMARY KEY,
  plan_code TEXT UNIQUE NOT NULL,
  plan_name TEXT NOT NULL,
  joining_amount REAL NOT NULL CHECK(joining_amount > 0),
  duration_type TEXT NOT NULL DEFAULT 'LIFETIME'
    CHECK(duration_type IN ('3_MONTHS', '6_MONTHS', '1_YEAR', '2_YEARS', 'LIFETIME', 'CUSTOM')),
  duration_days INTEGER, -- NULL for LIFETIME; positive integer for time-based plans
  grace_period_days INTEGER NOT NULL DEFAULT 15,
  description TEXT DEFAULT '',
  benefits_json TEXT DEFAULT '[]',
  activation_shopping_cash REAL NOT NULL DEFAULT 0.0,
  activation_mg_coins REAL NOT NULL DEFAULT 0.0,
  referral_payout_enabled INTEGER NOT NULL DEFAULT 0,
  referral_tier1_amount REAL NOT NULL DEFAULT 20.0,
  referral_tier2_amount REAL NOT NULL DEFAULT 30.0,
  referral_tier3_amount REAL NOT NULL DEFAULT 50.0,
  referral_tier4_amount REAL NOT NULL DEFAULT 100.0,
  is_original_plan INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
  current_version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL DEFAULT 'System',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_mg_plans_code ON mg_membership_plans(plan_code);
CREATE INDEX IF NOT EXISTS idx_mg_plans_status ON mg_membership_plans(status);

-- 2. IMMUTABLE PLAN CONFIGURATION VERSIONS (PRESERVES HISTORICAL SNAPSHOTS)
CREATE TABLE IF NOT EXISTS mg_membership_plan_versions (
  version_id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL,
  version_number INTEGER NOT NULL,
  config_snapshot_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  change_reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(plan_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_mg_plan_versions_plan ON mg_membership_plan_versions(plan_id);

-- 3. MEMBER PLAN ENROLLMENTS (1 MEMBER -> N PLANS, EACH WITH OWN APPROVAL & EXPIRY)
CREATE TABLE IF NOT EXISTS mg_member_plan_enrollments (
  enrollment_id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL,
  shopping_user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  plan_code TEXT NOT NULL,
  plan_version_id INTEGER NOT NULL DEFAULT 1,
  config_snapshot_json TEXT NOT NULL DEFAULT '{}',
  joining_amount REAL NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  payment_utr TEXT DEFAULT '',
  payment_screenshot_url TEXT DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK(payment_status IN ('PENDING', 'SUBMITTED', 'APPROVED', 'REJECTED')),
  approval_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK(approval_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  enrollment_status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
    CHECK(enrollment_status IN ('PENDING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE', 'GRACE_PERIOD', 'EXPIRED', 'REJECTED')),
  current_level INTEGER NOT NULL DEFAULT 1,
  activation_date TEXT,
  expiry_date TEXT, -- NULL for LIFETIME plans
  grace_until TEXT, -- expiry_date + grace_period_days (15 days) for time-based plans
  renewal_count INTEGER NOT NULL DEFAULT 0,
  sponsor_id TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  admin_notes TEXT DEFAULT '',
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_enr_member ON mg_member_plan_enrollments(member_id);
CREATE INDEX IF NOT EXISTS idx_mg_enr_plan ON mg_member_plan_enrollments(plan_id);
CREATE INDEX IF NOT EXISTS idx_mg_enr_status ON mg_member_plan_enrollments(enrollment_status);
-- Prevent duplicate active or pending enrollment of the same member in the same plan
CREATE UNIQUE INDEX IF NOT EXISTS idx_mg_enr_unique_active_plan
  ON mg_member_plan_enrollments(member_id, plan_id)
  WHERE enrollment_status IN ('PENDING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE', 'GRACE_PERIOD');

-- 4. PLAN-SPECIFIC LEVEL CONFIGURATIONS (INDEPENDENT L1-L7 & FUTURE L8+ PER PLAN)
CREATE TABLE IF NOT EXISTS mg_plan_level_configurations (
  config_id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL,
  level_number INTEGER NOT NULL,
  name TEXT NOT NULL,
  upgrade_amount REAL NOT NULL,
  required_qualifying_count INTEGER NOT NULL DEFAULT 5,
  max_slots_per_member INTEGER NOT NULL DEFAULT 5,
  incentive_amount_per_slot REAL NOT NULL,
  total_level_incentive REAL NOT NULL,
  referral_qualification_required INTEGER NOT NULL DEFAULT 3,
  option_a_enabled INTEGER NOT NULL DEFAULT 1,
  option_b_enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'INACTIVE')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(plan_id, level_number)
);

CREATE INDEX IF NOT EXISTS idx_mg_plan_levels_plan ON mg_plan_level_configurations(plan_id);

-- 5. PLAN-SPECIFIC INDEPENDENT SENIORITY QUEUE & INCREMENTAL ACTIVATION COUNTER
CREATE TABLE IF NOT EXISTS mg_plan_seniority_queues (
  queue_id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL,
  level_number INTEGER NOT NULL,
  enrollment_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seniority_number INTEGER NOT NULL,
  approval_timestamp TEXT NOT NULL,
  active_slots_earned INTEGER NOT NULL DEFAULT 0,
  current_slot_progress INTEGER NOT NULL DEFAULT 0,
  counted_in_slot_engine INTEGER NOT NULL DEFAULT 0,
  is_active_head INTEGER NOT NULL DEFAULT 0,
  queue_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(queue_status IN ('ACTIVE', 'COMPLETED', 'CLOSED', 'PAUSED_EXPIRED')),
  created_at TEXT NOT NULL,
  UNIQUE(plan_id, level_number, seniority_number),
  UNIQUE(plan_id, level_number, enrollment_id)
);

CREATE INDEX IF NOT EXISTS idx_mg_plan_queue_head ON mg_plan_seniority_queues(plan_id, level_number, queue_status, is_active_head);
CREATE INDEX IF NOT EXISTS idx_mg_plan_queue_member ON mg_plan_seniority_queues(member_id, plan_id);

-- 6. PLAN-SPECIFIC SLOT COMPLETION RECORDS
CREATE TABLE IF NOT EXISTS mg_plan_slot_records (
  slot_id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL,
  level_number INTEGER NOT NULL,
  queue_id INTEGER NOT NULL,
  enrollment_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  slot_number INTEGER NOT NULL,
  required_qualifying_count INTEGER NOT NULL,
  completed_qualifying_count INTEGER NOT NULL,
  slot_opened_at TEXT NOT NULL,
  incentive_amount REAL NOT NULL,
  eligibility_status TEXT NOT NULL DEFAULT 'ELIGIBLE'
    CHECK(eligibility_status IN ('PROGRESS_INCOMPLETE', 'AWAITING_ELIGIBILITY', 'ELIGIBLE', 'FAILED')),
  admin_review_status TEXT NOT NULL DEFAULT 'APPROVED'
    CHECK(admin_review_status IN ('PENDING', 'APPROVED', 'FLAGGED', 'REJECTED')),
  payment_status TEXT NOT NULL DEFAULT 'APPROVED_FOR_PAYMENT'
    CHECK(payment_status IN ('PENDING', 'APPROVED_FOR_PAYMENT', 'CASH_PAID')),
  cash_payment_date TEXT,
  cash_payment_utr TEXT,
  admin_remarks TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(plan_id, level_number, enrollment_id, slot_number)
);

CREATE INDEX IF NOT EXISTS idx_mg_plan_slots_member ON mg_plan_slot_records(member_id, plan_id, level_number);

-- 7. PLAN-SPECIFIC LEVEL UPGRADE & INCENTIVE WITHDRAWAL REQUESTS (OPTION A / OPTION B)
CREATE TABLE IF NOT EXISTS mg_plan_upgrade_requests (
  request_id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_code TEXT UNIQUE NOT NULL,
  plan_id TEXT NOT NULL,
  enrollment_id TEXT NOT NULL,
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
  idempotency_key TEXT UNIQUE,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_plan_upg_member ON mg_plan_upgrade_requests(member_id, plan_id);
CREATE INDEX IF NOT EXISTS idx_mg_plan_upg_status ON mg_plan_upgrade_requests(cash_paid_status);

-- 8. PLAN-WISE REFERRAL ATTRIBUTIONS & COMMISSION TRANSACTIONS (ZERO MULTIPLICATION GUARD)
CREATE TABLE IF NOT EXISTS mg_plan_referral_attributions (
  attribution_id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_enrollment_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  new_member_id TEXT NOT NULL,
  beneficiary_member_id TEXT NOT NULL,
  referral_tier INTEGER NOT NULL CHECK(referral_tier BETWEEN 1 AND 4),
  commission_amount REAL NOT NULL DEFAULT 0.0,
  commission_status TEXT NOT NULL DEFAULT 'TRACKED_ONLY'
    CHECK(commission_status IN ('TRACKED_ONLY', 'CREDITED', 'PAID', 'PAUSED_EXPIRED')),
  wallet_tx_ref TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(source_enrollment_id, beneficiary_member_id, referral_tier)
);

CREATE INDEX IF NOT EXISTS idx_mg_plan_ref_beneficiary ON mg_plan_referral_attributions(beneficiary_member_id, plan_id);
CREATE INDEX IF NOT EXISTS idx_mg_plan_ref_plan ON mg_plan_referral_attributions(plan_id);

-- 9. PLAN EXPIRY, 15-DAY GRACE PERIOD & RENEWAL AUDIT HISTORY
CREATE TABLE IF NOT EXISTS mg_plan_expiry_records (
  expiry_event_id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('ACTIVATED', 'GRACE_ENTERED', 'EXPIRED', 'RENEWAL_SUBMITTED', 'RENEWED')),
  previous_expiry_date TEXT,
  new_expiry_date TEXT,
  renewal_payment_utr TEXT,
  renewal_amount REAL DEFAULT 0.0,
  processed_by TEXT NOT NULL DEFAULT 'System',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_plan_expiry_enr ON mg_plan_expiry_records(enrollment_id);

-- 10. STRICT FINANCIAL IDEMPOTENCY LEDGER FOR MULTI-PLAN WALLET CREDITS/PAYOUTS
CREATE TABLE IF NOT EXISTS mg_plan_financial_idempotency (
  idempotency_key TEXT PRIMARY KEY,
  operation_type TEXT NOT NULL,
  member_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  enrollment_id TEXT,
  amount REAL NOT NULL DEFAULT 0.0,
  created_at TEXT NOT NULL
);
