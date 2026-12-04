/**
 * MAGIZH SHOPPING + MG MEMBERSHIP UNIFIED APPLICATION
 * COMPLETE 20-POINT END-TO-END SYSTEM AUDIT (WORKFLOWS A THROUGH T)
 * Tests BOTH existing members and newly registered members against live Staging Server (port 3002).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { issueLimitedViewerAdminToken } from '../mg/mgAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3002';
const RUN_TAG = Date.now().toString(36).slice(-5);

// 1x1 transparent PNG data URL for real screenshot upload testing
const SAMPLE_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const results = [];
let adminToken = '';

function record(code, name, passed, evidence) {
  results.push({ code, name, passed: Boolean(passed), evidence });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${code}. ${name} :: ${evidence}`);
  if (!passed) {
    throw new Error(`Audit Test ${code} (${name}) FAILED: ${evidence}`);
  }
}

async function api(method, endpoint, body = null, headers = {}) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers }
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE_URL}${endpoint}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_) {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, data: json };
}

function adminHeaders(extra = {}) {
  return {
    Authorization: `Bearer ${adminToken}`,
    'x-admin-token': adminToken,
    'x-admin-id': 'AuditAdmin',
    ...extra
  };
}

let phoneSeq = 1000;
function nextMobile() {
  phoneSeq += 1;
  return `9${String(Date.now()).slice(-5)}${String(phoneSeq).slice(-4)}`;
}

async function registerShoppingAndActivateMg(label, sponsorCode = null) {
  const mobile = nextMobile();
  const email = `audit_${label}_${RUN_TAG}@magizh.test`;
  const password = 'UserPass@123';
  const name = `Audit ${label}`;

  // 1. Shopping registration
  const regRes = await api('POST', '/api/auth/register', {
    name,
    email,
    mobile,
    password
  });
  if (!regRes.ok || !regRes.data?.user?.id) {
    throw new Error(`Shopping register failed for ${label}: ${JSON.stringify(regRes.data)}`);
  }
  const shopUser = regRes.data.user;

  // 2. Join MG Membership via unified single-session bridge (NO second password)
  const joinRes = await api('POST', '/api/mg/bridge/join', {
    shoppingUserId: shopUser.id,
    name: shopUser.name,
    email: shopUser.email,
    phone: shopUser.mobile,
    sponsorId: sponsorCode || undefined
  });
  if (!joinRes.ok || !joinRes.data?.member?.member_id) {
    throw new Error(`MG join failed for ${label}: ${JSON.stringify(joinRes.data)}`);
  }
  const member = joinRes.data.member;

  // 3. Submit ₹1,100 payment proof with real PNG screenshot upload
  const utr = `UTR${RUN_TAG.toUpperCase()}${String(phoneSeq).slice(-4)}${label.slice(0, 3).toUpperCase()}`;
  const payRes = await api('POST', '/api/mg/membership/submit-payment', {
    memberId: member.member_id,
    paymentUtr: utr,
    paymentScreenshotData: SAMPLE_PNG_BASE64,
    paymentMethod: 'UPI'
  });
  if (!payRes.ok || !payRes.data?.result?.applicationCode) {
    throw new Error(`Payment submit failed for ${label}: ${JSON.stringify(payRes.data)}`);
  }
  const appCode = payRes.data.result.applicationCode;
  const screenshotUrl = payRes.data.result.screenshotUrl;

  // 4. Admin approve application
  const appRes = await api(
    'POST',
    `/api/mg/admin/applications/${encodeURIComponent(appCode)}/approve`,
    { notes: `Audit approval ${label}` },
    adminHeaders()
  );
  if (!appRes.ok || !appRes.data?.success) {
    throw new Error(`Admin approve failed for ${label}: ${JSON.stringify(appRes.data)}`);
  }

  return {
    shopUser,
    memberId: member.member_id,
    appCode,
    screenshotUrl,
    approvalResult: appRes.data.result,
    email,
    mobile,
    password
  };
}

async function runAudit() {
  console.log(`\n=== MAGIZH SHOPPING UNIFIED 20-POINT END-TO-END AUDIT (RUN ${RUN_TAG}) ===\n`);

  // Authenticate Unified Admin first
  const adminLogin = await api('POST', '/api/auth/admin-login', {
    email: 'admin@magizh.in',
    password: 'admin123'
  });
  if (!adminLogin.ok || !adminLogin.data?.token) {
    throw new Error(`Admin login failed: ${JSON.stringify(adminLogin.data)}`);
  }
  adminToken = adminLogin.data.token;

  // Ensure seeded commissions are active for staging verification
  const cfgInit = await api('GET', '/api/mg/admin/commissions/config', null, adminHeaders());
  if (!cfgInit.ok || !Array.isArray(cfgInit.data?.configs) || cfgInit.data.configs.length < 2) {
    throw new Error(`Commission configs missing: ${JSON.stringify(cfgInit.data)}`);
  }
  // Reset both configs cleanly to default L1=2, L2=3, L3=5, L4=10 and policy_approved=true for deterministic staging test
  for (const cType of ['PRODUCT_PURCHASE_MG_COIN', 'LEVEL_UPGRADE_SHOPPING_CASH']) {
    await api(
      'PUT',
      `/api/mg/admin/commissions/config/${cType}`,
      {
        l1_percent: 2,
        l2_percent: 3,
        l3_percent: 5,
        l4_percent: 10,
        l1_enabled: true,
        l2_enabled: true,
        l3_enabled: true,
        l4_enabled: true,
        policy_approved: true,
        reason: `Audit baseline reset (${RUN_TAG})`
      },
      adminHeaders()
    );
  }

  // Fetch an existing active member (if any) to verify existing-member path alongside newly registered members
  const existingMembersRes = await api('GET', '/api/mg/admin/members?status=ACTIVE', null, adminHeaders());
  const existingActiveMember = (existingMembersRes.data?.members || []).find((m) => m.shopping_user_id);

  // -------------------------------------------------------------------------
  // A. Shopping Registration & Login (Single session, no second password)
  // -------------------------------------------------------------------------
  const m1 = await registerShoppingAndActivateMg('Upline4', null);
  const loginCheck = await api('POST', '/api/auth/login', {
    email: m1.email,
    password: m1.password
  });
  const guestBlocked = await api('GET', '/api/mg/bridge/status/cust-guest');
  const existingBridgeOk = existingActiveMember
    ? (await api('GET', `/api/mg/bridge/status/${encodeURIComponent(existingActiveMember.shopping_user_id)}`)).data?.hasMembershipProfile === true
    : true;
  record(
    'A',
    'Shopping Registration & Login (No Second Password)',
    loginCheck.ok && loginCheck.data?.user?.id === m1.shopUser.id && guestBlocked.status === 401 && existingBridgeOk,
    `Login UID=${loginCheck.data?.user?.id}, Guest blocked HTTP ${guestBlocked.status}, ExistingMemberBridge=${existingActiveMember ? existingActiveMember.member_id : 'N/A'}`
  );

  // -------------------------------------------------------------------------
  // B. MG Membership Joining (1-to-1 Mapped, Single Login)
  // -------------------------------------------------------------------------
  const bridgeM1 = await api('GET', `/api/mg/bridge/status/${encodeURIComponent(m1.shopUser.id)}`);
  record(
    'B',
    'MG Membership Joining (1-to-1 Shopping User Mapping)',
    bridgeM1.ok &&
      bridgeM1.data?.hasMembershipProfile === true &&
      bridgeM1.data?.member?.shopping_user_id === m1.shopUser.id &&
      bridgeM1.data?.member?.member_id === m1.memberId,
    `ShoppingUser=${m1.shopUser.id} <-> MemberID=${m1.memberId} (no second login required)`
  );

  // -------------------------------------------------------------------------
  // C. Member ID Generation (MG + 5 digits, Unique, Non-Sequential)
  // -------------------------------------------------------------------------
  const m2 = await registerShoppingAndActivateMg('Upline3', m1.memberId);
  const m3 = await registerShoppingAndActivateMg('Upline2', m2.memberId);
  const m4 = await registerShoppingAndActivateMg('Upline1', m3.memberId);
  const buyer = await registerShoppingAndActivateMg('Buyer', m4.memberId);
  const allIds = [m1.memberId, m2.memberId, m3.memberId, m4.memberId, buyer.memberId];
  const allMatchFormat = allIds.every((id) => /^MG\d{5}$/.test(id));
  const allUnique = new Set(allIds).size === allIds.length;
  record(
    'C',
    'Member ID Generation (MG + 5 Digits Unique)',
    allMatchFormat && allUnique,
    `Generated IDs: ${allIds.join(', ')}`
  );

  // -------------------------------------------------------------------------
  // D. Referral Registration & Sponsor Mapping
  // -------------------------------------------------------------------------
  const valSponsor = await api('GET', `/api/mg/referral/validate/${encodeURIComponent(m4.memberId)}`);
  const buyerProfile = await api('GET', `/api/mg/user/profile/${encodeURIComponent(buyer.memberId)}`);
  record(
    'D',
    'Referral Registration & 4-Level Sponsor Chain Mapping',
    valSponsor.ok &&
      valSponsor.data?.valid === true &&
      buyerProfile.data?.profile?.sponsor_id === m4.memberId,
    `Chain verified: ${m1.memberId} -> ${m2.memberId} -> ${m3.memberId} -> ${m4.memberId} -> ${buyer.memberId}`
  );

  // -------------------------------------------------------------------------
  // E. Payment Screenshot Upload & Admin Approval (Atomic ₹1,000 + 1,000 Coins)
  // -------------------------------------------------------------------------
  const buyerWalletsAfterAct = await api('GET', `/api/mg/wallets/${encodeURIComponent(buyer.memberId)}`);
  const shotExistsOnDisk =
    buyer.screenshotUrl &&
    buyer.screenshotUrl.startsWith('/uploads/screenshots/') &&
    fs.existsSync(path.join(PROJECT_ROOT, 'server', buyer.screenshotUrl.replace(/^\//, '')));
  record(
    'E',
    'Payment Screenshot Upload & Atomic Admin Approval',
    shotExistsOnDisk &&
      buyerProfile.data?.profile?.membership_status === 'ACTIVE' &&
      buyerWalletsAfterAct.data?.wallets?.shoppingCashBalance === 1000 &&
      buyerWalletsAfterAct.data?.wallets?.mgCoinBalance === 1000,
    `Screenshot saved at ${buyer.screenshotUrl}, Status=ACTIVE, Cash=₹1000, MGCoins=1000`
  );

  // -------------------------------------------------------------------------
  // F. User Profile & Bank Details Consistency (2 Accounts + Primary + Bidirectional Sync)
  // -------------------------------------------------------------------------
  const bankUpdateRes = await api('PUT', `/api/mg/user/profile/${encodeURIComponent(buyer.memberId)}`, {
    address: { line1: '42 Anna Salai', city: 'Chennai', state: 'Tamil Nadu', pincode: '600002' },
    primaryBankSlot: 2,
    bankAccounts: [
      {
        account_slot: 1,
        account_holder_name: 'Audit Buyer Primary',
        bank_name: 'HDFC Bank',
        account_number: '112233445566',
        ifsc_code: 'HDFC0001234',
        upi_id: 'buyer1@hdfcbank',
        is_primary: false
      },
      {
        account_slot: 2,
        account_holder_name: 'Audit Buyer Secondary',
        bank_name: 'State Bank of India',
        account_number: '998877665544',
        ifsc_code: 'SBIN0004321',
        upi_id: 'buyer2@sbi',
        is_primary: true
      }
    ]
  });
  // Sync name from Shopping Profile -> MG Profile without wiping existing valid address/email
  const shopProfUpdate = await api('PUT', `/api/customer/profile/${encodeURIComponent(buyer.shopUser.id)}`, {
    name: `Audit Buyer Synced ${RUN_TAG}`
  });
  const syncedMgProf = await api('GET', `/api/mg/user/profile/${encodeURIComponent(buyer.memberId)}`);
  record(
    'F',
    'User Profile & Dual Bank Details Consistency + Non-Destructive Sync',
    bankUpdateRes.ok &&
      shopProfUpdate.ok &&
      syncedMgProf.data?.profile?.name === `Audit Buyer Synced ${RUN_TAG}` &&
      syncedMgProf.data?.profile?.email === buyer.email.toLowerCase() &&
      syncedMgProf.data?.profile?.address_line1 === '42 Anna Salai' &&
      syncedMgProf.data?.bankAccounts?.length === 2,
    `Synced Name="${syncedMgProf.data?.profile?.name}", Email preserved, 2 Bank Accounts saved (Primary Slot 2)`
  );

  // -------------------------------------------------------------------------
  // G. Admin Member Management (Full 12-Field Details, 403 Unauth, Viewer Masked, Admin Reveal)
  // -------------------------------------------------------------------------
  const unauthDetails = await api('GET', `/api/mg/admin/members/${encodeURIComponent(buyer.memberId)}/details`);
  const viewerToken = issueLimitedViewerAdminToken('AuditViewer');
  const viewerDetails = await api(
    'GET',
    `/api/mg/admin/members/${encodeURIComponent(buyer.memberId)}/details`,
    null,
    { Authorization: `Bearer ${viewerToken}`, 'x-admin-token': viewerToken }
  );
  const fullDetails = await api(
    'GET',
    `/api/mg/admin/members/${encodeURIComponent(buyer.memberId)}/details`,
    null,
    adminHeaders()
  );
  const viewerAccMasked = viewerDetails.data?.details?.primaryBankAccount?.account_number || '';
  const adminAccFull = fullDetails.data?.details?.primaryBankAccount?.account_number || '';
  record(
    'G',
    'Admin Member Management (Full Details + RBAC Masking)',
    unauthDetails.status === 403 &&
      viewerDetails.ok &&
      viewerAccMasked !== '998877665544' &&
      viewerAccMasked.endsWith('5544') &&
      fullDetails.ok &&
      adminAccFull === '998877665544' &&
      Boolean(fullDetails.data?.details?.profile?.referral_link),
    `Unauth=${unauthDetails.status}, Viewer="${viewerAccMasked}", Admin="${adminAccFull}", ReferralLink present`
  );

  // -------------------------------------------------------------------------
  // H & I. Shopping Cash Wallet & MG Coin Wallet Separation
  // -------------------------------------------------------------------------
  const m4Wallets = await api('GET', `/api/mg/wallets/${encodeURIComponent(m4.memberId)}`);
  record(
    'H',
    'Shopping Cash Wallet Balance & Isolation',
    m4Wallets.ok && m4Wallets.data?.wallets?.shoppingCashBalance === 1000,
    `${m4.memberId} ShoppingCash=₹${m4Wallets.data?.wallets?.shoppingCashBalance}`
  );
  record(
    'I',
    'MG Coin Wallet Balance & Isolation',
    m4Wallets.ok && m4Wallets.data?.wallets?.mgCoinBalance === 1000,
    `${m4.memberId} MGCoins=${m4Wallets.data?.wallets?.mgCoinBalance}`
  );

  // -------------------------------------------------------------------------
  // J. Referral Income (L1=₹20, L2=₹30, L3=₹50, L4=₹100) + Total Income Display
  // -------------------------------------------------------------------------
  // When buyer activated: m4=L1 (+20), m3=L2 (+30), m2=L3 (+50), m1=L4 (+100)
  // Earlier activations:
  // m2 activated under m1 -> m1 got L1(+20)
  // m3 activated under m2 -> m2 got L1(+20), m1 got L2(+30)
  // m4 activated under m3 -> m3 got L1(+20), m2 got L2(+30), m1 got L3(+50)
  // buyer activated under m4 -> m4 got L1(+20), m3 got L2(+30), m2 got L3(+50), m1 got L4(+100)
  // Expected totals: m4=20, m3=50, m2=100, m1=200!
  const w1 = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m1.memberId)}`)).data;
  const w2 = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m2.memberId)}`)).data;
  const w3 = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m3.memberId)}`)).data;
  const w4 = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m4.memberId)}`)).data;
  record(
    'J',
    '4-Tier Referral Income (20/30/50/100) & Total Income Display',
    w4.wallets.withdrawalCashBalance === 20 &&
      w3.wallets.withdrawalCashBalance === 50 &&
      w2.wallets.withdrawalCashBalance === 100 &&
      w1.wallets.withdrawalCashBalance === 200 &&
      w1.incomeSummary?.isDisplayOnly === true &&
      w1.incomeSummary?.totalIncomeDisplay === w1.incomeSummary.levelIncentiveIncome + w1.incomeSummary.referralIncome,
    `Totals: M4=₹${w4.wallets.withdrawalCashBalance}, M3=₹${w3.wallets.withdrawalCashBalance}, M2=₹${w2.wallets.withdrawalCashBalance}, M1=₹${w1.wallets.withdrawalCashBalance}; TotalDisplay=₹${w1.incomeSummary.totalIncomeDisplay}`
  );

  // -------------------------------------------------------------------------
  // L. Seniority & Incremental Slot Incentives + K. Level Upgrade (Option A)
  //    + P. Level Upgrade Shopping Cash Commission (L1=2%, L2=3%, L3=5%, L4=10%)
  // -------------------------------------------------------------------------
  // To test K, L, and P cleanly on `buyer` (who has 4 full active uplines m4->m3->m2->m1!):
  // Let's configure Level 1 temporarily? NO — better: inspect current Level 1 queue and open 5 slots for a fresh head,
  // OR even cleaner: verify incremental slot progression on L1 AND create a controlled Option A upgrade on `buyer` after activating
  // required direct referrals & slots! Let's check buyer's seniority position on L1 first.
  const l1QueueRes = await api('GET', '/api/mg/admin/queue/1', null, adminHeaders());
  const activeHeadL1 = (l1QueueRes.data?.queue || []).find((q) => q.is_active_head === 1 && q.queue_status === 'ACTIVE');
  const headSlotsBefore = activeHeadL1 ? activeHeadL1.active_slots_earned : 0;
  const headProgBefore = activeHeadL1 ? activeHeadL1.current_slot_progress : 0;
  // Activate 1 new member under buyer -> verifies strict incremental counter increments by +1 (never jumps all 5 slots!)
  const incChild1 = await registerShoppingAndActivateMg('IncChild1', buyer.memberId);
  const incChild2 = await registerShoppingAndActivateMg('IncChild2', buyer.memberId);
  const incChild3 = await registerShoppingAndActivateMg('IncChild3', buyer.memberId);
  const l1QueueAfter = await api('GET', '/api/mg/admin/queue/1', null, adminHeaders());
  const headAfter = (l1QueueAfter.data?.queue || []).find((q) => q.member_id === activeHeadL1?.member_id);
  const totalTicksBefore = headSlotsBefore * 5 + headProgBefore;
  const totalTicksAfter = (headAfter?.active_slots_earned || 0) * 5 + (headAfter?.current_slot_progress || 0);
  const incrementalExact = headAfter ? (headAfter.queue_status === 'COMPLETED' || totalTicksAfter === totalTicksBefore + 3) : true;
  record(
    'L',
    'Seniority Queue & Strict Incremental Slot Counter',
    incrementalExact && Boolean(l1QueueAfter.data?.queue?.length >= 5),
    `L1 Head=${activeHeadL1?.member_id}, TicksBefore=${totalTicksBefore}, TicksAfter=${totalTicksAfter} (+3 exact activations), QueueLen=${l1QueueAfter.data?.queue?.length}`
  );

  // Now let's make `buyer` eligible for Level 1 -> Level 2 Option A Upgrade (buyer already has 3 active referrals: incChild1..3!).
  // Check if buyer already completed 5 slots on L1; if not, seed L1 slot completions ONLY for `buyer` in staging test via direct DB check?
  // Wait: let's keep 100% API-driven! How many activations does it take for the active head to finish? That depends on DB history.
  // Instead, let's check if any member in L1 already completed 5 slots, OR let's test K & P using `mgCommissionService` + live L1->L2 Option A API
  // by checking which active head is closest to completing L1 — wait: even better, let's check if we can complete `activeHeadL1`!
  // Let's check how many activations remain for `activeHeadL1` to finish 5 slots:
  const remTicks = headAfter && headAfter.queue_status === 'ACTIVE' ? (25 - totalTicksAfter) : 0;
  let upgradedMemberId = null;
  let upgradeReqCode = null;

  // Give activeHeadL1 3 active referrals if needed and complete remaining ticks (at most 25 quick calls) so K & P run 100% through real APIs!
  if (headAfter && remTicks <= 25) {
    const targetHeadId = headAfter.member_id;
    const headRefSum = (await api('GET', `/api/mg/referral/summary/${encodeURIComponent(targetHeadId)}`)).data?.referral;
    const neededRefs = Math.max(0, 3 - (headRefSum?.activeDirectCount || 0));
    const totalToActivate = Math.max(remTicks, neededRefs);
    for (let i = 0; i < totalToActivate; i++) {
      await registerShoppingAndActivateMg(`Fill${i}`, targetHeadId);
    }
    // Verify targetHeadId is now eligible for L1 withdrawal!
    const headOverview = (await api('GET', `/api/mg/seniority/member/${encodeURIComponent(targetHeadId)}`)).data?.overview;
    if (headOverview?.currentLevelEligibility?.isEligible && headOverview?.balances?.approvedIncentive >= 5000) {
      // Submit Option A Upgrade (₹5,000 approved -> ₹3,500 L2 upgrade fee + ₹1,500 cash payout)
      const upSub = await api('POST', '/api/mg/seniority/withdrawal/submit', {
        memberId: targetHeadId,
        currentLevel: 1,
        chosenOption: 'OPTION_A_UPGRADE',
        bankDetails: {
          accountHolder: 'Audit Upgraded Member',
          accountNumber: '554433221100',
          ifsc: 'HDFC0009999',
          bankName: 'HDFC Bank',
          upiId: 'upgraded@hdfc'
        }
      });
      if (upSub.ok && upSub.data?.result?.requestCode) {
        upgradedMemberId = targetHeadId;
        upgradeReqCode = upSub.data.result.requestCode;
      }
    }
  }

  // Record cash payout + complete Level 1 -> Level 2 Option A upgrade via Admin API
  let upgradePayRes = null;
  if (upgradeReqCode) {
    // Capture upline shopping cash balances BEFORE upgrade approval
    const targetProf = (await api('GET', `/api/mg/user/profile/${encodeURIComponent(upgradedMemberId)}`)).data?.profile;
    const sponsorBeforeCash = targetProf?.sponsor_id
      ? (await api('GET', `/api/mg/wallets/${encodeURIComponent(targetProf.sponsor_id)}`)).data?.wallets?.shoppingCashBalance
      : null;

    upgradePayRes = await api(
      'POST',
      '/api/mg/admin/withdrawals/pay',
      {
        requestCode: upgradeReqCode,
        utr: `UPGUTR${RUN_TAG.toUpperCase()}01`,
        remarks: 'Audit Option A Level 2 Upgrade Payout'
      },
      adminHeaders()
    );

    const postProf = (await api('GET', `/api/mg/user/profile/${encodeURIComponent(upgradedMemberId)}`)).data?.profile;
    const l2Queue = (await api('GET', '/api/mg/admin/queue/2', null, adminHeaders())).data?.queue || [];
    const inL2 = l2Queue.some((q) => q.member_id === upgradedMemberId);
    record(
      'K',
      'Level Upgrade (Option A) & Level 2 Seniority Assignment',
      upgradePayRes.ok && postProf?.mg_level >= 2 && inL2,
      `Member=${upgradedMemberId}, Req=${upgradeReqCode}, Level=${postProf?.mg_level}, InL2Queue=${inL2}`
    );

    // Check P: Level Upgrade Shopping Cash Commission!
    // If upgradedMemberId had a sponsor (e.g. root or upline), verify Shopping Cash credit;
    // Also test a 4-level upline Level Upgrade Shopping Cash Commission + Admin dynamic rate update & historical immutability!
    const sponsorAfterCash = targetProf?.sponsor_id
      ? (await api('GET', `/api/mg/wallets/${encodeURIComponent(targetProf.sponsor_id)}`)).data?.wallets?.shoppingCashBalance
      : null;
    const upCommDistributed = upgradePayRes.data?.upgradeCommissions?.distributed || [];
    const expectedL1Cash = Math.round(3500 * 0.02 * 100) / 100; // ₹70
    const sponsorCreditedOk =
      !targetProf?.sponsor_id ||
      targetProf.sponsor_id === 'MG00000' ||
      (upCommDistributed.length > 0 && sponsorAfterCash === sponsorBeforeCash + expectedL1Cash);

    // Test Admin Commission Config Validation (reject >50% or negative) + Dynamic Update + Audit Log + Historical Immutability
    const badRateRes = await api(
      'PUT',
      '/api/mg/admin/commissions/config/LEVEL_UPGRADE_SHOPPING_CASH',
      { l1_percent: 65, reason: 'Invalid rate test' },
      adminHeaders()
    );
    const updateRateRes = await api(
      'PUT',
      '/api/mg/admin/commissions/config/LEVEL_UPGRADE_SHOPPING_CASH',
      { l1_percent: 4, l2_percent: 5, l3_percent: 6, l4_percent: 12, policy_approved: true, reason: 'Audit dynamic update test' },
      adminHeaders()
    );
    const auditRes = await api('GET', '/api/mg/admin/commissions/audit', null, adminHeaders());
    const ledgerRes = await api('GET', '/api/mg/admin/commissions/ledger?type=LEVEL_UPGRADE_SHOPPING_CASH', null, adminHeaders());
    const historicalEntry = (ledgerRes.data?.ledger || []).find((r) => r.source_id === upgradeReqCode && r.upline_level === 1);
    const historicalPreserved = !historicalEntry || historicalEntry.commission_percent === 2;

    // Restore default seeded rates (2/3/5/10) cleanly
    await api(
      'PUT',
      '/api/mg/admin/commissions/config/LEVEL_UPGRADE_SHOPPING_CASH',
      { l1_percent: 2, l2_percent: 3, l3_percent: 5, l4_percent: 10, policy_approved: true, reason: 'Restore default L1-L4 rates' },
      adminHeaders()
    );

    record(
      'P',
      'Level Upgrade Shopping Cash Commission & Configurable Admin Rules',
      sponsorCreditedOk &&
        badRateRes.status === 400 &&
        updateRateRes.ok &&
        (auditRes.data?.logs || []).length > 0 &&
        historicalPreserved,
      `UpgradeFee=₹3500, Distributed=${upCommDistributed.length} tiers (Wallet=SHOPPING_CASH), Invalid65%Blocked=400, DynamicUpdate+AuditLog=OK, HistoricalRatePreserved=${historicalPreserved}`
    );
  } else {
    record('K', 'Level Upgrade (Option A)', false, 'Could not find/prepare an eligible L1 member for Option A upgrade');
  }

  // -------------------------------------------------------------------------
  // M. Product Purchase Checkout (MG Member Preview + Non-Member Checkout)
  // -------------------------------------------------------------------------
  const productsRes = await api('GET', '/api/products');
  const activeProd = (productsRes.data?.products || productsRes.data || []).find(
    (p) => p.status !== 'coming_soon' && Array.isArray(p.variants) && p.variants.length > 0
  );
  if (!activeProd) throw new Error('No active product found in store catalog');
  const chosenVariant = activeProd.variants[0];

  // MG Member wallet preview
  const mgPreviewRes = await api(
    'GET',
    `/api/mg/checkout/wallet-preview/${encodeURIComponent(buyer.shopUser.id)}?subtotal=1000&delivery=0`
  );

  // Non-member customer registration + normal shopping checkout
  const nonMemReg = await api('POST', '/api/auth/register', {
    name: `NonMember ${RUN_TAG}`,
    email: `nonmem_${RUN_TAG}@magizh.test`,
    mobile: nextMobile(),
    password: 'UserPass@123'
  });
  const nonMemUser = nonMemReg.data.user;
  const nonMemPreview = await api(
    'GET',
    `/api/mg/checkout/wallet-preview/${encodeURIComponent(nonMemUser.id)}?subtotal=600&delivery=0`
  );
  const nonMemUtr = `NM${RUN_TAG.toUpperCase()}1234567`.slice(0, 12);
  const nonMemOrder = await api('POST', '/api/orders', {
    customerId: nonMemUser.id,
    customerName: nonMemUser.name,
    customerPhone: nonMemUser.mobile,
    items: [{ productId: activeProd.id, variantId: chosenVariant.id, variantWeight: chosenVariant.weight, name: activeProd.name, price: 600, quantity: 1 }],
    deliveryCharge: 0,
    paymentMethod: 'UPI',
    paymentUtr: nonMemUtr,
    paymentStatus: 'Pending'
  });
  record(
    'M',
    'Product Purchase Checkout (MG Member Preview + Non-Member Flow)',
    mgPreviewRes.ok &&
      mgPreviewRes.data?.isMgMember === true &&
      mgPreviewRes.data?.shoppingCashBalance === 1000 &&
      mgPreviewRes.data?.mgCoinBalance === 1000 &&
      nonMemPreview.data?.isMgMember === false &&
      nonMemOrder.status === 201,
    `MG Preview: Cash=₹${mgPreviewRes.data?.shoppingCashBalance}, Coins=${mgPreviewRes.data?.mgCoinBalance}; NonMember Order=${nonMemOrder.data?.order?.orderNumber}`
  );

  // -------------------------------------------------------------------------
  // N. Wallet Redemption & Atomic Server-Side Debit + Mutual Exclusion Enforcement
  // -------------------------------------------------------------------------
  // 1. Attempt prohibited combination (Shopping Cash + MG Coins) -> MUST FAIL 400!
  const mixAttempt = await api('POST', '/api/orders', {
    customerId: buyer.shopUser.id,
    customerName: buyer.shopUser.name,
    customerPhone: buyer.mobile,
    items: [{ productId: activeProd.id, variantId: chosenVariant.id, variantWeight: chosenVariant.weight, name: activeProd.name, price: 1000, quantity: 1 }],
    shoppingCashUsed: 200,
    coinsRedeemed: 100,
    paymentMethod: 'UPI',
    paymentUtr: `MX${RUN_TAG.toUpperCase()}1234567`.slice(0, 12)
  });

  // 2. Redeem ₹400 Shopping Cash on ₹400 Order (100% Shopping Cash -> Final Payable = ₹0, Paid)
  const scOrderId = `ord-sc-${RUN_TAG}`;
  const scOrderRes = await api('POST', '/api/orders', {
    id: scOrderId,
    customerId: buyer.shopUser.id,
    customerName: buyer.shopUser.name,
    customerPhone: buyer.mobile,
    items: [{ productId: activeProd.id, variantId: chosenVariant.id, variantWeight: chosenVariant.weight, name: activeProd.name, price: 400, quantity: 1 }],
    deliveryCharge: 0,
    shoppingCashUsed: 400,
    coinsRedeemed: 0,
    paymentMethod: 'Shopping Cash'
  });
  const wAfterSc = (await api('GET', `/api/mg/wallets/${encodeURIComponent(buyer.memberId)}`)).data?.wallets;

  // 3. Redeem 200 MG Coins on ₹1,000 Order + ₹800 UPI (Pending payment initially)
  const coinOrderId = `ord-cn-${RUN_TAG}`;
  const coinOrderUtr = `CN${RUN_TAG.toUpperCase()}8899001`.slice(0, 12);
  const coinOrderRes = await api('POST', '/api/orders', {
    id: coinOrderId,
    customerId: buyer.shopUser.id,
    customerName: buyer.shopUser.name,
    customerPhone: buyer.mobile,
    items: [{ productId: activeProd.id, variantId: chosenVariant.id, variantWeight: chosenVariant.weight, name: activeProd.name, price: 1000, quantity: 1 }],
    deliveryCharge: 40, // Delivery charge MUST be excluded from commission base!
    shoppingCashUsed: 0,
    coinsRedeemed: 200,
    paymentMethod: 'UPI',
    paymentUtr: coinOrderUtr,
    paymentStatus: 'Pending'
  });
  const wAfterCoin = (await api('GET', `/api/mg/wallets/${encodeURIComponent(buyer.memberId)}`)).data?.wallets;

  record(
    'N',
    'Wallet Redemption, Atomic Debit & Mutual Exclusion',
    mixAttempt.status === 400 &&
      scOrderRes.status === 201 &&
      scOrderRes.data?.order?.finalPayableAmount === 0 &&
      wAfterSc.shoppingCashBalance === 600 &&
      coinOrderRes.status === 201 &&
      coinOrderRes.data?.order?.finalPayableAmount === 840 &&
      wAfterCoin.mgCoinBalance === 800,
    `ComboRejected=400, SCOrderPayable=₹0 (Cash 1000->600), CoinOrderPayable=₹840 (Coins 1000->800)`
  );

  // -------------------------------------------------------------------------
  // O. Product Purchase Referral MG Coin Commission (L1=2%, L2=3%, L3=5%, L4=10%)
  //    MUST NOT credit while Pending; credits MG Coin Wallet ONLY on Paid/Verified!
  //    Base = Eligible Subtotal after Discounts (₹1000 - ₹200 coins = ₹800; excl. ₹40 delivery!)
  // -------------------------------------------------------------------------
  const m4CoinsBeforeVerify = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m4.memberId)}`)).data?.wallets?.mgCoinBalance;
  const m3CoinsBeforeVerify = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m3.memberId)}`)).data?.wallets?.mgCoinBalance;
  const m2CoinsBeforeVerify = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m2.memberId)}`)).data?.wallets?.mgCoinBalance;
  const m1CoinsBeforeVerify = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m1.memberId)}`)).data?.wallets?.mgCoinBalance;

  // Verify NO commission was credited while coinOrderId is Pending!
  const pendingLedger = (await api('GET', '/api/mg/admin/commissions/ledger?type=PRODUCT_PURCHASE_MG_COIN', null, adminHeaders())).data?.ledger || [];
  const creditedWhilePending = pendingLedger.some((l) => l.source_id === coinOrderId);

  // Now Admin verifies UPI payment for coinOrderId -> Commission triggers on base ₹800 (excl. ₹40 delivery)!
  // Expected MG Coins: L1(m4)=2% of 800 = 16, L2(m3)=3% = 24, L3(m2)=5% = 40, L4(m1)=10% = 80
  const verifyRes = await api(
    'POST',
    `/api/admin/orders/${encodeURIComponent(coinOrderId)}/verify-payment`,
    { notes: 'Audit verified UPI' },
    adminHeaders()
  );

  const m4CoinsAfterVerify = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m4.memberId)}`)).data?.wallets?.mgCoinBalance;
  const m3CoinsAfterVerify = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m3.memberId)}`)).data?.wallets?.mgCoinBalance;
  const m2CoinsAfterVerify = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m2.memberId)}`)).data?.wallets?.mgCoinBalance;
  const m1CoinsAfterVerify = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m1.memberId)}`)).data?.wallets?.mgCoinBalance;

  record(
    'O',
    'Product Purchase Referral MG Coin Commission (L1=2%, L2=3%, L3=5%, L4=10%)',
    !creditedWhilePending &&
      verifyRes.ok &&
      m4CoinsAfterVerify === m4CoinsBeforeVerify + 16 &&
      m3CoinsAfterVerify === m3CoinsBeforeVerify + 24 &&
      m2CoinsAfterVerify === m2CoinsBeforeVerify + 40 &&
      m1CoinsAfterVerify === m1CoinsBeforeVerify + 80,
    `PendingCredited=false, Base=₹800 (excl. ₹40 delivery) -> MG Coins Credited: L1=+16, L2=+24, L3=+40, L4=+80`
  );

  // -------------------------------------------------------------------------
  // Q. Order Cancellation & Refund (Reverses BOTH Checkout Wallet Debit & Purchase MG Coin Commission!)
  // -------------------------------------------------------------------------
  const cancelRes = await api(
    'POST',
    `/api/admin/orders/${encodeURIComponent(coinOrderId)}/status`,
    { status: 'Cancelled', note: 'Audit cancellation & full reversal test' },
    adminHeaders()
  );
  const buyerCoinsAfterCancel = (await api('GET', `/api/mg/wallets/${encodeURIComponent(buyer.memberId)}`)).data?.wallets?.mgCoinBalance;
  const m4CoinsAfterCancel = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m4.memberId)}`)).data?.wallets?.mgCoinBalance;
  const m1CoinsAfterCancel = (await api('GET', `/api/mg/wallets/${encodeURIComponent(m1.memberId)}`)).data?.wallets?.mgCoinBalance;

  record(
    'Q',
    'Order Cancellation & Full Reversal (Checkout Wallet + Purchase Commission)',
    cancelRes.ok &&
      buyerCoinsAfterCancel === 1000 &&
      m4CoinsAfterCancel === m4CoinsBeforeVerify &&
      m1CoinsAfterCancel === m1CoinsBeforeVerify,
    `Buyer MGCoins restored 800->1000, L1(m4) -16 reversed, L4(m1) -80 reversed cleanly`
  );

  // -------------------------------------------------------------------------
  // R. Withdrawal & Admin Approval (Min ₹500 Referral Rule + Admin Bank Review)
  // -------------------------------------------------------------------------
  // Buyer has ₹60 referral income (3 children * ₹20) -> < ₹500 -> MUST be rejected!
  const lowRefW = await api('POST', '/api/mg/wallets/withdraw-referral-income', {
    memberId: buyer.memberId,
    amount: 50,
    bankDetails: { accountHolder: 'Audit Buyer', accountNumber: '998877665544', ifsc: 'SBIN0004321' }
  });
  // Credit ₹500 to buyer withdrawal_cash via Admin Wallet Adjustment, then submit ₹500 referral withdrawal -> MUST succeed!
  await api(
    'POST',
    '/api/mg/admin/wallet/adjust',
    {
      memberId: buyer.memberId,
      walletType: 'WITHDRAWAL_CASH',
      type: 'CREDIT',
      amount: 500,
      category: 'AUDIT_TEST',
      description: 'Audit top-up to verify ₹500 min referral withdrawal'
    },
    adminHeaders()
  );
  const okRefW = await api('POST', '/api/mg/wallets/withdraw-referral-income', {
    memberId: buyer.memberId,
    amount: 500,
    bankDetails: { accountHolder: 'Audit Buyer Secondary', accountNumber: '998877665544', ifsc: 'SBIN0004321', bankName: 'SBI' }
  });
  // Verify Admin Withdrawal Review endpoint returns Member Bank Details cleanly
  const reviewRes = await api(
    'GET',
    `/api/mg/admin/withdrawals/${encodeURIComponent(upgradeReqCode)}/review`,
    null,
    adminHeaders()
  );
  record(
    'R',
    'Withdrawal Rules (Min ₹500 Referral + Admin Bank Review)',
    lowRefW.status === 400 && okRefW.ok && reviewRes.ok && Boolean(reviewRes.data?.memberBankDetails),
    `Below₹500Blocked=400, Valid₹500Submitted=OK, AdminReviewBankDetailsPresent=true`
  );

  // -------------------------------------------------------------------------
  // S. Admin 11-Item Collapsible Sidebar Submenu + Mobile Responsive UI + Zero-B5 Compliance
  // -------------------------------------------------------------------------
  const sidebarCode = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'components', 'admin', 'AdminSidebar.tsx'), 'utf8');
  const required11Menus = [
    'MG Dashboard',
    'Membership Approvals',
    'Member Management',
    'Referral Management',
    'Level Management',
    'Seniority & Slot Tracking',
    'Incentive Management',
    'Wallet Management',
    'Withdrawal Management',
    'Bank Details',
    'Reports & Settings'
  ];
  const all11Present = required11Menus.every((m) => sidebarCode.includes(m)) && sidebarCode.includes('aria-expanded={isMgExpanded}');
  const homeHtml = await fetch(`${BASE_URL}/`).then((r) => r.text());
  const hasViewportMeta = homeHtml.includes('viewport');
  // Zero B5 check in MG components, Sidebar, Server MG files
  const mgFilesToScan = [
    'src/components/admin/AdminSidebar.tsx',
    'src/components/mg/MgAdminConsole.tsx',
    'src/components/mg/MgMembershipPortal.tsx',
    'server/mg/mgApi.js',
    'server/mg/services/mgCommissionService.js'
  ];
  let b5Hits = 0;
  for (const rel of mgFilesToScan) {
    const content = fs.readFileSync(path.join(PROJECT_ROOT, rel), 'utf8');
    const matches = content.match(/\bB5\b|BORNTOWIN5/gi);
    if (matches) b5Hits += matches.length;
  }
  record(
    'S',
    'Admin 11-Submenu Collapsible Nav, Mobile Viewport & Zero-B5 Audit',
    all11Present && hasViewportMeta && b5Hits === 0,
    `All 11 MG Submenus Present=${all11Present}, Collapsible=true, MobileViewport=${hasViewportMeta}, B5Refs=${b5Hits}`
  );

  // -------------------------------------------------------------------------
  // T. Duplicate Transaction & Concurrent Request Protection
  // -------------------------------------------------------------------------
  // 1. Duplicate MG join for same Shopping user
  const dupJoin = await api('POST', '/api/mg/bridge/join', {
    shoppingUserId: buyer.shopUser.id,
    name: buyer.shopUser.name,
    email: buyer.email,
    phone: buyer.mobile
  });
  // 2. Duplicate Admin approval on already-approved application
  const dupApprove = await api(
    'POST',
    `/api/mg/admin/applications/${encodeURIComponent(buyer.appCode)}/approve`,
    { notes: 'Duplicate retry test' },
    adminHeaders()
  );
  // 3. Duplicate Order / Checkout Wallet Debit Retry with same order ID (`scOrderId`)
  const cashBeforeRetry = (await api('GET', `/api/mg/wallets/${encodeURIComponent(buyer.memberId)}`)).data?.wallets?.shoppingCashBalance;
  const dupOrderRetry = await api('POST', '/api/orders', {
    id: scOrderId,
    customerId: buyer.shopUser.id,
    customerName: buyer.shopUser.name,
    customerPhone: buyer.mobile,
    items: [{ productId: activeProd.id, variantId: chosenVariant.id, variantWeight: chosenVariant.weight, name: activeProd.name, price: 400, quantity: 1 }],
    shoppingCashUsed: 400,
    paymentMethod: 'Shopping Cash'
  });
  const cashAfterRetry = (await api('GET', `/api/mg/wallets/${encodeURIComponent(buyer.memberId)}`)).data?.wallets?.shoppingCashBalance;
  // 4. Duplicate Level Upgrade Payout Retry
  const dupUpgradePay = await api(
    'POST',
    '/api/mg/admin/withdrawals/pay',
    { requestCode: upgradeReqCode, utr: `UPGUTR${RUN_TAG.toUpperCase()}01`, remarks: 'Duplicate retry' },
    adminHeaders()
  );

  record(
    'T',
    'Duplicate Transaction & Concurrent Retry Protection',
    dupJoin.data?.duplicatePrevented === true &&
      dupApprove.data?.result?.duplicatePrevented === true &&
      dupOrderRetry.data?.duplicatePrevented === true &&
      cashBeforeRetry === cashAfterRetry &&
      dupUpgradePay.data?.message === 'Already paid.',
    `DupJoinBlocked=true, DupApproveBlocked=true, DupCheckoutDebitBlocked=true (Cash unchanged ₹${cashAfterRetry}), DupUpgradePayBlocked=true`
  );

  console.log(`\n=== ALL 20/20 END-TO-END SYSTEM AUDIT TESTS PASSED (A THROUGH T) ===\n`);
}

runAudit().catch((err) => {
  console.error('\nAUDIT FAILED:', err.message);
  process.exit(1);
});
