-- =============================================================================
-- MIGRATION 019: Continuous U1-U5 Commission Notifications & Direct PhonePe Upgrades
-- Strictly additive. Preserves all existing tables, data, commission settings,
-- and MG786369 permanent root triggers from Migrations 001-018.
-- =============================================================================

-- 1. Short Dynamic Tamil Blocked-Commission Notifications (Phase 3)
--    Sent ONLY to affected unpaid uplines (including the blocking member Uk..U5).
--    Never sent to uplines who received commission (U1..Uk-1).
CREATE TABLE IF NOT EXISTS mg_referral_commission_notifications (
  notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT NOT NULL UNIQUE,
  source_event_id TEXT NOT NULL,
  source_event_type TEXT NOT NULL,
  recipient_member_id TEXT NOT NULL,
  blocking_member_id TEXT NOT NULL,
  trigger_member_id TEXT NOT NULL,
  plan_id TEXT,
  upgrade_level INTEGER NOT NULL DEFAULT 1,
  upline_position INTEGER NOT NULL DEFAULT 1,
  blocking_upline_position INTEGER NOT NULL DEFAULT 1,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  read_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_ref_comm_notif_recipient
  ON mg_referral_commission_notifications(recipient_member_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mg_ref_comm_notif_source
  ON mg_referral_commission_notifications(source_event_id, blocking_member_id);

-- 2. Direct Upgrade with PhonePe Payment Applications (Phase 4)
--    Strictly independent of Seniority/Slot-based mg_plan_upgrade_requests.
--    Never activates target level until explicit Admin verification & approval.
CREATE TABLE IF NOT EXISTS mg_direct_upgrade_applications (
  direct_upgrade_id INTEGER PRIMARY KEY AUTOINCREMENT,
  application_code TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  enrollment_id TEXT NOT NULL,
  from_level INTEGER NOT NULL,
  target_level INTEGER NOT NULL,
  upgrade_amount REAL NOT NULL,
  shopping_cash_benefit REAL NOT NULL DEFAULT 0.0,
  mg_coin_benefit REAL NOT NULL DEFAULT 0.0,
  payment_method TEXT NOT NULL DEFAULT 'PHONEPE_UPI',
  payment_utr TEXT NOT NULL,
  payment_screenshot_url TEXT NOT NULL,
  member_remarks TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_ADMIN_APPROVAL',
  admin_remarks TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  approved_commission_ref TEXT,
  approved_benefits_ref TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_direct_upg_member_plan
  ON mg_direct_upgrade_applications(member_id, plan_id, target_level, status);

CREATE INDEX IF NOT EXISTS idx_mg_direct_upg_status_created
  ON mg_direct_upgrade_applications(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mg_direct_upg_utr
  ON mg_direct_upgrade_applications(payment_utr);
