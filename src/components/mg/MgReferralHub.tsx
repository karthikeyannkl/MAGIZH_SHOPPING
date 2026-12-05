import React, { useState, useEffect } from 'react';
import { Share2, Copy, Check, Users, ShieldCheck, MessageCircle, Layers } from 'lucide-react';
import { UserProfile } from '../../types/mg';

interface ReferralHubProps {
  user: UserProfile;
}

export const ReferralHub: React.FC<ReferralHubProps> = ({ user }) => {
  const [referralData, setReferralData] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTierTab, setActiveTierTab] = useState<1 | 2 | 3 | 4 | 5>(1);

  const deployedOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://magizhgroup.in';
  const referralLink = `${deployedOrigin}/join/${user.member_id}`;

  const fetchReferralData = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/mg/referral/summary/${encodeURIComponent(user.member_id)}?_t=${Date.now()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success && data.referral) {
        setReferralData(data.referral);
      }
    } catch (err) {
      console.error('Failed to fetch referral data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReferralData();
  }, [user.member_id]);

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
      `Link: ${referralLink}\n` +
      `Sponsor Member ID: ${user.member_id}`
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
    <div className="space-y-6">
      {/* REFERRAL LINK SHARE BANNER */}
      <div className="bg-gradient-to-br from-amber-600 via-amber-700 to-darkbrown-900 rounded-3xl p-5 sm:p-6 text-white shadow-xl space-y-4 border border-amber-500/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-xl bg-white/20 backdrop-blur-xs text-white">
                <Share2 className="w-5 h-5" />
              </span>
              <h3 className="text-base sm:text-lg font-black text-white">
                Your Canonical MG Referral Link (5-Level Network)
              </h3>
            </div>
            <p className="text-xs text-amber-100 mt-1">
              One referral link per Member ID — works across Starter, Growth, Premium &amp; Elite Plans.
            </p>
          </div>
          <div className="bg-black/30 backdrop-blur-md px-3 py-1.5 rounded-xl text-center self-start sm:self-auto border border-white/10">
            <span className="text-[10px] text-amber-200 uppercase tracking-wider block">Your Sponsor Code</span>
            <span className="font-mono text-sm font-black text-white">{user.member_id}</span>
          </div>
        </div>

        {/* Copy & WhatsApp Share Box */}
        <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/20 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            readOnly
            value={referralLink}
            className="flex-1 bg-black/20 text-white font-mono text-xs px-3.5 py-2.5 rounded-xl border border-white/10 focus:outline-none select-all min-w-0"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-white text-darkbrown-900 hover:bg-cream-100 font-black text-xs shadow-md transition-all flex items-center justify-center gap-1.5"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-amber-600" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs shadow-md transition-all flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI METRICS OVERVIEW */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Direct Referrals (L1)</span>
          <span className="text-xl font-black text-darkbrown-900 mt-1 block">
            {referralData?.directReferralsCount || 0}
          </span>
          <span className="text-[10px] text-emerald-700 font-bold block mt-0.5">
            {referralData?.activeDirectCount || 0} Active Members
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Total 5-Level Network</span>
          <span className="text-xl font-black text-amber-700 mt-1 block">
            {referralData?.totalNetworkCount || 0}
          </span>
          <span className="text-[10px] text-gray-500 block mt-0.5">Levels 1 to 5 Combined</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Referral Earnings</span>
          <span className="text-xl font-black text-emerald-700 mt-1 block">
            ₹{(referralData?.totalReferralEarnings || 0).toLocaleString('en-IN')}
          </span>
          <span className="text-[10px] text-gray-500 block mt-0.5">Credited to Cash Wallet</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">3-Referral Goal</span>
          <span className="text-xl font-black text-purple-700 mt-1 block">
            {referralData?.threeReferralRequirement?.completed || 0} / 3
          </span>
          <span className="text-[10px] text-purple-700 font-bold block mt-0.5">
            {referralData?.threeReferralRequirement?.status === 'QUALIFIED' ? 'Qualified' : 'Tracking Active'}
          </span>
        </div>
      </div>

      {/* PLAN-WISE REFERRAL ATTRIBUTION SUMMARY */}
      {Array.isArray(referralData?.planWiseReferrals) && referralData.planWiseReferrals.length > 0 && (
        <div className="bg-white rounded-3xl border border-cream-200 p-4 sm:p-5 shadow-2xs space-y-3">
          <h4 className="text-xs sm:text-sm font-black text-darkbrown-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-600" />
            <span>Plan-Wise Referral Attribution</span>
          </h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {referralData.planWiseReferrals.map((pr: any) => (
              <div key={pr.plan_id} className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="font-bold text-darkbrown-900 block truncate">{pr.plan_name}</span>
                <span className="text-lg font-black text-magizh-800 block mt-1">
                  {pr.active_referred_enrollments || 0} Active
                </span>
                <span className="text-[10px] text-gray-500">{pr.referred_enrollments || 0} Total Enrolled</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5-LEVEL NETWORK BREAKDOWN (L1–L5) */}
      <div className="bg-white rounded-3xl border border-cream-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-cream-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-600" />
                <span>Five-Level Referral Network (Level 1 to Level 5)</span>
              </h4>
              <p className="text-[11px] text-gray-500">
                L1–L4 rates preserved (2%, 3%, 5%, 10% / Starter ₹20–₹100). Level 5 is{' '}
                {tierInfo[5].enabled ? `${tierInfo[5].rate}% (Active)` : '0% (Pending Admin Configuration)'}.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>5-Level Structure Active</span>
            </span>
          </div>

          {/* 5-Level Switcher Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {([1, 2, 3, 4, 5] as const).map((lvl) => {
              const cnt = referralData?.levelCounts?.[lvl] ?? referralData?.network?.[lvl]?.length ?? 0;
              const info = tierInfo[lvl];
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setActiveTierTab(lvl)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all border ${
                    activeTierTab === lvl
                      ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900 shadow-sm'
                      : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
                  }`}
                >
                  <span>Level {lvl}</span>
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] bg-white/20">
                    {cnt}
                  </span>
                  <span className="text-[10px] opacity-80 ml-1">
                    {lvl === 5 && !info.enabled ? '(0%)' : `(₹${info.flat})`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Member Table */}
        {isLoading ? (
          <div className="p-8 text-center text-xs text-gray-500">Loading Level {activeTierTab} members...</div>
        ) : currentTierMembers.length === 0 ? (
          <div className="p-10 text-center text-gray-400">
            <Users className="w-8 h-8 mx-auto mb-2 text-gray-300" />
            <p className="text-xs font-bold">No members registered in Level {activeTierTab} yet.</p>
            <p className="text-[11px] text-gray-400 mt-1">Share your canonical referral link to expand your 5-level network!</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                <tr>
                  <th className="p-3">Member ID</th>
                  <th className="p-3">Member Name</th>
                  <th className="p-3">Sponsor</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Joined Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {currentTierMembers.map((m: any) => (
                  <tr key={m.member_id} className="hover:bg-cream-50">
                    <td className="p-3 font-mono font-black text-amber-800">{m.member_id}</td>
                    <td className="p-3 font-bold text-darkbrown-900">{m.name}</td>
                    <td className="p-3 font-mono text-gray-600">{m.sponsor_id || user.member_id}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          m.membership_status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {m.membership_status}
                      </span>
                    </td>
                    <td className="p-3 text-gray-500 text-[11px]">
                      {m.created_at ? new Date(m.created_at).toLocaleDateString('en-IN') : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
