import crypto from 'crypto';
import { getDb, persistDatabase } from '../../db.js';
import { mgCompanyAndExpiryService, COMPANY_MEMBER_ID } from './mgCompanyAndExpiryService.js';

export const referralService = {
  // 1. Generate Non-Sequential, Secure Random Unique MG Member ID
  generateNextMemberId() {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    let uniqueId = '';
    let exists = true;
    let attempts = 0;

    while (exists && attempts < 1000) {
      attempts++;
      // Secure random 5-digit number (e.g. 09865, 48219) — strictly exclude reserved System/Company IDs
      const randomNum = crypto.randomInt(10000, 99999);
      uniqueId = `MG${String(randomNum).padStart(5, '0')}`;
      if (uniqueId === 'MG00000' || uniqueId === 'MG786369') continue;
      const checkMg = db.exec('SELECT id FROM mg_members WHERE UPPER(member_id) = ?', [uniqueId]);
      const checkUsr = db.exec("SELECT id FROM users WHERE UPPER(COALESCE(member_id, '')) = ? OR UPPER(COALESCE(customer_code, '')) = ?", [uniqueId, uniqueId]);
      const mgTaken = Boolean(checkMg[0] && checkMg[0].values && checkMg[0].values.length > 0);
      const usrTaken = Boolean(checkUsr[0] && checkUsr[0].values && checkUsr[0].values.length > 0);
      if (!mgTaken && !usrTaken) {
        exists = false;
      }
    }

    if (exists) {
      // Fallback if space is exhausted
      uniqueId = `MG${Date.now().toString().slice(-5)}`;
    }

    return uniqueId;
  },

  // 2. Validate Sponsor ID
  validateSponsor(sponsorId, selfMemberId = null) {
    const db = getDb();
    if (!db) return { valid: false, error: 'Database not available' };

    if (!sponsorId || typeof sponsorId !== 'string') {
      return { valid: false, error: 'Sponsor ID is required' };
    }

    const cleanSponsor = sponsorId.trim().toUpperCase();

    // Prevent self-referral
    if (selfMemberId && cleanSponsor === selfMemberId.trim().toUpperCase()) {
      return { valid: false, error: 'Self-referral is strictly prohibited.' };
    }

    // Recognize Permanent Reserved Company Root Account MG786369 canonically without treating it as an ordinary customer account
    if (cleanSponsor === COMPANY_MEMBER_ID) {
      const comp = mgCompanyAndExpiryService.ensureCompanyAccount();
      return {
        valid: true,
        sponsor: {
          id: COMPANY_MEMBER_ID,
          member_id: comp?.company_member_id || COMPANY_MEMBER_ID,
          name: comp?.company_name || 'MAGIZH SHOPPING',
          email: comp?.email || mgCompanyAndExpiryService.COMPANY_EMAIL,
          phone: comp?.mobile || mgCompanyAndExpiryService.COMPANY_MOBILE,
          status: comp?.status || 'ACTIVE',
          isActive: true,
          isCompanyAccount: true,
          isRootSponsor: true,
          isPermanent: true,
        },
      };
    }

    const res = db.exec('SELECT id, member_id, name, email, phone, membership_status FROM mg_members WHERE UPPER(member_id) = ?', [cleanSponsor]);
    if (!res[0] || !res[0].values[0]) {
      return { valid: false, error: `Sponsor ID "${cleanSponsor}" not found.` };
    }

    const [id, member_id, name, email, phone, status] = res[0].values[0];

    return {
      valid: true,
      sponsor: {
        id,
        member_id,
        name,
        email,
        phone,
        status,
        isActive: status === 'ACTIVE'
      }
    };
  },

  // 2b. Five-Level Referral Configuration (Level 5 defaults strictly to 0% / DISABLED until Admin compliance review)
  getFiveLevelConfig() {
    const db = getDb();
    const defaults = {
      config_id: 1,
      max_levels: 5,
      l1_enabled: true,
      l2_enabled: true,
      l3_enabled: true,
      l4_enabled: true,
      l5_enabled: false,
      l1_rate_percent: 2.0,
      l2_rate_percent: 3.0,
      l3_rate_percent: 5.0,
      l4_rate_percent: 10.0,
      l5_rate_percent: 0.0,
      max_total_allocation_percent: 30.0,
      starter_l1_flat_amount: 20.0,
      starter_l2_flat_amount: 30.0,
      starter_l3_flat_amount: 50.0,
      starter_l4_flat_amount: 100.0,
      starter_l5_flat_amount: 0.0,
      compliance_reviewed: false,
      compliance_notes: 'Level 5 commission remains disabled (0%) until Admin completes Indian legal/compliance review and explicitly activates it.',
      updated_by: 'System',
      updated_at: new Date().toISOString()
    };
    if (!db) return defaults;
    try {
      const res = db.exec('SELECT * FROM mg_five_level_referral_config WHERE config_id = 1');
      if (!res[0] || !res[0].values[0]) return defaults;
      const cols = res[0].columns;
      const row = {};
      cols.forEach((c, i) => { row[c] = res[0].values[0][i]; });
      const activeTotal =
        (row.l1_enabled ? Number(row.l1_rate_percent || 0) : 0) +
        (row.l2_enabled ? Number(row.l2_rate_percent || 0) : 0) +
        (row.l3_enabled ? Number(row.l3_rate_percent || 0) : 0) +
        (row.l4_enabled ? Number(row.l4_rate_percent || 0) : 0) +
        (row.l5_enabled ? Number(row.l5_rate_percent || 0) : 0);
      return {
        ...row,
        l1_enabled: Boolean(row.l1_enabled),
        l2_enabled: Boolean(row.l2_enabled),
        l3_enabled: Boolean(row.l3_enabled),
        l4_enabled: Boolean(row.l4_enabled),
        l5_enabled: Boolean(row.l5_enabled),
        compliance_reviewed: Boolean(row.compliance_reviewed),
        active_total_allocation_percent: Math.round(activeTotal * 100) / 100
      };
    } catch (_) {
      return defaults;
    }
  },

  updateFiveLevelConfig(updates = {}, adminId = 'Admin', reason = 'Admin 5-Level Referral Config Update') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const existing = this.getFiveLevelConfig();

    const l1Rate = updates.l1_rate_percent !== undefined ? Number(updates.l1_rate_percent) : Number(existing.l1_rate_percent);
    const l2Rate = updates.l2_rate_percent !== undefined ? Number(updates.l2_rate_percent) : Number(existing.l2_rate_percent);
    const l3Rate = updates.l3_rate_percent !== undefined ? Number(updates.l3_rate_percent) : Number(existing.l3_rate_percent);
    const l4Rate = updates.l4_rate_percent !== undefined ? Number(updates.l4_rate_percent) : Number(existing.l4_rate_percent);
    const l5Rate = updates.l5_rate_percent !== undefined ? Number(updates.l5_rate_percent) : Number(existing.l5_rate_percent);
    const maxCap = updates.max_total_allocation_percent !== undefined ? Number(updates.max_total_allocation_percent) : Number(existing.max_total_allocation_percent || 30);

    for (const [label, v] of [['L1', l1Rate], ['L2', l2Rate], ['L3', l3Rate], ['L4', l4Rate], ['L5', l5Rate]]) {
      if (isNaN(v) || v < 0 || v > 50) {
        throw new Error(`Invalid ${label} percentage (${v}). Must be between 0% and 50%.`);
      }
    }
    if (isNaN(maxCap) || maxCap < 1 || maxCap > 50) {
      throw new Error('Maximum total commission allocation cap must be between 1% and 50%.');
    }

    const l1En = updates.l1_enabled !== undefined ? (updates.l1_enabled ? 1 : 0) : (existing.l1_enabled ? 1 : 0);
    const l2En = updates.l2_enabled !== undefined ? (updates.l2_enabled ? 1 : 0) : (existing.l2_enabled ? 1 : 0);
    const l3En = updates.l3_enabled !== undefined ? (updates.l3_enabled ? 1 : 0) : (existing.l3_enabled ? 1 : 0);
    const l4En = updates.l4_enabled !== undefined ? (updates.l4_enabled ? 1 : 0) : (existing.l4_enabled ? 1 : 0);
    const l5En = updates.l5_enabled !== undefined ? (updates.l5_enabled ? 1 : 0) : (existing.l5_enabled ? 1 : 0);

    const effectiveTotal =
      (l1En ? l1Rate : 0) +
      (l2En ? l2Rate : 0) +
      (l3En ? l3Rate : 0) +
      (l4En ? l4Rate : 0) +
      (l5En ? l5Rate : 0);

    if (effectiveTotal > maxCap) {
      throw new Error(`Combined active L1–L5 commission allocation (${effectiveTotal.toFixed(2)}%) exceeds maximum allowed cap (${maxCap.toFixed(2)}%).`);
    }

    const s1 = updates.starter_l1_flat_amount !== undefined ? Math.max(0, Number(updates.starter_l1_flat_amount)) : Number(existing.starter_l1_flat_amount ?? 20);
    const s2 = updates.starter_l2_flat_amount !== undefined ? Math.max(0, Number(updates.starter_l2_flat_amount)) : Number(existing.starter_l2_flat_amount ?? 30);
    const s3 = updates.starter_l3_flat_amount !== undefined ? Math.max(0, Number(updates.starter_l3_flat_amount)) : Number(existing.starter_l3_flat_amount ?? 50);
    const s4 = updates.starter_l4_flat_amount !== undefined ? Math.max(0, Number(updates.starter_l4_flat_amount)) : Number(existing.starter_l4_flat_amount ?? 100);
    const s5 = updates.starter_l5_flat_amount !== undefined ? Math.max(0, Number(updates.starter_l5_flat_amount)) : Number(existing.starter_l5_flat_amount ?? 0);

    const complianceReviewed = updates.compliance_reviewed !== undefined ? (updates.compliance_reviewed ? 1 : 0) : (existing.compliance_reviewed ? 1 : 0);
    const complianceNotes = updates.compliance_notes !== undefined ? String(updates.compliance_notes).trim() : (existing.compliance_notes || '');
    const nowIso = new Date().toISOString();

    db.run(`
      INSERT INTO mg_five_level_referral_config (
        config_id, max_levels, l1_enabled, l2_enabled, l3_enabled, l4_enabled, l5_enabled,
        l1_rate_percent, l2_rate_percent, l3_rate_percent, l4_rate_percent, l5_rate_percent,
        max_total_allocation_percent,
        starter_l1_flat_amount, starter_l2_flat_amount, starter_l3_flat_amount, starter_l4_flat_amount, starter_l5_flat_amount,
        compliance_reviewed, compliance_notes, updated_by, updated_at
      ) VALUES (1, 5, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(config_id) DO UPDATE SET
        l1_enabled = excluded.l1_enabled,
        l2_enabled = excluded.l2_enabled,
        l3_enabled = excluded.l3_enabled,
        l4_enabled = excluded.l4_enabled,
        l5_enabled = excluded.l5_enabled,
        l1_rate_percent = excluded.l1_rate_percent,
        l2_rate_percent = excluded.l2_rate_percent,
        l3_rate_percent = excluded.l3_rate_percent,
        l4_rate_percent = excluded.l4_rate_percent,
        l5_rate_percent = excluded.l5_rate_percent,
        max_total_allocation_percent = excluded.max_total_allocation_percent,
        starter_l1_flat_amount = excluded.starter_l1_flat_amount,
        starter_l2_flat_amount = excluded.starter_l2_flat_amount,
        starter_l3_flat_amount = excluded.starter_l3_flat_amount,
        starter_l4_flat_amount = excluded.starter_l4_flat_amount,
        starter_l5_flat_amount = excluded.starter_l5_flat_amount,
        compliance_reviewed = excluded.compliance_reviewed,
        compliance_notes = excluded.compliance_notes,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `, [
      l1En, l2En, l3En, l4En, l5En,
      l1Rate, l2Rate, l3Rate, l4Rate, l5Rate,
      maxCap,
      s1, s2, s3, s4, s5,
      complianceReviewed, complianceNotes, adminId, nowIso
    ]);

    const updated = this.getFiveLevelConfig();
    try {
      db.run(`
        INSERT INTO mg_admin_configuration_audit (
          entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
        ) VALUES ('FIVE_LEVEL_REFERRAL_CONFIG', '1', 'UPDATE', ?, ?, ?, ?, ?)
      `, [JSON.stringify(existing), JSON.stringify(updated), adminId, reason, nowIso]);
    } catch (_) {}

    persistDatabase();
    return updated;
  },

  getFiveLevelReferralLedger(limit = 100) {
    const db = getDb();
    if (!db) return [];
    try {
      const res = db.exec(`
        SELECT l.*,
               src.name AS source_member_name,
               ben.name AS beneficiary_name,
               p.plan_name
        FROM mg_five_level_referral_ledger l
        LEFT JOIN mg_members src ON UPPER(src.member_id) = UPPER(l.source_member_id)
        LEFT JOIN mg_members ben ON UPPER(ben.member_id) = UPPER(l.beneficiary_member_id)
        LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
        ORDER BY l.ledger_id DESC
        LIMIT ?
      `, [Math.max(1, Math.min(500, Number(limit) || 100))]);
      if (!res[0]) return [];
      const cols = res[0].columns;
      return res[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    } catch (_) {
      return [];
    }
  },

  // 3. Five-Level Referral Commission Distribution (Preserves Starter L1=₹20, L2=₹30, L3=₹50, L4=₹100; L5 strictly 0 until Admin enables)
  distributeFourTierReferrals(sourceActivationId, newMemberId, directSponsorId, options = {}) {
    const db = getDb();
    if (!db) return { success: false, error: 'Database not initialized' };

    const cfg = this.getFiveLevelConfig();
    const tierRates = [
      { tier: 1, amount: cfg.l1_enabled ? Number(cfg.starter_l1_flat_amount ?? 20.0) : 0 },
      { tier: 2, amount: cfg.l2_enabled ? Number(cfg.starter_l2_flat_amount ?? 30.0) : 0 },
      { tier: 3, amount: cfg.l3_enabled ? Number(cfg.starter_l3_flat_amount ?? 50.0) : 0 },
      { tier: 4, amount: cfg.l4_enabled ? Number(cfg.starter_l4_flat_amount ?? 100.0) : 0 },
      { tier: 5, amount: cfg.l5_enabled ? Number(cfg.starter_l5_flat_amount ?? 0.0) : 0 }
    ];

    let currentBeneficiary = directSponsorId ? directSponsorId.trim().toUpperCase() : null;
    const nowIso = new Date().toISOString();
    const distributed = [];
    const visited = new Set();

    for (const rate of tierRates) {
      if (rate.amount <= 0) continue;

      let beneficiaryUserId = null;
      let beneficiaryMemberId = null;
      let beneficiaryName = null;
      let nextSponsorId = null;
      let beneficiaryStatus = null;

      if (currentBeneficiary && !visited.has(currentBeneficiary)) {
        visited.add(currentBeneficiary);
        if (currentBeneficiary === COMPANY_MEMBER_ID) {
          beneficiaryMemberId = COMPANY_MEMBER_ID;
          beneficiaryName = 'MAGIZH SHOPPING';
          beneficiaryStatus = 'COMPANY';
          nextSponsorId = null;
        } else {
          const userRes = db.exec('SELECT id, member_id, name, sponsor_id, membership_status FROM mg_members WHERE UPPER(member_id) = ?', [currentBeneficiary]);
          if (userRes[0] && userRes[0].values[0]) {
            [beneficiaryUserId, beneficiaryMemberId, beneficiaryName, nextSponsorId, beneficiaryStatus] = userRes[0].values[0];
          }
        }
      }

      // Evaluate eligibility: MG00000 / MG786369 / missing / inactive sponsors NEVER receive member referral payout;
      // unallocated amount routes atomically & idempotently to Reserved Company Account MG786369!
      const cleanBen = String(beneficiaryMemberId || '').trim().toUpperCase();
      const isReservedOrRoot = cleanBen === 'MG00000' || cleanBen === COMPANY_MEMBER_ID;
      const shouldCredit = Boolean(beneficiaryMemberId) && !isReservedOrRoot && beneficiaryStatus === 'ACTIVE' && rate.amount > 0;
      const routingReason = !beneficiaryMemberId
        ? `No Level ${rate.tier} upline sponsor exists for ${newMemberId}`
        : isReservedOrRoot
        ? `Level ${rate.tier} sponsor (${cleanBen}) is a reserved System/Company account`
        : `Level ${rate.tier} sponsor (${cleanBen}) is not ACTIVE (${beneficiaryStatus || 'UNKNOWN'})`;

      if (beneficiaryMemberId && !isReservedOrRoot) {
        try {
          const fiveIdem = `STARTER-ACT:${sourceActivationId}:${beneficiaryMemberId}:L${rate.tier}`;
          db.run(`
            INSERT OR IGNORE INTO mg_five_level_referral_ledger (
              idempotency_key, source_event_id, source_event_type, plan_id,
              source_member_id, beneficiary_member_id, referral_level,
              base_amount, commission_rate_percent, commission_amount,
              wallet_type, commission_status, created_at
            ) VALUES (?, ?, 'STARTER_ACTIVATION', 'PLAN_STARTER_1100', ?, ?, ?, 1100.0, 0.0, ?, 'WITHDRAWAL_CASH', ?, ?)
          `, [
            fiveIdem, sourceActivationId, newMemberId, beneficiaryMemberId, rate.tier,
            shouldCredit ? rate.amount : 0.0,
            shouldCredit ? 'CREDITED' : 'ROUTED_TO_COMPANY',
            nowIso
          ]);
        } catch (_) {}
      }

      if (!shouldCredit) {
        try {
          const compRes = mgCompanyAndExpiryService.recordCompanyRoutedReferral({
            sourceTxId: String(sourceActivationId),
            sourceEventType: 'STARTER_ACTIVATION',
            downlineMemberId: newMemberId,
            ineligibleSponsorId: cleanBen || null,
            planId: 'PLAN_STARTER_1100',
            planCode: 'STARTER',
            planName: 'Starter',
            referralLevel: rate.tier,
            eligibleBaseAmount: 1100.0,
            commissionPercent: 0,
            amount: rate.amount,
            routingReason,
            idempotencyKey: `STARTER-COMP-REF:${sourceActivationId}:L${rate.tier}`,
            createdAt: nowIso,
            inTransaction: true,
          });
          distributed.push({
            tier: rate.tier,
            beneficiary: COMPANY_MEMBER_ID,
            name: 'MAGIZH SHOPPING',
            amount: rate.amount,
            routedToCompany: true,
            duplicatePrevented: Boolean(compRes?.duplicatePrevented),
            routingReason,
          });
        } catch (compErr) {
          console.error(`[ReferralService] Company routing error L${rate.tier}:`, compErr.message);
        }
        currentBeneficiary = nextSponsorId ? nextSponsorId.trim().toUpperCase() : null;
        continue;
      }

      // Only credit eligible ACTIVE members with positive rate
      if (shouldCredit) {
        // Insert into mg_four_tier_referral_ledger for L1-L4 (existing constraint preserved)
        try {
          if (rate.tier <= 4) {
            db.run(`
              INSERT INTO mg_four_tier_referral_ledger (
                source_activation_id, new_member_id, beneficiary_member_id,
                referral_tier, incentive_amount, commission_status, created_at
              ) VALUES (?, ?, ?, ?, ?, 'CREDITED', ?)
            `, [sourceActivationId, newMemberId, beneficiaryMemberId, rate.tier, rate.amount, nowIso]);
          }

          // Credit beneficiary wallet (Withdrawal Cash)
          db.run(`
            INSERT INTO mg_unified_wallets (user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at)
            VALUES (?, ?, 0.0, 0.0, ?, ?, ?)
            ON CONFLICT(member_id) DO UPDATE SET
              withdrawal_cash_balance = withdrawal_cash_balance + ?,
              lifetime_earnings = lifetime_earnings + ?,
              updated_at = ?
          `, [
            beneficiaryUserId, beneficiaryMemberId, rate.amount, rate.amount, nowIso,
            rate.amount, rate.amount, nowIso
          ]);

          // Fetch balance after
          const balRes = db.exec('SELECT withdrawal_cash_balance FROM mg_unified_wallets WHERE member_id = ?', [beneficiaryMemberId]);
          const balanceAfter = balRes[0]?.values[0]?.[0] || rate.amount;

          // Log transaction
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, created_at
            ) VALUES (?, 'WITHDRAWAL_CASH', 'CREDIT', 'REFERRAL_INCENTIVE', ?, ?, ?, ?, ?)
          `, [
            beneficiaryMemberId,
            rate.amount,
            balanceAfter,
            sourceActivationId,
            `L${rate.tier} Referral Activation Commission (₹${rate.amount}) from ${newMemberId}`,
            nowIso
          ]);

          distributed.push({
            tier: rate.tier,
            beneficiary: beneficiaryMemberId,
            name: beneficiaryName,
            amount: rate.amount
          });
        } catch (err) {
          console.error(`[ReferralService] Failed/Duplicate credit L${rate.tier} to ${beneficiaryMemberId}:`, err.message);
        }
      }

      currentBeneficiary = nextSponsorId ? nextSponsorId.trim().toUpperCase() : null;
    }

    if (!options.skipPersist) {
      persistDatabase();
    }
    return { success: true, sourceActivationId, newMemberId, distributed };
  },

  // 4. Get 5-Level Referral Network (L1 through L5 with cycle guard)
  getReferralNetwork(memberId) {
    const db = getDb();
    if (!db) return { tiers: { 1: [], 2: [], 3: [], 4: [], 5: [] }, totalCount: 0 };

    const cleanMemberId = memberId.trim().toUpperCase();
    const network = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    const seen = new Set([cleanMemberId]);

    let parentIds = [cleanMemberId];
    for (let lvl = 1; lvl <= 5; lvl++) {
      if (parentIds.length === 0) break;
      const placeholders = parentIds.map(() => '?').join(',');
      const res = db.exec(`
        SELECT member_id, name, email, phone, membership_status, created_at, sponsor_id
        FROM mg_members WHERE UPPER(sponsor_id) IN (${placeholders}) ORDER BY id DESC
      `, parentIds);

      const nextParents = [];
      if (res[0]) {
        const cols = res[0].columns;
        for (const row of res[0].values) {
          const item = {};
          cols.forEach((c, i) => { item[c] = row[i]; });
          const upperMem = String(item.member_id || '').toUpperCase();
          if (upperMem && !seen.has(upperMem)) {
            seen.add(upperMem);
            network[lvl].push(item);
            nextParents.push(upperMem);
          }
        }
      }
      parentIds = nextParents;
    }

    const totalCount =
      network[1].length + network[2].length + network[3].length + network[4].length + network[5].length;
    return { tiers: network, totalCount };
  },

  // 5. Get Member Referral Summary & Earnings (5-Level Structure + Plan-Wise Attribution)
  getReferralSummary(memberId) {
    const db = getDb();
    if (!db) return null;

    const cleanMemberId = memberId.trim().toUpperCase();

    // Direct count
    const dRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE UPPER(sponsor_id) = ?", [cleanMemberId]);
    const directCount = dRes[0]?.values[0]?.[0] || 0;

    // Active direct count
    const aRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE UPPER(sponsor_id) = ? AND membership_status = 'ACTIVE'", [cleanMemberId]);
    const activeDirectCount = aRes[0]?.values[0]?.[0] || 0;

    // Total referral earnings across legacy 4-tier + multi-plan attributions + 5-level L5 credits
    const eRes = db.exec("SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger WHERE UPPER(beneficiary_member_id) = ?", [cleanMemberId]);
    const legacyEarned = Number(eRes[0]?.values[0]?.[0] || 0);
    const mpRes = db.exec("SELECT COALESCE(SUM(commission_amount), 0) FROM mg_plan_referral_attributions WHERE UPPER(beneficiary_member_id) = ? AND commission_status IN ('CREDITED','PAID')", [cleanMemberId]);
    const mpEarned = Number(mpRes[0]?.values[0]?.[0] || 0);
    const totalEarned = Math.round((legacyEarned + mpEarned) * 100) / 100;

    const network = this.getReferralNetwork(cleanMemberId);
    const fiveLevelConfig = this.getFiveLevelConfig();

    // Plan-wise referral breakdown (referred members who enrolled in any plan)
    let planWiseReferrals = [];
    try {
      const pRes = db.exec(`
        SELECT p.plan_id, p.plan_name, p.plan_code,
               COUNT(DISTINCT e.member_id) AS referred_enrollments,
               SUM(CASE WHEN e.enrollment_status IN ('ACTIVE','GRACE_PERIOD') THEN 1 ELSE 0 END) AS active_referred_enrollments
        FROM mg_membership_plans p
        LEFT JOIN mg_member_plan_enrollments e ON e.plan_id = p.plan_id AND UPPER(e.sponsor_id) = ?
        WHERE p.status = 'ACTIVE'
        GROUP BY p.plan_id
        ORDER BY p.is_original_plan DESC, p.joining_amount ASC
      `, [cleanMemberId]);
      if (pRes[0]) {
        const cols = pRes[0].columns;
        planWiseReferrals = pRes[0].values.map((row) => {
          const obj = {};
          cols.forEach((c, i) => { obj[c] = row[i]; });
          return obj;
        });
      }
    } catch (_) {}

    return {
      memberId: cleanMemberId,
      referralCode: cleanMemberId,
      referralLinkPath: `/join/${cleanMemberId}`,
      maxLevels: 5,
      directReferralsCount: directCount,
      activeDirectCount,
      totalNetworkCount: network.totalCount,
      levelCounts: {
        1: network.tiers[1].length,
        2: network.tiers[2].length,
        3: network.tiers[3].length,
        4: network.tiers[4].length,
        5: network.tiers[5].length
      },
      totalReferralEarnings: totalEarned,
      network: network.tiers,
      planWiseReferrals,
      fiveLevelConfig,
      threeReferralRequirement: {
        required: 3,
        completed: activeDirectCount,
        percent: Math.min(100, Math.round((activeDirectCount / 3) * 100)),
        status: activeDirectCount >= 3 ? 'QUALIFIED' : 'IN_PROGRESS',
        isBlocking: false // Tracking and reporting only mode
      }
    };
  },

  // ---------------------------------------------------------------------------
  // ADMIN 7TH MENU: REFERRAL NETWORK & TRACKING REPORTING METHODS
  // ---------------------------------------------------------------------------

  // Submenu 1: Referral Members (All members with sponsor attribution)
  getAllReferralMembers() {
    const db = getDb();
    if (!db) return [];
    const res = db.exec(`
      SELECT 
        u.member_id, u.name, u.email, u.phone, u.sponsor_id,
        s.name AS sponsor_name, u.membership_status, u.mg_level,
        u.created_at, u.membership_activated_at
      FROM mg_members u
      LEFT JOIN mg_members s ON UPPER(u.sponsor_id) = UPPER(s.member_id)
      WHERE u.member_id != 'MG00000' AND u.sponsor_id IS NOT NULL AND u.sponsor_id != ''
      ORDER BY u.id DESC
    `);
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map(row => {
      const obj = {};
      cols.forEach((c, i) => obj[c] = row[i]);
      return obj;
    });
  },

  // Submenu 2: Sponsor Details (All sponsors and their performance)
  getSponsorDetailsList() {
    const db = getDb();
    if (!db) return [];
    const res = db.exec(`
      SELECT 
        s.member_id, s.name, s.email, s.phone, s.membership_status, s.mg_level,
        COUNT(u.id) AS total_referrals,
        SUM(CASE WHEN u.membership_status = 'ACTIVE' THEN 1 ELSE 0 END) AS active_referrals,
        COALESCE(SUM(l.incentive_amount), 0.0) AS total_earned_commission
      FROM mg_members s
      JOIN mg_members u ON UPPER(u.sponsor_id) = UPPER(s.member_id)
      LEFT JOIN mg_four_tier_referral_ledger l ON UPPER(l.beneficiary_member_id) = UPPER(s.member_id)
      WHERE s.member_id IS NOT NULL AND s.member_id != ''
      GROUP BY s.member_id
      ORDER BY active_referrals DESC, total_referrals DESC
    `);
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map(row => {
      const obj = {};
      cols.forEach((c, i) => obj[c] = row[i]);
      return obj;
    });
  },

  // Submenu 3: Referral Counts Summary
  getReferralCountsSummary() {
    const db = getDb();
    if (!db) return {};

    const totalReferredRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE member_id != 'MG00000' AND sponsor_id IS NOT NULL AND sponsor_id != ''");
    const totalReferred = totalReferredRes[0]?.values[0]?.[0] || 0;

    const activeReferredRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE member_id != 'MG00000' AND sponsor_id IS NOT NULL AND sponsor_id != '' AND membership_status = 'ACTIVE'");
    const activeReferred = activeReferredRes[0]?.values[0]?.[0] || 0;

    const pendingReferredRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE member_id != 'MG00000' AND sponsor_id IS NOT NULL AND sponsor_id != '' AND membership_status != 'ACTIVE'");
    const pendingReferred = pendingReferredRes[0]?.values[0]?.[0] || 0;

    const uniqueSponsorsRes = db.exec("SELECT COUNT(DISTINCT sponsor_id) FROM mg_members WHERE member_id != 'MG00000' AND sponsor_id IS NOT NULL AND sponsor_id != ''");
    const uniqueSponsors = uniqueSponsorsRes[0]?.values[0]?.[0] || 0;

    const totalIncentiveRes = db.exec("SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger");
    const totalIncentiveDisbursed = totalIncentiveRes[0]?.values[0]?.[0] || 0;

    return {
      totalReferredMembers: totalReferred,
      activeReferrals: activeReferred,
      pendingReferrals: pendingReferred,
      totalActiveSponsors: uniqueSponsors,
      totalIncentiveDisbursed,
      averageReferralsPerSponsor: uniqueSponsors > 0 ? (activeReferred / uniqueSponsors).toFixed(1) : '0.0'
    };
  },

  // Submenu 4: Referral Income Ledger (4-Tier Audit Ledger)
  getReferralIncomeLedger(limit = 100) {
    const db = getDb();
    if (!db) return [];
    const res = db.exec(`
      SELECT 
        l.transaction_id AS id, l.transaction_id, l.source_activation_id, l.new_member_id, nu.name AS new_member_name,
        l.beneficiary_member_id, bu.name AS beneficiary_name,
        l.referral_tier, l.incentive_amount, l.commission_status, l.created_at
      FROM mg_four_tier_referral_ledger l
      LEFT JOIN mg_members nu ON UPPER(nu.member_id) = UPPER(l.new_member_id)
      LEFT JOIN mg_members bu ON UPPER(bu.member_id) = UPPER(l.beneficiary_member_id)
      ORDER BY l.transaction_id DESC
      LIMIT ?
    `, [limit]);
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map(row => {
      const obj = {};
      cols.forEach((c, i) => obj[c] = row[i]);
      return obj;
    });
  },

  // Submenu 5: Level-wise Referral Report (L1:3, L2:6, L3:9, L4:12, L5:15, L6:18, L7:Config)
  getLevelwiseReferralReport() {
    const db = getDb();
    if (!db) return [];

    const thresholds = [
      { level: 1, name: 'Level 1 (Entry)', requiredReferrals: 3 },
      { level: 2, name: 'Level 2 (Bronze)', requiredReferrals: 6 },
      { level: 3, name: 'Level 3 (Silver)', requiredReferrals: 9 },
      { level: 4, name: 'Level 4 (Gold)', requiredReferrals: 12 },
      { level: 5, name: 'Level 5 (Diamond)', requiredReferrals: 15 },
      { level: 6, name: 'Level 6 (Crown)', requiredReferrals: 18 },
      { level: 7, name: 'Level 7 (Ambassador)', requiredReferrals: 21 }
    ];

    return thresholds.map(t => {
      // Members currently enrolled in this level
      const enrolledRes = db.exec('SELECT COUNT(*) FROM mg_member_seniority_queue WHERE level_number = ?', [t.level]);
      const totalEnrolledInLevel = enrolledRes[0]?.values[0]?.[0] || 0;

      // Members who have achieved this referral threshold
      const achievedRes = db.exec(`
        SELECT COUNT(*) FROM (
          SELECT sponsor_id, COUNT(*) AS active_count
          FROM mg_members
          WHERE membership_status = 'ACTIVE' AND sponsor_id IS NOT NULL AND sponsor_id != ''
          GROUP BY sponsor_id
          HAVING active_count >= ?
        )
      `, [t.requiredReferrals]);
      const membersAchievedThreshold = achievedRes[0]?.values[0]?.[0] || 0;

      return {
        levelNumber: t.level,
        levelName: t.name,
        requiredReferrals: t.requiredReferrals,
        totalEnrolledInLevel,
        membersAchievedThreshold
      };
    });
  },

  // Submenu 6: Pending vs Approved Referral Details
  getPendingVsApprovedReferrals() {
    const db = getDb();
    if (!db) return { pending: [], approved: [] };

    const fetchList = (status) => {
      const res = db.exec(`
        SELECT 
          u.member_id, u.name, u.email, u.phone, u.sponsor_id,
          s.name AS sponsor_name, u.membership_status, u.created_at
        FROM mg_members u
        LEFT JOIN mg_members s ON UPPER(u.sponsor_id) = UPPER(s.member_id)
        WHERE u.member_id != 'MG00000' AND u.sponsor_id IS NOT NULL AND u.sponsor_id != ''
          AND ${status === 'ACTIVE' ? "u.membership_status = 'ACTIVE'" : "u.membership_status != 'ACTIVE'"}
        ORDER BY u.id DESC
        LIMIT 50
      `);
      if (!res[0]) return [];
      const cols = res[0].columns;
      return res[0].values.map(row => {
        const obj = {};
        cols.forEach((c, i) => obj[c] = row[i]);
        return obj;
      });
    };

    return {
      pending: fetchList('PENDING'),
      approved: fetchList('ACTIVE')
    };
  },

  // Submenu 7: Member-wise Search (Direct search of any member's referral genealogy)
  searchMemberReferralTree(query) {
    const db = getDb();
    if (!db) return null;
    const cleanQ = (query || '').trim().toUpperCase();
    if (!cleanQ) return null;

    const userRes = db.exec(`
      SELECT id, member_id, name, email, phone, sponsor_id, membership_status, mg_level, created_at
      FROM mg_members
      WHERE UPPER(member_id) = ? OR UPPER(email) = ? OR phone = ?
    `, [cleanQ, cleanQ.toLowerCase(), cleanQ]);

    if (!userRes[0] || !userRes[0].values[0]) {
      return null;
    }

    const [id, member_id, name, email, phone, sponsor_id, status, level, created_at] = userRes[0].values[0];

    // Get sponsor name if any
    let sponsorName = 'None (Direct Root)';
    if (sponsor_id) {
      const spRes = db.exec('SELECT name FROM mg_members WHERE UPPER(member_id) = ?', [sponsor_id.toUpperCase()]);
      if (spRes[0] && spRes[0].values[0]) {
        sponsorName = spRes[0].values[0][0];
      }
    }

    const summary = this.getReferralSummary(member_id);

    return {
      profile: { id, member_id, name, email, phone, sponsor_id, sponsor_name: sponsorName, status, level, created_at },
      summary
    };
  }
};
