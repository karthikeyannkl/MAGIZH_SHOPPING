import React, { useState, useEffect } from 'react';
import { Share2, Copy, Check, Users, TrendingUp, Award, ExternalLink, ShieldCheck, MessageCircle } from 'lucide-react';
import { UserProfile, ReferralSummary } from '../../types/mg';

interface ReferralHubProps {
  user: UserProfile;
}

export const ReferralHub: React.FC<ReferralHubProps> = ({ user }) => {
  const [referralData, setReferralData] = useState<ReferralSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTierTab, setActiveTierTab] = useState<1 | 2 | 3 | 4>(1);

  // Dynamically derive deployed referral URL
  const deployedOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://magizhshopping.com';
  const referralLink = `${deployedOrigin}/join/${user.member_id}`;

  const fetchReferralData = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/mg/referral/summary/${user.member_id}`);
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
      `🌟 Join MAGIZH SHOPPING with my referral link!\n\n` +
      `Become an MG Member, unlock healthy natural foods, earn MG Coins, and track your Level Upgrades with authentic sales incentives!\n\n` +
      `👉 Join here: ${referralLink}\n` +
      `Sponsor Code: ${user.member_id}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const tierRates = { 1: 20, 2: 30, 3: 50, 4: 100 };
  const currentTierMembers = referralData?.network?.[activeTierTab] || [];

  return (
    <div className="space-y-6">
      {/* REFERRAL LINK SHARE BANNER */}
      <div className="bg-gradient-to-br from-amber-600 via-amber-700 to-darkbrown-900 rounded-3xl p-6 text-white shadow-xl space-y-4 border border-amber-500/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-xl bg-white/20 backdrop-blur-xs text-white">
                <Share2 className="w-5 h-5" />
              </span>
              <h3 className="text-base sm:text-lg font-black text-white">
                Your Personal MG Referral Link
              </h3>
            </div>
            <p className="text-xs text-amber-100 mt-1">
              Share your link to build your 4-Level network & earn direct retail sales commissions.
            </p>
          </div>
          <div className="bg-black/30 backdrop-blur-md px-3 py-1.5 rounded-xl text-center self-start sm:self-auto border border-white/10">
            <span className="text-[10px] text-amber-200 uppercase tracking-wider block">Your Sponsor Code</span>
            <span className="font-mono text-sm font-black text-white">{user.member_id}</span>
          </div>
        </div>

        {/* Copy & Share Box */}
        <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/20 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            readOnly
            value={referralLink}
            className="flex-1 bg-black/20 text-white font-mono text-xs px-3.5 py-2.5 rounded-xl border border-white/10 focus:outline-none select-all"
          />
          <div className="flex items-center gap-2">
            <button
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
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Direct Referrals</span>
          <span className="text-xl font-black text-darkbrown-900 mt-1 block">
            {referralData?.directReferralsCount || 0}
          </span>
          <span className="text-[10px] text-emerald-700 font-bold block mt-0.5">
            {referralData?.activeDirectCount || 0} Active Members
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Total Team Network</span>
          <span className="text-xl font-black text-amber-700 mt-1 block">
            {referralData?.totalNetworkCount || 0}
          </span>
          <span className="text-[10px] text-gray-500 block mt-0.5">Tiers 1 to 4 Combined</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Referral Earnings</span>
          <span className="text-xl font-black text-emerald-700 mt-1 block">
            ₹{(referralData?.totalReferralEarnings || 0).toLocaleString()}
          </span>
          <span className="text-[10px] text-gray-500 block mt-0.5">Credited to Cash Wallet</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">3-Referral Goal</span>
          <span className="text-xl font-black text-purple-700 mt-1 block">
            {referralData?.threeReferralRequirement?.completed || 0} / 3
          </span>
          <span className="text-[10px] text-purple-700 font-bold block mt-0.5">
            {referralData?.threeReferralRequirement?.status === 'QUALIFIED' ? '✓ Qualified' : 'Reporting Mode'}
          </span>
        </div>
      </div>

      {/* 3-REFERRAL COMPLIANCE PROGRESS CARD (REPORTING ONLY) */}
      <div className="bg-white rounded-3xl border border-cream-200 p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-600" />
            <h4 className="text-xs sm:text-sm font-black text-darkbrown-900">
              Three-Direct-Referral Tracking Status
            </h4>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-50 text-blue-800 border border-blue-200">
            Reporting Only (Non-Blocking)
          </span>
        </div>
        <p className="text-[11px] text-gray-500 leading-relaxed">
          As required by legal guidelines, this requirement tracks activity and reporting. Financial payouts are not blocked while formal compliance verification is in progress.
        </p>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs font-black">
            <span className="text-gray-700">Progress</span>
            <span className="text-amber-700">
              {referralData?.threeReferralRequirement?.percent || 0}% ({referralData?.threeReferralRequirement?.completed || 0} of 3 completed)
            </span>
          </div>
          <div className="w-full h-3 bg-cream-100 rounded-full overflow-hidden border border-cream-200">
            <div
              className="h-full bg-gradient-to-r from-amber-500 to-amber-600 rounded-full transition-all duration-500"
              style={{ width: `${referralData?.threeReferralRequirement?.percent || 0}%` }}
            />
          </div>
        </div>
      </div>

      {/* 4-TIER NETWORK BREAKDOWN */}
      <div className="bg-white rounded-3xl border border-cream-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-600" />
              <span>Four-Level Referral Team Network</span>
            </h4>
            <p className="text-[11px] text-gray-500">
              Strict 4-tier commission architecture (L1: ₹20, L2: ₹30, L3: ₹50, L4: ₹100).
            </p>
          </div>

          {/* Tier Switcher Tabs */}
          <div className="flex items-center gap-1 bg-cream-100 p-1 rounded-2xl self-start">
            {([1, 2, 3, 4] as const).map((t) => (
              <button
                key={t}
                onClick={() => setActiveTierTab(t)}
                className={`px-3 py-1 rounded-xl text-xs font-black transition-all ${
                  activeTierTab === t
                    ? 'bg-white text-darkbrown-900 shadow-2xs'
                    : 'text-gray-500 hover:text-darkbrown-900'
                }`}
              >
                <span>Tier {t}</span>
                <span className="text-[10px] text-amber-600 ml-1">(₹{tierRates[t]})</span>
              </button>
            ))}
          </div>
        </div>

        {/* Member Table */}
        {currentTierMembers.length === 0 ? (
          <div className="p-10 text-center text-gray-400">
            <Users className="w-8 h-8 mx-auto mb-2 text-gray-300" />
            <p className="text-xs font-bold">No members registered in Tier {activeTierTab} yet.</p>
            <p className="text-[11px] text-gray-400 mt-1">Share your referral link to expand your network!</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                <tr>
                  <th className="p-3">Member ID</th>
                  <th className="p-3">Member Name</th>
                  <th className="p-3">Phone</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Joined Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {currentTierMembers.map((m) => (
                  <tr key={m.member_id} className="hover:bg-cream-50">
                    <td className="p-3 font-mono font-black text-amber-800">{m.member_id}</td>
                    <td className="p-3 font-bold text-darkbrown-900">{m.name}</td>
                    <td className="p-3 font-mono text-gray-600">{m.phone}</td>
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
                      {m.created_at ? new Date(m.created_at).toLocaleDateString() : '-'}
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
