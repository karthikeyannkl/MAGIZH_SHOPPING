/**
 * MAGIZH SHOPPING V6.6 — Reserved Company Account (MG786369),
 * Per-Batch Membership Wallet Expiry & Latest Plan Expiry Extension Service.
 *
 * Guarantees:
 * - MG786369 (MAGIZH SHOPPING) is strictly a Reserved System Account (NEVER a customer wallet, NEVER withdrawable via member flows).
 * - Membership-origin Shopping Cash & MG Coins are tracked per immutable batch with expiry at 23:59:59.999 on expiry date
 *   (unavailable starting 00:00:00.000 the next day).
 * - Elite (LIFETIME) batches NEVER expire.
 * - Latest Plan Expiry Rule extends ONLY still-unexpired batches; NEVER shortens a longer valid expiry; NEVER revives expired batches.
 * - Referral-origin & Incentive-origin balances remain completely untouched by membership expiry processing.
 * - Expired Shopping Cash (₹) and Expired MG Coins (coin quantity — never rupees) transfer atomically & idempotently to separate
 *   Company Account accounting ledgers (distinct from Company Referral Income Ledger).
 */
import crypto from 'crypto';
import { getDb, persistDatabase } from '../../db.js';
import { hashPassword, verifyPassword, generateCompanyToken } from '../../security.js';

export const COMPANY_MEMBER_ID = 'MG786369';
export const COMPANY_NAME = 'MAGIZH SHOPPING';
export const COMPANY_MOBILE = '9345151709';
export const COMPANY_EMAIL = 'magizhcafee@gmail.com';
export const COMPANY_REFERRAL_LINK_PATH = '/register?ref=MG786369';
export const COMPANY_ACCOUNT_TYPE = 'COMPANY_RESERVED_SYSTEM';

