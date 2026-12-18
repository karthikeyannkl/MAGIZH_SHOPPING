import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getDb, persistDatabase, getDbFilePath } from '../db.js';
import { verifyCompanyToken } from '../security.js';
import { requireUnifiedAdminAuth, maskAccountNumber } from './mgAuth.js';
import { membershipService } from './services/membershipService.js';
import { referralService } from './services/referralService.js';
import { mgSeniorityQueueService } from './services/mgSeniorityQueueService.js';
import { mgWalletService } from './services/mgWalletService.js';
import { memberBankService } from './services/memberBankService.js';
import { mgCommissionService } from './services/mgCommissionService.js';
import { mgMultiPlanService } from './services/mgMultiPlanService.js';
import { mgEmailService, CUSTOMER_EMAIL_EVENTS, ADMIN_EMAIL_EVENTS } from './services/mgEmailService.js';
import { mgCentralIncentiveService, CENTRAL_MIN_WITHDRAWAL } from './services/mgCentralIncentiveService.js';
import { mgCompanyAndExpiryService } from './services/mgCompanyAndExpiryService.js';

export const mgApiRouter = express.Router();

// Read-only Total Income Display helper (NEVER modifies or merges real wallet ledgers)
export function buildIncomeDisplaySummary(memberId, walletsObj = null) {
  const cleanId = (memberId || '').trim().toUpperCase();
  const wallets = walletsObj || mgWalletService.getWallets(cleanId);
  let wdDash = null;
  try {
    wdDash = mgMultiPlanService.buildMemberWithdrawalAndIncomeDashboard(cleanId, 'ALL');
  } catch (_) {}

  const referralIncome = wdDash
    ? Number(wdDash.referralSummary.availableForWithdrawal || 0)
    : Number(wallets?.withdrawalCashBalance || 0);
  const levelIncentiveIncome = wdDash
    ? Number(wdDash.levelProcessingSummary.totalEarned || 0)
    : 0;
  const totalIncomeDisplay = wdDash
    ? Number(wdDash.statusBreakdown.totalEarned || 0)
    : Math.round((levelIncentiveIncome + referralIncome) * 100) / 100;

  let currentLevelEligibility = null;
  let currentLevel = 1;
  try {
    const overview = mgSeniorityQueueService.getMemberIncentiveOverview(cleanId);
    if (overview) {
      currentLevelEligibility = overview.currentLevelEligibility || null;
      currentLevel = overview.currentLevelEligibility?.levelNumber || 1;
    }
  } catch (_) {}

  return {
    isDisplayOnly: true,
    levelIncentiveIncome,
    referralIncome,
    totalIncomeDisplay,
    referralMinWithdrawal: CENTRAL_MIN_WITHDRAWAL,
    referralWithdrawalEligible: referralIncome >= CENTRAL_MIN_WITHDRAWAL,
    levelWithdrawalEligible: Boolean(wdDash ? wdDash.levelProcessingSummary.availableForWithdrawal > 0 : currentLevelEligibility?.isEligible),
    statusBreakdown: wdDash?.statusBreakdown || null,
    referralSummary: wdDash?.referralSummary || null,
    levelProcessingSummary: wdDash?.levelProcessingSummary || null,
    currentLevel,
    currentLevelEligibility
  };
}

