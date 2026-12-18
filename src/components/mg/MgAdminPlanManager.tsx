import React, { useState, useEffect } from 'react';
import {
  Crown,
  Plus,
  Edit,
  Layers,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  FileBarChart2,
  Users,
  Calendar,
  Eye,
  X,
  History,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { StorageService } from '../../services/storage';

interface PlanLevel {
  plan_level_id?: number;
  plan_id: string;
  level_number: number;
  name: string;
  upgrade_amount: number;
  required_qualifying_count: number;
  max_slots_per_member: number;
  incentive_amount_per_slot: number;
  referral_qualification_required: number;
  option_a_enabled?: number;
  option_b_enabled?: number;
}

interface MembershipPlan {
  plan_id: string;
  plan_code: string;
  plan_name: string;
  joining_amount: number;
  duration_type: string;
  duration_days: number | null;
  duration_months?: number | null;
  validity_key?: string;
  validity_label?: string;
  is_lifetime?: boolean;
  grace_period_days: number;
  description: string;
  benefits: string[];
  status: 'ACTIVE' | 'INACTIVE';
  is_original_plan: boolean;
  activation_shopping_cash: number;
  activation_mg_coins: number;
  referral_payout_enabled: boolean;
  referral_tier1_amount: number;
  referral_tier2_amount: number;
  referral_tier3_amount: number;
  referral_tier4_amount: number;
  referral_tier5_amount?: number;
  current_version: number;
  stats?: {
    activeMembers: number;
    pendingApprovals: number;
    expiredMembers: number;
    configuredLevels: number;
  };
}

const PLAN_VALIDITY_OPTIONS: Array<{ value: string; label: string; months: number | null }> = [
  { value: '1_MONTH', label: '1 Month', months: 1 },
  { value: '2_MONTHS', label: '2 Months', months: 2 },
  { value: '3_MONTHS', label: '3 Months', months: 3 },
  { value: '4_MONTHS', label: '4 Months', months: 4 },
  { value: '5_MONTHS', label: '5 Months', months: 5 },
  { value: '6_MONTHS', label: '6 Months', months: 6 },
  { value: '7_MONTHS', label: '7 Months', months: 7 },
  { value: '8_MONTHS', label: '8 Months', months: 8 },
  { value: '9_MONTHS', label: '9 Months', months: 9 },
  { value: '10_MONTHS', label: '10 Months', months: 10 },
  { value: '11_MONTHS', label: '11 Months', months: 11 },
  { value: '12_MONTHS', label: '12 Months', months: 12 },
  { value: 'LIFETIME', label: 'Lifetime', months: null },
];

function resolveValidityKeyFromPlan(plan: Partial<MembershipPlan>): string {
  if (plan.validity_key && PLAN_VALIDITY_OPTIONS.some((o) => o.value === plan.validity_key)) {
    return plan.validity_key;
  }
  const dt = String(plan.duration_type || '').toUpperCase();
  if (dt === 'LIFETIME' || plan.is_lifetime) return 'LIFETIME';
  const m = Number(plan.duration_months || 0);
  if (m >= 1 && m <= 12) return m === 1 ? '1_MONTH' : `${m}_MONTHS`;
  if (dt === '1_YEAR') return '12_MONTHS';
  if (dt === '3_MONTHS') return '3_MONTHS';
  if (dt === '6_MONTHS') return '6_MONTHS';
  if (dt === 'CUSTOM' && Number(plan.duration_days) === 270) return '9_MONTHS';
  return '12_MONTHS';
}

function formatValidityLabel(plan: Partial<MembershipPlan>): string {
  if (plan.validity_label) return plan.validity_label;
  const key = resolveValidityKeyFromPlan(plan);
  return PLAN_VALIDITY_OPTIONS.find((o) => o.value === key)?.label || key;
}

export const MgAdminPlanManager: React.FC = () => {
  const adminUser = StorageService.getAdminUser();
  const [subView, setSubView] = useState<'plans' | 'levels' | 'approvals' | 'reports'>('plans');
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('PLAN_STARTER_1100');
  const [planLevels, setPlanLevels] = useState<PlanLevel[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [enrollmentPlanFilter, setEnrollmentPlanFilter] = useState<string>('ALL');
  const [enrollmentStatusFilter, setEnrollmentStatusFilter] = useState<string>('ALL');
  const [planReport, setPlanReport] = useState<any>(null);
  const [reportLevel, setReportLevel] = useState<number>(1);
  const [queueData, setQueueData] = useState<{ queue: any[]; slots: any[] }>({ queue: [], slots: [] });
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Create / Edit Plan Modal State
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<MembershipPlan | null>(null);
  const [planForm, setPlanForm] = useState({
    plan_name: '',
    plan_code: '',
    joining_amount: 2000,
    validity_key: '12_MONTHS',
    duration_days: 365,
    grace_period_days: 15,
    description: '',
    benefitsText: 'Independent Plan-Specific Level Tracking & Seniority\nSeparate L1–L7 Slot Incentives\nSingle Canonical MG Member ID',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
    activation_shopping_cash: 0,
    activation_mg_coins: 0,
    referral_payout_enabled: true,
    referral_tier1_amount: 20,
    referral_tier2_amount: 30,
    referral_tier3_amount: 50,
    referral_tier4_amount: 100,
    referral_tier5_amount: 0,
    reason: '',
  });
  const [savingPlan, setSavingPlan] = useState(false);

  // Edit / Add Level Modal State
  const [showLevelModal, setShowLevelModal] = useState(false);
  const [editingLevel, setEditingLevel] = useState<PlanLevel | null>(null);
  const [levelForm, setLevelForm] = useState({
    level_number: 8,
    name: 'Level 8 (Executive)',
    upgrade_amount: 100000,
    required_qualifying_count: 5,
    max_slots_per_member: 5,
    incentive_amount_per_slot: 40000,
    referral_qualification_required: 24,
    option_a_enabled: true,
    option_b_enabled: true,
    reason: '',
  });

  // Payment Approval Confirmation Modal (Yes/No Confirmation + Member Details + Screenshot)
  const [reviewEnrollment, setReviewEnrollment] = useState<any | null>(null);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [processingEnrollment, setProcessingEnrollment] = useState(false);

  const getHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...StorageService.getAdminAuthHeaders(),
    'x-admin-id': adminUser?.name || 'Admin',
  });

  const fetchPlans = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/mg/admin/plans', { headers: getHeaders() });
      const data = await res.json();
      if (data.success) {
        setPlans(data.plans || []);
        if (data.plans?.length && !data.plans.some((p: MembershipPlan) => p.plan_id === selectedPlanId)) {
          setSelectedPlanId(data.plans[0].plan_id);
        }
      }
    } catch (e: any) {
      setBannerMsg({ text: e.message || 'Failed to load plans', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const fetchPlanLevels = async (planId: string) => {
    try {
      const res = await fetch(`/api/mg/admin/plans/${encodeURIComponent(planId)}/levels`, { headers: getHeaders() });
      const data = await res.json();
      if (data.success) setPlanLevels(data.levels || []);
    } catch (_) {}
  };

  const fetchEnrollments = async () => {
    try {
      const qs = new URLSearchParams();
      if (enrollmentPlanFilter !== 'ALL') qs.set('planId', enrollmentPlanFilter);
      if (enrollmentStatusFilter !== 'ALL') qs.set('status', enrollmentStatusFilter);
      const res = await fetch(`/api/mg/admin/plan-enrollments?${qs.toString()}`, { headers: getHeaders() });
      const data = await res.json();
      if (data.success) setEnrollments(data.enrollments || []);
    } catch (_) {}
  };

  const fetchPlanReportAndQueue = async (planId: string, lvl: number) => {
    try {
      const [repRes, qRes, audRes] = await Promise.all([
        fetch(`/api/mg/admin/plans/${encodeURIComponent(planId)}/report`, { headers: getHeaders() }),
        fetch(`/api/mg/admin/plans/${encodeURIComponent(planId)}/queue/${lvl}`, { headers: getHeaders() }),
        fetch('/api/mg/admin/plans-audit?limit=25', { headers: getHeaders() }),
      ]);
      const repData = await repRes.json();
      const qData = await qRes.json();
      const audData = await audRes.json();
      if (repData.success) setPlanReport(repData.report);
      if (qData.success) setQueueData({ queue: qData.queue || [], slots: qData.slots || [] });
      if (audData.success) setAuditLogs(audData.logs || []);
    } catch (_) {}
  };

  useEffect(() => {
    fetchPlans();
  }, []);

  useEffect(() => {
    if (subView === 'levels' && selectedPlanId) fetchPlanLevels(selectedPlanId);
    if (subView === 'approvals') fetchEnrollments();
    if (subView === 'reports' && selectedPlanId) fetchPlanReportAndQueue(selectedPlanId, reportLevel);
  }, [subView, selectedPlanId, enrollmentPlanFilter, enrollmentStatusFilter, reportLevel]);

  const openCreateModal = () => {
    setEditingPlan(null);
    setPlanForm({
      plan_name: '',
      plan_code: '',
      joining_amount: 2000,
      validity_key: '12_MONTHS',
      duration_days: 365,
      grace_period_days: 15,
      description: '',
      benefitsText: 'Independent Plan-Specific Level Tracking & Seniority\nSeparate L1–L7 Slot Incentives\nSingle Canonical MG Member ID',
      status: 'ACTIVE',
      activation_shopping_cash: 0,
      activation_mg_coins: 0,
      referral_payout_enabled: true,
      referral_tier1_amount: 20,
      referral_tier2_amount: 30,
      referral_tier3_amount: 50,
      referral_tier4_amount: 100,
      referral_tier5_amount: 0,
      reason: 'Created new MG Membership Plan',
    });
    setShowPlanModal(true);
  };

  const openEditModal = (plan: MembershipPlan) => {
    setEditingPlan(plan);
    setPlanForm({
      plan_name: plan.plan_name,
      plan_code: plan.plan_code,
      joining_amount: plan.joining_amount,
      validity_key: resolveValidityKeyFromPlan(plan),
      duration_days: plan.duration_days || 365,
      grace_period_days: plan.grace_period_days ?? 15,
      description: plan.description || '',
      benefitsText: (plan.benefits || []).join('\n'),
      status: plan.status,
      activation_shopping_cash: plan.activation_shopping_cash || 0,
      activation_mg_coins: plan.activation_mg_coins || 0,
      referral_payout_enabled: Boolean(plan.referral_payout_enabled),
      referral_tier1_amount: plan.referral_tier1_amount ?? 20,
      referral_tier2_amount: plan.referral_tier2_amount ?? 30,
      referral_tier3_amount: plan.referral_tier3_amount ?? 50,
      referral_tier4_amount: plan.referral_tier4_amount ?? 100,
      referral_tier5_amount: plan.referral_tier5_amount ?? 0,
      reason: '',
    });
    setShowPlanModal(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPlan(true);
    setBannerMsg(null);
    try {
      const selectedOpt = PLAN_VALIDITY_OPTIONS.find((o) => o.value === planForm.validity_key);
      const isLifetimeSelected = planForm.validity_key === 'LIFETIME';
      const payload = {
        plan_name: planForm.plan_name.trim(),
        plan_code: planForm.plan_code.trim().toUpperCase(),
        joining_amount: Number(planForm.joining_amount),
        validity_key: planForm.validity_key,
        duration_type: planForm.validity_key,
        duration_months: isLifetimeSelected ? null : (selectedOpt?.months ?? null),
        duration_days: isLifetimeSelected ? null : (selectedOpt?.months ? selectedOpt.months * 30 : Number(planForm.duration_days)),
        grace_period_days: Number(planForm.grace_period_days),
        description: planForm.description.trim(),
        benefits: planForm.benefitsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        status: planForm.status,
        activation_shopping_cash: Number(planForm.activation_shopping_cash),
        activation_mg_coins: Number(planForm.activation_mg_coins),
        referral_payout_enabled: planForm.referral_payout_enabled,
        referral_tier1_amount: Number(planForm.referral_tier1_amount),
        referral_tier2_amount: Number(planForm.referral_tier2_amount),
        referral_tier3_amount: Number(planForm.referral_tier3_amount),
        referral_tier4_amount: Number(planForm.referral_tier4_amount),
        referral_tier5_amount: Number(planForm.referral_tier5_amount || 0),
        reason: planForm.reason.trim() || (editingPlan ? 'Updated plan configuration' : 'Created plan'),
      };

      const url = editingPlan
        ? `/api/mg/admin/plans/${encodeURIComponent(editingPlan.plan_id)}`
        : '/api/mg/admin/plans';
      const method = editingPlan ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to save plan');

      setBannerMsg({
        text: editingPlan
          ? `Plan "${data.plan.plan_name}" updated cleanly (Version v${data.plan.current_version}). Existing active enrollments stay unaffected.`
          : `New Plan "${data.plan.plan_name}" (₹${Number(data.plan.joining_amount).toLocaleString()}) created with independent L1–L7 structure!`,
        type: 'success',
      });
      setShowPlanModal(false);
      await fetchPlans();
    } catch (err: any) {
      setBannerMsg({ text: err.message, type: 'error' });
    } finally {
      setSavingPlan(false);
    }
  };

  const openEditLevel = (lvl: PlanLevel) => {
    setEditingLevel(lvl);
    setLevelForm({
      level_number: lvl.level_number,
      name: lvl.name,
      upgrade_amount: lvl.upgrade_amount,
      required_qualifying_count: lvl.required_qualifying_count,
      max_slots_per_member: lvl.max_slots_per_member,
      incentive_amount_per_slot: lvl.incentive_amount_per_slot,
      referral_qualification_required: lvl.referral_qualification_required,
      option_a_enabled: lvl.option_a_enabled !== 0,
      option_b_enabled: lvl.option_b_enabled !== 0,
      reason: '',
    });
    setShowLevelModal(true);
  };

  const openAddLevel = () => {
    const nextNum = planLevels.length > 0 ? Math.max(...planLevels.map((l) => l.level_number)) + 1 : 1;
    setEditingLevel(null);
    setLevelForm({
      level_number: nextNum,
      name: `Level ${nextNum}`,
      upgrade_amount: 100000,
      required_qualifying_count: 5,
      max_slots_per_member: 5,
      incentive_amount_per_slot: 40000,
      referral_qualification_required: nextNum * 3,
      option_a_enabled: true,
      option_b_enabled: true,
      reason: '',
    });
    setShowLevelModal(true);
  };

  const handleSaveLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editingLevel
        ? `/api/mg/admin/plans/${encodeURIComponent(selectedPlanId)}/levels/${editingLevel.level_number}`
        : `/api/mg/admin/plans/${encodeURIComponent(selectedPlanId)}/levels`;
      const method = editingLevel ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getHeaders(),
        body: JSON.stringify(levelForm),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to save plan level');
      setBannerMsg({ text: `Saved Level ${levelForm.level_number} rules for plan ${selectedPlanId}.`, type: 'success' });
      setShowLevelModal(false);
      fetchPlanLevels(selectedPlanId);
      fetchPlans();
    } catch (err: any) {
      setBannerMsg({ text: err.message, type: 'error' });
    }
  };

  const handleApproveEnrollment = async () => {
    if (!reviewEnrollment) return;
    setProcessingEnrollment(true);
    try {
      const res = await fetch(
        `/api/mg/admin/plan-enrollments/${encodeURIComponent(reviewEnrollment.enrollment_id)}/approve`,
        {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({ notes: approvalNotes || 'Verified & Approved by Admin' }),
        }
      );
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Approval failed');
      setBannerMsg({
        text: data.duplicatePrevented
          ? `Enrollment ${reviewEnrollment.enrollment_id} was already approved (duplicate credit prevented).`
          : `Approved ${reviewEnrollment.member_id} for ${reviewEnrollment.plan_name}! Independent L1 Seniority #${data.seniorityAssigned?.seniorityNumber || 1} assigned.`,
        type: 'success',
      });
      setReviewEnrollment(null);
      setApprovalNotes('');
      fetchEnrollments();
      fetchPlans();
    } catch (err: any) {
      setBannerMsg({ text: err.message, type: 'error' });
    } finally {
      setProcessingEnrollment(false);
    }
  };

  const handleRejectEnrollment = async (enrollmentId: string) => {
    const reason = window.prompt('Enter rejection reason for this plan payment:', 'Payment reference could not be verified');
    if (reason === null) return;
    try {
      const res = await fetch(`/api/mg/admin/plan-enrollments/${encodeURIComponent(enrollmentId)}/reject`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Rejection failed');
      setBannerMsg({ text: `Enrollment ${enrollmentId} rejected.`, type: 'success' });
      setReviewEnrollment(null);
      fetchEnrollments();
      fetchPlans();
    } catch (err: any) {
      setBannerMsg({ text: err.message, type: 'error' });
    }
  };

  const pendingApprovalsTotal = plans.reduce((s, p) => s + Number(p.stats?.pendingApprovals || 0), 0);
  const selectedPlanObj = plans.find((p) => p.plan_id === selectedPlanId) || plans[0];

  return (
    <div className="space-y-5">
      {/* TOP SUB-NAVIGATION */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl p-3 border border-cream-200 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('plans')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              subView === 'plans'
                ? 'bg-amber-600 text-white shadow'
                : 'bg-cream-50 text-darkbrown-800 hover:bg-cream-100'
            }`}
          >
            <Crown className="w-4 h-4" />
            Membership Plans ({plans.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('levels')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              subView === 'levels'
                ? 'bg-amber-600 text-white shadow'
                : 'bg-cream-50 text-darkbrown-800 hover:bg-cream-100'
            }`}
          >
            <Layers className="w-4 h-4" />
            Plan Level Rules (L1–L7+)
          </button>
          <button
            type="button"
            onClick={() => setSubView('approvals')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              subView === 'approvals'
                ? 'bg-amber-600 text-white shadow'
                : 'bg-cream-50 text-darkbrown-800 hover:bg-cream-100'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            Plan Payment Approvals
            {pendingApprovalsTotal > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-500 text-white font-black">
                {pendingApprovalsTotal}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubView('reports')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              subView === 'reports'
                ? 'bg-amber-600 text-white shadow'
                : 'bg-cream-50 text-darkbrown-800 hover:bg-cream-100'
            }`}
          >
            <FileBarChart2 className="w-4 h-4" />
            Plan Reports & Queues
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchPlans}
            className="p-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-800"
            title="Refresh Plans"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white text-xs font-black flex items-center gap-1.5 shadow"
          >
            <Plus className="w-4 h-4" />
            Create New Plan
          </button>
        </div>
      </div>

      {/* STATUS BANNER */}
      {bannerMsg && (
        <div
          className={`p-3.5 rounded-2xl flex items-center justify-between text-xs font-bold border ${
            bannerMsg.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {bannerMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{bannerMsg.text}</span>
          </div>
          <button type="button" onClick={() => setBannerMsg(null)} className="p-1 opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 1: PLANS CATALOG                                         */}
      {/* ================================================================= */}
      {subView === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {plans.map((plan) => (
            <div
              key={plan.plan_id}
              className={`bg-white rounded-3xl p-5 border shadow-sm flex flex-col justify-between transition-all ${
                plan.is_original_plan
                  ? 'border-amber-400 ring-1 ring-amber-200'
                  : 'border-cream-200 hover:border-amber-300'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded-md bg-darkbrown-900 text-amber-300">
                        {plan.plan_code}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-cream-100 text-darkbrown-700">
                        v{plan.current_version}
                      </span>
                      {plan.is_original_plan && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300">
                          Original ₹1,100 Plan
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-black text-darkbrown-900 mt-1.5">{plan.plan_name}</h3>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                      plan.status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-gray-200 text-gray-600'
                    }`}
                  >
                    {plan.status}
                  </span>
                </div>

                <div className="flex items-baseline justify-between bg-cream-50 rounded-2xl p-3 border border-cream-200">
                  <div>
                    <p className="text-[10px] uppercase font-bold text-gray-500">Joining Fee</p>
                    <p className="text-2xl font-black text-darkbrown-900">
                      ₹{Number(plan.joining_amount).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase font-bold text-gray-500 flex items-center justify-end gap-1">
                      <Calendar className="w-3 h-3" /> Duration
                    </p>
                    <p className="text-xs font-black text-amber-800" data-testid={`admin-plan-validity-${plan.plan_code}`}>
                      {formatValidityLabel(plan)}
                    </p>
                    {plan.duration_type !== 'LIFETIME' && !plan.is_lifetime && (
                      <p className="text-[10px] text-gray-500 font-semibold">
                        +{plan.grace_period_days}d Grace Period
                      </p>
                    )}
                  </div>
                </div>

                <p className="text-xs text-gray-600 leading-relaxed">{plan.description}</p>

                {/* Payout & Wallet Credit Summary */}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 rounded-xl bg-amber-50/70 border border-amber-200/70">
                    <p className="text-[10px] text-amber-800 font-bold">Activation Credits</p>
                    <p className="font-black text-darkbrown-900">
                      ₹{plan.activation_shopping_cash} Cash • {plan.activation_mg_coins} Coins
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-indigo-50/70 border border-indigo-200/70">
                    <p className="text-[10px] text-indigo-800 font-bold">5-Level Referral Payouts (L1–L5)</p>
                    <p className="font-black text-darkbrown-900">
                      {plan.referral_payout_enabled
                        ? `ON (₹${plan.referral_tier1_amount}/${plan.referral_tier2_amount}/${plan.referral_tier3_amount}/${plan.referral_tier4_amount}/₹${plan.referral_tier5_amount ?? 0})`
                        : 'OFF (Tracking Only)'}
                    </p>
                  </div>
                </div>

                {/* Live Member Metrics */}
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-100">
                    <p className="text-[10px] font-bold text-emerald-700">Active</p>
                    <p className="text-sm font-black text-emerald-900">{plan.stats?.activeMembers ?? 0}</p>
                  </div>
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-100">
                    <p className="text-[10px] font-bold text-amber-700">Pending</p>
                    <p className="text-sm font-black text-amber-900">{plan.stats?.pendingApprovals ?? 0}</p>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-bold text-slate-600">Levels</p>
                    <p className="text-sm font-black text-slate-900">{plan.stats?.configuredLevels ?? 7}</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-4 mt-4 border-t border-cream-200">
                <button
                  type="button"
                  onClick={() => openEditModal(plan)}
                  className="flex-1 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-900 text-xs font-black flex items-center justify-center gap-1"
                >
                  <Edit className="w-3.5 h-3.5" /> Edit Plan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlanId(plan.plan_id);
                    setSubView('levels');
                  }}
                  className="flex-1 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-black flex items-center justify-center gap-1"
                >
                  <Layers className="w-3.5 h-3.5" /> Levels
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlanId(plan.plan_id);
                    setSubView('reports');
                  }}
                  className="px-3 py-2 rounded-xl bg-darkbrown-900 hover:bg-darkbrown-800 text-amber-300 text-xs font-black"
                  title="Plan Report & Queue"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 2: PLAN-SPECIFIC LEVEL & SLOT RULES                      */}
      {/* ================================================================= */}
      {subView === 'levels' && (
        <div className="bg-white rounded-3xl p-5 border border-cream-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {plans.map((p) => (
                <button
                  key={p.plan_id}
                  type="button"
                  onClick={() => setSelectedPlanId(p.plan_id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black border transition-all ${
                    selectedPlanId === p.plan_id
                      ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                      : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
                  }`}
                >
                  {p.plan_name} (₹{Number(p.joining_amount).toLocaleString()})
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={openAddLevel}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Level (L{planLevels.length + 1})
            </button>
          </div>

          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
            Editing isolated Level & Slot structure for <strong>{selectedPlanObj?.plan_name}</strong> ({selectedPlanId}).
            Changes here apply strictly to this plan and NEVER alter any other plan&apos;s queue or slots.
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-cream-100 text-darkbrown-800 font-black uppercase text-[10px]">
                  <th className="p-3 rounded-l-xl">Level</th>
                  <th className="p-3">Upgrade Fee</th>
                  <th className="p-3">Qualifying Count</th>
                  <th className="p-3">Max Slots</th>
                  <th className="p-3">Incentive / Slot</th>
                  <th className="p-3">Max Level Payout</th>
                  <th className="p-3">Direct Referrals Req</th>
                  <th className="p-3 rounded-r-xl text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {planLevels.map((lvl) => (
                  <tr key={lvl.level_number} className="hover:bg-cream-50/60">
                    <td className="p-3 font-black text-darkbrown-900">
                      L{lvl.level_number} — {lvl.name}
                    </td>
                    <td className="p-3 font-mono font-bold">₹{Number(lvl.upgrade_amount).toLocaleString()}</td>
                    <td className="p-3 font-mono">{lvl.required_qualifying_count}</td>
                    <td className="p-3 font-mono font-bold">{lvl.max_slots_per_member} Slots</td>
                    <td className="p-3 font-mono font-black text-emerald-700">
                      ₹{Number(lvl.incentive_amount_per_slot).toLocaleString()}
                    </td>
                    <td className="p-3 font-mono font-black text-darkbrown-900">
                      ₹{(Number(lvl.max_slots_per_member) * Number(lvl.incentive_amount_per_slot)).toLocaleString()}
                    </td>
                    <td className="p-3 font-mono">{lvl.referral_qualification_required} active</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditLevel(lvl)}
                        className="px-3 py-1.5 rounded-lg bg-cream-100 hover:bg-amber-100 text-darkbrown-900 font-black text-[11px]"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 3: PLAN-WISE PAYMENT APPROVALS & ENROLLMENTS             */}
      {/* ================================================================= */}
      {subView === 'approvals' && (
        <div className="bg-white rounded-3xl p-5 border border-cream-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={enrollmentPlanFilter}
                onChange={(e) => setEnrollmentPlanFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-cream-300 text-xs font-bold bg-cream-50"
              >
                <option value="ALL">All Plans</option>
                {plans.map((p) => (
                  <option key={p.plan_id} value={p.plan_id}>
                    {p.plan_name} (₹{p.joining_amount})
                  </option>
                ))}
              </select>
              <select
                value={enrollmentStatusFilter}
                onChange={(e) => setEnrollmentStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-cream-300 text-xs font-bold bg-cream-50"
              >
                <option value="ALL">All Statuses</option>
                <option value="PAYMENT_SUBMITTED">Payment Submitted (Pending Approval)</option>
                <option value="PENDING_PAYMENT">Pending Payment</option>
                <option value="ACTIVE">Active</option>
                <option value="GRACE_PERIOD">Grace Period</option>
                <option value="EXPIRED">Expired</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
            <button
              type="button"
              onClick={fetchEnrollments}
              className="px-3 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-xs font-black flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh List
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-cream-100 text-darkbrown-800 font-black uppercase text-[10px]">
                  <th className="p-3 rounded-l-xl">Enrollment / Member</th>
                  <th className="p-3">Plan</th>
                  <th className="p-3">Fee & UTR</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Validity</th>
                  <th className="p-3 rounded-r-xl text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {enrollments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-gray-500 font-bold">
                      No plan enrollments match the selected filter.
                    </td>
                  </tr>
                )}
                {enrollments.map((enr) => (
                  <tr key={enr.enrollment_id} className="hover:bg-cream-50/60">
                    <td className="p-3">
                      <p className="font-mono font-black text-darkbrown-900">{enr.member_id}</p>
                      <p className="text-[11px] font-bold text-gray-700">{enr.member_name || 'MG Member'}</p>
                      <p className="font-mono text-[10px] text-gray-400">{enr.enrollment_id}</p>
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-black text-[11px]">
                        {enr.plan_name || enr.plan_code}
                      </span>
                      <p className="text-[10px] text-gray-500 mt-0.5">Level L{enr.current_level || 1}</p>
                    </td>
                    <td className="p-3">
                      <p className="font-mono font-black">₹{Number(enr.joining_amount).toLocaleString()}</p>
                      <p className="font-mono text-[10px] text-gray-500">UTR: {enr.payment_utr || '—'}</p>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                          enr.enrollment_status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : enr.enrollment_status === 'GRACE_PERIOD'
                            ? 'bg-orange-100 text-orange-800'
                            : enr.enrollment_status === 'EXPIRED'
                            ? 'bg-red-100 text-red-800'
                            : enr.enrollment_status === 'PAYMENT_SUBMITTED'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {enr.enrollment_status}
                      </span>
                    </td>
                    <td className="p-3 text-[11px]">
                      {enr.expiry_date ? (
                        <div>
                          <p className="font-bold text-darkbrown-800">
                            Exp: {new Date(enr.expiry_date).toLocaleDateString()}
                          </p>
                          {enr.grace_until && (
                            <p className="text-[10px] text-gray-500">
                              Grace: {new Date(enr.grace_until).toLocaleDateString()}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="font-bold text-emerald-700">Lifetime</span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      {enr.enrollment_status === 'PAYMENT_SUBMITTED' || enr.enrollment_status === 'PENDING_PAYMENT' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewEnrollment(enr);
                            setApprovalNotes('');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> Review & Approve
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold text-gray-400">
                          {enr.reviewed_by ? `By ${enr.reviewed_by}` : 'Processed'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 4: PLAN REPORTS, ISOLATED QUEUES & AUDIT LOG             */}
      {/* ================================================================= */}
      {subView === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-2xl border border-cream-200">
            {plans.map((p) => (
              <button
                key={p.plan_id}
                type="button"
                onClick={() => setSelectedPlanId(p.plan_id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black border ${
                  selectedPlanId === p.plan_id
                    ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                    : 'bg-cream-50 text-darkbrown-800 border-cream-200'
                }`}
              >
                {p.plan_name} (₹{Number(p.joining_amount).toLocaleString()})
              </button>
            ))}
          </div>

          {planReport && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl p-4 border border-cream-200 shadow-sm">
                <p className="text-[11px] font-bold text-gray-500">Active / Grace Members</p>
                <p className="text-2xl font-black text-emerald-700 mt-1">
                  {planReport.summary.activeCount}{' '}
                  <span className="text-xs text-orange-600 font-bold">
                    (+{planReport.summary.graceCount} grace)
                  </span>
                </p>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-cream-200 shadow-sm">
                <p className="text-[11px] font-bold text-gray-500">Plan Fees Collected</p>
                <p className="text-2xl font-black text-darkbrown-900 mt-1">
                  ₹{Number(planReport.summary.totalFeesCollected).toLocaleString()}
                </p>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-cream-200 shadow-sm">
                <p className="text-[11px] font-bold text-gray-500">Isolated Slots Opened</p>
                <p className="text-2xl font-black text-amber-700 mt-1">
                  {planReport.summary.totalSlotsOpened}{' '}
                  <span className="text-xs text-gray-500">
                    (₹{Number(planReport.summary.totalSlotIncentiveApproved).toLocaleString()})
                  </span>
                </p>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-cream-200 shadow-sm">
                <p className="text-[11px] font-bold text-gray-500">Plan Referral Payouts</p>
                <p className="text-2xl font-black text-indigo-700 mt-1">
                  ₹{Number(planReport.summary.referralCommissionCredited).toLocaleString()}
                </p>
              </div>
            </div>
          )}

          {/* Isolated Seniority Queue Inspector */}
          <div className="bg-white rounded-3xl p-5 border border-cream-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-600" />
                Isolated Plan Seniority Queue — {selectedPlanObj?.plan_name} (Level {reportLevel})
              </h4>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5, 6, 7].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setReportLevel(lvl)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                      reportLevel === lvl
                        ? 'bg-amber-600 text-white'
                        : 'bg-cream-100 text-darkbrown-800 hover:bg-cream-200'
                    }`}
                  >
                    L{lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-cream-100 text-darkbrown-800 font-black uppercase text-[10px]">
                    <th className="p-2.5 rounded-l-xl">Seniority #</th>
                    <th className="p-2.5">Member ID</th>
                    <th className="p-2.5">Name</th>
                    <th className="p-2.5">Slots Earned</th>
                    <th className="p-2.5">Current Slot Progress</th>
                    <th className="p-2.5 rounded-r-xl">Queue Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {queueData.queue.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-5 text-center text-gray-500 font-bold">
                        No members in {selectedPlanObj?.plan_name} Level {reportLevel} seniority queue yet.
                      </td>
                    </tr>
                  )}
                  {queueData.queue.slice(0, 30).map((q: any) => (
                    <tr key={q.queue_id}>
                      <td className="p-2.5 font-mono font-black text-amber-800">
                        #{q.seniority_number} {q.is_active_head === 1 && <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded ml-1">HEAD</span>}
                      </td>
                      <td className="p-2.5 font-mono font-bold">{q.member_id}</td>
                      <td className="p-2.5 font-bold">{q.member_name || 'MG Member'}</td>
                      <td className="p-2.5 font-mono font-black text-emerald-700">{q.active_slots_earned}</td>
                      <td className="p-2.5 font-mono">{q.current_slot_progress || 0}</td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-cream-100 text-darkbrown-800">
                          {q.queue_status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Plan Configuration Audit Trail */}
          <div className="bg-white rounded-3xl p-5 border border-cream-200 shadow-sm space-y-2">
            <h4 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
              <History className="w-4 h-4 text-amber-600" />
              Plan Configuration Audit History
            </h4>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-gray-500 font-semibold">No plan audit entries recorded yet.</p>
              ) : (
                auditLogs.map((log: any) => (
                  <div key={log.audit_id} className="p-3 rounded-xl bg-cream-50 border border-cream-200 text-xs flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-black text-amber-800">{log.entity_type} ({log.action_type})</span>
                      <span className="mx-1.5 text-gray-400">•</span>
                      <span className="font-mono text-[10px] text-gray-600">{log.entity_id}</span>
                      <span className="mx-1.5 text-gray-400">•</span>
                      <span className="font-bold text-darkbrown-900">{log.reason}</span>
                    </div>
                    <span className="text-[10px] text-gray-500 font-mono shrink-0">
                      {log.admin_id} • {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* CREATE / EDIT PLAN MODAL                                          */}
      {/* ================================================================= */}
      {showPlanModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-cream-200 my-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-600" />
                {editingPlan ? `Edit Plan — ${editingPlan.plan_name}` : 'Create New Membership Plan'}
              </h3>
              <button type="button" onClick={() => setShowPlanModal(false)} className="p-1.5 rounded-xl bg-cream-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Plan Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Growth Plan"
                    value={planForm.plan_name}
                    onChange={(e) => setPlanForm({ ...planForm, plan_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Plan Code *</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingPlan}
                    placeholder="e.g., GROWTH"
                    value={planForm.plan_code}
                    onChange={(e) => setPlanForm({ ...planForm, plan_code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono uppercase disabled:bg-cream-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold mb-1">Joining Fee (₹) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    disabled={Boolean(editingPlan?.is_original_plan)}
                    value={planForm.joining_amount}
                    onChange={(e) => setPlanForm({ ...planForm, joining_amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono font-bold disabled:bg-cream-100"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Plan Validity *</label>
                  <select
                    data-testid="admin-plan-validity-select"
                    value={planForm.validity_key}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, validity_key: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-bold bg-white"
                  >
                    {PLAN_VALIDITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">
                    {planForm.validity_key === 'LIFETIME' ? 'Permanent Validity' : 'Grace Period (Days)'}
                  </label>
                  {planForm.validity_key === 'LIFETIME' ? (
                    <input
                      type="text"
                      disabled
                      value="Never Expires (Lifetime)"
                      className="w-full px-3 py-2 rounded-xl border border-cream-200 bg-emerald-50 text-emerald-900 font-bold"
                    />
                  ) : (
                    <input
                      type="number"
                      min={0}
                      value={planForm.grace_period_days}
                      onChange={(e) => setPlanForm({ ...planForm, grace_period_days: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                    />
                  )}
                </div>
              </div>

              {/* Activation Credits & Referral Payout Toggle (User-Approved Policy) */}
              <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-2.5">
                <p className="font-black text-amber-900">Plan Wallet & Referral Payout Policy</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Activation Shopping Cash (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={planForm.activation_shopping_cash}
                      onChange={(e) => setPlanForm({ ...planForm, activation_shopping_cash: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 rounded-xl border border-cream-300 font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Activation MG Coins</label>
                    <input
                      type="number"
                      min={0}
                      value={planForm.activation_mg_coins}
                      onChange={(e) => setPlanForm({ ...planForm, activation_mg_coins: Number(e.target.value) })}
                      className="w-full px-3 py-1.5 rounded-xl border border-cream-300 font-mono bg-white"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={planForm.referral_payout_enabled}
                    onChange={(e) => setPlanForm({ ...planForm, referral_payout_enabled: e.target.checked })}
                    className="rounded text-amber-600"
                  />
                  Enable 5-Level Referral Payouts on this Plan (Level 5 defaults to ₹0 / Disabled)
                </label>
                {planForm.referral_payout_enabled && (
                  <div className="grid grid-cols-5 gap-2">
                    {[
                      { k: 'referral_tier1_amount', label: 'Level 1 (₹)' },
                      { k: 'referral_tier2_amount', label: 'Level 2 (₹)' },
                      { k: 'referral_tier3_amount', label: 'Level 3 (₹)' },
                      { k: 'referral_tier4_amount', label: 'Level 4 (₹)' },
                      { k: 'referral_tier5_amount', label: 'Level 5 (₹)' },
                    ].map((t) => (
                      <div key={t.k}>
                        <label className="block text-[10px] font-bold mb-0.5">{t.label}</label>
                        <input
                          type="number"
                          min={0}
                          value={(planForm as any)[t.k] ?? 0}
                          onChange={(e) => setPlanForm({ ...planForm, [t.k]: Number(e.target.value) })}
                          className="w-full px-2 py-1 rounded-lg border border-cream-300 font-mono bg-white"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold mb-1">Description</label>
                <input
                  type="text"
                  value={planForm.description}
                  onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
                  placeholder="Short description shown on User Plan Cards"
                  className="w-full px-3 py-2 rounded-xl border border-cream-300"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Plan Benefits (one per line)</label>
                <textarea
                  rows={3}
                  value={planForm.benefitsText}
                  onChange={(e) => setPlanForm({ ...planForm, benefitsText: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Status</label>
                  <select
                    value={planForm.status}
                    onChange={(e) => setPlanForm({ ...planForm, status: e.target.value as 'ACTIVE' | 'INACTIVE' })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-bold"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Audit Reason</label>
                  <input
                    type="text"
                    placeholder="Reason for creating/updating plan"
                    value={planForm.reason}
                    onChange={(e) => setPlanForm({ ...planForm, reason: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPlanModal(false)}
                  className="px-4 py-2 rounded-xl font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black shadow disabled:opacity-50"
                >
                  {savingPlan ? 'Saving...' : editingPlan ? 'Save Changes (New Version)' : 'Create Membership Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* EDIT / ADD PLAN LEVEL MODAL                                       */}
      {/* ================================================================= */}
      {showLevelModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-cream-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-darkbrown-900">
                {editingLevel ? `Edit Level ${editingLevel.level_number}` : `Add New Level`} — {selectedPlanObj?.plan_name}
              </h3>
              <button type="button" onClick={() => setShowLevelModal(false)} className="p-1.5 rounded-xl bg-cream-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLevel} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Level Number</label>
                  <input
                    type="number"
                    disabled={!!editingLevel}
                    value={levelForm.level_number}
                    onChange={(e) => setLevelForm({ ...levelForm, level_number: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono disabled:bg-cream-100"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Level Name</label>
                  <input
                    type="text"
                    required
                    value={levelForm.name}
                    onChange={(e) => setLevelForm({ ...levelForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Upgrade Fee (₹)</label>
                  <input
                    type="number"
                    required
                    value={levelForm.upgrade_amount}
                    onChange={(e) => setLevelForm({ ...levelForm, upgrade_amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Qualifying Count / Slot</label>
                  <input
                    type="number"
                    required
                    value={levelForm.required_qualifying_count}
                    onChange={(e) => setLevelForm({ ...levelForm, required_qualifying_count: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold mb-1">Max Slots</label>
                  <input
                    type="number"
                    required
                    value={levelForm.max_slots_per_member}
                    onChange={(e) => setLevelForm({ ...levelForm, max_slots_per_member: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Incentive / Slot</label>
                  <input
                    type="number"
                    required
                    value={levelForm.incentive_amount_per_slot}
                    onChange={(e) => setLevelForm({ ...levelForm, incentive_amount_per_slot: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Direct Refs Req</label>
                  <input
                    type="number"
                    required
                    value={levelForm.referral_qualification_required}
                    onChange={(e) => setLevelForm({ ...levelForm, referral_qualification_required: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Audit Reason</label>
                <input
                  type="text"
                  required
                  placeholder="Reason for rule update"
                  value={levelForm.reason}
                  onChange={(e) => setLevelForm({ ...levelForm, reason: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowLevelModal(false)} className="px-4 py-2 font-bold text-gray-600">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-600 text-white font-black">
                  Save Level Rules
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* YES / NO CONFIRMATION MODAL FOR PLAN PAYMENT APPROVAL             */}
      {/* ================================================================= */}
      {reviewEnrollment && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-cream-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                Confirm Plan Payment Approval
              </h3>
              <button type="button" onClick={() => setReviewEnrollment(null)} className="p-1.5 rounded-xl bg-cream-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-500 font-bold">Member ID & Name</span>
                <span className="font-black text-darkbrown-900">
                  {reviewEnrollment.member_id} — {reviewEnrollment.member_name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500 font-bold">Selected Plan</span>
                <span className="font-black text-amber-800">{reviewEnrollment.plan_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500 font-bold">Amount Paid & UTR</span>
                <span className="font-mono font-black">
                  ₹{Number(reviewEnrollment.joining_amount).toLocaleString()} • {reviewEnrollment.payment_utr || 'N/A'}
                </span>
              </div>
            </div>

            {reviewEnrollment.payment_screenshot_url ? (
              <div className="border border-cream-200 rounded-2xl p-2 bg-gray-50 text-center">
                <img
                  src={reviewEnrollment.payment_screenshot_url}
                  alt="Plan Payment Proof"
                  className="max-h-56 mx-auto rounded-xl object-contain"
                />
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-bold">
                No payment screenshot attached (UTR reference provided).
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">Admin Verification Notes</label>
              <input
                type="text"
                placeholder="Verified UTR in bank statement"
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs"
              />
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
              Are you sure you want to approve this plan enrollment? This activates{' '}
              <strong>{reviewEnrollment.plan_name}</strong> under Member ID <strong>{reviewEnrollment.member_id}</strong>{' '}
              and assigns an independent Level 1 Seniority position strictly inside this plan.
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleRejectEnrollment(reviewEnrollment.enrollment_id)}
                className="px-4 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-700 text-xs font-black flex items-center gap-1"
              >
                <XCircle className="w-4 h-4" /> Reject
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReviewEnrollment(null)}
                  className="px-4 py-2 rounded-xl bg-cream-100 text-gray-700 text-xs font-bold"
                >
                  No, Cancel
                </button>
                <button
                  type="button"
                  disabled={processingEnrollment}
                  onClick={handleApproveEnrollment}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow disabled:opacity-50"
                >
                  {processingEnrollment ? 'Approving...' : 'Yes, Approve Plan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
