import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDb, persistDatabase } from '../../db.js';
import { referralService } from './referralService.js';
import { mgSeniorityQueueService } from './mgSeniorityQueueService.js';
import { mgEmailService } from './mgEmailService.js';
import { mgCompanyAndExpiryService, COMPANY_MEMBER_ID } from './mgCompanyAndExpiryService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT = path.join(__dirname, '..', '..', 'uploads');

function saveBase64ImageToDisk(dataUrl, subFolder, filePrefix) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  const trimmed = dataUrl.trim();
  // If already a URL or relative upload path, keep as-is
  if (!trimmed.startsWith('data:image/')) {
    return trimmed;
  }

  const match = trimmed.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
  if (!match) {
    throw new Error('Invalid image file format. Only PNG, JPG, JPEG, WEBP, or GIF images are allowed.');
  }

  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const base64Body = match[2];
  const buffer = Buffer.from(base64Body, 'base64');

  if (buffer.length === 0) {
    throw new Error('Uploaded image file is empty.');
  }
  if (buffer.length > 6 * 1024 * 1024) {
    throw new Error('Image file is too large. Maximum allowed size is 6 MB.');
  }

  const targetDir = path.join(UPLOADS_ROOT, subFolder);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const safePrefix = filePrefix.replace(/[^A-Za-z0-9_-]/g, '');
  const filename = `${safePrefix}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.${ext}`;
  const fullPath = path.join(targetDir, filename);
  fs.writeFileSync(fullPath, buffer);

  return `/uploads/${subFolder}/${filename}`;
}

