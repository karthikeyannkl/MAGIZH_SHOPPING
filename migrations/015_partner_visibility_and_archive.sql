-- Migration 015: Partner Store Visibility Control (ON/OFF) & Archive Cleanup Metadata
-- Strictly additive, idempotent migration (ZERO destructive changes to existing stores or financial records)
-- Covers Corrections #14 & Partner Store Visibility Control:
--   - partner_shops.is_visible (1 = Visible in Customer App, 0 = Hidden from Customer App without disabling Partner login)
--   - partner_shops.archived_at / archived_by / archive_reason for safe soft-delete of stores with financial history
-- Note: Columns are added idempotently via server/db.js migrateSchema() so existing SQLite databases upgrade cleanly.

CREATE INDEX IF NOT EXISTS idx_partner_shops_status_created
  ON partner_shops (status, created_at DESC);
