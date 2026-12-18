import React, { useState, useEffect } from 'react';
import { Share2, Copy, Check, Users, ShieldCheck, MessageCircle, Layers } from 'lucide-react';
import { UserProfile } from '../../types/mg';

interface ReferralHubProps {
  user: UserProfile;
  onOpenIncentive?: () => void;
}

export const ReferralHub: React.FC<ReferralHubProps> = ({ user, onOpenIncentive }) => {
  const [selectedPlanId, setSelectedPlanId] = useState<string>('ALL');
  const [plans, setPlans] = useState<any[]>([]);
  const [referralData, setReferralData] = useState<any | null>(null);
  const [planWiseQualification, setPlanWiseQualification] = useState<any | null>(null);
  const [allFiveLevelLedger, setAllFiveLevelLedger] = useState<any[]>([]);
  const [planScopedData, setPlanScopedData] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTierTab, setActiveTierTab] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [refClaimStats, setRefClaimStats] = useState<{ earned: number; claimed: number; pendingClaim: number }>({ earned: 0, claimed: 0, pendingClaim: 0 });
  const [claimingRef, setClaimingRef] = useState(false);
  const [claimMsg, setClaimMsg] = useState<string | null>(null);
  const [commissionAlerts, setCommissionAlerts] = useState<any[]>([]);

  const loadCommissionAlerts = async () => {
    try {
      const res = await fetch(`/api/mg/notifications/commission/${encodeURIComponent(user.member_id)}?limit=15&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.notifications)) {
        setCommissionAlerts(data.notifications);
      }
    } catch (_) {}
  };

  const handleMarkAlertsRead = async () => {
    try {
      await fetch('/api/mg/notifications/commission/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: user.member_id }),
      });
      setCommissionAlerts((prev) => prev.map((a) => ({ ...a, is_read: 1 })));
    } catch (_) {}
  };

  const loadRefClaimStats = async () => {
    try {
      const res = await fetch(`/api/mg/incentives/dashboard/${encodeURIComponent(user.member_id)}?_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      const cat = data?.dashboard?.byCategory?.REFERRAL_INCOME;
      if (cat) {
        setRefClaimStats({
          earned: Number(cat.earned || 0),
          claimed: Number(cat.claimed || 0),
          pendingClaim: Number(cat.pendingClaim || 0),
        });
      }
    } catch (_) {}
  };

  const handleClaimReferralToCentral = async () => {
    setClaimingRef(true);
    setClaimMsg(null);
    try {
      const res = await fetch('/api/mg/incentives/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: user.member_id, claimCategory: 'REFERRAL_INCOME' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setClaimMsg(data.message || 'Referral income claimed to Central Withdrawal Balance!');
        loadRefClaimStats();
      } else {
        setClaimMsg(data.error || 'Nothing pending to claim.');
      }
    } catch (err: any) {
      setClaimMsg(err.message || 'Claim failed.');
    } finally {
      setClaimingRef(false);
    }
  };

  // Authoritative primary referral link format: /register?ref=MGxxxxx
  const deployedOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://magizhgroups.in';
  const referralLink = `${deployedOrigin}/register?ref=${user.member_id}`;

  const fetchReferralData = async (planId: string) => {
    setIsLoading(true);
    try {
      const res = await fetch(
        `/api/mg/referral/plan-summary/${encodeURIComponent(user.member_id)}?planId=${encodeURIComponent(planId)}&_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data.success) {
        if (Array.isArray(data.plans)) setPlans(data.plans);
        if (data.planWiseQualification) setPlanWiseQualification(data.planWiseQualification);
        if (data.scope === 'ALL') {
          setReferralData(data.referral);
          setAllFiveLevelLedger(data.fiveLevelLedger || []);
          setPlanScopedData(null);
        } else {
          setPlanScopedData(data.planReferralSummary);
        }
      }
    } catch (err) {
      console.error('Failed to fetch plan-wise referral data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReferralData(selectedPlanId);
    loadRefClaimStats();
    loadCommissionAlerts();
  }, [user.member_id, selectedPlanId]);

  const handleCopyLink = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(
      `Join MAGIZH SHOPPING & MG Membership with my official referral link!\n\n` +
      `Register here: ${referralLink}\n` +
      `Referral Member ID: ${user.member_id}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const cfg = referralData?.fiveLevelConfig || {};
  const tierInfo: Record<1 | 2 | 3 | 4 | 5, { flat: number; rate: number; enabled: boolean }> = {
    1: { flat: Number(cfg.starter_l1_flat_amount ?? 20), rate: Number(cfg.l1_rate_percent ?? 2), enabled: cfg.l1_enabled !== false },
    2: { flat: Number(cfg.starter_l2_flat_amount ?? 30), rate: Number(cfg.l2_rate_percent ?? 3), enabled: cfg.l2_enabled !== false },
    3: { flat: Number(cfg.starter_l3_flat_amount ?? 50), rate: Number(cfg.l3_rate_percent ?? 5), enabled: cfg.l3_enabled !== false },
    4: { flat: Number(cfg.starter_l4_flat_amount ?? 100), rate: Number(cfg.l4_rate_percent ?? 10), enabled: cfg.l4_enabled !== false },
    5: { flat: Number(cfg.starter_l5_flat_amount ?? 0), rate: Number(cfg.l5_rate_percent ?? 0), enabled: Boolean(cfg.l5_enabled) },
  };

  const currentTierMembers = referralData?.network?.[activeTierTab] || [];

  return (
    <div className="space-y-5" data-testid="plan-wise-referral-hub">
      {/* PRIMARY REFERRAL LINK SHARE BAR */}
      <div className="bg-gradient-to-br from-amber-600 via-amber-700 to-darkbrown-900 rounded-3xl p-5 text-white shadow-lg space-y-3 border border-amber-500/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <Share2 className="w-5 h-5" />
              <span>Your Primary Referral Link (Auto-Opens Registration &amp; Locks ID)</span>
            </h3>
            <p className="text-xs text-amber-100 mt-0.5">
              One canonical referral link across all 4 Membership Plans &amp; 5 Referral Levels.
            </p>
          </div>
          <span className="font-mono text-xs font-black bg-black/30 px-3 py-1.5 rounded-xl border border-white/15 self-start sm:self-auto">
            Member ID: {user.member_id}
          </span>
        </div>

        <div className="bg-white/10 p-2.5 rounded-2xl border border-white/20 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            readOnly
            value={referralLink}
            className="flex-1 bg-black/20 text-white font-mono text-xs px-3 py-2 rounded-xl border border-white/10 min-w-0"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-white text-darkbrown-900 hover:bg-cream-100 font-black text-xs flex items-center justify-center gap-1.5"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-amber-600" />}
              <span>{copied ? 'Copied!' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </button>
          </div>
        </div>
      </div>

      {/* REFERRAL INCOME CLAIM BAR -> CENTRAL WITHDRAWAL BALANCE */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div>
          <div className="font-black text-emerald-950 text-sm">
            Available Referral Income to Claim: <span className="font-mono">₹{refClaimStats.pendingClaim.toLocaleString('en-IN')}</span>
          </div>
          <p className="text-[11px] text-emerald-800 mt-0.5">
            Total Earned: <strong>₹{refClaimStats.earned.toLocaleString('en-IN')}</strong> • Already Claimed to Central Balance:{' '}
            <strong>₹{refClaimStats.claimed.toLocaleString('en-IN')}</strong>
          </p>
          {claimMsg && <p className="text-[11px] font-bold text-emerald-900 mt-1">{claimMsg}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refClaimStats.pendingClaim <= 0 || claimingRef}
            onClick={handleClaimReferralToCentral}
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-gray-300 text-white font-black text-xs"
          >
            {claimingRef ? 'Claiming...' : `Claim Referral Income (₹${refClaimStats.pendingClaim.toLocaleString('en-IN')})`}
          </button>
          {onOpenIncentive && (
            <button
              type="button"
              onClick={onOpenIncentive}
              className="px-3.5 py-2 rounded-xl bg-darkbrown-900 text-amber-300 font-black text-xs"
            >
              Open Central Withdrawal &rarr;
            </button>
          )}
        </div>
      </div>

      {/* PHASE 3: SHORT DYNAMIC TAMIL MISSED-COMMISSION ALERTS */}
      {commissionAlerts.length > 0 && (
        <div
          data-testid="referral-hub-commission-alerts"
          className="bg-amber-50 border border-amber-300 rounded-3xl p-4 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-amber-950">
              Referral Commission Alerts ({commissionAlerts.filter((a) => !a.is_read).length} Unread)
            </span>
            {commissionAlerts.some((a) => !a.is_read) && (
              <button
                type="button"
                onClick={handleMarkAlertsRead}
                className="text-[11px] font-bold text-amber-900 hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="space-y-1.5 max-h-52 overflow-y-auto">
            {commissionAlerts.slice(0, 8).map((a) => (
              <div
                key={a.notification_id}
                className={`p-2.5 rounded-2xl border ${a.is_read ? 'bg-white/70 border-amber-200/70 text-gray-700' : 'bg-white border-amber-300 text-darkbrown-900 font-bold'}`}
              >
                <p className="leading-relaxed break-words">{a.message}</p>
                <span className="text-[10px] text-gray-500 block mt-0.5">
                  {a.plan_name ? `${a.plan_name} • ` : ''}Level {a.upgrade_level} • {new Date(a.created_at).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* V6.6 PLAN-WISE DIRECT REFERRAL QUALIFICATION MATRIX (ONE NETWORK, INDEPENDENT PLAN COUNTS: L1=3..L7=21) */}
      {planWiseQualification && Array.isArray(planWiseQualification.plans) && (
        <div
          data-testid="plan-wise-referral-qualification-matrix"
          className="bg-white rounded-3xl border border-cream-300/90 p-4 sm:p-5 shadow-soft space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
            <div>
              <h4 className="text-sm sm:text-base font-black text-darkbrown-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Plan-Wise Direct Referral Qualification (L1–L7)</span>
              </h4>
              <p className="text-[11px] text-gray-600 mt-0.5">
                One common Referral Network ({planWiseQualification.totalDirectReferrals} total direct referrals) evaluated independently by each Plan activated (L1: 3, L2: 6, L3: 9, L4: 12, L5: 15, L6: 18, L7: 21).
              </p>
            </div>
            <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto shrink-0">
              Independent Per Plan
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {planWiseQualification.plans.map((pq: any) => (
              <div
                key={pq.planId}
                data-testid={`plan-ref-qual-${pq.planCode}`}
                className={`rounded-2xl p-3.5 border space-y-2.5 ${
                  pq.sponsorHasPlanActive
                    ? 'bg-gradient-to-b from-emerald-50/40 to-white border-emerald-200'
                    : 'bg-cream-50/70 border-cream-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs sm:text-sm font-black text-darkbrown-900">{pq.planName}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cream-200 text-darkbrown-800">
                        {pq.durationLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-600 mt-0.5">
                      Same-Plan Active Direct Referrals:{' '}
                      <strong className="font-mono text-darkbrown-900" data-testid={`plan-ref-count-${pq.planCode}`}>
                        {pq.activeDirectCount}
                      </strong>{' '}
                      / 21
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full border shrink-0 ${
                      pq.sponsorHasPlanActive
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-amber-100 text-amber-900 border-amber-300'
                    }`}
                  >
                    {pq.sponsorHasPlanActive ? 'Plan Active' : 'Activate Plan to Earn'}
                  </span>
                </div>

                {/* Progress bar toward 21 direct referrals */}
                <div className="w-full h-2 rounded-full bg-cream-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-magizh-700 transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.round((Number(pq.activeDirectCount || 0) / 21) * 100))}%` }}
                  />
                </div>

                {/* L1 - L7 Qualification Pills */}
                <div className="grid grid-cols-7 gap-1 text-center">
                  {(pq.levels || []).map((lv: any) => (
                    <div
                      key={lv.level}
                      title={`Level ${lv.level}: Requires ${lv.required} active direct referrals in ${pq.planName} (${lv.current}/${lv.required})`}
                      className={`py-1 rounded-lg border text-[9px] sm:text-[10px] font-black leading-tight ${
                        lv.qualified
                          ? 'bg-emerald-700 text-white border-emerald-800'
                          : lv.countMet
                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                          : 'bg-white text-gray-400 border-cream-200'
                      }`}
                    >
                      <div>L{lv.level}</div>
                      <div className="font-mono text-[8.5px] opacity-90">{lv.required}</div>
                    </div>
                  ))}
                </div>

                <div className="text-[10px] font-bold text-gray-600 flex items-center justify-between gap-2">
                  <span>
                    {pq.qualifiedMaxLevel > 0
                      ? `✓ Qualified: L1–L${pq.qualifiedMaxLevel}`
                      : pq.countQualifiedMaxLevel > 0
                      ? `Count met for L1–L${pq.countQualifiedMaxLevel} (activate ${pq.planName} to qualify)`
                      : `No level qualified yet (need ${pq.nextTargetRequired} in ${pq.planName})`}
                  </span>
                  {pq.nextTargetLevel && (
                    <span className="font-mono text-amber-800 shrink-0">
                      Next L{pq.nextTargetLevel}: {pq.nextTargetMissing} more
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PLAN-WISE REFERRAL SELECTOR */}
      <div className="bg-white rounded-3xl border border-cream-200 p-4 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-xs font-black text-darkbrown-900 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-amber-600" />
            <span>Filter Referrals by Membership Plan</span>
          </span>
          <span className="text-[11px] text-gray-500">
            Select a plan to view strictly that plan&apos;s referral enrollments, eligibility &amp; commissions.
          </span>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedPlanId('ALL')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap border ${
              selectedPlanId === 'ALL'
                ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
            }`}
          >
            All Plans (Consolidated 5-Level)
          </button>
          {plans.map((p) => (
            <button
              key={p.plan_id}
              type="button"
              onClick={() => setSelectedPlanId(p.plan_id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap border ${
                selectedPlanId === p.plan_id
                  ? 'bg-amber-600 text-white border-amber-700'
                  : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
              }`}
            >
              {p.plan_name} (₹{Number(p.joining_amount).toLocaleString('en-IN')})
            </button>
          ))}
        </div>
      </div>

      {/* PLAN-SCOPED REFERRAL VIEW (WHEN A SPECIFIC PLAN IS SELECTED) */}
      {selectedPlanId !== 'ALL' && planScopedData ? (
        <div className="space-y-4" data-testid="selected-plan-referrals-view" data-plan-id={planScopedData.planId}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-white p-4 rounded-2xl border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">Selected Plan</span>
              <span className="text-base font-black text-darkbrown-900 mt-1 block">{planScopedData.planName}</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">Plan Referrals</span>
              <span className="text-xl font-black text-amber-700 mt-1 block">{planScopedData.totalPlanReferrals}</span>
              <span className="text-[10px] text-emerald-700 font-bold">{planScopedData.activePlanReferrals} Active in Plan</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">Plan Commission Earned</span>
              <span className="text-xl font-mono font-black text-emerald-700 mt-1 block">
                ₹{Number(planScopedData.planCommissionEarned || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">Plan Referral Eligibility</span>
              <span className="text-base font-black text-purple-700 mt-1 block">
                {planScopedData.eligibility?.completed || 0} / {planScopedData.eligibility?.required || 3}
              </span>
              <span className="text-[10px] font-bold text-purple-700">{planScopedData.eligibility?.status}</span>
            </div>
          </div>

          {/* PLAN-SPECIFIC ADMIN-CONFIGURED 5-LEVEL REFERRAL PERCENTAGES & ELIGIBLE BASE */}
          {planScopedData.fiveLevelConfig && (
            <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-3 shadow-2xs text-xs" data-testid="plan-five-level-rates-card">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-black text-darkbrown-900">
                    {planScopedData.planName} — Admin-Configured 5-Level Referral Percentages
                  </h4>
                  <p className="text-[11px] text-gray-500">
                    Calculated strictly on <strong>{planScopedData.planName}</strong> Eligible Base Amount: <strong className="font-mono text-darkbrown-900">₹{Number(planScopedData.eligibleBaseAmount || 0).toLocaleString('en-IN')}</strong> (Never uses another plan&apos;s rate).
                  </p>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-black self-start sm:self-auto ${planScopedData.referralPayoutEnabled ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                  {planScopedData.referralPayoutEnabled ? 'Payout Active' : 'Compliance Tracked Hold'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {([1, 2, 3, 4, 5] as const).map((lvl) => {
                  const cfgL = planScopedData.fiveLevelConfig;
                  const pct = Number(cfgL[`l${lvl}_percent`] || 0);
                  const en = Boolean(cfgL[`l${lvl}_enabled`]);
                  const base = Number(planScopedData.eligibleBaseAmount || 0);
                  const calcAmt = en && pct > 0 ? Math.round(((base * pct) / 100) * 100) / 100 : 0;
                  return (
                    <div key={lvl} className={`p-3 rounded-2xl border text-center ${en && pct > 0 ? 'bg-emerald-50/60 border-emerald-200' : 'bg-gray-50 border-gray-200'}`}>
                      <span className="text-[10px] font-black uppercase text-gray-500 block">Level {lvl}</span>
                      <span className="text-base font-mono font-black text-darkbrown-900 block mt-0.5">{pct}%</span>
                      <span className="text-[10px] font-mono font-bold text-emerald-800 block">
                        {en && pct > 0 ? `₹${calcAmt.toLocaleString('en-IN')} / join` : '0% (Disabled)'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PLAN-SPECIFIC 5-LEVEL REFERRAL TRANSACTION HISTORY */}
          <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-3 shadow-2xs text-xs">
            <h4 className="text-sm font-black text-darkbrown-900">
              {planScopedData.planName} — Five-Level Referral Income History ({(planScopedData.fiveLevelLedger || []).length})
            </h4>
            {(planScopedData.fiveLevelLedger || []).length === 0 ? (
              <p className="text-center py-5 text-gray-400">
                No 5-level referral commission transactions recorded for {planScopedData.planName} yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-cream-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-emerald-50 text-emerald-950 font-black">
                    <tr>
                      <th className="p-2.5">Plan Name</th>
                      <th className="p-2.5">Level</th>
                      <th className="p-2.5">Source Member</th>
                      <th className="p-2.5 text-right">Eligible Amount</th>
                      <th className="p-2.5 text-right">Percentage</th>
                      <th className="p-2.5 text-right">Calculated Income</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {planScopedData.fiveLevelLedger.map((r: any) => (
                      <tr key={r.ledger_id} className="hover:bg-cream-50">
                        <td className="p-2.5 font-black text-darkbrown-900">{r.plan_name || planScopedData.planName}</td>
                        <td className="p-2.5 font-black text-amber-800">Level {r.referral_level}</td>
                        <td className="p-2.5 font-mono text-gray-700">{r.source_member_id}</td>
                        <td className="p-2.5 font-mono text-right">₹{Number(r.base_amount || 0).toLocaleString('en-IN')}</td>
                        <td className="p-2.5 font-mono text-right font-bold">{Number(r.commission_rate_percent || 0)}%</td>
                        <td className="p-2.5 font-mono font-black text-right text-emerald-700">₹{Number(r.commission_amount || 0).toLocaleString('en-IN')}</td>
                        <td className="p-2.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">{r.commission_status}</span></td>
                        <td className="p-2.5 text-right text-gray-500">{r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-3 shadow-2xs text-xs">
            <h4 className="text-sm font-black text-darkbrown-900">
              {planScopedData.planName} — Referred Member Enrollments (Isolated to This Plan)
            </h4>
            {(planScopedData.referredMembers || []).length === 0 ? (
              <p className="text-center py-6 text-gray-400">
                No referred members have enrolled in {planScopedData.planName} yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-cream-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-100 text-darkbrown-900 font-black">
                    <tr>
                      <th className="p-2.5">Member ID</th>
                      <th className="p-2.5">Name</th>
                      <th className="p-2.5">Plan</th>
                      <th className="p-2.5">Enrollment Status</th>
                      <th className="p-2.5">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {planScopedData.referredMembers.map((rm: any) => (
                      <tr key={rm.enrollment_id}>
                        <td className="p-2.5 font-mono font-black text-amber-800">{rm.member_id}</td>
                        <td className="p-2.5 font-bold text-darkbrown-900">{rm.name}</td>
                        <td className="p-2.5 font-bold">{rm.plan_name}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                            {rm.enrollment_status}
                          </span>
                        </td>
                        <td className="p-2.5 text-gray-500">
                          {rm.created_at ? new Date(rm.created_at).toLocaleDateString('en-IN') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* CONSOLIDATED ALL-PLANS 5-LEVEL REFERRAL VIEW */
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white p-4 rounded-2xl border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">Direct Referrals (L1)</span>
              <span className="text-xl font-black text-darkbrown-900 mt-1 block">{referralData?.directReferralsCount || 0}</span>
              <span className="text-[10px] text-emerald-700 font-bold">{referralData?.activeDirectCount || 0} Active</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">Total 5-Level Network</span>
              <span className="text-xl font-black text-amber-700 mt-1 block">{referralData?.totalNetworkCount || 0}</span>
              <span className="text-[10px] text-gray-500">Levels 1 to 5</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">Total Referral Earnings</span>
              <span className="text-xl font-black text-emerald-700 mt-1 block">
                ₹{(referralData?.totalReferralEarnings || 0).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase block">3-Referral Goal</span>
              <span className="text-xl font-black text-purple-700 mt-1 block">
                {referralData?.threeReferralRequirement?.completed || 0} / 3
              </span>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-cream-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-cream-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-amber-600" />
                    <span>Consolidated Five-Level Referral Network (L1–L5)</span>
                  </h4>
                  <p className="text-[11px] text-gray-500">
                    Level 5 is {tierInfo[5].enabled ? `${tierInfo[5].rate}% (Active)` : '0% (Disabled until compliance approval)'}.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>5-Level Structure Active</span>
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {([1, 2, 3, 4, 5] as const).map((lvl) => {
                  const cnt = referralData?.levelCounts?.[lvl] ?? referralData?.network?.[lvl]?.length ?? 0;
                  const info = tierInfo[lvl];
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setActiveTierTab(lvl)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap border ${
                        activeTierTab === lvl
                          ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                          : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
                      }`}
                    >
                      Level {lvl} ({cnt}) {lvl === 5 && !info.enabled ? '• 0% (OFF)' : `• ${info.rate}%`}
                    </button>
                  );
                })}
              </div>
            </div>

            {isLoading ? (
              <div className="p-8 text-center text-xs text-gray-500">Loading Level {activeTierTab}...</div>
            ) : currentTierMembers.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400">
                No members registered in Level {activeTierTab} yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-100 text-darkbrown-900 font-black">
                    <tr>
                      <th className="p-3">Member ID</th>
                      <th className="p-3">Name</th>
                      <th className="p-3">Sponsor</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {currentTierMembers.map((m: any) => (
                      <tr key={m.member_id} className="hover:bg-cream-50">
                        <td className="p-3 font-mono font-black text-amber-800">{m.member_id}</td>
                        <td className="p-3 font-bold text-darkbrown-900">{m.name}</td>
                        <td className="p-3 font-mono text-gray-600">{m.sponsor_id || user.member_id}</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            {m.membership_status}
                          </span>
                        </td>
                        <td className="p-3 text-gray-500 text-[11px]">
                          {m.created_at ? new Date(m.created_at).toLocaleDateString('en-IN') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* CONSOLIDATED 5-LEVEL REFERRAL TRANSACTION HISTORY ACROSS ALL 4 PLANS */}
          <div className="bg-white rounded-3xl border border-cream-200 p-5 space-y-3 shadow-2xs text-xs">
            <h4 className="text-sm font-black text-darkbrown-900">
              All Plans — Five-Level Referral Income History (L1–L5 • {allFiveLevelLedger.length})
            </h4>
            {allFiveLevelLedger.length === 0 ? (
              <p className="text-center py-5 text-gray-400">
                No 5-level referral commission transactions recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-cream-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-emerald-50 text-emerald-950 font-black">
                    <tr>
                      <th className="p-2.5">Plan Name</th>
                      <th className="p-2.5">Level</th>
                      <th className="p-2.5">Source Member</th>
                      <th className="p-2.5 text-right">Eligible Amount</th>
                      <th className="p-2.5 text-right">Percentage</th>
                      <th className="p-2.5 text-right">Calculated Income</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {allFiveLevelLedger.map((r: any) => (
                      <tr key={r.ledger_id} className="hover:bg-cream-50">
                        <td className="p-2.5 font-black text-darkbrown-900">{r.plan_name}</td>
                        <td className="p-2.5 font-black text-amber-800">Level {r.referral_level}</td>
                        <td className="p-2.5 font-mono text-gray-700">{r.source_member_id}</td>
                        <td className="p-2.5 font-mono text-right">₹{Number(r.base_amount || 0).toLocaleString('en-IN')}</td>
                        <td className="p-2.5 font-mono text-right font-bold">{Number(r.commission_rate_percent || 0)}%</td>
                        <td className="p-2.5 font-mono font-black text-right text-emerald-700">₹{Number(r.commission_amount || 0).toLocaleString('en-IN')}</td>
                        <td className="p-2.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">{r.commission_status}</span></td>
                        <td className="p-2.5 text-right text-gray-500">{r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
