import React, { useState, useEffect } from 'react';
import { ArrowLeft, Award, Crown, ShieldCheck } from 'lucide-react';
import { User as ShoppingUser } from '../../types';
import { UserProfile as MgMemberProfile } from '../../types/mg';
import { WalletsRewards } from './MgWalletsRewards';

interface MgIncentiveDedicatedPageProps {
  shoppingUser: ShoppingUser;
  onBack: () => void;
  onNavigateMembershipPlans: () => void;
}

export const MgIncentiveDedicatedPage: React.FC<MgIncentiveDedicatedPageProps> = ({
  shoppingUser,
  onBack,
  onNavigateMembershipPlans,
}) => {
  const [mgMember, setMgMember] = useState<MgMemberProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    let cancelled = false;
    const loadMember = async () => {
      if (!shoppingUser?.id || shoppingUser.isGuest) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMsg(null);
      try {
        const qs = new URLSearchParams();
        if (shoppingUser.email) qs.set('email', shoppingUser.email);
        const res = await fetch(
          `/api/mg/bridge/status/${encodeURIComponent(shoppingUser.id)}?${qs.toString()}&_t=${Date.now()}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (!cancelled) {
          if (data.success && data.hasMembershipProfile && data.member) {
            setMgMember(data.member);
          } else {
            setMgMember(null);
          }
        }
      } catch (err: any) {
        if (!cancelled) setErrorMsg(err?.message || 'Unable to load Incentive Dashboard.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadMember();
    return () => {
      cancelled = true;
    };
  }, [shoppingUser?.id]);

  return (
    <div
      data-testid="dedicated-incentive-page"
      className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 pb-28 space-y-5 w-full overflow-x-hidden"
    >
      {/* Dedicated Top Bar with Clear Back Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-300 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="incentive-back-btn"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-cream-100 border border-cream-300 text-darkbrown-900 text-xs font-black shadow-2xs shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-2xl font-black text-darkbrown-900 flex items-center gap-2 truncate">
              <Award className="w-5 h-5 text-emerald-700 shrink-0" />
              <span className="truncate">Incentive &amp; Central Withdrawal</span>
            </h1>
            {mgMember && (
              <p className="text-[11px] text-gray-500 truncate">
                {mgMember.name} • Member ID:{' '}
                <span className="font-mono font-bold text-amber-800">{mgMember.member_id}</span>
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onNavigateMembershipPlans}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-sm shrink-0"
        >
          <Crown className="w-3.5 h-3.5" />
          <span>Membership Plans</span>
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-3xl border border-cream-200 p-10 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 text-emerald-700 mx-auto animate-pulse" />
          <p className="text-xs font-black text-darkbrown-900">Loading your Incentive Dashboard...</p>
        </div>
      ) : errorMsg ? (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs font-bold">
          {errorMsg}
        </div>
      ) : !mgMember ? (
        <div className="bg-white rounded-3xl border border-cream-200 p-8 text-center space-y-3 max-w-lg mx-auto">
          <Crown className="w-10 h-10 text-amber-600 mx-auto" />
          <h2 className="text-base font-black text-darkbrown-900">Join MG Membership to Unlock Incentives</h2>
          <p className="text-xs text-gray-600">
            Activate an MG Membership Plan to earn Referral Income, Slot Release Incentives, and Level Incentives.
          </p>
          <button
            type="button"
            onClick={onNavigateMembershipPlans}
            className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-sm"
          >
            Go to MG Membership →
          </button>
        </div>
      ) : (
        <WalletsRewards user={mgMember} initialFilter="WITHDRAWAL_CASH" hideTopWalletCards />
      )}
    </div>
  );
};
