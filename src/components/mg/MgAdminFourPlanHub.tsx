import React, { useState, useEffect, useRef } from 'react';
import {
  Crown,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Layers,
  Users,
  TrendingUp,
  Percent,
  Banknote,
  FileBarChart2,
  Save,
  Eye,
  X,
  Search,
  ShieldCheck,
  ZoomIn,
  Phone,
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import { AdminScreenshotLightbox } from './AdminScreenshotLightbox';
import { ActionFeedback } from '../common/ActionFeedback';

export function getAdminAuthHeaders(): Record<string, string> {
  const token = StorageService.getAdminToken?.() || localStorage.getItem('magizh_admin_token') || '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  }
  return headers;
}

export function useActiveAdminPlans() {
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/mg/plans');
      const data = await res.json();
      if (data.success && Array.isArray(data.plans)) {
        setPlans(data.plans);
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  return { plans, loading, reload };
}

// =============================================================================
// REUSABLE CONSISTENT 4-PLAN SELECTOR BAR (PART 8.1)
// =============================================================================
interface AdminPlanSelectorBarProps {
  plans: any[];
  selectedPlanId: string;
  onChange: (planId: string) => void;
  includeAll?: boolean;
  label?: string;
}

export const AdminPlanSelectorBar: React.FC<AdminPlanSelectorBarProps> = ({
  plans,
  selectedPlanId,
  onChange,
  includeAll = true,
  label = 'Select Membership Plan',
}) => {
  return (
    <div
      className="bg-white rounded-2xl border border-cream-200 p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
      data-testid="admin-plan-selector-bar"
    >
      <span className="text-xs font-black text-darkbrown-900 flex items-center gap-1.5 shrink-0">
        <Crown className="w-4 h-4 text-amber-600" />
        <span>{label}:</span>
      </span>
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {includeAll && (
          <button
            type="button"
            onClick={() => onChange('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap border transition-all ${
              selectedPlanId === 'ALL'
                ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900 shadow-xs'
                : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
            }`}
          >
            All Plans
          </button>
        )}
        {plans.map((p) => (
          <button
            key={p.plan_id}
            type="button"
            onClick={() => onChange(p.plan_id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap border transition-all ${
              selectedPlanId === p.plan_id
                ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
            }`}
          >
            {p.plan_name} (₹{Number(p.joining_amount || 0).toLocaleString('en-IN')})
          </button>
        ))}
      </div>
    </div>
  );
};

// =============================================================================
// 1. UNIFIED 4-PLAN PAYMENT APPROVALS (PART 5 & 8.2)
// =============================================================================
export const MgAdminUnifiedApprovals: React.FC = () => {
  const { plans } = useActiveAdminPlans();
  const [approvalMode, setApprovalMode] = useState<'PLAN_ACTIVATIONS' | 'DIRECT_UPGRADES'>('PLAN_ACTIVATIONS');
  const [selectedPlanId, setSelectedPlanId] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [directUpgrades, setDirectUpgrades] = useState<any[]>([]);
  const [directStatusFilter, setDirectStatusFilter] = useState<'PENDING_ADMIN_APPROVAL' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING_ADMIN_APPROVAL');
  const [reviewDirectItem, setReviewDirectItem] = useState<any | null>(null);
  const [confirmDirectApproveStep, setConfirmDirectApproveStep] = useState(false);
  const [directNotes, setDirectNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [reviewItem, setReviewItem] = useState<any | null>(null);
  const [confirmApproveStep, setConfirmApproveStep] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string; subtitle: string } | null>(null);
  const [notes, setNotes] = useState('');
  const [processing, setProcessing] = useState(false);
  const approvalActionLockRef = useRef(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadApprovals = async () => {
    setLoading(true);
    try {
      const [enrRes, dirRes] = await Promise.all([
        fetch(
          `/api/mg/admin/unified-approvals?planId=${encodeURIComponent(selectedPlanId)}&status=${encodeURIComponent(statusFilter)}&_t=${Date.now()}`,
          { headers: getAdminAuthHeaders() }
        ),
        fetch(
          `/api/mg/admin/direct-upgrade/applications?planId=${encodeURIComponent(selectedPlanId)}&status=${encodeURIComponent(directStatusFilter)}&_t=${Date.now()}`,
          { headers: getAdminAuthHeaders() }
        ),
      ]);
      const data = await enrRes.json();
      const dirData = await dirRes.json();
      if (data.success) setEnrollments(data.enrollments || []);
      if (dirData.success) setDirectUpgrades(dirData.applications || []);
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApprovals();
  }, [selectedPlanId, statusFilter, directStatusFilter]);

  const handleApproveDirectUpgrade = async () => {
    if (!reviewDirectItem || approvalActionLockRef.current) return;
    approvalActionLockRef.current = true;
    setProcessing(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/mg/admin/direct-upgrade/${encodeURIComponent(reviewDirectItem.application_code)}/approve`,
        {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          body: JSON.stringify({ remarks: directNotes || `Verified PhonePe/UPI UTR ${reviewDirectItem.payment_utr} & approved Direct Upgrade` }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Direct Upgrade approval failed');
      setNotice({
        type: 'success',
        text: data.message || `Approved Direct Upgrade to Level ${reviewDirectItem.target_level} for ${reviewDirectItem.member_id}!`,
      });
      setReviewDirectItem(null);
      setConfirmDirectApproveStep(false);
      setDirectNotes('');
      loadApprovals();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setProcessing(false);
      approvalActionLockRef.current = false;
    }
  };

  const handleRejectDirectUpgrade = async () => {
    if (!reviewDirectItem || approvalActionLockRef.current) return;
    approvalActionLockRef.current = true;
    setProcessing(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/mg/admin/direct-upgrade/${encodeURIComponent(reviewDirectItem.application_code)}/reject`,
        {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          body: JSON.stringify({ remarks: directNotes || 'PhonePe/UPI payment proof verification failed' }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Direct Upgrade rejection failed');
      setNotice({
        type: 'success',
        text: data.message || `Rejected Direct Upgrade ${reviewDirectItem.application_code}.`,
      });
      setReviewDirectItem(null);
      setConfirmDirectApproveStep(false);
      setDirectNotes('');
      loadApprovals();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setProcessing(false);
      approvalActionLockRef.current = false;
    }
  };

  const handleApprove = async () => {
    if (!reviewItem || approvalActionLockRef.current) return;
    approvalActionLockRef.current = true;
    setProcessing(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/mg/admin/plan-enrollments/${encodeURIComponent(reviewItem.enrollment_id)}/approve`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({ notes: notes || `Verified ${reviewItem.plan_name} payment proof` }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Approval failed');
      setNotice({
        type: 'success',
        text: `Approved ${reviewItem.plan_name} ONLY for Member ${reviewItem.member_id}!`,
      });
      setReviewItem(null);
      setNotes('');
      loadApprovals();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setProcessing(false);
      approvalActionLockRef.current = false;
    }
  };

  const handleReject = async () => {
    if (!reviewItem) return;
    setProcessing(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/mg/admin/plan-enrollments/${encodeURIComponent(reviewItem.enrollment_id)}/reject`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({ reason: notes || 'Payment proof verification failed' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Rejection failed');
      setNotice({ type: 'success', text: `Rejected ${reviewItem.plan_name} payment for ${reviewItem.member_id}.` });
      setReviewItem(null);
      setNotes('');
      loadApprovals();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="admin-unified-approvals">
      <AdminPlanSelectorBar plans={plans} selectedPlanId={selectedPlanId} onChange={setSelectedPlanId} label="Approvals Plan Filter" />

      {/* Sub-tab switcher: Plan Activation Approvals vs Direct Upgrade Payment Applications (PhonePe) */}
      <div className="flex flex-wrap items-center gap-2" data-testid="admin-approvals-mode-tabs">
        <button
          type="button"
          onClick={() => setApprovalMode('PLAN_ACTIVATIONS')}
          className={`px-4 py-2 rounded-2xl text-xs font-black border transition-all ${
            approvalMode === 'PLAN_ACTIVATIONS'
              ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900 shadow-sm'
              : 'bg-white text-darkbrown-800 border-cream-300 hover:bg-cream-50'
          }`}
        >
          Plan Activation Applications ({enrollments.length})
        </button>
        <button
          type="button"
          data-testid="tab-admin-direct-upgrades"
          onClick={() => setApprovalMode('DIRECT_UPGRADES')}
          className={`px-4 py-2 rounded-2xl text-xs font-black border transition-all ${
            approvalMode === 'DIRECT_UPGRADES'
              ? 'bg-purple-800 text-white border-purple-800 shadow-sm'
              : 'bg-white text-purple-900 border-purple-200 hover:bg-purple-50'
          }`}
        >
          Direct Upgrade Payment Applications — PhonePe ({directUpgrades.length})
        </button>
      </div>

      {notice && (
        <div className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${notice.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-red-50 border-red-300 text-red-900'}`}>
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {approvalMode === 'DIRECT_UPGRADES' ? (
        <div className="bg-white rounded-3xl border border-purple-200 p-5 shadow-sm space-y-4 text-xs" data-testid="admin-direct-upgrades-table-panel">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
            <div>
              <h3 className="text-base font-black text-darkbrown-900">Direct Upgrade Payment Applications (PhonePe)</h3>
              <p className="text-[11px] text-gray-500">
                Verify Member ID, Target Level, Upgrade Amount, PhonePe UTR, and Full-Screen Screenshot before approving. Approval activates the level and runs Continuous L2–L7 Commissions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'PENDING_ADMIN_APPROVAL', label: 'PENDING' },
                { id: 'APPROVED', label: 'APPROVED' },
                { id: 'REJECTED', label: 'REJECTED' },
                { id: 'ALL', label: 'ALL' },
              ] as const).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDirectStatusFilter(st.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black border ${
                    directStatusFilter === st.id ? 'bg-purple-800 text-white border-purple-800' : 'bg-cream-50 text-darkbrown-800 border-cream-200'
                  }`}
                >
                  {st.label}
                </button>
              ))}
              <button type="button" onClick={loadApprovals} className="p-2 rounded-xl bg-cream-100 hover:bg-cream-200">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-cream-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-purple-50 text-darkbrown-900 font-black">
                <tr>
                  <th className="p-2.5">Code &amp; Plan</th>
                  <th className="p-2.5">Member</th>
                  <th className="p-2.5">Level Upgrade</th>
                  <th className="p-2.5">Amount</th>
                  <th className="p-2.5">PhonePe UTR</th>
                  <th className="p-2.5">Screenshot</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {loading ? (
                  <tr><td colSpan={8} className="p-6 text-center text-gray-400">Loading Direct Upgrade applications...</td></tr>
                ) : directUpgrades.length === 0 ? (
                  <tr><td colSpan={8} className="p-6 text-center text-gray-400">No Direct Upgrade applications match this filter.</td></tr>
                ) : (
                  directUpgrades.map((du) => (
                    <tr key={du.direct_upgrade_id} className="hover:bg-cream-50">
                      <td className="p-2.5">
                        <span className="font-mono text-[10px] font-bold text-gray-500 block">{du.application_code}</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-black text-[10px]">
                          {du.plan_name || du.plan_code}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <span className="font-mono font-black text-darkbrown-900 block">{du.member_id}</span>
                        <span className="text-[11px] text-gray-700 font-semibold">{du.member_name || '—'}</span>
                        <span className="text-[10px] text-gray-500 block font-mono">{du.member_phone || '—'}</span>
                      </td>
                      <td className="p-2.5 font-black text-purple-900 whitespace-nowrap">
                        L{du.from_level} &rarr; L{du.target_level}
                      </td>
                      <td className="p-2.5 font-mono font-black text-emerald-800 whitespace-nowrap">
                        ₹{Number(du.upgrade_amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="p-2.5 font-mono text-[11px]">{du.payment_utr}</td>
                      <td className="p-2.5">
                        {du.payment_screenshot_url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: du.payment_screenshot_url,
                                title: `Direct Upgrade L${du.target_level} Proof — ${du.member_id}`,
                                subtitle: `${du.plan_name} • ₹${Number(du.upgrade_amount || 0).toLocaleString('en-IN')} • UTR: ${du.payment_utr}`,
                              })
                            }
                            className="group relative inline-block rounded-lg overflow-hidden border-2 border-purple-300 hover:border-purple-600 transition-all"
                            title="Click for Full-Screen Zoom Viewer"
                          >
                            <img src={du.payment_screenshot_url} alt={`Direct Upgrade ${du.member_id}`} className="w-12 h-12 object-cover bg-cream-50" />
                            <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                              <ZoomIn className="w-4 h-4 text-white" />
                            </span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-gray-400">No proof</span>
                        )}
                      </td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          du.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : du.status === 'REJECTED' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'
                        }`}>
                          {du.status === 'PENDING_ADMIN_APPROVAL' ? 'PENDING' : du.status}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <button
                          type="button"
                          data-testid={`review-direct-upgrade-${du.application_code}`}
                          onClick={() => { setReviewDirectItem(du); setConfirmDirectApproveStep(false); setDirectNotes(''); }}
                          className="px-3 py-1.5 rounded-xl bg-purple-800 hover:bg-purple-900 text-white font-black text-[11px] inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Review</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
          <div>
            <h3 className="text-base font-black text-darkbrown-900">Plan-Wise Membership Payment Approvals</h3>
            <p className="text-[11px] text-gray-500">
              Review selected plan, UTR, and uploaded screenshot before confirming. Approving activates ONLY that selected plan.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-black border ${
                  statusFilter === st ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900' : 'bg-cream-50 text-darkbrown-800 border-cream-200'
                }`}
              >
                {st}
              </button>
            ))}
            <button type="button" onClick={loadApprovals} className="p-2 rounded-xl bg-cream-100 hover:bg-cream-200">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-cream-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-darkbrown-900 font-black">
              <tr>
                <th className="p-2.5">Selected Plan</th>
                <th className="p-2.5">Member ID &amp; Name</th>
                <th className="p-2.5">Mobile Number</th>
                <th className="p-2.5">Amount</th>
                <th className="p-2.5">UTR Number</th>
                <th className="p-2.5">Screenshot</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {loading ? (
                <tr><td colSpan={8} className="p-6 text-center text-gray-400">Loading enrollments...</td></tr>
              ) : enrollments.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-gray-400">No enrollments match this plan &amp; status filter.</td></tr>
              ) : (
                enrollments.map((enr) => (
                  <tr key={enr.enrollment_id} className="hover:bg-cream-50">
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-black text-[10px]">
                        {enr.plan_name || enr.plan_code}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <span className="font-mono font-black text-darkbrown-900 block">{enr.member_id}</span>
                      <span className="text-[11px] text-gray-700 font-semibold">{enr.member_name || '—'}</span>
                    </td>
                    <td className="p-2.5 font-mono text-[11px] text-darkbrown-800 whitespace-nowrap">
                      {enr.member_phone || '—'}
                    </td>
                    <td className="p-2.5 font-mono font-black">₹{Number(enr.joining_amount || 0).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 font-mono text-[11px]">{enr.payment_utr || '—'}</td>
                    <td className="p-2.5">
                      {enr.payment_screenshot_url ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: enr.payment_screenshot_url,
                              title: `${enr.plan_name} Payment Proof — ${enr.member_id}`,
                              subtitle: `${enr.member_name || ''} • Mobile: ${enr.member_phone || '—'} • ₹${Number(enr.joining_amount || 0).toLocaleString('en-IN')} • UTR: ${enr.payment_utr || '—'}`,
                            })
                          }
                          className="group relative inline-block rounded-lg overflow-hidden border-2 border-amber-300 hover:border-amber-600 transition-all"
                          title="Click to view Full-Screen Payment Screenshot"
                        >
                          <img
                            src={enr.payment_screenshot_url}
                            alt={`Proof ${enr.member_id}`}
                            className="w-12 h-12 object-cover bg-cream-50"
                          />
                          <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                            <ZoomIn className="w-4 h-4 text-white" />
                          </span>
                        </button>
                      ) : (
                        <span className="text-[10px] text-gray-400">No proof</span>
                      )}
                    </td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        enr.enrollment_status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : enr.enrollment_status === 'REJECTED' ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {enr.enrollment_status}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <button
                        type="button"
                        onClick={() => { setReviewItem(enr); setConfirmApproveStep(false); setNotes(''); }}
                        className="px-3 py-1.5 rounded-xl bg-darkbrown-900 hover:bg-black text-amber-300 font-black text-[11px] inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Review</span>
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

      {/* Direct Upgrade Review & Explicit Confirmation Modal */}
      {reviewDirectItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4" data-testid="admin-direct-upgrade-review-modal">
          <div className="bg-white rounded-3xl border border-purple-200 max-w-xl w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h4 className="text-base font-black text-darkbrown-900">
                  Review Direct Upgrade — {reviewDirectItem.application_code}
                </h4>
                <p className="text-[11px] text-gray-500">
                  Verify PhonePe UTR &amp; Screenshot before activating Level {reviewDirectItem.target_level}.
                </p>
              </div>
              <button type="button" onClick={() => setReviewDirectItem(null)} className="p-1.5 rounded-lg hover:bg-cream-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 bg-cream-50 p-3.5 rounded-2xl border border-cream-200">
              <div><span className="text-gray-500">Member ID:</span> <strong className="font-mono">{reviewDirectItem.member_id}</strong></div>
              <div><span className="text-gray-500">Member Name:</span> <strong>{reviewDirectItem.member_name || '—'}</strong></div>
              <div><span className="text-gray-500">Plan:</span> <strong>{reviewDirectItem.plan_name}</strong></div>
              <div><span className="text-gray-500">Level Transition:</span> <strong className="text-purple-900">Level {reviewDirectItem.from_level} &rarr; Level {reviewDirectItem.target_level}</strong></div>
              <div><span className="text-gray-500">Upgrade Amount:</span> <strong className="font-mono text-emerald-800">₹{Number(reviewDirectItem.upgrade_amount || 0).toLocaleString('en-IN')}</strong></div>
              <div><span className="text-gray-500">PhonePe UTR:</span> <strong className="font-mono select-all">{reviewDirectItem.payment_utr}</strong></div>
            </div>

            {reviewDirectItem.payment_screenshot_url && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-darkbrown-900">Uploaded PhonePe Screenshot</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        url: reviewDirectItem.payment_screenshot_url,
                        title: `Direct Upgrade L${reviewDirectItem.target_level} Proof — ${reviewDirectItem.member_id}`,
                        subtitle: `${reviewDirectItem.plan_name} • ₹${Number(reviewDirectItem.upgrade_amount || 0).toLocaleString('en-IN')} • UTR: ${reviewDirectItem.payment_utr}`,
                      })
                    }
                    className="text-[11px] font-black text-purple-800 hover:underline flex items-center gap-1"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Open Full-Screen Zoom</span>
                  </button>
                </div>
                <div
                  onClick={() =>
                    setLightboxImage({
                      url: reviewDirectItem.payment_screenshot_url,
                      title: `Direct Upgrade L${reviewDirectItem.target_level} Proof — ${reviewDirectItem.member_id}`,
                      subtitle: `${reviewDirectItem.plan_name} • ₹${Number(reviewDirectItem.upgrade_amount || 0).toLocaleString('en-IN')} • UTR: ${reviewDirectItem.payment_utr}`,
                    })
                  }
                  className="bg-cream-100 rounded-2xl border border-cream-300 p-2 flex items-center justify-center max-h-60 overflow-hidden cursor-zoom-in"
                >
                  <img src={reviewDirectItem.payment_screenshot_url} alt="PhonePe Proof" className="max-h-56 object-contain rounded-xl bg-white" />
                </div>
              </div>
            )}

            {reviewDirectItem.status === 'PENDING_ADMIN_APPROVAL' ? (
              <div className="space-y-3">
                <div>
                  <label className="block font-bold mb-1">Admin Verification Notes / Rejection Reason</label>
                  <input
                    type="text"
                    value={directNotes}
                    onChange={(e) => setDirectNotes(e.target.value)}
                    placeholder="Verified PhonePe payment / rejection reason..."
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
                  />
                </div>
                {confirmDirectApproveStep ? (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-2.5">
                    <p className="font-black text-amber-950">
                      Confirm Approval: Activate Level {reviewDirectItem.target_level} ({reviewDirectItem.plan_name}) for {reviewDirectItem.member_id} and execute Continuous L2–L7 Internal Level Upgrade Shopping Cash Commission ONLY (no Plan Referral Income)?
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button type="button" disabled={processing} onClick={() => setConfirmDirectApproveStep(false)} className="px-3.5 py-2 rounded-xl bg-white border border-cream-300 font-bold">
                        Cancel
                      </button>
                      <button
                        type="button"
                        data-testid="confirm-direct-upgrade-approve-btn"
                        disabled={processing}
                        onClick={handleApproveDirectUpgrade}
                        className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black"
                      >
                        {processing ? 'Approving...' : 'Yes, Approve & Activate Level'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-cream-200">
                    <button
                      type="button"
                      data-testid="reject-direct-upgrade-btn"
                      disabled={processing}
                      onClick={handleRejectDirectUpgrade}
                      className="px-4 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-800 font-black"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      data-testid="request-direct-upgrade-approve-btn"
                      disabled={processing}
                      onClick={() => setConfirmDirectApproveStep(true)}
                      className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black"
                    >
                      Approve Direct Upgrade
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200 text-center font-bold text-darkbrown-800">
                Status: <strong>{reviewDirectItem.status}</strong> {reviewDirectItem.reviewed_by ? `• Reviewed by ${reviewDirectItem.reviewed_by}` : ''}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Explicit Confirmation Review Modal with Full-Screen Screenshot Preview */}
      {reviewItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl border border-cream-300 max-w-xl w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h4 className="text-base font-black text-darkbrown-900">Membership Application Review — {reviewItem.plan_name}</h4>
                <p className="text-[11px] text-gray-500">Enrollment ID: {reviewItem.enrollment_id}</p>
              </div>
              <button type="button" onClick={() => { setReviewItem(null); setConfirmApproveStep(false); }} className="p-1.5 rounded-full hover:bg-cream-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
              <div>
                <span className="text-[10px] text-gray-500 block uppercase font-bold">Member ID</span>
                <strong className="font-mono text-amber-900 text-sm">{reviewItem.member_id}</strong>
              </div>
              <div>
                <span className="text-[10px] text-gray-500 block uppercase font-bold">Member Name</span>
                <strong className="text-darkbrown-900">{reviewItem.member_name || '—'}</strong>
              </div>
              <div>
                <span className="text-[10px] text-gray-500 block uppercase font-bold flex items-center gap-1">
                  <Phone className="w-3 h-3" /> Mobile Number
                </span>
                <strong className="font-mono text-darkbrown-900">{reviewItem.member_phone || '—'}</strong>
              </div>
              <div>
                <span className="text-[10px] text-gray-500 block uppercase font-bold">Selected Plan</span>
                <strong className="text-amber-900">{reviewItem.plan_name}</strong>
              </div>
              <div>
                <span className="text-[10px] text-gray-500 block uppercase font-bold">Payment Amount</span>
                <strong className="font-mono text-emerald-800 text-sm">₹{Number(reviewItem.joining_amount || 0).toLocaleString('en-IN')}</strong>
              </div>
              <div>
                <span className="text-[10px] text-gray-500 block uppercase font-bold">UTR Number</span>
                <strong className="font-mono text-darkbrown-900 break-all">{reviewItem.payment_utr || '—'}</strong>
              </div>
            </div>

            {reviewItem.payment_screenshot_url ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-darkbrown-800">Uploaded Payment Screenshot (Click for Full-Screen):</span>
                  <button
                    type="button"
                    data-testid="open-fullscreen-screenshot-btn"
                    onClick={() =>
                      setLightboxImage({
                        url: reviewItem.payment_screenshot_url,
                        title: `${reviewItem.plan_name} Payment Proof — ${reviewItem.member_id}`,
                        subtitle: `${reviewItem.member_name || ''} • Mobile: ${reviewItem.member_phone || '—'} • ₹${Number(reviewItem.joining_amount || 0).toLocaleString('en-IN')} • UTR: ${reviewItem.payment_utr || '—'}`,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 font-black text-[11px] inline-flex items-center gap-1"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Open Full-Screen Viewer</span>
                  </button>
                </div>
                <div
                  onClick={() =>
                    setLightboxImage({
                      url: reviewItem.payment_screenshot_url,
                      title: `${reviewItem.plan_name} Payment Proof — ${reviewItem.member_id}`,
                      subtitle: `${reviewItem.member_name || ''} • Mobile: ${reviewItem.member_phone || '—'} • ₹${Number(reviewItem.joining_amount || 0).toLocaleString('en-IN')} • UTR: ${reviewItem.payment_utr || '—'}`,
                    })
                  }
                  className="cursor-zoom-in rounded-2xl border-2 border-amber-200 hover:border-amber-500 bg-cream-50 p-2 text-center transition-all"
                >
                  <img
                    src={reviewItem.payment_screenshot_url}
                    alt="Uploaded payment proof preview"
                    className="max-h-56 rounded-xl mx-auto object-contain"
                  />
                  <span className="text-[10px] font-bold text-amber-800 block mt-1.5">
                    Click image to inspect in Full-Screen with Zoom In / Zoom Out
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                No payment screenshot uploaded with this application.
              </div>
            )}

            <div>
              <label className="block font-bold text-darkbrown-800 mb-1">Admin Verification Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Verified UTR in bank statement / rejection reason"
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>

            {reviewItem.enrollment_status !== 'ACTIVE' ? (
              confirmApproveStep ? (
                <div
                  data-testid="admin-approval-confirmation-box"
                  className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-400 space-y-3"
                >
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-black text-emerald-950 text-xs">
                        Final Approval Confirmation Required
                      </p>
                      <p className="text-[11px] text-emerald-900 mt-0.5">
                        Confirm that you verified <strong>UTR {reviewItem.payment_utr || '—'}</strong> and Payment Screenshot for{' '}
                        <strong>{reviewItem.member_name} ({reviewItem.member_id})</strong> —{' '}
                        <strong>{reviewItem.plan_name} (₹{Number(reviewItem.joining_amount || 0).toLocaleString('en-IN')})</strong>?
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => setConfirmApproveStep(false)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-gray-300 text-darkbrown-900 font-bold"
                    >
                      Go Back
                    </button>
                    <button
                      type="button"
                      data-testid="confirm-final-approve-btn"
                      disabled={processing}
                      onClick={handleApprove}
                      className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black flex items-center gap-1.5 shadow-sm"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{processing ? 'Activating...' : `Yes, Confirm & Activate ${reviewItem.plan_name}`}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-cream-200">
                  <button type="button" disabled={processing} onClick={handleReject} className="px-4 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-800 font-black">
                    Reject Payment
                  </button>
                  <button
                    type="button"
                    data-testid="request-approve-confirmation-btn"
                    disabled={processing}
                    onClick={() => setConfirmApproveStep(true)}
                    className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black flex items-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Approve {reviewItem.plan_name}</span>
                  </button>
                </div>
              )
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold text-center">
                Already Approved &amp; Active (Duplicate credit protected).
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full-Screen Zoomable Screenshot Viewer */}
      <AdminScreenshotLightbox
        imageUrl={lightboxImage?.url || null}
        title={lightboxImage?.title}
        subtitle={lightboxImage?.subtitle}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
};

// =============================================================================
// 2. UNIFIED 4-PLAN MEMBER DIRECTORY (PART 8.2)
// =============================================================================
export const MgAdminUnifiedMembers: React.FC<{ onViewMemberDetails?: (memberId: string) => void }> = ({
  onViewMemberDetails,
}) => {
  const { plans } = useActiveAdminPlans();
  const [selectedPlanId, setSelectedPlanId] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMembers = async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/mg/admin/unified-members?planId=${encodeURIComponent(selectedPlanId)}&search=${encodeURIComponent(search)}&_t=${Date.now()}`,
        { headers: getAdminAuthHeaders() }
      );
      const data = await res.json();
      if (data.success) setMembers(data.members || []);
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, [selectedPlanId]);

  return (
    <div className="space-y-4" data-testid="admin-unified-members">
      <AdminPlanSelectorBar plans={plans} selectedPlanId={selectedPlanId} onChange={setSelectedPlanId} label="Members Plan Filter" />

      <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-amber-600" />
              <span>Plan-Wise Member Management ({members.length})</span>
            </h3>
            <p className="text-[11px] text-gray-500">
              {selectedPlanId === 'ALL'
                ? 'Showing all members with their enrolled plans summary.'
                : 'Showing strictly members enrolled in the selected plan.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadMembers()}
                placeholder="Search Member ID, Name, Email..."
                className="pl-8 pr-3 py-2 rounded-xl border border-cream-300 text-xs"
              />
            </div>
            <button type="button" onClick={loadMembers} className="px-3 py-2 rounded-xl bg-darkbrown-900 text-amber-300 font-black">
              Search
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-cream-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-darkbrown-900 font-black">
              <tr>
                <th className="p-2.5">Member ID</th>
                <th className="p-2.5">Name / Contact</th>
                <th className="p-2.5">Plan(s)</th>
                <th className="p-2.5">Status / Level</th>
                <th className="p-2.5">3 Wallets (Cash / Coin / Ref)</th>
                {onViewMemberDetails && <th className="p-2.5 text-right">Details</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {loading ? (
                <tr><td colSpan={onViewMemberDetails ? 6 : 5} className="p-6 text-center text-gray-400">Loading members...</td></tr>
              ) : members.length === 0 ? (
                <tr><td colSpan={onViewMemberDetails ? 6 : 5} className="p-6 text-center text-gray-400">No members found for this plan.</td></tr>
              ) : (
                members.map((m, idx) => (
                  <tr key={`${m.member_id}-${m.enrollment_id || idx}`} className="hover:bg-cream-50">
                    <td className="p-2.5 font-mono font-black text-amber-800">{m.member_id}</td>
                    <td className="p-2.5">
                      <span className="font-bold text-darkbrown-900 block">{m.name}</span>
                      <span className="text-[10px] text-gray-500">{m.email} • {m.phone}</span>
                    </td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-bold text-[10px]">
                        {selectedPlanId === 'ALL' ? (m.enrolled_plans_summary || 'Registered') : m.plan_name}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <span className="font-black text-emerald-800 block">{m.plan_status}</span>
                      <span className="text-[10px] text-gray-500">Level {m.current_level || 1}</span>
                    </td>
                    <td className="p-2.5 font-mono text-[11px]">
                      ₹{Number(m.shopping_cash_balance || 0)} / {Number(m.mg_coin_balance || 0)} MG / ₹{Number(m.withdrawal_cash_balance || 0)}
                    </td>
                    {onViewMemberDetails && (
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onViewMemberDetails(m.member_id)}
                          className="px-2.5 py-1 rounded-lg bg-darkbrown-900 hover:bg-black text-amber-300 font-black text-[11px] inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Details</span>
                        </button>
                      </td>
                    )}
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
// 3. UNIFIED 4-PLAN LEVEL MANAGEMENT & SENIORITY QUEUE MANAGEMENT (PART 8.2 & 8.3)
// =============================================================================
export const MgAdminUnifiedLevelsAndSeniority: React.FC<{ mode: 'LEVELS' | 'SENIORITY' }> = ({ mode }) => {
  const { plans } = useActiveAdminPlans();
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [levels, setLevels] = useState<any[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [slots, setSlots] = useState<any[]>([]);
  const [planInfo, setPlanInfo] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedPlanId && plans.length > 0) {
      setSelectedPlanId(plans[0].plan_id);
    }
  }, [plans]);

  const loadData = async () => {
    if (!selectedPlanId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/mg/admin/unified-seniority?planId=${encodeURIComponent(selectedPlanId)}&level=${selectedLevel}&_t=${Date.now()}`,
        { headers: getAdminAuthHeaders() }
      );
      const data = await res.json();
      if (data.success) {
        setPlanInfo(data.plan);
        setLevels(data.levels || []);
        setQueue(data.queue || []);
        setSlots(data.slots || []);
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedPlanId, selectedLevel]);

  const handleSaveLevel = async (lvl: any) => {
    setNotice(null);
    try {
      const res = await fetch(`/api/mg/admin/plans/${encodeURIComponent(selectedPlanId)}/levels/${lvl.level_number}`, {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          name: lvl.name,
          upgrade_amount: Number(lvl.upgrade_amount || 0),
          shopping_cash_percent: Number(lvl.shopping_cash_percent || 0),
          shopping_cash_amount: Number(lvl.shopping_cash_amount || 0),
          mg_coin_percent: Number(lvl.mg_coin_percent || 0),
          mg_coin_amount: Number(lvl.mg_coin_amount || 0),
          level_incentive_percent: Number(lvl.level_incentive_percent || 0),
          incentive_amount_per_slot: Number(lvl.incentive_amount_per_slot || 0),
          round_total_incentive: Number(lvl.round_total_incentive || 0),
          required_qualifying_count: Number(lvl.required_qualifying_count || 5),
          max_slots_per_member: Number(lvl.max_slots_per_member || 5),
          referral_qualification_required: Number(lvl.referral_qualification_required ?? lvl.level_number * 3),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Level update failed');
      setNotice({ type: 'success', text: `Saved ${planInfo?.plan_name} Level ${lvl.level_number} rules & benefits (other plans completely untouched).` });
      loadData();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="space-y-4" data-testid={mode === 'LEVELS' ? 'admin-unified-levels' : 'admin-unified-seniority'}>
      <AdminPlanSelectorBar
        plans={plans}
        selectedPlanId={selectedPlanId}
        onChange={(pid) => { setSelectedPlanId(pid); setSelectedLevel(1); }}
        includeAll={false}
        label={mode === 'LEVELS' ? 'Level Rules Plan' : 'Seniority Queue Plan'}
      />

      {notice && (
        <div className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${notice.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-red-50 border-red-300 text-red-900'}`}>
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {mode === 'LEVELS' ? (
        <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-cream-200 pb-3">
            <div>
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <Layers className="w-5 h-5 text-amber-600" />
                <span>{planInfo?.plan_name || 'Selected Plan'} — Level 1 to Level 7 Configuration</span>
              </h3>
              <p className="text-[11px] text-gray-500">Isolated per plan. Editing here modifies ONLY {planInfo?.plan_name}.</p>
            </div>
            <button type="button" onClick={loadData} className="p-2 rounded-xl bg-cream-100 hover:bg-cream-200">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-cream-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 text-darkbrown-900 font-black">
                <tr>
                  <th className="p-2.5">Level</th>
                  <th className="p-2.5">Upgrade Amt (₹)</th>
                  <th className="p-2.5">Shop Cash (% / ₹)</th>
                  <th className="p-2.5">MG Coin (% / Qty)</th>
                  <th className="p-2.5">Round Incentive (% / Slot ₹ / Total ₹)</th>
                  <th className="p-2.5">Slots / Req</th>
                  <th className="p-2.5">Req Referrals</th>
                  <th className="p-2.5">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {levels.map((lvl, idx) => (
                  <tr key={lvl.level_number} data-testid={`admin-plan-level-row-${lvl.level_number}`}>
                    <td className="p-2 font-black text-darkbrown-900 whitespace-nowrap">
                      <div>{lvl.name || `Level ${lvl.level_number}`}</div>
                      <span className="text-[10px] text-gray-500 font-mono">L{lvl.level_number}</span>
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={0}
                        data-testid={`lvl-${lvl.level_number}-upgrade-amt`}
                        value={lvl.upgrade_amount ?? 0}
                        onChange={(e) => {
                          const copy = [...levels]; copy[idx] = { ...lvl, upgrade_amount: Number(e.target.value) }; setLevels(copy);
                        }}
                        className="w-24 px-2 py-1 rounded-lg border border-cream-300 font-mono font-bold"
                      />
                    </td>
                    <td className="p-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          placeholder="%"
                          title="Shopping Cash %"
                          data-testid={`lvl-${lvl.level_number}-sc-pct`}
                          value={lvl.shopping_cash_percent ?? 0}
                          onChange={(e) => {
                            const copy = [...levels]; copy[idx] = { ...lvl, shopping_cash_percent: Number(e.target.value) }; setLevels(copy);
                          }}
                          className="w-14 px-1.5 py-1 rounded-lg border border-cream-300 font-mono text-[11px]"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="₹"
                          title="Shopping Cash Fixed Amount (₹)"
                          data-testid={`lvl-${lvl.level_number}-sc-amt`}
                          value={lvl.shopping_cash_amount ?? 0}
                          onChange={(e) => {
                            const copy = [...levels]; copy[idx] = { ...lvl, shopping_cash_amount: Number(e.target.value) }; setLevels(copy);
                          }}
                          className="w-20 px-1.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50/40 font-mono font-bold text-[11px]"
                        />
                      </div>
                      <span className="text-[9px] text-gray-500 block mt-0.5">% | Fixed ₹</span>
                    </td>
                    <td className="p-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          placeholder="%"
                          title="MG Coin %"
                          data-testid={`lvl-${lvl.level_number}-mc-pct`}
                          value={lvl.mg_coin_percent ?? 0}
                          onChange={(e) => {
                            const copy = [...levels]; copy[idx] = { ...lvl, mg_coin_percent: Number(e.target.value) }; setLevels(copy);
                          }}
                          className="w-14 px-1.5 py-1 rounded-lg border border-cream-300 font-mono text-[11px]"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Coins"
                          title="MG Coin Fixed Quantity"
                          data-testid={`lvl-${lvl.level_number}-mc-amt`}
                          value={lvl.mg_coin_amount ?? 0}
                          onChange={(e) => {
                            const copy = [...levels]; copy[idx] = { ...lvl, mg_coin_amount: Number(e.target.value) }; setLevels(copy);
                          }}
                          className="w-20 px-1.5 py-1 rounded-lg border border-amber-300 bg-amber-50/40 font-mono font-bold text-[11px]"
                        />
                      </div>
                      <span className="text-[9px] text-gray-500 block mt-0.5">% | Fixed MG</span>
                    </td>
                    <td className="p-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          placeholder="%"
                          title="Level Incentive %"
                          value={lvl.level_incentive_percent ?? 0}
                          onChange={(e) => {
                            const copy = [...levels]; copy[idx] = { ...lvl, level_incentive_percent: Number(e.target.value) }; setLevels(copy);
                          }}
                          className="w-14 px-1.5 py-1 rounded-lg border border-cream-300 font-mono text-[11px]"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Slot ₹"
                          title="Incentive per Slot (₹)"
                          value={lvl.incentive_amount_per_slot ?? 0}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            const copy = [...levels];
                            copy[idx] = {
                              ...lvl,
                              incentive_amount_per_slot: val,
                              round_total_incentive: val * Number(lvl.max_slots_per_member || 5),
                            };
                            setLevels(copy);
                          }}
                          className="w-20 px-1.5 py-1 rounded-lg border border-cream-300 font-mono font-bold text-[11px]"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Round ₹"
                          title="Total Round Incentive (₹)"
                          data-testid={`lvl-${lvl.level_number}-round-inc`}
                          value={lvl.round_total_incentive ?? lvl.total_level_incentive ?? 0}
                          onChange={(e) => {
                            const copy = [...levels]; copy[idx] = { ...lvl, round_total_incentive: Number(e.target.value) }; setLevels(copy);
                          }}
                          className="w-24 px-1.5 py-1 rounded-lg border border-blue-300 bg-blue-50/40 font-mono font-bold text-[11px]"
                        />
                      </div>
                      <span className="text-[9px] text-gray-500 block mt-0.5">% | Slot ₹ | Round Total ₹</span>
                    </td>
                    <td className="p-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          title="Max Slots"
                          value={lvl.max_slots_per_member ?? 5}
                          onChange={(e) => {
                            const ms = Number(e.target.value);
                            const copy = [...levels];
                            copy[idx] = {
                              ...lvl,
                              max_slots_per_member: ms,
                              round_total_incentive: ms * Number(lvl.incentive_amount_per_slot || 0),
                            };
                            setLevels(copy);
                          }}
                          className="w-12 px-1.5 py-1 rounded-lg border border-cream-300 font-mono font-bold"
                        />
                        <input
                          type="number"
                          min={1}
                          title="Qualifying Count per Slot"
                          value={lvl.required_qualifying_count ?? 5}
                          onChange={(e) => {
                            const copy = [...levels]; copy[idx] = { ...lvl, required_qualifying_count: Number(e.target.value) }; setLevels(copy);
                          }}
                          className="w-12 px-1.5 py-1 rounded-lg border border-cream-300 font-mono"
                        />
                      </div>
                      <span className="text-[9px] text-gray-500 block mt-0.5">Slots | Cnt</span>
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={0}
                        title="Required Active Direct Referrals for this Level (applies to all 5 slots)"
                        value={lvl.referral_qualification_required ?? lvl.level_number * 3}
                        onChange={(e) => {
                          const copy = [...levels]; copy[idx] = { ...lvl, referral_qualification_required: Number(e.target.value) }; setLevels(copy);
                        }}
                        className="w-14 px-2 py-1 rounded-lg border border-cream-300 font-mono font-bold"
                      />
                    </td>
                    <td className="p-2">
                      <button
                        type="button"
                        data-testid={`save-level-${lvl.level_number}-btn`}
                        onClick={() => handleSaveLevel(lvl)}
                        className="px-3 py-1.5 rounded-lg bg-magizh-800 hover:bg-magizh-900 text-white font-black"
                      >
                        Save
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
            <div>
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-amber-600" />
                <span>{planInfo?.plan_name || 'Selected Plan'} — Admin Seniority Queue &amp; Slot Tracking</span>
              </h3>
              <p className="text-[11px] text-gray-500">
                Admin-only authoritative seniority order for {planInfo?.plan_name} (strictly hidden from customer pages).
              </p>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto">
              {[1, 2, 3, 4, 5, 6, 7].map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setSelectedLevel(l)}
                  className={`px-2.5 py-1.5 rounded-xl font-black border ${selectedLevel === l ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900' : 'bg-cream-50 text-darkbrown-800 border-cream-200'}`}
                >
                  L{l}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-cream-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 text-darkbrown-900 font-black">
                <tr>
                  <th className="p-2.5">Admin Seniority #</th>
                  <th className="p-2.5">Member</th>
                  <th className="p-2.5">Plan</th>
                  <th className="p-2.5">Slots Earned</th>
                  <th className="p-2.5">Activation Counter</th>
                  <th className="p-2.5">Queue Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {loading ? (
                  <tr><td colSpan={6} className="p-6 text-center text-gray-400">Loading seniority queue...</td></tr>
                ) : queue.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-gray-400">No members in {planInfo?.plan_name} Level {selectedLevel} queue yet.</td></tr>
                ) : (
                  queue.map((q) => (
                    <tr key={q.queue_id} className="hover:bg-cream-50">
                      <td className="p-2.5 font-mono font-black text-amber-800">
                        #{q.seniority_number} {q.is_active_head === 1 ? '⭐ Head' : ''}
                      </td>
                      <td className="p-2.5">
                        <span className="font-mono font-bold text-darkbrown-900 block">{q.member_id}</span>
                        <span className="text-[10px] text-gray-500">{q.member_name}</span>
                      </td>
                      <td className="p-2.5 font-bold">{planInfo?.plan_name}</td>
                      <td className="p-2.5 font-black">{q.active_slots_earned}</td>
                      <td className="p-2.5 font-mono">{q.current_slot_progress}</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">{q.queue_status}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {slots.length > 0 && (
            <div className="pt-2 border-t border-cream-200 space-y-2">
              <h4 className="font-black text-darkbrown-900">{planInfo?.plan_name} Level {selectedLevel} Opened Slots ({slots.length})</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {slots.slice(0, 9).map((s) => (
                  <div key={s.slot_id} className="p-2.5 rounded-xl bg-cream-50 border border-cream-200 flex justify-between">
                    <div>
                      <span className="font-mono font-bold block">{s.member_id} • Slot #{s.slot_number}</span>
                      <span className="text-[10px] text-gray-500">{s.admin_review_status} / {s.payment_status}</span>
                    </div>
                    <span className="font-mono font-black text-emerald-700">₹{Number(s.incentive_amount || 0).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// =============================================================================
// 4. ORGANIZED PLAN-WISE 5-LEVEL INCENTIVE & COMMISSION MANAGEMENT (PART 7 & 8.4)
// =============================================================================
export const MgAdminUnifiedIncentivesAndFiveLevel: React.FC = () => {
  const { plans } = useActiveAdminPlans();
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [cfg, setCfg] = useState<any | null>(null);
  const [txns, setTxns] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);
  const [globalConfigs, setGlobalConfigs] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedPlanId && plans.length > 0) setSelectedPlanId(plans[0].plan_id);
  }, [plans]);

  const loadPlanIncentive = async () => {
    if (!selectedPlanId) return;
    try {
      const [pRes, gRes] = await Promise.all([
        fetch(`/api/mg/admin/plans/${encodeURIComponent(selectedPlanId)}/incentive-config?_t=${Date.now()}`, { headers: getAdminAuthHeaders() }),
        fetch('/api/mg/admin/commissions/config', { headers: getAdminAuthHeaders() }),
      ]);
      const pData = await pRes.json();
      const gData = await gRes.json();
      if (pData.success) {
        setCfg(pData.config);
        setTxns(pData.transactions || []);
        setAudits(pData.auditLogs || []);
      }
      if (gData.success && Array.isArray(gData.configs)) {
        setGlobalConfigs(gData.configs);
      }
    } catch (_) {}
  };

  useEffect(() => {
    loadPlanIncentive();
  }, [selectedPlanId]);

  const handleSavePlanConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg || !selectedPlanId) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/mg/admin/plans/${encodeURIComponent(selectedPlanId)}/incentive-config`, {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(cfg),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Save failed');
      setCfg(data.config);
      setNotice({ type: 'success', text: data.message });
      loadPlanIncentive();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGlobalCommission = async (c: any) => {
    setNotice(null);
    try {
      const res = await fetch(`/api/mg/admin/commissions/config/${encodeURIComponent(c.config_type)}`, {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(c),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Commission update failed');
      setNotice({ type: 'success', text: `Saved 5-Level ${c.config_type} commission rates.` });
      loadPlanIncentive();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="space-y-5" data-testid="admin-unified-incentives">
      <AdminPlanSelectorBar plans={plans} selectedPlanId={selectedPlanId} onChange={setSelectedPlanId} includeAll={false} label="Incentive Config Plan" />

      {notice && (
        <div className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${notice.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-red-50 border-red-300 text-red-900'}`}>
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {cfg && (
        <form onSubmit={handleSavePlanConfig} className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
            <div>
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <Percent className="w-5 h-5 text-emerald-700" />
                <span>Section 1: {cfg.plan_name} — Plan Referral Commission (U1–U5 → Withdrawal Cash)</span>
              </h3>
              <p className="text-[11px] text-gray-500">
                Changes affect ONLY {cfg.plan_name}. Elite &amp; all Plan payouts stay at their saved DB values until an authorized Admin updates them here. Strictly separate from Level Upgrade Shopping Cash Commission below.
              </p>
            </div>
            <label className="flex items-center gap-2 font-black text-darkbrown-900 cursor-pointer" data-testid="plan-payout-enabled-toggle">
              <input type="checkbox" checked={Boolean(cfg.payout_enabled)} onChange={(e) => setCfg({ ...cfg, payout_enabled: e.target.checked })} />
              <span>{cfg.plan_name} Payouts Enabled ({cfg.payout_enabled ? 'ON' : 'OFF'})</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            {[1, 2, 3, 4, 5].map((lvl) => (
              <div key={lvl} className={`p-3 rounded-2xl border space-y-2 ${lvl === 5 ? 'bg-gray-50 border-gray-300' : 'bg-cream-50 border-cream-200'}`}>
                <div className="flex items-center justify-between">
                  <span className="font-black text-darkbrown-900">Upline U{lvl}</span>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(cfg[`l${lvl}_enabled`])}
                      onChange={(e) => setCfg({ ...cfg, [`l${lvl}_enabled`]: e.target.checked })}
                    />
                    <span className="text-[10px] font-bold">{cfg[`l${lvl}_enabled`] ? 'ON' : 'OFF'}</span>
                  </label>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500">Flat Amount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={Number(cfg[`l${lvl}_amount`] ?? 0)}
                    onChange={(e) => setCfg({ ...cfg, [`l${lvl}_amount`]: Number(e.target.value) || 0 })}
                    className="w-full px-2 py-1.5 rounded-lg border border-cream-300 bg-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500">U{lvl} Rate (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={50}
                    value={Number(cfg[`l${lvl}_percent`] ?? 0)}
                    onChange={(e) => setCfg({ ...cfg, [`l${lvl}_percent`]: Number(e.target.value) || 0 })}
                    className="w-full px-2 py-1.5 rounded-lg border border-cream-300 bg-white font-mono font-bold"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-cream-200">
            <span className="text-[11px] font-bold text-gray-600">
              Active Total: {cfg.active_total_percent}% / Max Cap: {cfg.max_total_percent}%
            </span>
            <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white font-black flex items-center gap-1.5">
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : `Save ${cfg.plan_name} Referral Commission Config`}</span>
            </button>
          </div>
        </form>
      )}

      {/* Section 2: Strictly Separate Global 5-Upline Policies (Internal Level Upgrade Shopping Cash & Product Purchase MG Coins) */}
      <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-4 text-xs" data-testid="admin-separate-upgrade-commission-section">
        <div>
          <h3 className="text-sm font-black text-darkbrown-900">
            Section 2: Internal Level Upgrade Shopping Cash Commission &amp; Product Purchase Policies (U1–U5)
          </h3>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Maintained strictly separately from Plan Referral Commission above. Internal Level Upgrades (L2–L7) apply Continuous U1–U5 Eligibility Stop Rules and credit Shopping Cash.
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {globalConfigs.map((gc, idx) => (
            <div key={gc.config_type} className="p-4 rounded-2xl bg-cream-50 border border-cream-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-darkbrown-900 block">
                    {gc.config_type === 'LEVEL_UPGRADE_SHOPPING_CASH'
                      ? 'Internal Level Upgrade Shopping Cash Commission (U1–U5)'
                      : gc.config_type.replace(/_/g, ' ')}
                  </strong>
                  <span className="text-[10px] text-gray-500">
                    Destination: <strong>{gc.destination_wallet}</strong> • Base: {gc.calculation_base_policy}
                  </span>
                </div>
                <label className="flex items-center gap-1.5 text-[11px] font-black cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(gc.policy_approved)}
                    onChange={(e) => {
                      const copy = [...globalConfigs];
                      copy[idx] = { ...gc, policy_approved: e.target.checked };
                      setGlobalConfigs(copy);
                    }}
                  />
                  <span className={`px-2 py-0.5 rounded-full text-[10px] ${gc.policy_approved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {gc.policy_approved ? 'Policy Active' : 'Paused'}
                  </span>
                </label>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((l) => (
                  <div key={l} className="space-y-1">
                    <label className="text-[10px] font-bold block">U{l} (%)</label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={50}
                      value={Number(gc[`l${l}_percent`] ?? 0)}
                      onChange={(e) => {
                        const copy = [...globalConfigs];
                        copy[idx] = { ...gc, [`l${l}_percent`]: Number(e.target.value) || 0 };
                        setGlobalConfigs(copy);
                      }}
                      className="w-full px-2 py-1 rounded-lg border border-cream-300 bg-white font-mono font-bold"
                    />
                    <label className="flex items-center gap-1 text-[10px]">
                      <input
                        type="checkbox"
                        checked={Boolean(gc[`l${l}_enabled`])}
                        onChange={(e) => {
                          const copy = [...globalConfigs];
                          copy[idx] = { ...gc, [`l${l}_enabled`]: e.target.checked };
                          setGlobalConfigs(copy);
                        }}
                      />
                      <span>{gc[`l${l}_enabled`] ? 'ON' : 'OFF'}</span>
                    </label>
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => handleSaveGlobalCommission(gc)} className="px-4 py-1.5 rounded-xl bg-darkbrown-900 text-amber-300 font-black">
                Save {gc.config_type === 'PRODUCT_PURCHASE_MG_COIN' ? 'Purchase' : 'Level Upgrade Shopping Cash'} U1–U5 Rates
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Plan-Specific Transaction & Audit History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div className="bg-white rounded-3xl border border-cream-200 p-4 space-y-2">
          <h4 className="font-black text-darkbrown-900">{cfg?.plan_name} 5-Level Incentive Transactions ({txns.length})</h4>
          <div className="max-h-48 overflow-y-auto space-y-1.5">
            {txns.length === 0 ? <p className="text-gray-400 text-center py-4">No transactions for this plan yet.</p> : txns.slice(0, 20).map((t) => (
              <div key={t.ledger_id} className="p-2 rounded-xl bg-cream-50 border border-cream-200 flex justify-between">
                <span>L{t.referral_level} • {t.source_member_id} &rarr; <strong>{t.beneficiary_member_id}</strong></span>
                <span className="font-mono font-bold text-emerald-700">₹{Number(t.commission_amount || 0)} ({t.commission_status})</span>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-white rounded-3xl border border-cream-200 p-4 space-y-2">
          <h4 className="font-black text-darkbrown-900">{cfg?.plan_name} Configuration Audit History ({audits.length})</h4>
          <div className="max-h-48 overflow-y-auto space-y-1.5">
            {audits.length === 0 ? <p className="text-gray-400 text-center py-4">No configuration edits recorded yet.</p> : audits.map((a) => (
              <div key={a.audit_id} className="p-2 rounded-xl bg-cream-50 border border-cream-200">
                <span className="font-bold text-darkbrown-900 block">{a.reason}</span>
                <span className="text-[10px] text-gray-500">By {a.admin_id} • {new Date(a.created_at).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// 5. UNIFIED 4-PLAN WITHDRAWALS & PLAN-WISE REPORTS (PART 8.2)
// =============================================================================
export const MgAdminUnifiedWithdrawals: React.FC<{
  onReviewPayout?: (req: any) => void;
  onViewMemberDetails?: (memberId: string) => void;
}> = ({ onReviewPayout, onViewMemberDetails }) => {
  const { plans } = useActiveAdminPlans();
  const [selectedPlanId, setSelectedPlanId] = useState<string>('ALL');
  const [centralRequests, setCentralRequests] = useState<any[]>([]);
  const [planRequests, setPlanRequests] = useState<any[]>([]);
  const [legacyRequests, setLegacyRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCentralReq, setActiveCentralReq] = useState<any | null>(null);
  const [centralUtr, setCentralUtr] = useState('');
  const [centralRemarks, setCentralRemarks] = useState('');
  const [centralProcessing, setCentralProcessing] = useState(false);
  const [centralNotice, setCentralNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // V6.4 Admin Central Withdrawal Methods Configuration State
  const [wdCfg, setWdCfg] = useState({
    shoppingCashBonusPercent: 20,
    bankSplitPercent: 70,
    shoppingCashSplitPercent: 30,
    option1Enabled: true,
    option2Enabled: true,
    minWithdrawalAmount: 1000,
    autoApproveEnabled: false,
  });
  const [wdCfgReason, setWdCfgReason] = useState('');
  const [savingWdCfg, setSavingWdCfg] = useState(false);
  const [wdCfgNotice, setWdCfgNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadWithdrawals = async () => {
    setLoading(true);
    try {
      const [uRes, cRes, cfgRes] = await Promise.all([
        fetch(`/api/mg/admin/unified-withdrawals?planId=${encodeURIComponent(selectedPlanId)}&_t=${Date.now()}`, {
          headers: getAdminAuthHeaders(),
        }).then((r) => r.json()),
        fetch(`/api/mg/admin/central-withdrawals?_t=${Date.now()}`, {
          headers: getAdminAuthHeaders(),
        }).then((r) => r.json()),
        fetch(`/api/mg/admin/withdrawal-config?_t=${Date.now()}`, {
          headers: getAdminAuthHeaders(),
        }).then((r) => r.json()),
      ]);
      if (uRes.success) {
        setPlanRequests(uRes.planRequests || []);
        setLegacyRequests(uRes.legacyRequests || []);
      }
      if (cRes.success) {
        setCentralRequests(cRes.requests || []);
      }
      if (cfgRes.success && cfgRes.config) {
        setWdCfg({
          shoppingCashBonusPercent: Number(cfgRes.config.shoppingCashBonusPercent ?? 20),
          bankSplitPercent: Number(cfgRes.config.bankSplitPercent ?? 70),
          shoppingCashSplitPercent: Number(cfgRes.config.shoppingCashSplitPercent ?? 30),
          option1Enabled: Boolean(cfgRes.config.option1Enabled),
          option2Enabled: Boolean(cfgRes.config.option2Enabled),
          minWithdrawalAmount: Number(cfgRes.config.minWithdrawalAmount ?? 1000),
          autoApproveEnabled: Boolean(cfgRes.config.autoApproveEnabled),
        });
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  const handleSaveWithdrawalConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWdCfg(true);
    setWdCfgNotice(null);
    try {
      const res = await fetch('/api/mg/admin/withdrawal-config', {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          ...wdCfg,
          reason: wdCfgReason.trim() || 'Admin Central Withdrawal Methods Configuration Update',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not save withdrawal configuration.');
      setWdCfgNotice({ type: 'success', text: data.message || 'Central withdrawal settings saved! Applies to new transactions only.' });
      setWdCfgReason('');
    } catch (err: any) {
      setWdCfgNotice({ type: 'error', text: err.message });
    } finally {
      setSavingWdCfg(false);
    }
  };

  useEffect(() => {
    loadWithdrawals();
  }, [selectedPlanId]);

  const handleCentralAction = async (requestCode: string, action: 'APPROVE' | 'PAY' | 'REJECT' | 'CANCEL') => {
    setCentralProcessing(true);
    setCentralNotice(null);
    try {
      const res = await fetch(`/api/mg/admin/central-withdrawals/${encodeURIComponent(requestCode)}/action`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          action,
          paymentUtr: centralUtr.trim(),
          remarks: centralRemarks.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Action failed');
      setCentralNotice({
        type: 'success',
        text:
          action === 'PAY'
            ? `Marked ${requestCode} PAID (UTR: ${centralUtr.trim()}). Recorded in Paid History!`
            : action === 'REJECT' || action === 'CANCEL'
            ? `Request ${requestCode} ${action === 'CANCEL' ? 'CANCELLED' : 'REJECTED'} — exact withdrawal amount restored to Member Available Balance!`
            : `Approved ${requestCode} for bank transfer.`,
      });
      setActiveCentralReq(null);
      setCentralUtr('');
      setCentralRemarks('');
      loadWithdrawals();
    } catch (err: any) {
      setCentralNotice({ type: 'error', text: err.message });
    } finally {
      setCentralProcessing(false);
    }
  };

  const combined = [...planRequests, ...legacyRequests];

  return (
    <div className="space-y-5" data-testid="admin-unified-withdrawals">
      {centralNotice && (
        <div className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${centralNotice.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-red-50 border-red-300 text-red-900'}`}>
          {centralNotice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{centralNotice.text}</span>
        </div>
      )}

      {/* V6.4 ADMIN CENTRAL WITHDRAWAL METHODS CONFIGURATION (APPLIES TO NEW TRANSACTIONS ONLY) */}
      <form
        onSubmit={handleSaveWithdrawalConfig}
        data-testid="admin-withdrawal-config-panel"
        className="bg-white rounded-3xl border-2 border-amber-200 p-5 shadow-sm space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 pb-3">
          <div>
            <h3 className="text-base font-black text-darkbrown-900">
              Central Withdrawal Methods Configuration (Option 1 &amp; Option 2)
            </h3>
            <p className="text-[11px] text-gray-500">
              Configure Shopping Cash Conversion Bonus %, Bank + Shopping Cash Split % (must total 100%), and method availability. Changes apply only to new transactions — historical records remain untouched.
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-black ${
              Math.abs(wdCfg.bankSplitPercent + wdCfg.shoppingCashSplitPercent - 100) < 0.001
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-red-100 text-red-900'
            }`}
          >
            Option 2 Split Sum: {Math.round((wdCfg.bankSplitPercent + wdCfg.shoppingCashSplitPercent) * 100) / 100}% (Must = 100%)
          </span>
        </div>

        {wdCfgNotice && (
          <div className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${wdCfgNotice.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-red-50 border-red-300 text-red-900'}`}>
            {wdCfgNotice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{wdCfgNotice.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1">
            <label className="block font-black text-emerald-950">Option 1: Shopping Cash Bonus %</label>
            <input
              type="number"
              step="0.5"
              min="0"
              max="500"
              data-testid="cfg-bonus-percent"
              value={wdCfg.shoppingCashBonusPercent}
              onChange={(e) => setWdCfg((p) => ({ ...p, shoppingCashBonusPercent: Number(e.target.value) }))}
              className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white font-mono font-black text-sm"
            />
            <span className="text-[10px] text-emerald-800 block">
              Example: ₹1,000 → ₹{(1000 * (1 + (wdCfg.shoppingCashBonusPercent || 0) / 100)).toLocaleString('en-IN')} Shopping Cash
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-1">
            <label className="block font-black text-blue-950">Option 2: Bank Withdrawal %</label>
            <input
              type="number"
              step="0.5"
              min="0"
              max="100"
              data-testid="cfg-bank-split-percent"
              value={wdCfg.bankSplitPercent}
              onChange={(e) => setWdCfg((p) => ({ ...p, bankSplitPercent: Number(e.target.value) }))}
              className="w-full px-3 py-2 rounded-xl border border-blue-300 bg-white font-mono font-black text-sm"
            />
            <span className="text-[10px] text-blue-800 block">
              Example: ₹1,000 → ₹{Math.round(1000 * ((wdCfg.bankSplitPercent || 0) / 100)).toLocaleString('en-IN')} Bank Payout
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1">
            <label className="block font-black text-amber-950">Option 2: Shopping Cash Split %</label>
            <input
              type="number"
              step="0.5"
              min="0"
              max="100"
              data-testid="cfg-sc-split-percent"
              value={wdCfg.shoppingCashSplitPercent}
              onChange={(e) => setWdCfg((p) => ({ ...p, shoppingCashSplitPercent: Number(e.target.value) }))}
              className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white font-mono font-black text-sm"
            />
            <span className="text-[10px] text-amber-800 block">
              Example: ₹1,000 → ₹{Math.round(1000 * ((wdCfg.shoppingCashSplitPercent || 0) / 100)).toLocaleString('en-IN')} Shopping Cash
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-1">
            <label className="block font-black text-darkbrown-900">Minimum Withdrawal (₹)</label>
            <input
              type="number"
              step="50"
              min="1"
              data-testid="cfg-min-withdrawal"
              value={wdCfg.minWithdrawalAmount}
              onChange={(e) => setWdCfg((p) => ({ ...p, minWithdrawalAmount: Number(e.target.value) }))}
              className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white font-mono font-black text-sm"
            />
            <span className="text-[10px] text-gray-500 block">Applies to Option 1 &amp; Option 2</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 font-bold text-darkbrown-900 cursor-pointer">
              <input
                type="checkbox"
                checked={wdCfg.option1Enabled}
                onChange={(e) => setWdCfg((p) => ({ ...p, option1Enabled: e.target.checked }))}
                className="w-4 h-4 accent-emerald-700"
              />
              <span>Enable Option 1 (Shopping Cash Conversion)</span>
            </label>
            <label className="inline-flex items-center gap-2 font-bold text-darkbrown-900 cursor-pointer">
              <input
                type="checkbox"
                checked={wdCfg.option2Enabled}
                onChange={(e) => setWdCfg((p) => ({ ...p, option2Enabled: e.target.checked }))}
                className="w-4 h-4 accent-blue-700"
              />
              <span>Enable Option 2 (Bank + Shopping Cash Split)</span>
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={wdCfgReason}
              onChange={(e) => setWdCfgReason(e.target.value)}
              placeholder="Audit reason (optional)"
              className="px-3 py-2 rounded-xl border border-cream-300 bg-cream-50 text-xs w-48"
            />
            <button
              type="submit"
              data-testid="save-withdrawal-config-btn"
              disabled={savingWdCfg}
              className="px-4 py-2 rounded-xl bg-darkbrown-900 hover:bg-black text-amber-300 font-black text-xs"
            >
              {savingWdCfg ? 'Saving...' : 'Save Withdrawal Settings'}
            </button>
          </div>
        </div>
        <ActionFeedback
          testId="admin-wd-config-inline-feedback"
          feedback={wdCfgNotice ? { status: wdCfgNotice.type, message: wdCfgNotice.text } : null}
          onDismiss={() => setWdCfgNotice(null)}
        />
      </form>

      {/* V6.4 CENTRAL MAIN WITHDRAWAL REQUESTS */}
      <div className="bg-white rounded-3xl border-2 border-emerald-200 p-5 shadow-sm space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-cream-200 pb-3">
          <div>
            <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
              <Banknote className="w-5 h-5 text-emerald-700" />
              <span>Central Main Withdrawal Requests ({centralRequests.length})</span>
            </h3>
            <p className="text-[11px] text-gray-500">
              Option 1 (Shopping Cash Conversion) &amp; Option 2 (Bank Payout + Shopping Cash Split). Bank transfers require Admin Approval and actual Bank UTR confirmation before marking PAID.
            </p>
          </div>
          <button type="button" onClick={loadWithdrawals} className="p-2 rounded-xl bg-cream-100 hover:bg-cream-200">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-cream-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-darkbrown-900 font-black">
              <tr>
                <th className="p-2.5">Request Code</th>
                <th className="p-2.5">Member</th>
                <th className="p-2.5">Method / Base</th>
                <th className="p-2.5">Shopping Cash Credit</th>
                <th className="p-2.5">Bank Payout Amt</th>
                <th className="p-2.5">Bank / UPI</th>
                <th className="p-2.5">Status / UTR</th>
                <th className="p-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {centralRequests.length === 0 ? (
                <tr><td colSpan={8} className="p-5 text-center text-gray-400">No Central Withdrawal requests submitted yet.</td></tr>
              ) : (
                centralRequests.map((r) => (
                  <tr key={r.request_code} className="hover:bg-cream-50">
                    <td className="p-2.5 font-mono font-black text-darkbrown-900">{r.request_code}</td>
                    <td className="p-2.5">
                      <span className="font-mono font-bold block">{r.member_id}</span>
                      <span className="text-[10px] text-gray-500">{r.member_name} • {r.member_phone}</span>
                    </td>
                    <td className="p-2.5 text-[11px] font-bold">
                      {r.withdrawal_method === 'SHOPPING_CASH_CONVERSION' ? (
                        <div>
                          <span className="text-emerald-800 block">Option 1: Shopping Cash (+{r.bonus_percent_applied}%)</span>
                          <span className="text-[10px] text-gray-500 font-mono">Base: ₹{Number(r.eligible_base_amount || 0).toLocaleString('en-IN')}</span>
                        </div>
                      ) : r.withdrawal_method === 'BANK_PLUS_SHOPPING_CASH' ? (
                        <div>
                          <span className="text-blue-800 block">Option 2: {r.bank_split_percent_applied}% Bank + {r.shopping_cash_split_percent_applied}% Shop Cash</span>
                          <span className="text-[10px] text-gray-500 font-mono">Base: ₹{Number(r.eligible_base_amount || 0).toLocaleString('en-IN')}</span>
                        </div>
                      ) : r.choice_type === 'OPTION_A_FULL_WITHDRAWAL' ? (
                        'Legacy: Full Withdrawal'
                      ) : r.choice_type === 'OPTION_B_NEXT_LEVEL_UPGRADE' ? (
                        `Legacy: Upgrade L${r.from_level}→L${r.to_level}`
                      ) : (
                        `Legacy: Upgrade + Withdraw`
                      )}
                    </td>
                    <td className="p-2.5 font-mono font-bold text-amber-800">
                      ₹{Number(r.shopping_cash_credit_amount || 0).toLocaleString('en-IN')}
                      {Number(r.bonus_amount || 0) > 0 && (
                        <span className="block text-[10px] text-emerald-700">(incl. +₹{Number(r.bonus_amount).toLocaleString('en-IN')} bonus)</span>
                      )}
                    </td>
                    <td className="p-2.5 font-mono font-black text-emerald-700">₹{Number(r.bank_payout_amount || r.withdrawal_amount || 0).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 text-[10px]">
                      {r.bank_account_number ? (
                        <div>
                          <div className="font-bold">{r.bank_account_holder} ({r.bank_name})</div>
                          <div className="font-mono">{r.bank_account_number} • {r.bank_ifsc}</div>
                          {r.upi_id && <div className="font-mono text-amber-800">UPI: {r.upi_id}</div>}
                        </div>
                      ) : '—'}
                    </td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        r.status === 'PAID' ? 'bg-emerald-100 text-emerald-800'
                          : r.status === 'REJECTED' || r.status === 'CANCELLED' ? 'bg-red-100 text-red-800'
                          : r.status === 'APPROVED' ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-900'
                      }`}>
                        {r.status}
                      </span>
                      {r.payment_utr && <div className="font-mono text-[10px] text-gray-600 mt-0.5">UTR: {r.payment_utr}</div>}
                    </td>
                    <td className="p-2.5 text-right whitespace-nowrap">
                      {(r.status === 'PENDING' || r.status === 'APPROVED') ? (
                        <button
                          type="button"
                          onClick={() => { setActiveCentralReq(r); setCentralUtr(''); setCentralRemarks(''); }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[11px]"
                        >
                          Manage Payout
                        </button>
                      ) : (
                        <span className="text-[10px] text-gray-400 font-bold">Settled</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Central Withdrawal Action Modal */}
      {activeCentralReq && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-cream-300 max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h4 className="text-base font-black text-darkbrown-900">Process Central Withdrawal — {activeCentralReq.request_code}</h4>
                <p className="text-[11px] text-gray-500">Member: {activeCentralReq.member_name} ({activeCentralReq.member_id})</p>
              </div>
              <button type="button" onClick={() => setActiveCentralReq(null)} className="p-1.5 rounded-full hover:bg-cream-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 p-3 rounded-2xl bg-cream-50 border border-cream-200">
              <div><span className="text-[10px] text-gray-500 block">Withdrawal Payout</span><strong className="font-mono text-base text-emerald-700">₹{Number(activeCentralReq.withdrawal_amount || 0).toLocaleString('en-IN')}</strong></div>
              <div><span className="text-[10px] text-gray-500 block">Account Holder</span><strong>{activeCentralReq.bank_account_holder || '—'}</strong></div>
              <div><span className="text-[10px] text-gray-500 block">Bank &amp; IFSC</span><strong className="font-mono">{activeCentralReq.bank_name} • {activeCentralReq.bank_ifsc}</strong></div>
              <div><span className="text-[10px] text-gray-500 block">Account / UPI</span><strong className="font-mono break-all">{activeCentralReq.bank_account_number} {activeCentralReq.upi_id ? `(${activeCentralReq.upi_id})` : ''}</strong></div>
            </div>

            <div className="space-y-2">
              <label className="block font-bold text-darkbrown-800">Bank Transfer UTR / Reference Number (required for Mark Paid)</label>
              <input
                type="text"
                value={centralUtr}
                onChange={(e) => setCentralUtr(e.target.value)}
                placeholder="Enter Bank UTR / IMPS / NEFT Reference"
                className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
              />
              <label className="block font-bold text-darkbrown-800">Admin Remarks</label>
              <input
                type="text"
                value={centralRemarks}
                onChange={(e) => setCentralRemarks(e.target.value)}
                placeholder="Payment note or rejection reason"
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-cream-200">
              <button
                type="button"
                disabled={centralProcessing}
                onClick={() => handleCentralAction(activeCentralReq.request_code, 'REJECT')}
                className="px-3.5 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-800 font-black"
              >
                Reject &amp; Refund Balance
              </button>
              {activeCentralReq.status === 'PENDING' && (
                <button
                  type="button"
                  disabled={centralProcessing}
                  onClick={() => handleCentralAction(activeCentralReq.request_code, 'APPROVE')}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black"
                >
                  Approve
                </button>
              )}
              <button
                type="button"
                disabled={centralProcessing || !centralUtr.trim()}
                onClick={() => handleCentralAction(activeCentralReq.request_code, 'PAY')}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-gray-300 text-white font-black"
              >
                {centralProcessing ? 'Saving...' : 'Mark Paid (UTR)'}
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminPlanSelectorBar plans={plans} selectedPlanId={selectedPlanId} onChange={setSelectedPlanId} label="Legacy Withdrawals Filter" />

      <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-4 text-xs">
        <div className="flex items-center justify-between border-b border-cream-200 pb-3">
          <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
            <Banknote className="w-5 h-5 text-emerald-700" />
            <span>Historical Plan-Wise Payout Records ({combined.length})</span>
          </h3>
          <button type="button" onClick={loadWithdrawals} className="p-2 rounded-xl bg-cream-100 hover:bg-cream-200">
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-cream-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-100 text-darkbrown-900 font-black">
              <tr>
                <th className="p-2.5">Plan Name</th>
                <th className="p-2.5">Request Code</th>
                <th className="p-2.5">Member</th>
                <th className="p-2.5">Level / Option</th>
                <th className="p-2.5">Amount</th>
                <th className="p-2.5">Status</th>
                {(onReviewPayout || onViewMemberDetails) && <th className="p-2.5 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {loading ? (
                <tr><td colSpan={onReviewPayout || onViewMemberDetails ? 7 : 6} className="p-6 text-center text-gray-400">Loading withdrawal requests...</td></tr>
              ) : combined.length === 0 ? (
                <tr><td colSpan={onReviewPayout || onViewMemberDetails ? 7 : 6} className="p-6 text-center text-gray-400">No withdrawal requests for this plan filter.</td></tr>
              ) : (
                combined.map((r) => (
                  <tr key={`${r.request_source}-${r.request_code}`} className="hover:bg-cream-50">
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-black text-[10px]">
                        {r.plan_name || 'Starter'}
                      </span>
                    </td>
                    <td className="p-2.5 font-mono font-bold">{r.request_code}</td>
                    <td className="p-2.5 font-mono">{r.member_id} ({r.member_name || 'Member'})</td>
                    <td className="p-2.5">L{r.current_level} • {r.chosen_option}</td>
                    <td className="p-2.5 font-mono font-black text-emerald-700">₹{Number(r.requested_cash_withdrawal || 0).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 font-black">{r.cash_paid_status}</td>
                    {(onReviewPayout || onViewMemberDetails) && (
                      <td className="p-2.5 text-right">
                        {r.cash_paid_status !== 'PAID' && onReviewPayout ? (
                          <button
                            type="button"
                            onClick={() => onReviewPayout(r)}
                            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-black text-[11px]"
                          >
                            Review &amp; Pay
                          </button>
                        ) : onViewMemberDetails ? (
                          <button
                            type="button"
                            onClick={() => onViewMemberDetails(r.member_id)}
                            className="px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 text-darkbrown-900 font-bold text-[11px]"
                          >
                            View Bank
                          </button>
                        ) : null}
                      </td>
                    )}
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

export const MgAdminUnifiedPlanReports: React.FC = () => {
  const { plans } = useActiveAdminPlans();
  const [selectedPlanId, setSelectedPlanId] = useState<string>('ALL');
  const [report, setReport] = useState<any | null>(null);
  const [allStats, setAllStats] = useState<any | null>(null);

  useEffect(() => {
    const load = async () => {
      if (selectedPlanId === 'ALL') {
        const res = await fetch('/api/mg/admin/dashboard-stats', { headers: getAdminAuthHeaders() });
        const d = await res.json();
        if (d.success) { setAllStats(d.stats); setReport(null); }
      } else {
        const res = await fetch(`/api/mg/admin/plans/${encodeURIComponent(selectedPlanId)}/report`, { headers: getAdminAuthHeaders() });
        const d = await res.json();
        if (d.success) { setReport(d.report); setAllStats(null); }
      }
    };
    load();
  }, [selectedPlanId]);

  return (
    <div className="space-y-4" data-testid="admin-unified-reports">
      <AdminPlanSelectorBar plans={plans} selectedPlanId={selectedPlanId} onChange={setSelectedPlanId} label="Plan-Wise Report Scope" />
      <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-4 text-xs">
        <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
          <FileBarChart2 className="w-5 h-5 text-amber-600" />
          <span>{selectedPlanId === 'ALL' ? 'Consolidated All-Plans Financial & Enrollment Report' : `${report?.plan?.plan_name || 'Plan'} Isolated Report`}</span>
        </h3>
        {selectedPlanId === 'ALL' && allStats?.multiPlan?.planWiseBreakdown ? (
          <div className="overflow-x-auto rounded-2xl border border-cream-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 font-black">
                <tr>
                  <th className="p-2.5">Plan Name</th>
                  <th className="p-2.5">Active</th>
                  <th className="p-2.5">Pending</th>
                  <th className="p-2.5">Fees Collected</th>
                  <th className="p-2.5">Slots Opened</th>
                  <th className="p-2.5">Plan Referrals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {allStats.multiPlan.planWiseBreakdown.map((row: any) => (
                  <tr key={row.planId}>
                    <td className="p-2.5 font-black text-darkbrown-900">{row.planName}</td>
                    <td className="p-2.5 font-bold text-emerald-700">{row.activeMembers}</td>
                    <td className="p-2.5 font-bold text-amber-700">{row.pendingApprovals}</td>
                    <td className="p-2.5 font-mono font-black">₹{Number(row.feesCollected || 0).toLocaleString('en-IN')}</td>
                    <td className="p-2.5 font-mono">{row.slotsOpened}</td>
                    <td className="p-2.5 font-mono text-purple-800">₹{Number(row.referralCommissionCredited || 0).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : report?.summary ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200"><span className="text-[10px] font-bold text-emerald-700 block">Active Members</span><strong className="text-xl">{report.summary.activeCount}</strong></div>
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200"><span className="text-[10px] font-bold text-amber-700 block">Pending Approvals</span><strong className="text-xl">{report.summary.pendingCount}</strong></div>
            <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200"><span className="text-[10px] font-bold text-gray-500 block">Fees Collected</span><strong className="text-xl font-mono">₹{Number(report.summary.totalFeesCollected || 0).toLocaleString('en-IN')}</strong></div>
            <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200"><span className="text-[10px] font-bold text-purple-700 block">Slots Opened</span><strong className="text-xl">{report.summary.totalSlotsOpened}</strong></div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
