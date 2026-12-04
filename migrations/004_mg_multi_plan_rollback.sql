-- =========================================================================
-- MAGIZH SHOPPING – MG MULTI-PLAN MEMBERSHIP SYSTEM
-- ROLLBACK SCRIPT FOR MIGRATION 004
-- Strictly safe: removes ONLY additive Multi-Plan tables; leaves 100% of
-- existing ₹1,100 Starter tables, Member IDs, Wallets & Shopping data intact.
-- =========================================================================

DROP TABLE IF EXISTS mg_plan_financial_idempotency;
DROP TABLE IF EXISTS mg_plan_expiry_records;
DROP TABLE IF EXISTS mg_plan_referral_attributions;
DROP TABLE IF EXISTS mg_plan_upgrade_requests;
DROP TABLE IF EXISTS mg_plan_slot_records;
DROP TABLE IF EXISTS mg_plan_seniority_queues;
DROP TABLE IF EXISTS mg_plan_level_configurations;
DROP TABLE IF EXISTS mg_member_plan_enrollments;
DROP TABLE IF EXISTS mg_membership_plan_versions;
DROP TABLE IF EXISTS mg_membership_plans;
