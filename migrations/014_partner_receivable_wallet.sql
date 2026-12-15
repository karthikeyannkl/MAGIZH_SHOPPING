-- Migration 014: Partner Receivable Wallet, Immutable Ledger & Partner Withdrawal Requests
-- Strictly additive, idempotent migration (ZERO destructive changes to existing tables, wallets, or records)
-- Covers Correction #9:
--   - Separate Partner Receivable Wallet ledger (strictly isolated from MG Coins, Shopping Cash & Customer Central Withdrawal Balance)
--   - 1-to-1 idempotent credit from confirmed Customer Central Withdrawal Balance partner bill payments (UNIQUE idempotency_key)
--   - Partner Withdrawal Requests with Admin inspection, Approve/Reject & Payment Reference (UTR) confirmation

CREATE TABLE IF NOT EXISTS partner_receivable_ledger (
  entry_id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE NOT NULL,
  partner_id TEXT NOT NULL,
  partner_name TEXT,
  bill_id TEXT,
  bill_number TEXT,
  customer_id TEXT,
  customer_member_id TEXT,
  source_usage_id TEXT,
  entry_type TEXT NOT NULL CHECK(entry_type IN (
    'CUSTOMER_CENTRAL_WALLET_CREDIT',
    'WITHDRAWAL_REQUEST_HOLD',
    'WITHDRAWAL_PAID',
    'WITHDRAWAL_REJECTED_RESTORE'
  )),
  direction TEXT NOT NULL CHECK(direction IN ('CREDIT', 'DEBIT', 'INFO')),
  amount REAL NOT NULL CHECK(amount > 0),
  balance_after REAL NOT NULL DEFAULT 0,
  reference_code TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ptr_rcv_ledger_partner_created
  ON partner_receivable_ledger (partner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ptr_rcv_ledger_bill
  ON partner_receivable_ledger (bill_id);

CREATE INDEX IF NOT EXISTS idx_ptr_rcv_ledger_usage
  ON partner_receivable_ledger (source_usage_id);

CREATE TABLE IF NOT EXISTS partner_withdrawal_requests (
  request_id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_code TEXT UNIQUE NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  partner_id TEXT NOT NULL,
  partner_name TEXT,
  partner_code TEXT,
  amount REAL NOT NULL CHECK(amount > 0),
  payout_method TEXT NOT NULL CHECK(payout_method IN ('BANK', 'UPI')),
  account_holder_name TEXT,
  bank_name TEXT,
  account_number TEXT,
  ifsc_code TEXT,
  upi_id TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'APPROVED', 'PAID', 'REJECTED')),
  payment_reference TEXT,
  admin_notes TEXT,
  rejection_reason TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  paid_by TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ptr_wd_partner_status
  ON partner_withdrawal_requests (partner_id, status);

CREATE INDEX IF NOT EXISTS idx_ptr_wd_status_created
  ON partner_withdrawal_requests (status, created_at DESC);
