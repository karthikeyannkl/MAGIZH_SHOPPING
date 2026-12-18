// V6.2 Central Claim, Immutable Incentive Ledger & Unified Withdrawal Service
// Single Source of Truth:
// - Every eligible Referral Income, Slot Release Income, Level Incentive & Other Incentive
//   can be claimed individually (once only, protected by UNIQUE(source_ref_id)) into the
//   Central Main Withdrawal Pool.
// - Minimum Withdrawal Amount: ₹1,000.
// - Three Main Withdrawal Choices:
//   Option A: Full Withdrawal (or partial >= ₹1,000)
//   Option B: Next Level Upgrade Allocation (eligibility-gated; remaining stays in Central Pool)
//   Option C: Next Level Upgrade + Withdraw Remaining (eligibility-gated; remaining >= ₹1,000)
// - Zero double-counting, zero double-claim, zero double-withdraw, and automatic refund on Reject/Cancel.

import crypto from 'crypto';
import { getDb, persistDatabase } from '../../db.js';
import { mgMultiPlanService } from './mgMultiPlanService.js';
import { ORIGINAL_STARTER_PLAN_ID } from '../mgSchema.js';
import { mgCommissionService } from './mgCommissionService.js';
import { mgSeniorityQueueService } from './mgSeniorityQueueService.js';
import { membershipService } from './membershipService.js';
import { mgCompanyAndExpiryService } from './mgCompanyAndExpiryService.js';

export const CENTRAL_MIN_WITHDRAWAL = 1000;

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

