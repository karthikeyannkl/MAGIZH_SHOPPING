-- ===========================================================================
-- MIGRATION 011: V6.5 Live Member Credit Notification Deduplication Ledger
-- Purely additive schema — preserves all existing member, wallet, order,
-- plan, referral, slot, upgrade, and withdrawal records.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS mg_member_credit_notification_reads (
  member_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  seen_at TEXT NOT NULL,
  PRIMARY KEY (member_id, event_key)
);

CREATE INDEX IF NOT EXISTS idx_credit_notif_reads_member
  ON mg_member_credit_notification_reads (member_id, seen_at DESC);
