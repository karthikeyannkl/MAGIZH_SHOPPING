import React, { useState, useEffect } from 'react';
import {
  Coins,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
  Clock,
  ShieldCheck,
  Calendar,
} from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import { MgCoinAccount, MgCoinTransaction, CoinRuleConfig, User } from '../../types';

interface MgCoinWalletPageProps {
  onStartShopping: () => void;
  onNavigateReferral: () => void;
}

export const MgCoinWalletPage: React.FC<MgCoinWalletPageProps> = ({
  onStartShopping,
  onNavigateReferral,
}) => {
  const currentUser: User = StorageService.getCurrentUser();
  const [coinAccount, setCoinAccount] = useState<MgCoinAccount>(
    StorageService.getCoinAccount(currentUser.id)
  );
  const [transactions, setTransactions] = useState<MgCoinTransaction[]>(
    StorageService.getCoinTransactions(currentUser.id)
  );
  const [rules, setRules] = useState<CoinRuleConfig>(StorageService.getCoinRules());
  const [mgStatus, setMgStatus] = useState<any | null>(() => StorageService.getCachedMgStatus());

  const canonicalMemberId =
    mgStatus?.isMgMember && mgStatus?.memberId
      ? mgStatus.memberId
      : /^MG\d{5}$/i.test((currentUser as any)?.memberId || '')
        ? (currentUser as any).memberId
        : /^MG\d{5}$/i.test(currentUser?.customerCode || '')
          ? currentUser.customerCode
          : null;

  const authoritativeBalance =
    mgStatus?.isMgMember && mgStatus?.wallets
      ? Number(mgStatus.wallets.mgCoinBalance ?? coinAccount.availableBalance ?? 0)
      : Number(coinAccount?.availableBalance ?? 0);

  const loadProfileAndLedger = () => {
    if (currentUser.id && !currentUser.isGuest) {
      StorageService.syncUnifiedMemberProfile(currentUser.id).then((st) => {
        if (st) setMgStatus(st);
      });
      fetch(`/api/customer/profile/${encodeURIComponent(currentUser.id)}?_t=${Date.now()}`, { cache: 'no-store' })
        .then((r) => r.json())
        .then((data) => {
          if (data.success && data.profile) {
            if (data.profile.coinAccount) {
              setCoinAccount(data.profile.coinAccount);
              StorageService.saveCoinAccount(data.profile.coinAccount);
            }
            if (Array.isArray(data.profile.recentTransactions)) {
              setTransactions(data.profile.recentTransactions);
              StorageService.setCoinTransactions(data.profile.recentTransactions);
            }
          }
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadProfileAndLedger();

    const unsubCoin = subscribe('coinAccountChanged', (acc: any) => {
      if (acc && acc.customerId === currentUser.id) {
        setCoinAccount(acc);
      } else {
        setCoinAccount(StorageService.getCoinAccount(currentUser.id));
      }
    });
    const unsubTx = subscribe('coinTransactionsChanged', () => {
      setTransactions(StorageService.getCoinTransactions(currentUser.id));
    });
    const unsubRules = subscribe('coinRulesChanged', (newRules: CoinRuleConfig) => {
      setRules(newRules);
    });
    const unsubMg = subscribe('mgUnifiedStatusChanged', (st: any) => {
      setMgStatus(st);
    });

    return () => {
      unsubCoin();
      unsubTx();
      unsubRules();
      unsubMg();
    };
  }, [currentUser.id]);

  const getTxTypeInfo = (type: any) => {
    const t = String(type || '').toLowerCase();
    if (t.includes('credit') || t.includes('reward') || t.includes('bonus')) {
      return { label: 'Credit', icon: ArrowDownLeft, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    }
    if (t.includes('debit') || t.includes('redemption') || t.includes('redeem') || t.includes('deduct') || t.includes('spent') || t.includes('discount')) {
      return { label: 'Redeemed', icon: ArrowUpRight, color: 'text-rose-700 bg-rose-50 border-rose-200' };
    }
    if (t.includes('reversal')) {
      return { label: 'Reversal', icon: RotateCcw, color: 'text-purple-700 bg-purple-50 border-purple-200' };
    }
    if (t.includes('pending')) {
      return { label: 'Pending', icon: Clock, color: 'text-amber-700 bg-amber-50 border-amber-200' };
    }
    return { label: 'Debit', icon: ArrowUpRight, color: 'text-rose-700 bg-rose-50 border-rose-200' };
  };

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 pb-28 space-y-6">
      {/* Wallet Header (Admin-authorized credits & Plan credits apply automatically) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-300 pb-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-2xl font-black text-darkbrown-900">
              MG Coin Rewards Wallet
            </h1>
            <span className="text-xs bg-mgcoin-600 text-white font-black px-2 py-0.5 rounded-full uppercase">
              1 Coin = ₹1
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            {canonicalMemberId ? (
              <>Member ID: <span className="font-mono font-bold text-darkbrown-900">{canonicalMemberId}</span></>
            ) : (
              <span>Magizh Shopping Rewards Wallet</span>
            )}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={onStartShopping}
            className="px-4 py-2 bg-magizh-800 hover:bg-magizh-900 text-white rounded-xl text-xs font-bold shadow-sm transition-all"
          >
            Shop &amp; Redeem
          </button>
        </div>
      </div>

      {/* Main Balance Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-mgcoin-700 via-mgcoin-600 to-amber-700 text-white p-6 sm:p-8 shadow-card border border-mgcoin-400">
        <div className="absolute top-0 right-0 -mr-10 -mt-10 w-44 h-44 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-cream-200 uppercase tracking-widest">
              <Coins className="w-4 h-4 text-amber-200" />
              <span>Available Spendable Balance</span>
            </div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-4xl sm:text-5xl font-black tracking-tight text-white">
                {authoritativeBalance.toLocaleString('en-IN')}
              </span>
              <span className="text-base sm:text-lg font-bold text-cream-200">
                MG Coins (= ₹{authoritativeBalance.toLocaleString('en-IN')})
              </span>
            </div>
            <p className="text-xs text-cream-200/90 max-w-md pt-1">
              Redeem up to {rules.maxRedemptionCapPercentage}% of eligible merchandise order value directly at checkout. Coins are credited automatically on approved plans, qualifying purchases, and Admin-authorized rewards.
            </p>
          </div>

          <div className="bg-black/25 backdrop-blur-md p-3.5 rounded-2xl border border-white/15 text-xs space-y-2 shrink-0">
            <div className="flex justify-between gap-6 text-cream-200">
              <span>Total Earned:</span>
              <span className="font-bold text-white font-mono">+{coinAccount.totalEarned}</span>
            </div>
            <div className="flex justify-between gap-6 text-cream-200">
              <span>Total Redeemed:</span>
              <span className="font-bold text-white font-mono">-{coinAccount.totalRedeemed}</span>
            </div>
            <div className="flex justify-between gap-6 text-cream-200">
              <span>Pending Credits:</span>
              <span className="font-bold text-amber-300 font-mono">+{coinAccount.pendingBalance}</span>
            </div>
            {coinAccount.reversedBalance > 0 && (
              <div className="flex justify-between gap-6 text-cream-200">
                <span>Reversed:</span>
                <span className="font-bold text-red-300 font-mono">-{coinAccount.reversedBalance}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Configured MG Coin Usage & Earning Rules Box */}
      <div className="bg-white rounded-2xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-magizh-700" />
          <h2 className="text-xs sm:text-sm font-extrabold text-darkbrown-900 uppercase tracking-tight">
            Configured MG Coin Usage &amp; Reward Rules
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-cream-50 rounded-xl border border-cream-200 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 block">
              1. Redemption Cap Rule
            </span>
            <p className="text-darkbrown-900 font-bold">
              Pay max {rules.maxRedemptionCapPercentage}% of eligible order
            </p>
            <p className="text-[11px] text-gray-600">
              Coins apply automatically per product redemption cap directly at checkout.
            </p>
          </div>

          <div className="p-3 bg-cream-50 rounded-xl border border-cream-200 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 block">
              2. Plan &amp; Purchase Credits
            </span>
            <p className="text-darkbrown-900 font-bold">
              {rules.earningPercentage}% Coins on orders &ge; ₹{rules.minQualifyingOrderAmount}
            </p>
            <p className="text-[11px] text-gray-600">
              Credited automatically upon approved membership plans and verified completed orders.
            </p>
          </div>

          <div className="p-3 bg-cream-50 rounded-xl border border-cream-200 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500 block">
              3. 5-Level Referral Rewards
            </span>
            <p className="text-darkbrown-900 font-bold">
              Earn MG Coins across your referral network
            </p>
            <button
              onClick={onNavigateReferral}
              className="text-[11px] text-mgcoin-700 font-bold hover:underline"
            >
              View Referral Dashboard &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* Transaction History Ledger */}
      <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between border-b border-cream-200 pb-3">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-darkbrown-900">
              Coin Ledger &amp; Transaction History
            </h2>
            <p className="text-xs text-gray-500">Every MG Coin movement is audited and recorded</p>
          </div>
          <span className="text-xs font-mono font-bold text-gray-500">
            {transactions.length} records
          </span>
        </div>

        {(() => {
          const uniqueTransactions = Array.from(
            new Map(transactions.map((t) => [t.id || `${t.timestamp}-${t.amount}`, t])).values()
          ).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

          if (uniqueTransactions.length === 0) {
            return <p className="text-xs text-gray-400 text-center py-6">No coin transactions yet</p>;
          }

          return (
            <div className="space-y-2.5">
              {uniqueTransactions.map((tx) => {
                const info = getTxTypeInfo(tx.type);
                const Icon = info.icon;
                const typeStr = String(tx.type || '').toLowerCase();
                const isDebit =
                  typeStr.includes('debit') ||
                  typeStr.includes('redemption') ||
                  typeStr.includes('redeem') ||
                  typeStr.includes('deduct') ||
                  typeStr.includes('spent') ||
                  typeStr.includes('discount');
                const isPositive =
                  !isDebit &&
                  (typeStr.includes('credit') ||
                    typeStr.includes('reward') ||
                    typeStr.includes('bonus') ||
                    typeStr === 'reversal');

                return (
                  <div
                    key={tx.id}
                    className="p-3 rounded-2xl border border-cream-200 hover:border-cream-300 bg-cream-50/40 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${info.color}`}>
                        <Icon className="w-4 h-4" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-darkbrown-900 break-words">{tx.reason}</span>
                          {tx.orderNumber && (
                            <span className="font-mono text-[10px] bg-white border border-cream-300 px-1.5 py-0.5 rounded text-gray-600">
                              {tx.orderNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5">
                          <Calendar className="w-3 h-3 shrink-0" />
                          {new Date(tx.timestamp).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`font-black font-mono text-sm sm:text-base block ${
                          isPositive ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {isPositive ? '+' : '-'}{Math.abs(Number(tx.amount) || 0)} MG
                      </span>
                      <span className="text-[10px] text-gray-500 font-mono">
                        Bal: {tx.balanceAfter}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
