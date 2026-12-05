import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { getDb, persistDatabase } from '../../db.js';

export const CUSTOMER_EMAIL_EVENTS = [
  'REGISTRATION_SUCCESS',
  'EMAIL_VERIFICATION',
  'ACCOUNT_ACTIVATION',
  'NEW_LOGIN',
  'PASSWORD_CHANGE',
  'MEMBERSHIP_APPLICATION_SUBMITTED',
  'PAYMENT_SUBMITTED',
  'PAYMENT_APPROVED',
  'PAYMENT_REJECTED',
  'PLAN_ACTIVATION',
  'PLAN_EXPIRY_REMINDER',
  'REFERRAL_REGISTRATION',
  'WALLET_CREDIT',
  'WITHDRAWAL_REQUEST',
  'WITHDRAWAL_STATUS',
  'LEVEL_UPGRADE',
  'LEVEL_COMPLETION',
];

export const ADMIN_EMAIL_EVENTS = [
  'ADMIN_NEW_MEMBER_REGISTRATION',
  'ADMIN_NEW_PAYMENT_SUBMISSION',
  'ADMIN_PENDING_PAYMENT_APPROVAL',
  'ADMIN_REFERRAL_ATTENTION',
  'ADMIN_WITHDRAWAL_REQUEST',
  'ADMIN_MEMBERSHIP_EVENT',
];

const SENSITIVE_KEYS = new Set([
  'password', 'passwordHash', 'password_hash', 'newPassword', 'oldPassword', 'confirmPassword',
  'otp', 'otpCode', 'otp_hash', 'rawOtp', 'fullAccountNumber', 'accountNumber', 'account_number',
  'smtpPass', 'smtp_pass', 'smtp_pass_stored'
]);

function maskBankNumber(val) {
  const s = String(val || '').replace(/\s+/g, '');
  if (s.length <= 4) return 'XXXX';
  return `${'X'.repeat(Math.max(4, s.length - 4))}${s.slice(-4)}`;
}

function sanitizeTemplateData(data = {}) {
  const safe = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (SENSITIVE_KEYS.has(k) || /password|otp|secret/i.test(k)) {
      continue; // Strictly strip passwords, OTPs, secrets
    }
    if (/account.?num/i.test(k) && v) {
      safe.maskedAccountNumber = maskBankNumber(v);
      continue;
    }
    if (typeof v === 'string') {
      // Redact any accidental inline "Password: ..." or long bank account digit sequences (11-18 digits)
      safe[k] = v
        .replace(/(password|otp)\s*[:=]\s*\S+/gi, '$1: [REDACTED]')
        .replace(/\b\d{11,18}\b/g, (m) => maskBankNumber(m));
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      safe[k] = v;
    }
  }
  return safe;
}

