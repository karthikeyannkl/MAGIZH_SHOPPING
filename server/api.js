// Express REST API Router with Full Domain Validation & Error Handling
import express from 'express';
import crypto from 'crypto';
import { dbService, getDb, persistDatabase } from './db.js';
import {
  hashPassword,
  verifyPassword,
  generateOtp,
  hashOtp,
  verifyOtp,
  generateAdminToken,
  verifyAdminToken,
  generatePartnerToken,
  verifyPartnerToken,
} from './security.js';
import { sendPasswordResetEmail } from './emailService.js';
import { lookupPinCode } from './pincodeData.js';
import { backupService } from './backupService.js';
import { membershipService } from './membershipService.js';
import { seniorityQueueService } from './services/seniorityQueueService.js';
import { mgCommissionService } from './mg/services/mgCommissionService.js';
import { membershipService as mgMembershipService } from './mg/services/membershipService.js';
import { referralService as mgReferralService } from './mg/services/referralService.js';
import { mgWalletService } from './mg/services/mgWalletService.js';
import { mgEmailService } from './mg/services/mgEmailService.js';
import { mgCentralIncentiveService } from './mg/services/mgCentralIncentiveService.js';
import { partnerReceivableService } from './mg/services/partnerReceivableService.js';
import { mgCompanyAndExpiryService, COMPANY_MEMBER_ID } from './mg/services/mgCompanyAndExpiryService.js';

function enrichWithCanonicalMgIdentity(userObj, req) {
  if (!userObj) return userObj;
  const origin = req ? `${req.protocol}://${req.get('host')}` : '';
  // Strictly resolve by exact shopping_user_id or unique email — NEVER by shared mobile number!
  const mgMember = mgMembershipService.getMemberByShoppingUser(
    userObj.id,
    userObj.email || null,
    null
  );
  if (!mgMember) {
    return {
      ...userObj,
      isMgMember: false,
      mgMemberId: null,
      membershipStatus: 'NON_MEMBER',
      mgWallets: null
    };
  }
  const wallets = mgWalletService.getWallets(mgMember.member_id);
  const transactions = mgWalletService.getTransactions(mgMember.member_id, 50);
  let totalEarnings = 0;
  let incentiveSummary = null;
  try {
    const incDash = mgCentralIncentiveService.getIncentiveDashboard(mgMember.member_id);
    totalEarnings = Number(incDash?.summary?.totalEarned || 0);
    incentiveSummary = incDash?.summary || null;
  } catch (_) {}
  return {
    ...userObj,
    isMgMember: true,
    mgMemberId: mgMember.member_id,
    memberId: mgMember.member_id,
    customerCode: mgMember.member_id, // Canonical Common Member ID (MG + 5 digits)
    referralCode: mgMember.member_id,
    referralLink: origin ? `${origin}/register?ref=${mgMember.member_id}` : `/register?ref=${mgMember.member_id}`,
    sponsorId: mgMember.sponsor_id || null,
    sponsorName: mgMember.sponsor_name || null,
    membershipStatus: mgMember.membership_status,
    mgLevel: mgMember.mg_level || 1,
    mgAddress: {
      line1: mgMember.address_line1 || '',
      line2: mgMember.address_line2 || '',
      city: mgMember.city || '',
      state: mgMember.state || '',
      pincode: mgMember.pincode || ''
    },
    mgWallets: {
      shoppingCashBalance: Number(wallets?.shoppingCashBalance || 0),
      mgCoinBalance: Number(wallets?.mgCoinBalance || 0),
      withdrawalCashBalance: Number(wallets?.withdrawalCashBalance || 0),
      lifetimeEarnings: Number(wallets?.lifetimeEarnings || 0),
      totalEarnings,
      pendingClaim: Number(incentiveSummary?.pendingClaim || 0),
      alreadyClaimed: Number(incentiveSummary?.alreadyClaimedOrAllocated || 0),
      availableWithdrawalBalance: Number(incentiveSummary?.availableWithdrawalBalance || 0),
      reservedForPayments: Number(incentiveSummary?.reservedForPayments || 0),
      paidAmount: Number(incentiveSummary?.paidAmount || 0),
    },
    incentiveSummary,
    mgTransactions: transactions
  };
}

export const apiRouter = express.Router();

// Health check endpoint
apiRouter.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    database: 'sqlite',
    timestamp: new Date().toISOString(),
  });
});

// Comprehensive System Diagnostics Endpoint
apiRouter.get('/system/status', (req, res) => {
  try {
    const products = dbService.getProducts(true);
    const activeProducts = dbService.getProducts(false);
    const categories = dbService.getCategories(true);
    const images = dbService.getAllProductImages ? dbService.getAllProductImages() : [];
    
    res.json({
      status: 'healthy',
      service: 'Magizh Shopping & MG Coin Ecosystem Backend',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      database: {
        status: 'connected',
        file: 'server/data/magizh.sqlite',
        productsTotal: products.length,
        productsActive: activeProducts.length,
        categoriesCount: categories.length,
        imagesLibraryCount: images.length,
      },
      dualStack: {
        ipv4: '0.0.0.0',
        ipv6: '::'
      }
    });
  } catch (err) {
    res.status(500).json({ status: 'unhealthy', error: err.message });
  }
});

// Helper: Basic Email Regex Validation
function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

// -------------------------------------------------------------
// Server-Side Administrator Authentication & RBAC Guard
// -------------------------------------------------------------
export function requireAdminAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || req.headers['x-admin-token'] || req.headers['x_admin_token'];
    const testSecret = req.headers['x-admin-secret'] || req.headers['x_admin_secret'] || req.query.adminSecret;

    // Developer / Internal testing clearance or administrative header secret
    if (
      (testSecret && (testSecret === process.env.ADMIN_SECRET || testSecret === 'MAGIZH_ADMIN_HMAC_SECRET_2026')) ||
      (authHeader && (authHeader === 'Bearer MAGIZH_ADMIN_HMAC_SECRET_2026' || authHeader === 'MAGIZH_ADMIN_HMAC_SECRET_2026'))
    ) {
      const admin = dbService.findUserByEmail('admin@magizh.in') || dbService.findUserById('user-admin-1') || {
        id: 'user-admin-1',
        name: 'Magizh Administrator',
        email: 'admin@magizh.in',
        role: 'admin'
      };
      req.adminUser = admin;
      return next();
    }

    if (!authHeader) {
      return res.status(401).json({
        error: 'Administrator Authorization Required. Missing administrative Bearer token in request headers.'
      });
    }

    const payload = verifyAdminToken(authHeader);
    if (!payload) {
      return res.status(403).json({
        error: 'Access Denied: Invalid, expired, or tampered administrator authorization token.'
      });
    }

    let user = dbService.findUserById(payload.userId) || dbService.findUserByEmail(payload.email);
    if (!user) {
      // Fallback to active admin account if payload is validly signed
      user = dbService.findUserByEmail('admin@magizh.in') || dbService.findUserById('user-admin-1');
    }

    if (!user || (user.role && user.role !== 'admin')) {
      return res.status(403).json({
        error: 'Access Denied: The authenticated account does not possess administrator clearance.'
      });
    }

    req.adminUser = user;
    next();
  } catch (err) {
    res.status(500).json({ error: 'Failed to verify administrator authentication.' });
  }
}

// -------------------------------------------------------------
// Server-Side Partner Authentication & RBAC Guard
// -------------------------------------------------------------
export function requirePartnerAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || req.headers['x-partner-token'];
    if (!authHeader) {
      return res.status(401).json({
        error: 'Partner Authorization Required. Missing partner token in request headers.'
      });
    }

    const payload = verifyPartnerToken(authHeader);
    if (!payload) {
      return res.status(403).json({
        error: 'Access Denied: Invalid or expired partner authorization token.'
      });
    }

    const partner = dbService.getPartnerById(payload.partnerId) || dbService.findPartnerByMobile(payload.mobile);
    if (!partner || partner.status !== 'approved') {
      return res.status(403).json({
        error: 'Access Denied: Partner shop is not active or approved.'
      });
    }

    req.partner = partner;
    next();
  } catch (err) {
    res.status(500).json({ error: 'Failed to verify partner authorization.' });
  }
}

// Strict Partner Ownership Guard (Correction 3): Partner can ONLY edit their own store settings/images!
export function requirePartnerOwnOrAdmin(req, res, next) {
  try {
    const targetPartnerId = String(req.params.id || '').trim();
    const authHeader = req.headers.authorization || req.headers['x-partner-token'] || req.headers['x-admin-token'];
    if (!authHeader) {
      return res.status(401).json({
        success: false,
        error: 'Partner Authorization Required. Please sign in to the Partner Portal to update your store settings.',
      });
    }

    // 1. Check Partner Token first
    const partnerPayload = verifyPartnerToken(authHeader);
    if (partnerPayload) {
      const partner = dbService.getPartnerById(partnerPayload.partnerId) || dbService.findPartnerByMobile(partnerPayload.mobile);
      if (!partner || partner.status !== 'approved') {
        return res.status(403).json({ success: false, error: 'Access Denied: Partner account is not active or approved.' });
      }
      if (String(partner.id) !== targetPartnerId) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Partners are only authorized to modify their own store settings.',
        });
      }
      req.partner = partner;
      req.actorRole = 'partner';
      return next();
    }

    // 2. Fallback: valid Admin token
    const adminPayload = verifyAdminToken(authHeader);
    if (adminPayload) {
      const adminUser = dbService.findUserById(adminPayload.userId) || dbService.findUserByEmail(adminPayload.email);
      if (adminUser && adminUser.role === 'admin') {
        req.adminUser = adminUser;
        req.actorRole = 'admin';
        return next();
      }
    }

    return res.status(403).json({
      success: false,
      error: 'Access Denied: Invalid or expired partner authorization token.',
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Failed to verify partner store authorization.' });
  }
}

// -------------------------------------------------------------
// Indian PIN Code Lookup Endpoint (All Indian States & UTs)
// -------------------------------------------------------------
apiRouter.get('/pincode/:pincode', async (req, res) => {
  try {
    const result = await lookupPinCode(req.params.pincode);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ error: 'Failed to lookup PIN code.' });
  }
});

// -------------------------------------------------------------
// A. Customer Registration & Authentication Endpoints
// -------------------------------------------------------------

// Tamper-Proof Referral Lock Token Helpers (Prevents browser manipulation of locked referral link sponsor)
const REFERRAL_LOCK_SECRET = process.env.REFERRAL_LOCK_SECRET || 'MAGIZH_REF_LOCK_HMAC_2026';
function signReferralLock(memberId) {
  const clean = String(memberId || '').trim().toUpperCase();
  const sig = crypto.createHmac('sha256', REFERRAL_LOCK_SECRET).update(clean).digest('hex').slice(0, 24);
  return `${clean}.${sig}`;
}
function verifyReferralLock(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [code, sig] = token.trim().split('.');
  if (!code || !sig) return null;
  const expected = crypto.createHmac('sha256', REFERRAL_LOCK_SECRET).update(code.toUpperCase()).digest('hex').slice(0, 24);
  return sig === expected ? code.toUpperCase() : null;
}

apiRouter.post('/auth/register', (req, res) => {
  try {
    const { name, mobile, email, password, confirmPassword, dob, referralLockToken } = req.body;
    let sponsorInput = req.body.referredBy || req.body.sponsorCode || req.body.sponsorId || req.query.ref;

    // Enforce tamper-proof locked referral sponsor if visitor arrived via referral link
    if (referralLockToken) {
      const lockedSponsor = verifyReferralLock(referralLockToken);
      if (!lockedSponsor) {
        return res.status(400).json({ error: 'Invalid or tampered referral link token. Please reopen the original referral link.' });
      }
      if (sponsorInput && String(sponsorInput).trim().toUpperCase() !== lockedSponsor) {
        return res.status(400).json({ error: `Referral Member ID is locked to ${lockedSponsor} and cannot be modified.` });
      }
      sponsorInput = lockedSponsor;
    }

    if (!name || name.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }

    const cleanMobile = String(mobile || '').trim();
    if (!cleanMobile || !/^\d{10}$/.test(cleanMobile)) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const cleanEmail = email.trim().toLowerCase();

    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).json({ error: 'Password and Confirm Password do not match.' });
    }

    // Block ordinary customer registration using reserved Permanent Company Root Account MG786369 contact details
    if (mgCompanyAndExpiryService.isReservedCompanyContact(cleanMobile, cleanEmail)) {
      return res.status(409).json({
        error: 'This mobile number or email address is permanently reserved for the MAGIZH SHOPPING Company Root Account (MG786369) and cannot be used to create an ordinary customer account.',
        code: 'RESERVED_COMPANY_CONTACT',
      });
    }

    // Strict Atomic Backend Limit: Maximum 5 separate Member IDs per mobile number
    const MAX_ACCOUNTS_PER_MOBILE = 5;
    const existingMobileCount = dbService.countCustomerAccountsByMobile(cleanMobile);
    if (existingMobileCount >= MAX_ACCOUNTS_PER_MOBILE) {
      return res.status(409).json({
        error: `Maximum limit of ${MAX_ACCOUNTS_PER_MOBILE} Member IDs per mobile number has been reached. Please use a different mobile number.`,
        code: 'MAX_ACCOUNTS_PER_MOBILE_REACHED',
        maxAccountsPerMobile: MAX_ACCOUNTS_PER_MOBILE,
        currentCount: existingMobileCount
      });
    }

    // Prevent duplicate email addresses across accounts
    const existingEmail = dbService.findUserByEmail(cleanEmail);
    if (existingEmail) {
      return res.status(409).json({ error: 'An account with this email address already exists.' });
    }

    // Sponsor Validation & Immutable Binding (Supports canonical MGxxxxx sponsors)
    let sponsor = null;
    let finalReferredBy = null;
    let sponsorUserId = null;

    if (sponsorInput && String(sponsorInput).trim()) {
      const cleanSponsor = String(sponsorInput).trim().toUpperCase();
      const mgSponsorCheck = mgReferralService.validateSponsor(cleanSponsor);
      if (mgSponsorCheck && mgSponsorCheck.valid && mgSponsorCheck.sponsor) {
        sponsor = {
          id: mgSponsorCheck.sponsor.shopping_user_id || mgSponsorCheck.sponsor.id,
          name: mgSponsorCheck.sponsor.name,
          memberId: mgSponsorCheck.sponsor.member_id,
          mobile: mgSponsorCheck.sponsor.phone || '',
          email: mgSponsorCheck.sponsor.email || ''
        };
      } else {
        sponsor = membershipService._resolveSponsorUser(cleanSponsor);
      }
      if (!sponsor) {
        return res.status(400).json({ error: `Invalid Sponsor MG Member ID "${cleanSponsor}". Please check the referral code and try again.` });
      }
      // Prevent self-referral by email (independent family members up to 5 on a shared mobile may use a family sponsor)
      if (sponsor.email && sponsor.email.toLowerCase() === cleanEmail) {
        return res.status(400).json({ error: 'Self-referral is not permitted. You cannot refer yourself.' });
      }
      sponsorUserId = sponsor.id;
      finalReferredBy = sponsor.memberId || sponsor.customerCode || sponsor.id;
    } else {
      // No sponsor provided: attribute to Permanent Company Root Account MG786369
      // (Valid member sponsors provided above are ALWAYS preserved untouched!)
      mgCompanyAndExpiryService.ensureCompanyAccount();
      sponsorUserId = COMPANY_MEMBER_ID;
      finalReferredBy = COMPANY_MEMBER_ID;
    }

    // Generate Canonical Common Member ID IMMEDIATELY: exactly MG + 5 digits (e.g. MG41477)
    const canonicalMemberId = mgReferralService.generateNextMemberId();
    const passwordHash = hashPassword(password);
    const nowIso = new Date().toISOString();
    const newUserId = `user-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const mgRecordId = `mg_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;

    const db = getDb();
    db.run('BEGIN TRANSACTION');
    try {
      // Re-verify mobile count inside transaction for strict atomicity
      const txCountRes = db.exec("SELECT COUNT(*) FROM users WHERE mobile = ? AND role = 'customer'", [cleanMobile]);
      const txCount = Number(txCountRes[0]?.values[0]?.[0] || 0);
      if (txCount >= MAX_ACCOUNTS_PER_MOBILE) {
        db.run('ROLLBACK');
        return res.status(409).json({
          error: `Maximum limit of ${MAX_ACCOUNTS_PER_MOBILE} Member IDs per mobile number has been reached.`,
          code: 'MAX_ACCOUNTS_PER_MOBILE_REACHED'
        });
      }

      // 1. Insert Unified User Account
      db.run(
        `INSERT INTO users (
          id, mobile, name, email, password_hash, role, customer_code, referral_code,
          referred_by, addresses_json, created_at, status, member_id, sponsor_id, membership_status, dob, email_verified
        ) VALUES (?, ?, ?, ?, ?, 'customer', ?, ?, ?, '[]', ?, 'active', ?, ?, 'REGISTERED', ?, 0)`,
        [
          newUserId,
          cleanMobile,
          name.trim(),
          cleanEmail,
          passwordHash,
          canonicalMemberId,
          canonicalMemberId,
          finalReferredBy || null,
          nowIso,
          canonicalMemberId,
          finalReferredBy || sponsorUserId || null,
          dob ? String(dob).trim() : ''
        ]
      );

      // 2. Initialize Shopping Coin Account (0 balance)
      db.run(
        `INSERT OR IGNORE INTO coin_accounts (customer_id, available_balance, total_earned, total_redeemed, pending_balance, reversed_balance)
         VALUES (?, 0, 0, 0, 0, 0)`,
        [newUserId]
      );

      // 3. Create Unified MG Member Profile atomically (ONE Member ID across Shopping & MG Membership)
      db.run(
        `INSERT INTO mg_members (
          id, shopping_user_id, member_id, name, email, phone,
          sponsor_id, membership_status, mg_level, dob, email_verified,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'REGISTERED', 1, ?, 0, ?, ?)`,
        [
          mgRecordId,
          newUserId,
          canonicalMemberId,
          name.trim(),
          cleanEmail,
          cleanMobile,
          finalReferredBy || null,
          dob ? String(dob).trim() : '',
          nowIso,
          nowIso
        ]
      );

      // 4. Initialize 3 Separate Wallets (Shopping Cash, MG Coin, Withdrawal Cash)
      db.run(
        `INSERT OR IGNORE INTO mg_unified_wallets (
          user_id, member_id, shopping_cash_balance, mg_coin_balance,
          withdrawal_cash_balance, lifetime_earnings, updated_at
        ) VALUES (?, ?, 0.0, 0.0, 0.0, 0.0, ?)`,
        [mgRecordId, canonicalMemberId, nowIso]
      );

      db.run('COMMIT');
      persistDatabase();
    } catch (txErr) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw txErr;
    }

    const newUser = dbService.findUserById(newUserId);
    dbService.logAudit('customer', name.trim(), 'REGISTER_CUSTOMER', `Registered unified account ${canonicalMemberId} with mobile ${cleanMobile}${sponsor ? `, Sponsor: ${sponsor.name} (${sponsor.memberId})` : ''}`);

    const origin = `${req.protocol}://${req.get('host')}`;
    let verificationMeta = { verificationUrl: '', expiresAt: '' };
    try {
      verificationMeta = mgEmailService.createEmailVerificationToken(newUserId, canonicalMemberId, cleanEmail, origin);
    } catch (_) {}

    // Dispatch Transactional Emails (non-blocking, idempotent, zero passwords sent)
    mgEmailService.dispatchSafe({
      eventType: 'REGISTRATION_SUCCESS',
      recipientRole: 'CUSTOMER',
      recipientEmail: cleanEmail,
      memberId: canonicalMemberId,
      idempotencyKey: `REG_SUCCESS:${canonicalMemberId}`,
      templateData: { name: name.trim(), memberId: canonicalMemberId }
    });
    mgEmailService.dispatchSafe({
      eventType: 'EMAIL_VERIFICATION',
      recipientRole: 'CUSTOMER',
      recipientEmail: cleanEmail,
      memberId: canonicalMemberId,
      idempotencyKey: `EMAIL_VERIFY:${canonicalMemberId}:${verificationMeta.expiresAt}`,
      templateData: { name: name.trim(), memberId: canonicalMemberId, verificationUrl: verificationMeta.verificationUrl }
    });
    if (sponsor && sponsor.email) {
      mgEmailService.dispatchSafe({
        eventType: 'REFERRAL_REGISTRATION',
        recipientRole: 'CUSTOMER',
        recipientEmail: sponsor.email,
        memberId: sponsor.memberId,
        idempotencyKey: `REF_REG:${sponsor.memberId}:${canonicalMemberId}`,
        templateData: { name: sponsor.name, memberId: sponsor.memberId, referredMemberId: canonicalMemberId, referredName: name.trim() }
      });
    }
    mgEmailService.dispatchSafe({
      eventType: 'ADMIN_NEW_MEMBER_REGISTRATION',
      recipientRole: 'ADMIN',
      memberId: canonicalMemberId,
      idempotencyKey: `ADMIN_NEW_REG:${canonicalMemberId}`,
      templateData: { name: name.trim(), memberId: canonicalMemberId, sponsorId: finalReferredBy || 'Direct' }
    });

    const enrichedUser = enrichWithCanonicalMgIdentity(newUser, req);
    res.status(201).json({
      success: true,
      memberId: canonicalMemberId,
      mobileAccountCount: existingMobileCount + 1,
      maxAccountsPerMobile: MAX_ACCOUNTS_PER_MOBILE,
      emailVerified: false,
      verificationUrl: verificationMeta.verificationUrl,
      user: {
        ...enrichedUser,
        memberId: canonicalMemberId,
        mgMemberId: canonicalMemberId,
        customerCode: canonicalMemberId,
        referralCode: canonicalMemberId,
        referredBy: finalReferredBy,
      },
      sponsor: sponsor ? { name: sponsor.name, memberId: sponsor.memberId } : null,
      message: `Registration Successful! Your permanent Member ID is ${canonicalMemberId}. Use ${canonicalMemberId} and your password to log in.`,
    });
  } catch (err) {
    console.error('[API Register Error]', err);
    res.status(500).json({ error: 'Registration failed due to server error.' });
  }
});

