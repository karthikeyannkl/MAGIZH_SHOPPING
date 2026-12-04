import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDb, persistDatabase } from '../db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function initMgMembershipSchema() {
  const db = getDb();
  if (!db) throw new Error('Main Magizh Shopping database is not initialized.');

  const migrationPath = path.join(__dirname, '..', '..', 'migrations', '001_mg_membership_integration.sql');
  if (fs.existsSync(migrationPath)) {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    db.run(sql);
  }

  const migration002Path = path.join(__dirname, '..', '..', 'migrations', '002_wallet_checkout_and_commissions.sql');
  if (fs.existsSync(migration002Path)) {
    const sql2 = fs.readFileSync(migration002Path, 'utf8');
    db.run(sql2);
  }

  const migration003Path = path.join(__dirname, '..', '..', 'migrations', '003_b5_cleanup_and_canonical_identity.sql');
  if (fs.existsSync(migration003Path)) {
    const sql3 = fs.readFileSync(migration003Path, 'utf8');
    db.run(sql3);
  }

  const migration004Path = path.join(__dirname, '..', '..', 'migrations', '004_mg_multi_plan_membership.sql');
  if (fs.existsSync(migration004Path)) {
    const sql4 = fs.readFileSync(migration004Path, 'utf8');
    db.run(sql4);
  }

  seedDefaultMgLevels(db);
  seedDefaultMgRootSponsor(db);
  seedDefaultMgPaymentConfig(db);
  seedInitialSolvencyPoolIfEmpty(db);
  seedDefaultCommissionConfigs(db);
  seedOriginalStarterPlanAndBackfill(db);

  persistDatabase();
  console.log('[MG Integration] Unified MG Membership schema (001 + 002 + 003 + 004 Multi-Plan) initialized & verified on magizh.sqlite.');
}

function seedDefaultMgLevels(db) {
  const countRes = db.exec('SELECT COUNT(*) FROM mg_membership_levels');
  if ((countRes[0]?.values[0]?.[0] || 0) > 0) return;

  const nowIso = new Date().toISOString();
  const levels = [
    { num: 1, name: 'Level 1 (Entry)', fee: 1100.0, reqCount: 5, maxSlots: 5, slotInc: 1000.0, totalInc: 5000.0, refReq: 3 },
    { num: 2, name: 'Level 2 (Bronze)', fee: 3500.0, reqCount: 10, maxSlots: 10, slotInc: 1000.0, totalInc: 10000.0, refReq: 6 },
    { num: 3, name: 'Level 3 (Silver)', fee: 7000.0, reqCount: 10, maxSlots: 10, slotInc: 2000.0, totalInc: 20000.0, refReq: 9 },
    { num: 4, name: 'Level 4 (Gold)', fee: 15000.0, reqCount: 5, maxSlots: 5, slotInc: 6000.0, totalInc: 30000.0, refReq: 12 },
    { num: 5, name: 'Level 5 (Diamond)', fee: 25000.0, reqCount: 5, maxSlots: 5, slotInc: 10000.0, totalInc: 50000.0, refReq: 15 },
    { num: 6, name: 'Level 6 (Crown)', fee: 40000.0, reqCount: 5, maxSlots: 5, slotInc: 16000.0, totalInc: 80000.0, refReq: 18 },
    { num: 7, name: 'Level 7 (Ambassador)', fee: 60000.0, reqCount: 5, maxSlots: 5, slotInc: 24000.0, totalInc: 120000.0, refReq: 21 }
  ];

  for (const lvl of levels) {
    db.run(`
      INSERT INTO mg_membership_levels (
        level_number, name, upgrade_amount, required_qualifying_count,
        max_slots_per_member, incentive_amount_per_slot, total_level_incentive,
        referral_qualification_required, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
    `, [lvl.num, lvl.name, lvl.fee, lvl.reqCount, lvl.maxSlots, lvl.slotInc, lvl.totalInc, lvl.refReq, nowIso, nowIso]);
  }
}

