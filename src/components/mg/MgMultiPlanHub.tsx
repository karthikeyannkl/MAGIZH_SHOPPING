import React, { useState, useEffect, useRef } from 'react';
import {
  Crown,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Calendar,
  TrendingUp,
  Layers,
  Upload,
  RefreshCw,
  ShieldCheck,
  Wallet,
  Sparkles,
  Download,
  ArrowLeft,
  ArrowRight,
  Users,
  CreditCard,
  Coins,
  FileText,
  Copy,
  Check,
} from 'lucide-react';
import { User as ShoppingUser } from '../../types';
import { ActionFeedback, ActionFeedbackState } from '../common/ActionFeedback';
import { RevealSection, m, smoothEase } from '../ui/MotionPrimitives';

interface MgMultiPlanHubProps {
  memberId: string;
  shoppingUser: ShoppingUser;
  onRefreshParent?: () => void;
  onOpenWallets?: () => void;
}

const formatPlanValidityDisplay = (source: any): string => {
  if (!source) return '—';
  const directLabel = source.validityLabel ?? source.validity_label;
  if (directLabel && String(directLabel).trim()) return String(directLabel).trim();

  const dt = String(source.durationType ?? source.duration_type ?? '').trim().toUpperCase();
  const isLife = Boolean(source.isLifetime ?? source.is_lifetime) || dt === 'LIFETIME';
  if (isLife) return 'Lifetime';

  const dm = source.durationMonths ?? source.duration_months;
  if (dm !== null && dm !== undefined && Number(dm) > 0) {
    const m = Math.floor(Number(dm));
    return m === 1 ? '1 Month' : `${m} Months`;
  }

  const monthMatch = dt.match(/^(\d+)_MONTHS?$/);
  if (monthMatch) {
    const m = Math.floor(Number(monthMatch[1]));
    return m === 1 ? '1 Month' : `${m} Months`;
  }
  if (dt === '1_YEAR') return '12 Months';
  if (dt === '2_YEARS') return '24 Months';

  const dd = Number(source.durationDays ?? source.duration_days ?? 0);
  if (dd > 0) {
    const approx = Math.round(dd / 30);
    if (approx >= 1 && approx <= 12 && approx * 30 === dd) {
      return approx === 1 ? '1 Month' : `${approx} Months`;
    }
    return `${dd} Days`;
  }

  return dt || '—';
};

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: 'Active', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  GRACE_PERIOD: { label: 'Grace Period', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  PAYMENT_SUBMITTED: { label: 'Payment Pending', cls: 'bg-blue-100 text-blue-800 border-blue-300' },
  PENDING_PAYMENT: { label: 'Payment Pending', cls: 'bg-blue-100 text-blue-800 border-blue-300' },
  EXPIRED: { label: 'Expired', cls: 'bg-red-100 text-red-800 border-red-300' },
  REJECTED: { label: 'Rejected', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
  AVAILABLE: { label: 'Unlocked', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  NOT_ACTIVATED: { label: 'Not Activated', cls: 'bg-gray-100 text-gray-700 border-gray-300' },
  LOCKED: { label: 'Locked (Sequential)', cls: 'bg-slate-200 text-slate-800 border-slate-300' },
};

export const MgMultiPlanHub: React.FC<MgMultiPlanHubProps> = ({
  memberId,
  shoppingUser,
  onRefreshParent,
  onOpenWallets,
}) => {
  const [dashboard, setDashboard] = useState<any>(null);
  const [paymentConfig, setPaymentConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Strict 3-View Navigation: LIST (4 cards only) -> DETAIL (dedicated single plan page) -> PAYMENT (dedicated single plan payment page)
  const [viewMode, setViewMode] = useState<'LIST' | 'DETAIL' | 'PAYMENT'>('LIST');
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [planDetail, setPlanDetail] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailSubTab, setDetailSubTab] = useState<'OVERVIEW' | 'LEVELS' | 'REFERRALS' | 'WALLET' | 'PAYMENTS'>('OVERVIEW');
  const [selectedLevelNum, setSelectedLevelNum] = useState<number>(1);
  const [paymentActionMode, setPaymentActionMode] = useState<'BUY' | 'RENEW'>('BUY');

  // Payment Form State
  const [utr, setUtr] = useState('');
  const [screenshotData, setScreenshotData] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [incentiveClaimsByRef, setIncentiveClaimsByRef] = useState<Record<string, any>>({});
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<ActionFeedbackState | null>(null);
  const [levelActionFeedback, setLevelActionFeedback] = useState<ActionFeedbackState | null>(null);

  // V6.4 Plan-Specific Level Claim & Upgrade Confirmation Modal State
  const [levelClaimModal, setLevelClaimModal] = useState<{
    open: boolean;
    loading: boolean;
    summary: any | null;
    chosenDecision: 'UPGRADE_NEXT_LEVEL' | 'CLAIM_TO_CENTRAL' | null;
    confirmed: boolean;
    submitting: boolean;
    idempotencyKey: string;
    error: string | null;
  }>({
    open: false,
    loading: false,
    summary: null,
    chosenDecision: null,
    confirmed: false,
    submitting: false,
    idempotencyKey: '',
    error: null,
  });

  // Phase 4: Direct Upgrade with PhonePe Payment ("Upgrade Now – Pay Directly")
  // Strictly separate from Seniority/Slot-based Level Claim & Upgrade!
  const [directUpgradeModal, setDirectUpgradeModal] = useState<{
    open: boolean;
    loading: boolean;
    options: any | null;
    utr: string;
    screenshotData: string;
    screenshotName: string;
    remarks: string;
    submitting: boolean;
    error: string | null;
    successMsg: string | null;
  }>({
    open: false,
    loading: false,
    options: null,
    utr: '',
    screenshotData: '',
    screenshotName: '',
    remarks: '',
    submitting: false,
    error: null,
    successMsg: null,
  });
  const [memberDirectUpgrades, setMemberDirectUpgrades] = useState<any[]>([]);
  const directUpgradeSubmitLockRef = useRef(false);

  const loadMemberDirectUpgrades = async (planId?: string | null) => {
    try {
      const qs = planId ? `?planId=${encodeURIComponent(planId)}&_t=${Date.now()}` : `?_t=${Date.now()}`;
      const res = await fetch(`/api/mg/direct-upgrade/member/${encodeURIComponent(memberId)}${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.applications)) {
        setMemberDirectUpgrades(data.applications);
      }
    } catch (_) {}
  };

  useEffect(() => {
    if (selectedPlanId && viewMode === 'DETAIL') {
      loadMemberDirectUpgrades(selectedPlanId);
    }
  }, [selectedPlanId, viewMode, memberId]);

  const handleOpenDirectUpgradeModal = async (planId: string) => {
    setDirectUpgradeModal({
      open: true,
      loading: true,
      options: null,
      utr: '',
      screenshotData: '',
      screenshotName: '',
      remarks: '',
      submitting: false,
      error: null,
      successMsg: null,
    });
    try {
      const res = await fetch(
        `/api/mg/direct-upgrade/options/${encodeURIComponent(memberId)}/${encodeURIComponent(planId)}?_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not load Direct Upgrade options.');
      setDirectUpgradeModal((prev) => ({
        ...prev,
        loading: false,
        options: data.options,
      }));
    } catch (err: any) {
      setDirectUpgradeModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Could not load Direct Upgrade details.',
      }));
    }
  };

  const handleSubmitDirectUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (directUpgradeSubmitLockRef.current) return;
    const opts = directUpgradeModal.options;
    if (!opts?.planId || !opts?.nextLevel) return;
    directUpgradeSubmitLockRef.current = true;
    setDirectUpgradeModal((prev) => ({ ...prev, submitting: true, error: null, successMsg: null }));
    try {
      const res = await fetch('/api/mg/direct-upgrade/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId,
          planId: opts.planId,
          targetLevel: opts.nextLevel.levelNumber,
          paymentMethod: 'PHONEPE_UPI',
          paymentUtr: directUpgradeModal.utr.trim(),
          paymentScreenshotUrl: directUpgradeModal.screenshotData,
          memberRemarks: directUpgradeModal.remarks.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Direct Upgrade submission failed.');
      setDirectUpgradeModal((prev) => ({
        ...prev,
        submitting: false,
        successMsg: data.message || 'Direct Upgrade submitted! Status: Pending Admin Approval.',
        utr: '',
        screenshotData: '',
        screenshotName: '',
        remarks: '',
      }));
      loadMemberDirectUpgrades(opts.planId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setDirectUpgradeModal((prev) => ({
        ...prev,
        submitting: false,
        error: err.message || 'Direct Upgrade submission failed.',
      }));
    } finally {
      directUpgradeSubmitLockRef.current = false;
    }
  };

  const handleOpenLevelClaimModal = async (planId: string, levelNumber: number) => {
    const idemKey = `UI-PLD-${planId}-L${levelNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setLevelClaimModal({
      open: true,
      loading: true,
      summary: null,
      chosenDecision: null,
      confirmed: false,
      submitting: false,
      idempotencyKey: idemKey,
      error: null,
    });
    try {
      const res = await fetch(
        `/api/mg/plans/${encodeURIComponent(planId)}/levels/${encodeURIComponent(String(levelNumber))}/claim-summary/${encodeURIComponent(memberId)}?_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not load Level claim details.');
      setLevelClaimModal((prev) => ({
        ...prev,
        loading: false,
        summary: data.summary,
        chosenDecision: data.summary?.canChooseUpgrade ? 'UPGRADE_NEXT_LEVEL' : 'CLAIM_TO_CENTRAL',
      }));
    } catch (err: any) {
      setLevelClaimModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to load Level claim details.',
      }));
    }
  };

  const handleConfirmLevelDecision = async () => {
    const s = levelClaimModal.summary;
    if (!s || !levelClaimModal.chosenDecision) return;
    if (!levelClaimModal.confirmed) {
      setLevelClaimModal((prev) => ({
        ...prev,
        error: 'Please tick the explicit confirmation checkbox before proceeding.',
      }));
      return;
    }
    setLevelClaimModal((prev) => ({ ...prev, submitting: true, error: null }));
    try {
      const res = await fetch(
        `/api/mg/plans/${encodeURIComponent(s.planId)}/levels/${encodeURIComponent(String(s.levelNumber))}/claim-decision`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId,
            decision: levelClaimModal.chosenDecision,
            confirmed: true,
            idempotencyKey: levelClaimModal.idempotencyKey,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not complete Level claim decision.');
      }
      setLevelActionFeedback({ status: 'success', message: data.message });
      setLevelClaimModal({
        open: false,
        loading: false,
        summary: null,
        chosenDecision: null,
        confirmed: false,
        submitting: false,
        idempotencyKey: '',
        error: null,
      });
      await loadMemberClaimMap();
      if (selectedPlanId) await loadSelectedPlanDetail(selectedPlanId);
      await loadDashboard();
      if (onRefreshParent) onRefreshParent();
      window.dispatchEvent(new CustomEvent('magizh:credit-refresh'));
    } catch (err: any) {
      setLevelClaimModal((prev) => ({
        ...prev,
        submitting: false,
        error: err.message || 'Level claim decision failed.',
      }));
    }
  };

  const handleCopyBankField = async (fieldKey: string, value: string) => {
    const text = String(value || '').trim();
    if (!text) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedField(fieldKey);
      window.setTimeout(() => {
        setCopiedField((cur) => (cur === fieldKey ? null : cur));
      }, 2200);
    } catch (_) {}
  };

  const loadMemberClaimMap = async () => {
    try {
      const res = await fetch(`/api/mg/incentives/dashboard/${encodeURIComponent(memberId)}?_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.dashboard) {
        const map: Record<string, any> = {};
        for (const c of data.dashboard.claimedHistory || []) {
          map[String(c.source_ref_id)] = c;
        }
        setIncentiveClaimsByRef(map);
      }
    } catch (_) {}
  };

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [dashRes, cfgRes] = await Promise.all([
        fetch(`/api/mg/member/${encodeURIComponent(memberId)}/multi-plan-dashboard?_t=${Date.now()}`, { cache: 'no-store' }),
        fetch('/api/mg/membership/payment-config'),
      ]);
      const dashData = await dashRes.json();
      const cfgData = await cfgRes.json();
      if (dashData.success && dashData.dashboard) {
        setDashboard(dashData.dashboard);
      }
      if (cfgData.success && cfgData.config) {
        setPaymentConfig(cfgData.config);
      }
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Failed to load membership plans', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const loadSelectedPlanDetail = async (planId: string) => {
    setLoadingDetail(true);
    setPlanDetail(null);
    try {
      const res = await fetch(
        `/api/mg/plans/${encodeURIComponent(planId)}/member-dashboard/${encodeURIComponent(memberId)}?_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data.success && data.dashboard) {
        setPlanDetail(data.dashboard);
        setSelectedLevelNum(Number(data.dashboard.currentLevel || 1));
      } else {
        setStatusBanner({ text: data.error || 'Could not load selected plan details.', type: 'error' });
      }
    } catch {
      setStatusBanner({ text: 'Network error loading plan details.', type: 'error' });
    } finally {
      setLoadingDetail(false);
    }
  };

  const scrollToSection = (elementId: string, mobileOnly = false) => {
    if (typeof window === 'undefined') return;
    if (mobileOnly && window.innerWidth >= 1024) return;
    const run = () => {
      const el = document.getElementById(elementId);
      if (el) {
        const headerOffset = window.innerWidth < 1024 ? 76 : 92;
        const targetY = el.getBoundingClientRect().top + window.scrollY - headerOffset;
        window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
      }
    };
    window.requestAnimationFrame(() => window.setTimeout(run, 80));
  };

  useEffect(() => {
    if (!memberId) return;
    loadDashboard();
    loadMemberClaimMap();
    const onFocusOrCredit = () => {
      loadDashboard();
      loadMemberClaimMap();
    };
    window.addEventListener('focus', onFocusOrCredit);
    window.addEventListener('magizh:credit-refresh', onFocusOrCredit);
    return () => {
      window.removeEventListener('focus', onFocusOrCredit);
      window.removeEventListener('magizh:credit-refresh', onFocusOrCredit);
    };
  }, [memberId]);

  // On mobile (<1024px), position directly at the Membership Plans heading when the 4-plan list renders
  useEffect(() => {
    if (!loading && dashboard && viewMode === 'LIST') {
      scrollToSection('mg-membership-plans-heading', true);
    }
  }, [loading, Boolean(dashboard), viewMode]);

  // Position at the selected Plan Detail heading once loaded
  useEffect(() => {
    if (!loadingDetail && planDetail && viewMode === 'DETAIL') {
      scrollToSection(detailSubTab === 'LEVELS' ? 'mg-plan-upgrade-section' : 'mg-plan-detail-heading', false);
    }
  }, [loadingDetail, Boolean(planDetail), viewMode, detailSubTab]);

  // Position at the Payment heading when opening Buy Now / Renew
  useEffect(() => {
    if (viewMode === 'PAYMENT' && planDetail) {
      scrollToSection('mg-plan-payment-heading', false);
    }
  }, [viewMode, Boolean(planDetail)]);

  const handleOpenPlanPage = (planId: string) => {
    setStatusBanner(null);
    setSelectedPlanId(planId);
    setDetailSubTab('OVERVIEW');
    setViewMode('DETAIL');
    loadSelectedPlanDetail(planId);
    scrollToSection('mg-plan-detail-heading', false);
  };

  const handleOpenPaymentPage = (mode: 'BUY' | 'RENEW') => {
    if (mode === 'BUY' && planDetail?.sequentialUnlock && !planDetail.sequentialUnlock.isUnlocked) {
      setStatusBanner({
        text: planDetail.sequentialUnlock.reason || 'Sequential plan progression required: complete the previous plan first.',
        type: 'error',
      });
      return;
    }
    setStatusBanner(null);
    setPaymentActionMode(mode);
    setUtr('');
    setScreenshotData('');
    setScreenshotName('');
    setViewMode('PAYMENT');
    scrollToSection('mg-plan-payment-heading', false);
  };

  const handleBackToList = () => {
    setStatusBanner(null);
    setViewMode('LIST');
    setSelectedPlanId(null);
    setPlanDetail(null);
    loadDashboard();
    scrollToSection('mg-membership-plans-heading', false);
  };

  const handleScreenshotUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setStatusBanner({ text: 'Payment screenshot must be under 5 MB.', type: 'error' });
      return;
    }
    setScreenshotName(file.name);
    const reader = new FileReader();
    reader.onload = () => setScreenshotData(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentFeedback(null);
    if (!selectedPlanId || !planDetail) return;
    if (!utr.trim()) {
      setPaymentFeedback({ status: 'error', message: 'Please enter your UTR / Bank Transaction Reference Number.' });
      return;
    }
    if (!screenshotData) {
      setPaymentFeedback({ status: 'error', message: 'Payment proof is missing. Please upload your Payment Screenshot image file (PNG/JPG).' });
      return;
    }
    setSubmitting(true);
    setStatusBanner(null);
    try {
      if (paymentActionMode === 'BUY') {
        const res = await fetch('/api/mg/plans/enroll', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shoppingUserId: shoppingUser.id,
            memberId,
            planId: selectedPlanId,
            name: shoppingUser.name,
            email: shoppingUser.email,
            phone: shoppingUser.mobile,
            paymentUtr: utr.trim(),
            paymentScreenshotData: screenshotData,
            paymentScreenshotFilename: screenshotName,
            paymentMethod: 'UPI',
          }),
        });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Could not submit plan payment.');
        setPaymentFeedback({
          status: 'pending',
          message: `Awaiting Admin Approval — Payment submitted for "${planDetail.planInfo.planName}" (UTR: ${utr.trim()}). Next plan unlocks automatically after activation.`,
        });
        setStatusBanner({
          text: `Payment Verification Pending — "${planDetail.planInfo.planName}" (UTR: ${utr.trim()}) submitted.`,
          type: 'success',
        });
      } else if (paymentActionMode === 'RENEW' && planDetail.enrollment?.enrollment_id) {
        const res = await fetch(
          `/api/mg/plans/enrollments/${encodeURIComponent(planDetail.enrollment.enrollment_id)}/renew`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              paymentUtr: utr.trim(),
              paymentScreenshotData: screenshotData,
              paymentScreenshotFilename: screenshotName,
              paymentMethod: 'UPI',
            }),
          }
        );
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Renewal submission failed.');
        setPaymentFeedback({
          status: 'pending',
          message: `Awaiting Admin Approval — Renewal payment submitted for "${planDetail.planInfo.planName}".`,
        });
      }
      await Promise.all([loadDashboard(), loadSelectedPlanDetail(selectedPlanId)]);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setPaymentFeedback({ status: 'error', message: err.message || 'Payment submission failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !dashboard) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-cream-200 text-center space-y-2">
        <Crown className="w-8 h-8 mx-auto text-amber-600 animate-pulse" />
        <p className="text-sm font-black text-darkbrown-900">Loading Membership Plans...</p>
      </div>
    );
  }

  if (!dashboard) return null;

  const plansList = dashboard.plans || [];
  const activePlansCount = plansList.filter(
    (c: any) => c.displayStatus === 'ACTIVE' || c.displayStatus === 'GRACE_PERIOD'
  ).length;

  // =========================================================================
  // VIEW 3: DEDICATED SELECTED PLAN PAYMENT PAGE (PART 5)
  // =========================================================================
  if (viewMode === 'PAYMENT' && selectedPlanId && planDetail) {
    const pInfo = planDetail.planInfo;
    const coinInfo = planDetail.coinDetails || {};
    return (
      <div id="mg-plan-payment-heading" className="space-y-5 scroll-mt-20" data-testid="dedicated-plan-payment-page">
        <button
          type="button"
          onClick={() => setViewMode('DETAIL')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-cream-300 text-xs font-black text-darkbrown-900 hover:bg-cream-100 shadow-2xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {pInfo.planName} Details</span>
        </button>

        {statusBanner && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        <div className="bg-white rounded-3xl border border-cream-200 shadow-md overflow-hidden">
          {/* Selected Plan Summary Header */}
          <div className="bg-gradient-to-r from-magizh-900 via-darkbrown-900 to-amber-900 text-white p-5 sm:p-6 space-y-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase">
              <CreditCard className="w-3 h-3" />
              {paymentActionMode === 'RENEW' ? 'Plan Renewal Payment' : 'Plan Activation Payment'}
            </span>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h2 className="text-xl sm:text-2xl font-black">{pInfo.planName}</h2>
                <p className="text-xs text-cream-200">
                  Member ID: <strong className="font-mono text-amber-300">{memberId}</strong> • Validity:{' '}
                  <strong>{formatPlanValidityDisplay(pInfo)}</strong>
                </p>
              </div>
              <div className="text-left sm:text-right">
                <span className="text-[10px] uppercase text-amber-200 font-bold block">Amount Payable</span>
                <span className="text-2xl sm:text-3xl font-mono font-black text-white">
                  ₹{Number(pInfo.price || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-6 text-xs">
            {/* Plan Benefits & Coin Allocation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200 space-y-2">
                <h3 className="font-black text-darkbrown-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>Selected Plan Benefits</span>
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-darkbrown-800">
                  {(planDetail.benefits || []).length > 0 ? (
                    planDetail.benefits.map((b: string, i: number) => <li key={i}>{b}</li>)
                  ) : (
                    <li>Independent Level 1–7 Tracking, Plan Referral Eligibility &amp; Sales Incentives</li>
                  )}
                </ul>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
                <h3 className="font-black text-emerald-950 flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-emerald-700" />
                  <span>Configured Activation Credits</span>
                </h3>
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-emerald-900">MG Coin Benefit:</span>
                    <strong className="font-mono text-emerald-950">
                      {Number(coinInfo.allocatedMgCoins || 0).toLocaleString('en-IN')} MG Coins
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-emerald-900">Shopping Cash Benefit:</span>
                    <strong className="font-mono text-emerald-950">
                      ₹{Number(coinInfo.allocatedShoppingCash || 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <p className="text-[10px] text-emerald-800 pt-1 border-t border-emerald-200">
                    Credited atomically upon Admin verification of this selected plan ({pInfo.planName}) only.
                  </p>
                </div>
              </div>
            </div>

            {/* Admin Primary Bank Account & QR Code */}
            <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-4">
              <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-700" />
                <span>Official Company Payment Details (Admin Primary Account)</span>
              </h3>

              {paymentConfig ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <div className="space-y-2.5 text-xs text-darkbrown-900">
                    {copiedField && (
                      <div
                        data-testid="bank-copy-toast"
                        className="p-2.5 rounded-xl bg-emerald-600 text-white font-black text-xs flex items-center gap-2 shadow-sm animate-in fade-in"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Copied Successfully ({copiedField})</span>
                      </div>
                    )}

                    {[
                      {
                        key: 'Account Holder Name',
                        label: 'Account Holder Name',
                        val: paymentConfig.account_holder_name || paymentConfig.merchant_name || 'Magizh Shopping',
                        mono: false,
                      },
                      {
                        key: 'Bank Name',
                        label: 'Bank Name',
                        val: paymentConfig.bank_name || '',
                        mono: false,
                      },
                      {
                        key: 'Account Number',
                        label: 'Account Number',
                        val: paymentConfig.account_number || '',
                        mono: true,
                      },
                      {
                        key: 'IFSC Code',
                        label: 'IFSC Code',
                        val: paymentConfig.ifsc_code || '',
                        mono: true,
                      },
                      {
                        key: 'UPI ID',
                        label: 'UPI ID',
                        val: paymentConfig.upi_id || '',
                        mono: true,
                      },
                    ].map((field) => (
                      <div
                        key={field.key}
                        className="p-2.5 rounded-xl bg-white border border-amber-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold text-gray-500 uppercase block">{field.label}</span>
                          <strong className={`${field.mono ? 'font-mono' : ''} text-xs sm:text-sm text-darkbrown-900 break-all block`}>
                            {field.val || '—'}
                          </strong>
                        </div>
                        <button
                          type="button"
                          disabled={!field.val}
                          data-testid={`copy-bank-${field.key.toLowerCase().replace(/\s+/g, '-')}`}
                          onClick={() => handleCopyBankField(field.key, field.val)}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 shrink-0 transition-all border ${
                            copiedField === field.key
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 disabled:opacity-40'
                          }`}
                        >
                          {copiedField === field.key ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Copied Successfully</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    ))}

                    <div className="p-2.5 rounded-xl bg-amber-100/70 border border-amber-200 text-[11px] text-amber-950">
                      <strong>Payment Instructions:</strong> Tap <strong>Pay via UPI App</strong> below to launch Google Pay / PhonePe / Paytm with <strong>₹{Number(pInfo.price || 0).toLocaleString('en-IN')}</strong> prefilled, or copy the Bank Details / UPI ID above. After completing payment, return here to enter the UTR Number and upload your real Payment Screenshot file for Admin approval.
                    </div>

                    {/* CORRECTION 5: AUTOMATIC UPI PAYMENT APP LAUNCH WITH PREFILLED AMOUNT */}
                    {paymentConfig.upi_id && (
                      <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-amber-50/70 border-2 border-emerald-400/70 space-y-2" data-testid="membership-upi-intent-box">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black text-emerald-950 uppercase tracking-wide">
                            Instant UPI Payment (Amount Prefilled)
                          </span>
                          <span className="font-mono font-black text-xs px-2 py-0.5 rounded-full bg-emerald-700 text-white">
                            ₹{Number(pInfo.price || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        {(() => {
                          const upiIdClean = String(paymentConfig.upi_id || '').trim();
                          const payeeName = String(paymentConfig.account_holder_name || paymentConfig.merchant_name || 'MAGIZH SHOPPING').trim();
                          const amtStr = Number(pInfo.price || 0).toFixed(2);
                          const refCode = `MG${String(memberId || '').replace(/[^A-Za-z0-9]/g, '')}${String(pInfo.planCode || 'PLAN').replace(/[^A-Za-z0-9]/g, '').slice(0, 6)}`.slice(0, 28);
                          const noteStr = `Magizh ${pInfo.planName} Membership ${memberId || ''}`.trim();
                          const upiIntentUri = `upi://pay?pa=${encodeURIComponent(upiIdClean)}&pn=${encodeURIComponent(payeeName)}&am=${amtStr}&cu=INR&tr=${encodeURIComponent(refCode)}&tn=${encodeURIComponent(noteStr)}`;
                          return (
                            <>
                              <a
                                href={upiIntentUri}
                                data-testid="pay-membership-upi-btn"
                                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-700 via-emerald-800 to-darkbrown-900 hover:from-emerald-800 hover:to-black text-white font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 transition-all"
                              >
                                <span>Pay ₹{Number(pInfo.price || 0).toLocaleString('en-IN')} via UPI App (GPay / PhonePe / Paytm)</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                              </a>
                              <p className="text-[10px] text-gray-600 leading-relaxed">
                                Payee: <strong>{payeeName}</strong> (<span className="font-mono">{upiIdClean}</span>) &bull; Ref: <span className="font-mono">{refCode}</span>.
                                If you are on a desktop or do not have a UPI app installed, scan the QR code or copy the Bank / UPI details above. Membership activates only after you upload payment proof and Admin approves.
                              </p>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-amber-200 space-y-2">
                    <span className="text-[11px] font-black text-darkbrown-900 uppercase">Scan &amp; Pay QR Code</span>
                    {(paymentConfig.qr_image_url || paymentConfig.qr_code_url) ? (
                      <>
                        <img
                          src={paymentConfig.qr_image_url || paymentConfig.qr_code_url}
                          alt="Company Payment QR"
                          className="w-44 h-44 rounded-xl border border-cream-300 object-contain p-1 bg-white"
                        />
                        <a
                          href={paymentConfig.qr_image_url || paymentConfig.qr_code_url}
                          download={`Magizh_${pInfo.planCode}_QR.png`}
                          className="inline-flex items-center gap-1 text-xs font-black text-amber-800 hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download QR Code</span>
                        </a>
                      </>
                    ) : (
                      <p className="text-[11px] text-gray-500 text-center py-6">Copy Bank Transfer details or UPI ID on the left to complete payment.</p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-red-700">Loading Admin payment account details...</p>
              )}
            </div>

            {/* Payment Proof Submission Form */}
            <form onSubmit={handleSubmitPayment} noValidate className="space-y-4 border-t border-cream-200 pt-5">
              <h3 className="text-sm font-black text-darkbrown-900">Submit Payment Proof for {pInfo.planName}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-darkbrown-900 mb-1">
                    UTR / Bank Transaction Reference Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={utr}
                    onChange={(e) => setUtr(e.target.value)}
                    placeholder="Enter 12-digit UTR / Reference Number"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 font-mono font-bold text-darkbrown-900"
                  />
                </div>

                <div>
                  <label className="block font-bold text-darkbrown-900 mb-1">
                    Upload Payment Screenshot (PNG / JPG) *
                  </label>
                  <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-amber-400 bg-cream-50 hover:bg-amber-50 cursor-pointer font-bold text-amber-900">
                    <Upload className="w-4 h-4" />
                    <span className="truncate">{screenshotName || 'Choose Payment Screenshot File'}</span>
                    <input type="file" accept="image/*" onChange={handleScreenshotUpload} className="hidden" />
                  </label>
                </div>
              </div>

              {screenshotData && (
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-cream-50 border border-cream-200">
                  <img src={screenshotData} alt="Payment proof preview" className="w-16 h-16 rounded-xl object-cover border border-cream-300" />
                  <div className="text-xs">
                    <p className="font-bold text-emerald-800">Screenshot attached: {screenshotName}</p>
                    <p className="text-[11px] text-gray-500">Ready for Admin review and verification.</p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setViewMode('DETAIL')}
                  className="px-4 py-2.5 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-800 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="submit-plan-payment-btn"
                  disabled={submitting}
                  className="px-6 py-3 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white font-black shadow-md disabled:opacity-50 flex items-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-amber-300" />
                  <span>
                    {submitting
                      ? 'Submitting Payment...'
                      : `Submit ${pInfo.planName} (₹${Number(pInfo.price || 0).toLocaleString('en-IN')}) Payment`}
                  </span>
                </button>
              </div>
              <ActionFeedback
                testId="plan-payment-inline-feedback"
                feedback={paymentFeedback}
                onDismiss={() => setPaymentFeedback(null)}
              />
            </form>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: SEPARATE DEDICATED PLAN DETAIL PAGE (PART 2.2, 2.3, 3, 4, 6)
  // =========================================================================
  if (viewMode === 'DETAIL' && selectedPlanId) {
    if (loadingDetail || !planDetail) {
      return (
        <div className="space-y-4">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-cream-300 text-xs font-black text-darkbrown-900 hover:bg-cream-100"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Membership Plans</span>
          </button>
          <div className="bg-white rounded-3xl p-8 border border-cream-200 text-center space-y-2">
            <Crown className="w-8 h-8 mx-auto text-amber-600 animate-pulse" />
            <p className="text-sm font-black text-darkbrown-900">Loading Selected Plan Details...</p>
          </div>
        </div>
      );
    }

    const pInfo = planDetail.planInfo;
    const expInfo = planDetail.expiryInfo || {};
    const coinInfo = planDetail.coinDetails || {};
    const walletSum = planDetail.walletSummary || {};
    const statusCode = expInfo.status || 'NOT_ACTIVATED';
    const isActive = statusCode === 'ACTIVE' || statusCode === 'GRACE_PERIOD';
    const isPending = statusCode === 'PAYMENT_SUBMITTED' || statusCode === 'PENDING_PAYMENT';
    const seqUnlock = planDetail.sequentialUnlock || { isUnlocked: true };
    const isSeqLocked = !seqUnlock.isUnlocked && !isActive && !isPending;
    const statusBadge = isSeqLocked ? STATUS_LABEL.LOCKED : (STATUS_LABEL[statusCode] || STATUS_LABEL.NOT_ACTIVATED);
    const canActivate = !isSeqLocked && (statusCode === 'NOT_ACTIVATED' || statusCode === 'AVAILABLE' || statusCode === 'REJECTED');
    const canRenew = (statusCode === 'GRACE_PERIOD' || statusCode === 'EXPIRED') && !expInfo.isLifetime;

    const levelList = planDetail.levelTracking || [];
    const activeLvlRow = levelList.find((l: any) => Number(l.levelNumber) === selectedLevelNum) || levelList[0];
    const selectedLevelSlots = (planDetail.slotProgress?.records || []).filter(
      (s: any) => Number(s.level_number) === selectedLevelNum
    );

    return (
      <div id="mg-plan-detail-heading" className="space-y-5 scroll-mt-20" data-testid="dedicated-plan-detail-page" data-plan-id={pInfo.planId}>
        {/* Top Back Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-cream-300 text-xs font-black text-darkbrown-900 hover:bg-cream-100 shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Membership Plans</span>
          </button>
          <button
            type="button"
            onClick={() => loadSelectedPlanDetail(selectedPlanId)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-xs font-bold text-darkbrown-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Plan</span>
          </button>
        </div>

        {statusBanner && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        {/* SELECTED PLAN HERO HEADER (STRICTLY SCOPED TO THIS PLAN ONLY) */}
        <div className="relative overflow-hidden fintech-mesh-obsidian text-white rounded-3xl p-5 sm:p-6 shadow-fintech border border-amber-400/30 space-y-4">
          <div aria-hidden="true" className="pointer-events-none absolute -top-12 -right-12 w-56 h-56 rounded-full bg-amber-400/15 blur-3xl" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-amber-300 text-[10px] font-black uppercase">
                  {pInfo.planCode} PLAN • ISOLATED VIEW
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white">{pInfo.planName}</h2>
              <p className="text-xs text-cream-200 max-w-2xl">
                {pInfo.description || 'Independent membership plan with isolated level tracking, referrals, and income ledger.'}
              </p>
            </div>

            <div className="flex flex-col sm:items-end gap-2 shrink-0">
              <div className="text-left sm:text-right">
                <span className="text-[10px] uppercase text-amber-200 font-bold block">Plan Amount</span>
                <span className="text-3xl font-mono font-black">₹{Number(pInfo.price || 0).toLocaleString('en-IN')}</span>
                <span className="block text-[11px] text-cream-200">
                  Validity: {formatPlanValidityDisplay(pInfo)}
                </span>
              </div>

              {isSeqLocked && (
                <div className="p-3 rounded-2xl bg-red-950/60 border border-red-400/50 text-red-100 text-[11px] max-w-sm space-y-1" data-testid="sequential-lock-banner">
                  <div className="font-black flex items-center gap-1.5 text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Locked — Complete {seqUnlock.prerequisitePlanName} First</span>
                  </div>
                  <p className="text-[11px] leading-snug">{seqUnlock.reason}</p>
                </div>
              )}
              {canActivate && (
                <button
                  type="button"
                  onClick={() => handleOpenPaymentPage('BUY')}
                  className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-darkbrown-950 font-black text-xs shadow-lg flex items-center gap-1.5"
                >
                  <span>Buy Now / Activate {pInfo.planName}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              {canRenew && (
                <button
                  type="button"
                  onClick={() => handleOpenPaymentPage('RENEW')}
                  className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-darkbrown-950 font-black text-xs shadow-lg flex items-center gap-1.5"
                >
                  <span>Renew {pInfo.planName}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              {isPending && (
                <span className="px-4 py-2 rounded-xl bg-blue-500/20 border border-blue-300/40 text-blue-100 text-xs font-black flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  <span>Payment Submitted — Awaiting Admin Approval</span>
                </span>
              )}
            </div>
          </div>

          {/* 4-KPI Strip for THIS PLAN ONLY (NO SENIORITY NUMBERS!) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/15 text-xs">
            <div className="bg-white/10 rounded-2xl p-3">
              <span className="text-[10px] text-cream-200 uppercase font-bold block">Activation / Expiry</span>
              <span className="font-black text-white block mt-0.5">
                {planDetail.activationDate ? new Date(planDetail.activationDate).toLocaleDateString('en-IN') : 'Not Activated'}
              </span>
              <span className="text-[10px] text-amber-200 block">
                {expInfo.isLifetime
                  ? 'Lifetime Validity'
                  : expInfo.expiryDate
                  ? `Exp: ${new Date(expInfo.expiryDate).toLocaleDateString('en-IN')}`
                  : formatPlanValidityDisplay(pInfo)}
              </span>
            </div>

            <div className="bg-white/10 rounded-2xl p-3">
              <span className="text-[10px] text-cream-200 uppercase font-bold block">MG Coin / Cash Credit</span>
              <span className="font-mono font-black text-amber-300 block mt-0.5">
                {Number(coinInfo.allocatedMgCoins || 0).toLocaleString('en-IN')} MG Coins
              </span>
              <span className="text-[10px] text-emerald-200 block">
                Shopping Cash: ₹{Number(coinInfo.allocatedShoppingCash || 0).toLocaleString('en-IN')}
              </span>
            </div>

            <div className="bg-white/10 rounded-2xl p-3">
              <span className="text-[10px] text-cream-200 uppercase font-bold block">Current Level &amp; Status</span>
              <span className="font-black text-white block mt-0.5">
                {isActive ? `Level ${planDetail.currentLevel || 1}` : 'Not Started'}
              </span>
              <span className="text-[10px] text-emerald-200 block" data-testid="customer-seniority-status-only">
                Status: {planDetail.seniorityDisplayStatus || 'Pending'}
              </span>
            </div>

            <div className="bg-white/10 rounded-2xl p-3">
              <span className="text-[10px] text-cream-200 uppercase font-bold block">{pInfo.planCode} Total Income</span>
              <span className="font-mono font-black text-emerald-300 block mt-0.5">
                ₹{Number(walletSum.totalPlanIncome || 0).toLocaleString('en-IN')}
              </span>
              <span className="text-[10px] text-cream-200 block">
                Eligible Payout: ₹{Number(walletSum.planEligibleWithdrawal || 0).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>

        {/* PLAN DETAIL SECTION TABS */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'OVERVIEW', label: 'Overview & Benefits' },
            { id: 'LEVELS', label: 'Level Tracking (L1–L7)' },
            { id: 'REFERRALS', label: `Plan Referrals (${planDetail.eligibleReferrals?.length || 0})` },
            { id: 'WALLET', label: 'Income & Withdrawals' },
            { id: 'PAYMENTS', label: `Payment History (${planDetail.paymentHistory?.length || 0})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailSubTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all border ${
                detailSubTab === t.id
                  ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900 shadow-sm'
                  : 'bg-white text-darkbrown-800 border-cream-200 hover:bg-cream-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* SUB-TAB A: OVERVIEW & BENEFITS */}
        {detailSubTab === 'OVERVIEW' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-3 shadow-2xs">
              <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>{pInfo.planName} Benefits &amp; Configuration</span>
              </h3>
              <ul className="list-disc pl-4 space-y-1.5 text-darkbrown-800">
                {(planDetail.benefits || []).length > 0 ? (
                  planDetail.benefits.map((b: string, i: number) => <li key={i}>{b}</li>)
                ) : (
                  <li>Independent Level 1–7 Tracking, Plan Referral Eligibility &amp; Sales Incentives</li>
                )}
              </ul>
              <div className="pt-3 border-t border-cream-200 grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-cream-50">
                  <span className="text-[10px] font-bold text-gray-500 block">Payment Status</span>
                  <strong className="text-darkbrown-900">{planDetail.enrollment?.payment_status || 'Not Submitted'}</strong>
                </div>
                <div className="p-2.5 rounded-xl bg-cream-50">
                  <span className="text-[10px] font-bold text-gray-500 block">Seniority Workflow Status</span>
                  <strong className="text-emerald-800">{planDetail.seniorityDisplayStatus || 'Not Activated'}</strong>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-3 shadow-2xs">
              <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span>Level Progress Summary ({pInfo.planName})</span>
              </h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] font-bold text-emerald-700 block">Completed</span>
                  <span className="text-xl font-black text-emerald-900">{planDetail.stageCounts?.completedCount || 0}</span>
                </div>
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                  <span className="text-[10px] font-bold text-amber-700 block">In Progress</span>
                  <span className="text-xl font-black text-amber-900">{planDetail.stageCounts?.inProgressCount || 0}</span>
                </div>
                <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200">
                  <span className="text-[10px] font-bold text-gray-600 block">Pending</span>
                  <span className="text-xl font-black text-gray-800">{planDetail.stageCounts?.pendingCount || 0}</span>
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-1">
                <span className="text-[10px] font-black uppercase text-gray-500 block">Next Step</span>
                <p className="text-darkbrown-800 font-medium">
                  {canActivate
                    ? `Click "Buy Now / Activate ${pInfo.planName}" above to view official Bank/QR payment details and upload payment proof.`
                    : isPending
                    ? 'Your payment proof is under Admin review. Activation will unlock Level 1 Tracking and configured credits.'
                    : planDetail.currentLevelEligibility?.isEligible
                    ? `You are eligible to Claim Level ${planDetail.currentLevel} in ${pInfo.planName}! Open the Level Tracking tab to choose Option 1 (Upgrade to Next Level) or Option 2 (Claim to Central Incentive Balance).`
                    : `Track your Level ${planDetail.currentLevel || 1} (5 Slots) and ${pInfo.planName}-specific referrals inside the Level Tracking tab above.`}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB B: PLAN-SPECIFIC LEVEL TRACKING (L1–L7, ZERO SENIORITY NUMBERS!) */}
        {detailSubTab === 'LEVELS' && (
          <div id="mg-plan-upgrade-section" className="bg-white rounded-3xl border border-cream-200 p-5 space-y-4 shadow-2xs text-xs scroll-mt-20">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
              <div>
                <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-600" />
                  <span>{pInfo.planName} — Isolated Level 1 to Level 7 Tracking</span>
                </h3>
                <p className="text-[11px] text-gray-500">
                  Progress, fees, slot status, and incentives shown below belong exclusively to {pInfo.planName}.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-black text-[10px] self-start sm:self-auto">
                Workflow Status: {planDetail.seniorityDisplayStatus}
              </span>
            </div>

            {/* Level 1-7 Selector Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {levelList.map((lvl: any) => (
                <button
                  key={lvl.levelNumber}
                  type="button"
                  onClick={() => setSelectedLevelNum(Number(lvl.levelNumber))}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap border ${
                    selectedLevelNum === Number(lvl.levelNumber)
                      ? 'bg-amber-600 text-white border-amber-700'
                      : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
                  }`}
                >
                  L{lvl.levelNumber} • {lvl.stageStatus === 'COMPLETED' ? 'Completed' : lvl.stageStatus === 'IN_PROGRESS' ? 'In Progress' : 'Pending'}
                </button>
              ))}
            </div>

            {activeLvlRow && (
              <div className="space-y-4">
                {/* LEVEL METRICS & BENEFITS GRID (STRICTLY THIS PLAN & LEVEL ONLY) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                    <span className="text-[10px] font-bold text-gray-500 uppercase block">Level &amp; Upgrade Amt</span>
                    <span className="font-black text-darkbrown-900 block mt-0.5">{activeLvlRow.levelName}</span>
                    <span className="font-mono text-amber-800 font-bold">₹{Number(activeLvlRow.upgradeAmount || 0).toLocaleString('en-IN')}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                    <span className="text-[10px] font-bold text-gray-500 uppercase block">5-Slot Completion</span>
                    <span className="text-sm font-black text-darkbrown-900 block mt-1">
                      {activeLvlRow.approvedSlots ?? activeLvlRow.activeSlotsEarned} / {activeLvlRow.maxSlotsPerMember || 5} Slots
                    </span>
                    {activeLvlRow.allSlotsCompleted && (
                      <span className="text-[10px] text-emerald-700 font-bold">
                        All 5 Slots Completed
                      </span>
                    )}
                  </div>
                  <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                    <span className="text-[10px] font-bold text-gray-500 uppercase block">Active Direct Referrals</span>
                    <span className={`text-sm font-black block mt-1 ${activeLvlRow.isReferralEligible ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {activeLvlRow.completedReferrals ?? 0} / {activeLvlRow.referralQualificationRequired}
                    </span>
                    <span className="text-[10px] text-gray-500">
                      {activeLvlRow.isReferralEligible ? 'Requirement Met' : `${activeLvlRow.missingReferrals} more needed`}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                    <span className="text-[10px] font-bold text-emerald-800 uppercase block">Shopping Cash Benefit</span>
                    <span className="text-sm font-mono font-black text-emerald-900 block mt-1">
                      ₹{Number(activeLvlRow.shoppingCashBenefit || 0).toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-emerald-700">
                      {Number(activeLvlRow.shoppingCashPercent || 0) > 0 ? `${activeLvlRow.shoppingCashPercent}% benefit` : 'Level Benefit'}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200">
                    <span className="text-[10px] font-bold text-amber-900 uppercase block">MG Coin Benefit</span>
                    <span className="text-sm font-mono font-black text-amber-950 block mt-1">
                      {Number(activeLvlRow.mgCoinBenefit || 0).toLocaleString('en-IN')} Coins
                    </span>
                    <span className="text-[10px] text-amber-800">
                      {Number(activeLvlRow.mgCoinPercent || 0) > 0 ? `${activeLvlRow.mgCoinPercent}% benefit` : 'Level Benefit'}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200">
                    <span className="text-[10px] font-bold text-blue-900 uppercase block">Round Incentive</span>
                    <span className="text-sm font-mono font-black text-blue-950 block mt-1">
                      ₹{Number(activeLvlRow.roundTotalIncentive || activeLvlRow.totalLevelIncentive || 0).toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-blue-800">
                      ₹{Number(activeLvlRow.incentivePerSlot || 0).toLocaleString('en-IN')} × {activeLvlRow.maxSlotsPerMember || 5} Slots
                    </span>
                  </div>
                </div>

                {/* 5 SLOT CARDS (STATUS ONLY — SINGLE LEVEL CLAIM BELOW WHEN ALL 5 SLOTS + REFERRALS ARE COMPLETE) */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5" data-testid="plan-level-five-slots">
                  {Array.from({ length: Number(activeLvlRow.maxSlotsPerMember || 5) }, (_, idx) => {
                    const slotNum = idx + 1;
                    const slotRec = selectedLevelSlots.find((s: any) => Number(s.slot_number) === slotNum);
                    const isEarned = Boolean(slotRec);
                    const slotRefId = slotRec ? `PLAN_SLOT:${slotRec.slot_id}` : '';
                    const isClaimed = Boolean(slotRefId && incentiveClaimsByRef[slotRefId]);
                    const isLegacyPaid = Boolean(slotRec && slotRec.payment_status === 'CASH_PAID' && !isClaimed);
                    const isNextInProg = !isEarned && slotNum === Number(activeLvlRow.approvedSlots ?? activeLvlRow.activeSlotsEarned ?? 0) + 1 && activeLvlRow.stageStatus === 'IN_PROGRESS';
                    return (
                      <div
                        key={slotNum}
                        data-testid={`plan-slot-card-${slotNum}`}
                        className={`p-3 rounded-2xl border text-center flex flex-col justify-between gap-1.5 ${
                          isEarned
                            ? 'bg-emerald-50 border-emerald-300'
                            : isNextInProg
                            ? 'bg-amber-50 border-amber-300'
                            : 'bg-gray-50 border-gray-200'
                        }`}
                      >
                        <div>
                          <span className="text-[10px] font-black uppercase text-gray-500 block">Slot {slotNum}</span>
                          <span className="font-mono font-black text-darkbrown-900 block mt-0.5">
                            ₹{Number(activeLvlRow.incentivePerSlot || 0).toLocaleString('en-IN')}
                          </span>
                          <span className={`text-[10px] font-bold block mt-1 ${isEarned ? 'text-emerald-800' : isNextInProg ? 'text-amber-800' : 'text-gray-500'}`}>
                            {isEarned
                              ? isClaimed || activeLvlRow.alreadyDecided
                                ? 'Completed • Processed'
                                : isLegacyPaid
                                ? 'Completed • Settled'
                                : 'Completed'
                              : isNextInProg
                              ? 'In Progress'
                              : 'Pending'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* NEXT LEVEL PREVIEW + SINGLE LEVEL CLAIM ACTION (RULES A, B, C) */}
                <div
                  data-testid="plan-level-claim-panel"
                  className="p-4 rounded-2xl bg-gradient-to-br from-cream-50 to-amber-50/50 border-2 border-amber-200 space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-darkbrown-900">
                          {pInfo.planName} — {activeLvlRow.levelName} Claim &amp; Upgrade Eligibility
                        </span>
                        <span
                          data-testid="plan-level-eligibility-badge"
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                            activeLvlRow.alreadyDecided
                              ? 'bg-blue-100 text-blue-900'
                              : activeLvlRow.canClaimLevel
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {activeLvlRow.alreadyDecided
                            ? 'Level Already Processed'
                            : activeLvlRow.canClaimLevel
                            ? 'Eligible to Claim Level'
                            : 'Not Yet Claimable'}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-700">
                        All <strong>{activeLvlRow.maxSlotsPerMember || 5} Slots</strong> must be completed AND{' '}
                        <strong>{activeLvlRow.referralQualificationRequired} active direct referrals</strong> in {pInfo.planName} are required for Level {activeLvlRow.levelNumber} (same referral requirement across all 5 Slots).
                      </p>
                      {!activeLvlRow.canClaimLevel && (activeLvlRow.claimIneligibleReasons || []).length > 0 && (
                        <div className="text-[11px] font-bold text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 space-y-0.5" data-testid="plan-level-ineligible-reasons">
                          {activeLvlRow.claimIneligibleReasons.map((r: string, idx: number) => (
                            <div key={idx}>• {r}</div>
                          ))}
                        </div>
                      )}
                      {activeLvlRow.decisionRecord && (
                        <div className="text-[11px] font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                          Processed via{' '}
                          <strong>
                            {activeLvlRow.decisionRecord.decision_type === 'UPGRADE_NEXT_LEVEL'
                              ? `Option 1: Upgraded to Level ${activeLvlRow.decisionRecord.next_level_number} (₹${Number(activeLvlRow.decisionRecord.upgrade_amount_allocated || 0).toLocaleString('en-IN')} allocated)`
                              : `Option 2: Claimed ₹${Number(activeLvlRow.decisionRecord.remaining_to_central_amount || 0).toLocaleString('en-IN')} to Central Incentive Balance`}
                          </strong>{' '}
                          • Ref: <span className="font-mono">{activeLvlRow.decisionRecord.decision_tx_id}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:items-end gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid={`claim-plan-level-${activeLvlRow.levelNumber}-btn`}
                        disabled={!activeLvlRow.canClaimLevel}
                        onClick={() => handleOpenLevelClaimModal(pInfo.planId, activeLvlRow.levelNumber)}
                        className={`px-5 py-2.5 rounded-xl font-black text-xs shadow-sm transition-all flex items-center gap-1.5 ${
                          activeLvlRow.canClaimLevel
                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                        }`}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {activeLvlRow.alreadyDecided
                            ? `Level ${activeLvlRow.levelNumber} Claimed`
                            : `Claim Level ${activeLvlRow.levelNumber} (₹${Number(activeLvlRow.eligibleIncentiveAmount || 0).toLocaleString('en-IN')})`}
                        </span>
                      </button>
                      {onOpenWallets && (
                        <button
                          type="button"
                          onClick={onOpenWallets}
                          className="text-[11px] font-black text-darkbrown-800 hover:underline"
                        >
                          Go to Central Incentive &amp; Withdrawal &rarr;
                        </button>
                      )}
                    </div>
                  </div>
                  <ActionFeedback
                    testId="plan-level-inline-feedback"
                    feedback={levelActionFeedback}
                    onDismiss={() => setLevelActionFeedback(null)}
                  />

                  {/* NEXT LEVEL SUMMARY INSIDE THIS PLAN */}
                  {activeLvlRow.nextLevelSummary?.hasNextLevel && (
                    <div className="pt-3 border-t border-amber-200/70">
                      <span className="text-[10px] font-black uppercase text-amber-900 block mb-2">
                        Next Level Details ({pInfo.planName} Only)
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                        <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                          <span className="text-[10px] text-gray-500 block">Next Level</span>
                          <strong className="text-darkbrown-900">{activeLvlRow.nextLevelSummary.nextLevelName}</strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                          <span className="text-[10px] text-gray-500 block">Upgrade Amount</span>
                          <strong className="font-mono text-amber-900">
                            ₹{Number(activeLvlRow.nextLevelSummary.upgradeAmount || 0).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-emerald-200">
                          <span className="text-[10px] text-emerald-700 block">Shopping Cash Benefit</span>
                          <strong className="font-mono text-emerald-900">
                            ₹{Number(activeLvlRow.nextLevelSummary.shoppingCashBenefit || 0).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-amber-200">
                          <span className="text-[10px] text-amber-800 block">MG Coin Benefit</span>
                          <strong className="font-mono text-amber-900">
                            {Number(activeLvlRow.nextLevelSummary.mgCoinBenefit || 0).toLocaleString('en-IN')} Coins
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-blue-200">
                          <span className="text-[10px] text-blue-800 block">Next Level Referrals</span>
                          <strong className="text-blue-900">
                            {activeLvlRow.nextLevelSummary.referralRequirement} Direct Active
                          </strong>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* PHASE 4: INDEPENDENT DIRECT UPGRADE WITH PHONEPE PAYMENT ("Upgrade Now – Pay Directly") */}
                {(planDetail.currentLevel || 0) >= 1 && (planDetail.currentLevel || 0) < 7 && (
                  <div
                    data-testid="direct-upgrade-phonepe-card"
                    className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/70 via-white to-purple-50/50 border-2 border-emerald-200 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-darkbrown-900">
                            Upgrade Now – Pay Directly (PhonePe)
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-900 border border-purple-200">
                            Independent of Seniority / Slots
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-700">
                          Want to upgrade directly from <strong>Level {planDetail.currentLevel}</strong> to{' '}
                          <strong>Level {Number(planDetail.currentLevel) + 1}</strong> in {pInfo.planName} without waiting for slot completion? Pay via Admin-verified PhonePe QR &amp; upload payment screenshot. Level activates only after Admin approval.
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="upgrade-now-pay-directly-btn"
                        onClick={() => handleOpenDirectUpgradeModal(pInfo.planId)}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-magizh-800 to-emerald-700 hover:from-magizh-900 hover:to-emerald-800 text-white font-black text-xs shadow-md transition-all flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <CreditCard className="w-4 h-4" />
                        <span>Upgrade Now – Pay Directly</span>
                      </button>
                    </div>

                    {memberDirectUpgrades.length > 0 && (
                      <div className="pt-2 border-t border-emerald-200/60 space-y-1.5" data-testid="member-direct-upgrade-history">
                        <span className="text-[10px] font-black uppercase text-emerald-900 block">
                          Your Direct Upgrade Applications ({pInfo.planName})
                        </span>
                        {memberDirectUpgrades.slice(0, 5).map((du) => (
                          <div
                            key={du.direct_upgrade_id}
                            className="p-2.5 rounded-xl bg-white border border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="space-y-0.5">
                              <span className="font-black text-darkbrown-900">
                                Level {du.from_level} &rarr; Level {du.target_level} • ₹{Number(du.upgrade_amount || 0).toLocaleString('en-IN')}
                              </span>
                              <span className="text-[10px] text-gray-500 block font-mono">
                                {du.application_code} • UTR: {du.payment_utr}
                              </span>
                              {du.admin_remarks && (
                                <span className="text-[10px] text-gray-600 block">Admin Note: {du.admin_remarks}</span>
                              )}
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black self-start sm:self-auto shrink-0 ${
                                du.status === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : du.status === 'REJECTED'
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {du.status === 'PENDING_ADMIN_APPROVAL' ? 'Pending Admin Approval' : du.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* PHASE 4: DIRECT UPGRADE PHONEPE PAYMENT MODAL */}
            {directUpgradeModal.open && (
              <div
                data-testid="direct-upgrade-phonepe-modal"
                className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
              >
                <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-cream-200 space-y-4 my-auto text-xs max-h-[92vh] overflow-y-auto">
                  <div className="flex items-start justify-between gap-3 border-b border-cream-200 pb-3">
                    <div>
                      <span className="text-[10px] font-black uppercase text-purple-800">
                        Direct Level Upgrade • PhonePe UPI Verification
                      </span>
                      <h3 className="text-base sm:text-lg font-black text-darkbrown-900">
                        Upgrade Now – Pay Directly
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDirectUpgradeModal((prev) => ({ ...prev, open: false }))}
                      className="px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 font-black text-darkbrown-900"
                    >
                      Close
                    </button>
                  </div>

                  {directUpgradeModal.loading ? (
                    <div className="py-8 text-center text-gray-500 font-bold">Loading Admin-configured upgrade fee &amp; PhonePe details...</div>
                  ) : directUpgradeModal.error && !directUpgradeModal.options ? (
                    <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-900 font-bold">
                      {directUpgradeModal.error}
                    </div>
                  ) : directUpgradeModal.options ? (
                    <div className="space-y-4">
                      {directUpgradeModal.successMsg && (
                        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold" data-testid="direct-upgrade-success-msg">
                          {directUpgradeModal.successMsg}
                        </div>
                      )}
                      {directUpgradeModal.error && (
                        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-300 text-red-900 font-bold" data-testid="direct-upgrade-error-msg">
                          {directUpgradeModal.error}
                        </div>
                      )}

                      {directUpgradeModal.options.nextLevel ? (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-cream-50 p-3.5 rounded-2xl border border-cream-200">
                            <div>
                              <span className="text-[10px] text-gray-500 block">Plan</span>
                              <strong className="text-darkbrown-900">{directUpgradeModal.options.planName}</strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-gray-500 block">Upgrade To</span>
                              <strong className="text-emerald-800">{directUpgradeModal.options.nextLevel.levelName}</strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-gray-500 block">Upgrade Amount</span>
                              <strong className="font-mono text-amber-900 text-sm">
                                ₹{Number(directUpgradeModal.options.nextLevel.upgradeAmount || 0).toLocaleString('en-IN')}
                              </strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-gray-500 block">Level Benefits</span>
                              <strong className="text-emerald-900 text-[11px]">
                                ₹{Number(directUpgradeModal.options.nextLevel.shoppingCashBenefit || 0).toLocaleString('en-IN')} SC / {Number(directUpgradeModal.options.nextLevel.mgCoinBenefit || 0).toLocaleString('en-IN')} Coins
                              </strong>
                            </div>
                          </div>

                          {/* UPI App Launch (Native Chooser + PhonePe / GPay) + Admin QR Fallback */}
                          <div className="p-4 rounded-2xl bg-purple-50/60 border border-purple-200 space-y-3" data-testid="direct-upgrade-upi-payment-box">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-black text-purple-950">Pay Now via UPI App (PhonePe / GPay / Any UPI)</span>
                              <span className="text-[10px] font-bold text-purple-800">
                                {directUpgradeModal.options.phonePeConfig?.merchantName || 'MAGIZH SHOPPING'}
                              </span>
                            </div>

                            {(() => {
                              const upiIdClean = String(directUpgradeModal.options.phonePeConfig?.upiId || '').trim();
                              const payeeName = String(directUpgradeModal.options.phonePeConfig?.merchantName || 'MAGIZH SHOPPING').trim();
                              const amtNum = Number(directUpgradeModal.options.nextLevel.upgradeAmount || 0);
                              const amtStr = amtNum.toFixed(2);
                              const refCode = `MGDIR${String(memberId || '').replace(/[^A-Za-z0-9]/g, '')}L${directUpgradeModal.options.nextLevel.levelNumber}`.slice(0, 28);
                              const noteStr = `Magizh ${directUpgradeModal.options.planName} Level ${directUpgradeModal.options.nextLevel.levelNumber} Upgrade ${memberId}`.trim();
                              const upiQuery = `pa=${encodeURIComponent(upiIdClean)}&pn=${encodeURIComponent(payeeName)}&am=${amtStr}&cu=INR&tr=${encodeURIComponent(refCode)}&tn=${encodeURIComponent(noteStr)}`;
                              const genericUpiUri = `upi://pay?${upiQuery}`;
                              const phonePeUri = `phonepe://pay?${upiQuery}`;
                              const gpayUri = `tez://upi/pay?${upiQuery}`;

                              return (
                                <>
                                  {upiIdClean ? (
                                    <div className="space-y-2">
                                      <a
                                        href={genericUpiUri}
                                        data-testid="direct-upgrade-pay-now-upi-btn"
                                        className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-purple-700 via-magizh-800 to-emerald-700 hover:from-purple-800 hover:to-emerald-800 text-white font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 transition-all"
                                      >
                                        <span>Pay Now ₹{amtNum.toLocaleString('en-IN')} via UPI App Chooser</span>
                                        <ArrowRight className="w-4 h-4 shrink-0" />
                                      </a>
                                      <div className="grid grid-cols-2 gap-2">
                                        <a
                                          href={phonePeUri}
                                          data-testid="direct-upgrade-launch-phonepe-btn"
                                          className="py-2 px-3 rounded-xl bg-white hover:bg-purple-100 border border-purple-300 text-purple-950 font-black text-[11px] text-center transition-colors"
                                        >
                                          Open PhonePe
                                        </a>
                                        <a
                                          href={gpayUri}
                                          data-testid="direct-upgrade-launch-gpay-btn"
                                          className="py-2 px-3 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-950 font-black text-[11px] text-center transition-colors"
                                        >
                                          Open Google Pay
                                        </a>
                                      </div>
                                      <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-purple-200">
                                        <div className="min-w-0">
                                          <span className="text-[10px] text-gray-500 block">
                                            Official UPI ID &bull; Ref: <span className="font-mono font-bold">{refCode}</span>
                                          </span>
                                          <strong className="font-mono text-darkbrown-900 break-all">
                                            {upiIdClean}
                                          </strong>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (navigator?.clipboard) {
                                              navigator.clipboard.writeText(upiIdClean);
                                              setCopiedField('phonepe_upi');
                                              setTimeout(() => setCopiedField(null), 2000);
                                            }
                                          }}
                                          className="px-2.5 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white font-black text-[11px] inline-flex items-center gap-1 shrink-0"
                                        >
                                          {copiedField === 'phonepe_upi' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                          <span>{copiedField === 'phonepe_upi' ? 'Copied' : 'Copy UPI'}</span>
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950 font-bold">
                                      Admin has not configured a UPI ID yet. Please scan the QR code below or contact support.
                                    </div>
                                  )}

                                  {/* QR Code Fallback (Desktop or when no UPI app opens) */}
                                  {directUpgradeModal.options.phonePeConfig?.qrCodeUrl ? (
                                    <div className="flex flex-col items-center justify-center bg-white rounded-2xl border border-purple-200 p-3" data-testid="direct-upgrade-qr-fallback">
                                      <span className="text-[10px] font-black uppercase text-purple-900 mb-1.5">
                                        QR Code Fallback (Scan via PhonePe / GPay / Paytm)
                                      </span>
                                      <img
                                        src={directUpgradeModal.options.phonePeConfig.qrCodeUrl}
                                        alt="Admin Official UPI QR Code"
                                        className="w-44 h-44 object-contain"
                                      />
                                      <span className="text-[10px] text-gray-500 mt-1 text-center">
                                        If no UPI app opens automatically, scan this Admin QR code to pay ₹{amtNum.toLocaleString('en-IN')}.
                                      </span>
                                    </div>
                                  ) : (
                                    <p className="text-[10px] text-gray-600 leading-relaxed">
                                      If you are on a desktop or no UPI app opens, copy the official UPI ID above to transfer ₹{amtNum.toLocaleString('en-IN')}, then enter your UTR and upload the payment screenshot below.
                                    </p>
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          {directUpgradeModal.options.pendingApplication ? (
                            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 font-bold">
                              Application <span className="font-mono">{directUpgradeModal.options.pendingApplication.application_code}</span> for Level {directUpgradeModal.options.pendingApplication.target_level} is currently <strong>Pending Admin Approval</strong>. Duplicate submissions are prevented until reviewed.
                            </div>
                          ) : (
                            <form onSubmit={handleSubmitDirectUpgrade} className="space-y-3">
                              <div>
                                <label className="block font-black text-darkbrown-900 mb-1">
                                  PhonePe UTR / Transaction Reference Number *
                                </label>
                                <input
                                  type="text"
                                  required
                                  minLength={6}
                                  data-testid="direct-upgrade-utr-input"
                                  value={directUpgradeModal.utr}
                                  onChange={(e) => setDirectUpgradeModal((prev) => ({ ...prev, utr: e.target.value }))}
                                  placeholder="Enter 12-digit PhonePe UTR / Ref ID"
                                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 font-mono font-bold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                />
                              </div>

                              <div>
                                <label className="block font-black text-darkbrown-900 mb-1">
                                  Upload PhonePe Payment Screenshot (Image File) *
                                </label>
                                <label className="flex items-center justify-center gap-2 p-3.5 rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50 cursor-pointer font-bold text-emerald-900">
                                  <Upload className="w-4 h-4 text-emerald-700" />
                                  <span>{directUpgradeModal.screenshotName || 'Choose Payment Screenshot (PNG / JPG / WEBP)'}</span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/jpg,image/webp"
                                    className="hidden"
                                    data-testid="direct-upgrade-screenshot-input"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      const reader = new FileReader();
                                      reader.onload = () => {
                                        if (typeof reader.result === 'string') {
                                          setDirectUpgradeModal((prev) => ({
                                            ...prev,
                                            screenshotData: reader.result as string,
                                            screenshotName: f.name,
                                          }));
                                        }
                                      };
                                      reader.readAsDataURL(f);
                                    }}
                                  />
                                </label>
                                {directUpgradeModal.screenshotData && (
                                  <div className="mt-2 p-2 rounded-xl bg-cream-50 border border-cream-200 flex items-center justify-center">
                                    <img
                                      src={directUpgradeModal.screenshotData}
                                      alt="Payment Proof Preview"
                                      className="max-h-36 object-contain rounded-lg"
                                    />
                                  </div>
                                )}
                              </div>

                              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                                <strong>Important:</strong> Your Level {directUpgradeModal.options.nextLevel.levelNumber} upgrade will remain <strong>Pending Admin Approval</strong> until Admin verifies your PhonePe UTR &amp; screenshot.
                              </div>

                              <button
                                type="submit"
                                data-testid="submit-direct-upgrade-btn"
                                disabled={directUpgradeModal.submitting || !directUpgradeModal.utr.trim() || !directUpgradeModal.screenshotData}
                                className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-gray-300 disabled:text-gray-500 text-white font-black shadow-md transition-all"
                              >
                                {directUpgradeModal.submitting
                                  ? 'Submitting Direct Upgrade...'
                                  : `Submit PhonePe Upgrade Proof (₹${Number(directUpgradeModal.options.nextLevel.upgradeAmount || 0).toLocaleString('en-IN')})`}
                              </button>
                            </form>
                          )}
                        </>
                      ) : (
                        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 font-bold">
                          {directUpgradeModal.options.reason || 'No direct upgrade is currently available.'}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            )}

            {/* V6.4 LEVEL CLAIM CONFIRMATION MODAL (ALL 8 DETAILS + EXACTLY TWO DECISIONS) */}
            {levelClaimModal.open && (
              <div
                data-testid="plan-level-claim-modal"
                className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
              >
                <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-cream-200 space-y-4 my-auto text-xs">
                  <div className="flex items-start justify-between gap-3 border-b border-cream-200 pb-3">
                    <div>
                      <span className="text-[10px] font-black uppercase text-emerald-800">
                        Plan-Specific Level Claim Confirmation
                      </span>
                      <h3 className="text-base sm:text-lg font-black text-darkbrown-900">
                        {levelClaimModal.summary
                          ? `${levelClaimModal.summary.planName} — ${levelClaimModal.summary.levelName}`
                          : 'Loading Level Claim Summary...'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLevelClaimModal((p) => ({ ...p, open: false }))}
                      className="px-3 py-1.5 rounded-xl bg-cream-100 hover:bg-cream-200 font-black text-darkbrown-800"
                    >
                      Close
                    </button>
                  </div>

                  {levelClaimModal.loading ? (
                    <div className="py-10 text-center text-gray-500 font-bold">Loading live Plan &amp; Level details...</div>
                  ) : levelClaimModal.summary ? (
                    <>
                      {/* ALL 8 REQUIRED CONFIRMATION DETAILS */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div className="p-2.5 rounded-xl bg-cream-50 border border-cream-200">
                          <span className="text-[10px] text-gray-500 block">1. Completed Level &amp; Plan</span>
                          <strong className="text-darkbrown-900 block">
                            {levelClaimModal.summary.levelName} ({levelClaimModal.summary.planName})
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-cream-50 border border-cream-200">
                          <span className="text-[10px] text-gray-500 block">2. Total Completed Slots</span>
                          <strong className="text-emerald-800 block">
                            {levelClaimModal.summary.completedSlots} / {levelClaimModal.summary.requiredSlots} Slots
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                          <span className="text-[10px] text-emerald-800 block">3. Eligible Incentive Amount</span>
                          <strong className="font-mono text-sm font-black text-emerald-950 block">
                            ₹{Number(levelClaimModal.summary.eligibleIncentiveAmount || 0).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                          <span className="text-[10px] text-amber-800 block">4. Next Level</span>
                          <strong className="text-amber-950 block">
                            {levelClaimModal.summary.nextLevelName}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                          <span className="text-[10px] text-gray-500 block">5. Next Level Upgrade Amt</span>
                          <strong className="font-mono text-amber-900 block">
                            ₹{Number(levelClaimModal.summary.nextLevelUpgradeAmount || 0).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-emerald-200">
                          <span className="text-[10px] text-emerald-700 block">6. Next Level Shopping Cash</span>
                          <strong className="font-mono text-emerald-900 block">
                            ₹{Number(levelClaimModal.summary.nextLevelShoppingCashBenefit || 0).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-amber-200">
                          <span className="text-[10px] text-amber-800 block">7. Next Level MG Coin Benefit</span>
                          <strong className="font-mono text-amber-900 block">
                            {Number(levelClaimModal.summary.nextLevelMgCoinBenefit || 0).toLocaleString('en-IN')} Coins
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-blue-200">
                          <span className="text-[10px] text-blue-800 block">8. Next Level Referral Req.</span>
                          <strong className="text-blue-950 block">
                            {levelClaimModal.summary.hasNextLevel
                              ? `${levelClaimModal.summary.nextLevelReferralRequirement} Active Direct Referrals`
                              : 'Max Level (L7)'}
                          </strong>
                        </div>
                      </div>

                      {/* EXACTLY TWO PRIMARY DECISIONS */}
                      <div className="space-y-2.5 pt-1">
                        <span className="text-[11px] font-black text-darkbrown-900 uppercase block">
                          Choose Your Decision for {levelClaimModal.summary.planName} Level {levelClaimModal.summary.levelNumber}
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* OPTION 1: UPGRADE TO NEXT LEVEL */}
                          <button
                            type="button"
                            data-testid="modal-option-upgrade"
                            disabled={!levelClaimModal.summary.canChooseUpgrade}
                            onClick={() => setLevelClaimModal((p) => ({ ...p, chosenDecision: 'UPGRADE_NEXT_LEVEL', error: null }))}
                            className={`p-4 rounded-2xl border-2 text-left space-y-1.5 transition-all ${
                              levelClaimModal.chosenDecision === 'UPGRADE_NEXT_LEVEL'
                                ? 'bg-amber-50 border-amber-600 shadow-sm'
                                : levelClaimModal.summary.canChooseUpgrade
                                ? 'bg-white border-cream-300 hover:border-amber-400'
                                : 'bg-gray-100 border-gray-200 opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-black uppercase text-amber-800">Option 1</span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                                ₹{Number(levelClaimModal.summary.nextLevelUpgradeAmount || 0).toLocaleString('en-IN')} Allocation
                              </span>
                            </div>
                            <div className="text-sm font-black text-darkbrown-900">Upgrade to Next Level</div>
                            <p className="text-[11px] text-gray-600">
                              Allocate ₹{Number(levelClaimModal.summary.nextLevelUpgradeAmount || 0).toLocaleString('en-IN')} strictly from this Level to enter{' '}
                              <strong>{levelClaimModal.summary.nextLevelName}</strong> in {levelClaimModal.summary.planName}.
                              {Number(levelClaimModal.summary.upgradeRemainingToCentral || 0) > 0 && (
                                <> Remaining <strong>₹{Number(levelClaimModal.summary.upgradeRemainingToCentral).toLocaleString('en-IN')}</strong> moves to Central Incentive Balance.</>
                              )}
                            </p>
                          </button>

                          {/* OPTION 2: CLAIM AMOUNT TO CENTRAL INCENTIVE BALANCE */}
                          <button
                            type="button"
                            data-testid="modal-option-claim-central"
                            onClick={() => setLevelClaimModal((p) => ({ ...p, chosenDecision: 'CLAIM_TO_CENTRAL', error: null }))}
                            className={`p-4 rounded-2xl border-2 text-left space-y-1.5 transition-all ${
                              levelClaimModal.chosenDecision === 'CLAIM_TO_CENTRAL'
                                ? 'bg-emerald-50 border-emerald-600 shadow-sm'
                                : 'bg-white border-cream-300 hover:border-emerald-400'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-black uppercase text-emerald-800">Option 2</span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                                Full ₹{Number(levelClaimModal.summary.eligibleIncentiveAmount || 0).toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className="text-sm font-black text-darkbrown-900">Claim Amount to Central Incentive Balance</div>
                            <p className="text-[11px] text-gray-600">
                              Move the full ₹{Number(levelClaimModal.summary.eligibleIncentiveAmount || 0).toLocaleString('en-IN')} into your Central Incentive Balance with full Plan, Level &amp; Slot traceability. No bank payment is made at this stage.
                            </p>
                          </button>
                        </div>
                      </div>

                      {/* EXPLICIT CONFIRMATION CHECKBOX */}
                      <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-cream-50 border border-cream-300 cursor-pointer">
                        <input
                          type="checkbox"
                          data-testid="modal-explicit-confirm-checkbox"
                          checked={levelClaimModal.confirmed}
                          onChange={(e) => setLevelClaimModal((p) => ({ ...p, confirmed: e.target.checked, error: null }))}
                          className="mt-0.5 w-4 h-4 accent-emerald-700"
                        />
                        <span className="text-[11px] font-bold text-darkbrown-900">
                          I explicitly confirm{' '}
                          {levelClaimModal.chosenDecision === 'UPGRADE_NEXT_LEVEL'
                            ? `allocating ₹${Number(levelClaimModal.summary.nextLevelUpgradeAmount || 0).toLocaleString('en-IN')} from ${levelClaimModal.summary.planName} Level ${levelClaimModal.summary.levelNumber} to upgrade to ${levelClaimModal.summary.nextLevelName}.`
                            : `moving ₹${Number(levelClaimModal.summary.eligibleIncentiveAmount || 0).toLocaleString('en-IN')} from ${levelClaimModal.summary.planName} Level ${levelClaimModal.summary.levelNumber} to my Central Incentive Balance.`}
                        </span>
                      </label>

                      {levelClaimModal.error && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 font-bold text-[11px]">
                          {levelClaimModal.error}
                        </div>
                      )}

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setLevelClaimModal((p) => ({ ...p, open: false }))}
                          className="px-4 py-2.5 rounded-xl bg-cream-100 hover:bg-cream-200 font-black text-darkbrown-800"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          data-testid="modal-confirm-submit-btn"
                          disabled={levelClaimModal.submitting || !levelClaimModal.chosenDecision}
                          onClick={handleConfirmLevelDecision}
                          className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-gray-300 text-white font-black shadow-md"
                        >
                          {levelClaimModal.submitting
                            ? 'Processing...'
                            : levelClaimModal.chosenDecision === 'UPGRADE_NEXT_LEVEL'
                            ? 'Confirm Upgrade to Next Level'
                            : 'Confirm Claim to Central Balance'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="p-4 rounded-xl bg-red-50 text-red-800 font-bold">
                      {levelClaimModal.error || 'Could not load Level claim summary.'}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB C: PLAN-SPECIFIC REFERRAL INFORMATION (NO DUPLICATE GLOBAL REFERRAL LINK!) */}
        {detailSubTab === 'REFERRALS' && (
          <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-4 shadow-2xs text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
              <div>
                <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-600" />
                  <span>{pInfo.planName} — Plan-Specific Referral Records &amp; Eligibility</span>
                </h3>
                <p className="text-[11px] text-gray-500">
                  Shows only members referred under {pInfo.planName} and referral commissions credited for this plan.
                </p>
              </div>
              <span className="font-mono text-xs font-black px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                Plan Referral Income: ₹{Number(walletSum.planReferralIncome || 0).toLocaleString('en-IN')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-500 uppercase block">Plan Referrals Enrolled</span>
                <span className="text-lg font-black text-darkbrown-900">{planDetail.eligibleReferrals?.length || 0}</span>
              </div>
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-500 uppercase block">Plan Referral Payout Status</span>
                <span className="text-sm font-black text-magizh-800">
                  {planDetail.planFiveLevelConfig?.payout_enabled ? 'Enabled (L1–L4 Active; L5 0%)' : 'Tracking Only'}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-500 uppercase block">Plan Eligibility</span>
                <span className="text-sm font-black text-emerald-700">
                  {planDetail.currentLevelEligibility?.completedReferrals || 0} / {planDetail.currentLevelEligibility?.requiredReferrals || 3} Direct Active
                </span>
              </div>
            </div>

            {(planDetail.eligibleReferrals || []).length === 0 ? (
              <p className="text-center py-6 text-gray-400">No members referred into {pInfo.planName} yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-cream-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-100 text-darkbrown-900 font-black">
                    <tr>
                      <th className="p-2.5">Member ID</th>
                      <th className="p-2.5">Name</th>
                      <th className="p-2.5">Plan Status</th>
                      <th className="p-2.5">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {planDetail.eligibleReferrals.map((er: any) => (
                      <tr key={`${er.member_id}-${er.created_at}`}>
                        <td className="p-2.5 font-mono font-bold text-amber-800">{er.member_id}</td>
                        <td className="p-2.5 font-bold text-darkbrown-900">{er.name}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                            {er.enrollment_status}
                          </span>
                        </td>
                        <td className="p-2.5 text-gray-500">{er.created_at ? new Date(er.created_at).toLocaleDateString('en-IN') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB D: PLAN-SPECIFIC INCOME, WALLET & WITHDRAWAL HISTORY */}
        {detailSubTab === 'WALLET' && (
          <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-4 shadow-2xs text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
              <div>
                <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-700" />
                  <span>{pInfo.planName} — Plan-Wise Income, Withdrawals &amp; Transactions</span>
                </h3>
                <p className="text-[11px] text-gray-500">Strictly scoped to {pInfo.planName} — zero cross-plan mixing.</p>
              </div>
              {onOpenWallets && (
                <button
                  type="button"
                  onClick={onOpenWallets}
                  className="px-3.5 py-1.5 rounded-xl bg-darkbrown-900 text-amber-300 text-xs font-black self-start sm:self-auto"
                >
                  Open Full Wallet &amp; Withdrawal &rarr;
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                <span className="text-[10px] font-bold text-emerald-700 uppercase block">Plan Referral Income</span>
                <span className="text-lg font-mono font-black text-emerald-900">₹{Number(walletSum.planReferralIncome || 0).toLocaleString('en-IN')}</span>
              </div>
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <span className="text-[10px] font-bold text-amber-800 uppercase block">Level Incentive (Approved)</span>
                <span className="text-lg font-mono font-black text-amber-900">₹{Number(walletSum.planLevelApproved || 0).toLocaleString('en-IN')}</span>
              </div>
              <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200">
                <span className="text-[10px] font-bold text-blue-800 uppercase block">Eligible Withdrawal</span>
                <span className="text-lg font-mono font-black text-blue-900">₹{Number(walletSum.planEligibleWithdrawal || 0).toLocaleString('en-IN')}</span>
              </div>
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-500 uppercase block">Pending Withdrawal</span>
                <span className="text-lg font-mono font-black text-darkbrown-900">₹{Number(walletSum.planPendingWithdrawal || 0).toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-black text-darkbrown-900">Plan Transactions ({planDetail.planTransactions?.length || 0})</h4>
              {(planDetail.planTransactions || []).length === 0 ? (
                <p className="text-center py-4 text-gray-400">No wallet transactions recorded for {pInfo.planName} yet.</p>
              ) : (
                <div className="space-y-2">
                  {planDetail.planTransactions.map((tx: any) => (
                    <div key={tx.tx_id} className="p-3 rounded-2xl bg-cream-50 border border-cream-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-bold text-darkbrown-900 block truncate">{tx.description}</span>
                        <span className="text-[10px] text-gray-500">
                          {tx.wallet_type} • {tx.plan_name || pInfo.planName} • {tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-IN') : ''}
                        </span>
                      </div>
                      <span className={`font-mono font-black shrink-0 ${tx.type === 'CREDIT' ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {tx.type === 'CREDIT' ? '+' : '-'}₹{Number(tx.amount || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUB-TAB E: PAYMENT & UPGRADE HISTORY */}
        {detailSubTab === 'PAYMENTS' && (
          <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-4 shadow-2xs text-xs">
            <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2 border-b border-cream-200 pb-3">
              <FileText className="w-4 h-4 text-amber-600" />
              <span>{pInfo.planName} — Payment &amp; Upgrade History</span>
            </h3>

            {(planDetail.paymentHistory || []).length === 0 ? (
              <p className="text-center py-6 text-gray-400">No payments submitted for {pInfo.planName} yet.</p>
            ) : (
              <div className="space-y-2">
                {planDetail.paymentHistory.map((ph: any) => (
                  <div key={ph.enrollmentId} className="p-3 rounded-2xl bg-cream-50 border border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-black text-darkbrown-900 block">UTR: {ph.paymentUtr || 'Pending'}</span>
                      <span className="text-[10px] text-gray-500">
                        Ref: {ph.enrollmentId} • Submitted: {ph.submittedAt ? new Date(ph.submittedAt).toLocaleDateString('en-IN') : '—'}
                      </span>
                    </div>
                    <div className="text-left sm:text-right">
                      <span className="font-mono font-black text-sm text-darkbrown-900 block">₹{Number(ph.amount || 0).toLocaleString('en-IN')}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                        {ph.enrollmentStatus}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: DEDICATED 4-PLAN SELECTION PAGE (NEVER SHOWS DETAILS BELOW CARDS!)
  // =========================================================================
  return (
    <div id="mg-membership-plans-heading" className="space-y-5 scroll-mt-20" data-testid="membership-plans-list-page">
      <div className="relative overflow-hidden fintech-mesh-obsidian text-white rounded-3xl p-5 sm:p-6 shadow-fintech border border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div aria-hidden="true" className="pointer-events-none absolute -top-10 -right-10 w-48 h-48 rounded-full bg-amber-400/15 blur-3xl" />
        <div className="relative z-10 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-black uppercase tracking-wider">
              One Member ID ({dashboard.memberId}) • Four Independent Plans
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-black">
              {activePlansCount} / {plansList.length} Active
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-white tracking-tight">Select a Membership Plan</h3>
          <p className="text-xs text-cream-200/90">
            Tap any plan below to open its dedicated plan page with isolated benefits, payment details, referral eligibility, level tracking, and income history.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="relative z-10 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-xs font-black flex items-center gap-1.5 self-start sm:self-auto transition-all active:scale-95"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* FOUR INDEPENDENT PLAN CARDS (STRICT SEQUENTIAL PROGRESSION: STARTER -> GROWTH -> PREMIUM -> ELITE) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {plansList.map((card: any, idx: number) => {
          const p = card.plan;
          const enr = card.enrollment;
          const seq = card.sequentialUnlock || { isUnlocked: idx === 0, sequenceNumber: idx + 1 };
          const isActive = card.displayStatus === 'ACTIVE' || card.displayStatus === 'GRACE_PERIOD';
          const isLocked = !seq.isUnlocked && !isActive && card.displayStatus !== 'PAYMENT_SUBMITTED' && card.displayStatus !== 'PENDING_PAYMENT';
          const st = isLocked ? STATUS_LABEL.LOCKED : (STATUS_LABEL[card.displayStatus] || STATUS_LABEL.AVAILABLE);
          return (
            <m.div
              key={p.plan_id}
              data-testid={`plan-card-${p.plan_code}`}
              data-locked={isLocked ? 'true' : 'false'}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: idx * 0.06, ease: smoothEase }}
              whileHover={{ y: -4, transition: { duration: 0.18, ease: 'easeOut' } }}
              whileTap={{ scale: 0.985 }}
              onClick={() => handleOpenPlanPage(p.plan_id)}
              className={`relative overflow-hidden rounded-3xl p-5 border shadow-soft hover:shadow-card-hover transition-shadow duration-300 cursor-pointer flex flex-col justify-between gap-4 ${
                isActive
                  ? 'bg-gradient-to-b from-emerald-50/50 via-white to-white border-emerald-400 ring-1 ring-emerald-200'
                  : isLocked
                  ? 'bg-slate-50/90 border-slate-200 opacity-90'
                  : 'bg-white border-cream-300 hover:border-amber-400'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0 inset-x-0 h-1 ${
                  isActive
                    ? 'bg-gradient-to-r from-emerald-500 to-magizh-700'
                    : isLocked
                    ? 'bg-slate-300'
                    : 'bg-gradient-to-r from-amber-500 to-mgcoin-600'
                }`}
              />
              <div className="space-y-3 pt-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 block">
                      STEP {seq.sequenceNumber || idx + 1} • {p.plan_code}
                    </span>
                    <h4 className="text-base font-black text-darkbrown-900 tracking-tight">{p.plan_name}</h4>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${st.cls}`}>
                    {st.label}
                  </span>
                </div>

                <div>
                  <span className="text-2xl tabular-nums font-black text-darkbrown-900 tracking-tight">
                    ₹{Number(p.joining_amount || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[11px] font-bold text-gray-500 ml-1.5" data-testid={`plan-validity-badge-${p.plan_code}`}>
                    / {formatPlanValidityDisplay(p)}
                  </span>
                </div>

                <div className="space-y-1.5 text-[11px] text-gray-600 pt-2.5 border-t border-cream-200">
                  <div className="flex justify-between">
                    <span>MG Coin Credit:</span>
                    <strong className="tabular-nums font-extrabold text-amber-800">{Number(p.activation_mg_coins || 0)} MG</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Shopping Cash:</span>
                    <strong className="tabular-nums font-extrabold text-emerald-700">₹{Number(p.activation_shopping_cash || 0)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Current Status:</span>
                    <strong className="text-darkbrown-900">
                      {isActive ? `Level ${enr?.current_level || 1} • Active` : st.label}
                    </strong>
                  </div>
                </div>

                {isLocked && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900 leading-snug">
                    🔒 Complete <strong>{seq.prerequisitePlanName}</strong> first to unlock {p.plan_name}.
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenPlanPage(p.plan_id);
                }}
                className={`w-full py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  isActive
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : isLocked
                    ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                    : 'bg-darkbrown-900 hover:bg-black text-amber-300'
                }`}
              >
                <span>
                  {isActive
                    ? `Open ${p.plan_name} Dashboard`
                    : isLocked
                    ? `Locked • View ${p.plan_name} Rules`
                    : `View ${p.plan_name} & Activate`}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </m.div>
          );
        })}
      </div>
    </div>
  );
};
