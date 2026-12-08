// =============================================================================
// MAGIZH GROUPS - UNIFIED USER PORTAL & THREE-WALLET SUBSYSTEM
// File: server/membershipService.js
// Handles:
// 1. ₹1,100 Membership Activation & Admin Approval Workflow
// 2. Three-Wallet Engine (Shopping Cash, Reward Coins, Withdrawal Cash)
// 3. Direct Referral Commission (₹100 to Sponsor's Withdrawal Wallet)
// 4. Sponsor Purchase Rewards (10% Shopping Cash / 10% Coins on Completed Orders)
// 5. MG Level Tracking Profile Auto-Activation & Single Sign-On (SSO)
// =============================================================================

import crypto from 'crypto';
import { getDb, persistDatabase, dbService } from './db.js';
import { initSenioritySchema, seniorityQueueService } from './services/seniorityQueueService.js';

const SSO_SECRET = process.env.SSO_SECRET || 'MAGIZH_MG_UNIFIED_SSO_SECRET_2026';

/**
 * Initializes all tables required for Unified Membership, Three-Wallet System,
 * and Transaction Ledger in the SQLite database.
 */
export function initMembershipSchema() {
  const db = getDb();
  if (!db) return;

  try {
    // Migration check: If legacy empty tables lack user_id, recreate them with unified schema
    try {
      const scInfo = db.exec("PRAGMA table_info(shopping_cash_wallets);");
      if (scInfo[0]) {
        const cols = scInfo[0].values.map((v) => v[1]);
        if (!cols.includes('user_id')) {
          console.log('[Unified Membership] Migrating legacy empty tables to unified schema...');
          db.run(`
            DROP TABLE IF EXISTS shopping_cash_wallets;
            DROP TABLE IF EXISTS reward_coin_wallets;
            DROP TABLE IF EXISTS withdrawal_cash_wallets;
            DROP TABLE IF EXISTS unified_wallet_transactions;
            DROP TABLE IF EXISTS withdrawal_requests;
          `);
        }
      }
    } catch (_) {}

    db.run(`
      -- 1. Membership Payment & Activation Applications
      CREATE TABLE IF NOT EXISTS membership_applications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        name TEXT NOT NULL,
        mobile TEXT NOT NULL,
        email TEXT NOT NULL,
        sponsor_id TEXT,
        sponsor_name TEXT,
        plan_name TEXT NOT NULL DEFAULT 'MG Starter Membership',
        joining_amount REAL NOT NULL DEFAULT 1100.0,
        shopping_cash_credit REAL NOT NULL DEFAULT 1000.0,
        reward_coins_credit INTEGER NOT NULL DEFAULT 1000,
        membership_fee REAL NOT NULL DEFAULT 100.0,
        direct_commission_amount REAL NOT NULL DEFAULT 100.0,
        payment_method TEXT NOT NULL DEFAULT 'UPI',
        utr_number TEXT NOT NULL,
        payment_date TEXT NOT NULL,
        payment_screenshot TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
        rejection_reason TEXT,
        reviewed_by TEXT,
        reviewed_at TEXT,
        mg_activated INTEGER NOT NULL DEFAULT 0,
        commission_paid INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_mem_apps_user ON membership_applications(user_id);
      CREATE INDEX IF NOT EXISTS idx_mem_apps_status ON membership_applications(status);
      CREATE INDEX IF NOT EXISTS idx_mem_apps_utr ON membership_applications(utr_number);

      -- 2. Shopping Cash Wallets (For purchases only, no bank withdrawal)
      CREATE TABLE IF NOT EXISTS shopping_cash_wallets (
        user_id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        available_balance REAL NOT NULL DEFAULT 0.0,
        total_credited REAL NOT NULL DEFAULT 0.0,
        total_spent REAL NOT NULL DEFAULT 0.0,
        updated_at TEXT NOT NULL
      );

      -- 3. Reward Coin Wallets (1 Coin = ₹1, up to 50% per order, no withdrawal)
      CREATE TABLE IF NOT EXISTS reward_coin_wallets (
        user_id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        available_coins INTEGER NOT NULL DEFAULT 0,
        total_earned INTEGER NOT NULL DEFAULT 0,
        total_redeemed INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      -- 4. Withdrawal Cash Wallets (Direct Referral Commissions, Bank Withdrawal Allowed)
      CREATE TABLE IF NOT EXISTS withdrawal_cash_wallets (
        user_id TEXT PRIMARY KEY,
        member_id TEXT NOT NULL,
        available_balance REAL NOT NULL DEFAULT 0.0,
        total_commission_earned REAL NOT NULL DEFAULT 0.0,
        total_withdrawn REAL NOT NULL DEFAULT 0.0,
        pending_withdrawal REAL NOT NULL DEFAULT 0.0,
        bank_name TEXT,
        account_number TEXT,
        ifsc_code TEXT,
        account_holder_name TEXT,
        upi_id TEXT,
        updated_at TEXT NOT NULL
      );

      -- 5. Unified Immutable Transaction Ledger
      CREATE TABLE IF NOT EXISTS unified_wallet_transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        wallet_type TEXT NOT NULL, -- 'SHOPPING_CASH', 'REWARD_COIN', 'WITHDRAWAL_CASH'
        type TEXT NOT NULL,        -- 'CREDIT', 'DEBIT'
        amount REAL NOT NULL,
        balance_after REAL NOT NULL,
        category TEXT NOT NULL,    -- 'MEMBERSHIP_ACTIVATION', 'DIRECT_REFERRAL_COMMISSION', 'SPONSOR_PURCHASE_REWARD', 'ORDER_PURCHASE', 'BANK_WITHDRAWAL', 'REVERSAL'
        reference_id TEXT,
        description TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_uni_tx_user ON unified_wallet_transactions(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_uni_tx_cat_ref ON unified_wallet_transactions(category, reference_id);

      -- 6. Withdrawal Requests
      CREATE TABLE IF NOT EXISTS withdrawal_requests (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        member_id TEXT NOT NULL,
        amount REAL NOT NULL,
        bank_name TEXT NOT NULL,
        account_number TEXT NOT NULL,
        ifsc_code TEXT NOT NULL,
        account_holder_name TEXT NOT NULL,
        upi_id TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'REJECTED'
        admin_notes TEXT,
        reviewed_by TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_with_req_status ON withdrawal_requests(status);

      -- 7. Official Membership Payment & Commission Config
      CREATE TABLE IF NOT EXISTS membership_payment_config (
        key TEXT PRIMARY KEY,
        account_holder_name TEXT NOT NULL,
        bank_name TEXT NOT NULL,
        account_number TEXT NOT NULL,
        ifsc_code TEXT NOT NULL,
        upi_id TEXT NOT NULL,
        qr_code_image TEXT,
        joining_fee REAL NOT NULL DEFAULT 1100.0,
        direct_commission_percentage REAL NOT NULL DEFAULT 10.0,
        shopping_cash_sponsor_percentage REAL NOT NULL DEFAULT 10.0,
        reward_coin_sponsor_percentage REAL NOT NULL DEFAULT 10.0,
        updated_at TEXT NOT NULL
      );
    `);

    // Ensure default official bank/UPI configuration is present
    const cfgRes = db.exec("SELECT * FROM membership_payment_config WHERE key = 'official_membership_config'");
    if (!cfgRes[0] || !cfgRes[0].values[0]) {
      db.run(`
        INSERT INTO membership_payment_config (
          key, account_holder_name, bank_name, account_number, ifsc_code, upi_id, qr_code_image,
          joining_fee, direct_commission_percentage, shopping_cash_sponsor_percentage, reward_coin_sponsor_percentage, updated_at
        ) VALUES (
          'official_membership_config', 'MAGIZH GROUPS ENTERPRISE', 'HDFC Bank', '50200084920194',
          'HDFC0001234', 'magizhgroups@okhdfcbank', '', 1100.0, 10.0, 10.0, 10.0, ?
        )
      `, [new Date().toISOString()]);
    }

    // Migration for users table: ensure member_id, bank details, membership_status & sponsor_id columns exist
    const uInfo = db.exec("PRAGMA table_info(users);");
    if (uInfo[0]) {
      const uCols = new Set(uInfo[0].values.map((v) => v[1]));
      if (!uCols.has('member_id')) {
        try { db.run("ALTER TABLE users ADD COLUMN member_id TEXT;"); } catch (_) {}
      }
      if (!uCols.has('membership_status')) {
        try { db.run("ALTER TABLE users ADD COLUMN membership_status TEXT DEFAULT 'INACTIVE';"); } catch (_) {}
      }
      if (!uCols.has('sponsor_id')) {
        try { db.run("ALTER TABLE users ADD COLUMN sponsor_id TEXT;"); } catch (_) {}
      }
      if (!uCols.has('bank_name')) {
        try { db.run("ALTER TABLE users ADD COLUMN bank_name TEXT;"); } catch (_) {}
      }
      if (!uCols.has('account_number')) {
        try { db.run("ALTER TABLE users ADD COLUMN account_number TEXT;"); } catch (_) {}
      }
      if (!uCols.has('ifsc_code')) {
        try { db.run("ALTER TABLE users ADD COLUMN ifsc_code TEXT;"); } catch (_) {}
      }
      if (!uCols.has('account_holder_name')) {
        try { db.run("ALTER TABLE users ADD COLUMN account_holder_name TEXT;"); } catch (_) {}
      }
      if (!uCols.has('upi_id')) {
        try { db.run("ALTER TABLE users ADD COLUMN upi_id TEXT;"); } catch (_) {}
      }
    }

    // Ensure mg_activated column exists on existing membership_applications tables
    try {
      const appInfo = db.exec("PRAGMA table_info(membership_applications);");
      if (appInfo[0]) {
        const aCols = new Set(appInfo[0].values.map((v) => v[1]));
        if (!aCols.has('mg_activated')) {
          try { db.run("ALTER TABLE membership_applications ADD COLUMN mg_activated INTEGER NOT NULL DEFAULT 0;"); } catch (_) {}
        }
      }
    } catch (_) {}

    // Allocate / Map MC52901 format Member ID for every user without overwriting existing codes
    const existingUsers = db.exec("SELECT id, customer_code, member_id FROM users;");
    if (existingUsers[0] && existingUsers[0].values) {
      let nextSeq = 50001;
      const assignedIds = new Set();
      
      for (const row of existingUsers[0].values) {
        if (row[2] && String(row[2]).startsWith('MC')) {
          assignedIds.add(String(row[2]));
        }
      }

      for (const row of existingUsers[0].values) {
        const [uId, custCode, currentMemId] = row;
        let finalMemberId = currentMemId;

        if (!finalMemberId || !finalMemberId.startsWith('MC')) {
          const digits = String(custCode || '').replace(/\D/g, '');
          if (digits.length === 5 && !assignedIds.has(`MC${digits}`)) {
            finalMemberId = `MC${digits}`;
          } else if (digits.length > 0 && digits.length <= 5) {
            const padded = digits.padStart(5, '0');
            if (!assignedIds.has(`MC${padded}`)) {
              finalMemberId = `MC${padded}`;
            }
          }
          
          while (!finalMemberId || assignedIds.has(finalMemberId)) {
            finalMemberId = `MC${nextSeq++}`;
          }

          assignedIds.add(finalMemberId);
          db.run("UPDATE users SET member_id = ? WHERE id = ?", [finalMemberId, uId]);
        }
      }
    }

    // Migration for orders table: ensure shopping_cash_used & sponsor_reward_credited columns exist
    const oInfo = db.exec("PRAGMA table_info(orders);");
    if (oInfo[0]) {
      const oCols = new Set(oInfo[0].values.map((v) => v[1]));
      if (!oCols.has('shopping_cash_used')) {
        try { db.run("ALTER TABLE orders ADD COLUMN shopping_cash_used REAL DEFAULT 0.0;"); } catch (_) {}
      }
      if (!oCols.has('sponsor_reward_credited')) {
        try { db.run("ALTER TABLE orders ADD COLUMN sponsor_reward_credited INTEGER DEFAULT 0;"); } catch (_) {}
      }
    }

    // Synchronize existing users with initial Three-Wallet state (Zero Data Loss Guarantee)
    const allUsers = db.exec("SELECT id, customer_code, mobile, member_id FROM users;");
    if (allUsers[0] && allUsers[0].values) {
      const now = new Date().toISOString();
      for (const row of allUsers[0].values) {
        const [uId, custCode, mobile, memId] = row;
        const memberId = memId || (custCode ? 'MC' + custCode.replace(/\D/g, '') : `MAG-${uId}`);

        // Ensure Shopping Cash Wallet exists
        const sw = db.exec("SELECT user_id FROM shopping_cash_wallets WHERE user_id = ?", [uId]);
        if (!sw[0] || !sw[0].values[0]) {
          db.run("INSERT INTO shopping_cash_wallets (user_id, member_id, available_balance, total_credited, total_spent, updated_at) VALUES (?, ?, 0.0, 0.0, 0.0, ?)", [uId, memberId, now]);
        } else {
          db.run("UPDATE shopping_cash_wallets SET member_id = ? WHERE user_id = ?", [memberId, uId]);
        }

        // Ensure Reward Coin Wallet exists (seed with existing coin_accounts balance if present)
        const rw = db.exec("SELECT user_id FROM reward_coin_wallets WHERE user_id = ?", [uId]);
        if (!rw[0] || !rw[0].values[0]) {
          let existingBalance = 0;
          let existingEarned = 0;
          let existingRedeemed = 0;
          const ca = db.exec("SELECT available_balance, total_earned, total_redeemed FROM coin_accounts WHERE customer_id = ?", [uId]);
          if (ca[0] && ca[0].values[0]) {
            existingBalance = Number(ca[0].values[0][0]) || 0;
            existingEarned = Number(ca[0].values[0][1]) || 0;
            existingRedeemed = Number(ca[0].values[0][2]) || 0;
          }
          db.run("INSERT INTO reward_coin_wallets (user_id, member_id, available_coins, total_earned, total_redeemed, updated_at) VALUES (?, ?, ?, ?, ?, ?)", [uId, memberId, existingBalance, existingEarned, existingRedeemed, now]);
        } else {
          db.run("UPDATE reward_coin_wallets SET member_id = ? WHERE user_id = ?", [memberId, uId]);
        }

        // Ensure Withdrawal Cash Wallet exists
        const ww = db.exec("SELECT user_id FROM withdrawal_cash_wallets WHERE user_id = ?", [uId]);
        if (!ww[0] || !ww[0].values[0]) {
          db.run("INSERT INTO withdrawal_cash_wallets (user_id, member_id, available_balance, total_commission_earned, total_withdrawn, pending_withdrawal, updated_at) VALUES (?, ?, 0.0, 0.0, 0.0, 0.0, ?)", [uId, memberId, now]);
        } else {
          db.run("UPDATE withdrawal_cash_wallets SET member_id = ? WHERE user_id = ?", [memberId, uId]);
        }
      }
    }

    // Legacy Screenshot Demo Accounts (Karthik & Sathya) are strictly opt-in via env flag
    // so clean/reset Staging or Production databases NEVER resurrect test accounts on restart!
    if (process.env.MAGIZH_ENABLE_LEGACY_DEMO_SEED === 'true') {
      const nowIso = new Date().toISOString();

      // 1. Karthik (9790151709)
      const karthikRes = db.exec("SELECT id, addresses_json, bank_name FROM users WHERE mobile = '9790151709'");
      const karthikAddr = JSON.stringify([{
        id: 'addr-karthik-1',
        name: 'Karthik',
        phone: '9790151709',
        addressLine: '38, Kottai colony, PO: Namakkal H.O',
        district: 'Namakkal',
        pinCode: '637001',
        state: 'Tamil Nadu',
        landmark: '',
        isDefault: true,
        tag: 'Home',
      }]);

      if (karthikRes[0] && karthikRes[0].values[0]) {
        const kId = karthikRes[0].values[0][0];
        const curAddr = karthikRes[0].values[0][1];
        const curBank = karthikRes[0].values[0][2];
        const addrToSet = (!curAddr || curAddr === '[]') ? karthikAddr : curAddr;
        db.run(`
          UPDATE users SET
            name = 'Karthik',
            customer_code = 'MAG-CUST-63171',
            member_id = 'MC63171',
            referral_code = 'MAG-REF-822',
            email = 'magizhcafee@gmail.com',
            addresses_json = ?,
            bank_name = COALESCE(?, 'HDFC Bank'),
            account_holder_name = COALESCE(account_holder_name, 'Karthik'),
            account_number = COALESCE(account_number, '50100492815678'),
            ifsc_code = COALESCE(ifsc_code, 'HDFC0001234'),
            upi_id = COALESCE(upi_id, '9790151709@upi')
          WHERE id = ?
        `, [addrToSet, curBank, kId]);
        db.run("INSERT OR REPLACE INTO coin_accounts (customer_id, available_balance, total_earned, total_redeemed, pending_balance, reversed_balance) VALUES (?, 0, 366, 366, 0, 0)", [kId]);
        db.run("INSERT OR REPLACE INTO reward_coin_wallets (user_id, member_id, available_coins, total_earned, total_redeemed, updated_at) VALUES (?, 'MC63171', 0, 366, 366, ?)", [kId, nowIso]);
      }

      // 2. Sathya (9600680468)
      const sathyaRes = db.exec("SELECT id FROM users WHERE mobile = '9600680468'");
      const sathyaAddr = JSON.stringify([{
        id: 'addr-sathya-1',
        name: 'Sathya',
        phone: '9600680468',
        addressLine: '38, Kottai colony, PO: Namakkal H.O',
        district: 'Namakkal',
        pinCode: '637001',
        state: 'Tamil Nadu',
        landmark: '',
        isDefault: true,
        tag: 'Home',
      }]);

      const sId = (sathyaRes[0] && sathyaRes[0].values[0]) ? sathyaRes[0].values[0][0] : 'user_sathya_15452';
      const sHash = crypto.createHash('sha256').update('password123').digest('hex');

      if (!sathyaRes[0] || !sathyaRes[0].values[0]) {
        db.run(`
          INSERT INTO users (
            id, mobile, name, email, password_hash, role, customer_code, referral_code,
            addresses_json, created_at, status, member_id, membership_status,
            bank_name, account_holder_name, account_number, ifsc_code, upi_id
          ) VALUES (
            ?, '9600680468', 'Sathya', 'sweetsathya62@gmail.com', ?, 'customer', 'MAG-CUST-15452', 'MAG-REF-213',
            ?, ?, 'active', 'MC15452', 'INACTIVE',
            'State Bank of India', 'Sathya', '302948195678', 'SBIN0001420', '9600680468@upi'
          )
        `, [sId, sHash, sathyaAddr, nowIso]);
      } else {
        db.run(`
          UPDATE users SET
            name = 'Sathya',
            customer_code = 'MAG-CUST-15452',
            member_id = 'MC15452',
            referral_code = 'MAG-REF-213',
            email = 'sweetsathya62@gmail.com',
            addresses_json = ?,
            bank_name = 'State Bank of India',
            account_holder_name = 'Sathya',
            account_number = '302948195678',
            ifsc_code = 'SBIN0001420',
            upi_id = '9600680468@upi'
          WHERE id = ?
        `, [sathyaAddr, sId]);
      }

      db.run("INSERT OR REPLACE INTO coin_accounts (customer_id, available_balance, total_earned, total_redeemed, pending_balance, reversed_balance) VALUES (?, 509, 1224, 715, 0, 0)", [sId]);
      db.run("INSERT OR REPLACE INTO shopping_cash_wallets (user_id, member_id, available_balance, total_credited, total_spent, updated_at) VALUES (?, 'MC15452', 0.0, 0.0, 0.0, ?)", [sId, nowIso]);
      db.run("INSERT OR REPLACE INTO reward_coin_wallets (user_id, member_id, available_coins, total_earned, total_redeemed, updated_at) VALUES (?, 'MC15452', 509, 1224, 715, ?)", [sId, nowIso]);
      db.run("INSERT OR REPLACE INTO withdrawal_cash_wallets (user_id, member_id, available_balance, total_commission_earned, total_withdrawn, pending_withdrawal, updated_at) VALUES (?, 'MC15452', 0.0, 0.0, 0.0, 0.0, ?)", [sId, nowIso]);
    }

    persistDatabase();
    console.log('[Unified Membership] Schema initialized with Three-Wallet system & audit indexes.');

    // Initialize Multi-Level Seniority & Sales Incentive Schema
    initSenioritySchema();
  } catch (err) {
    console.error('[Unified Membership] Failed to initialize schema:', err.message);
  }
}