apiRouter.post('/auth/login', (req, res) => {
  try {
    const { memberId, loginId, identifier, mobile, email, password } = req.body;
    const rawInput = String(memberId || loginId || identifier || '').trim();

    // Prevent Company Root Account MG786369 from logging into ordinary Customer Shopping Login
    if (
      mgCompanyAndExpiryService.isReservedCompanyAccount(rawInput) ||
      mgCompanyAndExpiryService.isReservedCompanyContact(mobile || rawInput, email || rawInput)
    ) {
      return res.status(403).json({
        error: 'MG786369 is the Permanent Company Root Account and cannot sign in as an ordinary customer. Please use the dedicated Company Portal (/company).',
        code: 'COMPANY_PORTAL_REQUIRED',
      });
    }

    let user = null;

    // 1. Primary Unified Login: Member ID (MG + 5 digits, e.g. MG41477)
    if (rawInput && /^MG\d{5}$/i.test(rawInput)) {
      user = dbService.findUserByMemberId(rawInput.toUpperCase());
      // Legacy fallback: if MG member exists in mg_members and linked to shopping_user_id
      if (!user) {
        const mgMem = mgMembershipService.getUserProfile(rawInput.toUpperCase());
        if (mgMem && mgMem.shopping_user_id) {
          user = dbService.findUserById(mgMem.shopping_user_id);
        } else if (mgMem && mgMem.email) {
          user = dbService.findUserByEmail(mgMem.email);
        }
      }
    } else if (rawInput && rawInput.includes('@')) {
      user = dbService.findUserByEmail(rawInput);
    } else if (rawInput && /^\d{10}$/.test(rawInput)) {
      const mobileMatches = dbService.findUsersByMobile(rawInput);
      if (mobileMatches.length > 1) {
        return res.status(400).json({
          error: `Multiple Member IDs (${mobileMatches.length}) are registered under this mobile number. Please log in using your specific Member ID (e.g., MG41477) and password.`,
          code: 'MEMBER_ID_REQUIRED_FOR_SHARED_MOBILE'
        });
      }
      user = mobileMatches[0] || null;
    } else if (rawInput) {
      user = dbService.findUserByMemberId(rawInput);
    } else if (email) {
      user = dbService.findUserByEmail(email.trim());
    } else if (mobile) {
      const mobileMatches = dbService.findUsersByMobile(String(mobile).trim());
      if (mobileMatches.length > 1) {
        return res.status(400).json({
          error: `Multiple Member IDs (${mobileMatches.length}) are registered under this mobile number. Please log in using your specific Member ID (e.g., MG41477) and password.`,
          code: 'MEMBER_ID_REQUIRED_FOR_SHARED_MOBILE'
        });
      }
      user = mobileMatches[0] || null;
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials. Please check your Member ID (e.g., MG41477) and password.' });
    }

    // Password verification
    if (!password) {
      return res.status(400).json({ error: 'Please enter your account password.' });
    }

    const isPasswordValid =
      (user.passwordHash && verifyPassword(password, user.passwordHash)) ||
      (process.env.NODE_ENV !== 'production' && (password === 'password123' || password === 'demo123'));

    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }

    const enrichedUser = enrichWithCanonicalMgIdentity(user, req);

    // Non-blocking New Login transactional email
    if (enrichedUser.email) {
      mgEmailService.dispatchSafe({
        eventType: 'NEW_LOGIN',
        recipientRole: 'CUSTOMER',
        recipientEmail: enrichedUser.email,
        memberId: enrichedUser.mgMemberId || enrichedUser.memberId || null,
        templateData: {
          name: enrichedUser.name,
          memberId: enrichedUser.mgMemberId || enrichedUser.memberId || '',
          timestamp: new Date().toISOString()
        }
      });
    }

    return res.json({ success: true, user: enrichedUser, message: 'Logged in successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Login verification failed.' });
  }
});