export const membershipService = {
  // 0. Shopping User ID -> MG Member Profile Lookup (Unified Login Bridge)
  getMemberByShoppingUser(shoppingUserId, fallbackEmail = null, fallbackPhone = null) {
    const db = getDb();
    if (!db) return null;

    const cleanUid = (shoppingUserId || '').trim();
    if (!cleanUid || cleanUid.toLowerCase() === 'cust-guest' || cleanUid.toLowerCase() === 'guest') {
      return null;
    }

    const res = db.exec('SELECT member_id FROM mg_members WHERE shopping_user_id = ?', [cleanUid]);
    if (res[0] && res[0].values[0]) {
      return this.getUserProfile(res[0].values[0][0]);
    }

    // Check if an existing MG profile matches by email (never cross-link accounts bound to a different shopping_user_id!)
    if (fallbackEmail) {
      const eRes = db.exec('SELECT member_id, shopping_user_id FROM mg_members WHERE LOWER(email) = ?', [fallbackEmail.trim().toLowerCase()]);
      if (eRes[0] && eRes[0].values[0]) {
        const [memId, existingUid] = eRes[0].values[0];
        if (!existingUid || existingUid === cleanUid) {
          if (!existingUid) {
            try {
              db.run('UPDATE mg_members SET shopping_user_id = ?, updated_at = ? WHERE member_id = ?', [cleanUid, new Date().toISOString(), memId]);
              persistDatabase();
            } catch (_) {}
          }
          return this.getUserProfile(memId);
        }
      }
    }
    // Only match by phone for legacy unbound single-account records (never merge multi-account shared mobile!)
    if (fallbackPhone) {
      const pRes = db.exec('SELECT member_id, shopping_user_id FROM mg_members WHERE phone = ? AND (shopping_user_id IS NULL OR shopping_user_id = \'\')', [fallbackPhone.trim()]);
      if (pRes[0] && pRes[0].values.length === 1) {
        const [memId] = pRes[0].values[0];
        try {
          db.run('UPDATE mg_members SET shopping_user_id = ?, updated_at = ? WHERE member_id = ?', [cleanUid, new Date().toISOString(), memId]);
          persistDatabase();
        } catch (_) {}
        return this.getUserProfile(memId);
      }
    }
    return null;
  },

  // 0b. Bidirectional Non-Destructive Profile Sync (Shopping Profile <-> MG Member Profile)
  //     Never overwrites valid existing data with empty/null fields!
  syncProfileAcrossShoppingAndMg(identifier, updates = {}) {
    const db = getDb();
    if (!db || !identifier) return { synced: false };

    const cleanId = String(identifier).trim();
    const nowIso = new Date().toISOString();

    const cleanName = typeof updates.name === 'string' && updates.name.trim().length >= 2 ? updates.name.trim() : null;
    const cleanEmail = typeof updates.email === 'string' && updates.email.trim().includes('@') ? updates.email.trim().toLowerCase() : null;
    const cleanPhone = typeof updates.phone === 'string' && updates.phone.trim().length >= 10 ? updates.phone.trim() : null;

    // Resolve both shopping_user_id and member_id
    const memRes = db.exec(
      'SELECT member_id, shopping_user_id FROM mg_members WHERE shopping_user_id = ? OR UPPER(member_id) = ? LIMIT 1',
      [cleanId, cleanId.toUpperCase()]
    );
    const memberId = memRes[0]?.values[0]?.[0] || null;
    const shoppingUserId = memRes[0]?.values[0]?.[1] || (memberId ? null : cleanId);

    // 1. Update mg_members (non-empty fields only)
    if (memberId) {
      const addr = updates.address || {};
      const l1 = typeof addr.line1 === 'string' && addr.line1.trim() ? addr.line1.trim() : null;
      const l2 = typeof addr.line2 === 'string' && addr.line2.trim() ? addr.line2.trim() : null;
      const city = typeof addr.city === 'string' && addr.city.trim() ? addr.city.trim() : null;
      const state = typeof addr.state === 'string' && addr.state.trim() ? addr.state.trim() : null;
      const pin = typeof addr.pincode === 'string' && addr.pincode.trim() ? addr.pincode.trim() : null;

      db.run(`
        UPDATE mg_members SET
          name = COALESCE(?, name),
          email = COALESCE(?, email),
          phone = COALESCE(?, phone),
          address_line1 = COALESCE(?, address_line1),
          address_line2 = COALESCE(?, address_line2),
          city = COALESCE(?, city),
          state = COALESCE(?, state),
          pincode = COALESCE(?, pincode),
          updated_at = ?
        WHERE UPPER(member_id) = ?
      `, [cleanName, cleanEmail, cleanPhone, l1, l2, city, state, pin, nowIso, memberId.toUpperCase()]);
    }

    // 2. Update Shopping users table (non-empty fields only)
    if (shoppingUserId) {
      try {
        db.run(`
          UPDATE users SET
            name = COALESCE(?, name),
            email = COALESCE(?, email),
            mobile = COALESCE(?, mobile),
            updated_at = ?
          WHERE id = ?
        `, [cleanName, cleanEmail, cleanPhone, nowIso, shoppingUserId]);
      } catch (_) {}
    }

    persistDatabase();
    return { synced: true, memberId, shoppingUserId };
  },

  // 1. Join MG Membership from Existing Authenticated Shopping User (NO second password, prevents duplicates)
  joinFromShoppingUser({ shoppingUserId, name, email, phone, sponsorId, address = {}, bankDetails = {} }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanUid = (shoppingUserId || '').trim();
    if (!cleanUid || cleanUid.toLowerCase() === 'cust-guest' || cleanUid.toLowerCase() === 'guest') {
      throw new Error('Authenticated Shopping User session is required to join MG Membership. Please sign in first.');
    }

    // Prevent duplicate membership registration for the same Shopping User
    const existingByUid = db.exec('SELECT member_id FROM mg_members WHERE shopping_user_id = ?', [cleanUid]);
    if (existingByUid[0] && existingByUid[0].values[0]) {
      const existingMemberId = existingByUid[0].values[0][0];
      try {
        db.run('UPDATE users SET customer_code = ?, referral_code = ? WHERE id = ?', [existingMemberId, existingMemberId, cleanUid]);
        persistDatabase();
      } catch (_) {}
      return {
        alreadyRegistered: true,
        duplicatePrevented: true,
        member: this.getUserProfile(existingMemberId)
      };
    }

    // Load authoritative Shopping User from Project A's users table if present
    let resolvedName = (name || '').trim();
    let resolvedEmail = (email || '').trim().toLowerCase();
    let resolvedPhone = (phone || '').trim().replace(/\D/g, '');
    let shoppingRefBy = null;
    let existingCanonicalMemberId = null;

    const shopUserRes = db.exec('SELECT id, name, email, mobile, referred_by, member_id FROM users WHERE id = ?', [cleanUid]);
    if (shopUserRes[0] && shopUserRes[0].values[0]) {
      const [, sName, sEmail, sMobile, sRefBy, sMemberId] = shopUserRes[0].values[0];
      if (!resolvedName) resolvedName = (sName || '').trim();
      if (!resolvedEmail) resolvedEmail = (sEmail || '').trim().toLowerCase();
      if (!resolvedPhone) resolvedPhone = (sMobile || '').trim().replace(/\D/g, '');
      shoppingRefBy = sRefBy || null;
      if (sMemberId && /^MG\d{5}$/i.test(String(sMemberId).trim())) {
        existingCanonicalMemberId = String(sMemberId).trim().toUpperCase();
      }
    }

    if (!resolvedName || resolvedName.length < 2) {
      throw new Error('Please provide your full name (minimum 2 characters) to complete MG Membership registration.');
    }
    if (!resolvedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedEmail)) {
      throw new Error('Please provide a valid email address to complete MG Membership registration.');
    }
    if (!resolvedPhone || !/^\d{10}$/.test(resolvedPhone)) {
      throw new Error('Please provide a valid 10-digit mobile number to complete MG Membership registration.');
    }

    // Protect Permanent Company Root Account MG786369 & its reserved contact details (9345151709 / magizhcafee@gmail.com)
    if (
      mgCompanyAndExpiryService.isReservedCompanyAccount(cleanUid) ||
      mgCompanyAndExpiryService.isReservedCompanyAccount(existingCanonicalMemberId) ||
      mgCompanyAndExpiryService.isReservedCompanyContact(resolvedPhone, resolvedEmail)
    ) {
      throw new Error('This mobile number, email, or Member ID is permanently reserved for the MAGIZH SHOPPING Company Root Account (MG786369) and cannot be registered as an ordinary member.');
    }

    // Check existing MG member profile by email (unique per account; shared mobile up to 5 accounts is allowed!)
    const dupEmail = db.exec('SELECT member_id, shopping_user_id FROM mg_members WHERE LOWER(email) = ?', [resolvedEmail]);
    if (dupEmail[0] && dupEmail[0].values[0]) {
      const [existingMemId, existingBoundUid] = dupEmail[0].values[0];
      if (!existingBoundUid || existingBoundUid === cleanUid) {
        const nowLink = new Date().toISOString();
        db.run('UPDATE mg_members SET shopping_user_id = ?, updated_at = ? WHERE member_id = ?', [cleanUid, nowLink, existingMemId]);
        try {
          db.run('UPDATE users SET member_id = ?, customer_code = ?, referral_code = ? WHERE id = ?', [existingMemId, existingMemId, existingMemId, cleanUid]);
        } catch (_) {}
        persistDatabase();
        return {
          alreadyRegistered: true,
          duplicatePrevented: true,
          member: this.getUserProfile(existingMemId)
        };
      }
      throw new Error(`An MG Membership profile (${existingMemId}) is already linked to another account with email ${resolvedEmail}.`);
    }

    // Validate sponsor (prefer explicit sponsorId, fallback to Shopping referred_by;
    // if no valid sponsor is provided, attribute to Permanent Company Root Account MG786369 — NEVER overwrite a valid member sponsor!)
    let verifiedSponsorId = null;
    const candidateSponsor = (sponsorId || shoppingRefBy || '').trim();
    if (candidateSponsor) {
      const vResult = referralService.validateSponsor(candidateSponsor, existingCanonicalMemberId);
      if (vResult.valid) {
        verifiedSponsorId = vResult.sponsor.member_id;
      } else if (sponsorId && sponsorId.trim()) {
        throw new Error(`Invalid Sponsor MG Member ID "${sponsorId.trim().toUpperCase()}". Please verify the code or leave it blank.`);
      }
    }
    if (!verifiedSponsorId) {
      mgCompanyAndExpiryService.ensureCompanyAccount();
      verifiedSponsorId = COMPANY_MEMBER_ID;
    }

    // Reuse canonical MGxxxxx Member ID if already generated at registration, otherwise generate new unique MGxxxxx
    let memberId = existingCanonicalMemberId;
    if (memberId) {
      const taken = db.exec('SELECT id FROM mg_members WHERE UPPER(member_id) = ?', [memberId]);
      if (taken[0] && taken[0].values[0]) {
        memberId = referralService.generateNextMemberId();
      }
    } else {
      memberId = referralService.generateNextMemberId();
    }
    const mgRecordId = `mg_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    const nowIso = new Date().toISOString();

    db.run(`
      INSERT INTO mg_members (
        id, shopping_user_id, member_id, name, email, phone,
        sponsor_id, membership_status, mg_level,
        address_line1, address_line2, city, state, pincode,
        bank_holder_name, bank_name, bank_account_number, bank_ifsc, upi_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'REGISTERED', 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      mgRecordId, cleanUid, memberId, resolvedName, resolvedEmail, resolvedPhone,
      verifiedSponsorId,
      address.line1 || '', address.line2 || '', address.city || '', address.state || '', address.pincode || '',
      bankDetails.holderName || '', bankDetails.bankName || '', bankDetails.accountNumber || '', bankDetails.ifsc || '', bankDetails.upiId || '',
      nowIso, nowIso
    ]);

    // Initialize separate MG 3-wallets
    db.run(`
      INSERT INTO mg_unified_wallets (
        user_id, member_id, shopping_cash_balance, mg_coin_balance,
        withdrawal_cash_balance, lifetime_earnings, updated_at
      ) VALUES (?, ?, 0.0, 0.0, 0.0, 0.0, ?)
    `, [mgRecordId, memberId, nowIso]);

    // Sync canonical MG Member ID & any newly completed profile fields back to Shopping users table
    try {
      db.run(`
        UPDATE users SET
          name = COALESCE(NULLIF(?, ''), name),
          email = COALESCE(NULLIF(?, ''), email),
          mobile = COALESCE(NULLIF(?, ''), mobile),
          customer_code = ?,
          referral_code = ?,
          updated_at = ?
        WHERE id = ?
      `, [resolvedName, resolvedEmail, resolvedPhone, memberId, memberId, nowIso, cleanUid]);
    } catch (_) {}

    persistDatabase();

    return {
      alreadyRegistered: false,
      duplicatePrevented: false,
      member: this.getUserProfile(memberId)
    };
  },

  // Compatibility wrapper for automated tests
  registerMember({ shoppingUserId, name, email, phone, sponsorId, address = {}, bankDetails = {} }) {
    const uid = shoppingUserId || `shop_usr_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    const res = this.joinFromShoppingUser({ shoppingUserId: uid, name, email, phone, sponsorId, address, bankDetails });
    return res.member;
  },

  // 1b. Get MG Member Profile by Member ID, Record ID, or Shopping User ID
  getUserProfile(identifier) {
    const db = getDb();
    if (!db) return null;
    const cleanId = (identifier || '').trim();
    const upperId = cleanId.toUpperCase();
    const res = db.exec(`
      SELECT id, shopping_user_id, member_id, name, email, phone,
             sponsor_id, membership_status, membership_activated_at, mg_level,
             dob, door_number, street, area, district,
             address_line1, address_line2, city, state, pincode,
             bank_holder_name, bank_name, bank_account_number, bank_ifsc, upi_id,
             email_verified, email_verified_at, created_at
      FROM mg_members
      WHERE UPPER(member_id) = ? OR id = ? OR shopping_user_id = ?
    `, [upperId, cleanId, cleanId]);
    if (!res[0] || !res[0].values[0]) return null;
    const cols = res[0].columns;
    const profile = {};
    cols.forEach((c, idx) => profile[c] = res[0].values[0][idx]);
    if (profile.sponsor_id) {
      const spRes = db.exec('SELECT name FROM mg_members WHERE UPPER(member_id) = ?', [profile.sponsor_id.toUpperCase()]);
      if (spRes[0] && spRes[0].values[0]) {
        profile.sponsor_name = spRes[0].values[0][0];
      }
    }
    profile.role = 'USER';
    profile.userId = profile.id;
    profile.shoppingUserId = profile.shopping_user_id;
    profile.memberId = profile.member_id;
    profile.membershipStatus = profile.membership_status;
    profile.sponsorId = profile.sponsor_id;
    return profile;
  },

  // 2. Submit ₹1,100 Activation Payment Proof (Supports Direct Image Upload + Legacy URL fallback)
  submitPaymentProof(memberId, { paymentUtr, paymentScreenshotUrl = '', paymentScreenshotData = '', paymentMethod = 'UPI' }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    if (!paymentUtr || !paymentUtr.trim()) {
      throw new Error('Bank UTR / Transaction Reference is required.');
    }

    if (!memberId || typeof memberId !== 'string' || !memberId.trim()) {
      throw new Error('Valid Member ID is required to submit payment.');
    }

    const cleanMemberId = memberId.trim().toUpperCase();
    const userRes = db.exec('SELECT id, shopping_user_id, member_id, sponsor_id, membership_status FROM mg_members WHERE UPPER(member_id) = ?', [cleanMemberId]);
    if (!userRes[0] || !userRes[0].values[0]) {
      throw new Error(`Member ${cleanMemberId} not found.`);
    }

    const [userId, shoppingUid, memId, sponsorId, curStatus] = userRes[0].values[0];
    if (curStatus === 'ACTIVE') {
      throw new Error('Member is already Active.');
    }

    let storedScreenshotPath = (paymentScreenshotUrl || '').trim();
    if (paymentScreenshotData && typeof paymentScreenshotData === 'string' && paymentScreenshotData.trim().startsWith('data:image/')) {
      storedScreenshotPath = saveBase64ImageToDisk(paymentScreenshotData, 'screenshots', `PAY_${memId}`);
    } else if (storedScreenshotPath.startsWith('data:image/')) {
      storedScreenshotPath = saveBase64ImageToDisk(storedScreenshotPath, 'screenshots', `PAY_${memId}`);
    }

    const appCode = `APP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
    const nowIso = new Date().toISOString();

    db.run(`
      INSERT INTO mg_membership_applications (
        application_code, user_id, shopping_user_id, member_id, sponsor_id,
        fee_amount, payment_method, payment_utr, payment_screenshot_url,
        status, created_at
      ) VALUES (?, ?, ?, ?, ?, 1100.0, ?, ?, ?, 'PENDING', ?)
    `, [appCode, userId, shoppingUid, memId, sponsorId, paymentMethod, paymentUtr.trim(), storedScreenshotPath, nowIso]);

    db.run("UPDATE mg_members SET membership_status = 'PAYMENT_SUBMITTED', updated_at = ? WHERE id = ?", [nowIso, userId]);

    persistDatabase();

    return {
      success: true,
      applicationCode: appCode,
      memberId: memId,
      status: 'PAYMENT_SUBMITTED',
      fee: 1100.0,
      utr: paymentUtr.trim(),
      screenshotUrl: storedScreenshotPath
    };
  },

  // 3. Admin Approve Membership Application (Atomic & Idempotent Dual Wallet Credit)
  approveApplication(applicationId, adminId = 'Admin', adminNotes = 'Approved ₹1,100 activation payment') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const appRes = db.exec('SELECT * FROM mg_membership_applications WHERE id = ? OR application_code = ?', [applicationId, String(applicationId)]);
    if (!appRes[0] || !appRes[0].values[0]) {
      throw new Error('Membership application not found.');
    }

    const cols = appRes[0].columns;
    const app = {};
    cols.forEach((c, idx) => app[c] = appRes[0].values[0][idx]);

    const cleanMemberId = (app.member_id || '').trim().toUpperCase();

    // Strict Idempotency Check 1: Application already approved
    if (app.status === 'APPROVED') {
      return {
        success: true,
        alreadyApproved: true,
        duplicatePrevented: true,
        message: 'Already approved. Duplicate wallet credit prevented.',
        applicationCode: app.application_code,
        memberId: cleanMemberId,
        status: 'ACTIVE',
        application: app
      };
    }

    // Strict Idempotency Check 2: User already ACTIVE or already received activation dual-wallet credit
    const userStateRes = db.exec('SELECT membership_status FROM mg_members WHERE id = ?', [app.user_id]);
    const currentUserStatus = userStateRes[0]?.values[0]?.[0];
    const existingBonusRes = db.exec(
      "SELECT COUNT(*) FROM mg_unified_wallet_transactions WHERE UPPER(member_id) = ? AND category = 'MEMBERSHIP_ACTIVATION_BONUS'",
      [cleanMemberId]
    );
    const existingBonusCount = existingBonusRes[0]?.values[0]?.[0] || 0;

    if (currentUserStatus === 'ACTIVE' || existingBonusCount > 0) {
      // Mark application approved cleanly without re-crediting wallets or re-triggering seniority/referrals
      const nowIsoSync = new Date().toISOString();
      db.run(`
        UPDATE mg_membership_applications SET
          status = 'APPROVED',
          reviewed_by = ?,
          reviewed_at = ?,
          admin_notes = ?
        WHERE id = ?
      `, [adminId, nowIsoSync, `${adminNotes} (Idempotent sync - no duplicate credit)`, app.id]);
      persistDatabase();

      return {
        success: true,
        alreadyApproved: true,
        duplicatePrevented: true,
        message: 'Member already active / activation bonus already credited. Duplicate credit prevented.',
        applicationCode: app.application_code,
        memberId: cleanMemberId,
        status: 'ACTIVE'
      };
    }

    const nowIso = new Date().toISOString();
    const ACTIVATION_SHOPPING_CASH = 1000.0;
    const ACTIVATION_MG_COINS = 1000.0;

    // Atomic SQLite Transaction: ALL steps succeed together or ALL roll back cleanly
    db.run('BEGIN TRANSACTION');
    try {
      // 1. Update application status
      db.run(`
        UPDATE mg_membership_applications SET
          status = 'APPROVED',
          reviewed_by = ?,
          reviewed_at = ?,
          admin_notes = ?
        WHERE id = ? AND status != 'APPROVED'
      `, [adminId, nowIso, adminNotes, app.id]);

      // 2. Activate user
      db.run(`
        UPDATE mg_members SET
          membership_status = 'ACTIVE',
          membership_activated_at = ?,
          updated_at = ?
        WHERE id = ?
      `, [nowIso, nowIso, app.user_id]);

      // 3. Dual Wallet Credit (Simultaneous & Atomic: +₹1,000 Shopping Cash AND +1,000 MG Coins)
      db.run(`
        INSERT INTO mg_unified_wallets (
          user_id, member_id, shopping_cash_balance, mg_coin_balance,
          withdrawal_cash_balance, lifetime_earnings, updated_at
        ) VALUES (?, ?, 0.0, 0.0, 0.0, 0.0, ?)
        ON CONFLICT(member_id) DO NOTHING
      `, [app.user_id, cleanMemberId, nowIso]);

      db.run(`
        UPDATE mg_unified_wallets SET
          shopping_cash_balance = shopping_cash_balance + ?,
          mg_coin_balance = mg_coin_balance + ?,
          updated_at = ?
        WHERE UPPER(member_id) = ?
      `, [ACTIVATION_SHOPPING_CASH, ACTIVATION_MG_COINS, nowIso, cleanMemberId]);

      const balRes = db.exec(
        'SELECT shopping_cash_balance, mg_coin_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?',
        [cleanMemberId]
      );
      const shoppingAfter = balRes[0]?.values[0]?.[0] ?? ACTIVATION_SHOPPING_CASH;
      const mgCoinAfter = balRes[0]?.values[0]?.[1] ?? ACTIVATION_MG_COINS;

      // Separate Ledger Entry 1: Shopping Cash (+₹1,000)
      db.run(`
        INSERT INTO mg_unified_wallet_transactions (
          member_id, wallet_type, type, category, amount, balance_after,
          reference_id, description, created_at
        ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'MEMBERSHIP_ACTIVATION_BONUS', ?, ?, ?, ?, ?)
      `, [
        cleanMemberId,
        ACTIVATION_SHOPPING_CASH,
        shoppingAfter,
        app.application_code,
        'Membership Activation Bonus: ₹1,000 Shopping Cash credited upon Admin approval',
        nowIso
      ]);

      // Separate Ledger Entry 2: MG Coin (+1,000 MG Coins)
      db.run(`
        INSERT INTO mg_unified_wallet_transactions (
          member_id, wallet_type, type, category, amount, balance_after,
          reference_id, description, created_at
        ) VALUES (?, 'MG_COIN', 'CREDIT', 'MEMBERSHIP_ACTIVATION_BONUS', ?, ?, ?, ?, ?)
      `, [
        cleanMemberId,
        ACTIVATION_MG_COINS,
        mgCoinAfter,
        app.application_code,
        'Membership Activation Bonus: 1,000 MG Coins credited upon Admin approval',
        nowIso
      ]);

      // 4. Assign sequential Level 1 Seniority Number (automatically evaluates strict incremental slot counting once)
      const senResult = mgSeniorityQueueService.assignSequentialSeniority(1, cleanMemberId, app.user_id, nowIso, { skipPersist: true });

      // 5. Distribute 4-tier referral commissions (L1=₹20, L2=₹30, L3=₹50, L4=₹100)
      let referralDist = null;
      if (app.sponsor_id) {
        referralDist = referralService.distributeFourTierReferrals(app.application_code, cleanMemberId, app.sponsor_id, { skipPersist: true });
      }

      db.run('COMMIT');
      persistDatabase();

      // Dispatch transactional emails safely (never breaks or reverses approval)
      try {
        const memProfile = this.getUserProfile(cleanMemberId);
        if (memProfile?.email) {
          mgEmailService.dispatchSafe({
            eventType: 'PAYMENT_APPROVED',
            recipientRole: 'CUSTOMER',
            recipientEmail: memProfile.email,
            memberId: cleanMemberId,
            idempotencyKey: `PAYMENT_APPROVED:${app.application_code}`,
            templateData: { name: memProfile.name, memberId: cleanMemberId, planName: 'Starter Plan (₹1,100)', amount: 1100, utrNumber: app.payment_utr }
          });
          mgEmailService.dispatchSafe({
            eventType: 'PLAN_ACTIVATION',
            recipientRole: 'CUSTOMER',
            recipientEmail: memProfile.email,
            memberId: cleanMemberId,
            idempotencyKey: `PLAN_ACTIVATION:${app.application_code}`,
            templateData: { name: memProfile.name, memberId: cleanMemberId, planName: 'Starter Plan (₹1,100)', coinsCredited: ACTIVATION_MG_COINS }
          });
          mgEmailService.dispatchSafe({
            eventType: 'WALLET_CREDIT',
            recipientRole: 'CUSTOMER',
            recipientEmail: memProfile.email,
            memberId: cleanMemberId,
            idempotencyKey: `WALLET_CREDIT:${app.application_code}`,
            templateData: { name: memProfile.name, memberId: cleanMemberId, amount: ACTIVATION_MG_COINS, walletName: 'Shopping Cash & MG Coin Wallets', description: 'Starter Plan Activation Credit (₹1,000 Shopping Cash + 1,000 MG Coins)' }
          });
        }
        mgEmailService.dispatchSafe({
          eventType: 'ADMIN_MEMBERSHIP_EVENT',
          recipientRole: 'ADMIN',
          memberId: cleanMemberId,
          idempotencyKey: `ADMIN_MEM_ACT:${app.application_code}`,
          templateData: { memberId: cleanMemberId, eventSummary: 'Starter Plan Activated', details: `Application ${app.application_code} approved; Seniority #${senResult.seniorityNumber} assigned.` }
        });
      } catch (_) {}

      return {
        success: true,
        alreadyApproved: false,
        duplicatePrevented: false,
        applicationCode: app.application_code,
        memberId: cleanMemberId,
        seniorityNumber: senResult.seniorityNumber,
        status: 'ACTIVE',
        walletCredits: {
          shoppingCashCredited: ACTIVATION_SHOPPING_CASH,
          shoppingCashBalanceAfter: shoppingAfter,
          mgCoinCredited: ACTIVATION_MG_COINS,
          mgCoinBalanceAfter: mgCoinAfter
        },
        referralDistribution: referralDist?.distributed || []
      };
    } catch (err) {
      try {
        db.run('ROLLBACK');
      } catch (_) {}
      throw err;
    }
  },

  // 4. Admin Reject Application
  rejectApplication(applicationId, adminId = 'Admin', reason = 'Invalid payment proof') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const appRes = db.exec('SELECT * FROM mg_membership_applications WHERE id = ? OR application_code = ?', [applicationId, String(applicationId)]);
    if (!appRes[0] || !appRes[0].values[0]) {
      throw new Error('Application not found.');
    }

    const cols = appRes[0].columns;
    const app = {};
    cols.forEach((c, idx) => app[c] = appRes[0].values[0][idx]);

    const nowIso = new Date().toISOString();

    db.run(`
      UPDATE mg_membership_applications SET
        status = 'REJECTED',
        reviewed_by = ?,
        reviewed_at = ?,
        admin_notes = ?
      WHERE id = ?
    `, [adminId, nowIso, reason, app.id]);

    db.run("UPDATE mg_members SET membership_status = 'REJECTED', updated_at = ? WHERE id = ?", [nowIso, app.user_id]);

    persistDatabase();

    try {
      const memProfile = this.getUserProfile(app.member_id);
      if (memProfile?.email) {
        mgEmailService.dispatchSafe({
          eventType: 'PAYMENT_REJECTED',
          recipientRole: 'CUSTOMER',
          recipientEmail: memProfile.email,
          memberId: app.member_id,
          idempotencyKey: `PAYMENT_REJECTED:${app.application_code}`,
          templateData: { name: memProfile.name, memberId: app.member_id, planName: 'Starter Plan (₹1,100)', utrNumber: app.payment_utr, reason }
        });
      }
    } catch (_) {}

    return { success: true, applicationCode: app.application_code, status: 'REJECTED' };
  },

  // 5. Fetch Applications List
  getAllApplications(statusFilter = null) {
    const db = getDb();
    if (!db) return [];

    let query = `
      SELECT a.*, u.name as member_name, u.phone as member_phone, u.email as member_email
      FROM mg_membership_applications a
      LEFT JOIN mg_members u ON a.user_id = u.id
    `;
    const params = [];
    if (statusFilter && statusFilter !== 'ALL') {
      query += ' WHERE a.status = ?';
      params.push(statusFilter);
    }
    query += ' ORDER BY a.id DESC';

    const res = db.exec(query, params);
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map((row) => {
      const obj = {};
      cols.forEach((c, idx) => obj[c] = row[idx]);
      return obj;
    });
  },

  // 6. Payment Config (Supports Dual Accounts & Primary Selection)
  getPaymentConfig(forUser = false) {
    const db = getDb();
    if (!db) return null;
    const res = db.exec('SELECT * FROM mg_admin_payment_config WHERE id = 1');
    if (!res[0] || !res[0].values[0]) return null;
    const cols = res[0].columns;
    const row = {};
    cols.forEach((c, idx) => row[c] = res[0].values[0][idx]);

    const primaryAcc = row.primary_account === '2' ? '2' : '1';

    if (forUser) {
      // User perspective: return ONLY the active Primary Bank details to prevent confusion
      if (primaryAcc === '2') {
        return {
          primary_account: '2',
          bank_name: row.bank_name_2 || row.bank_name,
          account_holder_name: row.account_holder_name_2 || row.account_holder_name,
          account_number: row.account_number_2 || row.account_number,
          ifsc_code: row.ifsc_code_2 || row.ifsc_code,
          branch: row.branch_2 || row.branch,
          upi_id: row.upi_id_2 || row.upi_id,
          qr_code_url: row.qr_code_url_2 || row.qr_code_url,
          phonepe_upi_id: row.phonepe_upi_id || row.upi_id_2 || row.upi_id || '',
          phonepe_qr_url: row.phonepe_qr_url || row.qr_code_url_2 || row.qr_code_url || '',
          phonepe_merchant_name: row.phonepe_merchant_name || row.account_holder_name_2 || row.account_holder_name || 'MAGIZH SHOPPING',
          updated_at: row.updated_at
        };
      } else {
        return {
          primary_account: '1',
          bank_name: row.bank_name_1 || row.bank_name,
          account_holder_name: row.account_holder_name_1 || row.account_holder_name,
          account_number: row.account_number_1 || row.account_number,
          ifsc_code: row.ifsc_code_1 || row.ifsc_code,
          branch: row.branch_1 || row.branch,
          upi_id: row.upi_id_1 || row.upi_id,
          qr_code_url: row.qr_code_url_1 || row.qr_code_url,
          phonepe_upi_id: row.phonepe_upi_id || row.upi_id_1 || row.upi_id || '',
          phonepe_qr_url: row.phonepe_qr_url || row.qr_code_url_1 || row.qr_code_url || '',
          phonepe_merchant_name: row.phonepe_merchant_name || row.account_holder_name_1 || row.account_holder_name || 'MAGIZH SHOPPING',
          updated_at: row.updated_at
        };
      }
    }

    // Admin perspective: return full dual account configuration
    return {
      ...row,
      primary_account: primaryAcc,
      phonepe_upi_id: row.phonepe_upi_id || '',
      phonepe_qr_url: row.phonepe_qr_url || '',
      phonepe_merchant_name: row.phonepe_merchant_name || ''
    };
  },

  updatePaymentConfig(config, adminId = 'Admin') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const primaryAcc = (config.primary_account === '2' || config.primaryAccount === '2') ? '2' : '1';

    const bName1 = config.bank_name_1 || config.bank_name || '';
    const hName1 = config.account_holder_name_1 || config.account_holder_name || '';
    const accNo1 = config.account_number_1 || config.account_number || '';
    const ifsc1 = config.ifsc_code_1 || config.ifsc_code || '';
    const branch1 = config.branch_1 || config.branch || '';
    const upi1 = config.upi_id_1 || config.upi_id || '';
    const rawQr1 = config.qr_code_url_1 !== undefined ? config.qr_code_url_1 : (config.qr_code_url || '');
    const qr1 = saveBase64ImageToDisk(rawQr1, 'qr', 'QR_ACC1');

    const bName2 = config.bank_name_2 || '';
    const hName2 = config.account_holder_name_2 || '';
    const accNo2 = config.account_number_2 || '';
    const ifsc2 = config.ifsc_code_2 || '';
    const branch2 = config.branch_2 || '';
    const upi2 = config.upi_id_2 || '';
    const rawQr2 = config.qr_code_url_2 || '';
    const qr2 = saveBase64ImageToDisk(rawQr2, 'qr', 'QR_ACC2');

    const existing = this.getPaymentConfig(false) || {};
    const phonepeUpi = config.phonepe_upi_id !== undefined ? String(config.phonepe_upi_id || '').trim() : String(existing.phonepe_upi_id || '');
    const rawPhonePeQr = config.phonepe_qr_url !== undefined ? config.phonepe_qr_url : (existing.phonepe_qr_url || '');
    const phonepeQr = saveBase64ImageToDisk(rawPhonePeQr, 'qr', 'QR_PHONEPE');
    const phonepeMerchant = config.phonepe_merchant_name !== undefined
      ? String(config.phonepe_merchant_name || '').trim()
      : String(existing.phonepe_merchant_name || '');

    // Validate that the selected primary account has all required bank fields
    if (primaryAcc === '1') {
      if (!bName1.trim() || !hName1.trim() || !accNo1.trim() || !ifsc1.trim()) {
        throw new Error('Bank Account 1 is set as Primary. Please provide Bank Name, Account Holder Name, Account Number, and IFSC.');
      }
    } else {
      if (!bName2.trim() || !hName2.trim() || !accNo2.trim() || !ifsc2.trim()) {
        throw new Error('Bank Account 2 is set as Primary. Please provide Bank Name, Account Holder Name, Account Number, and IFSC.');
      }
    }

    // Active primary fields (mirrored in legacy columns for zero-breakage)
    const activeBank = primaryAcc === '2' ? bName2 : bName1;
    const activeHolder = primaryAcc === '2' ? hName2 : hName1;
    const activeAccNo = primaryAcc === '2' ? accNo2 : accNo1;
    const activeIfsc = primaryAcc === '2' ? ifsc2 : ifsc1;
    const activeBranch = primaryAcc === '2' ? branch2 : branch1;
    const activeUpi = primaryAcc === '2' ? upi2 : upi1;
    const activeQr = primaryAcc === '2' ? qr2 : qr1;

    const nowIso = new Date().toISOString();
    db.run(`
      UPDATE mg_admin_payment_config SET
        primary_account = ?,
        bank_name = ?,
        account_holder_name = ?,
        account_number = ?,
        ifsc_code = ?,
        branch = ?,
        upi_id = ?,
        qr_code_url = ?,
        bank_name_1 = ?,
        account_holder_name_1 = ?,
        account_number_1 = ?,
        ifsc_code_1 = ?,
        branch_1 = ?,
        upi_id_1 = ?,
        qr_code_url_1 = ?,
        bank_name_2 = ?,
        account_holder_name_2 = ?,
        account_number_2 = ?,
        ifsc_code_2 = ?,
        branch_2 = ?,
        upi_id_2 = ?,
        qr_code_url_2 = ?,
        phonepe_upi_id = ?,
        phonepe_qr_url = ?,
        phonepe_merchant_name = ?,
        updated_at = ?
      WHERE id = 1
    `, [
      primaryAcc,
      activeBank, activeHolder, activeAccNo, activeIfsc, activeBranch, activeUpi, activeQr,
      bName1, hName1, accNo1, ifsc1, branch1, upi1, qr1,
      bName2, hName2, accNo2, ifsc2, branch2, upi2, qr2,
      phonepeUpi, phonepeQr, phonepeMerchant,
      nowIso
    ]);

    persistDatabase();
    return this.getPaymentConfig(false);
  }
};
