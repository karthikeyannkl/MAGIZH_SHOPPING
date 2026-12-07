import React, { useState, useEffect } from 'react';
import { Wallet, Coins, CreditCard, ArrowDownLeft, ArrowUpRight, Clock, RefreshCw, ShoppingBag, Send, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { UserProfile, MemberWallet, WalletTransaction, IncomeDisplaySummary } from '../../types/mg';

import { StorageService } from '../../services/storage';

interface WalletsRewardsProps {
  user: UserProfile;
  initialFilter?: 'ALL' | 'SHOPPING_CASH' | 'MG_COIN' | 'WITHDRAWAL_CASH';
}

export const WalletsRewards: React.FC<WalletsRewardsProps> = ({ user, initialFilter = 'ALL' }) => {
  const [wallet, setWallet] = useState<MemberWallet | null>(null);
  const [incomeSummary, setIncomeSummary] = useState<IncomeDisplaySummary | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [activeWalletFilter, setActiveWalletFilter] = useState<'ALL' | 'SHOPPING_CASH' | 'MG_COIN' | 'WITHDRAWAL_CASH'>(initialFilter);
  const [selectedPlanFilter, setSelectedPlanFilter] = useState<string>('ALL');
  const [availablePlans, setAvailablePlans] = useState<any[]>([]);
  const [planWiseIncome, setPlanWiseIncome] = useState<any[]>([]);
  const [withdrawalHistory, setWithdrawalHistory] = useState<any[]>([]);

  useEffect(() => {
    if (initialFilter) {
      setActiveWalletFilter(initialFilter);
    }
  }, [initialFilter]);
  const [isLoading, setIsLoading] = useState(false);

  // Referral Income Withdrawal Modal State
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [accountHolder, setAccountHolder] = useState(user.bank_holder_name || user.name || '');
  const [bankName, setBankName] = useState(user.bank_name || '');
  const [accountNumber, setAccountNumber] = useState(user.bank_account_number || '');
  const [ifsc, setIfsc] = useState(user.bank_ifsc || '');
  const [upiId, setUpiId] = useState(user.upi_id || '');
  const [isSubmittingWd, setIsSubmittingWd] = useState(false);
  const [wdStatus, setWdStatus] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const fetchWalletData = async (planIdParam = selectedPlanFilter) => {
    setIsLoading(true);
    try {
      const cleanMemberId = user.member_id || (user as any).memberId;
      const [res, planRes] = await Promise.all([
        fetch(`/api/mg/wallets/${cleanMemberId}`),
        fetch(`/api/mg/wallets-plan-aware/${encodeURIComponent(cleanMemberId)}?planId=${encodeURIComponent(planIdParam)}&_t=${Date.now()}`, { cache: 'no-store' })
      ]);
      const data = await res.json();
      const planData = await planRes.json();
      if (data.success) {
        setWallet(data.wallets);
        if (data.incomeSummary) {
          setIncomeSummary(data.incomeSummary);
        }
      }
      if (planData.success) {
        setTransactions(planData.transactions || []);
        setAvailablePlans(planData.plans || []);
        setPlanWiseIncome(planData.planWiseIncome || []);
        setWithdrawalHistory(planData.withdrawalHistory || []);
      } else if (data.success) {
        setTransactions(data.transactions || []);
      }
    } catch (err) {
      console.error('Failed to load wallet data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWalletData(selectedPlanFilter);
  }, [user.member_id, (user as any).memberId, selectedPlanFilter]);

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMemberId = user.member_id || (user as any).memberId;
    const amt = Number(withdrawAmount);

    if (isNaN(amt) || amt < 500) {
      setWdStatus({ text: 'Minimum withdrawal amount is ₹500.', type: 'error' });
      return;
    }

    if ((wallet?.withdrawalCashBalance || 0) < amt) {
      setWdStatus({ text: `Insufficient balance. Available: ₹${wallet?.withdrawalCashBalance || 0}`, type: 'error' });
      return;
    }

    setIsSubmittingWd(true);
    setWdStatus(null);
    try {
      const res = await fetch('/api/mg/wallets/withdraw-referral-income', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: cleanMemberId,
          amount: amt,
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
        setWdStatus({ text: data.result.message || 'Withdrawal request submitted! Awaiting Admin payout approval.', type: 'success' });
        fetchWalletData();
        setTimeout(() => setShowWithdrawModal(false), 2000);
      } else {
        setWdStatus({ text: data.error || 'Failed to submit withdrawal.', type: 'error' });
      }
    } catch (err: any) {
      setWdStatus({ text: err.message || 'Network error.', type: 'error' });
    } finally {
      setIsSubmittingWd(false);
    }
  };

  const filteredTx = transactions.filter((tx) =>
    activeWalletFilter === 'ALL' ? true : tx.wallet_type === activeWalletFilter
  );

  return (
    <div className="space-y-6">
      {/* 3-WALLET BALANCES CARD GRID (CLICKABLE TO OPEN TRANSACTION HISTORY) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* WALLET 1: SHOPPING CASH */}
        <div
          onClick={() => setActiveWalletFilter('SHOPPING_CASH')}
          className={`cursor-pointer transition-all p-6 rounded-3xl shadow-lg border space-y-3 ${
            activeWalletFilter === 'SHOPPING_CASH'
              ? 'bg-gradient-to-br from-magizh-900 to-black text-white ring-4 ring-amber-400 scale-[1.02]'
              : 'bg-gradient-to-br from-magizh-800 to-magizh-900 text-white border-magizh-600/30 hover:scale-[1.01]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-magizh-200 uppercase tracking-wider">
              Shopping Cash
            </span>
            <span className="p-2 rounded-xl bg-white/10 text-white">
              <ShoppingBag className="w-5 h-5" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white">
            ₹{(wallet?.shoppingCashBalance || 0).toLocaleString()}
          </div>
          <div className="flex items-center justify-between pt-1">
            <p className="text-[11px] text-magizh-200">
              For retail store purchases, podi & health food products.
            </p>
          </div>
          <span className="inline-block text-[10px] font-bold text-amber-300 underline pt-1">
            {activeWalletFilter === 'SHOPPING_CASH' ? '✓ Showing Shopping Cash Ledger' : 'Click to view Shopping Cash history →'}
          </span>
        </div>

        {/* WALLET 2: MG COIN */}
        <div
          onClick={() => setActiveWalletFilter('MG_COIN')}
          className={`cursor-pointer transition-all p-6 rounded-3xl shadow-lg border space-y-3 ${
            activeWalletFilter === 'MG_COIN'
              ? 'bg-gradient-to-br from-amber-700 to-amber-900 text-white ring-4 ring-amber-300 scale-[1.02]'
              : 'bg-gradient-to-br from-amber-600 to-amber-700 text-white border-amber-500/30 hover:scale-[1.01]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-200 uppercase tracking-wider">
              MG Coin Balance
            </span>
            <span className="p-2 rounded-xl bg-white/10 text-white">
              <Coins className="w-5 h-5 text-amber-300" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white flex items-baseline gap-1">
            <span>{(wallet?.mgCoinBalance || 0).toLocaleString()}</span>
            <span className="text-xs text-amber-200 uppercase font-bold">Coins</span>
          </div>
          <p className="text-[11px] text-amber-100">
            Earned shopping & membership reward points. Redeemable at checkout.
          </p>
          <span className="inline-block text-[10px] font-bold text-amber-200 underline pt-1">
            {activeWalletFilter === 'MG_COIN' ? '✓ Showing MG Coin Ledger' : 'Click to view MG Coin history →'}
          </span>
        </div>

        {/* WALLET 3: WITHDRAWAL CASH */}
        <div
          onClick={() => setActiveWalletFilter('WITHDRAWAL_CASH')}
          className={`cursor-pointer transition-all p-6 rounded-3xl shadow-lg border space-y-3 ${
            activeWalletFilter === 'WITHDRAWAL_CASH'
              ? 'bg-gradient-to-br from-darkbrown-900 to-black text-white ring-4 ring-emerald-400 scale-[1.02]'
              : 'bg-gradient-to-br from-darkbrown-800 to-darkbrown-900 text-white border-darkbrown-600/30 hover:scale-[1.01]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-cream-300 uppercase tracking-wider">
              Withdrawal Cash
            </span>
            <span className="p-2 rounded-xl bg-white/10 text-white">
              <CreditCard className="w-5 h-5 text-emerald-400" />
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-white flex items-baseline justify-between">
            <span>₹{(wallet?.withdrawalCashBalance || 0).toLocaleString()}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowWithdrawModal(true);
              }}
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex items-center gap-1 transition-all"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Withdraw ₹</span>
            </button>
          </div>
          <p className="text-[11px] text-cream-200">
            Referral commissions & approved incentives. Min withdrawal: ₹500.
          </p>
          <span className="inline-block text-[10px] font-bold text-emerald-300 underline pt-1">
            {activeWalletFilter === 'WITHDRAWAL_CASH' ? '✓ Showing Withdrawal Cash Ledger' : 'Click to view Withdrawal Cash history →'}
          </span>
        </div>
      </div>

      {/* TOTAL INCOME DISPLAY SUMMARY (DISPLAY-ONLY AGGREGATION, SEPARATE ELIGIBILITY) */}
      {(() => {
        const refIncome = incomeSummary?.referralIncome ?? (wallet?.withdrawalCashBalance || 0);
        const lvlIncome = incomeSummary?.levelIncentiveIncome ?? 0;
        const totalIncomeDisplay = incomeSummary?.totalIncomeDisplay ?? (refIncome + lvlIncome);
        const isReferralEligible = refIncome >= 500;

        return (
          <div className="bg-white rounded-3xl border border-cream-200 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-darkbrown-900">
                  Total Income Overview &amp; Withdrawal Eligibility
                </h3>
                <p className="text-[11px] text-gray-500">
                  Combined display of Level Incentive and Referral Income. Each wallet follows its own independent ledger and withdrawal rules.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full text-[10px] font-black bg-cream-100 text-darkbrown-900 border border-cream-300 self-start sm:self-auto">
                Display Total Only • Ledgers Kept Separate
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-emerald-100/60 border border-emerald-200">
                <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                  Total Income Display
                </span>
                <span className="text-2xl font-black text-emerald-950 mt-1 block">
                  ₹{totalIncomeDisplay.toLocaleString()}
                </span>
                <span className="text-[10px] text-emerald-700 font-bold block mt-1">
                  Level Incentive + Referral Income
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200">
                <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider block">
                  Level Incentive
                </span>
                <span className="text-xl font-black text-amber-900 mt-1 block">
                  ₹{lvlIncome.toLocaleString()}
                </span>
                <span className="text-[10px] text-amber-800 block mt-1">
                  Withdraw in Level Tracking (Slot Completion + 3 Referrals • Option A / B)
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-cream-50 border border-cream-200">
                <span className="text-[10px] font-bold text-gray-600 uppercase tracking-wider block">
                  Referral Income
                </span>
                <span className="text-xl font-black text-darkbrown-900 mt-1 block">
                  ₹{refIncome.toLocaleString()}
                </span>
                <span className={`text-[10px] font-bold block mt-1 ${isReferralEligible ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {isReferralEligible
                    ? '✓ Eligible for Referral Withdrawal (Min ₹500 met)'
                    : `Minimum ₹500 required (Need ₹${(500 - refIncome).toLocaleString()} more)`}
                </span>
              </div>
            </div>

            {/* WITHDRAWAL CASH ACTION BANNER */}
            {isReferralEligible ? (
              <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-emerald-900 font-bold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>
                    You have <strong>₹{refIncome.toLocaleString()}</strong> available in Referral Income. Eligible for direct bank withdrawal (Min ₹500).
                  </span>
                </div>
                <button
                  onClick={() => setShowWithdrawModal(true)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-xs shrink-0"
                >
                  Request Bank Withdrawal
                </button>
              </div>
            ) : (
              <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Referral Income Withdrawal is <strong>disabled</strong> below ₹500 (Current Referral Income: <strong>₹{refIncome.toLocaleString()}</strong>). Level Incentive (<strong>₹{lvlIncome.toLocaleString()}</strong>) follows separate Level Tracking eligibility rules.
                  </span>
                </div>
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 bg-gray-200 text-gray-500 font-black rounded-xl cursor-not-allowed shrink-0"
                >
                  Referral Withdrawal Disabled
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* PLAN-WISE INCOME & SOURCE PLAN FILTER (PRESERVES SINGLE AUTHORITATIVE 3-WALLET LEDGER) */}
      {availablePlans.length > 0 && (
        <div className="bg-white rounded-3xl border border-cream-200 shadow-2xs p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-darkbrown-900">Plan-Wise Income &amp; Source Plan Filter</h3>
              <p className="text-[11px] text-gray-500">
                Single authoritative 3-wallet balance with clear source-plan attribution per transaction.
              </p>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedPlanFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap border ${
                  selectedPlanFilter === 'ALL'
                    ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                    : 'bg-cream-50 text-darkbrown-800 border-cream-200'
                }`}
              >
                All Plans
              </button>
              {availablePlans.map((p: any) => (
                <button
                  key={p.plan_id}
                  type="button"
                  onClick={() => setSelectedPlanFilter(p.plan_id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap border ${
                    selectedPlanFilter === p.plan_id
                      ? 'bg-amber-600 text-white border-amber-700'
                      : 'bg-cream-50 text-darkbrown-800 border-cream-200'
                  }`}
                >
                  {p.plan_name}
                </button>
              ))}
            </div>
          </div>

          {planWiseIncome.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              {planWiseIncome
                .filter((row: any) => selectedPlanFilter === 'ALL' || row.planId === selectedPlanFilter)
                .map((row: any) => (
                  <div key={row.planId} className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
                    <span className="font-black text-darkbrown-900 block truncate">{row.planName}</span>
                    <span className="text-[10px] text-gray-500 block">Ref: ₹{Number(row.referralIncome || 0).toLocaleString('en-IN')} • Lvl: ₹{Number(row.levelIncentiveApproved || 0).toLocaleString('en-IN')}</span>
                    <span className="font-mono font-black text-emerald-700 block mt-0.5">
                      Total: ₹{Number(row.totalPlanIncome || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
            </div>
          )}

          {withdrawalHistory.length > 0 && (
            <div className="pt-2 border-t border-cream-200 space-y-1.5 text-xs">
              <span className="text-[11px] font-black text-darkbrown-800 block">
                Withdrawal Requests ({selectedPlanFilter === 'ALL' ? 'All Plans' : 'Selected Plan'}: {withdrawalHistory.length})
              </span>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {withdrawalHistory.slice(0, 8).map((w: any) => (
                  <div key={w.request_code} className="p-2 rounded-xl bg-cream-50 border border-cream-200 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-darkbrown-900">{w.request_code}</span>
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                        {w.plan_name || 'Starter'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-black text-emerald-800 mr-2">₹{Number(w.requested_cash_withdrawal || 0).toLocaleString('en-IN')}</span>
                      <span className="text-[10px] font-black text-gray-600">{w.cash_paid_status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TRANSACTION HISTORY TABLE */}
      <div className="bg-white rounded-3xl border border-cream-200 shadow-sm overflow-hidden p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
          <div>
            <h3 className="text-base font-black text-darkbrown-900">
              {activeWalletFilter === 'ALL'
                ? 'All Wallets Transaction History'
                : activeWalletFilter === 'SHOPPING_CASH'
                ? 'Shopping Cash Transaction History'
                : activeWalletFilter === 'MG_COIN'
                ? 'MG Coin Rewards & Redemption History'
                : 'Withdrawal Cash & Payout History'}
            </h3>
            <p className="text-xs text-gray-500">
              Full audit trail with credits, debits, transaction references and running balances.
            </p>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1 bg-cream-100 p-1 rounded-2xl self-start">
            <button
              onClick={() => setActiveWalletFilter('ALL')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                activeWalletFilter === 'ALL' ? 'bg-white text-darkbrown-900 shadow-2xs' : 'text-gray-500'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setActiveWalletFilter('SHOPPING_CASH')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                activeWalletFilter === 'SHOPPING_CASH' ? 'bg-white text-darkbrown-900 shadow-2xs' : 'text-gray-500'
              }`}
            >
              Shopping
            </button>
            <button
              onClick={() => setActiveWalletFilter('MG_COIN')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                activeWalletFilter === 'MG_COIN' ? 'bg-white text-darkbrown-900 shadow-2xs' : 'text-gray-500'
              }`}
            >
              MG Coin
            </button>
            <button
              onClick={() => setActiveWalletFilter('WITHDRAWAL_CASH')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                activeWalletFilter === 'WITHDRAWAL_CASH' ? 'bg-white text-darkbrown-900 shadow-2xs' : 'text-gray-500'
              }`}
            >
              Withdrawal Cash
            </button>
          </div>
        </div>

        {filteredTx.length === 0 ? (
          <div className="p-8 text-center text-gray-400">
            <Clock className="w-8 h-8 mx-auto mb-2 text-gray-300" />
            <p className="text-xs font-bold">No transactions found for this wallet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-100 font-bold border-b border-cream-200">
                <tr>
                  <th className="p-3">Tx ID</th>
                  <th className="p-3">Wallet</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Reason / Description</th>
                  <th className="p-3 text-right">Amount</th>
                  <th className="p-3 text-right">Balance After</th>
                  <th className="p-3 text-right">Date & Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {filteredTx.map((tx) => (
                  <tr key={tx.tx_id} className="hover:bg-cream-50/50">
                    <td className="p-3 font-mono font-bold text-gray-500">#TX-{tx.tx_id}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        tx.wallet_type === 'SHOPPING_CASH'
                          ? 'bg-magizh-100 text-magizh-900'
                          : tx.wallet_type === 'MG_COIN'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}>
                        {tx.wallet_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="p-3 font-bold text-darkbrown-900">{tx.category}</td>
                    <td className="p-3 text-gray-700">{tx.description}</td>
                    <td className={`p-3 font-mono font-black text-right ${
                      tx.type === 'CREDIT' ? 'text-emerald-700' : 'text-red-700'
                    }`}>
                      {tx.type === 'CREDIT' ? '+' : '-'}
                      {tx.wallet_type === 'MG_COIN' ? `${tx.amount} Coins` : `₹${tx.amount.toLocaleString()}`}
                    </td>
                    <td className="p-3 font-mono text-gray-600 text-right">
                      {tx.wallet_type === 'MG_COIN' ? `${tx.balance_after} Coins` : `₹${tx.balance_after.toLocaleString()}`}
                    </td>
                    <td className="p-3 text-gray-400 text-[11px] text-right whitespace-nowrap">
                      {new Date(tx.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* WITHDRAWAL REQUEST MODAL */}
      {showWithdrawModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-cream-300 p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                <span>Referral Income Bank Withdrawal Request</span>
              </h3>
              <button onClick={() => setShowWithdrawModal(false)}>
                <X className="w-5 h-5 text-gray-400 hover:text-gray-600" />
              </button>
            </div>

            {wdStatus && (
              <div
                className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                  wdStatus.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-800 border border-red-200'
                }`}
              >
                {wdStatus.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-red-600" />}
                <span>{wdStatus.text}</span>
              </div>
            )}

            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs space-y-2">
              <div className="grid grid-cols-3 gap-2 pb-2 border-b border-emerald-200/70">
                <div>
                  <span className="text-[10px] text-gray-500 font-bold block uppercase">Total Income</span>
                  <span className="text-sm font-black text-emerald-950">
                    ₹{(incomeSummary?.totalIncomeDisplay ?? (wallet?.withdrawalCashBalance || 0)).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-amber-800 font-bold block uppercase">Level Incentive</span>
                  <span className="text-sm font-black text-amber-900">
                    ₹{(incomeSummary?.levelIncentiveIncome ?? 0).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-emerald-800 font-bold block uppercase">Referral Income</span>
                  <span className="text-sm font-black text-emerald-800">
                    ₹{(wallet?.withdrawalCashBalance || 0).toLocaleString()}
                  </span>
                </div>
              </div>
              <span className="text-[10px] text-gray-600 block leading-relaxed">
                <strong>Referral Withdrawal Minimum: ₹500.</strong> Only Referral Income (₹{(wallet?.withdrawalCashBalance || 0).toLocaleString()}) can be withdrawn here. Level Incentive (₹{(incomeSummary?.levelIncentiveIncome ?? 0).toLocaleString()}) requires separate Level Slot &amp; 3-Referral eligibility under Level Tracking.
              </span>
            </div>

            <form onSubmit={handleWithdrawalSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-darkbrown-900 mb-1">
                  Withdrawal Amount (Min ₹500) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min="500"
                  max={wallet?.withdrawalCashBalance || 0}
                  placeholder="e.g. 500"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 font-mono font-bold text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-darkbrown-900 mb-1">Account Holder</label>
                  <input
                    type="text"
                    required
                    value={accountHolder}
                    onChange={(e) => setAccountHolder(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-darkbrown-900 mb-1">Bank Name</label>
                  <input
                    type="text"
                    required
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-darkbrown-900 mb-1">Account Number</label>
                  <input
                    type="text"
                    required
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-darkbrown-900 mb-1">IFSC Code</label>
                  <input
                    type="text"
                    required
                    value={ifsc}
                    onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-darkbrown-900 mb-1">UPI ID (Optional)</label>
                <input
                  type="text"
                  placeholder="name@upi"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingWd || (wallet?.withdrawalCashBalance || 0) < 500}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-md transition-all disabled:opacity-50"
              >
                {isSubmittingWd ? 'Submitting Request...' : 'Submit Referral Income Withdrawal Request'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
