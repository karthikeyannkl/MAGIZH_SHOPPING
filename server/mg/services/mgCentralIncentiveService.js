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
   * V6.3 Level-Wise Referral Eligibility Check (Independent per Plan & Level).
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

      let claimEligible = false;
      let ineligibleReason = null;
      if (!existingClaim && !legacyPaid) {
        if (!slotCompleted) {
          ineligibleReason = `${planLabel} Level ${s.level_number} Slot ${s.slot_number} is not yet completed.`;
        } else if (!lvlRefElig.isReferralEligible) {
          ineligibleReason = `Level ${s.level_number} requires ${lvlRefElig.requiredReferrals} active direct referrals in ${planLabel} (same requirement for all 5 slots in Level ${s.level_number}). You currently have ${lvlRefElig.completedReferrals}/${lvlRefElig.requiredReferrals} — ${lvlRefElig.missingReferrals} more active direct referral(s) needed.`;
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

    const availableWithdrawalBalance = Math.max(
      0,
      round2(totalClaimed - upgradeAllocated - pendingWithdrawal - paidAmount)
    );

    return {
      totalClaimed,
      claimedByType,
      upgradeAllocated,
      pendingWithdrawal,
      paidAmount,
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

    // Already Claimed / Allocated = Total Claimed into Central Pool + any legacy pre-V6.2 settled payouts
    // Available Withdrawal Balance = Total Claimed - Upgrade Allocations - Pending Withdrawals - Paid Withdrawals
    // (ZERO double-subtraction!)
    return {
      memberId: cleanId,
      minWithdrawalAmount: CENTRAL_MIN_WITHDRAWAL,
      summary: {
        totalEarned,
        pendingClaim: totalPendingClaim,
        alreadyClaimed: pool.totalClaimed,
        alreadyClaimedOrAllocated: round2(pool.totalClaimed + totalLegacySettled),
        upgradeAllocated: pool.upgradeAllocated,
        pendingWithdrawal: pool.pendingWithdrawal,
        paidAmount: pool.paidAmount,
        availableWithdrawalBalance: pool.availableWithdrawalBalance,
        canWithdrawNow: pool.availableWithdrawalBalance >= CENTRAL_MIN_WITHDRAWAL,
      },
      centralBreakdown: {
        referralIncomeClaimed: pool.claimedByType.REFERRAL_INCOME,
        slotIncentiveClaimed: pool.claimedByType.SLOT_INCENTIVE,
        levelIncentiveClaimed: pool.claimedByType.LEVEL_INCENTIVE,
        otherIncentivesClaimed: pool.claimedByType.OTHER_INCENTIVE,
        totalClaimedAmount: pool.totalClaimed,
        upgradeAllocatedAmount: pool.upgradeAllocated,
        pendingWithdrawalAmount: pool.pendingWithdrawal,
        paidAmount: pool.paidAmount,
        availableWithdrawalBalance: pool.availableWithdrawalBalance,
      },
      byCategory: catStats,
      claimableItems,
      claimedHistory: claimsList,
      nextLevelUpgradeOptions,
      centralLedger,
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

        // Distribute configured Level Upgrade commissions safely inside this transaction
        upgradeCommissions = mgCommissionService.distributeLevelUpgradeCommission(
          upgradeTxCode,
          cleanId,
          upgradeAlloc,
          { inTransaction: true, planId: upgradeOpt.planId }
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
};
