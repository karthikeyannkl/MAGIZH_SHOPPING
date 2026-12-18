-- =============================================================================
-- MIGRATION 020: Atomic Upgrade Idempotency & Duplicate Credit Prevention
-- Strictly additive. Preserves all existing tables, rows, Admin configurations,
-- and all 14 MG786369 Company Root SQLite protection triggers (Migrations 001-019).
-- =============================================================================

-- 1. Unique Commission Ledger Index:
--    Guarantees one approved upgrade transaction can NEVER credit the same
--    beneficiary at the same upline position twice in mg_upline_commission_ledger.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mg_upline_comm_idempotent
  ON mg_upline_commission_ledger(commission_type, source_id, beneficiary_member_id, upline_level);

-- 2. Partial Unique Index for Active Pending/Approved Direct Upgrades:
--    Prevents concurrent duplicate PENDING_ADMIN_APPROVAL or APPROVED direct upgrade
--    applications for the same (member_id, plan_id, target_level) while allowing
--    re-application after REJECTED.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mg_direct_upg_active_member_plan_level
  ON mg_direct_upgrade_applications(member_id, plan_id, target_level)
  WHERE status IN ('PENDING_ADMIN_APPROVAL', 'APPROVED');

-- 3. Partial Unique Index for Active Pending/Approved Payment UTR:
--    Prevents duplicate UTR reuse across pending or approved direct upgrades while
--    allowing resubmission only if an earlier attempt was explicitly REJECTED.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mg_direct_upg_active_utr
  ON mg_direct_upgrade_applications(payment_utr)
  WHERE status IN ('PENDING_ADMIN_APPROVAL', 'APPROVED');