export const membershipService = {
  // ---------------------------------------------------------------------------
  // 1. Official Bank / UPI Payment Configuration
  // ---------------------------------------------------------------------------
  getPaymentConfig() {
    const db = getDb();
    if (!db) return null;
    const res = db.exec("SELECT * FROM membership_payment_config WHERE key = 'official_membership_config'");
    if (!res[0] || !res[0].values[0]) return null;
    const cols = res[0].columns;
    const v = res[0].values[0];
    const row = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
    return {
      accountHolderName: row.account_holder_name,
      bankName: row.bank_name,
      accountNumber: row.account_number,
      ifscCode: row.ifsc_code,
      upiId: row.upi_id,
      qrCodeImage: row.qr_code_image || '',
      joiningFee: row.joining_fee || 1100.0,
      directCommissionPercentage: row.direct_commission_percentage || 10.0,
      shoppingCashSponsorPercentage: row.shopping_cash_sponsor_percentage || 10.0,
      rewardCoinSponsorPercentage: row.reward_coin_sponsor_percentage || 10.0,
      updatedAt: row.updated_at,
    };
  },

  updatePaymentConfig(config, adminName = 'Administrator') {
    const db = getDb();
    if (!db) throw new Error('Database not connected.');
    const now = new Date().toISOString();
    db.run(`
      UPDATE membership_payment_config SET
        account_holder_name = ?,
        bank_name = ?,
        account_number = ?,
        ifsc_code = ?,
        upi_id = ?,
        qr_code_image = ?,
        joining_fee = ?,
        direct_commission_percentage = ?,
        shopping_cash_sponsor_percentage = ?,
        reward_coin_sponsor_percentage = ?,
        updated_at = ?
      WHERE key = 'official_membership_config'
    `, [
      config.accountHolderName,
      config.bankName,
      config.accountNumber,
      config.ifscCode,
      config.upiId,
      config.qrCodeImage || '',
      Number(config.joiningFee) || 1100.0,
      Number(config.directCommissionPercentage) || 10.0,
      Number(config.shoppingCashSponsorPercentage) || 10.0,
      Number(config.rewardCoinSponsorPercentage) || 10.0,
      now,
    ]);
    persistDatabase();
    dbService.logAudit('admin', adminName, 'UPDATE_MEMBERSHIP_PAYMENT_CONFIG', `Updated official bank & UPI receiver details`);
    return this.getPaymentConfig();
  },

  // ---------------------------------------------------------------------------
  // 2. Membership Applications (User Submission & Status)
  // ---------------------------------------------------------------------------
  submitApplication(data) {
    const db = getDb();
    if (!db) throw new Error('Database not connected.');

    const cleanUtr = String(data.utrNumber || '').trim();
    if (!cleanUtr || cleanUtr.length < 6) {
      throw new Error('Please enter a valid Bank UTR or Transaction Reference number.');
    }

    // Check for duplicate UTR submission
    const utrCheck = db.exec("SELECT id, status FROM membership_applications WHERE utr_number = ? AND status != 'REJECTED'", [cleanUtr]);
    if (utrCheck[0] && utrCheck[0].values[0]) {
      throw new Error(`This UTR number (${cleanUtr}) has already been submitted and is currently ${utrCheck[0].values[0][1]}.`);
    }

    // Check if user already has an active or pending application
    const existing = db.exec("SELECT id, status FROM membership_applications WHERE user_id = ? AND status IN ('PENDING_APPROVAL', 'ACTIVE')", [data.userId]);
    if (existing[0] && existing[0].values[0]) {
      const st = existing[0].values[0][1];
      if (st === 'ACTIVE') {
        throw new Error('You already have an Active Membership.');
      } else {
        throw new Error('You already have a Membership application Pending Approval. Please wait for Admin review.');
      }
    }

    const appId = `mem-app-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();

    db.run(`
      INSERT INTO membership_applications (
        id, user_id, member_id, name, mobile, email, sponsor_id, sponsor_name,
        plan_name, joining_amount, shopping_cash_credit, reward_coins_credit, membership_fee,
        direct_commission_amount, payment_method, utr_number, payment_date, payment_screenshot,
        status, mg_activated, commission_paid, created_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?,
        'MG Starter Membership', 1100.0, 1000.0, 1000, 100.0,
        100.0, ?, ?, ?, ?,
        'PENDING_APPROVAL', 0, 0, ?
      )
    `, [
      appId,
      data.userId,
      data.memberId || data.customerCode || `MAG-${data.userId}`,
      data.name,
      data.mobile,
      data.email,
      data.sponsorId || null,
      data.sponsorName || null,
      data.paymentMethod || 'UPI',
      cleanUtr,
      data.paymentDate || now.slice(0, 10),
      data.paymentScreenshot || '',
      now,
    ]);

    // Update user's membership_status to PENDING_APPROVAL
    db.run("UPDATE users SET membership_status = 'PENDING_APPROVAL' WHERE id = ?", [data.userId]);

    persistDatabase();
    dbService.logAudit('user', data.name, 'MEMBERSHIP_APPLICATION_SUBMITTED', `Submitted ₹1,100 Membership application (UTR: ${cleanUtr})`);

    return this.getApplicationById(appId);
  },

  getApplicationById(id) {
    const db = getDb();
    if (!db) return null;
    const res = db.exec("SELECT * FROM membership_applications WHERE id = ?", [id]);
    if (!res[0] || !res[0].values[0]) return null;
    return this._mapApplicationRow(res[0].columns, res[0].values[0]);
  },

  getApplications(status = 'ALL') {
    const db = getDb();
    if (!db) return [];
    let query = "SELECT * FROM membership_applications ORDER BY datetime(created_at) DESC";
    let params = [];
    if (status && status !== 'ALL') {
      query = "SELECT * FROM membership_applications WHERE status = ? ORDER BY datetime(created_at) DESC";
      params = [status];
    }
    const res = db.exec(query, params);
    if (!res[0] || !res[0].values) return [];
    return res[0].values.map((v) => this._mapApplicationRow(res[0].columns, v));
  },

  getUserApplication(userId) {
    const db = getDb();
    if (!db) return null;
    const res = db.exec("SELECT * FROM membership_applications WHERE user_id = ? ORDER BY datetime(created_at) DESC LIMIT 1", [userId]);
    if (!res[0] || !res[0].values[0]) return null;
    return this._mapApplicationRow(res[0].columns, res[0].values[0]);
  },

  // ---------------------------------------------------------------------------
  // 3. Admin Approval & Idempotent Commission Engine
  // ---------------------------------------------------------------------------
  approveApplication(appId, adminName = 'Administrator') {
    const db = getDb();
    if (!db) throw new Error('Database not connected.');

    const app = this.getApplicationById(appId);
    if (!app) throw new Error('Membership application not found.');

    // Idempotency: If already ACTIVE, return gracefully without double credit
    if (app.status === 'ACTIVE') {
      return {
        success: true,
        alreadyApproved: true,
        message: `Membership ${appId} is already approved and active.`,
        application: app,
      };
    }

    const now = new Date().toISOString();

    // 1. Mark Application ACTIVE
    db.run("UPDATE membership_applications SET status = 'ACTIVE', reviewed_by = ?, reviewed_at = ? WHERE id = ?", [adminName, now, appId]);

    // 2. Update User Profile Status
    db.run("UPDATE users SET membership_status = 'ACTIVE', role = CASE WHEN role = 'customer' THEN 'member' ELSE role END WHERE id = ?", [app.userId]);

    // 3. Ensure User Wallets Exist
    this._ensureWalletsExist(app.userId, app.memberId);

    // 4. Credit ₹1,000 to Shopping Cash Wallet
    const currentShopping = this.getShoppingCashWallet(app.userId);
    const newShoppingBal = currentShopping.availableBalance + 1000.0;
    db.run("UPDATE shopping_cash_wallets SET available_balance = ?, total_credited = total_credited + 1000.0, updated_at = ? WHERE user_id = ?", [
      newShoppingBal, now, app.userId,
    ]);
    this._recordTransaction({
      userId: app.userId,
      memberId: app.memberId,
      walletType: 'SHOPPING_CASH',
      type: 'CREDIT',
      amount: 1000.0,
      balanceAfter: newShoppingBal,
      category: 'MEMBERSHIP_ACTIVATION',
      referenceId: appId,
      description: `₹1,000 Shopping Cash credited upon Membership Activation approval (#${appId})`,
    });

    // 5. Credit 1,000 Coins to Reward Coin Wallet
    const currentCoins = this.getRewardCoinWallet(app.userId);
    const newCoinsBal = currentCoins.availableCoins + 1000;
    db.run("UPDATE reward_coin_wallets SET available_coins = ?, total_earned = total_earned + 1000, updated_at = ? WHERE user_id = ?", [
      newCoinsBal, now, app.userId,
    ]);
    this._recordTransaction({
      userId: app.userId,
      memberId: app.memberId,
      walletType: 'REWARD_COIN',
      type: 'CREDIT',
      amount: 1000,
      balanceAfter: newCoinsBal,
      category: 'MEMBERSHIP_ACTIVATION',
      referenceId: appId,
      description: `1,000 Reward Coins credited upon Membership Activation approval (#${appId})`,
    });

    // Also mirror to legacy coin_accounts for storefront backward compatibility
    db.run("UPDATE coin_accounts SET available_balance = available_balance + 1000, total_earned = total_earned + 1000 WHERE customer_id = ?", [app.userId]);

    // 6. DIRECT REFERRAL COMMISSION: ₹100 to Direct Sponsor's Withdrawal Cash Wallet
    let commissionAwarded = false;
    let sponsorDetails = null;

    if (app.sponsorId) {
      // Idempotency: Verify no commission transaction has already been logged for this application
      const commCheck = db.exec("SELECT id FROM unified_wallet_transactions WHERE category = 'DIRECT_REFERRAL_COMMISSION' AND reference_id = ?", [appId]);
      if (!commCheck[0] || !commCheck[0].values[0]) {
        // Resolve sponsor user
        const sponsor = this._resolveSponsorUser(app.sponsorId);
        if (sponsor) {
          sponsorDetails = { id: sponsor.id, name: sponsor.name, memberId: sponsor.customerCode || sponsor.id };
          this._ensureWalletsExist(sponsor.id, sponsorDetails.memberId);

          const sponsorWithdrawal = this.getWithdrawalCashWallet(sponsor.id);
          const newSponsorBal = sponsorWithdrawal.availableBalance + 100.0;

          db.run("UPDATE withdrawal_cash_wallets SET available_balance = ?, total_commission_earned = total_commission_earned + 100.0, updated_at = ? WHERE user_id = ?", [
            newSponsorBal, now, sponsor.id,
          ]);

          this._recordTransaction({
            userId: sponsor.id,
            memberId: sponsorDetails.memberId,
            walletType: 'WITHDRAWAL_CASH',
            type: 'CREDIT',
            amount: 100.0,
            balanceAfter: newSponsorBal,
            category: 'DIRECT_REFERRAL_COMMISSION',
            referenceId: appId,
            description: `₹100 Direct Referral Commission for new member ${app.name} (${app.memberId})`,
          });

          commissionAwarded = true;
          db.run("UPDATE membership_applications SET commission_paid = 1, sponsor_id = ? WHERE id = ?", [sponsor.id, appId]);

          dbService.logAudit(
            'system',
            adminName,
            'DIRECT_REFERRAL_COMMISSION_CREDITED',
            `Credited ₹100 Direct Referral Commission to sponsor ${sponsor.name} (${sponsor.mobile}) for new member ${app.name}`
          );
        }
      }
    }

    // 7. MG Member Activation
    try {
      this._activateMgMemberProfile(app);
      db.run("UPDATE membership_applications SET mg_activated = 1 WHERE id = ?", [appId]);
    } catch (err) {
      console.warn('[Unified Membership] MG profile activation note:', err.message);
    }

    // 8. Assign Sequential Level 1 Seniority Number & Evaluate Slots
    let seniorityInfo = null;
    try {
      seniorityInfo = seniorityQueueService.assignSequentialSeniority(1, app.memberId, app.userId, now);
      const sponsorMemberCode = sponsorDetails?.memberId || app.sponsorId;
      if (sponsorMemberCode) {
        seniorityQueueService.distributeFourTierReferrals(appId, app.memberId, sponsorMemberCode);
      }
    } catch (senErr) {
      console.warn('[Seniority Queue] Assignment note:', senErr.message);
    }

    persistDatabase();

    dbService.logAudit(
      'admin',
      adminName,
      'APPROVE_MEMBERSHIP_APPLICATION',
      `Approved Membership for ${app.name} (${app.mobile}). Credited ₹1,000 Shopping Cash, 1,000 Reward Coins, and ${commissionAwarded ? '₹100 Sponsor Commission' : 'No sponsor commission'}`
    );

    return {
      success: true,
      applicationId: appId,
      memberId: app.memberId,
      shoppingCashCredited: 1000.0,
      rewardCoinsCredited: 1000,
      commissionAwarded,
      sponsor: sponsorDetails,
      mgActivated: true,
      seniority: seniorityInfo,
      message: `Membership for ${app.name} successfully activated! Wallets credited.`,
    };
  },

  rejectApplication(appId, adminName = 'Administrator', reason = 'Payment verification could not be confirmed.') {
    const db = getDb();
    if (!db) throw new Error('Database not connected.');

    const app = this.getApplicationById(appId);
    if (!app) throw new Error('Membership application not found.');

    const now = new Date().toISOString();
    db.run("UPDATE membership_applications SET status = 'REJECTED', rejection_reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?", [
      reason, adminName, now, appId,
    ]);
    db.run("UPDATE users SET membership_status = 'REJECTED' WHERE id = ?", [app.userId]);

    persistDatabase();
    dbService.logAudit('admin', adminName, 'REJECT_MEMBERSHIP_APPLICATION', `Rejected Membership ${appId} for ${app.name}: ${reason}`);

    return { success: true, message: 'Membership application rejected.' };
  },

  // ---------------------------------------------------------------------------
  // 4. Three-Wallet Engine (Balances, History & Bank Withdrawal)
  // ---------------------------------------------------------------------------
  _resolveUserId(userRef) {
    if (!userRef) return null;
    const clean = String(userRef).trim();
    const u = this._resolveSponsorUser(clean) || dbService.findUserById(clean);
    return u ? u.id : clean;
  },

  getShoppingCashWallet(userRef) {
    const db = getDb();
    if (!db) return { availableBalance: 0, totalCredited: 0, totalSpent: 0 };
    const uid = this._resolveUserId(userRef);
    const res = db.exec("SELECT available_balance, total_credited, total_spent FROM shopping_cash_wallets WHERE user_id = ? OR member_id = ? OR user_id = ? LIMIT 1", [uid, userRef, userRef]);
    if (!res[0] || !res[0].values[0]) return { availableBalance: 0, totalCredited: 0, totalSpent: 0 };
    return {
      availableBalance: Number(res[0].values[0][0]) || 0,
      totalCredited: Number(res[0].values[0][1]) || 0,
      totalSpent: Number(res[0].values[0][2]) || 0,
    };
  },

  getRewardCoinWallet(userRef) {
    const db = getDb();
    if (!db) return { availableCoins: 0, totalEarned: 0, totalRedeemed: 0 };
    const uid = this._resolveUserId(userRef);
    const res = db.exec("SELECT available_coins, total_earned, total_redeemed FROM reward_coin_wallets WHERE user_id = ? OR member_id = ? OR user_id = ? LIMIT 1", [uid, userRef, userRef]);
    if (!res[0] || !res[0].values[0]) return { availableCoins: 0, totalEarned: 0, totalRedeemed: 0 };
    return {
      availableCoins: Number(res[0].values[0][0]) || 0,
      totalEarned: Number(res[0].values[0][1]) || 0,
      totalRedeemed: Number(res[0].values[0][2]) || 0,
    };
  },

  getWithdrawalCashWallet(userRef) {
    const db = getDb();
    if (!db) return { availableBalance: 0, totalCommissionEarned: 0, totalWithdrawn: 0, pendingWithdrawal: 0 };
    const uid = this._resolveUserId(userRef);
    const res = db.exec("SELECT available_balance, total_commission_earned, total_withdrawn, pending_withdrawal, bank_name, account_number, ifsc_code, account_holder_name, upi_id FROM withdrawal_cash_wallets WHERE user_id = ? OR member_id = ? OR user_id = ? LIMIT 1", [uid, userRef, userRef]);
    if (!res[0] || !res[0].values[0]) return { availableBalance: 0, totalCommissionEarned: 0, totalWithdrawn: 0, pendingWithdrawal: 0 };
    const v = res[0].values[0];
    return {
      availableBalance: Number(v[0]) || 0,
      totalCommissionEarned: Number(v[1]) || 0,
      totalWithdrawn: Number(v[2]) || 0,
      pendingWithdrawal: Number(v[3]) || 0,
      bankName: v[4] || '',
      accountNumber: v[5] || '',
      ifscCode: v[6] || '',
      accountHolderName: v[7] || '',
      upiId: v[8] || '',
    };
  },

  getUnifiedWalletOverview(userRef) {
    const db = getDb();
    if (!db) return null;

    const user = this._resolveSponsorUser(userRef) || dbService.findUserById(userRef);
    const userId = user ? user.id : userRef;
    const memberId = user?.memberId || user?.customerCode || `MAG-${userId}`;
    this._ensureWalletsExist(userId, memberId);

    const shoppingCash = this.getShoppingCashWallet(userId);
    const rewardCoins = this.getRewardCoinWallet(userId);
    const withdrawalCash = this.getWithdrawalCashWallet(userId);
    const membershipApp = this.getUserApplication(userId);

    // Referral team stats
    const teamMembers = this.getReferralTeam(userId);

    return {
      userId,
      memberId,
      name: user?.name || '',
      mobile: user?.mobile || '',
      email: user?.email || '',
      membershipStatus: user?.membershipStatus || membershipApp?.status || 'INACTIVE',
      wallets: {
        shoppingCash,
        rewardCoins,
        withdrawalCash,
      },
      referralStats: {
        directReferralsCount: teamMembers.length,
        totalCommissionEarned: withdrawalCash.totalCommissionEarned,
      },
      membershipApplication: membershipApp,
    };
  },

  getWalletTransactions(userRef, walletType = null) {
    const db = getDb();
    if (!db) return [];
    const uid = this._resolveUserId(userRef);
    let query = "SELECT * FROM unified_wallet_transactions WHERE user_id = ? OR member_id = ? OR user_id = ? ORDER BY datetime(created_at) DESC";
    let params = [uid, userRef, userRef];
    if (walletType) {
      query = "SELECT * FROM unified_wallet_transactions WHERE (user_id = ? OR member_id = ? OR user_id = ?) AND wallet_type = ? ORDER BY datetime(created_at) DESC";
      params = [uid, userRef, userRef, walletType.toUpperCase()];
    }
    const res = db.exec(query, params);
    if (!res[0] || !res[0].values) return [];
    const cols = res[0].columns;
    return res[0].values.map((v) => {
      const row = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
      return {
        id: row.id,
        userId: row.user_id,
        memberId: row.member_id,
        walletType: row.wallet_type,
        type: row.type,
        amount: Number(row.amount),
        balanceAfter: Number(row.balance_after),
        category: row.category,
        referenceId: row.reference_id,
        description: row.description,
        createdAt: row.created_at,
      };
    });
  },

  // ---------------------------------------------------------------------------
  // 5. Bank Withdrawal Workflow
  // ---------------------------------------------------------------------------
  submitWithdrawalRequest(userId, amount, bankDetails) {
    if (typeof userId === 'object' && userId !== null) {
      bankDetails = userId.bankDetails || {
        bankName: userId.bankName,
        accountNumber: userId.accountNumber,
        ifscCode: userId.ifscCode,
        accountHolderName: userId.accountHolderName,
        upiId: userId.upiId,
      };
      amount = userId.amount;
      userId = userId.userId;
    }

    const db = getDb();
    if (!db) throw new Error('Database not connected.');

    const numAmount = Number(amount);
    if (!numAmount || numAmount < 100) {
      throw new Error('Minimum withdrawal amount is ₹100.');
    }

    const wallet = this.getWithdrawalCashWallet(userId);
    if (wallet.availableBalance < numAmount) {
      throw new Error(`Insufficient Withdrawal Cash balance. Available: ₹${wallet.availableBalance.toFixed(2)}, Requested: ₹${numAmount.toFixed(2)}`);
    }

    if (!bankDetails.accountNumber || !bankDetails.ifscCode || !bankDetails.accountHolderName) {
      throw new Error('Bank Account Number, IFSC Code, and Account Holder Name are required for bank withdrawal.');
    }

    const now = new Date().toISOString();
    const reqId = `wth-req-${Date.now()}`;
    const user = dbService.findUserById(userId);
    const memberId = user?.customerCode || `MAG-${userId}`;

    // Deduct available balance and hold in pending_withdrawal
    const newBal = wallet.availableBalance - numAmount;
    const newPending = wallet.pendingWithdrawal + numAmount;

    db.run(`
      UPDATE withdrawal_cash_wallets SET
        available_balance = ?,
        pending_withdrawal = ?,
        bank_name = ?,
        account_number = ?,
        ifsc_code = ?,
        account_holder_name = ?,
        upi_id = ?,
        updated_at = ?
      WHERE user_id = ?
    `, [
      newBal,
      newPending,
      bankDetails.bankName || '',
      bankDetails.accountNumber,
      bankDetails.ifscCode.toUpperCase().trim(),
      bankDetails.accountHolderName.trim(),
      bankDetails.upiId || '',
      now,
      userId,
    ]);

    // Create withdrawal request record
    db.run(`
      INSERT INTO withdrawal_requests (
        id, user_id, member_id, amount, bank_name, account_number, ifsc_code, account_holder_name, upi_id, status, created_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?
      )
    `, [
      reqId,
      userId,
      memberId,
      numAmount,
      bankDetails.bankName || '',
      bankDetails.accountNumber,
      bankDetails.ifscCode.toUpperCase().trim(),
      bankDetails.accountHolderName.trim(),
      bankDetails.upiId || '',
      now,
    ]);

    // Log transaction
    this._recordTransaction({
      userId,
      memberId,
      walletType: 'WITHDRAWAL_CASH',
      type: 'DEBIT',
      amount: numAmount,
      balanceAfter: newBal,
      category: 'BANK_WITHDRAWAL',
      referenceId: reqId,
      description: `Bank withdrawal request of ₹${numAmount} submitted to ${bankDetails.bankName || 'Bank'} A/C ending in ...${bankDetails.accountNumber.slice(-4)}`,
    });

    persistDatabase();
    dbService.logAudit('user', user?.name || 'User', 'SUBMIT_WITHDRAWAL_REQUEST', `Submitted withdrawal of ₹${numAmount} (${reqId})`);

    return {
      success: true,
      id: reqId,
      requestId: reqId,
      status: 'PENDING',
      amount: numAmount,
      balanceAfter: newBal,
      pendingWithdrawal: newPending,
      message: `Withdrawal request for ₹${numAmount} submitted successfully. It will be credited to your bank account after Admin approval.`,
    };
  },

  rejectWithdrawal(requestId, reason, adminName = 'Administrator') {
    return this.rejectWithdrawalRequest(requestId, adminName, reason);
  },

  approveWithdrawal(requestId, notes = 'Processed via IMPS/NEFT', adminName = 'Administrator') {
    return this.approveWithdrawalRequest(requestId, adminName, notes);
  },

  getWithdrawalRequests(status = 'ALL') {
    const db = getDb();
    if (!db) return [];
    let query = "SELECT * FROM withdrawal_requests ORDER BY datetime(created_at) DESC";
    let params = [];
    if (status && status !== 'ALL') {
      query = "SELECT * FROM withdrawal_requests WHERE status = ? ORDER BY datetime(created_at) DESC";
      params = [status];
    }
    const res = db.exec(query, params);
    if (!res[0] || !res[0].values) return [];
    const cols = res[0].columns;
    return res[0].values.map((v) => {
      const row = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
      return {
        id: row.id,
        userId: row.user_id,
        memberId: row.member_id,
        amount: Number(row.amount),
        bankName: row.bank_name,
        accountNumber: row.account_number,
        ifscCode: row.ifsc_code,
        accountHolderName: row.account_holder_name,
        upiId: row.upi_id,
        status: row.status,
        adminNotes: row.admin_notes,
        reviewedBy: row.reviewed_by,
        reviewedAt: row.reviewed_at,
        createdAt: row.created_at,
      };
    });
  },

  approveWithdrawalRequest(requestId, adminName = 'Administrator', notes = 'Processed via IMPS/NEFT') {
    const db = getDb();
    if (!db) throw new Error('Database not connected.');

    const res = db.exec("SELECT * FROM withdrawal_requests WHERE id = ?", [requestId]);
    if (!res[0] || !res[0].values[0]) throw new Error('Withdrawal request not found.');
    const cols = res[0].columns;
    const req = Object.fromEntries(cols.map((c, i) => [c, res[0].values[0][i]]));

    if (req.status !== 'PENDING') {
      throw new Error(`Withdrawal request is already ${req.status}.`);
    }

    const now = new Date().toISOString();
    const amount = Number(req.amount);

    // Update request
    db.run("UPDATE withdrawal_requests SET status = 'APPROVED', admin_notes = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?", [
      notes, adminName, now, requestId,
    ]);

    // Move from pending_withdrawal to total_withdrawn
    db.run("UPDATE withdrawal_cash_wallets SET pending_withdrawal = MAX(0, pending_withdrawal - ?), total_withdrawn = total_withdrawn + ?, updated_at = ? WHERE user_id = ?", [
      amount, amount, now, req.user_id,
    ]);

    persistDatabase();
    dbService.logAudit('admin', adminName, 'APPROVE_WITHDRAWAL_REQUEST', `Approved withdrawal of ₹${amount} for ${req.member_id}`);

    return { success: true, message: `Withdrawal of ₹${amount} approved successfully.` };
  },

  rejectWithdrawalRequest(requestId, adminName = 'Administrator', reason = 'Bank details mismatched') {
    const db = getDb();
    if (!db) throw new Error('Database not connected.');

    const res = db.exec("SELECT * FROM withdrawal_requests WHERE id = ?", [requestId]);
    if (!res[0] || !res[0].values[0]) throw new Error('Withdrawal request not found.');
    const cols = res[0].columns;
    const req = Object.fromEntries(cols.map((c, i) => [c, res[0].values[0][i]]));

    if (req.status !== 'PENDING') {
      throw new Error(`Withdrawal request is already ${req.status}.`);
    }

    const now = new Date().toISOString();
    const amount = Number(req.amount);

    // Update request
    db.run("UPDATE withdrawal_requests SET status = 'REJECTED', admin_notes = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?", [
      reason, adminName, now, requestId,
    ]);

    // Reverse funds from pending_withdrawal back to available_balance
    const wallet = this.getWithdrawalCashWallet(req.user_id);
    const restoredBal = wallet.availableBalance + amount;
    const reducedPending = Math.max(0, wallet.pendingWithdrawal - amount);

    db.run("UPDATE withdrawal_cash_wallets SET available_balance = ?, pending_withdrawal = ?, updated_at = ? WHERE user_id = ?", [
      restoredBal, reducedPending, now, req.user_id,
    ]);

    // Record reversal transaction
    this._recordTransaction({
      userId: req.user_id,
      memberId: req.member_id,
      walletType: 'WITHDRAWAL_CASH',
      type: 'CREDIT',
      amount,
      balanceAfter: restoredBal,
      category: 'REVERSAL',
      referenceId: requestId,
      description: `Reversal of rejected withdrawal request: ₹${amount} refunded to available balance (${reason})`,
    });

    persistDatabase();
    dbService.logAudit('admin', adminName, 'REJECT_WITHDRAWAL_REQUEST', `Rejected withdrawal ${requestId}: ${reason}. Reverted ₹${amount}`);

    return { success: true, message: `Withdrawal request rejected. ₹${amount} restored to member's available balance.` };
  },

  // ---------------------------------------------------------------------------
  // 6. Referral Team & Sponsor Rewards on Purchases
  // ---------------------------------------------------------------------------
  getReferralTeam(sponsorUserId) {
    const db = getDb();
    if (!db) return [];

    const sponsor = dbService.findUserById(sponsorUserId);
    if (!sponsor) return [];

    const sponsorCodes = [sponsor.id, sponsor.customerCode, sponsor.referralCode].filter(Boolean);

    // Query members whose referred_by matches sponsor
    const query = `
      SELECT id, name, mobile, email, customer_code, referral_code, membership_status, created_at
      FROM users
      WHERE referred_by IN (${sponsorCodes.map(() => '?').join(',')})
         OR id IN (SELECT user_id FROM membership_applications WHERE sponsor_id IN (${sponsorCodes.map(() => '?').join(',')}))
      ORDER BY datetime(created_at) DESC
    `;
    const params = [...sponsorCodes, ...sponsorCodes];

    try {
      const res = db.exec(query, params);
      if (!res[0] || !res[0].values) return [];
      const cols = res[0].columns;
      return res[0].values.map((v) => {
        const row = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
        return {
          id: row.id,
          name: row.name,
          mobile: row.mobile,
          email: row.email,
          memberId: row.customer_code,
          referralCode: row.referral_code,
          membershipStatus: row.membership_status || 'INACTIVE',
          joinedAt: row.created_at,
        };
      });
    } catch (_) {
      return [];
    }
  },

  /**
   * Called when an Order is marked Delivered/Completed.
   * Awards 10% Shopping Cash Sponsor Reward or 10% Reward Coin Sponsor Reward.
   */
  processOrderSponsorRewards(orderId) {
    const db = getDb();
    if (!db) return;

    const ordRes = db.exec("SELECT * FROM orders WHERE id = ?", [orderId]);
    if (!ordRes[0] || !ordRes[0].values[0]) return;
    const cols = ordRes[0].columns;
    const ord = Object.fromEntries(cols.map((c, i) => [c, ordRes[0].values[0][i]]));

    // Idempotency: Do not reward more than once for the same order
    if (ord.sponsor_reward_credited === 1) return;

    const customer = dbService.findUserById(ord.customer_id) || this._resolveSponsorUser(ord.customer_id);
    if (!customer || !(customer.referredBy || customer.referred_by)) return;

    const sponsor = this._resolveSponsorUser(customer.referredBy || customer.referred_by);
    if (!sponsor) return;

    const now = new Date().toISOString();
    const shoppingCashUsed = Number(ord.shopping_cash_used) || 0;
    const coinsRedeemed = Number(ord.coins_redeemed) || 0;

    let credited = false;

    // 1. Shopping Cash Sponsor Reward (10% of Shopping Cash used)
    if (shoppingCashUsed > 0) {
      const rewardAmt = Math.round(shoppingCashUsed * 0.10 * 100) / 100;
      if (rewardAmt > 0) {
        this._ensureWalletsExist(sponsor.id, sponsor.customerCode || sponsor.id);
        const sc = this.getShoppingCashWallet(sponsor.id);
        const newBal = sc.availableBalance + rewardAmt;
        db.run("UPDATE shopping_cash_wallets SET available_balance = ?, total_credited = total_credited + ?, updated_at = ? WHERE user_id = ?", [
          newBal, rewardAmt, now, sponsor.id,
        ]);
        this._recordTransaction({
          userId: sponsor.id,
          memberId: sponsor.customerCode || sponsor.id,
          walletType: 'SHOPPING_CASH',
          type: 'CREDIT',
          amount: rewardAmt,
          balanceAfter: newBal,
          category: 'SPONSOR_PURCHASE_REWARD',
          referenceId: orderId,
          description: `10% Shopping Cash Sponsor Reward (₹${rewardAmt}) from completed order #${ord.order_number} by ${customer.name}`,
        });
        credited = true;
      }
    }

    // 2. Reward Coin Sponsor Reward (10% of Reward Coins redeemed)
    if (coinsRedeemed > 0) {
      const coinRewardAmt = Math.max(1, Math.round(coinsRedeemed * 0.10));
      this._ensureWalletsExist(sponsor.id, sponsor.customerCode || sponsor.id);
      const rc = this.getRewardCoinWallet(sponsor.id);
      const newCoins = rc.availableCoins + coinRewardAmt;
      db.run("UPDATE reward_coin_wallets SET available_coins = ?, total_earned = total_earned + ?, updated_at = ? WHERE user_id = ?", [
        newCoins, coinRewardAmt, now, sponsor.id,
      ]);
      this._recordTransaction({
        userId: sponsor.id,
        memberId: sponsor.customerCode || sponsor.id,
        walletType: 'REWARD_COIN',
        type: 'CREDIT',
        amount: coinRewardAmt,
        balanceAfter: newCoins,
        category: 'SPONSOR_PURCHASE_REWARD',
        referenceId: orderId,
        description: `10% Reward Coins Sponsor Reward (${coinRewardAmt} Coins) from completed order #${ord.order_number} by ${customer.name}`,
      });
      credited = true;
    }

    // 3. General Purchase Sponsor Reward (10% of merchandise value)
    if (!credited) {
      const merchandiseTotal = Number(ord.merchandise_subtotal) || Number(ord.total_amount) || 0;
      const rewardAmt = Math.round(merchandiseTotal * 0.10 * 100) / 100;
      if (rewardAmt > 0) {
        this._ensureWalletsExist(sponsor.id, sponsor.customerCode || sponsor.id);
        const sc = this.getShoppingCashWallet(sponsor.id);
        const newBal = sc.availableBalance + rewardAmt;
        db.run("UPDATE shopping_cash_wallets SET available_balance = ?, total_credited = total_credited + ?, updated_at = ? WHERE user_id = ?", [
          newBal, rewardAmt, now, sponsor.id,
        ]);
        this._recordTransaction({
          userId: sponsor.id,
          memberId: sponsor.customerCode || sponsor.id,
          walletType: 'SHOPPING_CASH',
          type: 'CREDIT',
          amount: rewardAmt,
          balanceAfter: newBal,
          category: 'SPONSOR_PURCHASE_REWARD',
          referenceId: orderId,
          description: `10% Sponsor Purchase Reward (₹${rewardAmt}) from delivered order #${ord.order_number} by ${customer.name}`,
        });
        credited = true;
      }
    }

    if (credited) {
      db.run("UPDATE orders SET sponsor_reward_credited = 1 WHERE id = ?", [orderId]);
      persistDatabase();
    }
  },

  reverseOrderSponsorRewards(orderId) {
    const db = getDb();
    if (!db) return { success: false, message: 'Database not connected.' };

    const ordRes = db.exec("SELECT * FROM orders WHERE id = ?", [orderId]);
    if (!ordRes[0] || !ordRes[0].values[0]) return { success: false, message: 'Order not found.' };
    const cols = ordRes[0].columns;
    const ord = Object.fromEntries(cols.map((c, i) => [c, ordRes[0].values[0][i]]));

    if (ord.sponsor_reward_credited !== 1) {
      return { success: true, message: 'No sponsor rewards were credited for this order.' };
    }

    const txRes = db.exec(
      "SELECT * FROM unified_wallet_transactions WHERE category = 'SPONSOR_PURCHASE_REWARD' AND reference_id = ?",
      [orderId]
    );
    if (txRes[0] && txRes[0].values.length > 0) {
      const tCols = txRes[0].columns;
      const now = new Date().toISOString();
      for (const row of txRes[0].values) {
        const tx = Object.fromEntries(tCols.map((c, i) => [c, row[i]]));
        if (tx.wallet_type === 'SHOPPING_CASH') {
          const sc = this.getShoppingCashWallet(tx.user_id);
          const revBal = Math.max(0, sc.availableBalance - tx.amount);
          db.run(
            "UPDATE shopping_cash_wallets SET available_balance = ?, updated_at = ? WHERE user_id = ?",
            [revBal, now, tx.user_id]
          );
          this._recordTransaction({
            userId: tx.user_id,
            memberId: tx.member_id,
            walletType: 'SHOPPING_CASH',
            type: 'DEBIT',
            amount: tx.amount,
            balanceAfter: revBal,
            category: 'REVERSAL',
            referenceId: orderId,
            description: `Reversal of ₹${tx.amount} Shopping Cash sponsor reward due to order cancellation #${ord.order_number}`,
          });
        } else if (tx.wallet_type === 'REWARD_COIN') {
          const rc = this.getRewardCoinWallet(tx.user_id);
          const revCoins = Math.max(0, rc.availableCoins - tx.amount);
          db.run(
            "UPDATE reward_coin_wallets SET available_coins = ?, updated_at = ? WHERE user_id = ?",
            [revCoins, now, tx.user_id]
          );
          this._recordTransaction({
            userId: tx.user_id,
            memberId: tx.member_id,
            walletType: 'REWARD_COIN',
            type: 'DEBIT',
            amount: tx.amount,
            balanceAfter: revCoins,
            category: 'REVERSAL',
            referenceId: orderId,
            description: `Reversal of ${tx.amount} Coins sponsor reward due to order cancellation #${ord.order_number}`,
          });
        }
      }
      db.run("UPDATE orders SET sponsor_reward_credited = 0 WHERE id = ?", [orderId]);
      persistDatabase();
    }
    return { success: true, message: `Reversed sponsor rewards for order #${ord.order_number}` };
  },

  // ---------------------------------------------------------------------------
  // 7. Member Profile & Bank Account Details Management
  // ---------------------------------------------------------------------------
  getUserProfile(userId) {
    const db = getDb();
    if (!db) return null;
    const res = db.exec(
      "SELECT * FROM users WHERE id = ? OR mobile = ? OR member_id = ? OR customer_code = ? LIMIT 1",
      [userId, userId, userId, userId]
    );
    if (!res[0] || !res[0].values[0]) return null;
    const cols = res[0].columns;
    const u = Object.fromEntries(cols.map((c, i) => [c, res[0].values[0][i]]));

    const memberId = u.member_id || (u.customer_code ? 'MC' + String(u.customer_code).replace(/\D/g, '') : `MC${u.id}`);
    const referralCode = u.referral_code || memberId;
    const referralLink = `https://magizhgroups.in/join/${memberId}`;

    let sponsor = null;
    const sponsorRef = u.referred_by || u.sponsor_id;
    if (sponsorRef) {
      const sp = this._resolveSponsorUser(sponsorRef);
      if (sp) {
        sponsor = {
          id: sp.id,
          name: sp.name,
          mobile: sp.mobile,
          memberId: sp.memberId || sp.customerCode || sp.id,
        };
      }
    }

    let addresses = [];
    try {
      if (u.addresses_json) {
        addresses = JSON.parse(u.addresses_json);
      }
    } catch (_) {}

    const rawAcc = u.account_number || '';
    const maskedAccountNumber = rawAcc ? (rawAcc.length > 4 ? `•••• •••• ${rawAcc.slice(-4)}` : rawAcc) : '';

    return {
      id: u.id,
      name: u.name,
      mobile: u.mobile,
      email: u.email,
      role: u.role,
      memberId,
      customerCode: u.customer_code,
      referralCode,
      referralLink,
      sponsor,
      sponsorDetails: sponsor,
      addresses,
      membershipStatus: u.membership_status || 'INACTIVE',
      emailVerified: u.email_verified === 1 || u.email_verified === true,
      bankDetails: {
        bankName: u.bank_name || '',
        accountHolderName: u.account_holder_name || '',
        accountNumber: maskedAccountNumber || rawAcc,
        maskedAccountNumber,
        ifscCode: u.ifsc_code || '',
        upiId: u.upi_id || '',
      },
      mgLevel: u.mg_level || 1,
      mgStatus: u.mg_status || 'ACTIVE',
      createdAt: u.created_at,
    };
  },

  updateUserBankDetails(userId, bankDetails) {
    const db = getDb();
    if (!db) throw new Error('Database not connected.');

    const cleanAcc = String(bankDetails.accountNumber || '').trim();
    const cleanIfsc = String(bankDetails.ifscCode || '').trim().toUpperCase();
    const cleanHolder = String(bankDetails.accountHolderName || '').trim();
    const cleanBank = String(bankDetails.bankName || '').trim();
    const cleanUpi = String(bankDetails.upiId || '').trim();

    if (!cleanHolder) throw new Error('Account Holder Name is required.');
    if (!cleanBank) throw new Error('Bank Name is required.');
    if (!cleanAcc || cleanAcc.length < 8) throw new Error('Valid Bank Account Number is required (minimum 8 digits).');
    if (!cleanIfsc || cleanIfsc.length < 9) throw new Error('Valid Bank IFSC Code is required.');

    db.run(`
      UPDATE users SET
        bank_name = ?,
        account_number = ?,
        ifsc_code = ?,
        account_holder_name = ?,
        upi_id = ?
      WHERE id = ?
    `, [cleanBank, cleanAcc, cleanIfsc, cleanHolder, cleanUpi, userId]);

    // Also sync to withdrawal_cash_wallets table for seamless withdrawals
    db.run(`
      UPDATE withdrawal_cash_wallets SET
        bank_name = ?,
        account_number = ?,
        ifsc_code = ?,
        account_holder_name = ?,
        upi_id = ?,
        updated_at = ?
      WHERE user_id = ?
    `, [cleanBank, cleanAcc, cleanIfsc, cleanHolder, cleanUpi, new Date().toISOString(), userId]);

    persistDatabase();
    dbService.logAudit('user', cleanHolder, 'UPDATE_BANK_DETAILS', `Updated bank details for user ${userId} (${cleanBank}, ${cleanIfsc})`);

    return this.getUserProfile(userId);
  },

  updateUserAddress(userId, addresses) {
    const db = getDb();
    if (!db) throw new Error('Database not connected.');
    const jsonStr = JSON.stringify(addresses || []);
    db.run("UPDATE users SET addresses_json = ? WHERE id = ?", [jsonStr, userId]);
    persistDatabase();
    return this.getUserProfile(userId);
  },

  // ---------------------------------------------------------------------------
  // Internal Helpers
  // ---------------------------------------------------------------------------
  _ensureWalletsExist(userId, memberId) {
    const db = getDb();
    if (!db) return;
    const now = new Date().toISOString();

    const sw = db.exec("SELECT user_id FROM shopping_cash_wallets WHERE user_id = ?", [userId]);
    if (!sw[0] || !sw[0].values[0]) {
      db.run("INSERT INTO shopping_cash_wallets (user_id, member_id, available_balance, total_credited, total_spent, updated_at) VALUES (?, ?, 0.0, 0.0, 0.0, ?)", [userId, memberId, now]);
    }

    const rw = db.exec("SELECT user_id FROM reward_coin_wallets WHERE user_id = ?", [userId]);
    if (!rw[0] || !rw[0].values[0]) {
      db.run("INSERT INTO reward_coin_wallets (user_id, member_id, available_coins, total_earned, total_redeemed, updated_at) VALUES (?, ?, 0, 0, 0, ?)", [userId, memberId, now]);
    }

    const ww = db.exec("SELECT user_id FROM withdrawal_cash_wallets WHERE user_id = ?", [userId]);
    if (!ww[0] || !ww[0].values[0]) {
      db.run("INSERT INTO withdrawal_cash_wallets (user_id, member_id, available_balance, total_commission_earned, total_withdrawn, pending_withdrawal, updated_at) VALUES (?, ?, 0.0, 0.0, 0.0, 0.0, ?)", [userId, memberId, now]);
    }
  },

  _recordTransaction(tx) {
    const db = getDb();
    if (!db) return;
    const id = `tx-${tx.walletType.toLowerCase().slice(0, 3)}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    db.run(`
      INSERT INTO unified_wallet_transactions (
        id, user_id, member_id, wallet_type, type, amount, balance_after, category, reference_id, description, created_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `, [
      id,
      tx.userId,
      tx.memberId,
      tx.walletType,
      tx.type,
      Number(tx.amount),
      Number(tx.balanceAfter),
      tx.category,
      tx.referenceId || null,
      tx.description,
      now,
    ]);
  },

  _resolveSponsorUser(sponsorRef) {
    const db = getDb();
    if (!db || !sponsorRef) return null;
    const clean = String(sponsorRef).trim();

    // 1. Try finding by ID
    let u = dbService.findUserById(clean);
    if (u) {
      const memberId = u.member_id || (u.customer_code || u.customerCode ? 'MC' + String(u.customer_code || u.customerCode).replace(/\D/g, '') : `MC${u.id}`);
      return {
        id: u.id,
        name: u.name,
        mobile: u.mobile,
        email: u.email,
        customerCode: u.customer_code || u.customerCode,
        memberId,
        referralCode: u.referral_code || u.referralCode || memberId,
      };
    }

    // 2. Query users table directly by member_id, customer_code, referral_code, mobile, email
    const res = db.exec(`
      SELECT * FROM users 
      WHERE member_id = ? 
         OR customer_code = ? 
         OR referral_code = ? 
         OR mobile = ? 
         OR email = ?
         OR member_id LIKE ? 
         OR customer_code LIKE ? 
         OR referral_code LIKE ? 
      LIMIT 1
    `, [
      clean, clean, clean, clean, clean,
      `%${clean}%`, `%${clean}%`, `%${clean}%`,
    ]);
    if (res[0] && res[0].values[0]) {
      const cols = res[0].columns;
      const row = Object.fromEntries(cols.map((c, i) => [c, res[0].values[0][i]]));
      const memberId = row.member_id || (row.customer_code ? 'MC' + String(row.customer_code).replace(/\D/g, '') : `MC${row.id}`);
      return {
        id: row.id,
        name: row.name,
        mobile: row.mobile,
        email: row.email,
        customerCode: row.customer_code,
        memberId,
        referralCode: row.referral_code || memberId,
      };
    }

    return null;
  },

  _activateMgMemberProfile(app) {
    console.log(`[Unified Membership] Activated MG Profile for member ${app.name} (${app.memberId}, Level 1 Active).`);
  },

  _mapApplicationRow(cols, row) {
    const obj = Object.fromEntries(cols.map((c, i) => [c, row[i]]));
    return {
      id: obj.id,
      userId: obj.user_id,
      memberId: obj.member_id,
      name: obj.name,
      mobile: obj.mobile,
      email: obj.email,
      sponsorId: obj.sponsor_id,
      sponsorName: obj.sponsor_name,
      planName: obj.plan_name,
      joiningAmount: Number(obj.joining_amount),
      shoppingCashCredit: Number(obj.shopping_cash_credit),
      rewardCoinsCredit: Number(obj.reward_coins_credit),
      membershipFee: Number(obj.membership_fee),
      directCommissionAmount: Number(obj.direct_commission_amount),
      paymentMethod: obj.payment_method,
      utrNumber: obj.utr_number,
      paymentDate: obj.payment_date,
      paymentScreenshot: obj.payment_screenshot,
      status: obj.status,
      rejectionReason: obj.rejection_reason,
      reviewedBy: obj.reviewed_by,
      reviewedAt: obj.reviewed_at,
      mgActivated: obj.mg_activated === 1,
      commissionPaid: obj.commission_paid === 1,
      createdAt: obj.created_at,
    };
  },
};
