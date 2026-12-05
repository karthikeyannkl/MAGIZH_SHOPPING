-- =============================================================================
-- MIGRATION 005: UNIFIED AUTH (5 ACCOUNTS/MOBILE), CENTRALIZED PROFILE,
--                5-LEVEL REFERRAL STRUCTURE & TRANSACTIONAL EMAIL SYSTEM
-- Strictly additive & idempotent. Preserves all existing records & balances.
-- =============================================================================

-- 1. Transactional Email Provider Configuration (Single Active Row)
CREATE TABLE IF NOT EXISTS mg_email_settings (
  setting_id INTEGER PRIMARY KEY CHECK (setting_id = 1),
  provider_name TEXT NOT NULL DEFAULT 'SMTP',
  smtp_host TEXT DEFAULT '',
  smtp_port INTEGER DEFAULT 587,
  smtp_secure INTEGER NOT NULL DEFAULT 0,
  smtp_user TEXT DEFAULT '',
  smtp_pass_configured INTEGER NOT NULL DEFAULT 0,
  smtp_pass_stored TEXT DEFAULT '',
  from_name TEXT NOT NULL DEFAULT 'Magizh Shopping & MG Membership',
  from_email TEXT NOT NULL DEFAULT 'no-reply@magizhgroup.in',
  admin_notification_email TEXT NOT NULL DEFAULT 'admin@magizh.in',
  notifications_enabled INTEGER NOT NULL DEFAULT 1,
  customer_events_json TEXT NOT NULL DEFAULT '{}',
  admin_events_json TEXT NOT NULL DEFAULT '{}',
  updated_by TEXT DEFAULT 'System',
  updated_at TEXT NOT NULL
);

-- 2. Transactional Email Delivery Logs (Idempotent per event, zero secrets logged)
CREATE TABLE IF NOT EXISTS mg_email_delivery_logs (
  log_id INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  recipient_role TEXT NOT NULL CHECK (recipient_role IN ('CUSTOMER', 'ADMIN')),
  recipient_email TEXT NOT NULL,
  member_id TEXT,
  subject TEXT NOT NULL,
  body_preview TEXT DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('SENT', 'FAILED', 'QUEUED_DEMO', 'RETRYING')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  provider_message_id TEXT,
  error_message TEXT,
  metadata_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL,
  sent_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_email_logs_event ON mg_email_delivery_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_email_logs_member ON mg_email_delivery_logs(member_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_status ON mg_email_delivery_logs(status);
CREATE INDEX IF NOT EXISTS idx_email_logs_created ON mg_email_delivery_logs(created_at DESC);

-- 3. Five-Level Referral Configuration & Compliance Settings
-- Note: Level 5 defaults strictly to 0 / DISABLED until Admin configures it after compliance review.
CREATE TABLE IF NOT EXISTS mg_five_level_referral_config (
  config_id INTEGER PRIMARY KEY CHECK (config_id = 1),
  max_levels INTEGER NOT NULL DEFAULT 5,
  l1_enabled INTEGER NOT NULL DEFAULT 1,
  l2_enabled INTEGER NOT NULL DEFAULT 1,
  l3_enabled INTEGER NOT NULL DEFAULT 1,
  l4_enabled INTEGER NOT NULL DEFAULT 1,
  l5_enabled INTEGER NOT NULL DEFAULT 0,
  l1_rate_percent REAL NOT NULL DEFAULT 2.0,
  l2_rate_percent REAL NOT NULL DEFAULT 3.0,
  l3_rate_percent REAL NOT NULL DEFAULT 5.0,
  l4_rate_percent REAL NOT NULL DEFAULT 10.0,
  l5_rate_percent REAL NOT NULL DEFAULT 0.0,
  max_total_allocation_percent REAL NOT NULL DEFAULT 30.0,
  starter_l1_flat_amount REAL NOT NULL DEFAULT 20.0,
  starter_l2_flat_amount REAL NOT NULL DEFAULT 30.0,
  starter_l3_flat_amount REAL NOT NULL DEFAULT 50.0,
  starter_l4_flat_amount REAL NOT NULL DEFAULT 100.0,
  starter_l5_flat_amount REAL NOT NULL DEFAULT 0.0,
  compliance_reviewed INTEGER NOT NULL DEFAULT 0,
  compliance_notes TEXT DEFAULT 'Level 5 commission remains disabled (0%) until Admin completes legal/compliance review and explicitly activates it.',
  updated_by TEXT DEFAULT 'System',
  updated_at TEXT NOT NULL
);

-- 4. Dedicated 5-Level Referral Tracking & Attribution Ledger (Traces source transaction, level 1..5, and plan)
CREATE TABLE IF NOT EXISTS mg_five_level_referral_ledger (
  ledger_id INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT UNIQUE NOT NULL,
  source_event_id TEXT NOT NULL,
  source_event_type TEXT NOT NULL,
  plan_id TEXT,
  source_member_id TEXT NOT NULL,
  beneficiary_member_id TEXT NOT NULL,
  referral_level INTEGER NOT NULL CHECK (referral_level BETWEEN 1 AND 5),
  base_amount REAL NOT NULL DEFAULT 0.0,
  commission_rate_percent REAL NOT NULL DEFAULT 0.0,
  commission_amount REAL NOT NULL DEFAULT 0.0,
  wallet_type TEXT NOT NULL DEFAULT 'MG_COIN',
  commission_status TEXT NOT NULL DEFAULT 'TRACKED' CHECK (commission_status IN ('TRACKED', 'CREDITED', 'PAID', 'REVERSED', 'SKIPPED_ZERO_RATE')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_5lvl_beneficiary ON mg_five_level_referral_ledger(beneficiary_member_id, referral_level);
CREATE INDEX IF NOT EXISTS idx_5lvl_source ON mg_five_level_referral_ledger(source_member_id);
CREATE INDEX IF NOT EXISTS idx_5lvl_plan ON mg_five_level_referral_ledger(plan_id);

-- 5. Email Verification Tokens Table (Secure time-limited single-use verification links)
CREATE TABLE IF NOT EXISTS mg_email_verification_tokens (
  token_id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_ver_user ON mg_email_verification_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_email_ver_member ON mg_email_verification_tokens(member_id);
