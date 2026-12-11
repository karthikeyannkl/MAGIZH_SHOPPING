import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, X, Coins, ShoppingBag, Award, Info, Crown } from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import { User } from '../../types';

export interface LiveCreditEvent {
  eventKey: string;
  memberId: string;
  kind: 'CREDIT_CELEBRATION' | 'INFO_ALERT';
  walletType: string;
  walletLabel: string;
  direction: string;
  category: string;
  amount: number;
  amountLabel: string;
  title: string;
  description: string;
  referenceId: string;
  balanceAfter: number | null;
  createdAt: string;
}

const CONFETTI_PIECES = [
  { left: '8%', bg: '#10B981', delay: '0ms', dur: '1.3s' },
  { left: '18%', bg: '#F59E0B', delay: '120ms', dur: '1.5s' },
  { left: '30%', bg: '#EA580C', delay: '60ms', dur: '1.2s' },
  { left: '44%', bg: '#34D399', delay: '180ms', dur: '1.4s' },
  { left: '58%', bg: '#FBBF24', delay: '90ms', dur: '1.35s' },
  { left: '72%', bg: '#059669', delay: '150ms', dur: '1.45s' },
  { left: '84%', bg: '#FB923C', delay: '40ms', dur: '1.25s' },
  { left: '92%', bg: '#6EE7B7', delay: '200ms', dur: '1.5s' },
];

