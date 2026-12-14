import React, { useState, useEffect, useMemo } from 'react';
import {
  Coins,
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
  Clock,
  RefreshCw,
  Filter,
  ShoppingBag,
  Users,
  Crown,
} from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import { CoinRuleConfig, User } from '../../types';
import { FintechCountUp, RevealSection, StaggerItem, m, smoothEase } from '../ui/MotionPrimitives';

interface MgCoinWalletPageProps {
  onBack?: () => void;
  onStartShopping: () => void;
  onNavigateReferral: () => void;
}

interface UnifiedCoinTx {
  id: string;
  date: string;
  direction: 'CREDIT' | 'DEBIT';
  sourceBucket: 'PURCHASE' | 'REFERRAL' | 'MEMBERSHIP' | 'REDEMPTION' | 'OTHER';
  categoryLabel: string;
  description: string;
  amount: number;
  balanceAfter: number;
  referenceId: string;
}

function classifyCoinTx(rawCat: string, rawType: string, desc: string): {
  direction: 'CREDIT' | 'DEBIT';
  sourceBucket: 'PURCHASE' | 'REFERRAL' | 'MEMBERSHIP' | 'REDEMPTION' | 'OTHER';
  categoryLabel: string;
} {
  const cat = String(rawCat || '').toUpperCase();
  const type = String(rawType || '').toUpperCase();
  const d = String(desc || '').toLowerCase();
  const isDebit =
    type === 'DEBIT' ||
    type === 'REDEMPTION' ||
    type === 'REVERSAL' ||
    cat.includes('REDEEM') ||
    cat.includes('DEDUCT') ||
    cat.includes('CHECKOUT') ||
    cat.includes('ORDER_PURCHASE') ||
    d.includes('redeem') ||
    d.includes('spent');

  if (isDebit) {
    return {
      direction: 'DEBIT',
      sourceBucket: 'REDEMPTION',
      categoryLabel: cat.includes('REVERSAL') ? 'Reversal' : 'Redemption / Debit',
    };
  }
  if (cat.includes('REFERRAL') || d.includes('referral') || d.includes('upline')) {
    return { direction: 'CREDIT', sourceBucket: 'REFERRAL', categoryLabel: 'Referral Reward' };
  }
  if (
    cat.includes('MEMBERSHIP') ||
    cat.includes('ACTIVATION') ||
    cat.includes('PLAN') ||
    cat.includes('UPGRADE') ||
    d.includes('plan') ||
    d.includes('level') ||
    d.includes('membership')
  ) {
    return { direction: 'CREDIT', sourceBucket: 'MEMBERSHIP', categoryLabel: 'Membership Reward' };
  }
  if (cat.includes('PURCHASE') || cat.includes('ORDER') || d.includes('order') || d.includes('purchase')) {
    return { direction: 'CREDIT', sourceBucket: 'PURCHASE', categoryLabel: 'Purchase Reward' };
  }
  return { direction: 'CREDIT', sourceBucket: 'OTHER', categoryLabel: 'MG Coin Credit' };
}