function seedDefaultMgRootSponsor(db) {
  const res = db.exec("SELECT COUNT(*) FROM mg_members WHERE member_id = 'MG00000'");
  if ((res[0]?.values[0]?.[0] || 0) > 0) return;

  const nowIso = new Date().toISOString();
  db.run(`
    INSERT OR IGNORE INTO mg_members (
      id, shopping_user_id, member_id, name, email, phone,
      sponsor_id, membership_status, membership_activated_at, mg_level,
      city, state, created_at, updated_at
    ) VALUES (
      'mg_root_001', 'user-admin-1', 'MG00000', 'Magizh Super Administrator', 'admin@magizh.in', '9876543210',
      NULL, 'ACTIVE', ?, 7, 'Namakkal', 'Tamil Nadu', ?, ?
    )
  `, [nowIso, nowIso, nowIso]);

  db.run(`
    INSERT OR IGNORE INTO mg_unified_wallets (
      user_id, member_id, shopping_cash_balance, mg_coin_balance,
      withdrawal_cash_balance, lifetime_earnings, updated_at
    ) VALUES ('mg_root_001', 'MG00000', 50000.0, 10000.0, 50000.0, 110000.0, ?)
  `, [nowIso]);
}

function seedDefaultMgPaymentConfig(db) {
  const cfgRes = db.exec('SELECT COUNT(*) FROM mg_admin_payment_config');
  if ((cfgRes[0]?.values[0]?.[0] || 0) > 0) return;

  const nowIso = new Date().toISOString();
  db.run(`
    INSERT INTO mg_admin_payment_config (
      id, primary_account,
      bank_name, account_holder_name, account_number, ifsc_code, branch, upi_id, qr_code_url,
      bank_name_1, account_holder_name_1, account_number_1, ifsc_code_1, branch_1, upi_id_1, qr_code_url_1,
      bank_name_2, account_holder_name_2, account_number_2, ifsc_code_2, branch_2, upi_id_2, qr_code_url_2,
      updated_at
    ) VALUES (
      1, '1',
      'State Bank of India', 'MAGIZH SHOPPING PRIVATE LIMITED', '41234567890', 'SBIN0001234', 'Namakkal Main Branch', 'magizhshopping@upi', '',
      'State Bank of India', 'MAGIZH SHOPPING PRIVATE LIMITED', '41234567890', 'SBIN0001234', 'Namakkal Main Branch', 'magizhshopping@upi', '',
      'HDFC Bank', 'MAGIZH SHOPPING PRIVATE LIMITED', '50200012345678', 'HDFC0000456', 'Namakkal Urban Branch', 'magizhpay@upi', '',
      ?
    )
  `, [nowIso]);
}

function seedInitialSolvencyPoolIfEmpty(db) {
  const res = db.exec('SELECT COUNT(*) FROM mg_retail_sales_profit_ledger');
  if ((res[0]?.values[0]?.[0] || 0) > 0) return;
  const nowIso = new Date().toISOString();
  db.run(`
    INSERT INTO mg_retail_sales_profit_ledger (
      order_id, order_date, product_sales_gross, product_cost_cogs,
      gross_profit, operating_expenses, net_retail_profit, sales_incentive_budget_pool, created_at
    ) VALUES ('MAGIZH-RETAIL-POOL-INIT', ?, 500000.0, 275000.0, 225000.0, 75000.0, 150000.0, 60000.0, ?)
  `, [nowIso, nowIso]);
}