export const LiveCreditCelebration: React.FC<{ currentUser: User }> = ({ currentUser }) => {
  const [queue, setQueue] = useState<LiveCreditEvent[]>([]);
  const [activeEvent, setActiveEvent] = useState<LiveCreditEvent | null>(null);
  const [resolvedMemberId, setResolvedMemberId] = useState<string | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const isFetchingRef = useRef(false);

  const isAuthenticatedCustomer = Boolean(
    currentUser &&
      currentUser.id &&
      !currentUser.isGuest &&
      currentUser.id !== 'cust-guest' &&
      currentUser.role === 'customer'
  );

  // Resolve canonical Member ID strictly from authenticated user's MG status (NEVER mobile!)
  useEffect(() => {
    if (!isAuthenticatedCustomer) {
      setResolvedMemberId(null);
      setQueue([]);
      setActiveEvent(null);
      seenKeysRef.current = new Set();
      return;
    }

    const resolveFromCache = (st: any) => {
      const mid =
        (st?.isMgMember && st?.memberId ? String(st.memberId).toUpperCase() : null) ||
        (/^MG\d{5}$/i.test((currentUser as any)?.memberId || '')
          ? String((currentUser as any).memberId).toUpperCase()
          : /^MG\d{5}$/i.test(currentUser?.customerCode || '')
          ? String(currentUser.customerCode).toUpperCase()
          : null);
      setResolvedMemberId(mid);
    };

    resolveFromCache(StorageService.getCachedMgStatus());
    const unsub = subscribe('mgUnifiedStatusChanged', (st: any) => resolveFromCache(st));
    return () => unsub();
  }, [currentUser?.id, isAuthenticatedCustomer]);

  // Restore session-level deduplication cache for this Member ID
  useEffect(() => {
    seenKeysRef.current = new Set();
    setQueue([]);
    setActiveEvent(null);
    if (!resolvedMemberId) return;
    try {
      const raw = sessionStorage.getItem(`magizh_seen_credit_events_${resolvedMemberId}`);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          arr.forEach((k) => seenKeysRef.current.add(String(k)));
        }
      }
    } catch (_) {}
  }, [resolvedMemberId]);

  const persistSeen = (memberId: string, keys: string[]) => {
    if (!memberId || keys.length === 0) return;
    keys.forEach((k) => seenKeysRef.current.add(k));
    try {
      sessionStorage.setItem(
        `magizh_seen_credit_events_${memberId}`,
        JSON.stringify(Array.from(seenKeysRef.current).slice(-200))
      );
    } catch (_) {}
    fetch('/api/mg/notifications/mark-seen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        memberId,
        shoppingUserId: currentUser.id,
        eventKeys: keys,
      }),
    }).catch(() => {});
  };

  const pollEvents = async () => {
    if (!isAuthenticatedCustomer || !resolvedMemberId || isFetchingRef.current) return;
    isFetchingRef.current = true;
    try {
      const res = await fetch(
        `/api/mg/notifications/live-events/${encodeURIComponent(resolvedMemberId)}?shoppingUserId=${encodeURIComponent(
          currentUser.id
        )}&_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (!data.success || !Array.isArray(data.events) || data.events.length === 0) return;

      const freshEvents: LiveCreditEvent[] = data.events.filter(
        (ev: LiveCreditEvent) =>
          ev &&
          ev.eventKey &&
          String(ev.memberId || '').toUpperCase() === resolvedMemberId &&
          !seenKeysRef.current.has(ev.eventKey)
      );

      if (freshEvents.length > 0) {
        // Immediately mark seen on server & session so rapid refresh or second tab NEVER duplicates!
        persistSeen(
          resolvedMemberId,
          freshEvents.map((e) => e.eventKey)
        );
        setQueue((prev) => [...prev, ...freshEvents]);
        // Also refresh cached MG wallets so header & dashboard balances update live without refresh!
        StorageService.syncUnifiedMemberProfile(currentUser.id).catch(() => {});
      }
    } catch (_) {
    } finally {
      isFetchingRef.current = false;
    }
  };

  useEffect(() => {
    if (!isAuthenticatedCustomer || !resolvedMemberId) return;
    pollEvents();
    const timer = window.setInterval(pollEvents, 4000);
    const onRefresh = () => pollEvents();
    window.addEventListener('magizh:credit-refresh', onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('magizh:credit-refresh', onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
  }, [isAuthenticatedCustomer, resolvedMemberId]);

  // Dequeue one notification at a time
  useEffect(() => {
    if (!activeEvent && queue.length > 0) {
      setActiveEvent(queue[0]);
      setQueue((prev) => prev.slice(1));
    }
  }, [activeEvent, queue]);

  // Auto-advance after 8 seconds (dismissible anytime, never blocks interaction!)
  useEffect(() => {
    if (!activeEvent) return;
    const t = window.setTimeout(() => {
      setActiveEvent(null);
    }, 8000);
    return () => window.clearTimeout(t);
  }, [activeEvent?.eventKey]);

  if (!activeEvent) return null;

  const isCelebration = activeEvent.kind === 'CREDIT_CELEBRATION';
  const Icon =
    !isCelebration
      ? Info
      : activeEvent.walletType === 'MG_COIN'
      ? Coins
      : activeEvent.walletType === 'SHOPPING_CASH'
      ? ShoppingBag
      : activeEvent.walletType === 'LEVEL_UPGRADE'
      ? Crown
      : Award;

  return (
    <div
      data-testid="live-credit-celebration-popup"
      data-event-key={activeEvent.eventKey}
      data-event-kind={activeEvent.kind}
      className="fixed top-16 sm:top-20 right-3 left-3 sm:left-auto sm:right-5 z-[60] pointer-events-none flex justify-center sm:justify-end"
    >
      <style>{`
        @keyframes mgConfettiFall {
          0% { transform: translateY(-8px) rotate(0deg); opacity: 1; }
          100% { transform: translateY(88px) rotate(260deg); opacity: 0; }
        }
        @keyframes mgToastPop {
          0% { transform: translateY(-12px) scale(0.96); opacity: 0; }
          100% { transform: translateY(0) scale(1); opacity: 1; }
        }
      `}</style>
      <div
        style={{ animation: 'mgToastPop 240ms ease-out forwards' }}
        className={`pointer-events-auto relative overflow-hidden w-full max-w-sm rounded-3xl shadow-2xl border-2 p-4 ${
          isCelebration
            ? 'bg-gradient-to-br from-emerald-900 via-magizh-900 to-darkbrown-900 text-white border-amber-400/70'
            : 'bg-white text-darkbrown-900 border-amber-300'
        }`}
      >
        {/* Lightweight CSS Confetti Burst for Positive Credits Only */}
        {isCelebration && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
            {CONFETTI_PIECES.map((c, idx) => (
              <span
                key={idx}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: c.left,
                  width: '7px',
                  height: '7px',
                  borderRadius: '2px',
                  backgroundColor: c.bg,
                  animation: `mgConfettiFall ${c.dur} ease-out ${c.delay} 2 forwards`,
                }}
              />
            ))}
          </div>
        )}

        <div className="relative z-10 flex items-start gap-3">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-md ${
              isCelebration
                ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-darkbrown-950'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            <Icon className="w-5 h-5" />
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                  isCelebration
                    ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {isCelebration && <Sparkles className="w-3 h-3 text-amber-300" />}
                <span>{activeEvent.walletLabel}</span>
              </span>
              <button
                type="button"
                data-testid="dismiss-credit-popup-btn"
                onClick={() => setActiveEvent(null)}
                aria-label="Close notification"
                className={`p-1 rounded-full transition-colors ${
                  isCelebration ? 'hover:bg-white/15 text-cream-200' : 'hover:bg-cream-200 text-gray-500'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h4 className={`text-sm font-black leading-snug ${isCelebration ? 'text-white' : 'text-darkbrown-900'}`}>
              {activeEvent.title}
            </h4>

            <p className={`text-[11px] leading-snug break-words ${isCelebration ? 'text-cream-200' : 'text-gray-600'}`}>
              {activeEvent.description}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px]">
              <span className={`font-mono font-black ${isCelebration ? 'text-amber-300' : 'text-darkbrown-800'}`}>
                {activeEvent.amountLabel}
              </span>
              <span className={`font-mono ${isCelebration ? 'text-emerald-200/80' : 'text-gray-400'}`}>
                Ref: {activeEvent.referenceId}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
