-- =============================================================================
-- MIGRATION 018: SECURE COMPANY ACCOUNT (MG786369) PASSWORD AUTHENTICATION
-- Strictly additive & idempotent. Does NOT touch mg_company_accounts or
-- Migrations 001-017. NO default or hardcoded password is ever seeded.
-- =============================================================================

CREATE TABLE IF NOT EXISTS mg_company_auth (
  company_member_id TEXT PRIMARY KEY DEFAULT 'MG786369',
  password_hash TEXT NOT NULL,
  password_set_by TEXT NOT NULL DEFAULT 'Admin',
  password_updated_at TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT
);

-- Only the Permanent Company Root Account MG786369 may exist in mg_company_auth
CREATE TRIGGER IF NOT EXISTS trg_protect_company_auth_single_id
BEFORE INSERT ON mg_company_auth
WHEN UPPER(COALESCE(NEW.company_member_id, '')) != 'MG786369'
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_ROOT_PROTECTED: Only MG786369 is permitted in mg_company_auth.');
END;

-- Prevent accidental deletion of MG786369 auth record during test resets
CREATE TRIGGER IF NOT EXISTS trg_protect_company_auth_delete
BEFORE DELETE ON mg_company_auth
WHEN UPPER(OLD.company_member_id) = 'MG786369'
BEGIN
  SELECT RAISE(ABORT, 'PERMANENT_COMPANY_ROOT_PROTECTED: Company auth record for MG786369 cannot be deleted.');
END;
