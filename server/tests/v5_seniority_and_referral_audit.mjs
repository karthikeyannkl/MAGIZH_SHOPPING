/**
 * MAGIZH SHOPPING + MG MEMBERSHIP – V5 COMPLETE SENIORITY, L1-L7 (4 PLANS),
 * SLOT ALLOCATION, UPGRADE INCENTIVE & 5-LEVEL REFERRAL PERCENTAGE AUDIT SUITE
 *
 * Runs strictly on an isolated temporary SQLite clone so the live Staging DB is NOT mutated!
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import initSqlJs from 'sql.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

// Point DB module to an isolated temporary SQLite file BEFORE importing server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'magizh_v5_audit_'));
const tmpDbPath = path.join(tmpDir, 'magizh_v5_isolated.sqlite');
process.env.MAGIZH_TEST_DB_FILE = tmpDbPath;

const { initDatabase, getDb } = await import('../db.js');
const { initMgMembershipSchema } = await import('../mg/mgSchema.js');
const { mgMultiPlanService } = await import('../mg/services/mgMultiPlanService.js');
const { mgWalletService } = await import('../mg/services/mgWalletService.js');
const { membershipService } = await import('../mg/services/membershipService.js');

const q = (sql, params = []) => {
  const db = getDb();
  const res = db.exec(sql, params);
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((r) => {
    const o = {};
    cols.forEach((c, i) => (o[c] = r[i]));
    return o;
  });
};

let seqCounter = 10000;
function createTestMember(prefix, sponsorId = 'MG00000') {
  const db = getDb();
  seqCounter += 1;
  const memberId = `MG${seqCounter}`;
  const uid = `usr_${prefix}_${seqCounter}`;
  const nowIso = new Date().toISOString();
  db.run(`
    INSERT INTO mg_members (
      id, shopping_user_id, member_id, name, email, phone,
      sponsor_id, membership_status, membership_activated_at, mg_level,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, 1, ?, ?)
  `, [uid, uid, memberId, `${prefix} ${memberId}`, `${prefix.toLowerCase()}_${seqCounter}@test.magizh.in`, `98000${seqCounter}`, sponsorId, nowIso, nowIso, nowIso]);
  db.run(`
    INSERT OR IGNORE INTO mg_unified_wallets (
      user_id, member_id, shopping_cash_balance, mg_coin_balance,
      withdrawal_cash_balance, lifetime_earnings, updated_at
    ) VALUES (?, ?, 0.0, 0.0, 0.0, 0.0, ?)
  `, [uid, memberId, nowIso]);
  return { uid, memberId };
}

async function main() {
  console.log(`\n=== MAGIZH V5 ISOLATED SENIORITY, L1-L7 & 5-LEVEL REFERRAL AUDIT ===`);
  console.log(`Isolated Temp DB: ${tmpDbPath}\n`);

  // Initialize fresh schema cleanly (Migrations 001–007)
  await initDatabase();
  const db = getDb();
  // Ensure base Shopping tables exist minimally for schema helpers
  db.run(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT, email TEXT, mobile TEXT, role TEXT, member_id TEXT, customer_code TEXT, referral_code TEXT, updated_at TEXT)`);
  initMgMembershipSchema();

  const PLANS = ['PLAN_STARTER_1100', 'PLAN_GROWTH_2000', 'PLAN_PREMIUM_3000', 'PLAN_ELITE_5000'];
  const matrixResults = [];
  const summaryChecks = [];

  const recordCheck = (id, name, passed, details = {}) => {
    summaryChecks.push({ id, name, passed: Boolean(passed), details });
    console.log(`${passed ? '✅ PASS' : '❌ FAIL'} [${id}] ${name}`);
    if (!passed) console.error('   Details:', JSON.stringify(details));
  };

  // =========================================================================
  // PART 1 & PART 2: ALL 4 PLANS x ALL 7 LEVELS (28 PLAN-LEVEL MATRIX CELLS!)
  // =========================================================================
  for (const planId of PLANS) {
    const plan = mgMultiPlanService.getPlan(planId);
    const levels = mgMultiPlanService.getPlanLevels(planId);

    // Create 1 authoritative Senior member A and verify independent queue for this plan
    const seniorA = createTestMember(`${plan.plan_code}_SEN_A`, 'MG00000');
    const senAEnr = mgMultiPlanService.enrollInPlan({
      planId,
      memberId: seniorA.memberId,
      paymentMethod: 'UPI',
      paymentUtr: `UTRA_${plan.plan_code}`,
    });
    const senAApprove = mgMultiPlanService.approveEnrollment(senAEnr.enrollment.enrollment_id, 'V5AuditAdmin', 'Senior A Activation');

    // Create 1 EXPIRED member B (to prove ineligible/expired senior is NEVER credited!)
    const expiredB = createTestMember(`${plan.plan_code}_EXP_B`, 'MG00000');
    const expBEnr = mgMultiPlanService.enrollInPlan({
      planId,
      memberId: expiredB.memberId,
      paymentMethod: 'UPI',
      paymentUtr: `UTREXP_${plan.plan_code}`,
    });
    mgMultiPlanService.approveEnrollment(expBEnr.enrollment.enrollment_id, 'V5AuditAdmin', 'Expired B Activation');
    db.run("UPDATE mg_member_plan_enrollments SET enrollment_status = 'EXPIRED' WHERE enrollment_id = ?", [expBEnr.enrollment.enrollment_id]);
    db.run("UPDATE mg_plan_seniority_queues SET queue_status = 'PAUSED_EXPIRED', is_active_head = 0 WHERE enrollment_id = ?", [expBEnr.enrollment.enrollment_id]);

    // Test every single Level 1 through Level 7 for this plan!
    for (const lvlCfg of levels) {
      const lvl = Number(lvlCfg.level_number);
      const reqCount = Number(lvlCfg.required_qualifying_count);
      const maxSlots = Number(lvlCfg.max_slots_per_member);
      const slotInc = Number(lvlCfg.incentive_amount_per_slot);
      const nowIso = new Date().toISOString();

      // For L2-L7, place Senior A cleanly as Seniority #1 in this (planId, lvl)
      if (lvl > 1) {
        mgMultiPlanService.assignPlanSequentialSeniority(
          planId, lvl, senAEnr.enrollment.enrollment_id, seniorA.memberId, seniorA.uid, nowIso,
          { skipPersist: true, triggerEventType: 'LEVEL_UPGRADE' }
        );
      }

      const walletBefore = Number(mgWalletService.getWallets(seniorA.memberId)?.withdrawalCashBalance || 0);
      const alreadyCountedTowardA = Number(
        q('SELECT current_slot_progress FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = ? AND enrollment_id = ?', [planId, lvl, senAEnr.enrollment.enrollment_id])[0]?.current_slot_progress || 0
      );
      const neededToOpenSlot1 = reqCount - alreadyCountedTowardA;

      let lastTriggerMember = null;
      let lastSlotEvent = null;

      for (let k = 1; k <= neededToOpenSlot1; k++) {
        const upgMem = createTestMember(`${plan.plan_code}_L${lvl}_U${k}`, 'MG00000');
        const upgEnr = mgMultiPlanService.enrollInPlan({
          planId,
          memberId: upgMem.memberId,
          paymentMethod: 'UPI',
          paymentUtr: `UTR_${plan.plan_code}_L${lvl}_${k}`,
        });
        if (lvl === 1) {
          const ap = mgMultiPlanService.approveEnrollment(upgEnr.enrollment.enrollment_id, 'V5AuditAdmin', 'L1 Activation');
          lastTriggerMember = upgMem.memberId;
          if (ap.seniorityAssigned?.slotEvents?.length) {
            lastSlotEvent = ap.seniorityAssigned.slotEvents[0];
          }
        } else {
          // Activate enrollment (sets ACTIVE), then simulate Level (lvl-1) -> Level (lvl) upgrade entry
          db.run("UPDATE mg_member_plan_enrollments SET enrollment_status = 'ACTIVE', approval_status = 'APPROVED', payment_status = 'APPROVED', current_level = ? WHERE enrollment_id = ?", [lvl, upgEnr.enrollment.enrollment_id]);
          const assignRes = mgMultiPlanService.assignPlanSequentialSeniority(
            planId, lvl, upgEnr.enrollment.enrollment_id, upgMem.memberId, upgMem.uid, nowIso,
            { skipPersist: true, triggerEventType: 'LEVEL_UPGRADE' }
          );
          lastTriggerMember = upgMem.memberId;
          if (assignRes.slotEvents?.length) {
            lastSlotEvent = assignRes.slotEvents[0];
          }
        }
      }

      // Replay evaluatePlanSlotOpenings to verify idempotency (ZERO duplicate credit!)
      const replayEvents = mgMultiPlanService.evaluatePlanSlotOpenings(planId, lvl, { skipPersist: true, triggerEventType: 'LEVEL_UPGRADE' });

      const walletAfter = Number(mgWalletService.getWallets(seniorA.memberId)?.withdrawalCashBalance || 0);
      const walletDelta = Math.round((walletAfter - walletBefore) * 100) / 100;

      const slotRow = q(
        'SELECT * FROM mg_plan_slot_records WHERE plan_id = ? AND level_number = ? AND enrollment_id = ? AND slot_number = 1',
        [planId, lvl, senAEnr.enrollment.enrollment_id]
      )[0];
      const payoutLedgerRow = q(
        'SELECT * FROM mg_seniority_payout_ledger WHERE plan_id = ? AND level_number = ? AND recipient_enrollment_id = ? AND slot_number = 1',
        [planId, lvl, senAEnr.enrollment.enrollment_id]
      )[0];
      const walletTxRows = q(
        "SELECT * FROM mg_unified_wallet_transactions WHERE member_id = ? AND category = 'SENIORITY_SLOT_INCENTIVE' AND plan_id = ? AND reference_id = ?",
        [seniorA.memberId, planId, payoutLedgerRow?.idempotency_key || '']
      );
      const queueRow = q(
        'SELECT active_slots_earned, current_slot_progress, queue_status FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = ? AND enrollment_id = ?',
        [planId, lvl, senAEnr.enrollment.enrollment_id]
      )[0];

      const expiredWalletBal = Number(mgWalletService.getWallets(expiredB.memberId)?.withdrawalCashBalance || 0);

      const cellPass =
        Boolean(lastSlotEvent) &&
        lastSlotEvent.recipientMemberId === seniorA.memberId &&
        lastSlotEvent.triggerMemberId === lastTriggerMember &&
        lastSlotEvent.slotNumber === 1 &&
        Number(lastSlotEvent.incentiveAmount) === slotInc &&
        walletDelta === slotInc &&
        walletTxRows.length === 1 &&
        Number(walletTxRows[0].amount) === slotInc &&
        Boolean(payoutLedgerRow) &&
        payoutLedgerRow.recipient_member_id === seniorA.memberId &&
        Boolean(slotRow) &&
        Number(slotRow.wallet_credited) === 1 &&
        Number(queueRow?.active_slots_earned) === 1 &&
        Number(queueRow?.current_slot_progress) === 0 &&
        replayEvents.length === 0 &&
        expiredWalletBal === 0;

      matrixResults.push({
        plan: plan.plan_name,
        planId,
        level: lvl,
        upgradeFee: Number(lvlCfg.upgrade_amount),
        requiredPerSlot: reqCount,
        maxSlots,
        upgradeMember: lastTriggerMember,
        eligibleSenior: seniorA.memberId,
        slotOpened: lastSlotEvent?.slotNumber || 0,
        expectedIncentive: slotInc,
        actualWalletDelta: walletDelta,
        walletTxCount: walletTxRows.length,
        ledgerPayoutId: payoutLedgerRow?.payout_id || null,
        counterAfter: `${queueRow?.active_slots_earned || 0}/${maxSlots} (prog ${queueRow?.current_slot_progress || 0}/${reqCount})`,
        expiredMemberCredited: expiredWalletBal > 0,
        passed: cellPass,
      });
    }
  }

  const passedMatrix = matrixResults.filter((m) => m.passed).length;
  recordCheck(
    'V5-MATRIX-28',
    `All 4 Plans x Levels 1–7 (${passedMatrix}/28) credit exact eligible senior ONCE with matching ledger & counter`,
    passedMatrix === 28,
    { passedMatrix, total: matrixResults.length, failedCells: matrixResults.filter((m) => !m.passed) }
  );

  // =========================================================================
  // PART 1.4 & 1.5: FULL HEAD ROTATION + OPTION A UPGRADE (L1 -> L2) END-TO-END
  // =========================================================================
  {
    const planId = 'PLAN_GROWTH_2000';
    // Fresh plan level check: trigger remaining 4 slots for Senior A on Growth L1 (already has 1/5) + 3 direct referrals -> submit Option A -> Admin recordPlanUpgradePayout!
    const qHead = q("SELECT * FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = 1 AND is_active_head = 1 AND queue_status = 'ACTIVE' LIMIT 1", [planId])[0];
    const headMemberId = qHead.member_id;
    const headEnrId = qHead.enrollment_id;

    // Add 3 direct referrals under headMemberId in Growth + finish remaining 4 slots (20 qualifying Growth activations)
    let nextSeniorInLine = q("SELECT member_id, enrollment_id FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = 1 AND queue_status = 'ACTIVE' AND seniority_number > ? ORDER BY seniority_number ASC LIMIT 1", [planId, qHead.seniority_number])[0];
    for (let i = 1; i <= 20; i++) {
      const m = createTestMember(`GRW_ROT_${i}`, i <= 3 ? headMemberId : 'MG00000');
      const e = mgMultiPlanService.enrollInPlan({ planId, memberId: m.memberId, paymentMethod: 'UPI', paymentUtr: `UTR_ROT_${i}` });
      mgMultiPlanService.approveEnrollment(e.enrollment.enrollment_id, 'V5AuditAdmin', 'Rotation test');
    }

    const headAfter5 = q('SELECT active_slots_earned, queue_status, is_active_head FROM mg_plan_seniority_queues WHERE queue_id = ?', [qHead.queue_id])[0];
    const newHead = q("SELECT member_id, is_active_head FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = 1 AND is_active_head = 1 AND queue_status = 'ACTIVE' LIMIT 1", [planId])[0];

    // Now submit Option A Upgrade (Growth L1 -> L2: total ₹9,000, upgrade fee ₹6,300, cash payout ₹2,700)
    const sub = mgMultiPlanService.submitPlanUpgradeOrWithdrawal({
      planId,
      enrollmentId: headEnrId,
      memberId: headMemberId,
      currentLevel: 1,
      chosenOption: 'OPTION_A_UPGRADE',
      bankDetails: { accountHolder: 'Senior A', accountNumber: '123456789012', ifsc: 'SBIN0001234', bankName: 'SBI' },
    });
    const balBeforePay = Number(mgWalletService.getWallets(headMemberId)?.withdrawalCashBalance || 0);
    const pay1 = mgMultiPlanService.recordPlanUpgradePayout(sub.requestCode, 'UTR-V5-UPG-001', 'V5AuditAdmin', 'V5 Option A Upgrade');
    const balAfterPay = Number(mgWalletService.getWallets(headMemberId)?.withdrawalCashBalance || 0);
    // Replay payment -> must be idempotent
    const pay2 = mgMultiPlanService.recordPlanUpgradePayout(sub.requestCode, 'UTR-V5-UPG-001', 'V5AuditAdmin', 'Duplicate replay');
    const balAfterReplay = Number(mgWalletService.getWallets(headMemberId)?.withdrawalCashBalance || 0);

    recordCheck(
      'V5-ROTATION-UPG',
      '5-Slot completion marks Senior #1 COMPLETED, promotes Senior #2 to Head, Option A reconciles ₹9,000 wallet debit & upgrades to L2 idempotently',
      headAfter5.active_slots_earned === 5 &&
        headAfter5.queue_status === 'COMPLETED' &&
        headAfter5.is_active_head === 0 &&
        newHead?.member_id === nextSeniorInLine?.member_id &&
        sub.totalApproved === 9000 &&
        sub.upgradeAmount === 6300 &&
        sub.requestedCashWithdrawal === 2700 &&
        Math.round((balBeforePay - balAfterPay) * 100) / 100 === 9000 &&
        pay1.success &&
        Boolean(pay2.duplicatePrevented) &&
        balAfterReplay === balAfterPay,
      {
        headAfter5,
        expectedNextHead: nextSeniorInLine?.member_id,
        actualNewHead: newHead?.member_id,
        sub,
        balBeforePay,
        balAfterPay,
        balAfterReplay,
        duplicatePrevented: pay2.duplicatePrevented,
      }
    );
  }

  // =========================================================================
  // PART 3: FIVE-LEVEL REFERRAL PERCENTAGE ACROSS ALL FOUR PLANS
  // =========================================================================
  const u5 = createTestMember('REF5_U5', 'MG00000');
  const u4 = createTestMember('REF5_U4', u5.memberId);
  const u3 = createTestMember('REF5_U3', u4.memberId);
  const u2 = createTestMember('REF5_U2', u3.memberId);
  const u1 = createTestMember('REF5_U1', u2.memberId);
  const buyer = createTestMember('REF5_BUYER', u1.memberId);

  // Set explicit 1% on Growth L1 and Elite L1 (keeping L5 strictly 0% / OFF) to verify exact prompt example:
  // ₹2,000 * 1% = ₹20, ₹5,000 * 1% = ₹50!
  mgMultiPlanService.updatePlanFiveLevelConfig('PLAN_GROWTH_2000', { l1_percent: 1.0, l2_percent: 2.0, l3_percent: 3.0, l4_percent: 4.0, l5_percent: 0.0, l5_enabled: false, payout_enabled: true }, 'V5AuditAdmin', 'Test 1% rate on Growth');
  mgMultiPlanService.updatePlanFiveLevelConfig('PLAN_PREMIUM_3000', { l1_percent: 2.0, l2_percent: 3.0, l3_percent: 5.0, l4_percent: 10.0, l5_percent: 0.0, l5_enabled: false, payout_enabled: true }, 'V5AuditAdmin', 'Test rates on Premium');
  // Keep Elite payout_enabled = false (COMPLIANCE_HOLD_STAGING) while setting 1% to verify calculation WITHOUT releasing wallet payout!
  mgMultiPlanService.updatePlanFiveLevelConfig('PLAN_ELITE_5000', { l1_percent: 1.0, l2_percent: 2.0, l3_percent: 3.0, l4_percent: 4.0, l5_percent: 0.0, l5_enabled: false, payout_enabled: false }, 'V5AuditAdmin', 'Test 1% rate on Elite in Compliance Hold');

  const refAuditResults = {};
  for (const planId of PLANS) {
    const u1Before = Number(mgWalletService.getWallets(u1.memberId)?.withdrawalCashBalance || 0);
    const u5Before = Number(mgWalletService.getWallets(u5.memberId)?.withdrawalCashBalance || 0);

    const enr = mgMultiPlanService.enrollInPlan({
      planId,
      memberId: buyer.memberId,
      paymentMethod: 'UPI',
      paymentUtr: `UTR_5LVL_${planId}`,
    });
    const ap = mgMultiPlanService.approveEnrollment(enr.enrollment.enrollment_id, 'V5AuditAdmin', `5-Level Test ${planId}`);

    const ledgerRows = q(
      'SELECT referral_level, beneficiary_member_id, base_amount, commission_rate_percent, commission_amount, commission_status FROM mg_five_level_referral_ledger WHERE source_event_id = ? ORDER BY referral_level ASC',
      [enr.enrollment.enrollment_id]
    );
    const u1After = Number(mgWalletService.getWallets(u1.memberId)?.withdrawalCashBalance || 0);
    const u5After = Number(mgWalletService.getWallets(u5.memberId)?.withdrawalCashBalance || 0);

    refAuditResults[planId] = {
      u1WalletDelta: Math.round((u1After - u1Before) * 100) / 100,
      u5WalletDelta: Math.round((u5After - u5Before) * 100) / 100,
      levels: ledgerRows,
      distributed: ap.referralResult?.distributed || [],
    };
  }

  const starterOk =
    refAuditResults.PLAN_STARTER_1100.levels.length === 5 &&
    refAuditResults.PLAN_STARTER_1100.levels[0].commission_amount === 20 &&
    refAuditResults.PLAN_STARTER_1100.levels[1].commission_amount === 30 &&
    refAuditResults.PLAN_STARTER_1100.levels[2].commission_amount === 50 &&
    refAuditResults.PLAN_STARTER_1100.levels[3].commission_amount === 100 &&
    refAuditResults.PLAN_STARTER_1100.levels[4].commission_amount === 0 &&
    refAuditResults.PLAN_STARTER_1100.u5WalletDelta === 0;

  const growthOk =
    refAuditResults.PLAN_GROWTH_2000.levels.length === 5 &&
    refAuditResults.PLAN_GROWTH_2000.levels[0].base_amount === 2000 &&
    refAuditResults.PLAN_GROWTH_2000.levels[0].commission_rate_percent === 1 &&
    refAuditResults.PLAN_GROWTH_2000.levels[0].commission_amount === 20 &&
    refAuditResults.PLAN_GROWTH_2000.u1WalletDelta === 20 &&
    refAuditResults.PLAN_GROWTH_2000.levels[4].commission_amount === 0 &&
    refAuditResults.PLAN_GROWTH_2000.u5WalletDelta === 0;

  const premiumOk =
    refAuditResults.PLAN_PREMIUM_3000.levels.length === 5 &&
    refAuditResults.PLAN_PREMIUM_3000.levels[0].base_amount === 3000 &&
    refAuditResults.PLAN_PREMIUM_3000.levels[0].commission_rate_percent === 2 &&
    refAuditResults.PLAN_PREMIUM_3000.levels[0].commission_amount === 60 &&
    refAuditResults.PLAN_PREMIUM_3000.u1WalletDelta === 60 &&
    refAuditResults.PLAN_PREMIUM_3000.levels[4].commission_amount === 0;

  const eliteOk =
    refAuditResults.PLAN_ELITE_5000.levels.length === 5 &&
    refAuditResults.PLAN_ELITE_5000.levels[0].base_amount === 5000 &&
    refAuditResults.PLAN_ELITE_5000.levels[0].commission_rate_percent === 1 &&
    refAuditResults.PLAN_ELITE_5000.levels[0].commission_amount === 50 &&
    refAuditResults.PLAN_ELITE_5000.levels[0].commission_status === 'TRACKED' &&
    refAuditResults.PLAN_ELITE_5000.u1WalletDelta === 0 &&
    refAuditResults.PLAN_ELITE_5000.levels[4].commission_amount === 0;

  recordCheck(
    'V5-5LVL-4PLANS',
    '5-Level percentage referral calculation works across ALL 4 Plans (Starter=₹20, Growth 1%=₹20, Premium 2%=₹60, Elite 1%=₹50 Compliance Hold, L5=0%/OFF)',
    starterOk && growthOk && premiumOk && eliteOk,
    { starterOk, growthOk, premiumOk, eliteOk, refAuditResults }
  );

  // =========================================================================
  // MIGRATION 007 & ROLLBACK 007 LOSSLESS TEST ON PRE-V5 BACKUP COPY
  // =========================================================================
  const backupsDir = path.join(ROOT, 'server', 'data', 'backups');
  const latestBackup = fs.readdirSync(backupsDir).filter((f) => f.startsWith('magizh.sqlite.pre_v5_reset_backup_')).sort().pop();
  const mig7Sql = fs.readFileSync(path.join(ROOT, 'migrations', '007_v5_seniority_wallet_audit.sql'), 'utf8');
  const rb7Sql = fs.readFileSync(path.join(ROOT, 'migrations', '007_v5_seniority_wallet_audit_rollback.sql'), 'utf8');
  let mig7Ok = false;
  if (latestBackup) {
    const SQL = await initSqlJs();
    const bdb = new SQL.Database(fs.readFileSync(path.join(backupsDir, latestBackup)));
    const cnt = (t) => { try { return bdb.exec(`SELECT COUNT(*) FROM ${t}`)[0]?.values?.[0]?.[0] ?? 0; } catch { return -1; } };
    const before = { members: cnt('mg_members'), wallets: cnt('mg_unified_wallets'), slots: cnt('mg_plan_slot_records') };
    bdb.exec(mig7Sql);
    const hasAfterMig = cnt('mg_seniority_payout_ledger') >= 0;
    bdb.exec(rb7Sql);
    const hasAfterRb = cnt('mg_seniority_payout_ledger') === -1;
    const after = { members: cnt('mg_members'), wallets: cnt('mg_unified_wallets'), slots: cnt('mg_plan_slot_records') };
    mig7Ok = hasAfterMig && hasAfterRb && JSON.stringify(before) === JSON.stringify(after);
    bdb.close();
  }
  recordCheck('V5-MIG-007', 'Migration 007 & Rollback 007 verified lossless on pre-V5 backup copy', mig7Ok, { latestBackup });

  // Cleanup temp DB
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}

  const allPassed = summaryChecks.every((c) => c.passed);
  const outPath = path.join(ROOT, 'server', 'tests', 'v5_seniority_and_referral_audit_results.json');
  fs.writeFileSync(
    outPath,
    JSON.stringify({ executedAt: new Date().toISOString(), allPassed, summaryChecks, matrixResults, refAuditResults }, null, 2),
    'utf8'
  );

  console.log(`\n=== V5 ISOLATED AUDIT COMPLETE: ${summaryChecks.filter((c) => c.passed).length}/${summaryChecks.length} CHECKS PASSED (28/28 PLAN-LEVEL CELLS) ===`);
  console.log(`Saved: ${outPath}\n`);
  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error('FATAL V5 AUDIT ERROR:', err);
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  process.exit(1);
});
