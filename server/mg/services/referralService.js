import crypto from 'crypto';
import { getDb, persistDatabase } from '../../db.js';

export const referralService = {
  // 1. Generate Non-Sequential, Secure Random Unique MG Member ID
  generateNextMemberId() {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    let uniqueId = '';
    let exists = true;
    let attempts = 0;

    while (exists && attempts < 1000) {
      attempts++;
      // Secure random 5-digit number (e.g. 09865, 48219)
      const randomNum = crypto.randomInt(1000, 99999);
      uniqueId = `MG${String(randomNum).padStart(5, '0')}`;
      const checkRes = db.exec('SELECT id FROM mg_members WHERE member_id = ?', [uniqueId]);
      if (!checkRes[0] || !checkRes[0].values || checkRes[0].values.length === 0) {
        exists = false;
      }
    }

    if (exists) {
      // Fallback if space is exhausted
      uniqueId = `MG${Date.now().toString().slice(-5)}`;
    }

    return uniqueId;
  },

  // 2. Validate Sponsor ID
  validateSponsor(sponsorId, selfMemberId = null) {
    const db = getDb();
    if (!db) return { valid: false, error: 'Database not available' };

    if (!sponsorId || typeof sponsorId !== 'string') {
      return { valid: false, error: 'Sponsor ID is required' };
    }

    const cleanSponsor = sponsorId.trim().toUpperCase();

    // Prevent self-referral
    if (selfMemberId && cleanSponsor === selfMemberId.trim().toUpperCase()) {
      return { valid: false, error: 'Self-referral is strictly prohibited.' };
    }

    const res = db.exec('SELECT id, member_id, name, email, phone, membership_status FROM mg_members WHERE UPPER(member_id) = ?', [cleanSponsor]);
    if (!res[0] || !res[0].values[0]) {
      return { valid: false, error: `Sponsor ID "${cleanSponsor}" not found.` };
    }

    const [id, member_id, name, email, phone, status] = res[0].values[0];

    return {
      valid: true,
      sponsor: {
        id,
        member_id,
        name,
        email,
        phone,
        status,
        isActive: status === 'ACTIVE'
      }
    };
  },

  // 3. Four-Tier Referral Commission Distribution (Strict 4 Tiers: L1=₹20, L2=₹30, L3=₹50, L4=₹100)
  distributeFourTierReferrals(sourceActivationId, newMemberId, directSponsorId, options = {}) {
    const db = getDb();
    if (!db) return { success: false, error: 'Database not initialized' };

    const tierRates = [
      { tier: 1, amount: 20.0 },
      { tier: 2, amount: 30.0 },
      { tier: 3, amount: 50.0 },
      { tier: 4, amount: 100.0 }
    ];

    let currentBeneficiary = directSponsorId ? directSponsorId.trim().toUpperCase() : null;
    const nowIso = new Date().toISOString();
    const distributed = [];
    const visited = new Set();

    for (const rate of tierRates) {
      if (!currentBeneficiary) break;
      if (visited.has(currentBeneficiary)) break; // Guard against circular loops
      visited.add(currentBeneficiary);

      // Lookup beneficiary in database
      const userRes = db.exec('SELECT id, member_id, name, sponsor_id, membership_status FROM mg_members WHERE UPPER(member_id) = ?', [currentBeneficiary]);
      if (!userRes[0] || !userRes[0].values[0]) break;

      const [beneficiaryUserId, beneficiaryMemberId, beneficiaryName, nextSponsorId, beneficiaryStatus] = userRes[0].values[0];

      // Only credit eligible ACTIVE members for referral activations
      if (beneficiaryStatus === 'ACTIVE') {
        // Insert into mg_four_tier_referral_ledger (UNIQUE constraint prevents duplicate payouts)
        try {
          db.run(`
            INSERT INTO mg_four_tier_referral_ledger (
              source_activation_id, new_member_id, beneficiary_member_id,
              referral_tier, incentive_amount, commission_status, created_at
            ) VALUES (?, ?, ?, ?, ?, 'CREDITED', ?)
          `, [sourceActivationId, newMemberId, beneficiaryMemberId, rate.tier, rate.amount, nowIso]);

          // Credit beneficiary wallet (Withdrawal Cash)
          db.run(`
            INSERT INTO mg_unified_wallets (user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at)
            VALUES (?, ?, 0.0, 0.0, ?, ?, ?)
            ON CONFLICT(member_id) DO UPDATE SET
              withdrawal_cash_balance = withdrawal_cash_balance + ?,
              lifetime_earnings = lifetime_earnings + ?,
              updated_at = ?
          `, [
            beneficiaryUserId, beneficiaryMemberId, rate.amount, rate.amount, nowIso,
            rate.amount, rate.amount, nowIso
          ]);

          // Fetch balance after
          const balRes = db.exec('SELECT withdrawal_cash_balance FROM mg_unified_wallets WHERE member_id = ?', [beneficiaryMemberId]);
          const balanceAfter = balRes[0]?.values[0]?.[0] || rate.amount;

          // Log transaction
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, created_at
            ) VALUES (?, 'WITHDRAWAL_CASH', 'CREDIT', 'REFERRAL_INCENTIVE', ?, ?, ?, ?, ?)
          `, [
            beneficiaryMemberId,
            rate.amount,
            balanceAfter,
            sourceActivationId,
            `L${rate.tier} Referral Activation Commission (₹${rate.amount}) from ${newMemberId}`,
            nowIso
          ]);

          distributed.push({
            tier: rate.tier,
            beneficiary: beneficiaryMemberId,
            name: beneficiaryName,
            amount: rate.amount
          });
        } catch (err) {
          console.error(`[ReferralService] Failed/Duplicate credit L${rate.tier} to ${beneficiaryMemberId}:`, err.message);
        }
      }

      currentBeneficiary = nextSponsorId ? nextSponsorId.trim().toUpperCase() : null;
    }

    if (!options.skipPersist) {
      persistDatabase();
    }
    return { success: true, sourceActivationId, newMemberId, distributed };
  },

  // 4. Get 4-Tier Referral Network
  getReferralNetwork(memberId) {
    const db = getDb();
    if (!db) return { tiers: { 1: [], 2: [], 3: [], 4: [] }, totalCount: 0 };

    const cleanMemberId = memberId.trim().toUpperCase();
    const network = { 1: [], 2: [], 3: [], 4: [] };

    // Tier 1: Direct Referrals
    const t1Res = db.exec(`
      SELECT member_id, name, email, phone, membership_status, created_at
      FROM mg_members WHERE UPPER(sponsor_id) = ? ORDER BY id DESC
    `, [cleanMemberId]);

    if (t1Res[0]) {
      const cols = t1Res[0].columns;
      for (const row of t1Res[0].values) {
        const item = {};
        cols.forEach((c, i) => item[c] = row[i]);
        network[1].push(item);
      }
    }

    // Tier 2: Referrals of Tier 1
    const t1Ids = network[1].map(m => m.member_id.toUpperCase());
    if (t1Ids.length > 0) {
      const placeholders = t1Ids.map(() => '?').join(',');
      const t2Res = db.exec(`
        SELECT member_id, name, email, phone, membership_status, created_at, sponsor_id
        FROM mg_members WHERE UPPER(sponsor_id) IN (${placeholders}) ORDER BY id DESC
      `, t1Ids);
      if (t2Res[0]) {
        const cols = t2Res[0].columns;
        for (const row of t2Res[0].values) {
          const item = {};
          cols.forEach((c, i) => item[c] = row[i]);
          network[2].push(item);
        }
      }
    }

    // Tier 3: Referrals of Tier 2
    const t2Ids = network[2].map(m => m.member_id.toUpperCase());
    if (t2Ids.length > 0) {
      const placeholders = t2Ids.map(() => '?').join(',');
      const t3Res = db.exec(`
        SELECT member_id, name, email, phone, membership_status, created_at, sponsor_id
        FROM mg_members WHERE UPPER(sponsor_id) IN (${placeholders}) ORDER BY id DESC
      `, t2Ids);
      if (t3Res[0]) {
        const cols = t3Res[0].columns;
        for (const row of t3Res[0].values) {
          const item = {};
          cols.forEach((c, i) => item[c] = row[i]);
          network[3].push(item);
        }
      }
    }

    // Tier 4: Referrals of Tier 3
    const t3Ids = network[3].map(m => m.member_id.toUpperCase());
    if (t3Ids.length > 0) {
      const placeholders = t3Ids.map(() => '?').join(',');
      const t4Res = db.exec(`
        SELECT member_id, name, email, phone, membership_status, created_at, sponsor_id
        FROM mg_members WHERE UPPER(sponsor_id) IN (${placeholders}) ORDER BY id DESC
      `, t3Ids);
      if (t4Res[0]) {
        const cols = t4Res[0].columns;
        for (const row of t4Res[0].values) {
          const item = {};
          cols.forEach((c, i) => item[c] = row[i]);
          network[4].push(item);
        }
      }
    }

    const totalCount = network[1].length + network[2].length + network[3].length + network[4].length;
    return { tiers: network, totalCount };
  },

  // 5. Get Member Referral Summary & Earnings
  getReferralSummary(memberId) {
    const db = getDb();
    if (!db) return null;

    const cleanMemberId = memberId.trim().toUpperCase();

    // Direct count
    const dRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE UPPER(sponsor_id) = ?", [cleanMemberId]);
    const directCount = dRes[0]?.values[0]?.[0] || 0;

    // Active direct count
    const aRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE UPPER(sponsor_id) = ? AND membership_status = 'ACTIVE'", [cleanMemberId]);
    const activeDirectCount = aRes[0]?.values[0]?.[0] || 0;

    // Total referral earnings
    const eRes = db.exec("SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger WHERE UPPER(beneficiary_member_id) = ?", [cleanMemberId]);
    const totalEarned = eRes[0]?.values[0]?.[0] || 0.0;

    const network = this.getReferralNetwork(cleanMemberId);

    return {
      memberId: cleanMemberId,
      directReferralsCount: directCount,
      activeDirectCount,
      totalNetworkCount: network.totalCount,
      totalReferralEarnings: totalEarned,
      network: network.tiers,
      threeReferralRequirement: {
        required: 3,
        completed: activeDirectCount,
        percent: Math.min(100, Math.round((activeDirectCount / 3) * 100)),
        status: activeDirectCount >= 3 ? 'QUALIFIED' : 'IN_PROGRESS',
        isBlocking: false // Tracking and reporting only mode
      }
    };
  },

  // ---------------------------------------------------------------------------
  // ADMIN 7TH MENU: REFERRAL NETWORK & TRACKING REPORTING METHODS
  // ---------------------------------------------------------------------------

  // Submenu 1: Referral Members (All members with sponsor attribution)
  getAllReferralMembers() {
    const db = getDb();
    if (!db) return [];
    const res = db.exec(`
      SELECT 
        u.member_id, u.name, u.email, u.phone, u.sponsor_id,
        s.name AS sponsor_name, u.membership_status, u.mg_level,
        u.created_at, u.membership_activated_at
      FROM mg_members u
      LEFT JOIN mg_members s ON UPPER(u.sponsor_id) = UPPER(s.member_id)
      WHERE u.role = 'USER' AND u.sponsor_id IS NOT NULL AND u.sponsor_id != ''
      ORDER BY u.id DESC
    `);
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map(row => {
      const obj = {};
      cols.forEach((c, i) => obj[c] = row[i]);
      return obj;
    });
  },

  // Submenu 2: Sponsor Details (All sponsors and their performance)
  getSponsorDetailsList() {
    const db = getDb();
    if (!db) return [];
    const res = db.exec(`
      SELECT 
        s.member_id, s.name, s.email, s.phone, s.membership_status, s.mg_level,
        COUNT(u.id) AS total_referrals,
        SUM(CASE WHEN u.membership_status = 'ACTIVE' THEN 1 ELSE 0 END) AS active_referrals,
        COALESCE(SUM(l.incentive_amount), 0.0) AS total_earned_commission
      FROM mg_members s
      JOIN mg_members u ON UPPER(u.sponsor_id) = UPPER(s.member_id)
      LEFT JOIN mg_four_tier_referral_ledger l ON UPPER(l.beneficiary_member_id) = UPPER(s.member_id)
      WHERE s.role = 'USER'
      GROUP BY s.member_id
      ORDER BY active_referrals DESC, total_referrals DESC
    `);
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map(row => {
      const obj = {};
      cols.forEach((c, i) => obj[c] = row[i]);
      return obj;
    });
  },

  // Submenu 3: Referral Counts Summary
  getReferralCountsSummary() {
    const db = getDb();
    if (!db) return {};

    const totalReferredRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE member_id != 'MG00000' AND sponsor_id IS NOT NULL AND sponsor_id != ''");
    const totalReferred = totalReferredRes[0]?.values[0]?.[0] || 0;

    const activeReferredRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE member_id != 'MG00000' AND sponsor_id IS NOT NULL AND sponsor_id != '' AND membership_status = 'ACTIVE'");
    const activeReferred = activeReferredRes[0]?.values[0]?.[0] || 0;

    const pendingReferredRes = db.exec("SELECT COUNT(*) FROM mg_members WHERE member_id != 'MG00000' AND sponsor_id IS NOT NULL AND sponsor_id != '' AND membership_status != 'ACTIVE'");
    const pendingReferred = pendingReferredRes[0]?.values[0]?.[0] || 0;

    const uniqueSponsorsRes = db.exec("SELECT COUNT(DISTINCT sponsor_id) FROM mg_members WHERE member_id != 'MG00000' AND sponsor_id IS NOT NULL AND sponsor_id != ''");
    const uniqueSponsors = uniqueSponsorsRes[0]?.values[0]?.[0] || 0;

    const totalIncentiveRes = db.exec("SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger");
    const totalIncentiveDisbursed = totalIncentiveRes[0]?.values[0]?.[0] || 0;

    return {
      totalReferredMembers: totalReferred,
      activeReferrals: activeReferred,
      pendingReferrals: pendingReferred,
      totalActiveSponsors: uniqueSponsors,
      totalIncentiveDisbursed,
      averageReferralsPerSponsor: uniqueSponsors > 0 ? (activeReferred / uniqueSponsors).toFixed(1) : '0.0'
    };
  },

  // Submenu 4: Referral Income Ledger (4-Tier Audit Ledger)
  getReferralIncomeLedger(limit = 100) {
    const db = getDb();
    if (!db) return [];
    const res = db.exec(`
      SELECT 
        l.transaction_id AS id, l.transaction_id, l.source_activation_id, l.new_member_id, nu.name AS new_member_name,
        l.beneficiary_member_id, bu.name AS beneficiary_name,
        l.referral_tier, l.incentive_amount, l.commission_status, l.created_at
      FROM mg_four_tier_referral_ledger l
      LEFT JOIN mg_members nu ON UPPER(nu.member_id) = UPPER(l.new_member_id)
      LEFT JOIN mg_members bu ON UPPER(bu.member_id) = UPPER(l.beneficiary_member_id)
      ORDER BY l.transaction_id DESC
      LIMIT ?
    `, [limit]);
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map(row => {
      const obj = {};
      cols.forEach((c, i) => obj[c] = row[i]);
      return obj;
    });
  },

  // Submenu 5: Level-wise Referral Report (L1:3, L2:6, L3:9, L4:12, L5:15, L6:18, L7:Config)
  getLevelwiseReferralReport() {
    const db = getDb();
    if (!db) return [];

    const thresholds = [
      { level: 1, name: 'Level 1 (Entry)', requiredReferrals: 3 },
      { level: 2, name: 'Level 2 (Bronze)', requiredReferrals: 6 },
      { level: 3, name: 'Level 3 (Silver)', requiredReferrals: 9 },
      { level: 4, name: 'Level 4 (Gold)', requiredReferrals: 12 },
      { level: 5, name: 'Level 5 (Diamond)', requiredReferrals: 15 },
      { level: 6, name: 'Level 6 (Crown)', requiredReferrals: 18 },
      { level: 7, name: 'Level 7 (Ambassador)', requiredReferrals: 21 }
    ];

    return thresholds.map(t => {
      // Members currently enrolled in this level
      const enrolledRes = db.exec('SELECT COUNT(*) FROM mg_member_seniority_queue WHERE level_number = ?', [t.level]);
      const totalEnrolledInLevel = enrolledRes[0]?.values[0]?.[0] || 0;

      // Members who have achieved this referral threshold
      const achievedRes = db.exec(`
        SELECT COUNT(*) FROM (
          SELECT sponsor_id, COUNT(*) AS active_count
          FROM mg_members
          WHERE membership_status = 'ACTIVE' AND sponsor_id IS NOT NULL AND sponsor_id != ''
          GROUP BY sponsor_id
          HAVING active_count >= ?
        )
      `, [t.requiredReferrals]);
      const membersAchievedThreshold = achievedRes[0]?.values[0]?.[0] || 0;

      return {
        levelNumber: t.level,
        levelName: t.name,
        requiredReferrals: t.requiredReferrals,
        totalEnrolledInLevel,
        membersAchievedThreshold
      };
    });
  },

  // Submenu 6: Pending vs Approved Referral Details
  getPendingVsApprovedReferrals() {
    const db = getDb();
    if (!db) return { pending: [], approved: [] };

    const fetchList = (status) => {
      const res = db.exec(`
        SELECT 
          u.member_id, u.name, u.email, u.phone, u.sponsor_id,
          s.name AS sponsor_name, u.membership_status, u.created_at
        FROM mg_members u
        LEFT JOIN mg_members s ON UPPER(u.sponsor_id) = UPPER(s.member_id)
        WHERE u.role = 'USER' AND u.sponsor_id IS NOT NULL AND u.sponsor_id != ''
          AND ${status === 'ACTIVE' ? "u.membership_status = 'ACTIVE'" : "u.membership_status != 'ACTIVE'"}
        ORDER BY u.id DESC
        LIMIT 50
      `);
      if (!res[0]) return [];
      const cols = res[0].columns;
      return res[0].values.map(row => {
        const obj = {};
        cols.forEach((c, i) => obj[c] = row[i]);
        return obj;
      });
    };

    return {
      pending: fetchList('PENDING'),
      approved: fetchList('ACTIVE')
    };
  },

  // Submenu 7: Member-wise Search (Direct search of any member's referral genealogy)
  searchMemberReferralTree(query) {
    const db = getDb();
    if (!db) return null;
    const cleanQ = (query || '').trim().toUpperCase();
    if (!cleanQ) return null;

    const userRes = db.exec(`
      SELECT id, member_id, name, email, phone, sponsor_id, membership_status, mg_level, created_at
      FROM mg_members
      WHERE UPPER(member_id) = ? OR UPPER(email) = ? OR phone = ?
    `, [cleanQ, cleanQ.toLowerCase(), cleanQ]);

    if (!userRes[0] || !userRes[0].values[0]) {
      return null;
    }

    const [id, member_id, name, email, phone, sponsor_id, status, level, created_at] = userRes[0].values[0];

    // Get sponsor name if any
    let sponsorName = 'None (Direct Root)';
    if (sponsor_id) {
      const spRes = db.exec('SELECT name FROM mg_members WHERE UPPER(member_id) = ?', [sponsor_id.toUpperCase()]);
      if (spRes[0] && spRes[0].values[0]) {
        sponsorName = spRes[0].values[0][0];
      }
    }

    const summary = this.getReferralSummary(member_id);

    return {
      profile: { id, member_id, name, email, phone, sponsor_id, sponsor_name: sponsorName, status, level, created_at },
      summary
    };
  }
};
