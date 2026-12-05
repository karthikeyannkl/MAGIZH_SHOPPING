import express from 'express';
import { getDb, persistDatabase } from '../db.js';
import { requireUnifiedAdminAuth, maskAccountNumber } from './mgAuth.js';
import { membershipService } from './services/membershipService.js';
import { referralService } from './services/referralService.js';
import { mgSeniorityQueueService } from './services/mgSeniorityQueueService.js';
import { mgWalletService } from './services/mgWalletService.js';
import { memberBankService } from './services/memberBankService.js';
import { mgCommissionService } from './services/mgCommissionService.js';
import { mgMultiPlanService } from './services/mgMultiPlanService.js';
import { mgEmailService, CUSTOMER_EMAIL_EVENTS, ADMIN_EMAIL_EVENTS } from './services/mgEmailService.js';

export const mgApiRouter = express.Router();

// Read-only Total Income Display helper (NEVER modifies or merges real wallet ledgers)
export function buildIncomeDisplaySummary(memberId, walletsObj = null) {
  const cleanId = (memberId || '').trim().toUpperCase();
  const wallets = walletsObj || mgWalletService.getWallets(cleanId);
  const referralIncome = Number(wallets?.withdrawalCashBalance || 0);

  let levelIncentiveIncome = 0;
  let currentLevelEligibility = null;
  let currentLevel = 1;
  try {
    const overview = mgSeniorityQueueService.getMemberIncentiveOverview(cleanId);
    if (overview) {
      levelIncentiveIncome = Number(overview.balances?.approvedIncentive || 0);
      currentLevelEligibility = overview.currentLevelEligibility || null;
      currentLevel = overview.currentLevelEligibility?.levelNumber || 1;
    }
    // Include approved unpaid slot incentives across all multi-plan enrollments (never double-counting backfilled Starter)
    const db = getDb();
    if (db) {
      const mpSum = db.exec(
        "SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_plan_slot_records WHERE UPPER(member_id) = ? AND admin_review_status = 'APPROVED' AND payment_status != 'CASH_PAID'",
        [cleanId]
      )[0]?.values[0]?.[0] || 0;
      levelIncentiveIncome = Math.max(levelIncentiveIncome, Number(mpSum || 0));
    }
  } catch (_) {}

  const totalIncomeDisplay = Math.round((levelIncentiveIncome + referralIncome) * 100) / 100;

  return {
    isDisplayOnly: true,
    levelIncentiveIncome,
    referralIncome,
    totalIncomeDisplay,
    referralMinWithdrawal: 500,
    referralWithdrawalEligible: referralIncome >= 500,
    levelWithdrawalEligible: Boolean(currentLevelEligibility?.isEligible),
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
    const phone = req.query.phone ? String(req.query.phone) : null;

    const member = membershipService.getMemberByShoppingUser(shoppingUserId, email, phone);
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

    return res.json({
      success: true,
      hasMembershipProfile: true,
      member,
      wallets,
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
    const shoppingUserId = (req.params.shoppingUserId || '').trim();
    const subtotal = Number(req.query.subtotal) || 0;
    const delivery = Number(req.query.delivery) || 0;
    const preview = mgCommissionService.getCheckoutWalletPreview(shoppingUserId, subtotal, delivery);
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
    const reqRes = db.exec('SELECT * FROM mg_incentive_withdrawal_requests WHERE request_code = ?', [reqCode]);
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
    const result = mgSeniorityQueueService.recordCashPayment(requestCode, utr, adminId, remarks);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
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
    const result = mgMultiPlanService.recordPlanUpgradePayout(requestCode, utr, adminId, remarks);
    res.json(result);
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
        referralLink: canonicalMemberId ? `${origin}/join/${canonicalMemberId}` : '',
        referralLinkPath: canonicalMemberId ? `/join/${canonicalMemberId}` : '',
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
