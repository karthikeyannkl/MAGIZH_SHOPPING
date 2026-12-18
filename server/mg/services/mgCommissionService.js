import { getDb, persistDatabase } from '../../db.js';
import { membershipService } from './membershipService.js';
import { mgCompanyAndExpiryService, COMPANY_MEMBER_ID } from './mgCompanyAndExpiryService.js';
import { mgCentralIncentiveService } from './mgCentralIncentiveService.js';

function rowToObj(res, idx = 0) {
  if (!res[0] || !res[0].values[idx]) return null;
  const cols = res[0].columns;
  const obj = {};
  cols.forEach((c, i) => (obj[c] = res[0].values[idx][i]));
  return obj;
}

function rowsToArray(res) {
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((row) => {
    const obj = {};
    cols.forEach((c, i) => (obj[c] = row[i]));
    return obj;
  });
}

export const mgCommissionService = {
  // =========================================================================
  // 1. ADMIN CONFIGURABLE COMMISSION SETTINGS (ZERO HARDCODED RATES IN LOGIC)
  // =========================================================================
  getAllConfigs() {
    const db = getDb();
    if (!db) return [];
    const res = db.exec('SELECT * FROM mg_commission_config ORDER BY config_type ASC');
    return rowsToArray(res).map((c) => ({
      ...c,
      l1_enabled: Boolean(c.l1_enabled),
      l2_enabled: Boolean(c.l2_enabled),
      l3_enabled: Boolean(c.l3_enabled),
      l4_enabled: Boolean(c.l4_enabled),
      l5_percent: Number(c.l5_percent ?? 0),
      l5_enabled: Boolean(c.l5_enabled ?? 0),
      max_total_commission_percent: Number(c.max_total_commission_percent ?? 30),
      policy_approved: Boolean(c.policy_approved)
    }));
  },

  getConfig(configType) {
    const db = getDb();
    if (!db) return null;
    const res = db.exec('SELECT * FROM mg_commission_config WHERE config_type = ?', [configType]);
    const c = rowToObj(res, 0);
    if (!c) return null;
    return {
      ...c,
      l1_enabled: Boolean(c.l1_enabled),
      l2_enabled: Boolean(c.l2_enabled),
      l3_enabled: Boolean(c.l3_enabled),
      l4_enabled: Boolean(c.l4_enabled),
      l5_percent: Number(c.l5_percent ?? 0),
      l5_enabled: Boolean(c.l5_enabled ?? 0),
      max_total_commission_percent: Number(c.max_total_commission_percent ?? 30),
      policy_approved: Boolean(c.policy_approved)
    };
  },

  updateConfig(configType, updates = {}, adminId = 'Admin', reason = 'Admin Commission Rate Update') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    if (configType !== 'PRODUCT_PURCHASE_MG_COIN' && configType !== 'LEVEL_UPGRADE_SHOPPING_CASH') {
      throw new Error(`Invalid commission config type: ${configType}`);
    }

    const existing = this.getConfig(configType);
    if (!existing) throw new Error(`Commission configuration "${configType}" not found.`);

    const l1 = updates.l1_percent !== undefined ? Number(updates.l1_percent) : existing.l1_percent;
    const l2 = updates.l2_percent !== undefined ? Number(updates.l2_percent) : existing.l2_percent;
    const l3 = updates.l3_percent !== undefined ? Number(updates.l3_percent) : existing.l3_percent;
    const l4 = updates.l4_percent !== undefined ? Number(updates.l4_percent) : existing.l4_percent;
    const l5 = updates.l5_percent !== undefined ? Number(updates.l5_percent) : Number(existing.l5_percent || 0);
    const maxCap = updates.max_total_commission_percent !== undefined ? Number(updates.max_total_commission_percent) : Number(existing.max_total_commission_percent || 30);

    // Strict validation: prevent negative, NaN, or excessive percentages
    for (const [label, val] of [['L1', l1], ['L2', l2], ['L3', l3], ['L4', l4], ['L5', l5]]) {
      if (isNaN(val) || val < 0 || val > 50) {
        throw new Error(`Invalid ${label} percentage (${val}). Allowed range is 0% to 50%.`);
      }
    }
    const l1En = updates.l1_enabled !== undefined ? (updates.l1_enabled ? 1 : 0) : (existing.l1_enabled ? 1 : 0);
    const l2En = updates.l2_enabled !== undefined ? (updates.l2_enabled ? 1 : 0) : (existing.l2_enabled ? 1 : 0);
    const l3En = updates.l3_enabled !== undefined ? (updates.l3_enabled ? 1 : 0) : (existing.l3_enabled ? 1 : 0);
    const l4En = updates.l4_enabled !== undefined ? (updates.l4_enabled ? 1 : 0) : (existing.l4_enabled ? 1 : 0);
    const l5En = updates.l5_enabled !== undefined ? (updates.l5_enabled ? 1 : 0) : (existing.l5_enabled ? 1 : 0);

    const activeTotal = (l1En ? l1 : 0) + (l2En ? l2 : 0) + (l3En ? l3 : 0) + (l4En ? l4 : 0) + (l5En ? l5 : 0);
    if (activeTotal > maxCap) {
      throw new Error(`Combined active L1–L5 commission total (${activeTotal.toFixed(2)}%) exceeds maximum allowed allocation cap (${maxCap.toFixed(2)}%).`);
    }

    const policyApproved = updates.policy_approved !== undefined
      ? (updates.policy_approved ? 1 : 0)
      : (existing.policy_approved ? 1 : 0);

    const calcBasePolicy = updates.calculation_base_policy
      ? String(updates.calculation_base_policy).trim()
      : existing.calculation_base_policy;
    const calcBaseDesc = updates.calculation_base_description
      ? String(updates.calculation_base_description).trim()
      : existing.calculation_base_description;

    const nowIso = new Date().toISOString();

    db.run(`
      UPDATE mg_commission_config SET
        l1_percent = ?, l2_percent = ?, l3_percent = ?, l4_percent = ?, l5_percent = ?,
        l1_enabled = ?, l2_enabled = ?, l3_enabled = ?, l4_enabled = ?, l5_enabled = ?,
        max_total_commission_percent = ?,
        calculation_base_policy = ?,
        calculation_base_description = ?,
        policy_approved = ?,
        policy_approved_by = CASE WHEN ? = 1 THEN ? ELSE policy_approved_by END,
        policy_approved_at = CASE WHEN ? = 1 THEN ? ELSE policy_approved_at END,
        updated_by = ?,
        updated_at = ?
      WHERE config_type = ?
    `, [
      l1, l2, l3, l4, l5,
      l1En, l2En, l3En, l4En, l5En,
      maxCap,
      calcBasePolicy, calcBaseDesc,
      policyApproved,
      policyApproved, adminId,
      policyApproved, nowIso,
      adminId, nowIso,
      configType
    ]);

    const updated = this.getConfig(configType);

    // Record immutable audit entry (historical transactions remain untouched!)
    db.run(`
      INSERT INTO mg_commission_config_audit (
        config_type, previous_config_json, new_config_json, changed_by, reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `, [
      configType,
      JSON.stringify(existing),
      JSON.stringify(updated),
      adminId,
      (reason || 'Admin Commission Update').trim(),
      nowIso
    ]);

    persistDatabase();
    return updated;
  },

  getConfigAuditLogs(limit = 50) {
    const db = getDb();
    if (!db) return [];
    const res = db.exec('SELECT * FROM mg_commission_config_audit ORDER BY audit_id DESC LIMIT ?', [limit]);
    return rowsToArray(res);
  },

  getCommissionLedger({ type = null, limit = 100 } = {}) {
    const db = getDb();
    if (!db) return [];
    let sql = `
      SELECT l.*,
             bu.name AS buyer_name,
             ben.name AS beneficiary_name
      FROM mg_upline_commission_ledger l
      LEFT JOIN mg_members bu ON UPPER(bu.member_id) = UPPER(l.buyer_member_id)
      LEFT JOIN mg_members ben ON UPPER(ben.member_id) = UPPER(l.beneficiary_member_id)
    `;
    const params = [];
    if (type && type !== 'ALL') {
      sql += ' WHERE l.commission_type = ?';
      params.push(type);
    }
    sql += ' ORDER BY l.commission_id DESC LIMIT ?';
    params.push(Number(limit) || 100);
    return rowsToArray(db.exec(sql, params));
  },

  // =========================================================================
  // 2. PRODUCT PURCHASE – REFERRAL MG COIN COMMISSION (CONFIGURABLE L1–L4)
  //    Destination: MG Coin Wallet (mg_unified_wallets.mg_coin_balance)
  //    Calculation Base: Eligible Product Subtotal after Discounts (Excl. Delivery/Tax)
  //    Triggered ONLY on Paid / Verified / Delivered orders (NEVER on Pending/Failed)
  // =========================================================================
  distributeProductPurchaseCommission(orderId, buyerShoppingUserId, eligibleSubtotalAfterDiscount, options = {}) {
    const db = getDb();
    if (!db) return { success: false, skipped: true, reason: 'DB not initialized' };

    const baseAmount = Math.round((Number(eligibleSubtotalAfterDiscount) || 0) * 100) / 100;
    if (baseAmount <= 0 || !orderId || !buyerShoppingUserId) {
      return { success: true, skipped: true, reason: 'Zero eligible commissionable subtotal' };
    }

    const config = this.getConfig('PRODUCT_PURCHASE_MG_COIN');
    if (!config || !config.policy_approved) {
      return { success: true, skipped: true, reason: 'Product purchase commission policy awaiting Admin approval' };
    }

    // Lookup buyer in MG Members via unified shopping_user_id mapping
    const buyer = membershipService.getMemberByShoppingUser(buyerShoppingUserId);
    if (!buyer || !buyer.sponsor_id) {
      return { success: true, skipped: true, reason: 'Buyer is non-member or has no sponsor' };
    }

    const tiers = [
      { level: 1, percent: Number(config.l1_percent) || 0, enabled: Boolean(config.l1_enabled) },
      { level: 2, percent: Number(config.l2_percent) || 0, enabled: Boolean(config.l2_enabled) },
      { level: 3, percent: Number(config.l3_percent) || 0, enabled: Boolean(config.l3_enabled) },
      { level: 4, percent: Number(config.l4_percent) || 0, enabled: Boolean(config.l4_enabled) },
      { level: 5, percent: Number(config.l5_percent) || 0, enabled: Boolean(config.l5_enabled) }
    ];

    const nowIso = new Date().toISOString();
    const distributed = [];
    const visited = new Set([buyer.member_id.toUpperCase()]);
    let currentSponsor = buyer.sponsor_id.trim().toUpperCase();

    const useOuterTx = Boolean(options.inTransaction);
    if (!useOuterTx) db.run('BEGIN TRANSACTION');
    try {
      for (const tier of tiers) {
        if (!currentSponsor) break;
        if (visited.has(currentSponsor)) break;
        visited.add(currentSponsor);

        const spRes = db.exec(
          'SELECT id, member_id, name, sponsor_id, membership_status FROM mg_members WHERE UPPER(member_id) = ?',
          [currentSponsor]
        );
        if (!spRes[0] || !spRes[0].values[0]) break;
        const [benUserId, benMemberId, benName, nextSponsorId, benStatus] = spRes[0].values[0];

        const isSystemRoot = String(benMemberId || '').toUpperCase() === 'MG00000';
        if (!isSystemRoot && tier.enabled && tier.percent > 0 && benStatus === 'ACTIVE') {
          const commissionAmount = Math.round(((baseAmount * tier.percent) / 100) * 100) / 100;
          if (commissionAmount > 0) {
            // Idempotency check (UNIQUE index also enforces at DB level)
            const dupRes = db.exec(
              "SELECT commission_id FROM mg_upline_commission_ledger WHERE commission_type = 'PRODUCT_PURCHASE_MG_COIN' AND source_id = ? AND UPPER(beneficiary_member_id) = ? AND upline_level = ?",
              [String(orderId), benMemberId.toUpperCase(), tier.level]
            );
            if (!dupRes[0] || !dupRes[0].values[0]) {
              db.run(`
                INSERT INTO mg_upline_commission_ledger (
                  commission_type, source_id, buyer_member_id, beneficiary_member_id,
                  upline_level, commission_percent, calculation_base_policy, calculation_base_amount,
                  credited_amount, destination_wallet, status, created_at
                ) VALUES ('PRODUCT_PURCHASE_MG_COIN', ?, ?, ?, ?, ?, ?, ?, ?, 'MG_COIN', 'CREDITED', ?)
              `, [
                String(orderId), buyer.member_id, benMemberId,
                tier.level, tier.percent, config.calculation_base_policy, baseAmount,
                commissionAmount, nowIso
              ]);

              // Credit MG Coin Wallet strictly
              db.run(`
                INSERT INTO mg_unified_wallets (user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at)
                VALUES (?, ?, 0.0, ?, 0.0, 0.0, ?)
                ON CONFLICT(member_id) DO UPDATE SET
                  mg_coin_balance = mg_coin_balance + ?,
                  updated_at = ?
              `, [benUserId, benMemberId, commissionAmount, nowIso, commissionAmount, nowIso]);

              const balRes = db.exec('SELECT mg_coin_balance FROM mg_unified_wallets WHERE member_id = ?', [benMemberId]);
              const balAfter = balRes[0]?.values[0]?.[0] || commissionAmount;

              db.run(`
                INSERT INTO mg_unified_wallet_transactions (
                  member_id, wallet_type, type, category, amount, balance_after,
                  reference_id, description, created_at
                ) VALUES (?, 'MG_COIN', 'CREDIT', 'PRODUCT_PURCHASE_COMMISSION', ?, ?, ?, ?, ?)
              `, [
                benMemberId, commissionAmount, balAfter, String(orderId),
                `L${tier.level} (${tier.percent}%) Product Purchase MG Coin Commission on ₹${baseAmount} (${config.calculation_base_policy}) from ${buyer.member_id}`,
                nowIso
              ]);

              distributed.push({
                level: tier.level,
                beneficiary: benMemberId,
                name: benName,
                percent: tier.percent,
                baseAmount,
                creditedAmount: commissionAmount,
                wallet: 'MG_COIN'
              });
            }
          }
        }

        currentSponsor = nextSponsorId ? nextSponsorId.trim().toUpperCase() : null;
      }

      if (!useOuterTx) {
        db.run('COMMIT');
        persistDatabase();
      }
      return { success: true, orderId, baseAmount, policy: config.calculation_base_policy, distributed };
    } catch (err) {
      if (!useOuterTx) {
        try { db.run('ROLLBACK'); } catch (_) {}
      }
      throw err;
    }
  },

  // Reverse Product Purchase MG Coin Commissions cleanly upon Cancellation / Refund
  reverseProductPurchaseCommission(orderId, reason = 'Order cancelled / refunded') {
    const db = getDb();
    if (!db || !orderId) return { success: false, reversed: [] };

    const rows = rowsToArray(db.exec(
      "SELECT * FROM mg_upline_commission_ledger WHERE commission_type = 'PRODUCT_PURCHASE_MG_COIN' AND source_id = ? AND status = 'CREDITED'",
      [String(orderId)]
    ));
    if (rows.length === 0) return { success: true, reversed: [] };

    const nowIso = new Date().toISOString();
    const reversed = [];

    db.run('BEGIN TRANSACTION');
    try {
      for (const r of rows) {
        db.run(
          "UPDATE mg_upline_commission_ledger SET status = 'REVERSED', reversed_at = ?, reversal_reason = ? WHERE commission_id = ? AND status = 'CREDITED'",
          [nowIso, reason, r.commission_id]
        );

        db.run(
          'UPDATE mg_unified_wallets SET mg_coin_balance = MAX(0.0, mg_coin_balance - ?), updated_at = ? WHERE UPPER(member_id) = ?',
          [r.credited_amount, nowIso, r.beneficiary_member_id.toUpperCase()]
        );

        const balRes = db.exec('SELECT mg_coin_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [r.beneficiary_member_id.toUpperCase()]);
        const balAfter = balRes[0]?.values[0]?.[0] || 0;

        db.run(`
          INSERT INTO mg_unified_wallet_transactions (
            member_id, wallet_type, type, category, amount, balance_after,
            reference_id, description, created_at
          ) VALUES (?, 'MG_COIN', 'DEBIT', 'PURCHASE_COMMISSION_REVERSAL', ?, ?, ?, ?, ?)
        `, [
          r.beneficiary_member_id, r.credited_amount, balAfter, String(orderId),
          `Reversal of L${r.upline_level} Product Purchase MG Coin Commission (${reason})`,
          nowIso
        ]);

        reversed.push({
          commissionId: r.commission_id,
          beneficiary: r.beneficiary_member_id,
          level: r.upline_level,
          reversedAmount: r.credited_amount
        });
      }

      db.run('COMMIT');
      persistDatabase();
      return { success: true, orderId, reversed };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  // =========================================================================
  // 3. LEVEL UPGRADE – SHOPPING CASH COMMISSION (CONFIGURABLE L1–L4)
  //    Destination: Shopping Cash Wallet (mg_unified_wallets.shopping_cash_balance)
  //    Calculation Base: Actual Approved Upgrade Fee Received
  //    Triggered ONLY on Approved & Completed Level Upgrades (NEVER Pending/Rejected)
  //    Uses Admin-configured LEVEL_UPGRADE_SHOPPING_CASH (U1-U5) strictly separate
  //    from Plan Referral Commission. Applies Continuous Eligibility Stop Rule (L2-L7).
  // =========================================================================
  distributeLevelUpgradeCommission(upgradeTransactionId, buyerMemberId, approvedUpgradeFee, options = {}) {
    const db = getDb();
    if (!db) return { success: false, skipped: true };

    const baseAmount = Math.round((Number(approvedUpgradeFee) || 0) * 100) / 100;
    if (baseAmount <= 0 || !upgradeTransactionId || !buyerMemberId) {
      return { success: true, skipped: true, reason: 'Zero approved upgrade fee' };
    }

    const config = this.getConfig('LEVEL_UPGRADE_SHOPPING_CASH');
    if (!config || !config.policy_approved) {
      return { success: true, skipped: true, reason: 'Level upgrade commission policy awaiting Admin approval' };
    }

    const buyer = membershipService.getUserProfile(buyerMemberId);
    if (!buyer) {
      return { success: true, skipped: true, reason: 'Upgrading member profile not found' };
    }

    const targetLevel = Math.max(2, Math.min(7, Number(options.targetLevel || 2)));
    const planId = options.planId || null;
    const planName = options.planName || planId || 'Starter';
    const nowIso = new Date().toISOString();

    // Resolve all 5 uplines U1 -> U5 from canonical sponsor chain
    const uplines = [];
    const visited = new Set([buyer.member_id.toUpperCase()]);
    let currentSponsor = buyer.sponsor_id ? buyer.sponsor_id.trim().toUpperCase() : null;

    for (let pos = 1; pos <= 5; pos++) {
      if (!currentSponsor || visited.has(currentSponsor)) {
        uplines.push({ position: pos, exists: false, isSystemRoot: false, benMemberId: null });
        currentSponsor = null;
        continue;
      }
      visited.add(currentSponsor);

      if (currentSponsor === COMPANY_MEMBER_ID || currentSponsor === 'MG00000') {
        uplines.push({
          position: pos,
          exists: true,
          isSystemRoot: true,
          benUserId: currentSponsor,
          benMemberId: currentSponsor,
          benName: currentSponsor === COMPANY_MEMBER_ID ? 'MAGIZH SHOPPING' : 'System Root',
          benStatus: 'COMPANY',
          mgLevel: 0,
          planEnrollment: null,
          planCurrentLevel: 0,
        });
        currentSponsor = null;
        continue;
      }

      const spRes = db.exec(
        'SELECT COALESCE(id, shopping_user_id, member_id), member_id, name, sponsor_id, membership_status, COALESCE(mg_level, 1) FROM mg_members WHERE UPPER(member_id) = ?',
        [currentSponsor]
      );
      if (!spRes[0] || !spRes[0].values[0]) {
        uplines.push({ position: pos, exists: false, isSystemRoot: false, benMemberId: null });
        currentSponsor = null;
        continue;
      }
      const [benUserId, benMemberId, benName, nextSponsorId, benStatus, mgLevel] = spRes[0].values[0];
      const upperBen = String(benMemberId).trim().toUpperCase();
      let planEnrollment = null;
      if (planId) {
        planEnrollment = rowToObj(
          db.exec(
            'SELECT enrollment_status, COALESCE(current_level, 1) AS current_level FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? AND plan_id = ? ORDER BY created_at DESC LIMIT 1',
            [upperBen, planId]
          ),
          0
        );
      }

      uplines.push({
        position: pos,
        exists: true,
        isSystemRoot: false,
        benUserId,
        benMemberId: upperBen,
        benName,
        benStatus,
        mgLevel: Number(mgLevel || 1),
        planEnrollment,
        planCurrentLevel: planId
          ? (planEnrollment ? Number(planEnrollment.current_level || 1) : 0)
          : Number(mgLevel || 1),
      });
      currentSponsor = nextSponsorId ? nextSponsorId.trim().toUpperCase() : null;
    }

    const useOuterTx = Boolean(options.inTransaction);
    if (!useOuterTx) db.run('BEGIN TRANSACTION');
    try {
      const distributed = [];
      const companyPortions = [];
      const affectedUnpaidUplines = [];
      let chainStopped = false;
      let blockingMemberId = null;
      let blockingPosition = null;
      let blockingReason = '';

      for (let pos = 1; pos <= 5; pos++) {
        const tierPct = Number(config[`l${pos}_percent`] ?? 0);
        const tierEnabled = Boolean(config[`l${pos}_enabled`]);
        const commissionAmount = tierEnabled && tierPct > 0
          ? Math.round(((baseAmount * tierPct) / 100) * 100) / 100
          : 0;

        const upline = uplines[pos - 1];
        let isEligible = false;
        let routingReason = '';

        if (chainStopped) {
          isEligible = false;
          routingReason = `Stopped at U${blockingPosition}${blockingMemberId ? ` (${blockingMemberId})` : ''}: ${blockingReason}`;
        } else if (!upline || !upline.exists || !upline.benMemberId) {
          routingReason = `No U${pos} upline sponsor exists for ${buyer.member_id}`;
        } else if (upline.isSystemRoot || upline.benMemberId === 'MG00000' || upline.benMemberId === COMPANY_MEMBER_ID) {
          routingReason = `U${pos} sponsor (${upline.benMemberId}) is a reserved System/Company account`;
        } else if (upline.benStatus !== 'ACTIVE') {
          routingReason = `U${pos} sponsor (${upline.benMemberId}) is not ACTIVE (${upline.benStatus})`;
        } else if (planId && (!upline.planEnrollment || (upline.planEnrollment.enrollment_status !== 'ACTIVE' && upline.planEnrollment.enrollment_status !== 'GRACE_PERIOD'))) {
          routingReason = `U${pos} sponsor (${upline.benMemberId}) does not have matching plan (${planId}) active`;
        } else if (Number(upline.planCurrentLevel || 0) < targetLevel) {
          routingReason = `U${pos} sponsor (${upline.benMemberId}) is at Level ${upline.planCurrentLevel || 0}, below required Level ${targetLevel}`;
        } else {
          isEligible = true;
        }

        if (!isEligible && !chainStopped) {
          chainStopped = true;
          blockingPosition = pos;
          blockingMemberId = upline && upline.exists && !upline.isSystemRoot ? upline.benMemberId : null;
          blockingReason = routingReason;
        }

        if (chainStopped && upline && upline.exists && !upline.isSystemRoot) {
          affectedUnpaidUplines.push(upline);
        }

        if (commissionAmount <= 0) continue;

        if (isEligible) {
          const { benUserId, benMemberId, benName } = upline;
          const dupRes = db.exec(
            "SELECT commission_id FROM mg_upline_commission_ledger WHERE commission_type = 'LEVEL_UPGRADE_SHOPPING_CASH' AND source_id = ? AND UPPER(beneficiary_member_id) = ? AND upline_level = ?",
            [String(upgradeTransactionId), benMemberId.toUpperCase(), pos]
          );
          if (!dupRes[0] || !dupRes[0].values[0]) {
            db.run(`
              INSERT OR IGNORE INTO mg_upline_commission_ledger (
                commission_type, source_id, buyer_member_id, beneficiary_member_id,
                upline_level, commission_percent, calculation_base_policy, calculation_base_amount,
                credited_amount, destination_wallet, status, created_at
              ) VALUES ('LEVEL_UPGRADE_SHOPPING_CASH', ?, ?, ?, ?, ?, ?, ?, ?, 'SHOPPING_CASH', 'CREDITED', ?)
            `, [
              String(upgradeTransactionId), buyer.member_id, benMemberId,
              pos, tierPct, config.calculation_base_policy, baseAmount,
              commissionAmount, nowIso
            ]);

            // Only credit wallet & write wallet transaction when the unique ledger row was actually inserted!
            const insertedCount = typeof db.getRowsModified === 'function' ? db.getRowsModified() : 1;
            if (insertedCount > 0) {
              db.run(`
                INSERT INTO mg_unified_wallets (user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at)
                VALUES (?, ?, ?, 0.0, 0.0, 0.0, ?)
                ON CONFLICT(member_id) DO UPDATE SET
                  shopping_cash_balance = shopping_cash_balance + ?,
                  updated_at = ?
              `, [benUserId, benMemberId, commissionAmount, nowIso, commissionAmount, nowIso]);

              const balRes = db.exec('SELECT shopping_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [benMemberId.toUpperCase()]);
              const balAfter = balRes[0]?.values[0]?.[0] || commissionAmount;

              db.run(`
                INSERT INTO mg_unified_wallet_transactions (
                  member_id, wallet_type, type, category, amount, balance_after,
                  reference_id, description, plan_id, created_at
                ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'LEVEL_UPGRADE_COMMISSION', ?, ?, ?, ?, ?, ?)
              `, [
                benMemberId, commissionAmount, balAfter, String(upgradeTransactionId),
                `U${pos} (${tierPct}%) Level ${targetLevel} Upgrade Shopping Cash Commission on ₹${baseAmount} (${config.calculation_base_policy}) from ${buyer.member_id}`,
                planId,
                nowIso
              ]);

              distributed.push({
                position: pos,
                level: pos,
                targetLevel,
                beneficiary: benMemberId,
                name: benName,
                percent: tierPct,
                baseAmount,
                creditedAmount: commissionAmount,
                wallet: 'SHOPPING_CASH',
                routedToCompany: false,
              });
            }
          }
        } else {
          companyPortions.push({
            position: pos,
            percent: tierPct,
            amount: commissionAmount,
            ineligibleSponsor: upline && upline.exists ? upline.benMemberId : null,
            routingReason,
          });
        }
      }

      // Requirement 4: Create ONE separate immutable Company Upgrade Ledger row PER ineligible enabled Upline position (Uk..U5)
      // — NEVER combine multiple Upline allocations into one lump-sum entry!
      const planCode = options.planCode || (planId ? String(planId).replace(/^PLAN_/, '').split('_')[0] : 'STARTER');
      for (const cp of companyPortions) {
        if (cp.amount <= 0) continue;
        const posReason = `U${cp.position} (${cp.ineligibleSponsor || 'NONE'}) ineligible — Continuous Eligibility Stopped at U${blockingPosition}${blockingMemberId ? ` (${blockingMemberId})` : ''}: ${cp.routingReason}`;
        const posIdemKey = `UPG-COMP-ALLOC:${String(upgradeTransactionId)}:${planId || 'PLAN_STARTER_1100'}:L${targetLevel}:U${cp.position}`;

        const compRes = mgCompanyAndExpiryService.recordCompanyRoutedUpgradeAllocation({
          sourceTxId: String(upgradeTransactionId),
          sourceEventType: 'LEVEL_UPGRADE_SHOPPING_CASH',
          downlineMemberId: buyer.member_id,
          ineligibleSponsorId: cp.ineligibleSponsor,
          blockingMemberId: blockingMemberId || cp.ineligibleSponsor,
          uplinePosition: cp.position,
          planId: planId || 'PLAN_STARTER_1100',
          planCode,
          planName,
          targetLevel,
          eligibleBaseAmount: baseAmount,
          commissionPercent: cp.percent,
          amount: cp.amount,
          routingReason: posReason,
          idempotencyKey: posIdemKey,
          createdAt: nowIso,
          inTransaction: true,
        });

        distributed.push({
          position: cp.position,
          level: targetLevel,
          uplinePosition: cp.position,
          beneficiary: COMPANY_MEMBER_ID,
          ineligibleSponsor: cp.ineligibleSponsor,
          blockingMemberId: blockingMemberId || cp.ineligibleSponsor,
          blockingPosition,
          percent: cp.percent,
          baseAmount,
          creditedAmount: cp.amount,
          routedToCompany: true,
          duplicatePrevented: Boolean(compRes?.duplicatePrevented),
          ledger: 'COMPANY_UPGRADE_LEDGER',
          routingReason: posReason,
        });
      }

      // Phase 3 & V6.14 Confirmed Rule: Short dynamic Tamil referral alert to ALL affected unpaid uplines (Uk..U5)
      const notificationsSent = [];
      if (chainStopped && blockingMemberId && affectedUnpaidUplines.length > 0) {
        const cleanBlocking = String(blockingMemberId).trim().toUpperCase();
        const tamilMessage = `உங்கள் Referral Member (${cleanBlocking}) இன்னும் தேவையான Plan Upgrade-ஐ நிறைவு செய்யவில்லை. அதனால் இந்த Upgrade-க்கான Referral Commission தற்போது உங்களுக்கு கிடைக்கவில்லை. Member Upgrade நிறைவு செய்தவுடன் தகுதியின்படி Referral Commission வழங்கப்படும்.`;
        for (const u of affectedUnpaidUplines) {
          if (!u || !u.exists || u.isSystemRoot || !u.benMemberId) continue;
          const recMid = String(u.benMemberId).trim().toUpperCase();
          if (recMid === COMPANY_MEMBER_ID || recMid === 'MG00000') continue;
          const idemKey = `COMM-BLOCK:${String(upgradeTransactionId)}:${recMid}`;
          try {
            db.run(`
              INSERT OR IGNORE INTO mg_referral_commission_notifications (
                idempotency_key, source_event_id, source_event_type,
                recipient_member_id, blocking_member_id, trigger_member_id,
                plan_id, upgrade_level, upline_position, blocking_upline_position,
                message, is_read, created_at
              ) VALUES (?, ?, 'LEVEL_UPGRADE_SHOPPING_CASH', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            `, [
              idemKey,
              String(upgradeTransactionId),
              recMid,
              cleanBlocking,
              buyer.member_id.toUpperCase(),
              planId || null,
              targetLevel,
              Number(u.position || 1),
              Number(blockingPosition || 1),
              tamilMessage,
              nowIso,
            ]);
            notificationsSent.push({
              recipientMemberId: recMid,
              uplinePosition: Number(u.position || 1),
              blockingMemberId: cleanBlocking,
              message: tamilMessage,
            });
          } catch (_) {}
        }
      }

      if (!useOuterTx) {
        db.run('COMMIT');
        persistDatabase();
      }
      return {
        success: true,
        upgradeTransactionId,
        baseAmount,
        targetLevel,
        policy: config.calculation_base_policy,
        stoppedAtPosition: blockingPosition,
        blockingMemberId,
        distributed,
        notificationsSent,
      };
    } catch (err) {
      if (!useOuterTx) {
        try { db.run('ROLLBACK'); } catch (_) {}
      }
      throw err;
    }
  },

  // =========================================================================
  // 4. SHOPPING CHECKOUT – AUTHORITATIVE MG WALLET PREVIEW, ATOMIC DEBIT & REVERSAL
  //    Strictly scoped by explicit Member ID (primary) or exact shopping_user_id — NEVER mobile!
  // =========================================================================
  getCheckoutWalletPreview(shoppingUserId, eligibleSubtotal = 0, deliveryCharge = 0, explicitMemberId = null) {
    const db = getDb();
    if (!db || (!shoppingUserId && !explicitMemberId)) {
      return { isMgMember: false, shoppingCashBalance: 0, mgCoinBalance: 0, maxShoppingCashAllowed: 0, maxMgCoinAllowed: 0 };
    }

    const cleanExplicitMid = explicitMemberId ? String(explicitMemberId).trim().toUpperCase() : '';
    const cleanUid = shoppingUserId ? String(shoppingUserId).trim() : '';
    let member = cleanExplicitMid ? membershipService.getUserProfile(cleanExplicitMid) : null;
    if (!member && cleanUid) {
      // Strictly resolve by exact shopping_user_id or unique users.email / users.customer_code — NEVER by shared mobile!
      let userEmail = null;
      let userCode = null;
      try {
        const uRes = db.exec('SELECT email, customer_code FROM users WHERE id = ? LIMIT 1', [cleanUid]);
        if (uRes[0]?.values?.[0]) {
          userEmail = uRes[0].values[0][0] || null;
          userCode = uRes[0].values[0][1] || null;
        }
      } catch (_) {}
      member = membershipService.getMemberByShoppingUser(cleanUid, userEmail, null);
      if (!member && userCode && /^MG\d{5}$/i.test(String(userCode).trim())) {
        member = membershipService.getUserProfile(String(userCode).trim().toUpperCase());
      }
      if (!member && /^MG\d{5}$/i.test(cleanUid)) {
        member = membershipService.getUserProfile(cleanUid.toUpperCase());
      }
    }
    if (!member) {
      return {
        isMgMember: false,
        shoppingCashBalance: 0,
        mgCoinBalance: 0,
        centralWithdrawalAvailable: 0,
        maxShoppingCashAllowed: 0,
        maxMgCoinAllowed: 0,
        maxCentralWithdrawalAllowed: 0,
      };
    }

    // Automatically expire any due membership-origin batches before showing available checkout balance
    try {
      mgCompanyAndExpiryService.processExpiredBatches({ memberId: member.member_id, processedBy: 'System:CheckoutPreview' });
    } catch (_) {}

    const wRes = db.exec(
      'SELECT shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?',
      [member.member_id.toUpperCase()]
    );
    const shoppingCashBalance = Number(wRes[0]?.values[0]?.[0] || 0);
    const mgCoinBalance = Number(wRes[0]?.values[0]?.[1] || 0);

    // Authoritative Central Withdrawal Balance via single source of truth (exact parity with Incentive & Partner Bill)
    let centralWithdrawalAvailable = 0;
    try {
      const pool = mgCentralIncentiveService.getCentralPoolBalances(member.member_id);
      centralWithdrawalAvailable = Math.max(0, Number(pool?.availableWithdrawalBalance || 0));
    } catch (_) {
      centralWithdrawalAvailable = 0;
    }

    const cleanSub = Math.max(0, Number(eligibleSubtotal) || 0);
    const cleanDel = Math.max(0, Number(deliveryCharge) || 0);

    // Approved wallet checkout rules (Delivery charge strictly excluded from Shopping Cash/MG Coin coverage):
    // - Shopping Cash can cover up to 100% of eligible PRODUCT subtotal ONLY (NEVER covers delivery charge!)
    // - MG Coins can cover up to 50% of eligible merchandise subtotal (1 Coin = ₹1, mutually exclusive with Shopping Cash)
    // - Central Withdrawal Balance (eligible claimed cash balance) can cover up to 100% of remaining order total
    const maxShoppingCashAllowed = Math.min(shoppingCashBalance, cleanSub);
    const maxMgCoinAllowed = Math.min(mgCoinBalance, Math.floor(cleanSub * 0.50));
    const maxCentralWithdrawalAllowed = Math.min(centralWithdrawalAvailable, Math.round((cleanSub + cleanDel) * 100) / 100);

    return {
      isMgMember: true,
      memberId: member.member_id,
      membershipStatus: member.membership_status,
      shoppingCashBalance,
      mgCoinBalance,
      withdrawalCashBalance: Number(wRes[0]?.values[0]?.[2] || 0),
      centralWithdrawalAvailable,
      maxShoppingCashAllowed,
      maxMgCoinAllowed,
      maxCentralWithdrawalAllowed,
      deliveryCharge: cleanDel,
      deliveryChargeExcludedFromWallet: true,
      mutualExclusionRule: 'Shopping Cash and MG Coins cannot be combined on the same order. Delivery charges must be paid separately from Shopping Cash.'
    };
  },

  debitCheckoutWalletAtomic({ orderId, orderNumber, shoppingUserId, memberId = null, walletType, amount }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const cleanAmt = Math.round((Number(amount) || 0) * 100) / 100;
    if (cleanAmt <= 0) return { success: true, debited: false, amount: 0 };

    if (walletType !== 'SHOPPING_CASH' && walletType !== 'MG_COIN') {
      throw new Error(`Invalid checkout wallet type: ${walletType}`);
    }

    const cleanExplicitMid = memberId ? String(memberId).trim().toUpperCase() : '';
    let member = cleanExplicitMid ? membershipService.getUserProfile(cleanExplicitMid) : null;
    if (!member && shoppingUserId) {
      member = membershipService.getMemberByShoppingUser(shoppingUserId);
    }
    if (!member) {
      throw new Error('MG Member profile not found for this authenticated Member ID.');
    }
    // Verify member ownership if both shoppingUserId and explicit memberId are provided
    if (cleanExplicitMid && shoppingUserId && member.shopping_user_id && String(member.shopping_user_id) !== String(shoppingUserId)) {
      throw new Error(`Account isolation violation: Member ID ${cleanExplicitMid} does not match authenticated user session.`);
    }

    // Strict Idempotency Guard: prevent duplicate debit on retries for same orderId
    const existingRes = db.exec(
      'SELECT debit_id, wallet_type, debited_amount, status FROM mg_checkout_wallet_debits WHERE order_id = ?',
      [String(orderId)]
    );
    if (existingRes[0] && existingRes[0].values[0]) {
      return {
        success: true,
        debited: false,
        duplicatePrevented: true,
        memberId: member.member_id,
        walletType: existingRes[0].values[0][1],
        amount: existingRes[0].values[0][2]
      };
    }

    const col = walletType === 'SHOPPING_CASH' ? 'shopping_cash_balance' : 'mg_coin_balance';
    const nowIso = new Date().toISOString();

    db.run('BEGIN TRANSACTION');
    try {
      // Automatically process any due membership-origin expiries before debiting checkout wallet
      mgCompanyAndExpiryService.processExpiredBatches({
        memberId: member.member_id,
        processedBy: 'System:CheckoutDebit',
        inTransaction: true,
      });

      const balRes = db.exec(`SELECT ${col} FROM mg_unified_wallets WHERE UPPER(member_id) = ?`, [member.member_id.toUpperCase()]);
      const currentBal = Number(balRes[0]?.values[0]?.[0] || 0);
      if (currentBal < cleanAmt) {
        throw new Error(`Insufficient ${walletType === 'SHOPPING_CASH' ? 'Shopping Cash' : 'MG Coin'} balance (Available: ${currentBal}, Required: ${cleanAmt}).`);
      }

      const newBal = Math.round((currentBal - cleanAmt) * 100) / 100;
      db.run(`UPDATE mg_unified_wallets SET ${col} = ?, updated_at = ? WHERE UPPER(member_id) = ?`, [
        newBal, nowIso, member.member_id.toUpperCase()
      ]);

      // Mark redeemed membership batch units used in FIFO order so already-used amounts are NEVER expired later
      mgCompanyAndExpiryService.consumeBatchesFifoOnCheckout({
        memberId: member.member_id,
        walletType,
        amount: cleanAmt,
        inTransaction: true,
      });

      db.run(`
        INSERT INTO mg_checkout_wallet_debits (
          order_id, order_number, shopping_user_id, member_id, wallet_type, debited_amount, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'DEBITED', ?)
      `, [String(orderId), String(orderNumber || orderId), String(shoppingUserId), member.member_id, walletType, cleanAmt, nowIso]);

      db.run(`
        INSERT INTO mg_unified_wallet_transactions (
          member_id, wallet_type, type, category, amount, balance_after,
          reference_id, description, created_at
        ) VALUES (?, ?, 'DEBIT', 'SHOPPING_CHECKOUT_DEBIT', ?, ?, ?, ?, ?)
      `, [
        member.member_id, walletType, cleanAmt, newBal, String(orderId),
        `${walletType === 'SHOPPING_CASH' ? `₹${cleanAmt} Shopping Cash` : `${cleanAmt} MG Coins`} redeemed on Shopping Order #${orderNumber || orderId}`,
        nowIso
      ]);

      db.run('COMMIT');
      persistDatabase();

      return {
        success: true,
        debited: true,
        duplicatePrevented: false,
        memberId: member.member_id,
        walletType,
        amount: cleanAmt,
        balanceAfter: newBal
      };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  reverseCheckoutWalletAtomic({ orderId, orderNumber, reason = 'Order cancelled / payment failed' }) {
    const db = getDb();
    if (!db || !orderId) return { success: true, reversed: false };

    const rec = rowToObj(db.exec(
      "SELECT * FROM mg_checkout_wallet_debits WHERE order_id = ? AND status = 'DEBITED'",
      [String(orderId)]
    ), 0);
    if (!rec) return { success: true, reversed: false };

    const col = rec.wallet_type === 'SHOPPING_CASH' ? 'shopping_cash_balance' : 'mg_coin_balance';
    const nowIso = new Date().toISOString();

    db.run('BEGIN TRANSACTION');
    try {
      db.run(
        "UPDATE mg_checkout_wallet_debits SET status = 'REVERSED', reversed_at = ?, reversal_reason = ? WHERE debit_id = ? AND status = 'DEBITED'",
        [nowIso, reason, rec.debit_id]
      );

      db.run(`UPDATE mg_unified_wallets SET ${col} = ${col} + ?, updated_at = ? WHERE UPPER(member_id) = ?`, [
        rec.debited_amount, nowIso, rec.member_id.toUpperCase()
      ]);

      const balRes = db.exec(`SELECT ${col} FROM mg_unified_wallets WHERE UPPER(member_id) = ?`, [rec.member_id.toUpperCase()]);
      const balAfter = Number(balRes[0]?.values[0]?.[0] || rec.debited_amount);

      db.run(`
        INSERT INTO mg_unified_wallet_transactions (
          member_id, wallet_type, type, category, amount, balance_after,
          reference_id, description, created_at
        ) VALUES (?, ?, 'CREDIT', 'SHOPPING_ORDER_REFUND_REVERSAL', ?, ?, ?, ?, ?)
      `, [
        rec.member_id, rec.wallet_type, rec.debited_amount, balAfter, String(orderId),
        `Refund reversal of ${rec.wallet_type === 'SHOPPING_CASH' ? `₹${rec.debited_amount} Shopping Cash` : `${rec.debited_amount} MG Coins`} for Order #${orderNumber || rec.order_number} (${reason})`,
        nowIso
      ]);

      db.run('COMMIT');
      persistDatabase();

      return {
        success: true,
        reversed: true,
        memberId: rec.member_id,
        walletType: rec.wallet_type,
        refundedAmount: rec.debited_amount,
        balanceAfter: balAfter
      };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  }
};