function buildEmailContent(eventType, safeData) {
  const name = safeData.name || safeData.memberName || 'Member';
  const memberId = safeData.memberId || '';
  const planName = safeData.planName || 'MG Membership';
  const amount = safeData.amount != null ? `₹${Number(safeData.amount).toLocaleString('en-IN')}` : '';
  const utr = safeData.utrNumber || safeData.referenceId || '';
  const verifyLink = safeData.verificationUrl || '';

  const templates = {
    REGISTRATION_SUCCESS: {
      subject: `Welcome to Magizh Shopping! Your Member ID is ${memberId}`,
      headline: 'Registration Successful',
      body: `Hello ${name}, welcome to Magizh Shopping & MG Membership! Your unique permanent Member ID is ${memberId}. Please use your Member ID (${memberId}) and password to log in anytime. For security, your password is never sent by email.`
    },
    EMAIL_VERIFICATION: {
      subject: `Verify your email address — Magizh Member ${memberId}`,
      headline: 'Verify Your Email Address',
      body: `Hello ${name}, please verify your email address for Member ID ${memberId} to activate full account notifications and security protection.${verifyLink ? ` Verification Link: ${verifyLink}` : ''} This link expires in 24 hours.`
    },
    ACCOUNT_ACTIVATION: {
      subject: `Account Verified & Activated — Member ID ${memberId}`,
      headline: 'Account Email Verified',
      body: `Hello ${name}, your email address for Member ID ${memberId} has been successfully verified and your account is active.`
    },
    NEW_LOGIN: {
      subject: `New Sign-In Detected — Member ID ${memberId}`,
      headline: 'New Account Login Alert',
      body: `Hello ${name}, a new login was recorded on your Magizh Shopping account (${memberId}) at ${safeData.timestamp || new Date().toISOString()}. If this was not you, please change your password immediately.`
    },
    PASSWORD_CHANGE: {
      subject: `Password Updated Successfully — Member ID ${memberId}`,
      headline: 'Password Changed',
      body: `Hello ${name}, the password for your Magizh account (${memberId}) was updated successfully. If you did not authorize this change, please contact support immediately.`
    },
    MEMBERSHIP_APPLICATION_SUBMITTED: {
      subject: `Membership Application Received — ${planName} (${memberId})`,
      headline: 'Membership Application Submitted',
      body: `Hello ${name}, your membership application for ${planName} under Member ID ${memberId} has been received.`
    },
    PAYMENT_SUBMITTED: {
      subject: `Payment Proof Submitted — ${planName} (${amount})`,
      headline: 'Payment Proof Received',
      body: `Hello ${name}, we have received your payment submission of ${amount} for ${planName}${utr ? ` (Ref/UTR: ${utr})` : ''}. Our Admin team will review and verify it shortly.`
    },
    PAYMENT_APPROVED: {
      subject: `Payment Approved — ${planName} (${amount})`,
      headline: 'Payment Approved',
      body: `Hello ${name}, your payment of ${amount} for ${planName}${utr ? ` (Ref/UTR: ${utr})` : ''} has been verified and approved by Admin.`
    },
    PAYMENT_REJECTED: {
      subject: `Payment Verification Update — ${planName}`,
      headline: 'Payment Could Not Be Approved',
      body: `Hello ${name}, your payment submission for ${planName}${utr ? ` (Ref/UTR: ${utr})` : ''} was not approved. Reason: ${safeData.reason || 'Payment proof verification failed'}. You may resubmit valid payment details from your Membership Dashboard.`
    },
    PLAN_ACTIVATION: {
      subject: `${planName} Activated! — Member ID ${memberId}`,
      headline: 'Membership Plan Activated',
      body: `Congratulations ${name}! Your ${planName} is now ACTIVE under Member ID ${memberId}.${safeData.coinsCredited ? ` ${safeData.coinsCredited} MG Coins have been credited to your MG Coin Wallet.` : ''} Your Level Tracking and Seniority Queue entry are now live.`
    },
    PLAN_EXPIRY_REMINDER: {
      subject: `Plan Renewal Reminder — ${planName} (${memberId})`,
      headline: 'Membership Plan Expiry Reminder',
      body: `Hello ${name}, your ${planName} under Member ID ${memberId} is approaching renewal (${safeData.expiresAt || 'upcoming'}).`
    },
    REFERRAL_REGISTRATION: {
      subject: `New Referral Joined Your Network — ${safeData.referredMemberId || ''}`,
      headline: 'New Member Referred!',
      body: `Hello ${name}, a new member (${safeData.referredName || 'New Member'} — ${safeData.referredMemberId || ''}) registered using your referral link (${memberId}).`
    },
    WALLET_CREDIT: {
      subject: `Wallet Credited (${amount}) — Member ID ${memberId}`,
      headline: 'Wallet Credit Confirmation',
      body: `Hello ${name}, ${amount} has been credited to your ${safeData.walletName || 'MG Wallet'} (${safeData.description || 'Account credit'}).`
    },
    WITHDRAWAL_REQUEST: {
      subject: `Withdrawal Request Received (${amount}) — ${memberId}`,
      headline: 'Withdrawal Request Submitted',
      body: `Hello ${name}, your withdrawal request of ${amount} from Member ID ${memberId}${safeData.maskedAccountNumber ? ` to account ${safeData.maskedAccountNumber}` : ''} has been submitted for Admin review.`
    },
    WITHDRAWAL_STATUS: {
      subject: `Withdrawal ${safeData.status || 'Updated'} (${amount}) — ${memberId}`,
      headline: `Withdrawal Request ${safeData.status || 'Updated'}`,
      body: `Hello ${name}, your withdrawal request of ${amount} (${memberId}) has been updated to status: ${safeData.status || 'UPDATED'}.${safeData.remarks ? ` Remarks: ${safeData.remarks}` : ''}`
    },
    LEVEL_UPGRADE: {
      subject: `Level Upgraded to Level ${safeData.levelNumber || ''} — ${planName}`,
      headline: 'Membership Level Upgraded',
      body: `Congratulations ${name}! Your ${planName} membership (${memberId}) has upgraded to Level ${safeData.levelNumber || ''}.`
    },
    LEVEL_COMPLETION: {
      subject: `Level ${safeData.levelNumber || ''} Completed! — ${planName}`,
      headline: 'Level Milestone Completed',
      body: `Congratulations ${name}! You have completed Level ${safeData.levelNumber || ''} in ${planName} (${memberId}).`
    },
    // Admin Events
    ADMIN_NEW_MEMBER_REGISTRATION: {
      subject: `[Admin] New Member Registered: ${memberId} (${name})`,
      headline: 'New Member Registration',
      body: `New member ${name} registered with Member ID ${memberId}${safeData.sponsorId ? ` (Sponsor: ${safeData.sponsorId})` : ''}.`
    },
    ADMIN_NEW_PAYMENT_SUBMISSION: {
      subject: `[Admin] New Payment Submission: ${memberId} — ${planName} (${amount})`,
      headline: 'New Membership Payment Submitted',
      body: `Member ${name} (${memberId}) submitted payment of ${amount} for ${planName}${utr ? ` (UTR: ${utr})` : ''}. Pending admin verification.`
    },
    ADMIN_PENDING_PAYMENT_APPROVAL: {
      subject: `[Admin] Pending Payment Approval Queue Alert — ${memberId}`,
      headline: 'Payment Awaiting Approval',
      body: `Payment for ${memberId} (${planName}, ${amount}) requires Admin review in the Multi-Plan Enrollment queue.`
    },
    ADMIN_REFERRAL_ATTENTION: {
      subject: `[Admin] Referral Event Requiring Review — ${memberId}`,
      headline: 'Referral Attention Alert',
      body: `Referral activity involving ${memberId}: ${safeData.details || 'Please inspect the 5-Level Referral Management panel.'}`
    },
    ADMIN_WITHDRAWAL_REQUEST: {
      subject: `[Admin] New Withdrawal Request: ${memberId} (${amount})`,
      headline: 'Withdrawal Approval Required',
      body: `Member ${name} (${memberId}) submitted a withdrawal request for ${amount}. Review in Admin Payouts.`
    },
    ADMIN_MEMBERSHIP_EVENT: {
      subject: `[Admin] Membership Event: ${safeData.eventSummary || planName} (${memberId})`,
      headline: 'Important Membership Event',
      body: `Member ${memberId}: ${safeData.details || 'Membership status updated.'}`
    }
  };

  const tpl = templates[eventType] || {
    subject: `Magizh Notification: ${eventType}`,
    headline: 'Account Notification',
    body: `Hello ${name}, an account update (${eventType}) occurred for ${memberId || 'your account'}.`
  };

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #FDFBF7; border: 1px solid #E7DEC8; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #166534, #14532D); color: #FFFFFF; padding: 20px 24px;">
        <h1 style="margin: 0; font-size: 20px;">MAGIZH SHOPPING &amp; MG MEMBERSHIP</h1>
        <p style="margin: 4px 0 0 0; font-size: 12px; color: #DCFCE7;">Official Transactional Notification</p>
      </div>
      <div style="padding: 24px; color: #1F2937;">
        <h2 style="margin-top: 0; font-size: 17px; color: #166534;">${tpl.headline}</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #374151;">${tpl.body}</p>
        ${verifyLink && eventType === 'EMAIL_VERIFICATION' ? `
          <div style="margin: 20px 0; text-align: center;">
            <a href="${verifyLink}" style="display: inline-block; background: #166534; color: #FFFFFF; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">Verify Email Address</a>
          </div>
        ` : ''}
        <p style="font-size: 11px; color: #6B7280; margin-top: 20px; border-top: 1px solid #E5E7EB; padding-top: 12px;">
          Security Notice: Magizh Shopping will never email your password, OTP, or full bank account number.
        </p>
      </div>
    </div>
  `;

  return {
    subject: tpl.subject,
    text: tpl.body,
    html,
    bodyPreview: tpl.body.slice(0, 240)
  };
}

function getRawEmailSettingsRow() {
  const db = getDb();
  if (!db) return null;
  try {
    const res = db.exec('SELECT * FROM mg_email_settings WHERE setting_id = 1');
    if (!res[0] || !res[0].values[0]) return null;
    const cols = res[0].columns;
    const row = res[0].values[0];
    const obj = {};
    cols.forEach((c, i) => { obj[c] = row[i]; });
    return obj;
  } catch (_) {
    return null;
  }
}

function buildTransporterFromSettings(settingsRow) {
  const host = settingsRow?.smtp_host || process.env.SMTP_HOST || '';
  const port = Number(settingsRow?.smtp_port || process.env.SMTP_PORT || 587);
  const secure = Boolean(settingsRow?.smtp_secure) || process.env.SMTP_SECURE === 'true' || port === 465;
  const user = settingsRow?.smtp_user || process.env.SMTP_USER || '';
  const pass = settingsRow?.smtp_pass_stored || process.env.SMTP_PASS || '';

  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 6000,
    auth: { user, pass }
  });
}

export const mgEmailService = {
  getEmailSettings() {
    const row = getRawEmailSettingsRow();
    const defaultCustomer = {};
    CUSTOMER_EMAIL_EVENTS.forEach((e) => { defaultCustomer[e] = true; });
    const defaultAdmin = {};
    ADMIN_EMAIL_EVENTS.forEach((e) => { defaultAdmin[e] = true; });

    if (!row) {
      return {
        providerName: 'SMTP',
        smtpHost: process.env.SMTP_HOST || '',
        smtpPort: Number(process.env.SMTP_PORT || 587),
        smtpSecure: process.env.SMTP_SECURE === 'true',
        smtpUser: process.env.SMTP_USER || '',
        smtpPassConfigured: Boolean(process.env.SMTP_PASS),
        fromName: 'Magizh Shopping & MG Membership',
        fromEmail: 'no-reply@magizhgroup.in',
        adminNotificationEmail: 'admin@magizh.in',
        notificationsEnabled: true,
        customerEvents: defaultCustomer,
        adminEvents: defaultAdmin,
        smtpLiveReady: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
        updatedBy: 'System',
        updatedAt: new Date().toISOString()
      };
    }

    let customerEvents = defaultCustomer;
    let adminEvents = defaultAdmin;
    try { customerEvents = { ...defaultCustomer, ...JSON.parse(row.customer_events_json || '{}') }; } catch (_) {}
    try { adminEvents = { ...defaultAdmin, ...JSON.parse(row.admin_events_json || '{}') }; } catch (_) {}

    const hasPass = Boolean(row.smtp_pass_configured || row.smtp_pass_stored || process.env.SMTP_PASS);
    const hasHost = Boolean(row.smtp_host || process.env.SMTP_HOST);
    const hasUser = Boolean(row.smtp_user || process.env.SMTP_USER);

    return {
      providerName: row.provider_name || 'SMTP',
      smtpHost: row.smtp_host || '',
      smtpPort: Number(row.smtp_port || 587),
      smtpSecure: Boolean(row.smtp_secure),
      smtpUser: row.smtp_user || '',
      smtpPassConfigured: hasPass,
      fromName: row.from_name || 'Magizh Shopping & MG Membership',
      fromEmail: row.from_email || 'no-reply@magizhgroup.in',
      adminNotificationEmail: row.admin_notification_email || 'admin@magizh.in',
      notificationsEnabled: Boolean(row.notifications_enabled),
      customerEvents,
      adminEvents,
      smtpLiveReady: Boolean(hasHost && hasUser && hasPass),
      updatedBy: row.updated_by || 'System',
      updatedAt: row.updated_at || new Date().toISOString()
    };
  },

  updateEmailSettings(payload = {}, adminActor = 'Admin') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const existing = getRawEmailSettingsRow();
    const nowIso = new Date().toISOString();

    const providerName = (payload.providerName || existing?.provider_name || 'SMTP').trim();
    const smtpHost = payload.smtpHost !== undefined ? String(payload.smtpHost).trim() : (existing?.smtp_host || '');
    const smtpPort = payload.smtpPort !== undefined ? Math.max(1, Math.min(65535, Number(payload.smtpPort) || 587)) : Number(existing?.smtp_port || 587);
    const smtpSecure = payload.smtpSecure !== undefined ? (payload.smtpSecure ? 1 : 0) : Number(existing?.smtp_secure || 0);
    const smtpUser = payload.smtpUser !== undefined ? String(payload.smtpUser).trim() : (existing?.smtp_user || '');

    let smtpPassStored = existing?.smtp_pass_stored || '';
    let smtpPassConfigured = Number(existing?.smtp_pass_configured || 0);
    if (typeof payload.smtpPass === 'string' && payload.smtpPass.trim() !== '') {
      smtpPassStored = payload.smtpPass.trim();
      smtpPassConfigured = 1;
    } else if (payload.clearSmtpPass === true) {
      smtpPassStored = '';
      smtpPassConfigured = 0;
    }

    const fromName = (payload.fromName || existing?.from_name || 'Magizh Shopping & MG Membership').trim();
    const fromEmail = (payload.fromEmail || existing?.from_email || 'no-reply@magizhgroup.in').trim();
    const adminNotificationEmail = (payload.adminNotificationEmail || existing?.admin_notification_email || 'admin@magizh.in').trim();
    const notificationsEnabled = payload.notificationsEnabled !== undefined ? (payload.notificationsEnabled ? 1 : 0) : Number(existing?.notifications_enabled ?? 1);

    const customerEventsJson = payload.customerEvents ? JSON.stringify(payload.customerEvents) : (existing?.customer_events_json || '{}');
    const adminEventsJson = payload.adminEvents ? JSON.stringify(payload.adminEvents) : (existing?.admin_events_json || '{}');

    db.run(`
      INSERT INTO mg_email_settings (
        setting_id, provider_name, smtp_host, smtp_port, smtp_secure, smtp_user,
        smtp_pass_configured, smtp_pass_stored, from_name, from_email, admin_notification_email,
        notifications_enabled, customer_events_json, admin_events_json, updated_by, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(setting_id) DO UPDATE SET
        provider_name = excluded.provider_name,
        smtp_host = excluded.smtp_host,
        smtp_port = excluded.smtp_port,
        smtp_secure = excluded.smtp_secure,
        smtp_user = excluded.smtp_user,
        smtp_pass_configured = excluded.smtp_pass_configured,
        smtp_pass_stored = excluded.smtp_pass_stored,
        from_name = excluded.from_name,
        from_email = excluded.from_email,
        admin_notification_email = excluded.admin_notification_email,
        notifications_enabled = excluded.notifications_enabled,
        customer_events_json = excluded.customer_events_json,
        admin_events_json = excluded.admin_events_json,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `, [
      providerName, smtpHost, smtpPort, smtpSecure, smtpUser,
      smtpPassConfigured, smtpPassStored, fromName, fromEmail, adminNotificationEmail,
      notificationsEnabled, customerEventsJson, adminEventsJson, adminActor, nowIso
    ]);

    persistDatabase();
    return this.getEmailSettings();
  },

  /**
   * Non-throwing idempotent transactional email dispatcher.
   * Email failure NEVER throws or reverses financial transactions.
   */
  async sendEventEmail({
    eventType,
    recipientRole = 'CUSTOMER',
    recipientEmail,
    memberId = null,
    idempotencyKey = null,
    templateData = {}
  }) {
    try {
      const db = getDb();
      if (!db) return { logged: false, skipped: true, reason: 'Database unavailable' };

      const settingsRow = getRawEmailSettingsRow();
      const settings = this.getEmailSettings();

      if (!settings.notificationsEnabled) {
        return { logged: false, skipped: true, reason: 'Email notifications disabled by Admin' };
      }

      const role = recipientRole === 'ADMIN' ? 'ADMIN' : 'CUSTOMER';
      const targetEmail = (recipientEmail || (role === 'ADMIN' ? settings.adminNotificationEmail : '') || '').trim().toLowerCase();
      if (!targetEmail || !targetEmail.includes('@')) {
        return { logged: false, skipped: true, reason: 'Missing valid recipient email' };
      }

      // Check per-event toggle
      if (role === 'CUSTOMER' && settings.customerEvents && settings.customerEvents[eventType] === false) {
        return { logged: false, skipped: true, reason: `Customer event ${eventType} disabled` };
      }
      if (role === 'ADMIN' && settings.adminEvents && settings.adminEvents[eventType] === false) {
        return { logged: false, skipped: true, reason: `Admin event ${eventType} disabled` };
      }

      const finalIdempotencyKey = idempotencyKey || `${eventType}:${role}:${targetEmail}:${memberId || 'NA'}:${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

      // Idempotency guard: prevent duplicate notification for same event key
      const dupCheck = db.exec('SELECT log_id, status FROM mg_email_delivery_logs WHERE idempotency_key = ?', [finalIdempotencyKey]);
      if (dupCheck[0] && dupCheck[0].values[0]) {
        return {
          logged: true,
          duplicateSkipped: true,
          logId: dupCheck[0].values[0][0],
          status: dupCheck[0].values[0][1]
        };
      }

      const safeData = sanitizeTemplateData({ ...templateData, memberId: memberId || templateData.memberId || '' });
      const content = buildEmailContent(eventType, safeData);
      const nowIso = new Date().toISOString();

      let status = 'QUEUED_DEMO';
      let providerMessageId = null;
      let errorMessage = null;
      let sentAt = null;

      const transporter = buildTransporterFromSettings(settingsRow);
      if (transporter) {
        try {
          const fromHeader = `"${settings.fromName}" <${settings.fromEmail}>`;
          const info = await transporter.sendMail({
            from: fromHeader,
            to: targetEmail,
            subject: content.subject,
            text: content.text,
            html: content.html
          });
          status = 'SENT';
          providerMessageId = info?.messageId || `smtp-${Date.now()}`;
          sentAt = new Date().toISOString();
        } catch (smtpErr) {
          status = 'FAILED';
          errorMessage = String(smtpErr?.message || 'SMTP delivery error').slice(0, 300);
        }
      } else {
        status = 'QUEUED_DEMO';
        providerMessageId = `demo-${Date.now()}`;
        errorMessage = 'SMTP credentials not configured — recorded safely in staging/demo delivery log.';
      }

      db.run(`
        INSERT INTO mg_email_delivery_logs (
          idempotency_key, event_type, recipient_role, recipient_email, member_id,
          subject, body_preview, status, retry_count, provider_message_id, error_message,
          metadata_json, created_at, sent_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
      `, [
        finalIdempotencyKey,
        eventType,
        role,
        targetEmail,
        memberId || null,
        content.subject,
        content.bodyPreview,
        status,
        providerMessageId,
        errorMessage,
        JSON.stringify(safeData),
        nowIso,
        sentAt
      ]);
      persistDatabase();

      const idRes = db.exec('SELECT last_insert_rowid()');
      const logId = idRes[0]?.values[0]?.[0] || null;
      return { logged: true, logId, status, idempotencyKey: finalIdempotencyKey, providerMessageId, errorMessage };
    } catch (err) {
      console.error('[MgEmailService] Non-fatal email dispatch error:', err?.message || err);
      return { logged: false, failedSafe: true, error: err?.message || 'Email dispatch error' };
    }
  },

  /**
   * Fire-and-forget safe wrapper (never blocks or throws in business workflows).
   */
  dispatchSafe(params) {
    try {
      void this.sendEventEmail(params).catch((err) => {
        console.error('[MgEmailService] Background email error (non-fatal):', err?.message || err);
      });
    } catch (_) {}
  },

  getDeliveryLogs({ status = '', eventType = '', recipientRole = '', search = '', limit = 100 } = {}) {
    const db = getDb();
    if (!db) return { logs: [], stats: { total: 0, sent: 0, failed: 0, demo: 0 } };

    const where = [];
    const params = [];
    if (status && status !== 'ALL') {
      where.push('status = ?');
      params.push(status);
    }
    if (eventType && eventType !== 'ALL') {
      where.push('event_type = ?');
      params.push(eventType);
    }
    if (recipientRole && recipientRole !== 'ALL') {
      where.push('recipient_role = ?');
      params.push(recipientRole);
    }
    if (search && search.trim()) {
      const q = `%${search.trim().toLowerCase()}%`;
      where.push('(LOWER(recipient_email) LIKE ? OR LOWER(COALESCE(member_id, \'\')) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(event_type) LIKE ?)');
      params.push(q, q, q, q);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const res = db.exec(
      `SELECT * FROM mg_email_delivery_logs ${whereClause} ORDER BY log_id DESC LIMIT ?`,
      [...params, safeLimit]
    );

    const logs = [];
    if (res[0]) {
      const cols = res[0].columns;
      for (const row of res[0].values) {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = row[i]; });
        logs.push(obj);
      }
    }

    const statsRes = db.exec(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'SENT' THEN 1 ELSE 0 END) AS sent,
        SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN status = 'QUEUED_DEMO' THEN 1 ELSE 0 END) AS demo
      FROM mg_email_delivery_logs
    `);
    const sRow = statsRes[0]?.values[0] || [0, 0, 0, 0];

    return {
      logs,
      stats: {
        total: Number(sRow[0] || 0),
        sent: Number(sRow[1] || 0),
        failed: Number(sRow[2] || 0),
        demo: Number(sRow[3] || 0)
      }
    };
  },

  async retryDeliveryLog(logId) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const res = db.exec('SELECT * FROM mg_email_delivery_logs WHERE log_id = ?', [Number(logId)]);
    if (!res[0] || !res[0].values[0]) {
      throw new Error('Email delivery log entry not found.');
    }
    const cols = res[0].columns;
    const row = {};
    cols.forEach((c, i) => { row[c] = res[0].values[0][i]; });

    const settingsRow = getRawEmailSettingsRow();
    const settings = this.getEmailSettings();
    let safeData = {};
    try { safeData = sanitizeTemplateData(JSON.parse(row.metadata_json || '{}')); } catch (_) {}
    const content = buildEmailContent(row.event_type, safeData);

    let newStatus = 'QUEUED_DEMO';
    let providerMessageId = row.provider_message_id;
    let errorMessage = 'SMTP credentials not configured — retry recorded in staging/demo mode.';
    let sentAt = row.sent_at;

    const transporter = buildTransporterFromSettings(settingsRow);
    if (transporter) {
      try {
        const info = await transporter.sendMail({
          from: `"${settings.fromName}" <${settings.fromEmail}>`,
          to: row.recipient_email,
          subject: content.subject,
          text: content.text,
          html: content.html
        });
        newStatus = 'SENT';
        providerMessageId = info?.messageId || `smtp-retry-${Date.now()}`;
        errorMessage = null;
        sentAt = new Date().toISOString();
      } catch (err) {
        newStatus = 'FAILED';
        errorMessage = String(err?.message || 'Retry failed').slice(0, 300);
      }
    }

    db.run(`
      UPDATE mg_email_delivery_logs
      SET status = ?, retry_count = retry_count + 1, provider_message_id = ?, error_message = ?, sent_at = COALESCE(?, sent_at)
      WHERE log_id = ?
    `, [newStatus, providerMessageId || null, errorMessage, sentAt || null, Number(logId)]);
    persistDatabase();

    return { logId: Number(logId), status: newStatus, providerMessageId, errorMessage };
  },

  /**
   * Generate single-use time-limited (24h) email verification link token.
   */
  createEmailVerificationToken(userId, memberId, email, origin = '') {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    db.run(`
      INSERT INTO mg_email_verification_tokens (token_hash, user_id, member_id, email, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [tokenHash, String(userId), String(memberId).toUpperCase(), String(email).trim().toLowerCase(), expiresAt, now.toISOString()]);
    persistDatabase();

    const base = (origin || '').replace(/\/+$/, '');
    const verificationUrl = base ? `${base}/verify-email?token=${rawToken}` : `/verify-email?token=${rawToken}`;
    return { rawToken, verificationUrl, expiresAt };
  },

  verifyEmailToken(rawToken) {
    const db = getDb();
    if (!db) throw new Error('Database not initialized');
    if (!rawToken || typeof rawToken !== 'string' || rawToken.trim().length < 16) {
      throw new Error('Invalid or missing email verification token.');
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
    const res = db.exec(
      'SELECT token_id, user_id, member_id, email, expires_at, used_at FROM mg_email_verification_tokens WHERE token_hash = ?',
      [tokenHash]
    );
    if (!res[0] || !res[0].values[0]) {
      throw new Error('Verification link is invalid or has been revoked.');
    }

    const [tokenId, userId, memberId, email, expiresAt, usedAt] = res[0].values[0];
    if (usedAt) {
      return {
        alreadyVerified: true,
        userId,
        memberId,
        email,
        message: 'Email address is already verified and active.'
      };
    }
    if (Date.now() > new Date(expiresAt).getTime()) {
      throw new Error('This email verification link has expired. Please request a new verification link from My Profile.');
    }

    const nowIso = new Date().toISOString();
    db.run('UPDATE mg_email_verification_tokens SET used_at = ? WHERE token_id = ?', [nowIso, tokenId]);
    db.run('UPDATE users SET email_verified = 1, email_verified_at = ?, account_activated_at = COALESCE(account_activated_at, ?) WHERE id = ?', [nowIso, nowIso, userId]);
    db.run('UPDATE mg_members SET email_verified = 1, email_verified_at = ?, updated_at = ? WHERE UPPER(member_id) = ?', [nowIso, nowIso, String(memberId).toUpperCase()]);
    persistDatabase();

    // Fetch name for activation email
    const uRes = db.exec('SELECT name FROM users WHERE id = ?', [userId]);
    const name = uRes[0]?.values[0]?.[0] || 'Member';

    this.dispatchSafe({
      eventType: 'ACCOUNT_ACTIVATION',
      recipientRole: 'CUSTOMER',
      recipientEmail: email,
      memberId,
      idempotencyKey: `ACCOUNT_ACTIVATION:${memberId}:${tokenId}`,
      templateData: { name, memberId }
    });

    return {
      verified: true,
      userId,
      memberId,
      email,
      verifiedAt: nowIso,
      message: `Email verified successfully! Your Member ID ${memberId} is now fully activated.`
    };
  }
};
