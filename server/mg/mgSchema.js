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

  const migration005Path = path.join(__dirname, '..', '..', 'migrations', '005_unified_v4_enhancements.sql');
  if (fs.existsSync(migration005Path)) {
    const sql5 = fs.readFileSync(migration005Path, 'utf8');
    db.run(sql5);
  }

  const migration006Path = path.join(__dirname, '..', '..', 'migrations', '006_plan_wise_v4_1_integrity.sql');
  if (fs.existsSync(migration006Path)) {
    const sql6 = fs.readFileSync(migration006Path, 'utf8');
    db.run(sql6);
  }

  const migration007Path = path.join(__dirname, '..', '..', 'migrations', '007_v5_seniority_wallet_audit.sql');
  if (fs.existsSync(migration007Path)) {
    const sql7 = fs.readFileSync(migration007Path, 'utf8');
    db.run(sql7);
  }

  const migration008Path = path.join(__dirname, '..', '..', 'migrations', '008_central_incentive_claims_and_withdrawal.sql');
  if (fs.existsSync(migration008Path)) {
    const sql8 = fs.readFileSync(migration008Path, 'utf8');
    db.run(sql8);
  }

  const migration009Path = path.join(__dirname, '..', '..', 'migrations', '009_v6_3_member_id_isolation_and_level_benefits.sql');
  if (fs.existsSync(migration009Path)) {
    const sql9 = fs.readFileSync(migration009Path, 'utf8');
    db.run(sql9);
  }

  const migration010Path = path.join(__dirname, '..', '..', 'migrations', '010_v6_4_plan_level_claim_and_withdrawal_methods.sql');
  if (fs.existsSync(migration010Path)) {
    const sql10 = fs.readFileSync(migration010Path, 'utf8');
    db.run(sql10);
  }

  const migration011Path = path.join(__dirname, '..', '..', 'migrations', '011_v6_5_live_credit_notifications.sql');
  if (fs.existsSync(migration011Path)) {
    const sql11 = fs.readFileSync(migration011Path, 'utf8');
    db.run(sql11);
  }

  const migration012Path = path.join(__dirname, '..', '..', 'migrations', '012_v6_6_company_account_expiry_and_referral_rules.sql');
  if (fs.existsSync(migration012Path)) {
    const sql12 = fs.readFileSync(migration012Path, 'utf8');
    db.run(sql12);
  }

  const migration013Path = path.join(__dirname, '..', '..', 'migrations', '013_partner_verification_and_central_wallet_usage.sql');
  if (fs.existsSync(migration013Path)) {
    const sql13 = fs.readFileSync(migration013Path, 'utf8');
    db.run(sql13);
  }

  const migration014Path = path.join(__dirname, '..', '..', 'migrations', '014_partner_receivable_wallet.sql');
  if (fs.existsSync(migration014Path)) {
    const sql14 = fs.readFileSync(migration014Path, 'utf8');
    db.run(sql14);
  }

  const migration015Path = path.join(__dirname, '..', '..', 'migrations', '015_partner_visibility_and_archive.sql');
  if (fs.existsSync(migration015Path)) {
    const sql15 = fs.readFileSync(migration015Path, 'utf8');
    db.run(sql15);
  }

  // Ensure MG786369 permanent columns & values exist BEFORE installing Migration 016 immutability triggers
  applyPermanentCompanyRootColumnsAndRecord(db);

  const migration016Path = path.join(__dirname, '..', '..', 'migrations', '016_permanent_company_root_account.sql');
  if (fs.existsSync(migration016Path)) {
    const sql16 = fs.readFileSync(migration016Path, 'utf8');
    db.run(sql16);
  }

  const migration017Path = path.join(__dirname, '..', '..', 'migrations', '017_company_root_and_ledger_immutability_hardening.sql');
  if (fs.existsSync(migration017Path)) {
    const sql17 = fs.readFileSync(migration017Path, 'utf8');
    db.run(sql17);
  }

  const migration018Path = path.join(__dirname, '..', '..', 'migrations', '018_company_login_auth.sql');
  if (fs.existsSync(migration018Path)) {
    const sql18 = fs.readFileSync(migration018Path, 'utf8');
    db.run(sql18);
  }

  const migration019Path = path.join(__dirname, '..', '..', 'migrations', '019_continuous_commission_notifications_and_direct_upgrade.sql');
  if (fs.existsSync(migration019Path)) {
    const sql19 = fs.readFileSync(migration019Path, 'utf8');
    db.run(sql19);
  }

  const migration020Path = path.join(__dirname, '..', '..', 'migrations', '020_upgrade_idempotency_and_company_position_hardening.sql');
  if (fs.existsSync(migration020Path)) {
    const sql20 = fs.readFileSync(migration020Path, 'utf8');
    db.run(sql20);
  }

  applyV4AdditiveColumnsAndMultiMobileSupport(db);
  applyV612PhonePePaymentConfigColumns(db);
  applyV613CompanyPositionLedgerColumns(db);
  seedDefaultMgLevels(db);
  seedDefaultMgRootSponsor(db);
  seedDefaultMgPaymentConfig(db);
  seedInitialSolvencyPoolIfEmpty(db);
  seedDefaultCommissionConfigs(db);
  seedOriginalStarterPlanAndBackfill(db);
  seedDefaultAdditionalThreePlansIfMissing(db);
  seedDefaultEmailAndFiveLevelConfig(db);
  seedPlanFiveLevelConfigsAndBackfillPlanIds(db);
  seedV64CentralWithdrawalConfigAndFiveSlotsPerLevel(db);
  seedV66CompanyAccountAndPlanDurations(db);
  applyPermanentCompanyRootColumnsAndRecord(db);

  persistDatabase();
  console.log('[MG Integration] Unified MG Membership schema (001–020 Atomic Upgrade Idempotency & Position-Level Company Ledgers) initialized & verified on magizh.sqlite.');
}

