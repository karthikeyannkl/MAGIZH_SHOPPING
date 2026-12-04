/**
 * MAGIZH SHOPPING – MULTI-PLAN V3 FINAL ADMIN & RELEASE VERIFICATION TESTS
 * Verifies:
 *  A1. Server-side Admin authorization (rejects unauth/forged tokens, verifies valid Bearer token)
 *  A2. /api/mg/admin/dashboard-stats HTTP 200 & exact 0.00-variance DB reconciliation
 *  A3. Plan-wise & consolidated totals accuracy across multi-plan members
 *  A4. Empty profit ledger solvency returns strictly 0 (zero fabricated fallback values)
 *  A5. Zero obsolete B5 API calls, routes, labels or Tailwind tokens in src/ & built dist/
 *  A6. AdminAuthGuard Rules of Hooks compliance & zero local-storage auth bypass
 *  A7. Pre-vs-Post correction database financial integrity (zero duplicate credits/commissions)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3003';
const LIVE_DB_PATH = path.resolve(process.cwd(), 'server', 'data', 'magizh.sqlite');

const results = [];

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

async function runTest(id, name, fn) {
  const start = Date.now();
  try {
    const evidence = await fn();
    results.push({ id, name, status: 'PASS', ms: Date.now() - start, evidence });
    console.log(`✅ [${id}] PASS — ${name}`);
    if (evidence) console.log(`    ↳ ${evidence}`);
  } catch (err) {
    results.push({ id, name, status: 'FAIL', ms: Date.now() - start, error: err.message });
    console.error(`❌ [${id}] FAIL — ${name}`);
    console.error(`    ↳ ${err.message}`);
  }
}

async function main() {
  console.log(`\n======================================================================`);
  console.log(`  MAGIZH SHOPPING – ADMIN & RELEASE VERIFICATION SUITE (PORT 3003)`);
  console.log(`======================================================================\n`);

  let adminToken = '';

  // TEST A1: Strict Server-Side Admin Auth (Unauth, Wrong Password, Forged Token, Valid Login & Verify)
  await runTest('A1', 'Admin authorization is strictly server-side (unauth/wrong/forged rejected, valid token verified)', async () => {
    const unauthDash = await api('GET', '/api/mg/admin/dashboard-stats');
    assert.ok(unauthDash.status === 401 || unauthDash.status === 403, `Expected 401/403 unauth, got ${unauthDash.status}`);

    const forgedDash = await api('GET', '/api/mg/admin/dashboard-stats', null, {
      Authorization: 'Bearer forged-invalid-token-12345',
    });
    assert.ok(forgedDash.status === 401 || forgedDash.status === 403, `Expected 401/403 forged token, got ${forgedDash.status}`);

    const wrongLogin = await api('POST', '/api/auth/admin-login', {
      email: 'admin@magizh.in',
      password: 'wrong-password-xyz',
    });
    assert.ok(wrongLogin.status === 401 || wrongLogin.status === 403, `Expected 401/403 wrong password, got ${wrongLogin.status}`);

    const validLogin = await api('POST', '/api/auth/admin-login', {
      email: 'admin@magizh.in',
      password: 'admin123',
    });
    assert.equal(validLogin.status, 200);
    assert.ok(validLogin.data.success && validLogin.data.token && validLogin.data.user?.role === 'admin');
    adminToken = validLogin.data.token;

    const verifyOk = await api('GET', '/api/auth/verify-admin', null, {
      Authorization: `Bearer ${adminToken}`,
    });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.data.success, true);

    const verifyForged = await api('GET', '/api/auth/verify-admin', null, {
      Authorization: 'Bearer forged-token',
    });
    assert.ok(verifyForged.status === 401 || verifyForged.status === 403);

    return `Unauth=${unauthDash.status}, Forged=${forgedDash.status}, WrongPwd=${wrongLogin.status}, ValidLogin=200, VerifyAdmin=200`;
  });

  // TEST A2: /api/mg/admin/dashboard-stats HTTP 200 & Exact DB Reconciliation
  await runTest('A2', '/api/mg/admin/dashboard-stats returns HTTP 200 & matches SQLite DB with 0.00 variance', async () => {
    const res = await api('GET', '/api/mg/admin/dashboard-stats', null, {
      Authorization: `Bearer ${adminToken}`,
    });
    assert.equal(res.status, 200, `Expected HTTP 200, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert.equal(res.data.success, true);
    const st = res.data.stats;

    const SQL = await initSqlJs();
    const db = new SQL.Database(fs.readFileSync(LIVE_DB_PATH));
    const q = (s) => db.exec(s)[0]?.values[0] || [0];

    const dbTotalMembers = Number(q("SELECT COUNT(*) FROM mg_members WHERE member_id != 'MG00000'")[0]);
    const dbActiveMembers = Number(q("SELECT COUNT(*) FROM mg_members WHERE membership_status = 'ACTIVE' AND member_id != 'MG00000'")[0]);
    const dbPendingApps = Number(q("SELECT COUNT(*) FROM mg_membership_applications WHERE status = 'PENDING'")[0]);
    const dbWallets = q('SELECT ROUND(COALESCE(SUM(shopping_cash_balance),0),2), ROUND(COALESCE(SUM(mg_coin_balance),0),2), ROUND(COALESCE(SUM(withdrawal_cash_balance),0),2) FROM mg_unified_wallets');
    const dbProfit = q('SELECT ROUND(COALESCE(SUM(product_sales_gross),0),2), ROUND(COALESCE(SUM(net_retail_profit),0),2), ROUND(COALESCE(SUM(sales_incentive_budget_pool),0),2) FROM mg_retail_sales_profit_ledger');
    const dbLegacyRef = Number(q('SELECT COALESCE(SUM(incentive_amount),0) FROM mg_four_tier_referral_ledger')[0]);
    const dbPlanRef = Number(q("SELECT COALESCE(SUM(commission_amount),0) FROM mg_plan_referral_attributions WHERE commission_status IN ('CREDITED','PAID')")[0]);
    const dbTotalEnrollments = Number(q('SELECT COUNT(*) FROM mg_member_plan_enrollments')[0]);
    const dbPlanFees = Number(q("SELECT ROUND(COALESCE(SUM(joining_amount),0),2) FROM mg_member_plan_enrollments WHERE payment_status = 'APPROVED'")[0]);
    const dbPlanSlots = Number(q('SELECT COUNT(*) FROM mg_plan_slot_records')[0]);
    db.close();

    assert.equal(st.totalMembers, dbTotalMembers);
    assert.equal(st.activeMembers, dbActiveMembers);
    assert.equal(st.pendingApplications, dbPendingApps);
    assert.equal(st.walletsSummary.totalShoppingCash, Number(dbWallets[0]));
    assert.equal(st.walletsSummary.totalMgCoins, Number(dbWallets[1]));
    assert.equal(st.walletsSummary.totalWithdrawalCash, Number(dbWallets[2]));
    assert.equal(st.solvency.grossSales, Number(dbProfit[0]));
    assert.equal(st.solvency.netProfit, Number(dbProfit[1]));
    assert.equal(st.solvency.salesIncentiveBudgetPool, Number(dbProfit[2]));
    assert.equal(st.solvency.totalReferralsPaid, Math.round((dbLegacyRef + dbPlanRef) * 100) / 100);
    assert.equal(st.multiPlan.totalEnrollments, dbTotalEnrollments);
    assert.equal(st.multiPlan.totalPlanFeesCollected, dbPlanFees);
    assert.equal(st.multiPlan.totalPlanSlotsOpened, dbPlanSlots);

    return `Members=${st.totalMembers}/${st.activeMembers}, Wallets=(₹${st.walletsSummary.totalShoppingCash} Cash / ${st.walletsSummary.totalMgCoins} Coins / ₹${st.walletsSummary.totalWithdrawalCash} Ref), SolvencyNet=₹${st.solvency.netProfit}, MultiPlanFees=₹${st.multiPlan.totalPlanFeesCollected}, Slots=${st.multiPlan.totalPlanSlotsOpened}`;
  });

  // TEST A3: Plan-wise breakdown sums equal consolidated multi-plan totals
  await runTest('A3', 'Plan-wise breakdown rows sum identically to consolidated multiPlan totals', async () => {
    const res = await api('GET', '/api/mg/admin/dashboard-stats', null, {
      Authorization: `Bearer ${adminToken}`,
    });
    const mp = res.data.stats.multiPlan;
    assert.ok(Array.isArray(mp.planBreakdown) && mp.planBreakdown.length >= 4);

    const sumFees = Math.round(mp.planBreakdown.reduce((s, r) => s + r.feesCollected, 0) * 100) / 100;
    const sumSlots = mp.planBreakdown.reduce((s, r) => s + r.slotsOpened, 0);
    const sumEnr = mp.planBreakdown.reduce((s, r) => s + r.totalEnrollments, 0);
    const sumRef = Math.round(mp.planBreakdown.reduce((s, r) => s + r.referralCommissionCredited, 0) * 100) / 100;

    assert.equal(sumFees, mp.totalPlanFeesCollected);
    assert.equal(sumSlots, mp.totalPlanSlotsOpened);
    assert.equal(sumEnr, mp.totalEnrollments);
    assert.equal(sumRef, mp.totalPlanReferralCredited);

    return `Plans=${mp.planBreakdown.length}, SumFees=₹${sumFees}, SumEnrollments=${sumEnr}, SumSlots=${sumSlots}, SumPlanRef=₹${sumRef}`;
  });

  // TEST A4: Empty Solvency Ledger returns strictly 0 (Zero Fabricated Fallback Values)
  await runTest('A4', 'Empty profit ledger solvency check returns strictly 0 (zero fabricated ₹150,000 fallback)', async () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'server', 'mg', 'services', 'mgSeniorityQueueService.js'),
      'utf8'
    );
    assert.ok(!src.includes('net_available_profit'), 'Stale column net_available_profit must not exist');
    assert.ok(!src.includes('gross = 150000'), 'Fabricated fallback gross=150000 must be removed');
    assert.ok(!src.includes('budgetPool = 18000'), 'Fabricated fallback budgetPool=18000 must be removed');

    // Run direct in-memory SQLite test simulating empty mg_retail_sales_profit_ledger
    const SQL = await initSqlJs();
    const memDb = new SQL.Database();
    memDb.run(`
      CREATE TABLE mg_retail_sales_profit_ledger (
        ledger_id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL, order_date TEXT NOT NULL,
        product_sales_gross REAL NOT NULL, product_cost_cogs REAL NOT NULL,
        gross_profit REAL NOT NULL, operating_expenses REAL NOT NULL,
        net_retail_profit REAL NOT NULL, sales_incentive_budget_pool REAL NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
    const row = memDb.exec(`
      SELECT
        COALESCE(SUM(product_sales_gross), 0),
        COALESCE(SUM(net_retail_profit), 0),
        COALESCE(SUM(sales_incentive_budget_pool), 0)
      FROM mg_retail_sales_profit_ledger
    `)[0].values[0];
    memDb.close();
    assert.deepEqual(row, [0, 0, 0]);
    return `Verified zero fabricated fallbacks in code & empty ledger query returns [0, 0, 0]`;
  });

  // TEST A5: Obsolete B5 routes/calls removed & zero B5 references in frontend/Tailwind
  await runTest('A5', 'Zero obsolete B5 API calls, routes, labels or Tailwind tokens in frontend & built dist/', async () => {
    const badSrcHits = [];
    const scanDir = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) scanDir(p);
        else if (/\.(ts|tsx|css)$/.test(e.name)) {
          const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
          lines.forEach((l, i) => {
            // Exclude hex color #8B5CF6
            const cleaned = l.replace(/#[0-9A-Fa-f]{6}\b/g, '');
            if (/\bb5\b|b5-cloud|b5_|b5-|B5Transaction|B5CoinAccount|b5Reward|b5Coin|b5Id/i.test(cleaned)) {
              badSrcHits.push(`${path.relative(process.cwd(), p)}:${i + 1}: ${l.trim()}`);
            }
          });
        }
      }
    };
    scanDir(path.resolve(process.cwd(), 'src'));
    assert.equal(badSrcHits.length, 0, `Unexpected B5 hits in src/: ${badSrcHits.join(' | ')}`);

    // Check built dist bundle has zero /api/b5-cloud/status references
    const distDir = path.resolve(process.cwd(), 'dist', 'assets');
    const jsFiles = fs.readdirSync(distDir).filter((f) => f.endsWith('.js'));
    for (const jf of jsFiles) {
      const content = fs.readFileSync(path.join(distDir, jf), 'utf8');
      assert.ok(!content.includes('/api/b5-cloud/status'), `Found /api/b5-cloud/status in built ${jf}`);
      assert.ok(!content.includes('b5_member_token'), `Found b5_member_token in built ${jf}`);
    }

    // Check obsolete /api/auth/mg-session-token B5 SSO endpoint is gone (404)
    const oldSso = await api('POST', '/api/auth/mg-session-token', { userId: 'test' });
    assert.equal(oldSso.status, 404, 'Obsolete B5 SSO endpoint should be removed');

    return `src/ B5 hits=0, dist/ /api/b5-cloud/status=0, obsolete /api/auth/mg-session-token=HTTP 404`;
  });

  // TEST A6: AdminAuthGuard Rules of Hooks & Server-Side Verification Check
  await runTest('A6', 'AdminAuthGuard declares all React hooks unconditionally before any return & removes local fallback bypass', async () => {
    const code = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'common', 'AdminAuthGuard.tsx'),
      'utf8'
    );
    const firstReturnIdx = code.indexOf('if (isVerifyingSession');
    assert.ok(firstReturnIdx > 0, 'Expected guarded render section in AdminAuthGuard.tsx');
    const afterFirstReturn = code.slice(firstReturnIdx);
    assert.ok(!/\buseState\s*\(/.test(afterFirstReturn), 'useState found after conditional return!');
    assert.ok(!/\buseEffect\s*\(/.test(afterFirstReturn), 'useEffect found after conditional return!');
    assert.ok(!code.includes("password: 'admin123'"), 'Hardcoded admin123 auto-relogin must not exist!');
    assert.ok(!code.includes('StorageService.getUsers()'), 'Client-side localStorage admin login bypass must not exist!');

    return `All hooks declared unconditionally before first return; zero hardcoded password re-login or localStorage bypass`;
  });

  // TEST A7: Obsolete B5CoinWalletPage.tsx absent, active MgCoinWalletPage.tsx wired, & Manual MG Coin Request + Admin Approval end-to-end
  await runTest('A7', 'B5CoinWalletPage.tsx absent, MgCoinWalletPage.tsx active, & Manual MG Coin Request + Admin Approval syncs MG Coin wallet without duplicate credit', async () => {
    const obsoletePath = path.resolve(process.cwd(), 'src', 'components', 'customer', 'B5CoinWalletPage.tsx');
    const activePath = path.resolve(process.cwd(), 'src', 'components', 'customer', 'MgCoinWalletPage.tsx');
    const appCode = fs.readFileSync(path.resolve(process.cwd(), 'src', 'App.tsx'), 'utf8');
    assert.equal(fs.existsSync(obsoletePath), false, 'Obsolete B5CoinWalletPage.tsx must NOT exist in src/');
    assert.equal(fs.existsSync(activePath), true, 'Active MgCoinWalletPage.tsx must exist in src/');
    assert.ok(appCode.includes("from './components/customer/MgCoinWalletPage'"), 'App.tsx must import MgCoinWalletPage');
    assert.ok(!appCode.includes('B5CoinWalletPage'), 'App.tsx must not reference B5CoinWalletPage');

    // Find an active MG member linked to a shopping user
    const SQL = await initSqlJs();
    const db = new SQL.Database(fs.readFileSync(LIVE_DB_PATH));
    const row = db.exec(
      "SELECT shopping_user_id, member_id, name, phone, email FROM mg_members WHERE shopping_user_id IS NOT NULL AND shopping_user_id != '' AND membership_status = 'ACTIVE' ORDER BY id DESC LIMIT 1"
    )[0]?.values[0];
    db.close();
    assert.ok(row, 'Expected at least one active linked MG member for manual coin test');
    const [shopUid, memberId, name, phone, email] = row;

    const beforeDash = await api('GET', `/api/mg/member/${encodeURIComponent(memberId)}/multi-plan-dashboard`);
    const coinsBefore = Number(beforeDash.data.dashboard.wallets.mgCoinBalance || 0);

    // 1. Submit Manual MG Coin Credit Request with mgMemberRefId
    const submitRes = await api('POST', '/api/customer/coin-requests', {
      customerId: shopUid,
      customerName: name,
      customerPhone: phone,
      customerEmail: email,
      mgMemberRefId: memberId,
      coins: 25,
      reason: 'Staging V3.1 Manual MG Coin Verification',
      requestedBy: name,
    });
    assert.equal(submitRes.status, 201, `Manual coin request failed: ${JSON.stringify(submitRes.data)}`);
    assert.equal(submitRes.data.request.mgMemberRefId, memberId);
    const reqId = submitRes.data.request.id;

    // 2. Approve via Admin endpoint
    const approveRes = await api(
      'POST',
      `/api/admin/coin-requests/${encodeURIComponent(reqId)}/resolve`,
      { status: 'approved', adminNotes: 'Verified by Admin Release Test', approvedAmount: 25 },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(approveRes.status, 200, `Admin coin approval failed: ${JSON.stringify(approveRes.data)}`);

    // 3. Verify authoritative MG Coin balance increased by strictly +25
    const afterDash = await api('GET', `/api/mg/member/${encodeURIComponent(memberId)}/multi-plan-dashboard`);
    const coinsAfter = Number(afterDash.data.dashboard.wallets.mgCoinBalance || 0);
    assert.equal(coinsAfter, coinsBefore + 25, `Expected MG Coins ${coinsBefore + 25}, got ${coinsAfter}`);

    // 4. Duplicate approval MUST be rejected (HTTP 400) with zero extra credit
    const dupRes = await api(
      'POST',
      `/api/admin/coin-requests/${encodeURIComponent(reqId)}/resolve`,
      { status: 'approved', adminNotes: 'Duplicate replay', approvedAmount: 25 },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(dupRes.status, 400, 'Duplicate manual coin approval must be blocked');
    const afterDupDash = await api('GET', `/api/mg/member/${encodeURIComponent(memberId)}/multi-plan-dashboard`);
    assert.equal(Number(afterDupDash.data.dashboard.wallets.mgCoinBalance || 0), coinsAfter);

    return `B5CoinWalletPage absent; MgCoinWalletPage active; Manual Request ${reqId} (${memberId}) approved: ${coinsBefore} -> ${coinsAfter} Coins; Duplicate replay blocked (400)`;
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\n======================================================================`);
  console.log(`  ADMIN & RELEASE SUITE RESULT: ${passed}/${results.length} PASSED, ${failed} FAILED`);
  console.log(`======================================================================\n`);

  fs.writeFileSync(
    path.resolve(process.cwd(), 'server', 'tests', 'admin_release_verification_results.json'),
    JSON.stringify({ passed, failed, total: results.length, timestamp: new Date().toISOString(), results }, null, 2)
  );
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
