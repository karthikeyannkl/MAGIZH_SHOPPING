import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Layers,
  Award,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
  CreditCard,
  Building,
  RefreshCw,
  AlertTriangle,
  ChevronRight,
  Zap
} from 'lucide-react';
import { UserProfile, MembershipLevel, SenioritySlotItem } from '../../types/mg';

interface MgLevelTrackingProps {
  user: UserProfile;
}

export const MgLevelTracking: React.FC<MgLevelTrackingProps> = ({ user }) => {
  const [overview, setOverview] = useState<any>(null);
  const [levels, setLevels] = useState<MembershipLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(user.mg_level || 1);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Option A vs Option B form state
  const [chosenOption, setChosenOption] = useState<'OPTION_A_UPGRADE' | 'OPTION_B_CLOSE'>('OPTION_A_UPGRADE');
  const [accountHolder, setAccountHolder] = useState(user.bank_holder_name || user.name || '');
  const [bankName, setBankName] = useState(user.bank_name || '');
  const [accountNumber, setAccountNumber] = useState(user.bank_account_number || '');
  const [ifsc, setIfsc] = useState(user.bank_ifsc || '');
  const [upiId, setUpiId] = useState(user.upi_id || '');
  const [isSubmittingWd, setIsSubmittingWd] = useState(false);

  const fetchOverview = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/mg/seniority/member/${user.member_id}`);
      const data = await res.json();
      if (data.success && data.overview) {
        setOverview(data.overview);
      }
    } catch (err) {
      console.error('Failed to load seniority overview:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchLevels = async () => {
    try {
      const res = await fetch('/api/mg/seniority/levels');
      const data = await res.json();
      if (data.success && data.levels) {
        setLevels(data.levels);
      }
    } catch (err) {
      console.error('Failed to load levels:', err);
    }
  };

  useEffect(() => {
    fetchOverview();
    fetchLevels();
  }, [user.member_id]);

  const currentLevelInfo = levels.find((l) => l.level_number === selectedLevel);
  const nextLevelInfo = levels.find((l) => l.level_number === selectedLevel + 1);

  const seniorityInCurrentLevel = overview?.seniorityPositions?.find(
    (p: any) => p.levelNumber === selectedLevel
  );

  const slotsInCurrentLevel = (overview?.slots || []).filter(
    (s: any) => (s.levelNumber ?? s.level_number) === selectedLevel
  );

  const approvedBalance = overview?.balances?.approvedIncentive || 0.0;
  const upgradeFee = nextLevelInfo ? nextLevelInfo.upgrade_amount : 0.0;
  const netCashPayout =
    chosenOption === 'OPTION_A_UPGRADE'
      ? Math.max(0, approvedBalance - upgradeFee)
      : approvedBalance;

  const currentLevelElig = overview?.levelEligibility?.find(
    (e: any) => e.levelNumber === selectedLevel
  ) || {
    isEligible: false,
    isSlotsCompleted: false,
    completedSlots: 0,
    requiredSlots: 5,
    isReferralsCompleted: false,
    completedReferrals: 0,
    requiredReferrals: selectedLevel * 3
  };

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (approvedBalance <= 0) {
      setStatusMessage({ text: 'No approved incentive balance available for payout.', type: 'error' });
      return;
    }
    if (!currentLevelElig.isEligible) {
      setStatusMessage({
        text: `Level ${selectedLevel} withdrawal requires 5 completed slots (have ${currentLevelElig.completedSlots}) and ${selectedLevel * 3} active referrals (have ${currentLevelElig.completedReferrals}).`,
        type: 'error'
      });
      return;
    }
    if (chosenOption === 'OPTION_A_UPGRADE' && approvedBalance < upgradeFee) {
      setStatusMessage({
        text: `Approved incentive (₹${approvedBalance}) is less than required upgrade fee (₹${upgradeFee}).`,
        type: 'error'
      });
      return;
    }

    setIsSubmittingWd(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/mg/seniority/withdrawal/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: user.member_id,
          currentLevel: selectedLevel,
          chosenOption,
          bankDetails: {
            accountHolder,
            bankName,
            accountNumber,
            ifsc,
            upiId
          }
        })
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage({
          text: `Request submitted! Code: ${data.result.requestCode}. Awaiting Admin bank transfer approval.`,
          type: 'success'
        });
        fetchOverview();
      } else {
        setStatusMessage({ text: data.error || 'Failed to submit withdrawal.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Network error.', type: 'error' });
    } finally {
      setIsSubmittingWd(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* HEADER BANNER */}
      <div className="bg-gradient-to-r from-darkbrown-900 via-darkbrown-800 to-amber-950 p-6 rounded-3xl text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 border border-amber-500/30">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <TrendingUp className="w-6 h-6" />
            </span>
            <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">
              MG Level Tracking & Sales Incentive System
            </h2>
          </div>
          <p className="text-xs md:text-sm text-cream-200 mt-1">
            Independent Seniority Queues (L1–L7), 5-Slot Progression & Bank Transfer Payout Console
          </p>
        </div>

        <button
          onClick={fetchOverview}
          className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white self-start md:self-auto transition-colors flex items-center gap-1 text-xs font-bold"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`p-4 rounded-2xl flex items-center justify-between text-xs font-bold ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        </div>
      )}

      {/* LEVEL SELECTOR TABS */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {levels.map((lvl) => {
          const hasPosition = overview?.seniorityPositions?.some(
            (p: any) => p.levelNumber === lvl.level_number
          );
          return (
            <button
              key={lvl.level_number}
              onClick={() => setSelectedLevel(lvl.level_number)}
              className={`px-4 py-2 rounded-2xl text-xs font-black whitespace-nowrap transition-all flex items-center gap-1.5 ${
                selectedLevel === lvl.level_number
                  ? 'bg-darkbrown-900 text-amber-400 shadow-md ring-2 ring-amber-500'
                  : 'bg-white text-darkbrown-800 hover:bg-cream-100 border border-cream-200'
              }`}
            >
              <span>Level {lvl.level_number}</span>
              {hasPosition && (
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              )}
            </button>
          );
        })}
      </div>

      {/* LEVEL ENROLLMENT & STATUS CARD (HIDE INTERNAL SENIORITY & ACTIVATION METRICS) */}
      <div className="bg-white rounded-3xl border border-cream-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-amber-600" />
              <h3 className="text-base font-black text-darkbrown-900">
                Level {selectedLevel}: {currentLevelInfo?.name || `Level ${selectedLevel}`}
              </h3>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Entry / Upgrade Fee: ₹{(currentLevelInfo?.upgrade_amount || 0).toLocaleString()} • Level Enrolled
            </p>
          </div>

          {seniorityInCurrentLevel ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-black px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Enrolled in Level {selectedLevel}</span>
              </span>
            </div>
          ) : (
            <span className="text-xs px-3 py-1.5 rounded-xl bg-gray-100 text-gray-600 font-bold">
              Not yet entered Level {selectedLevel}
            </span>
          )}
        </div>

        {/* 5-SLOT LEVEL SALES INCENTIVE OVERVIEW (BACKEND-DRIVEN SLOT COMPLETION COLORS) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black text-darkbrown-900 uppercase tracking-wider">
              5-Slot Level Sales Incentive Overview
            </h4>
            <div className="flex items-center gap-3 text-[10px] font-bold">
              <span className="flex items-center gap-1 text-emerald-700">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                Completed
              </span>
              <span className="flex items-center gap-1 text-blue-700">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
                In Progress
              </span>
              <span className="flex items-center gap-1 text-gray-500">
                <span className="w-2.5 h-2.5 rounded-full bg-gray-300 inline-block" />
                Pending
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            {[1, 2, 3, 4, 5].map((slotNum) => {
              const slotRecord: any = slotsInCurrentLevel.find(
                (s: any) => (s.slotNumber ?? s.slot_number) === slotNum
              );
              const isPaid = (slotRecord?.paymentStatus ?? slotRecord?.payment_status) === 'CASH_PAID';
              const isCompleted = Boolean(slotRecord);
              const earnedSlotsCount = Math.max(
                slotsInCurrentLevel.length,
                Number(seniorityInCurrentLevel?.activeSlotsEarned || 0)
              );
              const currentProgress = Number(seniorityInCurrentLevel?.currentSlotProgress || 0);
              const isInProgress =
                !isCompleted &&
                Boolean(seniorityInCurrentLevel) &&
                seniorityInCurrentLevel.queueStatus === 'ACTIVE' &&
                slotNum === earnedSlotsCount + 1 &&
                (currentProgress > 0 || seniorityInCurrentLevel.isActiveHead);

              return (
                <div
                  key={slotNum}
                  data-slot-number={slotNum}
                  data-slot-state={isPaid ? 'cash_paid' : isCompleted ? 'completed' : isInProgress ? 'in_progress' : 'pending'}
                  className={`p-4 rounded-2xl border-2 text-center transition-all ${
                    isPaid || isCompleted
                      ? 'bg-emerald-50 border-emerald-500 shadow-sm ring-1 ring-emerald-200'
                      : isInProgress
                      ? 'bg-blue-50 border-blue-400 shadow-xs ring-1 ring-blue-200'
                      : 'bg-cream-50/70 border-cream-300 opacity-75'
                  }`}
                >
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider block ${
                      isPaid || isCompleted
                        ? 'text-emerald-800'
                        : isInProgress
                        ? 'text-blue-800'
                        : 'text-gray-500'
                    }`}
                  >
                    Slot {slotNum}
                  </span>
                  <div
                    className={`text-base font-black mt-1 ${
                      isPaid || isCompleted ? 'text-emerald-950' : isInProgress ? 'text-blue-950' : 'text-darkbrown-900'
                    }`}
                  >
                    ₹{(currentLevelInfo?.incentive_amount_per_slot || 0).toLocaleString()}
                  </div>
                  <div className="mt-2">
                    {isPaid ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white shadow-2xs">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>CASH PAID</span>
                      </span>
                    ) : isCompleted ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white shadow-2xs">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>COMPLETED</span>
                      </span>
                    ) : isInProgress ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-600 text-white shadow-2xs">
                        <Clock className="w-3 h-3" />
                        <span>IN PROGRESS</span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-200 text-gray-600">
                        PENDING
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* SEGREGATED BALANCES OVERVIEW */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Pending Review</span>
          <span className="text-xl font-black text-amber-700 mt-1 block">
            ₹{(overview?.balances?.pendingIncentive || 0).toLocaleString()}
          </span>
          <span className="text-[10px] text-gray-400 block mt-0.5">Awaiting Slot Verification</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Approved Available</span>
          <span className="text-xl font-black text-emerald-700 mt-1 block">
            ₹{(overview?.balances?.approvedIncentive || 0).toLocaleString()}
          </span>
          <span className="text-[10px] text-emerald-600 font-bold block mt-0.5">Ready for Payout</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Cash Paid Out</span>
          <span className="text-xl font-black text-darkbrown-900 mt-1 block">
            ₹{(overview?.balances?.paidIncentive || 0).toLocaleString()}
          </span>
          <span className="text-[10px] text-gray-400 block mt-0.5">Transferred to Bank</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-cream-200 shadow-2xs">
          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Referral Earnings</span>
          <span className="text-xl font-black text-purple-700 mt-1 block">
            ₹{(overview?.balances?.referralIncentive || 0).toLocaleString()}
          </span>
          <span className="text-[10px] text-gray-400 block mt-0.5">From 4-Tier Network</span>
        </div>
      </div>

      {/* LEVEL INCENTIVE WITHDRAWAL CONSOLE: OPTION A vs OPTION B */}
      <div className="bg-white rounded-3xl border border-cream-200 p-6 sm:p-8 shadow-sm space-y-6">
        <div className="border-b border-cream-200 pb-4">
          <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-amber-600" />
            <span>Level Incentive Withdrawal Console</span>
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Eligible members can upgrade to the next level queue (Option A) or cash out and close their current level queue (Option B).
          </p>
        </div>

        {/* LEVEL INCENTIVE ELIGIBILITY CHECKLIST */}
        <div className="p-4 bg-cream-50 rounded-2xl border border-cream-300 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-darkbrown-900 uppercase tracking-wider">
              Level {selectedLevel} Withdrawal Eligibility Checklist
            </span>
            <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
              currentLevelElig.isEligible
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                : 'bg-amber-100 text-amber-900 border border-amber-300'
            }`}>
              {currentLevelElig.isEligible ? '✓ ELIGIBLE FOR LEVEL INCENTIVE WITHDRAWAL' : 'REQUIREMENTS PENDING'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className={`p-3 rounded-xl border flex items-center justify-between ${
              currentLevelElig.isSlotsCompleted ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-white border-cream-200 text-gray-700'
            }`}>
              <div>
                <span className="font-bold block">1. 5 Slots Completed</span>
                <span className="text-[10px] text-gray-500">All 5 level incentive slots earned</span>
              </div>
              <span className="font-black text-xs">
                {currentLevelElig.isSlotsCompleted ? 'Yes (5/5 Slots)' : `${currentLevelElig.completedSlots}/5 Slots`}
              </span>
            </div>

            <div className={`p-3 rounded-xl border flex items-center justify-between ${
              currentLevelElig.isReferralsCompleted ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-white border-cream-200 text-gray-700'
            }`}>
              <div>
                <span className="font-bold block">2. Required Direct Referrals</span>
                <span className="text-[10px] text-gray-500">Requirement: {selectedLevel * 3} active direct referrals</span>
              </div>
              <span className="font-black text-xs">
                {currentLevelElig.completedReferrals} / {selectedLevel * 3} Referrals
              </span>
            </div>
          </div>

          {!currentLevelElig.isEligible && (
            <p className="text-[11px] text-amber-800 leading-relaxed font-medium">
              ℹ️ To enable Level Incentive withdrawal, complete all 5 slots in Level {selectedLevel} and achieve {selectedLevel * 3} active direct referrals. Referral income can be withdrawn independently anytime from Wallets & Rewards.
            </p>
          )}
        </div>

        {/* YOUR NEXT LEVEL OPPORTUNITY ENHANCEMENT (ILLUSTRATIVE BREAKDOWN BEFORE OPTION B) */}
        {nextLevelInfo && (
          <div className="p-5 rounded-2xl bg-gradient-to-r from-purple-900 via-indigo-900 to-darkbrown-900 text-white space-y-3 border border-purple-400/30 shadow-md">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-black text-purple-200 uppercase tracking-widest flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-400" />
                <span>YOUR NEXT LEVEL OPPORTUNITY</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-darkbrown-950">
                RECOMMENDED PATH
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="bg-black/30 p-2.5 rounded-xl border border-white/10">
                <span className="text-[10px] text-purple-200 block font-bold">Current Level</span>
                <span className="font-black text-sm text-white mt-0.5 block">Level {selectedLevel}</span>
              </div>
              <div className="bg-black/30 p-2.5 rounded-xl border border-white/10">
                <span className="text-[10px] text-purple-200 block font-bold">Next Level</span>
                <span className="font-black text-sm text-amber-300 mt-0.5 block">{nextLevelInfo.name}</span>
              </div>
              <div className="bg-black/30 p-2.5 rounded-xl border border-white/10">
                <span className="text-[10px] text-purple-200 block font-bold">Next Upgrade Fee</span>
                <span className="font-black text-sm text-white mt-0.5 block">₹{upgradeFee.toLocaleString()}</span>
              </div>
              <div className="bg-black/30 p-2.5 rounded-xl border border-white/10">
                <span className="text-[10px] text-emerald-300 block font-bold">Next Level Potential</span>
                <span className="font-black text-sm text-emerald-300 mt-0.5 block">₹{(nextLevelInfo.total_level_incentive || 0).toLocaleString()}*</span>
              </div>
            </div>

            <div className="p-3 bg-white/10 rounded-xl text-[11px] leading-relaxed text-purple-100 space-y-1">
              <p>
                <strong>Option A (Recommended):</strong> Automatically deducts Level {selectedLevel + 1} fee (<strong>₹{upgradeFee.toLocaleString()}</strong>) from approved incentive, transfers <strong>₹{netCashPayout.toLocaleString()}</strong> cash to your bank now, and enters you into {nextLevelInfo.name} with up to <strong>₹{(nextLevelInfo.total_level_incentive || 0).toLocaleString()}</strong> potential incentive!
              </p>
              <p className="text-gray-300">
                <strong>Option B:</strong> Cash out full <strong>₹{approvedBalance.toLocaleString()}</strong> to bank and close your Level {selectedLevel} queue.
              </p>
              <p className="text-[10px] text-amber-200 pt-1">
                * Note: Next level incentive potential is illustrative and based on 5-slot progression from verified retail sales profits, not guaranteed fixed returns.
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmitWithdrawal} className="space-y-6">
          {/* OPTION SELECTION TILES */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* OPTION A */}
            <div
              onClick={() => setChosenOption('OPTION_A_UPGRADE')}
              className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                chosenOption === 'OPTION_A_UPGRADE'
                  ? 'bg-purple-50/70 border-purple-400 shadow-md ring-2 ring-purple-500'
                  : 'bg-cream-50/50 border-cream-200 hover:bg-cream-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-purple-900 uppercase tracking-wider">
                  Option A: Next Level Upgrade + Cash
                </span>
                <input
                  type="radio"
                  name="option"
                  checked={chosenOption === 'OPTION_A_UPGRADE'}
                  onChange={() => setChosenOption('OPTION_A_UPGRADE')}
                  className="w-4 h-4 text-purple-600"
                />
              </div>
              <p className="text-xs text-gray-600 mt-2 leading-relaxed">
                Deduct Level {selectedLevel + 1} Upgrade Fee (<strong>₹{upgradeFee.toLocaleString()}</strong>) from approved incentive and transfer the remaining cash balance to your bank account. Automatically queues you into Level {selectedLevel + 1}!
              </p>
            </div>

            {/* OPTION B */}
            <div
              onClick={() => setChosenOption('OPTION_B_CLOSE')}
              className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                chosenOption === 'OPTION_B_CLOSE'
                  ? 'bg-blue-50/70 border-blue-400 shadow-md ring-2 ring-blue-500'
                  : 'bg-cream-50/50 border-cream-200 hover:bg-cream-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-blue-900 uppercase tracking-wider">
                  Option B: Close Current Level & Full Cashout
                </span>
                <input
                  type="radio"
                  name="option"
                  checked={chosenOption === 'OPTION_B_CLOSE'}
                  onChange={() => setChosenOption('OPTION_B_CLOSE')}
                  className="w-4 h-4 text-blue-600"
                />
              </div>
              <p className="text-xs text-gray-600 mt-2 leading-relaxed">
                Cash out 100% of your approved incentive (<strong>₹{approvedBalance.toLocaleString()}</strong>) directly to your bank account. Closes your Level {selectedLevel} seniority position.
              </p>
            </div>
          </div>

          {/* FINANCIAL SUMMARY OF SELECTION */}
          <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200 text-xs space-y-2">
            <div className="flex justify-between text-gray-600">
              <span>Total Approved Incentive:</span>
              <span className="font-bold">₹{approvedBalance.toLocaleString()}</span>
            </div>
            {chosenOption === 'OPTION_A_UPGRADE' && (
              <div className="flex justify-between text-purple-800 font-bold">
                <span>Next Level {selectedLevel + 1} Upgrade Fee:</span>
                <span>-₹{upgradeFee.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between text-emerald-800 font-black text-sm pt-2 border-t border-cream-200">
              <span>Net Cash Bank Transfer Payout:</span>
              <span>₹{netCashPayout.toLocaleString()}</span>
            </div>
          </div>

          {/* BANK ACCOUNT & UPI CONFIRMATION */}
          <div className="space-y-3">
            <h4 className="text-xs font-black text-darkbrown-900 flex items-center gap-1.5">
              <Building className="w-4 h-4 text-amber-600" />
              <span>Confirm Bank & UPI Details for Direct Transfer</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">Account Holder Name</label>
                <input
                  type="text"
                  required
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">Bank Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. State Bank of India"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">Account Number</label>
                <input
                  type="text"
                  required
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">IFSC Code</label>
                <input
                  type="text"
                  required
                  value={ifsc}
                  onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs font-mono uppercase"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">UPI ID (Optional)</label>
              <input
                type="text"
                placeholder="name@upi"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmittingWd || approvedBalance <= 0 || !currentLevelElig.isEligible}
            className="w-full py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isSubmittingWd ? (
              <span>Submitting Request...</span>
            ) : (
              <>
                <span>Submit {chosenOption === 'OPTION_A_UPGRADE' ? 'Level Upgrade & Cash Payout' : 'Close Level & Full Cashout'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>

      {/* WITHDRAWAL REQUEST HISTORY & BANK UTR RECORDS */}
      <div className="bg-white rounded-3xl border border-cream-200 shadow-sm overflow-hidden p-6 space-y-4">
        <h3 className="text-sm font-black text-darkbrown-900">
          Payout Request History & Bank UTR Records
        </h3>

        {overview?.withdrawalRequests?.length === 0 ? (
          <div className="p-8 text-center text-gray-400">
            <Clock className="w-8 h-8 mx-auto mb-2 text-gray-300" />
            <p className="text-xs font-bold">No withdrawal requests submitted yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {overview?.withdrawalRequests?.map((req: any) => (
              <div
                key={req.request_code}
                className="p-4 rounded-2xl bg-cream-50 border border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-darkbrown-900">{req.request_code}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-darkbrown-900 text-white">
                      Level {req.current_level}
                    </span>
                    <span className="text-[10px] font-bold text-gray-600">
                      {req.chosen_option === 'OPTION_A_UPGRADE' ? 'Option A: Upgrade' : 'Option B: Close'}
                    </span>
                  </div>
                  <div className="text-[11px] text-gray-500 mt-1">
                    Submitted: {new Date(req.created_at).toLocaleDateString()}
                    {req.payment_reference_utr && (
                      <span className="font-mono text-emerald-800 font-bold ml-2">
                        Bank UTR: {req.payment_reference_utr}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-sm font-black text-emerald-700 block">
                    ₹{req.requested_cash_withdrawal.toLocaleString()}
                  </span>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black mt-1 ${
                      req.cash_paid_status === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {req.cash_paid_status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