function seedDefaultCommissionConfigs(db) {
  const countRes = db.exec('SELECT COUNT(*) FROM mg_commission_config');
  if ((countRes[0]?.values[0]?.[0] || 0) >= 2) return;

  const nowIso = new Date().toISOString();

  // Section A: Product Purchase Commission -> MG Coin Wallet (L1=2%, L2=3%, L3=5%, L4=10%)
  db.run(`
    INSERT OR IGNORE INTO mg_commission_config (
      config_type, title, destination_wallet,
      l1_percent, l2_percent, l3_percent, l4_percent,
      l1_enabled, l2_enabled, l3_enabled, l4_enabled,
      calculation_base_policy, calculation_base_description,
      policy_approved, policy_approved_by, policy_approved_at,
      updated_by, updated_at
    ) VALUES (
      'PRODUCT_PURCHASE_MG_COIN',
      'Product Purchase Referral Commission – MG Coin',
      'MG_COIN',
      2.0, 3.0, 5.0, 10.0,
      1, 1, 1, 1,
      'ELIGIBLE_SUBTOTAL_AFTER_DISCOUNT',
      'Calculated strictly on Eligible Product Merchandise Subtotal after Coupon & Wallet Discounts, EXCLUDING delivery charges, taxes, and refunded amounts. Credited ONLY after order payment is verified/delivered.',
      1, 'System Seed (Staging Verification)', ?,
      'System', ?
    )
  `, [nowIso, nowIso]);

  // Section B: Level Upgrade Commission -> Shopping Cash Wallet (L1=2%, L2=3%, L3=5%, L4=10%)
  db.run(`
    INSERT OR IGNORE INTO mg_commission_config (
      config_type, title, destination_wallet,
      l1_percent, l2_percent, l3_percent, l4_percent,
      l1_enabled, l2_enabled, l3_enabled, l4_enabled,
      calculation_base_policy, calculation_base_description,
      policy_approved, policy_approved_by, policy_approved_at,
      updated_by, updated_at
    ) VALUES (
      'LEVEL_UPGRADE_SHOPPING_CASH',
      'Level Upgrade Commission – Shopping Cash',
      'SHOPPING_CASH',
      2.0, 3.0, 5.0, 10.0,
      1, 1, 1, 1,
      'APPROVED_UPGRADE_FEE_RECEIVED',
      'Calculated strictly on the Actual Approved Level Upgrade Fee received (e.g., Level 2 ₹3,500), EXCLUDING non-commissionable fees. Credited ONLY after Admin confirms & approves the upgrade.',
      1, 'System Seed (Staging Verification)', ?,
      'System', ?
    )
  `, [nowIso, nowIso]);
}

export const ORIGINAL_STARTER_PLAN_ID = 'PLAN_STARTER_1100';

