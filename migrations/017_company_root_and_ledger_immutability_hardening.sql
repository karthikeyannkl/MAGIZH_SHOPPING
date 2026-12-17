-- =============================================================================
-- MIGRATION 017: COMPANY ROOT 13-FIELD IDENTITY LOCK & 4-LEDGER BEFORE UPDATE
--                IMMUTABILITY HARDENING (DOES NOT OVERWRITE MIGRATION 016)
-- Strictly additive & idempotent. Preserves all existing records & ledgers.
-- =============================================================================

-- 1. Strict 13-Field Permanent Identity & Contact Protection Trigger on MG786369
--    Locks: company_member_id, company_name, mobile, email, referral_code,
--    referral_link_path, account_type, is_system_account, is_root_sponsor,
--    is_permanent, is_withdrawable_via_member_flow, allow_customer_purchase, status.
CREATE TRIGGER IF NOT EXISTS trg_protect_company_root_identity_strict
BEFORE UPDATE ON mg_company_accounts
WHEN UPPER(OLD.company_member_id) = 'MG786369'
  AND (
    UPPER(COALESCE(NEW.company_member_id, '')) != 'MG786369'
    OR COALESCE(NEW.company_name, '') != 'MAGIZH SHOPPING'
    OR COALESCE(NEW.mobile, '') != '9345151709'
    OR LOWER(COALESCE(NEW.email, '')) != 'magizhcafee@gmail.com'
    OR UPPER(COALESCE(NEW.referral_code, '')) != 'MG786369'
    OR COALESCE(NEW.referral_link_path, '') != '/register?ref=MG786369'
    OR UPPER(COALESCE(NEW.account_type, '')) != 'COMPANY_RESERVED_SYSTEM'
    OR COALESCE(NEW.is_system_account, 0) != 1
    OR COALESCE(NEW.is_root_sponsor, 0) != 1
    OR COALESCE(NEW.is_permanent, 0) != 1
    OR COALESCE(NEW.is_withdrawable_via_member_flow, 1) != 0
    OR COALESCE(NEW.allow_customer_purchase, 1) != 0
    OR UPPER(COALESCE(NEW.status, '')) != 'ACTIVE'
  )
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_ROOT_PROTECTED: All 13 permanent identity, contact, referral, and security fields of Company Root Account MG786369 are strictly immutable.');
END;

-- 2. Block creating any competing Company Root Account or duplicate reserved contact
--    (Does not interfere with idempotent INSERT OR IGNORE for canonical MG786369)
CREATE TRIGGER IF NOT EXISTS trg_protect_company_root_no_duplicate_identity
BEFORE INSERT ON mg_company_accounts
WHEN UPPER(COALESCE(NEW.company_member_id, '')) != 'MG786369'
  AND (
    COALESCE(NEW.is_root_sponsor, 0) = 1
    OR COALESCE(NEW.mobile, '') = '9345151709'
    OR LOWER(COALESCE(NEW.email, '')) = 'magizhcafee@gmail.com'
    OR UPPER(COALESCE(NEW.referral_code, '')) = 'MG786369'
  )
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_ROOT_PROTECTED: Cannot create a duplicate or competing Company Root Account using MG786369 identity or reserved contact details.');
END;

-- 3. BEFORE UPDATE Immutability Protection Triggers on ALL FOUR Company Ledgers
--    (Pairs with Migration 016 BEFORE DELETE triggers for full append-only immutability)

CREATE TRIGGER IF NOT EXISTS trg_protect_company_referral_ledger_update
BEFORE UPDATE ON mg_company_referral_ledger
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_LEDGER_PROTECTED: Company Referral Ledger records are immutable and cannot be updated.');
END;

CREATE TRIGGER IF NOT EXISTS trg_protect_company_upgrade_ledger_update
BEFORE UPDATE ON mg_company_upgrade_ledger
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_LEDGER_PROTECTED: Company Upgrade Allocation Ledger records are immutable and cannot be updated.');
END;

CREATE TRIGGER IF NOT EXISTS trg_protect_company_expired_sc_ledger_update
BEFORE UPDATE ON mg_company_expired_shopping_cash_ledger
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_LEDGER_PROTECTED: Company Expired Shopping Cash Ledger records are immutable and cannot be updated.');
END;

CREATE TRIGGER IF NOT EXISTS trg_protect_company_expired_mc_ledger_update
BEFORE UPDATE ON mg_company_expired_mg_coin_ledger
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_LEDGER_PROTECTED: Company Expired MG Coin Ledger records are immutable and cannot be updated.');
END;
