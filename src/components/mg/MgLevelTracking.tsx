import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Layers,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  Crown,
} from 'lucide-react';
import { UserProfile } from '../../types/mg';

interface MgLevelTrackingProps {
  user: UserProfile;
  onOpenIncentive?: () => void;
}

export const MgLevelTracking: React.FC<MgLevelTrackingProps> = ({ user, onOpenIncentive }) => {
  const memberId = user.member_id || (user as any).memberId;
  const [plans, setPlans] = useState<any[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [planDashboard, setPlanDashboard] = useState<any | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [claimingRef, setClaimingRef] = useState<string | null>(null);
  const [claimsByRef, setClaimsByRef] = useState<Record<string, any>>({});
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadClaimsMap = async () => {
    try {
      const res = await fetch(`/api/mg/incentives/dashboard/${encodeURIComponent(memberId)}?_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.dashboard) {
        const m: Record<string, any> = {};
        for (const c of data.dashboard.claimedHistory || []) m[String(c.source_ref_id)] = c;
        setClaimsByRef(m);
      }
    } catch (_) {}
  };

  const loadPlans = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/mg/member/${encodeURIComponent(memberId)}/multi-plan-dashboard?_t=${Date.now()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success && data.dashboard?.plans?.length) {
        const list = data.dashboard.plans;
        setPlans(list);
        if (!selectedPlanId) {
          // Prefer an ACTIVE plan (never force Starter if only Growth/Premium/Elite is active!)
          const firstActive = list.find((c: any) => c.displayStatus === 'ACTIVE' || c.displayStatus === 'GRACE_PERIOD');
          setSelectedPlanId((firstActive || list[0]).plan.plan_id);
        }
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  const loadSelectedPlanTracking = async (planId: string) => {
    if (!planId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/mg/plans/${encodeURIComponent(planId)}/member-dashboard/${encodeURIComponent(memberId)}?_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data.success && data.dashboard) {
        setPlanDashboard(data.dashboard);
        setSelectedLevel(Number(data.dashboard.currentLevel || 1));
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (memberId) {
      loadPlans();
      loadClaimsMap();
    }
  }, [memberId]);

  useEffect(() => {
    if (selectedPlanId) loadSelectedPlanTracking(selectedPlanId);
  }, [selectedPlanId]);

  // On mobile (<1024px), position directly at the Plan-Wise Level Tracking / Upgrade heading
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.requestAnimationFrame(() =>
        window.setTimeout(() => {
          const el = document.getElementById('mg-level-tracking-heading');
          if (el) {
            const y = el.getBoundingClientRect().top + window.scrollY - 76;
            window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
          }
        }, 80)
      );
    }
  }, []);

  const handleClaimIncentive = async (payload: { sourceRefId?: string; claimCategory?: string; planId?: string }) => {
    const key = payload.sourceRefId || payload.claimCategory || 'ALL';
    setClaimingRef(key);
    setNotice(null);
    try {
      const res = await fetch('/api/mg/incentives/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, ...payload }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Claim failed');
      setNotice({ type: 'success', text: data.message || 'Claimed into your Central Withdrawal Balance!' });
      await loadClaimsMap();
      if (selectedPlanId) loadSelectedPlanTracking(selectedPlanId);
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setClaimingRef(null);
    }
  };

  const levelTracking = planDashboard?.levelTracking || [];
  const activeLvl = levelTracking.find((l: any) => Number(l.levelNumber) === selectedLevel) || levelTracking[0];
  const slotRecs = (planDashboard?.slotProgress?.records || []).filter((s: any) => Number(s.level_number) === selectedLevel);
  const pInfo = planDashboard?.planInfo;
  const isActive = planDashboard?.expiryInfo?.status === 'ACTIVE' || planDashboard?.expiryInfo?.status === 'GRACE_PERIOD';

  return (
    <div id="mg-level-tracking-heading" className="space-y-5 scroll-mt-20" data-testid="plan-wise-level-tracking">
      {/* PLAN SELECTOR HEADER */}
      <div className="bg-gradient-to-r from-darkbrown-900 via-magizh-900 to-amber-900 text-white rounded-3xl p-5 shadow-lg space-y-3 border border-amber-500/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-black flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-amber-300" />
              <span>Plan-Wise Level Tracking (Level 1 to Level 7)</span>
            </h2>
            <p className="text-xs text-cream-200 mt-0.5">
              Select any membership plan below to track its isolated levels, slot progress, upgrade eligibility, and incentives.
            </p>
          </div>
          <button
            type="button"
            onClick={() => selectedPlanId && loadSelectedPlanTracking(selectedPlanId)}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {/* 4-PLAN SWITCHER TABS */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {plans.map((c: any) => {
            const p = c.plan;
            const active = c.displayStatus === 'ACTIVE' || c.displayStatus === 'GRACE_PERIOD';
            return (
              <button
                key={p.plan_id}
                type="button"
                onClick={() => setSelectedPlanId(p.plan_id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap border transition-all ${
                  selectedPlanId === p.plan_id
                    ? 'bg-amber-400 text-darkbrown-950 border-amber-300 shadow'
                    : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
                }`}
              >
                <span>{p.plan_name}</span>
                <span className="ml-1.5 text-[10px] opacity-80">
                  ({active ? 'Active' : c.displayStatus === 'PAYMENT_SUBMITTED' ? 'Pending' : 'Inactive'})
                </span>
              </button>
            );
          })}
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
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {loading || !planDashboard ? (
        <div className="bg-white rounded-3xl p-8 border border-cream-200 text-center space-y-2">
          <Crown className="w-8 h-8 mx-auto text-amber-600 animate-pulse" />
          <p className="text-xs font-bold text-gray-500">Loading selected plan level tracking...</p>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-sm space-y-5 text-xs" data-plan-id={pInfo.planId}>
          {/* Selected Plan Context Banner (NO SENIORITY NUMBERS!) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
            <div>
              <span className="text-[10px] font-black uppercase text-amber-700 block">{pInfo.planCode} PLAN LEVEL TRACKING</span>
              <h3 className="text-base sm:text-lg font-black text-darkbrown-900">{pInfo.planName} — ₹{Number(pInfo.price).toLocaleString('en-IN')}</h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-black text-[11px]">
                Workflow Status: {planDashboard.seniorityDisplayStatus || 'Pending'}
              </span>
              <span className="px-3 py-1 rounded-full bg-cream-100 border border-cream-200 text-darkbrown-800 font-bold text-[11px]">
                Completed: {planDashboard.stageCounts?.completedCount || 0} • In Progress: {planDashboard.stageCounts?.inProgressCount || 0} • Pending: {planDashboard.stageCounts?.pendingCount || 0}
              </span>
            </div>
          </div>

          {!isActive && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>{pInfo.planName}</strong> is currently <strong>{planDashboard.expiryInfo?.status || 'Not Activated'}</strong>. Activate this plan from <strong>1. Membership Plans</strong> to begin Level 1 tracking. Below is {pInfo.planName}&apos;s configured L1–L7 rule structure.
              </span>
            </div>
          )}

          {/* Level 1-7 Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {levelTracking.map((lvl: any) => (
              <button
                key={lvl.levelNumber}
                type="button"
                onClick={() => setSelectedLevel(Number(lvl.levelNumber))}
                className={`px-3 py-2 rounded-xl text-xs font-black whitespace-nowrap border ${
                  selectedLevel === Number(lvl.levelNumber)
                    ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                    : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
                }`}
              >
                L{lvl.levelNumber} • {lvl.stageStatus === 'COMPLETED' ? 'Completed' : lvl.stageStatus === 'IN_PROGRESS' ? 'In Progress' : 'Pending'}
              </button>
            ))}
          </div>

          {activeLvl && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Level &amp; Upgrade Fee</span>
                  <span className="font-black text-darkbrown-900 block mt-0.5">{activeLvl.levelName}</span>
                  <span className="font-mono font-black text-amber-800">₹{Number(activeLvl.upgradeAmount || 0).toLocaleString('en-IN')}</span>
                </div>
                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Current Status</span>
                  <span className="text-sm font-black text-emerald-800 block mt-1">
                    {activeLvl.stageStatus === 'COMPLETED'
                      ? 'Completed'
                      : activeLvl.stageStatus === 'IN_PROGRESS'
                      ? 'In Progress'
                      : 'Pending'}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Slots &amp; Counter</span>
                  <span className="text-sm font-black text-darkbrown-900 block mt-1">
                    {activeLvl.activeSlotsEarned} / {activeLvl.maxSlotsPerMember} Slots
                  </span>
                  <span className="text-[10px] text-gray-500">
                    Activation Counter: {activeLvl.currentSlotProgress}/{activeLvl.requiredQualifyingCount}
                  </span>
                </div>
                <div className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Incentive Potential</span>
                  <span className="text-sm font-mono font-black text-emerald-700 block mt-1">
                    ₹{Number(activeLvl.totalLevelIncentive || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-gray-500">
                    ₹{Number(activeLvl.incentivePerSlot || 0).toLocaleString('en-IN')} / slot • {activeLvl.referralQualificationRequired} Refs
                  </span>
                </div>
              </div>

              {/* Slot Cards (With Individual Claim Buttons — NO Plan-Wise Withdrawal!) */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {Array.from({ length: Number(activeLvl.maxSlotsPerMember || 5) }, (_, idx) => {
                  const slotNum = idx + 1;
                  const rec = slotRecs.find((s: any) => Number(s.slot_number) === slotNum);
                  const earned = Boolean(rec);
                  const slotRefId = rec ? `PLAN_SLOT:${rec.slot_id}` : '';
                  const isClaimed = Boolean(slotRefId && claimsByRef[slotRefId]);
                  const isLegacyPaid = Boolean(rec && rec.payment_status === 'CASH_PAID' && !isClaimed);
                  const inProg = !earned && slotNum === Number(activeLvl.activeSlotsEarned || 0) + 1 && activeLvl.stageStatus === 'IN_PROGRESS';
                  return (
                    <div
                      key={slotNum}
                      className={`p-3 rounded-2xl border text-center flex flex-col justify-between gap-1.5 ${
                        earned
                          ? 'bg-emerald-50 border-emerald-300'
                          : inProg
                          ? 'bg-amber-50 border-amber-300'
                          : 'bg-gray-50 border-gray-200'
                      }`}
                    >
                      <div>
                        <span className="text-[10px] font-black uppercase text-gray-500 block">Slot {slotNum}</span>
                        <span className="font-mono font-black text-darkbrown-900 block mt-0.5">
                          ₹{Number(activeLvl.incentivePerSlot || 0).toLocaleString('en-IN')}
                        </span>
                        <span className="text-[10px] font-bold block mt-1">
                          {earned
                            ? isClaimed
                              ? 'Claimed to Central'
                              : isLegacyPaid
                              ? 'Completed • Settled'
                              : 'Completed • Ready'
                            : inProg
                            ? 'In Progress'
                            : 'Pending'}
                        </span>
                      </div>
                      {earned && !isClaimed && !isLegacyPaid && (
                        <button
                          type="button"
                          disabled={claimingRef === slotRefId}
                          onClick={() => handleClaimIncentive({ sourceRefId: slotRefId })}
                          className="w-full py-1.5 px-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-[10px]"
                        >
                          {claimingRef === slotRefId ? 'Claiming...' : 'Claim'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Claim & Central Withdrawal Redirect (NO Plan-wise Withdrawal Buttons!) */}
              {isActive && planDashboard.currentLevelEligibility && selectedLevel === Number(planDashboard.currentLevel || 1) && (
                <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-black text-darkbrown-900 flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-amber-600" />
                      <span>{pInfo.planName} Level {selectedLevel} Eligibility &amp; Claim</span>
                    </p>
                    <p className="text-[11px] text-gray-600 mt-0.5">
                      Upgrade Eligibility:{' '}
                      <strong className={planDashboard.currentLevelEligibility.isEligible ? 'text-emerald-700' : 'text-amber-700'}>
                        {planDashboard.currentLevelEligibility.isEligible ? 'Eligible for Next Level' : 'In Progress'}
                      </strong>{' '}
                      • Slots:{' '}
                      <strong>{planDashboard.currentLevelEligibility.completedSlots}/{planDashboard.currentLevelEligibility.requiredSlots}</strong> • Plan Referrals:{' '}
                      <strong>{planDashboard.currentLevelEligibility.completedReferrals}/{planDashboard.currentLevelEligibility.requiredReferrals}</strong>
                    </p>
                    <p className="text-[10px] text-gray-500 mt-0.5">
                      Claim earned slot/level incentives into your Central Balance. Withdrawals &amp; Next Level Upgrades are processed only on the Main Incentive &amp; Withdrawal page.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={Boolean(claimingRef)}
                      onClick={() => handleClaimIncentive({ claimCategory: 'ALL', planId: pInfo.planId })}
                      className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-gray-300 text-white font-black"
                    >
                      {claimingRef === 'ALL' ? 'Claiming...' : 'Claim Plan Incentives'}
                    </button>
                    {onOpenIncentive && (
                      <button
                        type="button"
                        onClick={onOpenIncentive}
                        className="px-4 py-2 rounded-xl bg-darkbrown-900 hover:bg-black text-amber-300 font-black"
                      >
                        Go to Incentive &amp; Central Withdrawal &rarr;
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