function genTxId(prefix) {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export const mgCentralIncentiveService = {
  /**
   * V6.4 Admin-Configurable Central Withdrawal Methods (ZERO hardcoding in frontend!).
   * Historical transactions preserve their own snapshot percentages at submission time.
   */
  getWithdrawalConfig() {
    const db = getDb();
    if (!db) {
      return {
        shoppingCashBonusPercent: 20,
        bankSplitPercent: 70,
        shoppingCashSplitPercent: 30,
        option1Enabled: true,
        option2Enabled: true,
        minWithdrawalAmount: CENTRAL_MIN_WITHDRAWAL,
        autoApproveEnabled: false,
        updatedBy: 'System',
        updatedAt: null,
      };
    }
    const row = rowToObj(db.exec('SELECT * FROM mg_central_withdrawal_config WHERE id = 1'), 0);
    if (!row) {
      return {
        shoppingCashBonusPercent: 20,
        bankSplitPercent: 70,
        shoppingCashSplitPercent: 30,
        option1Enabled: true,
        option2Enabled: true,
        minWithdrawalAmount: CENTRAL_MIN_WITHDRAWAL,
        autoApproveEnabled: false,
        updatedBy: 'System',
        updatedAt: null,
      };
    }
    return {
      shoppingCashBonusPercent: Number(row.shopping_cash_bonus_percent ?? 20),
      bankSplitPercent: Number(row.bank_split_percent ?? 70),
      shoppingCashSplitPercent: Number(row.shopping_cash_split_percent ?? 30),
      option1Enabled: Boolean(row.option1_enabled),
      option2Enabled: Boolean(row.option2_enabled),
      minWithdrawalAmount: Number(row.min_withdrawal_amount ?? CENTRAL_MIN_WITHDRAWAL),
      autoApproveEnabled: Boolean(row.auto_approve_enabled),
      updatedBy: row.updated_by || 'System',
      updatedAt: row.updated_at || null,
    };
  },

  updateWithdrawalConfig(payload = {}, adminId = 'Admin', reason = 'Admin Withdrawal Method Config Update') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const prev = this.getWithdrawalConfig();
    const bonusPct = payload.shoppingCashBonusPercent !== undefined
      ? Number(payload.shoppingCashBonusPercent)
      : Number(payload.shopping_cash_bonus_percent ?? prev.shoppingCashBonusPercent);
    const bankPct = payload.bankSplitPercent !== undefined
      ? Number(payload.bankSplitPercent)
      : Number(payload.bank_split_percent ?? prev.bankSplitPercent);
    const scSplitPct = payload.shoppingCashSplitPercent !== undefined
      ? Number(payload.shoppingCashSplitPercent)
      : Number(payload.shopping_cash_split_percent ?? prev.shoppingCashSplitPercent);
    const opt1 = payload.option1Enabled !== undefined
      ? (payload.option1Enabled ? 1 : 0)
      : payload.option1_enabled !== undefined
      ? (payload.option1_enabled ? 1 : 0)
      : (prev.option1Enabled ? 1 : 0);
    const opt2 = payload.option2Enabled !== undefined
      ? (payload.option2Enabled ? 1 : 0)
      : payload.option2_enabled !== undefined
      ? (payload.option2_enabled ? 1 : 0)
      : (prev.option2Enabled ? 1 : 0);
    const minWd = payload.minWithdrawalAmount !== undefined
      ? Number(payload.minWithdrawalAmount)
      : Number(payload.min_withdrawal_amount ?? prev.minWithdrawalAmount);
    const autoApprove = payload.autoApproveEnabled !== undefined
      ? (payload.autoApproveEnabled ? 1 : 0)
      : payload.auto_approve_enabled !== undefined
      ? (payload.auto_approve_enabled ? 1 : 0)
      : (prev.autoApproveEnabled ? 1 : 0);

    if (!Number.isFinite(bonusPct) || bonusPct < 0 || bonusPct > 500) {
      throw new Error('Shopping Cash conversion bonus percentage must be between 0% and 500%.');
    }
    if (!Number.isFinite(bankPct) || bankPct < 0 || bankPct > 100) {
      throw new Error('Bank withdrawal split percentage must be between 0% and 100%.');
    }
    if (!Number.isFinite(scSplitPct) || scSplitPct < 0 || scSplitPct > 100) {
      throw new Error('Shopping Cash split percentage must be between 0% and 100%.');
    }
    if (Math.abs((bankPct + scSplitPct) - 100) > 0.001) {
      throw new Error(`Bank withdrawal percentage (${bankPct}%) + Shopping Cash split percentage (${scSplitPct}%) must total exactly 100% (currently ${round2(bankPct + scSplitPct)}%).`);
    }
    if (!Number.isFinite(minWd) || minWd < 1) {
      throw new Error('Minimum withdrawal amount must be at least ₹1.');
    }

    const nowIso = new Date().toISOString();
    db.run('BEGIN TRANSACTION');
    try {
      db.run(`
        INSERT INTO mg_central_withdrawal_config (
          id, shopping_cash_bonus_percent, bank_split_percent, shopping_cash_split_percent,
          option1_enabled, option2_enabled, min_withdrawal_amount, auto_approve_enabled,
          updated_by, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          shopping_cash_bonus_percent = excluded.shopping_cash_bonus_percent,
          bank_split_percent = excluded.bank_split_percent,
          shopping_cash_split_percent = excluded.shopping_cash_split_percent,
          option1_enabled = excluded.option1_enabled,
          option2_enabled = excluded.option2_enabled,
          min_withdrawal_amount = excluded.min_withdrawal_amount,
          auto_approve_enabled = excluded.auto_approve_enabled,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `, [round2(bonusPct), round2(bankPct), round2(scSplitPct), opt1, opt2, round2(minWd), autoApprove, adminId, nowIso]);

      const updated = this.getWithdrawalConfig();
      db.run(`
        INSERT INTO mg_central_withdrawal_config_audit (
          previous_config_json, new_config_json, changed_by, reason, created_at
        ) VALUES (?, ?, ?, ?, ?)
      `, [JSON.stringify(prev), JSON.stringify(updated), adminId, String(reason || 'Admin Withdrawal Method Config Update'), nowIso]);

      db.run('COMMIT');
      persistDatabase();
      return updated;
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  getWithdrawalConfigAudit(limit = 50) {
    const db = getDb();
    if (!db) return [];
    return rowsToArr(
      db.exec('SELECT * FROM mg_central_withdrawal_config_audit ORDER BY audit_id DESC LIMIT ?', [Number(limit) || 50])
    );
  },

  /**
   * V6.3/V6.4 Level-Wise Referral Eligibility Check (Independent per Plan & Level).
   * Required Active Direct Referrals by Level:
   *   L1: 3, L2: 6, L3: 9, L4: 12, L5: 15, L6: 18, L7: 21 (or Admin-configured override on that Plan x Level).
   * CRITICAL: ALL 5 Slots within the SAME Level share the EXACT SAME referral requirement.
   * NEVER multiplies by the number of Slots claimed!
   */
  getLevelReferralEligibility(planId, memberId, levelNumber) {
    const db = getDb();
    const cleanId = String(memberId || '').trim().toUpperCase();
    const lvl = Math.max(1, Number(levelNumber || 1));
    const levelCfg = mgMultiPlanService.getPlanLevel(planId, lvl);
    const defaultReq = lvl * 3; // L1=3, L2=6, L3=9, L4=12, L5=15, L6=18, L7=21
    const requiredReferrals = Number(levelCfg?.referral_qualification_required ?? defaultReq);

    let completedReferrals = Number(
      db.exec(
        "SELECT COUNT(DISTINCT member_id) FROM mg_member_plan_enrollments WHERE plan_id = ? AND UPPER(sponsor_id) = ? AND enrollment_status IN ('ACTIVE', 'GRACE_PERIOD')",
        [planId, cleanId]
      )[0]?.values?.[0]?.[0] || 0
    );

    // For original Starter plan, honor legacy active direct mg_members if present
    if (planId === ORIGINAL_STARTER_PLAN_ID) {
      const legacyActive = Number(
        db.exec(
          "SELECT COUNT(*) FROM mg_members WHERE UPPER(sponsor_id) = ? AND membership_status = 'ACTIVE'",
          [cleanId]
        )[0]?.values?.[0]?.[0] || 0
      );
      completedReferrals = Math.max(completedReferrals, legacyActive);
    }

    const missingReferrals = Math.max(0, requiredReferrals - completedReferrals);
    return {
      planId,
      levelNumber: lvl,
      requiredReferrals,
      completedReferrals,
      missingReferrals,
      isReferralEligible: completedReferrals >= requiredReferrals,
    };
  },

  /**
   * Collects every strictly disjoint eligible earned item for a member across:
   * - REFERRAL_INCOME (5-level & legacy 4-tier referral ledgers)
   * - SLOT_INCENTIVE (released plan slots while level is in progress)
   * - LEVEL_INCENTIVE (completed-level slots + level upgrade upline commissions)
   * - OTHER_INCENTIVE (admin adjustments / product purchase withdrawal credits not in above)
   */
  collectMemberIncentiveItems(memberId) {
    const db = getDb();
    if (!db) return { items: [], claimsByRef: new Map(), claimsList: [] };

    const cleanId = String(memberId || '').trim().toUpperCase();
    const plans = mgMultiPlanService.getOrderedActivePlans();
    const planMap = new Map(plans.map((p) => [p.plan_id, p]));

    // Load all existing claims for this member
    const claimsList = rowsToArr(
      db.exec(
        'SELECT * FROM mg_incentive_claims WHERE UPPER(member_id) = ? ORDER BY claim_id DESC',
        [cleanId]
      )
    );
    const claimsByRef = new Map();
    for (const c of claimsList) {
      claimsByRef.set(String(c.source_ref_id), c);
    }

    const items = [];

    // 1. REFERRAL INCOME: Five-Level Referral Ledger (CREDITED / PAID)
    const fiveLvlRows = rowsToArr(
      db.exec(`
        SELECT l.*, COALESCE(p.plan_name, l.plan_id) AS plan_name, COALESCE(p.plan_code, '') AS plan_code, m.name AS source_member_name
        FROM mg_five_level_referral_ledger l
        LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
        LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(l.source_member_id)
        WHERE UPPER(l.beneficiary_member_id) = ? AND l.commission_status IN ('CREDITED', 'PAID') AND l.commission_amount > 0
        ORDER BY l.ledger_id DESC
      `, [cleanId])
    );

    for (const r of fiveLvlRows) {
      const refId = `FIVE_LVL:${r.ledger_id}`;
      const existingClaim = claimsByRef.get(refId) || null;
      items.push({
        sourceType: existingClaim?.source_type || 'REFERRAL_INCOME',
        sourceRefId: refId,
        planId: r.plan_id || ORIGINAL_STARTER_PLAN_ID,
        planName: r.plan_name || 'Starter',
        levelNumber: Number(r.referral_level || 1),
        slotNumber: null,
        amount: round2(r.commission_amount),
        description: `Referral L${r.referral_level} (${r.commission_rate_percent || 0}%) from ${r.source_member_name || r.source_member_id} [${r.plan_name || 'Starter'}]`,
        createdAt: r.created_at,
        status: existingClaim ? 'CLAIMED' : 'PENDING_CLAIM',
        claimTxId: existingClaim?.claim_tx_id || null,
        claimedAt: existingClaim?.created_at || null,
        legacySettled: false,
        claimEligible: !existingClaim,
        ineligibleReason: null,
      });
    }

    // 1b. REFERRAL INCOME: Legacy Four-Tier Referral Ledger
    const fourTierRows = rowsToArr(
      db.exec(`
        SELECT l.*, m.name AS source_member_name
        FROM mg_four_tier_referral_ledger l
        LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(l.new_member_id)
        WHERE UPPER(l.beneficiary_member_id) = ? AND l.incentive_amount > 0
        ORDER BY l.transaction_id DESC
      `, [cleanId])
    );
    for (const r of fourTierRows) {
      const refId = `FOUR_TIER:${r.transaction_id}`;
      const existingClaim = claimsByRef.get(refId) || null;
      items.push({
        sourceType: existingClaim?.source_type || 'REFERRAL_INCOME',
        sourceRefId: refId,
        planId: ORIGINAL_STARTER_PLAN_ID,
        planName: 'Starter',
        levelNumber: Number(r.referral_tier || 1),
        slotNumber: null,
        amount: round2(r.incentive_amount),
        description: `Referral Tier ${r.referral_tier || 1} from ${r.source_member_name || r.new_member_id}`,
        createdAt: r.created_at,
        status: existingClaim ? 'CLAIMED' : 'PENDING_CLAIM',
        claimTxId: existingClaim?.claim_tx_id || null,
        claimedAt: existingClaim?.created_at || null,
        legacySettled: false,
        claimEligible: !existingClaim,
        ineligibleReason: null,
      });
    }

    // 2. SLOT RELEASE INCOME & LEVEL INCENTIVE from mg_plan_slot_records
    //    V6.3: Enforces Level-wise Active Direct Referral requirement (L1:3, L2:6, L3:9, L4:12, L5:15, L6:18, L7:21)
    //    independently per Plan & Level — ALL 5 Slots in the same Level share the exact same referral requirement!
    const slotRows = rowsToArr(
      db.exec(`
        SELECT s.*, COALESCE(p.plan_name, s.plan_id) AS plan_name, COALESCE(p.plan_code, '') AS plan_code,
               COALESCE(lc.max_slots_per_member, 5) AS max_slots_for_level
        FROM mg_plan_slot_records s
        LEFT JOIN mg_membership_plans p ON p.plan_id = s.plan_id
        LEFT JOIN mg_plan_level_configurations lc ON lc.plan_id = s.plan_id AND lc.level_number = s.level_number
        WHERE UPPER(s.member_id) = ? AND s.incentive_amount > 0
        ORDER BY s.plan_id ASC, s.level_number ASC, s.slot_number ASC
      `, [cleanId])
    );

    // Count earned slots per (enrollment_id, level_number) to distinguish in-progress Slot Releases vs completed Level Incentives
    const levelSlotCounts = new Map();
    for (const s of slotRows) {
      const key = `${s.enrollment_id}|${s.level_number}`;
      levelSlotCounts.set(key, (levelSlotCounts.get(key) || 0) + 1);
    }

    const levelRefCache = new Map();
    for (const s of slotRows) {
      const refId = `PLAN_SLOT:${s.slot_id}`;
      const existingClaim = claimsByRef.get(refId) || null;
      const key = `${s.enrollment_id}|${s.level_number}`;
      const countInLvl = levelSlotCounts.get(key) || 0;
      const maxSlots = Number(s.max_slots_for_level || 5);
      const isLevelCompleted = countInLvl >= maxSlots;

      // Cache Level-wise referral eligibility per (plan_id, level_number)
      const refCacheKey = `${s.plan_id}|${s.level_number}`;
      if (!levelRefCache.has(refCacheKey)) {
        levelRefCache.set(refCacheKey, this.getLevelReferralEligibility(s.plan_id, cleanId, s.level_number));
      }
      const lvlRefElig = levelRefCache.get(refCacheKey);

      // Once claimed, preserve its exact claimed source_type permanently so totals never shift!
      const computedType = existingClaim
        ? existingClaim.source_type
        : (isLevelCompleted ? 'LEVEL_INCENTIVE' : 'SLOT_INCENTIVE');

      const legacyPaid = s.payment_status === 'CASH_PAID' && !existingClaim;
      const slotCompleted = String(s.admin_review_status || 'APPROVED').toUpperCase() === 'APPROVED';
      const planLabel = s.plan_name || planMap.get(s.plan_id)?.plan_name || s.plan_id;

      // V6.4 Rule B: ALL 5 Slots in a Level MUST be completed AND Level referral requirement met before claiming!
      let claimEligible = false;
      let ineligibleReason = null;
      if (!existingClaim && !legacyPaid) {
        if (!slotCompleted) {
          ineligibleReason = `${planLabel} Level ${s.level_number} Slot ${s.slot_number} is not yet completed.`;
        } else if (!isLevelCompleted) {
          ineligibleReason = `All ${maxSlots} Slots in ${planLabel} Level ${s.level_number} must be completed before claiming (${countInLvl}/${maxSlots} completed).`;
        } else if (!lvlRefElig.isReferralEligible) {
          ineligibleReason = `Level ${s.level_number} requires ${lvlRefElig.requiredReferrals} active direct referrals in ${planLabel} (same requirement for all ${maxSlots} slots in Level ${s.level_number}). You currently have ${lvlRefElig.completedReferrals}/${lvlRefElig.requiredReferrals} — ${lvlRefElig.missingReferrals} more active direct referral(s) needed.`;
        } else {
          claimEligible = true;
        }
      }

      items.push({
        sourceType: computedType,
        sourceRefId: refId,
        planId: s.plan_id,
        planName: planLabel,
        levelNumber: Number(s.level_number || 1),
        slotNumber: Number(s.slot_number || 1),
        enrollmentId: s.enrollment_id,
        amount: round2(s.incentive_amount),
        description: isLevelCompleted
          ? `[${planLabel}] Level ${s.level_number} Incentive — Slot ${s.slot_number}/${maxSlots} Completed`
          : `[${planLabel}] Level ${s.level_number} Slot ${s.slot_number} Released`,
        createdAt: s.slot_opened_at || s.created_at,
        status: existingClaim ? 'CLAIMED' : (legacyPaid ? 'LEGACY_PAID' : 'PENDING_CLAIM'),
        claimTxId: existingClaim?.claim_tx_id || null,
        claimedAt: existingClaim?.created_at || null,
        legacySettled: legacyPaid,
        slotCompleted,
        allSlotsCompleted: isLevelCompleted,
        completedSlotsInLevel: countInLvl,
        requiredSlotsInLevel: maxSlots,
        requiresPlanLevelDecision: true,
        requiredReferrals: lvlRefElig.requiredReferrals,
        completedReferrals: lvlRefElig.completedReferrals,
        missingReferrals: lvlRefElig.missingReferrals,
        claimEligible,
        ineligibleReason,
      });
    }

    // 3. LEVEL UPGRADE UPLINE COMMISSIONS -> LEVEL_INCENTIVE
    const uplineRows = rowsToArr(
      db.exec(`
        SELECT u.*
        FROM mg_upline_commission_ledger u
        WHERE UPPER(u.beneficiary_member_id) = ?
          AND u.destination_wallet = 'WITHDRAWAL_CASH'
          AND u.status = 'CREDITED'
          AND u.credited_amount > 0
        ORDER BY u.commission_id DESC
      `, [cleanId])
    );
    for (const u of uplineRows) {
      const refId = `UPLINE_COMM:${u.commission_id}`;
      const existingClaim = claimsByRef.get(refId) || null;
      const isLvlUpgrade = String(u.commission_type || '').toUpperCase().includes('UPGRADE');
      items.push({
        sourceType: existingClaim?.source_type || (isLvlUpgrade ? 'LEVEL_INCENTIVE' : 'OTHER_INCENTIVE'),
        sourceRefId: refId,
        planId: ORIGINAL_STARTER_PLAN_ID,
        planName: 'Magizh Plan',
        levelNumber: Number(u.upline_level || 1),
        slotNumber: null,
        amount: round2(u.credited_amount),
        description: `${isLvlUpgrade ? 'Level Upgrade Incentive' : 'Other Eligible Commission'} (Level ${u.upline_level || 1}) from ${u.buyer_member_id}`,
        createdAt: u.created_at,
        status: existingClaim ? 'CLAIMED' : 'PENDING_CLAIM',
        claimTxId: existingClaim?.claim_tx_id || null,
        claimedAt: existingClaim?.created_at || null,
        legacySettled: false,
      });
    }

    // 4. OTHER ELIGIBLE INCENTIVES (Admin Adjustments / Special Bonus credits to WITHDRAWAL_CASH)
    const otherRows = rowsToArr(
      db.exec(`
        SELECT t.*, COALESCE(p.plan_name, '') AS plan_name
        FROM mg_unified_wallet_transactions t
        LEFT JOIN mg_membership_plans p ON p.plan_id = t.plan_id
        WHERE UPPER(t.member_id) = ?
          AND t.wallet_type = 'WITHDRAWAL_CASH'
          AND t.type = 'CREDIT'
          AND t.category IN ('ADMIN_ADJUSTMENT', 'OTHER_INCENTIVE', 'BONUS_INCENTIVE', 'SPECIAL_REWARD')
          AND t.amount > 0
        ORDER BY t.tx_id DESC
      `, [cleanId])
    );
    for (const o of otherRows) {
      const refId = `OTHER_TX:${o.tx_id}`;
      const existingClaim = claimsByRef.get(refId) || null;
      items.push({
        sourceType: existingClaim?.source_type || 'OTHER_INCENTIVE',
        sourceRefId: refId,
        planId: o.plan_id || null,
        planName: o.plan_name || 'Magizh Bonus',
        levelNumber: 0,
        slotNumber: null,
        amount: round2(o.amount),
        description: o.description || 'Eligible Bonus / Incentive Credit',
        createdAt: o.created_at,
        status: existingClaim ? 'CLAIMED' : 'PENDING_CLAIM',
        claimTxId: existingClaim?.claim_tx_id || null,
        claimedAt: existingClaim?.created_at || null,
        legacySettled: false,
      });
    }

    return { items, claimsByRef, claimsList };
  },

  /**
   * Computes exact Central Main Withdrawal Pool balances strictly from immutable ledgers
   * (ZERO double-counting!).
   */
  getCentralPoolBalances(memberId) {
    const db = getDb();
    const cleanId = String(memberId || '').trim().toUpperCase();

    const totalClaimed = round2(
      db.exec(
        "SELECT COALESCE(SUM(amount), 0) FROM mg_incentive_claims WHERE UPPER(member_id) = ? AND status = 'CLAIMED'",
        [cleanId]
      )[0]?.values?.[0]?.[0] || 0
    );

    const claimedByTypeRows = rowsToArr(
      db.exec(
        "SELECT source_type, COALESCE(SUM(amount), 0) AS total FROM mg_incentive_claims WHERE UPPER(member_id) = ? AND status = 'CLAIMED' GROUP BY source_type",
        [cleanId]
      )
    );
    const claimedByType = {
      REFERRAL_INCOME: 0,
      SLOT_INCENTIVE: 0,
      LEVEL_INCENTIVE: 0,
      OTHER_INCENTIVE: 0,
    };
    for (const r of claimedByTypeRows) {
      if (claimedByType[r.source_type] !== undefined) {
        claimedByType[r.source_type] = round2(r.total);
      }
    }

    const upgradeAllocated = round2(
      db.exec(
        "SELECT COALESCE(SUM(amount), 0) FROM mg_central_withdrawal_ledger WHERE UPPER(member_id) = ? AND entry_type = 'UPGRADE_ALLOCATION'",
        [cleanId]
      )[0]?.values?.[0]?.[0] || 0
    );

    const shoppingCashConverted = round2(
      db.exec(
        "SELECT COALESCE(SUM(amount), 0) FROM mg_central_withdrawal_ledger WHERE UPPER(member_id) = ? AND entry_type IN ('SHOPPING_CASH_CONVERSION', 'SHOPPING_CASH_SPLIT')",
        [cleanId]
      )[0]?.values?.[0]?.[0] || 0
    );

    const pendingWithdrawal = round2(
      db.exec(
        "SELECT COALESCE(SUM(withdrawal_amount), 0) FROM mg_central_withdrawal_requests WHERE UPPER(member_id) = ? AND status IN ('PENDING', 'APPROVED')",
        [cleanId]
      )[0]?.values?.[0]?.[0] || 0
    );

    const paidAmount = round2(
      db.exec(
        "SELECT COALESCE(SUM(withdrawal_amount), 0) FROM mg_central_withdrawal_requests WHERE UPPER(member_id) = ? AND status = 'PAID'",
        [cleanId]
      )[0]?.values?.[0]?.[0] || 0
    );

    let reservedForPayments = 0;
    let shoppingPurchasesPaid = 0;
    let partnerBillsPaid = 0;
    let releasedPayments = 0;
    try {
      reservedForPayments = round2(
        db.exec(
          "SELECT COALESCE(SUM(amount), 0) FROM mg_central_wallet_usage_ledger WHERE UPPER(member_id) = ? AND status = 'RESERVED'",
          [cleanId]
        )[0]?.values?.[0]?.[0] || 0
      );
      shoppingPurchasesPaid = round2(
        db.exec(
          "SELECT COALESCE(SUM(amount), 0) FROM mg_central_wallet_usage_ledger WHERE UPPER(member_id) = ? AND usage_type = 'SHOPPING_PURCHASE' AND status = 'CONFIRMED'",
          [cleanId]
        )[0]?.values?.[0]?.[0] || 0
      );
      partnerBillsPaid = round2(
        db.exec(
          "SELECT COALESCE(SUM(amount), 0) FROM mg_central_wallet_usage_ledger WHERE UPPER(member_id) = ? AND usage_type = 'PARTNER_BILL_PAYMENT' AND status = 'CONFIRMED'",
          [cleanId]
        )[0]?.values?.[0]?.[0] || 0
      );
      releasedPayments = round2(
        db.exec(
          "SELECT COALESCE(SUM(amount), 0) FROM mg_central_wallet_usage_ledger WHERE UPPER(member_id) = ? AND status IN ('RELEASED', 'FAILED')",
          [cleanId]
        )[0]?.values?.[0]?.[0] || 0
      );
    } catch (_) {
      // Table not yet initialized
    }

    const totalWalletPaymentsSpent = round2(shoppingPurchasesPaid + partnerBillsPaid);

    const availableWithdrawalBalance = Math.max(
      0,
      round2(
        totalClaimed -
          upgradeAllocated -
          shoppingCashConverted -
          pendingWithdrawal -
          paidAmount -
          reservedForPayments -
          totalWalletPaymentsSpent
      )
    );

    return {
      totalClaimed,
      claimedByType,
      upgradeAllocated,
      shoppingCashConverted,
      pendingWithdrawal,
      paidAmount,
      reservedForPayments,
      shoppingPurchasesPaid,
      partnerBillsPaid,
      totalWalletPaymentsSpent,
      releasedPayments,
      availableWithdrawalBalance,
    };
  },

  /**
   * Computes Next Level Upgrade details & strict eligibility for every active plan enrollment
   * of this member.
   */
  getNextLevelUpgradeOptions(memberId, availableWithdrawalBalance = 0) {
    const db = getDb();
    const cleanId = String(memberId || '').trim().toUpperCase();
    const enrollments = rowsToArr(
      db.exec(`
        SELECT e.*, p.plan_name, p.plan_code
        FROM mg_member_plan_enrollments e
        INNER JOIN mg_membership_plans p ON p.plan_id = e.plan_id
        WHERE UPPER(e.member_id) = ? AND e.enrollment_status IN ('ACTIVE', 'GRACE_PERIOD')
        ORDER BY p.is_original_plan DESC, p.joining_amount ASC, e.created_at ASC
      `, [cleanId])
    );

    const options = [];
    for (const enr of enrollments) {
      const currentLevel = Number(enr.current_level || 1);
      const nextLevel = currentLevel < 7 ? currentLevel + 1 : null;

      const curLvlCfg = mgMultiPlanService.getPlanLevel(enr.plan_id, currentLevel);
      const nextLvlCfg = nextLevel ? mgMultiPlanService.getPlanLevel(enr.plan_id, nextLevel) : null;

      const elig = mgMultiPlanService.checkPlanLevelEligibility(
        enr.plan_id,
        enr.enrollment_id,
        cleanId,
        currentLevel
      );

      const requiredSlots = Number(elig?.requiredSlots ?? curLvlCfg?.max_slots_per_member ?? 5);
      const completedSlots = Number(elig?.completedSlots ?? 0);
      const remainingSlots = Math.max(0, requiredSlots - completedSlots);
      const requiredReferrals = Number(elig?.requiredReferrals ?? curLvlCfg?.referral_qualification_required ?? currentLevel * 3);
      const completedReferrals = Number(elig?.completedReferrals ?? 0);
      const remainingReferrals = Math.max(0, requiredReferrals - completedReferrals);

      const requiredUpgradeAllocation = nextLvlCfg ? round2(nextLvlCfg.upgrade_amount) : 0;
      const shoppingCashBenefitAmount = nextLvlCfg ? round2(nextLvlCfg.effective_shopping_cash || 0) : 0;
      const shoppingCashBenefitPercent = nextLvlCfg ? Number(nextLvlCfg.shopping_cash_percent || 0) : 0;
      const mgCoinBenefitAmount = nextLvlCfg ? round2(nextLvlCfg.effective_mg_coins || 0) : 0;
      const mgCoinBenefitPercent = nextLvlCfg ? Number(nextLvlCfg.mg_coin_percent || 0) : 0;
      const totalRoundIncentive = nextLvlCfg ? round2(nextLvlCfg.effective_round_incentive || nextLvlCfg.total_level_incentive || 0) : 0;
      const levelIncentivePercent = nextLvlCfg ? Number(nextLvlCfg.level_incentive_percent || 0) : 0;

      const isAlreadyMaxLevel = !nextLevel || !nextLvlCfg;
      const isRuleEligible = !isAlreadyMaxLevel && Boolean(elig?.isEligible);
      const hasSufficientBalance = availableWithdrawalBalance >= requiredUpgradeAllocation;
      const missingBalanceForUpgrade = Math.max(0, round2(requiredUpgradeAllocation - availableWithdrawalBalance));
      const remainingWithdrawalBalanceAfterUpgrade = Math.max(
        0,
        round2(availableWithdrawalBalance - requiredUpgradeAllocation)
      );

      const missingConditions = [];
      let reason = `Eligible to upgrade to ${enr.plan_name} Level ${nextLevel}.`;
      if (isAlreadyMaxLevel) {
        reason = `Already at maximum Level 7 for ${enr.plan_name}.`;
        missingConditions.push(reason);
      } else {
        if (remainingSlots > 0) {
          missingConditions.push(`${remainingSlots} more slot(s) required in Level ${currentLevel} (${completedSlots}/${requiredSlots} completed)`);
        }
        if (remainingReferrals > 0) {
          missingConditions.push(`${remainingReferrals} more active direct referral(s) required in ${enr.plan_name} (${completedReferrals}/${requiredReferrals} active)`);
        }
        if (!hasSufficientBalance) {
          missingConditions.push(`₹${missingBalanceForUpgrade.toLocaleString('en-IN')} more needed in Available Withdrawal Balance (Available: ₹${availableWithdrawalBalance.toLocaleString('en-IN')}, Required: ₹${requiredUpgradeAllocation.toLocaleString('en-IN')})`);
        }
        if (missingConditions.length > 0) {
          reason = `Not yet eligible for ${enr.plan_name} Level ${nextLevel} Upgrade: ${missingConditions.join('; ')}.`;
        }
      }

      options.push({
        planId: enr.plan_id,
        planName: enr.plan_name,
        planCode: enr.plan_code,
        enrollmentId: enr.enrollment_id,
        currentLevel,
        currentLevelName: curLvlCfg?.name || `Level ${currentLevel}`,
        nextLevel,
        nextLevelName: nextLvlCfg?.name || (nextLevel ? `Level ${nextLevel}` : 'Max Level Reached'),
        requiredSlots,
        completedSlots,
        remainingSlots,
        requiredReferrals,
        completedReferrals,
        remainingReferrals,
        isRuleEligible,
        hasSufficientBalance,
        isEligible: isRuleEligible && hasSufficientBalance,
        canUpgradeOnly: isRuleEligible && hasSufficientBalance,
        canUpgradeAndWithdraw:
          isRuleEligible &&
          hasSufficientBalance &&
          remainingWithdrawalBalanceAfterUpgrade >= CENTRAL_MIN_WITHDRAWAL,
        requiredUpgradeAllocation,
        requiredUpgradeAmount: requiredUpgradeAllocation,
        shoppingCashBenefitAmount,
        shoppingCashBenefitPercent,
        mgCoinBenefitAmount,
        mgCoinBenefitPercent,
        totalRoundIncentive,
        levelIncentivePercent,
        missingBalanceForUpgrade,
        remainingWithdrawalBalanceAfterUpgrade,
        missingConditions,
        reason,
      });
    }

    return options;
  },

  /**
   * Builds the complete live Incentive Dashboard & Central Withdrawal payload for a member.
   */
  getIncentiveDashboard(memberId) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const cleanId = String(memberId || '').trim().toUpperCase();

    const { items, claimsList } = this.collectMemberIncentiveItems(cleanId);
    const pool = this.getCentralPoolBalances(cleanId);

    const catStats = {
      REFERRAL_INCOME: { key: 'REFERRAL_INCOME', label: 'Referral Income', earned: 0, claimed: 0, pendingClaim: 0, legacyPaid: 0, unclaimedCount: 0 },
      SLOT_INCENTIVE: { key: 'SLOT_INCENTIVE', label: 'Slot Release Income', earned: 0, claimed: 0, pendingClaim: 0, legacyPaid: 0, unclaimedCount: 0 },
      LEVEL_INCENTIVE: { key: 'LEVEL_INCENTIVE', label: 'Level Incentive', earned: 0, claimed: 0, pendingClaim: 0, legacyPaid: 0, unclaimedCount: 0 },
      OTHER_INCENTIVE: { key: 'OTHER_INCENTIVE', label: 'Other Eligible Incentives', earned: 0, claimed: 0, pendingClaim: 0, legacyPaid: 0, unclaimedCount: 0 },
    };

    const claimableItems = [];
    let totalEarned = 0;
    let totalPendingClaim = 0;
    let totalLegacySettled = 0;

    for (const item of items) {
      const st = catStats[item.sourceType] || catStats.OTHER_INCENTIVE;
      st.earned = round2(st.earned + item.amount);
      totalEarned = round2(totalEarned + item.amount);

      if (item.status === 'CLAIMED') {
        st.claimed = round2(st.claimed + item.amount);
      } else if (item.status === 'LEGACY_PAID') {
        st.legacyPaid = round2(st.legacyPaid + item.amount);
        totalLegacySettled = round2(totalLegacySettled + item.amount);
      } else {
        st.pendingClaim = round2(st.pendingClaim + item.amount);
        st.unclaimedCount += 1;
        totalPendingClaim = round2(totalPendingClaim + item.amount);
        claimableItems.push(item);
      }
    }

    const nextLevelUpgradeOptions = this.getNextLevelUpgradeOptions(cleanId, pool.availableWithdrawalBalance);

    const centralLedger = rowsToArr(
      db.exec(`
        SELECT l.*, COALESCE(p.plan_name, '') AS plan_name
        FROM mg_central_withdrawal_ledger l
        LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
        WHERE UPPER(l.member_id) = ?
        ORDER BY l.entry_id DESC
        LIMIT 200
      `, [cleanId])
    );

    const withdrawalRequests = rowsToArr(
      db.exec(`
        SELECT r.*, COALESCE(p.plan_name, '') AS plan_name
        FROM mg_central_withdrawal_requests r
        LEFT JOIN mg_membership_plans p ON p.plan_id = r.plan_id
        WHERE UPPER(r.member_id) = ?
        ORDER BY r.request_id DESC
        LIMIT 100
      `, [cleanId])
    );

    const withdrawalConfig = this.getWithdrawalConfig();
    const minWd = Number(withdrawalConfig.minWithdrawalAmount || CENTRAL_MIN_WITHDRAWAL);
    const planLevelDecisions = rowsToArr(
      db.exec(`
        SELECT d.*, COALESCE(p.plan_name, d.plan_id) AS plan_name
        FROM mg_plan_level_claim_decisions d
        LEFT JOIN mg_membership_plans p ON p.plan_id = d.plan_id
        WHERE UPPER(d.member_id) = ?
        ORDER BY d.decision_id DESC
        LIMIT 100
      `, [cleanId])
    );

    let centralUsageHistory = [];
    try {
      centralUsageHistory = rowsToArr(
        db.exec(
          `SELECT * FROM mg_central_wallet_usage_ledger WHERE UPPER(member_id) = ? ORDER BY created_at DESC LIMIT 150`,
          [cleanId]
        )
      );
    } catch (_) {}

    // Already Claimed / Allocated = Total Claimed into Central Pool + any legacy pre-V6.2 settled payouts
    // Available Withdrawal Balance = Total Claimed - Upgrade Allocations - Shopping Cash Conversions/Splits - Pending Withdrawals - Paid Withdrawals - Reserved Payments - Confirmed Shopping/Partner Payments
    // (ZERO double-subtraction!)
    return {
      memberId: cleanId,
      minWithdrawalAmount: minWd,
      withdrawalConfig,
      summary: {
        totalEarned,
        pendingClaim: totalPendingClaim,
        alreadyClaimed: pool.totalClaimed,
        alreadyClaimedOrAllocated: round2(pool.totalClaimed + totalLegacySettled),
        upgradeAllocated: pool.upgradeAllocated,
        shoppingCashConverted: pool.shoppingCashConverted,
        pendingWithdrawal: pool.pendingWithdrawal,
        paidAmount: pool.paidAmount,
        reservedForPayments: pool.reservedForPayments,
        shoppingPurchasesPaid: pool.shoppingPurchasesPaid,
        partnerBillsPaid: pool.partnerBillsPaid,
        totalWalletPaymentsSpent: pool.totalWalletPaymentsSpent,
        releasedPayments: pool.releasedPayments,
        availableWithdrawalBalance: pool.availableWithdrawalBalance,
        canWithdrawNow: pool.availableWithdrawalBalance >= minWd,
      },
      centralBreakdown: {
        referralIncomeClaimed: pool.claimedByType.REFERRAL_INCOME,
        slotIncentiveClaimed: pool.claimedByType.SLOT_INCENTIVE,
        levelIncentiveClaimed: pool.claimedByType.LEVEL_INCENTIVE,
        otherIncentivesClaimed: pool.claimedByType.OTHER_INCENTIVE,
        totalClaimedAmount: pool.totalClaimed,
        upgradeAllocatedAmount: pool.upgradeAllocated,
        shoppingCashConvertedAmount: pool.shoppingCashConverted,
        pendingWithdrawalAmount: pool.pendingWithdrawal,
        paidAmount: pool.paidAmount,
        reservedForPaymentsAmount: pool.reservedForPayments,
        shoppingPurchasesPaidAmount: pool.shoppingPurchasesPaid,
        partnerBillsPaidAmount: pool.partnerBillsPaid,
        availableWithdrawalBalance: pool.availableWithdrawalBalance,
      },
      byCategory: catStats,
      claimableItems,
      claimedHistory: claimsList,
      planLevelDecisions,
      nextLevelUpgradeOptions,
      centralLedger,
      centralUsageHistory,
      withdrawalRequests,
    };
  },

  /**
   * Claims either ONE specific eligible item (sourceRefId) OR all unclaimed items of a category
   * (REFERRAL_INCOME | SLOT_INCENTIVE | LEVEL_INCENTIVE | OTHER_INCENTIVE | ALL, optional planId)
   * into the Central Main Withdrawal Pool with a unique Transaction ID per claim.
   * NEVER sends money to bank; ONLY transfers Pending Claim -> Central Main Withdrawal Balance.
   */
  claimIncentives({ memberId, sourceRefId = null, claimCategory = null, planId = null }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const cleanId = String(memberId || '').trim().toUpperCase();
    if (!cleanId) throw new Error('Member ID is required.');

    const { items } = this.collectMemberIncentiveItems(cleanId);

    let targets = [];
    if (sourceRefId) {
      const exact = items.find((i) => i.sourceRefId === String(sourceRefId));
      if (!exact) {
        throw new Error('Selected incentive item was not found for this member.');
      }
      if (exact.status === 'CLAIMED') {
        throw new Error(`This incentive has already been claimed (Transaction ID: ${exact.claimTxId}). Duplicate claims are blocked.`);
      }
      if (exact.status === 'LEGACY_PAID') {
        throw new Error('This slot incentive was already settled previously and cannot be claimed again.');
      }
      if (exact.claimEligible === false) {
        throw new Error(exact.ineligibleReason || 'This slot incentive does not yet meet Level referral eligibility requirements.');
      }
      targets = [exact];
    } else {
      const cat = String(claimCategory || 'ALL').trim().toUpperCase();
      const pendingMatching = items.filter((i) => {
        if (i.status !== 'PENDING_CLAIM') return false;
        if (cat !== 'ALL' && i.sourceType !== cat) return false;
        if (planId && planId !== 'ALL' && i.planId !== planId) return false;
        return true;
      });
      if (pendingMatching.length === 0) {
        throw new Error('No pending unclaimed incentives available for this selection.');
      }
      targets = pendingMatching.filter((i) => i.claimEligible !== false);
      if (targets.length === 0) {
        const firstBlocked = pendingMatching.find((i) => i.ineligibleReason);
        throw new Error(
          firstBlocked?.ineligibleReason ||
            'Pending slot incentives require meeting the active direct referral qualification for their Level before claiming.'
        );
      }
    }

    const nowIso = new Date().toISOString();
    const createdClaims = [];
    let runningPoolBal = this.getCentralPoolBalances(cleanId).availableWithdrawalBalance;

    db.run('BEGIN TRANSACTION');
    try {
      for (const item of targets) {
        // Double-check inside transaction against UNIQUE(source_ref_id)
        const dup = rowToObj(
          db.exec('SELECT claim_tx_id FROM mg_incentive_claims WHERE source_ref_id = ?', [item.sourceRefId]),
          0
        );
        if (dup) {
          throw new Error(`Duplicate claim prevented: ${item.sourceRefId} was already claimed (${dup.claim_tx_id}).`);
        }

        const claimTxId = genTxId('CLM');
        const ledgerTxCode = genTxId('CWL-CLM');
        runningPoolBal = round2(runningPoolBal + item.amount);

        db.run(`
          INSERT INTO mg_incentive_claims (
            claim_tx_id, member_id, plan_id, level_number, source_type, source_ref_id,
            amount, status, description, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'CLAIMED', ?, ?)
        `, [
          claimTxId, cleanId, item.planId || null, Number(item.levelNumber || 0),
          item.sourceType, item.sourceRefId, item.amount, item.description, nowIso
        ]);

        db.run(`
          INSERT INTO mg_central_withdrawal_ledger (
            tx_code, member_id, entry_type, direction, amount, balance_after,
            plan_id, level_number, reference_code, description, created_at
          ) VALUES (?, ?, 'CLAIM_CREDIT', 'CREDIT', ?, ?, ?, ?, ?, ?, ?)
        `, [
          ledgerTxCode, cleanId, item.amount, runningPoolBal,
          item.planId || null, Number(item.levelNumber || 0), claimTxId,
          `Claimed ${item.sourceType.replace(/_/g, ' ')} to Central Withdrawal Balance: ${item.description}`,
          nowIso
        ]);

        createdClaims.push({
          claimTxId,
          ledgerTxCode,
          sourceType: item.sourceType,
          sourceRefId: item.sourceRefId,
          amount: item.amount,
          description: item.description,
        });
      }

      db.run('COMMIT');
      persistDatabase();
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }

    const totalClaimedNow = round2(createdClaims.reduce((s, c) => s + c.amount, 0));
    return {
      success: true,
      claimedCount: createdClaims.length,
      totalClaimedNow,
      claims: createdClaims,
      message: `Successfully claimed ₹${totalClaimedNow.toLocaleString('en-IN')} (${createdClaims.length} item${createdClaims.length > 1 ? 's' : ''}) into your Central Withdrawal Balance!`,
      dashboard: this.getIncentiveDashboard(cleanId),
    };
  },

  /**
   * Executes one of the Three Main Central Withdrawal Choices:
   * - OPTION_A_FULL_WITHDRAWAL (min ₹1,000, up to Available Withdrawal Balance)
   * - OPTION_B_NEXT_LEVEL_UPGRADE (eligibility-gated; allocates upgrade fee, remainder stays in Central Pool)
   * - OPTION_C_UPGRADE_AND_WITHDRAW (eligibility-gated; allocates upgrade fee + withdraws remaining >= ₹1,000)
   */
  submitCentralWithdrawalChoice({
    memberId,
    choiceType,
    withdrawalAmount = null,
    planId = null,
    bankDetails = {},
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanId = String(memberId || '').trim().toUpperCase();
    if (mgCompanyAndExpiryService.isReservedCompanyAccount(cleanId)) {
      throw new Error('Company Account MG786369 is a reserved system account and cannot be withdrawn through ordinary member withdrawal flows.');
    }
    const choice = String(choiceType || '').trim().toUpperCase();
    if (!['OPTION_A_FULL_WITHDRAWAL', 'OPTION_B_NEXT_LEVEL_UPGRADE', 'OPTION_C_UPGRADE_AND_WITHDRAW'].includes(choice)) {
      throw new Error('Invalid choice. Select Option A (Full Withdrawal), Option B (Next Level Upgrade), or Option C (Upgrade + Withdraw Remaining).');
    }

    const pool = this.getCentralPoolBalances(cleanId);
    const available = pool.availableWithdrawalBalance;

    let upgradeOpt = null;
    let upgradeAlloc = 0;
    let cashWdAmt = 0;

    if (choice === 'OPTION_A_FULL_WITHDRAWAL') {
      const requested = withdrawalAmount != null && String(withdrawalAmount).trim() !== ''
        ? round2(Number(withdrawalAmount))
        : available;

      if (isNaN(requested) || requested < CENTRAL_MIN_WITHDRAWAL) {
        throw new Error(`Minimum withdrawal amount is ₹${CENTRAL_MIN_WITHDRAWAL.toLocaleString('en-IN')}.`);
      }
      if (requested > available) {
        throw new Error(`Insufficient Central Available Withdrawal Balance. Available: ₹${available.toLocaleString('en-IN')}, Requested: ₹${requested.toLocaleString('en-IN')}.`);
      }
      cashWdAmt = requested;
    } else {
      // Option B or Option C requires valid eligible Next Level Upgrade
      const upgradeOptions = this.getNextLevelUpgradeOptions(cleanId, available);
      upgradeOpt = planId
        ? upgradeOptions.find((o) => o.planId === planId)
        : upgradeOptions.find((o) => o.isRuleEligible) || upgradeOptions[0];

      if (!upgradeOpt) {
        throw new Error('No active membership plan found for Next Level Upgrade.');
      }
      if (!upgradeOpt.isRuleEligible) {
        throw new Error(`Next Level Upgrade not allowed: ${upgradeOpt.reason}`);
      }
      if (!upgradeOpt.hasSufficientBalance || upgradeOpt.requiredUpgradeAllocation <= 0) {
        throw new Error(
          `Insufficient Central Withdrawal Balance for ${upgradeOpt.planName} Level ${upgradeOpt.nextLevel} Upgrade. Required: ₹${upgradeOpt.requiredUpgradeAllocation.toLocaleString('en-IN')}, Available: ₹${available.toLocaleString('en-IN')}.`
        );
      }

      upgradeAlloc = upgradeOpt.requiredUpgradeAllocation;
      const remainingAfterUpgrade = round2(available - upgradeAlloc);

      if (choice === 'OPTION_C_UPGRADE_AND_WITHDRAW') {
        const requested = withdrawalAmount != null && String(withdrawalAmount).trim() !== ''
          ? round2(Number(withdrawalAmount))
          : remainingAfterUpgrade;
        if (isNaN(requested) || requested < CENTRAL_MIN_WITHDRAWAL) {
          throw new Error(
            `Remaining withdrawal amount after ₹${upgradeAlloc.toLocaleString('en-IN')} upgrade allocation must be at least ₹${CENTRAL_MIN_WITHDRAWAL.toLocaleString('en-IN')} (Remaining available: ₹${remainingAfterUpgrade.toLocaleString('en-IN')}).`
          );
        }
        if (requested > remainingAfterUpgrade) {
          throw new Error(
            `Requested withdrawal (₹${requested.toLocaleString('en-IN')}) exceeds remaining balance after upgrade (₹${remainingAfterUpgrade.toLocaleString('en-IN')}).`
          );
        }
        cashWdAmt = requested;
      }
    }

    // Validate bank details when cash withdrawal > 0
    const holder = String(bankDetails.accountHolder || '').trim();
    const bName = String(bankDetails.bankName || '').trim();
    const accNo = String(bankDetails.accountNumber || '').trim();
    const ifsc = String(bankDetails.ifsc || '').trim().toUpperCase();
    const upi = String(bankDetails.upiId || '').trim();

    if (cashWdAmt > 0 && (!holder || !accNo || !ifsc)) {
      throw new Error('Please provide complete Bank Details (Account Holder Name, Account Number, and IFSC Code) for withdrawal.');
    }

    const nowIso = new Date().toISOString();
    const requestCode = genTxId('CWD');
    const totalDebited = round2(upgradeAlloc + cashWdAmt);
    let runningBal = available;
    let upgradeTxCode = null;
    let withdrawalTxCode = null;
    let upgradeSeniorityAssigned = null;
    let upgradeCommissions = null;

    db.run('BEGIN TRANSACTION');
    try {
      // 1. If Option B or C: record separate UPGRADE_ALLOCATION ledger entry and execute next-level upgrade
      if (upgradeAlloc > 0 && upgradeOpt) {
        upgradeTxCode = genTxId('CWL-UPG');
        runningBal = round2(runningBal - upgradeAlloc);

        db.run(`
          INSERT INTO mg_central_withdrawal_ledger (
            tx_code, member_id, entry_type, direction, amount, balance_after,
            plan_id, level_number, reference_code, description, created_at
          ) VALUES (?, ?, 'UPGRADE_ALLOCATION', 'DEBIT', ?, ?, ?, ?, ?, ?, ?)
        `, [
          upgradeTxCode, cleanId, upgradeAlloc, runningBal,
          upgradeOpt.planId, upgradeOpt.nextLevel, requestCode,
          `[${upgradeOpt.planName}] Level ${upgradeOpt.currentLevel} -> Level ${upgradeOpt.nextLevel} Upgrade Allocation`,
          nowIso
        ]);

        // Canonical Atomic Lock across ALL internal level upgrade paths (prevents cross-path duplicate upgrade/credit!)
        const canonicalUpgKey = `LEVEL-UPGRADE-CANONICAL:${upgradeOpt.planId}:${cleanId}:L${upgradeOpt.nextLevel}`;
        const existingCanonicalUpg = db.exec(
          'SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?',
          [canonicalUpgKey]
        );
        if (existingCanonicalUpg[0] && existingCanonicalUpg[0].values[0]) {
          throw new Error(`Duplicate level upgrade blocked: ${cleanId} has already been upgraded to Level ${upgradeOpt.nextLevel} in ${upgradeOpt.planName}.`);
        }
        db.run(`
          INSERT INTO mg_plan_financial_idempotency (
            idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
          ) VALUES (?, 'CANONICAL_INTERNAL_LEVEL_UPGRADE', ?, ?, ?, ?, ?)
        `, [canonicalUpgKey, cleanId, upgradeOpt.planId, upgradeOpt.enrollmentId, upgradeAlloc, nowIso]);

        // Advance enrollment & seniority queue into Next Level (atomic with ledger debit!)
        const member = membershipService.getUserProfile(cleanId);
        upgradeSeniorityAssigned = mgMultiPlanService.assignPlanSequentialSeniority(
          upgradeOpt.planId,
          upgradeOpt.nextLevel,
          upgradeOpt.enrollmentId,
          cleanId,
          member?.id || cleanId,
          nowIso,
          { skipPersist: true, triggerEventType: 'LEVEL_UPGRADE' }
        );

        db.run(
          'UPDATE mg_member_plan_enrollments SET current_level = ?, updated_at = ? WHERE enrollment_id = ?',
          [upgradeOpt.nextLevel, nowIso, upgradeOpt.enrollmentId]
        );

        if (upgradeOpt.planId === ORIGINAL_STARTER_PLAN_ID && member) {
          db.run('UPDATE mg_members SET mg_level = ?, updated_at = ? WHERE id = ?', [upgradeOpt.nextLevel, nowIso, member.id]);
          try {
            mgSeniorityQueueService.assignSequentialSeniority(upgradeOpt.nextLevel, cleanId, member.id, nowIso, { skipPersist: true });
          } catch (_) {}
        }

        // Requirement 2B: Internal Level Upgrade distributes Internal Level Upgrade Shopping Cash ONLY!
        // NEVER trigger Plan Referral Income (distributeLevelMatchedReferralIncome)!
        upgradeCommissions = mgCommissionService.distributeLevelUpgradeCommission(
          upgradeTxCode,
          cleanId,
          upgradeAlloc,
          { inTransaction: true, planId: upgradeOpt.planId, planName: upgradeOpt.planName, targetLevel: upgradeOpt.nextLevel }
        );

        // Credit Admin-configured Shopping Cash & MG Coin Level Upgrade Benefits (if > 0) atomically
        const scBenefit = round2(upgradeOpt.shoppingCashBenefitAmount || 0);
        const mcBenefit = round2(upgradeOpt.mgCoinBenefitAmount || 0);
        if (scBenefit > 0) {
          db.run(
            'UPDATE mg_unified_wallets SET shopping_cash_balance = shopping_cash_balance + ?, updated_at = ? WHERE UPPER(member_id) = ?',
            [scBenefit, nowIso, cleanId]
          );
          const scBalAfter = Number(
            db.exec('SELECT shopping_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanId])[0]?.values?.[0]?.[0] || scBenefit
          );
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'LEVEL_UPGRADE_BENEFIT', ?, ?, ?, ?, ?, ?)
          `, [
            cleanId, scBenefit, scBalAfter, upgradeTxCode,
            `[${upgradeOpt.planName}] Level ${upgradeOpt.nextLevel} Upgrade Shopping Cash Benefit`,
            upgradeOpt.planId, nowIso
          ]);
        }
        if (mcBenefit > 0) {
          db.run(
            'UPDATE mg_unified_wallets SET mg_coin_balance = mg_coin_balance + ?, updated_at = ? WHERE UPPER(member_id) = ?',
            [mcBenefit, nowIso, cleanId]
          );
          const mcBalAfter = Number(
            db.exec('SELECT mg_coin_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanId])[0]?.values?.[0]?.[0] || mcBenefit
          );
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'MG_COIN', 'CREDIT', 'LEVEL_UPGRADE_BENEFIT', ?, ?, ?, ?, ?, ?)
          `, [
            cleanId, mcBenefit, mcBalAfter, upgradeTxCode,
            `[${upgradeOpt.planName}] Level ${upgradeOpt.nextLevel} Upgrade MG Coin Benefit`,
            upgradeOpt.planId, nowIso
          ]);
        }
      }

      // 2. If Option A or C: record separate WITHDRAWAL_REQUEST ledger entry + create PENDING request for Admin approval
      if (cashWdAmt > 0) {
        withdrawalTxCode = genTxId('CWL-WD');
        runningBal = round2(runningBal - cashWdAmt);

        db.run(`
          INSERT INTO mg_central_withdrawal_ledger (
            tx_code, member_id, entry_type, direction, amount, balance_after,
            plan_id, level_number, reference_code, description, created_at
          ) VALUES (?, ?, 'WITHDRAWAL_REQUEST', 'DEBIT', ?, ?, ?, ?, ?, ?, ?)
        `, [
          withdrawalTxCode, cleanId, cashWdAmt, runningBal,
          upgradeOpt?.planId || null, upgradeOpt?.currentLevel || 0, requestCode,
          choice === 'OPTION_C_UPGRADE_AND_WITHDRAW'
            ? `Central Withdrawal Request (Option C Remaining Payout) to ${bName || 'Bank'} (${accNo})`
            : `Central Withdrawal Request (Option A Payout) to ${bName || 'Bank'} (${accNo})`,
          nowIso
        ]);
      }

      // Record request in mg_central_withdrawal_requests
      // Option B (Upgrade-only) is immediately COMPLETED/PAID since no bank payout is pending!
      const reqStatus = cashWdAmt > 0 ? 'PENDING' : 'PAID';
      db.run(`
        INSERT INTO mg_central_withdrawal_requests (
          request_code, member_id, choice_type, plan_id, enrollment_id,
          from_level, to_level, upgrade_allocation_amount, withdrawal_amount, total_debited_amount,
          bank_account_holder, bank_name, bank_account_number, bank_ifsc, upi_id,
          status, payment_utr, admin_remarks, created_at, updated_at, paid_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        requestCode, cleanId, choice,
        upgradeOpt?.planId || null, upgradeOpt?.enrollmentId || null,
        upgradeOpt?.currentLevel || 0, upgradeOpt?.nextLevel || 0,
        upgradeAlloc, cashWdAmt, totalDebited,
        holder, bName, accNo, ifsc, upi,
        reqStatus,
        cashWdAmt === 0 ? upgradeTxCode : null,
        cashWdAmt === 0 ? 'Auto-completed Next Level Upgrade Allocation from Central Balance' : '',
        nowIso, nowIso,
        cashWdAmt === 0 ? nowIso : null
      ]);

      db.run('COMMIT');
      persistDatabase();
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }

    let message = '';
    if (choice === 'OPTION_A_FULL_WITHDRAWAL') {
      message = `Withdrawal request ${requestCode} for ₹${cashWdAmt.toLocaleString('en-IN')} submitted! Awaiting Admin approval & bank payout.`;
    } else if (choice === 'OPTION_B_NEXT_LEVEL_UPGRADE') {
      message = `Upgraded ${upgradeOpt.planName} to Level ${upgradeOpt.nextLevel} using ₹${upgradeAlloc.toLocaleString('en-IN')}! Remaining ₹${runningBal.toLocaleString('en-IN')} stays in your Main Withdrawal Balance.`;
    } else {
      message = `Upgraded ${upgradeOpt.planName} to Level ${upgradeOpt.nextLevel} (₹${upgradeAlloc.toLocaleString('en-IN')}) AND submitted withdrawal request ${requestCode} for ₹${cashWdAmt.toLocaleString('en-IN')}!`;
    }

    return {
      success: true,
      requestCode,
      choiceType: choice,
      upgradeAllocationAmount: upgradeAlloc,
      withdrawalAmount: cashWdAmt,
      remainingAvailableBalance: runningBal,
      upgradeTxCode,
      withdrawalTxCode,
      upgradeSeniorityAssigned,
      upgradeCommissions,
      message,
      dashboard: this.getIncentiveDashboard(cleanId),
    };
  },

  /**
   * Admin list of Central Withdrawal Requests.
   */
  listAdminCentralWithdrawals(statusFilter = 'ALL') {
    const db = getDb();
    if (!db) return [];
    const st = String(statusFilter || 'ALL').trim().toUpperCase();
    let sql = `
      SELECT r.*, m.name AS member_name, m.phone AS member_phone, m.email AS member_email,
             COALESCE(p.plan_name, 'Central Pool') AS plan_name
      FROM mg_central_withdrawal_requests r
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(r.member_id)
      LEFT JOIN mg_membership_plans p ON p.plan_id = r.plan_id
      WHERE 1=1
    `;
    const params = [];
    if (st && st !== 'ALL') {
      sql += ' AND UPPER(r.status) = ?';
      params.push(st);
    }
    sql += ' ORDER BY r.request_id DESC LIMIT 200';
    return rowsToArr(db.exec(sql, params));
  },

  /**
   * Admin action on a Central Withdrawal Request:
   * - APPROVE: marks PENDING -> APPROVED (still awaits bank UTR)
   * - PAY: marks PENDING/APPROVED -> PAID with UTR (moves Pending -> Paid History)
   * - REJECT / CANCEL: marks PENDING/APPROVED -> REJECTED/CANCELLED and atomically refunds
   *   withdrawal_amount back to Available Withdrawal Balance via WITHDRAWAL_REFUND ledger entry!
   */
  processAdminCentralWithdrawalAction({ requestCode, action, paymentUtr = '', adminId = 'Admin', remarks = '' }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const code = String(requestCode || '').trim();
    const act = String(action || '').trim().toUpperCase();
    const req = rowToObj(
      db.exec('SELECT * FROM mg_central_withdrawal_requests WHERE request_code = ?', [code]),
      0
    );
    if (!req) throw new Error(`Central withdrawal request "${code}" not found.`);

    const currentStatus = String(req.status || '').toUpperCase();
    if (currentStatus === 'PAID') {
      throw new Error(`Request ${code} is already PAID (UTR: ${req.payment_utr || 'Recorded'}). Duplicate payment blocked.`);
    }
    if (currentStatus === 'REJECTED' || currentStatus === 'CANCELLED') {
      throw new Error(`Request ${code} is already ${currentStatus}.`);
    }

    const nowIso = new Date().toISOString();
    let refundTxCode = null;

    db.run('BEGIN TRANSACTION');
    try {
      if (act === 'APPROVE') {
        db.run(`
          UPDATE mg_central_withdrawal_requests
          SET status = 'APPROVED', admin_id = ?, admin_remarks = ?, updated_at = ?
          WHERE request_code = ?
        `, [adminId, remarks || 'Approved by Admin for bank transfer', nowIso, code]);
      } else if (act === 'PAY') {
        const cleanUtr = String(paymentUtr || '').trim();
        if (!cleanUtr) throw new Error('Bank Payment UTR / Reference Number is required to mark as PAID.');

        db.run(`
          UPDATE mg_central_withdrawal_requests
          SET status = 'PAID', payment_utr = ?, admin_id = ?, admin_remarks = ?, updated_at = ?, paid_at = ?
          WHERE request_code = ?
        `, [cleanUtr, adminId, remarks || `Bank payout completed (UTR: ${cleanUtr})`, nowIso, nowIso, code]);

        // Also mirror settled payout debit on mg_unified_wallets safely if balance > 0 (keeps legacy wallet stats aligned)
        const wdAmt = round2(req.withdrawal_amount);
        if (wdAmt > 0) {
          db.run(
            'UPDATE mg_unified_wallets SET withdrawal_cash_balance = MAX(0.0, withdrawal_cash_balance - ?), updated_at = ? WHERE UPPER(member_id) = ?',
            [wdAmt, nowIso, String(req.member_id).toUpperCase()]
          );
          const balAfter = Number(
            db.exec('SELECT withdrawal_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [String(req.member_id).toUpperCase()])[0]?.values?.[0]?.[0] || 0
          );
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'WITHDRAWAL_CASH', 'DEBIT', 'BANK_CASH_PAYOUT', ?, ?, ?, ?, ?, ?)
          `, [
            req.member_id, wdAmt, balAfter, code,
            `Central Withdrawal Bank Payout Completed (UTR: ${cleanUtr})`,
            req.plan_id || null, nowIso
          ]);
        }
      } else if (act === 'REJECT' || act === 'CANCEL') {
        const newStatus = act === 'CANCEL' ? 'CANCELLED' : 'REJECTED';
        db.run(`
          UPDATE mg_central_withdrawal_requests
          SET status = ?, admin_id = ?, admin_remarks = ?, updated_at = ?
          WHERE request_code = ?
        `, [newStatus, adminId, remarks || `${newStatus} by Admin — amount restored to Available Withdrawal Balance`, nowIso, code]);

        const refundAmt = round2(req.withdrawal_amount);
        if (refundAmt > 0) {
          // Recompute available balance AFTER status flipped to REJECTED/CANCELLED
          const newPool = this.getCentralPoolBalances(req.member_id);
          refundTxCode = genTxId('CWL-REFUND');
          db.run(`
            INSERT INTO mg_central_withdrawal_ledger (
              tx_code, member_id, entry_type, direction, amount, balance_after,
              plan_id, level_number, reference_code, description, created_at
            ) VALUES (?, ?, 'WITHDRAWAL_REFUND', 'CREDIT', ?, ?, ?, ?, ?, ?, ?)
          `, [
            refundTxCode, String(req.member_id).toUpperCase(), refundAmt, newPool.availableWithdrawalBalance,
            req.plan_id || null, Number(req.from_level || 0), code,
            `Withdrawal ${code} ${newStatus}: ₹${refundAmt.toLocaleString('en-IN')} restored to Available Withdrawal Balance`,
            nowIso
          ]);
        }
      } else {
        throw new Error('Invalid action. Must be APPROVE, PAY, REJECT, or CANCEL.');
      }

      db.run('COMMIT');
      persistDatabase();
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }

    return {
      success: true,
      requestCode: code,
      action: act,
      refundTxCode,
      updatedRequest: rowToObj(db.exec('SELECT * FROM mg_central_withdrawal_requests WHERE request_code = ?', [code]), 0),
    };
  },

  // ===========================================================================
  // V6.4 PLAN-WISE LEVEL CLAIM & NEXT LEVEL UPGRADE (RULES A, B, C, H)
  // Strictly isolated per Member ID + Plan ID + Level Number!
  // Requires ALL 5 Slots completed AND Level-specific Active Direct Referrals.
  // ===========================================================================
  getPlanLevelClaimSummary(memberId, planId, levelNumber) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const cleanId = String(memberId || '').trim().toUpperCase();
    const cleanPlanId = String(planId || '').trim();
    const lvl = Math.max(1, Math.min(7, Number(levelNumber || 1)));

    const plan = mgMultiPlanService.getPlan(cleanPlanId);
    if (!plan) throw new Error(`Membership plan "${cleanPlanId}" not found.`);

    const enrollment = rowToObj(
      db.exec(`
        SELECT * FROM mg_member_plan_enrollments
        WHERE UPPER(member_id) = ? AND plan_id = ? AND enrollment_status IN ('ACTIVE', 'GRACE_PERIOD', 'EXPIRED')
        ORDER BY CASE enrollment_status WHEN 'ACTIVE' THEN 1 WHEN 'GRACE_PERIOD' THEN 2 ELSE 3 END, created_at DESC
        LIMIT 1
      `, [cleanId, cleanPlanId]),
      0
    );

    const curLvlCfg = mgMultiPlanService.getPlanLevel(cleanPlanId, lvl);
    const nextLvlNum = lvl < 7 ? lvl + 1 : null;
    const nextLvlCfg = nextLvlNum ? mgMultiPlanService.getPlanLevel(cleanPlanId, nextLvlNum) : null;

    const requiredSlots = Number(curLvlCfg?.max_slots_per_member || 5);
    const lvlRefElig = this.getLevelReferralEligibility(cleanPlanId, cleanId, lvl);
    const nextRefReq = nextLvlCfg ? Number(nextLvlCfg.referral_qualification_required ?? nextLvlNum * 3) : 0;

    let slotRows = [];
    let existingDecision = null;
    if (enrollment) {
      slotRows = rowsToArr(
        db.exec(`
          SELECT * FROM mg_plan_slot_records
          WHERE plan_id = ? AND enrollment_id = ? AND UPPER(member_id) = ? AND level_number = ?
          ORDER BY slot_number ASC
        `, [cleanPlanId, enrollment.enrollment_id, cleanId, lvl])
      );
      existingDecision = rowToObj(
        db.exec(`
          SELECT * FROM mg_plan_level_claim_decisions
          WHERE enrollment_id = ? AND level_number = ?
          ORDER BY decision_id DESC LIMIT 1
        `, [enrollment.enrollment_id, lvl]),
        0
      );
    }

    const approvedSlots = slotRows.filter((s) => String(s.admin_review_status || 'APPROVED').toUpperCase() === 'APPROVED');
    const completedSlots = approvedSlots.length;
    const remainingSlots = Math.max(0, requiredSlots - completedSlots);
    const allSlotsCompleted = completedSlots >= requiredSlots;

    // Identify unclaimed approved slots in this exact (enrollment_id, level_number)
    const unclaimedSlots = [];
    let alreadyClaimedSlotCount = 0;
    for (const s of approvedSlots) {
      const refId = `PLAN_SLOT:${s.slot_id}`;
      const existingClm = rowToObj(db.exec('SELECT claim_tx_id FROM mg_incentive_claims WHERE source_ref_id = ?', [refId]), 0);
      const legacyPaid = s.payment_status === 'CASH_PAID';
      if (existingClm || legacyPaid) {
        alreadyClaimedSlotCount += 1;
      } else {
        unclaimedSlots.push(s);
      }
    }

    const totalLevelEarnedAmount = round2(approvedSlots.reduce((sum, s) => sum + Number(s.incentive_amount || 0), 0));
    const eligibleIncentiveAmount = round2(unclaimedSlots.reduce((sum, s) => sum + Number(s.incentive_amount || 0), 0));
    const alreadyDecided = Boolean(existingDecision) || (allSlotsCompleted && unclaimedSlots.length === 0 && alreadyClaimedSlotCount >= requiredSlots);

    const nextLevelUpgradeAmount = nextLvlCfg ? round2(nextLvlCfg.upgrade_amount || 0) : 0;
    const nextLevelShoppingCashBenefit = nextLvlCfg ? round2(nextLvlCfg.effective_shopping_cash || 0) : 0;
    const nextLevelShoppingCashPercent = nextLvlCfg ? Number(nextLvlCfg.shopping_cash_percent || 0) : 0;
    const nextLevelMgCoinBenefit = nextLvlCfg ? round2(nextLvlCfg.effective_mg_coins || 0) : 0;
    const nextLevelMgCoinPercent = nextLvlCfg ? Number(nextLvlCfg.mg_coin_percent || 0) : 0;
    const nextLevelRoundTotalIncentive = nextLvlCfg ? round2(nextLvlCfg.effective_round_incentive || nextLvlCfg.total_level_incentive || 0) : 0;

    const currentLevelShoppingCashBenefit = curLvlCfg ? round2(curLvlCfg.effective_shopping_cash || 0) : 0;
    const currentLevelMgCoinBenefit = curLvlCfg ? round2(curLvlCfg.effective_mg_coins || 0) : 0;
    const currentLevelRoundTotalIncentive = curLvlCfg ? round2(curLvlCfg.effective_round_incentive || curLvlCfg.total_level_incentive || 0) : 0;

    const ineligibleReasons = [];
    if (!enrollment) {
      ineligibleReasons.push(`You have not activated ${plan.plan_name} yet.`);
    } else if (alreadyDecided) {
      ineligibleReasons.push(
        existingDecision
          ? `Level ${lvl} in ${plan.plan_name} was already processed (${existingDecision.decision_type === 'UPGRADE_NEXT_LEVEL' ? 'Upgraded to Next Level' : 'Claimed to Central Incentive Balance'} — ${existingDecision.decision_tx_id}).`
          : `All slots in ${plan.plan_name} Level ${lvl} have already been claimed.`
      );
    } else {
      if (!allSlotsCompleted) {
        ineligibleReasons.push(`All ${requiredSlots} Slots in ${plan.plan_name} Level ${lvl} must be completed before claiming (${completedSlots}/${requiredSlots} completed — ${remainingSlots} remaining).`);
      }
      if (!lvlRefElig.isReferralEligible) {
        ineligibleReasons.push(`Level ${lvl} requires ${lvlRefElig.requiredReferrals} active direct referrals in ${plan.plan_name} (you currently have ${lvlRefElig.completedReferrals}/${lvlRefElig.requiredReferrals} — ${lvlRefElig.missingReferrals} more needed).`);
      }
      if (allSlotsCompleted && lvlRefElig.isReferralEligible && eligibleIncentiveAmount <= 0) {
        ineligibleReasons.push('No unclaimed incentive amount remains for this Level.');
      }
    }

    const canClaimLevel = Boolean(
      enrollment &&
      !alreadyDecided &&
      allSlotsCompleted &&
      lvlRefElig.isReferralEligible &&
      eligibleIncentiveAmount > 0
    );

    const hasNextLevel = Boolean(nextLvlNum && nextLvlCfg);
    const canChooseUpgrade = Boolean(
      canClaimLevel &&
      hasNextLevel &&
      nextLevelUpgradeAmount > 0 &&
      eligibleIncentiveAmount >= nextLevelUpgradeAmount
    );
    const upgradeRemainingToCentral = hasNextLevel
      ? Math.max(0, round2(eligibleIncentiveAmount - nextLevelUpgradeAmount))
      : 0;

    return {
      memberId: cleanId,
      planId: cleanPlanId,
      planName: plan.plan_name,
      planCode: plan.plan_code,
      enrollmentId: enrollment?.enrollment_id || null,
      currentEnrollmentLevel: Number(enrollment?.current_level || 1),
      levelNumber: lvl,
      levelName: curLvlCfg?.name || `Level ${lvl}`,
      requiredSlots,
      completedSlots,
      remainingSlots,
      allSlotsCompleted,
      requiredReferrals: lvlRefElig.requiredReferrals,
      completedReferrals: lvlRefElig.completedReferrals,
      missingReferrals: lvlRefElig.missingReferrals,
      isReferralEligible: lvlRefElig.isReferralEligible,
      currentLevelUpgradeAmount: round2(curLvlCfg?.upgrade_amount || 0),
      currentLevelShoppingCashBenefit,
      currentLevelMgCoinBenefit,
      currentLevelRoundTotalIncentive,
      totalLevelEarnedAmount,
      eligibleIncentiveAmount,
      unclaimedSlotIds: unclaimedSlots.map((s) => s.slot_id),
      alreadyDecided,
      existingDecision,
      canClaimLevel,
      ineligibleReasons,
      // Next Level Confirmation Modal Fields (All 8 Admin-driven items!)
      hasNextLevel,
      nextLevelNumber: nextLvlNum,
      nextLevelName: nextLvlCfg?.name || (nextLvlNum ? `Level ${nextLvlNum}` : 'Max Level Reached (L7)'),
      nextLevelUpgradeAmount,
      nextLevelShoppingCashBenefit,
      nextLevelShoppingCashPercent,
      nextLevelMgCoinBenefit,
      nextLevelMgCoinPercent,
      nextLevelReferralRequirement: nextRefReq,
      nextLevelRoundTotalIncentive,
      canChooseUpgrade,
      upgradeRemainingToCentral,
    };
  },

  /**
   * Executes ONE of the TWO primary Plan-Level Claim Decisions inside the individual Membership Plan:
   * - UPGRADE_NEXT_LEVEL: Allocates Next Level Upgrade strictly from THIS Plan Level's eligible amount,
   *   advances THIS Plan to Level + 1, credits Next Level Shopping Cash & MG Coin benefits, and moves any surplus to Central Balance.
   * - CLAIM_TO_CENTRAL: Moves the full eligible Level amount into Central Incentive Balance (NO bank payout at this stage).
   * Strictly atomic, idempotent, and isolated per Member ID + Plan ID + Level Number!
   */
  executePlanLevelClaimDecision({
    memberId,
    planId,
    levelNumber,
    decision,
    confirmed = false,
    idempotencyKey = null,
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanId = String(memberId || '').trim().toUpperCase();
    const cleanPlanId = String(planId || '').trim();
    const lvl = Math.max(1, Math.min(7, Number(levelNumber || 1)));
    const dec = String(decision || '').trim().toUpperCase();

    if (!cleanId || !cleanPlanId) {
      throw new Error('Member ID and Plan ID are required.');
    }
    if (!['UPGRADE_NEXT_LEVEL', 'CLAIM_TO_CENTRAL'].includes(dec)) {
      throw new Error('Invalid decision. Choose Option 1 (UPGRADE_NEXT_LEVEL) or Option 2 (CLAIM_TO_CENTRAL).');
    }
    if (confirmed !== true) {
      throw new Error('Explicit confirmation is required before processing this Plan Level claim decision.');
    }

    const summary = this.getPlanLevelClaimSummary(cleanId, cleanPlanId, lvl);
    if (!summary.enrollmentId) {
      throw new Error(`No active enrollment found for ${cleanId} in ${summary.planName}.`);
    }

    const canonicalIdemKey = `PLAN_LEVEL_DECISION:${summary.enrollmentId}:L${lvl}`;
    const customIdemKey = idempotencyKey ? String(idempotencyKey).trim() : '';

    // Idempotency check: if exact decision already processed with matching custom key, return idempotently without duplicating!
    const existingByCanonical = rowToObj(
      db.exec('SELECT * FROM mg_plan_level_claim_decisions WHERE idempotency_key = ?', [canonicalIdemKey]),
      0
    );
    if (existingByCanonical) {
      if (customIdemKey && existingByCanonical.decision_type === dec) {
        return {
          success: true,
          duplicatePrevented: true,
          decisionTxId: existingByCanonical.decision_tx_id,
          decision: existingByCanonical,
          message: `Decision already processed (${existingByCanonical.decision_tx_id}). Duplicate credit prevented.`,
          planLevelSummary: summary,
          dashboard: this.getIncentiveDashboard(cleanId),
        };
      }
      throw new Error(
        `${summary.planName} Level ${lvl} has already been processed (${existingByCanonical.decision_tx_id}). Duplicate claims and upgrades are blocked.`
      );
    }

    if (!summary.canClaimLevel) {
      throw new Error(summary.ineligibleReasons.join(' ') || `Level ${lvl} in ${summary.planName} is not yet eligible to claim.`);
    }

    if (dec === 'UPGRADE_NEXT_LEVEL') {
      if (!summary.hasNextLevel) {
        throw new Error(`${summary.planName} is already at maximum Level 7. Choose "Claim Amount to Central Incentive Balance" instead.`);
      }
      if (summary.eligibleIncentiveAmount < summary.nextLevelUpgradeAmount) {
        throw new Error(
          `Eligible Level ${lvl} incentive (₹${summary.eligibleIncentiveAmount.toLocaleString('en-IN')}) in ${summary.planName} is less than the required Level ${summary.nextLevelNumber} Upgrade Amount (₹${summary.nextLevelUpgradeAmount.toLocaleString('en-IN')}). Another Plan's balance cannot be used.`
        );
      }
    }

    // Fetch exact unclaimed approved slots for THIS (planId, enrollmentId, level)
    const slotRows = rowsToArr(
      db.exec(`
        SELECT * FROM mg_plan_slot_records
        WHERE plan_id = ? AND enrollment_id = ? AND UPPER(member_id) = ? AND level_number = ?
          AND UPPER(COALESCE(admin_review_status, 'APPROVED')) = 'APPROVED'
        ORDER BY slot_number ASC
      `, [cleanPlanId, summary.enrollmentId, cleanId, lvl])
    );

    const nowIso = new Date().toISOString();
    const decisionTxId = genTxId('PLD');
    const createdClaimTxIds = [];
    let runningPoolBal = this.getCentralPoolBalances(cleanId).availableWithdrawalBalance;
    let upgradeTxCode = '';
    let upgradeAllocated = 0;
    let remainingToCentral = summary.eligibleIncentiveAmount;
    let scCredited = 0;
    let mcCredited = 0;
    let upgradeSeniorityAssigned = null;
    let upgradeCommissions = null;

    db.run('BEGIN TRANSACTION');
    try {
      // Double-check uniqueness inside transaction
      const dupCheck = rowToObj(
        db.exec('SELECT decision_tx_id FROM mg_plan_level_claim_decisions WHERE idempotency_key = ?', [canonicalIdemKey]),
        0
      );
      if (dupCheck) {
        throw new Error(`Duplicate Plan Level decision blocked (${dupCheck.decision_tx_id}).`);
      }

      // 1. Mark every slot in this Level as CLAIMED in mg_incentive_claims (prevents double claiming anywhere!)
      let totalSlotsClaimedAmt = 0;
      for (const s of slotRows) {
        const refId = `PLAN_SLOT:${s.slot_id}`;
        const dupSlot = rowToObj(db.exec('SELECT claim_tx_id FROM mg_incentive_claims WHERE source_ref_id = ?', [refId]), 0);
        if (dupSlot || s.payment_status === 'CASH_PAID') continue;

        const amt = round2(s.incentive_amount);
        if (amt <= 0) continue;
        const clmTxId = genTxId('CLM');
        totalSlotsClaimedAmt = round2(totalSlotsClaimedAmt + amt);
        runningPoolBal = round2(runningPoolBal + amt);

        db.run(`
          INSERT INTO mg_incentive_claims (
            claim_tx_id, member_id, plan_id, level_number, source_type, source_ref_id,
            amount, status, description, created_at
          ) VALUES (?, ?, ?, ?, 'LEVEL_INCENTIVE', ?, ?, 'CLAIMED', ?, ?)
        `, [
          clmTxId, cleanId, cleanPlanId, lvl, refId, amt,
          `[${summary.planName}] Level ${lvl} Slot ${s.slot_number}/${summary.requiredSlots} (${dec === 'UPGRADE_NEXT_LEVEL' ? 'Level Upgrade Decision' : 'Claimed to Central Incentive Balance'})`,
          nowIso
        ]);

        db.run(`
          INSERT INTO mg_central_withdrawal_ledger (
            tx_code, member_id, entry_type, direction, amount, balance_after,
            plan_id, level_number, reference_code, description, created_at
          ) VALUES (?, ?, 'CLAIM_CREDIT', 'CREDIT', ?, ?, ?, ?, ?, ?, ?)
        `, [
          genTxId('CWL-CLM'), cleanId, amt, runningPoolBal,
          cleanPlanId, lvl, decisionTxId,
          `[${summary.planName}] Level ${lvl} Slot ${s.slot_number} Claim (${clmTxId})`,
          nowIso
        ]);

        createdClaimTxIds.push(clmTxId);
      }

      if (totalSlotsClaimedAmt <= 0 || createdClaimTxIds.length < summary.requiredSlots) {
        throw new Error(`Expected ${summary.requiredSlots} unclaimed completed slots for ${summary.planName} Level ${lvl}, found ${createdClaimTxIds.length}.`);
      }

      // 2. If Option 1 (UPGRADE_NEXT_LEVEL): allocate upgrade fee strictly from THIS Level's credited amount & upgrade THIS Plan!
      if (dec === 'UPGRADE_NEXT_LEVEL') {
        upgradeAllocated = round2(summary.nextLevelUpgradeAmount);
        remainingToCentral = round2(Math.max(0, totalSlotsClaimedAmt - upgradeAllocated));
        upgradeTxCode = genTxId('CWL-UPG');
        runningPoolBal = round2(runningPoolBal - upgradeAllocated);

        db.run(`
          INSERT INTO mg_central_withdrawal_ledger (
            tx_code, member_id, entry_type, direction, amount, balance_after,
            plan_id, level_number, reference_code, description, created_at
          ) VALUES (?, ?, 'UPGRADE_ALLOCATION', 'DEBIT', ?, ?, ?, ?, ?, ?, ?)
        `, [
          upgradeTxCode, cleanId, upgradeAllocated, runningPoolBal,
          cleanPlanId, summary.nextLevelNumber, decisionTxId,
          `[${summary.planName}] Level ${lvl} -> Level ${summary.nextLevelNumber} Upgrade Allocation (Plan-Wise Decision)`,
          nowIso
        ]);

        // Canonical Atomic Lock across ALL internal level upgrade paths (prevents cross-path duplicate upgrade/credit!)
        const canonicalPlanLvlLock = `LEVEL-UPGRADE-CANONICAL:${cleanPlanId}:${cleanId}:L${summary.nextLevelNumber}`;
        const existingPlanLvlLock = db.exec(
          'SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?',
          [canonicalPlanLvlLock]
        );
        if (existingPlanLvlLock[0] && existingPlanLvlLock[0].values[0]) {
          throw new Error(`Duplicate level upgrade blocked: ${cleanId} has already been upgraded to Level ${summary.nextLevelNumber} in ${summary.planName}.`);
        }
        db.run(`
          INSERT INTO mg_plan_financial_idempotency (
            idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
          ) VALUES (?, 'CANONICAL_INTERNAL_LEVEL_UPGRADE', ?, ?, ?, ?, ?)
        `, [canonicalPlanLvlLock, cleanId, cleanPlanId, summary.enrollmentId, upgradeAllocated, nowIso]);

        const member = membershipService.getUserProfile(cleanId);
        upgradeSeniorityAssigned = mgMultiPlanService.assignPlanSequentialSeniority(
          cleanPlanId,
          summary.nextLevelNumber,
          summary.enrollmentId,
          cleanId,
          member?.id || cleanId,
          nowIso,
          { skipPersist: true, triggerEventType: 'LEVEL_UPGRADE' }
        );

        db.run(
          'UPDATE mg_member_plan_enrollments SET current_level = ?, updated_at = ? WHERE enrollment_id = ?',
          [summary.nextLevelNumber, nowIso, summary.enrollmentId]
        );

        if (cleanPlanId === ORIGINAL_STARTER_PLAN_ID && member) {
          db.run('UPDATE mg_members SET mg_level = ?, updated_at = ? WHERE id = ?', [summary.nextLevelNumber, nowIso, member.id]);
          try {
            mgSeniorityQueueService.assignSequentialSeniority(summary.nextLevelNumber, cleanId, member.id, nowIso, { skipPersist: true });
          } catch (_) {}
        }

        // Requirement 2B: Internal Level Upgrade distributes Internal Level Upgrade Shopping Cash ONLY!
        // NEVER trigger Plan Referral Income (distributeLevelMatchedReferralIncome)!
        upgradeCommissions = mgCommissionService.distributeLevelUpgradeCommission(
          upgradeTxCode,
          cleanId,
          upgradeAllocated,
          { inTransaction: true, planId: cleanPlanId, planName: summary.planName, targetLevel: summary.nextLevelNumber }
        );

        const planMeta = mgMultiPlanService.getPlan(cleanPlanId);

        // Atomically credit Admin-configured Next Level Shopping Cash & MG Coin benefits strictly to this Member ID & Plan ID
        scCredited = round2(summary.nextLevelShoppingCashBenefit || 0);
        mcCredited = round2(summary.nextLevelMgCoinBenefit || 0);

        if (scCredited > 0) {
          db.run(
            'UPDATE mg_unified_wallets SET shopping_cash_balance = shopping_cash_balance + ?, updated_at = ? WHERE UPPER(member_id) = ?',
            [scCredited, nowIso, cleanId]
          );
          const scBalAfter = Number(
            db.exec('SELECT shopping_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanId])[0]?.values?.[0]?.[0] || scCredited
          );
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'LEVEL_UPGRADE_BENEFIT', ?, ?, ?, ?, ?, ?)
          `, [
            cleanId, scCredited, scBalAfter, upgradeTxCode,
            `[${summary.planName}] Level ${summary.nextLevelNumber} Upgrade Shopping Cash Benefit`,
            cleanPlanId, nowIso
          ]);
          mgCompanyAndExpiryService.recordMembershipCreditBatch({
            memberId: cleanId,
            planId: cleanPlanId,
            planCode: planMeta?.plan_code || '',
            planName: summary.planName,
            enrollmentId: summary.enrollmentId,
            walletType: 'SHOPPING_CASH',
            creditOrigin: 'MEMBERSHIP_UPGRADE_BENEFIT',
            amount: scCredited,
            creditedAt: nowIso,
            durationType: planMeta?.duration_type || '3_MONTHS',
            durationDays: planMeta?.duration_days ?? null,
            durationMonths: planMeta?.duration_months ?? null,
            idempotencyKey: `MCB:${upgradeTxCode}:SHOPPING_CASH`,
            inTransaction: true,
          });
        }

        if (mcCredited > 0) {
          db.run(
            'UPDATE mg_unified_wallets SET mg_coin_balance = mg_coin_balance + ?, updated_at = ? WHERE UPPER(member_id) = ?',
            [mcCredited, nowIso, cleanId]
          );
          const mcBalAfter = Number(
            db.exec('SELECT mg_coin_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanId])[0]?.values?.[0]?.[0] || mcCredited
          );
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'MG_COIN', 'CREDIT', 'LEVEL_UPGRADE_BENEFIT', ?, ?, ?, ?, ?, ?)
          `, [
            cleanId, mcCredited, mcBalAfter, upgradeTxCode,
            `[${summary.planName}] Level ${summary.nextLevelNumber} Upgrade MG Coin Benefit`,
            cleanPlanId, nowIso
          ]);
          mgCompanyAndExpiryService.recordMembershipCreditBatch({
            memberId: cleanId,
            planId: cleanPlanId,
            planCode: planMeta?.plan_code || '',
            planName: summary.planName,
            enrollmentId: summary.enrollmentId,
            walletType: 'MG_COIN',
            creditOrigin: 'MEMBERSHIP_UPGRADE_BENEFIT',
            amount: mcCredited,
            creditedAt: nowIso,
            durationType: planMeta?.duration_type || '3_MONTHS',
            durationDays: planMeta?.duration_days ?? null,
            durationMonths: planMeta?.duration_months ?? null,
            idempotencyKey: `MCB:${upgradeTxCode}:MG_COIN`,
            inTransaction: true,
          });
        }
      } else {
        // Option 2: CLAIM_TO_CENTRAL (no upgrade allocation, full amount stays in Central Incentive Balance)
        upgradeAllocated = 0;
        remainingToCentral = totalSlotsClaimedAmt;
      }

      // 3. Record immutable Plan-Level Decision entry
      db.run(`
        INSERT INTO mg_plan_level_claim_decisions (
          decision_tx_id, idempotency_key, member_id, plan_id, enrollment_id,
          level_number, completed_slots, eligible_incentive_amount,
          decision_type, next_level_number, upgrade_amount_allocated,
          remaining_to_central_amount, shopping_cash_credited, mg_coin_credited,
          central_claim_tx_ids_json, upgrade_tx_code, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        decisionTxId, canonicalIdemKey, cleanId, cleanPlanId, summary.enrollmentId,
        lvl, summary.completedSlots, totalSlotsClaimedAmt,
        dec, dec === 'UPGRADE_NEXT_LEVEL' ? summary.nextLevelNumber : 0, upgradeAllocated,
        remainingToCentral, scCredited, mcCredited,
        JSON.stringify(createdClaimTxIds), upgradeTxCode, nowIso
      ]);

      db.run('COMMIT');
      persistDatabase();
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }

    const message = dec === 'UPGRADE_NEXT_LEVEL'
      ? `Upgraded ${summary.planName} from Level ${lvl} to Level ${summary.nextLevelNumber} (Upgrade Allocation: ₹${upgradeAllocated.toLocaleString('en-IN')}${remainingToCentral > 0 ? `, Remaining ₹${remainingToCentral.toLocaleString('en-IN')} moved to Central Incentive Balance` : ''})!`
      : `Claimed ₹${remainingToCentral.toLocaleString('en-IN')} from ${summary.planName} Level ${lvl} into your Central Incentive Balance!`;

    return {
      success: true,
      duplicatePrevented: false,
      decisionTxId,
      decisionType: dec,
      planId: cleanPlanId,
      planName: summary.planName,
      levelNumber: lvl,
      nextLevelNumber: dec === 'UPGRADE_NEXT_LEVEL' ? summary.nextLevelNumber : null,
      eligibleIncentiveAmount: summary.eligibleIncentiveAmount,
      upgradeAmountAllocated: upgradeAllocated,
      remainingToCentralAmount: remainingToCentral,
      shoppingCashCredited: scCredited,
      mgCoinCredited: mcCredited,
      claimTxIds: createdClaimTxIds,
      upgradeTxCode: upgradeTxCode || null,
      upgradeSeniorityAssigned,
      upgradeCommissions,
      message,
      planLevelSummary: this.getPlanLevelClaimSummary(cleanId, cleanPlanId, lvl),
      dashboard: this.getIncentiveDashboard(cleanId),
    };
  },

  // ===========================================================================
  // V6.4 TWO CENTRAL WITHDRAWAL METHODS (RULES D, E, F, G)
  // Handles ONLY how the member receives money from Central Incentive Balance
  // (NEVER decides Plan/Level upgrades — those live inside each Plan!).
  //   Option 1: SHOPPING_CASH_CONVERSION -> Eligible * (1 + bonusPercent/100)
  //   Option 2: BANK_PLUS_SHOPPING_CASH  -> Bank (bankSplitPercent%) PENDING Admin Payout
  //                                         + Shopping Cash (shoppingCashSplitPercent%) linked!
  // ===========================================================================
  submitCentralWithdrawalMethod({
    memberId,
    method,
    amount = null,
    bankDetails = {},
    idempotencyKey = null,
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanId = String(memberId || '').trim().toUpperCase();
    if (mgCompanyAndExpiryService.isReservedCompanyAccount(cleanId)) {
      throw new Error('Company Account MG786369 is a reserved system account and cannot be withdrawn through ordinary member withdrawal flows.');
    }
    const cleanMethod = String(method || '').trim().toUpperCase();
    const cleanIdemKey = idempotencyKey ? String(idempotencyKey).trim() : '';

    if (!cleanId) throw new Error('Member ID is required.');
    if (!['SHOPPING_CASH_CONVERSION', 'BANK_PLUS_SHOPPING_CASH'].includes(cleanMethod)) {
      throw new Error('Invalid withdrawal method. Select Option 1 (SHOPPING_CASH_CONVERSION) or Option 2 (BANK_PLUS_SHOPPING_CASH).');
    }

    // Strict Idempotency Guard: prevents duplicate conversions, duplicate bank requests, or duplicate credits!
    if (cleanIdemKey) {
      const existingReq = rowToObj(
        db.exec('SELECT * FROM mg_central_withdrawal_requests WHERE idempotency_key = ?', [cleanIdemKey]),
        0
      );
      if (existingReq) {
        return {
          success: true,
          duplicatePrevented: true,
          requestCode: existingReq.request_code,
          method: existingReq.withdrawal_method,
          eligibleBaseAmount: round2(existingReq.eligible_base_amount),
          bonusPercentApplied: Number(existingReq.bonus_percent_applied || 0),
          bonusAmount: round2(existingReq.bonus_amount),
          shoppingCashCreditAmount: round2(existingReq.shopping_cash_credit_amount),
          bankSplitPercentApplied: Number(existingReq.bank_split_percent_applied || 0),
          shoppingCashSplitPercentApplied: Number(existingReq.shopping_cash_split_percent_applied || 0),
          bankPayoutAmount: round2(existingReq.bank_payout_amount),
          status: existingReq.status,
          request: existingReq,
          message: `Transaction ${existingReq.request_code} was already processed. Duplicate withdrawal/credit prevented.`,
          dashboard: this.getIncentiveDashboard(cleanId),
        };
      }
    }

    const cfg = this.getWithdrawalConfig();
    if (cleanMethod === 'SHOPPING_CASH_CONVERSION' && !cfg.option1Enabled) {
      throw new Error('Option 1 (Convert Entire Amount to Shopping Cash) is currently disabled by Admin.');
    }
    if (cleanMethod === 'BANK_PLUS_SHOPPING_CASH' && !cfg.option2Enabled) {
      throw new Error('Option 2 (Bank Withdrawal + Shopping Cash) is currently disabled by Admin.');
    }

    const pool = this.getCentralPoolBalances(cleanId);
    const available = pool.availableWithdrawalBalance;
    const minWd = Number(cfg.minWithdrawalAmount || CENTRAL_MIN_WITHDRAWAL);

    const requested = amount != null && String(amount).trim() !== ''
      ? round2(Number(amount))
      : available;

    if (!Number.isFinite(requested) || requested < minWd) {
      throw new Error(`Minimum withdrawal amount is ₹${minWd.toLocaleString('en-IN')}.`);
    }
    if (requested > available) {
      throw new Error(`Insufficient Available Withdrawal Balance. Available: ₹${available.toLocaleString('en-IN')}, Requested: ₹${requested.toLocaleString('en-IN')}.`);
    }

    const holder = String(bankDetails.accountHolder || '').trim();
    const bName = String(bankDetails.bankName || '').trim();
    const accNo = String(bankDetails.accountNumber || '').trim();
    const ifsc = String(bankDetails.ifsc || '').trim().toUpperCase();
    const upi = String(bankDetails.upiId || '').trim();

    if (cleanMethod === 'BANK_PLUS_SHOPPING_CASH') {
      if (Math.abs((cfg.bankSplitPercent + cfg.shoppingCashSplitPercent) - 100) > 0.001) {
        throw new Error('Admin split withdrawal percentages must total 100%. Please contact Administrator.');
      }
      if (!holder || !accNo || !ifsc) {
        throw new Error('Please provide complete Bank Details (Account Holder Name, Account Number, and IFSC Code) for Bank Withdrawal.');
      }
    }

    const member = membershipService.getUserProfile(cleanId);
    if (!member) {
      throw new Error(`Member ID "${cleanId}" not found.`);
    }

    const nowIso = new Date().toISOString();
    const requestCode = genTxId('CWD');
    const scTxRef = genTxId('SC-CONV');
    let runningPoolBal = available;

    let bonusPercentApplied = 0;
    let bonusAmount = 0;
    let shoppingCashCreditAmount = 0;
    let bankSplitPercentApplied = 0;
    let shoppingCashSplitPercentApplied = 0;
    let bankPayoutAmount = 0;
    let reqStatus = 'PENDING';
    let choiceType = 'OPTION_1_SHOPPING_CASH_CONVERSION';

    if (cleanMethod === 'SHOPPING_CASH_CONVERSION') {
      choiceType = 'OPTION_1_SHOPPING_CASH_CONVERSION';
      bonusPercentApplied = Number(cfg.shoppingCashBonusPercent || 0);
      bonusAmount = round2((requested * bonusPercentApplied) / 100);
      shoppingCashCreditAmount = round2(requested + bonusAmount);
      bankPayoutAmount = 0;
      reqStatus = 'PAID'; // Instant Shopping Cash conversion (NO bank transfer simulated!)
    } else {
      choiceType = 'OPTION_2_BANK_PLUS_SHOPPING_CASH';
      bankSplitPercentApplied = Number(cfg.bankSplitPercent || 70);
      shoppingCashSplitPercentApplied = Number(cfg.shoppingCashSplitPercent || 30);
      bankPayoutAmount = round2((requested * bankSplitPercentApplied) / 100);
      shoppingCashCreditAmount = round2(requested - bankPayoutAmount); // Exact remainder so Bank + SC === requested
      reqStatus = 'PENDING'; // Strictly requires Admin Approval & Actual Bank Payment Confirmation (UTR)!
    }

    db.run('BEGIN TRANSACTION');
    try {
      // Ensure unified wallet row exists for strictly this Member ID (NEVER mobile!)
      db.run(`
        INSERT OR IGNORE INTO mg_unified_wallets (
          user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at
        ) VALUES (?, ?, 0.0, 0.0, 0.0, 0.0, ?)
      `, [member.id, cleanId, nowIso]);

      if (cleanMethod === 'SHOPPING_CASH_CONVERSION') {
        // 1. Debit full eligible amount from Central Incentive Pool
        runningPoolBal = round2(runningPoolBal - requested);
        db.run(`
          INSERT INTO mg_central_withdrawal_ledger (
            tx_code, member_id, entry_type, direction, amount, balance_after,
            plan_id, level_number, reference_code, description, created_at
          ) VALUES (?, ?, 'SHOPPING_CASH_CONVERSION', 'DEBIT', ?, ?, NULL, 0, ?, ?, ?)
        `, [
          genTxId('CWL-SC'), cleanId, requested, runningPoolBal, requestCode,
          `Option 1: Converted ₹${requested.toLocaleString('en-IN')} to ₹${shoppingCashCreditAmount.toLocaleString('en-IN')} Shopping Cash (+${bonusPercentApplied}% bonus = ₹${bonusAmount.toLocaleString('en-IN')})`,
          nowIso
        ]);

        // 2. Credit Base + Bonus separately in mg_unified_wallet_transactions for complete auditability
        const prevScBal = Number(
          db.exec('SELECT shopping_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanId])[0]?.values?.[0]?.[0] || 0
        );
        const balAfterBase = round2(prevScBal + requested);
        const balAfterBonus = round2(balAfterBase + bonusAmount);

        db.run(
          'UPDATE mg_unified_wallets SET shopping_cash_balance = ?, updated_at = ? WHERE UPPER(member_id) = ?',
          [balAfterBonus, nowIso, cleanId]
        );

        db.run(`
          INSERT INTO mg_unified_wallet_transactions (
            member_id, wallet_type, type, category, amount, balance_after,
            reference_id, description, plan_id, created_at
          ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'CENTRAL_SHOPPING_CASH_CONVERSION', ?, ?, ?, ?, NULL, ?)
        `, [
          cleanId, requested, balAfterBase, requestCode,
          `Central Withdrawal Option 1 Base Conversion (${requestCode}): ₹${requested.toLocaleString('en-IN')} original amount`,
          nowIso
        ]);

        if (bonusAmount > 0) {
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'SHOPPING_CASH_CONVERSION_BONUS', ?, ?, ?, ?, NULL, ?)
          `, [
            cleanId, bonusAmount, balAfterBonus, requestCode,
            `Central Withdrawal Option 1 Bonus (${bonusPercentApplied}% on ₹${requested.toLocaleString('en-IN')} — ${requestCode})`,
            nowIso
          ]);
        }
      } else {
        // OPTION 2: BANK WITHDRAWAL + SHOPPING CASH (Linked entries under ONE withdrawal transaction!)
        // 1. Debit Bank Payout Portion (PENDING Admin approval + UTR confirmation)
        runningPoolBal = round2(runningPoolBal - bankPayoutAmount);
        db.run(`
          INSERT INTO mg_central_withdrawal_ledger (
            tx_code, member_id, entry_type, direction, amount, balance_after,
            plan_id, level_number, reference_code, description, created_at
          ) VALUES (?, ?, 'WITHDRAWAL_REQUEST', 'DEBIT', ?, ?, NULL, 0, ?, ?, ?)
        `, [
          genTxId('CWL-WD'), cleanId, bankPayoutAmount, runningPoolBal, requestCode,
          `Option 2 Bank Payout Portion (${bankSplitPercentApplied}% of ₹${requested.toLocaleString('en-IN')}) — Pending Admin Approval & Bank Transfer to ${bName || 'Bank'} (${accNo})`,
          nowIso
        ]);

        // 2. Debit Shopping Cash Split Portion & Credit Shopping Cash Wallet linked under the SAME requestCode!
        if (shoppingCashCreditAmount > 0) {
          runningPoolBal = round2(runningPoolBal - shoppingCashCreditAmount);
          db.run(`
            INSERT INTO mg_central_withdrawal_ledger (
              tx_code, member_id, entry_type, direction, amount, balance_after,
              plan_id, level_number, reference_code, description, created_at
            ) VALUES (?, ?, 'SHOPPING_CASH_SPLIT', 'DEBIT', ?, ?, NULL, 0, ?, ?, ?)
          `, [
            genTxId('CWL-SCS'), cleanId, shoppingCashCreditAmount, runningPoolBal, requestCode,
            `Option 2 Shopping Cash Split Portion (${shoppingCashSplitPercentApplied}% of ₹${requested.toLocaleString('en-IN')}) credited to Shopping Cash Wallet`,
            nowIso
          ]);

          db.run(
            'UPDATE mg_unified_wallets SET shopping_cash_balance = shopping_cash_balance + ?, updated_at = ? WHERE UPPER(member_id) = ?',
            [shoppingCashCreditAmount, nowIso, cleanId]
          );
          const scBalAfter = Number(
            db.exec('SELECT shopping_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanId])[0]?.values?.[0]?.[0] || shoppingCashCreditAmount
          );
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'CENTRAL_WITHDRAWAL_SHOPPING_CASH_SPLIT', ?, ?, ?, ?, NULL, ?)
          `, [
            cleanId, shoppingCashCreditAmount, scBalAfter, requestCode,
            `Central Withdrawal Option 2 Shopping Cash Credit (${shoppingCashSplitPercentApplied}% of ₹${requested.toLocaleString('en-IN')} — ${requestCode})`,
            nowIso
          ]);
        }
      }

      // 3. Insert authoritative withdrawal record with immutable percentage snapshots!
      db.run(`
        INSERT INTO mg_central_withdrawal_requests (
          request_code, member_id, choice_type, withdrawal_method,
          plan_id, enrollment_id, from_level, to_level,
          upgrade_allocation_amount, withdrawal_amount, total_debited_amount,
          eligible_base_amount, bonus_percent_applied, bonus_amount,
          shopping_cash_credit_amount, bank_split_percent_applied,
          shopping_cash_split_percent_applied, bank_payout_amount,
          shopping_cash_tx_ref, idempotency_key,
          bank_account_holder, bank_name, bank_account_number, bank_ifsc, upi_id,
          status, payment_utr, admin_remarks, created_at, updated_at, paid_at
        ) VALUES (?, ?, ?, ?, NULL, NULL, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        requestCode, cleanId, choiceType, cleanMethod,
        bankPayoutAmount, requested,
        requested, bonusPercentApplied, bonusAmount,
        shoppingCashCreditAmount, bankSplitPercentApplied,
        shoppingCashSplitPercentApplied, bankPayoutAmount,
        scTxRef, cleanIdemKey || null,
        cleanMethod === 'BANK_PLUS_SHOPPING_CASH' ? holder : '',
        cleanMethod === 'BANK_PLUS_SHOPPING_CASH' ? bName : '',
        cleanMethod === 'BANK_PLUS_SHOPPING_CASH' ? accNo : '',
        cleanMethod === 'BANK_PLUS_SHOPPING_CASH' ? ifsc : '',
        cleanMethod === 'BANK_PLUS_SHOPPING_CASH' ? upi : '',
        reqStatus,
        cleanMethod === 'SHOPPING_CASH_CONVERSION' ? scTxRef : null,
        cleanMethod === 'SHOPPING_CASH_CONVERSION'
          ? `Converted ₹${requested.toLocaleString('en-IN')} + ${bonusPercentApplied}% bonus (₹${bonusAmount.toLocaleString('en-IN')}) = ₹${shoppingCashCreditAmount.toLocaleString('en-IN')} Shopping Cash`
          : `Pending Admin Approval & Bank Transfer for ₹${bankPayoutAmount.toLocaleString('en-IN')} (${bankSplitPercentApplied}%); ₹${shoppingCashCreditAmount.toLocaleString('en-IN')} (${shoppingCashSplitPercentApplied}%) credited to Shopping Cash`,
        nowIso, nowIso,
        cleanMethod === 'SHOPPING_CASH_CONVERSION' ? nowIso : null
      ]);

      db.run('COMMIT');
      persistDatabase();
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }

    const message = cleanMethod === 'SHOPPING_CASH_CONVERSION'
      ? `Converted ₹${requested.toLocaleString('en-IN')} into ₹${shoppingCashCreditAmount.toLocaleString('en-IN')} Shopping Cash (including +${bonusPercentApplied}% bonus of ₹${bonusAmount.toLocaleString('en-IN')})! Ref: ${requestCode}`
      : `Submitted split withdrawal ${requestCode} for ₹${requested.toLocaleString('en-IN')}: ₹${shoppingCashCreditAmount.toLocaleString('en-IN')} (${shoppingCashSplitPercentApplied}%) credited to Shopping Cash, and ₹${bankPayoutAmount.toLocaleString('en-IN')} (${bankSplitPercentApplied}%) bank payout is Pending Admin Approval & Payment Confirmation.`;

    return {
      success: true,
      duplicatePrevented: false,
      requestCode,
      method: cleanMethod,
      eligibleBaseAmount: requested,
      bonusPercentApplied,
      bonusAmount,
      shoppingCashCreditAmount,
      bankSplitPercentApplied,
      shoppingCashSplitPercentApplied,
      bankPayoutAmount,
      remainingAvailableBalance: runningPoolBal,
      status: reqStatus,
      shoppingCashTxRef: scTxRef,
      message,
      dashboard: this.getIncentiveDashboard(cleanId),
    };
  },

  // ===========================================================================
  // V6.5 LIVE WALLET CREDIT & NOTIFICATION EVENTS (RULES 10 & 11)
  // Strictly scoped to authenticated Member ID — NEVER mobile, NEVER cross-member!
  // Deduplicated persistently via mg_member_credit_notification_reads.
  // ===========================================================================
  getLiveMemberCreditEvents(memberId, { shoppingUserId = null, limit = 15 } = {}) {
    const db = getDb();
    if (!db) return { events: [], memberId: null };

    const cleanId = String(memberId || '').trim().toUpperCase();
    if (!cleanId) return { events: [], memberId: null };

    // Strict ownership verification when shoppingUserId is supplied
    const member = membershipService.getUserProfile(cleanId);
    if (!member) return { events: [], memberId: cleanId };
    if (shoppingUserId && member.shopping_user_id && String(member.shopping_user_id) !== String(shoppingUserId)) {
      throw new Error('Unauthorized: Member ID does not match authenticated user session.');
    }

    const seenRows = rowsToArr(
      db.exec('SELECT event_key FROM mg_member_credit_notification_reads WHERE UPPER(member_id) = ?', [cleanId])
    );
    const seenSet = new Set(seenRows.map((r) => String(r.event_key)));

    const events = [];

    // 1. Unified Wallet Transactions (Shopping Cash, MG Coin, Withdrawal Cash — Credits AND Debits/Reversals)
    const walletRows = rowsToArr(
      db.exec(`
        SELECT t.*, COALESCE(p.plan_name, '') AS plan_name
        FROM mg_unified_wallet_transactions t
        LEFT JOIN mg_membership_plans p ON p.plan_id = t.plan_id
        WHERE UPPER(t.member_id) = ?
          AND t.category NOT IN ('PLAN_REFERRAL_INCOME')
        ORDER BY t.tx_id DESC
        LIMIT 30
      `, [cleanId])
    );
    for (const tx of walletRows) {
      const eventKey = `WALLET_TX:${tx.tx_id}`;
      if (seenSet.has(eventKey)) continue;
      const amt = round2(tx.amount);
      if (amt <= 0) continue;
      const wType = String(tx.wallet_type || '').toUpperCase();
      const tType = String(tx.type || '').toUpperCase();
      const cat = String(tx.category || '').toUpperCase();
      const isNegativeOrReversal =
        tType === 'DEBIT' ||
        cat.includes('REVERSAL') ||
        cat.includes('REFUND') ||
        cat.includes('FAIL') ||
        cat.includes('DEDUCT') ||
        cat.includes('REDEEM');

      const isCoin = wType === 'MG_COIN';
      const amtLabel = isCoin
        ? `${amt.toLocaleString('en-IN')} MG Coins`
        : `₹${amt.toLocaleString('en-IN')}`;
      const walletLabel =
        wType === 'SHOPPING_CASH'
          ? 'Shopping Cash'
          : wType === 'MG_COIN'
          ? 'MG Coin'
          : 'Incentive';

      let title = '';
      let kind = 'CREDIT_CELEBRATION';
      if (isNegativeOrReversal) {
        kind = 'INFO_ALERT';
        if (cat.includes('REFUND') || cat.includes('REVERSAL')) {
          title = `${walletLabel} Update: ${amtLabel} Reversed / Refunded`;
        } else {
          title = `${walletLabel} Debited: ${amtLabel}`;
        }
      } else {
        kind = 'CREDIT_CELEBRATION';
        if (isCoin) {
          title = `Congratulations! ${amt.toLocaleString('en-IN')} MG Coins Added.`;
        } else if (wType === 'SHOPPING_CASH') {
          title = `Congratulations! ₹${amt.toLocaleString('en-IN')} Shopping Cash Credited.`;
        } else {
          title = `Congratulations! ₹${amt.toLocaleString('en-IN')} Credited.`;
        }
      }

      events.push({
        eventKey,
        memberId: cleanId,
        kind,
        walletType: wType,
        walletLabel,
        direction: tType,
        category: cat,
        amount: amt,
        amountLabel: amtLabel,
        title,
        description: tx.description || `${walletLabel} ${tType.toLowerCase()}`,
        referenceId: tx.reference_id || `TX-${tx.tx_id}`,
        balanceAfter: round2(tx.balance_after),
        createdAt: tx.created_at,
      });
    }

    // 2. Referral Income Credits (5-Level Referral Ledger)
    const refRows = rowsToArr(
      db.exec(`
        SELECT l.*, COALESCE(p.plan_name, l.plan_id) AS plan_name, m.name AS source_member_name
        FROM mg_five_level_referral_ledger l
        LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
        LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(l.source_member_id)
        WHERE UPPER(l.beneficiary_member_id) = ? AND l.commission_status IN ('CREDITED', 'PAID') AND l.commission_amount > 0
        ORDER BY l.ledger_id DESC
        LIMIT 20
      `, [cleanId])
    );
    for (const r of refRows) {
      const eventKey = `REF_5LVL:${r.ledger_id}`;
      if (seenSet.has(eventKey)) continue;
      const amt = round2(r.commission_amount);
      events.push({
        eventKey,
        memberId: cleanId,
        kind: 'CREDIT_CELEBRATION',
        walletType: 'INCENTIVE',
        walletLabel: 'Referral Income',
        direction: 'CREDIT',
        category: 'REFERRAL_INCOME',
        amount: amt,
        amountLabel: `₹${amt.toLocaleString('en-IN')}`,
        title: `Referral Income Received: ₹${amt.toLocaleString('en-IN')}.`,
        description: `Level ${r.referral_level} (${r.commission_rate_percent || 0}%) from ${r.source_member_name || r.source_member_id} [${r.plan_name || 'Starter'}]`,
        referenceId: `FIVE_LVL:${r.ledger_id}`,
        balanceAfter: null,
        createdAt: r.created_at,
      });
    }

    // 3. Slot Release / Level Incentive Credits
    const slotRows = rowsToArr(
      db.exec(`
        SELECT s.*, COALESCE(p.plan_name, s.plan_id) AS plan_name
        FROM mg_plan_slot_records s
        LEFT JOIN mg_membership_plans p ON p.plan_id = s.plan_id
        WHERE UPPER(s.member_id) = ? AND UPPER(COALESCE(s.admin_review_status, 'APPROVED')) = 'APPROVED' AND s.incentive_amount > 0
        ORDER BY s.slot_id DESC
        LIMIT 20
      `, [cleanId])
    );
    for (const s of slotRows) {
      const eventKey = `PLAN_SLOT_NOTIF:${s.slot_id}`;
      if (seenSet.has(eventKey)) continue;
      const amt = round2(s.incentive_amount);
      events.push({
        eventKey,
        memberId: cleanId,
        kind: 'CREDIT_CELEBRATION',
        walletType: 'INCENTIVE',
        walletLabel: 'Level / Slot Incentive',
        direction: 'CREDIT',
        category: 'SLOT_INCENTIVE',
        amount: amt,
        amountLabel: `₹${amt.toLocaleString('en-IN')}`,
        title: `Congratulations! ₹${amt.toLocaleString('en-IN')} Slot Incentive Unlocked.`,
        description: `${s.plan_name || s.plan_id} — Level ${s.level_number} Slot ${s.slot_number} Completed`,
        referenceId: `PLAN_SLOT:${s.slot_id}`,
        balanceAfter: null,
        createdAt: s.slot_opened_at || s.created_at,
      });
    }

    // 4. Successful Plan Level Upgrades
    const upgRows = rowsToArr(
      db.exec(`
        SELECT d.*, COALESCE(p.plan_name, d.plan_id) AS plan_name
        FROM mg_plan_level_claim_decisions d
        LEFT JOIN mg_membership_plans p ON p.plan_id = d.plan_id
        WHERE UPPER(d.member_id) = ? AND d.decision_type = 'UPGRADE_NEXT_LEVEL'
        ORDER BY d.decision_id DESC
        LIMIT 10
      `, [cleanId])
    );
    for (const u of upgRows) {
      const eventKey = `PLAN_UPGRADE:${u.decision_id}`;
      if (seenSet.has(eventKey)) continue;
      events.push({
        eventKey,
        memberId: cleanId,
        kind: 'CREDIT_CELEBRATION',
        walletType: 'LEVEL_UPGRADE',
        walletLabel: 'Level Upgrade',
        direction: 'CREDIT',
        category: 'LEVEL_UPGRADE',
        amount: round2(u.upgrade_amount_allocated),
        amountLabel: `Level ${u.next_level_number}`,
        title: `Level Upgrade Successful – Level ${u.next_level_number}.`,
        description: `${u.plan_name || u.plan_id} upgraded from Level ${u.level_number} to Level ${u.next_level_number}`,
        referenceId: u.decision_tx_id,
        balanceAfter: null,
        createdAt: u.created_at,
      });
    }

    // Sort newest-first, slice to limit, then return oldest-first so popups play in chronological order
    events.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const latest = events.slice(0, Math.max(1, Number(limit) || 15)).reverse();

    return { memberId: cleanId, events: latest };
  },

  markMemberCreditEventsSeen(memberId, eventKeys = [], shoppingUserId = null) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const cleanId = String(memberId || '').trim().toUpperCase();
    if (!cleanId) throw new Error('Member ID is required.');

    if (shoppingUserId) {
      const member = membershipService.getUserProfile(cleanId);
      if (member && member.shopping_user_id && String(member.shopping_user_id) !== String(shoppingUserId)) {
        throw new Error('Unauthorized: Member ID does not match authenticated user session.');
      }
    }

    const keys = Array.isArray(eventKeys)
      ? eventKeys.map((k) => String(k || '').trim()).filter(Boolean)
      : [];
    if (keys.length === 0) return { success: true, markedCount: 0 };

    const nowIso = new Date().toISOString();
    db.run('BEGIN TRANSACTION');
    try {
      for (const key of keys) {
        db.run(
          'INSERT OR IGNORE INTO mg_member_credit_notification_reads (member_id, event_key, seen_at) VALUES (?, ?, ?)',
          [cleanId, key, nowIso]
        );
      }
      db.run('COMMIT');
      persistDatabase();
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }

    return { success: true, markedCount: keys.length };
  },

  // ===========================================================================
  // CORRECTION 7: CENTRAL WITHDRAWAL BALANCE — ATOMIC RESERVE / CONFIRM / RELEASE
  // Authorizes using eligible Central Withdrawal Balance for:
  //   1. MAGIZH Shopping Product Purchases ('SHOPPING_PURCHASE')
  //   2. Partner Store Bill Payments ('PARTNER_BILL_PAYMENT')
  // Guarantees ZERO double-spending (atomic check + reservation subtracted immediately
  // from availableWithdrawalBalance) and automatic release on failure/rejection/cancel.
  // ===========================================================================
  reserveCentralBalanceForPayment({
    memberId,
    shoppingUserId = null,
    usageType,
    referenceId,
    referenceNumber = null,
    partnerId = null,
    partnerName = null,
    amount,
    idempotencyKey = null,
    notes = '',
    confirmImmediately = false,
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanId = String(memberId || '').trim().toUpperCase();
    if (!cleanId) throw new Error('Authenticated Member ID is required to use Central Withdrawal Balance.');
    if (cleanId === 'MG786369') {
      throw new Error('Reserved Company Account MG786369 cannot spend Central Withdrawal Balance.');
    }

    const cleanType = String(usageType || '').trim().toUpperCase();
    if (cleanType !== 'SHOPPING_PURCHASE' && cleanType !== 'PARTNER_BILL_PAYMENT') {
      throw new Error(`Invalid Central Withdrawal usage type: ${usageType}`);
    }

    const cleanAmt = round2(amount);
    if (!Number.isFinite(cleanAmt) || cleanAmt <= 0) {
      return { success: true, reserved: false, amount: 0, usageId: null };
    }

    const cleanRefId = String(referenceId || '').trim();
    if (!cleanRefId) throw new Error('Payment referenceId is required.');

    const idemKey = String(idempotencyKey || `${cleanType}:${cleanRefId}`).trim();

    // Idempotency check: prevent duplicate reservation for same idempotencyKey or active reference
    const existing = rowToObj(
      db.exec(
        `SELECT * FROM mg_central_wallet_usage_ledger
         WHERE idempotency_key = ?
            OR (reference_id = ? AND usage_type = ? AND status IN ('RESERVED', 'CONFIRMED'))
         LIMIT 1`,
        [idemKey, cleanRefId, cleanType]
      ),
      0
    );
    if (existing) {
      const poolNow = this.getCentralPoolBalances(cleanId);
      return {
        success: true,
        duplicatePrevented: true,
        usageId: existing.usage_id,
        status: existing.status,
        amount: round2(existing.amount),
        availableAfter: poolNow.availableWithdrawalBalance,
      };
    }

    const nowIso = new Date().toISOString();
    const usageId = genTxId(cleanType === 'SHOPPING_PURCHASE' ? 'CWU-ORD' : 'CWU-BIL');
    const targetStatus = confirmImmediately ? 'CONFIRMED' : 'RESERVED';

    db.run('BEGIN TRANSACTION');
    try {
      const pool = this.getCentralPoolBalances(cleanId);
      if (pool.availableWithdrawalBalance < cleanAmt) {
        throw new Error(
          `Insufficient Central Withdrawal Balance (Available: ₹${pool.availableWithdrawalBalance.toLocaleString('en-IN')}, Requested: ₹${cleanAmt.toLocaleString('en-IN')}).`
        );
      }

      db.run(
        `INSERT INTO mg_central_wallet_usage_ledger (
          usage_id, idempotency_key, member_id, shopping_user_id, usage_type,
          reference_id, reference_number, partner_id, partner_name,
          amount, status, notes, created_at, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          usageId,
          idemKey,
          cleanId,
          shoppingUserId ? String(shoppingUserId) : null,
          cleanType,
          cleanRefId,
          referenceNumber ? String(referenceNumber) : cleanRefId,
          partnerId ? String(partnerId) : null,
          partnerName ? String(partnerName) : null,
          cleanAmt,
          targetStatus,
          String(notes || ''),
          nowIso,
          confirmImmediately ? nowIso : null,
        ]
      );

      const balanceAfter = Math.max(0, round2(pool.availableWithdrawalBalance - cleanAmt));
      const entryType =
        cleanType === 'SHOPPING_PURCHASE'
          ? confirmImmediately
            ? 'SHOPPING_PURCHASE_PAYMENT'
            : 'SHOPPING_PURCHASE_RESERVE'
          : confirmImmediately
          ? 'PARTNER_BILL_PAYMENT'
          : 'PARTNER_BILL_RESERVE';
      const desc =
        cleanType === 'SHOPPING_PURCHASE'
          ? `₹${cleanAmt} Central Withdrawal Balance ${confirmImmediately ? 'paid' : 'reserved'} for MAGIZH Shopping Order #${referenceNumber || cleanRefId}`
          : `₹${cleanAmt} Central Withdrawal Balance ${confirmImmediately ? 'paid' : 'reserved'} for Partner Bill #${referenceNumber || cleanRefId}${partnerName ? ` at ${partnerName}` : ''}`;

      db.run(
        `INSERT INTO mg_central_withdrawal_ledger (
          tx_code, member_id, entry_type, direction, amount, balance_after,
          plan_id, level_number, reference_code, description, created_at
        ) VALUES (?, ?, ?, 'DEBIT', ?, ?, NULL, 0, ?, ?, ?)`,
        [usageId, cleanId, entryType, cleanAmt, balanceAfter, referenceNumber || cleanRefId, desc, nowIso]
      );

      db.run('COMMIT');
      persistDatabase();

      return {
        success: true,
        reserved: !confirmImmediately,
        confirmed: Boolean(confirmImmediately),
        duplicatePrevented: false,
        usageId,
        status: targetStatus,
        amount: cleanAmt,
        availableAfter: balanceAfter,
      };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  confirmCentralBalanceUsage({ referenceId = null, usageType = null, usageId = null, notes = '' }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    let row = null;
    if (usageId) {
      row = rowToObj(db.exec('SELECT * FROM mg_central_wallet_usage_ledger WHERE usage_id = ? LIMIT 1', [String(usageId)]), 0);
    } else if (referenceId) {
      const sql = usageType
        ? 'SELECT * FROM mg_central_wallet_usage_ledger WHERE reference_id = ? AND usage_type = ? ORDER BY created_at DESC LIMIT 1'
        : 'SELECT * FROM mg_central_wallet_usage_ledger WHERE reference_id = ? ORDER BY created_at DESC LIMIT 1';
      const params = usageType ? [String(referenceId), String(usageType).toUpperCase()] : [String(referenceId)];
      row = rowToObj(db.exec(sql, params), 0);
    }
    if (!row) return { success: true, confirmed: false, amount: 0 };

    if (row.status === 'CONFIRMED') {
      return { success: true, confirmed: false, alreadyConfirmed: true, usageId: row.usage_id, amount: round2(row.amount) };
    }
    if (row.status !== 'RESERVED') {
      throw new Error(`Central balance usage ${row.usage_id} cannot be confirmed (current status: ${row.status}).`);
    }

    const nowIso = new Date().toISOString();
    const finalNotes = [row.notes, notes].filter(Boolean).join(' | ');
    db.run('BEGIN TRANSACTION');
    try {
      db.run(
        `UPDATE mg_central_wallet_usage_ledger
         SET status = 'CONFIRMED', notes = ?, resolved_at = ?
         WHERE usage_id = ? AND status = 'RESERVED'`,
        [finalNotes, nowIso, row.usage_id]
      );

      const pool = this.getCentralPoolBalances(row.member_id);
      const confirmTx = `${row.usage_id}-CONF`;
      const entryType = row.usage_type === 'SHOPPING_PURCHASE' ? 'SHOPPING_PURCHASE_PAYMENT' : 'PARTNER_BILL_PAYMENT';
      const desc =
        row.usage_type === 'SHOPPING_PURCHASE'
          ? `Confirmed ₹${round2(row.amount)} Central Withdrawal Balance payment for Order #${row.reference_number || row.reference_id}`
          : `Confirmed ₹${round2(row.amount)} Central Withdrawal Balance payment for Partner Bill #${row.reference_number || row.reference_id}${row.partner_name ? ` (${row.partner_name})` : ''}`;

      db.run(
        `INSERT OR IGNORE INTO mg_central_withdrawal_ledger (
          tx_code, member_id, entry_type, direction, amount, balance_after,
          plan_id, level_number, reference_code, description, created_at
        ) VALUES (?, ?, ?, 'CONFIRMED', ?, ?, NULL, 0, ?, ?, ?)`,
        [confirmTx, row.member_id, entryType, round2(row.amount), pool.availableWithdrawalBalance, row.reference_number || row.reference_id, desc, nowIso]
      );

      db.run('COMMIT');
      persistDatabase();
      return {
        success: true,
        confirmed: true,
        usageId: row.usage_id,
        memberId: row.member_id,
        amount: round2(row.amount),
        availableAfter: pool.availableWithdrawalBalance,
      };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  releaseCentralBalanceReservation({ referenceId = null, usageType = null, usageId = null, reason = 'Payment failed or cancelled', markFailed = false }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    let row = null;
    if (usageId) {
      row = rowToObj(db.exec('SELECT * FROM mg_central_wallet_usage_ledger WHERE usage_id = ? LIMIT 1', [String(usageId)]), 0);
    } else if (referenceId) {
      const sql = usageType
        ? "SELECT * FROM mg_central_wallet_usage_ledger WHERE reference_id = ? AND usage_type = ? AND status IN ('RESERVED', 'CONFIRMED') ORDER BY created_at DESC LIMIT 1"
        : "SELECT * FROM mg_central_wallet_usage_ledger WHERE reference_id = ? AND status IN ('RESERVED', 'CONFIRMED') ORDER BY created_at DESC LIMIT 1";
      const params = usageType ? [String(referenceId), String(usageType).toUpperCase()] : [String(referenceId)];
      row = rowToObj(db.exec(sql, params), 0);
    }
    if (!row) return { success: true, released: false, refundedAmount: 0 };

    if (row.status === 'RELEASED' || row.status === 'FAILED') {
      return { success: true, released: false, alreadyReleased: true, usageId: row.usage_id, refundedAmount: 0 };
    }

    const nowIso = new Date().toISOString();
    const newStatus = markFailed ? 'FAILED' : 'RELEASED';
    const finalNotes = [row.notes, reason].filter(Boolean).join(' | ');

    db.run('BEGIN TRANSACTION');
    try {
      db.run(
        `UPDATE mg_central_wallet_usage_ledger
         SET status = ?, notes = ?, resolved_at = ?
         WHERE usage_id = ? AND status IN ('RESERVED', 'CONFIRMED')`,
        [newStatus, finalNotes, nowIso, row.usage_id]
      );

      const pool = this.getCentralPoolBalances(row.member_id);
      const releaseTx = `${row.usage_id}-REL`;
      const desc = `Released ₹${round2(row.amount)} Central Withdrawal Balance back to available pool for ${row.reference_number || row.reference_id} (${reason})`;

      db.run(
        `INSERT OR IGNORE INTO mg_central_withdrawal_ledger (
          tx_code, member_id, entry_type, direction, amount, balance_after,
          plan_id, level_number, reference_code, description, created_at
        ) VALUES (?, ?, 'PAYMENT_RESERVATION_RELEASED', 'CREDIT', ?, ?, NULL, 0, ?, ?, ?)`,
        [releaseTx, row.member_id, round2(row.amount), pool.availableWithdrawalBalance, row.reference_number || row.reference_id, desc, nowIso]
      );

      db.run('COMMIT');
      persistDatabase();

      return {
        success: true,
        released: true,
        usageId: row.usage_id,
        memberId: row.member_id,
        refundedAmount: round2(row.amount),
        availableAfter: pool.availableWithdrawalBalance,
      };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  getAdminCentralWithdrawalUsageHistory({ memberId = '', category = 'ALL', limit = 200 } = {}) {
    const db = getDb();
    if (!db) return { summary: {}, bankWithdrawals: [], shoppingPurchases: [], partnerBillPayments: [], pendingReserved: [], releasedOrFailed: [], allEntries: [] };

    const cleanMember = String(memberId || '').trim().toUpperCase();
    const maxLim = Math.min(500, Math.max(10, Number(limit) || 200));

    const bankSql = cleanMember
      ? `SELECT r.*, COALESCE(m.name, '') AS member_name
         FROM mg_central_withdrawal_requests r
         LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(r.member_id)
         WHERE UPPER(r.member_id) = ?
         ORDER BY r.request_id DESC LIMIT ?`
      : `SELECT r.*, COALESCE(m.name, '') AS member_name
         FROM mg_central_withdrawal_requests r
         LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(r.member_id)
         ORDER BY r.request_id DESC LIMIT ?`;
    const bankRows = rowsToArr(db.exec(bankSql, cleanMember ? [cleanMember, maxLim] : [maxLim]));

    let usageRows = [];
    try {
      const usageSql = cleanMember
        ? `SELECT u.*, COALESCE(m.name, '') AS member_name
           FROM mg_central_wallet_usage_ledger u
           LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(u.member_id)
           WHERE UPPER(u.member_id) = ?
           ORDER BY u.created_at DESC LIMIT ?`
        : `SELECT u.*, COALESCE(m.name, '') AS member_name
           FROM mg_central_wallet_usage_ledger u
           LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(u.member_id)
           ORDER BY u.created_at DESC LIMIT ?`;
      usageRows = rowsToArr(db.exec(usageSql, cleanMember ? [cleanMember, maxLim] : [maxLim]));
    } catch (_) {}

    const bankWithdrawals = bankRows.filter((r) => ['PAID', 'APPROVED', 'PENDING'].includes(String(r.status || '').toUpperCase()));
    const shoppingPurchases = usageRows.filter((u) => u.usage_type === 'SHOPPING_PURCHASE' && u.status === 'CONFIRMED');
    const partnerBillPayments = usageRows.filter((u) => u.usage_type === 'PARTNER_BILL_PAYMENT' && u.status === 'CONFIRMED');
    const pendingReserved = [
      ...usageRows.filter((u) => u.status === 'RESERVED').map((u) => ({
        id: u.usage_id,
        category: u.usage_type === 'SHOPPING_PURCHASE' ? 'SHOPPING_PURCHASE' : 'PARTNER_BILL_PAYMENT',
        memberId: u.member_id,
        memberName: u.member_name,
        referenceNumber: u.reference_number || u.reference_id,
        partnerName: u.partner_name || null,
        amount: round2(u.amount),
        status: 'RESERVED',
        notes: u.notes || '',
        createdAt: u.created_at,
      })),
      ...bankRows.filter((r) => ['PENDING', 'APPROVED'].includes(String(r.status || '').toUpperCase())).map((r) => ({
        id: r.request_code,
        category: 'BANK_WITHDRAWAL',
        memberId: r.member_id,
        memberName: r.member_name,
        referenceNumber: r.request_code,
        partnerName: null,
        amount: round2(r.withdrawal_amount),
        status: r.status,
        notes: r.admin_remarks || 'Awaiting bank payout',
        createdAt: r.created_at,
      })),
    ];
    const releasedOrFailed = [
      ...usageRows.filter((u) => ['RELEASED', 'FAILED'].includes(u.status)).map((u) => ({
        id: u.usage_id,
        category: u.usage_type,
        memberId: u.member_id,
        memberName: u.member_name,
        referenceNumber: u.reference_number || u.reference_id,
        partnerName: u.partner_name || null,
        amount: round2(u.amount),
        status: u.status,
        notes: u.notes || '',
        createdAt: u.created_at,
        resolvedAt: u.resolved_at,
      })),
      ...bankRows.filter((r) => ['REJECTED', 'CANCELLED'].includes(String(r.status || '').toUpperCase())).map((r) => ({
        id: r.request_code,
        category: 'BANK_WITHDRAWAL',
        memberId: r.member_id,
        memberName: r.member_name,
        referenceNumber: r.request_code,
        partnerName: null,
        amount: round2(r.withdrawal_amount),
        status: r.status,
        notes: r.admin_remarks || 'Withdrawal rejected / cancelled',
        createdAt: r.created_at,
        resolvedAt: r.updated_at,
      })),
    ];

    const allEntries = [
      ...bankRows.map((r) => ({
        id: r.request_code,
        category: 'BANK_WITHDRAWAL',
        label: 'Bank Withdrawal',
        memberId: r.member_id,
        memberName: r.member_name,
        referenceNumber: r.request_code,
        partnerName: r.bank_name || null,
        amount: round2(r.withdrawal_amount),
        status: r.status,
        notes: r.payment_utr ? `UTR: ${r.payment_utr}` : (r.admin_remarks || ''),
        createdAt: r.created_at,
        resolvedAt: r.paid_at || r.updated_at,
      })),
      ...usageRows.map((u) => ({
        id: u.usage_id,
        category: u.usage_type,
        label: u.usage_type === 'SHOPPING_PURCHASE' ? 'MAGIZH Shopping Purchase' : 'Partner Store Bill Payment',
        memberId: u.member_id,
        memberName: u.member_name,
        referenceNumber: u.reference_number || u.reference_id,
        partnerName: u.partner_name || null,
        amount: round2(u.amount),
        status: u.status,
        notes: u.notes || '',
        createdAt: u.created_at,
        resolvedAt: u.resolved_at,
      })),
    ].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const filteredEntries =
      category && category !== 'ALL'
        ? allEntries.filter((e) => {
            if (category === 'BANK_WITHDRAWAL') return e.category === 'BANK_WITHDRAWAL';
            if (category === 'SHOPPING_PURCHASE') return e.category === 'SHOPPING_PURCHASE' && e.status === 'CONFIRMED';
            if (category === 'PARTNER_BILL_PAYMENT') return e.category === 'PARTNER_BILL_PAYMENT' && e.status === 'CONFIRMED';
            if (category === 'RESERVED') return e.status === 'RESERVED' || (e.category === 'BANK_WITHDRAWAL' && ['PENDING', 'APPROVED'].includes(e.status));
            if (category === 'RELEASED') return ['RELEASED', 'FAILED', 'REJECTED', 'CANCELLED'].includes(e.status);
            return true;
          })
        : allEntries;

    return {
      summary: {
        bankWithdrawalsPaidTotal: round2(bankRows.filter((r) => r.status === 'PAID').reduce((s, r) => s + Number(r.withdrawal_amount || 0), 0)),
        bankWithdrawalsPendingTotal: round2(bankRows.filter((r) => ['PENDING', 'APPROVED'].includes(r.status)).reduce((s, r) => s + Number(r.withdrawal_amount || 0), 0)),
        shoppingPurchasesTotal: round2(shoppingPurchases.reduce((s, u) => s + Number(u.amount || 0), 0)),
        shoppingPurchasesCount: shoppingPurchases.length,
        partnerBillPaymentsTotal: round2(partnerBillPayments.reduce((s, u) => s + Number(u.amount || 0), 0)),
        partnerBillPaymentsCount: partnerBillPayments.length,
        reservedTotal: round2(usageRows.filter((u) => u.status === 'RESERVED').reduce((s, u) => s + Number(u.amount || 0), 0)),
        reservedCount: usageRows.filter((u) => u.status === 'RESERVED').length,
        releasedOrFailedTotal: round2(releasedOrFailed.reduce((s, x) => s + Number(x.amount || 0), 0)),
        releasedOrFailedCount: releasedOrFailed.length,
      },
      bankWithdrawals,
      shoppingPurchases,
      partnerBillPayments,
      pendingReserved,
      releasedOrFailed,
      allEntries: filteredEntries.slice(0, maxLim),
    };
  },
};
