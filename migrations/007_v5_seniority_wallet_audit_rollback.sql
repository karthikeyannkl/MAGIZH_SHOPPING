-- =============================================================================
-- ROLLBACK 007: V5 IMMUTABLE SENIORITY PAYOUT LEDGER
-- Safe non-destructive rollback. Preserves all existing member, wallet & slot data.
-- =============================================================================

DROP INDEX IF EXISTS idx_sen_payout_trigger;
DROP INDEX IF EXISTS idx_sen_payout_recipient;
DROP INDEX IF EXISTS idx_sen_payout_plan_lvl;
DROP TABLE IF EXISTS mg_seniority_payout_ledger;