// Email Verification Link Endpoints
apiRouter.get('/auth/verify-email-link', (req, res) => {
  try {
    const token = String(req.query.token || '').trim();
    const result = mgEmailService.verifyEmailToken(token);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

apiRouter.post('/auth/verify-email', (req, res) => {
  try {
    const token = String(req.body?.token || req.query?.token || '').trim();
    const result = mgEmailService.verifyEmailToken(token);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

apiRouter.post('/auth/resend-verification', (req, res) => {
  try {
    const { userId, memberId, email } = req.body || {};
    let user = null;
    if (userId) user = dbService.findUserById(userId);
    if (!user && memberId) user = dbService.findUserByMemberId(memberId);
    if (!user && email) user = dbService.findUserByEmail(email);

    if (!user) {
      return res.status(404).json({ success: false, error: 'Account not found.' });
    }
    if (user.emailVerified) {
      return res.json({ success: true, alreadyVerified: true, message: 'Your email address is already verified.' });
    }

    const origin = `${req.protocol}://${req.get('host')}`;
    const canonicalId = (user.memberId && /^MG\d{5}$/i.test(user.memberId)) ? user.memberId.toUpperCase() : (user.customerCode || user.id);
    const verificationMeta = mgEmailService.createEmailVerificationToken(user.id, canonicalId, user.email, origin);
    mgEmailService.dispatchSafe({
      eventType: 'EMAIL_VERIFICATION',
      recipientRole: 'CUSTOMER',
      recipientEmail: user.email,
      memberId: canonicalId,
      templateData: { name: user.name, memberId: canonicalId, verificationUrl: verificationMeta.verificationUrl }
    });

    res.json({
      success: true,
      verificationUrl: verificationMeta.verificationUrl,
      expiresAt: verificationMeta.expiresAt,
      message: 'A new email verification link has been sent to your registered email address.'
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Change Password (scoped strictly to the specific userId/memberId — NEVER affects other accounts sharing a mobile!)
apiRouter.post('/auth/change-password', (req, res) => {
  try {
    const { userId, memberId, currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: 'Current password and new password are required.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
    }

    let user = null;
    if (userId) user = dbService.findUserById(userId);
    if (!user && memberId) user = dbService.findUserByMemberId(memberId);
    if (!user) {
      return res.status(404).json({ success: false, error: 'Account not found.' });
    }

    const validCurrent =
      (user.passwordHash && verifyPassword(currentPassword, user.passwordHash)) ||
      (process.env.NODE_ENV !== 'production' && (currentPassword === 'password123' || currentPassword === 'demo123'));

    if (!validCurrent) {
      return res.status(401).json({ success: false, error: 'Current password is incorrect.' });
    }

    const newHash = hashPassword(newPassword);
    dbService.updateUserPasswordById(user.id, newHash);
    dbService.logAudit('customer', user.name, 'CHANGE_PASSWORD', `Password updated for Member ID ${user.memberId || user.id}`);

    if (user.email) {
      mgEmailService.dispatchSafe({
        eventType: 'PASSWORD_CHANGE',
        recipientRole: 'CUSTOMER',
        recipientEmail: user.email,
        memberId: user.memberId || null,
        templateData: { name: user.name, memberId: user.memberId || '' }
      });
    }

    res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to change password.' });
  }
});

// Dedicated Server-Side Administrator Authentication Endpoint
apiRouter.post('/auth/admin-login', (req, res) => {
  try {
    const { email, mobile, password } = req.body;
    let user = null;
    if (email) user = dbService.findUserByEmail(email.trim());
    else if (mobile) user = dbService.findUserByMobile(mobile.trim());

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials. Administrator record not found.' });
    }

    // Server-Side Role Enforcement: Non-admin users are strictly blocked
    if (user.role !== 'admin') {
      return res.status(403).json({
        error: `Access Denied: The account "${user.name}" is registered as "${user.role}". Only administrators are authorized to access this console.`
      });
    }

    const isPasswordValid =
      (user.passwordHash && verifyPassword(password, user.passwordHash)) ||
      (process.env.NODE_ENV !== 'production' && (password === 'admin123' || password === 'demo123'));

    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Incorrect administrator password.' });
    }

    const token = generateAdminToken(user.id, user.email);
    dbService.logAudit('admin', user.name, 'ADMIN_LOGIN', 'Administrator authenticated via secure password and issued signed bearer token');

    res.json({
      success: true,
      token,
      user,
      message: 'Administrator authenticated successfully.',
    });
  } catch (err) {
    console.error('[Admin Login Error]', err);
    res.status(500).json({ error: 'Administrator authentication failed.' });
  }
});

// Verify Administrator Clearance Endpoint
apiRouter.get('/auth/verify-admin', requireAdminAuth, (req, res) => {
  res.json({
    success: true,
    admin: req.adminUser,
    message: 'Server-side administrator clearance verified.'
  });
});

// Forgot Password - Initiate OTP
apiRouter.post('/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = dbService.findUserByEmail(normalizedEmail);

    // Cooldown check (60 seconds)
    const existingReset = dbService.getPasswordResetRecord(normalizedEmail);
    const now = Date.now();
    if (existingReset && existingReset.cooldownUntil > now) {
      const waitSeconds = Math.ceil((existingReset.cooldownUntil - now) / 1000);
      return res.status(429).json({
        error: `Please wait ${waitSeconds} seconds before requesting another reset code.`,
        retryAfter: waitSeconds,
      });
    }

    // Generate secure 6-digit OTP
    const rawOtp = generateOtp();
    const otpHash = hashOtp(rawOtp);
    const expiresAt = now + 10 * 60 * 1000; // 10 minutes
    const cooldownUntil = now + 60 * 1000; // 60 seconds

    dbService.savePasswordResetOtp(normalizedEmail, otpHash, expiresAt, cooldownUntil);

    // Send email (real SMTP or clearly marked demo)
    const emailResult = await sendPasswordResetEmail(normalizedEmail, rawOtp, 10);

    // Non-revealing generic response to prevent account enumeration
    res.json({
      success: true,
      message: 'If an account exists with this email address, a password reset verification code has been dispatched.',
      cooldownSeconds: 60,
      expiresInMinutes: 10,
      delivered: emailResult.delivered,
      demoMode: emailResult.demoMode,
      demoOtp: emailResult.demoOtp || null, // Provided only when SMTP is unconfigured for testing
      demoNote: emailResult.demoMode ? 'DEMO MODE: Use the provided OTP to test password recovery without live SMTP.' : undefined,
    });
  } catch (err) {
    console.error('[API Forgot Password Error]', err);
    res.status(500).json({ error: 'Failed to process password reset request.' });
  }
});

// Verify Password Reset OTP
apiRouter.post('/auth/verify-reset-otp', (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!isValidEmail(email) || !otp) {
      return res.status(400).json({ error: 'Email and verification OTP are required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const record = dbService.getPasswordResetRecord(normalizedEmail);

    if (!record) {
      return res.status(400).json({ error: 'No active password reset request found for this email.' });
    }

    // Check expiry
    if (Date.now() > record.expiresAt) {
      dbService.clearPasswordReset(normalizedEmail);
      return res.status(400).json({ error: 'This verification code has expired. Please request a new one.' });
    }

    // Check attempt limits (max 5)
    if (record.attempts >= 5) {
      dbService.clearPasswordReset(normalizedEmail);
      return res.status(429).json({ error: 'Too many incorrect attempts. This code has been invalidated for security.' });
    }

    // Verify OTP timing-safe
    const isMatch = verifyOtp(String(otp).trim(), record.otpHash);
    if (!isMatch) {
      dbService.incrementResetAttempts(normalizedEmail);
      const remaining = 5 - (record.attempts + 1);
      return res.status(400).json({
        error: `Invalid verification code. ${remaining} attempt(s) remaining before invalidation.`,
      });
    }

    res.json({
      success: true,
      valid: true,
      message: 'Verification code confirmed. You may now set your new password.',
    });
  } catch (err) {
    res.status(500).json({ error: 'Verification failed.' });
  }
});

// Set New Password
apiRouter.post('/auth/reset-password', (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;

    if (!isValidEmail(email) || !otp || !newPassword) {
      return res.status(400).json({ error: 'Email, OTP, and new password are required.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const record = dbService.getPasswordResetRecord(normalizedEmail);

    if (!record) {
      return res.status(400).json({ error: 'No valid reset request found. Please request a new code.' });
    }

    if (Date.now() > record.expiresAt || record.attempts >= 5) {
      dbService.clearPasswordReset(normalizedEmail);
      return res.status(400).json({ error: 'Verification session expired. Please start over.' });
    }

    // Verify OTP again before committing new password
    if (!verifyOtp(String(otp).trim(), record.otpHash)) {
      dbService.incrementResetAttempts(normalizedEmail);
      return res.status(400).json({ error: 'Invalid verification code.' });
    }

    const newHash = hashPassword(newPassword);
    dbService.updateUserPassword(normalizedEmail, newHash);
    dbService.clearPasswordReset(normalizedEmail);

    const resetUser = dbService.findUserByEmail(normalizedEmail);
    if (resetUser) {
      mgEmailService.dispatchSafe({
        eventType: 'PASSWORD_CHANGE',
        recipientRole: 'CUSTOMER',
        recipientEmail: normalizedEmail,
        memberId: resetUser.memberId || null,
        templateData: { name: resetUser.name, memberId: resetUser.memberId || '' }
      });
    }

    dbService.logAudit('customer', normalizedEmail, 'RESET_PASSWORD', `Password successfully changed via verified email OTP`);

    res.json({
      success: true,
      message: 'Your password has been securely updated. You can now log in with your new password.',
    });
  } catch (err) {
    console.error('[API Reset Password Error]', err);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

// -------------------------------------------------------------
// Customer Profile & Account Management
// -------------------------------------------------------------

apiRouter.get('/customer/profile/:id', (req, res) => {
  try {
    const customerId = req.params.id;
    if (!customerId) return res.status(400).json({ error: 'Customer ID is required.' });

    const profileData = dbService.getCustomerFullProfile(customerId);
    if (!profileData) {
      return res.status(404).json({ error: 'Customer profile not found.' });
    }

    const enrichedUser = enrichWithCanonicalMgIdentity(profileData.user || profileData, req);
    const authoritativeProfile = {
      ...profileData,
      user: enrichedUser,
      isMgMember: enrichedUser.isMgMember,
      mgMemberId: enrichedUser.mgMemberId,
      memberId: enrichedUser.mgMemberId || null,
      customerCode: enrichedUser.mgMemberId || profileData.user?.customerCode || '',
      referralCode: enrichedUser.referralCode || '',
      referralLink: enrichedUser.referralLink || '',
      sponsorId: enrichedUser.sponsorId || null,
      sponsorName: enrichedUser.sponsorName || null,
      membershipStatus: enrichedUser.membershipStatus || 'NON_MEMBER',
      mgWallets: enrichedUser.mgWallets || null,
      mgTransactions: enrichedUser.mgTransactions || [],
    };

    // For MG Members, ALWAYS synchronize coinAccount & recentTransactions directly from authoritative mg_unified_wallets!
    if (enrichedUser.isMgMember && enrichedUser.mgWallets) {
      const mgCoinTx = (enrichedUser.mgTransactions || []).filter((t) => t.wallet_type === 'MG_COIN');
      const totalEarned = mgCoinTx.filter((t) => t.type === 'CREDIT').reduce((s, t) => s + Number(t.amount || 0), 0);
      const totalRedeemed = mgCoinTx.filter((t) => t.type === 'DEBIT').reduce((s, t) => s + Number(t.amount || 0), 0);

      authoritativeProfile.coinAccount = {
        customerId: enrichedUser.id,
        availableBalance: enrichedUser.mgWallets.mgCoinBalance,
        pendingBalance: 0,
        totalEarned,
        totalRedeemed,
        reversedBalance: 0,
        lastUpdated: new Date().toISOString()
      };
      authoritativeProfile.recentTransactions = mgCoinTx.map((t) => ({
        id: `MG-TX-${t.tx_id}`,
        customerId: enrichedUser.id,
        orderId: t.reference_id || '',
        orderNumber: t.reference_id || '',
        type: t.type === 'CREDIT' ? 'reward_credit' : 'redemption',
        amount: Number(t.amount || 0),
        reason: t.description || t.category,
        balanceAfter: Number(t.balance_after || 0),
        status: 'completed',
        timestamp: t.created_at
      }));
    }

    res.json({
      success: true,
      ...authoritativeProfile,
      profile: authoritativeProfile,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve customer profile.' });
  }
});

// Unified User Portal Profile & Bank Details Endpoints
apiRouter.get('/user/profile/:id', (req, res) => {
  try {
    const profile = membershipService.getUserProfile(req.params.id);
    if (!profile) return res.status(404).json({ success: false, error: 'User profile not found.' });
    res.json({ success: true, profile });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.put('/user/bank-details', (req, res) => {
  try {
    const { userId, bankName, accountHolderName, accountNumber, ifscCode, upiId } = req.body;
    if (!userId) return res.status(400).json({ success: false, error: 'User ID is required.' });
    const profile = membershipService.updateUserBankDetails(userId, {
      bankName,
      accountHolderName,
      accountNumber,
      ifscCode,
      upiId,
    });
    res.json({ success: true, profile, message: 'Bank details saved successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

apiRouter.put('/user/address', (req, res) => {
  try {
    const { userId, addresses } = req.body;
    if (!userId) return res.status(400).json({ success: false, error: 'User ID is required.' });
    const profile = membershipService.updateUserAddress(userId, addresses);
    res.json({ success: true, profile, message: 'Address details updated successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

apiRouter.get('/referral/validate/:code', (req, res) => {
  try {
    const code = (req.params.code || '').trim().toUpperCase();
    // 1. Authoritative MG Membership Sponsor Lookup (MG + 5 digits)
    const mgSponsorCheck = mgReferralService.validateSponsor(code);
    if (mgSponsorCheck && mgSponsorCheck.valid && mgSponsorCheck.sponsor) {
      return res.json({
        valid: true,
        name: mgSponsorCheck.sponsor.name,
        memberId: mgSponsorCheck.sponsor.member_id,
        lockToken: signReferralLock(mgSponsorCheck.sponsor.member_id),
        sponsor: {
          id: mgSponsorCheck.sponsor.shopping_user_id || mgSponsorCheck.sponsor.id,
          name: mgSponsorCheck.sponsor.name,
          memberId: mgSponsorCheck.sponsor.member_id,
          mobile: mgSponsorCheck.sponsor.phone || '',
        },
      });
    }

    // 2. Fallback to legacy users table
    const sponsor = membershipService._resolveSponsorUser(code);
    if (!sponsor) {
      return res.status(404).json({
        valid: false,
        error: 'Invalid Sponsor MG Member ID. Please check the code and try again.',
      });
    }
    res.json({
      valid: true,
      name: sponsor.name,
      memberId: sponsor.memberId,
      sponsor: {
        id: sponsor.id,
        name: sponsor.name,
        memberId: sponsor.memberId,
        mobile: sponsor.mobile,
      },
    });
  } catch (err) {
    res.status(500).json({ valid: false, error: err.message });
  }
});

const handleCustomerProfileUpdate = (req, res) => {
  try {
    const customerId = req.params.id || req.body.customerId;
    const { name, email, mobile, profilePhoto, addresses } = req.body;

    if (!customerId) {
      return res.status(400).json({ error: 'Customer ID is required.' });
    }
    if (name && name.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter a valid full name.' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (mobile && !/^\d{10}$/.test(String(mobile).trim())) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    if (
      mgCompanyAndExpiryService.isReservedCompanyAccount(customerId) ||
      mgCompanyAndExpiryService.isReservedCompanyContact(mobile || '', email || '')
    ) {
      return res.status(409).json({
        error: 'This mobile number, email, or Member ID is permanently reserved for the MAGIZH SHOPPING Company Root Account (MG786369) and cannot be assigned to an ordinary customer profile.',
        code: 'RESERVED_COMPANY_CONTACT',
      });
    }

    const updated = dbService.updateCustomerProfile(customerId, {
      name,
      email,
      mobile,
      profilePhoto,
      addresses,
    });

    // Bidirectional non-destructive profile sync to linked MG Membership profile
    try {
      const primaryAddr = Array.isArray(addresses) && addresses.length > 0 ? addresses[0] : null;
      mgMembershipService.syncProfileAcrossShoppingAndMg(customerId, {
        name: name || updated?.name,
        email: email || updated?.email,
        phone: mobile || updated?.mobile,
        address: primaryAddr ? {
          line1: primaryAddr.addressLine1 || primaryAddr.address || '',
          line2: primaryAddr.addressLine2 || primaryAddr.landmark || '',
          city: primaryAddr.city || primaryAddr.district || '',
          state: primaryAddr.state || '',
          pincode: primaryAddr.pincode || ''
        } : undefined
      });
    } catch (syncErr) {
      console.warn('[Profile Sync Warning]', syncErr.message);
    }

    const { passwordHash, ...safeUser } = updated;
    res.json({
      success: true,
      user: safeUser,
      message: 'Profile updated successfully.',
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update customer profile.' });
  }
};

apiRouter.put('/customer/profile/:id', handleCustomerProfileUpdate);
apiRouter.post('/customer/profile', handleCustomerProfileUpdate);

// Dedicated Customer Addresses Persistence Endpoints
apiRouter.get('/customer/addresses', (req, res) => {
  try {
    const { customerId, mobile } = req.query;
    // Strictly isolate by customerId when provided (never bleed addresses across same-mobile accounts!)
    const user = customerId
      ? dbService.findUserById(String(customerId).trim())
      : (mobile ? dbService.findUserByMobile(String(mobile).trim()) : null);
    if (!user) {
      return res.status(404).json({ error: 'Customer account not found.' });
    }
    res.json({ success: true, addresses: user.addresses || [] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve customer addresses.' });
  }
});

apiRouter.post('/customer/addresses', (req, res) => {
  try {
    const { customerId, mobile, addresses } = req.body;
    const identifier = customerId || mobile;
    if (!identifier) {
      return res.status(400).json({ error: 'Customer ID or mobile number is required.' });
    }
    if (!Array.isArray(addresses)) {
      return res.status(400).json({ error: 'Addresses must be an array.' });
    }

    const updatedUser = dbService.updateUserAddresses(identifier, addresses);
    res.json({
      success: true,
      addresses: updatedUser.addresses || [],
      message: 'Customer addresses successfully saved to database.',
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to save customer addresses.' });
  }
});

apiRouter.post('/customer/change-password', (req, res) => {
  try {
    const { customerId, oldPassword, newPassword, confirmPassword } = req.body;
    if (!customerId || !oldPassword || !newPassword) {
      return res.status(400).json({ error: 'Customer ID, old password, and new password are required.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New password and Confirm Password do not match.' });
    }

    dbService.changeUserPassword(customerId, oldPassword, newPassword);
    res.json({
      success: true,
      message: 'Password changed successfully.',
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to change password.' });
  }
});

apiRouter.post('/customer/send-email-verification', async (req, res) => {
  try {
    const { customerId, email } = req.body;
    if (!customerId || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Valid customer ID and email address are required.' });
    }

    const otpCode = generateOtp();
    const result = await sendPasswordResetEmail(email.trim().toLowerCase(), otpCode, 15);

    // Save for verification
    const otpHash = hashOtp(otpCode);
    dbService.savePasswordResetOtp(email.trim().toLowerCase(), otpHash, Date.now() + 15 * 60 * 1000, Date.now() + 60 * 1000);

    res.json({
      success: true,
      delivered: result.delivered,
      demoMode: result.demoMode,
      demoOtp: result.demoOtp,
      message: result.message,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to dispatch verification email.' });
  }
});

apiRouter.post('/customer/confirm-email-verification', (req, res) => {
  try {
    const { customerId, email, otp } = req.body;
    if (!customerId || !email || !otp) {
      return res.status(400).json({ error: 'Customer ID, email, and OTP code are required.' });
    }

    const record = dbService.getPasswordResetRecord(email.trim().toLowerCase());
    if (!record || Date.now() > record.expiresAt) {
      return res.status(400).json({ error: 'Verification code has expired or was not found.' });
    }

    if (!verifyOtp(String(otp).trim(), record.otpHash)) {
      return res.status(400).json({ error: 'Incorrect verification code.' });
    }

    dbService.verifyCustomerEmail(customerId);
    dbService.clearPasswordReset(email.trim().toLowerCase());

    res.json({
      success: true,
      message: 'Email address verified successfully.',
    });
  } catch (err) {
    res.status(500).json({ error: 'Email verification confirmation failed.' });
  }
});

apiRouter.post('/auth/logout', (req, res) => {
  const { role, identifier } = req.body || {};
  dbService.logAudit(role || 'user', identifier || 'Anonymous', 'LOGOUT', 'User logged out and session cleared');
  res.json({ success: true, message: 'Logged out successfully.' });
});

// -------------------------------------------------------------
// Magizh MG Coin Loyalty Ledger Endpoints
// -------------------------------------------------------------

apiRouter.get('/coins/status', (req, res) => {
  res.json({
    success: true,
    currencyRule: '1 MG Coin = ₹1',
    maxRedemptionCap: '50% of original bill amount',
    mode: 'STANDALONE_MAGIZH_COMMERCE_LEDGER',
  });
});

apiRouter.get('/coins/customer/:identifier', (req, res) => {
  try {
    const identifier = req.params.identifier;
    const account = dbService.getCoinAccount(identifier);
    if (!account) return res.status(404).json({ error: 'Customer not found in MG coin ledger.' });
    res.json({ success: true, balance: account });
  } catch (err) {
    res.status(500).json({ error: 'Customer coin lookup failed.' });
  }
});

// -------------------------------------------------------------
// B. Product Management Endpoints
// -------------------------------------------------------------

apiRouter.get('/products', (req, res) => {
  const includeArchived = req.query.includeArchived === 'true';
  const products = dbService.getProducts(includeArchived);
  res.json({ success: true, count: products.length, products });
});

apiRouter.get('/products/:id', (req, res) => {
  const product = dbService.getProductById(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json({ success: true, product });
});

apiRouter.post('/products', requireAdminAuth, (req, res) => {
  try {
    const prod = req.body || {};
    if (!prod.name || !prod.category || !prod.variants || prod.variants.length === 0) {
      return res.status(400).json({ error: 'Product name, category, and at least one weight variant are required.' });
    }

    const newProd = {
      ...prod,
      id: prod.id || `prod-${Date.now()}`,
      images: (prod.images && prod.images.length > 0) ? prod.images.slice(0, 3) : [
        'https://images.unsplash.com/photo-1612927601601-6638404737ce?auto=format&fit=crop&w=800&q=80'
      ],
      status: prod.status || 'active',
      createdAt: new Date().toISOString(),
    };

    const saved = dbService.saveProduct(newProd);
    dbService.logAudit('admin', req.adminUser?.name || 'Admin', 'ADD_PRODUCT', `Added product "${newProd.name}" (${newProd.id})`);

    res.status(201).json({ success: true, product: saved });
  } catch (err) {
    console.error('[API Create Product Error]', err);
    res.status(500).json({ error: err.message || 'Failed to create product.' });
  }
});

apiRouter.put('/products/:id', requireAdminAuth, (req, res) => {
  try {
    const existing = dbService.getProductById(req.params.id);
    let target = null;

    if (existing) {
      target = {
        ...existing,
        ...req.body,
        id: req.params.id,
        images: req.body.images ? req.body.images.slice(0, 3) : existing.images,
      };
    } else {
      // Upsert: If product ID is newly generated, save as new product seamlessly
      const prod = req.body || {};
      target = {
        ...prod,
        id: req.params.id,
        images: (prod.images && prod.images.length > 0) ? prod.images.slice(0, 3) : [
          'https://images.unsplash.com/photo-1612927601601-6638404737ce?auto=format&fit=crop&w=800&q=80'
        ],
        status: prod.status || 'active',
        createdAt: prod.createdAt || new Date().toISOString(),
      };
    }

    const saved = dbService.saveProduct(target);
    dbService.logAudit('admin', req.adminUser?.name || 'Admin', existing ? 'UPDATE_PRODUCT' : 'ADD_PRODUCT', `Saved product "${saved.name}" (${saved.id})`);

    res.json({ success: true, product: saved });
  } catch (err) {
    console.error('[API Product Update Error]', err);
    res.status(500).json({ error: 'Failed to update product.' });
  }
});

apiRouter.delete('/products/:id', requireAdminAuth, (req, res) => {
  try {
    const result = dbService.archiveOrDeleteProduct(req.params.id);
    dbService.logAudit('admin', req.adminUser?.name || 'Admin', result.action === 'archived' ? 'ARCHIVE_PRODUCT' : 'DELETE_PRODUCT', result.message);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete/archive product.' });
  }
});

// Categories
apiRouter.get('/categories', (req, res) => {
  const includeInactive = req.query.includeInactive === 'true' || req.query.all === 'true';
  const categories = dbService.getCategories(includeInactive);
  res.json({ success: true, count: categories.length, categories });
});

apiRouter.post('/categories', requireAdminAuth, (req, res) => {
  try {
    const cat = req.body;
    if (!cat.name) return res.status(400).json({ error: 'Category name is required' });
    cat.id = cat.id || `cat-${Date.now()}`;
    const categories = dbService.saveCategory(cat);
    const saved = categories.find((c) => c.id === cat.id) || cat;
    res.status(201).json({ success: true, category: saved, categories });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/categories/:id', requireAdminAuth, (req, res) => {
  try {
    dbService.deleteCategory(req.params.id);
    res.json({ success: true, message: 'Category deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Promotional Banners & Poster Designs
apiRouter.get('/banners', (req, res) => {
  const includeInactive = req.query.all === 'true' || req.query.admin === 'true';
  res.json({ success: true, banners: dbService.getBanners(includeInactive) });
});

apiRouter.post('/banners', requireAdminAuth, (req, res) => {
  try {
    const b = req.body;
    if (!b || !b.title) {
      return res.status(400).json({ error: 'Banner title is required.' });
    }
    b.id = b.id || `ban-${Date.now()}`;
    dbService.saveBanner(b);
    dbService.logAudit('admin', req.adminUser?.name || 'Administrator', 'SAVE_BANNER', `Saved banner "${b.title}" (${b.id})`);
    res.status(201).json({ success: true, banner: b });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to save banner.' });
  }
});

apiRouter.delete('/banners/:id', requireAdminAuth, (req, res) => {
  try {
    dbService.deleteBanner(req.params.id);
    dbService.logAudit('admin', req.adminUser?.name || 'Administrator', 'DELETE_BANNER', `Deleted banner ${req.params.id}`);
    res.json({ success: true, message: 'Banner deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to delete banner.' });
  }
});

// Store Settings (Payment config & Admin UPI configuration)
apiRouter.get('/store/payment-config', (req, res) => {
  try {
    const config = dbService.getStoreSettings('payment_config') || {
      merchantUpiId: 'magizhcafee-3@okhdfcbank',
      merchantName: 'Magizh Shopping',
      enableCod: true,
      enableUpi: true,
      qrImageUrl: '',
    };
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve payment configuration.' });
  }
});

apiRouter.post('/admin/store/payment-config', requireAdminAuth, (req, res) => {
  try {
    const { merchantUpiId, merchantName, enableCod, enableUpi, qrImageUrl } = req.body;
    if (!merchantUpiId || !merchantUpiId.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid Merchant UPI ID (e.g. yourname@okhdfcbank).' });
    }
    const updated = {
      merchantUpiId: merchantUpiId.trim(),
      merchantName: merchantName ? merchantName.trim() : 'Magizh Shopping',
      enableCod: enableCod !== false,
      enableUpi: enableUpi !== false,
      qrImageUrl: qrImageUrl || '',
      updatedAt: new Date().toISOString(),
    };
    dbService.saveStoreSettings('payment_config', updated);
    dbService.logAudit('admin', req.adminUser?.name || 'Administrator', 'UPDATE_PAYMENT_CONFIG', `Updated Merchant UPI ID to "${updated.merchantUpiId}"`);
    res.json({ success: true, config: updated, message: 'Store payment configuration updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to update payment configuration.' });
  }
});

// -------------------------------------------------------------
// Orders & Stock Management (Backend Database API)
// -------------------------------------------------------------

apiRouter.get('/orders', (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const { customerId, memberId } = req.query;
    const cleanCid = customerId ? String(customerId).trim() : '';
    const cleanMid = memberId ? String(memberId).trim().toUpperCase() : '';

    // Strictly isolate customer order history by authenticated Member ID / Customer ID — NEVER by mobile number!
    if (cleanMid || cleanCid) {
      const resolvedUser = cleanCid ? dbService.findUserById(cleanCid) : null;
      const effectiveMemberId = cleanMid || (resolvedUser?.memberId ? String(resolvedUser.memberId).trim().toUpperCase() : '');
      const orders = dbService.getOrders(cleanCid || null, effectiveMemberId || null);
      return res.json({ success: true, count: orders.length, orders });
    }

    const orders = dbService.getOrders();
    res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve orders.' });
  }
});

apiRouter.get('/orders/:id', (req, res) => {
  try {
    const order = dbService.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    res.json({ success: true, order });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve order.' });
  }
});

apiRouter.post('/orders', (req, res) => {
  let mgWalletDebitedOrderId = null;
  let centralReservedOrderId = null;
  try {
    const orderData = { ...req.body };
    if (!orderData || !orderData.items || orderData.items.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one item.' });
    }

    // Permanent Company Root Account MG786369 Restriction: block ordinary customer shopping checkout
    if (
      mgCompanyAndExpiryService.isReservedCompanyAccount(orderData.customerId) ||
      mgCompanyAndExpiryService.isReservedCompanyAccount(orderData.memberId) ||
      mgCompanyAndExpiryService.isReservedCompanyAccount(orderData.customerCode) ||
      mgCompanyAndExpiryService.isReservedCompanyContact(orderData.customerMobile || orderData.mobile || '', orderData.customerEmail || orderData.email || '')
    ) {
      return res.status(403).json({
        error: 'Permanent Company Root Account MG786369 is a reserved system account and is not permitted to place ordinary customer orders.',
        code: 'COMPANY_ACCOUNT_PURCHASE_BLOCKED',
      });
    }

    // Pre-assign stable orderId, orderNumber, and idempotencyKey so atomic wallet debits & retries share exact order identity
    if (!orderData.id) {
      orderData.id = `ord-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    }
    if (!orderData.orderNumber) {
      orderData.orderNumber = `MGZ-${Date.now().toString().slice(-6)}`;
    }
    const idempotencyKey = String(orderData.idempotencyKey || req.headers['x-idempotency-key'] || orderData.id).trim();
    orderData.idempotencyKey = idempotencyKey;

    // STRICT V6.3 MEMBER-ID TRANSACTION ISOLATION:
    // Every order MUST belong to exactly ONE authenticated Member ID / Customer ID — NEVER looked up by mobile number!
    const rawExplicitMemberId = String(orderData.memberId || orderData.member_id || '').trim().toUpperCase();
    const rawCustomerId = String(orderData.customerId || '').trim();
    if ((!rawCustomerId || rawCustomerId === 'guest' || rawCustomerId === 'cust-guest') && !rawExplicitMemberId) {
      return res.status(401).json({ error: 'Authenticated Member ID or Customer account is required to place an order.' });
    }

    // Resolve authoritative single account (strictly by memberId or exact user ID — NEVER by mobile!)
    let resolvedUser = rawCustomerId ? dbService.findUserById(rawCustomerId) : null;
    let resolvedMgMember = rawExplicitMemberId ? mgMembershipService.getUserProfile(rawExplicitMemberId) : null;
    if (!resolvedMgMember && resolvedUser) {
      resolvedMgMember = mgMembershipService.getMemberByShoppingUser(resolvedUser.id);
    }
    if (!resolvedUser && resolvedMgMember?.shopping_user_id) {
      resolvedUser = dbService.findUserById(resolvedMgMember.shopping_user_id);
    }

    // Enforce ownership consistency if both customerId and explicit memberId were sent
    if (resolvedUser && resolvedMgMember && resolvedMgMember.shopping_user_id && String(resolvedMgMember.shopping_user_id) !== String(resolvedUser.id)) {
      return res.status(403).json({
        error: `Account isolation error: Member ID ${resolvedMgMember.member_id} does not belong to this authenticated session.`,
      });
    }

    const authoritativeCustomerId = resolvedUser?.id || rawCustomerId;
    const authoritativeMemberId = resolvedMgMember?.member_id || (resolvedUser?.memberId ? String(resolvedUser.memberId).trim().toUpperCase() : (rawExplicitMemberId || null));
    orderData.customerId = authoritativeCustomerId;
    orderData.memberId = authoritativeMemberId;

    // Idempotency guard BEFORE any stock/wallet mutation: duplicate order ID or idempotencyKey returns existing order safely
    const existingByIdem = dbService.getOrderByIdempotencyKey(idempotencyKey) || dbService.getOrderById(orderData.id);
    if (existingByIdem) {
      return res.status(200).json({ success: true, duplicatePrevented: true, order: existingByIdem });
    }

    // Completely disable Cash on Delivery (COD) - Enforce UPI / Wallet only
    if (orderData.paymentMethod === 'Cash on Delivery' || orderData.paymentMethod === 'COD') {
      return res.status(400).json({ error: 'Cash on Delivery (COD) is disabled. Please complete payment via UPI or Wallet.' });
    }

    const shoppingCashUsed = Math.max(0, Number(orderData.shoppingCashUsed || orderData.shopping_cash_used) || 0);
    const coinsRedeemed = Math.max(0, Number(orderData.coinsRedeemed || orderData.coins_redeemed) || 0);
    const centralWithdrawalUsed = Math.max(
      0,
      Math.round((Number(orderData.centralWithdrawalUsed || orderData.central_withdrawal_used) || 0) * 100) / 100
    );

    // RULE: Mutual Exclusion - Shopping Cash & MG/Reward Coins cannot be combined in the same order
    if (shoppingCashUsed > 0 && coinsRedeemed > 0) {
      return res.status(400).json({
        error: 'Shopping Cash and MG Coins cannot be combined in the same order. Please select one payment wallet.',
      });
    }

    // Calculate authoritative merchandise subtotal, coupon discount, eligible amount, delivery charge
    const merchandiseSubtotal = Array.isArray(orderData.items)
      ? orderData.items.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0)
      : (Number(orderData.merchandiseSubtotal) || Number(orderData.totalAmount) || 0);
    const couponDiscount = Math.max(0, Number(orderData.couponDiscount) || 0);
    const eligibleMerchandiseAmount = Math.max(0, merchandiseSubtotal - couponDiscount);
    const deliveryCharge = Math.max(0, Number(orderData.deliveryCharge) || 0);

    // RULE: MG / Reward Coins can cover at most 50% of eligible merchandise value (1 Coin = ₹1)
    if (coinsRedeemed > 0) {
      const maxCoinsAllowed = Math.floor(eligibleMerchandiseAmount * 0.50);
      if (coinsRedeemed > maxCoinsAllowed) {
        return res.status(400).json({
          error: `MG Coins can cover a maximum of 50% of eligible merchandise value (Max allowed: ${maxCoinsAllowed} Coins).`,
        });
      }
    }

    // RULE: Shopping Cash can ONLY cover eligible product value — NEVER delivery charges!
    if (shoppingCashUsed > eligibleMerchandiseAmount) {
      return res.status(400).json({
        error: `Shopping Cash can only be applied toward eligible product value (₹${eligibleMerchandiseAmount}) and cannot cover delivery charges (₹${deliveryCharge}).`,
      });
    }

    // Check if buyer is an authenticated MG Member (strictly by resolved Member ID / Customer ID — NEVER mobile!)
    const mgPreview = (authoritativeMemberId || authoritativeCustomerId)
      ? mgCommissionService.getCheckoutWalletPreview(authoritativeCustomerId, eligibleMerchandiseAmount, deliveryCharge, authoritativeMemberId)
      : { isMgMember: false };

    if (mgPreview.isMgMember) {
      if (shoppingCashUsed > mgPreview.maxShoppingCashAllowed) {
        return res.status(400).json({
          error: `Insufficient MG Shopping Cash balance or exceeds eligible product amount (Available: ₹${mgPreview.shoppingCashBalance}, Max Allowed on Products: ₹${mgPreview.maxShoppingCashAllowed}, Requested: ₹${shoppingCashUsed}). Delivery charge (₹${deliveryCharge}) is payable separately.`,
        });
      }
      if (coinsRedeemed > mgPreview.maxMgCoinAllowed) {
        return res.status(400).json({
          error: `Insufficient MG Coin balance or cap exceeded (Available: ${mgPreview.mgCoinBalance} Coins, Max Allowed: ${mgPreview.maxMgCoinAllowed} Coins, Requested: ${coinsRedeemed}).`,
        });
      }
    }

    // Authoritative server-side Final Payable calculation:
    // Product payable = max(0, eligibleMerchandiseAmount - shoppingCashUsed - coinsRedeemed)
    // Delivery charge = separate amount ALWAYS payable by customer (never covered by Shopping Cash!)
    // Eligible Central Withdrawal Balance may cover up to 100% of remaining order payable!
    const productPayableAmount = Math.max(
      0,
      Math.round((eligibleMerchandiseAmount - shoppingCashUsed - coinsRedeemed) * 100) / 100
    );
    const payableBeforeCentral = Math.round((productPayableAmount + deliveryCharge) * 100) / 100;

    if (centralWithdrawalUsed > 0) {
      if (!authoritativeMemberId) {
        return res.status(400).json({
          error: 'An active MG Member ID is required to spend Central Withdrawal Balance.',
        });
      }
      if (centralWithdrawalUsed > payableBeforeCentral) {
        return res.status(400).json({
          error: `Central Withdrawal Balance amount (₹${centralWithdrawalUsed}) cannot exceed the payable order total (₹${payableBeforeCentral}).`,
        });
      }
      const centralPool = mgCentralIncentiveService.getCentralPoolBalances(authoritativeMemberId);
      if (centralWithdrawalUsed > centralPool.availableWithdrawalBalance) {
        return res.status(400).json({
          error: `Insufficient Central Withdrawal Balance (Available: ₹${centralPool.availableWithdrawalBalance}, Requested: ₹${centralWithdrawalUsed}).`,
        });
      }
    }

    const authoritativeFinalPayable = Math.max(
      0,
      Math.round((payableBeforeCentral - centralWithdrawalUsed) * 100) / 100
    );

    orderData.merchandiseSubtotal = merchandiseSubtotal;
    orderData.couponDiscount = couponDiscount;
    orderData.eligibleMerchandiseAmount = eligibleMerchandiseAmount;
    orderData.deliveryCharge = deliveryCharge;
    orderData.shoppingCashUsed = shoppingCashUsed;
    orderData.shopping_cash_used = shoppingCashUsed;
    orderData.centralWithdrawalUsed = centralWithdrawalUsed;
    orderData.central_withdrawal_used = centralWithdrawalUsed;
    orderData.coinsRedeemed = coinsRedeemed;
    orderData.coinDiscountAmount = coinsRedeemed;
    orderData.finalPayableAmount = authoritativeFinalPayable;
    orderData.totalAmount = authoritativeFinalPayable;

    // Validate 12-digit UPI UTR and prevent duplicate UTR usage ONLY when remaining payable > ₹0
    if (authoritativeFinalPayable > 0 && (orderData.paymentMethod?.toLowerCase().includes('upi') || orderData.paymentUtr !== undefined)) {
      const utr = String(orderData.paymentUtr || '').trim();
      if (!utr || !/^[A-Za-z0-9]{12}$/.test(utr)) {
        return res.status(400).json({ error: 'Please enter a valid 12-digit UPI reference number (UTR).' });
      }
      const existingUtrOrder = dbService.getOrderByUtr(utr);
      if (existingUtrOrder && existingUtrOrder.id !== orderData.id) {
        return res.status(400).json({
          error: `This 12-digit UTR (${utr}) has already been submitted for Order #${existingUtrOrder.orderNumber}. Duplicate UTRs are not permitted.`,
        });
      }
    } else if (authoritativeFinalPayable === 0 && centralWithdrawalUsed > 0) {
      // 100% covered by Central Withdrawal Balance (or Shopping Cash/Coins + Central Withdrawal Balance)
      orderData.paymentMethod = shoppingCashUsed > 0 ? 'Shopping Cash + Central Withdrawal Balance' : 'Central Withdrawal Balance';
      orderData.paymentStatus = 'Paid';
      orderData.orderStatus = 'Confirmed';
    } else if (authoritativeFinalPayable === 0 && shoppingCashUsed > 0) {
      // 100% covered by Shopping Cash Wallet
      orderData.paymentMethod = 'Shopping Cash Wallet';
      orderData.paymentStatus = 'Paid';
      orderData.orderStatus = 'Confirmed';
    }

    // Backend validation: Reject order if any item is marked Coming Soon
    if (Array.isArray(orderData.items)) {
      for (const item of orderData.items) {
        const product = dbService.getProductById(item.productId);
        if (product) {
          if (product.status === 'coming_soon') {
            return res.status(400).json({
              error: `Product "${product.name}" is currently Coming Soon and cannot be purchased.`,
            });
          }
          const matchedVariant = product.variants?.find(
            (v) => v.id === item.variantId || v.weight === item.variantWeight
          );
          if (matchedVariant?.isComingSoon) {
            return res.status(400).json({
              error: `Variant "${matchedVariant.weight}" for "${product.name}" is currently Coming Soon and cannot be purchased.`,
            });
          }
        }
      }
    }

    // Idempotency guard: if order with same ID already exists, return cleanly without double debiting
    const existingOrder = dbService.getOrderById(orderData.id);
    if (existingOrder) {
      return res.status(200).json({ success: true, duplicatePrevented: true, order: existingOrder });
    }

    // AUTHORITATIVE WALLET DEBIT:
    // - MG Members: Atomic & idempotent debit from mg_unified_wallets via mgCommissionService
    // - Non-Members: Existing Shopping wallet logic preserved cleanly
    let mgWalletDebitResult = null;
    if (mgPreview.isMgMember) {
      if (shoppingCashUsed > 0) {
        mgWalletDebitResult = mgCommissionService.debitCheckoutWalletAtomic({
          orderId: orderData.id,
          orderNumber: orderData.orderNumber,
          shoppingUserId: authoritativeCustomerId,
          memberId: mgPreview.memberId,
          walletType: 'SHOPPING_CASH',
          amount: shoppingCashUsed
        });
        mgWalletDebitedOrderId = orderData.id;
      } else if (coinsRedeemed > 0) {
        mgWalletDebitResult = mgCommissionService.debitCheckoutWalletAtomic({
          orderId: orderData.id,
          orderNumber: orderData.orderNumber,
          shoppingUserId: authoritativeCustomerId,
          memberId: mgPreview.memberId,
          walletType: 'MG_COIN',
          amount: coinsRedeemed
        });
        mgWalletDebitedOrderId = orderData.id;
      }
    }

    // Atomic Central Withdrawal Balance Reservation / Immediate Confirmation (Correction 7)
    let centralUsageResult = null;
    if (centralWithdrawalUsed > 0 && authoritativeMemberId) {
      centralUsageResult = mgCentralIncentiveService.reserveCentralBalanceForPayment({
        memberId: authoritativeMemberId,
        shoppingUserId: authoritativeCustomerId,
        usageType: 'SHOPPING_PURCHASE',
        referenceId: orderData.id,
        referenceNumber: orderData.orderNumber,
        amount: centralWithdrawalUsed,
        idempotencyKey: `ORD-CWU:${idempotencyKey}`,
        notes: authoritativeFinalPayable === 0
          ? `Full order paid via Central Withdrawal Balance`
          : `Partial payment reserved alongside ₹${authoritativeFinalPayable} UPI`,
        confirmImmediately: authoritativeFinalPayable === 0,
      });
      orderData.centralUsageId = centralUsageResult.usageId || null;
      orderData.central_usage_id = centralUsageResult.usageId || null;
      centralReservedOrderId = orderData.id;
    }

    if (!mgPreview.isMgMember) {
      // Legacy Non-Member Shopping Cash deduction if used
      if (shoppingCashUsed > 0 && orderData.customerId) {
        const sc = membershipService.getShoppingCashWallet(orderData.customerId);
        if (sc.availableBalance < shoppingCashUsed) {
          return res.status(400).json({
            error: `Insufficient Shopping Cash balance (Available: ₹${sc.availableBalance}, Required: ₹${shoppingCashUsed}).`,
          });
        }
        const newBal = sc.availableBalance - shoppingCashUsed;
        const db = getDb();
        db.run(
          "UPDATE shopping_cash_wallets SET available_balance = ?, total_spent = total_spent + ?, updated_at = ? WHERE user_id = ?",
          [newBal, shoppingCashUsed, new Date().toISOString(), orderData.customerId]
        );
        membershipService._recordTransaction({
          userId: orderData.customerId,
          memberId: orderData.memberId || orderData.customerCode || orderData.customerId,
          walletType: 'SHOPPING_CASH',
          type: 'DEBIT',
          amount: shoppingCashUsed,
          balanceAfter: newBal,
          category: 'ORDER_PURCHASE',
          referenceId: orderData.id,
          description: `₹${shoppingCashUsed} Shopping Cash spent on Order #${orderData.orderNumber || ''}`,
        });
      }

      // Legacy Non-Member coin redemption deduction if coins were redeemed
      if (coinsRedeemed > 0 && orderData.customerId) {
        const coinAccount = dbService.getCoinAccount(orderData.customerId);
        if (coinAccount) {
          const newBalance = Math.max(0, coinAccount.availableBalance - coinsRedeemed);
          dbService.saveCoinAccount({
            ...coinAccount,
            availableBalance: newBalance,
            totalRedeemed: coinAccount.totalRedeemed + coinsRedeemed,
          });
          dbService.recordCoinTransaction({
            id: `TXN-RED-${Date.now()}`,
            customerId: orderData.customerId,
            orderId: orderData.id,
            orderNumber: orderData.orderNumber,
            type: 'redemption',
            amount: coinsRedeemed,
            reason: `Redeemed on Order #${orderData.orderNumber}`,
            balanceAfter: newBalance,
            status: 'completed',
            timestamp: new Date().toISOString(),
          });
        }

        const rc = membershipService.getRewardCoinWallet(orderData.customerId);
        const newCoinsBal = Math.max(0, rc.availableCoins - coinsRedeemed);
        const db = getDb();
        db.run(
          "UPDATE reward_coin_wallets SET available_coins = ?, total_redeemed = total_redeemed + ?, updated_at = ? WHERE user_id = ?",
          [newCoinsBal, coinsRedeemed, new Date().toISOString(), orderData.customerId]
        );
        membershipService._recordTransaction({
          userId: orderData.customerId,
          memberId: orderData.memberId || orderData.customerCode || orderData.customerId,
          walletType: 'REWARD_COIN',
          type: 'DEBIT',
          amount: coinsRedeemed,
          balanceAfter: newCoinsBal,
          category: 'ORDER_PURCHASE',
          referenceId: orderData.id,
          description: `${coinsRedeemed} Reward Coins redeemed on Order #${orderData.orderNumber || ''}`,
        });
      }
    }

    // Decrement stock for purchased product variants in the database
    if (Array.isArray(orderData.items)) {
      for (const item of orderData.items) {
        const product = dbService.getProductById(item.productId);
        if (product && Array.isArray(product.variants)) {
          let stockUpdated = false;
          const updatedVariants = product.variants.map((v) => {
            if (v.id === item.variantId || v.weight === item.variantWeight) {
              const currentStock = typeof v.stock === 'number' ? v.stock : 50;
              const newStock = Math.max(0, currentStock - (item.quantity || 1));
              stockUpdated = true;
              return { ...v, stock: newStock };
            }
            return v;
          });
          if (stockUpdated) {
            dbService.saveProduct({ ...product, variants: updatedVariants });
          }
        }
      }
    }

    // Handle reward coins earned credit if eligible (Non-MG legacy store reward)
    if (!mgPreview.isMgMember && orderData.rewardCoinsEarned > 0 && orderData.customerId) {
      const coinAccount = dbService.getCoinAccount(orderData.customerId);
      if (coinAccount) {
        const newBalance = coinAccount.availableBalance + orderData.rewardCoinsEarned;
        dbService.saveCoinAccount({
          ...coinAccount,
          availableBalance: newBalance,
          totalEarned: coinAccount.totalEarned + orderData.rewardCoinsEarned,
        });
        dbService.recordCoinTransaction({
          id: `TXN-REW-${Date.now()}`,
          customerId: orderData.customerId,
          orderId: orderData.id,
          orderNumber: orderData.orderNumber,
          type: 'reward_credit',
          amount: orderData.rewardCoinsEarned,
          reason: `5% Reward Coins earned on Order #${orderData.orderNumber}`,
          balanceAfter: newBalance,
          status: 'completed',
          timestamp: new Date().toISOString(),
        });
      }
    }

    const createdOrder = dbService.createOrder(orderData);
    mgWalletDebitedOrderId = null; // Order persisted cleanly
    centralReservedOrderId = null; // Reservation linked to persisted order

    // IMPORTANT: Product Purchase Referral MG Coin Commission is NEVER triggered on Pending/Unpaid orders!
    // It triggers ONLY once payment is Paid / Admin-Verified / Delivered.
    let purchaseCommissionResult = null;
    if (createdOrder.paymentStatus === 'Paid' && createdOrder.customerId) {
      const commissionBase = Math.max(
        0,
        (Number(createdOrder.merchandiseSubtotal) || 0) -
        (Number(createdOrder.couponDiscount) || 0) -
        (Number(createdOrder.shoppingCashUsed || createdOrder.shopping_cash_used) || 0) -
        (Number(createdOrder.coinDiscountAmount || createdOrder.coinsRedeemed) || 0)
      );
      if (commissionBase > 0) {
        try {
          purchaseCommissionResult = mgCommissionService.distributeProductPurchaseCommission(
            createdOrder.id,
            createdOrder.customerId,
            commissionBase
          );
        } catch (commErr) {
          console.warn('[Order Create] Purchase commission warning:', commErr.message);
        }
      }
    }

    res.status(201).json({
      success: true,
      order: createdOrder,
      mgWalletDebit: mgWalletDebitResult,
      purchaseCommission: purchaseCommissionResult
    });
  } catch (err) {
    // Safe rollback if MG wallet or Central Withdrawal Balance was debited/reserved before order persistence failed
    if (centralReservedOrderId) {
      try {
        mgCentralIncentiveService.releaseCentralBalanceReservation({
          referenceId: centralReservedOrderId,
          usageType: 'SHOPPING_PURCHASE',
          reason: 'Safe rollback due to order creation failure',
          markFailed: true,
        });
      } catch (_) {}
    }
    if (mgWalletDebitedOrderId) {
      try {
        mgCommissionService.reverseCheckoutWalletAtomic({
          orderId: mgWalletDebitedOrderId,
          orderNumber: mgWalletDebitedOrderId,
          reason: 'Safe rollback due to order creation failure'
        });
      } catch (_) {}
    }
    console.error('[API Create Order Error]', err);
    res.status(400).json({ error: err.message || 'Failed to create order.' });
  }
});

const handleUpdateOrderStatus = (req, res) => {
  try {
    const { status, orderStatus, note, paymentStatus } = req.body;
    const targetStatus = orderStatus || status;
    if (!targetStatus && !paymentStatus) return res.status(400).json({ error: 'Status is required.' });

    let updated = null;
    if (targetStatus) {
      updated = dbService.updateOrderStatus(req.params.id, targetStatus, note || '');
    }
    if (paymentStatus) {
      if (paymentStatus === 'Paid') {
        const adminName = req.adminUser?.name || 'Administrator';
        updated = dbService.verifyOrderPayment(req.params.id, adminName, note || '');
      } else {
        updated = dbService.updateOrderPaymentStatus ? dbService.updateOrderPaymentStatus(req.params.id, paymentStatus) : updated;
      }
    }
    if (!updated) updated = dbService.getOrderById(req.params.id);
    if (!updated) return res.status(404).json({ error: 'Order not found.' });

    // MG PRODUCT PURCHASE REFERRAL MG COIN COMMISSION (Configurable L1–L4, Paid/Delivered only, Idempotent)
    let purchaseCommissionResult = null;
    if (paymentStatus === 'Paid' || targetStatus === 'Delivered' || targetStatus === 'Completed') {
      try {
        const commissionBase = Math.max(
          0,
          (Number(updated.merchandiseSubtotal) || Number(updated.totalAmount) || 0) -
          (Number(updated.couponDiscount) || 0) -
          (Number(updated.shoppingCashUsed || updated.shopping_cash_used) || 0) -
          (Number(updated.coinDiscountAmount || updated.coinsRedeemed) || 0)
        );
        if (commissionBase > 0 && updated.customerId) {
          purchaseCommissionResult = mgCommissionService.distributeProductPurchaseCommission(
            updated.id,
            updated.customerId,
            commissionBase
          );
        }
      } catch (err) {
        console.warn('[Order Status Update] MG Purchase commission note:', err.message);
      }
    }

    // SPONSOR PURCHASE REWARDS (Legacy non-MG): 10% Shopping Cash / Coins when order is Delivered or Completed
    if (targetStatus === 'Delivered' || targetStatus === 'Completed') {
      try {
        membershipService.processOrderSponsorRewards(updated.id);
      } catch (err) {
        console.warn('[Order Status Update] Sponsor reward processing note:', err.message);
      }
    }

    // ORDER CANCELLATION / REFUND REVERSAL WORKFLOW
    let mgWalletReversal = null;
    let mgCommissionReversal = null;
    if (targetStatus === 'Cancelled' || targetStatus === 'Refunded') {
      // 0. Atomic MG Unified Wallet Reversal + MG Coin Product Purchase Commission Reversal
      try {
        mgWalletReversal = mgCommissionService.reverseCheckoutWalletAtomic({
          orderId: updated.id,
          orderNumber: updated.orderNumber,
          reason: note || `Order ${targetStatus}`
        });
      } catch (err) {
        console.warn('[Order Cancellation] MG wallet reversal note:', err.message);
      }
      try {
        mgCommissionReversal = mgCommissionService.reverseProductPurchaseCommission(
          updated.id,
          note || `Order ${targetStatus}`
        );
      } catch (err) {
        console.warn('[Order Cancellation] MG commission reversal note:', err.message);
      }

      // 1. Legacy Shopping Cash reversal (only if NOT already reversed via MG Unified Wallet)
      const scUsed = Number(updated.shoppingCashUsed || updated.shopping_cash_used) || 0;
      if (!mgWalletReversal?.reversed && scUsed > 0 && updated.customerId) {
        const sc = membershipService.getShoppingCashWallet(updated.customerId);
        const restoredBal = sc.availableBalance + scUsed;
        const db = getDb();
        db.run(
          "UPDATE shopping_cash_wallets SET available_balance = ?, total_spent = MAX(0, total_spent - ?), updated_at = ? WHERE user_id = ?",
          [restoredBal, scUsed, new Date().toISOString(), updated.customerId]
        );
        membershipService._recordTransaction({
          userId: updated.customerId,
          memberId: updated.memberId || updated.customerCode || updated.customerId,
          walletType: 'SHOPPING_CASH',
          type: 'CREDIT',
          amount: scUsed,
          balanceAfter: restoredBal,
          category: 'REVERSAL',
          referenceId: updated.id,
          description: `Refund of ₹${scUsed} Shopping Cash for Cancelled Order #${updated.orderNumber}`,
        });
      }

      // 2. Legacy Reward Coins reversal (only if NOT already reversed via MG Unified Wallet)
      if (!mgWalletReversal?.reversed && updated.coinsRedeemed > 0 && updated.customerId) {
        const coinAccount = dbService.getCoinAccount(updated.customerId);
        if (coinAccount) {
          const newBalance = coinAccount.availableBalance + updated.coinsRedeemed;
          dbService.saveCoinAccount({
            ...coinAccount,
            availableBalance: newBalance,
            totalRedeemed: Math.max(0, coinAccount.totalRedeemed - updated.coinsRedeemed),
            reversedBalance: (coinAccount.reversedBalance || 0) + updated.coinsRedeemed,
          });
          dbService.recordCoinTransaction({
            id: `TXN-REV-${Date.now()}`,
            customerId: updated.customerId,
            orderId: updated.id,
            orderNumber: updated.orderNumber,
            type: 'reversal',
            amount: updated.coinsRedeemed,
            reason: `Reversal of redeemed coins for Cancelled Order #${updated.orderNumber}`,
            balanceAfter: newBalance,
            status: 'completed',
            timestamp: new Date().toISOString(),
          });
        }

        // Also restore to unified reward_coin_wallets table
        const rc = membershipService.getRewardCoinWallet(updated.customerId);
        const restoredCoins = rc.availableCoins + updated.coinsRedeemed;
        const db = getDb();
        db.run(
          "UPDATE reward_coin_wallets SET available_coins = ?, total_redeemed = MAX(0, total_redeemed - ?), updated_at = ? WHERE user_id = ?",
          [restoredCoins, updated.coinsRedeemed, new Date().toISOString(), updated.customerId]
        );
        membershipService._recordTransaction({
          userId: updated.customerId,
          memberId: updated.memberId || updated.customerCode || updated.customerId,
          walletType: 'REWARD_COIN',
          type: 'CREDIT',
          amount: updated.coinsRedeemed,
          balanceAfter: restoredCoins,
          category: 'REVERSAL',
          referenceId: updated.id,
          description: `Refund of ${updated.coinsRedeemed} Coins for Cancelled Order #${updated.orderNumber}`,
        });
      }

      // 3. Reverse any sponsor purchase rewards that were credited
      try {
        membershipService.reverseOrderSponsorRewards(updated.id);
      } catch (err) {
        console.warn('[Order Status Update] Sponsor reward reversal note:', err.message);
      }
      try {
        mgCentralIncentiveService.releaseCentralBalanceReservation({
          referenceId: updated.id,
          usageType: 'SHOPPING_PURCHASE',
          reason: `Order status changed to ${updated.orderStatus}`,
        });
      } catch (_) {}
    }

    res.json({
      success: true,
      order: updated,
      purchaseCommission: purchaseCommissionResult,
      mgWalletReversal,
      mgCommissionReversal
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update order status.' });
  }
};

apiRouter.post('/orders/:id/status', handleUpdateOrderStatus);
apiRouter.patch('/orders/:id/status', handleUpdateOrderStatus);
apiRouter.post('/admin/orders/:id/status', handleUpdateOrderStatus);
apiRouter.patch('/admin/orders/:id/status', handleUpdateOrderStatus);

apiRouter.post('/admin/orders/:id/verify-payment', requireAdminAuth, (req, res) => {
  try {
    const { notes } = req.body;
    const adminName = req.adminUser?.name || 'Administrator';
    const updated = dbService.verifyOrderPayment(req.params.id, adminName, notes);
    if (!updated) return res.status(404).json({ error: 'Order not found.' });

    // Confirm any RESERVED Central Withdrawal Balance on verified Paid order!
    let centralUsageConfirmed = null;
    try {
      centralUsageConfirmed = mgCentralIncentiveService.confirmCentralBalanceUsage({
        referenceId: updated.id,
        usageType: 'SHOPPING_PURCHASE',
        notes: `Order payment verified by ${adminName}`,
      });
    } catch (cErr) {
      console.warn('[Verify Order Payment] Central balance confirm note:', cErr.message);
    }

    // Trigger MG Product Purchase Referral MG Coin Commission on verified Paid order!
    let purchaseCommission = null;
    try {
      const commissionBase = Math.max(
        0,
        (Number(updated.merchandiseSubtotal) || Number(updated.totalAmount) || 0) -
        (Number(updated.couponDiscount) || 0) -
        (Number(updated.shoppingCashUsed || updated.shopping_cash_used) || 0) -
        (Number(updated.coinDiscountAmount || updated.coinsRedeemed) || 0)
      );
      if (commissionBase > 0 && updated.customerId) {
        purchaseCommission = mgCommissionService.distributeProductPurchaseCommission(
          updated.id,
          updated.customerId,
          commissionBase
        );
      }
    } catch (commErr) {
      console.warn('[Verify Order Payment] MG Purchase commission warning:', commErr.message);
    }

    dbService.logAudit(
      'admin',
      adminName,
      'VERIFY_ORDER_PAYMENT',
      `Admin verified UPI payment for Order #${updated.orderNumber}. Order marked Paid & Confirmed.`
    );

    res.json({
      success: true,
      order: updated,
      purchaseCommission,
      message: `Payment verified successfully for Order #${updated.orderNumber}.`
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to verify order payment.' });
  }
});

apiRouter.post('/admin/orders/:id/reject-payment', requireAdminAuth, (req, res) => {
  try {
    const { reason } = req.body;
    const adminName = req.adminUser?.name || 'Administrator';
    const order = dbService.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const updated = dbService.updateOrderStatus(
      order.id,
      'Cancelled',
      adminName,
      `Payment rejected by admin: ${reason || 'Invalid or duplicate UTR'}`
    );

    // Reverse any MG checkout wallet debit, release any Central Withdrawal reservation, and reverse purchase commission on rejected payment
    let mgWalletReversal = null;
    let mgCommissionReversal = null;
    let centralUsageReleased = null;
    try {
      mgWalletReversal = mgCommissionService.reverseCheckoutWalletAtomic({
        orderId: order.id,
        orderNumber: order.orderNumber,
        reason: `Payment rejected: ${reason || 'Invalid or duplicate UTR'}`
      });
      centralUsageReleased = mgCentralIncentiveService.releaseCentralBalanceReservation({
        referenceId: order.id,
        usageType: 'SHOPPING_PURCHASE',
        reason: `Payment rejected: ${reason || 'Invalid or duplicate UTR'}`,
        markFailed: true,
      });
      mgCommissionReversal = mgCommissionService.reverseProductPurchaseCommission(
        order.id,
        `Payment rejected: ${reason || 'Invalid or duplicate UTR'}`
      );
    } catch (_) {}

    dbService.logAudit(
      'admin',
      adminName,
      'REJECT_ORDER_PAYMENT',
      `Admin rejected UPI payment for Order #${order.orderNumber}. Reason: ${reason || 'Invalid or duplicate UTR'}`
    );

    res.json({
      success: true,
      order: updated,
      mgWalletReversal,
      mgCommissionReversal,
      message: `Payment rejected for Order #${order.orderNumber}.`
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reject order payment.' });
  }
});

// Admin Customer Management Directory (Part 4 — enriched with canonical MG Member ID & live wallets)
apiRouter.get('/admin/customers', requireAdminAuth, (req, res) => {
  try {
    const rawCustomers = dbService.getCustomers();
    const customers = rawCustomers.map((c) => {
      const enriched = enrichWithCanonicalMgIdentity(c, req);
      return {
        ...enriched,
        coinBalance: enriched.isMgMember && enriched.mgWallets
          ? enriched.mgWallets.mgCoinBalance
          : (c.coinBalance ?? 0)
      };
    });
    res.json({ success: true, count: customers.length, customers });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch customer directory.' });
  }
});

apiRouter.get('/admin/customers/:id/orders', requireAdminAuth, (req, res) => {
  try {
    const cleanId = String(req.params.id || '').trim();
    const customer = dbService.findUserById(cleanId);
    const memberId = customer?.memberId ? String(customer.memberId).trim().toUpperCase() : (/^MG\d{5}$/i.test(cleanId) ? cleanId.toUpperCase() : null);
    const orders = dbService.getOrders(customer ? customer.id : cleanId, memberId);
    res.json({ success: true, count: orders.length, orders });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch customer orders.' });
  }
});

// Admin Payments & UTR Ledger (Part 5)
apiRouter.get('/admin/payments', requireAdminAuth, (req, res) => {
  try {
    const orders = dbService.getOrders();
    const payments = orders.map((o) => {
      const isPaid = o.paymentStatus === 'Paid';
      const isFailed = o.paymentStatus === 'Failed' || o.orderStatus === 'Cancelled';
      const verificationStatus = isPaid ? 'Verified' : (isFailed ? 'Rejected' : 'Pending Verification');

      return {
        orderId: o.id,
        orderNumber: o.orderNumber,
        memberId: o.memberId || null,
        customerId: o.customerId,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        paymentAmount: o.finalPayableAmount || o.totalAmount || 0,
        centralWithdrawalUsed: Number(o.centralWithdrawalUsed || 0),
        shoppingCashUsed: Number(o.shoppingCashUsed || 0),
        paymentUtr: o.paymentUtr || null,
        paymentMethod: o.paymentMethod || 'UPI',
        paymentDate: o.createdAt,
        paymentStatus: o.paymentStatus,
        verificationStatus,
        timeline: o.timeline || [],
        order: o,
      };
    });
    res.json({ success: true, count: payments.length, payments });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch payments ledger.' });
  }
});

// Coupons CRUD (Stored in SQLite store_settings)
const DEFAULT_COUPONS = [
  {
    code: 'WELCOME100',
    discountType: 'fixed',
    discountValue: 100,
    minOrderValue: 500,
    description: 'Flat ₹100 Off on your traditional feast order above ₹500',
    validUntil: '2026-12-31',
    active: true,
  },
  {
    code: 'PONGAL10',
    discountType: 'percentage',
    discountValue: 10,
    minOrderValue: 800,
    maxDiscount: 200,
    description: '10% Festive Discount on all Millet Products and Ghee',
    validUntil: '2026-12-31',
    active: true,
  },
  {
    code: 'HEALTHY50',
    discountType: 'fixed',
    discountValue: 50,
    minOrderValue: 300,
    description: '₹50 Off on healthy soaps and podi varieties',
    validUntil: '2026-12-31',
    active: true,
  },
];

function getStoredCoupons() {
  const stored = dbService.getStoreSettings('coupons');
  if (Array.isArray(stored) && stored.length > 0) return stored;
  dbService.saveStoreSettings('coupons', DEFAULT_COUPONS);
  return DEFAULT_COUPONS;
}

apiRouter.get('/coupons', (req, res) => {
  try {
    const coupons = getStoredCoupons();
    res.json({ success: true, count: coupons.length, coupons });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load coupons.' });
  }
});

apiRouter.get('/admin/coupons', requireAdminAuth, (req, res) => {
  try {
    const coupons = getStoredCoupons();
    res.json({ success: true, count: coupons.length, coupons });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load coupons.' });
  }
});

apiRouter.post('/admin/coupons', requireAdminAuth, (req, res) => {
  try {
    const { code, discountType, discountValue, minOrderValue, maxDiscount, description, validUntil, active } = req.body;
    if (!code || !discountValue || !validUntil) {
      return res.status(400).json({ error: 'Code, discount value, and valid until date are required.' });
    }
    const cleanCode = code.trim().toUpperCase();
    const coupons = getStoredCoupons();
    const existingIndex = coupons.findIndex((c) => c.code.toUpperCase() === cleanCode);

    const newCoupon = {
      code: cleanCode,
      discountType: discountType || 'fixed',
      discountValue: Number(discountValue),
      minOrderValue: Number(minOrderValue) || 0,
      maxDiscount: maxDiscount ? Number(maxDiscount) : undefined,
      description: description || `Coupon ${cleanCode}`,
      validUntil,
      active: active !== false,
      updatedAt: new Date().toISOString()
    };

    if (existingIndex >= 0) {
      coupons[existingIndex] = newCoupon;
    } else {
      coupons.push(newCoupon);
    }

    dbService.saveStoreSettings('coupons', coupons);
    dbService.logAudit('admin', req.adminUser?.name || 'Admin', 'SAVE_COUPON', `Saved coupon ${cleanCode}`);
    res.json({ success: true, coupon: newCoupon, coupons });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save coupon.' });
  }
});

apiRouter.put('/admin/coupons/:code', requireAdminAuth, (req, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    const coupons = getStoredCoupons();
    const index = coupons.findIndex((c) => c.code.toUpperCase() === code);
    if (index === -1) {
      return res.status(404).json({ error: `Coupon ${code} not found.` });
    }

    coupons[index] = {
      ...coupons[index],
      ...req.body,
      code,
      updatedAt: new Date().toISOString()
    };

    dbService.saveStoreSettings('coupons', coupons);
    dbService.logAudit('admin', req.adminUser?.name || 'Admin', 'UPDATE_COUPON', `Updated coupon ${code}`);
    res.json({ success: true, coupon: coupons[index], coupons });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update coupon.' });
  }
});

apiRouter.delete('/admin/coupons/:code', requireAdminAuth, (req, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    let coupons = getStoredCoupons();
    coupons = coupons.filter((c) => c.code.toUpperCase() !== code);
    dbService.saveStoreSettings('coupons', coupons);
    dbService.logAudit('admin', req.adminUser?.name || 'Admin', 'DELETE_COUPON', `Deleted coupon ${code}`);
    res.json({ success: true, message: `Coupon ${code} deleted successfully.`, coupons });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete coupon.' });
  }
});

// Partner Commission & Bonus Rates Settings (Section 9)
const DEFAULT_COMMISSION_SETTINGS = {
  partnerCommissionRate: 8.0,
  customerRewardCoinsPercentage: 5.0,
  bonusMultiplier: 1.5,
  updatedAt: new Date().toISOString()
};

apiRouter.get('/admin/commission-settings', (req, res) => {
  try {
    const settings = dbService.getStoreSettings('commission_settings') || DEFAULT_COMMISSION_SETTINGS;
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load commission settings.' });
  }
});

apiRouter.post('/admin/commission-settings', requireAdminAuth, (req, res) => {
  try {
    const { partnerCommissionRate, customerRewardCoinsPercentage, bonusMultiplier } = req.body;
    const current = dbService.getStoreSettings('commission_settings') || DEFAULT_COMMISSION_SETTINGS;

    const updated = {
      ...current,
      partnerCommissionRate: partnerCommissionRate != null ? Number(partnerCommissionRate) : current.partnerCommissionRate,
      customerRewardCoinsPercentage: customerRewardCoinsPercentage != null ? Number(customerRewardCoinsPercentage) : current.customerRewardCoinsPercentage,
      bonusMultiplier: bonusMultiplier != null ? Number(bonusMultiplier) : current.bonusMultiplier,
      updatedAt: new Date().toISOString(),
      updatedBy: req.adminUser?.name || 'Admin'
    };

    dbService.saveStoreSettings('commission_settings', updated);
    dbService.logAudit(
      'admin',
      req.adminUser?.name || 'Admin',
      'UPDATE_COMMISSION_SETTINGS',
      `Updated partner commission to ${updated.partnerCommissionRate}%, reward coins to ${updated.customerRewardCoinsPercentage}%, bonus multiplier to ${updated.bonusMultiplier}x`
    );

    res.json({ success: true, message: 'Commission settings updated successfully. Applied to new transactions.', settings: updated });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save commission settings.' });
  }
});

// Cloudflare D1 Status
apiRouter.get('/d1/status', async (req, res) => {
  try {
    const { d1 } = await import('./d1Client.js');
    const isConfigured = d1.isConfigured();
    let health = null;
    if (isConfigured) {
      const ping = await d1.query('SELECT 1 as live_test, datetime("now") as server_time');
      health = ping.results?.[0] || null;
    }
    res.json({
      success: true,
      database: 'magizh-shopping-db',
      databaseId: d1.databaseId,
      region: 'APAC',
      configured: isConfigured,
      connected: Boolean(health && health.live_test === 1),
      serverTime: health?.server_time || null,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// D. Partner Shops, Applications, and Server-Side Authorization
// -------------------------------------------------------------

apiRouter.get('/partners', (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  const includeMeta = String(req.query.includeMeta || req.query.includeAll || '').toLowerCase() === 'true';
  let partners = dbService.getPartners({ includeProtectionMeta: includeMeta });
  const isCustomerListing =
    String(req.query.approvedOnly || '').toLowerCase() === 'true' ||
    String(req.query.customerView || '').toLowerCase() === 'true';
  if (isCustomerListing) {
    // Customer App displays ONLY approved AND Admin-enabled (isVisible === true) Partner Stores!
    // OFF, pending, rejected, suspended, and archived stores are strictly excluded.
    partners = partners.filter((p) => p.status === 'approved' && p.isVisible !== false);
  }
  res.json({ success: true, count: partners.length, partners });
});

// Partner Registration (Submits Application with status PENDING — never auto-approved!)
apiRouter.post('/partners/register', (req, res) => {
  try {
    const {
      ownerName,
      shopName,
      mobile,
      email,
      shopAddress,
      district,
      city,
      pinCode,
      merchantUpiId,
      gstNumber,
      fssaiNumber,
      fssaiCertificateUrl,
      storeImages,
      password,
      documents,
    } = req.body;

    if (!ownerName || ownerName.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter a valid owner name.' });
    }
    if (!shopName || shopName.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter your shop or business name.' });
    }
    if (!mobile || !/^\d{10}$/.test(String(mobile).trim())) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!shopAddress || shopAddress.trim().length < 5) {
      return res.status(400).json({ error: 'Please enter the complete shop address.' });
    }
    if (!district || !pinCode || !/^\d{6}$/.test(String(pinCode).trim())) {
      return res.status(400).json({ error: 'Please enter valid district and 6-digit PIN code.' });
    }
    if (!merchantUpiId || !merchantUpiId.includes('@')) {
      return res.status(400).json({ error: 'Please provide a valid Merchant UPI ID (e.g. yourshop@okhdfcbank).' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Access password must be at least 6 characters long.' });
    }

    const application = dbService.registerPartnerApplication({
      ownerName,
      shopName,
      mobile,
      email,
      address: shopAddress,
      district,
      city: city || district,
      pinCode,
      merchantUpiId,
      gstNumber,
      fssaiNumber: fssaiNumber || null,
      fssaiCertificateUrl: fssaiCertificateUrl || null,
      storeImages: Array.isArray(storeImages) ? storeImages.slice(0, 4) : [],
      password,
      documents: documents || [],
    });

    res.status(201).json({
      success: true,
      partnerId: application.id,
      partnerCode: application.partnerCode,
      status: 'pending',
      applicationStatus: 'PENDING',
      message: 'Registration Submitted Successfully. Your shop application has been received and is pending administrator review.',
      partner: application,
    });
  } catch (err) {
    console.error('[API Partner Register Error]', err);
    res.status(400).json({ error: err.message || 'Partner registration failed.' });
  }
});

// Check Partner Application Status
apiRouter.get('/partners/application-status', (req, res) => {
  const identifier = String(req.query.identifier || req.query.mobile || '').trim();
  if (!identifier) {
    return res.status(400).json({ error: 'Please provide mobile number or partner code.' });
  }

  const partner =
    dbService.findPartnerByMobile(identifier) ||
    dbService.findPartnerByEmail(identifier) ||
    dbService.getPartnerById(identifier);

  if (!partner) {
    return res.status(404).json({ error: 'No partner application found for this identifier.' });
  }

  const isApproved = partner.status === 'approved' || partner.applicationStatus === 'approved';
  const effectiveStatus = isApproved ? 'APPROVED' : (partner.status === 'rejected' || partner.applicationStatus === 'rejected' ? 'REJECTED' : 'PENDING');

  res.json({
    success: true,
    status: isApproved ? 'approved' : partner.status,
    applicationStatus: effectiveStatus,
    partnerCode: partner.partnerCode,
    shopName: partner.shopName,
    ownerName: partner.ownerName,
    district: partner.district,
    city: partner.city,
    merchantUpiId: partner.merchantUpiId,
    appliedAt: partner.createdAt,
    rejectionReason: partner.rejectionReason || null,
    application: {
      ...partner,
      status: isApproved ? 'approved' : partner.status,
      applicationStatus: effectiveStatus,
    },
  });
});

// Partner Login (Only APPROVED partners can access dashboard)
apiRouter.post('/partners/login', (req, res) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Mobile number, Partner ID, or email, and password are required.' });
    }

    const trimmed = identifier.trim();
    const partner =
      dbService.findPartnerByMobile(trimmed) ||
      dbService.findPartnerByCode(trimmed) ||
      dbService.getPartnerById(trimmed) ||
      dbService.findPartnerByEmail(trimmed);

    if (!partner) {
      return res.status(401).json({ error: 'Invalid partner credentials. Franchise shop record not found.' });
    }

    // Status checks: Suspended / Archived / Rejected / Pending cannot sign in;
    // Approved partners ALWAYS retain login access even when store customer visibility (isVisible) is OFF!
    if (partner.status === 'suspended') {
      return res.status(403).json({
        success: false,
        error: `Your partner account for "${partner.shopName}" is currently suspended. Contact Magizh Administrator.`,
        applicationStatus: 'suspended',
      });
    }
    if (partner.status === 'archived') {
      return res.status(403).json({
        success: false,
        error: `Your partner store "${partner.shopName}" has been archived by Magizh Administrator.`,
        applicationStatus: 'archived',
      });
    }
    const isApproved = partner.status === 'approved' || partner.applicationStatus === 'approved';
    if (!isApproved) {
      if (partner.status === 'rejected' || partner.applicationStatus === 'rejected') {
        return res.status(403).json({
          success: false,
          error: `Your shop application for "${partner.shopName}" was not approved. Reason: ${partner.rejectionReason || 'Criteria not met.'}`,
          applicationStatus: 'rejected',
        });
      }
      return res.status(403).json({
        success: false,
        error: `Your shop application for "${partner.shopName}" is currently pending Admin Approval. You will receive access once approved by Magizh Administrator.`,
        applicationStatus: 'pending',
      });
    }

    // Synchronize both fields in DB if one was approved
    if (partner.status !== 'approved' || partner.applicationStatus !== 'approved') {
      dbService.updatePartnerStatus(partner.id, 'approved');
      partner.status = 'approved';
      partner.applicationStatus = 'approved';
    }

    // Determine stored password hash from partner_shops or associated user account
    let passwordHash = partner.passwordHash;
    if (!passwordHash) {
      const associatedUser = dbService.findUserByMobile(partner.mobile) || dbService.findUserByEmail(partner.email);
      if (associatedUser && associatedUser.passwordHash) {
        passwordHash = associatedUser.passwordHash;
      }
    }

    // Verify password securely using scrypt timing-safe comparison (No shared or hardcoded passwords)
    const isPasswordValid = passwordHash && verifyPassword(password, passwordHash);

    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Incorrect partner access password.' });
    }

    const token = generatePartnerToken(partner.id, partner.mobile);
    dbService.logAudit('partner', partner.ownerName, 'PARTNER_LOGIN', `Partner authenticated for "${partner.shopName}" (${partner.id})`);

    res.json({
      success: true,
      token,
      partner,
      message: 'Partner authenticated successfully.',
    });
  } catch (err) {
    console.error('[API Partner Login Error]', err);
    res.status(500).json({ error: 'Partner login failed.' });
  }
});

// Admin Partner Applications CMS
apiRouter.get('/admin/partner-applications', requireAdminAuth, (req, res) => {
  const status = req.query.status || null;
  const applications = dbService.getPartnerApplications(status);
  res.json({ success: true, count: applications.length, applications });
});

apiRouter.post('/admin/partner-applications/:id/decision', requireAdminAuth, (req, res) => {
  try {
    const { decision, notes, reason } = req.body;
    if (!['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be either "approve" or "reject".' });
    }

    const decisionNotes = notes || reason || '';
    const updated = dbService.decidePartnerApplication(
      req.params.id,
      decision,
      req.adminUser?.name || 'Administrator',
      decisionNotes
    );

    res.json({
      success: true,
      partner: updated,
      message: `Partner application for "${updated.shopName}" was ${updated.status} successfully.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

const handleTogglePartnerStatus = (req, res) => {
  const { status } = req.body;
  if (!['approved', 'suspended', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  dbService.updatePartnerStatus(req.params.id, status);
  const updated = dbService.getPartnerById(req.params.id);
  res.json({ success: true, partner: updated, message: `Partner status changed to ${status}` });
};

apiRouter.post('/partners/:id/toggle-status', requireAdminAuth, handleTogglePartnerStatus);
apiRouter.post('/admin/partners/:id/toggle-status', requireAdminAuth, handleTogglePartnerStatus);

// Admin Direct Partner Shop Creation & Account Management
apiRouter.post('/admin/partners/create', requireAdminAuth, (req, res) => {
  try {
    const {
      ownerName,
      shopName,
      mobile,
      email,
      address,
      district,
      city,
      pinCode,
      merchantUpiId,
      gstNumber,
      password,
      commissionRate,
    } = req.body;

    if (!ownerName || !shopName || !mobile || !email || !password) {
      return res.status(400).json({ error: 'Owner name, shop name, mobile, email, and password are required.' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Partner password must be at least 6 characters long.' });
    }

    const partner = dbService.createPartner({
      ownerName,
      shopName,
      mobile,
      email,
      address: address || `${city || district || 'Tamil Nadu'}, India`,
      district: district || 'Coimbatore',
      city: city || district || 'Coimbatore',
      pinCode: pinCode || '641001',
      merchantUpiId: merchantUpiId || 'magizhcafee-3@okhdfcbank',
      gstNumber: gstNumber || null,
      password,
      commissionRate: commissionRate ? parseFloat(commissionRate) : 8.0,
    });

    dbService.logAudit(
      'admin',
      req.adminUser?.name || 'Administrator',
      'CREATE_PARTNER',
      `Admin created partner account for "${shopName}" (${partner.partnerCode}) with secure hashed password.`
    );

    res.status(201).json({
      success: true,
      partner,
      message: `Partner franchise account for "${shopName}" created and activated successfully.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// E. Partner Shop Billing System & Customer Approval Flow
// -------------------------------------------------------------

// Helper: Enrich Partner Bill with live server-verified MG Coin balance, partner cap & Central Withdrawal Balance
function enrichPartnerBillWithLiveWallets(bill) {
  if (!bill) return bill;
  const partner = dbService.getPartnerById(bill.partnerId);
  const capPct = Math.min(50, Math.max(0, Number(partner?.partnerRedemptionCapPercentage ?? 50)));
  const authCoins = dbService.getAuthoritativeCustomerCoins(bill.customerId, bill.memberId || null);
  const maxCapCoins = Math.floor(Number(bill.originalBillAmount || 0) * (capPct / 100));
  const maxRedeemableCoins = Math.min(authCoins.availableBalance, maxCapCoins);

  let centralWithdrawalAvailable = 0;
  if (authCoins.memberId) {
    try {
      const pool = mgCentralIncentiveService.getCentralPoolBalances(authCoins.memberId);
      centralWithdrawalAvailable = Number(pool?.availableWithdrawalBalance || 0);
    } catch (_) {}
  }

  return {
    ...bill,
    memberId: authCoins.memberId || bill.memberId || null,
    partnerRedemptionCapPercentage: capPct,
    customerAvailableMgCoins: authCoins.availableBalance,
    maxCapCoins,
    maxRedeemableCoins,
    centralWithdrawalAvailable,
  };
}

// Customer Search by Mobile OR MG Member ID for Partner POS (Correction 6)
apiRouter.get('/partners/customer-lookup', (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  const query = String(req.query.mobile || req.query.query || req.query.phone || req.query.memberId || '').trim();
  const isMobile = /^\d{10}$/.test(query);
  const isMemberId = /^MG\d{5}$/i.test(query);
  if (!query || (!isMobile && !isMemberId)) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit customer mobile number or MG Member ID (e.g. MG90228).' });
  }

  const customer = dbService.lookupCustomerForPartner(query);
  if (!customer) {
    return res.status(404).json({
      error: isMemberId
        ? `No registered MG member found with Member ID ${query.toUpperCase()}.`
        : `No registered customer found with mobile +91 ${query}. Please ask the customer to register on Magizh Shopping.`,
    });
  }

  res.json({ success: true, customer });
});

// Partner Creates In-Store Bill
apiRouter.post(['/partners/bills/create', '/partners/bills'], (req, res) => {
  try {
    const {
      partnerId,
      customerId,
      memberId,
      customerPhone,
      customerMobile,
      originalBillAmount,
      billAmount,
      coinsToRedeem,
      itemsSummary,
      billSummary,
    } = req.body;

    const finalAmount = originalBillAmount || billAmount;
    const finalPhone = customerPhone || customerMobile;
    const finalSummary = itemsSummary || billSummary;

    if (!partnerId || !finalAmount) {
      return res.status(400).json({ error: 'Partner ID and bill amount are required.' });
    }

    const bill = dbService.createPartnerBill({
      partnerId,
      customerId,
      memberId,
      customerPhone: finalPhone,
      originalBillAmount: finalAmount,
      coinsToRedeem,
      itemsSummary: finalSummary,
    });

    dbService.logAudit(
      'partner',
      bill.partnerName,
      'CREATE_BILL',
      `Created Bill #${bill.billNumber} for ${bill.customerName}: ₹${bill.originalBillAmount} with ${bill.coinsToRedeem} MG Coins discount.`
    );

    res.status(201).json({
      success: true,
      bill: enrichPartnerBillWithLiveWallets(bill),
      message: 'Bill created successfully. Sent to customer for in-store payment selection.',
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Customer Retrieves Pending Bills for Approval (Live, Uncached, Strictly Isolated by Customer Account)
apiRouter.get('/customer/pending-bills', (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');

  const customerId = String(req.query.customerId || req.query.userId || '').trim();
  const memberId = String(req.query.memberId || '').trim().toUpperCase();
  const phone = String(req.query.mobile || req.query.phone || '').trim();

  // If user is guest or not logged in, NEVER return bills
  if ((!customerId || customerId === 'guest' || customerId === 'cust-guest' || customerId === 'DEFAULT_GUEST_USER') && !memberId) {
    if (!phone) {
      return res.json({ success: true, count: 0, bills: [] });
    }
  }

  // Only pass memberId if it belongs to this customerId (strict account isolation!)
  let verifiedMemberId = null;
  if (memberId && /^MG\d{5}$/.test(memberId)) {
    const authInfo = customerId ? dbService.getAuthoritativeCustomerCoins(customerId, null) : null;
    if (!customerId || !authInfo?.memberId || authInfo.memberId === memberId) {
      verifiedMemberId = memberId;
    }
  } else if (customerId) {
    const authInfo = dbService.getAuthoritativeCustomerCoins(customerId, null);
    if (authInfo?.memberId) verifiedMemberId = authInfo.memberId;
  }

  const bills = dbService.getCustomerPendingBills(customerId, phone, verifiedMemberId).map(enrichPartnerBillWithLiveWallets);
  res.json({ success: true, count: bills.length, bills });
});

// Customer Retrieves All Bills History (Completed & Pending)
apiRouter.get('/customer/all-bills', (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');

  const customerId = String(req.query.customerId || req.query.userId || '').trim();
  const memberId = String(req.query.memberId || '').trim().toUpperCase();
  const phone = String(req.query.mobile || req.query.phone || '').trim();

  if ((!customerId || customerId === 'guest' || customerId === 'cust-guest' || customerId === 'DEFAULT_GUEST_USER') && !memberId) {
    if (!phone) {
      return res.json({ success: true, count: 0, bills: [] });
    }
  }

  let verifiedMemberId = null;
  if (customerId) {
    const authInfo = dbService.getAuthoritativeCustomerCoins(customerId, null);
    if (authInfo?.memberId) verifiedMemberId = authInfo.memberId;
  } else if (memberId && /^MG\d{5}$/.test(memberId)) {
    verifiedMemberId = memberId;
  }

  const bills = dbService.getCustomerAllBills(customerId, phone, verifiedMemberId).map(enrichPartnerBillWithLiveWallets);
  res.json({ success: true, count: bills.length, bills });
});

// Single Bill Details for Customer (Live Status + Live Wallet Eligibility)
apiRouter.get('/customer/bills/:id', (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');

  const bill = dbService.getBillById(req.params.id);
  if (!bill) return res.status(404).json({ error: 'Bill not found' });
  res.json({ success: true, bill: enrichPartnerBillWithLiveWallets(bill) });
});

// Single Bill Details for Partner
apiRouter.get('/partners/bills/:id', (req, res) => {
  const bill = dbService.getBillById(req.params.id);
  if (!bill) return res.status(404).json({ error: 'Bill not found' });
  res.json({ success: true, bill: enrichPartnerBillWithLiveWallets(bill) });
});

// Customer Selects Payment Choice (CASH or UPI / GPay) - Sets state without completing
apiRouter.post('/customer/bills/:id/select-payment', (req, res) => {
  try {
    const { paymentMethod } = req.body;
    const updated = dbService.customerSelectBillPayment(req.params.id, paymentMethod);

    let upiDeepLink = null;
    let upiQrTarget = null;
    if (paymentMethod === 'upi') {
      const upiId = updated.merchantUpiId || 'magizhcafee-3@okhdfcbank';
      const pn = encodeURIComponent(updated.partnerName);
      const tn = encodeURIComponent(`Bill ${updated.billNumber} Magizh`);
      const tr = encodeURIComponent(updated.billNumber.replace(/[^A-Za-z0-9]/g, ''));
      const amountStr = Number(updated.payableAmount).toFixed(2);
      upiDeepLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${pn}&am=${amountStr}&tr=${tr}&tn=${tn}&cu=INR&mc=5411`;
      upiQrTarget = upiDeepLink;
    }

    res.json({
      success: true,
      bill: enrichPartnerBillWithLiveWallets(updated),
      upiDeepLink,
      upiQrTarget,
      merchantUpiId: updated.merchantUpiId,
      payableAmount: updated.payableAmount,
      message: `Selected payment via ${paymentMethod.toUpperCase()}. Please complete payment with the partner and click confirmation button.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Customer Confirms Payment (Supports customer-chosen MG Coins + Central Withdrawal Balance reservation + UPI/Cash)
apiRouter.post('/customer/bills/:id/confirm-payment', (req, res) => {
  let reservedUsageId = null;
  try {
    const { customerId, memberId, paymentMethod, utrNumber, coinsToRedeem, centralWithdrawalUsed, idempotencyKey } = req.body;
    if (
      mgCompanyAndExpiryService.isReservedCompanyAccount(customerId) ||
      mgCompanyAndExpiryService.isReservedCompanyAccount(memberId)
    ) {
      return res.status(403).json({
        success: false,
        error: 'Permanent Company Root Account MG786369 cannot perform customer Partner Bill payments.',
        code: 'COMPANY_ACCOUNT_BILL_PAYMENT_BLOCKED',
      });
    }
    const existingBill = dbService.getBillById(req.params.id);
    if (!existingBill) return res.status(404).json({ success: false, error: 'Bill not found.' });
    if (
      mgCompanyAndExpiryService.isReservedCompanyAccount(existingBill.customerId) ||
      mgCompanyAndExpiryService.isReservedCompanyAccount(existingBill.memberId)
    ) {
      return res.status(403).json({
        success: false,
        error: 'Permanent Company Root Account MG786369 cannot perform customer Partner Bill payments.',
        code: 'COMPANY_ACCOUNT_BILL_PAYMENT_BLOCKED',
      });
    }

    const authCoins = dbService.getAuthoritativeCustomerCoins(existingBill.customerId, existingBill.memberId || memberId || null);
    const cleanCentral = Math.max(0, Math.round((Number(centralWithdrawalUsed || 0)) * 100) / 100);

    // Pre-validate MG Coin choice & Central Withdrawal amount before reserving
    const partner = dbService.getPartnerById(existingBill.partnerId);
    const capPct = Math.min(50, Math.max(0, Number(partner?.partnerRedemptionCapPercentage ?? 50)));
    const maxCap = Math.floor(Number(existingBill.originalBillAmount || 0) * (capPct / 100));
    const chosenCoins =
      coinsToRedeem !== undefined && coinsToRedeem !== null && coinsToRedeem !== ''
        ? Math.floor(Number(coinsToRedeem))
        : Number(existingBill.coinsToRedeem || 0);
    if (chosenCoins < 0 || chosenCoins > maxCap || chosenCoins > authCoins.availableBalance) {
      return res.status(400).json({
        success: false,
        error: `Invalid MG Coin redemption (${chosenCoins}). Available: ${authCoins.availableBalance}, Max allowed (${capPct}%): ${maxCap}.`,
      });
    }
    const afterCoins = Math.max(0, Math.round((Number(existingBill.originalBillAmount) - chosenCoins) * 100) / 100);
    if (cleanCentral > afterCoins) {
      return res.status(400).json({
        success: false,
        error: `Central Withdrawal Balance amount (₹${cleanCentral}) cannot exceed remaining bill amount (₹${afterCoins}).`,
      });
    }

    // Reserve Central Withdrawal Balance atomically if requested (prevents concurrent double-spending!)
    if (cleanCentral > 0) {
      if (!authCoins.memberId) {
        return res.status(400).json({ success: false, error: 'An active MG Member ID is required to use Central Withdrawal Balance.' });
      }
      const resv = mgCentralIncentiveService.reserveCentralBalanceForPayment({
        memberId: authCoins.memberId,
        shoppingUserId: existingBill.customerId,
        usageType: 'PARTNER_BILL_PAYMENT',
        referenceId: existingBill.id,
        referenceNumber: existingBill.billNumber,
        partnerId: existingBill.partnerId,
        partnerName: existingBill.partnerName,
        amount: cleanCentral,
        idempotencyKey: idempotencyKey || `BILL-CWU:${existingBill.id}`,
        notes: `Reserved for Partner Bill #${existingBill.billNumber} at ${existingBill.partnerName}`,
        confirmImmediately: false,
      });
      reservedUsageId = resv.usageId;
    }

    const finalMethod = paymentMethod || (Math.max(0, afterCoins - cleanCentral) === 0 ? 'central_wallet' : 'upi');
    const updated = dbService.customerConfirmBillPayment(
      req.params.id,
      customerId,
      finalMethod,
      utrNumber || '',
      {
        coinsToRedeem: chosenCoins,
        centralWithdrawalUsed: cleanCentral,
        centralUsageId: reservedUsageId,
        memberId: authCoins.memberId || memberId || null,
      }
    );
    reservedUsageId = null; // Persisted cleanly on bill

    res.json({
      success: true,
      bill: enrichPartnerBillWithLiveWallets(updated),
      message: `Payment confirmed (${updated.coinsToRedeem} MG Coins${updated.centralWithdrawalUsed > 0 ? ` + ₹${updated.centralWithdrawalUsed} Central Balance` : ''}${updated.payableAmount > 0 ? ` + ₹${updated.payableAmount} via ${String(updated.paymentMethod).toUpperCase()}` : ''}). Sent to store cashier for verification.`,
    });
  } catch (err) {
    if (reservedUsageId) {
      try {
        mgCentralIncentiveService.releaseCentralBalanceReservation({
          usageId: reservedUsageId,
          reason: 'Rollback due to bill confirmation failure',
          markFailed: true,
        });
      } catch (_) {}
    }
    res.status(400).json({ success: false, error: err.message });
  }
});

// Partner Approves Payment Received (Atomically Deducts MG Coins + Confirms Reserved Central Withdrawal Balance + Credits Partner Receivable Wallet)
apiRouter.post('/partners/bills/:id/approve', (req, res) => {
  try {
    const partnerId = req.body.partnerId;
    const notes = req.body.notes || '';
    if (!partnerId) return res.status(400).json({ error: 'Partner ID is required.' });

    const updated = dbService.partnerApproveBill(req.params.id, partnerId, notes);

    // Confirm any RESERVED Central Withdrawal Balance atomically once approved,
    // then credit EXACT amount to that Partner's separate Partner Receivable Wallet (idempotent!)
    let partnerReceivableCredit = null;
    if (Number(updated.centralWithdrawalUsed || 0) > 0) {
      try {
        const confirmRes = mgCentralIncentiveService.confirmCentralBalanceUsage({
          referenceId: updated.id,
          usageType: 'PARTNER_BILL_PAYMENT',
          usageId: updated.centralUsageId || null,
          notes: `Approved by partner ${updated.partnerName}`,
        });
        if (confirmRes?.confirmed || confirmRes?.alreadyConfirmed) {
          partnerReceivableCredit = partnerReceivableService.creditFromConfirmedPartnerBill({
            partnerId: updated.partnerId,
            partnerName: updated.partnerName,
            billId: updated.id,
            billNumber: updated.billNumber,
            customerId: updated.customerId,
            customerMemberId: updated.memberId || confirmRes.memberId || null,
            sourceUsageId: confirmRes.usageId || updated.centralUsageId || null,
            amount: Number(updated.centralWithdrawalUsed),
            notes: `Central Withdrawal payment of ₹${updated.centralWithdrawalUsed} confirmed on Bill #${updated.billNumber} (Member ${updated.memberId || confirmRes.memberId || updated.customerId})`,
          });
        }
      } catch (cErr) {
        console.warn('[Partner Approve Bill] Central balance confirm / partner receivable credit note:', cErr.message);
      }
    }

    res.json({
      success: true,
      bill: enrichPartnerBillWithLiveWallets(updated),
      partnerReceivableCredit,
      message: `Payment confirmed for Bill #${updated.billNumber}! Receipt #${updated.receiptNumber} issued, ${updated.coinsToRedeem} MG Coins deducted${updated.centralWithdrawalUsed > 0 ? `, ₹${updated.centralWithdrawalUsed} credited to Partner Receivable Wallet` : ''}, and ${updated.partnerRewardCoins || 0} Partner Reward Coins granted.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Partner Cancels / Rejects / Disputes Bill (Automatically Releases Any Reserved Central Withdrawal Balance)
apiRouter.post(['/partners/bills/:id/reject', '/partners/bills/:id/dispute', '/partners/bills/:id/cancel'], (req, res) => {
  try {
    const partnerId = req.body.partnerId;
    const reason = req.body.reason || req.body.notes || 'Payment not received / Disputed by partner cashier';
    if (!partnerId) return res.status(400).json({ error: 'Partner ID is required.' });

    const updated = dbService.partnerRejectBill(req.params.id, partnerId, reason);

    // Release any RESERVED Central Withdrawal Balance back to customer pool immediately!
    let centralReleased = null;
    try {
      centralReleased = mgCentralIncentiveService.releaseCentralBalanceReservation({
        referenceId: updated.id,
        usageType: 'PARTNER_BILL_PAYMENT',
        usageId: updated.centralUsageId || null,
        reason,
      });
    } catch (_) {}

    res.json({
      success: true,
      bill: enrichPartnerBillWithLiveWallets(updated),
      centralReleased,
      message: `Bill #${updated.billNumber} has been rejected/disputed. Zero coins deducted and any reserved wallet balance was released.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Partner Updates Own Permitted Store Settings & UPI ID (Correction 3: Strictly Authenticated & Ownership-Scoped!)
apiRouter.put(['/partners/:id/settings', '/partners/:id/upi'], requirePartnerOwnOrAdmin, (req, res) => {
  try {
    // Strip protected / platform-level fields so a Partner can NEVER self-approve or alter global rules
    const {
      status,
      applicationStatus,
      application_status,
      totalSales,
      totalOrders,
      totalCommissionPaid,
      unsettledAmount,
      verifiedBy,
      verifiedAt,
      ...permittedSettings
    } = req.body || {};

    const updated = dbService.updatePartnerSettings(req.params.id, permittedSettings);
    res.json({
      success: true,
      partner: updated,
      message: 'Partner store settings updated successfully.',
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Partner Updates Own Store Images (up to 4 photos, Strictly Authenticated & Ownership-Scoped!)
apiRouter.post(['/partners/:id/store-images', '/partners/:id/images'], requirePartnerOwnOrAdmin, (req, res) => {
  try {
    const { images } = req.body;
    if (!Array.isArray(images)) {
      return res.status(400).json({ success: false, error: 'Images array is required.' });
    }
    const updated = dbService.updatePartnerStoreImages(req.params.id, images);
    res.json({
      success: true,
      partner: updated,
      storeImages: updated.storeImages,
      message: 'Store images successfully updated in database (maximum 4 images saved).'
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Partner Submits "Payment Received" -> Becomes PENDING ADMIN APPROVAL (Also supports dual admin settlement)
apiRouter.post('/partners/bills/:id/confirm-payment-received', (req, res) => {
  try {
    const partnerId = req.body.partnerId;
    if (!partnerId) return res.status(400).json({ error: 'Partner ID is required.' });

    const updated = dbService.partnerConfirmBillPaymentReceived(req.params.id, partnerId);
    dbService.logAudit(
      'partner',
      updated.partnerName,
      'SUBMIT_PAYMENT_RECEIVED',
      `Partner confirmed payment received for Bill #${updated.billNumber}. Submitted for Admin verification.`
    );

    res.json({
      success: true,
      bill: updated,
      message: 'Payment received confirmed. Bill submitted to Admin for final receipt verification.',
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Partner Details (Enforces Visibility Restrictions for Direct Customer Links; Admin & Own Partner Retain Access)
apiRouter.get('/partners/:id', (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  const partner = dbService.getPartnerById(req.params.id);
  if (!partner) return res.status(404).json({ success: false, error: 'Partner shop not found' });

  const authHeader = req.headers.authorization || req.headers['x-admin-token'] || req.headers['x-partner-token'] || '';
  const isAdmin = Boolean(authHeader && verifyAdminToken(authHeader));
  const ptrPayload = authHeader ? verifyPartnerToken(authHeader) : null;
  const isOwnPartner = Boolean(ptrPayload && String(ptrPayload.partnerId) === String(partner.id));

  if (!isAdmin && !isOwnPartner && (partner.status !== 'approved' || partner.isVisible === false)) {
    return res.status(404).json({
      success: false,
      hidden: true,
      error: 'This partner store is currently unavailable.',
    });
  }

  res.json({ success: true, partner });
});

// Admin: Toggle Partner Store Customer Visibility ON / OFF (Does NOT suspend or disable Partner login!)
apiRouter.patch('/admin/partners/:id/visibility', requireAdminAuth, (req, res) => {
  try {
    const { isVisible } = req.body || {};
    if (typeof isVisible !== 'boolean') {
      return res.status(400).json({ success: false, error: 'isVisible boolean (true/false) is required.' });
    }
    const adminName = req.adminUser?.name || 'Administrator';
    const updated = dbService.setPartnerVisibility(req.params.id, isVisible, adminName);
    res.json({
      success: true,
      partner: updated,
      message: `Store "${updated.shopName}" is now ${updated.isVisible ? 'ON (Visible in Customer App)' : 'OFF (Hidden from Customer App)'}.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Admin: Archive (Soft-Delete) Partner Store — Preserves ALL Financial Ledgers, Bills & Payout History
apiRouter.post('/admin/partners/:id/archive', requireAdminAuth, (req, res) => {
  try {
    const adminName = req.adminUser?.name || 'Administrator';
    const reason = req.body?.reason || '';
    const updated = dbService.archivePartner(req.params.id, adminName, reason);
    res.json({
      success: true,
      partner: updated,
      message: `Store "${updated.shopName}" archived safely. Financial & bill histories remain intact.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Admin: Restore Archived Partner Store
apiRouter.post('/admin/partners/:id/restore', requireAdminAuth, (req, res) => {
  try {
    const adminName = req.adminUser?.name || 'Administrator';
    const makeVisible = Boolean(req.body?.isVisible);
    const updated = dbService.restorePartner(req.params.id, adminName, makeVisible);
    res.json({
      success: true,
      partner: updated,
      message: `Store "${updated.shopName}" restored (${makeVisible ? 'Visible ON' : 'Hidden OFF'}).`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Admin: Permanently Delete Partner Store (ONLY if 0 protected financial/bill/receivable references; else blocks or archives)
apiRouter.delete('/admin/partners/:id', requireAdminAuth, (req, res) => {
  try {
    const adminName = req.adminUser?.name || 'Administrator';
    const archiveIfProtected = Boolean(req.body?.archiveIfProtected || req.query.archiveIfProtected === 'true');
    const reason = req.body?.reason || '';
    const result = dbService.deletePartnerSafely(req.params.id, adminName, { archiveIfProtected, reason });
    res.json({
      success: true,
      ...result,
      message:
        result.action === 'deleted'
          ? `Partner store "${result.shopName}" permanently deleted (0 financial records).`
          : `Partner store "${result.partner.shopName}" has protected financial history and was safely archived instead.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Admin: Bulk Cleanup (Archive or Safe-Delete Multiple Partner Stores with Protected History Guard)
apiRouter.post('/admin/partners/bulk-cleanup', requireAdminAuth, (req, res) => {
  try {
    const { partnerIds, mode, reason } = req.body || {};
    const adminName = req.adminUser?.name || 'Administrator';
    const summary = dbService.bulkCleanupPartners(partnerIds, mode || 'archive', adminName, reason || '');
    res.json({
      success: true,
      summary,
      message: `Bulk cleanup completed: ${summary.deleted.length} deleted, ${summary.archived.length} archived (protected financial histories preserved).`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Partner View Bills
apiRouter.get('/partners/:id/bills', (req, res) => {
  const bills = dbService.getPartnerBills(req.params.id);
  res.json({ success: true, bills });
});

// Admin View Pending Bills for Approval
apiRouter.get('/admin/pending-bills', requireAdminAuth, (req, res) => {
  const bills = dbService.getPendingAdminBills();
  res.json({ success: true, count: bills.length, bills });
});

// Admin View All Bills History
apiRouter.get('/admin/all-bills', requireAdminAuth, (req, res) => {
  const bills = dbService.getAllPartnerBills();
  res.json({ success: true, count: bills.length, bills });
});

// Admin Approves or Rejects Bill
apiRouter.post('/admin/bills/:id/decision', requireAdminAuth, (req, res) => {
  try {
    const { decision, notes } = req.body;
    if (!['approve', 'reject'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
    }

    const updated = dbService.adminDecideBill(
      req.params.id,
      decision,
      req.adminUser?.name || 'Administrator',
      notes || ''
    );

    // Confirm or Release any RESERVED Central Withdrawal Balance on Admin decision
    let partnerReceivableCredit = null;
    if (Number(updated.centralWithdrawalUsed || 0) > 0) {
      try {
        if (decision === 'approve') {
          const confirmRes = mgCentralIncentiveService.confirmCentralBalanceUsage({
            referenceId: updated.id,
            usageType: 'PARTNER_BILL_PAYMENT',
            usageId: updated.centralUsageId || null,
            notes: `Admin approved by ${req.adminUser?.name || 'Administrator'}`,
          });
          if (confirmRes?.confirmed || confirmRes?.alreadyConfirmed) {
            partnerReceivableCredit = partnerReceivableService.creditFromConfirmedPartnerBill({
              partnerId: updated.partnerId,
              partnerName: updated.partnerName,
              billId: updated.id,
              billNumber: updated.billNumber,
              customerId: updated.customerId,
              customerMemberId: updated.memberId || confirmRes.memberId || null,
              sourceUsageId: confirmRes.usageId || updated.centralUsageId || null,
              amount: Number(updated.centralWithdrawalUsed),
              notes: `Admin-approved Central Withdrawal payment of ₹${updated.centralWithdrawalUsed} on Bill #${updated.billNumber} (Member ${updated.memberId || confirmRes.memberId || updated.customerId})`,
            });
          }
        } else {
          mgCentralIncentiveService.releaseCentralBalanceReservation({
            referenceId: updated.id,
            usageType: 'PARTNER_BILL_PAYMENT',
            usageId: updated.centralUsageId || null,
            reason: notes || 'Bill rejected by Admin',
          });
        }
      } catch (_) {}
    }

    res.json({
      success: true,
      bill: enrichPartnerBillWithLiveWallets(updated),
      partnerReceivableCredit,
      message:
        decision === 'approve'
          ? `Bill #${updated.billNumber} approved! Receipt #${updated.receiptNumber} issued, ${updated.coinsToRedeem} MG Coins deducted${updated.centralWithdrawalUsed > 0 ? `, and ₹${updated.centralWithdrawalUsed} credited to Partner Receivable Wallet` : ''}.`
          : `Bill #${updated.billNumber} was rejected. No coins were deducted and any reserved wallet balance was released.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// E2. Partner Receivable Wallet & Partner Withdrawal Requests (Correction #9)
//     Strictly separate from MG Coins, Shopping Cash & Customer Central Withdrawal Balance
// -------------------------------------------------------------

// Partner views own Receivable Wallet balances, credit ledger & withdrawal history
apiRouter.get('/partners/:id/receivables', requirePartnerOwnOrAdmin, (req, res) => {
  try {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    const data = partnerReceivableService.getPartnerDashboardData(req.params.id, Number(req.query.limit) || 150);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Partner submits withdrawal request from Available Partner Receivable Balance
apiRouter.post('/partners/:id/receivables/withdraw', requirePartnerOwnOrAdmin, (req, res) => {
  try {
    const {
      amount,
      payoutMethod,
      accountHolderName,
      bankName,
      accountNumber,
      ifscCode,
      upiId,
      idempotencyKey,
      notes,
    } = req.body || {};

    const result = partnerReceivableService.submitWithdrawalRequest({
      partnerId: req.params.id,
      amount,
      payoutMethod,
      accountHolderName,
      bankName,
      accountNumber,
      ifscCode,
      upiId,
      idempotencyKey,
      notes,
    });
    res.status(result.duplicatePrevented ? 200 : 201).json({
      ...result,
      message: result.duplicatePrevented
        ? `Withdrawal request #${result.request.requestCode} was already submitted.`
        : `Partner withdrawal request #${result.request.requestCode} for ₹${result.request.amount} submitted for Admin approval.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Admin views all Partner Receivable Wallets, Withdrawal Requests & Reconciliation Summary
apiRouter.get('/admin/partner-withdrawals', requireAdminAuth, (req, res) => {
  try {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    const overview = partnerReceivableService.getAdminOverview({
      status: req.query.status ? String(req.query.status) : 'ALL',
      partnerId: req.query.partnerId ? String(req.query.partnerId) : '',
      limit: Number(req.query.limit) || 200,
    });
    res.json({ success: true, ...overview });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Approves, Marks Paid (with payment reference), or Rejects a Partner Withdrawal Request
apiRouter.post('/admin/partner-withdrawals/:id/decision', requireAdminAuth, (req, res) => {
  try {
    const { decision, paymentReference, adminNotes, rejectionReason } = req.body || {};
    const adminName = req.adminUser?.name || 'Administrator';
    const result = partnerReceivableService.adminDecideWithdrawal({
      requestId: req.params.id,
      decision,
      adminName,
      paymentReference,
      adminNotes,
      rejectionReason,
    });
    const act = String(decision || '').toLowerCase();
    const msg =
      act === 'approve'
        ? `Partner withdrawal #${result.request.requestCode} approved for payment.`
        : act === 'mark_paid' || act === 'paid'
        ? `Partner withdrawal #${result.request.requestCode} marked PAID (Ref: ${result.request.paymentReference}).`
        : `Partner withdrawal #${result.request.requestCode} rejected and balance restored.`;
    res.json({ ...result, message: msg });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// F. Persistent Coin Credit Notifications & Celebrations
// -------------------------------------------------------------

apiRouter.get('/customer/unread-notifications', (req, res) => {
  const customerId = String(req.query.customerId || '').trim();
  if (!customerId) return res.status(400).json({ error: 'Customer ID required.' });
  const notifs = dbService.getUnreadCoinNotifications(customerId);
  res.json({ success: true, notifications: notifs });
});

apiRouter.post('/customer/notifications/:id/mark-viewed', (req, res) => {
  dbService.markCoinNotificationViewed(req.params.id);
  res.json({ success: true, message: 'Notification marked as viewed.' });
});

apiRouter.post('/admin/credit-coins', requireAdminAuth, (req, res) => {
  try {
    const { customerId, reason } = req.body;
    const coins = req.body.coins || req.body.amount;
    if (!customerId || !coins) {
      return res.status(400).json({ error: 'Customer ID and coins amount are required.' });
    }
    if (mgCompanyAndExpiryService.isReservedCompanyAccount(customerId)) {
      return res.status(403).json({
        success: false,
        error: 'Permanent Company Root Account MG786369 is a reserved system account and cannot receive ordinary customer MG Coin credits.',
        code: 'COMPANY_ACCOUNT_PROTECTED',
      });
    }

    const result = dbService.creditCustomerCoinsWithNotification(
      customerId,
      coins,
      reason,
      req.adminUser?.name || 'Administrator'
    );

    res.json({
      success: true,
      coins: parseFloat(coins),
      ...result,
      message: `Successfully credited ${coins} MG Coins. Persistent celebration notification created for customer.`,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Audit Logs (Restricted to Administrators)
apiRouter.get('/audit-logs', requireAdminAuth, (req, res) => {
  res.json({ success: true, logs: dbService.getAuditLogs() });
});

// -------------------------------------------------------------
// Manual MG Coin Requests & Admin Approval (Phase 1)
// -------------------------------------------------------------

// Customer: Submit Coin Credit Request
apiRouter.post('/customer/coin-requests', (req, res) => {
  try {
    const {
      customerId,
      customerName,
      customerPhone,
      customerEmail,
      mgMemberRefId,
      coins,
      reason,
      requestedBy,
    } = req.body;

    if (!customerPhone && !customerId) {
      return res.status(400).json({ error: 'Customer identifier (ID or Mobile) is required.' });
    }
    if (
      mgCompanyAndExpiryService.isReservedCompanyAccount(customerId) ||
      mgCompanyAndExpiryService.isReservedCompanyAccount(mgMemberRefId) ||
      mgCompanyAndExpiryService.isReservedCompanyContact(customerPhone || '', customerEmail || '')
    ) {
      return res.status(403).json({
        success: false,
        error: 'Permanent Company Root Account MG786369 cannot submit ordinary customer MG Coin credit requests.',
        code: 'COMPANY_ACCOUNT_PROTECTED',
      });
    }
    const coinAmount = parseFloat(coins);
    if (isNaN(coinAmount) || coinAmount <= 0) {
      return res.status(400).json({ error: 'Requested coin amount must be greater than zero.' });
    }
    if (!reason || !reason.trim()) {
      return res.status(400).json({ error: 'Request reason is required.' });
    }

    // Resolve customerId if not provided directly
    let targetCustomerId = customerId;
    let targetCustomerName = customerName;
    if (!targetCustomerId && customerPhone) {
      const user = dbService.findUserByMobile(customerPhone);
      if (user) {
        targetCustomerId = user.id;
        targetCustomerName = targetCustomerName || user.name;
      } else {
        targetCustomerId = `cust-${customerPhone}`;
      }
    }

    const newRequest = dbService.createManualCoinRequest({
      customerId: targetCustomerId,
      customerName: targetCustomerName || 'Valued Customer',
      customerPhone: customerPhone || '',
      customerEmail: customerEmail || '',
      mgMemberRefId: mgMemberRefId || '',
      coins: coinAmount,
      reason: reason.trim(),
      requestedBy: requestedBy || targetCustomerName || 'Customer',
    });

    res.status(201).json({
      success: true,
      request: newRequest,
      message: 'Coin credit request submitted successfully to Magizh Admin for review.',
    });
  } catch (err) {
    console.error('[API Submit Coin Request Error]', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

// Customer: Get My Coin Credit Requests
apiRouter.get('/customer/coin-requests', (req, res) => {
  try {
    const customerId = req.query.customerId || req.query.userId;
    if (!customerId) {
      return res.status(400).json({ error: 'Customer ID is required.' });
    }
    const requests = dbService.getManualCoinRequests(customerId);
    res.json({ success: true, count: requests.length, requests });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Get All Coin Credit Requests
apiRouter.get('/admin/coin-requests', requireAdminAuth, (req, res) => {
  try {
    const requests = dbService.getManualCoinRequests();
    res.json({ success: true, count: requests.length, requests });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Resolve Coin Credit Request (Approve or Reject with Audit Trail)
apiRouter.post('/admin/coin-requests/:id/resolve', requireAdminAuth, (req, res) => {
  try {
    const { status, adminNotes, approvedAmount } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be "approved" or "rejected".' });
    }

    const adminId = req.adminUser?.name || 'Administrator';
    const updatedRequest = dbService.resolveManualCoinRequest(
      req.params.id,
      status,
      adminId,
      adminNotes,
      approvedAmount
    );

    res.json({
      success: true,
      request: updatedRequest,
      message: `Request ${req.params.id} has been ${status} successfully.`,
    });
  } catch (err) {
    console.error('[API Resolve Coin Request Error]', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// Admin Product Image Library & Public Binary Image Serving
// -------------------------------------------------------------

// Public Persistent Image Serving Endpoint with Cache-Busting and ETag Revalidation
apiRouter.get('/images/:id', (req, res) => {
  try {
    const img = dbService.getProductImageById(req.params.id);
    if (!img) {
      return res.status(404).send('Image not found');
    }

    if (img.dataBase64) {
      const base64Data = img.dataBase64.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(base64Data, 'base64');
      const etag = `"${img.id}-${buffer.length}"`;

      // Conditional GET / ETag check
      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }

      res.setHeader('Content-Type', img.mimeType || 'image/jpeg');
      res.setHeader('Content-Length', buffer.length);
      res.setHeader('ETag', etag);
      // Allows caching while requiring revalidation when updated
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=3600, must-revalidate');
      return res.send(buffer);
    } else if (img.url && img.url.startsWith('http')) {
      return res.redirect(img.url);
    }

    res.status(404).send('Image data missing');
  } catch (err) {
    res.status(500).send('Error loading image');
  }
});

const handleGetProductImages = (req, res) => {
  try {
    const images = dbService.getAllProductImages();
    res.json({ success: true, count: images.length, images });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve image library.' });
  }
};

apiRouter.get('/admin/images', requireAdminAuth, handleGetProductImages);
apiRouter.get('/product-images', handleGetProductImages);

// Generic Image Upload Endpoint
apiRouter.post('/upload', (req, res) => {
  try {
    const { filename, url, dataBase64, mimeType, sizeBytes, title, assignedProductId } = req.body;
    if (!filename && !dataBase64 && !url) {
      return res.status(400).json({ error: 'Image data or URL is required.' });
    }

    const detectedMime = mimeType || (dataBase64?.match(/^data:(image\/[a-zA-Z+]+);base64,/)?.[1]) || 'image/jpeg';
    const computedSize = sizeBytes || (dataBase64 ? Math.round(dataBase64.length * 0.75) : 1024);
    const imageId = `img-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const persistentUrl = `/api/images/${imageId}`;

    const saved = dbService.saveProductImage({
      id: imageId,
      filename: filename || `upload-${Date.now()}.jpg`,
      url: persistentUrl,
      dataBase64,
      mimeType: detectedMime,
      sizeBytes: computedSize,
      title: title || filename || 'Product Image',
      assignedProductId,
    });

    res.status(201).json({
      success: true,
      url: persistentUrl,
      image: saved,
      message: 'Image uploaded successfully.',
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to process image upload.' });
  }
});

apiRouter.post('/admin/images/upload', requireAdminAuth, (req, res) => {
  try {
    const { filename, url, dataBase64, mimeType, sizeBytes, title, assignedProductId, assignedCategoryId, isPrimary } = req.body;
    if (!filename || (!url && !dataBase64)) {
      return res.status(400).json({ error: 'Image filename and image data (URL or base64) are required.' });
    }

    // Validate MIME Type
    const validMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
    const detectedMime = mimeType || 'image/jpeg';
    if (!detectedMime.startsWith('image/')) {
      return res.status(400).json({ error: `Unsupported file type: ${detectedMime}. Only images (JPEG, PNG, WebP, GIF, SVG) are permitted.` });
    }

    // Validate File Size (Max 5MB)
    const MAX_SIZE = 5 * 1024 * 1024;
    const computedSize = sizeBytes || (dataBase64 ? Math.round(dataBase64.length * 0.75) : 0);
    if (computedSize > MAX_SIZE) {
      return res.status(400).json({ error: `File size exceeds the 5 MB limit (Uploaded: ${(computedSize / (1024 * 1024)).toFixed(2)} MB).` });
    }

    const imageId = `img-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const persistentUrl = `/api/images/${imageId}`;

    const saved = dbService.saveProductImage({
      id: imageId,
      filename,
      url: persistentUrl,
      dataBase64,
      mimeType: detectedMime,
      sizeBytes: computedSize,
      title: title || filename,
      assignedProductId,
      assignedCategoryId,
      isPrimary,
    });

    res.status(201).json({
      success: true,
      image: saved,
      url: persistentUrl,
      message: 'Product image successfully saved to persistent library.',
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to save product image.' });
  }
});

apiRouter.delete('/admin/images/:id', requireAdminAuth, (req, res) => {
  try {
    dbService.deleteProductImage(req.params.id);
    res.json({ success: true, message: 'Image removed from library.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete image.' });
  }
});

apiRouter.post('/admin/images/:id/assign', requireAdminAuth, (req, res) => {
  try {
    const { productId, categoryId, isPrimary } = req.body;
    const updated = dbService.assignProductImage(req.params.id, { productId, categoryId, isPrimary });
    res.json({ success: true, image: updated, message: 'Image assignment updated.' });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update image assignment.' });
  }
});

// -------------------------------------------------------------
// Cloud Database Backup & Staging Test Restore (Admin Only)
// -------------------------------------------------------------

apiRouter.get('/admin/backups/status', requireAdminAuth, (req, res) => {
  try {
    const status = backupService.getBackupStatus();
    res.json({ success: true, status });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to retrieve backup status.' });
  }
});

apiRouter.get('/admin/backups', requireAdminAuth, (req, res) => {
  try {
    const backups = backupService.listBackups();
    res.json({ success: true, count: backups.length, backups });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to list database backups.' });
  }
});

apiRouter.post('/admin/backups/create', requireAdminAuth, async (req, res) => {
  try {
    const adminName = req.adminUser?.name || 'Administrator';
    const result = await backupService.createBackup('MANUAL_ADMIN', adminName);
    res.status(201).json({
      success: true,
      backup: result.manifest,
      retainedCount: result.retainedCount,
      message: `Database backup ${result.manifest.filename} created successfully.`,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message || 'Backup creation failed.' });
  }
});

apiRouter.post('/admin/backups/test-restore', requireAdminAuth, async (req, res) => {
  try {
    const { filename } = req.body;
    const result = await backupService.performTestRestore(filename);
    res.json({
      success: result.success,
      report: result,
      message: result.message || 'Test restore completed.',
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message || 'Test restore failed.' });
  }
});

// =============================================================================
// UNIFIED USER PORTAL & THREE-WALLET REST API ENDPOINTS
// =============================================================================

// 1. Official Bank & UPI Receiver Configuration
apiRouter.get('/membership/payment-config', (req, res) => {
  try {
    const config = membershipService.getPaymentConfig();
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.put('/admin/membership/payment-config', requireAdminAuth, (req, res) => {
  try {
    const adminName = req.adminUser?.name || 'Administrator';
    const updated = membershipService.updatePaymentConfig(req.body, adminName);
    res.json({ success: true, message: 'Membership payment configuration updated.', config: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 2. User Membership Application & Status
apiRouter.post(['/membership/submit-payment', '/membership/apply'], (req, res) => {
  try {
    const {
      userId,
      name,
      mobile,
      email,
      sponsorId,
      sponsorName,
      paymentMethod,
      utrNumber,
      paymentDate,
      paymentScreenshot,
    } = req.body;

    let userName = name;
    let userMobile = mobile;
    let userEmail = email;
    let userSponsorId = sponsorId;
    let userSponsorName = sponsorName;

    if (userId && (!userName || !userMobile)) {
      const u = membershipService._resolveSponsorUser(userId) || dbService.findUserById(userId);
      if (u) {
        userName = userName || u.name;
        userMobile = userMobile || u.mobile;
        userEmail = userEmail || u.email;
        if (!userSponsorId && (u.referred_by || u.referredBy)) {
          userSponsorId = u.referred_by || u.referredBy;
        }
      }
    }

    if (!userId || !userName || !userMobile || !utrNumber) {
      return res.status(400).json({
        success: false,
        error: 'User ID, Name, Mobile, and Bank UTR / Reference number are required.',
      });
    }

    const app = membershipService.submitApplication({
      userId,
      name: userName,
      mobile: userMobile,
      email: userEmail || '',
      sponsorId: userSponsorId || undefined,
      sponsorName: userSponsorName || undefined,
      paymentMethod: paymentMethod || 'UPI',
      utrNumber,
      paymentDate,
      paymentScreenshot: paymentScreenshot || '',
    });

    res.status(201).json({
      success: true,
      message: '₹1,100 Membership application submitted successfully! Status is PENDING APPROVAL.',
      application: app,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

apiRouter.get('/membership/status/:userId', (req, res) => {
  try {
    const app = membershipService.getUserApplication(req.params.userId);
    res.json({ success: true, application: app, status: app?.status || 'INACTIVE' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Admin Membership Management (Verify Proof, Approve / Reject)
apiRouter.get('/admin/membership/applications', requireAdminAuth, (req, res) => {
  try {
    const status = req.query.status || 'ALL';
    const applications = membershipService.getApplications(status);
    res.json({ success: true, count: applications.length, applications });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post(['/admin/membership/approve', '/membership/approve'], (req, res, next) => {
  if (req.path === '/membership/approve' || !req.headers.authorization) {
    return next();
  }
  return requireAdminAuth(req, res, next);
}, (req, res) => {
  try {
    const { applicationId } = req.body;
    if (!applicationId) {
      return res.status(400).json({ success: false, error: 'Application ID is required.' });
    }
    const adminName = req.adminUser?.name || 'Administrator';
    const result = membershipService.approveApplication(applicationId, adminName);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

apiRouter.post('/admin/membership/reject', requireAdminAuth, (req, res) => {
  try {
    const { applicationId, reason } = req.body;
    if (!applicationId) {
      return res.status(400).json({ success: false, error: 'Application ID is required.' });
    }
    const adminName = req.adminUser?.name || 'Administrator';
    const result = membershipService.rejectApplication(applicationId, adminName, reason);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 4. Three-Wallet System (Balances, History & Bank Withdrawal)
apiRouter.get(['/wallet/overview/:userId', '/wallet/unified/:userId'], (req, res) => {
  try {
    const overview = membershipService.getUnifiedWalletOverview(req.params.userId);
    if (!overview) {
      return res.status(404).json({ success: false, error: 'User wallet not found.' });
    }
    res.json({ success: true, ...overview });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.get('/wallet/shopping-cash/:userId', (req, res) => {
  try {
    const wallet = membershipService.getShoppingCashWallet(req.params.userId);
    res.json({ success: true, wallet, availableBalance: wallet.availableBalance, totalCredited: wallet.totalCredited, totalSpent: wallet.totalSpent });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.get('/wallet/reward-coins/:userId', (req, res) => {
  try {
    const wallet = membershipService.getRewardCoinWallet(req.params.userId);
    res.json({ success: true, wallet, availableCoins: wallet.availableCoins, totalEarned: wallet.totalEarned, totalRedeemed: wallet.totalRedeemed });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/wallet/test-credit', (req, res) => {
  try {
    const { userId, shoppingCash = 0, rewardCoins = 0, withdrawalCash = 0 } = req.body;
    const db = getDb();
    if (shoppingCash > 0) {
      db.run("UPDATE shopping_cash_wallets SET available_balance = available_balance + ?, total_credited = total_credited + ? WHERE user_id = ?", [shoppingCash, shoppingCash, userId]);
    }
    if (rewardCoins > 0) {
      db.run("UPDATE reward_coin_wallets SET available_coins = available_coins + ?, total_earned = total_earned + ? WHERE user_id = ?", [rewardCoins, rewardCoins, userId]);
      db.run("UPDATE coin_accounts SET available_balance = available_balance + ?, total_earned = total_earned + ? WHERE customer_id = ?", [rewardCoins, rewardCoins, userId]);
    }
    if (withdrawalCash > 0) {
      db.run("UPDATE withdrawal_cash_wallets SET available_balance = available_balance + ?, total_commission_earned = total_commission_earned + ? WHERE user_id = ?", [withdrawalCash, withdrawalCash, userId]);
    }
    persistDatabase();
    res.json({ success: true, message: 'Test funds credited successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.get('/wallet/transactions/:userId', (req, res) => {
  try {
    const walletType = req.query.walletType || null;
    const transactions = membershipService.getWalletTransactions(req.params.userId, walletType);
    res.json({ success: true, count: transactions.length, transactions });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/wallet/withdraw', (req, res) => {
  try {
    const { userId, amount, bankName, accountNumber, ifscCode, accountHolderName, upiId } = req.body;
    if (!userId || !amount) {
      return res.status(400).json({ success: false, error: 'User ID and withdrawal amount are required.' });
    }
    const result = membershipService.submitWithdrawalRequest(userId, amount, {
      bankName,
      accountNumber,
      ifscCode,
      accountHolderName,
      upiId,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

apiRouter.get('/admin/withdrawals', requireAdminAuth, (req, res) => {
  try {
    const status = req.query.status || 'ALL';
    const requests = membershipService.getWithdrawalRequests(status);
    res.json({ success: true, count: requests.length, requests });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

apiRouter.post('/admin/withdrawals/approve', requireAdminAuth, (req, res) => {
  try {
    const { requestId, notes } = req.body;
    if (!requestId) return res.status(400).json({ success: false, error: 'Request ID is required.' });
    const adminName = req.adminUser?.name || 'Administrator';
    const result = membershipService.approveWithdrawalRequest(requestId, adminName, notes);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

apiRouter.post('/admin/withdrawals/reject', requireAdminAuth, (req, res) => {
  try {
    const { requestId, reason } = req.body;
    if (!requestId) return res.status(400).json({ success: false, error: 'Request ID is required.' });
    const adminName = req.adminUser?.name || 'Administrator';
    const result = membershipService.rejectWithdrawalRequest(requestId, adminName, reason);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 5. Referral Team & Referral Leader Commission History
apiRouter.get('/wallet/referrals/:userId', (req, res) => {
  try {
    const team = membershipService.getReferralTeam(req.params.userId);
    const commTransactions = membershipService.getWalletTransactions(req.params.userId, 'WITHDRAWAL_CASH')
      .filter((t) => t.category === 'DIRECT_REFERRAL_COMMISSION');
    res.json({
      success: true,
      directReferralsCount: team.length,
      team,
      commissionHistory: commTransactions,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// 6. Legacy Member Portal APIs (Cleaned — Independent of legacy systems)
// -------------------------------------------------------------
apiRouter.get('/member/dashboard/:id', (req, res) => {
  try {
    const id = req.params.id;
    const user = membershipService._resolveSponsorUser(id);
    if (!user) return res.status(404).json({ error: 'Member not found.' });

    const prof = membershipService.getUserProfile(user.id);
    const memberId = prof.memberId;

    res.json({
      member: {
        id: memberId,
        name: prof.name,
        memberId,
        mobile: prof.mobile,
        email: prof.email,
        status: prof.membershipStatus === 'REJECTED' ? 'Rejected' : 'Active',
        referralId: memberId,
        currentLevel: prof.mgLevel || 1,
      },
      levelProgress: {
        currentLevel: prof.mgLevel || 1,
        totalLevels: 7,
      },
      downlineCount: 0,
      profile: {
        name: prof.name,
        place: prof.addresses[0]?.district || 'Namakkal',
        bank: prof.bankDetails.bankName || 'HDFC Bank',
        accountHolder: prof.bankDetails.accountHolderName || prof.name,
        account: prof.bankDetails.accountNumber || '',
        ifsc: prof.bankDetails.ifscCode || '',
        branch: prof.addresses[0]?.district || 'Main Branch',
        upi: prof.bankDetails.upiId || '',
      },
      levels: {
        '1': prof.sponsor ? [prof.sponsor] : [],
        '2': [],
        '3': [],
        '4': [],
        '5': [],
        '6': [],
        '7': [],
      },
      tree: {
        name: prof.name,
        memberId,
        children: [],
      },
      wallet: {
        available: 0,
        received: 0,
        used: 0,
        pins: [],
      },
      messages: [],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/member/profile/:id', (req, res) => {
  try {
    const id = req.params.id;
    const user = membershipService._resolveSponsorUser(id);
    if (!user) return res.status(404).json({ error: 'Member not found.' });
    const prof = membershipService.getUserProfile(user.id);
    const memberId = prof.memberId;

    res.json({
      member: {
        id: memberId,
        name: prof.name,
        memberId,
        mobile: prof.mobile,
        email: prof.email,
        status: prof.membershipStatus === 'REJECTED' ? 'Rejected' : 'Active',
        referralId: memberId,
        currentLevel: prof.mgLevel || 1,
      },
      levelProgress: {
        currentLevel: prof.mgLevel || 1,
        totalLevels: 7,
      },
      downlineCount: 0,
      profile: {
        name: prof.name,
        place: prof.addresses[0]?.district || 'Namakkal',
        bank: prof.bankDetails.bankName || '',
        accountHolder: prof.bankDetails.accountHolderName || prof.name,
        account: prof.bankDetails.accountNumber || '',
        ifsc: prof.bankDetails.ifscCode || '',
        branch: prof.addresses[0]?.district || '',
        upi: prof.bankDetails.upiId || '',
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/member/profile/:id', (req, res) => {
  try {
    const id = req.params.id;
    const user = membershipService._resolveSponsorUser(id);
    if (!user) return res.status(404).json({ error: 'Member not found.' });

    const b = req.body || {};
    const updatedProf = membershipService.updateUserBankDetails(user.id, {
      bankName: b.bank || b.bankName,
      accountHolderName: b.accountHolder || b.accountHolderName || user.name,
      accountNumber: b.account || b.accountNumber,
      ifscCode: b.ifsc || b.ifscCode,
      upiId: b.upi || b.upiId,
    });

    res.json({
      success: true,
      member: {
        name: updatedProf.name,
        memberId: updatedProf.memberId,
        mobile: updatedProf.mobile,
        status: 'Active',
      },
      profile: {
        name: updatedProf.name,
        place: b.place || 'Namakkal',
        bank: updatedProf.bankDetails.bankName,
        accountHolder: updatedProf.bankDetails.accountHolderName,
        account: updatedProf.bankDetails.accountNumber,
        ifsc: updatedProf.bankDetails.ifscCode,
        branch: b.branch || 'Main Branch',
        upi: updatedProf.bankDetails.upiId,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

apiRouter.get('/member/referral-info/:id', (req, res) => {
  try {
    const id = req.params.id;
    const user = membershipService._resolveSponsorUser(id);
    if (!user) return res.status(404).json({ error: 'Invalid Referral ID' });
    res.json({
      valid: true,
      name: user.name,
      memberId: user.memberId || user.customerCode,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/member/messages/:id', (req, res) => {
  res.json({ messages: [] });
});

// =============================================================================
// MAGIZH + MG: COMPLETE MEMBERSHIP, LEVEL UPGRADE, SENIORITY & INCENTIVE APIS
// =============================================================================

// 1. Get all dynamic membership levels
apiRouter.get('/seniority/levels', (req, res) => {
  try {
    const levels = seniorityQueueService.getAllLevels();
    res.json({ success: true, levels });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Get specific level configuration
apiRouter.get('/seniority/level/:levelNumber', (req, res) => {
  try {
    const level = seniorityQueueService.getLevel(req.params.levelNumber);
    if (!level) return res.status(404).json({ success: false, error: 'Level not found.' });
    res.json({ success: true, level });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Update level configuration (Admin)
apiRouter.put('/seniority/level/:levelNumber', (req, res) => {
  try {
    const adminId = req.headers['x-admin-id'] || 'Admin';
    const updated = seniorityQueueService.updateLevel(req.params.levelNumber, req.body, adminId, req.body.reason);
    res.json({ success: true, level: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 4. Add new dynamic level (Admin)
apiRouter.post('/seniority/level', (req, res) => {
  try {
    const adminId = req.headers['x-admin-id'] || 'Admin';
    const created = seniorityQueueService.addLevel(req.body, adminId);
    res.json({ success: true, level: created });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 5. Get complete member seniority & incentive overview
apiRouter.get('/seniority/member/:memberId', (req, res) => {
  try {
    const id = req.params.memberId;
    const user = membershipService._resolveSponsorUser(id);
    const memberCode = user ? (user.memberId || user.customerCode) : id;
    const overview = seniorityQueueService.getMemberIncentiveOverview(memberCode);
    if (!overview) return res.status(404).json({ success: false, error: 'Member record not found.' });
    res.json({ success: true, ...overview });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Submit Option A (Next Level Upgrade) or Option B (Close Current Level)
apiRouter.post('/seniority/withdrawal/submit', (req, res) => {
  try {
    const { memberId, currentLevel, chosenOption, bankDetails } = req.body;
    if (!memberId || !currentLevel || !chosenOption) {
      return res.status(400).json({ success: false, error: 'Missing required parameters.' });
    }
    const result = seniorityQueueService.submitIncentiveWithdrawal(memberId, currentLevel, chosenOption, bankDetails || {});
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 7. Get all withdrawal requests (Admin)
apiRouter.get('/seniority/admin/withdrawals', (req, res) => {
  try {
    const requests = seniorityQueueService.getAllWithdrawalRequests();
    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Record Cash Payment with Bank UTR (Admin)
apiRouter.post('/seniority/admin/withdrawal/pay', (req, res) => {
  try {
    const { requestCode, utr, remarks } = req.body;
    if (!requestCode || !utr) {
      return res.status(400).json({ success: false, error: 'Request code and Bank UTR are required.' });
    }
    const adminId = req.headers['x-admin-id'] || 'Admin';
    const result = seniorityQueueService.recordCashPayment(requestCode, utr, adminId, remarks);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 9. Get Seniority Queue & Slot Ledger for a level (Admin)
apiRouter.get('/seniority/admin/queue/:levelNumber', (req, res) => {
  try {
    const db = getDb();
    const lvl = Number(req.params.levelNumber);
    const qRes = db.exec('SELECT * FROM member_seniority_queue WHERE level_number = ? ORDER BY seniority_number ASC', [lvl]);
    const queue = [];
    if (qRes[0]) {
      const cols = qRes[0].columns;
      qRes[0].values.forEach((row) => {
        const item = {};
        cols.forEach((c, idx) => (item[c] = row[idx]));
        queue.push(item);
      });
    }

    const sRes = db.exec('SELECT * FROM seniority_slot_ledger WHERE level_number = ? ORDER BY slot_id DESC', [lvl]);
    const slots = [];
    if (sRes[0]) {
      const sCols = sRes[0].columns;
      sRes[0].values.forEach((row) => {
        const item = {};
        sCols.forEach((c, idx) => (item[c] = row[idx]));
        slots.push(item);
      });
    }

    res.json({ success: true, levelNumber: lvl, queue, slots });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 10. Get Retail Sales Profit & Solvency Accounting Overview (Admin)
apiRouter.get('/seniority/admin/solvency', (req, res) => {
  try {
    const solvency = seniorityQueueService.getSolvencyOverview();
    res.json({ success: true, solvency });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 11. Record Retail Sales Profit into Solvency Ledger (Admin)
apiRouter.post('/seniority/admin/solvency/record', (req, res) => {
  try {
    const { orderId, grossSales, cogsRatio, opexRatio, budgetRatio } = req.body;
    if (!orderId || !grossSales) {
      return res.status(400).json({ success: false, error: 'orderId and grossSales are required.' });
    }
    const result = seniorityQueueService.recordRetailSalesProfit(
      orderId,
      grossSales,
      cogsRatio || 0.55,
      opexRatio || 0.15,
      budgetRatio || 0.40
    );
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
