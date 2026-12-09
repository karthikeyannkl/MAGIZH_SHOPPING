import React, { useState, useEffect } from 'react';
import {
  Wallet,
  Coins,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  RefreshCw,
  ShoppingBag,
  Send,
  AlertTriangle,
  CheckCircle2,
  Award,
  Sparkles,
  TrendingUp,
  Layers,
  ShieldCheck,
  History,
  Check,
  Lock,
} from 'lucide-react';
import { UserProfile, MemberWallet, WalletTransaction } from '../../types/mg';

interface WalletsRewardsProps {
  user: UserProfile;
  initialFilter?: 'ALL' | 'SHOPPING_CASH' | 'MG_COIN' | 'WITHDRAWAL_CASH';
}

export const WalletsRewards: React.FC<WalletsRewardsProps> = ({ user, initialFilter = 'ALL' }) => {
  const cleanMemberId = user.member_id || (user as any).memberId;

  const [wallet, setWallet] = useState<MemberWallet | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [incentiveDash, setIncentiveDash] = useState<any | null>(null);
  const [activeSection, setActiveSection] = useState<'INCENTIVE' | 'SHOPPING_CASH' | 'MG_COIN'>(() =>
    initialFilter === 'SHOPPING_CASH'
      ? 'SHOPPING_CASH'
      : initialFilter === 'MG_COIN'
      ? 'MG_COIN'
      : 'INCENTIVE'
  );
  const [historyTab, setHistoryTab] = useState<'CLAIMS' | 'CENTRAL_LEDGER' | 'WITHDRAWALS'>('WITHDRAWALS');
  const [isLoading, setIsLoading] = useState(false);

  // Claim & Central Withdrawal State
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [selectedChoice, setSelectedChoice] = useState<
    'OPTION_A_FULL_WITHDRAWAL' | 'OPTION_B_NEXT_LEVEL_UPGRADE' | 'OPTION_C_UPGRADE_AND_WITHDRAW'
  >('OPTION_A_FULL_WITHDRAWAL');
  const [selectedUpgradePlanId, setSelectedUpgradePlanId] = useState<string>('');
  const [withdrawAmountInput, setWithdrawAmountInput] = useState<string>('');
  const [accountHolder, setAccountHolder] = useState(user.bank_holder_name || user.name || '');
  const [bankName, setBankName] = useState(user.bank_name || '');
  const [accountNumber, setAccountNumber] = useState(user.bank_account_number || '');
  const [ifsc, setIfsc] = useState(user.bank_ifsc || '');
  const [upiId, setUpiId] = useState(user.upi_id || '');
  const [isSubmittingChoice, setIsSubmittingChoice] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (initialFilter === 'SHOPPING_CASH') setActiveSection('SHOPPING_CASH');
    else if (initialFilter === 'MG_COIN') setActiveSection('MG_COIN');
    else setActiveSection('INCENTIVE');
  }, [initialFilter]);

  const fetchAllData = async () => {
    if (!cleanMemberId) return;
    setIsLoading(true);
    try {
      const [wRes, incRes, bankRes] = await Promise.all([
        fetch(`/api/mg/wallets/${encodeURIComponent(cleanMemberId)}?_t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`/api/mg/incentives/dashboard/${encodeURIComponent(cleanMemberId)}?_t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`/api/mg/user/bank-accounts/${encodeURIComponent(cleanMemberId)}?_t=${Date.now()}`, { cache: 'no-store' }).catch(() => null),
      ]);
      const wData = await wRes.json();
      const incData = await incRes.json();

      if (wData.success) {
        setWallet(wData.wallets);
        setTransactions(wData.transactions || []);
      }
      if (incData.success && incData.dashboard) {
        setIncentiveDash(incData.dashboard);
        const upgOpts = incData.dashboard.nextLevelUpgradeOptions || [];
        if (upgOpts.length > 0 && !selectedUpgradePlanId) {
          const preferred = upgOpts.find((o: any) => o.isEligible) || upgOpts[0];
          setSelectedUpgradePlanId(preferred.planId);
        }
        const avail = Number(incData.dashboard.summary?.availableWithdrawalBalance || 0);
        setWithdrawAmountInput((prev) => (prev === '' && avail >= 1000 ? String(avail) : prev));
      }
      if (bankRes) {
        const bData = await bankRes.json().catch(() => null);
        if (bData?.success && Array.isArray(bData.bankAccounts) && bData.bankAccounts.length > 0) {
          const primary = bData.bankAccounts.find((a: any) => a.is_primary) || bData.bankAccounts[0];
          if (primary) {
            setAccountHolder((v) => v || primary.account_holder_name || user.name || '');
            setBankName((v) => v || primary.bank_name || '');
            setAccountNumber((v) => v || primary.account_number || '');
            setIfsc((v) => v || primary.ifsc_code || '');
            setUpiId((v) => v || primary.upi_id || '');
          }
        }
      }
    } catch (err) {
      console.error('Failed to load live incentive & wallet data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, [cleanMemberId]);

  const handleClaim = async (payload: { sourceRefId?: string; claimCategory?: string; planId?: string }) => {
    const key = payload.sourceRefId || payload.claimCategory || 'ALL';
    setClaimingKey(key);
    setActionBanner(null);
    try {
      const res = await fetch('/api/mg/incentives/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: cleanMemberId, ...payload }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setActionBanner({ text: data.error || 'Could not claim incentive.', type: 'error' });
        return;
      }
      setActionBanner({ text: data.message, type: 'success' });
      if (data.dashboard) {
        setIncentiveDash(data.dashboard);
        const newAvail = Number(data.dashboard.summary?.availableWithdrawalBalance || 0);
        if (newAvail >= 1000) setWithdrawAmountInput(String(newAvail));
      } else {
        fetchAllData();
      }
    } catch (err: any) {
      setActionBanner({ text: err.message || 'Network error while claiming.', type: 'error' });
    } finally {
      setClaimingKey(null);
    }
  };

  const summary = incentiveDash?.summary || {
    totalEarned: 0,
    pendingClaim: 0,
    alreadyClaimed: 0,
    alreadyClaimedOrAllocated: 0,
    upgradeAllocated: 0,
    pendingWithdrawal: 0,
    paidAmount: 0,
    availableWithdrawalBalance: 0,
    canWithdrawNow: false,
  };

  const breakdown = incentiveDash?.centralBreakdown || {
    referralIncomeClaimed: 0,
    slotIncentiveClaimed: 0,
    levelIncentiveClaimed: 0,
    otherIncentivesClaimed: 0,
    totalClaimedAmount: 0,
    upgradeAllocatedAmount: 0,
    pendingWithdrawalAmount: 0,
    paidAmount: 0,
    availableWithdrawalBalance: 0,
  };

  const byCat = incentiveDash?.byCategory || {
    REFERRAL_INCOME: { earned: 0, claimed: 0, pendingClaim: 0, unclaimedCount: 0 },
    SLOT_INCENTIVE: { earned: 0, claimed: 0, pendingClaim: 0, unclaimedCount: 0 },
    LEVEL_INCENTIVE: { earned: 0, claimed: 0, pendingClaim: 0, unclaimedCount: 0 },
    OTHER_INCENTIVE: { earned: 0, claimed: 0, pendingClaim: 0, unclaimedCount: 0 },
  };

  const claimableItems: any[] = incentiveDash?.claimableItems || [];
  const claimedHistory: any[] = incentiveDash?.claimedHistory || [];
  const centralLedger: any[] = incentiveDash?.centralLedger || [];
  const withdrawalRequests: any[] = incentiveDash?.withdrawalRequests || [];
  const upgradeOptions: any[] = incentiveDash?.nextLevelUpgradeOptions || [];
  const activeUpgradeOpt =
    upgradeOptions.find((o) => o.planId === selectedUpgradePlanId) || upgradeOptions[0] || null;

  const availableBal = Number(summary.availableWithdrawalBalance || 0);
  const remainingAfterUpgrade = activeUpgradeOpt
    ? Math.max(0, Math.round((availableBal - Number(activeUpgradeOpt.requiredUpgradeAllocation || 0)) * 100) / 100)
    : 0;

  const handleCentralSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBanner(null);

    const needsBank =
      selectedChoice === 'OPTION_A_FULL_WITHDRAWAL' || selectedChoice === 'OPTION_C_UPGRADE_AND_WITHDRAW';

    let finalWithdrawalAmt: number | null = null;
    if (selectedChoice === 'OPTION_A_FULL_WITHDRAWAL') {
      finalWithdrawalAmt = withdrawAmountInput.trim() === '' ? availableBal : Number(withdrawAmountInput);
      if (isNaN(finalWithdrawalAmt) || finalWithdrawalAmt < 1000) {
        setActionBanner({ text: 'Minimum withdrawal amount is ₹1,000.', type: 'error' });
        return;
      }
      if (finalWithdrawalAmt > availableBal) {
        setActionBanner({
          text: `Requested ₹${finalWithdrawalAmt.toLocaleString('en-IN')} exceeds Available Withdrawal Balance (₹${availableBal.toLocaleString('en-IN')}).`,
          type: 'error',
        });
        return;
      }
    } else if (selectedChoice === 'OPTION_B_NEXT_LEVEL_UPGRADE') {
      if (!activeUpgradeOpt?.isEligible) {
        setActionBanner({
          text: activeUpgradeOpt?.reason || 'Not eligible for Next Level Upgrade yet.',
          type: 'error',
        });
        return;
      }
      finalWithdrawalAmt = 0;
    } else if (selectedChoice === 'OPTION_C_UPGRADE_AND_WITHDRAW') {
      if (!activeUpgradeOpt?.isEligible) {
        setActionBanner({
          text: activeUpgradeOpt?.reason || 'Not eligible for Next Level Upgrade yet.',
          type: 'error',
        });
        return;
      }
      finalWithdrawalAmt = withdrawAmountInput.trim() === '' ? remainingAfterUpgrade : Number(withdrawAmountInput);
      if (isNaN(finalWithdrawalAmt) || finalWithdrawalAmt < 1000) {
        setActionBanner({
          text: `Remaining withdrawal amount after upgrade must be at least ₹1,000 (Remaining available: ₹${remainingAfterUpgrade.toLocaleString('en-IN')}).`,
          type: 'error',
        });
        return;
      }
      if (finalWithdrawalAmt > remainingAfterUpgrade) {
        setActionBanner({
          text: `Requested ₹${finalWithdrawalAmt.toLocaleString('en-IN')} exceeds remaining withdrawable balance after upgrade (₹${remainingAfterUpgrade.toLocaleString('en-IN')}).`,
          type: 'error',
        });
        return;
      }
    }

    if (needsBank && (!accountHolder.trim() || !accountNumber.trim() || !ifsc.trim())) {
      setActionBanner({
        text: 'Please provide complete Bank Details (Account Holder Name, Account Number, and IFSC Code).',
        type: 'error',
      });
      return;
    }

    setIsSubmittingChoice(true);
    try {
      const res = await fetch('/api/mg/incentives/central-withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: cleanMemberId,
          choiceType: selectedChoice,
          withdrawalAmount: finalWithdrawalAmt,
          planId: activeUpgradeOpt?.planId || null,
          bankDetails: needsBank
            ? { accountHolder, bankName, accountNumber, ifsc, upiId }
            : {},
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setActionBanner({ text: data.error || 'Could not process central withdrawal request.', type: 'error' });
        return;
      }
      setActionBanner({ text: data.message, type: 'success' });
      if (data.dashboard) {
        setIncentiveDash(data.dashboard);
        const rem = Number(data.dashboard.summary?.availableWithdrawalBalance || 0);
        setWithdrawAmountInput(rem >= 1000 ? String(rem) : '');
      }
      fetchAllData();
    } catch (err: any) {
      setActionBanner({ text: err.message || 'Network error.', type: 'error' });
    } finally {
      setIsSubmittingChoice(false);
    }
  };

  const shoppingAndCoinTx = transactions.filter((tx) =>
    activeSection === 'SHOPPING_CASH'
      ? tx.wallet_type === 'SHOPPING_CASH'
      : tx.wallet_type === 'MG_COIN'
  );

  return (
    <div className="space-y-6" data-testid="unified-incentive-dashboard">
      {/* TOP 3 DASHBOARD CARDS: SHOPPING CASH, MG COIN BALANCE, AND INCENTIVE (STANDALONE WITHDRAWAL CASH REMOVED!) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* CARD 1: SHOPPING CASH */}
        <div
          onClick={() => setActiveSection('SHOPPING_CASH')}
          className={`cursor-pointer transition-all p-5 sm:p-6 rounded-3xl shadow-lg border space-y-2.5 ${
            activeSection === 'SHOPPING_CASH'
              ? 'bg-gradient-to-br from-magizh-900 to-black text-white ring-4 ring-amber-400 scale-[1.01]'
              : 'bg-gradient-to-br from-magizh-800 to-magizh-900 text-white border-magizh-600/30 hover:scale-[1.01]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-magizh-200 uppercase tracking-wider">Shopping Cash</span>
            <span className="p-2 rounded-xl bg-white/10 text-white">
              <ShoppingBag className="w-5 h-5" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white">
            ₹{(wallet?.shoppingCashBalance || 0).toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-magizh-200">For retail store purchases, podi &amp; health food products.</p>
          <span className="inline-block text-[10px] font-bold text-amber-300 underline">
            {activeSection === 'SHOPPING_CASH' ? '✓ Viewing Shopping Cash Ledger' : 'View Shopping Cash history →'}
          </span>
        </div>

        {/* CARD 2: MG COIN BALANCE */}
        <div
          onClick={() => setActiveSection('MG_COIN')}
          className={`cursor-pointer transition-all p-5 sm:p-6 rounded-3xl shadow-lg border space-y-2.5 ${
            activeSection === 'MG_COIN'
              ? 'bg-gradient-to-br from-amber-700 to-amber-900 text-white ring-4 ring-amber-300 scale-[1.01]'
              : 'bg-gradient-to-br from-amber-600 to-amber-700 text-white border-amber-500/30 hover:scale-[1.01]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-200 uppercase tracking-wider">MG Coin Balance</span>
            <span className="p-2 rounded-xl bg-white/10 text-white">
              <Coins className="w-5 h-5 text-amber-300" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white flex items-baseline gap-1">
            <span>{(wallet?.mgCoinBalance || 0).toLocaleString('en-IN')}</span>
            <span className="text-xs text-amber-200 uppercase font-bold">Coins</span>
          </div>
          <p className="text-[11px] text-amber-100">Earned shopping &amp; membership reward points. Redeemable at checkout.</p>
          <span className="inline-block text-[10px] font-bold text-amber-200 underline">
            {activeSection === 'MG_COIN' ? '✓ Viewing MG Coin Ledger' : 'View MG Coin history →'}
          </span>
        </div>

        {/* CARD 3: INCENTIVE (REPLACES STANDALONE WITHDRAWAL CASH!) */}
        <div
          onClick={() => setActiveSection('INCENTIVE')}
          data-testid="dashboard-incentive-card"
          className={`cursor-pointer transition-all p-5 sm:p-6 rounded-3xl shadow-lg border space-y-2.5 ${
            activeSection === 'INCENTIVE'
              ? 'bg-gradient-to-br from-emerald-900 via-darkbrown-900 to-black text-white ring-4 ring-emerald-400 scale-[1.01]'
              : 'bg-gradient-to-br from-darkbrown-800 to-darkbrown-900 text-white border-emerald-500/30 hover:scale-[1.01]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider">Incentive (Live Balance)</span>
            <span className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300">
              <Award className="w-5 h-5" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white flex items-baseline justify-between gap-2">
            <span>₹{Number(summary.availableWithdrawalBalance || 0).toLocaleString('en-IN')}</span>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200">
              Min ₹1,000
            </span>
          </div>
          <p className="text-[11px] text-cream-200">
            Total Earned: <strong className="text-white">₹{Number(summary.totalEarned || 0).toLocaleString('en-IN')}</strong> • Pending Claim:{' '}
            <strong className="text-amber-300">₹{Number(summary.pendingClaim || 0).toLocaleString('en-IN')}</strong>
          </p>
          <span className="inline-block text-[10px] font-bold text-emerald-300 underline">
            {activeSection === 'INCENTIVE' ? '✓ Viewing Incentive & Central Withdrawal' : 'Open Incentive & Central Withdrawal →'}
          </span>
        </div>
      </div>

      {/* STATUS NOTICE BANNER */}
      {actionBanner && (
        <div
          data-testid="incentive-action-banner"
          className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            actionBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          {actionBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{actionBanner.text}</span>
        </div>
      )}

      {/* MAIN VIEW: INCENTIVE DASHBOARD & CENTRAL WITHDRAWAL PAGE */}
      {activeSection === 'INCENTIVE' ? (
        <div className="space-y-6">
          {/* SECTION 1: LIVE INCENTIVE SUMMARY — 3 DISTINCT LEDGER BALANCES */}
          <div className="bg-white rounded-3xl border border-cream-200 p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-black text-darkbrown-900 flex items-center gap-2">
                  <Award className="w-5 h-5 text-emerald-700" />
                  <span>Incentive Dashboard — Live Ledger Balance</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Auto-updates on every Referral &amp; Slot Release event. Claim individual incentives into your Central Withdrawal Balance (never double-counted).
                </p>
              </div>
              <button
                type="button"
                onClick={fetchAllData}
                disabled={isLoading}
                className="px-3.5 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-900 text-xs font-black flex items-center gap-1.5 self-start sm:self-auto"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Refresh Live Balance</span>
              </button>
            </div>

            {/* THREE PRIMARY BALANCES: TOTAL EARNED / ALREADY CLAIMED-ALLOCATED / AVAILABLE WITHDRAWAL */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="p-4 rounded-2xl bg-darkbrown-900 text-white border border-darkbrown-800 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
                  1. Total Earned
                </span>
                <div data-testid="balance-total-earned" className="text-2xl sm:text-3xl font-mono font-black text-white">
                  ₹{Number(summary.totalEarned || 0).toLocaleString('en-IN')}
                </div>
                <p className="text-[11px] text-cream-200">
                  Pending Claim (Unclaimed): <strong className="text-amber-300">₹{Number(summary.pendingClaim || 0).toLocaleString('en-IN')}</strong>
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-200 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 block">
                  2. Already Claimed / Allocated
                </span>
                <div data-testid="balance-already-claimed" className="text-2xl sm:text-3xl font-mono font-black text-amber-950">
                  ₹{Number(summary.alreadyClaimedOrAllocated || 0).toLocaleString('en-IN')}
                </div>
                <p className="text-[11px] text-amber-900">
                  Upgrade Alloc: <strong>₹{Number(summary.upgradeAllocated || 0).toLocaleString('en-IN')}</strong> • Pending WD:{' '}
                  <strong>₹{Number(summary.pendingWithdrawal || 0).toLocaleString('en-IN')}</strong> • Paid:{' '}
                  <strong>₹{Number(summary.paidAmount || 0).toLocaleString('en-IN')}</strong>
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-300 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                  3. Available Withdrawal
                </span>
                <div data-testid="balance-available-withdrawal" className="text-2xl sm:text-3xl font-mono font-black text-emerald-950">
                  ₹{Number(summary.availableWithdrawalBalance || 0).toLocaleString('en-IN')}
                </div>
                <p className="text-[11px] text-emerald-800">
                  {availableBal >= 1000
                    ? '✓ Ready for Central Withdrawal (Min ₹1,000 met)'
                    : `Need ₹${Math.max(0, 1000 - availableBal).toLocaleString('en-IN')} more claimed to reach ₹1,000 minimum`}
                </p>
              </div>
            </div>

            {/* 4 SEPARATE INCOME CATEGORIES WITH INDIVIDUAL CLAIM BUTTONS */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-darkbrown-900">
                  Separate Incentive Sources — Claim to Central Withdrawal Balance
                </h3>
                {Number(summary.pendingClaim || 0) > 0 && (
                  <button
                    type="button"
                    data-testid="claim-all-pending-btn"
                    disabled={Boolean(claimingKey)}
                    onClick={() => handleClaim({ claimCategory: 'ALL' })}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {claimingKey === 'ALL'
                        ? 'Claiming All...'
                        : `Claim All Pending (₹${Number(summary.pendingClaim || 0).toLocaleString('en-IN')})`}
                    </span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { key: 'REFERRAL_INCOME', label: 'Referral Income', badge: '5-Level Referrals', color: 'emerald' },
                  { key: 'SLOT_INCENTIVE', label: 'Slot Release Income', badge: 'Individual Slots', color: 'amber' },
                  { key: 'LEVEL_INCENTIVE', label: 'Level Incentive', badge: 'Completed Levels', color: 'blue' },
                  { key: 'OTHER_INCENTIVE', label: 'Other Eligible Incentives', badge: 'Bonuses / Rewards', color: 'purple' },
                ].map((cat) => {
                  const st = byCat[cat.key] || { earned: 0, claimed: 0, pendingClaim: 0, unclaimedCount: 0 };
                  const hasPending = Number(st.pendingClaim || 0) > 0;
                  return (
                    <div
                      key={cat.key}
                      data-testid={`incentive-cat-${cat.key}`}
                      className="p-4 rounded-2xl bg-cream-50 border border-cream-200 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-black text-darkbrown-900">{cat.label}</span>
                          <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-white border border-cream-300 text-gray-600">
                            {cat.badge}
                          </span>
                        </div>
                        <div className="text-xl font-mono font-black text-darkbrown-900">
                          ₹{Number(st.earned || 0).toLocaleString('en-IN')}
                        </div>
                        <div className="text-[11px] space-y-0.5 text-gray-600">
                          <div className="flex justify-between">
                            <span>Pending Claim:</span>
                            <strong className={`font-mono ${hasPending ? 'text-amber-800' : 'text-gray-500'}`}>
                              ₹{Number(st.pendingClaim || 0).toLocaleString('en-IN')}
                            </strong>
                          </div>
                          <div className="flex justify-between">
                            <span>Claimed to Central:</span>
                            <strong className="font-mono text-emerald-700">
                              ₹{Number(st.claimed || 0).toLocaleString('en-IN')}
                            </strong>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        data-testid={`claim-category-${cat.key}`}
                        disabled={!hasPending || Boolean(claimingKey)}
                        onClick={() => handleClaim({ claimCategory: cat.key })}
                        className={`w-full py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                          hasPending
                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs'
                            : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {claimingKey === cat.key
                            ? 'Claiming...'
                            : hasPending
                            ? `Claim ₹${Number(st.pendingClaim || 0).toLocaleString('en-IN')}`
                            : 'Nothing to Claim'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* INDIVIDUAL CLAIMABLE ITEMS LIST (ONE CLAIM BUTTON PER ELIGIBLE SLOT / LEVEL / REFERRAL EVENT) */}
            {claimableItems.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-cream-200">
                <h4 className="text-xs font-black text-darkbrown-900 flex items-center justify-between">
                  <span>Pending Individual Claims ({claimableItems.length})</span>
                  <span className="text-[10px] font-semibold text-gray-500">
                    Clicking Claim transfers to Central Main Withdrawal Balance (does not send to bank yet)
                  </span>
                </h4>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {claimableItems.map((item) => (
                    <div
                      key={item.sourceRefId}
                      data-testid={`claimable-item-${item.sourceRefId}`}
                      className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white border border-amber-300 text-amber-900">
                            {item.sourceType.replace(/_/g, ' ')}
                          </span>
                          <strong className="text-darkbrown-900">{item.description}</strong>
                        </div>
                        <span className="text-[10px] text-gray-500 block mt-0.5">
                          Ref: <span className="font-mono">{item.sourceRefId}</span> •{' '}
                          {item.createdAt ? new Date(item.createdAt).toLocaleString('en-IN') : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono font-black text-sm text-emerald-800">
                          ₹{Number(item.amount || 0).toLocaleString('en-IN')}
                        </span>
                        <button
                          type="button"
                          disabled={claimingKey === item.sourceRefId}
                          onClick={() => handleClaim({ sourceRefId: item.sourceRefId })}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-black text-xs"
                        >
                          {claimingKey === item.sourceRefId ? 'Claiming...' : 'Claim'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* SECTION 2: CENTRAL MAIN WITHDRAWAL PAGE (SINGLE UNIFIED WITHDRAWAL — MIN ₹1,000 + OPTIONS A, B, C) */}
          <div
            id="central-withdrawal-section"
            data-testid="central-withdrawal-page"
            className="bg-white rounded-3xl border-2 border-emerald-200 p-5 sm:p-6 shadow-sm space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-black text-darkbrown-900 flex items-center gap-2">
                  <Send className="w-5 h-5 text-emerald-700" />
                  <span>Central Main Withdrawal &amp; Level Upgrade Allocation</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  All claimed Referral, Slot Release, Level, and Other Incentives pool here. Minimum Withdrawal Amount: <strong>₹1,000</strong>.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-black self-start sm:self-auto">
                Minimum Withdrawal: ₹1,000
              </span>
            </div>

            {/* FULL CENTRAL BREAKDOWN GRID */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-500 uppercase block">Referral Income (Claimed)</span>
                <strong className="text-base font-mono font-black text-emerald-800">₹{Number(breakdown.referralIncomeClaimed || 0).toLocaleString('en-IN')}</strong>
              </div>
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-500 uppercase block">Slot Incentive (Claimed)</span>
                <strong className="text-base font-mono font-black text-amber-800">₹{Number(breakdown.slotIncentiveClaimed || 0).toLocaleString('en-IN')}</strong>
              </div>
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-500 uppercase block">Level Incentive (Claimed)</span>
                <strong className="text-base font-mono font-black text-blue-800">₹{Number(breakdown.levelIncentiveClaimed || 0).toLocaleString('en-IN')}</strong>
              </div>
              <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-500 uppercase block">Other Eligible Incentives</span>
                <strong className="text-base font-mono font-black text-purple-800">₹{Number(breakdown.otherIncentivesClaimed || 0).toLocaleString('en-IN')}</strong>
              </div>

              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <span className="text-[10px] font-bold text-amber-800 uppercase block">Total Claimed Amount</span>
                <strong className="text-base font-mono font-black text-amber-950">₹{Number(breakdown.totalClaimedAmount || 0).toLocaleString('en-IN')}</strong>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-50 border-2 border-emerald-300">
                <span className="text-[10px] font-bold text-emerald-800 uppercase block">Available Withdrawal Balance</span>
                <strong className="text-base font-mono font-black text-emerald-950">₹{Number(breakdown.availableWithdrawalBalance || 0).toLocaleString('en-IN')}</strong>
              </div>
              <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200">
                <span className="text-[10px] font-bold text-blue-800 uppercase block">Pending Withdrawal</span>
                <strong data-testid="balance-pending-withdrawal" className="text-base font-mono font-black text-blue-950">₹{Number(breakdown.pendingWithdrawalAmount || 0).toLocaleString('en-IN')}</strong>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                <span className="text-[10px] font-bold text-slate-600 uppercase block">Paid Amount</span>
                <strong data-testid="balance-paid-amount" className="text-base font-mono font-black text-slate-900">₹{Number(breakdown.paidAmount || 0).toLocaleString('en-IN')}</strong>
              </div>
            </div>

            {/* NEXT LEVEL UPGRADE DETAILS PANEL (ALWAYS SHOWN BEFORE CHOICES!) */}
            <div data-testid="next-level-details-panel" className="p-4 sm:p-5 rounded-2xl bg-cream-50 border border-cream-300 space-y-3 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-amber-700" />
                  <span>Next Level Details &amp; Upgrade Eligibility</span>
                </h3>
                {upgradeOptions.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {upgradeOptions.map((opt) => (
                      <button
                        key={opt.planId}
                        type="button"
                        onClick={() => setSelectedUpgradePlanId(opt.planId)}
                        className={`px-3 py-1 rounded-xl text-[11px] font-black border whitespace-nowrap ${
                          activeUpgradeOpt?.planId === opt.planId
                            ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                            : 'bg-white text-darkbrown-800 border-cream-300'
                        }`}
                      >
                        {opt.planName} (L{opt.currentLevel})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {activeUpgradeOpt ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                    <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                      <span className="text-[10px] text-gray-500 font-bold block">Next Level</span>
                      <strong className="text-darkbrown-900 block mt-0.5">
                        {activeUpgradeOpt.nextLevel ? `Level ${activeUpgradeOpt.nextLevel}` : 'Max (L7)'}
                      </strong>
                      <span className="text-[10px] text-gray-500">{activeUpgradeOpt.planName}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                      <span className="text-[10px] text-gray-500 font-bold block">Required Slots</span>
                      <strong className="font-mono text-sm text-darkbrown-900 block mt-0.5">{activeUpgradeOpt.requiredSlots}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                      <span className="text-[10px] text-gray-500 font-bold block">Completed Slots</span>
                      <strong className="font-mono text-sm text-emerald-700 block mt-0.5">{activeUpgradeOpt.completedSlots}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                      <span className="text-[10px] text-gray-500 font-bold block">Remaining Slots</span>
                      <strong className="font-mono text-sm text-amber-800 block mt-0.5">{activeUpgradeOpt.remainingSlots}</strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                      <span className="text-[10px] text-gray-500 font-bold block">Upgrade Eligibility</span>
                      <span
                        data-testid="next-level-eligibility-badge"
                        className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-black ${
                          activeUpgradeOpt.isEligible
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {activeUpgradeOpt.isEligible ? 'Eligible' : 'Not Eligible'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                      <span className="text-[10px] text-gray-500 font-bold block">Required Upgrade Alloc</span>
                      <strong className="font-mono text-sm text-amber-900 block mt-0.5">
                        ₹{Number(activeUpgradeOpt.requiredUpgradeAllocation || 0).toLocaleString('en-IN')}
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-cream-200">
                      <span className="text-[10px] text-gray-500 font-bold block">Remaining WD Balance</span>
                      <strong className="font-mono text-sm text-emerald-800 block mt-0.5">
                        ₹{remainingAfterUpgrade.toLocaleString('en-IN')}
                      </strong>
                    </div>
                  </div>
                  <p className="text-[11px] text-gray-600">
                    {activeUpgradeOpt.reason} (Direct Plan Referrals: <strong>{activeUpgradeOpt.completedReferrals}/{activeUpgradeOpt.requiredReferrals}</strong>)
                  </p>
                </>
              ) : (
                <p className="text-xs text-gray-500">
                  Activate a Membership Plan first to track Next Level Upgrade eligibility. You can still claim Referral Incentives and withdraw via Option A once Available Balance reaches ₹1,000.
                </p>
              )}
            </div>

            {/* THREE MAIN WITHDRAWAL CHOICES FORM */}
            <form onSubmit={handleCentralSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* OPTION A */}
                <button
                  type="button"
                  data-testid="choice-option-a"
                  onClick={() => {
                    setSelectedChoice('OPTION_A_FULL_WITHDRAWAL');
                    setWithdrawAmountInput(availableBal >= 1000 ? String(availableBal) : '');
                  }}
                  className={`p-4 rounded-2xl border-2 text-left transition-all space-y-1.5 ${
                    selectedChoice === 'OPTION_A_FULL_WITHDRAWAL'
                      ? 'bg-emerald-50 border-emerald-600 shadow-sm'
                      : 'bg-white border-cream-300 hover:border-emerald-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-emerald-800">Option A</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Min ₹1,000</span>
                  </div>
                  <div className="text-sm font-black text-darkbrown-900">Full Withdrawal</div>
                  <p className="text-[11px] text-gray-600">
                    Withdraw your full Available Withdrawal Balance (or partial ≥ ₹1,000) directly to your bank account.
                  </p>
                </button>

                {/* OPTION B */}
                <button
                  type="button"
                  data-testid="choice-option-b"
                  disabled={!activeUpgradeOpt?.isEligible}
                  onClick={() => {
                    if (!activeUpgradeOpt?.isEligible) return;
                    setSelectedChoice('OPTION_B_NEXT_LEVEL_UPGRADE');
                  }}
                  className={`p-4 rounded-2xl border-2 text-left transition-all space-y-1.5 ${
                    !activeUpgradeOpt?.isEligible
                      ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                      : selectedChoice === 'OPTION_B_NEXT_LEVEL_UPGRADE'
                      ? 'bg-amber-50 border-amber-600 shadow-sm'
                      : 'bg-white border-cream-300 hover:border-amber-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-amber-800">Option B</span>
                    {!activeUpgradeOpt?.isEligible ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 flex items-center gap-0.5">
                        <Lock className="w-3 h-3" /> Not Eligible
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">Eligible</span>
                    )}
                  </div>
                  <div className="text-sm font-black text-darkbrown-900">Next Level Upgrade</div>
                  <p className="text-[11px] text-gray-600">
                    Allocate ₹{Number(activeUpgradeOpt?.requiredUpgradeAllocation || 0).toLocaleString('en-IN')} to upgrade to Level {activeUpgradeOpt?.nextLevel || '—'}. Remaining ₹{remainingAfterUpgrade.toLocaleString('en-IN')} stays in Main Balance.
                  </p>
                </button>

                {/* OPTION C */}
                <button
                  type="button"
                  data-testid="choice-option-c"
                  disabled={!activeUpgradeOpt?.canUpgradeAndWithdraw}
                  onClick={() => {
                    if (!activeUpgradeOpt?.canUpgradeAndWithdraw) return;
                    setSelectedChoice('OPTION_C_UPGRADE_AND_WITHDRAW');
                    setWithdrawAmountInput(String(remainingAfterUpgrade));
                  }}
                  className={`p-4 rounded-2xl border-2 text-left transition-all space-y-1.5 ${
                    !activeUpgradeOpt?.canUpgradeAndWithdraw
                      ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                      : selectedChoice === 'OPTION_C_UPGRADE_AND_WITHDRAW'
                      ? 'bg-blue-50 border-blue-600 shadow-sm'
                      : 'bg-white border-cream-300 hover:border-blue-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-blue-800">Option C</span>
                    {!activeUpgradeOpt?.canUpgradeAndWithdraw ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 flex items-center gap-0.5">
                        <Lock className="w-3 h-3" /> Locked
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-900">Eligible</span>
                    )}
                  </div>
                  <div className="text-sm font-black text-darkbrown-900">Upgrade + Withdraw Remaining</div>
                  <p className="text-[11px] text-gray-600">
                    Allocate ₹{Number(activeUpgradeOpt?.requiredUpgradeAllocation || 0).toLocaleString('en-IN')} for Upgrade &amp; request withdrawal of remaining ₹{remainingAfterUpgrade.toLocaleString('en-IN')} (Min ₹1,000).
                  </p>
                </button>
              </div>

              {/* AMOUNT & BANK DETAILS INPUTS (WHEN OPTION A OR OPTION C) */}
              {(selectedChoice === 'OPTION_A_FULL_WITHDRAWAL' || selectedChoice === 'OPTION_C_UPGRADE_AND_WITHDRAW') && (
                <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-black text-darkbrown-900 mb-1">
                        Withdrawal Amount (₹) — Min ₹1,000 *
                      </label>
                      <input
                        type="number"
                        min={1000}
                        max={selectedChoice === 'OPTION_C_UPGRADE_AND_WITHDRAW' ? remainingAfterUpgrade : availableBal}
                        step="1"
                        required
                        data-testid="central-withdraw-amount-input"
                        value={withdrawAmountInput}
                        onChange={(e) => setWithdrawAmountInput(e.target.value)}
                        placeholder="Min ₹1,000"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 bg-white font-mono font-black text-sm text-darkbrown-900"
                      />
                    </div>
                    <div>
                      <label className="block font-black text-darkbrown-900 mb-1">Account Holder Name *</label>
                      <input
                        type="text"
                        required
                        value={accountHolder}
                        onChange={(e) => setAccountHolder(e.target.value)}
                        placeholder="Account Holder Full Name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 bg-white font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-black text-darkbrown-900 mb-1">Bank Name *</label>
                      <input
                        type="text"
                        required
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g. State Bank of India"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-black text-darkbrown-900 mb-1">Account Number *</label>
                      <input
                        type="text"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="Bank Account Number"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-black text-darkbrown-900 mb-1">IFSC Code *</label>
                      <input
                        type="text"
                        required
                        value={ifsc}
                        onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                        placeholder="e.g. SBIN0001234"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 bg-white font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block font-black text-darkbrown-900 mb-1">UPI ID (Optional)</label>
                      <input
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="name@upi"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-[11px] text-gray-500">
                  Admin approval is required for bank withdrawals. If rejected or cancelled, the exact withdrawal amount automatically returns to your Available Balance.
                </p>
                <button
                  type="submit"
                  data-testid="submit-central-withdrawal-btn"
                  disabled={
                    isSubmittingChoice ||
                    (selectedChoice === 'OPTION_A_FULL_WITHDRAWAL' && availableBal < 1000) ||
                    (selectedChoice === 'OPTION_B_NEXT_LEVEL_UPGRADE' && !activeUpgradeOpt?.isEligible) ||
                    (selectedChoice === 'OPTION_C_UPGRADE_AND_WITHDRAW' && !activeUpgradeOpt?.canUpgradeAndWithdraw)
                  }
                  className="px-6 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-gray-300 text-white font-black text-xs sm:text-sm shadow-md flex items-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {isSubmittingChoice
                      ? 'Processing...'
                      : selectedChoice === 'OPTION_A_FULL_WITHDRAWAL'
                      ? 'Submit Central Withdrawal Request'
                      : selectedChoice === 'OPTION_B_NEXT_LEVEL_UPGRADE'
                      ? `Confirm Level ${activeUpgradeOpt?.nextLevel || ''} Upgrade Allocation`
                      : `Confirm Upgrade + Submit Remaining Withdrawal`}
                  </span>
                </button>
              </div>
            </form>
          </div>

          {/* SECTION 3: IMMUTABLE LEDGER, CLAIM HISTORY & PAID/PENDING WITHDRAWAL HISTORY */}
          <div className="bg-white rounded-3xl border border-cream-200 p-5 sm:p-6 shadow-sm space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 pb-3">
              <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                <History className="w-4 h-4 text-amber-600" />
                <span>Incentive &amp; Central Withdrawal Ledger History</span>
              </h3>
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'WITHDRAWALS', label: `Withdrawals & Paid (${withdrawalRequests.length})` },
                  { id: 'CLAIMS', label: `Claim Txns (${claimedHistory.length})` },
                  { id: 'CENTRAL_LEDGER', label: `Central Ledger (${centralLedger.length})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setHistoryTab(t.id as any)}
                    className={`px-3 py-1.5 rounded-xl font-black text-[11px] border ${
                      historyTab === t.id
                        ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                        : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {historyTab === 'WITHDRAWALS' && (
              withdrawalRequests.length === 0 ? (
                <p className="text-center py-6 text-gray-400">No Central Withdrawal or Upgrade Allocation requests yet.</p>
              ) : (
                <div className="space-y-2">
                  {withdrawalRequests.map((r) => (
                    <div key={r.request_code} className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-darkbrown-900">{r.request_code}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            r.status === 'PAID' ? 'bg-emerald-100 text-emerald-800'
                              : r.status === 'REJECTED' || r.status === 'CANCELLED' ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}>
                            {r.status}
                          </span>
                          <span className="text-[10px] font-bold text-gray-600">{r.choice_type.replace(/_/g, ' ')}</span>
                        </div>
                        <p className="text-[11px] text-gray-600 mt-0.5">
                          {r.upgrade_allocation_amount > 0 ? `Upgrade Alloc: ₹${Number(r.upgrade_allocation_amount).toLocaleString('en-IN')} • ` : ''}
                          {r.withdrawal_amount > 0 ? `Withdrawal: ₹${Number(r.withdrawal_amount).toLocaleString('en-IN')}` : ''}
                          {r.payment_utr ? ` • UTR: ${r.payment_utr}` : ''}
                        </p>
                      </div>
                      <div className="text-left sm:text-right text-[10px] text-gray-500">
                        {r.created_at ? new Date(r.created_at).toLocaleString('en-IN') : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {historyTab === 'CLAIMS' && (
              claimedHistory.length === 0 ? (
                <p className="text-center py-6 text-gray-400">No claimed incentives recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {claimedHistory.map((c) => (
                    <div key={c.claim_tx_id} className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-200 flex items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-black text-emerald-900">{c.claim_tx_id}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white border border-emerald-200 text-emerald-800">
                            {c.source_type.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <span className="text-[11px] text-gray-700 block mt-0.5">{c.description}</span>
                      </div>
                      <span className="font-mono font-black text-emerald-800 shrink-0">
                        +₹{Number(c.amount || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              )
            )}

            {historyTab === 'CENTRAL_LEDGER' && (
              centralLedger.length === 0 ? (
                <p className="text-center py-6 text-gray-400">No Central Pool ledger entries yet.</p>
              ) : (
                <div className="space-y-2">
                  {centralLedger.map((l) => (
                    <div key={l.tx_code} className="p-3 rounded-2xl bg-cream-50 border border-cream-200 flex items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-black text-darkbrown-900">{l.tx_code}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white border border-cream-300">
                            {l.entry_type}
                          </span>
                        </div>
                        <span className="text-[11px] text-gray-600 block mt-0.5">{l.description}</span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`font-mono font-black block ${l.direction === 'CREDIT' ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {l.direction === 'CREDIT' ? '+' : '-'}₹{Number(l.amount || 0).toLocaleString('en-IN')}
                        </span>
                        <span className="text-[10px] font-mono text-gray-500">Bal: ₹{Number(l.balance_after || 0).toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      ) : (
        /* SHOPPING CASH / MG COIN LEDGER VIEW */
        <div className="bg-white rounded-3xl border border-cream-200 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-cream-200 pb-3">
            <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
              <Wallet className="w-5 h-5 text-amber-600" />
              <span>{activeSection === 'SHOPPING_CASH' ? 'Shopping Cash Ledger' : 'MG Coin Ledger'}</span>
            </h3>
            <button
              type="button"
              onClick={() => setActiveSection('INCENTIVE')}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-black"
            >
              Back to Incentive Dashboard &rarr;
            </button>
          </div>
          {shoppingAndCoinTx.length === 0 ? (
            <p className="text-center py-8 text-xs text-gray-400">No transactions recorded in this wallet yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {shoppingAndCoinTx.map((tx) => (
                <div key={tx.tx_id} className="p-3.5 rounded-2xl bg-cream-50 border border-cream-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`p-2 rounded-xl ${tx.type === 'CREDIT' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                      {tx.type === 'CREDIT' ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-darkbrown-900 truncate">{tx.description}</div>
                      <div className="text-[10px] text-gray-500 flex items-center gap-1.5">
                        <Clock className="w-3 h-3" />
                        <span>{tx.created_at ? new Date(tx.created_at).toLocaleString('en-IN') : ''}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-mono font-black ${tx.type === 'CREDIT' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {tx.type === 'CREDIT' ? '+' : '-'}
                      {activeSection === 'MG_COIN' ? `${Number(tx.amount).toLocaleString('en-IN')} MG` : `₹${Number(tx.amount).toLocaleString('en-IN')}`}
                    </div>
                    <div className="text-[10px] font-mono text-gray-500">
                      Bal: {activeSection === 'MG_COIN' ? `${Number(tx.balance_after).toLocaleString('en-IN')} MG` : `₹${Number(tx.balance_after).toLocaleString('en-IN')}`}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
