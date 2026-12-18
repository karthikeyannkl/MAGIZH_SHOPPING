import { getDb, persistDatabase } from '../../db.js';
import { mgCommissionService } from './mgCommissionService.js';

export const mgSeniorityQueueService = {
  // ---------------------------------------------------------------------------
  // 1. Membership Levels Configuration & Dynamic Level Management
  // ---------------------------------------------------------------------------
  getAllLevels() {
    const db = getDb();
    if (!db) return [];
    const res = db.exec('SELECT * FROM mg_membership_levels ORDER BY level_number ASC');
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map((row) => {
      const obj = {};
      cols.forEach((c, idx) => (obj[c] = row[idx]));
      return obj;
    });
  },

  getLevel(levelNumber) {
    const db = getDb();
    if (!db) return null;
    const res = db.exec('SELECT * FROM mg_membership_levels WHERE level_number = ?', [Number(levelNumber)]);
    if (!res[0] || !res[0].values[0]) return null;
    const cols = res[0].columns;
    const obj = {};
    cols.forEach((c, idx) => (obj[c] = res[0].values[0][idx]));
    return obj;
  },

  updateLevel(levelNumber, updates, adminId = 'Admin', reason = 'Admin Level Config Update') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const lvl = Number(levelNumber);
    const existing = this.getLevel(lvl);
    if (!existing) throw new Error(`Level ${lvl} not found`);

    const requiredCount = updates.required_qualifying_count !== undefined ? Number(updates.required_qualifying_count) : existing.required_qualifying_count;
    const maxSlots = updates.max_slots_per_member !== undefined ? Number(updates.max_slots_per_member) : existing.max_slots_per_member;
    const slotIncentive = updates.incentive_amount_per_slot !== undefined ? Number(updates.incentive_amount_per_slot) : existing.incentive_amount_per_slot;
    const upgradeAmount = updates.upgrade_amount !== undefined ? Number(updates.upgrade_amount) : existing.upgrade_amount;
    const totalIncentive = maxSlots * slotIncentive;
    const nowIso = new Date().toISOString();

    db.run(`
      UPDATE mg_membership_levels SET
        upgrade_amount = ?,
        required_qualifying_count = ?,
        max_slots_per_member = ?,
        incentive_amount_per_slot = ?,
        total_level_incentive = ?,
        updated_at = ?
      WHERE level_number = ?
    `, [upgradeAmount, requiredCount, maxSlots, slotIncentive, totalIncentive, nowIso, lvl]);

    // Audit log
    db.run(`
      INSERT INTO mg_admin_configuration_audit (
        entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
      ) VALUES ('MEMBERSHIP_LEVEL', ?, 'UPDATE', ?, ?, ?, ?, ?)
    `, [
      String(lvl),
      JSON.stringify(existing),
      JSON.stringify({ ...existing, upgrade_amount: upgradeAmount, required_qualifying_count: requiredCount, max_slots_per_member: maxSlots, incentive_amount_per_slot: slotIncentive, total_level_incentive: totalIncentive }),
      adminId,
      reason,
      nowIso
    ]);

    persistDatabase();
    return this.getLevel(lvl);
  },

  addLevel(levelData, adminId = 'Admin') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const lvl = Number(levelData.level_number);
    const existing = this.getLevel(lvl);
    if (existing) throw new Error(`Level ${lvl} already exists`);

    const name = levelData.name || `Level ${lvl}`;
    const upgradeAmount = Number(levelData.upgrade_amount) || 100000.0;
    const reqCount = Number(levelData.required_qualifying_count) || 5;
    const maxSlots = Number(levelData.max_slots_per_member) || 5;
    const slotInc = Number(levelData.incentive_amount_per_slot) || 40000.0;
    const totalInc = maxSlots * slotInc;
    const refReq = Number(levelData.referral_qualification_required) || 3;
    const nowIso = new Date().toISOString();

    db.run(`
      INSERT INTO mg_membership_levels (
        level_number, name, upgrade_amount, required_qualifying_count,
        max_slots_per_member, incentive_amount_per_slot, total_level_incentive,
        referral_qualification_required, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
    `, [lvl, name, upgradeAmount, reqCount, maxSlots, slotInc, totalInc, refReq, nowIso, nowIso]);

    // Audit log
    db.run(`
      INSERT INTO mg_admin_configuration_audit (
        entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
      ) VALUES ('MEMBERSHIP_LEVEL', ?, 'CREATE', NULL, ?, ?, 'Admin dynamic level creation', ?)
    `, [String(lvl), JSON.stringify(levelData), adminId, nowIso]);

    persistDatabase();
    return this.getLevel(lvl);
  },

  // ---------------------------------------------------------------------------
  // 2. Sequential Seniority Numbering Engine (Independent per Level)
  // ---------------------------------------------------------------------------
  assignSequentialSeniority(levelNumber, memberId, userId, approvalTimestamp, options = {}) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const lvl = Number(levelNumber);
    const cleanMemberId = memberId.trim().toUpperCase();

    // Check if member already has a seniority number in this level
    const existing = db.exec('SELECT seniority_number, queue_status, is_active_head FROM mg_member_seniority_queue WHERE level_number = ? AND member_id = ?', [lvl, cleanMemberId]);
    if (existing[0] && existing[0].values[0]) {
      return {
        levelNumber: lvl,
        memberId: cleanMemberId,
        seniorityNumber: existing[0].values[0][0],
        queueStatus: existing[0].values[0][1],
        isActiveHead: existing[0].values[0][2] === 1,
        alreadyAssigned: true
      };
    }

    // Atomic next seniority number calculation for this specific level
    const maxRes = db.exec('SELECT COALESCE(MAX(seniority_number), 0) FROM mg_member_seniority_queue WHERE level_number = ?', [lvl]);
    const nextSeniorityNumber = (maxRes[0]?.values[0]?.[0] || 0) + 1;

    // Check if there is an active head in this level
    const headRes = db.exec("SELECT COUNT(*) FROM mg_member_seniority_queue WHERE level_number = ? AND is_active_head = 1 AND queue_status = 'ACTIVE'", [lvl]);
    const hasHead = (headRes[0]?.values[0]?.[0] || 0) > 0;
    const isActiveHead = !hasHead ? 1 : 0;

    // If this member becomes the initial Active Head, they do not count as a qualifying activation toward themselves.
    // Every subsequent activation starts with counted_in_slot_engine = 0 so it increments the active head strictly ONCE.
    const countedFlag = isActiveHead === 1 ? 1 : 0;

    const nowIso = new Date().toISOString();
    const ts = approvalTimestamp || nowIso;

    db.run(`
      INSERT INTO mg_member_seniority_queue (
        level_number, member_id, user_id, seniority_number,
        approval_timestamp, active_slots_earned, current_slot_progress, counted_in_slot_engine,
        is_active_head, queue_status, created_at
      ) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, 'ACTIVE', ?)
    `, [lvl, cleanMemberId, userId, nextSeniorityNumber, ts, countedFlag, isActiveHead, nowIso]);

    // Automatically trigger strict incremental slot progression evaluation for this level
    this.evaluateSlotOpeningsForLevel(lvl, options);

    if (!options.skipPersist) {
      persistDatabase();
    }
    return {
      levelNumber: lvl,
      memberId: cleanMemberId,
      seniorityNumber: nextSeniorityNumber,
      isActiveHead: isActiveHead === 1,
      alreadyAssigned: false
    };
  },

  // ---------------------------------------------------------------------------
  // 3. Strict Incremental Slot Progression Engine & Head Advancement
  // ---------------------------------------------------------------------------
  evaluateSlotOpeningsForLevel(levelNumber, options = {}) {
    const db = getDb();
    if (!db) return;

    const lvl = Number(levelNumber);
    const levelConfig = this.getLevel(lvl);
    if (!levelConfig) return;

    const maxSlots = Math.max(1, Number(levelConfig.max_slots_per_member) || 5);
    const reqPerSlot = Math.max(1, Number(levelConfig.required_qualifying_count) || 5);
    const slotIncentive = Number(levelConfig.incentive_amount_per_slot) || 0;

    // Helper: ensure there is an active head
    const getOrPromoteActiveHead = () => {
      const headRes = db.exec(
        "SELECT queue_id, member_id, seniority_number, active_slots_earned, COALESCE(current_slot_progress, 0) FROM mg_member_seniority_queue WHERE level_number = ? AND is_active_head = 1 AND queue_status = 'ACTIVE' LIMIT 1",
        [lvl]
      );
      if (headRes[0] && headRes[0].values[0]) {
        const [queueId, memberId, seniorityNumber, activeSlotsEarned, currentSlotProgress] = headRes[0].values[0];
        return { queueId, memberId, seniorityNumber, activeSlotsEarned, currentSlotProgress };
      }

      const nextHeadRes = db.exec(
        "SELECT queue_id, member_id, seniority_number, active_slots_earned, COALESCE(current_slot_progress, 0) FROM mg_member_seniority_queue WHERE level_number = ? AND queue_status = 'ACTIVE' ORDER BY seniority_number ASC LIMIT 1",
        [lvl]
      );
      if (nextHeadRes[0] && nextHeadRes[0].values[0]) {
        const [queueId, memberId, seniorityNumber, activeSlotsEarned] = nextHeadRes[0].values[0];
        db.run('UPDATE mg_member_seniority_queue SET is_active_head = 1, current_slot_progress = 0, counted_in_slot_engine = 1 WHERE queue_id = ?', [queueId]);
        return { queueId, memberId, seniorityNumber, activeSlotsEarned, currentSlotProgress: 0 };
      }
      return null;
    };

    // Ensure an active head exists first
    if (!getOrPromoteActiveHead()) return;

    // Fetch all uncounted qualifying activations in strict chronological seniority order
    const uncountedRes = db.exec(
      'SELECT queue_id, member_id, seniority_number FROM mg_member_seniority_queue WHERE level_number = ? AND COALESCE(counted_in_slot_engine, 0) = 0 ORDER BY seniority_number ASC',
      [lvl]
    );

    if (!uncountedRes[0] || uncountedRes[0].values.length === 0) {
      return;
    }

    const nowIso = new Date().toISOString();

    // Process each qualifying activation strictly one by one (Incremental Counting)
    for (const row of uncountedRes[0].values) {
      const [activatingQueueId] = row;

      // Mark this activation as consumed/counted immediately so it is never counted twice
      db.run('UPDATE mg_member_seniority_queue SET counted_in_slot_engine = 1 WHERE queue_id = ?', [activatingQueueId]);

      const head = getOrPromoteActiveHead();
      if (!head) break;

      // Never count the head's own queue row toward its own slots
      if (activatingQueueId === head.queueId) continue;

      const newProgress = (head.currentSlotProgress || 0) + 1;

      if (newProgress >= reqPerSlot) {
        // Open AT MOST ONE slot per qualifying activation threshold reached (never complete all slots at once)
        const nextSlot = head.activeSlotsEarned + 1;
        if (nextSlot <= maxSlots) {
          try {
            db.run(`
              INSERT INTO mg_seniority_slot_ledger (
                level_number, seniority_queue_id, member_id, slot_number,
                required_qualifying_count, completed_qualifying_count,
                slot_opened_at, incentive_amount, eligibility_status,
                admin_review_status, payment_status, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ELIGIBLE', 'APPROVED', 'APPROVED_FOR_PAYMENT', ?)
            `, [lvl, head.queueId, head.memberId, nextSlot, reqPerSlot, reqPerSlot, nowIso, slotIncentive, nowIso]);
          } catch (_) {}

          // Reset current_slot_progress cleanly to 0 for the next slot
          db.run(
            'UPDATE mg_member_seniority_queue SET active_slots_earned = ?, current_slot_progress = 0 WHERE queue_id = ?',
            [nextSlot, head.queueId]
          );

          // If head earned all max slots, mark COMPLETED and advance head to next ACTIVE member with progress = 0
          if (nextSlot >= maxSlots) {
            db.run("UPDATE mg_member_seniority_queue SET queue_status = 'COMPLETED', is_active_head = 0, current_slot_progress = 0 WHERE queue_id = ?", [head.queueId]);
            const nextCandidate = db.exec(
              "SELECT queue_id, member_id, seniority_number FROM mg_member_seniority_queue WHERE level_number = ? AND queue_status = 'ACTIVE' ORDER BY seniority_number ASC LIMIT 1",
              [lvl]
            );
            if (nextCandidate[0] && nextCandidate[0].values[0]) {
              const [nextQueueId, nextMemberId, nextSenNum] = nextCandidate[0].values[0];
              db.run('UPDATE mg_member_seniority_queue SET is_active_head = 1, current_slot_progress = 0 WHERE queue_id = ?', [nextQueueId]);
              console.log(`[Seniority Engine] Level ${lvl} Head advanced to Member ${nextMemberId} (Seniority #${nextSenNum})`);
            }
          }
        }
      } else {
        // Increment progress without opening a slot yet
        db.run('UPDATE mg_member_seniority_queue SET current_slot_progress = ? WHERE queue_id = ?', [newProgress, head.queueId]);
      }
    }

    if (!options.skipPersist) {
      persistDatabase();
    }
  },

  // ---------------------------------------------------------------------------
  // 4. Member Overview & Balances
  // ---------------------------------------------------------------------------
  checkLevelWithdrawalEligibility(memberId, levelNumber) {
    const db = getDb();
    if (!db) return { isEligible: false };

    const cleanMemberId = memberId.trim().toUpperCase();
    const lvl = Number(levelNumber);

    // 1. Check Configured Max Slots Completion in this Level (L1/4/5/6/7=5, L2/L3=10)
    const levelCfg = this.getLevel(lvl);
    const slotsRes = db.exec(`
      SELECT COUNT(*) FROM mg_seniority_slot_ledger
      WHERE UPPER(member_id) = ? AND level_number = ? AND admin_review_status = 'APPROVED'
    `, [cleanMemberId, lvl]);
    const slotsCompleted = slotsRes[0]?.values[0]?.[0] || 0;
    const requiredSlots = Math.max(1, Number(levelCfg?.max_slots_per_member || 5));
    const isSlotsCompleted = slotsCompleted >= requiredSlots;

    // 2. Check Level-wise Direct Referral Requirement (from DB level config; defaults to lvl * 3)
    const reqReferrals = Number(levelCfg?.referral_qualification_required ?? lvl * 3);
    const refRes = db.exec(`
      SELECT COUNT(*) FROM mg_members
      WHERE UPPER(sponsor_id) = ? AND membership_status = 'ACTIVE'
    `, [cleanMemberId]);
    const activeReferralsCount = refRes[0]?.values[0]?.[0] || 0;
    const isReferralsCompleted = activeReferralsCount >= reqReferrals;

    const isEligible = isSlotsCompleted && isReferralsCompleted;

    return {
      levelNumber: lvl,
      requiredSlots,
      completedSlots: slotsCompleted,
      isSlotsCompleted,
      requiredReferrals: reqReferrals,
      completedReferrals: activeReferralsCount,
      isReferralsCompleted,
      isEligible,
      reason: !isSlotsCompleted
        ? `Incomplete slots: ${slotsCompleted}/${requiredSlots} slots completed.`
        : !isReferralsCompleted
        ? `Insufficient referrals: ${activeReferralsCount}/${reqReferrals} active referrals completed.`
        : 'Eligible for Level Incentive Withdrawal'
    };
  },

  getMemberIncentiveOverview(memberId) {
    const db = getDb();
    if (!db) return null;

    const cleanMemberId = memberId.trim().toUpperCase();

    // Seniority positions across all levels (including live current_slot_progress & level thresholds)
    const senRes = db.exec(`
      SELECT q.level_number, q.seniority_number, q.active_slots_earned, COALESCE(q.current_slot_progress, 0),
             q.queue_status, q.is_active_head,
             COALESCE(l.required_qualifying_count, 5), COALESCE(l.max_slots_per_member, 5)
      FROM mg_member_seniority_queue q
      LEFT JOIN mg_membership_levels l ON l.level_number = q.level_number
      WHERE UPPER(q.member_id) = ?
      ORDER BY q.level_number ASC
    `, [cleanMemberId]);
    const seniorityPositions = (senRes[0]?.values || []).map(([lvl, senNum, slots, curProg, status, isHead, reqCount, maxSlots]) => ({
      levelNumber: lvl,
      seniorityNumber: senNum,
      activeSlotsEarned: slots,
      currentSlotProgress: curProg,
      requiredQualifyingCount: reqCount,
      maxSlotsPerMember: maxSlots,
      queueStatus: status,
      isActiveHead: isHead === 1
    }));

    // Slots earned (provide both camelCase and snake_case keys for clean UI compatibility)
    const slotsRes = db.exec('SELECT slot_id, level_number, slot_number, incentive_amount, eligibility_status, admin_review_status, payment_status, cash_payment_utr, created_at FROM mg_seniority_slot_ledger WHERE UPPER(member_id) = ? ORDER BY level_number ASC, slot_number ASC', [cleanMemberId]);
    const slots = (slotsRes[0]?.values || []).map(([sId, lvl, sNum, amt, elig, adminRev, payStat, utr, cat]) => ({
      slotId: sId,
      slot_id: sId,
      levelNumber: lvl,
      level_number: lvl,
      slotNumber: sNum,
      slot_number: sNum,
      incentiveAmount: amt,
      incentive_amount: amt,
      eligibilityStatus: elig,
      eligibility_status: elig,
      adminReviewStatus: adminRev,
      admin_review_status: adminRev,
      paymentStatus: payStat,
      payment_status: payStat,
      cashPaymentUtr: utr,
      cash_payment_utr: utr,
      createdAt: cat,
      created_at: cat
    }));

    // Balance segregation
    let pendingIncentive = 0;
    let approvedIncentive = 0;
    let paidIncentive = 0;

    for (const s of slots) {
      if (s.paymentStatus === 'CASH_PAID') {
        paidIncentive += s.incentiveAmount;
      } else if (s.adminReviewStatus === 'APPROVED' && s.paymentStatus !== 'CASH_PAID') {
        approvedIncentive += s.incentiveAmount;
      } else {
        pendingIncentive += s.incentiveAmount;
      }
    }

    // Referral Earnings
    const refRes = db.exec('SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger WHERE UPPER(beneficiary_member_id) = ?', [cleanMemberId]);
    const referralIncentive = refRes[0]?.values[0]?.[0] || 0.0;

    // Withdrawal requests
    const withRes = db.exec('SELECT * FROM mg_incentive_withdrawal_requests WHERE UPPER(member_id) = ? ORDER BY created_at DESC', [cleanMemberId]);
    const withdrawalRequests = [];
    if (withRes[0]) {
      const cols = withRes[0].columns;
      for (const row of withRes[0].values) {
        const item = {};
        cols.forEach((c, idx) => (item[c] = row[idx]));
        withdrawalRequests.push(item);
      }
    }

    // User's current level
    const userRow = db.exec('SELECT mg_level FROM mg_members WHERE UPPER(member_id) = ?', [cleanMemberId]);
    const currentMgLevel = userRow[0]?.values[0]?.[0] || 1;

    // Level-wise eligibility array for L1 to L7
    const levelEligibility = [1, 2, 3, 4, 5, 6, 7].map(lvl => this.checkLevelWithdrawalEligibility(cleanMemberId, lvl));
    const currentLevelEligibility = levelEligibility.find(e => e.levelNumber === currentMgLevel) || levelEligibility[0];

    // Next Level Opportunity for Option B
    const nextLevelNum = currentMgLevel + 1;
    const nextLvlObj = this.getLevel(nextLevelNum);
    const curLvlObj = this.getLevel(currentMgLevel);
    const nextLevelOpportunity = nextLvlObj ? {
      currentLevel: currentMgLevel,
      currentLevelName: curLvlObj?.name || `Level ${currentMgLevel}`,
      nextLevel: nextLevelNum,
      nextLevelName: nextLvlObj.name,
      upgradeFee: nextLvlObj.upgrade_amount,
      potentialIncentive: nextLvlObj.total_level_incentive || (nextLvlObj.incentive_amount_per_slot * nextLvlObj.max_slots_per_member),
      currentApprovedIncentive: approvedIncentive,
      disclaimer: 'Illustrative potential earnings based on retail sales pool and 5-slot progression. Not guaranteed fixed income.'
    } : null;

    return {
      memberId: cleanMemberId,
      currentMgLevel,
      seniorityPositions,
      slots,
      levelEligibility,
      currentLevelEligibility,
      nextLevelOpportunity,
      balances: {
        pendingIncentive,
        approvedIncentive,
        availableForPayment: approvedIncentive,
        paidIncentive,
        referralIncentive,
        totalIncentiveEarned: pendingIncentive + approvedIncentive + paidIncentive
      },
      withdrawalRequests
    };
  },

  // ---------------------------------------------------------------------------
  // 5. Option A vs Option B Withdrawal Submission
  // ---------------------------------------------------------------------------
  submitIncentiveWithdrawal(memberId, currentLevel, chosenOption, bankDetails = {}, bypassEligibilityCheck = false) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanMemberId = memberId.trim().toUpperCase();
    const overview = this.getMemberIncentiveOverview(cleanMemberId);
    const approvedAmount = overview.balances.approvedIncentive;

    if (approvedAmount <= 0) {
      throw new Error('No approved incentive available for withdrawal.');
    }

    const curLvl = Number(currentLevel);

    // Duplicate Level Withdrawal Guard: prevent submitting duplicate unpaid level withdrawal requests
    const pendingDupRes = db.exec(`
      SELECT request_code FROM mg_incentive_withdrawal_requests
      WHERE UPPER(member_id) = ? AND current_level = ?
        AND cash_paid_status = 'UNPAID'
        AND admin_review_status != 'REJECTED'
        AND COALESCE(admin_remarks, '') != 'REFERRAL_INCOME_CASHOUT'
      LIMIT 1
    `, [cleanMemberId, curLvl]);
    if (pendingDupRes[0] && pendingDupRes[0].values[0]) {
      throw new Error(`A Level ${curLvl} incentive withdrawal request (${pendingDupRes[0].values[0][0]}) is already pending processing. Duplicate withdrawal is blocked.`);
    }

    // Validate 5 slots and referral requirement unless explicitly bypassed for legacy testing
    if (!bypassEligibilityCheck) {
      const elig = this.checkLevelWithdrawalEligibility(cleanMemberId, curLvl);
      if (!elig.isEligible) {
        throw new Error(`Ineligible for Level ${curLvl} withdrawal: requires 5 completed slots (have ${elig.completedSlots}) and ${curLvl * 3} active referrals (have ${elig.completedReferrals}).`);
      }
    }

    const nowIso = new Date().toISOString();
    const reqCode = `INC-REQ-${Date.now().toString(36).toUpperCase()}`;

    let upgradeAmount = 0.0;
    let cashWithdrawal = approvedAmount;

    if (chosenOption === 'OPTION_A_UPGRADE') {
      const nextLvl = this.getLevel(curLvl + 1);
      if (!nextLvl) throw new Error(`Next Level ${curLvl + 1} does not exist for upgrade.`);
      upgradeAmount = nextLvl.upgrade_amount;
      if (approvedAmount < upgradeAmount) {
        throw new Error(`Approved incentive (₹${approvedAmount}) is less than required upgrade fee (₹${upgradeAmount}).`);
      }
      cashWithdrawal = approvedAmount - upgradeAmount;
    }

    db.run(`
      INSERT INTO mg_incentive_withdrawal_requests (
        request_code, member_id, current_level, chosen_option,
        total_approved_incentive, next_level_upgrade_amount, requested_cash_withdrawal,
        bank_account_holder, bank_account_number, bank_ifsc, bank_name, upi_id,
        admin_review_status, cash_paid_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'UNPAID', ?)
    `, [
      reqCode, cleanMemberId, curLvl, chosenOption,
      approvedAmount, upgradeAmount, cashWithdrawal,
      bankDetails.accountHolder || bankDetails.bank_holder_name || '',
      bankDetails.accountNumber || bankDetails.bank_account_number || '',
      bankDetails.ifsc || bankDetails.bank_ifsc || '',
      bankDetails.bankName || bankDetails.bank_name || '',
      bankDetails.upiId || bankDetails.upi_id || '',
      nowIso
    ]);

    persistDatabase();
    return {
      success: true,
      requestCode: reqCode,
      chosenOption,
      totalApproved: approvedAmount,
      upgradeAmount,
      requestedCashWithdrawal: cashWithdrawal
    };
  },

  // ---------------------------------------------------------------------------
  // 6. Admin Payout Recording & Idempotency Protection
  // ---------------------------------------------------------------------------
  getAllWithdrawalRequests() {
    const db = getDb();
    if (!db) return [];
    const res = db.exec('SELECT * FROM mg_incentive_withdrawal_requests ORDER BY created_at DESC');
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map((row) => {
      const obj = {};
      cols.forEach((c, idx) => (obj[c] = row[idx]));
      return obj;
    });
  },

  recordCashPayment(requestCode, utr, adminId = 'Admin', remarks = 'Bank NEFT/IMPS payout transfer') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const reqRes = db.exec('SELECT * FROM mg_incentive_withdrawal_requests WHERE request_code = ?', [requestCode]);
    if (!reqRes[0] || !reqRes[0].values[0]) throw new Error(`Request ${requestCode} not found`);

    const cols = reqRes[0].columns;
    const req = {};
    cols.forEach((c, idx) => (req[c] = reqRes[0].values[0][idx]));

    // Idempotency: prevent double credit
    if (req.cash_paid_status === 'PAID') {
      return { success: true, message: 'Already paid.', request: req };
    }

    const nowIso = new Date().toISOString();

    // Mark request PAID
    db.run(`
      UPDATE mg_incentive_withdrawal_requests SET
        admin_review_status = 'APPROVED',
        cash_paid_status = 'PAID',
        payment_reference_utr = ?,
        payment_timestamp = ?,
        admin_id = ?,
        admin_remarks = ?
      WHERE request_code = ?
    `, [utr, nowIso, adminId, remarks, requestCode]);

    // Mark member's approved slots as CASH_PAID
    db.run(`
      UPDATE mg_seniority_slot_ledger SET
        payment_status = 'CASH_PAID',
        cash_payment_date = ?,
        cash_payment_utr = ?,
        admin_remarks = ?
      WHERE member_id = ? AND level_number = ? AND admin_review_status = 'APPROVED'
    `, [nowIso, utr, remarks, req.member_id, req.current_level]);

    // Debit wallet if applicable
    db.run(`
      INSERT INTO mg_unified_wallet_transactions (
        member_id, wallet_type, type, category, amount, balance_after,
        reference_id, description, created_at
      ) VALUES (?, 'WITHDRAWAL_CASH', 'DEBIT', 'BANK_CASH_PAYOUT', ?, 0.0, ?, ?, ?)
    `, [
      req.member_id,
      req.requested_cash_withdrawal,
      requestCode,
      `Incentive Payout Disbursed via Bank Transfer (UTR: ${utr})`,
      nowIso
    ]);

    // Handle Option A (Next Level Upgrade) vs Option B (Close Current Level)
    let upgradeCommissions = null;
    if (req.chosen_option === 'OPTION_A_UPGRADE') {
      const nextLvlNum = req.current_level + 1;
      const userRes = db.exec('SELECT id FROM mg_members WHERE member_id = ?', [req.member_id]);
      let userId = userRes[0]?.values[0]?.[0];
      if (!userId) {
        const qRes = db.exec('SELECT user_id FROM mg_member_seniority_queue WHERE member_id = ? LIMIT 1', [req.member_id]);
        userId = qRes[0]?.values[0]?.[0] || req.member_id;
      }
      if (userId) {
        this.assignSequentialSeniority(nextLvlNum, req.member_id, userId, nowIso);
        try { db.run('UPDATE mg_members SET mg_level = ? WHERE id = ?', [nextLvlNum, userId]); } catch (_) {}
      }

      // Level Upgrade Upline Shopping Cash Commission ONLY (canonical lock prevents cross-path duplicate upgrade/credit!)
      const approvedUpgradeFee = Number(req.next_level_upgrade_amount) || 0;
      const cleanMemberId = String(req.member_id || '').trim().toUpperCase();
      const canonicalLockKey = `LEVEL-UPGRADE-CANONICAL:PLAN_STARTER_1100:${cleanMemberId}:L${nextLvlNum}`;
      const existingLock = db.exec('SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?', [canonicalLockKey]);
      if (!existingLock[0] || !existingLock[0].values[0]) {
        try {
          db.run(`
            INSERT INTO mg_plan_financial_idempotency (
              idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
            ) VALUES (?, 'CANONICAL_INTERNAL_LEVEL_UPGRADE', ?, 'PLAN_STARTER_1100', ?, ?, ?)
          `, [canonicalLockKey, cleanMemberId, requestCode, approvedUpgradeFee, nowIso]);
        } catch (_) {}
        if (approvedUpgradeFee > 0) {
          try {
            upgradeCommissions = mgCommissionService.distributeLevelUpgradeCommission(
              requestCode,
              req.member_id,
              approvedUpgradeFee,
              { inTransaction: false, planId: 'PLAN_STARTER_1100', planName: 'Starter', targetLevel: nextLvlNum }
            );
          } catch (commErr) {
            console.error('[Seniority Engine] Level Upgrade Shopping Cash Commission error:', commErr.message);
          }
        }
      }
    } else if (req.chosen_option === 'OPTION_B_CLOSE') {
      db.run("UPDATE mg_member_seniority_queue SET queue_status = 'CLOSED' WHERE member_id = ? AND level_number = ?", [req.member_id, req.current_level]);
    }

    persistDatabase();
    return { success: true, requestCode, utr, status: 'PAID', upgradeCommissions };
  },

  // ---------------------------------------------------------------------------
  // 7. Genuine Retail Sales Profit & Solvency Accounting
  // ---------------------------------------------------------------------------
  recordRetailSalesProfit(orderId, grossSales, cogsRatio = 0.55, opexRatio = 0.15, budgetRatio = 0.40) {
    const db = getDb();
    if (!db) return null;

    const gross = Number(grossSales) || 0;
    const cogs = Math.round(gross * cogsRatio * 100) / 100;
    const grossProfit = Math.round((gross - cogs) * 100) / 100;
    const opex = Math.round(gross * opexRatio * 100) / 100;
    const netProfit = Math.max(0, Math.round((grossProfit - opex) * 100) / 100);
    const budgetPool = Math.round(netProfit * budgetRatio * 100) / 100;

    const nowIso = new Date().toISOString();
    const dateStr = nowIso.split('T')[0];

    db.run(`
      INSERT INTO mg_retail_sales_profit_ledger (
        order_id, order_date, product_sales_gross, product_cost_cogs,
        gross_profit, operating_expenses, net_retail_profit,
        sales_incentive_budget_pool, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [orderId, dateStr, gross, cogs, grossProfit, opex, netProfit, budgetPool, nowIso]);

    persistDatabase();
    return { orderId, gross, cogs, grossProfit, opex, netProfit, budgetPool, createdAt: nowIso };
  },

  getSolvencyOverview() {
    const db = getDb();
    if (!db) return null;

    const profitRes = db.exec(`
      SELECT
        COALESCE(SUM(product_sales_gross), 0) as gross,
        COALESCE(SUM(product_cost_cogs), 0) as cogs,
        COALESCE(SUM(gross_profit), 0) as grossProfit,
        COALESCE(SUM(operating_expenses), 0) as opex,
        COALESCE(SUM(net_retail_profit), 0) as netProfit,
        COALESCE(SUM(sales_incentive_budget_pool), 0) as budgetPool
      FROM mg_retail_sales_profit_ledger
    `);

    let [gross, cogs, grossProfit, opex, netProfit, budgetPool] = [0, 0, 0, 0, 0, 0];
    if (profitRes[0] && profitRes[0].values[0]) {
      [gross, cogs, grossProfit, opex, netProfit, budgetPool] = profitRes[0].values[0].map((v) => Number(v || 0));
    }

    // Strictly real database figures only (NO fabricated fallback financial values when empty!)
    const legacyRefRes = db.exec('SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger');
    const legacyReferrals = Number(legacyRefRes[0]?.values[0]?.[0] || 0);

    let planReferrals = 0;
    try {
      const planRefRes = db.exec(
        "SELECT COALESCE(SUM(commission_amount), 0) FROM mg_plan_referral_attributions WHERE commission_status IN ('CREDITED', 'PAID')"
      );
      planReferrals = Number(planRefRes[0]?.values[0]?.[0] || 0);
    } catch (_) {}

    const totalReferrals = Math.round((legacyReferrals + planReferrals) * 100) / 100;

    const legacySenRes = db.exec(
      "SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_seniority_slot_ledger WHERE payment_status = 'CASH_PAID'"
    );
    const legacySeniorityPaid = Number(legacySenRes[0]?.values[0]?.[0] || 0);

    let planSeniorityPaid = 0;
    try {
      const planSenRes = db.exec(
        "SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_plan_slot_records WHERE payment_status = 'CASH_PAID'"
      );
      planSeniorityPaid = Number(planSenRes[0]?.values[0]?.[0] || 0);
    } catch (_) {}

    // Starter slots are mirrored 1-to-1 into mg_plan_slot_records, so max avoids double counting
    const totalSeniorityPaid = Math.round(Math.max(legacySeniorityPaid, planSeniorityPaid) * 100) / 100;

    const totalDisbursed = Math.round((totalReferrals + totalSeniorityPaid) * 100) / 100;
    const remainingBuffer = Math.round((budgetPool - totalDisbursed) * 100) / 100;
    const isSolvent = budgetPool >= totalDisbursed;

    return {
      grossSales: Math.round(gross * 100) / 100,
      cogs: Math.round(cogs * 100) / 100,
      grossProfit: Math.round(grossProfit * 100) / 100,
      opex: Math.round(opex * 100) / 100,
      netProfit: Math.round(netProfit * 100) / 100,
      salesIncentiveBudgetPool: Math.round(budgetPool * 100) / 100,
      legacyReferralsPaid: Math.round(legacyReferrals * 100) / 100,
      multiPlanReferralsPaid: Math.round(planReferrals * 100) / 100,
      totalReferralsPaid: totalReferrals,
      totalSeniorityPaid,
      totalDisbursed,
      remainingBuffer,
      isSolvent,
      solvencyRatioPercent: budgetPool > 0 ? Math.round((totalDisbursed / budgetPool) * 10000) / 100 : 0
    };
  }
};
