import { getDb, persistDatabase } from '../../db.js';
import { maskAccountNumber } from '../mgAuth.js';

function sanitizeBankSnapshot(acc, revealFull = false) {
  if (!acc) return null;
  const fullAcc = (acc.account_number || '').trim();
  const masked = maskAccountNumber(fullAcc);
  return {
    account_slot: acc.account_slot,
    account_holder_name: acc.account_holder_name || '',
    bank_name: acc.bank_name || '',
    account_number_masked: masked,
    account_number: revealFull ? fullAcc : masked,
    ifsc_code: acc.ifsc_code || '',
    upi_id: acc.upi_id || '',
    is_primary: Boolean(acc.is_primary === 1 || acc.is_primary === true),
    created_at: acc.created_at || null,
    updated_at: acc.updated_at || null
  };
}

export const memberBankService = {
  // 1. Get Member Bank Accounts (Supports up to 2 accounts + Legacy users.bank_* fallback)
  getMemberBankAccounts(memberId, { revealFull = false } = {}) {
    const db = getDb();
    if (!db) return [];

    const cleanId = (memberId || '').trim().toUpperCase();
    const res = db.exec(
      'SELECT * FROM mg_member_bank_accounts WHERE UPPER(member_id) = ? ORDER BY is_primary DESC, account_slot ASC',
      [cleanId]
    );

    if (res[0] && res[0].values.length > 0) {
      const cols = res[0].columns;
      return res[0].values.map((row) => {
        const obj = {};
        cols.forEach((c, idx) => (obj[c] = row[idx]));
        return sanitizeBankSnapshot(obj, revealFull);
      });
    }

    // Legacy fallback: read from users table if member hasn't saved into mg_member_bank_accounts yet
    const uRes = db.exec(`
      SELECT id, member_id, bank_holder_name, bank_name, bank_account_number, bank_ifsc, upi_id, created_at, updated_at
      FROM mg_members WHERE UPPER(member_id) = ?
    `, [cleanId]);

    if (!uRes[0] || !uRes[0].values[0]) return [];
    const [uId, memId, holder, bName, accNo, ifsc, upi, createdAt, updatedAt] = uRes[0].values[0];
    if (!holder && !bName && !accNo && !ifsc && !upi) return [];

    return [
      sanitizeBankSnapshot({
        account_slot: 1,
        account_holder_name: holder || '',
        bank_name: bName || '',
        account_number: accNo || '',
        ifsc_code: ifsc || '',
        upi_id: upi || '',
        is_primary: 1,
        created_at: createdAt,
        updated_at: updatedAt
      }, revealFull)
    ];
  },

  // 2. Save/Update Member Bank Accounts (Up to 2 Accounts) + Immutable Audit History
  saveMemberBankAccounts(memberId, payload = {}, changedBy = 'MEMBER') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanId = (memberId || '').trim().toUpperCase();
    const uRes = db.exec(
      'SELECT id, member_id, bank_holder_name, bank_name, bank_account_number, bank_ifsc, upi_id, created_at, updated_at FROM mg_members WHERE UPPER(member_id) = ?',
      [cleanId]
    );
    if (!uRes[0] || !uRes[0].values[0]) {
      throw new Error(`Member ${cleanId} not found.`);
    }
    const [userId, exactMemberId, legHolder, legBank, legAccNo, legIfsc, legUpi, legCreated, legUpdated] = uRes[0].values[0];

    // Normalize input: support either `accounts: [...]` array OR legacy `bankDetails: { holderName, bankName, accountNumber, ifsc, upiId }`
    let incomingAccounts = [];
    if (Array.isArray(payload.accounts) && payload.accounts.length > 0) {
      incomingAccounts = payload.accounts
        .filter((a) => a && (a.accountHolder || a.account_holder_name || a.bankName || a.bank_name || a.accountNumber || a.account_number || a.ifsc || a.ifsc_code || a.upiId || a.upi_id))
        .slice(0, 2)
        .map((a, idx) => ({
          account_slot: Number(a.account_slot || a.slot || idx + 1) === 2 ? 2 : 1,
          account_holder_name: (a.account_holder_name || a.accountHolder || a.holderName || '').trim(),
          bank_name: (a.bank_name || a.bankName || '').trim(),
          account_number: (a.account_number || a.accountNumber || '').trim(),
          ifsc_code: (a.ifsc_code || a.ifsc || '').trim().toUpperCase(),
          upi_id: (a.upi_id || a.upiId || '').trim(),
          is_primary: Boolean(a.is_primary || a.isPrimary)
        }));
    } else if (payload.bankDetails) {
      const b = payload.bankDetails;
      if (b.holderName || b.bankName || b.accountNumber || b.ifsc || b.upiId) {
        incomingAccounts = [{
          account_slot: 1,
          account_holder_name: (b.holderName || b.account_holder_name || '').trim(),
          bank_name: (b.bankName || b.bank_name || '').trim(),
          account_number: (b.accountNumber || b.account_number || '').trim(),
          ifsc_code: (b.ifsc || b.ifsc_code || '').trim().toUpperCase(),
          upi_id: (b.upiId || b.upi_id || '').trim(),
          is_primary: true
        }];
      }
    }

    if (incomingAccounts.length === 0) {
      return this.getMemberBankAccounts(exactMemberId, { revealFull: true });
    }

    // Determine primary slot cleanly
    const requestedPrimarySlot = payload.primarySlot ? Number(payload.primarySlot) : null;
    let hasPrimary = false;
    incomingAccounts.forEach((acc) => {
      if (requestedPrimarySlot) {
        acc.is_primary = acc.account_slot === requestedPrimarySlot;
      }
      if (acc.is_primary) hasPrimary = true;
    });
    if (!hasPrimary) {
      incomingAccounts[0].is_primary = true;
    }

    const nowIso = new Date().toISOString();

    for (const acc of incomingAccounts) {
      // Load previous state for audit trail
      const prevRes = db.exec(
        'SELECT * FROM mg_member_bank_accounts WHERE UPPER(member_id) = ? AND account_slot = ?',
        [cleanId, acc.account_slot]
      );

      let prevObj = null;
      if (prevRes[0] && prevRes[0].values[0]) {
        const cols = prevRes[0].columns;
        prevObj = {};
        cols.forEach((c, idx) => (prevObj[c] = prevRes[0].values[0][idx]));
      } else if (acc.account_slot === 1 && (legHolder || legBank || legAccNo || legIfsc || legUpi)) {
        prevObj = {
          account_slot: 1,
          account_holder_name: legHolder || '',
          bank_name: legBank || '',
          account_number: legAccNo || '',
          ifsc_code: legIfsc || '',
          upi_id: legUpi || '',
          is_primary: 1,
          created_at: legCreated,
          updated_at: legUpdated
        };
      }

      const isPrimaryInt = acc.is_primary ? 1 : 0;

      // Determine if anything actually changed
      const changed = !prevObj ||
        prevObj.account_holder_name !== acc.account_holder_name ||
        prevObj.bank_name !== acc.bank_name ||
        prevObj.account_number !== acc.account_number ||
        prevObj.ifsc_code !== acc.ifsc_code ||
        (prevObj.upi_id || '') !== acc.upi_id ||
        Number(prevObj.is_primary) !== isPrimaryInt;

      if (prevRes[0] && prevRes[0].values[0]) {
        db.run(`
          UPDATE mg_member_bank_accounts SET
            account_holder_name = ?,
            bank_name = ?,
            account_number = ?,
            ifsc_code = ?,
            upi_id = ?,
            is_primary = ?,
            updated_at = ?
          WHERE UPPER(member_id) = ? AND account_slot = ?
        `, [
          acc.account_holder_name, acc.bank_name, acc.account_number,
          acc.ifsc_code, acc.upi_id, isPrimaryInt, nowIso, cleanId, acc.account_slot
        ]);
      } else {
        db.run(`
          INSERT INTO mg_member_bank_accounts (
            member_id, user_id, account_slot,
            account_holder_name, bank_name, account_number, ifsc_code, upi_id,
            is_primary, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          exactMemberId, userId, acc.account_slot,
          acc.account_holder_name, acc.bank_name, acc.account_number,
          acc.ifsc_code, acc.upi_id, isPrimaryInt, nowIso, nowIso
        ]);
      }

      if (changed) {
        let actionType = 'CREATED';
        if (prevObj) {
          const onlyPrimaryChanged =
            prevObj.account_holder_name === acc.account_holder_name &&
            prevObj.bank_name === acc.bank_name &&
            prevObj.account_number === acc.account_number &&
            prevObj.ifsc_code === acc.ifsc_code &&
            (prevObj.upi_id || '') === acc.upi_id &&
            Number(prevObj.is_primary) !== isPrimaryInt;
          actionType = onlyPrimaryChanged ? 'PRIMARY_CHANGED' : 'UPDATED';
        }

        // Store masked account number in audit JSON so sensitive numbers are never exposed in logs/audit exports
        const prevMasked = prevObj ? {
          account_slot: prevObj.account_slot,
          account_holder_name: prevObj.account_holder_name,
          bank_name: prevObj.bank_name,
          account_number_masked: maskAccountNumber(prevObj.account_number),
          ifsc_code: prevObj.ifsc_code,
          upi_id: prevObj.upi_id || '',
          is_primary: Number(prevObj.is_primary) === 1
        } : null;

        const newMasked = {
          account_slot: acc.account_slot,
          account_holder_name: acc.account_holder_name,
          bank_name: acc.bank_name,
          account_number_masked: maskAccountNumber(acc.account_number),
          ifsc_code: acc.ifsc_code,
          upi_id: acc.upi_id || '',
          is_primary: acc.is_primary
        };

        db.run(`
          INSERT INTO mg_member_bank_audit_history (
            member_id, account_slot, action_type,
            previous_details_json, new_details_json, changed_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [
          exactMemberId,
          acc.account_slot,
          actionType,
          prevMasked ? JSON.stringify(prevMasked) : null,
          JSON.stringify(newMasked),
          changedBy,
          nowIso
        ]);
      }
    }

    // Sync active Primary account back to users.bank_* columns for 100% backwards compatibility
    const primaryAcc = incomingAccounts.find((a) => a.is_primary) || incomingAccounts[0];
    if (primaryAcc) {
      db.run(`
        UPDATE mg_members SET
          bank_holder_name = ?,
          bank_name = ?,
          bank_account_number = ?,
          bank_ifsc = ?,
          upi_id = ?,
          updated_at = ?
        WHERE id = ?
      `, [
        primaryAcc.account_holder_name,
        primaryAcc.bank_name,
        primaryAcc.account_number,
        primaryAcc.ifsc_code,
        primaryAcc.upi_id,
        nowIso,
        userId
      ]);
    }

    persistDatabase();
    return this.getMemberBankAccounts(exactMemberId, { revealFull: true });
  },

  // 3. Get Immutable Bank Details Audit History
  getMemberBankAuditHistory(memberId) {
    const db = getDb();
    if (!db) return [];

    const cleanId = (memberId || '').trim().toUpperCase();
    const res = db.exec(
      'SELECT * FROM mg_member_bank_audit_history WHERE UPPER(member_id) = ? ORDER BY audit_id DESC LIMIT 50',
      [cleanId]
    );
    if (!res[0]) return [];
    const cols = res[0].columns;
    return res[0].values.map((row) => {
      const obj = {};
      cols.forEach((c, idx) => (obj[c] = row[idx]));
      try { obj.previous_details = obj.previous_details_json ? JSON.parse(obj.previous_details_json) : null; } catch (_) { obj.previous_details = null; }
      try { obj.new_details = obj.new_details_json ? JSON.parse(obj.new_details_json) : null; } catch (_) { obj.new_details = null; }
      return obj;
    });
  },

  // 4. Get Full Admin Member Profile + Bank Details + Audit History (Authorization Enforced)
  getAdminFullMemberDetails(memberId, { canViewFullBank = false, origin = '' } = {}) {
    const db = getDb();
    if (!db) return null;

    const cleanId = (memberId || '').trim().toUpperCase();
    const uRes = db.exec(`
      SELECT id, shopping_user_id, member_id, name, email, phone,
             sponsor_id, membership_status, membership_activated_at, mg_level,
             address_line1, address_line2, city, state, pincode,
             created_at, updated_at
      FROM mg_members WHERE UPPER(member_id) = ?
    `, [cleanId]);

    if (!uRes[0] || !uRes[0].values[0]) return null;
    const cols = uRes[0].columns;
    const user = {};
    cols.forEach((c, idx) => (user[c] = uRes[0].values[0][idx]));

    // Lookup sponsor name
    let sponsorName = null;
    if (user.sponsor_id) {
      const spRes = db.exec('SELECT name FROM mg_members WHERE UPPER(member_id) = ?', [user.sponsor_id.toUpperCase()]);
      sponsorName = spRes[0]?.values[0]?.[0] || null;
    }

    const baseOrigin = origin || 'https://magizhshopping.com';
    const addressParts = [user.address_line1, user.address_line2, user.city, user.state, user.pincode]
      .filter((p) => p && String(p).trim().length > 0);

    const profile = {
      id: user.id,
      member_id: user.member_id,
      full_name: user.name,
      mobile_number: user.phone,
      email_address: user.email,
      membership_status: user.membership_status,
      membership_activation_date: user.membership_activated_at || null,
      mg_level: user.mg_level || 1,
      referral_id: user.member_id,
      sponsor_member_id: user.sponsor_id || null,
      sponsor_name: sponsorName,
      referral_link: `${baseOrigin}/join/${user.member_id}`,
      address: {
        line1: user.address_line1 || '',
        line2: user.address_line2 || '',
        city: user.city || '',
        state: user.state || '',
        pincode: user.pincode || '',
        formatted: addressParts.length > 0 ? addressParts.join(', ') : 'Not provided'
      },
      registration_date: user.created_at
    };

    const bankAccounts = this.getMemberBankAccounts(user.member_id, { revealFull: canViewFullBank });
    const bankAuditHistory = this.getMemberBankAuditHistory(user.member_id);

    return {
      profile,
      bankAccounts,
      primaryBankAccount: bankAccounts.find((b) => b.is_primary) || bankAccounts[0] || null,
      canViewFullAccountNumber: Boolean(canViewFullBank),
      bankAuditHistory
    };
  }
};
