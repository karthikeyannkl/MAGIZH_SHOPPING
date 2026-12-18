import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDb, persistDatabase } from '../../db.js';
import { ORIGINAL_STARTER_PLAN_ID } from '../mgSchema.js';
import { membershipService } from './membershipService.js';
import { referralService } from './referralService.js';
import { mgWalletService } from './mgWalletService.js';
import { mgCommissionService } from './mgCommissionService.js';
import { mgSeniorityQueueService } from './mgSeniorityQueueService.js';
import { mgEmailService } from './mgEmailService.js';
import { mgCompanyAndExpiryService, computeBatchExpiryIso, COMPANY_MEMBER_ID } from './mgCompanyAndExpiryService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT = path.join(__dirname, '..', '..', 'uploads');

function rowsToArray(res) {
  if (!res[0]) return [];
  const cols = res[0].columns;
  return res[0].values.map((row) => {
    const obj = {};
    cols.forEach((c, idx) => (obj[c] = row[idx]));
    return obj;
  });
}

function rowToObj(res, idx = 0) {
  if (!res[0] || !res[0].values[idx]) return null;
  const cols = res[0].columns;
  const obj = {};
  cols.forEach((c, i) => (obj[c] = res[0].values[idx][i]));
  return obj;
}

function saveBase64Screenshot(dataUrl, filePrefix) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  const trimmed = dataUrl.trim();
  if (!trimmed.startsWith('data:image/')) return trimmed;
  const match = trimmed.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
  if (!match) throw new Error('Invalid image format. Only PNG, JPG, JPEG, WEBP, or GIF images are allowed.');
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) throw new Error('Uploaded payment screenshot is empty.');
  if (buffer.length > 6 * 1024 * 1024) throw new Error('Screenshot exceeds 6 MB limit.');
  const dir = path.join(UPLOADS_ROOT, 'screenshots');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const safePrefix = filePrefix.replace(/[^A-Za-z0-9_-]/g, '');
  const filename = `${safePrefix}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), buffer);
  return `/uploads/screenshots/${filename}`;
}

export function normalizePlanValidity(rawDurationType, rawDurationMonths = undefined, rawCustomDays = null) {
  const upper = String(rawDurationType || '').trim().toUpperCase();

  // Permanent Lifetime validity — strictly separate from numeric months!
  if (upper === 'LIFETIME') {
    return {
      dbDurationType: 'LIFETIME',
      durationMonths: null,
      durationDays: null,
      validityKey: 'LIFETIME',
      validityLabel: 'Lifetime',
      isLifetime: true,
    };
  }

  // Check explicit duration_months (1..12) when not CUSTOM days-only
  let months = null;
  const monthTokenMatch = upper.match(/^(\d+)_MONTHS?$/);
  if (monthTokenMatch) {
    months = Math.floor(Number(monthTokenMatch[1]));
  } else if (upper === '1_YEAR') {
    months = 12;
  } else if (upper === '2_YEARS') {
    months = 24;
  } else if (
    rawDurationMonths !== undefined &&
    rawDurationMonths !== null &&
    String(rawDurationMonths).trim() !== '' &&
    Number(rawDurationMonths) > 0
  ) {
    months = Math.floor(Number(rawDurationMonths));
  }

  if (months !== null) {
    if (isNaN(months) || months < 1 || months > 24) {
      throw new Error('Plan validity must be between 1 and 12 Months, or Lifetime.');
    }
    // Map cleanly to Migration 004 CHECK-compatible duration_type while storing authoritative duration_months!
    let dbDurationType = 'CUSTOM';
    let durationDays = months * 30;
    if (months === 3) {
      dbDurationType = '3_MONTHS';
      durationDays = 90;
    } else if (months === 6) {
      dbDurationType = '6_MONTHS';
      durationDays = 180;
    } else if (months === 12) {
      dbDurationType = '1_YEAR';
      durationDays = 365;
    } else if (months === 24) {
      dbDurationType = '2_YEARS';
      durationDays = 730;
    }
    const validityKey = months === 1 ? '1_MONTH' : `${months}_MONTHS`;
    const validityLabel = months === 1 ? '1 Month' : `${months} Months`;
    return {
      dbDurationType,
      durationMonths: months,
      durationDays,
      validityKey,
      validityLabel,
      isLifetime: false,
    };
  }

  if (upper === 'CUSTOM') {
    const d = Number(rawCustomDays);
    if (isNaN(d) || d < 1 || d > 36500) {
      throw new Error('Custom duration must be a valid positive number of days (1 to 36500).');
    }
    const cleanDays = Math.floor(d);
    return {
      dbDurationType: 'CUSTOM',
      durationMonths: null,
      durationDays: cleanDays,
      validityKey: 'CUSTOM',
      validityLabel: `${cleanDays} Days`,
      isLifetime: false,
    };
  }

  throw new Error(`Unsupported duration type: ${rawDurationType}`);
}

export function formatPlanValidityMeta(row = {}) {
  const dt = String(row.duration_type || '').toUpperCase();
  if (dt === 'LIFETIME') {
    return {
      duration_months: null,
      validity_key: 'LIFETIME',
      validity_label: 'Lifetime',
      is_lifetime: true,
    };
  }
  const explicitMonths =
    row.duration_months !== null && row.duration_months !== undefined && Number(row.duration_months) > 0
      ? Math.floor(Number(row.duration_months))
      : null;
  let months = explicitMonths;
  if (months === null) {
    const m = dt.match(/^(\d+)_MONTHS?$/);
    if (m) months = Math.floor(Number(m[1]));
    else if (dt === '1_YEAR') months = 12;
    else if (dt === '2_YEARS') months = 24;
    else if (dt === 'CUSTOM' && Number(row.duration_days) === 270) months = 9;
  }
  if (months !== null && months >= 1) {
    return {
      duration_months: months,
      validity_key: months === 1 ? '1_MONTH' : `${months}_MONTHS`,
      validity_label: months === 1 ? '1 Month' : `${months} Months`,
      is_lifetime: false,
    };
  }
  const days = Number(row.duration_days || 0);
  return {
    duration_months: null,
    validity_key: 'CUSTOM',
    validity_label: days > 0 ? `${days} Days` : dt || 'Custom',
    is_lifetime: false,
  };
}

export function resolveDurationDays(durationType, customDays = null, durationMonths = undefined) {
  return normalizePlanValidity(durationType, durationMonths, customDays).durationDays;
}

function addDaysIso(baseIso, days) {
  if (days === null || days === undefined) return null;
  const dt = new Date(baseIso);
  dt.setUTCDate(dt.getUTCDate() + Number(days));
  return dt.toISOString();
}

function buildDefaultLevelsForNewPlan(joiningAmount) {
  const base = Number(joiningAmount) || 1100;
  const scale = Math.max(1, Math.round((base / 1100) * 10) / 10);
  const round100 = (n) => Math.max(100, Math.round(n / 100) * 100);
  return [
    { level_number: 1, name: 'Level 1 (Entry)', upgrade_amount: base, required_qualifying_count: 5, max_slots_per_member: 5, incentive_amount_per_slot: round100(1000 * scale), referral_qualification_required: 3 },
    { level_number: 2, name: 'Level 2 (Bronze)', upgrade_amount: round100(3500 * scale), required_qualifying_count: 10, max_slots_per_member: 5, incentive_amount_per_slot: round100(2000 * scale), referral_qualification_required: 6 },
    { level_number: 3, name: 'Level 3 (Silver)', upgrade_amount: round100(7000 * scale), required_qualifying_count: 10, max_slots_per_member: 5, incentive_amount_per_slot: round100(4000 * scale), referral_qualification_required: 9 },
    { level_number: 4, name: 'Level 4 (Gold)', upgrade_amount: round100(15000 * scale), required_qualifying_count: 5, max_slots_per_member: 5, incentive_amount_per_slot: round100(6000 * scale), referral_qualification_required: 12 },
    { level_number: 5, name: 'Level 5 (Diamond)', upgrade_amount: round100(25000 * scale), required_qualifying_count: 5, max_slots_per_member: 5, incentive_amount_per_slot: round100(10000 * scale), referral_qualification_required: 15 },
    { level_number: 6, name: 'Level 6 (Crown)', upgrade_amount: round100(40000 * scale), required_qualifying_count: 5, max_slots_per_member: 5, incentive_amount_per_slot: round100(16000 * scale), referral_qualification_required: 18 },
    { level_number: 7, name: 'Level 7 (Ambassador)', upgrade_amount: round100(60000 * scale), required_qualifying_count: 5, max_slots_per_member: 5, incentive_amount_per_slot: round100(24000 * scale), referral_qualification_required: 21 }
  ];
}

export const mgMultiPlanService = {
  // =========================================================================
  // 1. ADMIN PLAN MANAGEMENT (CRUD, VERSIONING, DURATION & AUDIT)
  // =========================================================================
  listPlans({ includeInactive = false } = {}) {
    const db = getDb();
    if (!db) return [];
    let sql = 'SELECT * FROM mg_membership_plans';
    if (!includeInactive) sql += " WHERE status = 'ACTIVE'";
    sql += ' ORDER BY is_original_plan DESC, joining_amount ASC, created_at ASC';
    const plans = rowsToArray(db.exec(sql));

    return plans.map((p) => {
      let benefits = [];
      try { benefits = JSON.parse(p.benefits_json || '[]'); } catch (_) {}
      const activeCnt = db.exec(
        "SELECT COUNT(*) FROM mg_member_plan_enrollments WHERE plan_id = ? AND enrollment_status IN ('ACTIVE','GRACE_PERIOD')",
        [p.plan_id]
      )[0]?.values[0]?.[0] || 0;
      const pendingCnt = db.exec(
        "SELECT COUNT(*) FROM mg_member_plan_enrollments WHERE plan_id = ? AND enrollment_status IN ('PENDING_PAYMENT','PAYMENT_SUBMITTED')",
        [p.plan_id]
      )[0]?.values[0]?.[0] || 0;
      const expiredCnt = db.exec(
        "SELECT COUNT(*) FROM mg_member_plan_enrollments WHERE plan_id = ? AND enrollment_status = 'EXPIRED'",
        [p.plan_id]
      )[0]?.values[0]?.[0] || 0;
      const levelCnt = db.exec(
        'SELECT COUNT(*) FROM mg_plan_level_configurations WHERE plan_id = ?',
        [p.plan_id]
      )[0]?.values[0]?.[0] || 0;

      const valMeta = formatPlanValidityMeta(p);
      return {
        ...p,
        ...valMeta,
        benefits,
        referral_payout_enabled: Boolean(p.referral_payout_enabled),
        is_original_plan: Boolean(p.is_original_plan),
        stats: {
          activeMembers: activeCnt,
          pendingApprovals: pendingCnt,
          expiredMembers: expiredCnt,
          configuredLevels: levelCnt
        }
      };
    });
  },

  getPlan(planIdOrCode) {
    const db = getDb();
    if (!db || !planIdOrCode) return null;
    const clean = String(planIdOrCode).trim();
    const row = rowToObj(
      db.exec('SELECT * FROM mg_membership_plans WHERE plan_id = ? OR UPPER(plan_code) = ?', [clean, clean.toUpperCase()]),
      0
    );
    if (!row) return null;
    let benefits = [];
    try { benefits = JSON.parse(row.benefits_json || '[]'); } catch (_) {}
    const levels = this.getPlanLevels(row.plan_id);
    const versions = rowsToArray(
      db.exec('SELECT * FROM mg_membership_plan_versions WHERE plan_id = ? ORDER BY version_number DESC LIMIT 20', [row.plan_id])
    );
    const valMeta = formatPlanValidityMeta(row);
    return {
      ...row,
      ...valMeta,
      benefits,
      referral_payout_enabled: Boolean(row.referral_payout_enabled),
      is_original_plan: Boolean(row.is_original_plan),
      levels,
      versions
    };
  },

  createPlan(payload = {}, adminId = 'Admin') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const planName = String(payload.plan_name || payload.planName || '').trim();
    const rawCode = String(payload.plan_code || payload.planCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const joiningAmount = Number(payload.joining_amount ?? payload.joiningAmount);
    const rawDurInput = payload.validity_key || payload.validityKey || payload.duration_type || payload.durationType || '12_MONTHS';
    const normVal = normalizePlanValidity(
      rawDurInput,
      payload.duration_months ?? payload.durationMonths,
      payload.duration_days ?? payload.durationDays
    );
    const durationType = normVal.dbDurationType;
    const durationDays = normVal.durationDays;
    const durationMonths = normVal.durationMonths;
    const graceDays = Math.max(0, Number(payload.grace_period_days ?? payload.gracePeriodDays ?? 15));

    if (!planName || planName.length < 2) throw new Error('Plan name is required (minimum 2 characters).');
    if (!rawCode || rawCode.length < 2) throw new Error('Unique plan code is required (e.g., GROWTH, PREMIUM, ELITE).');
    if (isNaN(joiningAmount) || joiningAmount <= 0) throw new Error('Joining amount must be greater than ₹0.');

    const dup = db.exec('SELECT plan_id FROM mg_membership_plans WHERE UPPER(plan_code) = ?', [rawCode]);
    if (dup[0] && dup[0].values[0]) {
      throw new Error(`Plan code "${rawCode}" already exists. Please choose a unique plan code.`);
    }

    const planId = `PLAN_${rawCode}_${Math.round(joiningAmount)}`;
    const description = String(payload.description || '').trim();
    const benefitsArr = Array.isArray(payload.benefits)
      ? payload.benefits.map((b) => String(b).trim()).filter(Boolean)
      : typeof payload.benefits === 'string'
        ? payload.benefits.split('\n').map((s) => s.trim()).filter(Boolean)
        : [];

    const actCash = Math.max(0, Number(payload.activation_shopping_cash ?? payload.activationShoppingCash ?? 0));
    const actCoins = Math.max(0, Number(payload.activation_mg_coins ?? payload.activationMgCoins ?? 0));
    const refEnabled = Boolean(payload.referral_payout_enabled ?? payload.referralPayoutEnabled ?? false) ? 1 : 0;
    const t1 = Math.max(0, Number(payload.referral_tier1_amount ?? 20));
    const t2 = Math.max(0, Number(payload.referral_tier2_amount ?? 30));
    const t3 = Math.max(0, Number(payload.referral_tier3_amount ?? 50));
    const t4 = Math.max(0, Number(payload.referral_tier4_amount ?? 100));
    const t5 = Math.max(0, Number(payload.referral_tier5_amount ?? 0));
    const status = payload.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const nowIso = new Date().toISOString();

    db.run('BEGIN TRANSACTION');
    try {
      db.run(`
        INSERT INTO mg_membership_plans (
          plan_id, plan_code, plan_name, joining_amount,
          duration_type, duration_days, duration_months, grace_period_days,
          description, benefits_json,
          activation_shopping_cash, activation_mg_coins,
          referral_payout_enabled, referral_tier1_amount, referral_tier2_amount, referral_tier3_amount, referral_tier4_amount, referral_tier5_amount,
          is_original_plan, status, current_version, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 1, ?, ?, ?)
      `, [
        planId, rawCode, planName, joiningAmount,
        durationType, durationDays, durationMonths, graceDays,
        description, JSON.stringify(benefitsArr),
        actCash, actCoins,
        refEnabled, t1, t2, t3, t4, t5,
        status, adminId, nowIso, nowIso
      ]);

      // Seed isolated 5-level referral config for the new plan (L5 defaults to 0% / OFF)
      db.run(`
        INSERT OR IGNORE INTO mg_plan_five_level_config (
          plan_id, l1_enabled, l2_enabled, l3_enabled, l4_enabled, l5_enabled,
          l1_amount, l2_amount, l3_amount, l4_amount, l5_amount,
          l1_percent, l2_percent, l3_percent, l4_percent, l5_percent,
          max_total_percent, payout_enabled, updated_by, updated_at
        ) VALUES (?, 1, 1, 1, 1, 0, ?, ?, ?, ?, ?, 2.0, 3.0, 5.0, 10.0, 0.0, 30.0, ?, ?, ?)
      `, [planId, t1, t2, t3, t4, t5, refEnabled, adminId, nowIso]);

      const snapshot = {
        plan_id: planId,
        plan_code: rawCode,
        plan_name: planName,
        joining_amount: joiningAmount,
        duration_type: durationType,
        duration_days: durationDays,
        duration_months: durationMonths,
        validity_key: normVal.validityKey,
        validity_label: normVal.validityLabel,
        grace_period_days: graceDays,
        activation_shopping_cash: actCash,
        activation_mg_coins: actCoins,
        referral_payout_enabled: Boolean(refEnabled),
        referral_tier1_amount: t1,
        referral_tier2_amount: t2,
        referral_tier3_amount: t3,
        referral_tier4_amount: t4,
        referral_tier5_amount: t5
      };

      db.run(`
        INSERT INTO mg_membership_plan_versions (
          plan_id, version_number, config_snapshot_json, changed_by, change_reason, created_at
        ) VALUES (?, 1, ?, ?, ?, ?)
      `, [planId, JSON.stringify(snapshot), adminId, payload.reason || 'Admin created new membership plan', nowIso]);

      // Seed independent levels for this plan (custom levels OR Starter copy if explicitly requested OR scaled template)
      let levelsToSeed = [];
      if (Array.isArray(payload.levels) && payload.levels.length > 0) {
        levelsToSeed = payload.levels;
      } else if (payload.copyFromPlanId) {
        levelsToSeed = this.getPlanLevels(payload.copyFromPlanId);
      } else {
        levelsToSeed = buildDefaultLevelsForNewPlan(joiningAmount);
      }

      for (const l of levelsToSeed) {
        const lvlNum = Number(l.level_number);
        const upg = Number(l.upgrade_amount) || joiningAmount;
        const reqCnt = Math.max(1, Number(l.required_qualifying_count) || 5);
        const maxSlots = Math.max(1, Number(l.max_slots_per_member) || 5);
        const slotInc = Math.max(0, Number(l.incentive_amount_per_slot) || 1000);
        const totInc = maxSlots * slotInc;
        const refReq = Math.max(0, Number(l.referral_qualification_required ?? lvlNum * 3));
        db.run(`
          INSERT OR IGNORE INTO mg_plan_level_configurations (
            plan_id, level_number, name, upgrade_amount,
            required_qualifying_count, max_slots_per_member, incentive_amount_per_slot,
            total_level_incentive, referral_qualification_required,
            option_a_enabled, option_b_enabled, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
        `, [
          planId, lvlNum, l.name || `Level ${lvlNum}`, upg,
          reqCnt, maxSlots, slotInc, totInc, refReq,
          l.option_a_enabled === false ? 0 : 1,
          l.option_b_enabled === false ? 0 : 1,
          nowIso, nowIso
        ]);
      }

      db.run(`
        INSERT INTO mg_admin_configuration_audit (
          entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
        ) VALUES ('MEMBERSHIP_PLAN', ?, 'CREATE', NULL, ?, ?, ?, ?)
      `, [planId, JSON.stringify(snapshot), adminId, payload.reason || 'Admin created membership plan', nowIso]);

      db.run('COMMIT');
      persistDatabase();
      return this.getPlan(planId);
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  updatePlan(planId, updates = {}, adminId = 'Admin', reason = 'Admin Plan Configuration Update') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const existing = this.getPlan(planId);
    if (!existing) throw new Error(`Membership plan "${planId}" not found.`);

    // Protect original ₹1,100 Starter plan core fee & rules against accidental modification
    if (existing.is_original_plan && updates.joining_amount !== undefined && Number(updates.joining_amount) !== 1100) {
      throw new Error('The original ₹1,100 Starter plan joining amount is protected and cannot be changed.');
    }

    const planName = updates.plan_name !== undefined ? String(updates.plan_name).trim() : existing.plan_name;
    const joiningAmount = updates.joining_amount !== undefined ? Number(updates.joining_amount) : existing.joining_amount;
    if (isNaN(joiningAmount) || joiningAmount <= 0) throw new Error('Joining amount must be greater than ₹0.');

    const validityChanged =
      updates.validity_key !== undefined ||
      updates.validityKey !== undefined ||
      updates.duration_type !== undefined ||
      updates.durationType !== undefined ||
      updates.duration_months !== undefined ||
      updates.durationMonths !== undefined ||
      updates.duration_days !== undefined ||
      updates.durationDays !== undefined;

    let durationType = existing.duration_type;
    let durationDays = existing.duration_days;
    let durationMonths = existing.duration_months ?? null;
    let validityKey = existing.validity_key || formatPlanValidityMeta(existing).validity_key;
    let validityLabel = existing.validity_label || formatPlanValidityMeta(existing).validity_label;

    if (validityChanged) {
      const rawDur =
        updates.validity_key ??
        updates.validityKey ??
        updates.duration_type ??
        updates.durationType ??
        (updates.duration_months !== undefined || updates.durationMonths !== undefined ? 'CUSTOM' : existing.duration_type);
      const rawMonths = updates.duration_months !== undefined ? updates.duration_months : updates.durationMonths;
      const rawDays = updates.duration_days !== undefined ? updates.duration_days : (updates.durationDays ?? existing.duration_days);
      const norm = normalizePlanValidity(rawDur, rawMonths, rawDays);
      durationType = norm.dbDurationType;
      durationDays = norm.durationDays;
      durationMonths = norm.durationMonths;
      validityKey = norm.validityKey;
      validityLabel = norm.validityLabel;
    }
    const graceDays = updates.grace_period_days !== undefined
      ? Math.max(0, Number(updates.grace_period_days))
      : existing.grace_period_days;

    const description = updates.description !== undefined ? String(updates.description).trim() : existing.description;
    const benefitsArr = updates.benefits !== undefined
      ? (Array.isArray(updates.benefits)
          ? updates.benefits.map((b) => String(b).trim()).filter(Boolean)
          : String(updates.benefits).split('\n').map((s) => s.trim()).filter(Boolean))
      : existing.benefits;

    const actCash = updates.activation_shopping_cash !== undefined
      ? Math.max(0, Number(updates.activation_shopping_cash))
      : existing.activation_shopping_cash;
    const actCoins = updates.activation_mg_coins !== undefined
      ? Math.max(0, Number(updates.activation_mg_coins))
      : existing.activation_mg_coins;
    const refEnabled = updates.referral_payout_enabled !== undefined
      ? (updates.referral_payout_enabled ? 1 : 0)
      : (existing.referral_payout_enabled ? 1 : 0);
    const t1 = updates.referral_tier1_amount !== undefined ? Math.max(0, Number(updates.referral_tier1_amount)) : existing.referral_tier1_amount;
    const t2 = updates.referral_tier2_amount !== undefined ? Math.max(0, Number(updates.referral_tier2_amount)) : existing.referral_tier2_amount;
    const t3 = updates.referral_tier3_amount !== undefined ? Math.max(0, Number(updates.referral_tier3_amount)) : existing.referral_tier3_amount;
    const t4 = updates.referral_tier4_amount !== undefined ? Math.max(0, Number(updates.referral_tier4_amount)) : existing.referral_tier4_amount;
    const t5 = updates.referral_tier5_amount !== undefined ? Math.max(0, Number(updates.referral_tier5_amount)) : Number(existing.referral_tier5_amount ?? 0);
    const status = updates.status === 'INACTIVE' ? 'INACTIVE' : updates.status === 'ACTIVE' ? 'ACTIVE' : existing.status;

    const nextVersion = Number(existing.current_version || 1) + 1;
    const nowIso = new Date().toISOString();

    const newSnap = {
      plan_id: existing.plan_id,
      plan_code: existing.plan_code,
      plan_name: planName,
      joining_amount: joiningAmount,
      duration_type: durationType,
      duration_days: durationDays,
      duration_months: durationMonths,
      validity_key: validityKey,
      validity_label: validityLabel,
      grace_period_days: graceDays,
      activation_shopping_cash: actCash,
      activation_mg_coins: actCoins,
      referral_payout_enabled: Boolean(refEnabled),
      referral_tier1_amount: t1,
      referral_tier2_amount: t2,
      referral_tier3_amount: t3,
      referral_tier4_amount: t4,
      referral_tier5_amount: t5,
      status
    };

    db.run('BEGIN TRANSACTION');
    try {
      db.run(`
        UPDATE mg_membership_plans SET
          plan_name = ?, joining_amount = ?,
          duration_type = ?, duration_days = ?, duration_months = ?, grace_period_days = ?,
          description = ?, benefits_json = ?,
          activation_shopping_cash = ?, activation_mg_coins = ?,
          referral_payout_enabled = ?,
          referral_tier1_amount = ?, referral_tier2_amount = ?, referral_tier3_amount = ?, referral_tier4_amount = ?, referral_tier5_amount = ?,
          status = ?, current_version = ?, updated_at = ?
        WHERE plan_id = ?
      `, [
        planName, joiningAmount,
        durationType, durationDays, durationMonths, graceDays,
        description, JSON.stringify(benefitsArr),
        actCash, actCoins,
        refEnabled, t1, t2, t3, t4, t5,
        status, nextVersion, nowIso, existing.plan_id
      ]);

      db.run(`
        UPDATE mg_plan_five_level_config
        SET l1_amount = ?, l2_amount = ?, l3_amount = ?, l4_amount = ?, l5_amount = ?,
            payout_enabled = ?, updated_by = ?, updated_at = ?
        WHERE plan_id = ?
      `, [t1, t2, t3, t4, t5, refEnabled, adminId, nowIso, existing.plan_id]);

      db.run(`
        INSERT INTO mg_membership_plan_versions (
          plan_id, version_number, config_snapshot_json, changed_by, change_reason, created_at
        ) VALUES (?, ?, ?, ?, ?, ?)
      `, [existing.plan_id, nextVersion, JSON.stringify(newSnap), adminId, (reason || 'Admin Plan Update').trim(), nowIso]);

      db.run(`
        INSERT INTO mg_admin_configuration_audit (
          entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
        ) VALUES ('MEMBERSHIP_PLAN', ?, 'UPDATE', ?, ?, ?, ?, ?)
      `, [existing.plan_id, JSON.stringify(existing), JSON.stringify(newSnap), adminId, (reason || 'Admin Plan Update').trim(), nowIso]);

      db.run('COMMIT');
      persistDatabase();
      return this.getPlan(existing.plan_id);
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  // =========================================================================
  // 2. PLAN-SPECIFIC LEVEL CONFIGURATION (INDEPENDENT L1–L7 & FUTURE L8+)
  // =========================================================================
  getPlanLevels(planId) {
    const db = getDb();
    if (!db) return [];
    return rowsToArray(
      db.exec('SELECT * FROM mg_plan_level_configurations WHERE plan_id = ? ORDER BY level_number ASC', [planId])
    ).map((l) => {
      const upg = Number(l.upgrade_amount || 0);
      const scPct = Number(l.shopping_cash_percent || 0);
      const scAmt = Number(l.shopping_cash_amount || 0);
      const mcPct = Number(l.mg_coin_percent || 0);
      const mcAmt = Number(l.mg_coin_amount || 0);
      const incPct = Number(l.level_incentive_percent || 0);
      const totalInc = Number(l.total_level_incentive || 0);
      const roundInc = Number(l.round_total_incentive || 0);
      return {
        ...l,
        shopping_cash_percent: scPct,
        shopping_cash_amount: scAmt,
        mg_coin_percent: mcPct,
        mg_coin_amount: mcAmt,
        level_incentive_percent: incPct,
        round_total_incentive: roundInc > 0 ? roundInc : totalInc,
        effective_shopping_cash: scAmt > 0 ? scAmt : Math.round(((upg * scPct) / 100) * 100) / 100,
        effective_mg_coins: mcAmt > 0 ? mcAmt : Math.round(((upg * mcPct) / 100) * 100) / 100,
        effective_round_incentive: roundInc > 0
          ? roundInc
          : (totalInc > 0 ? totalInc : Math.round(((upg * incPct) / 100) * 100) / 100),
        option_a_enabled: Boolean(l.option_a_enabled),
        option_b_enabled: Boolean(l.option_b_enabled)
      };
    });
  },

  getPlanLevel(planId, levelNumber) {
    const db = getDb();
    if (!db) return null;
    const l = rowToObj(
      db.exec('SELECT * FROM mg_plan_level_configurations WHERE plan_id = ? AND level_number = ?', [planId, Number(levelNumber)]),
      0
    );
    if (!l) return null;
    const upg = Number(l.upgrade_amount || 0);
    const scPct = Number(l.shopping_cash_percent || 0);
    const scAmt = Number(l.shopping_cash_amount || 0);
    const mcPct = Number(l.mg_coin_percent || 0);
    const mcAmt = Number(l.mg_coin_amount || 0);
    const incPct = Number(l.level_incentive_percent || 0);
    const totalInc = Number(l.total_level_incentive || 0);
    const roundInc = Number(l.round_total_incentive || 0);
    return {
      ...l,
      shopping_cash_percent: scPct,
      shopping_cash_amount: scAmt,
      mg_coin_percent: mcPct,
      mg_coin_amount: mcAmt,
      level_incentive_percent: incPct,
      round_total_incentive: roundInc > 0 ? roundInc : totalInc,
      effective_shopping_cash: scAmt > 0 ? scAmt : Math.round(((upg * scPct) / 100) * 100) / 100,
      effective_mg_coins: mcAmt > 0 ? mcAmt : Math.round(((upg * mcPct) / 100) * 100) / 100,
      effective_round_incentive: roundInc > 0
        ? roundInc
        : (totalInc > 0 ? totalInc : Math.round(((upg * incPct) / 100) * 100) / 100),
      option_a_enabled: Boolean(l.option_a_enabled),
      option_b_enabled: Boolean(l.option_b_enabled)
    };
  },

  upsertPlanLevel(planId, levelData = {}, adminId = 'Admin', reason = 'Admin Plan Level Update') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const plan = this.getPlan(planId);
    if (!plan) throw new Error(`Plan "${planId}" not found.`);

    const lvlNum = Number(levelData.level_number);
    if (isNaN(lvlNum) || lvlNum < 1) throw new Error('Valid level_number (>= 1) is required.');

    const existing = this.getPlanLevel(plan.plan_id, lvlNum);
    const name = String(levelData.name || existing?.name || `Level ${lvlNum}`).trim();
    const upgAmt = Math.max(0, Number(levelData.upgrade_amount ?? existing?.upgrade_amount ?? plan.joining_amount));
    const reqCnt = Math.max(1, Number(levelData.required_qualifying_count ?? existing?.required_qualifying_count ?? 5));
    const maxSlots = Math.max(1, Number(levelData.max_slots_per_member ?? existing?.max_slots_per_member ?? 5));
    const slotInc = Math.max(0, Number(levelData.incentive_amount_per_slot ?? existing?.incentive_amount_per_slot ?? 1000));
    const scPct = Math.max(0, Number(levelData.shopping_cash_percent ?? existing?.shopping_cash_percent ?? 0));
    const scAmt = Math.max(0, Number(levelData.shopping_cash_amount ?? existing?.shopping_cash_amount ?? 0));
    const mcPct = Math.max(0, Number(levelData.mg_coin_percent ?? existing?.mg_coin_percent ?? 0));
    const mcAmt = Math.max(0, Number(levelData.mg_coin_amount ?? existing?.mg_coin_amount ?? 0));
    const incPct = Math.max(0, Number(levelData.level_incentive_percent ?? existing?.level_incentive_percent ?? 0));
    const computedTotalFromSlots = Math.round(maxSlots * slotInc * 100) / 100;
    const explicitRoundInc = levelData.round_total_incentive !== undefined && levelData.round_total_incentive !== null
      ? Math.max(0, Number(levelData.round_total_incentive))
      : null;
    const totalInc = explicitRoundInc !== null && explicitRoundInc > 0
      ? explicitRoundInc
      : (computedTotalFromSlots > 0 ? computedTotalFromSlots : Math.round(((upgAmt * incPct) / 100) * 100) / 100);
    const roundTotalInc = explicitRoundInc !== null ? explicitRoundInc : totalInc;
    const refReq = Math.max(0, Number(levelData.referral_qualification_required ?? existing?.referral_qualification_required ?? lvlNum * 3));
    const optA = levelData.option_a_enabled !== undefined ? (levelData.option_a_enabled ? 1 : 0) : (existing ? (existing.option_a_enabled ? 1 : 0) : 1);
    const optB = levelData.option_b_enabled !== undefined ? (levelData.option_b_enabled ? 1 : 0) : (existing ? (existing.option_b_enabled ? 1 : 0) : 1);
    const status = levelData.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const nowIso = new Date().toISOString();

    if (existing) {
      db.run(`
        UPDATE mg_plan_level_configurations SET
          name = ?, upgrade_amount = ?, required_qualifying_count = ?,
          max_slots_per_member = ?, incentive_amount_per_slot = ?, total_level_incentive = ?,
          shopping_cash_percent = ?, shopping_cash_amount = ?,
          mg_coin_percent = ?, mg_coin_amount = ?,
          level_incentive_percent = ?, round_total_incentive = ?,
          referral_qualification_required = ?, option_a_enabled = ?, option_b_enabled = ?,
          status = ?, updated_at = ?
        WHERE plan_id = ? AND level_number = ?
      `, [
        name, upgAmt, reqCnt, maxSlots, slotInc, totalInc,
        scPct, scAmt, mcPct, mcAmt, incPct, roundTotalInc,
        refReq, optA, optB, status, nowIso, plan.plan_id, lvlNum
      ]);
    } else {
      db.run(`
        INSERT INTO mg_plan_level_configurations (
          plan_id, level_number, name, upgrade_amount,
          required_qualifying_count, max_slots_per_member, incentive_amount_per_slot,
          total_level_incentive, shopping_cash_percent, shopping_cash_amount,
          mg_coin_percent, mg_coin_amount, level_incentive_percent, round_total_incentive,
          referral_qualification_required, option_a_enabled, option_b_enabled, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        plan.plan_id, lvlNum, name, upgAmt, reqCnt, maxSlots, slotInc,
        totalInc, scPct, scAmt, mcPct, mcAmt, incPct, roundTotalInc,
        refReq, optA, optB, status, nowIso, nowIso
      ]);
    }

    const updated = this.getPlanLevel(plan.plan_id, lvlNum);
    db.run(`
      INSERT INTO mg_admin_configuration_audit (
        entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
      ) VALUES ('PLAN_LEVEL_CONFIG', ?, ?, ?, ?, ?, ?, ?)
    `, [
      `${plan.plan_id}:L${lvlNum}`,
      existing ? 'UPDATE' : 'CREATE',
      existing ? JSON.stringify(existing) : null,
      JSON.stringify(updated),
      adminId,
      (reason || 'Admin plan level rule update').trim(),
      nowIso
    ]);

    persistDatabase();
    return updated;
  },

  // =========================================================================
  // 2.5 SEQUENTIAL 4-PLAN UNLOCK / PROGRESSION GUARD (V6)
  //     Strictly enforces ordered progression: Starter -> Growth -> Premium -> Elite.
  //     Uses ONLY existing Admin-configured Level 1 completion/upgrade rules
  //     (mg_plan_level_configurations) — ZERO invented thresholds!
  // =========================================================================
  getOrderedActivePlans() {
    const db = getDb();
    if (!db) return [];
    return rowsToArray(db.exec(`
      SELECT * FROM mg_membership_plans
      WHERE status = 'ACTIVE'
      ORDER BY is_original_plan DESC, joining_amount ASC, created_at ASC
    `));
  },

  checkSequentialPlanUnlock(memberId, targetPlanId) {
    const db = getDb();
    if (!db) return { isUnlocked: false, reason: 'Database not initialized.' };

    const ordered = this.getOrderedActivePlans();
    const targetIdx = ordered.findIndex((p) => p.plan_id === targetPlanId);
    if (targetIdx === -1) {
      return { isUnlocked: false, sequenceNumber: 0, totalPlans: ordered.length, reason: `Plan "${targetPlanId}" not found or inactive.` };
    }

    const cleanMemberId = String(memberId || '').trim().toUpperCase();
    const sequenceNumber = targetIdx + 1;

    // Step 1 (Starter Plan) is always unlocked
    if (targetIdx === 0) {
      return {
        isUnlocked: true,
        sequenceNumber,
        totalPlans: ordered.length,
        prerequisitePlanId: null,
        prerequisitePlanName: null,
        prerequisiteStatus: 'NONE',
        progress: null,
        reason: null
      };
    }

    // Preserve any pre-existing ACTIVE/GRACE enrollment (never breaks grandfathered records)
    if (cleanMemberId) {
      const existingTarget = rowToObj(
        db.exec(
          "SELECT enrollment_id, enrollment_status FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? AND plan_id = ? AND enrollment_status IN ('ACTIVE', 'GRACE_PERIOD', 'COMPLETED') LIMIT 1",
          [cleanMemberId, targetPlanId]
        ),
        0
      );
      if (existingTarget) {
        return {
          isUnlocked: true,
          sequenceNumber,
          totalPlans: ordered.length,
          prerequisitePlanId: ordered[targetIdx - 1].plan_id,
          prerequisitePlanName: ordered[targetIdx - 1].plan_name,
          prerequisiteStatus: 'ALREADY_ACTIVE',
          progress: null,
          reason: null
        };
      }
    }

    const prevPlan = ordered[targetIdx - 1];
    const targetPlan = ordered[targetIdx];

    if (!cleanMemberId) {
      return {
        isUnlocked: false,
        sequenceNumber,
        totalPlans: ordered.length,
        prerequisitePlanId: prevPlan.plan_id,
        prerequisitePlanName: prevPlan.plan_name,
        prerequisiteStatus: 'NOT_ENROLLED',
        progress: null,
        reason: `Sequential plan rule: You must first activate and complete "${prevPlan.plan_name}" before selecting "${targetPlan.plan_name}".`
      };
    }

    // Check member's enrollment in prerequisite plan
    const prevEnr = rowToObj(
      db.exec(
        "SELECT * FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? AND plan_id = ? ORDER BY CASE enrollment_status WHEN 'ACTIVE' THEN 1 WHEN 'GRACE_PERIOD' THEN 2 WHEN 'COMPLETED' THEN 3 ELSE 4 END, created_at DESC LIMIT 1",
        [cleanMemberId, prevPlan.plan_id]
      ),
      0
    );

    if (!prevEnr || !['ACTIVE', 'GRACE_PERIOD', 'COMPLETED'].includes(prevEnr.enrollment_status)) {
      const statusLabel = prevEnr ? prevEnr.enrollment_status : 'NOT_ACTIVATED';
      return {
        isUnlocked: false,
        sequenceNumber,
        totalPlans: ordered.length,
        prerequisitePlanId: prevPlan.plan_id,
        prerequisitePlanName: prevPlan.plan_name,
        prerequisiteStatus: statusLabel,
        progress: null,
        reason: `Sequential plan rule: Activate "${prevPlan.plan_name}" first (Current status: ${statusLabel}) before selecting "${targetPlan.plan_name}". Plans cannot be skipped.`
      };
    }

    // V6.5 Sequential Auto-Unlock Rule:
    // As soon as the previous Plan's activation is successfully confirmed by the backend
    // (enrollment_status IN ('ACTIVE', 'GRACE_PERIOD', 'COMPLETED')), automatically unlock
    // the next Plan in sequence (Starter -> Growth -> Premium -> Elite) with ZERO manual Admin intervention!
    return {
      isUnlocked: true,
      sequenceNumber,
      totalPlans: ordered.length,
      prerequisitePlanId: prevPlan.plan_id,
      prerequisitePlanName: prevPlan.plan_name,
      prerequisiteStatus: prevEnr.enrollment_status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVATED',
      progress: null,
      reason: null
    };
  },

  // =========================================================================
  // 3. MULTI-PLAN ENROLLMENT, PAYMENT PROOF & SEPARATE ADMIN APPROVAL
  // =========================================================================
  enrollInPlan({
    shoppingUserId,
    memberId,
    planId,
    name,
    email,
    phone,
    sponsorId,
    paymentUtr = '',
    paymentScreenshotData = '',
    paymentScreenshotUrl = '',
    paymentMethod = 'UPI',
    idempotencyKey = null
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const plan = this.getPlan(planId);
    if (!plan) throw new Error(`Membership plan "${planId}" not found.`);
    if (plan.status !== 'ACTIVE') throw new Error(`Plan "${plan.plan_name}" is currently inactive.`);

    // Idempotency replay check
    if (idempotencyKey) {
      const idemRow = rowToObj(db.exec('SELECT * FROM mg_member_plan_enrollments WHERE idempotency_key = ?', [String(idempotencyKey)]), 0);
      if (idemRow) {
        return { success: true, alreadyEnrolled: true, duplicatePrevented: true, enrollment: idemRow };
      }
    }

    // Resolve or initialize the member's SINGLE canonical MGxxxxx Member ID (NEVER create a second Member ID!)
    let member = memberId
      ? membershipService.getUserProfile(memberId)
      : membershipService.getMemberByShoppingUser(shoppingUserId, email || null, phone || null);

    if (!member) {
      if (!shoppingUserId || String(shoppingUserId).toLowerCase() === 'cust-guest') {
        throw new Error('Authenticated Shopping account is required to purchase a membership plan.');
      }
      const joined = membershipService.joinFromShoppingUser({
        shoppingUserId,
        name,
        email,
        phone,
        sponsorId
      });
      member = joined.member;
    }

    const cleanMemberId = member.member_id.trim().toUpperCase();

    // V6 Sequential Plan Unlock Enforcement (NEVER allow skipping Starter -> Growth -> Premium -> Elite!)
    const seqCheck = this.checkSequentialPlanUnlock(cleanMemberId, plan.plan_id);
    if (!seqCheck.isUnlocked) {
      throw new Error(seqCheck.reason || `You must complete the previous membership plan before activating "${plan.plan_name}".`);
    }

    // Prevent duplicate active or pending enrollment for the same member + same plan
    const existingEnr = rowToObj(
      db.exec(
        "SELECT * FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? AND plan_id = ? AND enrollment_status IN ('PENDING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE', 'GRACE_PERIOD') LIMIT 1",
        [cleanMemberId, plan.plan_id]
      ),
      0
    );
    if (existingEnr) {
      // Refresh live expiry first in case it just passed grace period
      const refreshed = this.evaluateEnrollmentExpiry(existingEnr.enrollment_id);
      if (refreshed && refreshed.enrollment_status !== 'EXPIRED') {
        throw new Error(
          `Member ${cleanMemberId} already has an ${refreshed.enrollment_status} enrollment (${refreshed.enrollment_id}) in "${plan.plan_name}". Duplicate plan enrollment is blocked.`
        );
      }
    }

    let storedShot = (paymentScreenshotUrl || '').trim();
    if (paymentScreenshotData && String(paymentScreenshotData).trim().startsWith('data:image/')) {
      storedShot = saveBase64Screenshot(paymentScreenshotData, `PLAN_${plan.plan_code}_${cleanMemberId}`);
    } else if (storedShot.startsWith('data:image/')) {
      storedShot = saveBase64Screenshot(storedShot, `PLAN_${plan.plan_code}_${cleanMemberId}`);
    }

    const cleanUtr = String(paymentUtr || '').trim();
    const hasPaymentProof = cleanUtr.length > 0;
    const enrollmentId = `ENR-${plan.plan_code}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 5).toUpperCase()}`;
    const nowIso = new Date().toISOString();

    const snapshot = {
      plan_id: plan.plan_id,
      plan_code: plan.plan_code,
      plan_name: plan.plan_name,
      version_number: plan.current_version,
      joining_amount: plan.joining_amount,
      duration_type: plan.duration_type,
      duration_days: plan.duration_days,
      duration_months: plan.duration_months ?? null,
      validity_key: plan.validity_key,
      validity_label: plan.validity_label,
      grace_period_days: plan.grace_period_days,
      activation_shopping_cash: plan.activation_shopping_cash,
      activation_mg_coins: plan.activation_mg_coins,
      referral_payout_enabled: Boolean(plan.referral_payout_enabled),
      referral_tier1_amount: plan.referral_tier1_amount,
      referral_tier2_amount: plan.referral_tier2_amount,
      referral_tier3_amount: plan.referral_tier3_amount,
      referral_tier4_amount: plan.referral_tier4_amount
    };

    const resolvedSponsor = member.sponsor_id || (sponsorId ? String(sponsorId).trim().toUpperCase() : null);

    db.run(`
      INSERT INTO mg_member_plan_enrollments (
        enrollment_id, member_id, shopping_user_id, plan_id, plan_code,
        plan_version_id, config_snapshot_json, joining_amount,
        payment_method, payment_utr, payment_screenshot_url,
        payment_status, approval_status, enrollment_status,
        current_level, activation_date, expiry_date, grace_until, renewal_count,
        sponsor_id, idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, 1, NULL, NULL, NULL, 0, ?, ?, ?, ?)
    `, [
      enrollmentId,
      cleanMemberId,
      member.shopping_user_id || shoppingUserId || cleanMemberId,
      plan.plan_id,
      plan.plan_code,
      plan.current_version || 1,
      JSON.stringify(snapshot),
      plan.joining_amount,
      paymentMethod || 'UPI',
      cleanUtr,
      storedShot,
      hasPaymentProof ? 'SUBMITTED' : 'PENDING',
      hasPaymentProof ? 'PAYMENT_SUBMITTED' : 'PENDING_PAYMENT',
      resolvedSponsor,
      idempotencyKey ? String(idempotencyKey) : null,
      nowIso,
      nowIso
    ]);

    persistDatabase();

    // Non-blocking transactional emails for plan application / payment submission
    try {
      const mem = membershipService.getUserProfile(cleanMemberId);
      const enrObj = this.getEnrollment(enrollmentId);
      if (mem?.email) {
        mgEmailService.dispatchSafe({
          eventType: 'MEMBERSHIP_APPLICATION_SUBMITTED',
          recipientRole: 'CUSTOMER',
          recipientEmail: mem.email,
          memberId: cleanMemberId,
          idempotencyKey: `MEM_APP:${enrollmentId}`,
          templateData: { name: mem.name, memberId: cleanMemberId, planName: plan.plan_name, amount: plan.joining_amount }
        });
        if (hasPaymentProof) {
          mgEmailService.dispatchSafe({
            eventType: 'PAYMENT_SUBMITTED',
            recipientRole: 'CUSTOMER',
            recipientEmail: mem.email,
            memberId: cleanMemberId,
            idempotencyKey: `PAY_SUB:${enrollmentId}:${paymentUtr}`,
            templateData: { name: mem.name, memberId: cleanMemberId, planName: plan.plan_name, amount: plan.joining_amount, utrNumber: paymentUtr }
          });
        }
      }
      if (hasPaymentProof) {
        mgEmailService.dispatchSafe({
          eventType: 'ADMIN_NEW_PAYMENT_SUBMISSION',
          recipientRole: 'ADMIN',
          memberId: cleanMemberId,
          idempotencyKey: `ADM_PAY_SUB:${enrollmentId}:${paymentUtr}`,
          templateData: { name: mem?.name || cleanMemberId, memberId: cleanMemberId, planName: plan.plan_name, amount: plan.joining_amount, utrNumber: paymentUtr }
        });
      }
      return {
        success: true,
        alreadyEnrolled: false,
        duplicatePrevented: false,
        memberId: cleanMemberId,
        enrollment: enrObj
      };
    } catch (_) {}

    return {
      success: true,
      alreadyEnrolled: false,
      duplicatePrevented: false,
      memberId: cleanMemberId,
      enrollment: this.getEnrollment(enrollmentId)
    };
  },

  submitEnrollmentPayment(enrollmentId, { paymentUtr, paymentScreenshotData = '', paymentScreenshotUrl = '', paymentMethod = 'UPI' }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const enr = this.getEnrollment(enrollmentId);
    if (!enr) throw new Error(`Enrollment "${enrollmentId}" not found.`);
    if (!paymentUtr || !String(paymentUtr).trim()) throw new Error('Bank UTR / Transaction Reference is required.');
    if (enr.enrollment_status === 'ACTIVE') throw new Error('Enrollment is already active.');

    // Re-enforce Sequential Plan Unlock rule at payment proof submission
    const seqCheck = this.checkSequentialPlanUnlock(enr.member_id, enr.plan_id);
    if (!seqCheck.isUnlocked) {
      throw new Error(seqCheck.reason || 'Previous membership plan must be completed before submitting payment for this plan.');
    }

    let storedShot = (paymentScreenshotUrl || '').trim();
    if (paymentScreenshotData && String(paymentScreenshotData).trim().startsWith('data:image/')) {
      storedShot = saveBase64Screenshot(paymentScreenshotData, `PLAN_${enr.plan_code}_${enr.member_id}`);
    } else if (storedShot.startsWith('data:image/')) {
      storedShot = saveBase64Screenshot(storedShot, `PLAN_${enr.plan_code}_${enr.member_id}`);
    }

    const nowIso = new Date().toISOString();
    db.run(`
      UPDATE mg_member_plan_enrollments SET
        payment_method = ?,
        payment_utr = ?,
        payment_screenshot_url = COALESCE(NULLIF(?, ''), payment_screenshot_url),
        payment_status = 'SUBMITTED',
        approval_status = 'PENDING',
        enrollment_status = 'PAYMENT_SUBMITTED',
        updated_at = ?
      WHERE enrollment_id = ?
    `, [paymentMethod || 'UPI', String(paymentUtr).trim(), storedShot, nowIso, enrollmentId]);

    persistDatabase();

    try {
      const mem = membershipService.getUserProfile(enr.member_id);
      const plan = this.getPlan(enr.plan_id);
      const utrClean = String(paymentUtr).trim();
      if (mem?.email) {
        mgEmailService.dispatchSafe({
          eventType: 'PAYMENT_SUBMITTED',
          recipientRole: 'CUSTOMER',
          recipientEmail: mem.email,
          memberId: enr.member_id,
          idempotencyKey: `PAY_SUB:${enrollmentId}:${utrClean}`,
          templateData: { name: mem.name, memberId: enr.member_id, planName: plan?.plan_name || enr.plan_code, amount: enr.joining_amount, utrNumber: utrClean }
        });
      }
      mgEmailService.dispatchSafe({
        eventType: 'ADMIN_NEW_PAYMENT_SUBMISSION',
        recipientRole: 'ADMIN',
        memberId: enr.member_id,
        idempotencyKey: `ADM_PAY_SUB:${enrollmentId}:${utrClean}`,
        templateData: { name: mem?.name || enr.member_id, memberId: enr.member_id, planName: plan?.plan_name || enr.plan_code, amount: enr.joining_amount, utrNumber: utrClean }
      });
      mgEmailService.dispatchSafe({
        eventType: 'ADMIN_PENDING_PAYMENT_APPROVAL',
        recipientRole: 'ADMIN',
        memberId: enr.member_id,
        idempotencyKey: `ADM_PEND_PAY:${enrollmentId}:${utrClean}`,
        templateData: { name: mem?.name || enr.member_id, memberId: enr.member_id, planName: plan?.plan_name || enr.plan_code, amount: enr.joining_amount, utrNumber: utrClean }
      });
    } catch (_) {}

    return { success: true, enrollment: this.getEnrollment(enrollmentId) };
  },

  getEnrollment(enrollmentId) {
    const db = getDb();
    if (!db) return null;
    const row = rowToObj(db.exec('SELECT * FROM mg_member_plan_enrollments WHERE enrollment_id = ?', [enrollmentId]), 0);
    if (!row) return null;
    try { row.config_snapshot = JSON.parse(row.config_snapshot_json || '{}'); } catch (_) { row.config_snapshot = {}; }
    return row;
  },

  approveEnrollment(enrollmentId, adminId = 'Admin', adminNotes = 'Approved plan enrollment payment') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const enr = this.getEnrollment(enrollmentId);
    if (!enr) throw new Error(`Enrollment "${enrollmentId}" not found.`);

    // Strict Idempotency Check: never double-activate or double-credit wallets/referrals!
    const actIdemKey = `ACT-CREDIT-${enr.enrollment_id}`;
    const alreadyCredited = db.exec('SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?', [actIdemKey]);
    if (enr.approval_status === 'APPROVED' && enr.enrollment_status === 'ACTIVE') {
      return {
        success: true,
        alreadyApproved: true,
        duplicatePrevented: true,
        message: 'Enrollment already approved. Duplicate activation and wallet credit prevented.',
        enrollment: enr
      };
    }

    const plan = this.getPlan(enr.plan_id);
    if (!plan) throw new Error(`Associated plan "${enr.plan_id}" not found.`);
    const snap = enr.config_snapshot && enr.config_snapshot.plan_id ? enr.config_snapshot : plan;

    const cleanMemberId = enr.member_id.trim().toUpperCase();
    const member = membershipService.getUserProfile(cleanMemberId);
    if (!member) throw new Error(`Member ${cleanMemberId} not found.`);

    // Re-enforce Sequential Plan Unlock rule at Admin Approval (blocks any bypassed enrollment!)
    const seqCheck = this.checkSequentialPlanUnlock(cleanMemberId, enr.plan_id);
    if (!seqCheck.isUnlocked) {
      throw new Error(seqCheck.reason || `Cannot approve "${plan.plan_name}": prerequisite plan not completed.`);
    }

    const nowIso = new Date().toISOString();
    const effectiveDurationType = snap.duration_type || plan.duration_type || '3_MONTHS';
    const effectiveDurationMonths = effectiveDurationType === 'LIFETIME'
      ? null
      : (snap.duration_months !== undefined ? snap.duration_months : (plan.duration_months ?? null));
    const durationDays = effectiveDurationType === 'LIFETIME' ? null : (snap.duration_days ?? plan.duration_days ?? null);
    const effectiveValidityLabel = effectiveDurationType === 'LIFETIME'
      ? 'Lifetime'
      : (snap.validity_label || formatPlanValidityMeta({ duration_type: effectiveDurationType, duration_months: effectiveDurationMonths, duration_days: durationDays }).validity_label);
    const graceDays = Number(snap.grace_period_days ?? plan.grace_period_days ?? 15);
    const expiryDate = effectiveDurationType === 'LIFETIME'
      ? null
      : computeBatchExpiryIso(nowIso, effectiveDurationType, durationDays, effectiveDurationMonths);
    const graceUntil = expiryDate ? addDaysIso(expiryDate, graceDays) : null;

    const actCash = Number(snap.activation_shopping_cash ?? 0);
    const actCoins = Number(snap.activation_mg_coins ?? 0);

    let seniorityAssigned = null;
    let referralResult = null;
    let walletsCredited = { shoppingCash: 0, mgCoins: 0 };

    db.run('BEGIN TRANSACTION');
    try {
      // 1. Mark enrollment APPROVED & ACTIVE
      db.run(`
        UPDATE mg_member_plan_enrollments SET
          payment_status = 'APPROVED',
          approval_status = 'APPROVED',
          enrollment_status = 'ACTIVE',
          activation_date = ?,
          expiry_date = ?,
          grace_until = ?,
          reviewed_by = ?,
          reviewed_at = ?,
          admin_notes = ?,
          updated_at = ?
        WHERE enrollment_id = ?
      `, [nowIso, expiryDate, graceUntil, adminId, nowIso, adminNotes || 'Approved', nowIso, enr.enrollment_id]);

      // 2. Log expiry/activation lifecycle record
      db.run(`
        INSERT INTO mg_plan_expiry_records (
          enrollment_id, member_id, plan_id, event_type,
          previous_expiry_date, new_expiry_date, renewal_payment_utr, renewal_amount,
          processed_by, notes, created_at
        ) VALUES (?, ?, ?, 'ACTIVATED', NULL, ?, ?, ?, ?, ?, ?)
      `, [
        enr.enrollment_id, cleanMemberId, plan.plan_id,
        expiryDate, enr.payment_utr || '', enr.joining_amount,
        adminId, `Plan "${plan.plan_name}" activated (${snap.duration_type})`, nowIso
      ]);

      // 3. Ensure common member profile status is ACTIVE (NEVER creates a new Member ID!)
      if (member.membership_status !== 'ACTIVE') {
        db.run(
          "UPDATE mg_members SET membership_status = 'ACTIVE', membership_activated_at = COALESCE(membership_activated_at, ?), updated_at = ? WHERE UPPER(member_id) = ?",
          [nowIso, nowIso, cleanMemberId]
        );
      }

      // 3b. V6.6 Approved Latest Plan Expiry Rule:
      //     Finalize any already-expired batches first (never revived!), then extend still-unexpired
      //     membership-origin batches forward (never shorten longer valid expiry; Elite upgrades to Lifetime).
      mgCompanyAndExpiryService.extendUnexpiredBatchesOnPlanActivation({
        memberId: cleanMemberId,
        newPlanId: plan.plan_id,
        newDurationType: effectiveDurationType,
        newDurationDays: durationDays,
        newDurationMonths: effectiveDurationMonths,
        activatedAt: nowIso,
        inTransaction: true,
      });

      // 4. Atomic Idempotent Activation Wallet Credits (Only if configured for this plan & not yet credited!)
      if ((!alreadyCredited[0] || !alreadyCredited[0].values[0]) && (actCash > 0 || actCoins > 0)) {
        db.run(`
          INSERT INTO mg_plan_financial_idempotency (
            idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
          ) VALUES (?, 'PLAN_ACTIVATION_CREDIT', ?, ?, ?, ?, ?)
        `, [actIdemKey, cleanMemberId, plan.plan_id, enr.enrollment_id, actCash + actCoins, nowIso]);

        db.run(`
          INSERT INTO mg_unified_wallets (user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at)
          VALUES (?, ?, ?, ?, 0.0, 0.0, ?)
          ON CONFLICT(member_id) DO UPDATE SET
            shopping_cash_balance = shopping_cash_balance + ?,
            mg_coin_balance = mg_coin_balance + ?,
            updated_at = ?
        `, [member.id, cleanMemberId, actCash, actCoins, nowIso, actCash, actCoins, nowIso]);

        const balRes = db.exec('SELECT shopping_cash_balance, mg_coin_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanMemberId]);
        const [newCashBal, newCoinBal] = balRes[0]?.values[0] || [actCash, actCoins];

        if (actCash > 0) {
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'PLAN_ACTIVATION_BONUS', ?, ?, ?, ?, ?, ?)
          `, [
            cleanMemberId, actCash, newCashBal, enr.enrollment_id,
            `[${plan.plan_name}] Activation Shopping Cash Credit (Enrollment ${enr.enrollment_id})`,
            plan.plan_id,
            nowIso
          ]);
          mgCompanyAndExpiryService.recordMembershipCreditBatch({
            memberId: cleanMemberId,
            planId: plan.plan_id,
            planCode: plan.plan_code,
            planName: plan.plan_name,
            enrollmentId: enr.enrollment_id,
            walletType: 'SHOPPING_CASH',
            creditOrigin: 'MEMBERSHIP_ACTIVATION',
            amount: actCash,
            creditedAt: nowIso,
            durationType: effectiveDurationType,
            durationDays,
            durationMonths: effectiveDurationMonths,
            idempotencyKey: `MCB:${enr.enrollment_id}:SHOPPING_CASH`,
            inTransaction: true,
          });
          walletsCredited.shoppingCash = actCash;
        }

        if (actCoins > 0) {
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'MG_COIN', 'CREDIT', 'PLAN_ACTIVATION_BONUS', ?, ?, ?, ?, ?, ?)
          `, [
            cleanMemberId, actCoins, newCoinBal, enr.enrollment_id,
            `[${plan.plan_name}] Activation MG Coin Credit (Enrollment ${enr.enrollment_id})`,
            plan.plan_id,
            nowIso
          ]);
          mgCompanyAndExpiryService.recordMembershipCreditBatch({
            memberId: cleanMemberId,
            planId: plan.plan_id,
            planCode: plan.plan_code,
            planName: plan.plan_name,
            enrollmentId: enr.enrollment_id,
            walletType: 'MG_COIN',
            creditOrigin: 'MEMBERSHIP_ACTIVATION',
            amount: actCoins,
            creditedAt: nowIso,
            durationType: effectiveDurationType,
            durationDays,
            durationMonths: effectiveDurationMonths,
            idempotencyKey: `MCB:${enr.enrollment_id}:MG_COIN`,
            inTransaction: true,
          });
          walletsCredited.mgCoins = actCoins;
        }
      }

      // 5. Independent Plan-Specific Level 1 Seniority Queue Entry (NEVER touches any other plan!)
      seniorityAssigned = this.assignPlanSequentialSeniority(
        plan.plan_id,
        1,
        enr.enrollment_id,
        cleanMemberId,
        member.id,
        nowIso,
        { skipPersist: true }
      );

      // If this is the original ₹1,100 Starter plan, also mirror into legacy single-plan queue for 100% backward compatibility
      if (plan.is_original_plan) {
        try {
          mgSeniorityQueueService.assignSequentialSeniority(1, cleanMemberId, member.id, nowIso, { skipPersist: true });
        } catch (_) {}
      }

      // 6. Plan-Wise Referral Attribution (ONE canonical sponsor chain, U1-U5, ZERO commission multiplication!)
      // Always execute even when sponsor_id is NULL so unallocated company portions route cleanly to MG786369.
      const sponsorToUse = enr.sponsor_id || member.sponsor_id || null;
      referralResult = this.distributePlanReferralAttribution(
        enr.enrollment_id,
        plan.plan_id,
        cleanMemberId,
        sponsorToUse,
        snap,
        { skipPersist: true }
      );

      db.run('COMMIT');
      persistDatabase();

      // Non-blocking transactional emails (never reverses committed approval!)
      try {
        if (member?.email) {
          mgEmailService.dispatchSafe({
            eventType: 'PAYMENT_APPROVED',
            recipientRole: 'CUSTOMER',
            recipientEmail: member.email,
            memberId: cleanMemberId,
            idempotencyKey: `PAY_APP:${enr.enrollment_id}`,
            templateData: { name: member.name, memberId: cleanMemberId, planName: plan.plan_name, amount: enr.joining_amount, utrNumber: enr.payment_utr }
          });
          mgEmailService.dispatchSafe({
            eventType: 'PLAN_ACTIVATION',
            recipientRole: 'CUSTOMER',
            recipientEmail: member.email,
            memberId: cleanMemberId,
            idempotencyKey: `PLAN_ACT:${enr.enrollment_id}`,
            templateData: { name: member.name, memberId: cleanMemberId, planName: plan.plan_name, coinsCredited: walletsCredited.mgCoins }
          });
          if (walletsCredited.shoppingCash > 0 || walletsCredited.mgCoins > 0) {
            mgEmailService.dispatchSafe({
              eventType: 'WALLET_CREDIT',
              recipientRole: 'CUSTOMER',
              recipientEmail: member.email,
              memberId: cleanMemberId,
              idempotencyKey: `WALLET_ACT:${enr.enrollment_id}`,
              templateData: {
                name: member.name,
                memberId: cleanMemberId,
                amount: walletsCredited.mgCoins || walletsCredited.shoppingCash,
                walletName: 'MG Coin & Shopping Cash Wallets',
                description: `${plan.plan_name} activation credit (${walletsCredited.mgCoins} MG Coins, ₹${walletsCredited.shoppingCash} Shopping Cash)`
              }
            });
          }
        }
        mgEmailService.dispatchSafe({
          eventType: 'ADMIN_MEMBERSHIP_EVENT',
          recipientRole: 'ADMIN',
          memberId: cleanMemberId,
          idempotencyKey: `ADM_PLAN_ACT:${enr.enrollment_id}`,
          templateData: { memberId: cleanMemberId, eventSummary: `${plan.plan_name} Activated`, details: `Enrollment ${enr.enrollment_id} approved by ${adminId}. Seniority #${seniorityAssigned?.seniorityNumber || 1}.` }
        });
      } catch (_) {}

      return {
        success: true,
        alreadyApproved: false,
        duplicatePrevented: false,
        enrollment: this.getEnrollment(enr.enrollment_id),
        walletsCredited,
        seniorityAssigned,
        referralResult
      };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  rejectEnrollment(enrollmentId, adminId = 'Admin', reason = 'Payment verification rejected') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const enr = this.getEnrollment(enrollmentId);
    if (!enr) throw new Error(`Enrollment "${enrollmentId}" not found.`);
    if (enr.enrollment_status === 'ACTIVE') throw new Error('Cannot reject an already active enrollment.');
    const nowIso = new Date().toISOString();
    db.run(`
      UPDATE mg_member_plan_enrollments SET
        payment_status = 'REJECTED',
        approval_status = 'REJECTED',
        enrollment_status = 'REJECTED',
        reviewed_by = ?,
        reviewed_at = ?,
        admin_notes = ?,
        updated_at = ?
      WHERE enrollment_id = ?
    `, [adminId, nowIso, reason || 'Rejected', nowIso, enrollmentId]);
    persistDatabase();

    try {
      const mem = membershipService.getUserProfile(enr.member_id);
      const plan = this.getPlan(enr.plan_id);
      if (mem?.email) {
        mgEmailService.dispatchSafe({
          eventType: 'PAYMENT_REJECTED',
          recipientRole: 'CUSTOMER',
          recipientEmail: mem.email,
          memberId: enr.member_id,
          idempotencyKey: `PAY_REJ:${enrollmentId}:${nowIso.slice(0, 16)}`,
          templateData: { name: mem.name, memberId: enr.member_id, planName: plan?.plan_name || enr.plan_code, utrNumber: enr.payment_utr, reason }
        });
      }
    } catch (_) {}

    return { success: true, enrollment: this.getEnrollment(enrollmentId) };
  },

  // =========================================================================
  // 4. INDEPENDENT PLAN-SPECIFIC SENIORITY & STRICT INCREMENTAL SLOT ENGINE
  // =========================================================================
  assignPlanSequentialSeniority(planId, levelNumber, enrollmentId, memberId, userId, approvalTimestamp, options = {}) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const lvl = Number(levelNumber);
    const cleanMemberId = memberId.trim().toUpperCase();

    // Prevent duplicate seniority entry for the same enrollment in the same (plan_id, level_number)
    const existing = db.exec(
      'SELECT queue_id, seniority_number, queue_status, is_active_head FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = ? AND enrollment_id = ?',
      [planId, lvl, enrollmentId]
    );
    if (existing[0] && existing[0].values[0]) {
      return {
        planId,
        levelNumber: lvl,
        enrollmentId,
        memberId: cleanMemberId,
        seniorityNumber: existing[0].values[0][1],
        queueStatus: existing[0].values[0][2],
        isActiveHead: existing[0].values[0][3] === 1,
        alreadyAssigned: true
      };
    }

    // Strict independent seniority counter scoped ONLY to (plan_id, level_number)
    const maxRes = db.exec(
      'SELECT COALESCE(MAX(seniority_number), 0) FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = ?',
      [planId, lvl]
    );
    const nextSeniorityNumber = (maxRes[0]?.values[0]?.[0] || 0) + 1;

    const headRes = db.exec(
      "SELECT COUNT(*) FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = ? AND is_active_head = 1 AND queue_status = 'ACTIVE'",
      [planId, lvl]
    );
    const hasHead = (headRes[0]?.values[0]?.[0] || 0) > 0;
    const isActiveHead = !hasHead ? 1 : 0;
    const countedFlag = isActiveHead === 1 ? 1 : 0;
    const nowIso = new Date().toISOString();

    db.run(`
      INSERT INTO mg_plan_seniority_queues (
        plan_id, level_number, enrollment_id, member_id, user_id,
        seniority_number, approval_timestamp, active_slots_earned,
        current_slot_progress, counted_in_slot_engine, is_active_head,
        queue_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'ACTIVE', ?)
    `, [planId, lvl, enrollmentId, cleanMemberId, userId, nextSeniorityNumber, approvalTimestamp || nowIso, countedFlag, isActiveHead, nowIso]);

    const slotEvents = this.evaluatePlanSlotOpenings(planId, lvl, {
      ...options,
      triggerEventType: options.triggerEventType || (lvl > 1 ? 'LEVEL_UPGRADE' : 'PLAN_ACTIVATION')
    });

    if (!options.skipPersist) persistDatabase();
    return {
      planId,
      levelNumber: lvl,
      enrollmentId,
      memberId: cleanMemberId,
      seniorityNumber: nextSeniorityNumber,
      isActiveHead: isActiveHead === 1,
      alreadyAssigned: false,
      slotEvents
    };
  },

  evaluatePlanSlotOpenings(planId, levelNumber, options = {}) {
    const db = getDb();
    if (!db) return [];

    const lvl = Number(levelNumber);
    const levelCfg = this.getPlanLevel(planId, lvl);
    if (!levelCfg) return [];

    const planRow = rowToObj(db.exec('SELECT plan_name, plan_code FROM mg_membership_plans WHERE plan_id = ?', [planId]), 0);
    const planLabel = planRow?.plan_name || planId;

    const maxSlots = Math.max(1, Number(levelCfg.max_slots_per_member) || 5);
    const reqPerSlot = Math.max(1, Number(levelCfg.required_qualifying_count) || 5);
    const slotIncentive = Number(levelCfg.incentive_amount_per_slot) || 0;
    const triggerEventType = options.triggerEventType || (lvl > 1 ? 'LEVEL_UPGRADE' : 'PLAN_ACTIVATION');
    const slotEvents = [];

    // Authoritative Eligible Head Selector:
    // 1. Always selects strictly by lowest seniority_number ASC within (plan_id, level_number)
    // 2. Verifies enrollment is ACTIVE or GRACE_PERIOD (never credits expired/rejected enrollment)
    // 3. Auto-completes any head that has already reached maxSlots and promotes next eligible senior
    // 4. Guarantees at most ONE active head in (plan_id, level_number)
    const getOrPromoteHead = () => {
      // First retire any active head that already hit maxSlots or whose enrollment expired/rejected
      const flaggedHeads = rowsToArray(db.exec(`
        SELECT q.queue_id, q.enrollment_id, q.member_id, q.user_id, q.seniority_number,
               q.active_slots_earned, COALESCE(q.current_slot_progress, 0) AS current_slot_progress,
               e.enrollment_status
        FROM mg_plan_seniority_queues q
        LEFT JOIN mg_member_plan_enrollments e ON e.enrollment_id = q.enrollment_id
        WHERE q.plan_id = ? AND q.level_number = ? AND q.is_active_head = 1 AND q.queue_status = 'ACTIVE'
        ORDER BY q.seniority_number ASC
      `, [planId, lvl]));

      let validHead = null;
      for (const h of flaggedHeads) {
        const isEnrollmentEligible = !h.enrollment_status || h.enrollment_status === 'ACTIVE' || h.enrollment_status === 'GRACE_PERIOD';
        if (Number(h.active_slots_earned || 0) >= maxSlots) {
          db.run("UPDATE mg_plan_seniority_queues SET queue_status = 'COMPLETED', is_active_head = 0, current_slot_progress = 0 WHERE queue_id = ?", [h.queue_id]);
          continue;
        }
        if (!isEnrollmentEligible) {
          db.run("UPDATE mg_plan_seniority_queues SET is_active_head = 0 WHERE queue_id = ?", [h.queue_id]);
          continue;
        }
        if (!validHead) {
          validHead = {
            queueId: h.queue_id,
            enrollmentId: h.enrollment_id,
            memberId: String(h.member_id).trim().toUpperCase(),
            userId: h.user_id,
            seniorityNumber: h.seniority_number,
            activeSlotsEarned: Number(h.active_slots_earned || 0),
            currentSlotProgress: Number(h.current_slot_progress || 0)
          };
        } else {
          // Normalize accidental duplicate head flag
          db.run('UPDATE mg_plan_seniority_queues SET is_active_head = 0 WHERE queue_id = ?', [h.queue_id]);
        }
      }
      if (validHead) return validHead;

      // Promote next eligible ACTIVE senior strictly by lowest seniority_number ASC
      const nextHead = rowToObj(db.exec(`
        SELECT q.queue_id, q.enrollment_id, q.member_id, q.user_id, q.seniority_number,
               q.active_slots_earned, COALESCE(q.current_slot_progress, 0) AS current_slot_progress
        FROM mg_plan_seniority_queues q
        LEFT JOIN mg_member_plan_enrollments e ON e.enrollment_id = q.enrollment_id
        WHERE q.plan_id = ? AND q.level_number = ?
          AND q.queue_status = 'ACTIVE'
          AND q.active_slots_earned < ?
          AND (e.enrollment_status IS NULL OR e.enrollment_status IN ('ACTIVE', 'GRACE_PERIOD'))
        ORDER BY q.seniority_number ASC
        LIMIT 1
      `, [planId, lvl, maxSlots]), 0);

      if (nextHead) {
        db.run(
          'UPDATE mg_plan_seniority_queues SET is_active_head = 1, current_slot_progress = COALESCE(current_slot_progress, 0), counted_in_slot_engine = 1 WHERE queue_id = ?',
          [nextHead.queue_id]
        );
        return {
          queueId: nextHead.queue_id,
          enrollmentId: nextHead.enrollment_id,
          memberId: String(nextHead.member_id).trim().toUpperCase(),
          userId: nextHead.user_id,
          seniorityNumber: nextHead.seniority_number,
          activeSlotsEarned: Number(nextHead.active_slots_earned || 0),
          currentSlotProgress: Number(nextHead.current_slot_progress || 0)
        };
      }
      return null;
    };

    if (!getOrPromoteHead()) return slotEvents;

    const uncountedRes = db.exec(
      'SELECT queue_id, member_id, seniority_number FROM mg_plan_seniority_queues WHERE plan_id = ? AND level_number = ? AND COALESCE(counted_in_slot_engine, 0) = 0 ORDER BY seniority_number ASC',
      [planId, lvl]
    );
    if (!uncountedRes[0] || uncountedRes[0].values.length === 0) return slotEvents;

    const nowIso = new Date().toISOString();

    for (const row of uncountedRes[0].values) {
      const [activatingQueueId, activatingMemberId] = row;
      const cleanTriggerMember = String(activatingMemberId || '').trim().toUpperCase();

      const head = getOrPromoteHead();
      if (!head) break;

      // Consume this activating queue entry strictly once
      db.run('UPDATE mg_plan_seniority_queues SET counted_in_slot_engine = 1 WHERE queue_id = ?', [activatingQueueId]);

      // Never count a head's own queue row toward its own slots
      if (activatingQueueId === head.queueId) continue;

      const newProgress = (head.currentSlotProgress || 0) + 1;
      if (newProgress >= reqPerSlot) {
        const nextSlot = head.activeSlotsEarned + 1;
        if (nextSlot <= maxSlots) {
          const idemKey = `SLOT-INC:${planId}:L${lvl}:${head.enrollmentId}:S${nextSlot}`;
          const existingIdem = db.exec('SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?', [idemKey]);
          const alreadyCredited = Boolean(existingIdem[0] && existingIdem[0].values[0]);

          let walletTxId = null;
          let balanceAfter = 0;

          if (!alreadyCredited && slotIncentive > 0) {
            // 1. Record Financial Idempotency Lock (prevents duplicate payment to same senior or double-credit)
            db.run(`
              INSERT INTO mg_plan_financial_idempotency (
                idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
              ) VALUES (?, 'SENIORITY_SLOT_INCENTIVE', ?, ?, ?, ?, ?)
            `, [idemKey, head.memberId, planId, head.enrollmentId, slotIncentive, nowIso]);

            // 2. Credit Eligible Senior Member's Authoritative Wallet (WITHDRAWAL_CASH)
            const memLookup = db.exec('SELECT id FROM mg_members WHERE UPPER(member_id) = ?', [head.memberId]);
            const resolvedUserId = memLookup[0]?.values[0]?.[0] || head.userId || head.memberId;

            db.run(`
              INSERT INTO mg_unified_wallets (
                user_id, member_id, shopping_cash_balance, mg_coin_balance,
                withdrawal_cash_balance, lifetime_earnings, updated_at
              ) VALUES (?, ?, 0.0, 0.0, ?, ?, ?)
              ON CONFLICT(member_id) DO UPDATE SET
                withdrawal_cash_balance = withdrawal_cash_balance + ?,
                lifetime_earnings = lifetime_earnings + ?,
                updated_at = ?
            `, [resolvedUserId, head.memberId, slotIncentive, slotIncentive, nowIso, slotIncentive, slotIncentive, nowIso]);

            const balRes = db.exec('SELECT withdrawal_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [head.memberId]);
            balanceAfter = Number(balRes[0]?.values[0]?.[0] ?? slotIncentive);

            // 3. Write Immutable Wallet Ledger Transaction (tagged with plan_id)
            db.run(`
              INSERT INTO mg_unified_wallet_transactions (
                member_id, wallet_type, type, category, amount, balance_after,
                reference_id, description, plan_id, created_at
              ) VALUES (?, 'WITHDRAWAL_CASH', 'CREDIT', 'SENIORITY_SLOT_INCENTIVE', ?, ?, ?, ?, ?, ?)
            `, [
              head.memberId,
              slotIncentive,
              balanceAfter,
              idemKey,
              `[${planLabel}] Level ${lvl} Slot #${nextSlot} Seniority Incentive (Triggered by ${cleanTriggerMember})`,
              planId,
              nowIso
            ]);
            walletTxId = db.exec('SELECT last_insert_rowid()')[0]?.values[0]?.[0] || null;

            // 4. Write Immutable Seniority Payout Audit Ledger
            db.run(`
              INSERT OR IGNORE INTO mg_seniority_payout_ledger (
                idempotency_key, plan_id, level_number, slot_number,
                trigger_queue_id, trigger_member_id, trigger_event_type,
                recipient_queue_id, recipient_enrollment_id, recipient_member_id, recipient_seniority_number,
                incentive_amount, wallet_type, wallet_tx_id, balance_after, status, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'WITHDRAWAL_CASH', ?, ?, 'CREDITED', ?)
            `, [
              idemKey, planId, lvl, nextSlot,
              activatingQueueId, cleanTriggerMember, triggerEventType,
              head.queueId, head.enrollmentId, head.memberId, head.seniorityNumber,
              slotIncentive, walletTxId, balanceAfter, nowIso
            ]);
          }

          // 5. Record Plan Slot Opening (linked to triggering event & wallet credit)
          db.run(`
            INSERT OR IGNORE INTO mg_plan_slot_records (
              plan_id, level_number, queue_id, enrollment_id, member_id,
              slot_number, required_qualifying_count, completed_qualifying_count,
              slot_opened_at, incentive_amount, eligibility_status,
              admin_review_status, payment_status,
              triggering_queue_id, triggering_member_id, wallet_credited, wallet_tx_ref,
              created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ELIGIBLE', 'APPROVED', 'APPROVED_FOR_PAYMENT', ?, ?, 1, ?, ?)
          `, [
            planId, lvl, head.queueId, head.enrollmentId, head.memberId,
            nextSlot, reqPerSlot, reqPerSlot, nowIso, slotIncentive,
            activatingQueueId, cleanTriggerMember, idemKey, nowIso
          ]);

          // 6. Update Head Slot Counter & Reset Progress Exactly Once
          db.run(
            'UPDATE mg_plan_seniority_queues SET active_slots_earned = ?, current_slot_progress = 0 WHERE queue_id = ?',
            [nextSlot, head.queueId]
          );

          slotEvents.push({
            planId,
            planName: planLabel,
            levelNumber: lvl,
            slotNumber: nextSlot,
            triggerMemberId: cleanTriggerMember,
            triggerEventType,
            recipientMemberId: head.memberId,
            recipientSeniorityNumber: head.seniorityNumber,
            incentiveAmount: slotIncentive,
            walletCredited: !alreadyCredited && slotIncentive > 0,
            walletTxId,
            balanceAfter,
            idempotencyKey: idemKey
          });

          // 7. If head reached maxSlots, mark COMPLETED & promote next eligible senior cleanly
          if (nextSlot >= maxSlots) {
            db.run("UPDATE mg_plan_seniority_queues SET queue_status = 'COMPLETED', is_active_head = 0, current_slot_progress = 0 WHERE queue_id = ?", [head.queueId]);
            getOrPromoteHead();
          }
        }
      } else {
        db.run('UPDATE mg_plan_seniority_queues SET current_slot_progress = ? WHERE queue_id = ?', [newProgress, head.queueId]);
      }
    }

    if (!options.skipPersist) persistDatabase();
    return slotEvents;
  },

  // =========================================================================
  // 5. V6.6 STRICT LEVEL-MATCHED & SAME-PLAN REFERRAL INCOME ROUTING (L1-L7)
  //    - Correction 2: Credit ONLY the eligible Sponsor at the matching Level
  //      (L1 Sponsor gets L1 only; on downline L2 advance, ONLY L2 Sponsor gets L2;
  //      NEVER credits L1 sponsor on L2, NEVER credits multiple sponsors!).
  //    - Correction 5: Same-Plan Eligibility & Company Account (MG786369) Routing:
  //      If matching-level Sponsor has NOT activated THIS Plan (or is inactive/expired/
  //      system root/missing), Sponsor receives ZERO and the corresponding unallocated
  //      referral income routes atomically & idempotently to Company Account MG786369.
  // =========================================================================
  resolveUplineSponsorAtLevel(downlineMemberId, directSponsorId, targetLevel = 1) {
    const db = getDb();
    if (!db) return null;
    const lvl = Math.max(1, Math.min(7, Number(targetLevel) || 1));
    const visited = new Set([String(downlineMemberId || '').trim().toUpperCase()]);
    let cursor = directSponsorId ? String(directSponsorId).trim().toUpperCase() : null;

    if (!cursor && downlineMemberId) {
      const mRes = db.exec('SELECT sponsor_id FROM mg_members WHERE UPPER(member_id) = ?', [
        String(downlineMemberId).trim().toUpperCase()
      ]);
      cursor = mRes[0]?.values?.[0]?.[0] ? String(mRes[0].values[0][0]).trim().toUpperCase() : null;
    }

    for (let hop = 1; hop <= lvl; hop++) {
      if (!cursor || visited.has(cursor)) return null;
      visited.add(cursor);

      if (cursor === COMPANY_MEMBER_ID) {
        if (hop === lvl) {
          return {
            id: COMPANY_MEMBER_ID,
            memberId: COMPANY_MEMBER_ID,
            name: 'MAGIZH SHOPPING',
            sponsorId: null,
            membershipStatus: 'COMPANY',
            hop,
          };
        }
        return null;
      }

      const uRes = db.exec(
        'SELECT COALESCE(id, shopping_user_id, member_id), member_id, name, sponsor_id, membership_status FROM mg_members WHERE UPPER(member_id) = ?',
        [cursor]
      );
      if (!uRes[0] || !uRes[0].values[0]) return null;
      const [id, memberId, name, nextSponsorId, membershipStatus] = uRes[0].values[0];

      if (hop === lvl) {
        return {
          id,
          memberId: String(memberId).trim().toUpperCase(),
          name,
          sponsorId: nextSponsorId ? String(nextSponsorId).trim().toUpperCase() : null,
          membershipStatus,
          hop,
        };
      }
      cursor = nextSponsorId ? String(nextSponsorId).trim().toUpperCase() : null;
    }
    return null;
  },

  // =========================================================================
  // 5A. UNIFIED 5-UPLINE (U1–U5) CONTINUOUS COMMISSION ENGINE & SHORT TAMIL ALERTS
  //     - Level 1 Activation: Existing L1 rules across U1–U5 (NO stop condition)
  //     - Level 2–7 Upgrades: Strict Continuous Eligibility Stop Condition U1→U5
  //       (upline must be ACTIVE, same Plan active, AND current_level >= targetLevel).
  //       At first ineligible upline Uk, STOP immediately; allocate Uk..U5 to MG786369
  //       and notify ALL affected unpaid uplines including Uk (Uk..U5) in Tamil.
  // =========================================================================
  buildBlockingCommissionTamilMessage(blockingMemberId) {
    const cleanBlocking = String(blockingMemberId || '').trim().toUpperCase();
    return `உங்கள் Referral Member (${cleanBlocking}) இன்னும் தேவையான Plan Upgrade-ஐ நிறைவு செய்யவில்லை. அதனால் இந்த Upgrade-க்கான Referral Commission தற்போது உங்களுக்கு கிடைக்கவில்லை. Member Upgrade நிறைவு செய்தவுடன் தகுதியின்படி Referral Commission வழங்கப்படும்.`;
  },

  resolveFiveUplineChain(downlineMemberId, directSponsorId = null, planId = null) {
    const db = getDb();
    if (!db) return [];
    const cleanDownline = String(downlineMemberId || '').trim().toUpperCase();
    const visited = new Set([cleanDownline]);
    let cursor = directSponsorId ? String(directSponsorId).trim().toUpperCase() : null;

    if (!cursor && cleanDownline) {
      const mRes = db.exec('SELECT sponsor_id FROM mg_members WHERE UPPER(member_id) = ?', [cleanDownline]);
      cursor = mRes[0]?.values?.[0]?.[0] ? String(mRes[0].values[0][0]).trim().toUpperCase() : null;
    }

    const chain = [];
    for (let pos = 1; pos <= 5; pos++) {
      if (!cursor || visited.has(cursor)) {
        chain.push({ position: pos, exists: false, memberId: null, isSystemRoot: false });
        cursor = null;
        continue;
      }
      visited.add(cursor);

      if (cursor === COMPANY_MEMBER_ID || cursor === 'MG00000') {
        chain.push({
          position: pos,
          exists: true,
          id: cursor,
          memberId: cursor,
          name: cursor === COMPANY_MEMBER_ID ? 'MAGIZH SHOPPING' : 'System Root',
          sponsorId: null,
          membershipStatus: 'COMPANY',
          mgLevel: 0,
          planEnrollment: null,
          planCurrentLevel: 0,
          isSystemRoot: true,
        });
        cursor = null;
        continue;
      }

      const uRes = db.exec(
        'SELECT COALESCE(id, shopping_user_id, member_id), member_id, name, sponsor_id, membership_status, COALESCE(mg_level, 1) FROM mg_members WHERE UPPER(member_id) = ?',
        [cursor]
      );
      if (!uRes[0] || !uRes[0].values[0]) {
        chain.push({ position: pos, exists: false, memberId: null, isSystemRoot: false });
        cursor = null;
        continue;
      }

      const [id, memberId, name, nextSponsorId, membershipStatus, mgLevel] = uRes[0].values[0];
      const upperMid = String(memberId).trim().toUpperCase();
      let planEnrollment = null;
      if (planId) {
        planEnrollment = rowToObj(
          db.exec(
            'SELECT enrollment_id, enrollment_status, COALESCE(current_level, 1) AS current_level FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? AND plan_id = ? ORDER BY created_at DESC LIMIT 1',
            [upperMid, planId]
          ),
          0
        );
      }

      chain.push({
        position: pos,
        exists: true,
        id,
        memberId: upperMid,
        name,
        sponsorId: nextSponsorId ? String(nextSponsorId).trim().toUpperCase() : null,
        membershipStatus,
        mgLevel: Number(mgLevel || 1),
        planEnrollment,
        planCurrentLevel: planEnrollment ? Number(planEnrollment.current_level || 1) : 0,
        isSystemRoot: false,
      });

      cursor = nextSponsorId ? String(nextSponsorId).trim().toUpperCase() : null;
    }

    return chain;
  },

  recordBlockingCommissionNotifications({
    sourceEventId,
    sourceEventType,
    planId,
    upgradeLevel,
    triggerMemberId,
    blockingMemberId,
    blockingPosition,
    affectedUplines = [],
    createdAt = new Date().toISOString(),
  }) {
    const db = getDb();
    if (!db || !blockingMemberId) return [];
    const cleanBlocking = String(blockingMemberId).trim().toUpperCase();
    if (!cleanBlocking || cleanBlocking === COMPANY_MEMBER_ID || cleanBlocking === 'MG00000') return [];

    const message = this.buildBlockingCommissionTamilMessage(cleanBlocking);
    const created = [];

    for (const u of affectedUplines) {
      if (!u || !u.exists || u.isSystemRoot || !u.memberId) continue;
      const recipientMid = String(u.memberId).trim().toUpperCase();
      if (recipientMid === COMPANY_MEMBER_ID || recipientMid === 'MG00000') continue;

      // Single deduplicated notification per (upgrade event, recipient member) even when
      // both Plan Referral and Level Upgrade Shopping Cash engines process the same event.
      const idemKey = `COMM-BLOCK:${String(sourceEventId)}:${recipientMid}`;
      db.run(`
        INSERT OR IGNORE INTO mg_referral_commission_notifications (
          idempotency_key, source_event_id, source_event_type,
          recipient_member_id, blocking_member_id, trigger_member_id,
          plan_id, upgrade_level, upline_position, blocking_upline_position,
          message, is_read, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `, [
        idemKey,
        String(sourceEventId),
        String(sourceEventType || 'LEVEL_UPGRADE'),
        recipientMid,
        cleanBlocking,
        String(triggerMemberId || '').trim().toUpperCase(),
        planId || null,
        Number(upgradeLevel || 2),
        Number(u.position || 1),
        Number(blockingPosition || 1),
        message,
        createdAt,
      ]);

      created.push({
        recipientMemberId: recipientMid,
        uplinePosition: Number(u.position || 1),
        blockingMemberId: cleanBlocking,
        blockingPosition: Number(blockingPosition || 1),
        message,
      });
    }

    return created;
  },

  getMemberCommissionNotifications(memberId, { unreadOnly = false, limit = 50 } = {}) {
    const db = getDb();
    if (!db || !memberId) return { notifications: [], unreadCount: 0 };
    const cleanMid = String(memberId).trim().toUpperCase();
    const lim = Math.max(1, Math.min(200, Number(limit) || 50));
    const whereRead = unreadOnly ? ' AND is_read = 0' : '';
    const notifications = rowsToArray(
      db.exec(
        `SELECT n.*, p.plan_name
         FROM mg_referral_commission_notifications n
         LEFT JOIN mg_membership_plans p ON p.plan_id = n.plan_id
         WHERE UPPER(n.recipient_member_id) = ?${whereRead}
         ORDER BY n.notification_id DESC
         LIMIT ?`,
        [cleanMid, lim]
      )
    );
    const unreadCount = Number(
      db.exec(
        'SELECT COUNT(*) FROM mg_referral_commission_notifications WHERE UPPER(recipient_member_id) = ? AND is_read = 0',
        [cleanMid]
      )[0]?.values?.[0]?.[0] || 0
    );
    return { notifications, unreadCount };
  },

  markCommissionNotificationsRead(memberId, notificationIds = []) {
    const db = getDb();
    if (!db || !memberId) return { updated: 0 };
    const cleanMid = String(memberId).trim().toUpperCase();
    const nowIso = new Date().toISOString();
    if (Array.isArray(notificationIds) && notificationIds.length > 0) {
      const cleanIds = notificationIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0);
      if (cleanIds.length > 0) {
        const ph = cleanIds.map(() => '?').join(',');
        db.run(
          `UPDATE mg_referral_commission_notifications SET is_read = 1, read_at = ? WHERE UPPER(recipient_member_id) = ? AND notification_id IN (${ph})`,
          [nowIso, cleanMid, ...cleanIds]
        );
      }
    } else {
      db.run(
        'UPDATE mg_referral_commission_notifications SET is_read = 1, read_at = ? WHERE UPPER(recipient_member_id) = ? AND is_read = 0',
        [nowIso, cleanMid]
      );
    }
    persistDatabase();
    return { success: true, unreadCount: this.getMemberCommissionNotifications(cleanMid, { unreadOnly: true }).unreadCount };
  },

  distributeLevelMatchedReferralIncome({
    sourceEventId,
    sourceEventType = 'PLAN_ENROLLMENT_ACTIVATION',
    planId,
    downlineMemberId,
    directSponsorId = null,
    targetLevel = 1,
    eligibleBaseAmountOverride = null,
    planConfig = {},
    skipPersist = false,
  }) {
    const db = getDb();
    if (!db) return { distributed: [], companyRouted: null, notificationsSent: [] };

    // HARD BACKEND GUARD (Requirement 2B):
    // Plan Referral Income is strictly for Plan-to-Plan Activation/Upgrade ONLY.
    // Internal Level Upgrades (L2-L7) MUST NEVER enter the Plan Referral Income engine!
    const rawEventType = String(sourceEventType || '').trim().toUpperCase();
    const requestedLvl = Number(targetLevel) || 1;
    if (requestedLvl >= 2 || rawEventType.includes('LEVEL_UPGRADE')) {
      return {
        sourceEnrollmentId: sourceEventId,
        planId,
        targetLevel: requestedLvl,
        blockedByBusinessRule: true,
        reason: 'Plan Referral Income is blocked for Internal Level Upgrades (L2-L7). Internal Level Upgrades use Internal Level Upgrade Shopping Cash exclusively.',
        distributed: [],
        companyRouted: null,
        notificationsSent: [],
        duplicatePrevented: false,
      };
    }

    const lvl = 1;
    const cleanDownline = String(downlineMemberId || '').trim().toUpperCase();
    const planFiveCfg = this.getPlanFiveLevelConfig(planId);
    if (!planFiveCfg) {
      throw new Error(`Referral percentage configuration missing for plan "${planId}". Cross-plan fallback is blocked.`);
    }

    const livePlan = this.getPlan(planId) || planConfig || {};
    const planName = livePlan.plan_name || planConfig.plan_name || planId;
    const planCode = livePlan.plan_code || planConfig.plan_code || '';
    const payoutEnabled = Boolean(
      planFiveCfg.payout_enabled !== undefined ? planFiveCfg.payout_enabled : livePlan.referral_payout_enabled
    );

    const joiningAmt = Number(livePlan.joining_amount || planConfig.joining_amount || 0);
    const eligibleBaseAmount = eligibleBaseAmountOverride !== null && eligibleBaseAmountOverride !== undefined
      ? Number(eligibleBaseAmountOverride)
      : (planId === ORIGINAL_STARTER_PLAN_ID ? 1000.0 : joiningAmt);

    const nowIso = new Date().toISOString();
    const eventIdemKey = `PLAN-LVL-REF:${planId}:L1:${sourceEventId}`;

    // Strict event-level idempotency: never credit the same Plan Activation/Upgrade event twice!
    const existingGlobalLock = db.exec(
      'SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?',
      [eventIdemKey]
    );
    if (existingGlobalLock[0] && existingGlobalLock[0].values[0]) {
      return {
        sourceEnrollmentId: sourceEventId,
        planId,
        targetLevel: lvl,
        eligibleBaseAmount,
        payoutEnabled,
        distributed: [],
        companyRouted: null,
        notificationsSent: [],
        duplicatePrevented: true,
      };
    }

    const existingCompLock = db.exec(
      'SELECT entry_id FROM mg_company_referral_ledger WHERE source_tx_id = ? AND plan_id = ? LIMIT 1',
      [String(sourceEventId), planId]
    );
    if (existingCompLock[0] && existingCompLock[0].values[0]) {
      return {
        sourceEnrollmentId: sourceEventId,
        planId,
        targetLevel: lvl,
        eligibleBaseAmount,
        payoutEnabled,
        distributed: [],
        companyRouted: null,
        notificationsSent: [],
        duplicatePrevented: true,
      };
    }

    // Resolve all 5 uplines U1 -> U5 from the canonical referral chain
    const uplineChain = this.resolveFiveUplineChain(cleanDownline, directSponsorId, planId);
    const distributed = [];
    const companyRoutedEntries = [];
    let notificationsSent = [];

    // Precompute Admin-configured U1..U5 enabled rates & amounts for this Plan (ZERO hardcoded rates!)
    const tierSpecs = [1, 2, 3, 4, 5].map((pos) => {
      const enabled = Boolean(planFiveCfg[`l${pos}_enabled`]);
      const percent = Number(planFiveCfg[`l${pos}_percent`] ?? 0);
      const configuredFlatAmt = Number(planFiveCfg[`l${pos}_amount`] ?? 0);
      const amount = enabled && percent > 0 && eligibleBaseAmount > 0
        ? Math.round(((eligibleBaseAmount * percent) / 100) * 100) / 100
        : (enabled && configuredFlatAmt > 0 ? Math.round(configuredFlatAmt * 100) / 100 : 0);
      return { position: pos, enabled, percent, amount };
    });

    const totalConfiguredAmount = Math.round(tierSpecs.reduce((sum, t) => sum + t.amount, 0) * 100) / 100;

    // If payouts are disabled for this Plan (e.g., Elite with payout_enabled = 0) or all tiers are ₹0,
    // preserve exact DB behavior: track audit rows without crediting wallets or routing company payouts.
    if (!payoutEnabled || totalConfiguredAmount <= 0) {
      for (const spec of tierSpecs) {
        const upline = uplineChain[spec.position - 1];
        if (upline && upline.exists && !upline.isSystemRoot) {
          const fiveIdemKey = `PLAN-5LVL:${sourceEventId}:${upline.memberId}:U${spec.position}:L1`;
          db.run(`
            INSERT OR IGNORE INTO mg_five_level_referral_ledger (
              idempotency_key, source_event_id, source_event_type, plan_id,
              source_member_id, beneficiary_member_id, referral_level,
              base_amount, commission_rate_percent, commission_amount,
              wallet_type, commission_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'WITHDRAWAL_CASH', ?, ?)
          `, [
            fiveIdemKey, sourceEventId, sourceEventType, planId, cleanDownline, upline.memberId, spec.position,
            eligibleBaseAmount, spec.percent, spec.amount,
            spec.amount <= 0 ? 'SKIPPED_ZERO_RATE' : 'TRACKED',
            nowIso
          ]);
        }
      }
      if (!skipPersist) persistDatabase();
      return {
        sourceEnrollmentId: sourceEventId,
        planId,
        targetLevel: lvl,
        eligibleBaseAmount,
        payoutEnabled,
        distributed,
        companyRouted: null,
        companyRoutedEntries,
        notificationsSent,
        duplicatePrevented: false,
      };
    }

    // Requirement 2A — Plan-to-Plan Upgrade / Activation Continuous Eligibility (U1 -> U5, nearest first):
    // Stop at the first ineligible Upline (NEVER skip!). Route each ineligible enabled position (Uk..U5)
    // as a separate row in mg_company_referral_ledger. Withdrawal Cash ONLY (ZERO Shopping Cash!).
    let chainStopped = false;
    let blockingMemberId = null;
    let blockingPosition = null;
    let blockingReason = '';
    const affectedUnpaidUplines = [];
    const companyPortions = [];

    for (const spec of tierSpecs) {
      const pos = spec.position;
      const upline = uplineChain[pos - 1] || { position: pos, exists: false, memberId: null, isSystemRoot: false };

      let isEligible = false;
      let reason = '';

      if (chainStopped) {
        isEligible = false;
        reason = `Stopped at U${blockingPosition}${blockingMemberId ? ` (${blockingMemberId})` : ''}: ${blockingReason}`;
      } else if (!upline.exists || !upline.memberId) {
        reason = `No U${pos} upline sponsor exists for ${cleanDownline}`;
      } else if (upline.isSystemRoot || upline.memberId === 'MG00000' || upline.memberId === COMPANY_MEMBER_ID) {
        reason = `U${pos} sponsor (${upline.memberId}) is a reserved System/Company root account`;
      } else if (upline.membershipStatus !== 'ACTIVE') {
        reason = `U${pos} sponsor (${upline.memberId}) membership is not ACTIVE (${upline.membershipStatus})`;
      } else if (!upline.planEnrollment) {
        reason = `U${pos} sponsor (${upline.memberId}) has not activated ${planName} (${planCode})`;
      } else if (upline.planEnrollment.enrollment_status === 'EXPIRED') {
        reason = `U${pos} sponsor (${upline.memberId}) enrollment in ${planName} is EXPIRED`;
      } else if (
        upline.planEnrollment.enrollment_status !== 'ACTIVE' &&
        upline.planEnrollment.enrollment_status !== 'GRACE_PERIOD'
      ) {
        reason = `U${pos} sponsor (${upline.memberId}) enrollment in ${planName} is ${upline.planEnrollment.enrollment_status}`;
      } else {
        isEligible = true;
      }

      if (!isEligible && !chainStopped) {
        chainStopped = true;
        blockingPosition = pos;
        blockingMemberId = upline.exists && !upline.isSystemRoot ? upline.memberId : null;
        blockingReason = reason;
      }

      if (chainStopped && upline.exists && !upline.isSystemRoot) {
        affectedUnpaidUplines.push(upline);
      }

      if (spec.amount <= 0) {
        continue;
      }

      if (isEligible) {
        const posIdemKey = `${eventIdemKey}:U${pos}`;
        const fiveIdemKey = `PLAN-5LVL:${sourceEventId}:${upline.memberId}:U${pos}:L1`;
        db.run(`
          INSERT OR IGNORE INTO mg_five_level_referral_ledger (
            idempotency_key, source_event_id, source_event_type, plan_id,
            source_member_id, beneficiary_member_id, referral_level,
            base_amount, commission_rate_percent, commission_amount,
            wallet_type, commission_status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'WITHDRAWAL_CASH', 'CREDITED', ?)
        `, [
          fiveIdemKey, sourceEventId, sourceEventType, planId, cleanDownline, upline.memberId, pos,
          eligibleBaseAmount, spec.percent, spec.amount, nowIso
        ]);

        const insertedLedger = typeof db.getRowsModified === 'function' ? db.getRowsModified() : 1;
        if (insertedLedger > 0) {
          if (pos <= 4) {
            db.run(`
              INSERT OR IGNORE INTO mg_plan_referral_attributions (
                source_enrollment_id, plan_id, new_member_id, beneficiary_member_id,
                referral_tier, commission_amount, commission_status, wallet_tx_ref, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'CREDITED', ?, ?)
            `, [String(sourceEventId), planId, cleanDownline, upline.memberId, pos, spec.amount, posIdemKey, nowIso]);
          }

          db.run(`
            INSERT INTO mg_unified_wallets (user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at)
            VALUES (?, ?, 0.0, 0.0, ?, ?, ?)
            ON CONFLICT(member_id) DO UPDATE SET
              withdrawal_cash_balance = withdrawal_cash_balance + ?,
              lifetime_earnings = lifetime_earnings + ?,
              updated_at = ?
          `, [upline.id, upline.memberId, spec.amount, spec.amount, nowIso, spec.amount, spec.amount, nowIso]);

          const balRes = db.exec('SELECT withdrawal_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [upline.memberId]);
          const balAfter = Number(balRes[0]?.values?.[0]?.[0] || spec.amount);

          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'WITHDRAWAL_CASH', 'CREDIT', 'PLAN_REFERRAL_INCOME', ?, ?, ?, ?, ?, ?)
          `, [
            upline.memberId, spec.amount, balAfter, String(sourceEventId),
            `[${planName}] U${pos} (${spec.percent}% of ₹${eligibleBaseAmount}) Plan Referral Income from ${cleanDownline}`,
            planId,
            nowIso
          ]);

          distributed.push({
            position: pos,
            level: pos,
            tier: pos,
            targetLevel: lvl,
            beneficiary: upline.memberId,
            name: upline.name,
            percent: spec.percent,
            baseAmount: eligibleBaseAmount,
            calculatedAmount: spec.amount,
            amount: spec.amount,
            wallet: 'WITHDRAWAL_CASH',
            status: 'CREDITED',
            routedToCompany: false,
          });
        }
      } else {
        if (upline.exists && !upline.isSystemRoot) {
          const fiveIdemKey = `PLAN-5LVL:${sourceEventId}:${upline.memberId}:U${pos}:L1`;
          db.run(`
            INSERT OR IGNORE INTO mg_five_level_referral_ledger (
              idempotency_key, source_event_id, source_event_type, plan_id,
              source_member_id, beneficiary_member_id, referral_level,
              base_amount, commission_rate_percent, commission_amount,
              wallet_type, commission_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0.0, 'WITHDRAWAL_CASH', 'STOPPED_ROUTED_TO_COMPANY', ?)
          `, [
            fiveIdemKey, sourceEventId, sourceEventType, planId, cleanDownline, upline.memberId, pos,
            eligibleBaseAmount, spec.percent, nowIso
          ]);
        }

        companyPortions.push({
          position: pos,
          percent: spec.percent,
          amount: spec.amount,
          ineligibleSponsor: upline.exists ? upline.memberId : null,
          reason,
        });
      }
    }

    // Record event-level idempotency lock
    const paidTotal = Math.round(distributed.reduce((s, d) => s + Number(d.amount || 0), 0) * 100) / 100;
    const companyTotal = Math.round(companyPortions.reduce((s, c) => s + Number(c.amount || 0), 0) * 100) / 100;

    db.run(`
      INSERT INTO mg_plan_financial_idempotency (
        idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      eventIdemKey,
      companyTotal > 0 && paidTotal === 0 ? 'COMPANY_ROUTED_REFERRAL' : 'PLAN_REFERRAL_COMMISSION',
      paidTotal > 0 ? distributed[0].beneficiary : COMPANY_MEMBER_ID,
      planId,
      String(sourceEventId),
      Math.round((paidTotal + companyTotal) * 100) / 100,
      nowIso
    ]);

    // Requirement 4: Record ONE separate Company Referral Ledger row PER ineligible enabled position (Uk..U5)
    for (const cp of companyPortions) {
      if (cp.amount <= 0) continue;
      const posReason = `U${cp.position} (${cp.ineligibleSponsor || 'NONE'}) ineligible — Continuous Eligibility Stopped at U${blockingPosition}${blockingMemberId ? ` (${blockingMemberId})` : ''}: ${cp.reason}`;
      const posIdemKey = `PLAN-COMP-REF:${String(sourceEventId)}:${planId}:U${cp.position}`;

      const compRes = mgCompanyAndExpiryService.recordCompanyRoutedReferral({
        sourceTxId: String(sourceEventId),
        sourceEventType,
        downlineMemberId: cleanDownline,
        ineligibleSponsorId: cp.ineligibleSponsor,
        blockingMemberId: blockingMemberId || cp.ineligibleSponsor,
        uplinePosition: cp.position,
        planId,
        planCode,
        planName,
        referralLevel: cp.position,
        eligibleBaseAmount,
        commissionPercent: cp.percent,
        amount: cp.amount,
        routingReason: posReason,
        idempotencyKey: posIdemKey,
        createdAt: nowIso,
        inTransaction: true,
      });

      const entry = compRes?.entry || {
        companyMemberId: COMPANY_MEMBER_ID,
        uplinePosition: cp.position,
        ineligibleSponsorId: cp.ineligibleSponsor,
        blockingMemberId: blockingMemberId || cp.ineligibleSponsor,
        amount: cp.amount,
        percent: cp.percent,
        routingReason: posReason,
      };
      companyRoutedEntries.push(entry);

      distributed.push({
        position: cp.position,
        level: cp.position,
        tier: cp.position,
        beneficiary: COMPANY_MEMBER_ID,
        ineligibleSponsor: cp.ineligibleSponsor,
        blockingMemberId: blockingMemberId || cp.ineligibleSponsor,
        blockingPosition,
        percent: cp.percent,
        baseAmount: eligibleBaseAmount,
        calculatedAmount: cp.amount,
        amount: cp.amount,
        status: 'STOPPED_ROUTED_TO_COMPANY',
        routedToCompany: true,
        duplicatePrevented: Boolean(compRes?.duplicatePrevented),
        ledger: 'COMPANY_REFERRAL_LEDGER',
        routingReason: posReason,
      });
    }

    // Notify ONLY the blocking upline and unpaid uplines above that position (Uk..U5) — NEVER paid uplines!
    if (chainStopped && blockingMemberId && affectedUnpaidUplines.length > 0) {
      notificationsSent = this.recordBlockingCommissionNotifications({
        sourceEventId,
        sourceEventType,
        planId,
        upgradeLevel: 1,
        triggerMemberId: cleanDownline,
        blockingMemberId,
        blockingPosition,
        affectedUplines: affectedUnpaidUplines,
        createdAt: nowIso,
      });
    }

    if (!skipPersist) persistDatabase();
    return {
      sourceEnrollmentId: sourceEventId,
      planId,
      targetLevel: lvl,
      eligibleBaseAmount,
      payoutEnabled,
      continuousStopApplied: true,
      stoppedAtPosition: blockingPosition,
      blockingMemberId,
      distributed,
      companyRouted: companyRoutedEntries[0] || null,
      companyRoutedEntries,
      notificationsSent,
      duplicatePrevented: false,
    };
  },

  distributePlanReferralAttribution(sourceEnrollmentId, planId, newMemberId, directSponsorId, planConfig, options = {}) {
    return this.distributeLevelMatchedReferralIncome({
      sourceEventId: sourceEnrollmentId,
      sourceEventType: 'PLAN_ENROLLMENT_ACTIVATION',
      planId,
      downlineMemberId: newMemberId,
      directSponsorId,
      targetLevel: Number(options.targetLevel || 1),
      eligibleBaseAmountOverride: options.eligibleBaseAmountOverride ?? null,
      planConfig,
      skipPersist: Boolean(options.skipPersist),
    });
  },

  // =========================================================================
  // 5B. V6.6 PLAN-WISE DIRECT REFERRAL QUALIFICATION (CORRECTION 3)
  //     ONE common Referral Network, strictly independent per-Plan active direct
  //     referral counts across Starter / Growth / Premium / Elite (L1=3 .. L7=21).
  // =========================================================================
  getPlanActiveDirectReferralCount(memberId, planId) {
    const db = getDb();
    if (!db || !memberId || !planId) return 0;
    const cleanMemberId = String(memberId).trim().toUpperCase();
    const res = db.exec(`
      SELECT COUNT(DISTINCT UPPER(e.member_id))
      FROM mg_member_plan_enrollments e
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(e.member_id)
      WHERE e.plan_id = ?
        AND e.enrollment_status IN ('ACTIVE', 'GRACE_PERIOD')
        AND (UPPER(COALESCE(m.sponsor_id, '')) = ? OR UPPER(COALESCE(e.sponsor_id, '')) = ?)
        AND UPPER(e.member_id) != ?
    `, [planId, cleanMemberId, cleanMemberId, cleanMemberId]);
    return Number(res[0]?.values?.[0]?.[0] || 0);
  },

  getMemberPlanWiseReferralQualification(memberId) {
    const db = getDb();
    if (!db || !memberId) return null;
    const cleanMemberId = String(memberId).trim().toUpperCase();
    const allPlans = this.getOrderedActivePlans();

    const totalDirectRes = db.exec(
      'SELECT COUNT(DISTINCT UPPER(member_id)) FROM mg_members WHERE UPPER(sponsor_id) = ? AND UPPER(member_id) != ?',
      [cleanMemberId, cleanMemberId]
    );
    const totalDirectReferrals = Number(totalDirectRes[0]?.values?.[0]?.[0] || 0);

    const thresholds = [3, 6, 9, 12, 15, 18, 21];
    const durationLabels = {
      '3_MONTHS': '3 Months',
      '6_MONTHS': '6 Months',
      '9_MONTHS': '9 Months',
      '1_YEAR': '12 Months',
      'LIFETIME': 'Lifetime',
    };

    const plansProgress = allPlans.map((p) => {
      const sponsorEnr = rowToObj(
        db.exec(
          'SELECT enrollment_id, enrollment_status, current_level FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? AND plan_id = ? ORDER BY created_at DESC LIMIT 1',
          [cleanMemberId, p.plan_id]
        ),
        0
      );
      const sponsorHasPlanActive = Boolean(
        sponsorEnr && (sponsorEnr.enrollment_status === 'ACTIVE' || sponsorEnr.enrollment_status === 'GRACE_PERIOD')
      );
      const activeDirectCount = this.getPlanActiveDirectReferralCount(cleanMemberId, p.plan_id);
      const levels = thresholds.map((req, idx) => {
        const level = idx + 1;
        const countMet = activeDirectCount >= req;
        const qualified = sponsorHasPlanActive && countMet;
        return { level, required: req, current: activeDirectCount, missing: Math.max(0, req - activeDirectCount), countMet, sponsorHasPlanActive, qualified };
      });
      const countQualifiedMaxLevel = levels.reduce((mx, l) => (l.countMet ? l.level : mx), 0);
      const qualifiedMaxLevel = levels.reduce((mx, l) => (l.qualified ? l.level : mx), 0);
      const nextUnmet = levels.find((l) => !l.countMet) || null;

      const valMeta = formatPlanValidityMeta(p);
      return {
        planId: p.plan_id,
        planCode: p.plan_code,
        planName: p.plan_name,
        joiningAmount: Number(p.joining_amount || 0),
        durationType: p.duration_type,
        durationMonths: valMeta.duration_months,
        validityKey: valMeta.validity_key,
        durationLabel: valMeta.validity_label,
        isLifetime: valMeta.is_lifetime,
        sponsorHasPlanActive,
        sponsorEnrollmentStatus: sponsorEnr?.enrollment_status || 'NOT_ACTIVATED',
        activeDirectCount,
        countQualifiedMaxLevel,
        qualifiedMaxLevel,
        nextTargetLevel: nextUnmet ? nextUnmet.level : null,
        nextTargetRequired: nextUnmet ? nextUnmet.required : 21,
        nextTargetMissing: nextUnmet ? nextUnmet.missing : 0,
        levels,
      };
    });

    return {
      memberId: cleanMemberId,
      totalDirectReferrals,
      thresholds: [
        { level: 1, required: 3 },
        { level: 2, required: 6 },
        { level: 3, required: 9 },
        { level: 4, required: 12 },
        { level: 5, required: 15 },
        { level: 6, required: 18 },
        { level: 7, required: 21 },
      ],
      plans: plansProgress,
    };
  },

  // =========================================================================
  // 6. PLAN-SPECIFIC OPTION A / OPTION B UPGRADE & PAYOUT WORKFLOW
  // =========================================================================
  checkPlanLevelEligibility(planId, enrollmentId, memberId, levelNumber) {
    const db = getDb();
    if (!db) return { isEligible: false };
    const lvl = Number(levelNumber);
    const cleanMemberId = memberId.trim().toUpperCase();
    const levelCfg = this.getPlanLevel(planId, lvl);
    const requiredSlots = Number(levelCfg?.max_slots_per_member || 5);
    const requiredReferrals = Number(levelCfg?.referral_qualification_required ?? lvl * 3);

    const slotsCompleted = db.exec(
      "SELECT COUNT(*) FROM mg_plan_slot_records WHERE plan_id = ? AND enrollment_id = ? AND level_number = ? AND admin_review_status = 'APPROVED'",
      [planId, enrollmentId, lvl]
    )[0]?.values[0]?.[0] || 0;

    // Count strictly same-plan active direct referrals from the ONE common Referral Network (Correction 3)
    const activeDirectCount = this.getPlanActiveDirectReferralCount(cleanMemberId, planId);

    const isSlotsCompleted = slotsCompleted >= requiredSlots;
    const isReferralsCompleted = activeDirectCount >= requiredReferrals;
    return {
      planId,
      enrollmentId,
      levelNumber: lvl,
      requiredSlots,
      completedSlots: slotsCompleted,
      isSlotsCompleted,
      requiredReferrals,
      completedReferrals: activeDirectCount,
      isReferralsCompleted,
      isEligible: isSlotsCompleted && isReferralsCompleted
    };
  },

  submitPlanUpgradeOrWithdrawal({ planId, enrollmentId, memberId, currentLevel, chosenOption, bankDetails = {} }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const enr = this.evaluateEnrollmentExpiry(enrollmentId);
    if (!enr) throw new Error(`Enrollment "${enrollmentId}" not found.`);
    if (enr.plan_id !== planId) throw new Error('Enrollment does not belong to specified plan.');

    // Approved 15-Day Grace Policy: if EXPIRED past grace period, block new OPTION_A_UPGRADE until renewed!
    if (enr.enrollment_status === 'EXPIRED' && chosenOption === 'OPTION_A_UPGRADE') {
      throw new Error(`Plan "${enr.plan_code}" has expired past its 15-day grace period. Please renew the plan before upgrading to the next level.`);
    }

    const lvl = Number(currentLevel);
    const elig = this.checkPlanLevelEligibility(planId, enrollmentId, memberId, lvl);
    if (!elig.isEligible) {
      throw new Error(`Not eligible in this plan: Slots ${elig.completedSlots}/${elig.requiredSlots}, Active Plan Referrals ${elig.completedReferrals}/${elig.requiredReferrals}.`);
    }

    const approvedBal = db.exec(
      "SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_plan_slot_records WHERE plan_id = ? AND enrollment_id = ? AND level_number = ? AND admin_review_status = 'APPROVED' AND payment_status != 'CASH_PAID'",
      [planId, enrollmentId, lvl]
    )[0]?.values[0]?.[0] || 0;
    if (approvedBal <= 0) throw new Error('No unpaid approved slot incentive balance available for this plan level.');

    let upgradeFee = 0;
    let cashWithdrawal = approvedBal;
    if (chosenOption === 'OPTION_A_UPGRADE') {
      const nextLvl = this.getPlanLevel(planId, lvl + 1);
      if (!nextLvl) throw new Error(`Level ${lvl + 1} is not configured for this plan.`);
      upgradeFee = Number(nextLvl.upgrade_amount || 0);
      if (approvedBal < upgradeFee) {
        throw new Error(`Approved incentive (₹${approvedBal}) is less than Level ${lvl + 1} upgrade fee (₹${upgradeFee}).`);
      }
      cashWithdrawal = approvedBal - upgradeFee;
    }

    const reqCode = `PL-REQ-${enr.plan_code}-${Date.now().toString(36).toUpperCase()}`;
    const idemKey = `UPG-REQ-${enrollmentId}-L${lvl}`;
    const existingReq = rowToObj(db.exec('SELECT * FROM mg_plan_upgrade_requests WHERE idempotency_key = ?', [idemKey]), 0);
    if (existingReq) {
      return { success: true, duplicatePrevented: true, request: existingReq };
    }

    const nowIso = new Date().toISOString();
    db.run(`
      INSERT INTO mg_plan_upgrade_requests (
        request_code, plan_id, enrollment_id, member_id, current_level, chosen_option,
        total_approved_incentive, next_level_upgrade_amount, requested_cash_withdrawal,
        bank_account_holder, bank_account_number, bank_ifsc, bank_name, upi_id,
        admin_review_status, cash_paid_status, idempotency_key, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'UNPAID', ?, ?)
    `, [
      reqCode, planId, enrollmentId, memberId.trim().toUpperCase(), lvl, chosenOption,
      approvedBal, upgradeFee, cashWithdrawal,
      bankDetails.accountHolder || '', bankDetails.accountNumber || '', bankDetails.ifsc || '',
      bankDetails.bankName || '', bankDetails.upiId || '',
      idemKey, nowIso
    ]);

    persistDatabase();
    return {
      success: true,
      requestCode: reqCode,
      planId,
      enrollmentId,
      chosenOption,
      totalApproved: approvedBal,
      upgradeAmount: upgradeFee,
      requestedCashWithdrawal: cashWithdrawal
    };
  },

  recordPlanUpgradePayout(requestCode, utr, adminId = 'Admin', remarks = 'Plan Level Incentive Bank Transfer') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const req = rowToObj(db.exec('SELECT * FROM mg_plan_upgrade_requests WHERE request_code = ?', [requestCode]), 0);
    if (!req) throw new Error(`Plan upgrade request "${requestCode}" not found.`);
    if (req.cash_paid_status === 'PAID') {
      return { success: true, alreadyPaid: true, duplicatePrevented: true, request: req };
    }

    const nowIso = new Date().toISOString();
    let upgradeCommissions = null;
    let upgradeSeniorityAssigned = null;

    db.run('BEGIN TRANSACTION');
    try {
      const planObj = rowToObj(db.exec('SELECT plan_name FROM mg_membership_plans WHERE plan_id = ?', [req.plan_id]), 0);
      const planLabel = planObj?.plan_name || req.plan_id;

      // Measure how much of these level slots were already wallet-credited so we debit & reconcile cleanly
      const creditedSlotsAmt = Number(
        db.exec(
          "SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_plan_slot_records WHERE plan_id = ? AND enrollment_id = ? AND level_number = ? AND admin_review_status = 'APPROVED' AND payment_status != 'CASH_PAID' AND COALESCE(wallet_credited, 0) = 1",
          [req.plan_id, req.enrollment_id, req.current_level]
        )[0]?.values[0]?.[0] || 0
      );

      db.run(`
        UPDATE mg_plan_upgrade_requests SET
          admin_review_status = 'APPROVED',
          cash_paid_status = 'PAID',
          payment_reference_utr = ?,
          payment_timestamp = ?,
          admin_id = ?,
          admin_remarks = ?
        WHERE request_code = ?
      `, [utr, nowIso, adminId, remarks, requestCode]);

      db.run(`
        UPDATE mg_plan_slot_records SET
          payment_status = 'CASH_PAID',
          cash_payment_date = ?,
          cash_payment_utr = ?,
          admin_remarks = ?
        WHERE plan_id = ? AND enrollment_id = ? AND level_number = ? AND admin_review_status = 'APPROVED'
      `, [nowIso, utr, remarks, req.plan_id, req.enrollment_id, req.current_level]);

      // Reconcile member wallet & immutable ledger for settled Level Incentive
      if (creditedSlotsAmt > 0) {
        const upgFee = Number(req.next_level_upgrade_amount || 0);
        const cashOut = Number(req.requested_cash_withdrawal || 0);
        if (upgFee > 0) {
          db.run(
            'UPDATE mg_unified_wallets SET withdrawal_cash_balance = MAX(0.0, withdrawal_cash_balance - ?), updated_at = ? WHERE UPPER(member_id) = ?',
            [upgFee, nowIso, req.member_id.toUpperCase()]
          );
          const b1 = Number(db.exec('SELECT withdrawal_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [req.member_id.toUpperCase()])[0]?.values[0]?.[0] || 0);
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'WITHDRAWAL_CASH', 'DEBIT', 'LEVEL_UPGRADE_FEE_DEDUCTION', ?, ?, ?, ?, ?, ?)
          `, [
            req.member_id, upgFee, b1, requestCode,
            `[${planLabel}] Level ${req.current_level} -> Level ${Number(req.current_level) + 1} Upgrade Fee Applied`,
            req.plan_id, nowIso
          ]);
        }
        if (cashOut > 0) {
          db.run(
            'UPDATE mg_unified_wallets SET withdrawal_cash_balance = MAX(0.0, withdrawal_cash_balance - ?), updated_at = ? WHERE UPPER(member_id) = ?',
            [cashOut, nowIso, req.member_id.toUpperCase()]
          );
          const b2 = Number(db.exec('SELECT withdrawal_cash_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [req.member_id.toUpperCase()])[0]?.values[0]?.[0] || 0);
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'WITHDRAWAL_CASH', 'DEBIT', 'BANK_CASH_PAYOUT', ?, ?, ?, ?, ?, ?)
          `, [
            req.member_id, cashOut, b2, requestCode,
            `[${planLabel}] Level ${req.current_level} Incentive Cash Payout (UTR: ${utr})`,
            req.plan_id, nowIso
          ]);
        }
      }

      if (req.chosen_option === 'OPTION_A_UPGRADE') {
        const nextLvl = Number(req.current_level) + 1;
        const cleanMemberId = String(req.member_id || '').trim().toUpperCase();
        const canonicalLockKey = `LEVEL-UPGRADE-CANONICAL:${req.plan_id}:${cleanMemberId}:L${nextLvl}`;
        const existingCanonical = db.exec(
          'SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?',
          [canonicalLockKey]
        );
        if (existingCanonical[0] && existingCanonical[0].values[0]) {
          throw new Error(`Duplicate level upgrade blocked: ${cleanMemberId} has already been upgraded to Level ${nextLvl} in ${planLabel}.`);
        }

        db.run(`
          INSERT INTO mg_plan_financial_idempotency (
            idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
          ) VALUES (?, 'CANONICAL_INTERNAL_LEVEL_UPGRADE', ?, ?, ?, ?, ?)
        `, [canonicalLockKey, cleanMemberId, req.plan_id, req.enrollment_id, Number(req.next_level_upgrade_amount || 0), nowIso]);

        const member = membershipService.getUserProfile(req.member_id);
        upgradeSeniorityAssigned = this.assignPlanSequentialSeniority(
          req.plan_id,
          nextLvl,
          req.enrollment_id,
          req.member_id,
          member?.id || req.member_id,
          nowIso,
          { skipPersist: true, triggerEventType: 'LEVEL_UPGRADE' }
        );
        db.run('UPDATE mg_member_plan_enrollments SET current_level = ?, updated_at = ? WHERE enrollment_id = ?', [nextLvl, nowIso, req.enrollment_id]);

        if (req.plan_id === ORIGINAL_STARTER_PLAN_ID && member) {
          db.run('UPDATE mg_members SET mg_level = ?, updated_at = ? WHERE id = ?', [nextLvl, nowIso, member.id]);
          try {
            mgSeniorityQueueService.assignSequentialSeniority(nextLvl, req.member_id, member.id, nowIso, { skipPersist: true });
          } catch (_) {}
        }

        // Requirement 2B: Internal Level Upgrades credit Internal Level Upgrade Shopping Cash ONLY!
        // NEVER trigger Plan Referral Income (distributeLevelMatchedReferralIncome)!
        if (Number(req.next_level_upgrade_amount) > 0) {
          upgradeCommissions = mgCommissionService.distributeLevelUpgradeCommission(
            requestCode,
            req.member_id,
            req.next_level_upgrade_amount,
            { inTransaction: true, planId: req.plan_id, planName: planLabel, targetLevel: nextLvl }
          );
        }
      } else if (req.chosen_option === 'OPTION_B_CLOSE') {
        db.run(
          "UPDATE mg_plan_seniority_queues SET queue_status = 'CLOSED', is_active_head = 0 WHERE plan_id = ? AND enrollment_id = ? AND level_number = ?",
          [req.plan_id, req.enrollment_id, req.current_level]
        );
      }

      db.run('COMMIT');
      persistDatabase();
      return { success: true, requestCode, utr, status: 'PAID', upgradeSeniorityAssigned, upgradeCommissions };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  // =========================================================================
  // 7. PLAN EXPIRY, 15-DAY GRACE PERIOD & RENEWAL ENGINE (SECTION 9)
  // =========================================================================
  evaluateEnrollmentExpiry(enrollmentId, nowOverride = null) {
    const db = getDb();
    if (!db) return null;
    const enr = this.getEnrollment(enrollmentId);
    if (!enr) return null;
    if (!enr.expiry_date) return enr; // LIFETIME plan never expires!
    if (enr.enrollment_status !== 'ACTIVE' && enr.enrollment_status !== 'GRACE_PERIOD') return enr;

    const nowMs = nowOverride ? new Date(nowOverride).getTime() : Date.now();
    const expMs = new Date(enr.expiry_date).getTime();
    const graceMs = enr.grace_until ? new Date(enr.grace_until).getTime() : expMs + 15 * 86400000;
    const nowIso = new Date(nowMs).toISOString();

    if (nowMs > graceMs && enr.enrollment_status !== 'EXPIRED') {
      db.run("UPDATE mg_member_plan_enrollments SET enrollment_status = 'EXPIRED', updated_at = ? WHERE enrollment_id = ?", [nowIso, enrollmentId]);
      // Pause active queue rows ONLY for this expired enrollment (already-earned slots & balances remain 100% protected!)
      db.run(
        "UPDATE mg_plan_seniority_queues SET queue_status = 'PAUSED_EXPIRED', is_active_head = 0 WHERE enrollment_id = ? AND queue_status = 'ACTIVE'",
        [enrollmentId]
      );
      db.run(`
        INSERT INTO mg_plan_expiry_records (
          enrollment_id, member_id, plan_id, event_type,
          previous_expiry_date, new_expiry_date, processed_by, notes, created_at
        ) VALUES (?, ?, ?, 'EXPIRED', ?, NULL, 'System', '15-day grace period elapsed; future upgrades & slot progress paused for this plan only until renewal (earned balances preserved)', ?)
      `, [enrollmentId, enr.member_id, enr.plan_id, enr.expiry_date, nowIso]);
      persistDatabase();
      return this.getEnrollment(enrollmentId);
    }

    if (nowMs > expMs && nowMs <= graceMs && enr.enrollment_status === 'ACTIVE') {
      db.run("UPDATE mg_member_plan_enrollments SET enrollment_status = 'GRACE_PERIOD', updated_at = ? WHERE enrollment_id = ?", [nowIso, enrollmentId]);
      db.run(`
        INSERT INTO mg_plan_expiry_records (
          enrollment_id, member_id, plan_id, event_type,
          previous_expiry_date, new_expiry_date, processed_by, notes, created_at
        ) VALUES (?, ?, ?, 'GRACE_ENTERED', ?, ?, 'System', 'Plan reached expiry date; entered 15-day grace period allowing in-progress slots to finish', ?)
      `, [enrollmentId, enr.member_id, enr.plan_id, enr.expiry_date, enr.grace_until, nowIso]);
      persistDatabase();
      return this.getEnrollment(enrollmentId);
    }

    return enr;
  },

  renewPlanEnrollment(enrollmentId, { paymentUtr, paymentScreenshotData = '', paymentMethod = 'UPI' }, adminId = 'Admin', autoApprove = false) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const enr = this.evaluateEnrollmentExpiry(enrollmentId);
    if (!enr) throw new Error(`Enrollment "${enrollmentId}" not found.`);
    const plan = this.getPlan(enr.plan_id);
    if (!plan) throw new Error('Plan not found.');
    if (plan.duration_type === 'LIFETIME') throw new Error('Lifetime plans do not require renewal.');
    if (!paymentUtr || !String(paymentUtr).trim()) throw new Error('Renewal payment UTR is required.');

    let shotUrl = '';
    if (paymentScreenshotData && String(paymentScreenshotData).trim().startsWith('data:image/')) {
      shotUrl = saveBase64Screenshot(paymentScreenshotData, `RENEW_${plan.plan_code}_${enr.member_id}`);
    }

    const nowIso = new Date().toISOString();
    const graceDays = Number(plan.grace_period_days ?? 15);
    const newExpiry = computeBatchExpiryIso(nowIso, plan.duration_type, plan.duration_days, plan.duration_months ?? null);
    const newGrace = newExpiry ? addDaysIso(newExpiry, graceDays) : null;

    if (autoApprove) {
      db.run(`
        UPDATE mg_member_plan_enrollments SET
          enrollment_status = 'ACTIVE',
          payment_status = 'APPROVED',
          approval_status = 'APPROVED',
          payment_utr = ?,
          payment_screenshot_url = COALESCE(NULLIF(?, ''), payment_screenshot_url),
          expiry_date = ?,
          grace_until = ?,
          renewal_count = renewal_count + 1,
          reviewed_by = ?,
          reviewed_at = ?,
          updated_at = ?
        WHERE enrollment_id = ?
      `, [String(paymentUtr).trim(), shotUrl, newExpiry, newGrace, adminId, nowIso, nowIso, enrollmentId]);

      // Resume any paused queue rows cleanly without losing seniority position!
      db.run(
        "UPDATE mg_plan_seniority_queues SET queue_status = 'ACTIVE' WHERE enrollment_id = ? AND queue_status = 'PAUSED_EXPIRED'",
        [enrollmentId]
      );

      db.run(`
        INSERT INTO mg_plan_expiry_records (
          enrollment_id, member_id, plan_id, event_type,
          previous_expiry_date, new_expiry_date, renewal_payment_utr, renewal_amount,
          processed_by, notes, created_at
        ) VALUES (?, ?, ?, 'RENEWED', ?, ?, ?, ?, ?, 'Plan renewed & reactivated; past history preserved', ?)
      `, [enrollmentId, enr.member_id, plan.plan_id, enr.expiry_date, newExpiry, String(paymentUtr).trim(), plan.joining_amount, adminId, nowIso]);
    } else {
      db.run(`
        INSERT INTO mg_plan_expiry_records (
          enrollment_id, member_id, plan_id, event_type,
          previous_expiry_date, new_expiry_date, renewal_payment_utr, renewal_amount,
          processed_by, notes, created_at
        ) VALUES (?, ?, ?, 'RENEWAL_SUBMITTED', ?, ?, ?, ?, ?, 'Member submitted renewal payment proof', ?)
      `, [enrollmentId, enr.member_id, plan.plan_id, enr.expiry_date, newExpiry, String(paymentUtr).trim(), plan.joining_amount, `MEMBER:${enr.member_id}`, nowIso]);
    }

    persistDatabase();
    return {
      success: true,
      enrollment: this.getEnrollment(enrollmentId),
      history: rowsToArray(db.exec('SELECT * FROM mg_plan_expiry_records WHERE enrollment_id = ? ORDER BY expiry_event_id DESC', [enrollmentId]))
    };
  },

  // =========================================================================
  // 8. USER MULTI-PLAN DASHBOARD, PLAN-WISE INCOME & CONSOLIDATED SUMMARY
  // =========================================================================
  getMemberMultiPlanDashboard(memberId) {
    const db = getDb();
    if (!db) return null;
    const cleanMemberId = memberId.trim().toUpperCase();
    const member = membershipService.getUserProfile(cleanMemberId);
    if (!member) return null;

    const allPlans = this.listPlans({ includeInactive: false });
    const rawEnrollments = rowsToArray(
      db.exec('SELECT * FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? ORDER BY created_at ASC', [cleanMemberId])
    );

    // Refresh expiry state for all time-based enrollments
    const enrollments = rawEnrollments.map((e) => this.evaluateEnrollmentExpiry(e.enrollment_id) || e);
    const enrollmentByPlan = new Map();
    for (const e of enrollments) {
      enrollmentByPlan.set(e.plan_id, e);
    }

    const wallets = mgWalletService.getWallets(cleanMemberId);
    const planCards = [];
    const planWiseIncome = [];
    let totalPlanLevelApproved = 0;
    let totalPlanLevelPaid = 0;
    let totalPlanReferralIncome = 0;

    for (const plan of allPlans) {
      const enr = enrollmentByPlan.get(plan.plan_id) || null;
      const levels = this.getPlanLevels(plan.plan_id);
      let seniorityPositions = [];
      let slotRecords = [];
      let currentLevelEligibility = null;
      let expiryHistory = [];
      let remainingDays = null;

      if (enr) {
        if (enr.expiry_date) {
          remainingDays = Math.ceil((new Date(enr.expiry_date).getTime() - Date.now()) / 86400000);
        }
        seniorityPositions = rowsToArray(db.exec(`
          SELECT q.queue_id, q.level_number, q.active_slots_earned,
                 COALESCE(q.current_slot_progress, 0) AS current_slot_progress,
                 q.queue_status, q.is_active_head,
                 COALESCE(l.required_qualifying_count, 5) AS required_qualifying_count,
                 COALESCE(l.max_slots_per_member, 5) AS max_slots_per_member
          FROM mg_plan_seniority_queues q
          LEFT JOIN mg_plan_level_configurations l ON l.plan_id = q.plan_id AND l.level_number = q.level_number
          WHERE q.enrollment_id = ?
          ORDER BY q.level_number ASC
        `, [enr.enrollment_id])).map((p) => ({
          ...p,
          levelNumber: p.level_number,
          activeSlotsEarned: p.active_slots_earned,
          currentSlotProgress: p.current_slot_progress,
          requiredQualifyingCount: p.required_qualifying_count,
          maxSlotsPerMember: p.max_slots_per_member,
          queueStatus: p.queue_status,
          isActiveHead: p.is_active_head === 1
        }));

        slotRecords = rowsToArray(
          db.exec('SELECT * FROM mg_plan_slot_records WHERE enrollment_id = ? ORDER BY level_number ASC, slot_number ASC', [enr.enrollment_id])
        );
        currentLevelEligibility = this.checkPlanLevelEligibility(plan.plan_id, enr.enrollment_id, cleanMemberId, enr.current_level || 1);
        expiryHistory = rowsToArray(
          db.exec('SELECT * FROM mg_plan_expiry_records WHERE enrollment_id = ? ORDER BY expiry_event_id DESC LIMIT 10', [enr.enrollment_id])
        );
      }

      // Plan-wise Referral Income & Level Incentive calculation (strictly isolated per plan, covers all 5 levels!)
      const fiveLvlPlanRef = Number(db.exec(
        "SELECT COALESCE(SUM(commission_amount), 0) FROM mg_five_level_referral_ledger WHERE UPPER(beneficiary_member_id) = ? AND plan_id = ? AND commission_status IN ('CREDITED', 'PAID')",
        [cleanMemberId, plan.plan_id]
      )[0]?.values[0]?.[0] || 0);
      const attrPlanRef = Number(db.exec(
        "SELECT COALESCE(SUM(commission_amount), 0) FROM mg_plan_referral_attributions WHERE UPPER(beneficiary_member_id) = ? AND plan_id = ? AND commission_status IN ('CREDITED', 'PAID')",
        [cleanMemberId, plan.plan_id]
      )[0]?.values[0]?.[0] || 0);
      let planRefIncome = Math.max(fiveLvlPlanRef, attrPlanRef);

      // Include historical Starter ₹1,100 referral ledger for ORIGINAL_STARTER_PLAN_ID without double-counting
      if (plan.is_original_plan) {
        const legacyRefSum = Number(db.exec(
          'SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger WHERE UPPER(beneficiary_member_id) = ?',
          [cleanMemberId]
        )[0]?.values[0]?.[0] || 0);
        planRefIncome = Math.round((planRefIncome + legacyRefSum) * 100) / 100;
      }

      const sequentialUnlock = this.checkSequentialPlanUnlock(cleanMemberId, plan.plan_id);

      const planLevelApproved = slotRecords
        .filter((s) => s.admin_review_status === 'APPROVED' && s.payment_status !== 'CASH_PAID')
        .reduce((sum, s) => sum + Number(s.incentive_amount || 0), 0);
      const planLevelPaid = slotRecords
        .filter((s) => s.payment_status === 'CASH_PAID')
        .reduce((sum, s) => sum + Number(s.incentive_amount || 0), 0);

      totalPlanReferralIncome += planRefIncome;
      totalPlanLevelApproved += planLevelApproved;
      totalPlanLevelPaid += planLevelPaid;

      planWiseIncome.push({
        planId: plan.plan_id,
        planCode: plan.plan_code,
        planName: plan.plan_name,
        status: enr ? enr.enrollment_status : 'AVAILABLE',
        referralIncome: planRefIncome,
        levelIncentiveApproved: planLevelApproved,
        levelIncentivePaid: planLevelPaid,
        totalPlanIncome: Math.round((planRefIncome + planLevelApproved + planLevelPaid) * 100) / 100
      });

      planCards.push({
        plan,
        enrollment: enr,
        displayStatus: enr ? enr.enrollment_status : (sequentialUnlock.isUnlocked ? 'AVAILABLE' : 'LOCKED'),
        sequentialUnlock,
        remainingDays,
        isLifetime: plan.duration_type === 'LIFETIME',
        levels,
        seniorityPositions,
        slotRecords,
        currentLevelEligibility,
        expiryHistory
      });
    }

    const referralWalletBalance = Number(wallets?.withdrawalCashBalance || 0);
    const eligibleLevelIncentive = planCards
      .filter((c) => c.currentLevelEligibility?.isEligible)
      .reduce((sum, c) => {
        const inc = planWiseIncome.find((x) => x.planId === c.plan.plan_id);
        return sum + Number(inc?.levelIncentiveApproved || 0);
      }, 0);

    const uncreditedLegacyLevelApproved = planCards.reduce((sum, c) => {
      const legacyOnly = (c.slotRecords || [])
        .filter((s) => s.admin_review_status === 'APPROVED' && s.payment_status !== 'CASH_PAID' && Number(s.wallet_credited || 0) === 0)
        .reduce((s2, r) => s2 + Number(r.incentive_amount || 0), 0);
      return sum + legacyOnly;
    }, 0);

    const eligibleWithdrawalAmount =
      (referralWalletBalance >= 500 ? referralWalletBalance : 0) +
      (uncreditedLegacyLevelApproved > 0 ? eligibleLevelIncentive : 0);

    return {
      memberId: cleanMemberId,
      memberName: member.name,
      referralLinkPath: `/register?ref=${cleanMemberId}`,
      sponsorId: member.sponsor_id || null,
      wallets,
      plans: planCards,
      planWiseIncome,
      consolidatedSummary: {
        isDisplayOnly: true,
        totalReferralIncome: Math.round(totalPlanReferralIncome * 100) / 100,
        referralWalletBalance,
        referralMinWithdrawal: 500,
        referralWithdrawalEligible: referralWalletBalance >= 500,
        totalLevelIncentiveApproved: Math.round(totalPlanLevelApproved * 100) / 100,
        totalLevelIncentivePaid: Math.round(totalPlanLevelPaid * 100) / 100,
        totalIncome: Math.round((referralWalletBalance + uncreditedLegacyLevelApproved) * 100) / 100,
        eligibleWithdrawalAmount: Math.round(eligibleWithdrawalAmount * 100) / 100
      }
    };
  },

  // =========================================================================
  // 9. ADMIN PLAN-WISE MEMBER LISTS, PAYMENTS & REPORTS
  // =========================================================================
  getAdminPlanEnrollments({ planId = null, status = null } = {}) {
    const db = getDb();
    if (!db) return [];
    let sql = `
      SELECT e.*, m.name AS member_name, m.email AS member_email, m.phone AS member_phone,
             p.plan_name, p.duration_type, p.duration_days, p.duration_months
      FROM mg_member_plan_enrollments e
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(e.member_id)
      LEFT JOIN mg_membership_plans p ON p.plan_id = e.plan_id
      WHERE 1=1
    `;
    const params = [];
    if (planId && planId !== 'ALL') {
      sql += ' AND e.plan_id = ?';
      params.push(planId);
    }
    if (status && status !== 'ALL') {
      sql += ' AND e.enrollment_status = ?';
      params.push(status);
    }
    sql += ' ORDER BY e.created_at DESC LIMIT 200';
    return rowsToArray(db.exec(sql, params));
  },

  getAdminPlanReport(planId) {
    const db = getDb();
    if (!db) return null;
    const plan = this.getPlan(planId);
    if (!plan) return null;

    const enrollments = this.getAdminPlanEnrollments({ planId: plan.plan_id });
    const totalCollected = db.exec(
      "SELECT COALESCE(SUM(joining_amount), 0) FROM mg_member_plan_enrollments WHERE plan_id = ? AND payment_status = 'APPROVED'",
      [plan.plan_id]
    )[0]?.values[0]?.[0] || 0;
    const totalSlotsOpened = db.exec(
      'SELECT COUNT(*) FROM mg_plan_slot_records WHERE plan_id = ?',
      [plan.plan_id]
    )[0]?.values[0]?.[0] || 0;
    const totalSlotIncentiveApproved = db.exec(
      "SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_plan_slot_records WHERE plan_id = ? AND admin_review_status = 'APPROVED'",
      [plan.plan_id]
    )[0]?.values[0]?.[0] || 0;
    const totalReferralAttributions = db.exec(
      'SELECT COUNT(*), COALESCE(SUM(commission_amount), 0) FROM mg_plan_referral_attributions WHERE plan_id = ?',
      [plan.plan_id]
    )[0]?.values[0] || [0, 0];

    const queueByLevel = rowsToArray(db.exec(`
      SELECT level_number, queue_status, COUNT(*) AS member_count, SUM(active_slots_earned) AS slots_earned
      FROM mg_plan_seniority_queues
      WHERE plan_id = ?
      GROUP BY level_number, queue_status
      ORDER BY level_number ASC
    `, [plan.plan_id]));

    return {
      plan,
      summary: {
        totalEnrollments: enrollments.length,
        activeCount: enrollments.filter((e) => e.enrollment_status === 'ACTIVE').length,
        graceCount: enrollments.filter((e) => e.enrollment_status === 'GRACE_PERIOD').length,
        pendingCount: enrollments.filter((e) => e.enrollment_status === 'PAYMENT_SUBMITTED' || e.enrollment_status === 'PENDING_PAYMENT').length,
        expiredCount: enrollments.filter((e) => e.enrollment_status === 'EXPIRED').length,
        totalFeesCollected: totalCollected,
        totalSlotsOpened,
        totalSlotIncentiveApproved,
        referralAttributionCount: totalReferralAttributions[0] || 0,
        referralCommissionCredited: totalReferralAttributions[1] || 0
      },
      queueByLevel,
      enrollments
    };
  },

  getAdminPlanQueue(planId, levelNumber) {
    const db = getDb();
    if (!db) return { queue: [], slots: [] };
    const queue = rowsToArray(db.exec(`
      SELECT q.*, m.name AS member_name, m.phone AS member_phone
      FROM mg_plan_seniority_queues q
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(q.member_id)
      WHERE q.plan_id = ? AND q.level_number = ?
      ORDER BY q.seniority_number ASC
    `, [planId, Number(levelNumber)]));
    const slots = rowsToArray(db.exec(
      'SELECT * FROM mg_plan_slot_records WHERE plan_id = ? AND level_number = ? ORDER BY slot_id DESC',
      [planId, Number(levelNumber)]
    ));
    return { planId, levelNumber: Number(levelNumber), queue, slots };
  },

  // =========================================================================
  // 10. DEDICATED ACTIVE PLAN DASHBOARD (ALL 15 REQUIRED DATA POINTS, ISOLATED)
  // =========================================================================
  getDedicatedMemberPlanDashboard(planId, memberId) {
    const db = getDb();
    if (!db) return null;
    const cleanMemberId = String(memberId || '').trim().toUpperCase();
    const plan = this.getPlan(planId);
    if (!plan) return null;
    const member = membershipService.getUserProfile(cleanMemberId);
    if (!member) return null;

    // Fetch enrollments for this member + plan only
    const rawEnrollments = rowsToArray(db.exec(
      'SELECT * FROM mg_member_plan_enrollments WHERE plan_id = ? AND UPPER(member_id) = ? ORDER BY created_at DESC',
      [plan.plan_id, cleanMemberId]
    ));
    const enrollments = rawEnrollments.map((e) => this.evaluateEnrollmentExpiry(e.enrollment_id) || e);
    const activeEnr = enrollments.find((e) => e.enrollment_status === 'ACTIVE' || e.enrollment_status === 'GRACE_PERIOD') || enrollments[0] || null;

    const levels = this.getPlanLevels(plan.plan_id);
    let seniorityPositions = [];
    let slotRecords = [];
    let upgradeHistory = [];
    let expiryHistory = [];
    let currentLevelEligibility = null;

    if (activeEnr) {
      seniorityPositions = rowsToArray(db.exec(`
        SELECT q.queue_id, q.level_number, q.seniority_number, q.active_slots_earned,
               COALESCE(q.current_slot_progress, 0) AS current_slot_progress,
               q.queue_status, q.is_active_head, q.approval_timestamp,
               COALESCE(l.required_qualifying_count, 5) AS required_qualifying_count,
               COALESCE(l.max_slots_per_member, 5) AS max_slots_per_member,
               COALESCE(l.incentive_amount_per_slot, 1000) AS incentive_amount_per_slot,
               COALESCE(l.name, 'Level ' || q.level_number) AS level_name
        FROM mg_plan_seniority_queues q
        LEFT JOIN mg_plan_level_configurations l ON l.plan_id = q.plan_id AND l.level_number = q.level_number
        WHERE q.enrollment_id = ?
        ORDER BY q.level_number ASC
      `, [activeEnr.enrollment_id]));

      slotRecords = rowsToArray(db.exec(
        'SELECT * FROM mg_plan_slot_records WHERE plan_id = ? AND enrollment_id = ? ORDER BY level_number ASC, slot_number ASC',
        [plan.plan_id, activeEnr.enrollment_id]
      ));

      upgradeHistory = rowsToArray(db.exec(
        'SELECT * FROM mg_plan_upgrade_requests WHERE plan_id = ? AND UPPER(member_id) = ? ORDER BY request_id DESC',
        [plan.plan_id, cleanMemberId]
      ));

      expiryHistory = rowsToArray(db.exec(
        'SELECT * FROM mg_plan_expiry_records WHERE enrollment_id = ? ORDER BY expiry_event_id DESC',
        [activeEnr.enrollment_id]
      ));

      currentLevelEligibility = this.checkPlanLevelEligibility(
        plan.plan_id, activeEnr.enrollment_id, cleanMemberId, activeEnr.current_level || 1
      );
    }

    // Count strictly plan-scoped active direct referrals from the ONE common Referral Network (Correction 3)
    const activeDirectRefsInPlan = this.getPlanActiveDirectReferralCount(cleanMemberId, plan.plan_id);

    // Load existing Plan-Level Claim Decisions & Slot Claims for this enrollment
    const levelDecisionsMap = new Map();
    if (activeEnr) {
      const decRows = rowsToArray(
        db.exec(
          'SELECT * FROM mg_plan_level_claim_decisions WHERE enrollment_id = ? ORDER BY decision_id DESC',
          [activeEnr.enrollment_id]
        )
      );
      for (const d of decRows) {
        if (!levelDecisionsMap.has(Number(d.level_number))) {
          levelDecisionsMap.set(Number(d.level_number), d);
        }
      }
    }
    const claimedSlotRefsSet = new Set(
      rowsToArray(
        db.exec(
          "SELECT source_ref_id FROM mg_incentive_claims WHERE UPPER(member_id) = ? AND source_ref_id LIKE 'PLAN_SLOT:%'",
          [cleanMemberId]
        )
      ).map((r) => String(r.source_ref_id))
    );

    // Build full Level 1–7 Tracking table combining plan config + member's queue, slots, referrals, benefits & Claim/Upgrade eligibility (V6.4)
    const levelTracking = levels.map((lvl) => {
      const lvlNum = Number(lvl.level_number);
      const nextLvl = levels.find((x) => Number(x.level_number) === lvlNum + 1) || null;
      const q = seniorityPositions.find((p) => Number(p.level_number) === lvlNum);
      const lvlSlots = slotRecords.filter((s) => Number(s.level_number) === lvlNum);
      const approvedSlotList = lvlSlots.filter((s) => String(s.admin_review_status || 'APPROVED').toUpperCase() === 'APPROVED');
      const approvedSlots = approvedSlotList.length;
      const pendingSlots = lvlSlots.filter((s) => s.admin_review_status === 'PENDING').length;
      const paidSlots = lvlSlots.filter((s) => s.payment_status === 'CASH_PAID').length;
      const requiredSlots = Number(lvl.max_slots_per_member || 5);
      const requiredReferrals = Number(lvl.referral_qualification_required ?? lvlNum * 3);

      const unclaimedApprovedSlots = approvedSlotList.filter(
        (s) => s.payment_status !== 'CASH_PAID' && !claimedSlotRefsSet.has(`PLAN_SLOT:${s.slot_id}`)
      );
      const eligibleIncentiveAmount = Math.round(
        unclaimedApprovedSlots.reduce((sum, s) => sum + Number(s.incentive_amount || 0), 0) * 100
      ) / 100;
      const totalLevelEarnedAmount = Math.round(
        approvedSlotList.reduce((sum, s) => sum + Number(s.incentive_amount || 0), 0) * 100
      ) / 100;

      const existingDecision = levelDecisionsMap.get(lvlNum) || null;
      const allSlotsCompleted = approvedSlots >= requiredSlots;
      const isReferralEligible = activeDirectRefsInPlan >= requiredReferrals;
      const alreadyDecided = Boolean(existingDecision) || (allSlotsCompleted && unclaimedApprovedSlots.length === 0 && approvedSlots > 0);
      const canClaimLevel = Boolean(activeEnr && !alreadyDecided && allSlotsCompleted && isReferralEligible && eligibleIncentiveAmount > 0);

      const claimIneligibleReasons = [];
      if (!activeEnr) {
        claimIneligibleReasons.push(`Activate ${plan.plan_name} first.`);
      } else if (alreadyDecided) {
        claimIneligibleReasons.push(
          existingDecision
            ? `Already processed (${existingDecision.decision_type === 'UPGRADE_NEXT_LEVEL' ? 'Upgraded to Next Level' : 'Claimed to Central Balance'} — ${existingDecision.decision_tx_id}).`
            : 'Already claimed.'
        );
      } else {
        if (!allSlotsCompleted) {
          claimIneligibleReasons.push(`All ${requiredSlots} Slots must be completed (${approvedSlots}/${requiredSlots} done).`);
        }
        if (!isReferralEligible) {
          claimIneligibleReasons.push(`Level ${lvlNum} requires ${requiredReferrals} active direct referrals in ${plan.plan_name} (${activeDirectRefsInPlan}/${requiredReferrals} active — ${requiredReferrals - activeDirectRefsInPlan} more needed).`);
        }
      }

      const nextUpgradeAmt = nextLvl ? Number(nextLvl.upgrade_amount || 0) : 0;
      const canChooseUpgrade = Boolean(canClaimLevel && nextLvl && nextUpgradeAmt > 0 && eligibleIncentiveAmount >= nextUpgradeAmt);
      const upgradeRemainingToCentral = nextLvl ? Math.max(0, Math.round((eligibleIncentiveAmount - nextUpgradeAmt) * 100) / 100) : 0;

      let status = 'PENDING';
      if (q) {
        if (q.queue_status === 'COMPLETED' || q.queue_status === 'CLOSED' || allSlotsCompleted) {
          status = 'COMPLETED';
        } else {
          status = 'IN_PROGRESS';
        }
      }

      return {
        levelNumber: lvlNum,
        levelName: lvl.name,
        upgradeAmount: lvl.upgrade_amount,
        requiredQualifyingCount: lvl.required_qualifying_count,
        maxSlotsPerMember: requiredSlots,
        incentivePerSlot: lvl.incentive_amount_per_slot,
        totalLevelIncentive: lvl.total_level_incentive,
        roundTotalIncentive: lvl.effective_round_incentive || lvl.round_total_incentive || lvl.total_level_incentive,
        levelIncentivePercent: Number(lvl.level_incentive_percent || 0),
        shoppingCashBenefit: Number(lvl.effective_shopping_cash || lvl.shopping_cash_amount || 0),
        shoppingCashPercent: Number(lvl.shopping_cash_percent || 0),
        mgCoinBenefit: Number(lvl.effective_mg_coins || lvl.mg_coin_amount || 0),
        mgCoinPercent: Number(lvl.mg_coin_percent || 0),
        referralQualificationRequired: requiredReferrals,
        completedReferrals: activeDirectRefsInPlan,
        missingReferrals: Math.max(0, requiredReferrals - activeDirectRefsInPlan),
        isReferralEligible,
        allSlotsCompleted,
        queueStatus: q?.queue_status || 'NOT_ENTERED',
        activeSlotsEarned: q?.active_slots_earned || approvedSlots,
        currentSlotProgress: q?.current_slot_progress || 0,
        approvedSlots,
        pendingSlots,
        paidSlots,
        stageStatus: status,
        totalLevelEarnedAmount,
        eligibleIncentiveAmount,
        canClaimLevel,
        claimIneligibleReasons,
        alreadyDecided,
        decisionRecord: existingDecision,
        nextLevelSummary: nextLvl
          ? {
              hasNextLevel: true,
              nextLevelNumber: Number(nextLvl.level_number),
              nextLevelName: nextLvl.name,
              upgradeAmount: nextUpgradeAmt,
              shoppingCashBenefit: Number(nextLvl.effective_shopping_cash || nextLvl.shopping_cash_amount || 0),
              shoppingCashPercent: Number(nextLvl.shopping_cash_percent || 0),
              mgCoinBenefit: Number(nextLvl.effective_mg_coins || nextLvl.mg_coin_amount || 0),
              mgCoinPercent: Number(nextLvl.mg_coin_percent || 0),
              roundTotalIncentive: Number(nextLvl.effective_round_incentive || nextLvl.round_total_incentive || nextLvl.total_level_incentive || 0),
              referralRequirement: Number(nextLvl.referral_qualification_required ?? Number(nextLvl.level_number) * 3),
              canChooseUpgrade,
              upgradeRemainingToCentral,
            }
          : {
              hasNextLevel: false,
              nextLevelNumber: null,
              nextLevelName: 'Max Level Reached (Level 7)',
              upgradeAmount: 0,
              shoppingCashBenefit: 0,
              shoppingCashPercent: 0,
              mgCoinBenefit: 0,
              mgCoinPercent: 0,
              roundTotalIncentive: 0,
              referralRequirement: 0,
              canChooseUpgrade: false,
              upgradeRemainingToCentral: 0,
            },
      };
    });

    const stageCounts = {
      pendingCount: levelTracking.filter((l) => l.stageStatus === 'PENDING').length,
      inProgressCount: levelTracking.filter((l) => l.stageStatus === 'IN_PROGRESS').length,
      completedCount: levelTracking.filter((l) => l.stageStatus === 'COMPLETED').length
    };

    // Eligible Referrals strictly attributed to this plan
    let eligibleReferrals = rowsToArray(db.exec(`
      SELECT e.member_id, m.name, m.email, m.phone, e.enrollment_status, e.activation_date, e.created_at
      FROM mg_member_plan_enrollments e
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(e.member_id)
      WHERE e.plan_id = ? AND UPPER(e.sponsor_id) = ?
      ORDER BY e.created_at DESC
    `, [plan.plan_id, cleanMemberId]));
    if (plan.is_original_plan && eligibleReferrals.length === 0) {
      eligibleReferrals = rowsToArray(db.exec(`
        SELECT member_id, name, email, phone, membership_status AS enrollment_status, membership_activated_at AS activation_date, created_at
        FROM mg_members WHERE UPPER(sponsor_id) = ? ORDER BY id DESC
      `, [cleanMemberId]));
    }

    // Incentive History (slot incentives + plan referral attributions)
    const referralAttributions = rowsToArray(db.exec(`
      SELECT a.*, m.name AS source_member_name
      FROM mg_plan_referral_attributions a
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(a.new_member_id)
      WHERE a.plan_id = ? AND UPPER(a.beneficiary_member_id) = ?
      ORDER BY a.attribution_id DESC
    `, [plan.plan_id, cleanMemberId]));

    // Plan-Wise Wallet Transactions strictly scoped to this plan_id or its enrollments
    const enrollmentIds = enrollments.map((e) => e.enrollment_id);
    let planTransactions = [];
    if (enrollmentIds.length > 0) {
      const ph = enrollmentIds.map(() => '?').join(',');
      planTransactions = rowsToArray(db.exec(`
        SELECT t.*, COALESCE(p.plan_name, ?) AS plan_name
        FROM mg_unified_wallet_transactions t
        LEFT JOIN mg_membership_plans p ON p.plan_id = t.plan_id
        WHERE UPPER(t.member_id) = ?
          AND (t.plan_id = ? OR t.reference_id IN (${ph}))
        ORDER BY t.tx_id DESC
        LIMIT 100
      `, [plan.plan_name, cleanMemberId, plan.plan_id, ...enrollmentIds]));
    } else {
      planTransactions = rowsToArray(db.exec(`
        SELECT t.*, COALESCE(p.plan_name, ?) AS plan_name
        FROM mg_unified_wallet_transactions t
        LEFT JOIN mg_membership_plans p ON p.plan_id = t.plan_id
        WHERE UPPER(t.member_id) = ? AND t.plan_id = ?
        ORDER BY t.tx_id DESC
        LIMIT 100
      `, [plan.plan_name, cleanMemberId, plan.plan_id]));
    }

    // Privacy-Safe Seniority Status Summary for Customer UI (NEVER exposes numeric queue positions!)
    const activeQ = seniorityPositions.find((p) => Number(p.level_number) === Number(activeEnr?.current_level || 1)) || seniorityPositions[0] || null;
    let seniorityDisplayStatus = 'Not Activated';
    if (activeEnr) {
      if (activeEnr.enrollment_status === 'PAYMENT_SUBMITTED' || activeEnr.enrollment_status === 'PENDING_PAYMENT') {
        seniorityDisplayStatus = 'Pending';
      } else if (activeEnr.enrollment_status === 'EXPIRED') {
        seniorityDisplayStatus = 'Paused (Expired)';
      } else if (currentLevelEligibility?.isEligible) {
        seniorityDisplayStatus = 'Eligible';
      } else if (activeQ?.queue_status === 'COMPLETED' || activeQ?.queue_status === 'CLOSED') {
        seniorityDisplayStatus = 'Completed';
      } else if (activeQ) {
        seniorityDisplayStatus = 'In Progress';
      } else {
        seniorityDisplayStatus = 'Pending';
      }
    }

    // Plan-Wise Withdrawal & Income Summary
    const planReferralIncomeCredited = referralAttributions
      .filter((a) => a.commission_status === 'CREDITED' || a.commission_status === 'PAID')
      .reduce((s, a) => s + Number(a.commission_amount || 0), 0);
    const planSlotApproved = slotRecords
      .filter((s) => s.admin_review_status === 'APPROVED' && s.payment_status !== 'CASH_PAID')
      .reduce((s, r) => s + Number(r.incentive_amount || 0), 0);
    const planSlotPaid = slotRecords
      .filter((s) => s.payment_status === 'CASH_PAID')
      .reduce((s, r) => s + Number(r.incentive_amount || 0), 0);
    const planPendingWithdrawal = upgradeHistory
      .filter((u) => u.cash_paid_status !== 'PAID')
      .reduce((s, u) => s + Number(u.requested_cash_withdrawal || 0), 0);
    const planEligibleWithdrawal = currentLevelEligibility?.isEligible ? planSlotApproved : 0;

    // Plan-specific 5-level incentive config
    const planFiveLevelConfig = this.getPlanFiveLevelConfig(plan.plan_id);

    const creditedMgCoins = planTransactions
      .filter((t) => t.wallet_type === 'MG_COIN' && t.type === 'CREDIT')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const creditedShoppingCash = planTransactions
      .filter((t) => t.wallet_type === 'SHOPPING_CASH' && t.type === 'CREDIT')
      .reduce((s, t) => s + Number(t.amount || 0), 0);

    const remainingDays = activeEnr?.expiry_date
      ? Math.ceil((new Date(activeEnr.expiry_date).getTime() - Date.now()) / 86400000)
      : null;

    const sequentialUnlock = this.checkSequentialPlanUnlock(cleanMemberId, plan.plan_id);

    return {
      // 1. Plan Name, Price & Sequential Unlock Gate
      sequentialUnlock,
      planInfo: {
        planId: plan.plan_id,
        planCode: plan.plan_code,
        planName: plan.plan_name,
        price: plan.joining_amount,
        description: plan.description,
        durationType: plan.duration_type,
        durationDays: plan.duration_days,
        durationMonths: plan.duration_months ?? null,
        validityKey: plan.validity_key || formatPlanValidityMeta(plan).validity_key,
        validityLabel: plan.validity_label || formatPlanValidityMeta(plan).validity_label,
        isLifetime: plan.duration_type === 'LIFETIME',
        gracePeriodDays: plan.grace_period_days,
        isOriginalPlan: plan.is_original_plan
      },
      // 2. Plan Activation Date
      activationDate: activeEnr?.activation_date || null,
      // 3. Plan Expiry Date or Lifetime Status
      expiryInfo: {
        isLifetime: plan.duration_type === 'LIFETIME',
        expiryDate: activeEnr?.expiry_date || null,
        graceUntil: activeEnr?.grace_until || null,
        remainingDays,
        status: activeEnr?.enrollment_status || 'NOT_ACTIVATED'
      },
      // 4. Plan Benefits
      benefits: plan.benefits || [],
      // 5. Coin Allocation & Credited Coins
      coinDetails: {
        allocatedMgCoins: Number(plan.activation_mg_coins || 0),
        allocatedShoppingCash: Number(plan.activation_shopping_cash || 0),
        creditedMgCoins,
        creditedShoppingCash
      },
      // 6. Current Level
      currentLevel: activeEnr?.current_level || 1,
      currentLevelEligibility,
      // 7. Level 1 to Level 7 Tracking
      levelTracking,
      // 8. Privacy-Safe Seniority Status (NEVER exposes numeric position to customers!)
      seniorityDisplayStatus,
      seniorityStatus: seniorityPositions.map((p) => ({
        levelNumber: p.level_number,
        levelName: p.level_name,
        activeSlotsEarned: p.active_slots_earned,
        currentSlotProgress: p.current_slot_progress,
        requiredQualifyingCount: p.required_qualifying_count,
        maxSlotsPerMember: p.max_slots_per_member,
        queueStatus: p.queue_status,
        displayStatus:
          p.queue_status === 'COMPLETED' || p.queue_status === 'CLOSED'
            ? 'Completed'
            : p.queue_status === 'PAUSED_EXPIRED'
            ? 'Paused (Expired)'
            : p.is_active_head === 1 || Number(p.current_slot_progress || 0) > 0 || Number(p.active_slots_earned || 0) > 0
            ? 'In Progress'
            : 'Pending'
      })),
      // 9. Slot Progress
      slotProgress: {
        totalSlotsEarned: slotRecords.length,
        approvedSlotsCount: slotRecords.filter((s) => s.admin_review_status === 'APPROVED').length,
        paidSlotsCount: slotRecords.filter((s) => s.payment_status === 'CASH_PAID').length,
        records: slotRecords
      },
      // 10. Pending, In-Progress, and Completed Counts
      stageCounts,
      // 11. Upgrade History
      upgradeHistory,
      // 12. Payment History
      paymentHistory: enrollments.map((e) => ({
        enrollmentId: e.enrollment_id,
        amount: e.joining_amount,
        paymentMethod: e.payment_method,
        paymentUtr: e.payment_utr,
        paymentStatus: e.payment_status,
        approvalStatus: e.approval_status,
        enrollmentStatus: e.enrollment_status,
        submittedAt: e.created_at,
        reviewedAt: e.reviewed_at,
        adminNotes: e.admin_notes
      })),
      expiryHistory,
      // 13. Eligible Referrals for this Plan
      eligibleReferrals,
      // 14. Incentive History & Plan-Wise Wallet Summary
      planFiveLevelConfig,
      walletSummary: {
        planReferralIncome: Math.round(planReferralIncomeCredited * 100) / 100,
        planLevelApproved: Math.round(planSlotApproved * 100) / 100,
        planLevelPaid: Math.round(planSlotPaid * 100) / 100,
        totalPlanIncome: Math.round((planReferralIncomeCredited + planSlotApproved + planSlotPaid) * 100) / 100,
        planPendingWithdrawal: Math.round(planPendingWithdrawal * 100) / 100,
        planEligibleWithdrawal: Math.round(planEligibleWithdrawal * 100) / 100,
      },
      incentiveHistory: {
        slotIncentives: slotRecords,
        referralAttributions,
        totalSlotIncentiveApproved: Math.round(planSlotApproved * 100) / 100,
        totalSlotIncentivePaid: Math.round(planSlotPaid * 100) / 100,
        totalReferralIncome: Math.round(planReferralIncomeCredited * 100) / 100
      },
      // 15. Plan-Wise Transaction History
      planTransactions,
      enrollment: activeEnr
    };
  },

  // =========================================================================
  // 11. PLAN-SPECIFIC 5-LEVEL REFERRAL & INCENTIVE CONFIGURATION (ADMIN)
  // =========================================================================
  getPlanFiveLevelConfig(planId) {
    const db = getDb();
    if (!db || !planId) return null;
    const plan = this.getPlan(planId);
    if (!plan) return null;
    const row = rowToObj(db.exec('SELECT * FROM mg_plan_five_level_config WHERE plan_id = ?', [plan.plan_id]), 0);
    if (!row) {
      return {
        plan_id: plan.plan_id,
        plan_name: plan.plan_name,
        plan_code: plan.plan_code,
        l1_enabled: true,
        l2_enabled: true,
        l3_enabled: true,
        l4_enabled: true,
        l5_enabled: false,
        l1_amount: Number(plan.referral_tier1_amount ?? 20),
        l2_amount: Number(plan.referral_tier2_amount ?? 30),
        l3_amount: Number(plan.referral_tier3_amount ?? 50),
        l4_amount: Number(plan.referral_tier4_amount ?? 100),
        l5_amount: 0,
        l1_percent: 2.0,
        l2_percent: 3.0,
        l3_percent: 5.0,
        l4_percent: 10.0,
        l5_percent: 0.0,
        max_total_percent: 30.0,
        payout_enabled: Boolean(plan.referral_payout_enabled),
        active_total_percent: 20.0,
        updated_by: 'System',
        updated_at: new Date().toISOString()
      };
    }
    const activeTotalPct =
      (row.l1_enabled ? Number(row.l1_percent || 0) : 0) +
      (row.l2_enabled ? Number(row.l2_percent || 0) : 0) +
      (row.l3_enabled ? Number(row.l3_percent || 0) : 0) +
      (row.l4_enabled ? Number(row.l4_percent || 0) : 0) +
      (row.l5_enabled ? Number(row.l5_percent || 0) : 0);

    return {
      ...row,
      plan_name: plan.plan_name,
      plan_code: plan.plan_code,
      l1_enabled: Boolean(row.l1_enabled),
      l2_enabled: Boolean(row.l2_enabled),
      l3_enabled: Boolean(row.l3_enabled),
      l4_enabled: Boolean(row.l4_enabled),
      l5_enabled: Boolean(row.l5_enabled),
      payout_enabled: Boolean(row.payout_enabled),
      active_total_percent: Math.round(activeTotalPct * 100) / 100
    };
  },

  updatePlanFiveLevelConfig(planId, updates = {}, adminId = 'Admin', reason = 'Admin Plan-Wise 5-Level Incentive Config Update') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const existing = this.getPlanFiveLevelConfig(planId);
    if (!existing) throw new Error(`Plan "${planId}" not found.`);

    const l1En = updates.l1_enabled !== undefined ? (updates.l1_enabled ? 1 : 0) : (existing.l1_enabled ? 1 : 0);
    const l2En = updates.l2_enabled !== undefined ? (updates.l2_enabled ? 1 : 0) : (existing.l2_enabled ? 1 : 0);
    const l3En = updates.l3_enabled !== undefined ? (updates.l3_enabled ? 1 : 0) : (existing.l3_enabled ? 1 : 0);
    const l4En = updates.l4_enabled !== undefined ? (updates.l4_enabled ? 1 : 0) : (existing.l4_enabled ? 1 : 0);
    const l5En = updates.l5_enabled !== undefined ? (updates.l5_enabled ? 1 : 0) : (existing.l5_enabled ? 1 : 0);

    const l1Amt = updates.l1_amount !== undefined ? Math.max(0, Number(updates.l1_amount)) : Number(existing.l1_amount);
    const l2Amt = updates.l2_amount !== undefined ? Math.max(0, Number(updates.l2_amount)) : Number(existing.l2_amount);
    const l3Amt = updates.l3_amount !== undefined ? Math.max(0, Number(updates.l3_amount)) : Number(existing.l3_amount);
    const l4Amt = updates.l4_amount !== undefined ? Math.max(0, Number(updates.l4_amount)) : Number(existing.l4_amount);
    const l5Amt = updates.l5_amount !== undefined ? Math.max(0, Number(updates.l5_amount)) : Number(existing.l5_amount);

    const l1Pct = updates.l1_percent !== undefined ? Number(updates.l1_percent) : Number(existing.l1_percent);
    const l2Pct = updates.l2_percent !== undefined ? Number(updates.l2_percent) : Number(existing.l2_percent);
    const l3Pct = updates.l3_percent !== undefined ? Number(updates.l3_percent) : Number(existing.l3_percent);
    const l4Pct = updates.l4_percent !== undefined ? Number(updates.l4_percent) : Number(existing.l4_percent);
    const l5Pct = updates.l5_percent !== undefined ? Number(updates.l5_percent) : Number(existing.l5_percent);
    const maxCap = updates.max_total_percent !== undefined ? Number(updates.max_total_percent) : Number(existing.max_total_percent || 30);
    const payoutEn = updates.payout_enabled !== undefined ? (updates.payout_enabled ? 1 : 0) : (existing.payout_enabled ? 1 : 0);

    for (const [lbl, v] of [['L1%', l1Pct], ['L2%', l2Pct], ['L3%', l3Pct], ['L4%', l4Pct], ['L5%', l5Pct]]) {
      if (isNaN(v) || v < 0 || v > 50) throw new Error(`Invalid ${lbl}: must be 0–50%.`);
    }
    const activeTotal = (l1En ? l1Pct : 0) + (l2En ? l2Pct : 0) + (l3En ? l3Pct : 0) + (l4En ? l4Pct : 0) + (l5En ? l5Pct : 0);
    if (activeTotal > maxCap) {
      throw new Error(`Combined active L1–L5 percentage (${activeTotal.toFixed(2)}%) exceeds cap (${maxCap}%).`);
    }

    const nowIso = new Date().toISOString();
    db.run(`
      INSERT INTO mg_plan_five_level_config (
        plan_id, l1_enabled, l2_enabled, l3_enabled, l4_enabled, l5_enabled,
        l1_amount, l2_amount, l3_amount, l4_amount, l5_amount,
        l1_percent, l2_percent, l3_percent, l4_percent, l5_percent,
        max_total_percent, payout_enabled, updated_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(plan_id) DO UPDATE SET
        l1_enabled = excluded.l1_enabled,
        l2_enabled = excluded.l2_enabled,
        l3_enabled = excluded.l3_enabled,
        l4_enabled = excluded.l4_enabled,
        l5_enabled = excluded.l5_enabled,
        l1_amount = excluded.l1_amount,
        l2_amount = excluded.l2_amount,
        l3_amount = excluded.l3_amount,
        l4_amount = excluded.l4_amount,
        l5_amount = excluded.l5_amount,
        l1_percent = excluded.l1_percent,
        l2_percent = excluded.l2_percent,
        l3_percent = excluded.l3_percent,
        l4_percent = excluded.l4_percent,
        l5_percent = excluded.l5_percent,
        max_total_percent = excluded.max_total_percent,
        payout_enabled = excluded.payout_enabled,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `, [
      existing.plan_id, l1En, l2En, l3En, l4En, l5En,
      l1Amt, l2Amt, l3Amt, l4Amt, l5Amt,
      l1Pct, l2Pct, l3Pct, l4Pct, l5Pct,
      maxCap, payoutEn, adminId, nowIso
    ]);

    // Sync ONLY this plan's row on mg_membership_plans (NEVER touches any other plan!)
    db.run(`
      UPDATE mg_membership_plans SET
        referral_payout_enabled = ?,
        referral_tier1_amount = ?,
        referral_tier2_amount = ?,
        referral_tier3_amount = ?,
        referral_tier4_amount = ?,
        referral_tier5_amount = ?,
        updated_at = ?
      WHERE plan_id = ?
    `, [payoutEn, l1Amt, l2Amt, l3Amt, l4Amt, l5Amt, nowIso, existing.plan_id]);

    const updated = this.getPlanFiveLevelConfig(existing.plan_id);
    db.run(`
      INSERT INTO mg_admin_configuration_audit (
        entity_type, entity_id, action_type, previous_value_json, new_value_json, admin_id, reason, created_at
      ) VALUES ('PLAN_INCENTIVE_CONFIG', ?, 'UPDATE', ?, ?, ?, ?, ?)
    `, [existing.plan_id, JSON.stringify(existing), JSON.stringify(updated), adminId, reason, nowIso]);

    persistDatabase();
    return updated;
  },

  // =========================================================================
  // 10. V6 AUTHORITATIVE WITHDRAWAL & INCOME BREAKDOWN DASHBOARD
  //     Uses ONLY existing unified wallets + immutable ledgers (ZERO duplicate wallets,
  //     ZERO double-counting between Referral Income and Level/Seniority Income!).
  // =========================================================================
  buildMemberWithdrawalAndIncomeDashboard(memberId, planIdFilter = 'ALL') {
    const db = getDb();
    if (!db) return null;

    const cleanMemberId = String(memberId || '').trim().toUpperCase();
    const filterPlan = planIdFilter && planIdFilter !== 'ALL' ? String(planIdFilter).trim() : null;
    const wallets = mgWalletService.getWallets(cleanMemberId) || {
      shoppingCashBalance: 0,
      mgCoinBalance: 0,
      withdrawalCashBalance: 0,
      lifetimeEarnings: 0
    };

    const allPlans = this.getOrderedActivePlans();
    const planNameMap = new Map(allPlans.map((p) => [p.plan_id, p.plan_name]));
    const planCodeMap = new Map(allPlans.map((p) => [p.plan_id, p.plan_code]));

    // 1. Five-Level Referral History (all 5 levels, exact plan, %, eligible base, calculated income)
    const fiveLvlSql = filterPlan
      ? `SELECT l.*, COALESCE(p.plan_name, l.plan_id) AS plan_name, COALESCE(p.plan_code, '') AS plan_code, m.name AS source_member_name
         FROM mg_five_level_referral_ledger l
         LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
         LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(l.source_member_id)
         WHERE UPPER(l.beneficiary_member_id) = ? AND l.plan_id = ?
         ORDER BY l.ledger_id DESC LIMIT 200`
      : `SELECT l.*, COALESCE(p.plan_name, l.plan_id) AS plan_name, COALESCE(p.plan_code, '') AS plan_code, m.name AS source_member_name
         FROM mg_five_level_referral_ledger l
         LEFT JOIN mg_membership_plans p ON p.plan_id = l.plan_id
         LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(l.source_member_id)
         WHERE UPPER(l.beneficiary_member_id) = ?
         ORDER BY l.ledger_id DESC LIMIT 200`;
    const fiveLevelReferralHistory = rowsToArray(
      db.exec(fiveLvlSql, filterPlan ? [cleanMemberId, filterPlan] : [cleanMemberId])
    );

    // 2. Seniority / Level Processing Payout History (plan-wise & level-wise!)
    const payoutSql = filterPlan
      ? `SELECT s.*, COALESCE(p.plan_name, s.plan_id) AS plan_name, COALESCE(p.plan_code, '') AS plan_code, m.name AS trigger_member_name
         FROM mg_seniority_payout_ledger s
         LEFT JOIN mg_membership_plans p ON p.plan_id = s.plan_id
         LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(s.trigger_member_id)
         WHERE UPPER(s.recipient_member_id) = ? AND s.plan_id = ?
         ORDER BY s.payout_id DESC LIMIT 200`
      : `SELECT s.*, COALESCE(p.plan_name, s.plan_id) AS plan_name, COALESCE(p.plan_code, '') AS plan_code, m.name AS trigger_member_name
         FROM mg_seniority_payout_ledger s
         LEFT JOIN mg_membership_plans p ON p.plan_id = s.plan_id
         LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(s.trigger_member_id)
         WHERE UPPER(s.recipient_member_id) = ?
         ORDER BY s.payout_id DESC LIMIT 200`;
    const seniorityProcessingHistory = rowsToArray(
      db.exec(payoutSql, filterPlan ? [cleanMemberId, filterPlan] : [cleanMemberId])
    );

    // 3. Global (unfiltered) Referral Income calculations for strict Available-for-Withdrawal guard
    const refCreditedGlobal = Number(db.exec(
      "SELECT COALESCE(SUM(commission_amount), 0) FROM mg_five_level_referral_ledger WHERE UPPER(beneficiary_member_id) = ? AND commission_status IN ('CREDITED', 'PAID')",
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);
    const legacyRefGlobal = Number(db.exec(
      'SELECT COALESCE(SUM(incentive_amount), 0) FROM mg_four_tier_referral_ledger WHERE UPPER(beneficiary_member_id) = ?',
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);
    const totalRefCreditedGlobal = Math.round((refCreditedGlobal + legacyRefGlobal) * 100) / 100;

    const refPendingTrackedGlobal = Number(db.exec(
      "SELECT COALESCE(SUM(commission_amount), 0) FROM mg_five_level_referral_ledger WHERE UPPER(beneficiary_member_id) = ? AND commission_status = 'TRACKED'",
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);

    // Pending & Paid direct referral cashout requests (match immutable REF-WD-% prefix so Admin remarks never break accounting!)
    const refWdPending = Number(db.exec(
      "SELECT COALESCE(SUM(requested_cash_withdrawal), 0) FROM mg_incentive_withdrawal_requests WHERE UPPER(member_id) = ? AND (request_code LIKE 'REF-WD-%' OR admin_remarks = 'REFERRAL_INCOME_CASHOUT') AND cash_paid_status != 'PAID' AND admin_review_status != 'REJECTED'",
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);
    const refWdPaid = Number(db.exec(
      "SELECT COALESCE(SUM(requested_cash_withdrawal), 0) FROM mg_incentive_withdrawal_requests WHERE UPPER(member_id) = ? AND (request_code LIKE 'REF-WD-%' OR admin_remarks = 'REFERRAL_INCOME_CASHOUT') AND cash_paid_status = 'PAID'",
      [cleanMemberId]
    )[0]?.values?.[0]?.[0] || 0);

    // Strict Available Referral Income = Credited Referrals minus Pending/Paid Referral Withdrawals (capped by real wallet balance!)
    const rawAvailableRef = Math.max(0, Math.round((totalRefCreditedGlobal - refWdPending - refWdPaid) * 100) / 100);
    const availableReferralForWithdrawal = Math.min(rawAvailableRef, Number(wallets.withdrawalCashBalance || 0));

    // 4. Plan-Wise & Level-Wise Seniority Processing Income Breakdown (Pending / Approved Locked / Available / Paid)
    const enrollments = rowsToArray(
      db.exec('SELECT * FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? ORDER BY created_at ASC', [cleanMemberId])
    );

    let lvlPendingTotal = 0;
    let lvlApprovedLockedTotal = 0;
    let lvlAvailableForWithdrawalTotal = 0;
    let lvlPaidTotal = 0;
    const planLevelBreakdown = [];
    const planWiseIncomeHistory = [];

    for (const plan of allPlans) {
      if (filterPlan && plan.plan_id !== filterPlan) continue;
      const enr = enrollments.find((e) => e.plan_id === plan.plan_id) || null;
      const slots = rowsToArray(
        db.exec(
          'SELECT * FROM mg_plan_slot_records WHERE UPPER(member_id) = ? AND plan_id = ? ORDER BY level_number ASC, slot_number ASC',
          [cleanMemberId, plan.plan_id]
        )
      );
      const upgReqs = rowsToArray(
        db.exec(
          'SELECT * FROM mg_plan_upgrade_requests WHERE UPPER(member_id) = ? AND plan_id = ? ORDER BY request_id DESC',
          [cleanMemberId, plan.plan_id]
        )
      );

      const planRefCredited = Number(db.exec(
        "SELECT COALESCE(SUM(commission_amount), 0) FROM mg_five_level_referral_ledger WHERE UPPER(beneficiary_member_id) = ? AND plan_id = ? AND commission_status IN ('CREDITED', 'PAID')",
        [cleanMemberId, plan.plan_id]
      )[0]?.values?.[0]?.[0] || 0) + (plan.is_original_plan ? legacyRefGlobal : 0);

      const planRefTrackedPending = Number(db.exec(
        "SELECT COALESCE(SUM(commission_amount), 0) FROM mg_five_level_referral_ledger WHERE UPPER(beneficiary_member_id) = ? AND plan_id = ? AND commission_status = 'TRACKED'",
        [cleanMemberId, plan.plan_id]
      )[0]?.values?.[0]?.[0] || 0);

      // Group slots by level (L1–L7) for this plan
      let planLvlPending = 0;
      let planLvlApprovedLocked = 0;
      let planLvlAvailable = 0;
      let planLvlPaid = 0;

      const byLevel = new Map();
      for (const s of slots) {
        const l = Number(s.level_number || 1);
        if (!byLevel.has(l)) byLevel.set(l, []);
        byLevel.get(l).push(s);
      }

      for (const [lvlNum, lvlSlots] of byLevel.entries()) {
        const pendingAmt = lvlSlots
          .filter((s) => s.admin_review_status !== 'APPROVED' && s.payment_status !== 'CASH_PAID')
          .reduce((a, s) => a + Number(s.incentive_amount || 0), 0);
        const approvedUnpaidAmt = lvlSlots
          .filter((s) => s.admin_review_status === 'APPROVED' && s.payment_status !== 'CASH_PAID')
          .reduce((a, s) => a + Number(s.incentive_amount || 0), 0);
        const paidAmt = lvlSlots
          .filter((s) => s.payment_status === 'CASH_PAID')
          .reduce((a, s) => a + Number(s.incentive_amount || 0), 0);

        // Check if this (plan, level) has a pending Option A/B request already submitted
        const pendingReqForLvl = upgReqs
          .filter((u) => Number(u.current_level) === lvlNum && u.cash_paid_status !== 'PAID' && u.admin_review_status !== 'REJECTED')
          .reduce((a, u) => a + Number(u.requested_cash_withdrawal || 0), 0);

        const elig = enr ? this.checkPlanLevelEligibility(plan.plan_id, enr.enrollment_id, cleanMemberId, lvlNum) : { isEligible: false };
        const isEligibleForPayout = Boolean(elig?.isEligible) && approvedUnpaidAmt > 0 && pendingReqForLvl === 0;

        const lvlPendingEffective = Math.round((pendingAmt + pendingReqForLvl) * 100) / 100;
        const lvlAvailableEffective = isEligibleForPayout ? Math.round(approvedUnpaidAmt * 100) / 100 : 0;
        const lvlLockedEffective = !isEligibleForPayout && pendingReqForLvl === 0 ? Math.round(approvedUnpaidAmt * 100) / 100 : 0;

        planLvlPending += lvlPendingEffective;
        planLvlAvailable += lvlAvailableEffective;
        planLvlApprovedLocked += lvlLockedEffective;
        planLvlPaid += paidAmt;

        planLevelBreakdown.push({
          planId: plan.plan_id,
          planName: plan.plan_name,
          planCode: plan.plan_code,
          levelNumber: lvlNum,
          slotsEarned: lvlSlots.length,
          requiredSlots: elig?.requiredSlots || 5,
          completedReferrals: elig?.completedReferrals || 0,
          requiredReferrals: elig?.requiredReferrals || lvlNum * 3,
          isEligibleForWithdrawal: isEligibleForPayout,
          pendingAmount: lvlPendingEffective,
          approvedLockedAmount: lvlLockedEffective,
          availableForWithdrawal: lvlAvailableEffective,
          paidAmount: Math.round(paidAmt * 100) / 100,
          totalLevelEarned: Math.round((pendingAmt + approvedUnpaidAmt + paidAmt) * 100) / 100
        });
      }

      lvlPendingTotal += planLvlPending;
      lvlApprovedLockedTotal += planLvlApprovedLocked;
      lvlAvailableForWithdrawalTotal += planLvlAvailable;
      lvlPaidTotal += planLvlPaid;

      const planTotalLevelIncome = Math.round((planLvlPending + planLvlApprovedLocked + planLvlAvailable + planLvlPaid) * 100) / 100;
      planWiseIncomeHistory.push({
        planId: plan.plan_id,
        planCode: plan.plan_code,
        planName: plan.plan_name,
        enrollmentStatus: enr?.enrollment_status || 'NOT_ACTIVATED',
        currentLevel: enr?.current_level || 0,
        referralIncomeCredited: Math.round(planRefCredited * 100) / 100,
        referralIncomeTrackedPending: Math.round(planRefTrackedPending * 100) / 100,
        levelProcessingPending: Math.round(planLvlPending * 100) / 100,
        levelProcessingApprovedLocked: Math.round(planLvlApprovedLocked * 100) / 100,
        levelProcessingAvailable: Math.round(planLvlAvailable * 100) / 100,
        levelProcessingPaid: Math.round(planLvlPaid * 100) / 100,
        levelProcessingTotal: planTotalLevelIncome,
        totalPlanIncome: Math.round((planRefCredited + planTotalLevelIncome) * 100) / 100
      });
    }

    // Combined status totals (NO double counting! Referral + Level Processing are strictly disjoint ledgers!)
    const totalPending = Math.round((refPendingTrackedGlobal + refWdPending + lvlPendingTotal) * 100) / 100;
    const totalApproved = Math.round((totalRefCreditedGlobal + lvlApprovedLockedTotal + lvlAvailableForWithdrawalTotal) * 100) / 100;
    const totalAvailableForWithdrawal = Math.round((availableReferralForWithdrawal + lvlAvailableForWithdrawalTotal) * 100) / 100;
    const totalPaid = Math.round((refWdPaid + lvlPaidTotal) * 100) / 100;
    const totalEarnedCombined = Math.round((totalRefCreditedGlobal + lvlApprovedLockedTotal + lvlAvailableForWithdrawalTotal + lvlPaidTotal) * 100) / 100;

    return {
      memberId: cleanMemberId,
      planFilter: filterPlan || 'ALL',
      walletBalances: {
        shoppingCash: Number(wallets.shoppingCashBalance || 0),
        mgCoins: Number(wallets.mgCoinBalance || 0),
        withdrawalCashWallet: Number(wallets.withdrawalCashBalance || 0)
      },
      statusBreakdown: {
        pending: totalPending,
        approved: totalApproved,
        availableForWithdrawal: totalAvailableForWithdrawal,
        paid: totalPaid,
        totalEarned: totalEarnedCombined
      },
      referralSummary: {
        pendingTracked: Math.round(refPendingTrackedGlobal * 100) / 100,
        pendingCashout: Math.round(refWdPending * 100) / 100,
        totalCredited: totalRefCreditedGlobal,
        availableForWithdrawal: availableReferralForWithdrawal,
        paid: Math.round(refWdPaid * 100) / 100,
        minWithdrawal: 1000,
        isEligible: availableReferralForWithdrawal >= 1000
      },
      levelProcessingSummary: {
        pending: Math.round(lvlPendingTotal * 100) / 100,
        approvedLocked: Math.round(lvlApprovedLockedTotal * 100) / 100,
        availableForWithdrawal: Math.round(lvlAvailableForWithdrawalTotal * 100) / 100,
        paid: Math.round(lvlPaidTotal * 100) / 100,
        totalEarned: Math.round((lvlPendingTotal + lvlApprovedLockedTotal + lvlAvailableForWithdrawalTotal + lvlPaidTotal) * 100) / 100,
        planLevelBreakdown
      },
      planWiseIncomeHistory,
      fiveLevelReferralHistory,
      seniorityProcessingHistory
    };
  },

  // =========================================================================
  // 11. PHASE 4: DIRECT UPGRADE WITH PHONEPE PAYMENT ("Upgrade Now – Pay Directly")
  //     Strictly separate from Seniority/Slot-based mg_plan_upgrade_requests!
  //     NEVER activates target level before explicit Admin verification & approval.
  // =========================================================================
  getDirectUpgradeOptions(memberId, planId) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const cleanMemberId = String(memberId || '').trim().toUpperCase();
    if (!cleanMemberId || cleanMemberId === COMPANY_MEMBER_ID || cleanMemberId === 'MG00000') {
      throw new Error('Reserved system/company account cannot submit direct upgrades.');
    }

    const plan = this.getPlan(planId);
    if (!plan) throw new Error('Membership Plan not found.');

    const enr = rowToObj(
      db.exec(
        "SELECT * FROM mg_member_plan_enrollments WHERE UPPER(member_id) = ? AND plan_id = ? AND enrollment_status IN ('ACTIVE', 'GRACE_PERIOD') ORDER BY created_at DESC LIMIT 1",
        [cleanMemberId, plan.plan_id]
      ),
      0
    );

    const existingApplications = rowsToArray(
      db.exec(
        `SELECT a.*, p.plan_name, p.plan_code
         FROM mg_direct_upgrade_applications a
         LEFT JOIN mg_membership_plans p ON p.plan_id = a.plan_id
         WHERE UPPER(a.member_id) = ? AND a.plan_id = ?
         ORDER BY a.direct_upgrade_id DESC
         LIMIT 25`,
        [cleanMemberId, plan.plan_id]
      )
    );

    const paymentConfig = membershipService.getPaymentConfig(true) || {};
    const phonePeConfig = {
      merchantName: paymentConfig.phonepe_merchant_name || paymentConfig.account_holder_name || 'MAGIZH SHOPPING',
      upiId: paymentConfig.phonepe_upi_id || paymentConfig.upi_id || '',
      qrCodeUrl: paymentConfig.phonepe_qr_url || paymentConfig.qr_code_url || '',
      bankName: paymentConfig.bank_name || '',
      accountHolderName: paymentConfig.account_holder_name || '',
      accountNumber: paymentConfig.account_number || '',
      ifscCode: paymentConfig.ifsc_code || '',
    };

    if (!enr) {
      return {
        eligible: false,
        reason: `Activate ${plan.plan_name} first before using Direct Upgrade.`,
        planId: plan.plan_id,
        planName: plan.plan_name,
        currentLevel: 0,
        nextLevel: null,
        pendingApplication: null,
        applications: existingApplications,
        phonePeConfig,
      };
    }

    const currentLevel = Math.max(1, Number(enr.current_level || 1));
    const pendingApp = existingApplications.find((a) => a.status === 'PENDING_ADMIN_APPROVAL') || null;
    if (currentLevel >= 7) {
      return {
        eligible: false,
        reason: `You have already reached the maximum Level 7 in ${plan.plan_name}.`,
        planId: plan.plan_id,
        planName: plan.plan_name,
        enrollmentId: enr.enrollment_id,
        currentLevel,
        nextLevel: null,
        pendingApplication: pendingApp,
        applications: existingApplications,
        phonePeConfig,
      };
    }

    const nextLevelNum = currentLevel + 1;
    const planLevels = this.getPlanLevels(plan.plan_id) || [];
    const nextLvlCfg = planLevels.find((l) => Number(l.level_number) === nextLevelNum);
    if (!nextLvlCfg) {
      return {
        eligible: false,
        reason: `Level ${nextLevelNum} configuration is not available for ${plan.plan_name}.`,
        planId: plan.plan_id,
        planName: plan.plan_name,
        enrollmentId: enr.enrollment_id,
        currentLevel,
        nextLevel: null,
        pendingApplication: pendingApp,
        applications: existingApplications,
        phonePeConfig,
      };
    }

    const upgradeAmount = Math.round(Number(nextLvlCfg.upgrade_amount || 0) * 100) / 100;
    const shoppingCashBenefit = Math.round(Number(nextLvlCfg.effective_shopping_cash || nextLvlCfg.shopping_cash_amount || 0) * 100) / 100;
    const mgCoinBenefit = Math.round(Number(nextLvlCfg.effective_mg_coins || nextLvlCfg.mg_coin_amount || 0) * 100) / 100;
    const roundIncentive = Math.round(Number(nextLvlCfg.effective_round_incentive || nextLvlCfg.round_total_incentive || nextLvlCfg.total_level_incentive || 0) * 100) / 100;

    return {
      eligible: !pendingApp && upgradeAmount > 0,
      reason: pendingApp
        ? `A direct upgrade application (${pendingApp.application_code}) to Level ${pendingApp.target_level} is already Pending Admin Approval.`
        : (upgradeAmount <= 0 ? 'Admin has not configured an upgrade fee for this level yet.' : null),
      planId: plan.plan_id,
      planCode: plan.plan_code,
      planName: plan.plan_name,
      enrollmentId: enr.enrollment_id,
      currentLevel,
      nextLevel: {
        levelNumber: nextLevelNum,
        levelName: nextLvlCfg.name || `Level ${nextLevelNum}`,
        upgradeAmount,
        shoppingCashBenefit,
        mgCoinBenefit,
        roundIncentive,
        referralRequirement: Number(nextLvlCfg.referral_qualification_required ?? nextLevelNum * 3),
      },
      pendingApplication: pendingApp,
      applications: existingApplications,
      phonePeConfig,
    };
  },

  submitDirectUpgradeApplication({
    memberId,
    planId,
    targetLevel = null,
    paymentUtr,
    paymentScreenshotUrl,
    paymentMethod = 'PHONEPE_UPI',
    memberRemarks = '',
  }) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');

    const cleanMemberId = String(memberId || '').trim().toUpperCase();
    if (!cleanMemberId) throw new Error('Member ID is required.');
    if (cleanMemberId === COMPANY_MEMBER_ID || cleanMemberId === 'MG00000') {
      throw new Error('Reserved system/company account cannot submit direct upgrades.');
    }

    const member = membershipService.getUserProfile(cleanMemberId);
    if (!member) throw new Error('Member account not found.');

    const cleanUtr = String(paymentUtr || '').trim();
    if (cleanUtr.length < 6) {
      throw new Error('Please enter a valid PhonePe UTR / Transaction Reference Number (minimum 6 characters).');
    }

    const rawScreenshot = String(paymentScreenshotUrl || '').trim();
    if (!rawScreenshot) {
      throw new Error('Please upload your PhonePe payment screenshot before submitting.');
    }

    const opts = this.getDirectUpgradeOptions(cleanMemberId, planId);
    if (!opts.enrollmentId || !opts.nextLevel) {
      throw new Error(opts.reason || 'Direct upgrade is not currently available for this plan.');
    }
    if (opts.pendingApplication) {
      throw new Error(
        `Duplicate blocked: Direct upgrade application ${opts.pendingApplication.application_code} for Level ${opts.pendingApplication.target_level} is already Pending Admin Approval.`
      );
    }

    const reqTarget = targetLevel !== null && targetLevel !== undefined ? Number(targetLevel) : opts.nextLevel.levelNumber;
    if (reqTarget !== opts.nextLevel.levelNumber) {
      throw new Error(
        `Sequential level rule: Your current level in ${opts.planName} is Level ${opts.currentLevel}. You can only apply to upgrade directly to Level ${opts.nextLevel.levelNumber}.`
      );
    }

    const dupUtr = db.exec(
      "SELECT application_code FROM mg_direct_upgrade_applications WHERE UPPER(payment_utr) = ? AND status IN ('PENDING_ADMIN_APPROVAL', 'APPROVED')",
      [cleanUtr.toUpperCase()]
    );
    if (dupUtr[0] && dupUtr[0].values[0]) {
      throw new Error(`Payment UTR "${cleanUtr}" has already been submitted (${dupUtr[0].values[0][0]}). Duplicate UTR submissions are blocked.`);
    }

    const savedScreenshotUrl = saveBase64Screenshot(rawScreenshot, `DIRUPG_${cleanMemberId}_L${reqTarget}`);
    if (!savedScreenshotUrl) {
      throw new Error('Failed to store uploaded payment screenshot. Please upload a valid image file.');
    }

    const nowIso = new Date().toISOString();
    const appCode = `DIR-UPG-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    db.run(`
      INSERT INTO mg_direct_upgrade_applications (
        application_code, member_id, plan_id, enrollment_id,
        from_level, target_level, upgrade_amount,
        shopping_cash_benefit, mg_coin_benefit,
        payment_method, payment_utr, payment_screenshot_url,
        member_remarks, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_ADMIN_APPROVAL', ?, ?)
    `, [
      appCode,
      cleanMemberId,
      opts.planId,
      opts.enrollmentId,
      opts.currentLevel,
      reqTarget,
      opts.nextLevel.upgradeAmount,
      opts.nextLevel.shoppingCashBenefit,
      opts.nextLevel.mgCoinBenefit,
      String(paymentMethod || 'PHONEPE_UPI').trim().toUpperCase(),
      cleanUtr,
      savedScreenshotUrl,
      String(memberRemarks || '').trim() || null,
      nowIso,
      nowIso,
    ]);

    persistDatabase();

    const created = rowToObj(
      db.exec('SELECT * FROM mg_direct_upgrade_applications WHERE application_code = ?', [appCode]),
      0
    );

    return {
      success: true,
      application: created,
      message: `Direct Upgrade application ${appCode} to Level ${reqTarget} submitted via PhonePe. Status: Pending Admin Approval.`,
    };
  },

  listMemberDirectUpgradeApplications(memberId, planId = null) {
    const db = getDb();
    if (!db || !memberId) return [];
    const cleanMid = String(memberId).trim().toUpperCase();
    let sql = `
      SELECT a.*, p.plan_name, p.plan_code
      FROM mg_direct_upgrade_applications a
      LEFT JOIN mg_membership_plans p ON p.plan_id = a.plan_id
      WHERE UPPER(a.member_id) = ?
    `;
    const params = [cleanMid];
    if (planId && planId !== 'ALL') {
      sql += ' AND a.plan_id = ?';
      params.push(planId);
    }
    sql += ' ORDER BY a.direct_upgrade_id DESC LIMIT 50';
    return rowsToArray(db.exec(sql, params));
  },

  listAdminDirectUpgradeApplications({ status = 'ALL', planId = 'ALL', limit = 200 } = {}) {
    const db = getDb();
    if (!db) return [];
    let sql = `
      SELECT a.*, p.plan_name, p.plan_code,
             m.name AS member_name, m.phone AS member_phone, m.email AS member_email, m.sponsor_id
      FROM mg_direct_upgrade_applications a
      LEFT JOIN mg_membership_plans p ON p.plan_id = a.plan_id
      LEFT JOIN mg_members m ON UPPER(m.member_id) = UPPER(a.member_id)
      WHERE 1=1
    `;
    const params = [];
    if (status && status !== 'ALL') {
      sql += ' AND a.status = ?';
      params.push(String(status).trim().toUpperCase());
    }
    if (planId && planId !== 'ALL') {
      sql += ' AND a.plan_id = ?';
      params.push(String(planId).trim());
    }
    sql += ' ORDER BY a.direct_upgrade_id DESC LIMIT ?';
    params.push(Math.max(1, Math.min(500, Number(limit) || 200)));
    return rowsToArray(db.exec(sql, params));
  },

  approveDirectUpgradeApplication(applicationIdOrCode, adminId = 'Admin', adminRemarks = '') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const cleanKey = String(applicationIdOrCode || '').trim();
    if (!cleanKey) throw new Error('Direct Upgrade application ID or code is required.');

    const nowIso = new Date().toISOString();
    db.run('BEGIN TRANSACTION');
    try {
      // 1. Load & validate inside ONE atomic database transaction
      const app = rowToObj(
        db.exec(
          'SELECT * FROM mg_direct_upgrade_applications WHERE application_code = ? OR CAST(direct_upgrade_id AS TEXT) = ? LIMIT 1',
          [cleanKey, cleanKey]
        ),
        0
      );
      if (!app) {
        db.run('ROLLBACK');
        throw new Error('Direct Upgrade application not found.');
      }
      if (app.status === 'APPROVED') {
        db.run('ROLLBACK');
        return {
          success: true,
          alreadyApproved: true,
          duplicatePrevented: true,
          application: app,
          message: `Direct Upgrade ${app.application_code} was already approved.`,
        };
      }
      if (app.status !== 'PENDING_ADMIN_APPROVAL') {
        db.run('ROLLBACK');
        throw new Error(`Application ${app.application_code} cannot be approved because its status is ${app.status}.`);
      }

      const cleanMemberId = String(app.member_id).trim().toUpperCase();
      const targetLevel = Number(app.target_level);
      const upgradeAmount = Math.round(Number(app.upgrade_amount || 0) * 100) / 100;
      const scBenefit = Math.round(Number(app.shopping_cash_benefit || 0) * 100) / 100;
      const mcBenefit = Math.round(Number(app.mg_coin_benefit || 0) * 100) / 100;

      const appIdemKey = `DIRECT-UPG-APP:${app.application_code}`;
      const canonicalLockKey = `LEVEL-UPGRADE-CANONICAL:${app.plan_id}:${cleanMemberId}:L${targetLevel}`;

      const existingAppLock = db.exec(
        'SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?',
        [appIdemKey]
      );
      if (existingAppLock[0] && existingAppLock[0].values[0]) {
        db.run('ROLLBACK');
        return {
          success: true,
          alreadyApproved: true,
          duplicatePrevented: true,
          application: app,
          message: `Direct Upgrade ${app.application_code} already processed.`,
        };
      }

      const existingCanonicalLock = db.exec(
        'SELECT idempotency_key FROM mg_plan_financial_idempotency WHERE idempotency_key = ?',
        [canonicalLockKey]
      );
      if (existingCanonicalLock[0] && existingCanonicalLock[0].values[0]) {
        db.run('ROLLBACK');
        throw new Error(`Duplicate level upgrade blocked: ${cleanMemberId} has already been upgraded to Level ${targetLevel} in this plan.`);
      }

      const member = membershipService.getUserProfile(cleanMemberId);
      if (!member) {
        db.run('ROLLBACK');
        throw new Error(`Member ${cleanMemberId} not found.`);
      }
      const plan = this.getPlan(app.plan_id);
      if (!plan) {
        db.run('ROLLBACK');
        throw new Error(`Plan ${app.plan_id} not found.`);
      }
      const enr = this.getEnrollment(app.enrollment_id);
      if (!enr) {
        db.run('ROLLBACK');
        throw new Error(`Enrollment ${app.enrollment_id} not found.`);
      }
      if (Number(enr.current_level || 1) >= targetLevel) {
        db.run('ROLLBACK');
        throw new Error(`Member ${cleanMemberId} is already at Level ${enr.current_level} in ${plan.plan_name}.`);
      }

      // 2. Atomic guarded status transition (WHERE status = 'PENDING_ADMIN_APPROVAL')
      db.run(`
        UPDATE mg_direct_upgrade_applications SET
          status = 'APPROVED',
          admin_remarks = ?,
          reviewed_by = ?,
          reviewed_at = ?,
          approved_commission_ref = ?,
          approved_benefits_ref = ?,
          updated_at = ?
        WHERE direct_upgrade_id = ? AND status = 'PENDING_ADMIN_APPROVAL'
      `, [
        String(adminRemarks || 'Verified UPI/PhonePe UTR & screenshot and approved Direct Upgrade.').trim(),
        String(adminId || 'Admin'),
        nowIso,
        app.application_code,
        scBenefit > 0 || mcBenefit > 0 ? `DIR-BEN:${app.application_code}` : null,
        nowIso,
        app.direct_upgrade_id,
      ]);

      const rowsTransitioned = typeof db.getRowsModified === 'function' ? db.getRowsModified() : 1;
      if (rowsTransitioned !== 1) {
        db.run('ROLLBACK');
        const freshApp = rowToObj(
          db.exec('SELECT * FROM mg_direct_upgrade_applications WHERE direct_upgrade_id = ?', [app.direct_upgrade_id]),
          0
        );
        return {
          success: true,
          alreadyApproved: freshApp?.status === 'APPROVED',
          duplicatePrevented: true,
          application: freshApp || app,
          message: `Direct Upgrade ${app.application_code} was already processed by another request.`,
        };
      }

      // 3. Insert BOTH application idempotency lock AND canonical per-(plan, member, level) lock atomically
      db.run(`
        INSERT INTO mg_plan_financial_idempotency (
          idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
        ) VALUES (?, 'DIRECT_UPGRADE_APPROVAL', ?, ?, ?, ?, ?)
      `, [appIdemKey, cleanMemberId, app.plan_id, app.enrollment_id, upgradeAmount, nowIso]);

      db.run(`
        INSERT INTO mg_plan_financial_idempotency (
          idempotency_key, operation_type, member_id, plan_id, enrollment_id, amount, created_at
        ) VALUES (?, 'CANONICAL_INTERNAL_LEVEL_UPGRADE', ?, ?, ?, ?, ?)
      `, [canonicalLockKey, cleanMemberId, app.plan_id, app.enrollment_id, upgradeAmount, nowIso]);

      // 4. Activate requested Membership Level on THIS Plan ONLY & enroll into target level queue
      const seniorityAssigned = this.assignPlanSequentialSeniority(
        app.plan_id,
        targetLevel,
        app.enrollment_id,
        cleanMemberId,
        member.id || cleanMemberId,
        nowIso,
        { skipPersist: true, triggerEventType: 'DIRECT_UPGRADE_APPROVED' }
      );

      db.run(
        'UPDATE mg_member_plan_enrollments SET current_level = ?, updated_at = ? WHERE enrollment_id = ?',
        [targetLevel, nowIso, app.enrollment_id]
      );

      if (plan.is_original_plan) {
        db.run('UPDATE mg_members SET mg_level = ?, updated_at = ? WHERE UPPER(member_id) = ?', [targetLevel, nowIso, cleanMemberId]);
        try {
          mgSeniorityQueueService.assignSequentialSeniority(targetLevel, cleanMemberId, member.id || cleanMemberId, nowIso, { skipPersist: true });
        } catch (_) {}
      }

      // 5. Credit Admin-configured Level Benefits (Shopping Cash / MG Coins) if configured > 0
      const benefitsCredited = { shoppingCash: 0, mgCoins: 0 };
      if (scBenefit > 0 || mcBenefit > 0) {
        db.run(`
          INSERT INTO mg_unified_wallets (user_id, member_id, shopping_cash_balance, mg_coin_balance, withdrawal_cash_balance, lifetime_earnings, updated_at)
          VALUES (?, ?, ?, ?, 0.0, 0.0, ?)
          ON CONFLICT(member_id) DO UPDATE SET
            shopping_cash_balance = shopping_cash_balance + ?,
            mg_coin_balance = mg_coin_balance + ?,
            updated_at = ?
        `, [member.id || cleanMemberId, cleanMemberId, scBenefit, mcBenefit, nowIso, scBenefit, mcBenefit, nowIso]);

        const wBal = rowToObj(
          db.exec('SELECT shopping_cash_balance, mg_coin_balance FROM mg_unified_wallets WHERE UPPER(member_id) = ?', [cleanMemberId]),
          0
        ) || { shopping_cash_balance: scBenefit, mg_coin_balance: mcBenefit };

        if (scBenefit > 0) {
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'SHOPPING_CASH', 'CREDIT', 'DIRECT_UPGRADE_BENEFIT', ?, ?, ?, ?, ?, ?)
          `, [
            cleanMemberId, scBenefit, Number(wBal.shopping_cash_balance || scBenefit),
            app.application_code,
            `[${plan.plan_name}] Level ${targetLevel} Direct Upgrade Shopping Cash Benefit (${app.application_code})`,
            app.plan_id, nowIso
          ]);
          try {
            mgCompanyAndExpiryService.recordMembershipCreditBatch({
              memberId: cleanMemberId,
              planId: app.plan_id,
              enrollmentId: app.enrollment_id,
              walletType: 'SHOPPING_CASH',
              creditOrigin: 'DIRECT_UPGRADE_BENEFIT',
              amount: scBenefit,
              creditedAt: nowIso,
              durationType: plan.duration_type,
              durationDays: plan.duration_days,
              durationMonths: plan.duration_months ?? null,
              idempotencyKey: `DIR-MCB:${app.application_code}:SC`,
              inTransaction: true,
            });
          } catch (_) {}
          benefitsCredited.shoppingCash = scBenefit;
        }

        if (mcBenefit > 0) {
          db.run(`
            INSERT INTO mg_unified_wallet_transactions (
              member_id, wallet_type, type, category, amount, balance_after,
              reference_id, description, plan_id, created_at
            ) VALUES (?, 'MG_COIN', 'CREDIT', 'DIRECT_UPGRADE_BENEFIT', ?, ?, ?, ?, ?, ?)
          `, [
            cleanMemberId, mcBenefit, Number(wBal.mg_coin_balance || mcBenefit),
            app.application_code,
            `[${plan.plan_name}] Level ${targetLevel} Direct Upgrade MG Coin Benefit (${app.application_code})`,
            app.plan_id, nowIso
          ]);
          try {
            mgCompanyAndExpiryService.recordMembershipCreditBatch({
              memberId: cleanMemberId,
              planId: app.plan_id,
              enrollmentId: app.enrollment_id,
              walletType: 'MG_COIN',
              creditOrigin: 'DIRECT_UPGRADE_BENEFIT',
              amount: mcBenefit,
              creditedAt: nowIso,
              durationType: plan.duration_type,
              durationDays: plan.duration_days,
              durationMonths: plan.duration_months ?? null,
              idempotencyKey: `DIR-MCB:${app.application_code}:MC`,
              inTransaction: true,
            });
          } catch (_) {}
          benefitsCredited.mgCoins = mcBenefit;
        }
      }

      // 6. Requirement 2B: Internal Level Direct Upgrade triggers Internal Level Upgrade Shopping Cash ONLY!
      //    NEVER calls Plan Referral Income (distributeLevelMatchedReferralIncome)!
      let shoppingCashUpgradeCommissions = null;
      if (upgradeAmount > 0) {
        shoppingCashUpgradeCommissions = mgCommissionService.distributeLevelUpgradeCommission(
          app.application_code,
          cleanMemberId,
          upgradeAmount,
          { inTransaction: true, planId: app.plan_id, planCode: plan.plan_code, planName: plan.plan_name, targetLevel }
        );
      }

      // 7. Member notification of approval
      try {
        if (member.shopping_user_id) {
          db.run(`
            INSERT OR IGNORE INTO coin_notifications (id, user_id, title, message, is_read, created_at)
            VALUES (?, ?, ?, ?, 0, ?)
          `, [
            `NOTIF-DIRUPG-APP-${app.direct_upgrade_id}`,
            member.shopping_user_id,
            `Direct Upgrade Approved — Level ${targetLevel} (${plan.plan_name})`,
            `Your Direct Upgrade (${app.application_code}, ₹${upgradeAmount.toLocaleString('en-IN')}) has been approved! Level ${targetLevel} is now active in ${plan.plan_name}.`,
            nowIso,
          ]);
        }
      } catch (_) {}

      db.run('COMMIT');
      persistDatabase();

      const updatedApp = rowToObj(
        db.exec('SELECT * FROM mg_direct_upgrade_applications WHERE direct_upgrade_id = ?', [app.direct_upgrade_id]),
        0
      );

      return {
        success: true,
        alreadyApproved: false,
        duplicatePrevented: false,
        application: updatedApp,
        seniorityAssigned,
        benefitsCredited,
        planReferralCommissions: null,
        shoppingCashUpgradeCommissions,
        message: `Direct Upgrade ${app.application_code} approved! ${cleanMemberId} is now Level ${targetLevel} in ${plan.plan_name}.`,
      };
    } catch (err) {
      try { db.run('ROLLBACK'); } catch (_) {}
      throw err;
    }
  },

  rejectDirectUpgradeApplication(applicationIdOrCode, adminId = 'Admin', adminRemarks = '') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const cleanKey = String(applicationIdOrCode || '').trim();
    const cleanRemarks = String(adminRemarks || '').trim();
    if (!cleanKey) throw new Error('Direct Upgrade application ID or code is required.');
    if (cleanRemarks.length < 3) {
      throw new Error('Please provide a brief rejection reason for the member.');
    }

    const app = rowToObj(
      db.exec(
        'SELECT * FROM mg_direct_upgrade_applications WHERE application_code = ? OR CAST(direct_upgrade_id AS TEXT) = ? LIMIT 1',
        [cleanKey, cleanKey]
      ),
      0
    );
    if (!app) throw new Error('Direct Upgrade application not found.');
    if (app.status !== 'PENDING_ADMIN_APPROVAL') {
      throw new Error(`Application ${app.application_code} cannot be rejected because its status is ${app.status}.`);
    }

    const nowIso = new Date().toISOString();
    db.run(`
      UPDATE mg_direct_upgrade_applications SET
        status = 'REJECTED',
        admin_remarks = ?,
        reviewed_by = ?,
        reviewed_at = ?,
        updated_at = ?
      WHERE direct_upgrade_id = ?
    `, [cleanRemarks, String(adminId || 'Admin'), nowIso, nowIso, app.direct_upgrade_id]);

    // Notify member of rejection (ZERO level, wallet, or commission changes!)
    try {
      const member = membershipService.getUserProfile(app.member_id);
      const plan = this.getPlan(app.plan_id);
      if (member?.shopping_user_id) {
        db.run(`
          INSERT INTO coin_notifications (id, user_id, title, message, is_read, created_at)
          VALUES (?, ?, ?, ?, 0, ?)
        `, [
          `NOTIF-DIRUPG-REJ-${app.direct_upgrade_id}`,
          member.shopping_user_id,
          `Direct Upgrade Rejected — Level ${app.target_level} (${plan?.plan_name || app.plan_id})`,
          `Your Direct Upgrade application (${app.application_code}) was not approved. Reason: ${cleanRemarks}`,
          nowIso,
        ]);
      }
    } catch (_) {}

    persistDatabase();

    const updatedApp = rowToObj(
      db.exec('SELECT * FROM mg_direct_upgrade_applications WHERE direct_upgrade_id = ?', [app.direct_upgrade_id]),
      0
    );

    return {
      success: true,
      application: updatedApp,
      message: `Direct Upgrade ${app.application_code} rejected. No level or commission changes were made.`,
    };
  }
};
