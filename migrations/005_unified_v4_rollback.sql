-- =============================================================================
-- ROLLBACK 005: REVERSES MIGRATION 005 ADDITIVE TABLES ONLY
-- Preserves all existing Shopping, Starter ₹1,100, Multi-Plan V3, Wallets & Orders!
-- =============================================================================
DROP TABLE IF EXISTS mg_email_verification_tokens;
DROP TABLE IF EXISTS mg_five_level_referral_ledger;
DROP TABLE IF EXISTS mg_five_level_referral_config;
DROP TABLE IF EXISTS mg_email_delivery_logs;
DROP TABLE IF EXISTS mg_email_settings;
