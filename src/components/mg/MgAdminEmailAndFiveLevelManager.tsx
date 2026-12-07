import React, { useState, useEffect } from 'react';
import {
  Mail,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Save,
  Layers,
  Clock,
  Search,
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import { AdminPlanSelectorBar, useActiveAdminPlans } from './MgAdminFourPlanHub';

function getAdminHeaders(): Record<string, string> {
  const token = StorageService.getAdminToken?.() || localStorage.getItem('magizh_admin_token') || '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  }
  return headers;
}

// =============================================================================
// 1. ADMIN 5-LEVEL REFERRAL MANAGEMENT & LEDGER PANEL
// =============================================================================
export const MgAdminFiveLevelReferralPanel: React.FC = () => {
  const { plans } = useActiveAdminPlans();
  const [selectedPlanId, setSelectedPlanId] = useState<string>('ALL');
  const [planReferralSummary, setPlanReferralSummary] = useState<any | null>(null);
  const [config, setConfig] = useState<any | null>(null);
  const [ledger, setLedger] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Editable Form State
  const [l1Rate, setL1Rate] = useState(2);
  const [l2Rate, setL2Rate] = useState(3);
  const [l3Rate, setL3Rate] = useState(5);
  const [l4Rate, setL4Rate] = useState(10);
  const [l5Rate, setL5Rate] = useState(0);
  const [l1En, setL1En] = useState(true);
  const [l2En, setL2En] = useState(true);
  const [l3En, setL3En] = useState(true);
  const [l4En, setL4En] = useState(true);
  const [l5En, setL5En] = useState(false);
  const [maxCap, setMaxCap] = useState(30);
  const [s1, setS1] = useState(20);
  const [s2, setS2] = useState(30);
  const [s3, setS3] = useState(50);
  const [s4, setS4] = useState(100);
  const [s5, setS5] = useState(0);
  const [complianceReviewed, setComplianceReviewed] = useState(false);
  const [complianceNotes, setComplianceNotes] = useState('');

  const loadData = async (planFilter = selectedPlanId) => {
    setLoading(true);
    try {
      const [cfgRes, planRes] = await Promise.all([
        fetch('/api/mg/admin/referrals/five-level-ledger?limit=100', { headers: getAdminHeaders() }),
        fetch(`/api/mg/admin/unified-referrals?planId=${encodeURIComponent(planFilter)}&_t=${Date.now()}`, {
          headers: getAdminHeaders(),
        }),
      ]);
      const data = await cfgRes.json();
      const planData = await planRes.json();
      if (data.success) {
        if (data.config) {
          const c = data.config;
          setConfig(c);
          setL1Rate(Number(c.l1_rate_percent ?? 2));
          setL2Rate(Number(c.l2_rate_percent ?? 3));
          setL3Rate(Number(c.l3_rate_percent ?? 5));
          setL4Rate(Number(c.l4_rate_percent ?? 10));
          setL5Rate(Number(c.l5_rate_percent ?? 0));
          setL1En(Boolean(c.l1_enabled));
          setL2En(Boolean(c.l2_enabled));
          setL3En(Boolean(c.l3_enabled));
          setL4En(Boolean(c.l4_enabled));
          setL5En(Boolean(c.l5_enabled));
          setMaxCap(Number(c.max_total_allocation_percent ?? 30));
          setS1(Number(c.starter_l1_flat_amount ?? 20));
          setS2(Number(c.starter_l2_flat_amount ?? 30));
          setS3(Number(c.starter_l3_flat_amount ?? 50));
          setS4(Number(c.starter_l4_flat_amount ?? 100));
          setS5(Number(c.starter_l5_flat_amount ?? 0));
          setComplianceReviewed(Boolean(c.compliance_reviewed));
          setComplianceNotes(c.compliance_notes || '');
        }
        if (planData.success) {
          setPlanReferralSummary(planData);
          setLedger(Array.isArray(planData.fiveLevelLedger) ? planData.fiveLevelLedger : []);
        } else {
          setLedger(Array.isArray(data.ledger) ? data.ledger : []);
        }
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(selectedPlanId);
  }, [selectedPlanId]);

  const activeTotalPct =
    (l1En ? l1Rate : 0) +
    (l2En ? l2Rate : 0) +
    (l3En ? l3Rate : 0) +
    (l4En ? l4Rate : 0) +
    (l5En ? l5Rate : 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (activeTotalPct > maxCap) {
      setNotice({
        type: 'error',
        text: `Active L1–L5 commission total (${activeTotalPct.toFixed(2)}%) exceeds maximum allowed cap (${maxCap}%).`,
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/mg/admin/referrals/five-level-config', {
        method: 'PUT',
        headers: getAdminHeaders(),
        body: JSON.stringify({
          l1_enabled: l1En,
          l2_enabled: l2En,
          l3_enabled: l3En,
          l4_enabled: l4En,
          l5_enabled: l5En,
          l1_rate_percent: l1Rate,
          l2_rate_percent: l2Rate,
          l3_rate_percent: l3Rate,
          l4_rate_percent: l4Rate,
          l5_rate_percent: l5Rate,
          max_total_allocation_percent: maxCap,
          starter_l1_flat_amount: s1,
          starter_l2_flat_amount: s2,
          starter_l3_flat_amount: s3,
          starter_l4_flat_amount: s4,
          starter_l5_flat_amount: s5,
          compliance_reviewed: complianceReviewed,
          compliance_notes: complianceNotes,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setConfig(data.config);
        setNotice({ type: 'success', text: '5-Level referral configuration saved and audited!' });
      } else {
        setNotice({ type: 'error', text: data.error || 'Failed to update 5-level configuration.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error saving 5-level configuration.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-5 sm:p-6 space-y-5" data-testid="admin-5level-referral-panel">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
        <div>
          <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-purple-700" />
            <span>Five-Level Referral Structure &amp; Compliance Configuration (L1–L5)</span>
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Preserves existing L1–L4 settings. Level 5 defaults strictly to 0% / Disabled until Admin configures it after legal review.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1 rounded-full text-xs font-black ${
              activeTotalPct <= maxCap
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-red-100 text-red-800'
            }`}
          >
            Active Total: {activeTotalPct.toFixed(1)}% / Max {maxCap}%
          </span>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <strong className="block">Indian Legal &amp; Compliance Guardrail (Level 5):</strong>
          <span>
            Level 5 commission is intentionally configured at <strong>0% / ₹0 and DISABLED</strong> by default. Do not activate Level 5 payouts until legal/compliance review confirms total commission cap compliance.
          </span>
        </div>
      </div>

      {loading ? (
        <p className="text-xs text-gray-500 text-center py-4">Loading 5-level configuration...</p>
      ) : (
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            {[
              { lvl: 1, rate: l1Rate, setRate: setL1Rate, en: l1En, setEn: setL1En, flat: s1, setFlat: setS1 },
              { lvl: 2, rate: l2Rate, setRate: setL2Rate, en: l2En, setEn: setL2En, flat: s2, setFlat: setS2 },
              { lvl: 3, rate: l3Rate, setRate: setL3Rate, en: l3En, setEn: setL3En, flat: s3, setFlat: setS3 },
              { lvl: 4, rate: l4Rate, setRate: setL4Rate, en: l4En, setEn: setL4En, flat: s4, setFlat: setS4 },
              { lvl: 5, rate: l5Rate, setRate: setL5Rate, en: l5En, setEn: setL5En, flat: s5, setFlat: setS5 },
            ].map((item) => (
              <div
                key={item.lvl}
                className={`p-3 rounded-2xl border space-y-2 ${
                  item.lvl === 5
                    ? item.en
                      ? 'bg-purple-50 border-purple-300'
                      : 'bg-gray-50 border-gray-300'
                    : 'bg-cream-50 border-cream-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-darkbrown-900">Level {item.lvl}</span>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.en}
                      onChange={(e) => item.setEn(e.target.checked)}
                    />
                    <span className="text-[10px] font-bold">{item.en ? 'ON' : 'OFF'}</span>
                  </label>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Rate (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={50}
                    value={item.rate}
                    onChange={(e) => item.setRate(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 rounded-lg border border-cream-300 bg-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Starter Flat (₹)</label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    value={item.flat}
                    onChange={(e) => item.setFlat(Number(e.target.value) || 0)}
                    className="w-full px-2 py-1.5 rounded-lg border border-cream-300 bg-white font-mono font-bold"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block font-bold text-darkbrown-800 mb-1">Max Total Allocation Cap (%)</label>
              <input
                type="number"
                min={1}
                max={50}
                value={maxCap}
                onChange={(e) => setMaxCap(Number(e.target.value) || 30)}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono font-bold"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-darkbrown-800 mb-1">Compliance Review Notes</label>
              <input
                type="text"
                value={complianceNotes}
                onChange={(e) => setComplianceNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-cream-200">
            <label className="flex items-center gap-2 font-bold text-darkbrown-800 cursor-pointer">
              <input
                type="checkbox"
                checked={complianceReviewed}
                onChange={(e) => setComplianceReviewed(e.target.checked)}
              />
              <span>Legal / Compliance Review Recorded</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-purple-800 hover:bg-purple-900 text-white font-black flex items-center gap-1.5 shadow-sm"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save 5-Level Referral Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Traceable 5-Level Referral Ledger with 4-Plan Selector */}
      <div className="pt-4 border-t border-cream-200 space-y-3">
        <AdminPlanSelectorBar
          plans={plans}
          selectedPlanId={selectedPlanId}
          onChange={setSelectedPlanId}
          label="Referral & 5-Level Ledger Plan Filter"
        />

        {planReferralSummary && selectedPlanId !== 'ALL' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200">
              <span className="text-[10px] font-bold text-purple-700 block">Plan Referred Enrollments</span>
              <strong className="text-base text-purple-950">{planReferralSummary.planEnrollments?.length || 0}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] font-bold text-emerald-700 block">Active Plan Referrals</span>
              <strong className="text-base text-emerald-950">
                {(planReferralSummary.planEnrollments || []).filter((e: any) => e.enrollment_status === 'ACTIVE').length}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <span className="text-[10px] font-bold text-amber-700 block">5-Level Ledger Rows</span>
              <strong className="text-base text-amber-950">{ledger.length}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-cream-50 border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 block">Plan Total Commission</span>
              <strong className="text-base font-mono text-darkbrown-900">
                ₹{ledger.reduce((s, r) => s + Number(r.commission_amount || 0), 0).toLocaleString('en-IN')}
              </strong>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <h4 className="text-xs sm:text-sm font-black text-darkbrown-900">
            5-Level Traceable Referral Ledger ({ledger.length} entries)
          </h4>
          <button
            type="button"
            onClick={() => loadData(selectedPlanId)}
            className="text-[11px] font-bold text-purple-700 hover:underline flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Refresh</span>
          </button>
        </div>
        <div className="overflow-x-auto max-h-64 rounded-2xl border border-cream-200">
          <table className="w-full text-left text-[11px]">
            <thead className="bg-cream-100 text-darkbrown-900 font-black">
              <tr>
                <th className="p-2">Plan</th>
                <th className="p-2">Event</th>
                <th className="p-2">Source Member</th>
                <th className="p-2">Beneficiary</th>
                <th className="p-2">Level</th>
                <th className="p-2">Amount</th>
                <th className="p-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {ledger.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-gray-400">
                    No 5-level ledger entries for the selected plan filter yet.
                  </td>
                </tr>
              ) : (
                ledger.slice(0, 30).map((row) => (
                  <tr key={row.ledger_id} className="hover:bg-cream-50">
                    <td className="p-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 border border-amber-200 text-amber-900">
                        {row.plan_name || row.plan_id || 'All'}
                      </span>
                    </td>
                    <td className="p-2 font-mono">{row.source_event_type}</td>
                    <td className="p-2 font-mono font-bold">{row.source_member_id}</td>
                    <td className="p-2 font-mono font-bold text-purple-800">{row.beneficiary_member_id}</td>
                    <td className="p-2 font-black">L{row.referral_level}</td>
                    <td className="p-2 font-mono font-bold text-emerald-700">₹{Number(row.commission_amount || 0).toLocaleString('en-IN')}</td>
                    <td className="p-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cream-100 text-darkbrown-800">
                        {row.commission_status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// 2. ADMIN TRANSACTIONAL EMAIL SETTINGS & DELIVERY LOGS MANAGER
// =============================================================================
export const MgAdminEmailManager: React.FC = () => {
  const [subTab, setSubTab] = useState<'SETTINGS' | 'LOGS'>('SETTINGS');
  const [settings, setSettings] = useState<any | null>(null);
  const [customerEventsList, setCustomerEventsList] = useState<string[]>([]);
  const [adminEventsList, setAdminEventsList] = useState<string[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, sent: 0, failed: 0, demo: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // SMTP & Toggle Form State
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [fromName, setFromName] = useState('Magizh Shopping & MG Membership');
  const [fromEmail, setFromEmail] = useState('no-reply@magizhgroup.in');
  const [adminEmail, setAdminEmail] = useState('admin@magizh.in');
  const [enabled, setEnabled] = useState(true);
  const [customerEvents, setCustomerEvents] = useState<Record<string, boolean>>({});
  const [adminEvents, setAdminEvents] = useState<Record<string, boolean>>({});

  // Test Send + Logs Filter
  const [testRecipient, setTestRecipient] = useState('admin@magizh.in');
  const [sendingTest, setSendingTest] = useState(false);
  const [logStatusFilter, setLogStatusFilter] = useState('ALL');
  const [logSearch, setLogSearch] = useState('');

  const loadSettings = async () => {
    try {
      const res = await fetch('/api/mg/admin/email/settings', { headers: getAdminHeaders() });
      const data = await res.json();
      if (data.success && data.settings) {
        const s = data.settings;
        setSettings(s);
        setSmtpHost(s.smtpHost || '');
        setSmtpPort(Number(s.smtpPort || 587));
        setSmtpSecure(Boolean(s.smtpSecure));
        setSmtpUser(s.smtpUser || '');
        setSmtpPass('');
        setFromName(s.fromName || 'Magizh Shopping & MG Membership');
        setFromEmail(s.fromEmail || 'no-reply@magizhgroup.in');
        setAdminEmail(s.adminNotificationEmail || 'admin@magizh.in');
        setTestRecipient(s.adminNotificationEmail || 'admin@magizh.in');
        setEnabled(Boolean(s.notificationsEnabled));
        setCustomerEvents(s.customerEvents || {});
        setAdminEvents(s.adminEvents || {});
        setCustomerEventsList(data.availableCustomerEvents || []);
        setAdminEventsList(data.availableAdminEvents || []);
      }
    } catch (_) {}
  };

  const loadLogs = async () => {
    try {
      const params = new URLSearchParams({
        status: logStatusFilter,
        search: logSearch,
        limit: '100',
      });
      const res = await fetch(`/api/mg/admin/email/logs?${params.toString()}`, {
        headers: getAdminHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        setLogs(data.logs || []);
        if (data.stats) setStats(data.stats);
      }
    } catch (_) {}
  };

  useEffect(() => {
    Promise.all([loadSettings(), loadLogs()]).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (subTab === 'LOGS') loadLogs();
  }, [subTab, logStatusFilter]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/mg/admin/email/settings', {
        method: 'PUT',
        headers: getAdminHeaders(),
        body: JSON.stringify({
          smtpHost,
          smtpPort,
          smtpSecure,
          smtpUser,
          smtpPass: smtpPass.trim() || undefined,
          fromName,
          fromEmail,
          adminNotificationEmail: adminEmail,
          notificationsEnabled: enabled,
          customerEvents,
          adminEvents,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSettings(data.settings);
        setSmtpPass('');
        setNotice({ type: 'success', text: 'Transactional email settings saved successfully!' });
      } else {
        setNotice({ type: 'error', text: data.error || 'Failed to save email settings.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error saving email settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    setSendingTest(true);
    setNotice(null);
    try {
      const res = await fetch('/api/mg/admin/email/test', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({ recipientEmail: testRecipient }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setNotice({ type: 'success', text: data.message || 'Test email processed!' });
        loadLogs();
      } else {
        setNotice({ type: 'error', text: data.error || 'Failed to send test email.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error sending test email.' });
    } finally {
      setSendingTest(false);
    }
  };

  const handleRetryLog = async (logId: number) => {
    try {
      const res = await fetch(`/api/mg/admin/email/logs/${logId}/retry`, {
        method: 'POST',
        headers: getAdminHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setNotice({ type: 'success', text: `Log #${logId} retried (Status: ${data.result?.status}).` });
        loadLogs();
      }
    } catch (_) {}
  };

  return (
    <div className="space-y-5" data-testid="admin-email-manager">
      {/* Header */}
      <div className="bg-gradient-to-r from-magizh-900 via-darkbrown-900 to-emerald-950 p-5 sm:p-6 rounded-3xl text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-black flex items-center gap-2">
            <Mail className="w-5 h-5 text-amber-300" />
            <span>Transactional Email Notification System</span>
          </h2>
          <p className="text-xs text-cream-200 mt-1">
            17 Customer Events + 6 Admin Events • Idempotent Delivery • Zero Passwords / Full Bank Numbers Sent
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('SETTINGS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black ${
              subTab === 'SETTINGS' ? 'bg-amber-400 text-darkbrown-950' : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            SMTP &amp; Event Settings
          </button>
          <button
            type="button"
            onClick={() => setSubTab('LOGS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black ${
              subTab === 'LOGS' ? 'bg-amber-400 text-darkbrown-950' : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            Delivery Logs ({stats.total})
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white p-3.5 rounded-2xl border border-cream-200">
          <span className="text-[10px] font-bold text-gray-500 uppercase block">Total Logged</span>
          <span className="text-xl font-black text-darkbrown-900">{stats.total}</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-emerald-200">
          <span className="text-[10px] font-bold text-emerald-700 uppercase block">Delivered (SENT)</span>
          <span className="text-xl font-black text-emerald-700">{stats.sent}</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-amber-200">
          <span className="text-[10px] font-bold text-amber-700 uppercase block">Staging / Demo Queued</span>
          <span className="text-xl font-black text-amber-700">{stats.demo}</span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-red-200">
          <span className="text-[10px] font-bold text-red-700 uppercase block">Failed (Retryable)</span>
          <span className="text-xl font-black text-red-700">{stats.failed}</span>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl p-8 text-center text-xs text-gray-500">Loading Email System...</div>
      ) : subTab === 'SETTINGS' ? (
        <form onSubmit={handleSaveSettings} className="bg-white rounded-3xl border border-cream-200 p-5 sm:p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cream-200 pb-3">
            <div>
              <h3 className="text-sm font-black text-darkbrown-900">SMTP Provider Configuration</h3>
              <p className="text-[11px] text-gray-500">
                Status: {settings?.smtpLiveReady ? 'Live SMTP Configured' : 'Staging / Demo Log Mode (Configure SMTP credentials to send live emails)'}
              </p>
            </div>
            <label className="flex items-center gap-2 font-black text-darkbrown-900 cursor-pointer">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span>Enable Transactional Emails</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">SMTP Host</label>
              <input type="text" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} placeholder="smtp.gmail.com" className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">SMTP Port</label>
              <input type="number" value={smtpPort} onChange={(e) => setSmtpPort(Number(e.target.value) || 587)} className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono" />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 font-bold text-darkbrown-800 cursor-pointer">
                <input type="checkbox" checked={smtpSecure} onChange={(e) => setSmtpSecure(e.target.checked)} />
                <span>Use SSL / TLS (Port 465)</span>
              </label>
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">SMTP Username</label>
              <input type="text" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} placeholder="no-reply@magizhgroup.in" className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">
                SMTP Password {settings?.smtpPassConfigured ? '(Stored Securely)' : ''}
              </label>
              <input type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)} placeholder={settings?.smtpPassConfigured ? 'Leave blank to keep stored' : 'Enter SMTP app password'} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Admin Alert Recipient Email</label>
              <input type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Sender Display Name</label>
              <input type="text" value={fromName} onChange={(e) => setFromName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-gray-700 mb-1">Sender From Email</label>
              <input type="email" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
          </div>

          {/* Event Toggles */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-cream-200">
            <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200 space-y-2">
              <h4 className="font-black text-darkbrown-900">Customer Email Events ({customerEventsList.length})</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {customerEventsList.map((evt) => (
                  <label key={evt} className="flex items-center gap-2 text-[11px] font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customerEvents[evt] !== false}
                      onChange={(e) => setCustomerEvents({ ...customerEvents, [evt]: e.target.checked })}
                    />
                    <span className="truncate">{evt.replace(/_/g, ' ')}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200 space-y-2">
              <h4 className="font-black text-darkbrown-900">Admin Alert Events ({adminEventsList.length})</h4>
              <div className="space-y-1.5">
                {adminEventsList.map((evt) => (
                  <label key={evt} className="flex items-center gap-2 text-[11px] font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adminEvents[evt] !== false}
                      onChange={(e) => setAdminEvents({ ...adminEvents, [evt]: e.target.checked })}
                    />
                    <span>{evt.replace(/_/g, ' ')}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-cream-200">
            <div className="flex items-center gap-2">
              <input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="test@example.com"
                className="px-3 py-2 rounded-xl border border-cream-300 text-xs"
              />
              <button
                type="button"
                onClick={handleSendTest}
                disabled={sendingTest}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingTest ? 'Sending...' : 'Send Test Email'}</span>
              </button>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white font-black flex items-center gap-1.5 shadow-sm"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Email Settings'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadLogs()}
                  placeholder="Search email, Member ID, or event..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-cream-300"
                />
              </div>
              <select
                value={logStatusFilter}
                onChange={(e) => setLogStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-cream-300 bg-white font-bold"
              >
                <option value="ALL">All Statuses</option>
                <option value="SENT">SENT</option>
                <option value="QUEUED_DEMO">QUEUED_DEMO</option>
                <option value="FAILED">FAILED</option>
              </select>
            </div>
            <button
              type="button"
              onClick={loadLogs}
              className="px-3 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Logs</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-cream-200">
            <table className="w-full text-left text-[11px] table-fixed">
              <thead className="bg-cream-100 text-darkbrown-900 font-black">
                <tr>
                  <th className="p-2 w-[20%]">Event</th>
                  <th className="p-2 w-[14%]">Role / Member</th>
                  <th className="p-2 w-[22%]">Recipient</th>
                  <th className="p-2 w-[22%]">Subject</th>
                  <th className="p-2 w-[12%]">Status</th>
                  <th className="p-2 w-[10%]">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-gray-400">
                      No email delivery logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.log_id} className="hover:bg-cream-50">
                      <td className="p-2 font-mono font-bold text-darkbrown-900 truncate" title={log.event_type}>{log.event_type}</td>
                      <td className="p-2 truncate">
                        <span className="font-bold">{log.recipient_role}</span>
                        {log.member_id && <span className="block font-mono text-[10px] text-amber-800">{log.member_id}</span>}
                      </td>
                      <td className="p-2 truncate" title={log.recipient_email}>{log.recipient_email}</td>
                      <td className="p-2 truncate" title={log.subject}>{log.subject}</td>
                      <td className="p-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black inline-block ${
                            log.status === 'SENT'
                              ? 'bg-emerald-100 text-emerald-800'
                              : log.status === 'FAILED'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="p-2">
                        <button
                          type="button"
                          onClick={() => handleRetryLog(log.log_id)}
                          className="px-2 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 font-bold text-darkbrown-900 inline-flex items-center gap-1"
                        >
                          <Clock className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