// ===========================================================================
// 1. UNIFIED SHOPPING-TO-MG-MEMBERSHIP IDENTITY BRIDGE (NO SECOND LOGIN)
// ===========================================================================
mgApiRouter.get('/bridge/status/:shoppingUserId', (req, res) => {
  try {
    const shoppingUserId = (req.params.shoppingUserId || '').trim();
    if (!shoppingUserId || shoppingUserId.toLowerCase() === 'cust-guest' || shoppingUserId.toLowerCase() === 'guest') {
      return res.status(401).json({
        success: false,
        error: 'Valid authenticated MAGIZH SHOPPING user session is required.'
      });
    }

    const email = req.query.email ? String(req.query.email) : null;

    // V6.5 Security: Strictly resolve by authenticated shoppingUserId / email — NEVER by mobile alone!
    const member = membershipService.getMemberByShoppingUser(shoppingUserId, email, null);
    if (!member) {
      return res.json({
        success: true,
        hasMembershipProfile: false,
        member: null
      });
    }

    const wallets = mgWalletService.getWallets(member.member_id);
    const referral = referralService.getReferralSummary(member.member_id);
    const incomeSummary = buildIncomeDisplaySummary(member.member_id, wallets);
    let totalEarnings = 0;
    let incentiveSummary = null;
    try {
      const incDash = mgCentralIncentiveService.getIncentiveDashboard(member.member_id);
      totalEarnings = Number(incDash?.summary?.totalEarned || 0);
      incentiveSummary = incDash?.summary || null;
    } catch (_) {}

    return res.json({
      success: true,
      hasMembershipProfile: true,
      member,
      wallets: {
        ...wallets,
        totalEarnings,
        pendingClaim: Number(incentiveSummary?.pendingClaim || 0),
        alreadyClaimed: Number(incentiveSummary?.alreadyClaimedOrAllocated || 0),
        availableWithdrawalBalance: Number(incentiveSummary?.availableWithdrawalBalance || 0),
        reservedForPayments: Number(incentiveSummary?.reservedForPayments || 0),
        paidAmount: Number(incentiveSummary?.paidAmount || 0),
      },
      totalEarnings,
      incentiveSummary,
      referral,
      incomeSummary
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 1b. SHOPPING CHECKOUT – LIVE MG WALLET PREVIEW (FOR LOGGED-IN MG MEMBERS)
// ===========================================================================
mgApiRouter.get('/checkout/wallet-preview/:shoppingUserId', (req, res) => {
  try {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    const shoppingUserId = (req.params.shoppingUserId || '').trim();
    const explicitMemberId = req.query.memberId ? String(req.query.memberId).trim().toUpperCase() : null;
    const subtotal = Number(req.query.subtotal) || 0;
    const delivery = Number(req.query.delivery) || 0;
    const preview = mgCommissionService.getCheckoutWalletPreview(shoppingUserId, subtotal, delivery, explicitMemberId);
    res.json({ success: true, ...preview });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/bridge/join', (req, res) => {
  try {
    const { shoppingUserId, name, email, phone, sponsorId, address, bankDetails } = req.body;
    const result = membershipService.joinFromShoppingUser({
      shoppingUserId,
      name,
      email,
      phone,
      sponsorId,
      address,
      bankDetails
    });
    const member = result.member;
    const wallets = mgWalletService.getWallets(member.member_id);
    const incomeSummary = buildIncomeDisplaySummary(member.member_id, wallets);

    res.status(result.alreadyRegistered ? 200 : 201).json({
      success: true,
      alreadyRegistered: result.alreadyRegistered,
      duplicatePrevented: result.duplicatePrevented,
      member,
      wallets,
      incomeSummary
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 2. USER PROFILE & DUAL BANK ACCOUNT MANAGEMENT
// ===========================================================================
mgApiRouter.get('/user/profile/:memberId', (req, res) => {
  try {
    const cleanId = (req.params.memberId || '').trim();
    const profile = membershipService.getUserProfile(cleanId);
    if (!profile) {
      return res.status(404).json({ success: false, error: 'MG Member not found' });
    }
    const wallets = mgWalletService.getWallets(profile.member_id);
    const referral = referralService.getReferralSummary(profile.member_id);
    const incomeSummary = buildIncomeDisplaySummary(profile.member_id, wallets);
    const bankAccounts = memberBankService.getMemberBankAccounts(profile.member_id, { revealFull: false });
    if (profile.bank_account_number) {
      profile.bank_account_number_masked = maskAccountNumber(profile.bank_account_number);
    }
    res.json({ success: true, profile, wallets, referral, incomeSummary, bankAccounts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/user/bank-accounts/:memberId', (req, res) => {
  try {
    const cleanId = req.params.memberId.trim().toUpperCase();
    const accounts = memberBankService.getMemberBankAccounts(cleanId, { revealFull: true });
    res.json({ success: true, bankAccounts: accounts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/user/profile/:memberId', (req, res) => {
  try {
    const cleanId = req.params.memberId.trim().toUpperCase();
    const { name, email, phone, address, bankDetails, bankAccounts, primaryBankSlot } = req.body;

    if (address || name || email || phone) {
      membershipService.syncProfileAcrossShoppingAndMg(cleanId, {
        name,
        email,
        phone,
        address
      });
    }

    let savedBanks = null;
    if (Array.isArray(bankAccounts) && bankAccounts.length > 0) {
      savedBanks = memberBankService.saveMemberBankAccounts(
        cleanId,
        { accounts: bankAccounts, primarySlot: primaryBankSlot },
        `MEMBER:${cleanId}`
      );
    } else if (bankDetails) {
      savedBanks = memberBankService.saveMemberBankAccounts(
        cleanId,
        { bankDetails },
        `MEMBER:${cleanId}`
      );
    }

    const updatedProfile = membershipService.getUserProfile(cleanId);
    res.json({
      success: true,
      message: 'Profile & Bank details updated successfully',
      profile: updatedProfile,
      bankAccounts: savedBanks
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 3. REFERRAL VALIDATION & TRACKING
// ===========================================================================
mgApiRouter.get('/referral/validate/:sponsorCode', (req, res) => {
  try {
    const result = referralService.validateSponsor(req.params.sponsorCode);
    if (!result.valid) {
      return res.status(404).json({ success: false, valid: false, error: result.error });
    }
    res.json({
      success: true,
      valid: true,
      sponsorCode: result.sponsor.member_id,
      sponsorName: result.sponsor.name,
      isActive: result.sponsor.isActive
    });
  } catch (err) {
    res.status(500).json({ success: false, valid: false, error: err.message });
  }
});

mgApiRouter.get('/referral/summary/:memberId', (req, res) => {
  try {
    const summary = referralService.getReferralSummary(req.params.memberId);
    if (!summary) return res.status(404).json({ success: false, error: 'Member not found' });
    res.json({ success: true, referral: summary });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 4. MEMBERSHIP ACTIVATION (QR PAYMENT CONFIG + DIRECT SCREENSHOT UPLOAD)
// ===========================================================================
mgApiRouter.get('/membership/payment-config', (req, res) => {
  try {
    const config = membershipService.getPaymentConfig(true);
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/membership/submit-payment', (req, res) => {
  try {
    const memberId = req.body.memberId || req.body.member_id;
    const {
      paymentUtr,
      paymentScreenshotUrl,
      paymentScreenshotData,
      paymentScreenshotFilename,
      paymentMethod
    } = req.body;
    if (!memberId) {
      return res.status(400).json({ success: false, error: 'Member ID is required.' });
    }
    const result = membershipService.submitPaymentProof(memberId, {
      paymentUtr,
      paymentScreenshotUrl,
      paymentScreenshotData,
      paymentScreenshotFilename,
      paymentMethod
    });
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 5. MG LEVEL TRACKING & SENIORITY
// ===========================================================================
mgApiRouter.get('/seniority/levels', (req, res) => {
  try {
    const levels = mgSeniorityQueueService.getAllLevels();
    res.json({ success: true, levels });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/seniority/level/:levelNumber', (req, res) => {
  try {
    const level = mgSeniorityQueueService.getLevel(req.params.levelNumber);
    if (!level) return res.status(404).json({ success: false, error: 'Level not found' });
    res.json({ success: true, level });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/seniority/member/:memberId', (req, res) => {
  try {
    const overview = mgSeniorityQueueService.getMemberIncentiveOverview(req.params.memberId);
    if (!overview) return res.status(404).json({ success: false, error: 'Member not found' });
    const referral = referralService.getReferralSummary(req.params.memberId);
    res.json({ success: true, overview, referral });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/seniority/withdrawal/submit', (req, res) => {
  try {
    const { memberId, currentLevel, chosenOption, bankDetails } = req.body;
    const result = mgSeniorityQueueService.submitIncentiveWithdrawal(memberId, currentLevel, chosenOption, bankDetails);
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 6. SEPARATE 3-WALLET LEDGERS & REFERRAL INCOME WITHDRAWAL
// ===========================================================================
mgApiRouter.get('/wallets/:memberId', (req, res) => {
  try {
    const cleanId = req.params.memberId.trim().toUpperCase();
    const wallets = mgWalletService.getWallets(cleanId);
    const transactions = mgWalletService.getTransactions(cleanId);
    const incomeSummary = buildIncomeDisplaySummary(cleanId, wallets);
    res.json({ success: true, wallets, transactions, incomeSummary });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/wallets/withdraw-referral-income', (req, res) => {
  try {
    const { memberId, amount, bankDetails } = req.body;
    const cleanId = (memberId || '').trim().toUpperCase();
    const result = mgWalletService.submitReferralIncomeWithdrawal(cleanId, amount, bankDetails);
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 7. PROTECTED UNIFIED ADMIN MG MEMBERSHIP CONSOLE APIs
//    All endpoints strictly protected by Project A's Unified Admin Auth!
// ===========================================================================
mgApiRouter.get('/user/verify-for-adjustment/:memberId', requireUnifiedAdminAuth, (req, res) => {
  try {
    const cleanId = (req.params.memberId || '').trim().toUpperCase();
    const profile = membershipService.getUserProfile(cleanId);
    if (!profile) {
      return res.status(404).json({ success: false, exists: false, error: `Member ${cleanId} Not Found` });
    }
    const wallets = mgWalletService.getWallets(cleanId);
    res.json({
      success: true,
      exists: true,
      member: {
        id: profile.id,
        memberId: profile.member_id,
        name: profile.name,
        email: profile.email,
        phone: profile.phone,
        status: profile.membership_status,
        level: profile.mg_level,
        wallets: {
          shoppingCash: wallets?.shoppingCashBalance || 0,
          mgCoin: wallets?.mgCoinBalance || 0,
          withdrawalCash: wallets?.withdrawalCashBalance || 0
        }
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/dashboard-stats', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const totalMembers = Number(db.exec("SELECT COUNT(*) FROM mg_members WHERE member_id != 'MG00000'")[0]?.values[0]?.[0] || 0);
    const activeMembers = Number(db.exec("SELECT COUNT(*) FROM mg_members WHERE membership_status = 'ACTIVE' AND member_id != 'MG00000'")[0]?.values[0]?.[0] || 0);
    const pendingApps = Number(db.exec("SELECT COUNT(*) FROM mg_membership_applications WHERE status = 'PENDING'")[0]?.values[0]?.[0] || 0);
    const legacyPendingWithdrawals = Number(db.exec("SELECT COUNT(*) FROM mg_incentive_withdrawal_requests WHERE cash_paid_status = 'UNPAID'")[0]?.values[0]?.[0] || 0);
    const solvency = mgSeniorityQueueService.getSolvencyOverview();

    // Real wallet liability totals directly from mg_unified_wallets
    const walletRow = db.exec(`
      SELECT
        ROUND(COALESCE(SUM(shopping_cash_balance), 0), 2),
        ROUND(COALESCE(SUM(mg_coin_balance), 0), 2),
        ROUND(COALESCE(SUM(withdrawal_cash_balance), 0), 2)
      FROM mg_unified_wallets
    `)[0]?.values[0] || [0, 0, 0];

    // Real Multi-Plan & Consolidated statistics directly from Multi-Plan tables
    const plansList = mgMultiPlanService.listPlans({ includeInactive: true });
    const planPendingWithdrawals = Number(
      db.exec("SELECT COUNT(*) FROM mg_plan_upgrade_requests WHERE cash_paid_status = 'UNPAID'")[0]?.values[0]?.[0] || 0
    );

    const planBreakdown = plansList.map((p) => {
      const feesCollected = Number(
        db.exec(
          "SELECT ROUND(COALESCE(SUM(joining_amount), 0), 2) FROM mg_member_plan_enrollments WHERE plan_id = ? AND payment_status = 'APPROVED'",
          [p.plan_id]
        )[0]?.values[0]?.[0] || 0
      );
      const slotsOpened = Number(
        db.exec('SELECT COUNT(*) FROM mg_plan_slot_records WHERE plan_id = ?', [p.plan_id])[0]?.values[0]?.[0] || 0
      );
      const slotIncentiveApproved = Number(
        db.exec(
          "SELECT ROUND(COALESCE(SUM(incentive_amount), 0), 2) FROM mg_plan_slot_records WHERE plan_id = ? AND admin_review_status = 'APPROVED' AND payment_status != 'CASH_PAID'",
          [p.plan_id]
        )[0]?.values[0]?.[0] || 0
      );
      const slotIncentivePaid = Number(
        db.exec(
          "SELECT ROUND(COALESCE(SUM(incentive_amount), 0), 2) FROM mg_plan_slot_records WHERE plan_id = ? AND payment_status = 'CASH_PAID'",
          [p.plan_id]
        )[0]?.values[0]?.[0] || 0
      );
      const planRefCredited = Number(
        db.exec(
          "SELECT ROUND(COALESCE(SUM(commission_amount), 0), 2) FROM mg_plan_referral_attributions WHERE plan_id = ? AND commission_status IN ('CREDITED', 'PAID')",
          [p.plan_id]
        )[0]?.values[0]?.[0] || 0
      );
      const totalEnrollments = Number(
        db.exec('SELECT COUNT(*) FROM mg_member_plan_enrollments WHERE plan_id = ?', [p.plan_id])[0]?.values[0]?.[0] || 0
      );
      const graceCount = Number(
        db.exec("SELECT COUNT(*) FROM mg_member_plan_enrollments WHERE plan_id = ? AND enrollment_status = 'GRACE_PERIOD'", [p.plan_id])[0]?.values[0]?.[0] || 0
      );

      return {
        planId: p.plan_id,
        planCode: p.plan_code,
        planName: p.plan_name,
        status: p.status,
        joiningAmount: Number(p.joining_amount),
        totalEnrollments,
        activeMembers: Number(p.stats?.activeMembers || 0),
        graceMembers: graceCount,
        pendingApprovals: Number(p.stats?.pendingApprovals || 0),
        expiredMembers: Number(p.stats?.expiredMembers || 0),
        feesCollected,
        slotsOpened,
        slotIncentiveApproved,
        slotIncentivePaid,
        referralCommissionCredited: planRefCredited,
      };
    });

    const multiPlanTotals = planBreakdown.reduce(
      (acc, r) => {
        acc.totalEnrollments += r.totalEnrollments;
        acc.activeEnrollments += r.activeMembers;
        acc.graceEnrollments += r.graceMembers;
        acc.pendingPlanApprovals += r.pendingApprovals;
        acc.expiredEnrollments += r.expiredMembers;
        acc.totalPlanFeesCollected = Math.round((acc.totalPlanFeesCollected + r.feesCollected) * 100) / 100;
        acc.totalPlanSlotsOpened += r.slotsOpened;
        acc.totalPlanSlotIncentiveApproved = Math.round((acc.totalPlanSlotIncentiveApproved + r.slotIncentiveApproved) * 100) / 100;
        acc.totalPlanSlotIncentivePaid = Math.round((acc.totalPlanSlotIncentivePaid + r.slotIncentivePaid) * 100) / 100;
        acc.totalPlanReferralCredited = Math.round((acc.totalPlanReferralCredited + r.referralCommissionCredited) * 100) / 100;
        return acc;
      },
      {
        totalPlans: plansList.length,
        activePlans: plansList.filter((p) => p.status === 'ACTIVE').length,
        totalEnrollments: 0,
        activeEnrollments: 0,
        graceEnrollments: 0,
        pendingPlanApprovals: 0,
        expiredEnrollments: 0,
        totalPlanFeesCollected: 0,
        totalPlanSlotsOpened: 0,
        totalPlanSlotIncentiveApproved: 0,
        totalPlanSlotIncentivePaid: 0,
        totalPlanReferralCredited: 0,
      }
    );

    res.json({
      success: true,
      stats: {
        totalMembers,
        activeMembers,
        pendingApplications: pendingApps,
        pendingPlanApprovals: multiPlanTotals.pendingPlanApprovals,
        pendingWithdrawals: legacyPendingWithdrawals + planPendingWithdrawals,
        solvency,
        walletsSummary: {
          totalShoppingCash: Number(walletRow[0] || 0),
          totalMgCoins: Number(walletRow[1] || 0),
          totalWithdrawalCash: Number(walletRow[2] || 0),
        },
        multiPlan: {
          ...multiPlanTotals,
          planBreakdown,
        },
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/members', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const status = req.query.status;
    let sql = "SELECT * FROM mg_members WHERE member_id != 'MG00000'";
    const params = [];
    if (status && status !== 'ALL') {
      sql += ' AND membership_status = ?';
      params.push(status);
    }
    sql += ' ORDER BY created_at DESC';

    const r = db.exec(sql, params);
    if (!r[0]) return res.json({ success: true, members: [] });
    const cols = r[0].columns;
    const members = r[0].values.map(row => {
      const obj = {};
      cols.forEach((c, idx) => obj[c] = row[idx]);
      if (obj.bank_account_number) {
        obj.bank_account_number = maskAccountNumber(obj.bank_account_number);
      }
      return obj;
    });

    res.json({ success: true, members });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/members/:memberId/details', requireUnifiedAdminAuth, (req, res) => {
  try {
    const cleanId = (req.params.memberId || '').trim().toUpperCase();
    const canViewFullBank = Boolean(req.adminSession?.canViewFullBank);
    const origin = `${req.protocol}://${req.get('host')}`;
    const details = memberBankService.getAdminFullMemberDetails(cleanId, {
      canViewFullBank,
      origin
    });
    if (!details) {
      return res.status(404).json({ success: false, error: `Member ${cleanId} not found.` });
    }
    res.json({ success: true, details });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/applications', requireUnifiedAdminAuth, (req, res) => {
  try {
    const apps = membershipService.getAllApplications(req.query.status);
    res.json({ success: true, applications: apps });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/applications/:id/approve', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const result = membershipService.approveApplication(req.params.id, adminId, req.body.notes);
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/applications/:id/reject', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const result = membershipService.rejectApplication(req.params.id, adminId, req.body.reason);
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/withdrawals', requireUnifiedAdminAuth, (req, res) => {
  try {
    const rawRequests = mgSeniorityQueueService.getAllWithdrawalRequests();
    const requests = rawRequests.map((w) => ({
      ...w,
      bank_account_number_masked: maskAccountNumber(w.bank_account_number),
      bank_account_number: maskAccountNumber(w.bank_account_number)
    }));
    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/withdrawals/:requestCode/review', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const reqCode = (req.params.requestCode || '').trim();
    let reqRes = db.exec('SELECT * FROM mg_incentive_withdrawal_requests WHERE request_code = ?', [reqCode]);
    if (!reqRes[0] || !reqRes[0].values[0]) {
      reqRes = db.exec('SELECT * FROM mg_plan_upgrade_requests WHERE request_code = ?', [reqCode]);
    }
    if (!reqRes[0] || !reqRes[0].values[0]) {
      return res.status(404).json({ success: false, error: `Withdrawal request ${reqCode} not found.` });
    }
    const cols = reqRes[0].columns;
    const wReq = {};
    cols.forEach((c, idx) => (wReq[c] = reqRes[0].values[0][idx]));

    const canViewFullBank = Boolean(req.adminSession?.canViewFullBank);
    const maskedReqAcc = maskAccountNumber(wReq.bank_account_number);
    wReq.bank_account_number_masked = maskedReqAcc;
    if (!canViewFullBank) {
      wReq.bank_account_number = maskedReqAcc;
    }

    const origin = `${req.protocol}://${req.get('host')}`;
    const memberDetails = memberBankService.getAdminFullMemberDetails(wReq.member_id, {
      canViewFullBank,
      origin
    });

    res.json({
      success: true,
      request: wReq,
      memberBankDetails: memberDetails ? {
        memberName: memberDetails.profile.full_name,
        memberPhone: memberDetails.profile.mobile_number,
        bankAccounts: memberDetails.bankAccounts,
        primaryBankAccount: memberDetails.primaryBankAccount,
        canViewFullAccountNumber: canViewFullBank
      } : null
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/withdrawals/pay', requireUnifiedAdminAuth, (req, res) => {
  try {
    const { requestCode, utr, remarks } = req.body;
    if (!requestCode || !utr) {
      return res.status(400).json({ success: false, error: 'requestCode and utr are required.' });
    }
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const cleanCode = String(requestCode).trim();
    const isPlanReq = cleanCode.startsWith('PL-REQ-');
    const result = isPlanReq
      ? mgMultiPlanService.recordPlanUpgradePayout(cleanCode, utr, adminId, remarks)
      : mgSeniorityQueueService.recordCashPayment(cleanCode, utr, adminId, remarks);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/seniority-payout-ledger', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const planId = String(req.query.planId || 'ALL').trim();
    const level = req.query.level ? Number(req.query.level) : null;
    let sql = `
      SELECT l.*, p.plan_name, rec.name AS recipient_name, trig.name AS trigger_name
      FROM mg_seniority_payout_ledger l
      LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
      LEFT JOIN mg_members rec ON UPPER(rec.member_id) = UPPER(l.recipient_member_id)
      LEFT JOIN mg_members trig ON UPPER(trig.member_id) = UPPER(l.trigger_member_id)
      WHERE 1=1
    `;
    const params = [];
    if (planId && planId !== 'ALL') {
      sql += ' AND l.plan_id = ?';
      params.push(planId);
    }
    if (level && !isNaN(level)) {
      sql += ' AND l.level_number = ?';
      params.push(level);
    }
    sql += ' ORDER BY l.payout_id DESC LIMIT 200';
    const rs = db.exec(sql, params);
    const ledger = rs[0]
      ? rs[0].values.map((r) => {
          const o = {};
          rs[0].columns.forEach((c, i) => (o[c] = r[i]));
          return o;
        })
      : [];
    res.json({ success: true, ledger });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/level/:levelNumber', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const updated = mgSeniorityQueueService.updateLevel(req.params.levelNumber, req.body, adminId, req.body.reason);
    res.json({ success: true, level: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/level', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const created = mgSeniorityQueueService.addLevel(req.body, adminId);
    res.json({ success: true, level: created });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/queue/:levelNumber', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const lvl = Number(req.params.levelNumber);
    const qRes = db.exec(`
      SELECT q.*, u.name as member_name, u.phone as member_phone
      FROM mg_member_seniority_queue q
      LEFT JOIN mg_members u ON q.member_id = u.member_id
      WHERE q.level_number = ?
      ORDER BY q.seniority_number ASC
    `, [lvl]);
    const queue = [];
    if (qRes[0]) {
      const cols = qRes[0].columns;
      qRes[0].values.forEach(row => {
        const item = {};
        cols.forEach((c, idx) => item[c] = row[idx]);
        queue.push(item);
      });
    }

    const sRes = db.exec('SELECT * FROM mg_seniority_slot_ledger WHERE level_number = ? ORDER BY slot_id DESC', [lvl]);
    const slots = [];
    if (sRes[0]) {
      const sCols = sRes[0].columns;
      sRes[0].values.forEach(row => {
        const item = {};
        sCols.forEach((c, idx) => item[c] = row[idx]);
        slots.push(item);
      });
    }

    res.json({ success: true, levelNumber: lvl, queue, slots });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/solvency', requireUnifiedAdminAuth, (req, res) => {
  try {
    const solvency = mgSeniorityQueueService.getSolvencyOverview();
    res.json({ success: true, solvency });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/solvency/record', requireUnifiedAdminAuth, (req, res) => {
  try {
    const { orderId, grossSales, cogsRatio, opexRatio, budgetRatio } = req.body;
    const result = mgSeniorityQueueService.recordRetailSalesProfit(orderId, grossSales, cogsRatio, opexRatio, budgetRatio);
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/wallet/adjust', requireUnifiedAdminAuth, (req, res) => {
  try {
    const { memberId, walletType, type, amount, category, description } = req.body;
    if (mgCompanyAndExpiryService.isReservedCompanyAccount(memberId)) {
      return res.status(403).json({
        success: false,
        error: 'Permanent Company Root Account MG786369 is a reserved system account and cannot be modified via customer/member wallet adjustments.',
        code: 'COMPANY_ACCOUNT_PROTECTED',
      });
    }
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const result = mgWalletService.adjustWallet(memberId, walletType, type, amount, category, description, adminId);
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/audit-logs', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const resLogs = db.exec('SELECT * FROM mg_admin_configuration_audit ORDER BY audit_id DESC LIMIT 100');
    if (!resLogs[0]) return res.json({ success: true, logs: [] });
    const cols = resLogs[0].columns;
    const logs = resLogs[0].values.map(row => {
      const obj = {};
      cols.forEach((c, idx) => obj[c] = row[idx]);
      return obj;
    });
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});



mgApiRouter.get('/admin/payment-config', requireUnifiedAdminAuth, (req, res) => {
  try {
    const config = membershipService.getPaymentConfig(false);
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/payment-config', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const updated = membershipService.updatePaymentConfig(req.body, adminId);
    res.json({ success: true, config: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 7-SUBMENU ADMIN REFERRAL NETWORK & TRACKING
mgApiRouter.get('/admin/referrals/overview', requireUnifiedAdminAuth, (req, res) => {
  try {
    const stats = referralService.getReferralCountsSummary();
    res.json({ success: true, stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/referrals/members', requireUnifiedAdminAuth, (req, res) => {
  try {
    const members = referralService.getAllReferralMembers();
    res.json({ success: true, members });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/referrals/sponsors', requireUnifiedAdminAuth, (req, res) => {
  try {
    const sponsors = referralService.getSponsorDetailsList();
    res.json({ success: true, sponsors });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/referrals/income-ledger', requireUnifiedAdminAuth, (req, res) => {
  try {
    const limit = Number(req.query.limit) || 100;
    const ledger = referralService.getReferralIncomeLedger(limit);
    res.json({ success: true, ledger });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/referrals/level-report', requireUnifiedAdminAuth, (req, res) => {
  try {
    const report = referralService.getLevelwiseReferralReport();
    res.json({ success: true, report });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/referrals/pending-vs-approved', requireUnifiedAdminAuth, (req, res) => {
  try {
    const data = referralService.getPendingVsApprovedReferrals();
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/referrals/search/:query', requireUnifiedAdminAuth, (req, res) => {
  try {
    const result = referralService.searchMemberReferralTree(req.params.query);
    if (!result) return res.status(404).json({ success: false, error: 'Member not found in referral network' });
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 8. ADMIN CONFIGURABLE COMMISSION SETTINGS, AUDIT TRAIL & LEDGER
//    Section A: Product Purchase Commission – MG Coin
//    Section B: Level Upgrade Commission – Shopping Cash
// ===========================================================================
mgApiRouter.get('/admin/commissions/config', requireUnifiedAdminAuth, (req, res) => {
  try {
    const configs = mgCommissionService.getAllConfigs();
    res.json({ success: true, configs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/commissions/config/:configType', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const updated = mgCommissionService.updateConfig(
      req.params.configType,
      req.body,
      adminId,
      req.body.reason || 'Admin Commission Rate / Policy Update'
    );
    res.json({ success: true, config: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/commissions/audit', requireUnifiedAdminAuth, (req, res) => {
  try {
    const limit = Number(req.query.limit) || 50;
    const logs = mgCommissionService.getConfigAuditLogs(limit);
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});



mgApiRouter.get('/admin/commissions/ledger', requireUnifiedAdminAuth, (req, res) => {
  try {
    const type = req.query.type ? String(req.query.type) : null;
    const limit = Number(req.query.limit) || 100;
    const ledger = mgCommissionService.getCommissionLedger({ type, limit });
    res.json({ success: true, ledger });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 9. MG MULTI-PLAN MEMBERSHIP SYSTEM – USER & PUBLIC ROUTES
// ===========================================================================
mgApiRouter.get('/plans', (req, res) => {
  try {
    const plans = mgMultiPlanService.listPlans({ includeInactive: false });
    res.json({ success: true, plans });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/plans/:planId', (req, res) => {
  try {
    const plan = mgMultiPlanService.getPlan(req.params.planId);
    if (!plan) return res.status(404).json({ success: false, error: 'Membership plan not found' });
    res.json({ success: true, plan });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/member/:memberId/multi-plan-dashboard', (req, res) => {
  try {
    const dashboard = mgMultiPlanService.getMemberMultiPlanDashboard(req.params.memberId);
    if (!dashboard) return res.status(404).json({ success: false, error: 'Member not found' });
    res.json({ success: true, dashboard });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/plans/enroll', (req, res) => {
  try {
    const result = mgMultiPlanService.enrollInPlan(req.body || {});
    res.status(result.alreadyEnrolled ? 200 : 201).json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/plans/enrollments/:enrollmentId/submit-payment', (req, res) => {
  try {
    const result = mgMultiPlanService.submitEnrollmentPayment(req.params.enrollmentId, req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/plans/enrollments/:enrollmentId/renew', (req, res) => {
  try {
    const result = mgMultiPlanService.renewPlanEnrollment(req.params.enrollmentId, req.body || {}, 'MEMBER', false);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/plans/upgrade-withdrawal/submit', (req, res) => {
  try {
    const result = mgMultiPlanService.submitPlanUpgradeOrWithdrawal(req.body || {});
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 10. MG MULTI-PLAN MEMBERSHIP SYSTEM – ADMIN PLAN MANAGEMENT & REPORTS
// ===========================================================================
mgApiRouter.get('/admin/plans', requireUnifiedAdminAuth, (req, res) => {
  try {
    const plans = mgMultiPlanService.listPlans({ includeInactive: true });
    res.json({ success: true, plans });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/plans', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const plan = mgMultiPlanService.createPlan(req.body || {}, adminId);
    res.status(201).json({ success: true, plan });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/plans/:planId', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const reason = req.body?.reason || 'Admin Plan Update';
    const plan = mgMultiPlanService.updatePlan(req.params.planId, req.body || {}, adminId, reason);
    res.json({ success: true, plan });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/plans/:planId/levels', requireUnifiedAdminAuth, (req, res) => {
  try {
    const levels = mgMultiPlanService.getPlanLevels(req.params.planId);
    res.json({ success: true, levels });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/plans/:planId/levels/:levelNumber', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const reason = req.body?.reason || 'Admin Plan Level Rule Update';
    const level = mgMultiPlanService.upsertPlanLevel(
      req.params.planId,
      { ...(req.body || {}), level_number: Number(req.params.levelNumber) },
      adminId,
      reason
    );
    res.json({ success: true, level });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/plans/:planId/levels', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const reason = req.body?.reason || 'Admin Plan Level Created';
    const level = mgMultiPlanService.upsertPlanLevel(req.params.planId, req.body || {}, adminId, reason);
    res.status(201).json({ success: true, level });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/plans/:planId/report', requireUnifiedAdminAuth, (req, res) => {
  try {
    const report = mgMultiPlanService.getAdminPlanReport(req.params.planId);
    if (!report) return res.status(404).json({ success: false, error: 'Plan not found' });
    res.json({ success: true, report });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/plans/:planId/queue/:levelNumber', requireUnifiedAdminAuth, (req, res) => {
  try {
    const data = mgMultiPlanService.getAdminPlanQueue(req.params.planId, Number(req.params.levelNumber));
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/plan-enrollments', requireUnifiedAdminAuth, (req, res) => {
  try {
    const planId = req.query.planId ? String(req.query.planId) : null;
    const status = req.query.status ? String(req.query.status) : null;
    const enrollments = mgMultiPlanService.getAdminPlanEnrollments({ planId, status });
    res.json({ success: true, enrollments });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/plan-enrollments/:enrollmentId/approve', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const result = mgMultiPlanService.approveEnrollment(req.params.enrollmentId, adminId, req.body?.notes || '');
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/plan-enrollments/:enrollmentId/reject', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const result = mgMultiPlanService.rejectEnrollment(req.params.enrollmentId, adminId, req.body?.reason || 'Rejected');
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/plan-enrollments/:enrollmentId/renew-approve', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const result = mgMultiPlanService.renewPlanEnrollment(req.params.enrollmentId, req.body || {}, adminId, true);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/plan-enrollments/:enrollmentId/evaluate-expiry', requireUnifiedAdminAuth, (req, res) => {
  try {
    const enrollment = mgMultiPlanService.evaluateEnrollmentExpiry(
      req.params.enrollmentId,
      req.body?.nowOverride || null
    );
    if (!enrollment) return res.status(404).json({ success: false, error: 'Enrollment not found' });
    res.json({ success: true, enrollment });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/plan-upgrades', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const planId = req.query.planId ? String(req.query.planId) : null;
    let sql = `
      SELECT r.*, m.name AS member_name, p.plan_name
      FROM mg_plan_upgrade_requests r
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(r.member_id)
      LEFT JOIN mg_membership_plans p ON p.plan_id = r.plan_id
      WHERE 1=1
    `;
    const params = [];
    if (planId && planId !== 'ALL') {
      sql += ' AND r.plan_id = ?';
      params.push(planId);
    }
    sql += ' ORDER BY r.request_id DESC LIMIT 100';
    const rs = db.exec(sql, params);
    const requests = rs[0]
      ? rs[0].values.map((row) => {
          const obj = {};
          rs[0].columns.forEach((c, i) => (obj[c] = row[i]));
          return obj;
        })
      : [];
    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/plan-upgrades/pay', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const { requestCode, utr, remarks } = req.body || {};
    const cleanCode = String(requestCode || '').trim();
    const result = cleanCode.startsWith('PL-REQ-')
      ? mgMultiPlanService.recordPlanUpgradePayout(cleanCode, utr, adminId, remarks)
      : mgSeniorityQueueService.recordCashPayment(cleanCode, utr, adminId, remarks);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/plans-audit', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const limit = Number(req.query.limit) || 50;
    const rs = db.exec(
      "SELECT * FROM mg_admin_configuration_audit WHERE entity_type IN ('MEMBERSHIP_PLAN', 'PLAN_LEVEL_CONFIG') ORDER BY audit_id DESC LIMIT ?",
      [limit]
    );
    const logs = rs[0]
      ? rs[0].values.map((row) => {
          const obj = {};
          rs[0].columns.forEach((c, i) => (obj[c] = row[i]));
          return obj;
        })
      : [];
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 11. V4 CENTRALIZED AUTHORITATIVE MEMBER PROFILE (SINGLE SOURCE OF TRUTH)
// ===========================================================================
function computeProfileCompletion(p) {
  const checks = [
    { key: 'fullName', label: 'Full Name', done: Boolean(p.personalInfo.fullName && p.personalInfo.fullName.trim().length >= 2) },
    { key: 'mobile', label: 'Mobile Number', done: Boolean(p.personalInfo.mobile && /^\d{10}$/.test(p.personalInfo.mobile)) },
    { key: 'email', label: 'Email Address', done: Boolean(p.personalInfo.email && p.personalInfo.email.includes('@')) },
    { key: 'dob', label: 'Date of Birth', done: Boolean(p.personalInfo.dob && p.personalInfo.dob.trim()) },
    { key: 'address', label: 'Complete Address & Pincode', done: Boolean((p.addressDetails.doorNumber || p.addressDetails.street || p.addressDetails.addressLine1) && p.addressDetails.city && p.addressDetails.pincode) },
    { key: 'bank', label: 'Bank Account Details', done: Boolean(p.bankDetails.accountHolderName && p.bankDetails.bankName && p.bankDetails.ifscCode && p.bankDetails.hasAccountNumber) },
    { key: 'emailVerified', label: 'Email Verified', done: Boolean(p.accountSettings.emailVerified) }
  ];
  const completedCount = checks.filter((c) => c.done).length;
  const percent = Math.round((completedCount / checks.length) * 100);
  return { percent, completedCount, totalCount: checks.length, checks };
}

mgApiRouter.get('/profile/:identifier', (req, res) => {
  try {
    const db = getDb();
    const rawId = String(req.params.identifier || '').trim();
    if (!rawId) return res.status(400).json({ success: false, error: 'Member identifier is required.' });

    const upperId = rawId.toUpperCase();
    // Resolve authoritative user + mg_member records
    let mgMember = membershipService.getUserProfile(rawId);
    let shopRow = null;

    const uRes = db.exec(
      "SELECT * FROM users WHERE id = ? OR UPPER(COALESCE(member_id, '')) = ? OR UPPER(COALESCE(customer_code, '')) = ? LIMIT 1",
      [rawId, upperId, upperId]
    );
    if (uRes[0] && uRes[0].values[0]) {
      shopRow = {};
      uRes[0].columns.forEach((c, i) => { shopRow[c] = uRes[0].values[0][i]; });
      if (!mgMember && shopRow.id) {
        mgMember = membershipService.getMemberByShoppingUser(shopRow.id, shopRow.email, null);
      }
    } else if (mgMember?.shopping_user_id) {
      const u2 = db.exec('SELECT * FROM users WHERE id = ? LIMIT 1', [mgMember.shopping_user_id]);
      if (u2[0] && u2[0].values[0]) {
        shopRow = {};
        u2[0].columns.forEach((c, i) => { shopRow[c] = u2[0].values[0][i]; });
      }
    }

    if (!mgMember && !shopRow) {
      return res.status(404).json({ success: false, error: 'Member profile not found.' });
    }

    const canonicalMemberId = (mgMember?.member_id || shopRow?.member_id || shopRow?.customer_code || '').toUpperCase();
    const origin = `${req.protocol}://${req.get('host')}`;

    // Resolve bank details (masked for security!)
    let primaryBank = null;
    if (canonicalMemberId && /^MG\d{5}$/i.test(canonicalMemberId)) {
      try {
        const banks = memberBankService.getBankAccounts(canonicalMemberId);
        primaryBank = banks.find((b) => b.is_default) || banks[0] || null;
      } catch (_) {}
    }

    const rawAccNum = primaryBank?.account_number || mgMember?.bank_account_number || shopRow?.account_number || '';
    const maskedAccNum = rawAccNum ? maskAccountNumber(rawAccNum) : '';

    // Parse legacy Shopping addresses if structured columns empty
    let savedAddresses = [];
    try { savedAddresses = JSON.parse(shopRow?.addresses_json || '[]'); } catch (_) {}
    const firstAddr = savedAddresses[0] || {};

    const referralSummary = canonicalMemberId && /^MG\d{5}$/i.test(canonicalMemberId)
      ? referralService.getReferralSummary(canonicalMemberId)
      : null;

    const profilePayload = {
      userId: shopRow?.id || mgMember?.shopping_user_id || mgMember?.id,
      memberId: canonicalMemberId,
      personalInfo: {
        memberId: canonicalMemberId,
        fullName: mgMember?.name || shopRow?.name || '',
        mobile: mgMember?.phone || shopRow?.mobile || '',
        email: mgMember?.email || shopRow?.email || '',
        dob: mgMember?.dob || shopRow?.dob || ''
      },
      addressDetails: {
        doorNumber: mgMember?.door_number || shopRow?.door_number || '',
        street: mgMember?.street || shopRow?.street || mgMember?.address_line1 || firstAddr.addressLine1 || '',
        area: mgMember?.area || shopRow?.area || mgMember?.address_line2 || firstAddr.addressLine2 || '',
        city: mgMember?.city || shopRow?.city || firstAddr.city || '',
        district: mgMember?.district || shopRow?.district || firstAddr.district || '',
        state: mgMember?.state || shopRow?.state || firstAddr.state || '',
        pincode: mgMember?.pincode || shopRow?.pincode || firstAddr.pinCode || '',
        addressLine1: mgMember?.address_line1 || firstAddr.addressLine1 || '',
        addressLine2: mgMember?.address_line2 || firstAddr.addressLine2 || '',
        savedAddresses
      },
      bankDetails: {
        accountHolderName: primaryBank?.account_holder_name || mgMember?.bank_holder_name || shopRow?.account_holder_name || '',
        bankName: primaryBank?.bank_name || mgMember?.bank_name || shopRow?.bank_name || '',
        maskedAccountNumber: maskedAccNum,
        hasAccountNumber: Boolean(rawAccNum && String(rawAccNum).trim().length >= 4),
        ifscCode: primaryBank?.ifsc_code || mgMember?.bank_ifsc || shopRow?.ifsc_code || '',
        upiId: primaryBank?.upi_id || mgMember?.upi_id || shopRow?.upi_id || '',
        verificationStatus: primaryBank?.verification_status || 'PENDING'
      },
      referralDetails: {
        referralCode: canonicalMemberId,
        referralLink: canonicalMemberId ? `${origin}/register?ref=${canonicalMemberId}` : '',
        referralLinkPath: canonicalMemberId ? `/register?ref=${canonicalMemberId}` : '',
        sponsorId: mgMember?.sponsor_id || shopRow?.referred_by || null,
        sponsorName: mgMember?.sponsor_name || null,
        directReferralsCount: referralSummary?.directReferralsCount || 0,
        activeDirectCount: referralSummary?.activeDirectCount || 0,
        totalNetworkCount: referralSummary?.totalNetworkCount || 0,
        levelCounts: referralSummary?.levelCounts || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        referredMembers: referralSummary?.network?.[1] || [],
        network: referralSummary?.network || { 1: [], 2: [], 3: [], 4: [], 5: [] }
      },
      accountSettings: {
        emailVerified: Boolean(shopRow?.email_verified || mgMember?.email_verified),
        emailVerifiedAt: shopRow?.email_verified_at || mgMember?.email_verified_at || null,
        accountActivatedAt: shopRow?.account_activated_at || mgMember?.membership_activated_at || null,
        membershipStatus: mgMember?.membership_status || shopRow?.membership_status || 'REGISTERED',
        createdAt: shopRow?.created_at || mgMember?.created_at || null
      }
    };

    profilePayload.profileCompletion = computeProfileCompletion(profilePayload);
    res.json({ success: true, profile: profilePayload });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/profile/:identifier', (req, res) => {
  try {
    const db = getDb();
    const rawId = String(req.params.identifier || '').trim();
    if (!rawId) return res.status(400).json({ success: false, error: 'Member identifier is required.' });

    const upperId = rawId.toUpperCase();
    const body = req.body || {};

    // Locate both records
    let mgMember = membershipService.getUserProfile(rawId);
    const uRes = db.exec(
      "SELECT * FROM users WHERE id = ? OR UPPER(COALESCE(member_id, '')) = ? OR UPPER(COALESCE(customer_code, '')) = ? LIMIT 1",
      [rawId, upperId, upperId]
    );
    let shopUserId = uRes[0]?.values[0]?.[uRes[0].columns.indexOf('id')] || mgMember?.shopping_user_id || null;
    if (!mgMember && shopUserId) {
      mgMember = membershipService.getMemberByShoppingUser(shopUserId, null, null);
    }
    if (!mgMember && !shopUserId) {
      return res.status(404).json({ success: false, error: 'Member profile not found.' });
    }

    const nowIso = new Date().toISOString();
    const fullName = typeof body.fullName === 'string' && body.fullName.trim().length >= 2 ? body.fullName.trim() : (typeof body.name === 'string' && body.name.trim().length >= 2 ? body.name.trim() : null);
    const dob = body.dob !== undefined ? String(body.dob || '').trim() : null;

    const addr = body.addressDetails || body.address || {};
    const doorNumber = addr.doorNumber !== undefined ? String(addr.doorNumber || '').trim() : (body.doorNumber !== undefined ? String(body.doorNumber || '').trim() : null);
    const street = addr.street !== undefined ? String(addr.street || '').trim() : (body.street !== undefined ? String(body.street || '').trim() : null);
    const area = addr.area !== undefined ? String(addr.area || '').trim() : (body.area !== undefined ? String(body.area || '').trim() : null);
    const city = addr.city !== undefined ? String(addr.city || '').trim() : (body.city !== undefined ? String(body.city || '').trim() : null);
    const district = addr.district !== undefined ? String(addr.district || '').trim() : (body.district !== undefined ? String(body.district || '').trim() : null);
    const state = addr.state !== undefined ? String(addr.state || '').trim() : (body.state !== undefined ? String(body.state || '').trim() : null);
    const pincode = addr.pincode !== undefined ? String(addr.pincode || '').trim() : (body.pincode !== undefined ? String(body.pincode || '').trim() : null);

    const composedLine1 = [doorNumber, street].filter(Boolean).join(', ') || addr.addressLine1 || null;
    const composedLine2 = [area, district].filter(Boolean).join(', ') || addr.addressLine2 || null;

    const bank = body.bankDetails || {};
    const bankHolder = bank.accountHolderName !== undefined ? String(bank.accountHolderName || '').trim() : null;
    const bankName = bank.bankName !== undefined ? String(bank.bankName || '').trim() : null;
    const rawAccInput = bank.accountNumber !== undefined ? String(bank.accountNumber || '').trim() : '';
    const bankAccountNumber = rawAccInput && !/^X+\d*$/i.test(rawAccInput) ? rawAccInput : null; // Ignore masked echo
    const bankIfsc = bank.ifscCode !== undefined ? String(bank.ifscCode || '').trim().toUpperCase() : null;
    const bankUpi = bank.upiId !== undefined ? String(bank.upiId || '').trim() : null;

    // 1. Atomic update on mg_members
    if (mgMember?.member_id) {
      db.run(`
        UPDATE mg_members SET
          name = COALESCE(?, name),
          dob = COALESCE(?, dob),
          door_number = COALESCE(?, door_number),
          street = COALESCE(?, street),
          area = COALESCE(?, area),
          city = COALESCE(?, city),
          district = COALESCE(?, district),
          state = COALESCE(?, state),
          pincode = COALESCE(?, pincode),
          address_line1 = COALESCE(?, address_line1),
          address_line2 = COALESCE(?, address_line2),
          bank_holder_name = COALESCE(?, bank_holder_name),
          bank_name = COALESCE(?, bank_name),
          bank_account_number = COALESCE(?, bank_account_number),
          bank_ifsc = COALESCE(?, bank_ifsc),
          upi_id = COALESCE(?, upi_id),
          updated_at = ?
        WHERE UPPER(member_id) = ?
      `, [
        fullName, dob, doorNumber, street, area, city, district, state, pincode,
        composedLine1, composedLine2,
        bankHolder, bankName, bankAccountNumber, bankIfsc, bankUpi,
        nowIso, mgMember.member_id.toUpperCase()
      ]);

      // Keep primary mg_member_bank_accounts row synced if full bank info provided
      if (bankHolder && bankName && bankAccountNumber && bankIfsc) {
        try {
          const existingBanks = memberBankService.getBankAccounts(mgMember.member_id);
          if (existingBanks.length > 0) {
            db.run(`
              UPDATE mg_member_bank_accounts SET
                account_holder_name = ?, bank_name = ?, account_number = ?, ifsc_code = ?, upi_id = ?, updated_at = ?
              WHERE bank_id = ?
            `, [bankHolder, bankName, bankAccountNumber, bankIfsc, bankUpi || '', nowIso, existingBanks[0].bank_id]);
          } else {
            memberBankService.addBankAccount(mgMember.member_id, {
              accountHolderName: bankHolder,
              bankName,
              accountNumber: bankAccountNumber,
              ifscCode: bankIfsc,
              upiId: bankUpi || '',
              isDefault: true
            });
          }
        } catch (_) {}
      }
    }

    // 2. Atomic sync on Shopping users table (Single Source of Truth!)
    if (shopUserId) {
      let existingAddressesJson = null;
      if (composedLine1 || city || pincode) {
        try {
          const curRes = db.exec('SELECT addresses_json, name, mobile FROM users WHERE id = ?', [shopUserId]);
          const curList = JSON.parse(curRes[0]?.values[0]?.[0] || '[]');
          const curName = fullName || curRes[0]?.values[0]?.[1] || '';
          const curMob = curRes[0]?.values[0]?.[2] || '';
          const primaryAddr = {
            id: curList[0]?.id || 'addr-primary',
            label: curList[0]?.label || 'Home',
            fullName: curName,
            mobile: curMob,
            addressLine1: composedLine1 || curList[0]?.addressLine1 || '',
            addressLine2: composedLine2 || curList[0]?.addressLine2 || '',
            city: city || curList[0]?.city || '',
            district: district || curList[0]?.district || city || '',
            state: state || curList[0]?.state || '',
            pinCode: pincode || curList[0]?.pinCode || '',
            isDefault: true
          };
          if (curList.length > 0) curList[0] = primaryAddr;
          else curList.push(primaryAddr);
          existingAddressesJson = JSON.stringify(curList);
        } catch (_) {}
      }

      db.run(`
        UPDATE users SET
          name = COALESCE(?, name),
          dob = COALESCE(?, dob),
          door_number = COALESCE(?, door_number),
          street = COALESCE(?, street),
          area = COALESCE(?, area),
          city = COALESCE(?, city),
          district = COALESCE(?, district),
          state = COALESCE(?, state),
          pincode = COALESCE(?, pincode),
          addresses_json = COALESCE(?, addresses_json),
          account_holder_name = COALESCE(?, account_holder_name),
          bank_name = COALESCE(?, bank_name),
          account_number = COALESCE(?, account_number),
          ifsc_code = COALESCE(?, ifsc_code),
          upi_id = COALESCE(?, upi_id)
        WHERE id = ?
      `, [
        fullName, dob, doorNumber, street, area, city, district, state, pincode,
        existingAddressesJson,
        bankHolder, bankName, bankAccountNumber, bankIfsc, bankUpi,
        shopUserId
      ]);
    }

    persistDatabase();
    res.json({ success: true, message: 'Profile saved and synchronized across Shopping & MG Membership.' });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 12. V4 DEDICATED ACTIVE PLAN DASHBOARD (15 DATA POINTS, PLAN-ISOLATED)
// ===========================================================================
mgApiRouter.get('/plans/:planId/member-dashboard/:memberId', (req, res) => {
  try {
    const dashboard = mgMultiPlanService.getDedicatedMemberPlanDashboard(req.params.planId, req.params.memberId);
    if (!dashboard) {
      return res.status(404).json({ success: false, error: 'Plan or member not found.' });
    }
    res.json({ success: true, dashboard });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 13. V4 ADMIN 5-LEVEL REFERRAL MANAGEMENT & LEDGER (L5 DEFAULT 0 / DISABLED)
// ===========================================================================
mgApiRouter.get('/referrals/five-level-config', (req, res) => {
  try {
    const config = referralService.getFiveLevelConfig();
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/referrals/five-level-config', requireUnifiedAdminAuth, (req, res) => {
  try {
    const config = referralService.getFiveLevelConfig();
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/referrals/five-level-config', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const config = referralService.updateFiveLevelConfig(req.body || {}, adminId, req.body?.reason || 'Admin 5-Level Referral Config Update');
    res.json({ success: true, config, message: '5-Level referral configuration updated successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/referrals/five-level-ledger', requireUnifiedAdminAuth, (req, res) => {
  try {
    const limit = Number(req.query.limit) || 100;
    const ledger = referralService.getFiveLevelReferralLedger(limit);
    const config = referralService.getFiveLevelConfig();
    res.json({ success: true, config, ledger });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 14. V4 ADMIN TRANSACTIONAL EMAIL SETTINGS & DELIVERY LOGS
// ===========================================================================
mgApiRouter.get('/admin/email/settings', requireUnifiedAdminAuth, (req, res) => {
  try {
    const settings = mgEmailService.getEmailSettings();
    res.json({
      success: true,
      settings,
      availableCustomerEvents: CUSTOMER_EMAIL_EVENTS,
      availableAdminEvents: ADMIN_EMAIL_EVENTS
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/email/settings', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const settings = mgEmailService.updateEmailSettings(req.body || {}, adminId);
    res.json({ success: true, settings, message: 'Transactional email settings saved successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/email/test', requireUnifiedAdminAuth, async (req, res) => {
  try {
    const recipientEmail = String(req.body?.recipientEmail || '').trim();
    if (!recipientEmail || !recipientEmail.includes('@')) {
      return res.status(400).json({ success: false, error: 'Please provide a valid test recipient email address.' });
    }
    const result = await mgEmailService.sendEventEmail({
      eventType: 'ADMIN_MEMBERSHIP_EVENT',
      recipientRole: 'ADMIN',
      recipientEmail,
      memberId: 'MG00000',
      templateData: {
        name: 'Administrator',
        memberId: 'MG00000',
        eventSummary: 'SMTP & Transactional Email System Verification Test',
        details: 'This is a verified test notification sent from Magizh Admin Email Settings.'
      }
    });
    res.json({ success: true, result, message: result.status === 'SENT' ? 'Test email sent via configured SMTP!' : 'Test email logged safely (Staging/Demo mode when live SMTP is not configured).' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/email/logs', requireUnifiedAdminAuth, (req, res) => {
  try {
    const result = mgEmailService.getDeliveryLogs({
      status: String(req.query.status || ''),
      eventType: String(req.query.eventType || ''),
      recipientRole: String(req.query.recipientRole || ''),
      search: String(req.query.search || ''),
      limit: Number(req.query.limit) || 100
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/email/logs/:logId/retry', requireUnifiedAdminAuth, async (req, res) => {
  try {
    const result = await mgEmailService.retryDeliveryLog(req.params.logId);
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 15. V4.1 PLAN-WISE CUSTOMER REFERRAL & WALLET ENDPOINTS (STRICT ISOLATION)
// ===========================================================================
mgApiRouter.get('/referral/plan-summary/:memberId', (req, res) => {
  try {
    const db = getDb();
    const cleanMemberId = String(req.params.memberId || '').trim().toUpperCase();
    const planId = String(req.query.planId || 'ALL').trim();

    const baseSummary = referralService.getReferralSummary(cleanMemberId);
    if (!baseSummary) return res.status(404).json({ success: false, error: 'Member not found' });

    const allPlans = mgMultiPlanService.listPlans({ includeInactive: false });
    const rowsToArr = (r) => {
      if (!r || !r[0]) return [];
      const cols = r[0].columns;
      return r[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    };

    const planWiseQualification = mgMultiPlanService.getMemberPlanWiseReferralQualification(cleanMemberId);

    if (!planId || planId === 'ALL') {
      const allAttribs = rowsToArr(db.exec(`
        SELECT a.*, p.plan_name, p.plan_code, m.name AS source_member_name
        FROM mg_plan_referral_attributions a
        LEFT JOIN mg_membership_plans p ON p.plan_id = a.plan_id
        LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(a.new_member_id)
        WHERE UPPER(a.beneficiary_member_id) = ?
        ORDER BY a.attribution_id DESC
        LIMIT 100
      `, [cleanMemberId]));

      const allFiveLevelLedger = rowsToArr(db.exec(`
        SELECT l.*, COALESCE(p.plan_name, l.plan_id) AS plan_name, COALESCE(p.plan_code, '') AS plan_code, m.name AS source_member_name
        FROM mg_five_level_referral_ledger l
        LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
        LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(l.source_member_id)
        WHERE UPPER(l.beneficiary_member_id) = ?
        ORDER BY l.ledger_id DESC
        LIMIT 200
      `, [cleanMemberId]));

      return res.json({
        success: true,
        scope: 'ALL',
        plans: allPlans,
        referral: baseSummary,
        planWiseQualification,
        planAttributions: allAttribs,
        fiveLevelLedger: allFiveLevelLedger
      });
    }

    // Strict Plan-Scoped Referral Data (ONE common Referral Network filtered strictly by Plan activation!)
    const plan = mgMultiPlanService.getPlan(planId);
    if (!plan) return res.status(404).json({ success: false, error: 'Selected plan not found' });

    const planEnrolledReferrals = rowsToArr(db.exec(`
      SELECT e.enrollment_id, e.member_id, m.name, m.email, m.phone,
             e.enrollment_status, e.payment_status, e.activation_date, e.created_at,
             p.plan_name, p.plan_code
      FROM mg_member_plan_enrollments e
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(e.member_id)
      LEFT JOIN mg_membership_plans p ON p.plan_id = e.plan_id
      WHERE e.plan_id = ?
        AND (UPPER(COALESCE(m.sponsor_id, '')) = ? OR UPPER(COALESCE(e.sponsor_id, '')) = ?)
        AND UPPER(e.member_id) != ?
      ORDER BY e.created_at DESC
    `, [plan.plan_id, cleanMemberId, cleanMemberId, cleanMemberId]));

    const planAttributions = rowsToArr(db.exec(`
      SELECT a.*, p.plan_name, p.plan_code, m.name AS source_member_name
      FROM mg_plan_referral_attributions a
      LEFT JOIN mg_membership_plans p ON p.plan_id = a.plan_id
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(a.new_member_id)
      WHERE a.plan_id = ? AND UPPER(a.beneficiary_member_id) = ?
      ORDER BY a.attribution_id DESC
    `, [plan.plan_id, cleanMemberId]));

    const planFiveLevelLedger = rowsToArr(db.exec(`
      SELECT l.*, COALESCE(p.plan_name, l.plan_id) AS plan_name, COALESCE(p.plan_code, '') AS plan_code, m.name AS source_member_name
      FROM mg_five_level_referral_ledger l
      LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(l.source_member_id)
      WHERE l.plan_id = ? AND UPPER(l.beneficiary_member_id) = ?
      ORDER BY l.ledger_id DESC
    `, [plan.plan_id, cleanMemberId]));

    const planFiveLevelConfig = mgMultiPlanService.getPlanFiveLevelConfig(plan.plan_id);
    const activePlanDirectCount = planEnrolledReferrals.filter((r) => r.enrollment_status === 'ACTIVE' || r.enrollment_status === 'GRACE_PERIOD').length;
    const ledgerEarned = planFiveLevelLedger
      .filter((l) => l.commission_status === 'CREDITED' || l.commission_status === 'PAID')
      .reduce((s, l) => s + Number(l.commission_amount || 0), 0);
    const attrEarned = planAttributions
      .filter((a) => a.commission_status === 'CREDITED' || a.commission_status === 'PAID')
      .reduce((s, a) => s + Number(a.commission_amount || 0), 0);
    const planCommissionEarned = Math.max(ledgerEarned, attrEarned);
    const eligibleCalculationBase = plan.plan_id === 'PLAN_STARTER_1100' ? 1000 : Number(plan.joining_amount || 0);

    res.json({
      success: true,
      scope: 'PLAN',
      plan: { plan_id: plan.plan_id, plan_code: plan.plan_code, plan_name: plan.plan_name, joining_amount: plan.joining_amount, eligible_base_amount: eligibleCalculationBase },
      plans: allPlans,
      planReferralSummary: {
        planId: plan.plan_id,
        planName: plan.plan_name,
        joiningAmount: Number(plan.joining_amount || 0),
        eligibleBaseAmount: eligibleCalculationBase,
        totalPlanReferrals: planEnrolledReferrals.length,
        activePlanReferrals: activePlanDirectCount,
        planCommissionEarned: Math.round(planCommissionEarned * 100) / 100,
        referralPayoutEnabled: Boolean(planFiveLevelConfig?.payout_enabled),
        fiveLevelConfig: planFiveLevelConfig,
        referredMembers: planEnrolledReferrals,
        attributions: planAttributions,
        fiveLevelLedger: planFiveLevelLedger,
        eligibility: {
          required: 3,
          completed: activePlanDirectCount,
          status: activePlanDirectCount >= 3 ? 'QUALIFIED' : 'IN_PROGRESS'
        }
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/wallets-plan-aware/:memberId', (req, res) => {
  try {
    const db = getDb();
    const cleanMemberId = String(req.params.memberId || '').trim().toUpperCase();
    const planId = String(req.query.planId || 'ALL').trim();

    const wallets = mgWalletService.getWallets(cleanMemberId);
    const transactions = mgWalletService.getTransactions(cleanMemberId, 100, planId === 'ALL' ? null : planId);
    const dash = mgMultiPlanService.getMemberMultiPlanDashboard(cleanMemberId);

    const rowsToArr = (r) => {
      if (!r || !r[0]) return [];
      const cols = r[0].columns;
      return r[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    };

    // Withdrawal history scoped by plan when selected
    let planUpgradeWithdrawals = [];
    if (planId && planId !== 'ALL') {
      planUpgradeWithdrawals = rowsToArr(db.exec(`
        SELECT r.*, p.plan_name FROM mg_plan_upgrade_requests r
        LEFT JOIN mg_membership_plans p ON p.plan_id = r.plan_id
        WHERE UPPER(r.member_id) = ? AND r.plan_id = ?
        ORDER BY r.request_id DESC
      `, [cleanMemberId, planId]));
    } else {
      planUpgradeWithdrawals = rowsToArr(db.exec(`
        SELECT r.*, p.plan_name FROM mg_plan_upgrade_requests r
        LEFT JOIN mg_membership_plans p ON p.plan_id = r.plan_id
        WHERE UPPER(r.member_id) = ?
        ORDER BY r.request_id DESC
      `, [cleanMemberId]));
    }

    let legacyWithdrawals = [];
    if (planId === 'ALL' || planId === 'PLAN_STARTER_1100') {
      legacyWithdrawals = rowsToArr(db.exec(`
        SELECT w.*, COALESCE(p.plan_name, 'Starter') AS plan_name
        FROM mg_incentive_withdrawal_requests w
        LEFT JOIN mg_membership_plans p ON p.plan_id = w.plan_id
        WHERE UPPER(w.member_id) = ?
        ORDER BY w.request_id DESC
      `, [cleanMemberId]));
    }

    const withdrawalDashboard = mgMultiPlanService.buildMemberWithdrawalAndIncomeDashboard(cleanMemberId, planId);
    const incomeSummary = buildIncomeDisplaySummary(cleanMemberId, wallets);

    res.json({
      success: true,
      planId,
      wallets,
      transactions,
      incomeSummary,
      withdrawalDashboard,
      planWiseIncome: dash?.planWiseIncome || [],
      consolidatedSummary: dash?.consolidatedSummary || null,
      withdrawalHistory: [...planUpgradeWithdrawals, ...legacyWithdrawals],
      plans: (dash?.plans || []).map((c) => ({
        plan_id: c.plan.plan_id,
        plan_code: c.plan.plan_code,
        plan_name: c.plan.plan_name,
        joining_amount: c.plan.joining_amount,
        displayStatus: c.displayStatus,
        sequentialUnlock: c.sequentialUnlock
      }))
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 16. V4.1 UNIFIED 4-PLAN ADMIN ENDPOINTS (ZERO STARTER-ONLY HARDCODING!)
// ===========================================================================
mgApiRouter.get('/admin/unified-approvals', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const planId = String(req.query.planId || 'ALL').trim();
    const status = String(req.query.status || 'ALL').trim().toUpperCase();

    const rowsToArr = (r) => {
      if (!r || !r[0]) return [];
      const cols = r[0].columns;
      return r[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    };

    let sql = `
      SELECT e.*, m.name AS member_name, m.email AS member_email, m.phone AS member_phone,
             p.plan_name, p.plan_code, p.duration_type, p.duration_days, p.duration_months
      FROM mg_member_plan_enrollments e
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(e.member_id)
      LEFT JOIN mg_membership_plans p ON p.plan_id = e.plan_id
      WHERE 1=1
    `;
    const params = [];
    if (planId && planId !== 'ALL') {
      sql += ' AND e.plan_id = ?';
      params.push(planId);
    }
    if (status === 'PENDING') {
      sql += " AND (e.approval_status = 'PENDING' OR e.enrollment_status IN ('PENDING_PAYMENT', 'PAYMENT_SUBMITTED'))";
    } else if (status === 'APPROVED') {
      sql += " AND e.approval_status = 'APPROVED'";
    } else if (status === 'REJECTED') {
      sql += " AND e.approval_status = 'REJECTED'";
    }
    sql += ' ORDER BY e.created_at DESC LIMIT 250';

    const enrollments = rowsToArr(db.exec(sql, params));
    res.json({ success: true, planId, status, enrollments });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/unified-members', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const planId = String(req.query.planId || 'ALL').trim();
    const search = String(req.query.search || '').trim().toLowerCase();

    const rowsToArr = (r) => {
      if (!r || !r[0]) return [];
      const cols = r[0].columns;
      return r[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    };

    if (planId && planId !== 'ALL') {
      let sql = `
        SELECT m.id, m.member_id, m.name, m.email, m.phone, m.sponsor_id,
               e.enrollment_id, e.plan_id, p.plan_name, p.plan_code,
               e.enrollment_status AS plan_status, e.current_level, e.activation_date, e.expiry_date,
               COALESCE(w.shopping_cash_balance, 0) AS shopping_cash_balance,
               COALESCE(w.mg_coin_balance, 0) AS mg_coin_balance,
               COALESCE(w.withdrawal_cash_balance, 0) AS withdrawal_cash_balance,
               m.created_at
        FROM mg_member_plan_enrollments e
        JOIN mg_members m ON UPPER(m.member_id) = UPPER(e.member_id)
        LEFT JOIN mg_membership_plans p ON p.plan_id = e.plan_id
        LEFT JOIN mg_unified_wallets w ON UPPER(w.member_id) = UPPER(m.member_id)
        WHERE e.plan_id = ? AND UPPER(m.member_id) != 'MG00000'
      `;
      const params = [planId];
      if (search) {
        sql += ' AND (LOWER(m.member_id) LIKE ? OR LOWER(m.name) LIKE ? OR LOWER(m.email) LIKE ? OR m.phone LIKE ?)';
        const q = `%${search}%`;
        params.push(q, q, q, q);
      }
      sql += ' ORDER BY e.created_at DESC LIMIT 300';
      return res.json({ success: true, planId, members: rowsToArr(db.exec(sql, params)) });
    }

    let sql = `
      SELECT m.id, m.member_id, m.name, m.email, m.phone, m.sponsor_id,
             m.membership_status AS plan_status, m.mg_level AS current_level, m.created_at,
             COALESCE(w.shopping_cash_balance, 0) AS shopping_cash_balance,
             COALESCE(w.mg_coin_balance, 0) AS mg_coin_balance,
             COALESCE(w.withdrawal_cash_balance, 0) AS withdrawal_cash_balance,
             COALESCE((
               SELECT GROUP_CONCAT(p.plan_name || ' (' || e.enrollment_status || ')', ', ')
               FROM mg_member_plan_enrollments e
               LEFT JOIN mg_membership_plans p ON p.plan_id = e.plan_id
               WHERE UPPER(e.member_id) = UPPER(m.member_id)
             ), 'None') AS enrolled_plans_summary
      FROM mg_members m
      LEFT JOIN mg_unified_wallets w ON UPPER(w.member_id) = UPPER(m.member_id)
      WHERE UPPER(m.member_id) != 'MG00000'
    `;
    const params = [];
    if (search) {
      sql += ' AND (LOWER(m.member_id) LIKE ? OR LOWER(m.name) LIKE ? OR LOWER(m.email) LIKE ? OR m.phone LIKE ?)';
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }
    sql += ' ORDER BY m.id DESC LIMIT 300';
    res.json({ success: true, planId: 'ALL', members: rowsToArr(db.exec(sql, params)) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/unified-seniority', requireUnifiedAdminAuth, (req, res) => {
  try {
    const planId = String(req.query.planId || 'PLAN_STARTER_1100').trim();
    const levelNumber = Math.max(1, Number(req.query.level) || 1);
    const plan = mgMultiPlanService.getPlan(planId);
    if (!plan) return res.status(404).json({ success: false, error: 'Plan not found' });
    const data = mgMultiPlanService.getAdminPlanQueue(plan.plan_id, levelNumber);
    const levels = mgMultiPlanService.getPlanLevels(plan.plan_id);
    res.json({ success: true, plan: { plan_id: plan.plan_id, plan_name: plan.plan_name, plan_code: plan.plan_code }, levels, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/unified-withdrawals', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const planId = String(req.query.planId || 'ALL').trim();

    const rowsToArr = (r) => {
      if (!r || !r[0]) return [];
      const cols = r[0].columns;
      return r[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    };

    let mpSql = `
      SELECT r.*, m.name AS member_name, p.plan_name, p.plan_code, 'PLAN_UPGRADE' AS request_source
      FROM mg_plan_upgrade_requests r
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(r.member_id)
      LEFT JOIN mg_membership_plans p ON p.plan_id = r.plan_id
      WHERE 1=1
    `;
    const mpParams = [];
    if (planId && planId !== 'ALL') {
      mpSql += ' AND r.plan_id = ?';
      mpParams.push(planId);
    }
    mpSql += ' ORDER BY r.request_id DESC LIMIT 150';
    const mpReqs = rowsToArr(db.exec(mpSql, mpParams));

    let legacyReqs = [];
    if (planId === 'ALL' || planId === 'PLAN_STARTER_1100') {
      legacyReqs = rowsToArr(db.exec(`
        SELECT w.*, m.name AS member_name, COALESCE(p.plan_name, 'Starter') AS plan_name,
               COALESCE(p.plan_code, 'STARTER') AS plan_code, 'LEGACY_STARTER_OR_REFERRAL' AS request_source
        FROM mg_incentive_withdrawal_requests w
        LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(w.member_id)
        LEFT JOIN mg_membership_plans p ON p.plan_id = w.plan_id
        ORDER BY w.request_id DESC LIMIT 150
      `));
    }

    res.json({ success: true, planId, planRequests: mpReqs, legacyRequests: legacyReqs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/unified-referrals', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const planId = String(req.query.planId || 'ALL').trim();

    const rowsToArr = (r) => {
      if (!r || !r[0]) return [];
      const cols = r[0].columns;
      return r[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    };

    const filterClause = planId && planId !== 'ALL' ? 'WHERE l.plan_id = ?' : '';
    const params = planId && planId !== 'ALL' ? [planId] : [];

    const fiveLevelLedger = rowsToArr(db.exec(`
      SELECT l.*, src.name AS source_member_name, ben.name AS beneficiary_name, p.plan_name, p.plan_code
      FROM mg_five_level_referral_ledger l
      LEFT JOIN mg_members src ON UPPER(src.member_id) = UPPER(l.source_member_id)
      LEFT JOIN mg_members ben ON UPPER(ben.member_id) = UPPER(l.beneficiary_member_id)
      LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
      ${filterClause}
      ORDER BY l.ledger_id DESC
      LIMIT 200
    `, params));

    const attrFilter = planId && planId !== 'ALL' ? 'WHERE a.plan_id = ?' : '';
    const attributions = rowsToArr(db.exec(`
      SELECT a.*, src.name AS source_member_name, ben.name AS beneficiary_name, p.plan_name, p.plan_code
      FROM mg_plan_referral_attributions a
      LEFT JOIN mg_members src ON UPPER(src.member_id) = UPPER(a.new_member_id)
      LEFT JOIN mg_members ben ON UPPER(ben.member_id) = UPPER(a.beneficiary_member_id)
      LEFT JOIN mg_membership_plans p ON p.plan_id = a.plan_id
      ${attrFilter}
      ORDER BY a.attribution_id DESC
      LIMIT 200
    `, params));

    res.json({
      success: true,
      planId,
      fiveLevelConfig: planId && planId !== 'ALL'
        ? mgMultiPlanService.getPlanFiveLevelConfig(planId)
        : referralService.getFiveLevelConfig(),
      fiveLevelLedger,
      attributions
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/plans/:planId/incentive-config', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    const planId = String(req.params.planId || '').trim();
    const config = mgMultiPlanService.getPlanFiveLevelConfig(planId);
    if (!config) return res.status(404).json({ success: false, error: 'Plan not found' });

    const rowsToArr = (r) => {
      if (!r || !r[0]) return [];
      const cols = r[0].columns;
      return r[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        return obj;
      });
    };

    const transactions = rowsToArr(db.exec(`
      SELECT l.*, src.name AS source_member_name, ben.name AS beneficiary_name
      FROM mg_five_level_referral_ledger l
      LEFT JOIN mg_members src ON UPPER(src.member_id) = UPPER(l.source_member_id)
      LEFT JOIN mg_members ben ON UPPER(ben.member_id) = UPPER(l.beneficiary_member_id)
      WHERE l.plan_id = ?
      ORDER BY l.ledger_id DESC LIMIT 100
    `, [config.plan_id]));

    const auditLogs = rowsToArr(db.exec(`
      SELECT * FROM mg_admin_configuration_audit
      WHERE entity_type = 'PLAN_INCENTIVE_CONFIG' AND entity_id = ?
      ORDER BY audit_id DESC LIMIT 50
    `, [config.plan_id]));

    res.json({ success: true, config, transactions, auditLogs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/plans/:planId/incentive-config', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const config = mgMultiPlanService.updatePlanFiveLevelConfig(
      req.params.planId,
      req.body || {},
      adminId,
      req.body?.reason || 'Admin Plan-Wise 5-Level Incentive Config Update'
    );
    res.json({ success: true, config, message: `Updated 5-level incentive configuration for ${config.plan_name} only.` });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 16. V6.1 SUPER-ADMIN COMPLETE TEST DATA CLEANUP & FRESH START (0 MEMBERS)
// ===========================================================================
const __mgApiFilename = fileURLToPath(import.meta.url);
const __mgApiDirname = path.dirname(__mgApiFilename);
const SERVER_ROOT_DIR = path.resolve(__mgApiDirname, '..');
const SCREENSHOTS_UPLOAD_DIR = path.join(SERVER_ROOT_DIR, 'uploads', 'screenshots');

// Permanently protected Company Root Account & Accounting Ledger tables — NEVER cleared during test-data resets!
const PROTECTED_COMPANY_TABLES = new Set([
  'mg_company_accounts',
  'mg_company_auth',
  'mg_company_referral_ledger',
  'mg_company_upgrade_ledger',
  'mg_company_expired_shopping_cash_ledger',
  'mg_company_expired_mg_coin_ledger',
]);

const CLEAN_RESET_FULL_CLEAR_TABLES = [
  'mg_incentive_claims',
  'mg_central_withdrawal_ledger',
  'mg_central_withdrawal_requests',
  'mg_plan_slot_records',
  'mg_plan_seniority_queues',
  'mg_seniority_payout_ledger',
  'mg_seniority_slot_ledger',
  'mg_member_seniority_queue',
  'mg_plan_upgrade_requests',
  'mg_direct_upgrade_applications',
  'mg_referral_commission_notifications',
  'mg_incentive_withdrawal_requests',
  'mg_five_level_referral_ledger',
  'mg_four_tier_referral_ledger',
  'mg_plan_referral_attributions',
  'mg_upline_commission_ledger',
  'mg_plan_financial_idempotency',
  'mg_plan_expiry_records',
  'mg_member_plan_enrollments',
  'mg_membership_applications',
  'mg_checkout_wallet_debits',
  'mg_retail_sales_profit_ledger',
  'mg_unified_wallet_transactions',
  'mg_member_bank_audit_history',
  'mg_member_bank_accounts',
  'mg_email_verification_tokens',
  'mg_email_delivery_logs',
  'mg_admin_configuration_audit',
  'mg_commission_config_audit',
  'b5_sso_tickets',
  'orders',
  'coin_ledger',
  'coin_accounts',
  'coin_notifications',
  'manual_coin_requests',
  'partner_bills',
  'partner_local_transactions',
  'password_resets',
  'audit_logs',
  'admin_configuration_audit',
  'direct_referral_eligibility',
  'four_tier_referral_ledger',
  'incentive_withdrawal_requests',
  'member_seniority_queue',
  'membership_applications',
  'memberships',
  'retail_sales_profit_ledger',
  'seniority_slot_ledger',
  'unified_wallet_transactions',
  'withdrawal_requests',
  'reward_coin_wallets',
  'shopping_cash_wallets',
  'withdrawal_cash_wallets',
];

function safeCount(db, sql, params = []) {
  try {
    const r = db.exec(sql, params);
    return Number(r?.[0]?.values?.[0]?.[0] || 0);
  } catch {
    return 0;
  }
}

function listNonSystemTables(db) {
  const r = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  return (r?.[0]?.values || []).map((row) => String(row[0]));
}

function listProofScreenshotFiles() {
  try {
    if (!fs.existsSync(SCREENSHOTS_UPLOAD_DIR)) return [];
    return fs.readdirSync(SCREENSHOTS_UPLOAD_DIR).filter((name) => {
      if (!name || name === '.gitkeep' || name.startsWith('.')) return false;
      const full = path.join(SCREENSHOTS_UPLOAD_DIR, name);
      try {
        return fs.statSync(full).isFile();
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

function buildLiveDatabaseCounts(db) {
  const dbPath = getDbFilePath();
  let dbSizeBytes = 0;
  try {
    if (fs.existsSync(dbPath)) dbSizeBytes = fs.statSync(dbPath).size;
  } catch (_) {}

  let dbResetEpoch = 'v6-default';
  try {
    const r = db.exec("SELECT value_json FROM store_settings WHERE key = 'db_reset_epoch'");
    if (r?.[0]?.values?.[0]?.[0]) dbResetEpoch = String(r[0].values[0][0]);
  } catch (_) {}

  const proofFiles = listProofScreenshotFiles();

  const testDataCounts = {
    customers: safeCount(db, "SELECT COUNT(*) FROM users WHERE LOWER(COALESCE(role, '')) != 'admin' AND id != 'user-admin-1'"),
    mgMembers: safeCount(db, "SELECT COUNT(*) FROM mg_members WHERE UPPER(member_id) != 'MG00000'"),
    orders: safeCount(db, 'SELECT COUNT(*) FROM orders'),
    enrollments: safeCount(db, 'SELECT COUNT(*) FROM mg_member_plan_enrollments'),
    seniorityQueues: safeCount(db, 'SELECT COUNT(*) FROM mg_plan_seniority_queues'),
    slotRecords: safeCount(db, 'SELECT COUNT(*) FROM mg_plan_slot_records'),
    payoutLedger: safeCount(db, 'SELECT COUNT(*) FROM mg_seniority_payout_ledger'),
    fiveLevelLedger: safeCount(db, 'SELECT COUNT(*) FROM mg_five_level_referral_ledger'),
    walletTransactions: safeCount(db, 'SELECT COUNT(*) FROM mg_unified_wallet_transactions'),
    withdrawalRequests: safeCount(db, 'SELECT COUNT(*) FROM mg_incentive_withdrawal_requests') + safeCount(db, 'SELECT COUNT(*) FROM mg_plan_upgrade_requests'),
    paymentApplications: safeCount(db, 'SELECT COUNT(*) FROM mg_membership_applications'),
    emailLogs: safeCount(db, 'SELECT COUNT(*) FROM mg_email_delivery_logs'),
    coupons: safeCount(db, 'SELECT COUNT(*) FROM coupons'),
    auditLogs: safeCount(db, 'SELECT COUNT(*) FROM audit_logs'),
    partnerBills: safeCount(db, 'SELECT COUNT(*) FROM partner_bills'),
    proofScreenshots: proofFiles.length,
  };

  const preservedCounts = {
    adminUsers: safeCount(db, "SELECT COUNT(*) FROM users WHERE LOWER(COALESCE(role, '')) = 'admin' OR id = 'user-admin-1'"),
    permanentCompanyRoot: safeCount(db, "SELECT COUNT(*) FROM mg_company_accounts WHERE UPPER(company_member_id) = 'MG786369'"),
    companyReferralLedger: safeCount(db, 'SELECT COUNT(*) FROM mg_company_referral_ledger'),
    companyUpgradeLedger: safeCount(db, 'SELECT COUNT(*) FROM mg_company_upgrade_ledger'),
    companyExpiredScLedger: safeCount(db, 'SELECT COUNT(*) FROM mg_company_expired_shopping_cash_ledger'),
    companyExpiredMcLedger: safeCount(db, 'SELECT COUNT(*) FROM mg_company_expired_mg_coin_ledger'),
    systemRootSponsor: safeCount(db, "SELECT COUNT(*) FROM mg_members WHERE UPPER(member_id) = 'MG00000'"),
    plans: safeCount(db, 'SELECT COUNT(*) FROM mg_membership_plans'),
    levelConfigs: safeCount(db, 'SELECT COUNT(*) FROM mg_plan_level_configurations'),
    fiveLevelConfigs: safeCount(db, 'SELECT COUNT(*) FROM mg_plan_five_level_config'),
    bankConfig: safeCount(db, 'SELECT COUNT(*) FROM mg_admin_payment_config'),
    smtpConfig: safeCount(db, 'SELECT COUNT(*) FROM mg_email_settings'),
    products: safeCount(db, 'SELECT COUNT(*) FROM products'),
    categories: safeCount(db, 'SELECT COUNT(*) FROM categories'),
  };

  const totalTestRecords =
    testDataCounts.customers +
    testDataCounts.mgMembers +
    testDataCounts.orders +
    testDataCounts.enrollments +
    testDataCounts.seniorityQueues +
    testDataCounts.slotRecords +
    testDataCounts.payoutLedger +
    testDataCounts.fiveLevelLedger +
    testDataCounts.walletTransactions +
    testDataCounts.withdrawalRequests +
    testDataCounts.paymentApplications +
    testDataCounts.emailLogs +
    testDataCounts.auditLogs +
    testDataCounts.partnerBills;

  return {
    dbFile: path.basename(dbPath),
    dbRelativePath: 'server/data/magizh.sqlite',
    dbSizeBytes,
    dbResetEpoch,
    totalTestRecords,
    testDataCounts,
    preservedCounts,
  };
}

mgApiRouter.get('/admin/database/live-counts', requireUnifiedAdminAuth, (req, res) => {
  try {
    const db = getDb();
    res.json({
      success: true,
      version: '6.1.0',
      checkedAt: new Date().toISOString(),
      ...buildLiveDatabaseCounts(db),
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/database/clean-test-data-reset', requireUnifiedAdminAuth, (req, res) => {
  try {
    const confirmation = String(req.body?.confirmation || '').trim().toUpperCase();
    if (confirmation !== 'CLEAN ALL TEST DATA') {
      return res.status(400).json({
        success: false,
        error: 'Confirmation phrase mismatch. Please type exactly: CLEAN ALL TEST DATA',
      });
    }

    const clearTestCoupons = req.body?.clearTestCoupons !== false;
    const clearUploadedScreenshots = req.body?.clearUploadedScreenshots !== false;

    const db = getDb();
    const dbPath = getDbFilePath();
    const backupsDir = path.join(path.dirname(dbPath), 'backups');
    if (!fs.existsSync(backupsDir)) fs.mkdirSync(backupsDir, { recursive: true });

    // 1. Flush current in-memory DB to disk and capture verified timestamped pre-reset backup
    persistDatabase();
    const nowIso = new Date().toISOString();
    const stamp = nowIso.replace(/[:.]/g, '-').slice(0, 19);
    const backupFileName = `magizh.sqlite.pre_clean_reset_${stamp}.sqlite`;
    const backupPath = path.join(backupsDir, backupFileName);

    fs.copyFileSync(dbPath, backupPath);
    const backupBytes = fs.readFileSync(backupPath);
    const sqliteMagic = backupBytes.subarray(0, 16).toString('utf8');
    if (!sqliteMagic.startsWith('SQLite format 3')) {
      throw new Error('Pre-reset backup verification failed: invalid SQLite header.');
    }
    const backupSha256 = crypto.createHash('sha256').update(backupBytes).digest('hex').toUpperCase();

    // 2. Capture exact BEFORE row counts across all tables
    const allTables = listNonSystemTables(db);
    const tableSet = new Set(allTables);
    const beforeCounts = {};
    for (const t of allTables) {
      beforeCounts[t] = safeCount(db, `SELECT COUNT(*) FROM "${t}"`);
    }

    // 3. Execute atomic FK-safe clean reset preserving ALL configs, Admin & protected MG00000
    const resetEpoch = `clean-reset-${stamp}`;
    db.run('PRAGMA foreign_keys = OFF;');
    db.run('BEGIN TRANSACTION;');
    try {
      const tablesToClear = CLEAN_RESET_FULL_CLEAR_TABLES.filter((t) => !PROTECTED_COMPANY_TABLES.has(t));
      if (clearTestCoupons) tablesToClear.push('coupons');

      for (const t of tablesToClear) {
        if (PROTECTED_COMPANY_TABLES.has(t)) {
          throw new Error(`Reset safeguard blocked deletion of protected Company table: ${t}`);
        }
        if (tableSet.has(t)) {
          db.run(`DELETE FROM "${t}"`);
        }
      }

      // Remove ALL test members, retain protected System/Company Root Sponsors (MG786369 & MG00000)
      if (tableSet.has('mg_members')) {
        db.run("DELETE FROM mg_members WHERE UPPER(member_id) NOT IN ('MG00000', 'MG786369')");
      }
      if (tableSet.has('mg_unified_wallets')) {
        db.run("DELETE FROM mg_unified_wallets WHERE UPPER(member_id) NOT IN ('MG00000', 'MG786369')");
        db.run(
          "UPDATE mg_unified_wallets SET mg_coin_balance = 0, shopping_cash_balance = 0, withdrawal_cash_balance = 0, lifetime_earnings = 0, updated_at = ? WHERE UPPER(member_id) = 'MG00000'",
          [nowIso]
        );
      }

      // Remove ALL non-admin customer/partner/test users; retain ONLY Admin login accounts
      if (tableSet.has('users')) {
        db.run("DELETE FROM users WHERE LOWER(COALESCE(role, '')) != 'admin' AND id != 'user-admin-1'");
      }

      // Reset autoincrement counters on cleared tables so fresh testing starts cleanly from #1
      try {
        for (const t of tablesToClear) {
          db.run('DELETE FROM sqlite_sequence WHERE name = ?', [t]);
        }
      } catch (_) {}

      // Stamp new db_reset_epoch so every browser auto-clears stale localStorage caches
      if (tableSet.has('store_settings')) {
        db.run(
          "INSERT OR REPLACE INTO store_settings (key, value_json, updated_at) VALUES ('db_reset_epoch', ?, ?)",
          [resetEpoch, nowIso]
        );
      }

      db.run('COMMIT;');
    } catch (txErr) {
      try { db.run('ROLLBACK;'); } catch (_) {}
      throw txErr;
    } finally {
      db.run('PRAGMA foreign_keys = ON;');
    }

    // 4. Verify Permanent Company Root Account MG786369 (all 13 fields), all 4 Company Ledgers,
    //    and SQLite protection triggers survived intact, then verify integrity & persist atomically
    const compAfter = mgCompanyAndExpiryService.ensureCompanyAccount();
    const compCountAfter = safeCount(db, "SELECT COUNT(*) FROM mg_company_accounts WHERE UPPER(company_member_id) = 'MG786369'");
    const compIdentityIntact = Boolean(
      compAfter &&
      compCountAfter === 1 &&
      String(compAfter.company_member_id) === 'MG786369' &&
      String(compAfter.company_name) === 'MAGIZH SHOPPING' &&
      String(compAfter.mobile) === '9345151709' &&
      String(compAfter.email).toLowerCase() === 'magizhcafee@gmail.com' &&
      String(compAfter.referral_code) === 'MG786369' &&
      String(compAfter.referral_link_path) === '/register?ref=MG786369' &&
      String(compAfter.account_type) === 'COMPANY_RESERVED_SYSTEM' &&
      Number(compAfter.is_system_account) === 1 &&
      Number(compAfter.is_root_sponsor) === 1 &&
      Number(compAfter.is_permanent) === 1 &&
      Number(compAfter.is_withdrawable_via_member_flow) === 0 &&
      Number(compAfter.allow_customer_purchase) === 0 &&
      String(compAfter.status) === 'ACTIVE'
    );
    if (!compIdentityIntact) {
      throw new Error('Post-reset safeguard failed: Permanent Company Root Account MG786369 13-field identity verification failed.');
    }
    const triggerCountAfter = safeCount(db, "SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_protect_company_%'");
    if (triggerCountAfter < 12) {
      throw new Error(`Post-reset safeguard failed: expected >= 12 company protection triggers, found ${triggerCountAfter}.`);
    }
    for (const protectedTbl of PROTECTED_COMPANY_TABLES) {
      if (tableSet.has(protectedTbl)) {
        const afterCnt = safeCount(db, `SELECT COUNT(*) FROM "${protectedTbl}"`);
        if (afterCnt < (beforeCounts[protectedTbl] || 0)) {
          throw new Error(`Post-reset safeguard failed: protected table ${protectedTbl} lost rows (${beforeCounts[protectedTbl]} -> ${afterCnt}).`);
        }
      }
    }

    const integrityRes = db.exec('PRAGMA integrity_check;');
    const integrityCheck = String(integrityRes?.[0]?.values?.[0]?.[0] || 'unknown');
    const fkRes = db.exec('PRAGMA foreign_key_check;');
    const fkViolationsCount = fkRes?.[0]?.values?.length || 0;
    if (integrityCheck.toLowerCase() !== 'ok' || fkViolationsCount > 0) {
      throw new Error(`Post-reset SQLite check failed: integrity=${integrityCheck}, fkViolations=${fkViolationsCount}`);
    }

    persistDatabase();
    const postDbBytes = fs.readFileSync(dbPath);
    const postDbSha256 = crypto.createHash('sha256').update(postDbBytes).digest('hex').toUpperCase();

    // 5. Clear uploaded test payment proof screenshots (never touches QR codes in uploads/qr)
    let deletedScreenshotFilesCount = 0;
    if (clearUploadedScreenshots) {
      const proofFiles = listProofScreenshotFiles();
      for (const fname of proofFiles) {
        try {
          fs.unlinkSync(path.join(SCREENSHOTS_UPLOAD_DIR, fname));
          deletedScreenshotFilesCount += 1;
        } catch (_) {}
      }
    }

    // 6. Capture exact AFTER row counts & build audit table
    let totalBefore = 0;
    let totalDeleted = 0;
    let totalRetained = 0;
    const tableSummary = [];

    for (const t of allTables) {
      const before = beforeCounts[t] || 0;
      const retained = safeCount(db, `SELECT COUNT(*) FROM "${t}"`);
      const deleted = Math.max(0, before - retained);
      totalBefore += before;
      totalDeleted += deleted;
      totalRetained += retained;
      if (before > 0 || retained > 0) {
        tableSummary.push({ table: t, before, deleted, retained });
      }
    }

    res.json({
      success: true,
      executedAt: nowIso,
      resetEpoch,
      backup: {
        filename: backupFileName,
        sizeBytes: backupBytes.length,
        sha256: backupSha256,
        verifiedSqliteHeader: true,
      },
      postResetDatabase: {
        file: 'server/data/magizh.sqlite',
        sizeBytes: postDbBytes.length,
        sha256: postDbSha256,
        integrityCheck,
        fkViolationsCount,
      },
      deletedScreenshotFilesCount,
      totals: {
        totalTables: allTables.length,
        totalBefore,
        totalDeleted,
        totalRetained,
      },
      tableSummary,
      liveCounts: buildLiveDatabaseCounts(db),
      message: `Complete Test Data Cleanup finished cleanly! ${totalDeleted} test rows deleted, ${deletedScreenshotFilesCount} proof images removed, 0 test members remaining. Pre-reset backup saved as ${backupFileName}.`,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 17. V6.2 CENTRAL INCENTIVE DASHBOARD, INDIVIDUAL CLAIMS & UNIFIED WITHDRAWAL
// ===========================================================================
mgApiRouter.get('/incentives/dashboard/:memberId', (req, res) => {
  try {
    const cleanMemberId = String(req.params.memberId || '').trim().toUpperCase();
    if (!cleanMemberId) return res.status(400).json({ success: false, error: 'Member ID is required.' });
    const dashboard = mgCentralIncentiveService.getIncentiveDashboard(cleanMemberId);
    res.json({ success: true, dashboard });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/incentives/claim', (req, res) => {
  try {
    const { memberId, sourceRefId, claimCategory, planId } = req.body || {};
    if (!memberId) return res.status(400).json({ success: false, error: 'Member ID is required.' });
    const result = mgCentralIncentiveService.claimIncentives({
      memberId,
      sourceRefId: sourceRefId || null,
      claimCategory: claimCategory || null,
      planId: planId || null,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/incentives/central-withdraw', (req, res) => {
  try {
    const { memberId, choiceType, withdrawalAmount, planId, bankDetails } = req.body || {};
    if (!memberId || !choiceType) {
      return res.status(400).json({ success: false, error: 'Member ID and Withdrawal Choice (Option A / B / C) are required.' });
    }
    const result = mgCentralIncentiveService.submitCentralWithdrawalChoice({
      memberId,
      choiceType,
      withdrawalAmount,
      planId: planId || null,
      bankDetails: bankDetails || {},
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/central-withdrawals', requireUnifiedAdminAuth, (req, res) => {
  try {
    const status = String(req.query.status || 'ALL').trim().toUpperCase();
    const requests = mgCentralIncentiveService.listAdminCentralWithdrawals(status);
    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/central-withdrawals/:requestCode/action', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const { action, paymentUtr, remarks } = req.body || {};
    const result = mgCentralIncentiveService.processAdminCentralWithdrawalAction({
      requestCode: req.params.requestCode,
      action,
      paymentUtr,
      adminId,
      remarks,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 16. V6.4 PLAN-WISE LEVEL CLAIM / UPGRADE & 2-METHOD CENTRAL WITHDRAWAL APIs
// ===========================================================================
mgApiRouter.get('/plans/:planId/levels/:levelNumber/claim-summary/:memberId', (req, res) => {
  try {
    const summary = mgCentralIncentiveService.getPlanLevelClaimSummary(
      req.params.memberId,
      req.params.planId,
      Number(req.params.levelNumber)
    );
    res.json({ success: true, summary });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/plans/:planId/levels/:levelNumber/claim-decision', (req, res) => {
  try {
    const { memberId, decision, confirmed, idempotencyKey } = req.body || {};
    if (!memberId || !decision) {
      return res.status(400).json({ success: false, error: 'memberId and decision (UPGRADE_NEXT_LEVEL | CLAIM_TO_CENTRAL) are required.' });
    }
    const result = mgCentralIncentiveService.executePlanLevelClaimDecision({
      memberId,
      planId: req.params.planId,
      levelNumber: Number(req.params.levelNumber),
      decision,
      confirmed: Boolean(confirmed),
      idempotencyKey: idempotencyKey || null,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/incentives/withdrawal-config', (_req, res) => {
  try {
    const config = mgCentralIncentiveService.getWithdrawalConfig();
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/incentives/central-withdraw-method', (req, res) => {
  try {
    const { memberId, method, amount, bankDetails, idempotencyKey } = req.body || {};
    if (!memberId || !method) {
      return res.status(400).json({ success: false, error: 'memberId and withdrawal method (SHOPPING_CASH_CONVERSION | BANK_PLUS_SHOPPING_CASH) are required.' });
    }
    const result = mgCentralIncentiveService.submitCentralWithdrawalMethod({
      memberId,
      method,
      amount,
      bankDetails: bankDetails || {},
      idempotencyKey: idempotencyKey || null,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/withdrawal-config', requireUnifiedAdminAuth, (_req, res) => {
  try {
    const config = mgCentralIncentiveService.getWithdrawalConfig();
    const auditLogs = mgCentralIncentiveService.getWithdrawalConfigAudit(50);
    res.json({ success: true, config, auditLogs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.put('/admin/withdrawal-config', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const reason = req.body?.reason || 'Admin Central Withdrawal Methods Configuration Update';
    const config = mgCentralIncentiveService.updateWithdrawalConfig(req.body || {}, adminId, reason);
    const auditLogs = mgCentralIncentiveService.getWithdrawalConfigAudit(50);
    res.json({ success: true, config, auditLogs, message: 'Central withdrawal configuration saved successfully (applies only to new transactions).' });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 17. V6.5 LIVE WALLET CREDIT & NOTIFICATION EVENTS (AUTHENTICATED MEMBER ONLY)
// ===========================================================================
mgApiRouter.get('/notifications/live-events/:memberId', (req, res) => {
  try {
    const cleanId = String(req.params.memberId || '').trim().toUpperCase();
    const shoppingUserId = req.query.shoppingUserId ? String(req.query.shoppingUserId).trim() : null;
    const limit = Number(req.query.limit) || 15;
    const data = mgCentralIncentiveService.getLiveMemberCreditEvents(cleanId, { shoppingUserId, limit });
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(err.message.startsWith('Unauthorized') ? 403 : 400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/notifications/mark-seen', (req, res) => {
  try {
    const { memberId, eventKeys, shoppingUserId } = req.body || {};
    if (!memberId) return res.status(400).json({ success: false, error: 'memberId is required.' });
    const result = mgCentralIncentiveService.markMemberCreditEventsSeen(memberId, eventKeys || [], shoppingUserId || null);
    res.json(result);
  } catch (err) {
    res.status(err.message.startsWith('Unauthorized') ? 403 : 400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 18. V6.6 PLAN-WISE REFERRAL QUALIFICATION, WALLET BATCHES & COMPANY ACCOUNT (MG786369)
// ===========================================================================
mgApiRouter.get('/referral/plan-qualification/:memberId', (req, res) => {
  try {
    const cleanId = String(req.params.memberId || '').trim().toUpperCase();
    const qualification = mgMultiPlanService.getMemberPlanWiseReferralQualification(cleanId);
    if (!qualification) return res.status(404).json({ success: false, error: 'Member not found.' });
    res.json({ success: true, qualification });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/wallets/:memberId/batches', (req, res) => {
  try {
    const cleanId = String(req.params.memberId || '').trim().toUpperCase();
    const batches = mgCompanyAndExpiryService.getMemberCreditBatches(cleanId);
    res.json({ success: true, memberId: cleanId, batches });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/company-account/report', requireUnifiedAdminAuth, (req, res) => {
  try {
    const report = mgCompanyAndExpiryService.getCompanyAccountReport({
      planId: String(req.query.planId || 'ALL'),
      memberId: String(req.query.memberId || ''),
      startDate: String(req.query.startDate || ''),
      endDate: String(req.query.endDate || ''),
      limit: Number(req.query.limit) || 200,
    });
    const plans = mgMultiPlanService.listPlans({ includeInactive: true });
    res.json({ success: true, report, plans });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/company-account/process-expiry', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const { memberId = null, nowOverride = null } = req.body || {};
    const result = mgCompanyAndExpiryService.processExpiredBatches({
      memberId: memberId ? String(memberId).trim().toUpperCase() : null,
      nowOverride: nowOverride || null,
      processedBy: `Admin:${adminId}`,
    });
    res.json({
      success: true,
      result,
      message: result.expiredBatchesCount > 0
        ? `Processed ${result.expiredBatchesCount} expired membership batch(es): ₹${result.expiredShoppingCashTotal} Shopping Cash & ${result.expiredMgCoinsTotal} MG Coins transferred to Company Account MG786369.`
        : 'No newly expired membership wallet credits found.',
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 19. CORRECTION 7: ADMIN CENTRAL WITHDRAWAL USAGE & RECONCILIATION REPORT
// Distinguishes: Bank Withdrawals, Shopping Purchases, Partner Bill Payments,
// Pending/Reserved Amounts, and Released/Failed Transactions.
// ===========================================================================
mgApiRouter.get('/admin/central-withdrawal/usage-history', requireUnifiedAdminAuth, (req, res) => {
  try {
    const memberId = String(req.query.memberId || '').trim().toUpperCase();
    const category = String(req.query.category || 'ALL').trim().toUpperCase();
    const limit = Number(req.query.limit) || 200;
    const report = mgCentralIncentiveService.getAdminCentralWithdrawalUsageHistory({
      memberId,
      category,
      limit,
    });
    res.json({ success: true, report });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 20. DEDICATED COMPANY ROOT (MG786369) PASSWORD AUTH & READ-ONLY DASHBOARD
// Strictly separate 'company' role; no default password; Admin set/reset only.
// ===========================================================================
function requireCompanyAuth(req, res, next) {
  const token = req.headers.authorization || req.headers['x-company-token'];
  const session = verifyCompanyToken(token);
  if (!session || session.role !== 'company' || session.companyMemberId !== 'MG786369') {
    return res.status(401).json({
      success: false,
      error: 'Company Account authentication required. Please sign in with Company ID MG786369.',
      code: 'COMPANY_AUTH_REQUIRED',
    });
  }
  req.companySession = session;
  next();
}

mgApiRouter.get('/admin/company-account/auth-status', requireUnifiedAdminAuth, (_req, res) => {
  try {
    const authStatus = mgCompanyAndExpiryService.getCompanyAuthStatus();
    res.json({ success: true, authStatus });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/company-account/set-password', requireUnifiedAdminAuth, (req, res) => {
  try {
    const { password, confirmPassword } = req.body || {};
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ success: false, error: 'Please enter a secure password (minimum 8 characters).' });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ success: false, error: 'Password and Confirm Password do not match.' });
    }
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const authStatus = mgCompanyAndExpiryService.setCompanyAccountPassword(password, adminId);
    res.json({
      success: true,
      authStatus,
      message: 'Company Account (MG786369) password has been securely updated.',
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/company-account/unlock', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const reason = req.body?.reason || 'Super Admin cleared failed-login lockout for MG786369';
    const authStatus = mgCompanyAndExpiryService.unlockCompanyAccount(adminId, reason);
    res.json({
      success: true,
      authStatus,
      message: 'Company Account (MG786369) login lockout has been cleared and audited.',
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/company/login', (req, res) => {
  try {
    const { companyId, password } = req.body || {};
    const result = mgCompanyAndExpiryService.authenticateCompanyLogin(companyId, password);
    if (!result.ok) {
      return res.status(result.status || 401).json({
        success: false,
        code: result.code,
        error: result.error,
      });
    }
    res.json({
      success: true,
      token: result.token,
      role: result.role,
      companyAccount: result.companyAccount,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/company/dashboard', requireCompanyAuth, (req, res) => {
  try {
    const report = mgCompanyAndExpiryService.getCompanyAccountReport({
      planId: String(req.query.planId || 'ALL'),
      memberId: String(req.query.memberId || ''),
      startDate: String(req.query.startDate || ''),
      endDate: String(req.query.endDate || ''),
      limit: Number(req.query.limit) || 200,
    });
    const plans = mgMultiPlanService.listPlans({ includeInactive: true });
    res.set('Cache-Control', 'no-store');
    res.json({
      success: true,
      role: 'company',
      restrictions: {
        allowCustomerShopping: false,
        allowMemberWalletOperations: false,
        allowWithdrawals: false,
        allowOrdinaryRegistration: false,
        allowIdentityModification: false,
      },
      report,
      plans,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/company/logout', requireCompanyAuth, (_req, res) => {
  res.json({ success: true, message: 'Company Account session signed out.' });
});

// ===========================================================================
// 22. PHASE 3: SHORT DYNAMIC TAMIL MISSED-COMMISSION NOTIFICATIONS
// ===========================================================================
mgApiRouter.get('/notifications/commission/:memberId', (req, res) => {
  try {
    const unreadOnly = String(req.query.unreadOnly || '').toLowerCase() === 'true';
    const limit = Number(req.query.limit) || 50;
    const data = mgMultiPlanService.getMemberCommissionNotifications(req.params.memberId, { unreadOnly, limit });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/notifications/commission/mark-read', (req, res) => {
  try {
    const { memberId, notificationIds } = req.body || {};
    if (!memberId) return res.status(400).json({ success: false, error: 'memberId is required' });
    const result = mgMultiPlanService.markCommissionNotificationsRead(memberId, notificationIds);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ===========================================================================
// 23. PHASE 4: DIRECT UPGRADE WITH PHONEPE PAYMENT ("Upgrade Now – Pay Directly")
//     Strictly separate from Seniority/Slot Upgrades!
// ===========================================================================
mgApiRouter.get('/direct-upgrade/options/:memberId/:planId', (req, res) => {
  try {
    const options = mgMultiPlanService.getDirectUpgradeOptions(req.params.memberId, req.params.planId);
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, options });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/direct-upgrade/apply', (req, res) => {
  try {
    const { memberId, planId, targetLevel, paymentUtr, paymentScreenshotUrl, paymentMethod, memberRemarks } = req.body || {};
    const result = mgMultiPlanService.submitDirectUpgradeApplication({
      memberId,
      planId,
      targetLevel,
      paymentUtr,
      paymentScreenshotUrl,
      paymentMethod,
      memberRemarks,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/direct-upgrade/member/:memberId', (req, res) => {
  try {
    const planId = req.query.planId ? String(req.query.planId) : null;
    const applications = mgMultiPlanService.listMemberDirectUpgradeApplications(req.params.memberId, planId);
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, applications });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.get('/admin/direct-upgrade/applications', requireUnifiedAdminAuth, (req, res) => {
  try {
    const status = String(req.query.status || 'ALL');
    const planId = String(req.query.planId || 'ALL');
    const limit = Number(req.query.limit) || 200;
    const applications = mgMultiPlanService.listAdminDirectUpgradeApplications({ status, planId, limit });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, applications });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/direct-upgrade/:id/approve', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const remarks = req.body?.remarks || req.body?.adminRemarks || '';
    const result = mgMultiPlanService.approveDirectUpgradeApplication(req.params.id, adminId, remarks);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

mgApiRouter.post('/admin/direct-upgrade/:id/reject', requireUnifiedAdminAuth, (req, res) => {
  try {
    const adminId = req.adminSession?.name || req.headers['x-admin-id'] || 'Admin';
    const remarks = req.body?.remarks || req.body?.reason || req.body?.adminRemarks || '';
    const result = mgMultiPlanService.rejectDirectUpgradeApplication(req.params.id, adminId, remarks);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});
