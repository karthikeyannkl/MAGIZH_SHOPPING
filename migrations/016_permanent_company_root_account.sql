-- =============================================================================
-- MIGRATION 016: PERMANENT COMPANY ROOT ACCOUNT (MG786369) & SEPARATE UPGRADE LEDGER
-- Strictly additive & idempotent. Preserves all existing records & ledgers.
-- =============================================================================

-- 1. Dedicated Company Upgrade Allocation Ledger (strictly separate from
--    mg_company_referral_ledger, mg_company_expired_shopping_cash_ledger,
--    mg_company_expired_mg_coin_ledger, and all customer wallets)
CREATE TABLE IF NOT EXISTS mg_company_upgrade_ledger (
  entry_id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  company_member_id TEXT NOT NULL DEFAULT 'MG786369',
  source_tx_id TEXT NOT NULL,
  source_event_type TEXT NOT NULL DEFAULT 'LEVEL_UPGRADE_ALLOCATION',
  downline_member_id TEXT NOT NULL,
  ineligible_sponsor_id TEXT,
  plan_id TEXT NOT NULL,
  plan_code TEXT DEFAULT '',
  plan_name TEXT DEFAULT '',
  target_level INTEGER NOT NULL DEFAULT 2,
  eligible_base_amount REAL NOT NULL DEFAULT 0.0,
  commission_percent REAL NOT NULL DEFAULT 0.0,
  amount REAL NOT NULL DEFAULT 0.0,
  routing_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mg_comp_upg_company ON mg_company_upgrade_ledger(company_member_id);
CREATE INDEX IF NOT EXISTS idx_mg_comp_upg_plan ON mg_company_upgrade_ledger(plan_id);
CREATE INDEX IF NOT EXISTS idx_mg_comp_upg_downline ON mg_company_upgrade_ledger(downline_member_id);
CREATE INDEX IF NOT EXISTS idx_mg_comp_upg_created ON mg_company_upgrade_ledger(created_at);

-- 2. Database-level immutability triggers protecting Permanent Company Root MG786369
--    and all 4 Company Accounting Ledgers against accidental deletion or alteration.

CREATE TRIGGER IF NOT EXISTS trg_protect_company_root_delete
BEFORE DELETE ON mg_company_accounts
WHEN UPPER(OLD.company_member_id) = 'MG786369'
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_ROOT_PROTECTED: Company Root Account MG786369 cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS trg_protect_company_root_update
BEFORE UPDATE ON mg_company_accounts
WHEN UPPER(OLD.company_member_id) = 'MG786369'
  AND (
    UPPER(COALESCE(NEW.company_member_id, '')) != 'MG786369'
    OR COALESCE(NEW.is_permanent, 0) != 1
    OR COALESCE(NEW.is_system_account, 0) != 1
    OR COALESCE(NEW.is_root_sponsor, 0) != 1
    OR COALESCE(NEW.is_withdrawable_via_member_flow, 1) != 0
    OR COALESCE(NEW.allow_customer_purchase, 1) != 0
    OR UPPER(COALESCE(NEW.account_type, '')) != 'COMPANY_RESERVED_SYSTEM'
    OR UPPER(COALESCE(NEW.status, '')) != 'ACTIVE'
    OR UPPER(COALESCE(NEW.referral_code, '')) != 'MG786369'
  )
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_ROOT_PROTECTED: Company Root Account MG786369 identity and permanent flags cannot be modified or downgraded.');
END;

CREATE TRIGGER IF NOT EXISTS trg_protect_company_referral_ledger_delete
BEFORE DELETE ON mg_company_referral_ledger
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_LEDGER_PROTECTED: Company Referral Ledger records are immutable and cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS trg_protect_company_upgrade_ledger_delete
BEFORE DELETE ON mg_company_upgrade_ledger
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_LEDGER_PROTECTED: Company Upgrade Allocation Ledger records are immutable and cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS trg_protect_company_expired_sc_ledger_delete
BEFORE DELETE ON mg_company_expired_shopping_cash_ledger
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_LEDGER_PROTECTED: Company Expired Shopping Cash Ledger records are immutable and cannot be deleted.');
END;

CREATE TRIGGER IF NOT EXISTS trg_protect_company_expired_mc_ledger_delete
BEFORE DELETE ON mg_company_expired_mg_coin_ledger
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_LEDGER_PROTECTED: Company Expired MG Coin Ledger records are immutable and cannot be deleted.');
END;