export const MgCoinWalletPage: React.FC<MgCoinWalletPageProps> = ({
  onBack,
  onStartShopping,
  onNavigateReferral,
}) => {
  const [currentUser, setCurrentUser] = useState<User>(() => StorageService.getCurrentUser());
  const [rules, setRules] = useState<CoinRuleConfig>(() => StorageService.getCoinRules());
  const [mgStatus, setMgStatus] = useState<any | null>(() => StorageService.getCachedMgStatus());
  const [balance, setBalance] = useState<number>(() => {
    const cached = StorageService.getCachedMgStatus();
    if (cached?.isMgMember && cached?.wallets) return Number(cached.wallets.mgCoinBalance || 0);
    return Number(StorageService.getCoinAccount(StorageService.getCurrentUser().id).availableBalance || 0);
  });
  const [transactions, setTransactions] = useState<UnifiedCoinTx[]>([]);
  const [filterBucket, setFilterBucket] = useState<'ALL' | 'CREDIT' | 'DEBIT' | 'PURCHASE' | 'REFERRAL' | 'MEMBERSHIP'>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const canonicalMemberId =
    mgStatus?.isMgMember && mgStatus?.memberId
      ? String(mgStatus.memberId).toUpperCase()
      : /^MG\d{5}$/i.test((currentUser as any)?.memberId || '')
      ? String((currentUser as any).memberId).toUpperCase()
      : /^MG\d{5}$/i.test(currentUser?.customerCode || '')
      ? String(currentUser.customerCode).toUpperCase()
      : null;

  const loadLedger = async () => {
    if (!currentUser?.id || currentUser.isGuest) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const st = await StorageService.syncUnifiedMemberProfile(currentUser.id);
      if (st) setMgStatus(st);
      const resolvedMemberId =
        (st?.isMgMember && st?.memberId ? String(st.memberId).toUpperCase() : null) || canonicalMemberId;

      if (resolvedMemberId) {
        const res = await fetch(
          `/api/mg/wallets/${encodeURIComponent(resolvedMemberId)}?_t=${Date.now()}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (data.success) {
          setBalance(Number(data.wallets?.mgCoinBalance || 0));
          const rawTx = Array.isArray(data.transactions) ? data.transactions : [];
          const mapped: UnifiedCoinTx[] = rawTx
            .filter((t: any) => String(t.wallet_type || '').toUpperCase() === 'MG_COIN')
            .map((t: any) => {
              const cls = classifyCoinTx(t.category, t.type, t.description);
              return {
                id: `MGC-${t.tx_id}`,
                date: t.created_at || '',
                direction: cls.direction,
                sourceBucket: cls.sourceBucket,
                categoryLabel: cls.categoryLabel,
                description: t.description || cls.categoryLabel,
                amount: Number(t.amount || 0),
                balanceAfter: Number(t.balance_after || 0),
                referenceId: t.reference_id || `TX-${t.tx_id}`,
              };
            });
          setTransactions(mapped);
          return;
        }
      }

      // Fallback for non-MG customer profile
      const profRes = await fetch(
        `/api/customer/profile/${encodeURIComponent(currentUser.id)}?_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      const profData = await profRes.json();
      if (profData.success && profData.profile) {
        if (profData.profile.coinAccount) {
          setBalance(Number(profData.profile.coinAccount.availableBalance || 0));
          StorageService.saveCoinAccount(profData.profile.coinAccount);
        }
        const rawList = Array.isArray(profData.profile.recentTransactions) ? profData.profile.recentTransactions : [];
        const mapped: UnifiedCoinTx[] = rawList.map((t: any) => {
          const cls = classifyCoinTx(t.type, t.type, t.reason || '');
          return {
            id: String(t.id || Math.random()),
            date: t.timestamp || '',
            direction: cls.direction,
            sourceBucket: cls.sourceBucket,
            categoryLabel: cls.categoryLabel,
            description: t.reason || cls.categoryLabel,
            amount: Number(t.amount || 0),
            balanceAfter: Number(t.balanceAfter || 0),
            referenceId: t.orderNumber || t.orderId || t.id || '—',
          };
        });
        setTransactions(mapped);
      }
    } catch (_) {
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    loadLedger();
    const unsubUser = subscribe('currentUserChanged', (u: User) => setCurrentUser(u));
    const unsubRules = subscribe('coinRulesChanged', (newRules: CoinRuleConfig) => setRules(newRules));
    const unsubMg = subscribe('mgUnifiedStatusChanged', (st: any) => setMgStatus(st));
    return () => {
      unsubUser();
      unsubRules();
      unsubMg();
    };
  }, [currentUser?.id]);

  const totals = useMemo(() => {
    return transactions.reduce(
      (acc, tx) => {
        if (tx.direction === 'CREDIT') {
          acc.totalCredited += tx.amount;
          if (tx.sourceBucket === 'PURCHASE') acc.purchaseRewards += tx.amount;
          else if (tx.sourceBucket === 'REFERRAL') acc.referralRewards += tx.amount;
          else if (tx.sourceBucket === 'MEMBERSHIP') acc.membershipRewards += tx.amount;
        } else {
          acc.totalDebited += tx.amount;
        }
        return acc;
      },
      { totalCredited: 0, totalDebited: 0, purchaseRewards: 0, referralRewards: 0, membershipRewards: 0 }
    );
  }, [transactions]);

  const filteredTx = useMemo(() => {
    if (filterBucket === 'ALL') return transactions;
    if (filterBucket === 'CREDIT') return transactions.filter((t) => t.direction === 'CREDIT');
    if (filterBucket === 'DEBIT') return transactions.filter((t) => t.direction === 'DEBIT');
    return transactions.filter((t) => t.sourceBucket === filterBucket);
  }, [transactions, filterBucket]);

  return (
    <div
      data-testid="dedicated-mg-coin-page"
      className="max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-28 space-y-5 w-full overflow-x-hidden"
    >
      {/* Top Navigation Header with Clear Back Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-300 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack && (
            <button
              type="button"
              data-testid="mg-coin-back-btn"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-cream-100 border border-cream-300 text-darkbrown-900 text-xs font-black shadow-2xs shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-2xl font-black text-darkbrown-900 truncate">
                MG Coin Wallet
              </h1>
              <span className="text-[10px] bg-mgcoin-600 text-white font-black px-2 py-0.5 rounded-full uppercase">
                1 Coin = ₹1
              </span>
            </div>
            <p className="text-[11px] text-gray-500 truncate">
              {canonicalMemberId ? (
                <>
                  Member ID: <span className="font-mono font-bold text-amber-800">{canonicalMemberId}</span>
                </>
              ) : (
                'Magizh Shopping Rewards Wallet'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadLedger}
            disabled={isLoading}
            className="p-2 rounded-xl bg-cream-100 hover:bg-cream-200 border border-cream-300 text-darkbrown-800"
            title="Refresh Coin Ledger"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onStartShopping}
            className="px-3.5 py-2 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white text-xs font-black shadow-sm"
          >
            Shop &amp; Redeem
          </button>
        </div>
      </div>

      {/* Hero Balance + Total Credited / Debited */}
      <RevealSection>
      <div className="relative overflow-hidden rounded-3xl fintech-mesh-orange text-white p-5 sm:p-7 shadow-fintech-orange border border-amber-300/35 space-y-4">
        <div aria-hidden="true" className="pointer-events-none absolute -top-12 -right-12 w-48 h-48 rounded-full bg-amber-200/20 blur-3xl" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-100">
              <Coins className="w-4 h-4" />
              <span>Current MG Coin Balance</span>
            </div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span
                data-testid="mg-coin-balance-value"
                className="text-3xl sm:text-5xl tabular-nums font-black tracking-tight text-white"
              >
                <FintechCountUp value={balance} />
              </span>
              <span className="text-sm sm:text-base font-bold text-amber-100">
                MG Coins (= ₹{balance.toLocaleString('en-IN')})
              </span>
            </div>
            <p className="text-xs text-amber-50/90 max-w-md">
              Redeem up to {rules.maxRedemptionCapPercentage}% of eligible product value directly at checkout.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:min-w-[260px]">
            <div className="p-3.5 rounded-2xl bg-black/20 backdrop-blur-md border border-white/20">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200 block">Total Coins Credited</span>
              <span
                data-testid="mg-coin-total-credited"
                className="text-lg sm:text-xl tabular-nums font-black text-emerald-300 block mt-0.5"
              >
                <FintechCountUp value={totals.totalCredited} prefix="+" />
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-black/20 backdrop-blur-md border border-white/20">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-200 block">Total Coins Debited</span>
              <span
                data-testid="mg-coin-total-debited"
                className="text-lg sm:text-xl tabular-nums font-black text-rose-200 block mt-0.5"
              >
                <FintechCountUp value={totals.totalDebited} prefix="-" />
              </span>
            </div>
          </div>
        </div>
      </div>
      </RevealSection>

      {/* Category Breakdown Cards: Purchase / Referral / Membership / Redemptions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3.5 rounded-2xl bg-white border border-cream-200 shadow-2xs space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-magizh-800">
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Purchase Rewards</span>
          </div>
          <div className="text-lg font-mono font-black text-darkbrown-900">
            +{totals.purchaseRewards.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-cream-200 shadow-2xs space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-amber-800">
            <Users className="w-3.5 h-3.5" />
            <span>Referral Rewards</span>
          </div>
          <div className="text-lg font-mono font-black text-darkbrown-900">
            +{totals.referralRewards.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-cream-200 shadow-2xs space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-emerald-800">
            <Crown className="w-3.5 h-3.5" />
            <span>Membership Rewards</span>
          </div>
          <div className="text-lg font-mono font-black text-darkbrown-900">
            +{totals.membershipRewards.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-rose-200 shadow-2xs space-y-1">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-rose-700">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Redeemed / Debited</span>
          </div>
          <div className="text-lg font-mono font-black text-rose-800">
            -{totals.totalDebited.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Filter Bar & Complete Coin Transaction Ledger */}
      <div className="bg-white rounded-3xl border border-cream-200 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-3">
          <h2 className="text-sm sm:text-base font-black text-darkbrown-900 flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-600" />
            <span>MG Coin Transaction Ledger ({filteredTx.length})</span>
          </h2>
          <div className="flex items-center gap-1.5 flex-wrap">
            <Filter className="w-3.5 h-3.5 text-gray-400 mr-0.5 hidden sm:inline" />
            {[
              { id: 'ALL', label: 'All' },
              { id: 'CREDIT', label: 'Credits' },
              { id: 'DEBIT', label: 'Debits / Redeemed' },
              { id: 'MEMBERSHIP', label: 'Membership' },
              { id: 'REFERRAL', label: 'Referral' },
              { id: 'PURCHASE', label: 'Purchase' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                data-testid={`mc-filter-${f.id.toLowerCase()}`}
                onClick={() => setFilterBucket(f.id as any)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border transition-all ${
                  filterBucket === f.id
                    ? 'bg-amber-600 text-white border-amber-700'
                    : 'bg-cream-50 text-darkbrown-800 border-cream-200 hover:bg-cream-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-xs text-gray-500 font-bold">
            Loading MG Coin transactions...
          </div>
        ) : filteredTx.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Coins className="w-10 h-10 text-gray-300 mx-auto" />
            <p className="text-xs font-bold text-gray-500">
              No MG Coin transactions found for this filter.
            </p>
            <button
              type="button"
              onClick={onNavigateReferral}
              className="px-4 py-2 rounded-xl bg-amber-100 text-amber-900 font-black text-xs"
            >
              Explore MG Membership Rewards →
            </button>
          </div>
        ) : (
          <m.div
            key={filterBucket}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: smoothEase }}
            className="space-y-2.5"
            data-testid="mg-coin-tx-list"
          >
            {filteredTx.map((tx, txIdx) => {
              const isCredit = tx.direction === 'CREDIT';
              return (
                <StaggerItem
                  key={tx.id}
                  index={txIdx}
                  className={`p-3.5 sm:p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-shadow hover:shadow-soft ${
                    isCredit ? 'bg-emerald-50/45 border-emerald-200' : 'bg-rose-50/45 border-rose-200'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                        isCredit ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {isCredit ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            isCredit ? 'bg-emerald-700 text-white' : 'bg-rose-700 text-white'
                          }`}
                        >
                          {isCredit ? 'Credit' : 'Debit'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-cream-300 text-darkbrown-800">
                          {tx.categoryLabel}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-darkbrown-900 break-words">
                        {tx.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-gray-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {tx.date ? new Date(tx.date).toLocaleString('en-IN') : '—'}
                        </span>
                        <span className="font-mono break-all">Ref: {tx.referenceId}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-cream-200 shrink-0">
                    <div className="text-left sm:text-right">
                      <span
                        className={`font-mono font-black text-base block ${
                          isCredit ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {tx.amount.toLocaleString('en-IN')} MG
                      </span>
                      <span className="text-[10px] text-gray-500 font-bold uppercase">
                        {isCredit ? 'Coins Credited' : 'Coins Debited'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-darkbrown-900 bg-white px-2.5 py-1 rounded-lg border border-cream-200">
                      Bal: {tx.balanceAfter.toLocaleString('en-IN')} MG
                    </span>
                  </div>
                </StaggerItem>
              );
            })}
          </m.div>
        )}
      </div>
    </div>
  );
};