function rowsToArr(res) {
  if (!res || !res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((row) => {
    const obj = {};
    cols.forEach((c, i) => { obj[c] = row[i]; });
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
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

const IST_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata (UTC+05:30)

/**
 * Compute exact calendar-month end-of-day expiry timestamp in Asia/Kolkata (IST, UTC+05:30):
 * - Starter: 3 Calendar Months
 * - Growth:  6 Calendar Months
 * - Premium: 9 Calendar Months
 * - Elite:   Unlimited / Lifetime (returns null)
 *
 * Expiry occurs at 11:59:59.999 PM IST (23:59:59.999+05:30) on the applicable calendar expiry date.
 * At 12:00:00.000 AM IST the following day, nowMs > expiryMs and unused credits expire.
 */
export function computeBatchExpiryIso(creditedAtIso, durationType, durationDays = null, durationMonths = null) {
  const dtType = String(durationType || '').toUpperCase();
  if (dtType === 'LIFETIME') return null;

  const baseDate = creditedAtIso ? new Date(creditedAtIso) : new Date();
  // Project UTC timestamp into Asia/Kolkata wall-clock calendar components
  const istWall = new Date(baseDate.getTime() + IST_OFFSET_MS);
  const istYear = istWall.getUTCFullYear();
  const istMonth = istWall.getUTCMonth(); // 0-11
  const istDay = istWall.getUTCDate();

  let calendarMonths = durationMonths !== null && durationMonths !== undefined && Number(durationMonths) > 0
    ? Math.floor(Number(durationMonths))
    : null;
  if (calendarMonths === null) {
    const monthMatch = dtType.match(/^(\d+)_MONTHS?$/);
    if (monthMatch) {
      calendarMonths = Math.floor(Number(monthMatch[1]));
    } else if (dtType === '1_YEAR') {
      calendarMonths = 12;
    } else if (dtType === '2_YEARS') {
      calendarMonths = 24;
    } else if (dtType === 'CUSTOM' && Number(durationDays) === 270) {
      calendarMonths = 9;
    }
  }

  let targetYear = istYear;
  let targetMonth = istMonth;
  let targetDay = istDay;

  if (calendarMonths !== null) {
    const totalMonths = istYear * 12 + istMonth + calendarMonths;
    targetYear = Math.floor(totalMonths / 12);
    targetMonth = totalMonths % 12;
    // Clamp day to last valid calendar day of target month (e.g., Jan 31 + 3M -> Apr 30)
    const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
    targetDay = Math.min(istDay, maxDayInTargetMonth);
  } else {
    const days = durationDays !== null && durationDays !== undefined ? Number(durationDays) : null;
    if (days === null || Number.isNaN(days) || days <= 0) return null;
    const shifted = new Date(Date.UTC(istYear, istMonth, istDay + Math.floor(days)));
    targetYear = shifted.getUTCFullYear();
    targetMonth = shifted.getUTCMonth();
    targetDay = shifted.getUTCDate();
  }

  // Exact 23:59:59.999 Asia/Kolkata converted back to canonical UTC ISO string
  const endOfIstDayUtcMs = Date.UTC(targetYear, targetMonth, targetDay, 23, 59, 59, 999) - IST_OFFSET_MS;
  return new Date(endOfIstDayUtcMs).toISOString();
}

export const mgCompanyAndExpiryService = {
  COMPANY_MEMBER_ID,
  COMPANY_NAME,
  COMPANY_MOBILE,
  COMPANY_EMAIL,
  COMPANY_REFERRAL_LINK_PATH,

  isReservedCompanyAccount(memberId) {
    if (!memberId) return false;
    return String(memberId).trim().toUpperCase() === COMPANY_MEMBER_ID;
  },

  isReservedCompanyContact(mobile = '', email = '') {
    const cleanMobile = String(mobile || '').replace(/\D/g, '').slice(-10);
    const cleanEmail = String(email || '').trim().toLowerCase();
    return (
      (cleanMobile && cleanMobile === COMPANY_MOBILE) ||
      (cleanEmail && cleanEmail === COMPANY_EMAIL)
    );
  },

  ensureCompanyAccount() {
    const db = getDb();
    if (!db) return null;
    const existing = rowToObj(
      db.exec('SELECT * FROM mg_company_accounts WHERE UPPER(company_member_id) = ?', [COMPANY_MEMBER_ID]),
      0
    );
    if (existing) {
      return existing;
    }
    const nowIso = new Date().toISOString();
    try {
      db.run(`
        INSERT OR IGNORE INTO mg_company_accounts (
          company_member_id, company_name, account_type,
          mobile, email, referral_code, referral_link_path,
          is_system_account, is_root_sponsor, is_permanent,
          is_withdrawable_via_member_flow, allow_customer_purchase,
          status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 0, 0, 'ACTIVE', ?, ?, ?)
      `, [
        COMPANY_MEMBER_ID,
        COMPANY_NAME,
        COMPANY_ACCOUNT_TYPE,
        COMPANY_MOBILE,
        COMPANY_EMAIL,
        COMPANY_MEMBER_ID,
        COMPANY_REFERRAL_LINK_PATH,
        'Permanent Reserved Company Root Account (MG786369) for MAGIZH SHOPPING.',
        nowIso,
        nowIso
      ]);
    } catch (_) {
      db.run(`
        INSERT OR IGNORE INTO mg_company_accounts (
          company_member_id, company_name, account_type,
          is_system_account, is_withdrawable_via_member_flow, status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, 1, 0, 'ACTIVE', ?, ?, ?)
      `, [
        COMPANY_MEMBER_ID,
        COMPANY_NAME,
        COMPANY_ACCOUNT_TYPE,
        'Permanent Reserved Company Root Account (MG786369) for MAGIZH SHOPPING.',
        nowIso,
        nowIso
      ]);
    }
    return rowToObj(db.exec('SELECT * FROM mg_company_accounts WHERE UPPER(company_member_id) = ?', [COMPANY_MEMBER_ID]), 0);
  },

  /**
   * Record an immutable Membership-origin credit batch (Shopping Cash or MG Coin).
   * Strictly idempotent via idempotency_key. Never records referral or incentive credits here.
   */
  recordMembershipCreditBatch({
    memberId,
    planId,
    planCode = '',
    planName = '',
    enrollmentId,
    walletType,
    creditOrigin = 'MEMBERSHIP_ACTIVATION',
    amount,
    creditedAt = null,
    durationType = '3_MONTHS',
    durationDays = null,
    durationMonths = null,
    idempotencyKey = null,
    inTransaction = false,
  }) {
    const db = getDb();
    if (!db) return null;

    const cleanAmt = round2(amount);
    if (cleanAmt <= 0) return null;
    if (walletType !== 'SHOPPING_CASH' && walletType !== 'MG_COIN') {
      throw new Error(`Invalid membership batch walletType: ${walletType}`);
    }

    const cleanMemberId = String(memberId).trim().toUpperCase();
    const nowIso = creditedAt || new Date().toISOString();
    const isLifetime = String(durationType || '').toUpperCase() === 'LIFETIME' ? 1 : 0;
    const expiresAt = isLifetime ? null : computeBatchExpiryIso(nowIso, durationType, durationDays, durationMonths);
    const idemKey = idempotencyKey || `MCB:${cleanMemberId}:${planId}:${enrollmentId}:${walletType}:${creditOrigin}`;

    const existing = rowToObj(
      db.exec('SELECT * FROM mg_membership_credit_batches WHERE idempotency_key = ?', [idemKey]),
      0
    );
    if (existing) {
      return { created: false, duplicatePrevented: true, batch: existing };
    }

    const batchCode = genCode(walletType === 'SHOPPING_CASH' ? 'MCB-SC' : 'MCB-MC');

    db.run(`
      INSERT INTO mg_membership_credit_batches (
        batch_code, idempotency_key, member_id, plan_id, plan_code, plan_name,
        enrollment_id, wallet_type, credit_origin,
        original_amount, used_amount, expired_amount, remaining_amount,
        credited_at, original_expires_at, effective_expires_at, is_lifetime,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.0, 0.0, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
    `, [
      batchCode, idemKey, cleanMemberId, planId, String(planCode || '').toUpperCase(), planName || planId,
      String(enrollmentId || ''), walletType, creditOrigin,
      cleanAmt, cleanAmt,
      nowIso, expiresAt, expiresAt, isLifetime,
      nowIso, nowIso
    ]);

    if (!inTransaction) persistDatabase();

    const created = rowToObj(
      db.exec('SELECT * FROM mg_membership_credit_batches WHERE batch_code = ?', [batchCode]),
      0
    );
    return { created: true, duplicatePrevented: false, batch: created };
  },

  /**
   * Approved Latest Plan Expiry Rule:
   * When a member activates a new Plan:
   * 1. First finalize any already-expired batches so expired credits are NEVER revived!
   * 2. Extend ONLY still-ACTIVE unexpired batches whose current effective_expires_at is earlier
   *    than the new Plan's expiry (or upgrade to LIFETIME if the new Plan is Elite LIFETIME).
   * 3. A shorter new Plan NEVER shortens a longer existing valid expiry.
   */
  extendUnexpiredBatchesOnPlanActivation({
    memberId,
    newPlanId,
    newDurationType,
    newDurationDays = null,
    newDurationMonths = null,
    activatedAt = null,
    inTransaction = false,
  }) {
    const db = getDb();
    if (!db || !memberId) return { extendedCount: 0, expiredBeforeExtension: 0 };

    const cleanMemberId = String(memberId).trim().toUpperCase();
    const nowIso = activatedAt || new Date().toISOString();

    // Step 1: Finalize any already-expired batches BEFORE extending — guarantees expired credits are NEVER revived!
    const preExpiry = this.processExpiredBatches({
      memberId: cleanMemberId,
      nowOverride: nowIso,
      processedBy: 'System:PreActivationExpiryCheck',
      inTransaction,
    });

    const isNewLifetime = String(newDurationType || '').toUpperCase() === 'LIFETIME';
    const newExpiresAt = isNewLifetime ? null : computeBatchExpiryIso(nowIso, newDurationType, newDurationDays, newDurationMonths);
    const newExpMs = newExpiresAt ? new Date(newExpiresAt).getTime() : null;

    const activeBatches = rowsToArr(
      db.exec(
        "SELECT * FROM mg_membership_credit_batches WHERE UPPER(member_id) = ? AND status = 'ACTIVE' AND remaining_amount > 0 AND is_lifetime = 0",
        [cleanMemberId]
      )
    );

    let extendedCount = 0;
    for (const b of activeBatches) {
      if (isNewLifetime) {
        // Elite Lifetime extends all still-valid unexpired membership batches to Lifetime (no expiry)
        db.run(`
          UPDATE mg_membership_credit_batches
          SET effective_expires_at = NULL,
              is_lifetime = 1,
              extended_by_plan_id = ?,
              extended_at = ?,
              updated_at = ?
          WHERE batch_id = ?
        `, [newPlanId, nowIso, nowIso, b.batch_id]);
        extendedCount++;
      } else if (newExpMs && b.effective_expires_at) {
        const curExpMs = new Date(b.effective_expires_at).getTime();
        // STRICT RULE: Only extend forward; NEVER shorten an existing longer valid expiry!
        if (newExpMs > curExpMs) {
          db.run(`
            UPDATE mg_membership_credit_batches
            SET effective_expires_at = ?,
                extended_by_plan_id = ?,
                extended_at = ?,
                updated_at = ?
            WHERE batch_id = ?
          `, [newExpiresAt, newPlanId, nowIso, nowIso, b.batch_id]);
          extendedCount++;
        }
      }
    }

    if (!inTransaction && extendedCount > 0) persistDatabase();

    return {
      extendedCount,
      newExpiresAt,
      isNewLifetime,
      expiredBeforeExtension: preExpiry.expiredBatchesCount || 0,
    };
  },

  /**
   * Consume active membership credit batches in FIFO order (earliest expiring first, lifetime last)
   * whenever a member spends Shopping Cash or MG Coins at checkout.
   * Ensures already-used amounts are NEVER expired later!
   */
  consumeBatchesFifoOnCheckout({ memberId, walletType, amount, inTransaction = false }) {
    const db = getDb();
    if (!db || !memberId) return { consumedFromBatches: 0, remainingNonBatch: round2(amount) };

    const cleanMemberId = String(memberId).trim().toUpperCase();
    let toConsume = round2(amount);
    if (toConsume <= 0) return { consumedFromBatches: 0, remainingNonBatch: 0 };

    const nowIso = new Date().toISOString();
    // Order: earliest expiring non-lifetime batches first, then lifetime batches last
    const activeBatches = rowsToArr(db.exec(`
      SELECT * FROM mg_membership_credit_batches
      WHERE UPPER(member_id) = ?
        AND wallet_type = ?
        AND status = 'ACTIVE'
        AND remaining_amount > 0
      ORDER BY is_lifetime ASC, COALESCE(effective_expires_at, '9999-12-31T23:59:59.999Z') ASC, batch_id ASC
    `, [cleanMemberId, walletType]));

    let consumedTotal = 0;
    for (const b of activeBatches) {
      if (toConsume <= 0) break;
      const avail = round2(b.remaining_amount);
      if (avail <= 0) continue;
      const take = round2(Math.min(avail, toConsume));
      const newUsed = round2(Number(b.used_amount || 0) + take);
      const newRem = round2(Math.max(0, avail - take));
      const newStatus = newRem <= 0 ? 'FULLY_USED' : 'ACTIVE';

      db.run(`
        UPDATE mg_membership_credit_batches
        SET used_amount = ?, remaining_amount = ?, status = ?, updated_at = ?
        WHERE batch_id = ?
      `, [newUsed, newRem, newStatus, nowIso, b.batch_id]);

      consumedTotal = round2(consumedTotal + take);
      toConsume = round2(toConsume - take);
    }

    if (!inTransaction && consumedTotal > 0) persistDatabase();
    return { consumedFromBatches: consumedTotal, remainingNonBatch: toConsume };
  },

  /**
   * Atomic, Idempotent Membership Wallet Expiry Processor (Corrections 4 & 6):
   * - Processes ONLY active non-lifetime membership-origin batches whose effective_expires_at < nowIso
   *   (valid until 11:59:59.999 PM on expiry date; expired starting 12:00:00 AM next day).
   * - Deducts ONLY the batch's unused remaining_amount from the member's wallet (NEVER zeroes referral/incentive balances!).
   * - Transfers expired Shopping Cash (₹) to mg_company_expired_shopping_cash_ledger (MG786369).
   * - Transfers expired MG Coins (coin quantity, NOT rupees) to mg_company_expired_mg_coin_ledger (MG786369).
   * - Strictly idempotent: duplicate runs NEVER expire already-used or already-expired amounts twice.
   */
  processExpiredBatches({ memberId = null, nowOverride = null, processedBy = 'System', inTransaction = false } = {}) {
    const db = getDb();
    if (!db) {
      return { expiredBatchesCount: 0, expiredShoppingCashTotal: 0, expiredMgCoinsTotal: 0, entries: [] };
    }

    this.ensureCompanyAccount();
    const nowDate = nowOverride ? new Date(nowOverride) : new Date();
    const nowIso = nowDate.toISOString();
    const nowMs = nowDate.getTime();

    const params = [];
    let sql = `
      SELECT * FROM mg_membership_credit_batches
      WHERE status = 'ACTIVE'
        AND is_lifetime = 0
        AND effective_expires_at IS NOT NULL
        AND remaining_amount > 0
    `;
    if (memberId) {
      sql += ' AND UPPER(member_id) = ?';
      params.push(String(memberId).trim().toUpperCase());
    }
    sql += ' ORDER BY effective_expires_at ASC, batch_id ASC';

    const candidates = rowsToArr(db.exec(sql, params));
    const dueBatches = candidates.filter((b) => {
      const expMs = new Date(b.effective_expires_at).getTime();
      return Number.isFinite(expMs) && nowMs > expMs;
    });

    if (dueBatches.length === 0) {
      return { expiredBatchesCount: 0, expiredShoppingCashTotal: 0, expiredMgCoinsTotal: 0, entries: [] };
    }

    let expiredScTotal = 0;
    let expiredMcTotal = 0;
    const processedEntries = [];

    if (!inTransaction) db.run('BEGIN TRANSACTION');
    try {
      for (const b of dueBatches) {
        const expireAmt = round2(b.remaining_amount);
        if (expireAmt <= 0) continue;

        const cleanMid = String(b.member_id).trim().toUpperCase();
        const isSc = b.wallet_type === 'SHOPPING_CASH';
        const idemKey = `EXPIRY-XFER:${b.batch_code}`;
        const ledgerTable = isSc
          ? 'mg_company_expired_shopping_cash_ledger'
          : 'mg_company_expired_mg_coin_ledger';

        // Strict idempotency check
        const dup = db.exec(`SELECT entry_id FROM ${ledgerTable} WHERE idempotency_key = ?`, [idemKey]);
        if (dup[0] && dup[0].values[0]) {
          // Ensure batch is marked EXPIRED without double debit
          db.run(
            "UPDATE mg_membership_credit_batches SET status = 'EXPIRED', remaining_amount = 0.0, updated_at = ? WHERE batch_id = ?",
            [nowIso, b.batch_id]
          );
          continue;
        }

        const txCode = genCode(isSc ? 'COMP-EXP-SC' : 'COMP-EXP-MC');
        const col = isSc ? 'shopping_cash_balance' : 'mg_coin_balance';

        // Deduct ONLY this expired batch's unused remaining amount from member wallet (never wipes referral/incentive balances!)
        const wRes = db.exec(`SELECT ${col} FROM mg_unified_wallets WHERE UPPER(member_id) = ?`, [cleanMid]);
        const curWalletBal = Number(wRes[0]?.values?.[0]?.[0] || 0);
        const actualDeduct = round2(Math.min(curWalletBal, expireAmt));
        const balAfter = round2(Math.max(0, curWalletBal - actualDeduct));

        if (wRes[0] && wRes[0].values[0]) {
          db.run(`UPDATE mg_unified_wallets SET ${col} = ?, updated_at = ? WHERE UPPER(member_id) = ?`, [
            balAfter, nowIso, cleanMid
          ]);
        }

        // Immutable member wallet debit ledger entry
        db.run(`
          INSERT INTO mg_unified_wallet_transactions (
            member_id, wallet_type, type, category, amount, balance_after,
            reference_id, description, plan_id, created_at
          ) VALUES (?, ?, 'DEBIT', 'MEMBERSHIP_CREDIT_EXPIRED', ?, ?, ?, ?, ?, ?)
        `, [
          cleanMid,
          b.wallet_type,
          expireAmt,
          balAfter,
          txCode,
          `[${b.plan_name || b.plan_code}] Membership ${isSc ? `Shopping Cash (₹${expireAmt})` : `MG Coins (${expireAmt} Coins)`} expired after ${b.effective_expires_at.slice(0, 10)} (Batch ${b.batch_code})`,
          b.plan_id,
          nowIso
        ]);
        const memberWalletTxId = db.exec('SELECT last_insert_rowid()')[0]?.values?.[0]?.[0] || null;

        // Mark batch EXPIRED (permanently — never revived!)
        db.run(`
          UPDATE mg_membership_credit_batches
          SET expired_amount = ?,
              remaining_amount = 0.0,
              status = 'EXPIRED',
              expired_at = ?,
              expiry_tx_id = ?,
              updated_at = ?
          WHERE batch_id = ?
        `, [expireAmt, nowIso, txCode, nowIso, b.batch_id]);

        // Transfer unused expired amount to Company Account MG786369's separate expiry accounting ledger
        if (isSc) {
          db.run(`
            INSERT INTO mg_company_expired_shopping_cash_ledger (
              tx_code, idempotency_key, company_member_id, batch_id, batch_code,
              member_id, plan_id, plan_code, plan_name, enrollment_id,
              original_credit, redeemed_amount, expired_amount,
              expiry_date, processed_at, member_wallet_tx_id, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `, [
            txCode, idemKey, COMPANY_MEMBER_ID, b.batch_id, b.batch_code,
            cleanMid, b.plan_id, b.plan_code, b.plan_name, b.enrollment_id,
            round2(b.original_amount), round2(b.used_amount), expireAmt,
            b.effective_expires_at, nowIso, memberWalletTxId,
            `Unused membership Shopping Cash expired (${processedBy}); accounting transfer to Company Account ${COMPANY_MEMBER_ID}.`
          ]);
          expiredScTotal = round2(expiredScTotal + expireAmt);
        } else {
          db.run(`
            INSERT INTO mg_company_expired_mg_coin_ledger (
              tx_code, idempotency_key, company_member_id, batch_id, batch_code,
              member_id, plan_id, plan_code, plan_name, enrollment_id,
              original_coins, redeemed_coins, expired_coins,
              expiry_date, processed_at, member_wallet_tx_id, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `, [
            txCode, idemKey, COMPANY_MEMBER_ID, b.batch_id, b.batch_code,
            cleanMid, b.plan_id, b.plan_code, b.plan_name, b.enrollment_id,
            round2(b.original_amount), round2(b.used_amount), expireAmt,
            b.effective_expires_at, nowIso, memberWalletTxId,
            `Unused membership MG Coins expired (${processedBy}); coin quantity accounting transfer to Company Account ${COMPANY_MEMBER_ID} (not rupees).`
          ]);
          expiredMcTotal = round2(expiredMcTotal + expireAmt);
        }

        processedEntries.push({
          txCode,
          batchCode: b.batch_code,
          memberId: cleanMid,
          planId: b.plan_id,
          planName: b.plan_name,
          walletType: b.wallet_type,
          originalAmount: round2(b.original_amount),
          usedAmount: round2(b.used_amount),
          expiredAmount: expireAmt,
          expiryDate: b.effective_expires_at,
          companyMemberId: COMPANY_MEMBER_ID,
        });
      }

      if (!inTransaction) {
        db.run('COMMIT');
        persistDatabase();
      }
      return {
        expiredBatchesCount: processedEntries.length,
        expiredShoppingCashTotal: expiredScTotal,
        expiredMgCoinsTotal: expiredMcTotal,
        entries: processedEntries,
      };
    } catch (err) {
      if (!inTransaction) {
        try { db.run('ROLLBACK'); } catch (_) {}
      }
      throw err;
    }
  },

  /**
   * Atomically & idempotently route unallocated / ineligible sponsor referral income
   * strictly to Company Account MG786369's separate Company Referral Income Ledger.
   */
  recordCompanyRoutedReferral({
    sourceTxId,
    sourceEventType = 'PLAN_ACTIVATION',
    downlineMemberId,
    ineligibleSponsorId = null,
    blockingMemberId = null,
    uplinePosition = null,
    planId,
    planCode = '',
    planName = '',
    referralLevel,
    eligibleBaseAmount,
    commissionPercent,
    amount,
    routingReason,
    idempotencyKey,
    createdAt = null,
    inTransaction = false,
  }) {
    const db = getDb();
    if (!db) return null;
    const cleanAmt = round2(amount);
    if (cleanAmt <= 0) return null;

    this.ensureCompanyAccount();
    const posNum = Number(uplinePosition || referralLevel || 1);
    const idemKey = idempotencyKey || `COMP-REF:${sourceTxId}:${planId}:U${posNum}`;
    const existing = rowToObj(
      db.exec('SELECT * FROM mg_company_referral_ledger WHERE idempotency_key = ?', [idemKey]),
      0
    );
    if (existing) {
      return { routed: false, duplicatePrevented: true, entry: existing };
    }

    const txCode = genCode('COMP-REF');
    const nowIso = createdAt || new Date().toISOString();
    const cleanIneligible = ineligibleSponsorId ? String(ineligibleSponsorId).trim().toUpperCase() : null;
    const cleanBlocking = blockingMemberId ? String(blockingMemberId).trim().toUpperCase() : cleanIneligible;

    db.run(`
      INSERT INTO mg_company_referral_ledger (
        tx_code, idempotency_key, company_member_id,
        source_tx_id, source_event_type, downline_member_id, ineligible_sponsor_id,
        plan_id, plan_code, plan_name, referral_level, upline_position, blocking_member_id,
        eligible_base_amount, commission_percent, amount, routing_reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      txCode, idemKey, COMPANY_MEMBER_ID,
      String(sourceTxId), sourceEventType,
      String(downlineMemberId || '').trim().toUpperCase(),
      cleanIneligible,
      planId, String(planCode || '').toUpperCase(), planName || planId,
      Number(referralLevel || posNum),
      posNum,
      cleanBlocking,
      round2(eligibleBaseAmount), Number(commissionPercent || 0),
      cleanAmt, String(routingReason || 'Sponsor not eligible for downline plan'),
      nowIso
    ]);

    if (!inTransaction) persistDatabase();

    const entry = rowToObj(
      db.exec('SELECT * FROM mg_company_referral_ledger WHERE tx_code = ?', [txCode]),
      0
    );
    return { routed: true, duplicatePrevented: false, entry };
  },

  /**
   * Atomically & idempotently route unallocated / ineligible sponsor upgrade allocations
   * strictly to Company Account MG786369's dedicated Company Upgrade Allocation Ledger
   * (mg_company_upgrade_ledger — strictly separate from Referral Ledger and customer wallets).
   * Records ONE row per ineligible enabled Upline position (U1..U5) with exact position & blocking ID.
   */
  recordCompanyRoutedUpgradeAllocation({
    sourceTxId,
    sourceEventType = 'LEVEL_UPGRADE_SHOPPING_CASH',
    downlineMemberId,
    ineligibleSponsorId = null,
    blockingMemberId = null,
    uplinePosition = 1,
    planId,
    planCode = '',
    planName = '',
    targetLevel = 2,
    eligibleBaseAmount = 0,
    commissionPercent = 0,
    amount = 0,
    routingReason = '',
    idempotencyKey = null,
    createdAt = null,
    inTransaction = false,
  }) {
    const db = getDb();
    if (!db) return null;
    const cleanAmt = round2(amount);
    if (cleanAmt <= 0) return null;

    this.ensureCompanyAccount();
    const posNum = Math.max(1, Math.min(5, Number(uplinePosition || 1)));
    const idemKey = idempotencyKey || `COMP-UPG:${sourceTxId}:${planId}:L${targetLevel}:U${posNum}`;
    const existing = rowToObj(
      db.exec('SELECT * FROM mg_company_upgrade_ledger WHERE idempotency_key = ?', [idemKey]),
      0
    );
    if (existing) {
      return { routed: false, duplicatePrevented: true, entry: existing };
    }

    const txCode = genCode('COMP-UPG');
    const nowIso = createdAt || new Date().toISOString();
    const cleanIneligible = ineligibleSponsorId ? String(ineligibleSponsorId).trim().toUpperCase() : null;
    const cleanBlocking = blockingMemberId ? String(blockingMemberId).trim().toUpperCase() : cleanIneligible;

    db.run(`
      INSERT INTO mg_company_upgrade_ledger (
        tx_code, idempotency_key, company_member_id,
        source_tx_id, source_event_type, downline_member_id, ineligible_sponsor_id,
        plan_id, plan_code, plan_name, target_level, upline_position, blocking_member_id,
        eligible_base_amount, commission_percent, amount, routing_reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      txCode, idemKey, COMPANY_MEMBER_ID,
      String(sourceTxId), sourceEventType,
      String(downlineMemberId || '').trim().toUpperCase(),
      cleanIneligible,
      planId || 'PLAN_STARTER_1100',
      String(planCode || '').toUpperCase(),
      planName || planId || 'Starter',
      Number(targetLevel || 2),
      posNum,
      cleanBlocking,
      round2(eligibleBaseAmount),
      Number(commissionPercent || 0),
      cleanAmt,
      String(routingReason || 'Sponsor not eligible for upgrade level allocation'),
      nowIso
    ]);

    if (!inTransaction) persistDatabase();

    const entry = rowToObj(
      db.exec('SELECT * FROM mg_company_upgrade_ledger WHERE tx_code = ?', [txCode]),
      0
    );
    return { routed: true, duplicatePrevented: false, entry };
  },

  /**
   * Direct Referral Tree under Permanent Company Root Account MG786369
   */
  getCompanyDirectReferralTree({ limit = 200 } = {}) {
    const db = getDb();
    if (!db) return { totalDirectMembers: 0, activeDirectMembers: 0, pendingDirectMembers: 0, members: [] };
    const lim = Math.max(1, Math.min(500, Number(limit) || 200));

    const summaryRow = rowToObj(db.exec(`
      SELECT
        COUNT(*) AS total_cnt,
        SUM(CASE WHEN UPPER(COALESCE(membership_status, '')) = 'ACTIVE' THEN 1 ELSE 0 END) AS active_cnt
      FROM mg_members
      WHERE UPPER(COALESCE(sponsor_id, '')) = ?
        AND UPPER(member_id) NOT IN ('MG00000', ?)
    `, [COMPANY_MEMBER_ID, COMPANY_MEMBER_ID]), 0) || { total_cnt: 0, active_cnt: 0 };

    const members = rowsToArr(db.exec(`
      SELECT
        m.member_id,
        m.name,
        m.phone,
        m.email,
        m.sponsor_id,
        m.membership_status,
        m.mg_level,
        m.created_at,
        (
          SELECT COUNT(*)
          FROM mg_member_plan_enrollments e
          WHERE UPPER(e.member_id) = UPPER(m.member_id)
            AND e.enrollment_status IN ('ACTIVE', 'GRACE_PERIOD')
        ) AS active_plan_count,
        (
          SELECT COUNT(*)
          FROM mg_members d
          WHERE UPPER(COALESCE(d.sponsor_id, '')) = UPPER(m.member_id)
        ) AS sub_direct_count
      FROM mg_members m
      WHERE UPPER(COALESCE(m.sponsor_id, '')) = ?
        AND UPPER(m.member_id) NOT IN ('MG00000', ?)
      ORDER BY m.created_at DESC
      LIMIT ?
    `, [COMPANY_MEMBER_ID, COMPANY_MEMBER_ID, lim]));

    const totalDirectMembers = Number(summaryRow.total_cnt || 0);
    const activeDirectMembers = Number(summaryRow.active_cnt || 0);
    return {
      totalDirectMembers,
      activeDirectMembers,
      pendingDirectMembers: Math.max(0, totalDirectMembers - activeDirectMembers),
      members,
    };
  },

  /**
   * Member-facing active & expired membership credit batch summary (for wallet/dashboard transparency)
   */
  getMemberCreditBatches(memberId) {
    const db = getDb();
    if (!db || !memberId) return [];
    const cleanMid = String(memberId).trim().toUpperCase();
    // Run automatic expiry sweep for this member before returning live batches
    this.processExpiredBatches({ memberId: cleanMid, processedBy: 'System:BatchRead' });
    return rowsToArr(db.exec(`
      SELECT * FROM mg_membership_credit_batches
      WHERE UPPER(member_id) = ?
      ORDER BY CASE status WHEN 'ACTIVE' THEN 1 WHEN 'FULLY_USED' THEN 2 ELSE 3 END,
               COALESCE(effective_expires_at, '9999-12-31') ASC, batch_id DESC
    `, [cleanMid]));
  },

  /**
   * Comprehensive Admin Company Account Report (MG786369)
   * Filters: planId, memberId, startDate (YYYY-MM-DD), endDate (YYYY-MM-DD)
   */
  getCompanyAccountReport({ planId = 'ALL', memberId = '', startDate = '', endDate = '', limit = 200 } = {}) {
    const db = getDb();
    if (!db) return null;

    this.ensureCompanyAccount();
    // Ensure any newly due expiries are settled before reporting
    this.processExpiredBatches({ processedBy: 'System:AdminReportRead' });

    const account = rowToObj(
      db.exec('SELECT * FROM mg_company_accounts WHERE company_member_id = ?', [COMPANY_MEMBER_ID]),
      0
    );

    const cleanPlan = planId && planId !== 'ALL' ? String(planId).trim() : null;
    const cleanMember = memberId ? String(memberId).trim().toUpperCase() : null;
    const cleanStart = startDate ? `${String(startDate).trim().slice(0, 10)}T00:00:00.000Z` : null;
    const cleanEnd = endDate ? `${String(endDate).trim().slice(0, 10)}T23:59:59.999Z` : null;
    const lim = Math.max(1, Math.min(500, Number(limit) || 200));

    const buildFilter = (dateCol, memberCol) => {
      const clauses = ['1=1'];
      const params = [];
      if (cleanPlan) { clauses.push('plan_id = ?'); params.push(cleanPlan); }
      if (cleanMember) { clauses.push(`UPPER(${memberCol}) LIKE ?`); params.push(`%${cleanMember}%`); }
      if (cleanStart) { clauses.push(`${dateCol} >= ?`); params.push(cleanStart); }
      if (cleanEnd) { clauses.push(`${dateCol} <= ?`); params.push(cleanEnd); }
      return { where: clauses.join(' AND '), params };
    };

    // 1. Company Referral Income Ledger (strictly Referral Income)
    const refF = buildFilter('created_at', 'downline_member_id');
    const referralRows = rowsToArr(db.exec(`
      SELECT * FROM mg_company_referral_ledger
      WHERE ${refF.where}
      ORDER BY entry_id DESC LIMIT ?
    `, [...refF.params, lim]));
    const refSummaryRow = rowToObj(db.exec(`
      SELECT COUNT(*) AS tx_count, COALESCE(SUM(amount), 0) AS total_amount
      FROM mg_company_referral_ledger
      WHERE ${refF.where}
    `, refF.params), 0) || { tx_count: 0, total_amount: 0 };

    // 1b. Company Upgrade Allocation Ledger (strictly separate table mg_company_upgrade_ledger)
    let upgradeRows = [];
    let upgSummaryRow = { tx_count: 0, total_amount: 0 };
    try {
      const upgF = buildFilter('created_at', 'downline_member_id');
      upgradeRows = rowsToArr(db.exec(`
        SELECT * FROM mg_company_upgrade_ledger
        WHERE ${upgF.where}
        ORDER BY entry_id DESC LIMIT ?
      `, [...upgF.params, lim]));
      upgSummaryRow = rowToObj(db.exec(`
        SELECT COUNT(*) AS tx_count, COALESCE(SUM(amount), 0) AS total_amount
        FROM mg_company_upgrade_ledger
        WHERE ${upgF.where}
      `, upgF.params), 0) || { tx_count: 0, total_amount: 0 };
    } catch (_) {}

    // 1c. Company Direct Referral Tree under Permanent Root MG786369
    const directReferralTree = this.getCompanyDirectReferralTree({ limit: lim });

    // 2. Company Expired Shopping Cash Ledger (₹)
    const scF = buildFilter('processed_at', 'member_id');
    const expiredScRows = rowsToArr(db.exec(`
      SELECT * FROM mg_company_expired_shopping_cash_ledger
      WHERE ${scF.where}
      ORDER BY entry_id DESC LIMIT ?
    `, [...scF.params, lim]));
    const scSummaryRow = rowToObj(db.exec(`
      SELECT COUNT(*) AS tx_count, COUNT(DISTINCT UPPER(member_id)) AS unique_members,
             COALESCE(SUM(expired_amount), 0) AS total_expired_rupees,
             COALESCE(SUM(original_credit), 0) AS total_original_rupees,
             COALESCE(SUM(redeemed_amount), 0) AS total_redeemed_rupees
      FROM mg_company_expired_shopping_cash_ledger
      WHERE ${scF.where}
    `, scF.params), 0) || { tx_count: 0, unique_members: 0, total_expired_rupees: 0 };

    // 3. Company Expired MG Coin Ledger (Coins — strictly quantity, NOT rupees)
    const mcF = buildFilter('processed_at', 'member_id');
    const expiredMcRows = rowsToArr(db.exec(`
      SELECT * FROM mg_company_expired_mg_coin_ledger
      WHERE ${mcF.where}
      ORDER BY entry_id DESC LIMIT ?
    `, [...mcF.params, lim]));
    const mcSummaryRow = rowToObj(db.exec(`
      SELECT COUNT(*) AS tx_count, COUNT(DISTINCT UPPER(member_id)) AS unique_members,
             COALESCE(SUM(expired_coins), 0) AS total_expired_coins,
             COALESCE(SUM(original_coins), 0) AS total_original_coins,
             COALESCE(SUM(redeemed_coins), 0) AS total_redeemed_coins
      FROM mg_company_expired_mg_coin_ledger
      WHERE ${mcF.where}
    `, mcF.params), 0) || { tx_count: 0, unique_members: 0, total_expired_coins: 0 };

    // 4. Combined Unique Members with Expired Credits & Total Expiry Transactions
    const uniqueExpMemberSet = new Set([
      ...expiredScRows.map((r) => String(r.member_id || '').toUpperCase()),
      ...expiredMcRows.map((r) => String(r.member_id || '').toUpperCase()),
    ]);

    // 5. Plan-Wise Expiry Summary
    const planMap = new Map();
    const ensurePlanBucket = (pid, pcode, pname) => {
      if (!planMap.has(pid)) {
        planMap.set(pid, {
          planId: pid,
          planCode: pcode || pid,
          planName: pname || pid,
          expiredShoppingCashRupees: 0,
          expiredMgCoinsQuantity: 0,
          shoppingCashExpiryCount: 0,
          mgCoinExpiryCount: 0,
          totalExpiryTransactions: 0,
          uniqueMembersSet: new Set(),
        });
      }
      return planMap.get(pid);
    };
    for (const r of expiredScRows) {
      const b = ensurePlanBucket(r.plan_id, r.plan_code, r.plan_name);
      b.expiredShoppingCashRupees = round2(b.expiredShoppingCashRupees + Number(r.expired_amount || 0));
      b.shoppingCashExpiryCount++;
      b.totalExpiryTransactions++;
      b.uniqueMembersSet.add(String(r.member_id || '').toUpperCase());
    }
    for (const r of expiredMcRows) {
      const b = ensurePlanBucket(r.plan_id, r.plan_code, r.plan_name);
      b.expiredMgCoinsQuantity = round2(b.expiredMgCoinsQuantity + Number(r.expired_coins || 0));
      b.mgCoinExpiryCount++;
      b.totalExpiryTransactions++;
      b.uniqueMembersSet.add(String(r.member_id || '').toUpperCase());
    }
    const planWiseExpirySummary = Array.from(planMap.values()).map((b) => ({
      planId: b.planId,
      planCode: b.planCode,
      planName: b.planName,
      expiredShoppingCashRupees: b.expiredShoppingCashRupees,
      expiredMgCoinsQuantity: b.expiredMgCoinsQuantity,
      shoppingCashExpiryCount: b.shoppingCashExpiryCount,
      mgCoinExpiryCount: b.mgCoinExpiryCount,
      totalExpiryTransactions: b.totalExpiryTransactions,
      membersAffected: b.uniqueMembersSet.size,
    }));

    // 6. Date-Wise Expiry Summary
    const dateMap = new Map();
    const ensureDateBucket = (dayStr) => {
      if (!dateMap.has(dayStr)) {
        dateMap.set(dayStr, {
          date: dayStr,
          expiredShoppingCashRupees: 0,
          expiredMgCoinsQuantity: 0,
          expiryTransactions: 0,
          uniqueMembersSet: new Set(),
        });
      }
      return dateMap.get(dayStr);
    };
    for (const r of expiredScRows) {
      const d = String(r.processed_at || '').slice(0, 10) || 'Unknown';
      const b = ensureDateBucket(d);
      b.expiredShoppingCashRupees = round2(b.expiredShoppingCashRupees + Number(r.expired_amount || 0));
      b.expiryTransactions++;
      b.uniqueMembersSet.add(String(r.member_id || '').toUpperCase());
    }
    for (const r of expiredMcRows) {
      const d = String(r.processed_at || '').slice(0, 10) || 'Unknown';
      const b = ensureDateBucket(d);
      b.expiredMgCoinsQuantity = round2(b.expiredMgCoinsQuantity + Number(r.expired_coins || 0));
      b.expiryTransactions++;
      b.uniqueMembersSet.add(String(r.member_id || '').toUpperCase());
    }
    const dateWiseExpirySummary = Array.from(dateMap.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((b) => ({
        date: b.date,
        expiredShoppingCashRupees: b.expiredShoppingCashRupees,
        expiredMgCoinsQuantity: b.expiredMgCoinsQuantity,
        expiryTransactions: b.expiryTransactions,
        membersAffected: b.uniqueMembersSet.size,
      }));

    return {
      companyAccount: {
        companyMemberId: account?.company_member_id || COMPANY_MEMBER_ID,
        companyName: account?.company_name || COMPANY_NAME,
        mobile: account?.mobile || COMPANY_MOBILE,
        email: account?.email || COMPANY_EMAIL,
        referralCode: account?.referral_code || COMPANY_MEMBER_ID,
        referralLinkPath: account?.referral_link_path || COMPANY_REFERRAL_LINK_PATH,
        accountType: account?.account_type || COMPANY_ACCOUNT_TYPE,
        isSystemAccount: true,
        isRootSponsor: account?.is_root_sponsor !== undefined ? Boolean(account.is_root_sponsor) : true,
        isPermanent: account?.is_permanent !== undefined ? Boolean(account.is_permanent) : true,
        isWithdrawableViaMemberFlow: false,
        allowCustomerPurchase: false,
        status: account?.status || 'ACTIVE',
        accountingNote: 'All 4 Company Account ledgers (Company Referral Income, Company Upgrade Allocations, Expired Shopping Cash in ₹, and Expired MG Coins in Coin quantity) are stored in separate immutable system tables isolated from customer wallets and member withdrawal entitlements.',
      },
      summary: {
        companyReferralIncomeTotal: round2(refSummaryRow.total_amount),
        companyReferralTransactions: Number(refSummaryRow.tx_count || 0),
        companyUpgradeAllocationTotal: round2(upgSummaryRow.total_amount),
        companyUpgradeTransactions: Number(upgSummaryRow.tx_count || 0),
        companyExpiredShoppingCashTotal: round2(scSummaryRow.total_expired_rupees),
        companyExpiredShoppingCashTransactions: Number(scSummaryRow.tx_count || 0),
        companyExpiredMgCoinsTotal: round2(mcSummaryRow.total_expired_coins),
        companyExpiredMgCoinTransactions: Number(mcSummaryRow.tx_count || 0),
        totalMembersWithExpiredCredits: uniqueExpMemberSet.size,
        totalExpiryTransactions: Number(scSummaryRow.tx_count || 0) + Number(mcSummaryRow.tx_count || 0),
        directReferralCount: directReferralTree.totalDirectMembers,
        activeDirectReferralCount: directReferralTree.activeDirectMembers,
      },
      planWiseExpirySummary,
      dateWiseExpirySummary,
      companyReferralLedger: referralRows,
      companyUpgradeLedger: upgradeRows,
      expiredShoppingCashLedger: expiredScRows,
      expiredMgCoinLedger: expiredMcRows,
      directReferralTree,
      filtersApplied: { planId: cleanPlan || 'ALL', memberId: cleanMember || '', startDate: startDate || '', endDate: endDate || '' },
    };
  },

  /**
   * Company Portal Auth Status (never exposes password hash)
   */
  getCompanyAuthStatus() {
    const db = getDb();
    if (!db) return { passwordConfigured: false, passwordSetBy: null, passwordUpdatedAt: null, lastLoginAt: null, isLocked: false };
    try {
      const row = rowToObj(
        db.exec(
          'SELECT company_member_id, password_set_by, password_updated_at, failed_attempts, locked_until, last_login_at FROM mg_company_auth WHERE UPPER(company_member_id) = ?',
          [COMPANY_MEMBER_ID]
        ),
        0
      );
      if (!row) {
        return { passwordConfigured: false, passwordSetBy: null, passwordUpdatedAt: null, lastLoginAt: null, isLocked: false };
      }
      const isLocked = Boolean(row.locked_until && new Date(row.locked_until).getTime() > Date.now());
      return {
        passwordConfigured: true,
        passwordSetBy: row.password_set_by || 'Admin',
        passwordUpdatedAt: row.password_updated_at || null,
        lastLoginAt: row.last_login_at || null,
        failedAttempts: Number(row.failed_attempts || 0),
        isLocked,
        lockedUntil: isLocked ? row.locked_until : null,
      };
    } catch (_) {
      return { passwordConfigured: false, passwordSetBy: null, passwordUpdatedAt: null, lastLoginAt: null, isLocked: false };
    }
  },

  /**
   * Admin-only: Securely set or reset the password for Company Root Account MG786369.
   * Stores strictly scrypt salted password hash in mg_company_auth (never plaintext, no default password).
   */
  setCompanyAccountPassword(newPassword, adminId = 'Admin') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized.');
    const raw = typeof newPassword === 'string' ? newPassword : '';
    if (raw.length < 8) {
      throw new Error('Company Account password must be at least 8 characters long.');
    }
    if (raw.length > 128) {
      throw new Error('Company Account password must not exceed 128 characters.');
    }

    this.ensureCompanyAccount();
    const pwdHash = hashPassword(raw);
    const nowIso = new Date().toISOString();
    const existing = rowToObj(
      db.exec('SELECT company_member_id FROM mg_company_auth WHERE UPPER(company_member_id) = ?', [COMPANY_MEMBER_ID]),
      0
    );

    if (existing) {
      db.run(
        `UPDATE mg_company_auth
         SET password_hash = ?, password_set_by = ?, password_updated_at = ?, failed_attempts = 0, locked_until = NULL
         WHERE UPPER(company_member_id) = ?`,
        [pwdHash, String(adminId || 'Admin'), nowIso, COMPANY_MEMBER_ID]
      );
    } else {
      db.run(
        `INSERT INTO mg_company_auth (
           company_member_id, password_hash, password_set_by, password_updated_at, failed_attempts, locked_until, last_login_at
         ) VALUES (?, ?, ?, ?, 0, NULL, NULL)`,
        [COMPANY_MEMBER_ID, pwdHash, String(adminId || 'Admin'), nowIso]
      );
    }

    // Record audited password configuration event using actual mg_admin_configuration_audit columns
    // (NEVER stores plaintext password!)
    db.run(
      `INSERT INTO mg_admin_configuration_audit (
         entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
       ) VALUES ('COMPANY_ACCOUNT', ?, ?, ?, ?, ?, ?, ?)`,
      [
        COMPANY_MEMBER_ID,
        existing ? 'COMPANY_PASSWORD_RESET' : 'COMPANY_PASSWORD_SET',
        JSON.stringify({ passwordConfigured: Boolean(existing) }),
        JSON.stringify({ companyMemberId: COMPANY_MEMBER_ID, passwordConfigured: true, passwordUpdatedAt: nowIso }),
        String(adminId || 'Admin'),
        `${existing ? 'Reset' : 'Configured'} secure password for Permanent Company Root Account MG786369.`,
        nowIso,
      ]
    );

    persistDatabase();
    return this.getCompanyAuthStatus();
  },

  /**
   * Admin-only: Clear brute-force failed-login lockout on Company Root Account MG786369
   * without weakening password hashing, rate-limit thresholds, or any SQLite protection trigger.
   */
  unlockCompanyAccount(adminId = 'Admin', reason = 'Super Admin cleared failed-login lockout for MG786369') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized.');

    const existing = rowToObj(
      db.exec('SELECT company_member_id, failed_attempts, locked_until FROM mg_company_auth WHERE UPPER(company_member_id) = ?', [COMPANY_MEMBER_ID]),
      0
    );
    if (!existing) {
      throw new Error('Company Account password has not been configured yet; nothing to unlock.');
    }

    const nowIso = new Date().toISOString();
    db.run(
      'UPDATE mg_company_auth SET failed_attempts = 0, locked_until = NULL WHERE UPPER(company_member_id) = ?',
      [COMPANY_MEMBER_ID]
    );

    db.run(
      `INSERT INTO mg_admin_configuration_audit (
         entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
       ) VALUES ('COMPANY_ACCOUNT', ?, 'COMPANY_ACCOUNT_UNLOCK', ?, ?, ?, ?, ?)`,
      [
        COMPANY_MEMBER_ID,
        JSON.stringify({ failedAttempts: Number(existing.failed_attempts || 0), lockedUntil: existing.locked_until || null }),
        JSON.stringify({ failedAttempts: 0, lockedUntil: null, unlockedAt: nowIso }),
        String(adminId || 'Admin'),
        String(reason || 'Super Admin cleared failed-login lockout for MG786369').trim(),
        nowIso,
      ]
    );

    persistDatabase();
    return this.getCompanyAuthStatus();
  },

  /**
   * Authenticate Permanent Company Root Account MG786369 with separate 'company' role token.
   */
  authenticateCompanyLogin(companyId, password) {
    const db = getDb();
    if (!db) return { ok: false, status: 500, code: 'DB_ERROR', error: 'Database not initialized.' };

    const cleanId = String(companyId || '').trim().toUpperCase();
    const rawPwd = typeof password === 'string' ? password : '';

    if (!cleanId || !rawPwd) {
      return { ok: false, status: 400, code: 'MISSING_CREDENTIALS', error: 'Company ID and password are required.' };
    }
    if (cleanId !== COMPANY_MEMBER_ID) {
      return { ok: false, status: 401, code: 'INVALID_CREDENTIALS', error: 'Invalid Company ID or password.' };
    }

    const authRow = rowToObj(
      db.exec('SELECT * FROM mg_company_auth WHERE UPPER(company_member_id) = ?', [COMPANY_MEMBER_ID]),
      0
    );
    if (!authRow || !authRow.password_hash) {
      return {
        ok: false,
        status: 403,
        code: 'COMPANY_PASSWORD_NOT_CONFIGURED',
        error: 'Company Account password has not been set yet. Please ask Super Admin to set a password in Admin -> Company Account (MG786369).',
      };
    }

    // Brute-force lockout check (5 failed attempts -> 15 min lock)
    if (authRow.locked_until && new Date(authRow.locked_until).getTime() > Date.now()) {
      return {
        ok: false,
        status: 423,
        code: 'COMPANY_ACCOUNT_LOCKED',
        error: 'Too many failed login attempts. Please wait 15 minutes or ask Super Admin to reset the Company password.',
      };
    }

    const valid = verifyPassword(rawPwd, authRow.password_hash);
    const nowIso = new Date().toISOString();
    if (!valid) {
      const nextFails = Number(authRow.failed_attempts || 0) + 1;
      const lockUntil = nextFails >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      db.run(
        'UPDATE mg_company_auth SET failed_attempts = ?, locked_until = ? WHERE UPPER(company_member_id) = ?',
        [nextFails, lockUntil, COMPANY_MEMBER_ID]
      );
      persistDatabase();
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CREDENTIALS',
        error: lockUntil
          ? 'Invalid Company ID or password. Account temporarily locked for 15 minutes after 5 failed attempts.'
          : 'Invalid Company ID or password.',
      };
    }

    db.run(
      'UPDATE mg_company_auth SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE UPPER(company_member_id) = ?',
      [nowIso, COMPANY_MEMBER_ID]
    );
    persistDatabase();

    const acct = this.ensureCompanyAccount();
    const token = generateCompanyToken(COMPANY_MEMBER_ID);
    return {
      ok: true,
      status: 200,
      token,
      role: 'company',
      companyAccount: {
        companyMemberId: acct?.company_member_id || COMPANY_MEMBER_ID,
        companyName: acct?.company_name || COMPANY_NAME,
        mobile: acct?.mobile || COMPANY_MOBILE,
        email: acct?.email || COMPANY_EMAIL,
        referralCode: acct?.referral_code || COMPANY_MEMBER_ID,
        referralLinkPath: acct?.referral_link_path || COMPANY_REFERRAL_LINK_PATH,
        accountType: acct?.account_type || COMPANY_ACCOUNT_TYPE,
        isSystemAccount: true,
        isRootSponsor: true,
        isPermanent: true,
        isWithdrawableViaMemberFlow: false,
        allowCustomerPurchase: false,
        status: acct?.status || 'ACTIVE',
      },
    };
  },
};
