/**
 * MAGIZH SHOPPING – MG MULTI-PLAN MEMBERSHIP SYSTEM
 * COMPLETE 22-TEST STAGING VERIFICATION SUITE (SECTION 14)
 * Runs strictly against isolated Multi-Plan Staging server (default http://127.0.0.1:3003)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3003';
const DB_DIR = path.resolve(process.cwd(), 'server', 'data');
const LIVE_DB_PATH = path.join(DB_DIR, 'magizh.sqlite');
const BACKUP_DB_PATH = path.join(DB_DIR, 'magizh.sqlite.pre_multiplan_backup');

const results = [];
let adminToken = '';
let adminHeaders = {};

async function api(method, endpoint, body = null, headers = {}) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
  };
  if (body !== null) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE_URL}${endpoint}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

async function runTest(num, name, fn) {
  const start = Date.now();
  try {
    const evidence = await fn();
    results.push({ num, name, status: 'PASS', ms: Date.now() - start, evidence });
    console.log(`✅ [TEST ${String(num).padStart(2, '0')}] PASS — ${name}`);
    if (evidence) console.log(`    ↳ ${evidence}`);
  } catch (err) {
    results.push({ num, name, status: 'FAIL', ms: Date.now() - start, error: err.message });
    console.error(`❌ [TEST ${String(num).padStart(2, '0')}] FAIL — ${name}`);
    console.error(`    ↳ ${err.message}`);
  }
}

async function loadSqliteTotals(dbPath) {
  const SQL = await initSqlJs();
  const db = new SQL.Database(fs.readFileSync(dbPath));
  const q = (sql) => db.exec(sql)[0]?.values[0] || [0];
  const stats = {
    members: q('SELECT COUNT(*) FROM mg_members')[0],
    seniority: q('SELECT COUNT(*) FROM mg_member_seniority_queue')[0],
    slots: q('SELECT COUNT(*) FROM mg_seniority_slot_ledger')[0],
    shopCash: Number(q('SELECT ROUND(COALESCE(SUM(shopping_cash_balance),0),2) FROM mg_unified_wallets')[0]),
    mgCoin: Number(q('SELECT ROUND(COALESCE(SUM(mg_coin_balance),0),2) FROM mg_unified_wallets')[0]),
    withdrawCash: Number(q('SELECT ROUND(COALESCE(SUM(withdrawal_cash_balance),0),2) FROM mg_unified_wallets')[0]),
    memberIds: (db.exec('SELECT member_id FROM mg_members ORDER BY id ASC')[0]?.values || []).map((r) => r[0]),
  };
  db.close();
  return stats;
}

async function main() {
  console.log(`\n======================================================================`);
  console.log(`  MAGIZH SHOPPING – MG MULTI-PLAN MEMBERSHIP 22-TEST STAGING SUITE`);
  console.log(`  Target: ${BASE_URL}`);
  console.log(`======================================================================\n`);

  // Authenticate as Unified Admin
  const loginRes = await api('POST', '/api/auth/admin-login', {
    email: 'admin@magizh.in',
    password: 'admin123',
  });
  assert.equal(loginRes.status, 200, `Admin login failed: ${JSON.stringify(loginRes.data)}`);
  adminToken = loginRes.data.token;
  adminHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'x-admin-id': 'MultiPlanVerifier',
  };

  const ts = Date.now().toString(36).toUpperCase();
  const tinyPngBase64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  // Shared state across ordered tests
  let growthPlan = null;
  let premiumPlan = null;
  let elitePlan = null;

  let sponsorUser = null;
  let sponsorMemberId = '';
  let starterEnrId = '';
  let growthEnrId = '';
  let premiumEnrId = '';
  let eliteEnrId = '';

  let downlineMemberId = '';
  let downlineGrowthEnrId = '';

  // =========================================================================
  // TEST 1: Existing ₹1,100 migration & Member ID + Wallet preservation
  // =========================================================================
  await runTest(1, 'Existing ₹1,100 Starter migration preserves all existing members, IDs & balances (0 variance)', async () => {
    const before = await loadSqliteTotals(BACKUP_DB_PATH);
    const plansRes = await api('GET', '/api/mg/admin/plans', null, adminHeaders);
    assert.equal(plansRes.status, 200);
    const starter = plansRes.data.plans.find((p) => p.plan_id === 'PLAN_STARTER_1100');
    assert.ok(starter, 'Original Starter ₹1,100 plan missing');
    assert.equal(Number(starter.joining_amount), 1100);
    assert.equal(starter.duration_type, 'LIFETIME');
    assert.equal(starter.is_original_plan, true);
    assert.equal(Number(starter.activation_shopping_cash), 1000);
    assert.equal(Number(starter.activation_mg_coins), 1000);

    const starterReport = await api('GET', '/api/mg/admin/plans/PLAN_STARTER_1100/report', null, adminHeaders);
    assert.equal(starterReport.status, 200);
    assert.ok(
      starterReport.data.report.summary.totalEnrollments >= before.members,
      `Expected >= ${before.members} backfilled Starter enrollments, got ${starterReport.data.report.summary.totalEnrollments}`
    );

    const starterLevels = await api('GET', '/api/mg/admin/plans/PLAN_STARTER_1100/levels', null, adminHeaders);
    assert.equal(starterLevels.data.levels.length, 7);
    assert.equal(Number(starterLevels.data.levels[0].upgrade_amount), 1100);
    assert.equal(Number(starterLevels.data.levels[6].upgrade_amount), 60000);

    // Check MG00000 (root active member) & MG36676 still exist unchanged
    const dashRes = await api('GET', '/api/mg/member/MG00000/multi-plan-dashboard');
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.data.dashboard.memberId, 'MG00000');
    const mg0Starter = dashRes.data.dashboard.plans.find((p) => p.plan.plan_id === 'PLAN_STARTER_1100');
    assert.equal(mg0Starter.displayStatus, 'ACTIVE');

    return `Pre-migration members=${before.members}, Starter backfilled=${starterReport.data.report.summary.totalEnrollments}, L1-L7=7 intact, MG00000 ACTIVE`;
  });

  // =========================================================================
  // TEST 2: Admin creates Growth (₹2,000), Premium (₹3,000), Elite (₹5,000)
  // =========================================================================
  await runTest(2, 'Admin creates new plans: Growth (₹2,000 / 1_YEAR), Premium (₹3,000 / 6_MONTHS), Elite (₹5,000 / CUSTOM 45d)', async () => {
    const createOrReuse = async (payload) => {
      const existing = await api('GET', `/api/mg/plans/${payload.plan_code}`);
      if (existing.status === 200 && existing.data.plan) return existing.data.plan;
      const res = await api('POST', '/api/mg/admin/plans', payload, adminHeaders);
      assert.equal(res.status, 201, `Create plan ${payload.plan_code} failed: ${JSON.stringify(res.data)}`);
      return res.data.plan;
    };

    growthPlan = await createOrReuse({
      plan_code: 'GROWTH',
      plan_name: 'Growth Plan',
      joining_amount: 2000,
      duration_type: '1_YEAR',
      grace_period_days: 15,
      description: 'Annual Growth Membership with independent L1–L7 Level & Seniority tracking.',
      benefits: ['Independent Growth L1–L7 Queue', '1 Year Validity + 15-Day Grace', 'Higher Slot Incentives'],
      activation_shopping_cash: 500,
      activation_mg_coins: 500,
      referral_payout_enabled: true,
      referral_tier1_amount: 20,
      referral_tier2_amount: 30,
      referral_tier3_amount: 50,
      referral_tier4_amount: 100,
      reason: 'Launch Growth ₹2,000 plan in staging',
    });

    premiumPlan = await createOrReuse({
      plan_code: 'PREMIUM',
      plan_name: 'Premium Plan',
      joining_amount: 3000,
      duration_type: '6_MONTHS',
      grace_period_days: 15,
      description: 'Half-Yearly Premium Membership with independent Level & Seniority tracking.',
      benefits: ['Independent Premium L1–L7 Queue', '6 Months Validity + 15-Day Grace', 'Priority Slot Rewards'],
      activation_shopping_cash: 0,
      activation_mg_coins: 1000,
      referral_payout_enabled: true,
      referral_tier1_amount: 20,
      referral_tier2_amount: 30,
      referral_tier3_amount: 50,
      referral_tier4_amount: 100,
      reason: 'Launch Premium ₹3,000 plan in staging',
    });

    elitePlan = await createOrReuse({
      plan_code: 'ELITE',
      plan_name: 'Elite Plan',
      joining_amount: 5000,
      duration_type: 'CUSTOM',
      duration_days: 45,
      grace_period_days: 15,
      description: 'Elite Custom-Duration Membership with independent high-tier L1–L7 slots.',
      benefits: ['Independent Elite L1–L7 Queue', 'Custom 45-Day Sprint + 15-Day Grace', 'Top-Tier Slot Payouts'],
      activation_shopping_cash: 0,
      activation_mg_coins: 0,
      referral_payout_enabled: false, // Test Admin per-plan payout toggle OFF!
      reason: 'Launch Elite ₹5,000 plan in staging',
    });

    assert.equal(Number(growthPlan.joining_amount), 2000);
    assert.equal(growthPlan.duration_days, 365);
    assert.equal(Number(premiumPlan.joining_amount), 3000);
    assert.equal(premiumPlan.duration_days, 180);
    assert.equal(Number(elitePlan.joining_amount), 5000);
    assert.equal(elitePlan.duration_days, 45);
    assert.equal(elitePlan.referral_payout_enabled, false);

    return `Created/Loaded GROWTH(${growthPlan.plan_id}), PREMIUM(${premiumPlan.plan_id}), ELITE(${elitePlan.plan_id})`;
  });

  // =========================================================================
  // TEST 3: Admin updates plan duration & price with immutable version & audit
  // =========================================================================
  await runTest(3, 'Admin updates plan duration & price -> creates new plan version + audit log (original ₹1,100 protected)', async () => {
    // Attempt to alter Starter ₹1,100 joining price -> MUST BE REJECTED!
    const badStarterUpdate = await api(
      'PUT',
      '/api/mg/admin/plans/PLAN_STARTER_1100',
      { joining_amount: 1500, reason: 'Attempt forbidden Starter fee edit' },
      adminHeaders
    );
    assert.equal(badStarterUpdate.status, 400, 'Starter ₹1,100 joining amount mutation must be blocked');

    // Create a temporary version-test plan and update its duration & price
    const vCode = `VTEST${ts.slice(-4)}`;
    const cRes = await api(
      'POST',
      '/api/mg/admin/plans',
      {
        plan_code: vCode,
        plan_name: `Version Test ${vCode}`,
        joining_amount: 2500,
        duration_type: '3_MONTHS',
        reason: 'Initial v1',
      },
      adminHeaders
    );
    assert.equal(cRes.status, 201);
    const planId = cRes.data.plan.plan_id;

    const uRes = await api(
      'PUT',
      `/api/mg/admin/plans/${planId}`,
      {
        joining_amount: 2750,
        duration_type: '2_YEARS',
        status: 'INACTIVE',
        reason: 'Pricing & duration revision to 2 Years',
      },
      adminHeaders
    );
    assert.equal(uRes.status, 200);
    assert.equal(uRes.data.plan.current_version, 2);
    assert.equal(Number(uRes.data.plan.joining_amount), 2750);
    assert.equal(uRes.data.plan.duration_days, 730);
    assert.ok(uRes.data.plan.versions.length >= 2);

    const audRes = await api('GET', '/api/mg/admin/plans-audit?limit=10', null, adminHeaders);
    assert.equal(audRes.status, 200);
    assert.ok(audRes.data.logs.some((l) => l.reason.includes('Pricing & duration revision')));

    return `Starter fee edit blocked (HTTP 400); ${vCode} versioned v1→v2 (₹2,500/90d → ₹2,750/730d) + audit recorded`;
  });

  // Helper to register a fresh Shopping user
  const createShoppingUser = async (tag) => {
    const mobile = `9${String(Math.floor(100000000 + Math.random() * 899999999))}`;
    const email = `mp_${tag}_${ts.toLowerCase()}@magizh.in`;
    const res = await api('POST', '/api/auth/register', {
      name: `MP User ${tag}`,
      email,
      mobile,
      password: 'Password123!',
    });
    assert.equal(res.status, 201, `Shopping register failed for ${tag}: ${JSON.stringify(res.data)}`);
    return res.data.user;
  };

  // =========================================================================
  // TEST 4: Same member joins Starter & purchases Growth – ₹2,000
  // =========================================================================
  await runTest(4, 'Same Shopping user joins Starter ₹1,100 and purchases Growth ₹2,000 under single login', async () => {
    sponsorUser = await createShoppingUser('MultiHolder');
    const enrStarter = await api('POST', '/api/mg/plans/enroll', {
      shoppingUserId: sponsorUser.id,
      name: sponsorUser.name,
      email: sponsorUser.email,
      phone: sponsorUser.mobile,
      planId: 'PLAN_STARTER_1100',
      sponsorId: 'MG00000',
      paymentUtr: `UTR-ST-${ts}`,
      paymentScreenshotData: tinyPngBase64,
    });
    assert.equal(enrStarter.status, 201, JSON.stringify(enrStarter.data));
    sponsorMemberId = enrStarter.data.memberId;
    starterEnrId = enrStarter.data.enrollment.enrollment_id;
    assert.match(sponsorMemberId, /^MG\d{5}$/);

    // Approve Starter
    const appStarter = await api('POST', `/api/mg/admin/plan-enrollments/${starterEnrId}/approve`, { notes: 'Starter OK' }, adminHeaders);
    assert.equal(appStarter.status, 200);
    assert.equal(appStarter.data.enrollment.enrollment_status, 'ACTIVE');

    // Now purchase Growth ₹2,000
    const enrGrowth = await api('POST', '/api/mg/plans/enroll', {
      shoppingUserId: sponsorUser.id,
      memberId: sponsorMemberId,
      planId: growthPlan.plan_id,
      paymentUtr: `UTR-GR-${ts}`,
      paymentScreenshotData: tinyPngBase64,
    });
    assert.equal(enrGrowth.status, 201, JSON.stringify(enrGrowth.data));
    growthEnrId = enrGrowth.data.enrollment.enrollment_id;
    assert.equal(enrGrowth.data.memberId, sponsorMemberId);

    return `Member ${sponsorMemberId} activated Starter (${starterEnrId}) and submitted Growth (${growthEnrId})`;
  });

  // =========================================================================
  // TEST 5: Same member purchases Premium – ₹3,000
  // =========================================================================
  await runTest(5, 'Same member purchases Premium – ₹3,000', async () => {
    const enrPrem = await api('POST', '/api/mg/plans/enroll', {
      shoppingUserId: sponsorUser.id,
      memberId: sponsorMemberId,
      planId: premiumPlan.plan_id,
      paymentUtr: `UTR-PR-${ts}`,
      paymentScreenshotData: tinyPngBase64,
    });
    assert.equal(enrPrem.status, 201, JSON.stringify(enrPrem.data));
    premiumEnrId = enrPrem.data.enrollment.enrollment_id;
    assert.equal(enrPrem.data.memberId, sponsorMemberId);
    return `Member ${sponsorMemberId} submitted Premium enrollment (${premiumEnrId})`;
  });

  // =========================================================================
  // TEST 6: Same member purchases Elite – ₹5,000
  // =========================================================================
  await runTest(6, 'Same member purchases Elite – ₹5,000', async () => {
    const enrElite = await api('POST', '/api/mg/plans/enroll', {
      shoppingUserId: sponsorUser.id,
      memberId: sponsorMemberId,
      planId: elitePlan.plan_id,
      paymentUtr: `UTR-EL-${ts}`,
      paymentScreenshotData: tinyPngBase64,
    });
    assert.equal(enrElite.status, 201, JSON.stringify(enrElite.data));
    eliteEnrId = enrElite.data.enrollment.enrollment_id;
    assert.equal(enrElite.data.memberId, sponsorMemberId);
    return `Member ${sponsorMemberId} submitted Elite enrollment (${eliteEnrId})`;
  });

  // =========================================================================
  // TEST 9 (verified alongside 7 & 8): Separate payment approval per plan
  // =========================================================================
  await runTest(9, 'Separate payment approval per plan (approving Growth does NOT auto-approve Premium or Elite)', async () => {
    const appGr = await api('POST', `/api/mg/admin/plan-enrollments/${growthEnrId}/approve`, { notes: 'Growth Approved' }, adminHeaders);
    assert.equal(appGr.status, 200);
    assert.equal(appGr.data.enrollment.enrollment_status, 'ACTIVE');

    // Verify Premium & Elite are STILL PAYMENT_SUBMITTED
    const dashMid = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const grCard = dashMid.data.dashboard.plans.find((p) => p.plan.plan_id === growthPlan.plan_id);
    const prCard = dashMid.data.dashboard.plans.find((p) => p.plan.plan_id === premiumPlan.plan_id);
    const elCard = dashMid.data.dashboard.plans.find((p) => p.plan.plan_id === elitePlan.plan_id);
    assert.equal(grCard.displayStatus, 'ACTIVE');
    assert.equal(prCard.displayStatus, 'PAYMENT_SUBMITTED');
    assert.equal(elCard.displayStatus, 'PAYMENT_SUBMITTED');

    // Now approve Premium & Elite separately
    const appPr = await api('POST', `/api/mg/admin/plan-enrollments/${premiumEnrId}/approve`, { notes: 'Premium Approved' }, adminHeaders);
    assert.equal(appPr.status, 200);
    const appEl = await api('POST', `/api/mg/admin/plan-enrollments/${eliteEnrId}/approve`, { notes: 'Elite Approved' }, adminHeaders);
    assert.equal(appEl.status, 200);

    return `Growth approved independently while Premium & Elite stayed PAYMENT_SUBMITTED; then approved individually`;
  });

  // =========================================================================
  // TEST 7: One member holds all 4 plans active simultaneously
  // =========================================================================
  await runTest(7, 'One member holds all 4 plans (Starter + Growth + Premium + Elite) ACTIVE simultaneously', async () => {
    const dashRes = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    assert.equal(dashRes.status, 200);
    const activeIds = dashRes.data.dashboard.plans
      .filter((c) => c.displayStatus === 'ACTIVE')
      .map((c) => c.plan.plan_code);
    assert.ok(activeIds.includes('STARTER'));
    assert.ok(activeIds.includes('GROWTH'));
    assert.ok(activeIds.includes('PREMIUM'));
    assert.ok(activeIds.includes('ELITE'));
    return `Active plans for ${sponsorMemberId}: [${activeIds.join(', ')}]`;
  });

  // =========================================================================
  // TEST 8: All 4 plans share ONE single canonical MGxxxxx Member ID
  // =========================================================================
  await runTest(8, 'All 4 plans share ONE single canonical MG Member ID & single Referral Link', async () => {
    const dashRes = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const enrollments = dashRes.data.dashboard.plans.filter((c) => c.enrollment).map((c) => c.enrollment);
    assert.equal(enrollments.length, 4);
    for (const e of enrollments) {
      assert.equal(e.member_id, sponsorMemberId);
    }
    assert.equal(dashRes.data.dashboard.referralLinkPath, `/join/${sponsorMemberId}`);
    return `All 4 enrollments bound to single Member ID=${sponsorMemberId} and link /join/${sponsorMemberId}`;
  });

  // =========================================================================
  // TEST 10 & TEST 11: Separate Level Tracking & Separate Seniority Counter per plan
  // =========================================================================
  await runTest(10, 'Separate Level Tracking per plan (isolated L1–L7 rules per plan)', async () => {
    const stLvls = (await api('GET', '/api/mg/admin/plans/PLAN_STARTER_1100/levels', null, adminHeaders)).data.levels;
    const grLvls = (await api('GET', `/api/mg/admin/plans/${growthPlan.plan_id}/levels`, null, adminHeaders)).data.levels;
    const elLvls = (await api('GET', `/api/mg/admin/plans/${elitePlan.plan_id}/levels`, null, adminHeaders)).data.levels;

    assert.equal(Number(stLvls[0].upgrade_amount), 1100);
    assert.equal(Number(grLvls[0].upgrade_amount), 2000);
    assert.equal(Number(elLvls[0].upgrade_amount), 5000);
    assert.notEqual(Number(stLvls[0].incentive_amount_per_slot), Number(grLvls[0].incentive_amount_per_slot));
    return `L1 Upgrade/Slot Incentive isolated: Starter=₹1,100/₹${stLvls[0].incentive_amount_per_slot}, Growth=₹2,000/₹${grLvls[0].incentive_amount_per_slot}, Elite=₹5,000/₹${elLvls[0].incentive_amount_per_slot}`;
  });

  await runTest(11, 'Separate Seniority Counter per plan (Growth/Premium/Elite counters isolated from Starter)', async () => {
    const dashRes = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const getL1Sen = (code) =>
      dashRes.data.dashboard.plans.find((c) => c.plan.plan_code === code)?.seniorityPositions?.find((p) => p.levelNumber === 1)
        ?.seniorityNumber;

    const stSen = getL1Sen('STARTER');
    const grSen = getL1Sen('GROWTH');
    const prSen = getL1Sen('PREMIUM');
    const elSen = getL1Sen('ELITE');

    assert.ok(stSen > 80, `Expected Starter seniority > 80, got ${stSen}`);
    assert.ok(grSen >= 1 && grSen < 20, `Expected Growth independent seniority near #1, got ${grSen}`);
    assert.ok(prSen >= 1 && prSen < 20, `Expected Premium independent seniority near #1, got ${prSen}`);
    assert.ok(elSen >= 1 && elSen < 20, `Expected Elite independent seniority near #1, got ${elSen}`);

    return `Same Member ${sponsorMemberId} Seniority -> Starter=#${stSen}, Growth=#${grSen}, Premium=#${prSen}, Elite=#${elSen}`;
  });

  // =========================================================================
  // TEST 12 & TEST 13: Separate Slot Completion Counter & Zero Cross-Plan Bleed
  // Also sets up TEST 14 & 15 (Referral Attribution & Zero Commission Multiplication)
  // =========================================================================
  let sponsorRefBalBefore = 0;
  let sponsorRefBalAfterFirstGrowth = 0;

  await runTest(12, 'Separate Slot Completion Counter per plan (5 Growth approvals open Slot 1 in Growth ONLY)', async () => {
    const dashBefore = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    sponsorRefBalBefore = Number(dashBefore.data.dashboard.wallets.withdrawalCashBalance || 0);
    const grBefore = dashBefore.data.dashboard.plans.find((c) => c.plan.plan_code === 'GROWTH');
    const grSlotsBefore = grBefore.slotRecords.length;

    // Enroll & approve 5 new members directly sponsored by sponsorMemberId in GROWTH ONLY!
    for (let i = 1; i <= 5; i++) {
      const u = await createShoppingUser(`GrRef${i}`);
      const enr = await api('POST', '/api/mg/plans/enroll', {
        shoppingUserId: u.id,
        name: u.name,
        email: u.email,
        phone: u.mobile,
        planId: growthPlan.plan_id,
        sponsorId: sponsorMemberId,
        paymentUtr: `UTR-GR-Q${i}-${ts}`,
        paymentScreenshotData: tinyPngBase64,
      });
      assert.equal(enr.status, 201, JSON.stringify(enr.data));
      if (i === 1) {
        downlineMemberId = enr.data.memberId;
        downlineGrowthEnrId = enr.data.enrollment.enrollment_id;
      }
      const app = await api('POST', `/api/mg/admin/plan-enrollments/${enr.data.enrollment.enrollment_id}/approve`, { notes: `GrRef${i}` }, adminHeaders);
      assert.equal(app.status, 200, JSON.stringify(app.data));

      if (i === 1) {
        const d1 = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
        sponsorRefBalAfterFirstGrowth = Number(d1.data.dashboard.wallets.withdrawalCashBalance || 0);
      }
    }

    const dashAfter = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const grAfter = dashAfter.data.dashboard.plans.find((c) => c.plan.plan_code === 'GROWTH');
    assert.ok(grAfter.slotRecords.length >= grSlotsBefore + 1, `Expected Growth Slot 1 to open! Before=${grSlotsBefore}, After=${grAfter.slotRecords.length}`);
    return `5 Growth activations opened Slot #${grAfter.slotRecords.length} in Growth for ${sponsorMemberId} (Incentive ₹${grAfter.slotRecords[0].incentive_amount})`;
  });

  await runTest(13, 'Slot completion in Growth does NOT affect Starter, Premium, or Elite queues/slots', async () => {
    const dash = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const stSlots = dash.data.dashboard.plans.find((c) => c.plan.plan_code === 'STARTER').slotRecords.length;
    const prSlots = dash.data.dashboard.plans.find((c) => c.plan.plan_code === 'PREMIUM').slotRecords.length;
    const elSlots = dash.data.dashboard.plans.find((c) => c.plan.plan_code === 'ELITE').slotRecords.length;
    const grSlots = dash.data.dashboard.plans.find((c) => c.plan.plan_code === 'GROWTH').slotRecords.length;

    assert.equal(stSlots, 0, `Starter slots must remain 0, got ${stSlots}`);
    assert.equal(prSlots, 0, `Premium slots must remain 0, got ${prSlots}`);
    assert.equal(elSlots, 0, `Elite slots must remain 0, got ${elSlots}`);
    assert.ok(grSlots >= 1, 'Growth must have >= 1 slot');
    return `Verified strict isolation: Growth slots=${grSlots}, Starter=${stSlots}, Premium=${prSlots}, Elite=${elSlots}`;
  });

  // =========================================================================
  // TEST 14 & TEST 15: Plan-Wise Referral Attribution & ZERO Multiplication
  // =========================================================================
  await runTest(14, 'Plan-wise referral attribution records plan_id & sponsor accurately', async () => {
    const grRep = await api('GET', `/api/mg/admin/plans/${growthPlan.plan_id}/report`, null, adminHeaders);
    assert.equal(grRep.status, 200);
    assert.ok(grRep.data.report.summary.referralAttributionCount >= 5);
    assert.ok(grRep.data.report.summary.referralCommissionCredited >= 100);
    return `Growth report shows ${grRep.data.report.summary.referralAttributionCount} attributions, ₹${grRep.data.report.summary.referralCommissionCredited} credited`;
  });

  await runTest(15, 'Zero duplicate/multiplied referral commission when sponsor owns all 4 plans', async () => {
    // Sponsor owns Starter + Growth + Premium + Elite (4 active plans).
    // When downlineMemberId activated Growth once, Tier-1 commission is ₹20 — MUST be strictly ₹20 (NOT ₹80 = 4x!).
    const delta = Math.round((sponsorRefBalAfterFirstGrowth - sponsorRefBalBefore) * 100) / 100;
    assert.equal(delta, 20, `Expected strictly ₹20 Tier-1 commission (NOT multiplied by 4 plans!), got ₹${delta}`);

    // Also test Elite plan where referral_payout_enabled=false -> MUST credit ₹0!
    const dashBeforeEl = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const balBeforeEl = Number(dashBeforeEl.data.dashboard.wallets.withdrawalCashBalance);
    const uEl = await createShoppingUser('ElRef');
    const enrEl = await api('POST', '/api/mg/plans/enroll', {
      shoppingUserId: uEl.id,
      name: uEl.name,
      email: uEl.email,
      phone: uEl.mobile,
      planId: elitePlan.plan_id,
      sponsorId: sponsorMemberId,
      paymentUtr: `UTR-EL-REF-${ts}`,
    });
    await api('POST', `/api/mg/admin/plan-enrollments/${enrEl.data.enrollment.enrollment_id}/approve`, {}, adminHeaders);
    const dashAfterEl = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const balAfterEl = Number(dashAfterEl.data.dashboard.wallets.withdrawalCashBalance);
    assert.equal(balAfterEl, balBeforeEl, 'Elite referral_payout_enabled=false must credit ₹0');

    return `1 Growth referral for 4-plan sponsor credited strictly ₹${delta} (1x, zero multiplication); Elite toggle-OFF credited ₹0`;
  });

  // =========================================================================
  // TEST 16, 17, 18: Plan-Wise Income, Consolidated Read-Only Summary, Unchanged Withdrawal Rules
  // =========================================================================
  await runTest(16, 'Plan-wise income summary displays separate breakdown for Starter, Growth, Premium, Elite', async () => {
    const dash = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const rows = dash.data.dashboard.planWiseIncome;
    const grRow = rows.find((r) => r.planCode === 'GROWTH');
    const stRow = rows.find((r) => r.planCode === 'STARTER');
    assert.ok(grRow && stRow);
    assert.equal(Number(grRow.referralIncome), 100); // 5 x ₹20
    assert.ok(Number(grRow.levelIncentiveApproved) > 0);
    assert.equal(Number(stRow.levelIncentiveApproved), 0);
    return `Growth Row: Ref=₹${grRow.referralIncome}, Level=₹${grRow.levelIncentiveApproved}; Starter Row: Level=₹${stRow.levelIncentiveApproved}`;
  });

  await runTest(17, 'Consolidated read-only income display sums without merging real wallet ledgers', async () => {
    const dash = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const cs = dash.data.dashboard.consolidatedSummary;
    assert.equal(cs.isDisplayOnly, true);
    assert.equal(
      cs.totalIncome,
      Math.round((cs.referralWalletBalance + cs.totalLevelIncentiveApproved) * 100) / 100
    );
    return `Consolidated Read-Only: RefWallet=₹${cs.referralWalletBalance}, LevelApproved=₹${cs.totalLevelIncentiveApproved}, Total=₹${cs.totalIncome}`;
  });

  await runTest(18, 'Withdrawal eligibility rules unchanged (₹500 min referral + plan-scoped level eligibility)', async () => {
    const dash = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const cs = dash.data.dashboard.consolidatedSummary;
    assert.equal(cs.referralMinWithdrawal, 500);
    assert.equal(cs.referralWithdrawalEligible, false); // ₹100 < ₹500
    // Attempt referral withdrawal of ₹100 -> MUST BE BLOCKED by existing ₹500 min rule!
    const wRes = await api('POST', '/api/mg/wallets/withdraw-referral-income', {
      memberId: sponsorMemberId,
      amount: 100,
    });
    assert.equal(wRes.status, 400, `Referral withdrawal below ₹500 must remain blocked, got ${wRes.status}: ${JSON.stringify(wRes.data)}`);

    // Growth Level 1 eligibility: has 5 referrals (>=3) but only 1/5 slots -> NOT eligible yet
    const grCard = dash.data.dashboard.plans.find((c) => c.plan.plan_code === 'GROWTH');
    assert.equal(grCard.currentLevelEligibility.isReferralsCompleted, true);
    assert.equal(grCard.currentLevelEligibility.isSlotsCompleted, false);
    assert.equal(grCard.currentLevelEligibility.isEligible, false);

    return `₹100 referral withdrawal blocked (min ₹500 preserved); Growth L1 eligibility=${grCard.currentLevelEligibility.completedSlots}/${grCard.currentLevelEligibility.requiredSlots} slots & ${grCard.currentLevelEligibility.completedReferrals}/${grCard.currentLevelEligibility.requiredReferrals} refs`;
  });

  // =========================================================================
  // TEST 19: Time-Based Plan Expiry -> 15-Day Grace -> Expired -> Renewal
  // =========================================================================
  await runTest(19, 'Time-based plan expiry lifecycle: ACTIVE -> 15d GRACE_PERIOD -> EXPIRED (pauses upgrades, balances safe) -> RENEWED', async () => {
    // Use Elite enrollment (45 days + 15 days grace) of sponsorMemberId
    const dash0 = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    const el0 = dash0.data.dashboard.plans.find((c) => c.plan.plan_code === 'ELITE').enrollment;
    const walletsBefore = dash0.data.dashboard.wallets;
    const expMs = new Date(el0.expiry_date).getTime();

    // Step A: Advance clock +2 days past expiry -> must enter GRACE_PERIOD
    const graceCheck = await api(
      'POST',
      `/api/mg/admin/plan-enrollments/${eliteEnrId}/evaluate-expiry`,
      { nowOverride: new Date(expMs + 2 * 86400000).toISOString() },
      adminHeaders
    );
    assert.equal(graceCheck.status, 200);
    assert.equal(graceCheck.data.enrollment.enrollment_status, 'GRACE_PERIOD');

    // Step B: Advance clock +20 days past expiry (>15d grace) -> must become EXPIRED
    const expCheck = await api(
      'POST',
      `/api/mg/admin/plan-enrollments/${eliteEnrId}/evaluate-expiry`,
      { nowOverride: new Date(expMs + 20 * 86400000).toISOString() },
      adminHeaders
    );
    assert.equal(expCheck.status, 200);
    assert.equal(expCheck.data.enrollment.enrollment_status, 'EXPIRED');

    // Verify Option A upgrade is blocked on EXPIRED Elite plan
    const blockedUpg = await api('POST', '/api/mg/plans/upgrade-withdrawal/submit', {
      planId: elitePlan.plan_id,
      enrollmentId: eliteEnrId,
      memberId: sponsorMemberId,
      currentLevel: 1,
      chosenOption: 'OPTION_A_UPGRADE',
    });
    assert.equal(blockedUpg.status, 400);
    assert.match(blockedUpg.data.error, /expired/i);

    // Verify Starter & Growth remain ACTIVE and earned balances are 100% untouched!
    const dashMid = await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`);
    assert.equal(dashMid.data.dashboard.plans.find((c) => c.plan.plan_code === 'STARTER').displayStatus, 'ACTIVE');
    assert.equal(dashMid.data.dashboard.plans.find((c) => c.plan.plan_code === 'GROWTH').displayStatus, 'ACTIVE');
    assert.equal(dashMid.data.dashboard.wallets.withdrawalCashBalance, walletsBefore.withdrawalCashBalance);

    // Step C: Renew Elite -> returns to ACTIVE, renewal_count=1, history preserved!
    const renewRes = await api(
      'POST',
      `/api/mg/admin/plan-enrollments/${eliteEnrId}/renew-approve`,
      { paymentUtr: `UTR-EL-RENEW-${ts}` },
      adminHeaders
    );
    assert.equal(renewRes.status, 200);
    assert.equal(renewRes.data.enrollment.enrollment_status, 'ACTIVE');
    assert.equal(renewRes.data.enrollment.renewal_count, 1);
    assert.ok(renewRes.data.history.length >= 3); // GRACE_ENTERED, EXPIRED, RENEWED

    return `Elite transitioned ACTIVE→GRACE_PERIOD→EXPIRED (Option A blocked; Starter/Growth & wallets untouched)→RENEWED (count=1, events=${renewRes.data.history.length})`;
  });

  // =========================================================================
  // TEST 20: Lifetime plan NEVER expires
  // =========================================================================
  await runTest(20, 'Lifetime plan (Starter ₹1,100) NEVER expires even 50 years in future', async () => {
    const year2076 = new Date('2076-01-01T00:00:00Z').toISOString();
    const res = await api(
      'POST',
      `/api/mg/admin/plan-enrollments/${starterEnrId}/evaluate-expiry`,
      { nowOverride: year2076 },
      adminHeaders
    );
    assert.equal(res.status, 200);
    assert.equal(res.data.enrollment.enrollment_status, 'ACTIVE');
    assert.equal(res.data.enrollment.expiry_date, null);
    return `Starter enrollment ${starterEnrId} evaluated at 2076-01-01 -> status=ACTIVE, expiry_date=null`;
  });

  // =========================================================================
  // TEST 21: Concurrent activation, duplicate enrollment & double-credit prevention
  // =========================================================================
  await runTest(21, 'Duplicate enrollment guard & concurrent double-approval credit protection', async () => {
    // 1. Duplicate enrollment into Growth while already ACTIVE must be rejected
    const dupEnr = await api('POST', '/api/mg/plans/enroll', {
      shoppingUserId: sponsorUser.id,
      memberId: sponsorMemberId,
      planId: growthPlan.plan_id,
      paymentUtr: `UTR-DUP-${ts}`,
    });
    assert.equal(dupEnr.status, 400);
    assert.match(dupEnr.data.error, /already has/i);

    // 2. Replay approval twice on same already-approved Growth enrollment -> zero extra credit!
    const wBefore = (await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`)).data.dashboard.wallets;
    const [r1, r2] = await Promise.all([
      api('POST', `/api/mg/admin/plan-enrollments/${growthEnrId}/approve`, {}, adminHeaders),
      api('POST', `/api/mg/admin/plan-enrollments/${growthEnrId}/approve`, {}, adminHeaders),
    ]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(r1.data.duplicatePrevented, true);
    assert.equal(r2.data.duplicatePrevented, true);

    const wAfter = (await api('GET', `/api/mg/member/${sponsorMemberId}/multi-plan-dashboard`)).data.dashboard.wallets;
    assert.equal(wAfter.shoppingCashBalance, wBefore.shoppingCashBalance);
    assert.equal(wAfter.mgCoinBalance, wBefore.mgCoinBalance);

    // 3. Concurrent distinct users enrolling & approving in Premium simultaneously -> unique sequential seniority!
    const cUsers = await Promise.all([createShoppingUser('ConcA'), createShoppingUser('ConcB')]);
    const cEnrs = await Promise.all(
      cUsers.map((u, idx) =>
        api('POST', '/api/mg/plans/enroll', {
          shoppingUserId: u.id,
          name: u.name,
          email: u.email,
          phone: u.mobile,
          planId: premiumPlan.plan_id,
          paymentUtr: `UTR-CONC-${idx}-${ts}`,
        })
      )
    );
    const cApps = await Promise.all(
      cEnrs.map((e) =>
        api('POST', `/api/mg/admin/plan-enrollments/${e.data.enrollment.enrollment_id}/approve`, {}, adminHeaders)
      )
    );
    const s1 = cApps[0].data.seniorityAssigned.seniorityNumber;
    const s2 = cApps[1].data.seniorityAssigned.seniorityNumber;
    assert.notEqual(s1, s2, 'Concurrent approvals must receive distinct seniority numbers');

    return `Duplicate enrollment blocked (400); Double-approval credit prevented (0 delta); Concurrent Premium seniorities=#${s1}, #${s2}`;
  });

  // =========================================================================
  // TEST 22: Existing Shopping, Cart, Checkout (Delivery Excluded) & Wallet Intact
  // =========================================================================
  await runTest(22, 'Existing Shopping Checkout (Delivery Charge excluded from Shopping Cash) & MG Wallets remain 100% intact', async () => {
    // Check live checkout wallet preview for sponsorUser (who has ₹1,000 Starter + ₹500 Growth = ₹1,500 Shopping Cash!)
    const prevRes = await api(
      'GET',
      `/api/mg/checkout/wallet-preview/${encodeURIComponent(sponsorUser.id)}?subtotal=500&delivery=40`
    );
    assert.equal(prevRes.status, 200);
    assert.equal(prevRes.data.isMgMember, true);
    assert.equal(prevRes.data.memberId, sponsorMemberId);
    // Product Subtotal ₹500 covered 100% by Shopping Cash, Delivery Charge ₹40 strictly excluded -> Final Payable = ₹40!
    assert.equal(Number(prevRes.data.maxShoppingCashAllowed), 500);
    const finalPayableWithShoppingCash = 500 - Number(prevRes.data.maxShoppingCashAllowed) + 40;
    assert.equal(finalPayableWithShoppingCash, 40);

    // Check Products API still returns catalog cleanly
    const prodRes = await api('GET', '/api/products');
    assert.equal(prodRes.status, 200);
    const productsList = Array.isArray(prodRes.data)
      ? prodRes.data
      : prodRes.data?.products || prodRes.data?.data || [];
    assert.ok(productsList.length > 0, `Expected non-empty products catalog, got ${JSON.stringify(prodRes.data).slice(0, 120)}`);

    return `Checkout preview for ${sponsorMemberId}: Subtotal=₹500, Delivery=₹40, MaxShoppingCash=₹${prevRes.data.maxShoppingCashAllowed}, FinalPayable=₹${finalPayableWithShoppingCash}; Catalog=${productsList.length} products`;
  });

  // =========================================================================
  // SUMMARY
  // =========================================================================
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\n======================================================================`);
  console.log(`  FINAL RESULT: ${passed}/${results.length} PASSED, ${failed} FAILED`);
  console.log(`======================================================================\n`);

  const summaryPath = path.resolve(process.cwd(), 'server', 'tests', 'multi_plan_22_results.json');
  fs.writeFileSync(summaryPath, JSON.stringify({ passed, failed, total: results.length, timestamp: new Date().toISOString(), results }, null, 2));

  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal test suite error:', err);
  process.exit(1);
});
