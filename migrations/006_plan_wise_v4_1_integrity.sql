-- =============================================================================
-- MIGRATION 006: PLAN-WISE V4.1 INTEGRITY & 5-LEVEL PER-PLAN INCENTIVE CONFIG
-- Strictly additive & idempotent. Preserves all existing member & wallet data.
-- =============================================================================

-- 1. Plan-Specific 5-Level Referral & Incentive Configuration Table
--    Every membership plan gets its own isolated L1-L5 configuration.
--    Level 5 strictly defaults to 0% / ₹0 and DISABLED (l5_enabled = 0).
CREATE TABLE IF NOT EXISTS mg_plan_five_level_config (
  plan_id TEXT PRIMARY KEY,
  l1_enabled INTEGER NOT NULL DEFAULT 1,
  l2_enabled INTEGER NOT NULL DEFAULT 1,
  l3_enabled INTEGER NOT NULL DEFAULT 1,
  l4_enabled INTEGER NOT NULL DEFAULT 1,
  l5_enabled INTEGER NOT NULL DEFAULT 0,
  l1_amount REAL NOT NULL DEFAULT 20.0,
  l2_amount REAL NOT NULL DEFAULT 30.0,
  l3_amount REAL NOT NULL DEFAULT 50.0,
  l4_amount REAL NOT NULL DEFAULT 100.0,
  l5_amount REAL NOT NULL DEFAULT 0.0,
  l1_percent REAL NOT NULL DEFAULT 2.0,
  l2_percent REAL NOT NULL DEFAULT 3.0,
  l3_percent REAL NOT NULL DEFAULT 5.0,
  l4_percent REAL NOT NULL DEFAULT 10.0,
  l5_percent REAL NOT NULL DEFAULT 0.0,
  max_total_percent REAL NOT NULL DEFAULT 30.0,
  payout_enabled INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT DEFAULT 'System',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_plan_5lvl_cfg_plan ON mg_plan_five_level_config(plan_id);