function applyV613CompanyPositionLedgerColumns(db) {
  // Strictly additive columns for per-position U1-U5 Company Ledger accountability.
  // Never touches existing rows or any of the 14 MG786369 SQLite protection triggers.
  for (const tbl of ['mg_company_upgrade_ledger', 'mg_company_referral_ledger']) {
    try {
      const info = db.exec(`PRAGMA table_info(${tbl})`);
      const cols = new Set((info[0]?.values || []).map((r) => String(r[1] || '').toLowerCase()));
      if (!cols.has('upline_position')) {
        db.run(`ALTER TABLE ${tbl} ADD COLUMN upline_position INTEGER DEFAULT 1`);
      }
      if (!cols.has('blocking_member_id')) {
        db.run(`ALTER TABLE ${tbl} ADD COLUMN blocking_member_id TEXT`);
      }
    } catch (err) {
      console.warn(`[MG Schema] Additive position column check skipped for ${tbl}:`, err.message);
    }
  }
}

function applyV612PhonePePaymentConfigColumns(db) {
  try {
    const info = db.exec('PRAGMA table_info(mg_admin_payment_config)');
    const cols = new Set((info[0]?.values || []).map((r) => String(r[1] || '').toLowerCase()));
    if (!cols.has('phonepe_upi_id')) {
      db.run("ALTER TABLE mg_admin_payment_config ADD COLUMN phonepe_upi_id TEXT DEFAULT ''");
    }
    if (!cols.has('phonepe_qr_url')) {
      db.run("ALTER TABLE mg_admin_payment_config ADD COLUMN phonepe_qr_url TEXT DEFAULT ''");
    }
    if (!cols.has('phonepe_merchant_name')) {
      db.run("ALTER TABLE mg_admin_payment_config ADD COLUMN phonepe_merchant_name TEXT DEFAULT ''");
    }
  } catch (err) {
    console.warn('[MG Schema] Additive PhonePe payment config column check skipped:', err.message);
  }
}

