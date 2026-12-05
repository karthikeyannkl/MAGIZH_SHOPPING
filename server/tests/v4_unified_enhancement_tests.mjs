import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import initSqlJs from 'sql.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3003';
let ADMIN_HEADERS = {
  'Content-Type': 'application/json',
};

const results = [];
async function test(id, name, fn) {
  try {
    await fn();
    results.push({ id, name, status: 'PASS' });
    console.log(`✅ [PASS] ${id}: ${name}`);
  } catch (err) {
    results.push({ id, name, status: 'FAIL', error: err.message });
    console.error(`❌ [FAIL] ${id}: ${name} -> ${err.message}`);
  }
}

async function req(urlPath, opts = {}) {
  const res = await fetch(`${BASE}${urlPath}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, ok: res.ok, data };
}

const runTag = `${Date.now().toString().slice(-6)}`;
const sharedMobile = `98${runTag.slice(0, 2)}${Math.floor(100000 + Math.random() * 899999)}`.slice(0, 10);
const createdAccounts = [];
let firstVerificationToken = '';

async function main() {
  console.log(`\n🚀 Running MAGIZH SHOPPING + MG MEMBERSHIP V4 E2E Suite against ${BASE}\n`);

  // Authenticate as Admin via real server-side admin-login endpoint
  const adminLogin = await req('/api/auth/admin-login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@magizh.in', password: 'admin123' }),
  });
  if (!adminLogin.ok || !adminLogin.data?.token) {
    throw new Error(`Admin login failed: ${JSON.stringify(adminLogin.data)}`);
  }
  ADMIN_HEADERS = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminLogin.data.token}`,
  };

  // =========================================================================
  // A. UNIFIED AUTH, MGxxxxx MEMBER ID & 5 ACCOUNTS PER MOBILE
  // =========================================================================
  await test('V4-A1', 'Register 1st account generates canonical MG+5 digits Member ID immediately & email verification URL', async () => {
    const r = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: `V4 Root Member ${runTag}`,
        mobile: sharedMobile,
        email: `v4_acc1_${runTag}@magizh-test.in`,
        password: 'SecretPass123!',
        confirmPassword: 'SecretPass123!',
      }),
    });
    assert.strictEqual(r.status, 201, `Expected 201, got ${r.status}: ${JSON.stringify(r.data)}`);
    assert.match(r.data.memberId, /^MG\d{5}$/, `Member ID must be MG+5 digits, got ${r.data.memberId}`);
    assert.strictEqual(r.data.user.memberId, r.data.memberId);
    assert.strictEqual(r.data.user.customerCode, r.data.memberId);
    assert.strictEqual(r.data.mobileAccountCount, 1);
    assert.ok(r.data.verificationUrl && r.data.verificationUrl.includes('token='), 'Must return email verification URL');
    firstVerificationToken = new URL(r.data.verificationUrl, BASE).searchParams.get('token') || '';
    assert.ok(firstVerificationToken.length >= 16);
    createdAccounts.push({ ...r.data.user, rawPassword: 'SecretPass123!' });
  });

  await test('V4-A2', 'Login with canonical MGxxxxx Member ID + Password succeeds', async () => {
    const acc1 = createdAccounts[0];
    const r = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ memberId: acc1.memberId, password: acc1.rawPassword }),
    });
    assert.strictEqual(r.status, 200, `Login failed: ${JSON.stringify(r.data)}`);
    assert.strictEqual(r.data.user.memberId, acc1.memberId);
  });

  await test('V4-A3', 'Register 4 more independent Member IDs (total 5) under the SAME mobile number forming a 5-level chain', async () => {
    for (let i = 2; i <= 5; i++) {
      const sponsorId = createdAccounts[i - 2].memberId; // Chains L1 -> L2 -> L3 -> L4
      const r = await req('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: `V4 Family Member ${i} ${runTag}`,
          mobile: sharedMobile,
          email: `v4_acc${i}_${runTag}@magizh-test.in`,
          password: `PassWord${i}99!`,
          confirmPassword: `PassWord${i}99!`,
          referredBy: sponsorId,
        }),
      });
      assert.strictEqual(r.status, 201, `Account #${i} failed: ${JSON.stringify(r.data)}`);
      assert.match(r.data.memberId, /^MG\d{5}$/);
      assert.strictEqual(r.data.mobileAccountCount, i);
      createdAccounts.push({ ...r.data.user, rawPassword: `PassWord${i}99!` });
    }
    const uniqueIds = new Set(createdAccounts.map((a) => a.memberId));
    assert.strictEqual(uniqueIds.size, 5, 'All 5 accounts must have distinct MGxxxxx Member IDs');
  });

  await test('V4-A4', 'Concurrent 6th & 7th registration attempts on the same mobile are strictly blocked (HTTP 409)', async () => {
    const [r6, r7] = await Promise.all([
      req('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: 'V4 Sixth Blocked',
          mobile: sharedMobile,
          email: `v4_acc6_${runTag}@magizh-test.in`,
          password: 'Password666!',
          confirmPassword: 'Password666!',
        }),
      }),
      req('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: 'V4 Seventh Blocked',
          mobile: sharedMobile,
          email: `v4_acc7_${runTag}@magizh-test.in`,
          password: 'Password777!',
          confirmPassword: 'Password777!',
        }),
      }),
    ]);
    assert.strictEqual(r6.status, 409, `6th account should be 409, got ${r6.status}`);
    assert.strictEqual(r7.status, 409, `7th account should be 409, got ${r7.status}`);
    assert.strictEqual(r6.data.code, 'MAX_ACCOUNTS_PER_MOBILE_REACHED');
  });

  await test('V4-A5', 'Login using shared mobile number is refused with clear Member ID prompt (never merges accounts)', async () => {
    const r = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mobile: sharedMobile, password: createdAccounts[0].rawPassword }),
    });
    assert.strictEqual(r.status, 400);
    assert.strictEqual(r.data.code, 'MEMBER_ID_REQUIRED_FOR_SHARED_MOBILE');
  });

  await test('V4-A6', 'Duplicate email registration is blocked (HTTP 409)', async () => {
    const otherMobile = `97${runTag.slice(0, 2)}${Math.floor(100000 + Math.random() * 899999)}`.slice(0, 10);
    const r = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Duplicate Email User',
        mobile: otherMobile,
        email: createdAccounts[0].email,
        password: 'Password123!',
      }),
    });
    assert.strictEqual(r.status, 409);
  });

  await test('V4-A7', 'Email verification link verifies account and single-use check handles repeat gracefully', async () => {
    const r = await req(`/api/auth/verify-email-link?token=${encodeURIComponent(firstVerificationToken)}`);
    assert.strictEqual(r.status, 200, `Verify failed: ${JSON.stringify(r.data)}`);
    assert.strictEqual(r.data.verified, true);
    const r2 = await req(`/api/auth/verify-email-link?token=${encodeURIComponent(firstVerificationToken)}`);
    assert.strictEqual(r2.status, 200);
    assert.strictEqual(r2.data.alreadyVerified, true);
  });

  await test('V4-A8', 'Password change on Account #1 isolates password strictly from Account #2 sharing the same mobile', async () => {
    const acc1 = createdAccounts[0];
    const acc2 = createdAccounts[1];
    const chg = await req('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({
        userId: acc1.id,
        memberId: acc1.memberId,
        currentPassword: acc1.rawPassword,
        newPassword: 'UpdatedPass1New!',
      }),
    });
    assert.strictEqual(chg.status, 200, `Change password failed: ${JSON.stringify(chg.data)}`);

    // Account #1 logs in with new password
    const l1 = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ memberId: acc1.memberId, password: 'UpdatedPass1New!' }),
    });
    assert.strictEqual(l1.status, 200);

    // Account #2 still logs in with its own untouched password
    const l2 = await req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ memberId: acc2.memberId, password: acc2.rawPassword }),
    });
    assert.strictEqual(l2.status, 200);
  });

  // =========================================================================
  // B. CENTRALIZED ONE COMMON MEMBER PROFILE & MASKED BANK DETAILS
  // =========================================================================
  await test('V4-B1', 'Centralized My Profile PUT updates DOB, structured address & masked bank details synced to Shopping & MG', async () => {
    const acc1 = createdAccounts[0];
    const upd = await req(`/api/mg/profile/${encodeURIComponent(acc1.memberId)}`, {
      method: 'PUT',
      body: JSON.stringify({
        fullName: `V4 Root Synced ${runTag}`,
        dob: '1992-08-15',
        addressDetails: {
          doorNumber: '42B',
          street: 'Gandhi Salai',
          area: 'Adyar',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          pincode: '600020',
        },
        bankDetails: {
          accountHolderName: `V4 Root Synced ${runTag}`,
          bankName: 'HDFC Bank',
          accountNumber: '50100998877665',
          ifscCode: 'HDFC0001234',
          upiId: 'v4root@okhdfcbank',
        },
      }),
    });
    assert.strictEqual(upd.status, 200, `Profile update failed: ${JSON.stringify(upd.data)}`);

    const getRes = await req(`/api/mg/profile/${encodeURIComponent(acc1.memberId)}`);
    assert.strictEqual(getRes.status, 200);
    const p = getRes.data.profile;
    assert.strictEqual(p.personalInfo.fullName, `V4 Root Synced ${runTag}`);
    assert.strictEqual(p.personalInfo.dob, '1992-08-15');
    assert.strictEqual(p.addressDetails.doorNumber, '42B');
    assert.strictEqual(p.addressDetails.pincode, '600020');
    assert.strictEqual(p.bankDetails.ifscCode, 'HDFC0001234');
    assert.ok(/[*X•]/.test(p.bankDetails.maskedAccountNumber), `Bank account number MUST be masked, got: ${p.bankDetails.maskedAccountNumber}`);
    assert.ok(p.bankDetails.maskedAccountNumber.endsWith('7665'), 'Masked account must end with last 4 digits');
    assert.ok(!JSON.stringify(p).includes('50100998877665'), 'Raw unmasked bank account must NEVER appear in GET profile');
    assert.strictEqual(p.accountSettings.emailVerified, true);
    assert.strictEqual(p.profileCompletion.percent, 100);
    assert.strictEqual(p.referralDetails.referralCode, acc1.memberId);
  });

  // =========================================================================
  // C. 5-LEVEL REFERRAL STRUCTURE & LEVEL 5 COMPLIANCE DEFAULT (0% / DISABLED)
  // =========================================================================
  await test('V4-C1', 'Register 6th member on fresh mobile under Account #5 to form full 5-Level referral tree (L1..L5)', async () => {
    const mobile2 = `96${runTag.slice(0, 2)}${Math.floor(100000 + Math.random() * 899999)}`.slice(0, 10);
    const r = await req('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: `V4 Depth5 Member ${runTag}`,
        mobile: mobile2,
        email: `v4_depth5_${runTag}@magizh-test.in`,
        password: 'Depth5Password!',
        referredBy: createdAccounts[4].memberId, // Level 5 under Account #1!
      }),
    });
    assert.strictEqual(r.status, 201, `Depth 5 registration failed: ${JSON.stringify(r.data)}`);
    createdAccounts.push(r.data.user);

    const sumRes = await req(`/api/mg/referral/summary/${encodeURIComponent(createdAccounts[0].memberId)}`);
    assert.strictEqual(sumRes.status, 200);
    const ref = sumRes.data.referral;
    assert.strictEqual(ref.maxLevels, 5);
    assert.strictEqual(ref.levelCounts[1], 1);
    assert.strictEqual(ref.levelCounts[2], 1);
    assert.strictEqual(ref.levelCounts[3], 1);
    assert.strictEqual(ref.levelCounts[4], 1);
    assert.strictEqual(ref.levelCounts[5], 1);
    assert.strictEqual(ref.totalNetworkCount, 5);
  });

  await test('V4-C2', 'Default 5-Level referral config has L5 = 0% / ₹0 and DISABLED; Admin cap validation blocks >30%', async () => {
    const cfgRes = await req('/api/mg/admin/referrals/five-level-config', { headers: ADMIN_HEADERS });
    assert.strictEqual(cfgRes.status, 200);
    const cfg = cfgRes.data.config;
    assert.strictEqual(cfg.l5_enabled, false, 'L5 must default to disabled');
    assert.strictEqual(Number(cfg.l5_rate_percent), 0, 'L5 rate must default to 0%');
    assert.strictEqual(Number(cfg.starter_l5_flat_amount), 0, 'L5 starter flat must default to ₹0');

    // Attempt exceeding 30% cap must fail with HTTP 400
    const badRes = await req('/api/mg/admin/referrals/five-level-config', {
      method: 'PUT',
      headers: ADMIN_HEADERS,
      body: JSON.stringify({
        l1_rate_percent: 10,
        l2_rate_percent: 10,
        l3_rate_percent: 10,
        l4_rate_percent: 10,
        l5_rate_percent: 5,
        l5_enabled: true,
        max_total_allocation_percent: 30,
      }),
    });
    assert.strictEqual(badRes.status, 400, 'Cap overflow must return HTTP 400');
  });

  // =========================================================================
  // D. 4 INDEPENDENT MEMBERSHIP PLANS & 15-SECTION DEDICATED PLAN DASHBOARD
  // =========================================================================
  await test('V4-D1', 'All 4 Membership Plans exist (Starter ₹1,100, Growth ₹2,000, Premium ₹3,000, Elite ₹5,000)', async () => {
    const r = await req('/api/mg/plans');
    assert.strictEqual(r.status, 200);
    const plans = r.data.plans || [];
    const prices = plans.map((p) => Number(p.joining_amount));
    assert.ok(prices.includes(1100), 'Starter ₹1,100 plan missing');
    assert.ok(prices.includes(2000), 'Growth ₹2,000 plan missing');
    assert.ok(prices.includes(3000), 'Premium ₹3,000 plan missing');
    assert.ok(prices.includes(5000), 'Elite ₹5,000 plan missing');
  });

  let growthPlanId = '';
  let growthEnrollmentId = '';
  let premiumPlanId = '';
  let premiumEnrollmentId = '';

  await test('V4-D2', 'Enroll in Growth & Premium under ONE Member ID; approving Growth activates ONLY Growth & is idempotent', async () => {
    const acc1 = createdAccounts[0];
    const plansRes = await req('/api/mg/plans');
    const plans = plansRes.data.plans || [];
    const growth = plans.find((p) => Number(p.joining_amount) === 2000);
    const premium = plans.find((p) => Number(p.joining_amount) === 3000);
    assert.ok(growth && premium);
    growthPlanId = growth.plan_id;
    premiumPlanId = premium.plan_id;

    const e1 = await req('/api/mg/plans/enroll', {
      method: 'POST',
      body: JSON.stringify({
        shoppingUserId: acc1.id,
        memberId: acc1.memberId,
        planId: growthPlanId,
        paymentUtr: `UTRGRW${runTag}`,
      }),
    });
    assert.strictEqual(e1.status, 201, `Growth enroll failed: ${JSON.stringify(e1.data)}`);
    growthEnrollmentId = e1.data.enrollment.enrollment_id;

    const e2 = await req('/api/mg/plans/enroll', {
      method: 'POST',
      body: JSON.stringify({
        shoppingUserId: acc1.id,
        memberId: acc1.memberId,
        planId: premiumPlanId,
        paymentUtr: `UTRPRM${runTag}`,
      }),
    });
    assert.strictEqual(e2.status, 201, `Premium enroll failed: ${JSON.stringify(e2.data)}`);
    premiumEnrollmentId = e2.data.enrollment.enrollment_id;

    // Approve Growth ONLY
    const app1 = await req(`/api/mg/admin/plan-enrollments/${encodeURIComponent(growthEnrollmentId)}/approve`, {
      method: 'POST',
      headers: ADMIN_HEADERS,
      body: JSON.stringify({ notes: 'V4 test approval' }),
    });
    assert.strictEqual(app1.status, 200);
    assert.strictEqual(app1.data.enrollment.enrollment_status, 'ACTIVE');

    // Duplicate approve must be strictly idempotent
    const appDup = await req(`/api/mg/admin/plan-enrollments/${encodeURIComponent(growthEnrollmentId)}/approve`, {
      method: 'POST',
      headers: ADMIN_HEADERS,
      body: JSON.stringify({ notes: 'Duplicate attempt' }),
    });
    assert.strictEqual(appDup.status, 200);
    assert.strictEqual(appDup.data.alreadyApproved, true);

    // Verify Premium remained PAYMENT_SUBMITTED (strict plan isolation!)
    const dash = await req(`/api/mg/member/${encodeURIComponent(acc1.memberId)}/multi-plan-dashboard`);
    const gCard = dash.data.dashboard.plans.find((c) => c.plan.plan_id === growthPlanId);
    const pCard = dash.data.dashboard.plans.find((c) => c.plan.plan_id === premiumPlanId);
    assert.strictEqual(gCard.displayStatus, 'ACTIVE');
    assert.strictEqual(pCard.displayStatus, 'PAYMENT_SUBMITTED');
  });

  await test('V4-D3', 'Dedicated Active Plan Dashboard returns all 15 required plan-isolated fields', async () => {
    const acc1 = createdAccounts[0];
    const r = await req(`/api/mg/plans/${encodeURIComponent(growthPlanId)}/member-dashboard/${encodeURIComponent(acc1.memberId)}`);
    assert.strictEqual(r.status, 200);
    const d = r.data.dashboard;
    assert.ok(d.planInfo && d.planInfo.planName, '1. Plan Info missing');
    assert.ok(d.activationDate, '2. Activation Date missing');
    assert.ok(d.expiryInfo, '3. Expiry/Lifetime Info missing');
    assert.ok(Array.isArray(d.benefits), '4. Plan Benefits missing');
    assert.ok(d.coinDetails && d.coinDetails.allocatedMgCoins >= 0, '5. Coin Details missing');
    assert.strictEqual(d.currentLevel, 1, '6. Current Level missing');
    assert.ok(Array.isArray(d.levelTracking) && d.levelTracking.length >= 7, '7. Level 1-7 Tracking missing');
    assert.ok(Array.isArray(d.seniorityStatus) && d.seniorityStatus.length >= 1, '8. Seniority Status missing');
    assert.ok(d.slotProgress, '9. Slot Progress missing');
    assert.ok(d.stageCounts && typeof d.stageCounts.inProgressCount === 'number', '10. Stage counts missing');
    assert.ok(Array.isArray(d.upgradeHistory), '11. Upgrade History missing');
    assert.ok(Array.isArray(d.paymentHistory) && d.paymentHistory.length >= 1, '12. Payment History missing');
    assert.ok(Array.isArray(d.eligibleReferrals), '13. Eligible Referrals missing');
    assert.ok(d.incentiveHistory, '14. Incentive History missing');
    assert.ok(Array.isArray(d.planTransactions), '15. Plan Transactions missing');
  });

  // =========================================================================
  // E. CUSTOMER MG COIN REQUEST REMOVAL & ADMIN CREDIT PRESERVED
  // =========================================================================
  await test('V4-E1', 'Customer MG Coin Wallet UI removes Request Coins button, modal & form while Admin credit still works', async () => {
    const walletSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/components/customer/MgCoinWalletPage.tsx'),
      'utf8'
    );
    assert.ok(!walletSrc.includes('Request Coins'), 'Request Coins button must be removed from customer wallet');
    assert.ok(!walletSrc.includes('Submit Coin Credit Request'), 'Manual Coin Request modal must be removed');
    assert.ok(!walletSrc.includes('My Coin Credit Requests'), 'Customer coin request status section must be removed');

    // Admin direct coin credit still works cleanly
    const acc1 = createdAccounts[0];
    const cred = await req('/api/mg/admin/wallet/adjust', {
      method: 'POST',
      headers: ADMIN_HEADERS,
      body: JSON.stringify({
        memberId: acc1.memberId,
        walletType: 'MG_COIN',
        type: 'CREDIT',
        amount: 250,
        category: 'ADMIN_BONUS',
        description: 'V4 Admin Direct Credit Test',
      }),
    });
    assert.strictEqual(cred.status, 200, `Admin credit failed: ${JSON.stringify(cred.data)}`);
    const newBal = Number(cred.data.result?.balanceAfter ?? cred.data.balanceAfter ?? 0);
    assert.ok(newBal >= 250, `Expected balanceAfter >= 250, got ${JSON.stringify(cred.data)}`);
  });

  // =========================================================================
  // F. TRANSACTIONAL EMAIL SYSTEM, SECURITY REDACTION & ROLLBACK TEST
  // =========================================================================
  await test('V4-F1', 'Transactional email logs capture customer + admin events with ZERO passwords or unmasked bank numbers', async () => {
    // Allow brief settle for async dispatchSafe calls
    await new Promise((r) => setTimeout(r, 400));

    const settingsRes = await req('/api/mg/admin/email/settings', { headers: ADMIN_HEADERS });
    assert.strictEqual(settingsRes.status, 200);
    assert.strictEqual(settingsRes.data.availableCustomerEvents.length, 17);
    assert.strictEqual(settingsRes.data.availableAdminEvents.length, 6);
    assert.ok(!('smtp_pass_stored' in settingsRes.data.settings), 'Plaintext SMTP password must never be exposed');

    const testEmail = await req('/api/mg/admin/email/test', {
      method: 'POST',
      headers: ADMIN_HEADERS,
      body: JSON.stringify({ recipientEmail: 'qa-verify@magizh-test.in' }),
    });
    assert.strictEqual(testEmail.status, 200);

    const logsRes = await req('/api/mg/admin/email/logs?limit=100', { headers: ADMIN_HEADERS });
    assert.strictEqual(logsRes.status, 200);
    const logs = logsRes.data.logs || [];
    assert.ok(logs.length >= 5, `Expected >=5 logged emails, got ${logs.length}`);

    const eventTypes = new Set(logs.map((l) => l.event_type));
    for (const expected of ['REGISTRATION_SUCCESS', 'EMAIL_VERIFICATION', 'ACCOUNT_ACTIVATION', 'NEW_LOGIN', 'PASSWORD_CHANGE', 'PAYMENT_APPROVED', 'PLAN_ACTIVATION', 'ADMIN_NEW_MEMBER_REGISTRATION']) {
      assert.ok(eventTypes.has(expected), `Expected email event ${expected} to be logged`);
    }

    // Security check: ZERO plaintext passwords or unmasked bank account numbers in logs!
    const serialized = JSON.stringify(logs);
    assert.ok(!serialized.includes('SecretPass123!'), 'Plaintext password leaked in email logs!');
    assert.ok(!serialized.includes('UpdatedPass1New!'), 'New password leaked in email logs!');
    assert.ok(!serialized.includes('50100998877665'), 'Full bank account number leaked in email logs!');
  });

  await test('V4-F2', 'Migration 005 + Rollback 005 verified cleanly on isolated backup DB copy with zero data loss', async () => {
    const backupPath = path.join(PROJECT_ROOT, 'server/data/magizh.sqlite.pre_v4_backup');
    assert.ok(fs.existsSync(backupPath), 'Pre-V4 backup must exist');

    const SQL = await initSqlJs();
    const buf = fs.readFileSync(backupPath);
    const testDb = new SQL.Database(buf);

    const beforeUsers = testDb.exec('SELECT COUNT(*) FROM users')[0].values[0][0];
    const beforeMembers = testDb.exec('SELECT COUNT(*) FROM mg_members')[0].values[0][0];
    const beforeWalletSum = testDb.exec('SELECT COALESCE(SUM(mg_coin_balance), 0) FROM mg_unified_wallets')[0].values[0][0];

    const migSql = fs.readFileSync(path.join(PROJECT_ROOT, 'migrations/005_unified_v4_enhancements.sql'), 'utf8');
    const rbSql = fs.readFileSync(path.join(PROJECT_ROOT, 'migrations/005_unified_v4_rollback.sql'), 'utf8');

    testDb.exec(migSql);
    // Verify 5 new tables exist
    const tCheck = testDb.exec("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('mg_email_settings','mg_email_delivery_logs','mg_five_level_referral_config','mg_five_level_referral_ledger','mg_email_verification_tokens')")[0].values[0][0];
    assert.strictEqual(tCheck, 5, 'All 5 Migration 005 tables must be created');

    // Run Rollback 005
    testDb.exec(rbSql);
    const tAfterRb = testDb.exec("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('mg_email_settings','mg_email_delivery_logs','mg_five_level_referral_config','mg_five_level_referral_ledger','mg_email_verification_tokens')")[0].values[0][0];
    assert.strictEqual(tAfterRb, 0, 'Rollback 005 must cleanly remove all 5 additive tables');

    // Verify existing data 100% preserved
    const afterUsers = testDb.exec('SELECT COUNT(*) FROM users')[0].values[0][0];
    const afterMembers = testDb.exec('SELECT COUNT(*) FROM mg_members')[0].values[0][0];
    const afterWalletSum = testDb.exec('SELECT COALESCE(SUM(mg_coin_balance), 0) FROM mg_unified_wallets')[0].values[0][0];
    assert.strictEqual(afterUsers, beforeUsers);
    assert.strictEqual(afterMembers, beforeMembers);
    assert.strictEqual(afterWalletSum, beforeWalletSum);
    testDb.close();
  });

  // Summary
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\n=============================================================`);
  console.log(`V4 UNIFIED ENHANCEMENT TEST SUMMARY: ${passed}/${results.length} PASSED, ${failed} FAILED`);
  console.log(`=============================================================\n`);

  const outPath = path.join(PROJECT_ROOT, 'server/tests/v4_unified_enhancement_results.json');
  fs.writeFileSync(outPath, JSON.stringify({ timestamp: new Date().toISOString(), passed, failed, total: results.length, results }, null, 2));
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal test runner error:', err);
  process.exit(1);
});
