import React, { useState, useEffect, useMemo } from 'react';
import {
  ShoppingBag,
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Clock,
  Filter,
  Sparkles,
} from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import { User } from '../../types';
import { FintechCountUp, RevealSection, StaggerItem, m, smoothEase } from '../ui/MotionPrimitives';

interface ShoppingCashWalletPageProps {
  onBack: () => void;
  onStartShopping: () => void;
}

interface ShoppingCashTx {
  id: string;
  date: string;
  type: 'CREDIT' | 'DEBIT';
  category: string;
  description: string;
  creditAmount: number;
  debitAmount: number;
  balanceAfter: number;
  referenceId: string;
}

export const ShoppingCashWalletPage: React.FC<ShoppingCashWalletPageProps> = ({
  onBack,
  onStartShopping,
}) => {
  const [currentUser, setCurrentUser] = useState<User>(() => StorageService.getCurrentUser());
  const [mgStatus, setMgStatus] = useState<any | null>(() => StorageService.getCachedMgStatus());
  const [balance, setBalance] = useState<number>(() =>
    Number(StorageService.getCachedMgStatus()?.wallets?.shoppingCashBalance || 0)
  );
  const [transactions, setTransactions] = useState<ShoppingCashTx[]>([]);
  const [filterType, setFilterType] = useState<'ALL' | 'CREDIT' | 'DEBIT'>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    setErrorMsg(null);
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
          setBalance(Number(data.wallets?.shoppingCashBalance || 0));
          const rawTx = Array.isArray(data.transactions) ? data.transactions : [];
          const scTx: ShoppingCashTx[] = rawTx
            .filter((t: any) => String(t.wallet_type || '').toUpperCase() === 'SHOPPING_CASH')
            .map((t: any) => {
              const isCredit = String(t.type || '').toUpperCase() === 'CREDIT';
              const amt = Number(t.amount || 0);
              return {
                id: `SC-${t.tx_id}`,
                date: t.created_at || '',
                type: isCredit ? 'CREDIT' : 'DEBIT',
                category: String(t.category || (isCredit ? 'CREDIT' : 'DEBIT')).replace(/_/g, ' '),
                description: t.description || (isCredit ? 'Shopping Cash Credited' : 'Shopping Cash Used'),
                creditAmount: isCredit ? amt : 0,
                debitAmount: isCredit ? 0 : amt,
                balanceAfter: Number(t.balance_after || 0),
                referenceId: t.reference_id || `TX-${t.tx_id}`,
              };
            });
          setTransactions(scTx);
        }
      } else {
        setBalance(0);
        setTransactions([]);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load Shopping Cash ledger.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    loadLedger();
    const unsubUser = subscribe('currentUserChanged', (u: User) => setCurrentUser(u));
    const unsubMg = subscribe('mgUnifiedStatusChanged', (st: any) => setMgStatus(st));
    return () => {
      unsubUser();
      unsubMg();
    };
  }, [currentUser?.id]);

  const { totalCredits, totalDebits } = useMemo(() => {
    return transactions.reduce(
      (acc, t) => ({
        totalCredits: Math.round((acc.totalCredits + t.creditAmount) * 100) / 100,
        totalDebits: Math.round((acc.totalDebits + t.debitAmount) * 100) / 100,
      }),
      { totalCredits: 0, totalDebits: 0 }
    );
  }, [transactions]);

  const filteredTx = useMemo(() => {
    if (filterType === 'ALL') return transactions;
    return transactions.filter((t) => t.type === filterType);
  }, [transactions, filterType]);

  return (
    <div
      data-testid="dedicated-shopping-cash-page"
      className="max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-28 space-y-5 w-full overflow-x-hidden"
    >
      {/* Top Navigation Header with Clear Back Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-300 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="shopping-cash-back-btn"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-cream-100 border border-cream-300 text-darkbrown-900 text-xs font-black shadow-2xs shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-2xl font-black text-darkbrown-900 truncate">
              Shopping Cash Wallet
            </h1>
            <p className="text-[11px] text-gray-500 truncate">
              {canonicalMemberId ? (
                <>
                  Member ID: <span className="font-mono font-bold text-magizh-900">{canonicalMemberId}</span>
                </>
              ) : (
                'Retail Store Shopping Balance'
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
            title="Refresh Ledger"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onStartShopping}
            className="px-3.5 py-2 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white text-xs font-black shadow-sm"
          >
            Shop Now
          </button>
        </div>
      </div>

      {/* Hero Balance + Total Credits / Total Debits Summary */}
      <RevealSection>
      <div className="relative overflow-hidden rounded-3xl fintech-mesh-emerald text-white p-5 sm:p-7 shadow-fintech border border-emerald-400/30 space-y-5">
        <div aria-hidden="true" className="pointer-events-none absolute -top-12 -right-12 w-48 h-48 rounded-full bg-emerald-300/15 blur-3xl" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-emerald-200">
              <ShoppingBag className="w-4 h-4" />
              <span>Current Shopping Cash Balance</span>
            </div>
            <div
              data-testid="shopping-cash-balance-value"
              className="text-3xl sm:text-5xl tabular-nums font-black tracking-tight text-white"
            >
              <FintechCountUp value={balance} prefix="₹" />
            </div>
            <p className="text-xs text-emerald-100/90 max-w-md">
              Use up to 100% of eligible product value directly at checkout on Magizh Shopping.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:min-w-[260px]">
            <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200 block">Total Credits</span>
              <span
                data-testid="shopping-cash-total-credits"
                className="text-lg sm:text-xl tabular-nums font-black text-emerald-300 block mt-0.5"
              >
                <FintechCountUp value={totalCredits} prefix="+₹" />
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-200 block">Total Debits</span>
              <span
                data-testid="shopping-cash-total-debits"
                className="text-lg sm:text-xl tabular-nums font-black text-rose-300 block mt-0.5"
              >
                <FintechCountUp value={totalDebits} prefix="-₹" />
              </span>
            </div>
          </div>
        </div>
      </div>
      </RevealSection>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs font-bold">
          {errorMsg}
        </div>
      )}

      {/* Filter Bar & Full Transaction History */}
      <div className="bg-white rounded-3xl border border-cream-200 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-magizh-700" />
            <h2 className="text-sm sm:text-base font-black text-darkbrown-900">
              Shopping Cash Transaction History ({filteredTx.length})
            </h2>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <Filter className="w-3.5 h-3.5 text-gray-400 mr-0.5 hidden sm:inline" />
            {[
              { id: 'ALL', label: `All (${transactions.length})` },
              { id: 'CREDIT', label: `Credits (${transactions.filter((t) => t.type === 'CREDIT').length})` },
              { id: 'DEBIT', label: `Debits (${transactions.filter((t) => t.type === 'DEBIT').length})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                data-testid={`sc-filter-${f.id.toLowerCase()}`}
                onClick={() => setFilterType(f.id as any)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-black border transition-all ${
                  filterType === f.id
                    ? 'bg-magizh-800 text-white border-magizh-900'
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
            Loading Shopping Cash transactions...
          </div>
        ) : filteredTx.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <ShoppingBag className="w-10 h-10 text-gray-300 mx-auto" />
            <p className="text-xs font-bold text-gray-500">
              No Shopping Cash transactions found for this filter.
            </p>
          </div>
        ) : (
          <m.div
            key={filterType}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: smoothEase }}
            className="space-y-2.5"
            data-testid="shopping-cash-tx-list"
          >
            {filteredTx.map((tx, txIdx) => {
              const isCredit = tx.type === 'CREDIT';
              return (
                <StaggerItem
                  key={tx.id}
                  index={txIdx}
                  className={`p-3.5 sm:p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-shadow hover:shadow-soft ${
                    isCredit ? 'bg-emerald-50/50 border-emerald-200' : 'bg-rose-50/40 border-rose-200'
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
                            isCredit
                              ? 'bg-emerald-700 text-white'
                              : 'bg-rose-700 text-white'
                          }`}
                        >
                          {isCredit ? 'Credit' : 'Debit'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-cream-300 text-darkbrown-800">
                          {tx.category}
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
                      {isCredit ? (
                        <span className="font-mono font-black text-base text-emerald-700 block">
                          +₹{tx.creditAmount.toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="font-mono font-black text-base text-rose-700 block">
                          -₹{tx.debitAmount.toLocaleString('en-IN')}
                        </span>
                      )}
                      <span className="text-[10px] text-gray-500 font-bold uppercase">
                        {isCredit ? 'Credit Amt' : 'Debit Amt'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] font-mono font-bold text-darkbrown-900 bg-white px-2.5 py-1 rounded-lg border border-cream-200">
                        Bal: ₹{tx.balanceAfter.toLocaleString('en-IN')}
                      </span>
                    </div>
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
