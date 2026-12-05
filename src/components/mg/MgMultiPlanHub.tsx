import React, { useState, useEffect } from 'react';
import {
  Crown,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Calendar,
  TrendingUp,
  Layers,
  Upload,
  X,
  RefreshCw,
  Copy,
  ShieldCheck,
  Wallet,
  Sparkles,
  Download,
  Lock,
} from 'lucide-react';
import { User as ShoppingUser } from '../../types';

interface MgMultiPlanHubProps {
  memberId: string;
  shoppingUser: ShoppingUser;
  onRefreshParent?: () => void;
  onOpenWallets?: () => void;
}

const DURATION_BADGE: Record<string, string> = {
  '3_MONTHS': '3 Months',
  '6_MONTHS': '6 Months',
  '1_YEAR': '1 Year',
  '2_YEARS': '2 Years',
  LIFETIME: 'Lifetime',
  CUSTOM: 'Custom',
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
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [copiedLink, setCopiedLink] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Buy / Renew Modal State (6-step flow: Details -> Payment -> Proof)
  const [modalMode, setModalMode] = useState<'BUY' | 'RENEW' | null>(null);
  const [buyStep, setBuyStep] = useState<'DETAILS' | 'PAYMENT'>('DETAILS');
  const [targetCard, setTargetCard] = useState<any | null>(null);
  const [utr, setUtr] = useState('');
  const [screenshotData, setScreenshotData] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Dedicated 15-Section Active Plan Dashboard State (Plan-Isolated)
  const [dedicatedPlanDash, setDedicatedPlanDash] = useState<any | null>(null);
  const [dedicatedTab, setDedicatedTab] = useState<'OVERVIEW' | 'HISTORY' | 'REFERRALS' | 'TRANSACTIONS'>('OVERVIEW');

  // Option A / B Submit State
  const [submittingUpgrade, setSubmittingUpgrade] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [dashRes, cfgRes] = await Promise.all([
        fetch(`/api/mg/member/${encodeURIComponent(memberId)}/multi-plan-dashboard`),
        fetch('/api/mg/membership/payment-config'),
      ]);
      const dashData = await dashRes.json();
      const cfgData = await cfgRes.json();
      if (dashData.success && dashData.dashboard) {
        setDashboard(dashData.dashboard);
        if (!selectedPlanId && dashData.dashboard.plans?.length) {
          const activeCard =
            dashData.dashboard.plans.find((c: any) => c.displayStatus === 'ACTIVE' || c.displayStatus === 'GRACE_PERIOD') ||
            dashData.dashboard.plans[0];
          setSelectedPlanId(activeCard.plan.plan_id);
          setSelectedLevel(activeCard.enrollment?.current_level || 1);
        }
      }
      if (cfgData.success && cfgData.config) {
        setPaymentConfig(cfgData.config);
      }
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Failed to load multi-plan dashboard', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (memberId) loadDashboard();
  }, [memberId]);

  useEffect(() => {
    if (!memberId || !selectedPlanId) {
      setDedicatedPlanDash(null);
      return;
    }
    fetch(`/api/mg/plans/${encodeURIComponent(selectedPlanId)}/member-dashboard/${encodeURIComponent(memberId)}?_t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.dashboard) setDedicatedPlanDash(d.dashboard);
        else setDedicatedPlanDash(null);
      })
      .catch(() => setDedicatedPlanDash(null));
  }, [memberId, selectedPlanId, dashboard]);

  const handleScreenshotUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setStatusBanner({ text: 'Payment screenshot must be under 5 MB.', type: 'error' });
      return;
    }
    setScreenshotName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setScreenshotData(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const openBuyModal = (card: any) => {
    setTargetCard(card);
    setModalMode('BUY');
    setBuyStep('DETAILS');
    setUtr('');
    setScreenshotData('');
    setScreenshotName('');
  };

  const openRenewModal = (card: any) => {
    setTargetCard(card);
    setModalMode('RENEW');
    setBuyStep('PAYMENT');
    setUtr('');
    setScreenshotData('');
    setScreenshotName('');
  };

  const handleSubmitBuyOrRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCard || !utr.trim()) return;
    setSubmitting(true);
    setStatusBanner(null);
    try {
      if (modalMode === 'BUY') {
        const res = await fetch('/api/mg/plans/enroll', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shoppingUserId: shoppingUser.id,
            memberId,
            planId: targetCard.plan.plan_id,
            name: shoppingUser.name,
            email: shoppingUser.email,
            phone: shoppingUser.mobile,
            paymentUtr: utr.trim(),
            paymentScreenshotData: screenshotData,
            paymentMethod: 'UPI',
          }),
        });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Could not enroll in plan');
        setStatusBanner({
          text: `Payment submitted for "${targetCard.plan.plan_name}" under your single Member ID (${memberId})! Awaiting Admin verification & approval.`,
          type: 'success',
        });
      } else if (modalMode === 'RENEW' && targetCard.enrollment) {
        const res = await fetch(
          `/api/mg/plans/enrollments/${encodeURIComponent(targetCard.enrollment.enrollment_id)}/renew`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              paymentUtr: utr.trim(),
              paymentScreenshotData: screenshotData,
              paymentMethod: 'UPI',
            }),
          }
        );
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Renewal submission failed');
        setStatusBanner({
          text: `Renewal payment submitted for "${targetCard.plan.plan_name}". Your past history & earned balances remain preserved!`,
          type: 'success',
        });
      }
      setModalMode(null);
      await loadDashboard();
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      setStatusBanner({ text: err.message, type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlanUpgradeOption = async (card: any, chosenOption: 'OPTION_A_UPGRADE' | 'OPTION_B_CLOSE') => {
    if (!card?.enrollment) return;
    setSubmittingUpgrade(true);
    setStatusBanner(null);
    try {
      const res = await fetch('/api/mg/plans/upgrade-withdrawal/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: card.plan.plan_id,
          enrollmentId: card.enrollment.enrollment_id,
          memberId,
          currentLevel: selectedLevel,
          chosenOption,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to submit plan level request');
      setStatusBanner({
        text: `Submitted ${chosenOption === 'OPTION_A_UPGRADE' ? 'Option A (Upgrade & Balance Payout)' : 'Option B (Withdraw & Close)'} for ${card.plan.plan_name} Level ${selectedLevel}! Ref: ${data.requestCode}`,
        type: 'success',
      });
      await loadDashboard();
    } catch (err: any) {
      setStatusBanner({ text: err.message, type: 'error' });
    } finally {
      setSubmittingUpgrade(false);
    }
  };

  const handleCopyReferral = () => {
    const fullUrl = `${window.location.origin}/join/${memberId}`;
    navigator.clipboard?.writeText(fullUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  if (loading && !dashboard) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-cream-200 text-center space-y-2">
        <Crown className="w-8 h-8 mx-auto text-amber-600 animate-pulse" />
        <p className="text-sm font-black text-darkbrown-900">Loading Your MG Multi-Plan Membership Hub...</p>
      </div>
    );
  }

  if (!dashboard) return null;

  const plansList = dashboard.plans || [];
  const activePlansCount = plansList.filter(
    (c: any) => c.displayStatus === 'ACTIVE' || c.displayStatus === 'GRACE_PERIOD'
  ).length;
  const selectedCard = plansList.find((c: any) => c.plan.plan_id === selectedPlanId) || plansList[0];
  const selectedLevelCfg =
    selectedCard?.levels?.find((l: any) => Number(l.level_number) === selectedLevel) || selectedCard?.levels?.[0];
  const selectedSeniority = selectedCard?.seniorityPositions?.find(
    (p: any) => Number(p.levelNumber) === selectedLevel
  );
  const selectedLevelSlots = (selectedCard?.slotRecords || []).filter(
    (s: any) => Number(s.level_number) === selectedLevel
  );

  const maxSlots = Number(selectedLevelCfg?.max_slots_per_member || 5);
  const requiredCount = Number(selectedLevelCfg?.required_qualifying_count || 5);
  const activeSlotsEarned = Number(selectedSeniority?.activeSlotsEarned ?? selectedLevelSlots.length);
  const currentSlotProgress = Number(selectedSeniority?.currentSlotProgress || 0);

  return (
    <div className="space-y-6">
      {/* SINGLE IDENTITY & MULTI-PLAN OVERVIEW BANNER */}
      <div className="bg-gradient-to-r from-darkbrown-900 via-darkbrown-800 to-amber-900 text-white rounded-3xl p-5 sm:p-6 shadow-lg border border-amber-500/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-wider">
              One Login • One Member ID • Multiple Plans
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-black">
              {activePlansCount} / {plansList.length} Plans Active
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-white">
            MG Multi-Plan Membership Dashboard ({dashboard.memberId})
          </h3>
          <p className="text-xs text-cream-200">
            Purchase and track multiple membership plans simultaneously. Every plan maintains its own isolated Level Tracking, Seniority Queue, Slot Counter, and Payout Eligibility.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyReferral}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-black flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5 text-amber-300" />
            {copiedLink ? 'Copied Referral Link!' : `Copy /join/${dashboard.memberId}`}
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20"
            title="Refresh Plans"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* STATUS MESSAGE */}
      {statusBanner && (
        <div
          className={`p-3.5 rounded-2xl flex items-center justify-between text-xs font-bold border ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
          <button type="button" onClick={() => setStatusBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ALL AVAILABLE & ENROLLED PLANS GRID */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm sm:text-base font-black text-darkbrown-900 flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-600" />
            All MG Membership Plans
          </h4>
          <span className="text-[11px] font-bold text-gray-500">
            Click any enrolled plan to view its isolated Level &amp; Seniority Queue
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {plansList.map((card: any) => {
            const p = card.plan;
            const enr = card.enrollment;
            const status = card.displayStatus;
            const isSelected = selectedPlanId === p.plan_id;

            return (
              <div
                key={p.plan_id}
                onClick={() => {
                  setSelectedPlanId(p.plan_id);
                  setSelectedLevel(enr?.current_level || 1);
                }}
                className={`cursor-pointer bg-white rounded-3xl p-4 sm:p-5 border transition-all flex flex-col justify-between ${
                  isSelected
                    ? 'border-amber-500 ring-2 ring-amber-300/60 shadow-md'
                    : 'border-cream-200 hover:border-amber-300 shadow-2xs'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded bg-cream-100 text-darkbrown-700">
                        {p.plan_code}
                      </span>
                      <h5 className="text-base font-black text-darkbrown-900 mt-1">{p.plan_name}</h5>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                        status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : status === 'GRACE_PERIOD'
                          ? 'bg-orange-100 text-orange-800 border border-orange-200'
                          : status === 'PAYMENT_SUBMITTED'
                          ? 'bg-blue-100 text-blue-800 border border-blue-200'
                          : status === 'EXPIRED'
                          ? 'bg-red-100 text-red-800 border border-red-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {status === 'PAYMENT_SUBMITTED' ? 'PENDING APPROVAL' : status}
                    </span>
                  </div>

                  <div className="bg-cream-50 rounded-2xl p-3 border border-cream-200 flex items-baseline justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-gray-500 uppercase block">Plan Fee</span>
                      <span className="text-xl font-black text-darkbrown-900">
                        ₹{Number(p.joining_amount).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-bold text-gray-500 uppercase flex items-center justify-end gap-1">
                        <Calendar className="w-3 h-3" /> Validity
                      </span>
                      <span className="text-xs font-black text-amber-800">
                        {card.isLifetime
                          ? 'Lifetime'
                          : enr && card.remainingDays !== null
                          ? card.remainingDays > 0
                            ? `${card.remainingDays} days left`
                            : status === 'GRACE_PERIOD'
                            ? 'In 15d Grace'
                            : 'Expired'
                          : p.duration_type === 'CUSTOM'
                          ? `${p.duration_days} Days`
                          : DURATION_BADGE[p.duration_type] || p.duration_type}
                      </span>
                    </div>
                  </div>

                  {/* Quick Enrolled Status Info */}
                  {enr && (
                    <div className="text-[11px] bg-emerald-50/60 border border-emerald-100 rounded-xl p-2.5 space-y-1">
                      <div className="flex justify-between font-bold">
                        <span className="text-gray-600">Current Level</span>
                        <span className="text-darkbrown-900 font-black">Level {enr.current_level || 1}</span>
                      </div>
                      <div className="flex justify-between font-bold">
                        <span className="text-gray-600">L{enr.current_level || 1} Seniority</span>
                        <span className="font-mono font-black text-amber-800">
                          #
                          {card.seniorityPositions?.find((x: any) => x.levelNumber === (enr.current_level || 1))
                            ?.seniorityNumber || '—'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Benefits preview */}
                  <ul className="space-y-1 text-[11px] text-gray-600">
                    {(p.benefits || []).slice(0, 3).map((b: string, i: number) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Card Action Button */}
                <div className="pt-3 mt-3 border-t border-cream-200">
                  {status === 'AVAILABLE' || status === 'REJECTED' ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openBuyModal(card);
                      }}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white text-xs font-black shadow-sm flex items-center justify-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Buy {p.plan_name} (₹{Number(p.joining_amount).toLocaleString()})
                    </button>
                  ) : status === 'EXPIRED' || status === 'GRACE_PERIOD' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPlanId(p.plan_id);
                        }}
                        className="flex-1 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-900 text-[11px] font-black"
                      >
                        Track
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openRenewModal(card);
                        }}
                        className="flex-1 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-black"
                      >
                        Renew Plan
                      </button>
                    </div>
                  ) : status === 'PAYMENT_SUBMITTED' ? (
                    <div className="w-full py-2 rounded-xl bg-blue-50 text-blue-800 text-[11px] font-black text-center flex items-center justify-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> Awaiting Admin Approval
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPlanId(p.plan_id);
                        setSelectedLevel(enr?.current_level || 1);
                      }}
                      className={`w-full py-2 rounded-xl text-xs font-black transition-all ${
                        isSelected
                          ? 'bg-darkbrown-900 text-amber-300'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {isSelected ? 'Viewing Plan Tracking ↓' : 'View Level & Seniority →'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* ISOLATED PLAN-SPECIFIC LEVEL TRACKING, SENIORITY & SLOTS VIEW       */}
      {/* =================================================================== */}
      {selectedCard && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-cream-200 shadow-sm space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-cream-200">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md bg-darkbrown-900 text-amber-300 font-mono text-[10px] font-black">
                  {selectedCard.plan.plan_code}
                </span>
                <h4 className="text-base sm:text-lg font-black text-darkbrown-900">
                  {selectedCard.plan.plan_name} — Isolated Level &amp; Seniority Tracking
                </h4>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Seniority queue, slot counters, and upgrade eligibility shown below belong strictly to{' '}
                <strong>{selectedCard.plan.plan_name}</strong> and never mix with other plans.
              </p>
            </div>

            {/* Level Selector Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(selectedCard.levels || []).map((lvl: any) => (
                <button
                  key={lvl.level_number}
                  type="button"
                  onClick={() => setSelectedLevel(Number(lvl.level_number))}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all ${
                    selectedLevel === Number(lvl.level_number)
                      ? 'bg-amber-600 text-white shadow'
                      : 'bg-cream-100 text-darkbrown-800 hover:bg-cream-200'
                  }`}
                >
                  L{lvl.level_number}
                </button>
              ))}
            </div>
          </div>

          {!selectedCard.enrollment ||
          selectedCard.displayStatus === 'PAYMENT_SUBMITTED' ||
          selectedCard.displayStatus === 'PENDING_PAYMENT' ? (
            <div className="p-6 rounded-2xl bg-cream-50 border border-cream-200 text-center space-y-3">
              <Layers className="w-8 h-8 mx-auto text-amber-600" />
              <p className="text-sm font-black text-darkbrown-900">
                {selectedCard.displayStatus === 'PAYMENT_SUBMITTED'
                  ? `Your ${selectedCard.plan.plan_name} payment is under Admin review.`
                  : `You have not activated ${selectedCard.plan.plan_name} yet.`}
              </p>
              <p className="text-xs text-gray-600 max-w-md mx-auto">
                Once approved, you will automatically enter {selectedCard.plan.plan_name}&apos;s independent Level 1 Seniority Queue with your existing Member ID ({memberId}).
              </p>
              {selectedCard.displayStatus === 'AVAILABLE' && (
                <button
                  type="button"
                  onClick={() => openBuyModal(selectedCard)}
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow"
                >
                  Purchase {selectedCard.plan.plan_name} (₹{Number(selectedCard.plan.joining_amount).toLocaleString()})
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Expiry / Grace Alert */}
              {selectedCard.displayStatus === 'GRACE_PERIOD' && (
                <div className="p-3.5 rounded-2xl bg-orange-50 border border-orange-300 text-xs text-orange-900 font-bold flex flex-wrap items-center justify-between gap-2">
                  <span>
                    This plan is in its 15-day Grace Period (until{' '}
                    {selectedCard.enrollment.grace_until
                      ? new Date(selectedCard.enrollment.grace_until).toLocaleDateString()
                      : '—'}
                    ). Already-in-progress slots continue smoothly. Renew before grace expires to avoid pausing upgrades.
                  </span>
                  <button
                    type="button"
                    onClick={() => openRenewModal(selectedCard)}
                    className="px-3.5 py-1.5 rounded-xl bg-orange-600 text-white font-black text-[11px]"
                  >
                    Renew Now
                  </button>
                </div>
              )}

              {selectedCard.displayStatus === 'EXPIRED' && (
                <div className="p-3.5 rounded-2xl bg-red-50 border border-red-300 text-xs text-red-900 font-bold flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Plan expired past its 15-day grace period. Future Option A upgrades &amp; new slot progress for{' '}
                    <strong>{selectedCard.plan.plan_name}</strong> are paused until renewal. Already-earned balances &amp; your other active plans remain 100% safe!
                  </span>
                  <button
                    type="button"
                    onClick={() => openRenewModal(selectedCard)}
                    className="px-3.5 py-1.5 rounded-xl bg-red-600 text-white font-black text-[11px]"
                  >
                    Renew {selectedCard.plan.plan_name}
                  </button>
                </div>
              )}

              {/* Plan Level KPI Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">
                    {selectedCard.plan.plan_code} L{selectedLevel} Seniority
                  </span>
                  <span className="text-xl font-black text-amber-800 font-mono mt-0.5 block">
                    {selectedSeniority ? `#${selectedSeniority.seniorityNumber}` : 'Not Entered'}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Slots Completed</span>
                  <span className="text-xl font-black text-emerald-700 mt-0.5 block">
                    {activeSlotsEarned} / {maxSlots}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Incentive / Slot</span>
                  <span className="text-xl font-black text-darkbrown-900 mt-0.5 block">
                    ₹{Number(selectedLevelCfg?.incentive_amount_per_slot || 0).toLocaleString()}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Plan Referrals (L{selectedLevel})</span>
                  <span className="text-xl font-black text-indigo-700 mt-0.5 block">
                    {selectedCard.currentLevelEligibility?.completedReferrals ?? 0} /{' '}
                    {selectedLevelCfg?.referral_qualification_required ?? selectedLevel * 3}
                  </span>
                </div>
              </div>

              {/* 3-STATE BACKEND-DRIVEN SLOT CARDS (GREEN COMPLETED / BLUE IN-PROGRESS / NEUTRAL PENDING) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-black text-darkbrown-900">
                    {selectedCard.plan.plan_name} — Level {selectedLevel} Slot Progress ({requiredCount} qualifying approvals per slot)
                  </span>
                  <div className="flex items-center gap-3 text-[10px] font-bold">
                    <span className="flex items-center gap-1 text-emerald-700">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Completed
                    </span>
                    <span className="flex items-center gap-1 text-blue-700">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" /> In Progress
                    </span>
                    <span className="flex items-center gap-1 text-gray-500">
                      <span className="w-2.5 h-2.5 rounded-full bg-gray-300 inline-block" /> Pending
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  {Array.from({ length: maxSlots }, (_, idx) => {
                    const slotNum = idx + 1;
                    const slotRec = selectedLevelSlots.find((s: any) => Number(s.slot_number) === slotNum);
                    const isCompleted = Boolean(slotRec) || slotNum <= activeSlotsEarned;
                    const isInProgress =
                      !isCompleted &&
                      Boolean(selectedSeniority?.isActiveHead) &&
                      slotNum === activeSlotsEarned + 1;

                    return (
                      <div
                        key={slotNum}
                        className={`rounded-2xl p-3.5 border transition-all ${
                          isCompleted
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-950 shadow-2xs'
                            : isInProgress
                            ? 'bg-blue-50 border-blue-400 text-blue-950 ring-1 ring-blue-200'
                            : 'bg-gray-50 border-gray-200 text-gray-500'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black">Slot {slotNum}</span>
                          {isCompleted ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          ) : isInProgress ? (
                            <Clock className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-gray-400" />
                          )}
                        </div>
                        <p className="text-sm font-black mt-1.5">
                          ₹{Number(selectedLevelCfg?.incentive_amount_per_slot || 0).toLocaleString()}
                        </p>
                        <p className="text-[10px] font-bold mt-1">
                          {isCompleted
                            ? slotRec?.payment_status === 'CASH_PAID'
                              ? 'Completed • Paid'
                              : 'Completed • Approved'
                            : isInProgress
                            ? `In Progress (${currentSlotProgress}/${requiredCount})`
                            : 'Pending'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* PLAN-SCOPED OPTION A / OPTION B UPGRADE CONSOLE */}
              {selectedCard.currentLevelEligibility &&
                selectedLevel === (selectedCard.enrollment?.current_level || 1) && (
                  <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="text-xs space-y-1">
                      <p className="font-black text-darkbrown-900">
                        {selectedCard.plan.plan_name} Level {selectedLevel} Payout &amp; Upgrade Eligibility
                      </p>
                      <p className="text-gray-600">
                        Slots: <strong>{selectedCard.currentLevelEligibility.completedSlots}/{selectedCard.currentLevelEligibility.requiredSlots}</strong>{' '}
                        • Active Plan Referrals:{' '}
                        <strong>
                          {selectedCard.currentLevelEligibility.completedReferrals}/
                          {selectedCard.currentLevelEligibility.requiredReferrals}
                        </strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={
                          !selectedCard.currentLevelEligibility.isEligible ||
                          selectedCard.displayStatus === 'EXPIRED' ||
                          submittingUpgrade
                        }
                        onClick={() => handlePlanUpgradeOption(selectedCard, 'OPTION_A_UPGRADE')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 text-white text-xs font-black"
                      >
                        Option A: Upgrade to L{selectedLevel + 1}
                      </button>
                      <button
                        type="button"
                        disabled={!selectedCard.currentLevelEligibility.isEligible || submittingUpgrade}
                        onClick={() => handlePlanUpgradeOption(selectedCard, 'OPTION_B_CLOSE')}
                        className="px-4 py-2 rounded-xl bg-darkbrown-900 hover:bg-black disabled:bg-gray-300 text-amber-300 text-xs font-black"
                      >
                        Option B: Withdraw &amp; Close
                      </button>
                    </div>
                  </div>
                )}

              {/* DEDICATED ACTIVE PLAN DASHBOARD DETAILS (15 DATA POINTS, PLAN-ISOLATED) */}
              {dedicatedPlanDash && (
                <div className="pt-4 border-t border-cream-200 space-y-4" data-testid="dedicated-active-plan-dashboard">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h5 className="text-xs sm:text-sm font-black text-darkbrown-900">
                        Dedicated Plan Ledger &amp; History — {dedicatedPlanDash.planInfo?.planName}
                      </h5>
                      <p className="text-[11px] text-gray-500">
                        Activated: {dedicatedPlanDash.activationDate ? new Date(dedicatedPlanDash.activationDate).toLocaleDateString('en-IN') : '—'} •{' '}
                        {dedicatedPlanDash.expiryInfo?.isLifetime
                          ? 'Lifetime Validity'
                          : `Expires: ${dedicatedPlanDash.expiryInfo?.expiryDate ? new Date(dedicatedPlanDash.expiryInfo.expiryDate).toLocaleDateString('en-IN') : '—'}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 overflow-x-auto pb-1">
                      {(['OVERVIEW', 'HISTORY', 'REFERRALS', 'TRANSACTIONS'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setDedicatedTab(t)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black whitespace-nowrap ${
                            dedicatedTab === t ? 'bg-darkbrown-900 text-amber-300' : 'bg-cream-100 text-darkbrown-800 hover:bg-cream-200'
                          }`}
                        >
                          {t === 'OVERVIEW' && 'Benefits & Status'}
                          {t === 'HISTORY' && 'Payments & Upgrades'}
                          {t === 'REFERRALS' && `Plan Referrals (${dedicatedPlanDash.eligibleReferrals?.length || 0})`}
                          {t === 'TRANSACTIONS' && `Plan Txns (${dedicatedPlanDash.planTransactions?.length || 0})`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {dedicatedTab === 'OVERVIEW' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-1.5">
                        <span className="text-[10px] font-black uppercase text-gray-500 block">Stage Counts (L1–L7)</span>
                        <div className="flex items-center justify-between">
                          <span>Completed Levels:</span>
                          <strong className="text-emerald-700">{dedicatedPlanDash.stageCounts?.completedCount || 0}</strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>In-Progress Levels:</span>
                          <strong className="text-amber-700">{dedicatedPlanDash.stageCounts?.inProgressCount || 0}</strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Pending Levels:</span>
                          <strong className="text-gray-700">{dedicatedPlanDash.stageCounts?.pendingCount || 0}</strong>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-1.5">
                        <span className="text-[10px] font-black uppercase text-gray-500 block">Coin &amp; Wallet Allocation</span>
                        <div className="flex items-center justify-between">
                          <span>Plan MG Coins:</span>
                          <strong className="font-mono text-amber-800">{dedicatedPlanDash.coinDetails?.allocatedMgCoins || 0} MG</strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Credited Coins:</span>
                          <strong className="font-mono text-emerald-700">{dedicatedPlanDash.coinDetails?.creditedMgCoins || 0} MG</strong>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Shopping Cash Credit:</span>
                          <strong className="font-mono text-magizh-800">₹{dedicatedPlanDash.coinDetails?.allocatedShoppingCash || 0}</strong>
                        </div>
                      </div>

                      <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-1">
                        <span className="text-[10px] font-black uppercase text-gray-500 block">Included Plan Benefits</span>
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-darkbrown-800">
                          {(dedicatedPlanDash.benefits || []).length > 0 ? (
                            dedicatedPlanDash.benefits.slice(0, 4).map((b: string, idx: number) => <li key={idx}>{b}</li>)
                          ) : (
                            <li>Independent Level 1–7 Tracking, Seniority Queue &amp; Sales Incentives</li>
                          )}
                        </ul>
                      </div>
                    </div>
                  )}

                  {dedicatedTab === 'HISTORY' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-2">
                        <h6 className="font-black text-darkbrown-900">Plan Payment History</h6>
                        {(dedicatedPlanDash.paymentHistory || []).length === 0 ? (
                          <p className="text-[11px] text-gray-500">No payments recorded yet.</p>
                        ) : (
                          dedicatedPlanDash.paymentHistory.map((ph: any) => (
                            <div key={ph.enrollmentId} className="p-2 rounded-xl bg-white border border-cream-200 flex justify-between gap-2">
                              <div>
                                <span className="font-mono font-bold block">{ph.paymentUtr || ph.enrollmentId}</span>
                                <span className="text-[10px] text-gray-500">{ph.submittedAt ? new Date(ph.submittedAt).toLocaleDateString('en-IN') : ''}</span>
                              </div>
                              <div className="text-right">
                                <span className="font-mono font-black block">₹{Number(ph.amount || 0).toLocaleString('en-IN')}</span>
                                <span className="text-[10px] font-bold text-emerald-700">{ph.enrollmentStatus}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-2">
                        <h6 className="font-black text-darkbrown-900">Plan Upgrade &amp; Payout History</h6>
                        {(dedicatedPlanDash.upgradeHistory || []).length === 0 ? (
                          <p className="text-[11px] text-gray-500">No level upgrade requests submitted for this plan yet.</p>
                        ) : (
                          dedicatedPlanDash.upgradeHistory.map((uh: any) => (
                            <div key={uh.request_code} className="p-2 rounded-xl bg-white border border-cream-200 flex justify-between gap-2">
                              <div>
                                <span className="font-bold block">Level {uh.current_level} ({uh.chosen_option})</span>
                                <span className="font-mono text-[10px] text-gray-500">{uh.request_code}</span>
                              </div>
                              <div className="text-right">
                                <span className="font-mono font-black block">₹{Number(uh.requested_cash_withdrawal || 0).toLocaleString('en-IN')}</span>
                                <span className="text-[10px] font-bold text-amber-700">{uh.cash_paid_status}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {dedicatedTab === 'REFERRALS' && (
                    <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-2 text-xs">
                      <h6 className="font-black text-darkbrown-900">Eligible Referrals for {dedicatedPlanDash.planInfo?.planName}</h6>
                      {(dedicatedPlanDash.eligibleReferrals || []).length === 0 ? (
                        <p className="text-[11px] text-gray-500">No members referred into this plan yet.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {dedicatedPlanDash.eligibleReferrals.map((er: any) => (
                            <div key={er.member_id} className="p-2 rounded-xl bg-white border border-cream-200 flex justify-between items-center">
                              <div>
                                <span className="font-bold block">{er.name}</span>
                                <span className="font-mono text-[10px] text-amber-800">{er.member_id}</span>
                              </div>
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                {er.enrollment_status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {dedicatedTab === 'TRANSACTIONS' && (
                    <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 space-y-2 text-xs">
                      <h6 className="font-black text-darkbrown-900">Plan-Wise Wallet Transactions</h6>
                      {(dedicatedPlanDash.planTransactions || []).length === 0 ? (
                        <p className="text-[11px] text-gray-500">No plan-specific wallet transactions recorded yet.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {dedicatedPlanDash.planTransactions.slice(0, 10).map((tx: any) => (
                            <div key={tx.tx_id} className="p-2 rounded-xl bg-white border border-cream-200 flex justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-bold block truncate">{tx.description}</span>
                                <span className="text-[10px] text-gray-500">{tx.wallet_type} • {tx.created_at ? new Date(tx.created_at).toLocaleDateString('en-IN') : ''}</span>
                              </div>
                              <span className={`font-mono font-black shrink-0 ${tx.type === 'CREDIT' ? 'text-emerald-700' : 'text-rose-600'}`}>
                                {tx.type === 'CREDIT' ? '+' : '-'}₹{Number(tx.amount || 0).toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* PLAN-WISE INCOME TABLE + CONSOLIDATED READ-ONLY SUMMARY (SECTION 8) */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-3xl p-5 border border-cream-200 shadow-sm space-y-3">
          <h4 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            Plan-Wise Income Breakdown (Strictly Isolated Ledgers)
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-cream-100 text-darkbrown-800 font-black uppercase text-[10px]">
                  <th className="p-2.5 rounded-l-xl">Plan</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Referral Income</th>
                  <th className="p-2.5">Level Incentive</th>
                  <th className="p-2.5 rounded-r-xl text-right">Plan Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {(dashboard.planWiseIncome || []).map((row: any) => (
                  <tr key={row.planId}>
                    <td className="p-2.5 font-black text-darkbrown-900">{row.planName}</td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-cream-100 text-darkbrown-800">
                        {row.status}
                      </span>
                    </td>
                    <td className="p-2.5 font-mono font-bold text-indigo-700">
                      ₹{Number(row.referralIncome || 0).toLocaleString()}
                    </td>
                    <td className="p-2.5 font-mono font-bold text-amber-800">
                      ₹{Number((row.levelIncentiveApproved || 0) + (row.levelIncentivePaid || 0)).toLocaleString()}
                    </td>
                    <td className="p-2.5 font-mono font-black text-emerald-800 text-right">
                      ₹{Number(row.totalPlanIncome || 0).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Consolidated Read-Only Display Summary */}
        <div className="bg-gradient-to-br from-emerald-950 via-darkbrown-900 to-darkbrown-950 text-white rounded-3xl p-5 shadow-md space-y-3 border border-emerald-500/30">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-black text-amber-300 flex items-center gap-1.5">
              <Wallet className="w-4 h-4" /> Consolidated Income
            </h4>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-emerald-200">
              Read-Only Summary
            </span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-cream-200">Total Referral Wallet</span>
              <span className="font-mono font-black text-emerald-300">
                ₹{Number(dashboard.consolidatedSummary?.referralWalletBalance || 0).toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-cream-200">Approved Level Incentive</span>
              <span className="font-mono font-black text-amber-300">
                ₹{Number(dashboard.consolidatedSummary?.totalLevelIncentiveApproved || 0).toLocaleString()}
              </span>
            </div>
            <div className="border-t border-white/15 pt-2 flex justify-between text-sm">
              <span className="font-black">Total Income</span>
              <span className="font-mono font-black text-white">
                ₹{Number(dashboard.consolidatedSummary?.totalIncome || 0).toLocaleString()}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white/10 flex justify-between items-center">
              <span className="text-[11px] font-bold text-emerald-200">Eligible Withdrawal</span>
              <span className="font-mono font-black text-emerald-300 text-sm">
                ₹{Number(dashboard.consolidatedSummary?.eligibleWithdrawalAmount || 0).toLocaleString()}
              </span>
            </div>
            <p className="text-[10px] text-cream-200/80">
              Referral withdrawal minimum ₹500 and plan-specific level slot eligibility rules remain unchanged.
            </p>
          </div>
          {onOpenWallets && (
            <button
              type="button"
              onClick={onOpenWallets}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-darkbrown-950 text-xs font-black"
            >
              Manage Wallets &amp; Withdrawals →
            </button>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* 6-STEP PLAN SELECTION, DETAILS & PAYMENT SUBMISSION MODAL           */}
      {/* =================================================================== */}
      {modalMode && targetCard && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-cream-200 my-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-amber-600" />
                  {modalMode === 'RENEW'
                    ? `Renew ${targetCard.plan.plan_name}`
                    : buyStep === 'DETAILS'
                    ? `Step 2: ${targetCard.plan.plan_name} Details`
                    : `Step 3 & 4: Pay & Submit Proof — ${targetCard.plan.plan_name}`}
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Member ID: <strong className="font-mono text-amber-900">{memberId}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setModalMode(null)} className="p-1.5 rounded-xl bg-cream-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalMode === 'BUY' && buyStep === 'DETAILS' ? (
              <div className="space-y-4 text-xs" data-testid="plan-details-step">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                    <span className="text-[10px] font-bold text-amber-800 uppercase block">Plan Price</span>
                    <span className="text-base font-mono font-black text-darkbrown-900">
                      ₹{Number(targetCard.plan.joining_amount).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                    <span className="text-[10px] font-bold text-gray-500 uppercase block">Duration</span>
                    <span className="text-sm font-black text-darkbrown-900">
                      {DURATION_BADGE[targetCard.plan.duration_type] || targetCard.plan.duration_type}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                    <span className="text-[10px] font-bold text-emerald-800 uppercase block">MG Coin Credit</span>
                    <span className="text-sm font-mono font-black text-emerald-900">
                      {Number(targetCard.plan.activation_mg_coins || 0).toLocaleString('en-IN')} MG
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200">
                    <span className="text-[10px] font-bold text-blue-800 uppercase block">Shopping Cash</span>
                    <span className="text-sm font-mono font-black text-blue-900">
                      ₹{Number(targetCard.plan.activation_shopping_cash || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {targetCard.plan.description && (
                  <p className="text-gray-700 leading-relaxed">{targetCard.plan.description}</p>
                )}

                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200 space-y-1.5">
                  <h4 className="font-black text-darkbrown-900">Plan Benefits</h4>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-darkbrown-800">
                    {(targetCard.plan.benefits || []).length > 0 ? (
                      targetCard.plan.benefits.map((b: string, i: number) => <li key={i}>{b}</li>)
                    ) : (
                      <>
                        <li>Independent Level 1–7 Tracking &amp; Seniority Queue isolated strictly to this plan</li>
                        <li>Same Member ID ({memberId}) and canonical referral link across all plans</li>
                      </>
                    )}
                  </ul>
                </div>

                {Array.isArray(targetCard.levels) && targetCard.levels.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-black text-darkbrown-900">Applicable Level 1–7 Structure</h4>
                    <div className="overflow-x-auto rounded-2xl border border-cream-200">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-cream-100 text-darkbrown-900 font-black">
                          <tr>
                            <th className="p-2">Level</th>
                            <th className="p-2">Upgrade</th>
                            <th className="p-2">Slots</th>
                            <th className="p-2">Slot Incentive</th>
                            <th className="p-2">Referrals</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-cream-100">
                          {targetCard.levels.map((l: any) => (
                            <tr key={l.level_number}>
                              <td className="p-2 font-bold">{l.name || `L${l.level_number}`}</td>
                              <td className="p-2 font-mono">₹{Number(l.upgrade_amount || 0).toLocaleString('en-IN')}</td>
                              <td className="p-2">{l.max_slots_per_member} x {l.required_qualifying_count}</td>
                              <td className="p-2 font-mono font-bold text-emerald-700">₹{Number(l.incentive_amount_per_slot || 0).toLocaleString('en-IN')}</td>
                              <td className="p-2">{l.referral_qualification_required}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-[11px] text-gray-600">
                  <strong>Terms &amp; Activation Policy:</strong> Submitting payment proof enters Admin Verification queue. Only this selected plan ({targetCard.plan.plan_name}) is activated upon Admin approval. Existing plans and wallets remain unaffected.
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModalMode(null)} className="px-4 py-2 rounded-xl font-bold text-gray-600">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuyStep('PAYMENT')}
                    className="px-5 py-2.5 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white font-black shadow"
                  >
                    Proceed to Payment (Step 3) &rarr;
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                  <div className="flex justify-between font-bold">
                    <span className="text-amber-900">Member ID (Same ID Reused)</span>
                    <span className="font-mono font-black text-darkbrown-900">{memberId}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span className="text-amber-900">Amount Payable</span>
                    <span className="font-mono text-base font-black text-darkbrown-900">
                      ₹{Number(targetCard.plan.joining_amount).toLocaleString()}
                    </span>
                  </div>
                  {paymentConfig && (
                    <div className="pt-2 border-t border-amber-200/70 space-y-1 text-[11px] text-darkbrown-800">
                      <p>
                        <strong>UPI ID:</strong> {paymentConfig.upi_id} ({paymentConfig.merchant_name})
                      </p>
                      <p>
                        <strong>Bank:</strong> {paymentConfig.bank_name} • A/C: {paymentConfig.account_number} • IFSC:{' '}
                        {paymentConfig.ifsc_code}
                      </p>
                      {paymentConfig.qr_image_url && (
                        <div className="pt-2 flex flex-col items-center gap-1.5">
                          <img
                            src={paymentConfig.qr_image_url}
                            alt="Company UPI QR"
                            className="w-36 h-36 rounded-xl border border-amber-300 bg-white p-1 object-contain"
                          />
                          <a
                            href={paymentConfig.qr_image_url}
                            download={`Magizh_${targetCard.plan.plan_code}_QR.png`}
                            className="inline-flex items-center gap-1 text-[11px] font-black text-amber-800 hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" /> Download QR Code
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <form onSubmit={handleSubmitBuyOrRenew} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-bold mb-1">Bank UTR / UPI Transaction Reference *</label>
                    <input
                      type="text"
                      required
                      placeholder="Enter 12-digit UTR / Ref Number"
                      value={utr}
                      onChange={(e) => setUtr(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-cream-300 font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Upload Payment Screenshot (PNG / JPG)</label>
                    <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-amber-300 bg-cream-50 hover:bg-amber-50 cursor-pointer font-bold text-amber-900">
                      <Upload className="w-4 h-4" />
                      <span>{screenshotName || 'Choose Payment Screenshot File'}</span>
                      <input type="file" accept="image/*" onChange={handleScreenshotUpload} className="hidden" />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2">
                    {modalMode === 'BUY' ? (
                      <button type="button" onClick={() => setBuyStep('DETAILS')} className="px-3 py-2 rounded-xl font-bold text-darkbrown-700 hover:bg-cream-100">
                        &larr; Back to Plan Details
                      </button>
                    ) : <span />}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setModalMode(null)}
                        className="px-4 py-2 rounded-xl font-bold text-gray-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black shadow disabled:opacity-50"
                      >
                        {submitting
                          ? 'Submitting...'
                          : modalMode === 'RENEW'
                          ? 'Submit Renewal Proof'
                          : `Submit ${targetCard.plan.plan_name} Payment`}
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
