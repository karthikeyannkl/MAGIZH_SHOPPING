-- =============================================================================
-- MIGRATION 020 ROLLBACK: Additive-Only Index Cleanup
-- Drops ONLY the three unique indexes introduced by Migration 020.
-- Preserves 100% of existing tables, records, wallet balances, ledgers,
-- and all 14 MG786369 Company Root SQLite protection triggers.
-- =============================================================================

DROP INDEX IF EXISTS uq_mg_direct_upg_active_utr;
DROP INDEX IF EXISTS uq_mg_direct_upg_active_member_plan_level;
DROP INDEX IF EXISTS uq_mg_upline_comm_idempotent;