function seedDefaultMgLevels(db) {
  const countRes = db.exec('SELECT COUNT(*) FROM mg_membership_levels');
  if ((countRes[0]?.values[0]?.[0] || 0) > 0) return;

  const nowIso = new Date().toISOString();
  const levels = [
    { num: 1, name: 'Level 1 (Entry)', fee: 1100.0, reqCount: 5, maxSlots: 5, slotInc: 1000.0, totalInc: 5000.0, refReq: 3 },
    { num: 2, name: 'Level 2 (Bronze)', fee: 3500.0, reqCount: 10, maxSlots: 5, slotInc: 2000.0, totalInc: 10000.0, refReq: 6 },
    { num: 3, name: 'Level 3 (Silver)', fee: 7000.0, reqCount: 10, maxSlots: 5, slotInc: 4000.0, totalInc: 20000.0, refReq: 9 },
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
    ) VALUES ('mg_root_001', 'MG00000', 0.0, 0.0, 0.0, 0.0, ?)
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
    WHERE UPPER(member_id) != 'MG00000'
      AND (
        membership_status IN ('ACTIVE', 'PAYMENT_SUBMITTED')
        OR EXISTS (SELECT 1 FROM mg_membership_applications a WHERE UPPER(a.member_id) = UPPER(mg_members.member_id))
      )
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
      // Never duplicate queue rows that already exist for this (plan, level, member)
      const qExists = db.exec(
        'SELECT 1 FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = ? AND UPPER(member_id) = UPPER(?) LIMIT 1',
        [ORIGINAL_STARTER_PLAN_ID, lvl, memberId]
      );
      if (qExists[0] && qExists[0].values[0]) continue;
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
      // Never duplicate slots that already exist in mg_plan_slot_records for this (plan, level, member, slot_number)!
      const alreadyExists = db.exec(
        'SELECT 1 FROM mg_plan_slot_records WHERE plan_id = ? AND level_number = ? AND UPPER(member_id) = UPPER(?) AND slot_number = ? LIMIT 1',
        [ORIGINAL_STARTER_PLAN_ID, lvl, memberId, slotNum]
      );
      if (alreadyExists[0] && alreadyExists[0].values[0]) continue;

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

// =============================================================================
// MIGRATION 005 HELPERS: LOSSLESS 5-ACCOUNTS-PER-MOBILE + PROFILE + 5-LEVEL + EMAIL
// =============================================================================
function applyV4AdditiveColumnsAndMultiMobileSupport(db) {
  // 1. Losslessly relax UNIQUE on users.mobile (if present) so up to 5 Member IDs can share a mobile
  try {
    const tblRes = db.exec("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'");
    const usersSql = tblRes[0]?.values?.[0]?.[0] || '';
    if (/mobile\s+TEXT\s+UNIQUE/i.test(usersSql)) {
      const infoRes = db.exec('PRAGMA table_info(users)');
      const cols = (infoRes[0]?.values || []).map((r) => ({
        name: r[1],
        type: r[2] || 'TEXT',
        notnull: r[3] === 1,
        dflt: r[4],
        pk: r[5] === 1,
      }));
      const colNames = cols.map((c) => `"${c.name}"`).join(', ');
      const colDefs = cols.map((c) => {
        let def = `"${c.name}" ${c.type}`;
        if (c.pk) def += ' PRIMARY KEY';
        if (c.name === 'email') def += ' UNIQUE';
        if (c.notnull && !c.pk) def += ' NOT NULL';
        if (c.dflt !== null && c.dflt !== undefined) def += ` DEFAULT ${c.dflt}`;
        return def;
      }).join(',\n  ');

      db.run('PRAGMA foreign_keys = OFF;');
      db.run('BEGIN TRANSACTION;');
      try {
        db.run(`CREATE TABLE users_v4_migrated (\n  ${colDefs}\n);`);
        db.run(`INSERT INTO users_v4_migrated (${colNames}) SELECT ${colNames} FROM users;`);
        db.run('DROP TABLE users;');
        db.run('ALTER TABLE users_v4_migrated RENAME TO users;');
        db.run('CREATE INDEX IF NOT EXISTS idx_users_mobile ON users(mobile);');
        db.run('CREATE INDEX IF NOT EXISTS idx_users_member_id ON users(member_id);');
        db.run('COMMIT;');
        console.log('[Migration 005] Losslessly updated users table to allow up to 5 separate MG Member IDs per mobile number.');
      } catch (migErr) {
        try { db.run('ROLLBACK;'); } catch (_) {}
        console.error('[Migration 005] users table rebuild rolled back safely:', migErr.message);
      } finally {
        db.run('PRAGMA foreign_keys = ON;');
      }
    } else {
      db.run('CREATE INDEX IF NOT EXISTS idx_users_mobile ON users(mobile);');
      db.run('CREATE INDEX IF NOT EXISTS idx_users_member_id ON users(member_id);');
    }
  } catch (err) {
    console.warn('[Migration 005] users mobile-limit check note:', err.message);
  }

  const addColsIfMissing = (tableName, colsSpec) => {
    try {
      const info = db.exec(`PRAGMA table_info(${tableName})`);
      if (!info[0]) return;
      const existing = new Set(info[0].values.map((v) => v[1]));
      for (const [col, def] of colsSpec) {
        if (!existing.has(col)) {
          try { db.run(`ALTER TABLE ${tableName} ADD COLUMN ${col} ${def};`); } catch (_) {}
        }
      }
    } catch (_) {}
  };

  addColsIfMissing('users', [
    ['dob', "TEXT DEFAULT ''"],
    ['date_of_birth', "TEXT DEFAULT ''"],
    ['door_number', "TEXT DEFAULT ''"],
    ['street', "TEXT DEFAULT ''"],
    ['area', "TEXT DEFAULT ''"],
    ['city', "TEXT DEFAULT ''"],
    ['district', "TEXT DEFAULT ''"],
    ['state', "TEXT DEFAULT ''"],
    ['pincode', "TEXT DEFAULT ''"],
    ['email_verified_at', 'TEXT'],
    ['account_activated_at', 'TEXT'],
  ]);

  addColsIfMissing('mg_members', [
    ['dob', "TEXT DEFAULT ''"],
    ['date_of_birth', "TEXT DEFAULT ''"],
    ['door_number', "TEXT DEFAULT ''"],
    ['street', "TEXT DEFAULT ''"],
    ['area', "TEXT DEFAULT ''"],
    ['district', "TEXT DEFAULT ''"],
    ['email_verified', 'INTEGER NOT NULL DEFAULT 0'],
    ['email_verified_at', 'TEXT'],
  ]);

  addColsIfMissing('mg_commission_config', [
    ['l5_percent', 'REAL NOT NULL DEFAULT 0.0'],
    ['l5_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['max_total_commission_percent', 'REAL NOT NULL DEFAULT 30.0'],
  ]);

  addColsIfMissing('mg_membership_plans', [
    ['referral_tier5_amount', 'REAL NOT NULL DEFAULT 0.0'],
    ['duration_months', 'INTEGER DEFAULT NULL'],
  ]);

  addColsIfMissing('mg_unified_wallet_transactions', [
    ['plan_id', 'TEXT DEFAULT NULL'],
  ]);

  addColsIfMissing('mg_incentive_withdrawal_requests', [
    ['plan_id', "TEXT DEFAULT 'PLAN_STARTER_1100'"],
  ]);

  addColsIfMissing('mg_plan_slot_records', [
    ['triggering_queue_id', 'INTEGER DEFAULT NULL'],
    ['triggering_member_id', 'TEXT DEFAULT NULL'],
    ['wallet_credited', 'INTEGER NOT NULL DEFAULT 0'],
    ['wallet_tx_ref', 'TEXT DEFAULT NULL'],
  ]);

  addColsIfMissing('mg_plan_five_level_config', [
    ['compliance_payout_mode', "TEXT NOT NULL DEFAULT 'STAGING_TEST'"],
  ]);

  // V6.3: Member-ID Order Isolation & Atomic Idempotency columns on orders
  addColsIfMissing('orders', [
    ['member_id', 'TEXT DEFAULT NULL'],
    ['idempotency_key', 'TEXT DEFAULT NULL'],
  ]);
  try {
    db.run('CREATE INDEX IF NOT EXISTS idx_orders_member_id ON orders(member_id);');
    db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key ON orders(idempotency_key) WHERE idempotency_key IS NOT NULL;');
    // Backfill orders.member_id strictly by exact customer_id = users.id (NEVER by phone!)
    db.run(`
      UPDATE orders
      SET member_id = (
        SELECT UPPER(COALESCE(m.member_id, u.member_id))
        FROM users u
        LEFT JOIN mg_members m ON m.shopping_user_id = u.id
        WHERE u.id = orders.customer_id
        LIMIT 1
      )
      WHERE member_id IS NULL AND customer_id IS NOT NULL
    `);
  } catch (_) {}

  // V6.3: Plan-Wise Level Benefit Configuration columns (independently editable per Plan x Level)
  addColsIfMissing('mg_plan_level_configurations', [
    ['shopping_cash_percent', 'REAL NOT NULL DEFAULT 0.0'],
    ['shopping_cash_amount', 'REAL NOT NULL DEFAULT 0.0'],
    ['mg_coin_percent', 'REAL NOT NULL DEFAULT 0.0'],
    ['mg_coin_amount', 'REAL NOT NULL DEFAULT 0.0'],
    ['level_incentive_percent', 'REAL NOT NULL DEFAULT 0.0'],
    ['round_total_incentive', 'REAL NOT NULL DEFAULT 0.0'],
  ]);
  try {
    // Initialize round_total_incentive from total_level_incentive where not yet customized
    db.run(`
      UPDATE mg_plan_level_configurations
      SET round_total_incentive = total_level_incentive
      WHERE round_total_incentive = 0 AND total_level_incentive > 0
    `);
    // Initialize Level 1 Shopping Cash & MG Coin amounts from each plan's configured activation benefits where 0
    db.run(`
      UPDATE mg_plan_level_configurations
      SET shopping_cash_amount = COALESCE((SELECT p.activation_shopping_cash FROM mg_membership_plans p WHERE p.plan_id = mg_plan_level_configurations.plan_id), 0),
          mg_coin_amount = COALESCE((SELECT p.activation_mg_coins FROM mg_membership_plans p WHERE p.plan_id = mg_plan_level_configurations.plan_id), 0)
      WHERE level_number = 1 AND shopping_cash_amount = 0 AND mg_coin_amount = 0
    `);
  } catch (_) {}

  addColsIfMissing('mg_central_withdrawal_requests', [
    ['withdrawal_method', "TEXT DEFAULT ''"],
    ['eligible_base_amount', 'REAL NOT NULL DEFAULT 0.0'],
    ['bonus_percent_applied', 'REAL NOT NULL DEFAULT 0.0'],
    ['bonus_amount', 'REAL NOT NULL DEFAULT 0.0'],
    ['shopping_cash_credit_amount', 'REAL NOT NULL DEFAULT 0.0'],
    ['bank_split_percent_applied', 'REAL NOT NULL DEFAULT 0.0'],
    ['shopping_cash_split_percent_applied', 'REAL NOT NULL DEFAULT 0.0'],
    ['bank_payout_amount', 'REAL NOT NULL DEFAULT 0.0'],
    ['shopping_cash_tx_ref', "TEXT DEFAULT ''"],
    ['idempotency_key', 'TEXT'],
  ]);
  addColsIfMissing('mg_plan_five_level_config', [
    ['l6_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['l7_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['l6_percent', 'REAL NOT NULL DEFAULT 0.0'],
    ['l7_percent', 'REAL NOT NULL DEFAULT 0.0'],
    ['l6_amount', 'REAL NOT NULL DEFAULT 0.0'],
    ['l7_amount', 'REAL NOT NULL DEFAULT 0.0'],
  ]);

  try {
    db.run(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_central_wd_idempotency_key
      ON mg_central_withdrawal_requests (idempotency_key)
      WHERE idempotency_key IS NOT NULL AND idempotency_key != ''
    `);
  } catch (_) {}
}

function seedDefaultAdditionalThreePlansIfMissing(db) {
  const nowIso = new Date().toISOString();
  const defaults = [
    {
      plan_id: 'PLAN_GROWTH_2000',
      plan_code: 'GROWTH',
      plan_name: 'Growth Plan',
      joining_amount: 2000.0,
      duration_type: '1_YEAR',
      duration_days: 365,
      description: 'Annual Growth Membership with independent Level 1–7 tracking, seniority queue, slot incentives & MG Coin allocation.',
      benefits: [
        'Independent Growth Level 1–7 Seniority Queue',
        '1 Year Validity + 15-Day Grace Period',
        '500 MG Coins + ₹500 Shopping Cash Allocation on Activation',
        'Dedicated Growth Plan Dashboard & Slot Tracking'
      ],
      activation_shopping_cash: 500.0,
      activation_mg_coins: 500.0,
      referral_payout_enabled: 0,
      scale: 1.8,
    },
    {
      plan_id: 'PLAN_PREMIUM_3000',
      plan_code: 'PREMIUM',
      plan_name: 'Premium Plan',
      joining_amount: 3000.0,
      duration_type: '6_MONTHS',
      duration_days: 180,
      description: 'Half-Yearly Premium Membership with independent Level 1–7 tracking, higher slot payouts & MG Coin allocation.',
      benefits: [
        'Independent Premium Level 1–7 Seniority Queue',
        '6 Months Validity + 15-Day Grace Period',
        '1,000 MG Coins Allocation on Activation',
        'Priority Premium Slot Rewards & Tracking'
      ],
      activation_shopping_cash: 0.0,
      activation_mg_coins: 1000.0,
      referral_payout_enabled: 0,
      scale: 2.7,
    },
    {
      plan_id: 'PLAN_ELITE_5000',
      plan_code: 'ELITE',
      plan_name: 'Elite Plan',
      joining_amount: 5000.0,
      duration_type: '1_YEAR',
      duration_days: 365,
      description: 'Top-tier Elite Membership with independent Level 1–7 seniority tracking and highest slot reward structure.',
      benefits: [
        'Independent Elite Level 1–7 Seniority Queue',
        '1 Year Validity + 15-Day Grace Period',
        '2,000 MG Coins Allocation on Activation',
        'Highest Level 1–7 Slot Incentive Structure'
      ],
      activation_shopping_cash: 0.0,
      activation_mg_coins: 2000.0,
      referral_payout_enabled: 0,
      scale: 4.5,
    },
  ];

  const round100 = (n) => Math.max(100, Math.round(n / 100) * 100);

  for (const p of defaults) {
    const exists = db.exec('SELECT plan_id FROM mg_membership_plans WHERE plan_id = ? OR UPPER(plan_code) = ?', [p.plan_id, p.plan_code]);
    if (exists[0] && exists[0].values[0]) continue;

    db.run(`
      INSERT INTO mg_membership_plans (
        plan_id, plan_code, plan_name, joining_amount, duration_type, duration_days,
        grace_period_days, description, benefits_json, status, is_original_plan,
        activation_shopping_cash, activation_mg_coins, referral_payout_enabled,
        referral_tier1_amount, referral_tier2_amount, referral_tier3_amount, referral_tier4_amount, referral_tier5_amount,
        current_version, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 15, ?, ?, 'ACTIVE', 0, ?, ?, ?, 20.0, 30.0, 50.0, 100.0, 0.0, 1, 'System', ?, ?)
    `, [
      p.plan_id, p.plan_code, p.plan_name, p.joining_amount, p.duration_type, p.duration_days,
      p.description, JSON.stringify(p.benefits),
      p.activation_shopping_cash, p.activation_mg_coins, p.referral_payout_enabled,
      nowIso, nowIso
    ]);

    db.run(`
      INSERT OR IGNORE INTO mg_membership_plan_versions (
        plan_id, version_number, config_snapshot_json, changed_by, change_reason, created_at
      ) VALUES (?, 1, ?, 'System', 'Initial default 4-plan catalog seed', ?)
    `, [p.plan_id, JSON.stringify(p), nowIso]);

    const lvls = [
      { n: 1, name: 'Level 1 (Entry)', fee: p.joining_amount, req: 5, slots: 5, inc: round100(1000 * p.scale), ref: 3 },
      { n: 2, name: 'Level 2 (Bronze)', fee: round100(3500 * p.scale), req: 10, slots: 5, inc: round100(2000 * p.scale), ref: 6 },
      { n: 3, name: 'Level 3 (Silver)', fee: round100(7000 * p.scale), req: 10, slots: 5, inc: round100(4000 * p.scale), ref: 9 },
      { n: 4, name: 'Level 4 (Gold)', fee: round100(15000 * p.scale), req: 5, slots: 5, inc: round100(6000 * p.scale), ref: 12 },
      { n: 5, name: 'Level 5 (Diamond)', fee: round100(25000 * p.scale), req: 5, slots: 5, inc: round100(10000 * p.scale), ref: 15 },
      { n: 6, name: 'Level 6 (Crown)', fee: round100(40000 * p.scale), req: 5, slots: 5, inc: round100(16000 * p.scale), ref: 18 },
      { n: 7, name: 'Level 7 (Ambassador)', fee: round100(60000 * p.scale), req: 5, slots: 5, inc: round100(24000 * p.scale), ref: 21 },
    ];
    for (const l of lvls) {
      db.run(`
        INSERT OR IGNORE INTO mg_plan_level_configurations (
          plan_id, level_number, name, upgrade_amount, required_qualifying_count,
          max_slots_per_member, incentive_amount_per_slot, total_level_incentive,
          referral_qualification_required, option_a_enabled, option_b_enabled, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'ACTIVE', ?, ?)
      `, [p.plan_id, l.n, l.name, l.fee, l.req, l.slots, l.inc, l.slots * l.inc, l.ref, nowIso, nowIso]);
    }
  }
}

function seedDefaultEmailAndFiveLevelConfig(db) {
  const nowIso = new Date().toISOString();

  const defaultCustomerEvents = {
    REGISTRATION_SUCCESS: true,
    EMAIL_VERIFICATION: true,
    ACCOUNT_ACTIVATION: true,
    NEW_LOGIN: true,
    PASSWORD_CHANGE: true,
    MEMBERSHIP_APPLICATION_SUBMITTED: true,
    PAYMENT_SUBMITTED: true,
    PAYMENT_APPROVED: true,
    PAYMENT_REJECTED: true,
    PLAN_ACTIVATION: true,
    PLAN_EXPIRY_REMINDER: true,
    REFERRAL_REGISTRATION: true,
    WALLET_CREDIT: true,
    WITHDRAWAL_REQUEST: true,
    WITHDRAWAL_STATUS: true,
    LEVEL_UPGRADE: true,
    LEVEL_COMPLETION: true,
  };
  const defaultAdminEvents = {
    ADMIN_NEW_MEMBER_REGISTRATION: true,
    ADMIN_NEW_PAYMENT_SUBMISSION: true,
    ADMIN_PENDING_PAYMENT_APPROVAL: true,
    ADMIN_REFERRAL_ATTENTION: true,
    ADMIN_WITHDRAWAL_REQUEST: true,
    ADMIN_MEMBERSHIP_EVENT: true,
  };

  db.run(`
    INSERT OR IGNORE INTO mg_email_settings (
      setting_id, provider_name, smtp_host, smtp_port, smtp_secure, smtp_user,
      smtp_pass_configured, smtp_pass_stored, from_name, from_email,
      admin_notification_email, notifications_enabled,
      customer_events_json, admin_events_json, updated_by, updated_at
    ) VALUES (1, 'SMTP', ?, ?, ?, ?, ?, '', 'Magizh Shopping & MG Membership', ?, 'admin@magizh.in', 1, ?, ?, 'System', ?)
  `, [
    process.env.SMTP_HOST || '',
    parseInt(process.env.SMTP_PORT || '587', 10),
    process.env.SMTP_SECURE === 'true' ? 1 : 0,
    process.env.SMTP_USER || '',
    process.env.SMTP_PASS ? 1 : 0,
    process.env.EMAIL_FROM || 'no-reply@magizhgroup.in',
    JSON.stringify(defaultCustomerEvents),
    JSON.stringify(defaultAdminEvents),
    nowIso
  ]);

  db.run(`
    INSERT OR IGNORE INTO mg_five_level_referral_config (
      config_id, max_levels,
      l1_enabled, l2_enabled, l3_enabled, l4_enabled, l5_enabled,
      l1_rate_percent, l2_rate_percent, l3_rate_percent, l4_rate_percent, l5_rate_percent,
      max_total_allocation_percent,
      starter_l1_flat_amount, starter_l2_flat_amount, starter_l3_flat_amount, starter_l4_flat_amount, starter_l5_flat_amount,
      compliance_reviewed, compliance_notes, updated_by, updated_at
    ) VALUES (
      1, 5,
      1, 1, 1, 1, 0,
      2.0, 3.0, 5.0, 10.0, 0.0,
      30.0,
      20.0, 30.0, 50.0, 100.0, 0.0,
      0,
      'Level 5 commission defaults to 0% (DISABLED). Obtain Indian legal & compliance review before enabling or modifying referral commissions.',
      'System', ?
    )
  `, [nowIso]);
}

function seedPlanFiveLevelConfigsAndBackfillPlanIds(db) {
  const nowIso = new Date().toISOString();
  try {
    const plansRes = db.exec(`
      SELECT plan_id, referral_payout_enabled,
             referral_tier1_amount, referral_tier2_amount, referral_tier3_amount, referral_tier4_amount,
             COALESCE(referral_tier5_amount, 0.0)
      FROM mg_membership_plans
    `);
    if (plansRes[0]) {
      for (const row of plansRes[0].values) {
        const [planId, payoutEn, t1, t2, t3, t4, t5] = row;
        db.run(`
          INSERT OR IGNORE INTO mg_plan_five_level_config (
            plan_id,
            l1_enabled, l2_enabled, l3_enabled, l4_enabled, l5_enabled,
            l1_amount, l2_amount, l3_amount, l4_amount, l5_amount,
            l1_percent, l2_percent, l3_percent, l4_percent, l5_percent,
            max_total_percent, payout_enabled, updated_by, updated_at
          ) VALUES (?, 1, 1, 1, 1, 0, ?, ?, ?, ?, ?, 2.0, 3.0, 5.0, 10.0, 0.0, 30.0, ?, 'System', ?)
        `, [planId, Number(t1 ?? 20), Number(t2 ?? 30), Number(t3 ?? 50), Number(t4 ?? 100), Number(t5 ?? 0), payoutEn ? 1 : 0, nowIso]);
      }
    }

    // Idempotent backfill of plan_id on wallet transactions where reference_id matches an enrollment_id
    db.run(`
      UPDATE mg_unified_wallet_transactions
      SET plan_id = (
        SELECT e.plan_id FROM mg_member_plan_enrollments e
        WHERE e.enrollment_id = mg_unified_wallet_transactions.reference_id
        LIMIT 1
      )
      WHERE plan_id IS NULL AND reference_id LIKE 'ENR-%'
    `);
    // Legacy Starter activation bonuses / referrals without ENR- prefix belong strictly to PLAN_STARTER_1100
    db.run(`
      UPDATE mg_unified_wallet_transactions
      SET plan_id = 'PLAN_STARTER_1100'
      WHERE plan_id IS NULL
        AND (category IN ('MEMBERSHIP_ACTIVATION_BONUS', 'REFERRAL_INCENTIVE') OR reference_id LIKE 'APP-%')
    `);
  } catch (err) {
    console.warn('[Migration 006] plan_id backfill note:', err.message);
  }
}

function seedV64CentralWithdrawalConfigAndFiveSlotsPerLevel(db) {
  const nowIso = new Date().toISOString();
  try {
    // 1. Seed Admin-Configurable Central Withdrawal Methods (20% Shopping Cash Bonus, 70% Bank / 30% Shopping Cash)
    db.run(`
      INSERT OR IGNORE INTO mg_central_withdrawal_config (
        id, shopping_cash_bonus_percent, bank_split_percent, shopping_cash_split_percent,
        option1_enabled, option2_enabled, min_withdrawal_amount, auto_approve_enabled,
        updated_by, updated_at
      ) VALUES (1, 20.0, 70.0, 30.0, 1, 1, 1000.0, 0, 'System', ?)
    `, [nowIso]);

    // 2. Align every Plan's 7 Levels to exactly 5 Slots per Level (preserving round_total_incentive & total_level_incentive)
    //    and enforce default Level-wise referral schedule (L1:3, L2:6, L3:9, L4:12, L5:15, L6:18, L7:21)
    db.run(`
      UPDATE mg_plan_level_configurations
      SET incentive_amount_per_slot = CASE
            WHEN total_level_incentive > 0 THEN ROUND(total_level_incentive / 5.0, 2)
            WHEN round_total_incentive > 0 THEN ROUND(round_total_incentive / 5.0, 2)
            ELSE incentive_amount_per_slot
          END,
          max_slots_per_member = 5,
          updated_at = ?
      WHERE max_slots_per_member != 5 AND level_number BETWEEN 1 AND 7
    `, [nowIso]);

    db.run(`
      UPDATE mg_membership_levels
      SET incentive_amount_per_slot = CASE
            WHEN total_level_incentive > 0 THEN ROUND(total_level_incentive / 5.0, 2)
            ELSE incentive_amount_per_slot
          END,
          max_slots_per_member = 5,
          updated_at = ?
      WHERE max_slots_per_member != 5 AND level_number BETWEEN 1 AND 7
    `, [nowIso]);
  } catch (err) {
    console.warn('[Migration 010] V6.4 seed/alignment note:', err.message);
  }
}

function applyPermanentCompanyRootColumnsAndRecord(db) {
  const nowIso = new Date().toISOString();
  try {
    const infoRes = db.exec('PRAGMA table_info(mg_company_accounts)');
    if (!infoRes[0] || !infoRes[0].values || infoRes[0].values.length === 0) return;
    const existingCols = new Set(infoRes[0].values.map((r) => String(r[1]).toLowerCase()));

    const additiveCols = [
      ['mobile', "TEXT NOT NULL DEFAULT '9345151709'"],
      ['email', "TEXT NOT NULL DEFAULT 'magizhcafee@gmail.com'"],
      ['referral_code', "TEXT NOT NULL DEFAULT 'MG786369'"],
      ['referral_link_path', "TEXT NOT NULL DEFAULT '/register?ref=MG786369'"],
      ['is_root_sponsor', 'INTEGER NOT NULL DEFAULT 1'],
      ['is_permanent', 'INTEGER NOT NULL DEFAULT 1'],
      ['allow_customer_purchase', 'INTEGER NOT NULL DEFAULT 0'],
    ];

    for (const [colName, colDef] of additiveCols) {
      if (!existingCols.has(colName)) {
        db.run(`ALTER TABLE mg_company_accounts ADD COLUMN ${colName} ${colDef}`);
      }
    }

    // Safely upsert the single Permanent Company Root Account MG786369 (never creates duplicates)
    const existsRes = db.exec("SELECT COUNT(*) FROM mg_company_accounts WHERE UPPER(company_member_id) = 'MG786369'");
    const existsCount = Number(existsRes[0]?.values?.[0]?.[0] || 0);
    if (existsCount === 0) {
      db.run(`
        INSERT INTO mg_company_accounts (
          company_member_id, company_name, account_type,
          mobile, email, referral_code, referral_link_path,
          is_system_account, is_root_sponsor, is_permanent,
          is_withdrawable_via_member_flow, allow_customer_purchase,
          status, notes, created_at, updated_at
        ) VALUES (
          'MG786369', 'MAGIZH SHOPPING', 'COMPANY_RESERVED_SYSTEM',
          '9345151709', 'magizhcafee@gmail.com', 'MG786369', '/register?ref=MG786369',
          1, 1, 1,
          0, 0,
          'ACTIVE',
          'Permanent Reserved Company Root Account (MG786369) for MAGIZH SHOPPING. Root referral sponsor, unallocated referral/upgrade routing, and expired membership wallet accounting. Protected against deletion and ordinary customer/member withdrawal or purchase flows.',
          ?, ?
        )
      `, [nowIso, nowIso]);
    } else {
      // Only run alignment UPDATE if any of the 13 canonical fields differ (avoids redundant writes on already-hardened DBs)
      const curRowRes = db.exec(`
        SELECT company_member_id, company_name, account_type, mobile, email,
               referral_code, referral_link_path, is_system_account, is_root_sponsor,
               is_permanent, is_withdrawable_via_member_flow, allow_customer_purchase, status
        FROM mg_company_accounts
        WHERE UPPER(company_member_id) = 'MG786369'
        LIMIT 1
      `);
      const r = curRowRes[0]?.values?.[0];
      const alreadyAligned = Boolean(
        r &&
        String(r[0]) === 'MG786369' &&
        String(r[1]) === 'MAGIZH SHOPPING' &&
        String(r[2]) === 'COMPANY_RESERVED_SYSTEM' &&
        String(r[3]) === '9345151709' &&
        String(r[4]).toLowerCase() === 'magizhcafee@gmail.com' &&
        String(r[5]) === 'MG786369' &&
        String(r[6]) === '/register?ref=MG786369' &&
        Number(r[7]) === 1 &&
        Number(r[8]) === 1 &&
        Number(r[9]) === 1 &&
        Number(r[10]) === 0 &&
        Number(r[11]) === 0 &&
        String(r[12]) === 'ACTIVE'
      );
      if (!alreadyAligned) {
        db.run(`
          UPDATE mg_company_accounts
          SET company_name = 'MAGIZH SHOPPING',
              account_type = 'COMPANY_RESERVED_SYSTEM',
              mobile = '9345151709',
              email = 'magizhcafee@gmail.com',
              referral_code = 'MG786369',
              referral_link_path = '/register?ref=MG786369',
              is_system_account = 1,
              is_root_sponsor = 1,
              is_permanent = 1,
              is_withdrawable_via_member_flow = 0,
              allow_customer_purchase = 0,
              status = 'ACTIVE',
              updated_at = ?
          WHERE UPPER(company_member_id) = 'MG786369'
        `, [nowIso]);
      }
    }
  } catch (err) {
    console.warn('[Migration 016] Permanent Company Root MG786369 alignment note:', err.message);
  }
}

function seedV66CompanyAccountAndPlanDurations(db) {
  const nowIso = new Date().toISOString();
  try {
    // 1. Ensure Reserved System Company Account MG786369 (MAGIZH SHOPPING) exists
    db.run(`
      INSERT OR IGNORE INTO mg_company_accounts (
        company_member_id, company_name, account_type,
        is_system_account, is_withdrawable_via_member_flow, status, notes, created_at, updated_at
      ) VALUES (
        'MG786369',
        'MAGIZH SHOPPING',
        'COMPANY_RESERVED_SYSTEM',
        1,
        0,
        'ACTIVE',
        'Reserved System Company Account for ineligible-sponsor plan referral routing and expired membership wallet accounting.',
        ?,
        ?
      )
    `, [nowIso, nowIso]);

    // 2. Non-destructive initial backfill ONLY for legacy rows missing duration_months!
    //    NEVER overwrite Admin-configured Plan validity on server restart!
    const defaultDurationBackfill = [
      ['PLAN_STARTER_1100', '3_MONTHS', 90, 3],
      ['PLAN_GROWTH_2000', '6_MONTHS', 180, 6],
      ['PLAN_PREMIUM_3000', 'CUSTOM', 270, 9],
      ['PLAN_ELITE_5000', 'LIFETIME', null, null],
    ];
    for (const [planId, durType, durDays, durMonths] of defaultDurationBackfill) {
      if (durType === 'LIFETIME') {
        // Only normalize legacy non-configured Elite rows that still have NULL duration_type
        db.run(
          "UPDATE mg_membership_plans SET duration_type = 'LIFETIME', duration_days = NULL, duration_months = NULL, updated_at = ? WHERE plan_id = ? AND (duration_type IS NULL OR TRIM(duration_type) = '')",
          [nowIso, planId]
        );
      } else {
        // Only backfill duration_months if it was NULL on a non-LIFETIME plan (never clobbers Admin edits!)
        db.run(
          "UPDATE mg_membership_plans SET duration_months = ?, updated_at = ? WHERE plan_id = ? AND duration_type != 'LIFETIME' AND duration_months IS NULL",
          [durMonths, nowIso, planId]
        );
      }
    }

    // 3. Ensure every Plan's L1-L7 direct referral thresholds are strictly 3, 6, 9, 12, 15, 18, 21
    for (let lvl = 1; lvl <= 7; lvl++) {
      db.run(
        'UPDATE mg_plan_level_configurations SET referral_qualification_required = ? WHERE level_number = ?',
        [lvl * 3, lvl]
      );
    }
  } catch (err) {
    console.warn('[Migration 012] V6.6 seed/alignment note:', err.message);
  }
}
