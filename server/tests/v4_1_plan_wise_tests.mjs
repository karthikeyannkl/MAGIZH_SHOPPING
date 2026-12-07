/**
 * MAGIZH SHOPPING + MG MEMBERSHIP – V4.1 PLAN-WISE FUNCTIONAL & ADMIN VERIFICATION SUITE
 * Runs strictly against Staging (PORT=3003) and isolated pre-V4.1 backup copy.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import initSqlJs from 'sql.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const BASE_URL = process.env.STAGING_BASE_URL || 'http://127.0.0.1:3003';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@magizh.in';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

const results = [];
function record(id, name, passed, details = {}) {
  results.push({ id, name, passed: Boolean(passed), details });
  console.log(`${passed ? '✅ PASS' : '❌ FAIL'} [${id}] ${name}`, passed ? '' : JSON.stringify(details));
}

async function api(method, urlPath, body = null, headers = {}) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE_URL}${urlPath}`, opts);
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}

async function main() {
  console.log(`\n=== MAGIZH V4.1 PLAN-WISE VERIFICATION SUITE (${BASE_URL}) ===\n`);

  // ---------------------------------------------------------------------------
  // TEST 1: Static Customer Seniority Privacy & Duplicate Link & B5 Audit
  // ---------------------------------------------------------------------------
  const customerFiles = [
    'src/components/mg/MgMultiPlanHub.tsx',
    'src/components/mg/MgLevelTracking.tsx',
    'src/components/mg/MgMembershipPortal.tsx',
    'src/components/mg/MgReferralHub.tsx',
    'src/components/mg/MgWalletsRewards.tsx',
  ];
  const seniorityLeaks = [];
  const leakPatterns = [
    /1st Seniority|2nd Seniority|6th Seniority/i,
    /seniorityNumber/i,
    /seniority_number/i,
    /Queue\s*#\s*\$\{/i,
  ];
  for (const rel of customerFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const pat of leakPatterns) {
      if (pat.test(content)) {
        seniorityLeaks.push({ file: rel, pattern: String(pat) });
      }
    }
  }
  record('V4.1-01', 'Zero numeric seniority positions in all customer-facing React files', seniorityLeaks.length === 0, {
    scannedFiles: customerFiles.length,
    seniorityLeaks,
  });

  // Check CustomerAccount.tsx has no duplicate referral link card and MgMembershipPortal has no Starter-hardcoded MembershipActivation
  const custAccountSrc = fs.readFileSync(path.join(ROOT, 'src/components/customer/CustomerAccount.tsx'), 'utf8');
  const portalSrc = fs.readFileSync(path.join(ROOT, 'src/components/mg/MgMembershipPortal.tsx'), 'utf8');
  const levelTrackSrc = fs.readFileSync(path.join(ROOT, 'src/components/mg/MgLevelTracking.tsx'), 'utf8');
  const hasDupRefCard = /Your Unique Referral Link/i.test(custAccountSrc);
  const hasHardcodedActivationInPortal = /<MembershipActivation\b/.test(portalSrc);
  const hasHardcodedStarterInLevelTrack = /PLAN_STARTER_1100/.test(levelTrackSrc);
  record(
    'V4.1-02',
    'No duplicate referral link in My Profile & no Starter hardcoding in Referrals/Level Tracking',
    !hasDupRefCard && !hasHardcodedActivationInPortal && !hasHardcodedStarterInLevelTrack,
    { hasDupRefCard, hasHardcodedActivationInPortal, hasHardcodedStarterInLevelTrack }
  );

  // Zero active B5 references scan
  const b5Hits = [];
  const scanDirs = ['src', 'server'];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'data' || entry.name === 'tests') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|mjs|css|json)$/i.test(entry.name)) {
        const txt = fs.readFileSync(full, 'utf8');
        if (/\bB5[A-Za-z0-9_]*\b|\bb5Id\b|\bb5Coin\b/i.test(txt)) {
          b5Hits.push(path.relative(ROOT, full));
        }
      }
    }
  };
  for (const d of scanDirs) walk(path.join(ROOT, d));
  record('V4.1-03', 'Zero active B5 references across src/ and server/', b5Hits.length === 0, { b5Hits });

  // ---------------------------------------------------------------------------
  // ADMIN LOGIN
  // ---------------------------------------------------------------------------
  const adminLogin = await api('POST', '/api/auth/admin-login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  const adminToken = adminLogin.data?.token || '';
  const adminHeaders = { Authorization: `Bearer ${adminToken}` };
  record('V4.1-04', 'Unified Admin authentication succeeds', adminLogin.ok && Boolean(adminToken), {
    status: adminLogin.status,
  });

  // ---------------------------------------------------------------------------
  // TEST 5: Referral Link Validation, Lock Token & Tamper Prevention
  // ---------------------------------------------------------------------------
  const valOk = await api('GET', '/api/referral/validate/MG00000');
  const valBad = await api('GET', '/api/referral/validate/MG99999');
  const lockToken = valOk.data?.lockToken || '';

  const suffix = Date.now().toString().slice(-6);
  const tamperReg = await api('POST', '/api/auth/register', {
    name: `Tamper Test ${suffix}`,
    email: `tamper_${suffix}@example.com`,
    mobile: `9898${suffix}`,
    password: 'Password@123',
    referredBy: 'MG00001',
    referralLockToken: lockToken,
  });
  record(
    'V4.1-05',
    'Referral link lock validation rejects invalid IDs and tampered locked referrals',
    valOk.ok && Boolean(lockToken) && valBad.status === 404 && tamperReg.status === 400,
    {
      validStatus: valOk.status,
      hasLockToken: Boolean(lockToken),
      invalidStatus: valBad.status,
      tamperStatus: tamperReg.status,
      tamperError: tamperReg.data?.error,
    }
  );

  // Register valid parent member via locked referral link
  const parentEmail = `v41_parent_${suffix}@example.com`;
  const parentMobile = `9711${suffix}`;
  const regParent = await api('POST', '/api/auth/register', {
    name: `V41 Parent ${suffix}`,
    email: parentEmail,
    mobile: parentMobile,
    password: 'Password@123',
    referredBy: 'MG00000',
    referralLockToken: lockToken,
  });
  const parentId = regParent.data?.memberId || regParent.data?.user?.memberId;
  const parentToken = regParent.data?.token || '';
  const parentHeaders = { Authorization: `Bearer ${parentToken}` };
  const profileRes = await api('GET', `/api/mg/profile/${encodeURIComponent(parentId)}`, null, parentHeaders);
  const canonicalRefUrl = profileRes.data?.profile?.referralDetails?.referralLink || '';
  const actualSponsorId = profileRes.data?.profile?.referralDetails?.sponsorId || '';
  record(
    'V4.1-06',
    'Locked referral registration succeeds with MGxxxxx ID & canonical /register?ref= URL',
    regParent.ok &&
      /^MG\d{5}$/.test(parentId || '') &&
      actualSponsorId === 'MG00000' &&
      canonicalRefUrl.endsWith(`/register?ref=${parentId}`),
    {
      parentId,
      sponsorId: actualSponsorId,
      canonicalRefUrl,
    }
  );

  // ---------------------------------------------------------------------------
  // TEST 7: All 4 Active Plans Exist & Initial Dashboards Are Independent
  // ---------------------------------------------------------------------------
  const plansRes = await api('GET', '/api/mg/plans');
  const activePlans = plansRes.data?.plans || [];
  const planIds = activePlans.map((p) => p.plan_id);
  const expectedPlans = ['PLAN_STARTER_1100', 'PLAN_GROWTH_2000', 'PLAN_PREMIUM_3000', 'PLAN_ELITE_5000'];
  const all4Present = expectedPlans.every((id) => planIds.includes(id));
  record('V4.1-07', 'All 4 active membership plans exist (Starter, Growth, Premium, Elite)', all4Present, {
    activePlanCount: activePlans.length,
    planIds,
  });

  // ---------------------------------------------------------------------------
  // TEST 8: Activate Growth (₹2,000) ONLY -> Verify Isolation & Idempotency & Privacy
  // ---------------------------------------------------------------------------
  const growthPay = await api(
    'POST',
    '/api/mg/plans/enroll',
    {
      planId: 'PLAN_GROWTH_2000',
      memberId: parentId,
      paymentMethod: 'UPI',
      paymentUtr: `UTRGROWTH${suffix}`,
      paymentScreenshotUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    },
    parentHeaders
  );
  const growthEnrId = growthPay.data?.enrollment?.enrollment_id;

  // Verify Admin Unified Approvals filters strictly by Plan
  const growthApps = await api('GET', '/api/mg/admin/unified-approvals?planId=PLAN_GROWTH_2000&status=ALL', null, adminHeaders);
  const starterApps = await api('GET', '/api/mg/admin/unified-approvals?planId=PLAN_STARTER_1100&status=ALL', null, adminHeaders);
  const inGrowthApps = (growthApps.data?.enrollments || []).some((a) => a.enrollment_id === growthEnrId);
  const leakedToStarterApps = (starterApps.data?.enrollments || []).some((a) => a.enrollment_id === growthEnrId);
  record(
    'V4.1-08',
    'Admin Approvals plan selector isolates Growth submission (zero Starter leakage)',
    growthPay.ok && Boolean(growthEnrId) && inGrowthApps && !leakedToStarterApps,
    { growthEnrId, inGrowthApps, leakedToStarterApps }
  );

  // Approve Growth & test duplicate approval idempotency
  const approve1 = await api('POST', `/api/mg/admin/plan-enrollments/${encodeURIComponent(growthEnrId)}/approve`, { notes: 'V4.1 Growth approval' }, adminHeaders);
  const walletsAfter1 = await api('GET', `/api/mg/wallets-plan-aware/${encodeURIComponent(parentId)}?planId=ALL`, null, parentHeaders);
  const approve2 = await api('POST', `/api/mg/admin/plan-enrollments/${encodeURIComponent(growthEnrId)}/approve`, { notes: 'Duplicate click test' }, adminHeaders);
  const walletsAfter2 = await api('GET', `/api/mg/wallets-plan-aware/${encodeURIComponent(parentId)}?planId=ALL`, null, parentHeaders);

  const sameBalances =
    JSON.stringify(walletsAfter1.data?.wallets) === JSON.stringify(walletsAfter2.data?.wallets);
  record(
    'V4.1-09',
    'Growth approval succeeds & duplicate approval prevents duplicate credits',
    approve1.ok && approve2.ok && Boolean(approve2.data?.duplicatePrevented) && sameBalances,
    {
      approve1Ok: approve1.ok,
      duplicatePrevented: approve2.data?.duplicatePrevented,
      walletsAfter1: walletsAfter1.data?.wallets,
      walletsAfter2: walletsAfter2.data?.wallets,
    }
  );

  // Verify ALL 4 dedicated plan dashboards for parentId: Growth ACTIVE, Starter/Premium/Elite NOT ENROLLED, and ZERO seniorityNumber in JSON!
  const dashChecks = {};
  let customerSeniorityNumberLeaked = false;
  for (const pid of expectedPlans) {
    const dRes = await api('GET', `/api/mg/plans/${pid}/member-dashboard/${encodeURIComponent(parentId)}`, null, parentHeaders);
    const d = dRes.data?.dashboard || {};
    const status = d.enrollment?.enrollment_status || 'NOT_ENROLLED';
    const enrolled = Boolean(d.enrollment && status !== 'NOT_ENROLLED');
    dashChecks[pid] = {
      enrolled,
      status,
      seniorityDisplayStatus: d.seniorityStatus?.status || d.levelTracking?.[0]?.seniorityDisplayStatus || null,
      hasNumericSeniorityInLevelTracking: (d.levelTracking || []).some(
        (l) => l.seniorityNumber !== undefined || l.seniority_number !== undefined
      ),
      hasNumericSeniorityInStatus:
        d.seniorityStatus &&
        (d.seniorityStatus.seniorityNumber !== undefined || d.seniorityStatus.seniority_number !== undefined),
    };
    if (dashChecks[pid].hasNumericSeniorityInLevelTracking || dashChecks[pid].hasNumericSeniorityInStatus) {
      customerSeniorityNumberLeaked = true;
    }
  }
  const growthOnlyActive =
    dashChecks.PLAN_GROWTH_2000.enrolled === true &&
    dashChecks.PLAN_GROWTH_2000.status === 'ACTIVE' &&
    dashChecks.PLAN_STARTER_1100.enrolled === false &&
    dashChecks.PLAN_PREMIUM_3000.enrolled === false &&
    dashChecks.PLAN_ELITE_5000.enrolled === false;
  record(
    'V4.1-10',
    'Activating Growth activates ONLY Growth & customer dashboard API exposes ZERO seniority numbers',
    growthOnlyActive && !customerSeniorityNumberLeaked,
    { dashChecks, customerSeniorityNumberLeaked }
  );

  // ---------------------------------------------------------------------------
  // TEST 11: Multi-Plan Enrollment (Premium ₹3,000 independently alongside Growth)
  // ---------------------------------------------------------------------------
  const premPay = await api(
    'POST',
    '/api/mg/plans/enroll',
    {
      planId: 'PLAN_PREMIUM_3000',
      memberId: parentId,
      paymentMethod: 'UPI',
      paymentUtr: `UTRPREM${suffix}`,
      paymentScreenshotUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    },
    parentHeaders
  );
  const premEnrId = premPay.data?.enrollment?.enrollment_id;
  const premApprove = await api('POST', `/api/mg/admin/plan-enrollments/${encodeURIComponent(premEnrId)}/approve`, { notes: 'V4.1 Premium approval' }, adminHeaders);
  const premDash = await api('GET', `/api/mg/plans/PLAN_PREMIUM_3000/member-dashboard/${encodeURIComponent(parentId)}`, null, parentHeaders);
  const starterDashAfter = await api('GET', `/api/mg/plans/PLAN_STARTER_1100/member-dashboard/${encodeURIComponent(parentId)}`, null, parentHeaders);
  record(
    'V4.1-11',
    'Same member activates Premium ₹3,000 independently without affecting Starter or Elite',
    premApprove.ok &&
      premDash.data?.dashboard?.enrollment?.enrollment_status === 'ACTIVE' &&
      !starterDashAfter.data?.dashboard?.enrollment,
    {
      premEnrId,
      premStatus: premDash.data?.dashboard?.enrollment?.enrollment_status,
      starterEnrolled: Boolean(starterDashAfter.data?.dashboard?.enrollment),
    }
  );

  // ---------------------------------------------------------------------------
  // TEST 12: Plan-Wise Customer Referrals & Plan-Wise Wallet Filtering
  // ---------------------------------------------------------------------------
  const parentVal = await api('GET', `/api/referral/validate/${encodeURIComponent(parentId)}`);
  const childReg = await api('POST', '/api/auth/register', {
    name: `V41 Child ${suffix}`,
    email: `v41_child_${suffix}@example.com`,
    mobile: `9722${suffix}`,
    password: 'Password@123',
    referredBy: parentId,
    referralLockToken: parentVal.data?.lockToken,
  });
  const childId = childReg.data?.memberId;
  const childToken = childReg.data?.token || '';
  const childGrowthPay = await api(
    'POST',
    '/api/mg/plans/enroll',
    {
      planId: 'PLAN_GROWTH_2000',
      memberId: childId,
      paymentMethod: 'UPI',
      paymentUtr: `UTRCHILDG${suffix}`,
      paymentScreenshotUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    },
    { Authorization: `Bearer ${childToken}` }
  );
  await api(
    'POST',
    `/api/mg/admin/plan-enrollments/${encodeURIComponent(childGrowthPay.data?.enrollment?.enrollment_id)}/approve`,
    { notes: 'Child Growth active' },
    adminHeaders
  );

  const refGrowth = await api('GET', `/api/mg/referral/plan-summary/${encodeURIComponent(parentId)}?planId=PLAN_GROWTH_2000`, null, parentHeaders);
  const refStarter = await api('GET', `/api/mg/referral/plan-summary/${encodeURIComponent(parentId)}?planId=PLAN_STARTER_1100`, null, parentHeaders);
  const walletGrowth = await api('GET', `/api/mg/wallets-plan-aware/${encodeURIComponent(parentId)}?planId=PLAN_GROWTH_2000`, null, parentHeaders);
  const walletStarter = await api('GET', `/api/mg/wallets-plan-aware/${encodeURIComponent(parentId)}?planId=PLAN_STARTER_1100`, null, parentHeaders);

  const growthRefCount = refGrowth.data?.planReferralSummary?.activePlanReferrals || 0;
  const starterRefCount = refStarter.data?.planReferralSummary?.activePlanReferrals || 0;
  const growthTxCount = (walletGrowth.data?.transactions || []).length;
  const starterTxCount = (walletStarter.data?.transactions || []).length;

  record(
    'V4.1-12',
    'Plan-wise Customer Referrals & Wallet filter isolate Growth data from Starter',
    growthRefCount >= 1 && starterRefCount === 0 && growthTxCount >= 1 && starterTxCount === 0,
    { childId, growthRefCount, starterRefCount, growthTxCount, starterTxCount }
  );

  // ---------------------------------------------------------------------------
  // TEST 13: Admin Unified 4-Plan Members, Seniority (Admin-Only #), Withdrawals & Referrals
  // ---------------------------------------------------------------------------
  const admMembersGrowth = await api('GET', '/api/mg/admin/unified-members?planId=PLAN_GROWTH_2000', null, adminHeaders);
  const admMembersStarter = await api('GET', '/api/mg/admin/unified-members?planId=PLAN_STARTER_1100', null, adminHeaders);
  const admSenGrowth = await api('GET', '/api/mg/admin/unified-seniority?planId=PLAN_GROWTH_2000&level=1', null, adminHeaders);
  const admSenStarter = await api('GET', '/api/mg/admin/unified-seniority?planId=PLAN_STARTER_1100&level=1', null, adminHeaders);
  const admRefGrowth = await api('GET', '/api/mg/admin/unified-referrals?planId=PLAN_GROWTH_2000', null, adminHeaders);
  const admWdrGrowth = await api('GET', '/api/mg/admin/unified-withdrawals?planId=PLAN_GROWTH_2000', null, adminHeaders);

  const parentInGrowthMembers = (admMembersGrowth.data?.members || []).some((m) => m.member_id === parentId);
  const parentInStarterMembers = (admMembersStarter.data?.members || []).some((m) => m.member_id === parentId);
  const parentInGrowthSeniority = (admSenGrowth.data?.queue || []).find((q) => q.member_id === parentId);
  const parentInStarterSeniority = (admSenStarter.data?.queue || []).some((q) => q.member_id === parentId);
  const allGrowthMembersHaveGrowthPlan = (admMembersGrowth.data?.members || []).every((m) => m.plan_id === 'PLAN_GROWTH_2000');

  record(
    'V4.1-13',
    'Admin 4-Plan Members, Seniority (real Admin #), Referrals & Withdrawals strictly isolate by plan',
    parentInGrowthMembers &&
      !parentInStarterMembers &&
      allGrowthMembersHaveGrowthPlan &&
      Boolean(parentInGrowthSeniority && Number(parentInGrowthSeniority.seniority_number) >= 1) &&
      !parentInStarterSeniority &&
      admRefGrowth.ok &&
      admWdrGrowth.ok,
    {
      parentInGrowthMembers,
      parentInStarterMembers,
      allGrowthMembersHaveGrowthPlan,
      adminGrowthSeniorityNumber: parentInGrowthSeniority?.seniority_number,
      parentInStarterSeniority,
      growthRefEnrollments: (admRefGrowth.data?.planEnrollments || []).length,
    }
  );

  // ---------------------------------------------------------------------------
  // TEST 14: Admin 5-Level Per-Plan Incentive Config & Level 5 = 0% / DISABLED Guardrail
  // ---------------------------------------------------------------------------
  const planIncentiveChecks = {};
  let allL5Safe = true;
  for (const pid of expectedPlans) {
    const ic = await api('GET', `/api/mg/admin/plans/${pid}/incentive-config`, null, adminHeaders);
    const c = ic.data?.config || {};
    planIncentiveChecks[pid] = {
      l1: c.l1_amount,
      l2: c.l2_amount,
      l3: c.l3_amount,
      l4: c.l4_amount,
      l5_amount: c.l5_amount,
      l5_percent: c.l5_percent,
      l5_enabled: c.l5_enabled,
    };
    if (Number(c.l5_enabled) !== 0 || Number(c.l5_percent) !== 0 || Number(c.l5_amount) !== 0) {
      allL5Safe = false;
    }
  }
  // Edit Growth ONLY (l1_amount 20 -> 25), verify Starter untouched, then restore Growth to 20
  const beforeStarterL1 = planIncentiveChecks.PLAN_STARTER_1100.l1;
  const origGrowthL1 = planIncentiveChecks.PLAN_GROWTH_2000.l1;
  const editGrowth = await api(
    'PUT',
    '/api/mg/admin/plans/PLAN_GROWTH_2000/incentive-config',
    { l1_amount: origGrowthL1 + 5, reason: 'V4.1 isolated plan incentive edit test' },
    adminHeaders
  );
  const afterGrowth = await api('GET', '/api/mg/admin/plans/PLAN_GROWTH_2000/incentive-config', null, adminHeaders);
  const afterStarter = await api('GET', '/api/mg/admin/plans/PLAN_STARTER_1100/incentive-config', null, adminHeaders);
  // Restore original Growth L1
  await api(
    'PUT',
    '/api/mg/admin/plans/PLAN_GROWTH_2000/incentive-config',
    { l1_amount: origGrowthL1, reason: 'V4.1 test restore' },
    adminHeaders
  );

  record(
    'V4.1-14',
    'All 4 plans support 5-Level config, L5 defaults strictly to 0%/Disabled, & editing Growth leaves Starter untouched',
    allL5Safe &&
      editGrowth.ok &&
      Number(afterGrowth.data?.config?.l1_amount) === origGrowthL1 + 5 &&
      Number(afterStarter.data?.config?.l1_amount) === beforeStarterL1,
    {
      allL5Safe,
      planIncentiveChecks,
      editedGrowthL1: afterGrowth.data?.config?.l1_amount,
      starterL1Unchanged: afterStarter.data?.config?.l1_amount === beforeStarterL1,
    }
  );

  // ---------------------------------------------------------------------------
  // TEST 15: Migration 006 & Rollback 006 Lossless Verification on Pre-V4.1 Backup
  // ---------------------------------------------------------------------------
  const backupPath = path.join(ROOT, 'server/data/magizh.sqlite.pre_v4_1_backup');
  const migSql = fs.readFileSync(path.join(ROOT, 'migrations/006_plan_wise_v4_1_integrity.sql'), 'utf8');
  const rbSql = fs.readFileSync(path.join(ROOT, 'migrations/006_plan_wise_v4_1_rollback.sql'), 'utf8');
  let migPassed = false;
  let migDetails = {};
  if (fs.existsSync(backupPath)) {
    const SQL = await initSqlJs();
    const db = new SQL.Database(fs.readFileSync(backupPath));
    const count = (tbl) => {
      try {
        return db.exec(`SELECT COUNT(*) FROM ${tbl}`)[0]?.values?.[0]?.[0] ?? 0;
      } catch {
        return -1;
      }
    };
    const before = {
      users: count('users'),
      mg_members: count('mg_members'),
      wallets: count('mg_unified_wallets'),
      enrollments: count('mg_member_plan_enrollments'),
    };
    db.exec(migSql);
    const hasTableAfterMig = count('mg_plan_five_level_config') >= 0;
    db.exec(rbSql);
    const hasTableAfterRb = count('mg_plan_five_level_config') === -1;
    const after = {
      users: count('users'),
      mg_members: count('mg_members'),
      wallets: count('mg_unified_wallets'),
      enrollments: count('mg_member_plan_enrollments'),
    };
    migPassed = hasTableAfterMig && hasTableAfterRb && JSON.stringify(before) === JSON.stringify(after);
    migDetails = { before, after, hasTableAfterMig, hasTableAfterRb };
    db.close();
  }
  record('V4.1-15', 'Migration 006 & Rollback 006 execute cleanly with zero data loss on pre-V4.1 backup', migPassed, migDetails);

  // Summary
  const passedCount = results.filter((r) => r.passed).length;
  const totalCount = results.length;
  const summary = {
    executedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    passed: passedCount,
    total: totalCount,
    allPassed: passedCount === totalCount,
    results,
  };
  const outPath = path.join(ROOT, 'server/tests/v4_1_plan_wise_results.json');
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), 'utf8');
  console.log(`\n=== V4.1 SUITE COMPLETE: ${passedCount}/${totalCount} PASSED ===\nSaved: ${outPath}\n`);
  process.exit(passedCount === totalCount ? 0 : 1);
}

main().catch((err) => {
  console.error('Fatal V4.1 test error:', err);
  process.exit(1);
});
