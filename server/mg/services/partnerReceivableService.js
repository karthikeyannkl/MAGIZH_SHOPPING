// Correction #9: Separate Partner Receivable Wallet, Immutable Ledger & Partner Withdrawal Service
// Strict Financial Isolation Rules:
//   - Partner Receivable Wallet is 100% separate from MG Coins, Shopping Cash, and Customer Central Withdrawal Balance.
//   - Credits are created ONLY AFTER customer's Partner Bill payment (using Central Withdrawal Balance) is CONFIRMED.
//   - Idempotent via UNIQUE(idempotency_key) ('PTR-RCV-BILL:<billId>') — repeated approvals NEVER credit twice.
//   - Failed / Rejected / Cancelled bills NEVER credit the Partner Receivable Wallet.
//   - Partner Withdrawals follow strict status workflow: PENDING -> APPROVED -> PAID (with Admin payment reference) or REJECTED (restoring balance).
//   - ZERO simulated automatic bank transfers.

import crypto from 'crypto';
import { getDb, persistDatabase, dbService } from '../../db.js';

function rowsToArr(res) {
  if (!res || !res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((row) => {
    const obj = {};
    cols.forEach((c, i) => {
      obj[c] = row[i];
    });
    return obj;
  });
}

function rowToObj(res, idx = 0) {
  const arr = rowsToArr(res);
  return arr[idx] || null;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function genCode(prefix) {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export const partnerReceivableService = {
  ensureSchema() {
    const db = getDb();
    if (!db) return;

    db.run(`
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
    `);

    db.run(`CREATE INDEX IF NOT EXISTS idx_ptr_rcv_ledger_partner_created ON partner_receivable_ledger (partner_id, created_at DESC);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_ptr_rcv_ledger_bill ON partner_receivable_ledger (bill_id);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_ptr_rcv_ledger_usage ON partner_receivable_ledger (source_usage_id);`);

    db.run(`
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
    `);

    db.run(`CREATE INDEX IF NOT EXISTS idx_ptr_wd_partner_status ON partner_withdrawal_requests (partner_id, status);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_ptr_wd_status_created ON partner_withdrawal_requests (status, created_at DESC);`);
  },

  /**
   * Computes the 5 authoritative Partner Receivable Wallet balances strictly from immutable ledgers & requests.
   * ZERO double-deduction:
   *   Available Partner Withdrawal Balance = Total Partner Receivables - Pending Partner Withdrawal - Approved for Payment - Paid to Partner
   */
  getPartnerBalances(partnerId) {
    const db = getDb();
    if (!db || !partnerId) {
      return {
        totalPartnerReceivables: 0,
        pendingPartnerWithdrawal: 0,
        approvedForPayment: 0,
        paidToPartner: 0,
        availablePartnerWithdrawalBalance: 0,
        receivableEntriesCount: 0,
      };
    }
    this.ensureSchema();
    const pid = String(partnerId).trim();

    const totalPartnerReceivables = round2(
      db.exec(
        "SELECT COALESCE(SUM(amount), 0) FROM partner_receivable_ledger WHERE partner_id = ? AND entry_type = 'CUSTOMER_CENTRAL_WALLET_CREDIT'",
        [pid]
      )[0]?.values?.[0]?.[0] || 0
    );

    const receivableEntriesCount = Number(
      db.exec(
        "SELECT COUNT(*) FROM partner_receivable_ledger WHERE partner_id = ? AND entry_type = 'CUSTOMER_CENTRAL_WALLET_CREDIT'",
        [pid]
      )[0]?.values?.[0]?.[0] || 0
    );

    const pendingPartnerWithdrawal = round2(
      db.exec(
        "SELECT COALESCE(SUM(amount), 0) FROM partner_withdrawal_requests WHERE partner_id = ? AND status = 'PENDING'",
        [pid]
      )[0]?.values?.[0]?.[0] || 0
    );

    const approvedForPayment = round2(
      db.exec(
        "SELECT COALESCE(SUM(amount), 0) FROM partner_withdrawal_requests WHERE partner_id = ? AND status = 'APPROVED'",
        [pid]
      )[0]?.values?.[0]?.[0] || 0
    );

    const paidToPartner = round2(
      db.exec(
        "SELECT COALESCE(SUM(amount), 0) FROM partner_withdrawal_requests WHERE partner_id = ? AND status = 'PAID'",
        [pid]
      )[0]?.values?.[0]?.[0] || 0
    );

    const availablePartnerWithdrawalBalance = Math.max(
      0,
      round2(totalPartnerReceivables - pendingPartnerWithdrawal - approvedForPayment - paidToPartner)
    );

    return {
      totalPartnerReceivables,
      pendingPartnerWithdrawal,
      approvedForPayment,
      paidToPartner,
      availablePartnerWithdrawalBalance,
      receivableEntriesCount,
    };
  },

  /**
   * Atomically and idempotently credits Partner Receivable Wallet AFTER customer's Partner Bill
   * Central Withdrawal Balance payment is CONFIRMED.
   * Never credits twice even if called repeatedly on the same billId.
   */
  creditFromConfirmedPartnerBill({
    partnerId,
    partnerName = '',
    billId,
    billNumber = '',
    customerId = null,
    customerMemberId = null,
    sourceUsageId = null,
    amount,
    notes = '',
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    this.ensureSchema();

    const pid = String(partnerId || '').trim();
    const cleanBillId = String(billId || '').trim();
    const cleanAmt = round2(amount);

    if (!pid) throw new Error('Partner ID is required to credit Partner Receivable Wallet.');
    if (!cleanBillId) throw new Error('Bill ID is required to credit Partner Receivable Wallet.');
    if (!Number.isFinite(cleanAmt) || cleanAmt <= 0) {
      return { success: true, credited: false, amount: 0, entryId: null };
    }

    const idemKey = `PTR-RCV-BILL:${cleanBillId}`;

    // Strict idempotency guard BEFORE any write
    const existing = rowToObj(
      db.exec('SELECT * FROM partner_receivable_ledger WHERE idempotency_key = ? LIMIT 1', [idemKey]),
      0
    );
    if (existing) {
      const balNow = this.getPartnerBalances(pid);
      return {
        success: true,
        credited: false,
        duplicatePrevented: true,
        entryId: existing.entry_id,
        amount: round2(existing.amount),
        balances: balNow,
      };
    }

    const partner = dbService.getPartnerById(pid);
    const resolvedPartnerName = partnerName || partner?.shopName || pid;
    const cleanMemberId = customerMemberId ? String(customerMemberId).trim().toUpperCase() : null;
    const nowIso = new Date().toISOString();
    const entryId = genCode('PRCV');
    const refCode = sourceUsageId || billNumber || cleanBillId;
    const desc =
      notes ||
      `Customer Central Withdrawal payment of ₹${cleanAmt} for Bill #${billNumber || cleanBillId}${cleanMemberId ? ` (Member ${cleanMemberId})` : ''}`;

    db.run('BEGIN TRANSACTION');
    try {
      const before = this.getPartnerBalances(pid);
      const balanceAfter = round2(before.availablePartnerWithdrawalBalance + cleanAmt);

      db.run(
        `INSERT INTO partner_receivable_ledger (
          entry_id, idempotency_key, partner_id, partner_name,
          bill_id, bill_number, customer_id, customer_member_id, source_usage_id,
          entry_type, direction, amount, balance_after, reference_code, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CUSTOMER_CENTRAL_WALLET_CREDIT', 'CREDIT', ?, ?, ?, ?, ?)`,
        [
          entryId,
          idemKey,
          pid,
          resolvedPartnerName,
          cleanBillId,
          billNumber || cleanBillId,
          customerId ? String(customerId) : null,
          cleanMemberId,
          sourceUsageId ? String(sourceUsageId) : null,
          cleanAmt,
          balanceAfter,
          refCode,
          desc,
          nowIso,
        ]
      );

      db.run('COMMIT');
      persistDatabase();

      const after = this.getPartnerBalances(pid);
      return {
        success: true,
        credited: true,
        duplicatePrevented: false,
        entryId,
        partnerId: pid,
        amount: cleanAmt,
        balances: after,
      };
    } catch (err) {
      try {
        db.run('ROLLBACK');
      } catch (_) {}
      throw err;
    }
  },

  /**
   * Complete Partner Receivable Wallet dashboard payload for a single Partner.
   */
  getPartnerDashboardData(partnerId, limit = 150) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    this.ensureSchema();

    const pid = String(partnerId || '').trim();
    const partner = dbService.getPartnerById(pid);
    if (!partner) throw new Error('Partner store not found.');

    const balances = this.getPartnerBalances(pid);
    const maxLim = Math.min(500, Math.max(10, Number(limit) || 150));

    const ledgerEntries = rowsToArr(
      db.exec(
        `SELECT * FROM partner_receivable_ledger
         WHERE partner_id = ?
         ORDER BY created_at DESC, rowid DESC
         LIMIT ?`,
        [pid, maxLim]
      )
    ).map((r) => ({
      entryId: r.entry_id,
      idempotencyKey: r.idempotency_key,
      partnerId: r.partner_id,
      partnerName: r.partner_name,
      billId: r.bill_id,
      billNumber: r.bill_number,
      customerId: r.customer_id,
      customerMemberId: r.customer_member_id,
      sourceUsageId: r.source_usage_id,
      entryType: r.entry_type,
      direction: r.direction,
      amount: round2(r.amount),
      balanceAfter: round2(r.balance_after),
      referenceCode: r.reference_code,
      notes: r.notes,
      createdAt: r.created_at,
    }));

    const withdrawalRequests = rowsToArr(
      db.exec(
        `SELECT * FROM partner_withdrawal_requests
         WHERE partner_id = ?
         ORDER BY request_id DESC
         LIMIT ?`,
        [pid, maxLim]
      )
    ).map((r) => this._mapWithdrawalRow(r));

    return {
      partnerId: partner.id,
      partnerCode: partner.partnerCode,
      shopName: partner.shopName,
      ownerName: partner.ownerName,
      registeredPayoutDetails: {
        merchantUpiId: partner.merchantUpiId || '',
        bankAccountHolder: partner.bankAccountHolder || '',
        bankName: partner.bankName || '',
        bankAccountNumber: partner.bankAccountNumber || '',
        bankIfscCode: partner.bankIfscCode || '',
      },
      balances,
      creditEntries: ledgerEntries.filter((e) => e.entryType === 'CUSTOMER_CENTRAL_WALLET_CREDIT'),
      ledgerEntries,
      withdrawalRequests,
    };
  },

  /**
   * Partner submits a withdrawal request from their Available Partner Withdrawal Balance.
   */
  submitWithdrawalRequest({
    partnerId,
    amount,
    payoutMethod = 'UPI',
    accountHolderName = '',
    bankName = '',
    accountNumber = '',
    ifscCode = '',
    upiId = '',
    idempotencyKey = null,
    notes = '',
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    this.ensureSchema();

    const pid = String(partnerId || '').trim();
    const partner = dbService.getPartnerById(pid);
    if (!partner) throw new Error('Partner store not found.');

    const cleanAmt = round2(amount);
    if (!Number.isFinite(cleanAmt) || cleanAmt <= 0) {
      throw new Error('Withdrawal amount must be greater than ₹0.');
    }

    const method = String(payoutMethod || 'UPI').trim().toUpperCase();
    if (method !== 'BANK' && method !== 'UPI') {
      throw new Error('Payout method must be BANK or UPI.');
    }

    const finalHolder = String(accountHolderName || partner.bankAccountHolder || partner.ownerName || '').trim();
    const finalBank = String(bankName || partner.bankName || '').trim();
    const finalAcc = String(accountNumber || partner.bankAccountNumber || '').trim();
    const finalIfsc = String(ifscCode || partner.bankIfscCode || '').trim().toUpperCase();
    const finalUpi = String(upiId || partner.merchantUpiId || '').trim();

    if (method === 'BANK') {
      if (!finalHolder || !finalBank || !finalAcc || !finalIfsc) {
        throw new Error('Account Holder Name, Bank Name, Account Number, and IFSC Code are required for Bank withdrawal.');
      }
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(finalIfsc)) {
        throw new Error('Please enter a valid 11-character IFSC Code (e.g. HDFC0001234).');
      }
    } else {
      if (!finalUpi || !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(finalUpi)) {
        throw new Error('Please enter a valid registered UPI ID (e.g. store@okhdfcbank).');
      }
    }

    const idemKey = String(idempotencyKey || `PTR-WD-${pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`).trim();
    const existing = rowToObj(
      db.exec('SELECT * FROM partner_withdrawal_requests WHERE idempotency_key = ? LIMIT 1', [idemKey]),
      0
    );
    if (existing) {
      return {
        success: true,
        duplicatePrevented: true,
        request: this._mapWithdrawalRow(existing),
        balances: this.getPartnerBalances(pid),
      };
    }

    const nowIso = new Date().toISOString();
    const requestCode = genCode('PWD');
    const holdEntryId = genCode('PRHD');

    db.run('BEGIN TRANSACTION');
    try {
      const bal = this.getPartnerBalances(pid);
      if (cleanAmt > bal.availablePartnerWithdrawalBalance) {
        throw new Error(
          `Insufficient Available Partner Withdrawal Balance (Available: ₹${bal.availablePartnerWithdrawalBalance.toLocaleString('en-IN')}, Requested: ₹${cleanAmt.toLocaleString('en-IN')}).`
        );
      }

      db.run(
        `INSERT INTO partner_withdrawal_requests (
          request_code, idempotency_key, partner_id, partner_name, partner_code,
          amount, payout_method, account_holder_name, bank_name, account_number, ifsc_code, upi_id,
          status, admin_notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)`,
        [
          requestCode,
          idemKey,
          pid,
          partner.shopName,
          partner.partnerCode || pid,
          cleanAmt,
          method,
          finalHolder || null,
          method === 'BANK' ? finalBank : null,
          method === 'BANK' ? finalAcc : null,
          method === 'BANK' ? finalIfsc : null,
          method === 'UPI' ? finalUpi : null,
          String(notes || ''),
          nowIso,
          nowIso,
        ]
      );

      const balAfter = Math.max(0, round2(bal.availablePartnerWithdrawalBalance - cleanAmt));
      db.run(
        `INSERT INTO partner_receivable_ledger (
          entry_id, idempotency_key, partner_id, partner_name,
          bill_id, bill_number, customer_id, customer_member_id, source_usage_id,
          entry_type, direction, amount, balance_after, reference_code, notes, created_at
        ) VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, 'WITHDRAWAL_REQUEST_HOLD', 'DEBIT', ?, ?, ?, ?, ?)`,
        [
          holdEntryId,
          `HOLD:${requestCode}`,
          pid,
          partner.shopName,
          cleanAmt,
          balAfter,
          requestCode,
          `Partner withdrawal request #${requestCode} submitted (${method === 'BANK' ? `${finalBank} A/C ${finalAcc}` : `UPI ${finalUpi}`}) — awaiting Admin review`,
          nowIso,
        ]
      );

      db.run('COMMIT');
      persistDatabase();

      const created = rowToObj(
        db.exec('SELECT * FROM partner_withdrawal_requests WHERE request_code = ? LIMIT 1', [requestCode]),
        0
      );
      dbService.logAudit(
        'partner',
        partner.shopName,
        'PARTNER_WITHDRAWAL_REQUEST',
        `Partner "${partner.shopName}" (${partner.partnerCode}) submitted Partner Receivable withdrawal #${requestCode} for ₹${cleanAmt} via ${method}.`
      );

      return {
        success: true,
        duplicatePrevented: false,
        request: this._mapWithdrawalRow(created),
        balances: this.getPartnerBalances(pid),
      };
    } catch (err) {
      try {
        db.run('ROLLBACK');
      } catch (_) {}
      throw err;
    }
  },

  /**
   * Admin reviews a Partner Withdrawal Request:
   *  - 'approve'   : PENDING -> APPROVED
   *  - 'mark_paid' : APPROVED -> PAID (requires paymentReference / UTR; never double-deducts)
   *  - 'reject'    : PENDING | APPROVED -> REJECTED (immediately restores Available Partner Withdrawal Balance)
   */
  adminDecideWithdrawal({
    requestId,
    decision,
    adminName = 'Administrator',
    paymentReference = '',
    adminNotes = '',
    rejectionReason = '',
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    this.ensureSchema();

    const cleanId = String(requestId || '').trim();
    const row = rowToObj(
      db.exec(
        'SELECT * FROM partner_withdrawal_requests WHERE CAST(request_id AS TEXT) = ? OR request_code = ? LIMIT 1',
        [cleanId, cleanId]
      ),
      0
    );
    if (!row) throw new Error('Partner withdrawal request not found.');

    const action = String(decision || '').trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const amt = round2(row.amount);

    if (action === 'approve') {
      if (row.status === 'APPROVED') {
        return {
          success: true,
          alreadyProcessed: true,
          request: this._mapWithdrawalRow(row),
          balances: this.getPartnerBalances(row.partner_id),
        };
      }
      if (row.status !== 'PENDING') {
        throw new Error(`Request #${row.request_code} cannot be approved (current status: ${row.status}).`);
      }

      db.run('BEGIN TRANSACTION');
      try {
        db.run(
          `UPDATE partner_withdrawal_requests
           SET status = 'APPROVED',
               admin_notes = ?,
               reviewed_by = ?,
               reviewed_at = ?,
               updated_at = ?
           WHERE request_id = ? AND status = 'PENDING'`,
          [adminNotes || 'Approved for payout', adminName, nowIso, nowIso, row.request_id]
        );
        db.run('COMMIT');
        persistDatabase();
      } catch (err) {
        try { db.run('ROLLBACK'); } catch (_) {}
        throw err;
      }

      dbService.logAudit(
        'admin',
        adminName,
        'APPROVE_PARTNER_WITHDRAWAL',
        `Approved Partner Receivable withdrawal #${row.request_code} (₹${amt}) for ${row.partner_name}. Awaiting payment transfer & UTR confirmation.`
      );
    } else if (action === 'mark_paid' || action === 'paid') {
      if (row.status === 'PAID') {
        return {
          success: true,
          alreadyProcessed: true,
          request: this._mapWithdrawalRow(row),
          balances: this.getPartnerBalances(row.partner_id),
        };
      }
      if (row.status !== 'APPROVED') {
        throw new Error(
          `Request #${row.request_code} must be APPROVED before marking as Paid (current status: ${row.status}).`
        );
      }
      const cleanRef = String(paymentReference || '').trim();
      if (!cleanRef || cleanRef.length < 4) {
        throw new Error('Actual Bank / UPI payment reference (UTR / Transaction Ref) is required to mark as Paid.');
      }

      const paidEntryId = genCode('PRPD');
      db.run('BEGIN TRANSACTION');
      try {
        db.run(
          `UPDATE partner_withdrawal_requests
           SET status = 'PAID',
               payment_reference = ?,
               admin_notes = ?,
               paid_by = ?,
               paid_at = ?,
               updated_at = ?
           WHERE request_id = ? AND status = 'APPROVED'`,
          [cleanRef, adminNotes || row.admin_notes || `Paid ref ${cleanRef}`, adminName, nowIso, nowIso, row.request_id]
        );

        const balNow = this.getPartnerBalances(row.partner_id);
        db.run(
          `INSERT OR IGNORE INTO partner_receivable_ledger (
            entry_id, idempotency_key, partner_id, partner_name,
            bill_id, bill_number, customer_id, customer_member_id, source_usage_id,
            entry_type, direction, amount, balance_after, reference_code, notes, created_at
          ) VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, 'WITHDRAWAL_PAID', 'INFO', ?, ?, ?, ?, ?)`,
          [
            paidEntryId,
            `PAID:${row.request_code}`,
            row.partner_id,
            row.partner_name,
            amt,
            balNow.availablePartnerWithdrawalBalance,
            cleanRef,
            `Admin (${adminName}) confirmed payout of ₹${amt} for Request #${row.request_code}. Payment Ref: ${cleanRef}`,
            nowIso,
          ]
        );

        db.run('COMMIT');
        persistDatabase();
      } catch (err) {
        try { db.run('ROLLBACK'); } catch (_) {}
        throw err;
      }

      dbService.logAudit(
        'admin',
        adminName,
        'MARK_PAID_PARTNER_WITHDRAWAL',
        `Marked Partner Receivable withdrawal #${row.request_code} (₹${amt}) for ${row.partner_name} as PAID. Payment Ref: ${cleanRef}.`
      );
    } else if (action === 'reject') {
      if (row.status === 'REJECTED') {
        return {
          success: true,
          alreadyProcessed: true,
          request: this._mapWithdrawalRow(row),
          balances: this.getPartnerBalances(row.partner_id),
        };
      }
      if (row.status === 'PAID') {
        throw new Error(`Request #${row.request_code} is already PAID and cannot be rejected.`);
      }

      const reasonText = String(rejectionReason || adminNotes || 'Rejected by Admin').trim();
      const restoreEntryId = genCode('PRRS');
      db.run('BEGIN TRANSACTION');
      try {
        db.run(
          `UPDATE partner_withdrawal_requests
           SET status = 'REJECTED',
               rejection_reason = ?,
               admin_notes = ?,
               reviewed_by = ?,
               reviewed_at = ?,
               updated_at = ?
           WHERE request_id = ? AND status IN ('PENDING', 'APPROVED')`,
          [reasonText, adminNotes || reasonText, adminName, nowIso, nowIso, row.request_id]
        );

        const balRestored = this.getPartnerBalances(row.partner_id);
        db.run(
          `INSERT OR IGNORE INTO partner_receivable_ledger (
            entry_id, idempotency_key, partner_id, partner_name,
            bill_id, bill_number, customer_id, customer_member_id, source_usage_id,
            entry_type, direction, amount, balance_after, reference_code, notes, created_at
          ) VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, 'WITHDRAWAL_REJECTED_RESTORE', 'CREDIT', ?, ?, ?, ?, ?)`,
          [
            restoreEntryId,
            `REJECT:${row.request_code}`,
            row.partner_id,
            row.partner_name,
            amt,
            balRestored.availablePartnerWithdrawalBalance,
            row.request_code,
            `Restored ₹${amt} to Available Partner Withdrawal Balance (Request #${row.request_code} rejected: ${reasonText})`,
            nowIso,
          ]
        );

        db.run('COMMIT');
        persistDatabase();
      } catch (err) {
        try { db.run('ROLLBACK'); } catch (_) {}
        throw err;
      }

      dbService.logAudit(
        'admin',
        adminName,
        'REJECT_PARTNER_WITHDRAWAL',
        `Rejected Partner Receivable withdrawal #${row.request_code} (₹${amt}) for ${row.partner_name}. Balance restored. Reason: ${reasonText}`
      );
    } else {
      throw new Error('Decision must be "approve", "mark_paid", or "reject".');
    }

    const updated = rowToObj(
      db.exec('SELECT * FROM partner_withdrawal_requests WHERE request_id = ? LIMIT 1', [row.request_id]),
      0
    );
    return {
      success: true,
      request: this._mapWithdrawalRow(updated),
      balances: this.getPartnerBalances(row.partner_id),
    };
  },

  /**
   * Admin consolidated Partner Receivables, Withdrawal Requests & Reconciliation Report.
   */
  getAdminOverview({ status = 'ALL', partnerId = '', limit = 200 } = {}) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    this.ensureSchema();

    const maxLim = Math.min(500, Math.max(10, Number(limit) || 200));
    const cleanStatus = String(status || 'ALL').trim().toUpperCase();
    const cleanPid = String(partnerId || '').trim();

    const where = [];
    const params = [];
    if (cleanStatus && cleanStatus !== 'ALL') {
      where.push('status = ?');
      params.push(cleanStatus);
    }
    if (cleanPid) {
      where.push('partner_id = ?');
      params.push(cleanPid);
    }
    params.push(maxLim);

    const wdSql = `SELECT * FROM partner_withdrawal_requests ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY request_id DESC LIMIT ?`;
    const requests = rowsToArr(db.exec(wdSql, params)).map((r) => this._mapWithdrawalRow(r));

    const ledgerSql = cleanPid
      ? 'SELECT * FROM partner_receivable_ledger WHERE partner_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?'
      : 'SELECT * FROM partner_receivable_ledger ORDER BY created_at DESC, rowid DESC LIMIT ?';
    const ledgerEntries = rowsToArr(db.exec(ledgerSql, cleanPid ? [cleanPid, maxLim] : [maxLim])).map((r) => ({
      entryId: r.entry_id,
      partnerId: r.partner_id,
      partnerName: r.partner_name,
      billId: r.bill_id,
      billNumber: r.bill_number,
      customerId: r.customer_id,
      customerMemberId: r.customer_member_id,
      sourceUsageId: r.source_usage_id,
      entryType: r.entry_type,
      direction: r.direction,
      amount: round2(r.amount),
      balanceAfter: round2(r.balance_after),
      referenceCode: r.reference_code,
      notes: r.notes,
      createdAt: r.created_at,
    }));

    const totalReceivablesAll = round2(
      db.exec("SELECT COALESCE(SUM(amount), 0) FROM partner_receivable_ledger WHERE entry_type = 'CUSTOMER_CENTRAL_WALLET_CREDIT'")[0]?.values?.[0]?.[0] || 0
    );
    const pendingWithdrawalAll = round2(
      db.exec("SELECT COALESCE(SUM(amount), 0) FROM partner_withdrawal_requests WHERE status = 'PENDING'")[0]?.values?.[0]?.[0] || 0
    );
    const approvedWithdrawalAll = round2(
      db.exec("SELECT COALESCE(SUM(amount), 0) FROM partner_withdrawal_requests WHERE status = 'APPROVED'")[0]?.values?.[0]?.[0] || 0
    );
    const paidWithdrawalAll = round2(
      db.exec("SELECT COALESCE(SUM(amount), 0) FROM partner_withdrawal_requests WHERE status = 'PAID'")[0]?.values?.[0]?.[0] || 0
    );
    const availableReceivablesAll = Math.max(
      0,
      round2(totalReceivablesAll - pendingWithdrawalAll - approvedWithdrawalAll - paidWithdrawalAll)
    );

    // Reconciliation check against confirmed customer Central Withdrawal partner bill payments
    let customerConfirmedPartnerBillTotal = 0;
    try {
      customerConfirmedPartnerBillTotal = round2(
        db.exec("SELECT COALESCE(SUM(amount), 0) FROM mg_central_wallet_usage_ledger WHERE usage_type = 'PARTNER_BILL_PAYMENT' AND status = 'CONFIRMED'")[0]?.values?.[0]?.[0] || 0
      );
    } catch (_) {}

    // Per-partner wallet breakdown for all partners who have receivables or requests
    const partnerIdsRes = rowsToArr(
      db.exec(`
        SELECT DISTINCT partner_id FROM (
          SELECT partner_id FROM partner_receivable_ledger
          UNION
          SELECT partner_id FROM partner_withdrawal_requests
        )
      `)
    );
    const partnerWallets = partnerIdsRes.map((pRow) => {
      const p = dbService.getPartnerById(pRow.partner_id);
      const b = this.getPartnerBalances(pRow.partner_id);
      return {
        partnerId: pRow.partner_id,
        partnerCode: p?.partnerCode || pRow.partner_id,
        shopName: p?.shopName || pRow.partner_id,
        ownerName: p?.ownerName || '',
        mobile: p?.mobile || '',
        merchantUpiId: p?.merchantUpiId || '',
        bankName: p?.bankName || '',
        bankAccountNumber: p?.bankAccountNumber || '',
        bankIfscCode: p?.bankIfscCode || '',
        ...b,
      };
    });

    return {
      summary: {
        totalPartnerReceivables: totalReceivablesAll,
        pendingPartnerWithdrawal: pendingWithdrawalAll,
        approvedForPayment: approvedWithdrawalAll,
        paidToPartner: paidWithdrawalAll,
        availablePartnerWithdrawalBalance: availableReceivablesAll,
        pendingRequestsCount: Number(db.exec("SELECT COUNT(*) FROM partner_withdrawal_requests WHERE status = 'PENDING'")[0]?.values?.[0]?.[0] || 0),
        approvedRequestsCount: Number(db.exec("SELECT COUNT(*) FROM partner_withdrawal_requests WHERE status = 'APPROVED'")[0]?.values?.[0]?.[0] || 0),
        customerConfirmedPartnerBillTotal,
        reconciliationVariance: round2(totalReceivablesAll - customerConfirmedPartnerBillTotal),
      },
      partnerWallets,
      requests,
      ledgerEntries,
    };
  },

  _mapWithdrawalRow(r) {
    if (!r) return null;
    return {
      requestId: r.request_id,
      requestCode: r.request_code,
      idempotencyKey: r.idempotency_key,
      partnerId: r.partner_id,
      partnerName: r.partner_name,
      partnerCode: r.partner_code,
      amount: round2(r.amount),
      payoutMethod: r.payout_method,
      accountHolderName: r.account_holder_name || '',
      bankName: r.bank_name || '',
      accountNumber: r.account_number || '',
      ifscCode: r.ifsc_code || '',
      upiId: r.upi_id || '',
      status: r.status,
      paymentReference: r.payment_reference || '',
      adminNotes: r.admin_notes || '',
      rejectionReason: r.rejection_reason || '',
      reviewedBy: r.reviewed_by || '',
      reviewedAt: r.reviewed_at || null,
      paidBy: r.paid_by || '',
      paidAt: r.paid_at || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  },
};
