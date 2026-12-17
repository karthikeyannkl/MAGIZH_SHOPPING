import { getDb, persistDatabase } from '../../db.js';
import { mgEmailService } from './mgEmailService.js';
import { mgCompanyAndExpiryService } from './mgCompanyAndExpiryService.js';

export const mgWalletService = {
  // 1. Get Member Wallets (auto-runs idempotent expiry sweep for expired membership credits)
  getWallets(memberId) {
    const db = getDb();
    if (!db) return null;

    const cleanMemberId = memberId.trim().toUpperCase();
    try {
      mgCompanyAndExpiryService.processExpiredBatches({ memberId: cleanMemberId, processedBy: 'System:WalletRead' });
    } catch (_) {}
    const res = db.exec('SELECT * FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanMemberId]);
    if (!res[0] || !res[0].values[0]) {
      return {
        memberId: cleanMemberId,
        shoppingCashBalance: 0.0,
        mgCoinBalance: 0.0,
        withdrawalCashBalance: 0.0,
        lifetimeEarnings: 0.0
      };
    }

    const cols = res[0].columns;
    const row = res[0].values[0];
    const data = {};
    cols.forEach((c, idx) => data[c] = row[idx]);

    return {
      memberId: data.member_id,
      shoppingCashBalance: data.shopping_cash_balance,
      mgCoinBalance: data.mg_coin_balance,
      withdrawalCashBalance: data.withdrawal_cash_balance,
      lifetimeEarnings: data.lifetime_earnings,
      updatedAt: data.updated_at
    };
  },

  // 2. Get Transaction History (with source Plan Name & optional planId filter)
  getTransactions(memberId, limit = 50, planId = null) {
    const db = getDb();
    if (!db) return [];

    const cleanMemberId = memberId.trim().toUpperCase();
    let sql = `
      SELECT t.*, p.plan_name, p.plan_code
      FROM mg_unified_wallet_transactions t
      LEFT JOIN mg_membership_plans p ON p.plan_id = t.plan_id
      WHERE UPPER(t.member_id) = ?
    `;
    const params = [cleanMemberId];
    if (planId && planId !== 'ALL') {
      sql += ' AND t.plan_id = ?';
      params.push(String(planId).trim());
    }
    sql += ' ORDER BY t.tx_id DESC LIMIT ?';
    params.push(Number(limit) || 50);

    const res = db.exec(sql, params);
    if (!res[0]) return [];

    const cols = res[0].columns;
    return res[0].values.map((row) => {
      const obj = {};
      cols.forEach((c, idx) => obj[c] = row[idx]);
      return obj;
    });
  },

  // 3. Admin Credit/Debit Adjustment
  adjustWallet(memberId, walletType, type, amount, category, description, adminId = 'Admin') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanMemberId = String(memberId || '').trim().toUpperCase();
    if (mgCompanyAndExpiryService.isReservedCompanyAccount(cleanMemberId)) {
      throw new Error('Permanent Company Root Account MG786369 is a reserved system account and cannot be modified through ordinary member wallet adjustments.');
    }
    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) throw new Error('Amount must be positive number');

    const colMap = {
      SHOPPING_CASH: 'shopping_cash_balance',
      MG_COIN: 'mg_coin_balance',
      WITHDRAWAL_CASH: 'withdrawal_cash_balance'
    };
    const col = colMap[walletType];
    if (!col) throw new Error(`Invalid wallet type: ${walletType}`);

    const userRes = db.exec('SELECT id FROM mg_members WHERE UPPER(member_id) = ?', [cleanMemberId]);
    if (!userRes[0] || !userRes[0].values[0]) throw new Error(`Member ${cleanMemberId} not found`);
    const userId = userRes[0].values[0][0];

    const nowIso = new Date().toISOString();

    // Ensure wallet exists
    db.run(`
      INSERT INTO mg_unified_wallets (user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at)
      VALUES (?, ?, 0.0, 0.0, 0.0, 0.0, ?)
      ON CONFLICT(member_id) DO NOTHING
    `, [userId, cleanMemberId, nowIso]);

    // Apply delta
    const op = type === 'CREDIT' ? '+' : '-';
    db.run(`
      UPDATE mg_unified_wallets SET
        ${col} = MAX(0.0, ${col} ${op} ?),
        updated_at = ?
      WHERE UPPER(member_id) = ?
    `, [amt, nowIso, cleanMemberId]);

    // Fetch balance after
    const balRes = db.exec(`SELECT ${col} FROM mg_unified_wallets WHERE UPPER(member_id) = ?`, [cleanMemberId]);
    const balanceAfter = balRes[0]?.values[0]?.[0] || 0.0;

    // Log transaction
    db.run(`
      INSERT INTO mg_unified_wallet_transactions (
        member_id, wallet_type, type, category, amount, balance_after,
        reference_id, description, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      cleanMemberId, walletType, type, category || 'ADMIN_ADJUSTMENT',
      amt, balanceAfter, `ADM-${adminId}`, description || `Admin adjustment by ${adminId}`, nowIso
    ]);

    persistDatabase();

    // Non-blocking transactional email on Admin wallet credit
    if (type === 'CREDIT') {
      try {
        const mRes = db.exec('SELECT name, email FROM mg_members WHERE UPPER(member_id) = ?', [cleanMemberId]);
        if (mRes[0] && mRes[0].values[0] && mRes[0].values[0][1]) {
          mgEmailService.dispatchSafe({
            eventType: 'WALLET_CREDIT',
            recipientRole: 'CUSTOMER',
            recipientEmail: mRes[0].values[0][1],
            memberId: cleanMemberId,
            templateData: {
              name: mRes[0].values[0][0],
              memberId: cleanMemberId,
              amount: amt,
              walletName: walletType.replace('_', ' '),
              description: description || `Admin credit by ${adminId}`
            }
          });
        }
      } catch (_) {}
    }

    return {
      memberId: cleanMemberId,
      walletType,
      type,
      amount: amt,
      balanceAfter
    };
  },

  // 4. Submit Referral Income Withdrawal Request (Min ₹1,000, Bank Details)
  submitReferralIncomeWithdrawal(memberId, amount, bankDetails = {}) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanMemberId = memberId.trim().toUpperCase();
    if (mgCompanyAndExpiryService.isReservedCompanyAccount(cleanMemberId)) {
      throw new Error('Company Account MG786369 is a reserved system account and cannot be withdrawn through ordinary member withdrawal flows.');
    }
    const reqAmount = Number(amount);

    if (isNaN(reqAmount) || reqAmount < 1000) {
      throw new Error('Minimum withdrawal amount is ₹1,000.');
    }

    const wallet = this.getWallets(cleanMemberId);
    if (!wallet || wallet.withdrawalCashBalance < reqAmount) {
      throw new Error(`Insufficient wallet balance. Available: ₹${wallet?.withdrawalCashBalance || 0}, Requested: ₹${reqAmount}`);
    }

    // Strict V6 Eligibility Guard: Direct Referral Withdrawal can ONLY withdraw eligible credited Referral Income,
    // NEVER bypassing Level Tracking eligibility rules to withdraw locked/unqualified Level Processing slots!
    const refCredited5 = Number(db.exec(
      "SELECT COALESCE(SUM(commission_amount), 0) FROM mg_five_level_referral_ledger WHERE UPPER(beneficiary_member_id) = ? AND commission_status IN ('CREDITED', 'PAID')",
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);
    const refCreditedLegacy = Number(db.exec(
      'SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger WHERE UPPER(beneficiary_member_id) = ?',
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);
    const refWithdrawnOrPending = Number(db.exec(
      "SELECT COALESCE(SUM(requested_cash_withdrawal), 0) FROM mg_incentive_withdrawal_requests WHERE UPPER(member_id) = ? AND (request_code LIKE 'REF-WD-%' OR admin_remarks = 'REFERRAL_INCOME_CASHOUT') AND admin_review_status != 'REJECTED'",
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);
    const adminManualCredits = Number(db.exec(
      "SELECT COALESCE(SUM(amount), 0) FROM mg_unified_wallet_transactions WHERE UPPER(member_id) = ? AND wallet_type = 'WITHDRAWAL_CASH' AND type = 'CREDIT' AND category = 'ADMIN_ADJUSTMENT'",
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);
    const availableReferralEligible = Math.min(
      Number(wallet.withdrawalCashBalance || 0),
      Math.max(0, Math.round((refCredited5 + refCreditedLegacy + adminManualCredits - refWithdrawnOrPending) * 100) / 100)
    );
    if (reqAmount > availableReferralEligible) {
      throw new Error(
        `Withdrawal blocked by eligibility rules: Eligible Referral Income available for direct withdrawal is ₹${availableReferralEligible} (Requested: ₹${reqAmount}). Locked Level/Seniority Processing incentives require Level Slot + Direct Referral qualification via Option A / Option B and Admin Approval.`
      );
    }

    const {
      accountHolder = '',
      bankName = '',
      accountNumber = '',
      ifsc = '',
      upiId = ''
    } = bankDetails;

    if (!accountHolder.trim() || !accountNumber.trim() || !ifsc.trim()) {
      throw new Error('Please provide complete bank details (Account Holder, Account Number, and IFSC).');
    }

    const nowIso = new Date().toISOString();
    const reqCode = `REF-WD-${Date.now().toString(36).toUpperCase()}`;

    // Debit withdrawal cash wallet
    db.run(`
      UPDATE mg_unified_wallets SET
        withdrawal_cash_balance = withdrawal_cash_balance - ?,
        updated_at = ?
      WHERE UPPER(member_id) = ?
    `, [reqAmount, nowIso, cleanMemberId]);

    const balRes = db.exec('SELECT withdrawal_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanMemberId]);
    const balanceAfter = balRes[0]?.values[0]?.[0] || 0.0;

    // Log transaction
    db.run(`
      INSERT INTO mg_unified_wallet_transactions (
        member_id, wallet_type, type, category, amount, balance_after,
        reference_id, description, created_at
      ) VALUES (?, 'WITHDRAWAL_CASH', 'DEBIT', 'WITHDRAWAL', ?, ?, ?, ?, ?)
    `, [
      cleanMemberId, reqAmount, balanceAfter, reqCode,
      `Referral Income Bank Payout Request to ${bankName} (${accountNumber})`,
      nowIso
    ]);

    // Record in withdrawal requests queue
    db.run(`
      INSERT INTO mg_incentive_withdrawal_requests (
        request_code, member_id, current_level, chosen_option,
        total_approved_incentive, next_level_upgrade_amount, requested_cash_withdrawal,
        bank_account_holder, bank_account_number, bank_ifsc, bank_name, upi_id,
        admin_review_status, cash_paid_status, admin_remarks, created_at
      ) VALUES (?, ?, 1, 'OPTION_B_CLOSE', ?, 0.0, ?, ?, ?, ?, ?, ?, 'PENDING', 'UNPAID', 'REFERRAL_INCOME_CASHOUT', ?)
    `, [
      reqCode, cleanMemberId, reqAmount, reqAmount,
      accountHolder.trim(), accountNumber.trim(), ifsc.trim().toUpperCase(), bankName.trim(), upiId.trim(),
      nowIso
    ]);

    persistDatabase();

    // Non-blocking withdrawal request notifications (strictly masked bank account number!)
    try {
      const mRes = db.exec('SELECT name, email FROM mg_members WHERE UPPER(member_id) = ?', [cleanMemberId]);
      const mName = mRes[0]?.values[0]?.[0] || 'Member';
      const mEmail = mRes[0]?.values[0]?.[1] || '';
      const maskedAcc = accountNumber.trim().length > 4
        ? `${'X'.repeat(Math.max(4, accountNumber.trim().length - 4))}${accountNumber.trim().slice(-4)}`
        : 'XXXX';
      if (mEmail) {
        mgEmailService.dispatchSafe({
          eventType: 'WITHDRAWAL_REQUEST',
          recipientRole: 'CUSTOMER',
          recipientEmail: mEmail,
          memberId: cleanMemberId,
          idempotencyKey: `WD_REQ:${reqCode}`,
          templateData: { name: mName, memberId: cleanMemberId, amount: reqAmount, maskedAccountNumber: maskedAcc }
        });
      }
      mgEmailService.dispatchSafe({
        eventType: 'ADMIN_WITHDRAWAL_REQUEST',
        recipientRole: 'ADMIN',
        memberId: cleanMemberId,
        idempotencyKey: `ADMIN_WD_REQ:${reqCode}`,
        templateData: { name: mName, memberId: cleanMemberId, amount: reqAmount }
      });
    } catch (_) {}

    return {
      success: true,
      requestCode: reqCode,
      amount: reqAmount,
      balanceAfter,
      status: 'PENDING_ADMIN_APPROVAL',
      message: `Referral income withdrawal request of ₹${reqAmount} submitted successfully. Awaiting bank payout approval.`
    };
  }
};