function seedOriginalStarterPlanAndBackfill(db) {
  const nowIso = new Date().toISOString();

  // 1. Seed Original ₹1,100 Starter Plan (100% preserving approved ₹1,100 configuration)
  const existingStarter = db.exec('SELECT plan_id FROM mg_membership_plans WHERE plan_id = ?', [ORIGINAL_STARTER_PLAN_ID]);
  if (!existingStarter[0] || !existingStarter[0].values[0]) {
    const benefits = [
      '₹1,000 Shopping Cash credited on activation',
      '1,000 MG Coins credited on activation',
      'Independent Level 1–Level 7 Seniority & 5-Slot Sales Incentive tracking',
      '4-Tier Referral Income (L1: ₹20, L2: ₹30, L3: ₹50, L4: ₹100)',
      'Lifetime membership validity with zero renewal required'
    ];
    db.run(`
      INSERT OR IGNORE INTO mg_membership_plans (
        plan_id, plan_code, plan_name, joining_amount,
        duration_type, duration_days, grace_period_days,
        description, benefits_json,
        activation_shopping_cash, activation_mg_coins,
        referral_payout_enabled, referral_tier1_amount, referral_tier2_amount, referral_tier3_amount, referral_tier4_amount,
        is_original_plan, status, current_version, created_by, created_at, updated_at
      ) VALUES (
        ?, 'STARTER', 'Starter', 1100.0,
        'LIFETIME', NULL, 15,
        'Original approved Magizh Shopping MG Membership plan (₹1,100) with ₹1,000 Shopping Cash + 1,000 MG Coins activation credit, L1–L7 Level Tracking & 4-tier referrals.',
        ?,
        1000.0, 1000.0,
        1, 20.0, 30.0, 50.0, 100.0,
        1, 'ACTIVE', 1, 'System', ?, ?
      )
    `, [ORIGINAL_STARTER_PLAN_ID, JSON.stringify(benefits), nowIso, nowIso]);

    db.run(`
      INSERT OR IGNORE INTO mg_membership_plan_versions (
        plan_id, version_number, config_snapshot_json, changed_by, change_reason, created_at
      ) VALUES (?, 1, ?, 'System', 'Initial migration of approved original ₹1,100 Starter plan', ?)
    `, [
      ORIGINAL_STARTER_PLAN_ID,
      JSON.stringify({
        plan_id: ORIGINAL_STARTER_PLAN_ID,
        plan_code: 'STARTER',
        plan_name: 'Starter',
        joining_amount: 1100.0,
        duration_type: 'LIFETIME',
        duration_days: null,
        grace_period_days: 15,
        activation_shopping_cash: 1000.0,
        activation_mg_coins: 1000.0,
        referral_payout_enabled: true,
        is_original_plan: true
      }),
      nowIso
    ]);
  }

  // 2. Copy exact approved L1–L7 rules from mg_membership_levels into mg_plan_level_configurations for Starter
  const existingLvls = db.exec(
    'SELECT level_number, name, upgrade_amount, required_qualifying_count, max_slots_per_member, incentive_amount_per_slot, total_level_incentive, referral_qualification_required, status FROM mg_membership_levels WHERE level_number <= 50 ORDER BY level_number ASC'
  );
  if (existingLvls[0]) {
    for (const row of existingLvls[0].values) {
      const [lvlNum, name, upgAmt, reqCnt, maxSlots, incPerSlot, totInc, refReq, st] = row;
      db.run(`
        INSERT OR IGNORE INTO mg_plan_level_configurations (
          plan_id, level_number, name, upgrade_amount,
          required_qualifying_count, max_slots_per_member, incentive_amount_per_slot,
          total_level_incentive, referral_qualification_required,
          option_a_enabled, option_b_enabled, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
      `, [ORIGINAL_STARTER_PLAN_ID, lvlNum, name, upgAmt, reqCnt, maxSlots, incPerSlot, totInc, refReq, st || 'ACTIVE', nowIso, nowIso]);
    }
  }

  // 3. Lossless Idempotent Backfill of Existing ₹1,100 Members -> Starter Plan Enrollments
  //    Preserves EVERY existing MG Member ID untouched; creates ZERO duplicate wallet transactions!
  const membersRes = db.exec(`
    SELECT id, shopping_user_id, member_id, sponsor_id, membership_status,
           membership_activated_at, mg_level, created_at
    FROM mg_members
  `);
  if (membersRes[0]) {
    const starterSnap = JSON.stringify({
      plan_id: ORIGINAL_STARTER_PLAN_ID,
      plan_code: 'STARTER',
      plan_name: 'Starter',
      joining_amount: 1100.0,
      duration_type: 'LIFETIME',
      activation_shopping_cash: 1000.0,
      activation_mg_coins: 1000.0,
      referral_payout_enabled: true
    });
    for (const row of membersRes[0].values) {
      const [, shopUid, memberId, sponsorId, mStatus, activatedAt, mgLvl, createdAt] = row;
      const enrollmentId = `ENR-STARTER-${memberId}`;
      const payStatus = mStatus === 'ACTIVE' ? 'APPROVED' : mStatus === 'PAYMENT_SUBMITTED' ? 'SUBMITTED' : mStatus === 'REJECTED' ? 'REJECTED' : 'PENDING';
      const appStatus = mStatus === 'ACTIVE' ? 'APPROVED' : mStatus === 'REJECTED' ? 'REJECTED' : 'PENDING';
      const enrStatus = mStatus === 'ACTIVE' ? 'ACTIVE' : mStatus === 'PAYMENT_SUBMITTED' ? 'PAYMENT_SUBMITTED' : mStatus === 'REJECTED' ? 'REJECTED' : 'PENDING_PAYMENT';

      // Lookup latest legacy application UTR/screenshot if present
      const appRes = db.exec(
        'SELECT payment_method, payment_utr, payment_screenshot_url, reviewed_by, reviewed_at, admin_notes FROM mg_membership_applications WHERE UPPER(member_id) = ? ORDER BY id DESC LIMIT 1',
        [memberId.toUpperCase()]
      );
      const [payMethod, payUtr, payShot, revBy, revAt, admNotes] = appRes[0]?.values[0] || ['UPI', '', '', 'LegacyMigration', activatedAt || createdAt, 'Migrated original ₹1,100 member'];

      db.run(`
        INSERT OR IGNORE INTO mg_member_plan_enrollments (
          enrollment_id, member_id, shopping_user_id, plan_id, plan_code,
          plan_version_id, config_snapshot_json, joining_amount,
          payment_method, payment_utr, payment_screenshot_url,
          payment_status, approval_status, enrollment_status,
          current_level, activation_date, expiry_date, grace_until, renewal_count,
          sponsor_id, reviewed_by, reviewed_at, admin_notes, idempotency_key,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'STARTER', 1, ?, 1100.0, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, ?, ?, ?, ?, ?, ?, ?)
      `, [
        enrollmentId, memberId, shopUid || memberId, ORIGINAL_STARTER_PLAN_ID,
        starterSnap,
        payMethod || 'UPI', payUtr || '', payShot || '',
        payStatus, appStatus, enrStatus,
        mgLvl || 1, activatedAt || null,
        sponsorId || null, revBy || null, revAt || null, admNotes || 'Original ₹1,100 Starter enrollment',
        `MIGRATE-STARTER-${memberId}`,
        createdAt || nowIso, nowIso
      ]);

      // Record idempotency key for already-activated members so activation bonus can never double-credit
      if (mStatus === 'ACTIVE') {
        db.run(`
          INSERT OR IGNORE INTO mg_plan_financial_idempotency (
            idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
          ) VALUES (?, 'PLAN_ACTIVATION_CREDIT', ?, ?, ?, 1000.0, ?)
        `, [`ACT-CREDIT-${enrollmentId}`, memberId, ORIGINAL_STARTER_PLAN_ID, enrollmentId, activatedAt || nowIso]);
      }
    }
  }

  // 4. Lossless Backfill of Existing Seniority Queue -> Starter Plan Seniority Queue
  const qRes = db.exec(`
    SELECT level_number, member_id, user_id, seniority_number, approval_timestamp,
           active_slots_earned, COALESCE(current_slot_progress, 0), COALESCE(counted_in_slot_engine, 0),
           is_active_head, queue_status, created_at
    FROM mg_member_seniority_queue
    WHERE level_number <= 50
    ORDER BY level_number ASC, seniority_number ASC
  `);
  if (qRes[0]) {
    for (const row of qRes[0].values) {
      const [lvl, memberId, userId, senNum, appTs, slotsEarned, curProg, counted, isHead, qStatus, cat] = row;
      const enrollmentId = `ENR-STARTER-${memberId}`;
      db.run(`
        INSERT OR IGNORE INTO mg_plan_seniority_queues (
          plan_id, level_number, enrollment_id, member_id, user_id,
          seniority_number, approval_timestamp, active_slots_earned,
          current_slot_progress, counted_in_slot_engine, is_active_head,
          queue_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [ORIGINAL_STARTER_PLAN_ID, lvl, enrollmentId, memberId, userId, senNum, appTs, slotsEarned, curProg, counted, isHead, qStatus, cat]);
    }
  }

  // 5. Lossless Backfill of Existing Slot Ledger -> Starter Plan Slot Records
  const sRes = db.exec(`
    SELECT level_number, member_id, slot_number, required_qualifying_count,
           completed_qualifying_count, slot_opened_at, incentive_amount,
           eligibility_status, admin_review_status, payment_status,
           cash_payment_date, cash_payment_utr, admin_remarks, created_at
    FROM mg_seniority_slot_ledger
    WHERE level_number <= 50
  `);
  if (sRes[0]) {
    for (const row of sRes[0].values) {
      const [lvl, memberId, slotNum, reqCnt, compCnt, openAt, incAmt, eligSt, admRev, paySt, payDate, payUtr, admRem, cat] = row;
      const enrollmentId = `ENR-STARTER-${memberId}`;
      const qLookup = db.exec(
        'SELECT queue_id FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = ? AND enrollment_id = ?',
        [ORIGINAL_STARTER_PLAN_ID, lvl, enrollmentId]
      );
      const qId = qLookup[0]?.values[0]?.[0] || 0;
      db.run(`
        INSERT OR IGNORE INTO mg_plan_slot_records (
          plan_id, level_number, queue_id, enrollment_id, member_id,
          slot_number, required_qualifying_count, completed_qualifying_count,
          slot_opened_at, incentive_amount, eligibility_status,
          admin_review_status, payment_status, cash_payment_date,
          cash_payment_utr, admin_remarks, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        ORIGINAL_STARTER_PLAN_ID, lvl, qId, enrollmentId, memberId,
        slotNum, reqCnt, compCnt, openAt, incAmt,
        eligSt, admRev, paySt, payDate ?? null, payUtr ?? null, admRem ?? null, cat
      ]);
    }
  }
}
