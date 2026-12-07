-- =============================================================================
-- ROLLBACK 006: SAFELY REMOVE MIGRATION 006 ADDITIVE TABLE
-- Does not delete or modify any existing member, plan, wallet, or ledger rows.
-- =============================================================================

DROP INDEX IF EXISTS idx_plan_5lvl_cfg_plan;
DROP TABLE IF EXISTS mg_plan_five_level_config;
