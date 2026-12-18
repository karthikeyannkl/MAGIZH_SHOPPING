-- =============================================================================
-- MIGRATION 019 ROLLBACK: Additive-Only Cleanup
-- Drops ONLY the two new tables and indexes introduced by Migration 019.
-- Preserves 100% of existing members, enrollments, wallets, ledgers, plans,
-- commission settings, and MG786369 Company Root protections (Migrations 001-018).
-- =============================================================================

DROP INDEX IF EXISTS idx_mg_direct_upg_utr;
DROP INDEX IF EXISTS idx_mg_direct_upg_status_created;
DROP INDEX IF EXISTS idx_mg_direct_upg_member_plan;
DROP TABLE IF EXISTS mg_direct_upgrade_applications;

DROP INDEX IF EXISTS idx_mg_ref_comm_notif_source;
DROP INDEX IF EXISTS idx_mg_ref_comm_notif_recipient;
DROP TABLE IF EXISTS mg_referral_commission_notifications;
