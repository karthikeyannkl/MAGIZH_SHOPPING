import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Store,
  MapPin,
  Search,
  Coins,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Receipt,
  AlertCircle,
  X,
  Phone,
  Sparkles,
  QrCode,
  Smartphone,
  Banknote,
  Clock,
  RefreshCw,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  XCircle,
  Loader2,
  Image as ImageIcon,
  Wallet,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import { PartnerShop, PartnerBill, User } from '../../types';

function normalizeVisiblePartners(raw: PartnerShop[]): PartnerShop[] {
  const seen = new Map<string, PartnerShop>();
  for (const p of Array.isArray(raw) ? raw : []) {
    if (!p || !p.id) continue;
    if (p.status !== 'approved' || p.isVisible === false) continue;
    if (!seen.has(p.id)) {
      seen.set(p.id, p);
    }
  }
  return Array.from(seen.values()).sort((a, b) => {
    const tA = a.createdAt || '';
    const tB = b.createdAt || '';
    if (tB !== tA) return tB.localeCompare(tA);
    return String(a.id).localeCompare(String(b.id));
  });
}

function arePartnerListsEquivalent(a: PartnerShop[], b: PartnerShop[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.shopName !== y.shopName ||
      x.status !== y.status ||
      (x.isVisible !== false) !== (y.isVisible !== false) ||
      x.district !== y.district ||
      x.address !== y.address ||
      x.partnerRedemptionCapPercentage !== y.partnerRedemptionCapPercentage ||
      x.specialCoinBonusMultiplier !== y.specialCoinBonusMultiplier ||
      x.merchantUpiId !== y.merchantUpiId ||
      JSON.stringify(x.storeImages || []) !== JSON.stringify(y.storeImages || [])
    ) {
      return false;
    }
  }
  return true;
}

interface PartnerShopsDirectoryProps {
  onBackToShopping: () => void;
}

export const PartnerShopsDirectory: React.FC<PartnerShopsDirectoryProps> = ({ onBackToShopping }) => {
  const [currentUser, setCurrentUser] = useState<User>(() => StorageService.getCustomerUser());
  const [partners, setPartners] = useState<PartnerShop[]>(() => normalizeVisiblePartners(StorageService.getApprovedPartners()));
  const [isLoadingPartners, setIsLoadingPartners] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('All');
  const [coinBalance, setCoinBalance] = useState(() => {
    const cachedMg = StorageService.getCachedMgStatus();
    if (cachedMg?.isMgMember && cachedMg?.wallets) {
      return Number(cachedMg.wallets.mgCoinBalance || 0);
    }
    return StorageService.getCoinAccount(currentUser?.id || '').availableBalance;
  });
  const [centralWithdrawalBalance, setCentralWithdrawalBalance] = useState<number>(() => {
    const cachedMg = StorageService.getCachedMgStatus();
    return Number(cachedMg?.wallets?.availableWithdrawalBalance ?? cachedMg?.incentiveSummary?.availableWithdrawalBalance ?? 0);
  });

  // In-Store Live Bills State (from Server DB)
  const [pendingBills, setPendingBills] = useState<PartnerBill[]>([]);
  const [activeBillModal, setActiveBillModal] = useState<PartnerBill | null>(null);
  const [billCoinsInput, setBillCoinsInput] = useState<number>(0);
  const [useBillCentralWallet, setUseBillCentralWallet] = useState<boolean>(false);
  const [billCentralInput, setBillCentralInput] = useState<string>('');
  const [selectedPaymentMode, setSelectedPaymentMode] = useState<'upi' | 'cash' | null>(null);
  const [isUpdatingPaymentMode, setIsUpdatingPaymentMode] = useState(false);
  const [completedBillReceipt, setCompletedBillReceipt] = useState<PartnerBill | null>(null);
  const [upiUtrInput, setUpiUtrInput] = useState('');
  const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // Refs to prevent stale closures, overlapping poll races, and modal-reset/store-listing flickering
  const currentUserRef = useRef<User>(currentUser);
  const activeBillModalRef = useRef<PartnerBill | null>(activeBillModal);
  const billFetchSeqRef = useRef<number>(0);
  const isFetchingBillsRef = useRef<boolean>(false);
  const prevUserIdRef = useRef<string>(currentUser?.id || '');
  const isFetchingPartnersRef = useRef<boolean>(false);
  const partnerFetchSeqRef = useRef<number>(0);
  const partnersRef = useRef<PartnerShop[]>(partners);

  // Correction #13: Full-Screen Partner Store Image Lightbox & Pinch-to-Zoom State
  const [fullscreenLightbox, setFullscreenLightbox] = useState<{ images: string[]; index: number; storeName: string } | null>(null);
  const [viewerZoom, setViewerZoom] = useState<number>(1);
  const [viewerPan, setViewerPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const swipeStartXRef = useRef<number | null>(null);
  const lastTapTimeRef = useRef<number>(0);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    activeBillModalRef.current = activeBillModal;
  }, [activeBillModal]);

  useEffect(() => {
    partnersRef.current = partners;
  }, [partners]);

  const openFullscreenViewer = (images: string[], startIndex: number, storeName: string) => {
    if (!images || images.length === 0) return;
    setViewerZoom(1);
    setViewerPan({ x: 0, y: 0 });
    setFullscreenLightbox({ images, index: Math.max(0, Math.min(startIndex, images.length - 1)), storeName });
  };

  const navigateFullscreen = useCallback((delta: number) => {
    setFullscreenLightbox((prev) => {
      if (!prev || prev.images.length <= 1) return prev;
      const nextIdx = (prev.index + delta + prev.images.length) % prev.images.length;
      return { ...prev, index: nextIdx };
    });
    setViewerZoom(1);
    setViewerPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!fullscreenLightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreenLightbox(null);
      else if (e.key === 'ArrowRight') navigateFullscreen(1);
      else if (e.key === 'ArrowLeft') navigateFullscreen(-1);
      else if (e.key === '+' || e.key === '=') setViewerZoom((z) => Math.min(4, Math.round((z + 0.5) * 100) / 100));
      else if (e.key === '-') {
        setViewerZoom((z) => {
          const next = Math.max(1, Math.round((z - 0.5) * 100) / 100);
          if (next === 1) setViewerPan({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        setViewerZoom(1);
        setViewerPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenLightbox, navigateFullscreen]);

  // Race-free, diff-checked live fetch of approved & visible (ON) partner stores (fixes listing lag/flickering!)
  const fetchLivePartners = useCallback(async (showSpinnerIfEmpty = false) => {
    if (isFetchingPartnersRef.current) return;
    isFetchingPartnersRef.current = true;
    const seq = ++partnerFetchSeqRef.current;
    if (showSpinnerIfEmpty && partnersRef.current.length === 0) {
      setIsLoadingPartners(true);
    }
    try {
      const res = await fetch(`/api/partners?approvedOnly=true&customerView=true&_t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (seq !== partnerFetchSeqRef.current) return;
      if (data.success && Array.isArray(data.partners)) {
        const cleanVisible = normalizeVisiblePartners(data.partners);
        // Atomic silent cache replacement (NEVER loops savePartner() -> ZERO localStorage event storm!)
        StorageService.replacePartnersFromServer(cleanVisible, true);
        // Only trigger React state update when the visible store list ACTUALLY changed (preserves scroll & prevents flicker!)
        setPartners((prev) => (arePartnerListsEquivalent(prev, cleanVisible) ? prev : cleanVisible));
      }
    } catch {
      // Preserve existing visible stores on transient network hiccup (never flash empty)
    } finally {
      isFetchingPartnersRef.current = false;
      setIsLoadingPartners(false);
    }
  }, []);

  // Sync authoritative server MG Coin & Central Withdrawal Balances (Corrections 6 & 7)
  const syncLiveCustomerWallets = async () => {
    if (!currentUser?.id || currentUser.isGuest) return;
    const st = await StorageService.syncUnifiedMemberProfile(currentUser.id).catch(() => null);
    if (st?.isMgMember && st?.wallets) {
      setCoinBalance(Number(st.wallets.mgCoinBalance || 0));
      setCentralWithdrawalBalance(Number(st.wallets.availableWithdrawalBalance ?? st.incentiveSummary?.availableWithdrawalBalance ?? 0));
    } else {
      setCoinBalance(StorageService.getCoinAccount(currentUser.id).availableBalance);
      setCentralWithdrawalBalance(0);
    }
  };

  // Open Store Details modal with fresh store images & visibility verification from server (Corrections 2 & 13)
  const handleOpenStoreDetails = async (shop: PartnerShop) => {
    setActiveStoreImageIdx(0);
    setSelectedStoreModal(shop);
    try {
      const res = await fetch(`/api/partners/${encodeURIComponent(shop.id)}?_t=${Date.now()}`, { cache: 'no-store' });
      if (res.status === 404) {
        // Store was hidden (OFF) or archived by Admin — close modal & refresh visible directory!
        setSelectedStoreModal(null);
        fetchLivePartners(false);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.partner) {
          if (data.partner.status !== 'approved' || data.partner.isVisible === false) {
            setSelectedStoreModal(null);
            fetchLivePartners(false);
            return;
          }
          setSelectedStoreModal(data.partner);
        }
      }
    } catch {}
  };

  // Initialize customer coin & central withdrawal controls whenever a bill modal opens
  useEffect(() => {
    if (!activeBillModal) return;
    const liveAvailCoins =
      activeBillModal.customerAvailableMgCoins !== undefined
        ? Number(activeBillModal.customerAvailableMgCoins)
        : coinBalance;
    const capPct = Math.min(50, Math.max(0, Number(activeBillModal.partnerRedemptionCapPercentage ?? 50)));
    const billAmt = Number(activeBillModal.originalBillAmount || activeBillModal.billAmount || 0);
    const maxRedeemable = Math.min(liveAvailCoins, Math.floor(billAmt * (capPct / 100)));
    const initialCoins = Math.min(maxRedeemable, Math.max(0, Number(activeBillModal.coinsToRedeem ?? maxRedeemable)));
    setBillCoinsInput(initialCoins);
    const prevCentral = Number(activeBillModal.centralWithdrawalUsed || 0);
    setUseBillCentralWallet(prevCentral > 0);
    setBillCentralInput(prevCentral > 0 ? String(prevCentral) : '');
    if (activeBillModal.customerAvailableMgCoins !== undefined) {
      setCoinBalance(Number(activeBillModal.customerAvailableMgCoins));
    }
    if (activeBillModal.centralWithdrawalAvailable !== undefined) {
      setCentralWithdrawalBalance(Number(activeBillModal.centralWithdrawalAvailable));
    }
  }, [activeBillModal?.id]);

  // In-Store Estimate Calculator State
  const [activeShopForPay, setActiveShopForPay] = useState<PartnerShop | null>(null);
  const [billAmount, setBillAmount] = useState<number>(500);
  const [coinsToRedeem, setCoinsToRedeem] = useState<number>(0);

  // Store View Modal & Purchase History State
  const [selectedStoreModal, setSelectedStoreModal] = useState<PartnerShop | null>(null);
  const [activeStoreImageIdx, setActiveStoreImageIdx] = useState(0);
  const [directoryViewMode, setDirectoryViewMode] = useState<'shops' | 'history'>('shops');
  const [pastBills, setPastBills] = useState<PartnerBill[]>([]);

  const fetchPastBills = async () => {
    if (!currentUser || !currentUser.id || currentUser.isGuest) return;
    try {
      const res = await fetch(
        `/api/customer/all-bills?customerId=${encodeURIComponent(currentUser.id)}&mobile=${encodeURIComponent(
          currentUser.mobile || ''
        )}&_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.bills)) {
          const completed = data.bills.filter((b: PartnerBill) => b.status === 'COMPLETED');
          setPastBills(completed);
        }
      }
    } catch {}
  };

  // Helper: Strict account ownership check (never leaks bills across same-mobile accounts)
  const billBelongsToUser = (b: PartnerBill, u: User): boolean => {
    if (!b || !u || !u.id || u.isGuest) return false;
    if (b.customerId) {
      if (String(b.customerId) === String(u.id)) return true;
      const uMid = String((u as any)?.memberId || (/^MG\d{5}$/i.test(u.customerCode || '') ? u.customerCode : '')).trim().toUpperCase();
      if (uMid && b.memberId && String(b.memberId).trim().toUpperCase() === uMid) return true;
      return false;
    }
    return Boolean(u.mobile && b.customerPhone && String(b.customerPhone) === String(u.mobile));
  };

  // Fetch pending bills for this customer from authoritative backend (race-free, deduped, zero flicker)
  const fetchPendingBills = useCallback(async (force = false) => {
    const user = currentUserRef.current;
    if (!user || !user.id || user.isGuest) {
      setPendingBills((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    if (isFetchingBillsRef.current && !force) return;
    isFetchingBillsRef.current = true;
    const reqSeq = ++billFetchSeqRef.current;

    try {
      const explicitMid = String(
        (user as any)?.memberId || (/^MG\d{5}$/i.test(user.customerCode || '') ? user.customerCode : '')
      ).trim().toUpperCase();
      const midQs = explicitMid ? `&memberId=${encodeURIComponent(explicitMid)}` : '';
      const res = await fetch(
        `/api/customer/pending-bills?customerId=${encodeURIComponent(user.id)}&mobile=${encodeURIComponent(
          user.mobile || ''
        )}${midQs}&_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return; // Never wipe existing pending bills on transient HTTP error
      const data = await res.json();
      // Ignore stale responses if a newer request has already started or user switched
      if (reqSeq !== billFetchSeqRef.current) return;
      if (currentUserRef.current?.id !== user.id) return;

      if (data.success && Array.isArray(data.bills)) {
        // Strict account isolation + deduplication by bill.id + active-only filtering
        const dedupedMap = new Map<string, PartnerBill>();
        for (const b of data.bills as PartnerBill[]) {
          if (!b || !b.id) continue;
          if (!billBelongsToUser(b, user)) continue;
          if (['COMPLETED', 'REJECTED', 'CANCELLED'].includes(String(b.status || '').toUpperCase())) continue;
          if (!dedupedMap.has(b.id)) {
            dedupedMap.set(b.id, b);
          }
        }
        const customerBills = Array.from(dedupedMap.values());

        // Stable state update: keep identical array reference if bill IDs, statuses & key amounts are unchanged (zero flicker!)
        setPendingBills((prev) => {
          if (
            prev.length === customerBills.length &&
            prev.every((p, idx) => {
              const n = customerBills[idx];
              return (
                p.id === n.id &&
                p.status === n.status &&
                p.payableAmount === n.payableAmount &&
                p.coinsToRedeem === n.coinsToRedeem &&
                p.centralWithdrawalUsed === n.centralWithdrawalUsed &&
                p.customerAvailableMgCoins === n.customerAvailableMgCoins &&
                p.centralWithdrawalAvailable === n.centralWithdrawalAvailable &&
                p.paymentMethod === n.paymentMethod &&
                p.utrNumber === n.utrNumber
              );
            })
          ) {
            return prev;
          }
          return customerBills;
        });

        // If a bill modal is currently open, refresh its state stably without tearing down the modal
        const openModal = activeBillModalRef.current;
        if (openModal) {
          const updated = customerBills.find((b) => b.id === openModal.id);
          if (updated) {
            setActiveBillModal((prev) => {
              if (!prev || prev.id !== updated.id) return prev;
              if (
                prev.status === updated.status &&
                prev.payableAmount === updated.payableAmount &&
                prev.coinsToRedeem === updated.coinsToRedeem &&
                prev.centralWithdrawalUsed === updated.centralWithdrawalUsed &&
                prev.customerAvailableMgCoins === updated.customerAvailableMgCoins &&
                prev.centralWithdrawalAvailable === updated.centralWithdrawalAvailable
              ) {
                return prev;
              }
              return updated;
            });
          } else {
            // Check single bill endpoint ONLY to detect server-confirmed completion / rejection / cancellation
            try {
              const singleRes = await fetch(`/api/customer/bills/${encodeURIComponent(openModal.id)}?_t=${Date.now()}`, {
                cache: 'no-store',
              });
              if (singleRes.ok && reqSeq === billFetchSeqRef.current) {
                const singleData = await singleRes.json();
                if (singleData.success && singleData.bill && billBelongsToUser(singleData.bill, user)) {
                  const st = String(singleData.bill.status || '').toUpperCase();
                  if (st === 'COMPLETED') {
                    setCompletedBillReceipt(singleData.bill);
                    setActiveBillModal(null);
                    if (singleData.bill.customerAvailableMgCoins !== undefined) {
                      setCoinBalance(Number(singleData.bill.customerAvailableMgCoins));
                    }
                    if (singleData.bill.centralWithdrawalAvailable !== undefined) {
                      setCentralWithdrawalBalance(Number(singleData.bill.centralWithdrawalAvailable));
                    }
                    fetchPastBills();
                  } else if (st === 'REJECTED' || st === 'CANCELLED') {
                    setActiveBillModal(singleData.bill);
                    if (singleData.bill.centralWithdrawalAvailable !== undefined) {
                      setCentralWithdrawalBalance(Number(singleData.bill.centralWithdrawalAvailable));
                    }
                  } else {
                    setActiveBillModal(singleData.bill);
                  }
                }
              }
            } catch {}
          }
        }
      }
    } catch {
      // Network hiccup: preserve existing pendingBills intact (never flash empty)
    } finally {
      isFetchingBillsRef.current = false;
    }
  }, []);

  // Dedicated Partner Store Visibility Effect (isolated from user/bill state -> ZERO flicker & scroll preserved!)
  useEffect(() => {
    fetchLivePartners(true);
    const partnerInterval = setInterval(() => {
      fetchLivePartners(false);
    }, 15000);
    const onWindowFocus = () => {
      fetchLivePartners(false);
    };
    window.addEventListener('focus', onWindowFocus);
    return () => {
      clearInterval(partnerInterval);
      window.removeEventListener('focus', onWindowFocus);
    };
  }, [fetchLivePartners]);

  // Main Billing & Wallet Effect: strictly scoped to [currentUser?.id, fetchPendingBills] (NEVER re-runs on modal open/close!)
  useEffect(() => {
    // Initial live fetch of authoritative wallets and bills
    syncLiveCustomerWallets();
    fetchPendingBills(true);
    fetchPastBills();

    // Stable 3-second billing poll (guarded against overlapping requests & stale responses)
    const billInterval = setInterval(() => {
      fetchPendingBills(false);
    }, 3000);

    const unsubUser = subscribe('currentUserChanged', (u: User) => {
      const activeUser = u || StorageService.getCustomerUser();
      const nextId = activeUser?.id || '';
      const didSwitchAccount = nextId !== prevUserIdRef.current;

      setCurrentUser(activeUser);
      currentUserRef.current = activeUser;

      // CRITICAL FIX: ONLY reset bills & modals on an ACTUAL account switch / logout!
      // NEVER wipe pendingBills or call syncUnifiedMemberProfile() on same-user profile refreshes!
      if (didSwitchAccount) {
        prevUserIdRef.current = nextId;
        billFetchSeqRef.current += 1;
        setPendingBills([]);
        setActiveBillModal(null);
        setCompletedBillReceipt(null);
      }
    });

    const unsubMg = subscribe('mgUnifiedStatusChanged', (st: any) => {
      if (st?.isMgMember && st?.wallets) {
        setCoinBalance(Number(st.wallets.mgCoinBalance || 0));
        setCentralWithdrawalBalance(Number(st.wallets.availableWithdrawalBalance ?? st.incentiveSummary?.availableWithdrawalBalance ?? 0));
      }
    });
    const unsubCoin = subscribe('coinAccountChanged', () => {
      const cachedMg = StorageService.getCachedMgStatus();
      if (cachedMg?.isMgMember && cachedMg?.wallets) {
        setCoinBalance(Number(cachedMg.wallets.mgCoinBalance || 0));
      } else {
        const activeUser = StorageService.getCustomerUser();
        setCoinBalance(StorageService.getCoinAccount(activeUser?.id || '').availableBalance);
      }
    });

    return () => {
      clearInterval(billInterval);
      unsubUser();
      unsubMg();
      unsubCoin();
    };
  }, [currentUser?.id, fetchPendingBills]);

  const districts = useMemo(
    () => ['All', ...Array.from(new Set(partners.map((p) => p.district).filter(Boolean))).sort()],
    [partners]
  );

  const filteredPartners = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return partners.filter((p) => {
      const matchesSearch =
        !q ||
        (p.shopName || '').toLowerCase().includes(q) ||
        (p.partnerCode || '').toLowerCase().includes(q) ||
        (p.pinCode || '').includes(q) ||
        (p.address || '').toLowerCase().includes(q) ||
        (p.district || '').toLowerCase().includes(q);
      const matchesDistrict = selectedDistrict === 'All' || p.district === selectedDistrict;
      return matchesSearch && matchesDistrict;
    });
  }, [partners, searchQuery, selectedDistrict]);

  // Calculate local redemption cap for the active shop calculator
  const partnerCapPercent = activeShopForPay
    ? Math.min(50, activeShopForPay.partnerRedemptionCapPercentage || 50)
    : 50;
  const maxCapAmount = Math.floor(billAmount * (partnerCapPercent / 100));
  const maxSpendableCoins = Math.min(coinBalance, maxCapAmount);

  const handleOpenCalculator = (shop: PartnerShop) => {
    setActiveShopForPay(shop);
    setBillAmount(500);
    const initialCoins = Math.min(
      coinBalance,
      Math.floor(500 * (Math.min(50, shop.partnerRedemptionCapPercentage || 50) / 100))
    );
    setCoinsToRedeem(initialCoins);
  };

  const handleBillAmountChange = (amount: number) => {
    setBillAmount(amount);
    const newMaxCap = Math.floor(amount * (partnerCapPercent / 100));
    setCoinsToRedeem(Math.min(coinBalance, newMaxCap));
  };

  // Select Payment Option locally (Option A: UPI/GPay, Option B: Cash at Store)
  const handleSelectPaymentMethod = (method: 'upi' | 'cash') => {
    setSelectedPaymentMode(method);
    setConfirmError(null);
  };

  // Customer Confirmation Action (I Have Paid Cash / I Have Completed UPI Payment / Full Wallet Payment)
  const handleConfirmCustomerPayment = async (
    method: 'upi' | 'cash' | 'central_wallet',
    chosenCoinsOverride?: number,
    centralAmountOverride?: number
  ) => {
    if (!activeBillModal) return;
    setIsConfirmingPayment(true);
    setConfirmError(null);
    try {
      const explicitMid =
        activeBillModal.memberId ||
        (currentUser as any)?.memberId ||
        (/^MG\d{5}$/i.test(currentUser?.customerCode || '') ? currentUser.customerCode : undefined);
      const res = await fetch(`/api/customer/bills/${activeBillModal.id}/confirm-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: currentUser.id,
          memberId: explicitMid,
          paymentMethod: method,
          utrNumber: method === 'upi' ? upiUtrInput.trim() : '',
          coinsToRedeem: chosenCoinsOverride !== undefined ? chosenCoinsOverride : billCoinsInput,
          centralWithdrawalUsed: centralAmountOverride !== undefined ? centralAmountOverride : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setConfirmError(data.error || 'Failed to submit payment confirmation.');
      } else {
        setActiveBillModal(data.bill);
        fetchPendingBills(true);
        syncLiveCustomerWallets();
      }
    } catch (err: any) {
      setConfirmError(err.message || 'Network error confirming payment.');
    } finally {
      setIsConfirmingPayment(false);
    }
  };

  // Helper to generate UPI URI according to NPCI specifications (uses dynamic payable amount if provided)
  const getUpiUrl = (bill: PartnerBill, payableOverride?: number) => {
    const shop = partners.find((p) => p.id === bill.partnerId);
    const storeUpi = bill.merchantUpiId || shop?.merchantUpiId || 'magizhcafee-3@okhdfcbank';
    const pn = encodeURIComponent(bill.partnerName || shop?.shopName || 'Magizh Partner');
    const tr = encodeURIComponent(bill.billNumber.replace(/[^A-Za-z0-9]/g, ''));
    const tn = encodeURIComponent(`Bill ${bill.billNumber} Magizh`);
    const finalAmt = payableOverride !== undefined ? payableOverride : Number(bill.payableAmount);
    const am = Math.max(0, Number(finalAmt)).toFixed(2);
    return `upi://pay?pa=${encodeURIComponent(storeUpi)}&pn=${pn}&am=${am}&cu=INR&tr=${tr}&tn=${tn}&mc=5411`;
  };

  // Helper to get QR code image URL
  const getQrImageUrl = (bill: PartnerBill, payableOverride?: number) => {
    const upiUri = getUpiUrl(bill, payableOverride);
    return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(upiUri)}`;
  };

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 pb-28 space-y-6">
      {/* Directory Banner Header */}
      <div className="bg-gradient-to-r from-magizh-900 via-magizh-800 to-darkbrown-900 text-white rounded-3xl p-5 sm:p-7 shadow-card border border-magizh-700/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-mgcoin-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                Authorized Franchise Network
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black mt-1">
              Magizh Partner Stores
            </h1>
            <p className="text-xs text-cream-200 mt-1 max-w-md">
              Visit approved partner organic grocery stores across Tamil Nadu. Redeem your MG Coins in-store (up to 50% cap) and pay the rest in cash or UPI.
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-md px-4 py-3 rounded-2xl border border-white/20 text-center shrink-0">
            <span className="text-[10px] text-cream-200 uppercase font-bold block">Your Available Coins</span>
            <div className="flex items-center justify-center gap-1.5 mt-0.5">
              <Coins className="w-5 h-5 text-mgcoin-400" />
              <span className="text-2xl font-black text-white font-mono">{coinBalance}</span>
            </div>
            <span className="text-[10px] text-amber-300 font-bold block">1 MG Coin = ₹1 Discount</span>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search partner store by name, area, or PIN code..."
              className="w-full pl-10 pr-3 py-2 text-xs text-darkbrown-900 bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-magizh-400"
            />
          </div>

          <select
            value={selectedDistrict}
            onChange={(e) => setSelectedDistrict(e.target.value)}
            className="w-full px-3 py-2 text-xs text-darkbrown-900 bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-magizh-400 font-bold"
          >
            {districts.map((d) => (
              <option key={d} value={d}>
                {d === 'All' ? 'All Districts' : d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SECTION 6: PENDING IN-STORE PAYMENT REQUESTS */}
      {pendingBills.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
              </span>
              <h2 className="text-sm font-black text-darkbrown-900 uppercase tracking-wide">
                Active Store Billing Requests ({pendingBills.length})
              </h2>
            </div>
            <button
              onClick={() => fetchPendingBills(true)}
              className="text-xs text-magizh-800 font-bold flex items-center gap-1 hover:underline"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5">
            {pendingBills.map((bill) => {
              const discountPercent =
                bill.billAmount > 0
                  ? Math.round((bill.coinsToRedeem / bill.billAmount) * 100)
                  : 0;
              const isUpiSelected = bill.status === 'CUSTOMER_SELECTED_UPI';
              const isCashSelected = bill.status === 'CUSTOMER_SELECTED_CASH';

              return (
                <div
                  key={bill.id}
                  className="bg-white rounded-3xl border-2 border-amber-400/80 shadow-md p-5 space-y-4 transition-all"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-cream-200">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-black">
                        <Store className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-black text-base text-darkbrown-900">
                            {bill.partnerName}
                          </h3>
                          <span className="bg-amber-100 text-amber-900 text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider">
                            Bill #{bill.billNumber}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500">
                          Cashier generated this bill for your in-store purchase
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {bill.status === 'COMPLETED' ? (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Payment Completed &amp; Verified</span>
                        </span>
                      ) : bill.status === 'REJECTED' || bill.status === 'CANCELLED' ? (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>Payment Disputed / Rejected</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-orange-100 text-orange-800 border border-orange-200 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-orange-600 animate-spin" />
                          <span>
                            {bill.status === 'PENDING_PARTNER_VERIFICATION' || bill.status === 'PAYMENT_CONFIRMED_BY_CUSTOMER'
                              ? 'Waiting for Cashier Verification'
                              : isUpiSelected
                              ? 'UPI Selected (Awaiting Confirmation)'
                              : isCashSelected
                              ? 'Cash Selected (Awaiting Confirmation)'
                              : 'Pending Your Payment'}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Bill Financial Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-cream-50 p-3.5 rounded-2xl border border-cream-200 text-xs">
                    <div>
                      <span className="text-[10px] text-gray-500 uppercase font-bold block">
                        Original Bill
                      </span>
                      <span className="text-sm font-black text-darkbrown-900 font-mono">
                        ₹{bill.billAmount}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-mgcoin-700 uppercase font-bold block">
                        Coins Redeemed
                      </span>
                      <span className="text-sm font-black text-mgcoin-700 font-mono flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5" />
                        {bill.coinsToRedeem} MG
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-500 uppercase font-bold block">
                        Discount Cap %
                      </span>
                      <span className="text-sm font-black text-darkbrown-900 font-mono">
                        {discountPercent}% OFF
                      </span>
                    </div>
                    <div className="bg-emerald-50 p-2 rounded-xl border border-emerald-200">
                      <span className="text-[10px] text-emerald-800 uppercase font-black block">
                        Net Payable
                      </span>
                      <span className="text-base font-black text-emerald-800 font-mono">
                        ₹{bill.payableAmount}
                      </span>
                    </div>
                  </div>

                  {/* Action Button Section: Completed bills get View Receipt; Never show Proceed to Pay on Completed! */}
                  {bill.status === 'COMPLETED' ? (
                    <div className="flex items-center justify-between pt-1">
                      <p className="text-xs text-emerald-700 font-medium">
                        Receipt <strong>#{bill.receiptNumber || 'STORE-RCPT'}</strong> issued. Payment verified by cashier.
                      </p>
                      <button
                        onClick={() => setCompletedBillReceipt(bill)}
                        className="px-5 py-2.5 bg-gradient-to-r from-emerald-700 to-emerald-800 hover:from-emerald-800 hover:to-emerald-900 text-white text-xs font-black rounded-xl shadow-md transition-all flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>View Store Receipt</span>
                      </button>
                    </div>
                  ) : bill.status === 'REJECTED' || bill.status === 'CANCELLED' ? (
                    <div className="flex items-center justify-between pt-1">
                      <p className="text-xs text-rose-700 font-medium">
                        Bill was rejected or cancelled by partner cashier. Zero coins deducted.
                      </p>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between pt-1">
                      <p className="text-xs text-gray-600">
                        {bill.status === 'PENDING_PARTNER_VERIFICATION' || bill.status === 'PAYMENT_CONFIRMED_BY_CUSTOMER'
                          ? 'Payment confirmed by you. Waiting for cashier to approve.'
                          : 'Choose to pay via GPay / UPI or Cash at counter.'}
                      </p>
                      <button
                        onClick={() => {
                          setActiveBillModal(bill);
                          setSelectedPaymentMode(
                            bill.paymentMethod === 'cash' ? 'cash' : 'upi'
                          );
                          setUpiUtrInput(bill.utrNumber || '');
                        }}
                        className="px-5 py-2.5 bg-gradient-to-r from-magizh-800 to-magizh-900 hover:from-magizh-900 hover:to-black text-white text-xs font-black rounded-xl shadow-md transition-all flex items-center gap-2"
                      >
                        {bill.status === 'PENDING_PARTNER_VERIFICATION' || bill.status === 'PAYMENT_CONFIRMED_BY_CUSTOMER' ? (
                          <>
                            <Clock className="w-4 h-4 text-amber-400" />
                            <span>View Status (₹{bill.payableAmount})</span>
                          </>
                        ) : (
                          <>
                            <CreditCard className="w-4 h-4 text-mgcoin-400" />
                            <span>Proceed to Pay (₹{bill.payableAmount})</span>
                            <ChevronRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 7: CUSTOMER PAYMENT OPTIONS MODAL (GPAY / UPI vs CASH AT STORE) */}
      {activeBillModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-darkbrown-950/75 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-cream-300 w-full max-w-xl max-h-[90vh] overflow-y-auto animate-in zoom-in-95">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-magizh-900 via-magizh-800 to-darkbrown-900 text-white p-5 sticky top-0 z-10">
              <button
                onClick={() => setActiveBillModal(null)}
                className="absolute top-4 right-4 text-cream-200 hover:text-white p-1 rounded-full hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-mgcoin-400" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-mgcoin-300">
                  Store Counter Checkout
                </span>
              </div>
              <h3 className="text-lg font-black mt-0.5">{activeBillModal.partnerName}</h3>
              <p className="text-xs text-cream-200">
                Bill #{activeBillModal.billNumber} &bull; Net Payable: ₹{activeBillModal.payableAmount}
              </p>
            </div>

            <div className="p-5 space-y-5">
              {/* Bill Details Summary Card */}
              <div className="bg-cream-50 p-4 rounded-2xl border border-cream-200 space-y-2 text-xs">
                <div className="flex justify-between text-gray-600">
                  <span>Store Name:</span>
                  <span className="font-bold text-darkbrown-900">{activeBillModal.partnerName}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Bill Reference Number:</span>
                  <span className="font-mono font-bold text-darkbrown-900">{activeBillModal.billNumber}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Original Purchase Amount:</span>
                  <span className="font-mono font-bold text-darkbrown-900">₹{activeBillModal.billAmount}</span>
                </div>
                <div className="flex justify-between text-mgcoin-800 font-bold">
                  <span>MG Coins Redeemed (1 MG Coin = ₹1):</span>
                  <span className="font-mono">-₹{activeBillModal.coinsToRedeem} ({activeBillModal.coinsToRedeem} Coins)</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Discount Applied:</span>
                  <span className="font-bold text-emerald-700">
                    {Math.round((activeBillModal.coinsToRedeem / activeBillModal.billAmount) * 100)}% Discount
                  </span>
                </div>
                <div className="flex justify-between text-base font-black text-magizh-900 pt-2 border-t border-cream-300">
                  <span>Remaining Payable Amount:</span>
                  <span className="text-lg text-emerald-800 font-mono">₹{activeBillModal.payableAmount}</span>
                </div>
              </div>

              {/* Payment Selection Tab Options (Option A vs Option B) */}
              {(() => {
                const isCompleted = activeBillModal.status === 'COMPLETED';
                const isConfirmed =
                  activeBillModal.status === 'PENDING_PARTNER_VERIFICATION' ||
                  activeBillModal.status === 'PAYMENT_CONFIRMED_BY_CUSTOMER';
                const isRejected =
                  activeBillModal.status === 'REJECTED' ||
                  activeBillModal.status === 'CANCELLED';

                if (isCompleted) {
                  return (
                    <div className="p-5 bg-emerald-50 rounded-2xl border-2 border-emerald-300 text-xs text-emerald-950 space-y-4 animate-in fade-in">
                      <div className="flex items-center gap-2 font-black text-sm text-emerald-900">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        <span>Payment Completed &amp; Verified by Store Cashier</span>
                      </div>
                      <div className="bg-white/90 p-4 rounded-xl border border-emerald-200 space-y-2">
                        <div className="flex justify-between">
                          <span className="text-gray-500">Official Receipt:</span>
                          <span className="font-mono font-black text-emerald-900">
                            {activeBillModal.receiptNumber || 'RCPT-ISSUED'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Payment Mode:</span>
                          <span className="font-bold uppercase text-darkbrown-900">
                            {activeBillModal.paymentMethod || 'COUNTER'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Total Paid to Store:</span>
                          <span className="font-mono font-black text-emerald-800">
                            ₹{activeBillModal.payableAmount}
                          </span>
                        </div>
                        <div className="flex justify-between text-mgcoin-800 font-bold pt-1 border-t border-emerald-200">
                          <span>MG Coins Redeemed:</span>
                          <span className="font-mono">{activeBillModal.coinsToRedeem} MG Coins (Deducted)</span>
                        </div>
                      </div>
                      <p className="text-[11px] text-emerald-800 leading-relaxed">
                        This bill has been verified and settled. You do not need to make any further payment.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCompletedBillReceipt(activeBillModal);
                          setActiveBillModal(null);
                        }}
                        className="w-full py-3 px-4 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 transition-all"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>View Full Store Receipt</span>
                      </button>
                    </div>
                  );
                }

                if (isRejected) {
                  return (
                    <div className="p-4 bg-rose-50 rounded-2xl border border-rose-300 text-xs text-rose-900 space-y-2 animate-in fade-in">
                      <div className="flex items-center gap-2 font-black text-sm text-rose-900">
                        <XCircle className="w-5 h-5 text-rose-600" />
                        <span>Payment Disputed / Rejected by Partner Cashier</span>
                      </div>
                      <p className="text-[11px] text-rose-800">
                        Reason: {activeBillModal.rejectionReason || 'Payment was not verified by the cashier'}. Zero MG Coins were deducted from your wallet.
                      </p>
                    </div>
                  );
                }

                if (isConfirmed) {
                  return (
                    <div className="p-5 bg-amber-50 rounded-2xl border-2 border-amber-300 text-xs text-amber-950 space-y-3 animate-in fade-in">
                      <div className="flex items-center gap-2 font-black text-sm text-amber-900">
                        <Clock className="w-5 h-5 text-amber-600 animate-spin" />
                        <span>Waiting for Partner Cashier Verification</span>
                      </div>
                      <div className="bg-white/80 p-3.5 rounded-xl border border-amber-200 space-y-1.5">
                        <div className="flex justify-between">
                          <span className="text-gray-500">Confirmed Payment Method:</span>
                          <span className="font-black uppercase text-darkbrown-900">{activeBillModal.paymentMethod || 'UPI'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Amount Paid to Store:</span>
                          <span className="font-mono font-black text-emerald-800">₹{activeBillModal.payableAmount}</span>
                        </div>
                        {activeBillModal.utrNumber && (
                          <div className="flex justify-between">
                            <span className="text-gray-500">UPI Reference / UTR:</span>
                            <span className="font-mono font-bold text-blue-900">{activeBillModal.utrNumber}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-mgcoin-800 font-bold pt-1 border-t border-amber-200">
                          <span>Coins Reserved:</span>
                          <span>{activeBillModal.coinsToRedeem} MG Coins (will be debited upon cashier approval)</span>
                        </div>
                      </div>
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        The store cashier is reviewing your payment. As soon as the cashier verifies, your official receipt will appear automatically.
                      </p>
                    </div>
                  );
                }

                const billOriginalAmt = Number(activeBillModal.originalBillAmount || activeBillModal.billAmount || 0);
                const liveAvailCoins =
                  activeBillModal.customerAvailableMgCoins !== undefined
                    ? Number(activeBillModal.customerAvailableMgCoins)
                    : coinBalance;
                const livePartnerCapPct = Math.min(50, Math.max(0, Number(activeBillModal.partnerRedemptionCapPercentage ?? 50)));
                const maxCapCoins = Math.floor(billOriginalAmt * (livePartnerCapPct / 100));
                const maxRedeemableCoins = Math.min(liveAvailCoins, maxCapCoins);
                const effectiveCoins = Math.min(maxRedeemableCoins, Math.max(0, Math.floor(billCoinsInput || 0)));
                const afterCoinsAmt = Math.max(0, Math.round((billOriginalAmt - effectiveCoins) * 100) / 100);
                const liveCentralAvail =
                  activeBillModal.centralWithdrawalAvailable !== undefined
                    ? Number(activeBillModal.centralWithdrawalAvailable)
                    : centralWithdrawalBalance;
                const maxCentralForBill = Math.min(liveCentralAvail, afterCoinsAmt);
                const parsedBillCentral =
                  billCentralInput.trim() === '' ? maxCentralForBill : Math.max(0, Number(billCentralInput) || 0);
                const effectiveCentralUsed = useBillCentralWallet
                  ? Math.round(Math.min(maxCentralForBill, parsedBillCentral) * 100) / 100
                  : 0;
                const dynamicPayable = Math.max(0, Math.round((afterCoinsAmt - effectiveCentralUsed) * 100) / 100);

                return (
                  <div className="space-y-4">
                    {/* CORRECTION 6: LIVE AUTHORITATIVE MG COIN SELECTOR (1 MG Coin = ₹1, Partner Cap Enforced) */}
                    <div className="p-3.5 bg-gradient-to-br from-amber-50 to-orange-50/70 rounded-2xl border border-amber-300 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Coins className="w-4 h-4 text-amber-700" />
                          <span className="text-xs font-black text-darkbrown-900">
                            Redeem MG Coins (1 Coin = ₹1)
                          </span>
                        </div>
                        <span className="text-[11px] font-bold text-amber-900 bg-white px-2.5 py-0.5 rounded-full border border-amber-200">
                          Available: <strong className="font-mono">{liveAvailCoins.toLocaleString('en-IN')}</strong> MG Coins
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-700">
                        <span>
                          Partner Redemption Limit: <strong>{livePartnerCapPct}%</strong> (Max Eligible: <strong className="font-mono text-amber-900">{maxRedeemableCoins} Coins / ₹{maxRedeemableCoins}</strong>)
                        </span>
                      </div>
                      {maxRedeemableCoins > 0 ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            type="number"
                            min={0}
                            max={maxRedeemableCoins}
                            value={effectiveCoins}
                            onChange={(e) => {
                              const v = Math.min(maxRedeemableCoins, Math.max(0, Math.floor(Number(e.target.value) || 0)));
                              setBillCoinsInput(v);
                            }}
                            className="w-28 px-3 py-1.5 bg-white border border-amber-300 rounded-xl font-mono text-xs font-black text-darkbrown-900"
                          />
                          <button
                            type="button"
                            onClick={() => setBillCoinsInput(maxRedeemableCoins)}
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-[11px] font-black"
                          >
                            Use Max ({maxRedeemableCoins})
                          </button>
                          {effectiveCoins > 0 && (
                            <button
                              type="button"
                              onClick={() => setBillCoinsInput(0)}
                              className="px-2.5 py-1.5 bg-white border border-amber-300 text-amber-900 rounded-xl text-[11px] font-bold"
                            >
                              Clear
                            </button>
                          )}
                          <span className="text-[11px] font-bold text-emerald-800 ml-auto">
                            Discount: -₹{effectiveCoins}
                          </span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-amber-900">
                          {liveAvailCoins <= 0
                            ? 'You currently have 0 MG Coins available.'
                            : 'This store has a 0% MG Coin redemption cap.'}
                        </p>
                      )}
                    </div>

                    {/* CORRECTION 7: ELIGIBLE CENTRAL WITHDRAWAL BALANCE OPTION FOR PARTNER BILL */}
                    {liveCentralAvail > 0 && afterCoinsAmt > 0 && (
                      <div className={`p-3.5 rounded-2xl border space-y-2.5 ${
                        useBillCentralWallet ? 'bg-emerald-50/80 border-emerald-400' : 'bg-cream-50 border-cream-300'
                      }`}>
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={useBillCentralWallet}
                              onChange={(e) => {
                                const on = e.target.checked;
                                setUseBillCentralWallet(on);
                                setBillCentralInput(on ? String(maxCentralForBill) : '');
                              }}
                              className="w-4 h-4 text-emerald-700 rounded"
                            />
                            <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
                            <div>
                              <span className="text-xs font-black text-darkbrown-900 block">
                                Pay with Central Withdrawal Balance
                              </span>
                              <span className="text-[11px] text-gray-600">
                                Available: <strong className="font-mono text-emerald-800">₹{liveCentralAvail.toLocaleString('en-IN')}</strong>
                              </span>
                            </div>
                          </div>
                          {effectiveCentralUsed > 0 && (
                            <span className="text-[11px] font-black text-emerald-900 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full">
                              -₹{effectiveCentralUsed}
                            </span>
                          )}
                        </label>
                        {useBillCentralWallet && (
                          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-200">
                            <input
                              type="number"
                              min={0}
                              max={maxCentralForBill}
                              step="1"
                              value={billCentralInput}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === '') { setBillCentralInput(''); return; }
                                const v = Math.min(maxCentralForBill, Math.max(0, Number(raw) || 0));
                                setBillCentralInput(String(v));
                              }}
                              className="w-28 px-3 py-1.5 bg-white border border-emerald-300 rounded-xl font-mono text-xs font-black text-darkbrown-900"
                            />
                            <button
                              type="button"
                              onClick={() => setBillCentralInput(String(maxCentralForBill))}
                              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-[11px] font-black"
                            >
                              Max (₹{maxCentralForBill})
                            </button>
                            <span className="text-[11px] font-bold text-darkbrown-800 ml-auto">
                              Remaining: ₹{dynamicPayable}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* LIVE BILL SUMMARY */}
                    <div className="bg-cream-50 p-3 rounded-2xl border border-cream-200 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Bill Amount:</span>
                        <span className="font-mono font-bold">₹{billOriginalAmt}</span>
                      </div>
                      {effectiveCoins > 0 && (
                        <div className="flex justify-between text-amber-800 font-bold">
                          <span>MG Coins Applied:</span>
                          <span className="font-mono">-₹{effectiveCoins} ({effectiveCoins} Coins)</span>
                        </div>
                      )}
                      {effectiveCentralUsed > 0 && (
                        <div className="flex justify-between text-emerald-800 font-bold">
                          <span>Central Withdrawal Balance:</span>
                          <span className="font-mono">-₹{effectiveCentralUsed}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-1 border-t border-cream-300 text-sm font-black text-darkbrown-900">
                        <span>Remaining Payable (UPI / Cash):</span>
                        <span className="font-mono text-emerald-800">₹{dynamicPayable}</span>
                      </div>
                    </div>

                    {dynamicPayable === 0 ? (
                      <div className="space-y-3">
                        {confirmError && (
                          <div className="p-3 bg-red-50 border border-red-200 text-red-900 rounded-xl text-xs font-bold">
                            {confirmError}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleConfirmCustomerPayment('central_wallet', effectiveCoins, effectiveCentralUsed)}
                          disabled={isConfirmingPayment}
                          className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-700 to-teal-800 hover:from-emerald-800 hover:to-teal-900 text-white rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                        >
                          {isConfirmingPayment ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 text-emerald-200" />}
                          <span>Confirm Full Wallet Payment (₹0 Remaining)</span>
                        </button>
                      </div>
                    ) : (
                      <>
                    <div className="space-y-2">
                      <label className="block text-xs font-black text-darkbrown-900 uppercase tracking-wider">
                        Step 1: Choose Payment Method for Remaining ₹{dynamicPayable}:
                      </label>

                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleSelectPaymentMethod('upi')}
                          className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-2 ${
                            selectedPaymentMode === 'upi' || activeBillModal.paymentMethod === 'upi'
                              ? 'border-blue-700 bg-blue-50 shadow-sm'
                              : 'border-cream-300 hover:border-blue-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <Smartphone className="w-5 h-5 text-blue-800" />
                            <span className="text-[10px] font-black uppercase text-blue-800 bg-blue-100 px-2 py-0.5 rounded-full">
                              Instant
                            </span>
                          </div>
                          <div>
                            <div className="text-xs font-black text-darkbrown-900">
                              Option A: GPay / UPI
                            </div>
                            <div className="text-[10px] text-gray-500">
                              Scan QR or open UPI app
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSelectPaymentMethod('cash')}
                          className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-2 ${
                            selectedPaymentMode === 'cash' || activeBillModal.paymentMethod === 'cash'
                              ? 'border-emerald-700 bg-emerald-50 shadow-sm'
                              : 'border-cream-300 hover:border-emerald-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <Banknote className="w-5 h-5 text-emerald-700" />
                            <span className="text-[10px] font-black uppercase text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                              Counter
                            </span>
                          </div>
                          <div>
                            <div className="text-xs font-black text-darkbrown-900">
                              Option B: Cash at Store
                            </div>
                            <div className="text-[10px] text-gray-500">
                              Pay cash directly to cashier
                            </div>
                          </div>
                        </button>
                      </div>
                    </div>

                    {confirmError && (
                      <div className="p-3 bg-red-50 border border-red-200 text-red-900 rounded-xl text-xs font-bold">
                        {confirmError}
                      </div>
                    )}

                    {/* PAYMENT OPTION A: GPAY / UPI DETAILS */}
                    {selectedPaymentMode === 'upi' && (
                      <div className="p-4 bg-gradient-to-br from-blue-50/70 to-indigo-50/70 rounded-2xl border border-blue-200 space-y-4 animate-in fade-in">
                        <div className="flex items-center gap-2">
                          <QrCode className="w-5 h-5 text-blue-700" />
                          <h4 className="text-xs font-black text-blue-900 uppercase tracking-wider">
                            Option A: GPay / UPI Dynamic QR &amp; Direct Pay
                          </h4>
                        </div>

                        <div className="flex flex-col sm:flex-row items-center gap-4 bg-white p-4 rounded-xl border border-blue-100 shadow-2xs">
                          {/* Dynamic QR Code */}
                          <div className="shrink-0 text-center">
                            <img
                              src={getQrImageUrl(activeBillModal, dynamicPayable)}
                              alt="Store UPI QR Code"
                              className="w-36 h-36 rounded-lg border border-gray-200 mx-auto shadow-xs"
                            />
                            <span className="text-[9px] text-gray-500 font-bold block mt-1">
                              Scan with GPay / PhonePe / Paytm
                            </span>
                          </div>

                          {/* Store UPI Details */}
                          <div className="space-y-2 text-xs flex-1 w-full">
                            <div>
                              <span className="text-[10px] text-gray-500 uppercase font-bold block">
                                Store's Registered UPI ID
                              </span>
                              <span className="font-mono font-black text-sm text-blue-950 bg-blue-50 px-2.5 py-1 rounded-lg inline-block border border-blue-200 select-all">
                                {activeBillModal.merchantUpiId || 'magizhcafee-3@okhdfcbank'}
                              </span>
                            </div>

                            <div>
                              <span className="text-[10px] text-gray-500 uppercase font-bold block">
                                Prefilled Payable Amount
                              </span>
                              <span className="text-lg font-black text-emerald-800 font-mono">
                                ₹{Number(dynamicPayable).toFixed(2)}
                              </span>
                            </div>

                            {/* Direct GPay / UPI App Button */}
                            <a
                              href={getUpiUrl(activeBillModal, dynamicPayable)}
                              className="w-full py-2.5 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 transition-all"
                            >
                              <Smartphone className="w-4 h-4" />
                              <span>Open GPay / Any UPI App</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>

                        {/* UPI UTR Input Field */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-black text-blue-950 uppercase tracking-wide block">
                            UPI Transaction Reference / UTR Number:
                          </label>
                          <input
                            type="text"
                            value={upiUtrInput}
                            onChange={(e) => setUpiUtrInput(e.target.value)}
                            placeholder="Enter 12-digit UTR / Transaction Ref ID from your UPI app"
                            className="w-full px-3.5 py-2.5 bg-white border border-blue-300 rounded-xl font-mono text-xs text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs"
                          />
                          <p className="text-[10px] text-blue-800">
                            Available in your GPay / PhonePe payment success screen.
                          </p>
                        </div>

                        {/* Customer Confirmation Button */}
                        <button
                          type="button"
                          onClick={() => handleConfirmCustomerPayment('upi', effectiveCoins, effectiveCentralUsed)}
                          disabled={isConfirmingPayment}
                          className="w-full py-3.5 px-4 bg-gradient-to-r from-blue-700 via-indigo-700 to-emerald-700 hover:from-blue-800 hover:to-emerald-800 text-white rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                        >
                          {isConfirmingPayment ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 text-emerald-300" />}
                          <span>I Have Completed UPI Payment (₹{dynamicPayable})</span>
                        </button>
                      </div>
                    )}

                    {/* PAYMENT OPTION B: CASH AT THE STORE */}
                    {selectedPaymentMode === 'cash' && (
                      <div className="p-4 bg-gradient-to-br from-emerald-50/70 to-teal-50/70 rounded-2xl border border-emerald-200 space-y-4 animate-in fade-in">
                        <div className="flex items-center gap-2">
                          <Banknote className="w-5 h-5 text-emerald-700" />
                          <h4 className="text-xs font-black text-emerald-900 uppercase tracking-wider">
                            Option B: Cash Payment at Store Counter
                          </h4>
                        </div>

                        <div className="bg-white p-4 rounded-xl border border-emerald-100 space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="text-xs text-gray-600 font-medium">Exact Cash to Hand Over:</span>
                            <span className="text-xl font-black text-emerald-800 font-mono">
                              ₹{dynamicPayable}
                            </span>
                          </div>

                          <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-950 space-y-1">
                            <p className="font-bold">Instructions for Customer:</p>
                            <p className="text-[11px] text-emerald-900">
                              Please hand <strong>₹{dynamicPayable}</strong> cash to the counter cashier. After paying, click the confirmation button below.
                            </p>
                          </div>
                        </div>

                        {/* Customer Confirmation Button */}
                        <button
                          type="button"
                          onClick={() => handleConfirmCustomerPayment('cash', effectiveCoins, effectiveCentralUsed)}
                          disabled={isConfirmingPayment}
                          className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-700 to-teal-800 hover:from-emerald-800 hover:to-teal-900 text-white rounded-xl text-xs font-black shadow-md flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                        >
                          {isConfirmingPayment ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 text-emerald-200" />}
                          <span>I Have Paid Cash (₹{dynamicPayable})</span>
                        </button>
                      </div>
                    )}
                      </>
                    )}
                  </div>
                );
              })()}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveBillModal(null)}
                  className="px-4 py-2 border border-gray-300 hover:bg-gray-100 text-gray-700 rounded-xl text-xs font-bold"
                >
                  Close Window
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 9: CELEBRATION RECEIPT MODAL (WHEN COMPLETED) */}
      {completedBillReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-darkbrown-950/75 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-cream-300 w-full max-w-md overflow-hidden animate-in zoom-in-95">
            <div className="bg-gradient-to-r from-emerald-800 to-emerald-950 text-white p-6 text-center space-y-2">
              <div className="w-14 h-14 rounded-full bg-white/20 text-white flex items-center justify-center mx-auto shadow-md">
                <CheckCircle2 className="w-8 h-8 text-emerald-300" />
              </div>
              <h3 className="text-xl font-black">Payment Confirmed!</h3>
              <p className="text-xs text-emerald-100">
                Receipt Issued &bull; MG Coins Deducted Atomically
              </p>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="bg-cream-50 p-4 rounded-2xl border border-cream-200 space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-500">Receipt Number:</span>
                  <span className="font-mono font-black text-darkbrown-900">
                    {completedBillReceipt.receiptNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Store Name:</span>
                  <span className="font-bold text-darkbrown-900">
                    {completedBillReceipt.partnerName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Bill Number:</span>
                  <span className="font-mono">{completedBillReceipt.billNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Original Bill:</span>
                  <span className="font-bold">₹{completedBillReceipt.billAmount}</span>
                </div>
                <div className="flex justify-between text-mgcoin-700 font-black">
                  <span>MG Coins Used:</span>
                  <span>-₹{completedBillReceipt.coinsToRedeem} ({completedBillReceipt.coinsToRedeem} Coins)</span>
                </div>
                <div className="flex justify-between text-emerald-800 font-black pt-2 border-t border-cream-300">
                  <span>Amount Paid:</span>
                  <span className="text-sm font-mono">₹{completedBillReceipt.payableAmount}</span>
                </div>
                <div className="flex justify-between text-gray-500">
                  <span>Payment Method:</span>
                  <span className="font-bold uppercase">{completedBillReceipt.paymentMethod || 'UPI'}</span>
                </div>
              </div>

              <button
                onClick={() => setCompletedBillReceipt(null)}
                className="w-full py-2.5 bg-magizh-800 hover:bg-magizh-900 text-white rounded-xl font-bold"
              >
                Close Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DIRECTORY VIEW MODE TABS: BROWSE STORES vs PURCHASE HISTORY */}
      <div className="flex items-center gap-2 border-b border-cream-200 pb-3">
        <button
          onClick={() => setDirectoryViewMode('shops')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
            directoryViewMode === 'shops'
              ? 'bg-magizh-900 text-white shadow-md'
              : 'bg-white text-gray-700 border border-cream-300 hover:bg-cream-50'
          }`}
        >
          <Store className="w-4 h-4 text-mgcoin-400" />
          <span>Browse Partner Stores ({filteredPartners.length})</span>
        </button>

        <button
          onClick={() => {
            setDirectoryViewMode('history');
            fetchPastBills();
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 ${
            directoryViewMode === 'history'
              ? 'bg-magizh-900 text-white shadow-md'
              : 'bg-white text-gray-700 border border-cream-300 hover:bg-cream-50'
          }`}
        >
          <Receipt className="w-4 h-4 text-mgcoin-400" />
          <span>My In-Store Purchase History ({pastBills.length})</span>
        </button>
      </div>

      {/* VIEW MODE 1: PARTNER SHOPS DIRECTORY */}
      {directoryViewMode === 'shops' ? (
        <div className="space-y-4">
          <div className="flex justify-between items-center px-1">
            <h2 className="text-sm font-extrabold text-darkbrown-900">
              Approved Stores Near You ({filteredPartners.length})
            </h2>
            <button
              onClick={onBackToShopping}
              className="text-xs font-bold text-magizh-800 hover:underline"
            >
              &larr; Return to Online Shopping
            </button>
          </div>

          {isLoadingPartners && partners.length === 0 ? (
            <div className="bg-white rounded-2xl border border-cream-300 p-8 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
              <span>Loading authorized partner stores...</span>
            </div>
          ) : filteredPartners.length === 0 ? (
            <div className="bg-white rounded-2xl border border-cream-300 p-8 text-center text-xs text-gray-500">
              No partner shops found matching your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredPartners.map((shop) => (
                <div
                  key={shop.id}
                  className="bg-white rounded-3xl border border-cream-300 hover:border-magizh-500/50 p-5 shadow-2xs hover:shadow-soft transition-all space-y-3 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-900 flex items-center justify-center font-bold shrink-0">
                          <Store className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="font-extrabold text-sm text-darkbrown-900 leading-tight">
                            {shop.shopName}
                          </h3>
                          <span className="font-mono text-[10px] text-gray-500 font-bold">
                            Partner ID: {shop.partnerCode}
                          </span>
                        </div>
                      </div>
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">
                        Approved Store
                      </span>
                    </div>

                    <p className="text-xs text-gray-600 mt-2 flex items-start gap-1.5">
                      <MapPin className="w-4 h-4 text-magizh-700 shrink-0 mt-0.5" />
                      <span>{shop.address}, {shop.district} - <strong>{shop.pinCode}</strong></span>
                    </p>

                    <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                      <span className="bg-mgcoin-50 text-mgcoin-800 border border-mgcoin-200 px-2 py-0.5 rounded-lg font-bold">
                        Redeem up to {shop.partnerRedemptionCapPercentage || 50}% Coins
                      </span>
                      <span className="bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-lg font-bold flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-amber-600" />
                        {shop.specialCoinBonusMultiplier || 1.5}x Coin Bonus
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-cream-200 flex items-center justify-between gap-3">
                    <div className="text-[11px] text-gray-500 flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-gray-400" />
                      <span>+91 {shop.mobile}</span>
                    </div>

                    {/* View Store Option (fetches live store images & resets carousel index) */}
                    <button
                      onClick={() => handleOpenStoreDetails(shop)}
                      className="px-4 py-2 bg-gradient-to-r from-magizh-800 to-magizh-900 hover:from-magizh-900 hover:to-black text-white rounded-xl text-xs font-black shadow-sm transition-all flex items-center gap-1.5"
                    >
                      <Store className="w-3.5 h-3.5 text-mgcoin-400" />
                      <span>View Store Details</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* VIEW MODE 2: CUSTOMER IN-STORE PURCHASE HISTORY */
        <div className="space-y-4">
          <div className="flex justify-between items-center px-1">
            <div>
              <h2 className="text-sm font-extrabold text-darkbrown-900 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-700" />
                <span>My In-Store Purchase History ({pastBills.length})</span>
              </h2>
              <p className="text-xs text-gray-500">
                Permanent ledger of all your completed in-store partner purchases and MG Coin savings.
              </p>
            </div>
            <button
              onClick={() => setDirectoryViewMode('shops')}
              className="text-xs font-bold text-magizh-800 hover:underline"
            >
              &larr; Back to Stores Directory
            </button>
          </div>

          {pastBills.length === 0 ? (
            <div className="bg-white rounded-3xl border border-cream-300 p-8 text-center text-xs text-gray-500 space-y-2">
              <Store className="w-10 h-10 text-gray-300 mx-auto" />
              <p className="font-bold text-darkbrown-900">No in-store purchases recorded yet</p>
              <p className="text-[11px]">When you shop at any Magizh Partner store, your verified bills and receipts will be permanently archived here.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pastBills.map((b) => (
                <div
                  key={b.id}
                  className="bg-white rounded-2xl border border-cream-300 p-4 shadow-2xs space-y-3 text-xs hover:border-emerald-300 transition-all"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 pb-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                        <Store className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-extrabold text-sm text-darkbrown-900 block">
                          {b.partnerName}
                        </span>
                        <span className="font-mono text-[11px] text-gray-500">
                          Bill #{b.billNumber} &bull; {new Date(b.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} at {new Date(b.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>

                    <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{b.receiptNumber || 'Verified Receipt'}</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-cream-50 p-3 rounded-xl border border-cream-200">
                    <div>
                      <span className="text-[10px] text-gray-500 block">Original Bill</span>
                      <span className="text-xs font-black text-darkbrown-900">₹{b.originalBillAmount || b.billAmount}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-mgcoin-700 block font-bold">Coins Redeemed</span>
                      <span className="text-xs font-black text-mgcoin-700">-{b.coinsToRedeem} MG Coins</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-emerald-700 block font-bold">Paid at Store</span>
                      <span className="text-sm font-black text-emerald-800">₹{b.payableAmount}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-500 block">Payment Mode</span>
                      <span className="text-xs font-black uppercase text-darkbrown-900">{b.paymentMethod || 'COUNTER'}</span>
                    </div>
                  </div>

                  <div className="flex justify-between items-center pt-1">
                    <span className="text-[11px] text-gray-500">
                      Payment verified and closed by cashier.
                    </span>
                    <button
                      onClick={() => setCompletedBillReceipt(b)}
                      className="px-4 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
                    >
                      <Receipt className="w-3.5 h-3.5 text-emerald-300" />
                      <span>View Store Receipt</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: VIEW STORE DETAILS MODAL */}
      {selectedStoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-darkbrown-950/75 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-cream-300 w-full max-w-lg overflow-hidden animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="bg-gradient-to-r from-magizh-900 via-magizh-800 to-darkbrown-900 text-white p-5 relative">
              <button
                onClick={() => setSelectedStoreModal(null)}
                className="absolute top-4 right-4 text-cream-200 hover:text-white p-1 rounded-full hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-mgcoin-400" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-mgcoin-300">
                  Authorized Partner Franchise Store
                </span>
              </div>
              <h3 className="text-xl font-black mt-1">{selectedStoreModal.shopName}</h3>
              <p className="text-xs text-cream-200">
                Partner Code: {selectedStoreModal.partnerCode} &bull; {selectedStoreModal.district}
              </p>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* Store Photo / Up-to-4 Uploaded Image Carousel (Correction 2: Real uploaded images only; hidden when empty!) */}
              {(() => {
                const realImages = Array.isArray(selectedStoreModal.storeImages)
                  ? selectedStoreModal.storeImages.filter((u) => typeof u === 'string' && u.trim().length > 0).slice(0, 4)
                  : [];
                if (realImages.length === 0) return null;
                const safeIdx = Math.min(activeStoreImageIdx, realImages.length - 1);
                return (
                  <div className="space-y-2" data-testid="partner-store-gallery">
                    <div className="relative rounded-2xl overflow-hidden bg-neutral-950 h-52 sm:h-60 w-full border border-cream-300 shadow-md group">
                      <button
                        type="button"
                        data-testid="partner-store-main-image-btn"
                        onClick={() => openFullscreenViewer(realImages, safeIdx, selectedStoreModal.shopName)}
                        className="w-full h-full flex items-center justify-center cursor-zoom-in focus:outline-none"
                        title="Click to inspect full-screen with zoom"
                      >
                        <img
                          src={realImages[safeIdx]}
                          alt={`${selectedStoreModal.shopName} Photo ${safeIdx + 1}`}
                          className="w-full h-full object-contain"
                          decoding="async"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => openFullscreenViewer(realImages, safeIdx, selectedStoreModal.shopName)}
                        className="absolute bottom-2.5 right-2.5 bg-black/75 hover:bg-black/90 backdrop-blur-md text-white text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1 shadow-md cursor-pointer"
                      >
                        <Maximize2 className="w-3 h-3 text-amber-300" />
                        <span>Full Screen &amp; Zoom</span>
                      </button>
                      <div className="absolute top-2.5 right-2.5 bg-black/70 backdrop-blur-md text-white text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-md pointer-events-none">
                        <ImageIcon className="w-3 h-3 text-amber-300" />
                        <span>{safeIdx + 1} / {realImages.length}</span>
                      </div>
                      {realImages.length > 1 && (
                        <>
                          <button
                            type="button"
                            aria-label="Previous store photo"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveStoreImageIdx((safeIdx - 1 + realImages.length) % realImages.length);
                            }}
                            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center shadow-md"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label="Next store photo"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveStoreImageIdx((safeIdx + 1) % realImages.length);
                            }}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center shadow-md"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>

                    {/* Thumbnails row (Up to 4 real uploaded images — tap selects, tap again opens full-screen) */}
                    {realImages.length > 1 && (
                      <div className="grid grid-cols-4 gap-2">
                        {realImages.map((imgUrl, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              if (safeIdx === idx) {
                                openFullscreenViewer(realImages, idx, selectedStoreModal.shopName);
                              } else {
                                setActiveStoreImageIdx(idx);
                              }
                            }}
                            className={`relative h-14 rounded-xl overflow-hidden border-2 bg-neutral-950 transition-all cursor-pointer ${
                              safeIdx === idx
                                ? 'border-emerald-600 ring-2 ring-emerald-300 shadow-sm'
                                : 'border-cream-300 opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={imgUrl}
                              alt={`Store Photo ${idx + 1}`}
                              className="w-full h-full object-contain"
                              loading="lazy"
                              decoding="async"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Store Address & Contact */}
              <div className="bg-cream-50 p-4 rounded-2xl border border-cream-200 space-y-2.5">
                <div className="flex items-start gap-2 text-darkbrown-900">
                  <MapPin className="w-4 h-4 text-magizh-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">Store Location &amp; Address:</span>
                    <p className="text-gray-600 mt-0.5 leading-relaxed">
                      {selectedStoreModal.address}, {selectedStoreModal.district} - <strong>{selectedStoreModal.pinCode}</strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-cream-200">
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-emerald-700" />
                    <span className="font-bold text-darkbrown-900">+91 {selectedStoreModal.mobile}</span>
                  </div>
                  <a
                    href={`tel:+91${selectedStoreModal.mobile}`}
                    className="px-3 py-1 bg-emerald-800 text-white rounded-lg text-[11px] font-bold hover:bg-emerald-900"
                  >
                    Call Store
                  </a>
                </div>
              </div>

              {/* MG Coin Privilege Info */}
              <div className="bg-gradient-to-br from-mgcoin-50 to-amber-50 p-4 rounded-2xl border border-mgcoin-200 space-y-2">
                <h4 className="font-black text-darkbrown-900 uppercase text-[11px] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-mgcoin-600" />
                  <span>MG Coin Benefits at this Store:</span>
                </h4>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="bg-white p-2.5 rounded-xl border border-mgcoin-200">
                    <span className="text-gray-500 block text-[10px]">Redemption Cap</span>
                    <span className="font-black text-mgcoin-900 text-sm">Up to {selectedStoreModal.partnerRedemptionCapPercentage || 50}%</span>
                    <span className="text-[9px] text-gray-500 block">Use MG Coins for up to half bill</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-mgcoin-200">
                    <span className="text-gray-500 block text-[10px]">Bonus Multiplier</span>
                    <span className="font-black text-amber-900 text-sm">{selectedStoreModal.specialCoinBonusMultiplier || 1.5}x Multiplier</span>
                    <span className="text-[9px] text-gray-500 block">Earn extra coins on visits</span>
                  </div>
                </div>
              </div>

              {/* In-Store Available Items / Highlights */}
              <div className="border border-cream-200 p-3.5 rounded-2xl space-y-1.5">
                <span className="font-bold text-darkbrown-900 block text-[11px]">In-Store Products &amp; Offerings:</span>
                <div className="flex flex-wrap gap-1.5">
                  {['Pure Stone-Ground Podi', 'Cold-Pressed Groundnut Oil', 'Foxtail Millet Noodles', 'A2 Desi Cow Ghee', 'Traditional Palm Jaggery', 'Native Health Mixes'].map((item, idx) => (
                    <span key={idx} className="bg-cream-100 text-darkbrown-800 text-[10px] font-medium px-2 py-0.5 rounded-md">
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedStoreModal(null)}
                  className="w-full py-2.5 bg-magizh-900 hover:bg-black text-white font-bold rounded-xl text-xs"
                >
                  Close Store Details
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CORRECTION #13: FULL-SCREEN PARTNER STORE IMAGE VIEWER WITH PINCH-TO-ZOOM & NAVIGATION */}
      {fullscreenLightbox && (
        <div
          data-testid="partner-store-fullscreen-viewer"
          className="fixed inset-0 z-[100] bg-black/95 flex flex-col select-none animate-in fade-in"
          role="dialog"
          aria-modal="true"
          aria-label={`${fullscreenLightbox.storeName} Full-Screen Image Viewer`}
        >
          {/* Top Bar: Store Name, Counter, Zoom Controls & Close */}
          <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 bg-black/80 border-b border-white/10 text-white shrink-0">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black truncate">{fullscreenLightbox.storeName}</div>
              <div className="text-[10px] text-gray-300 font-mono">
                Photo {fullscreenLightbox.index + 1} of {fullscreenLightbox.images.length} &bull; Zoom {Math.round(viewerZoom * 100)}%
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() =>
                  setViewerZoom((z) => {
                    const next = Math.max(1, Math.round((z - 0.5) * 100) / 100);
                    if (next === 1) setViewerPan({ x: 0, y: 0 });
                    return next;
                  })
                }
                disabled={viewerZoom <= 1}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white disabled:opacity-35"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Reset zoom"
                onClick={() => {
                  setViewerZoom(1);
                  setViewerPan({ x: 0, y: 0 });
                }}
                className="px-2 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-mono font-bold"
              >
                <RotateCcw className="w-3.5 h-3.5 inline mr-1" />
                {Math.round(viewerZoom * 100)}%
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setViewerZoom((z) => Math.min(4, Math.round((z + 0.5) * 100) / 100))}
                disabled={viewerZoom >= 4}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white disabled:opacity-35"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="partner-fullscreen-close"
                aria-label="Close full-screen viewer"
                onClick={() => setFullscreenLightbox(null)}
                className="p-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white ml-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Main Interactive Zoom / Pinch / Pan Viewport */}
          <div
            className="flex-1 relative overflow-hidden flex items-center justify-center touch-none"
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchStartDistRef.current = Math.hypot(dx, dy);
                pinchStartZoomRef.current = viewerZoom;
                dragStartRef.current = null;
                swipeStartXRef.current = null;
              } else if (e.touches.length === 1) {
                const now = Date.now();
                if (now - lastTapTimeRef.current < 280) {
                  // Double-tap to toggle 1x <-> 2.2x zoom on mobile
                  if (viewerZoom > 1) {
                    setViewerZoom(1);
                    setViewerPan({ x: 0, y: 0 });
                  } else {
                    setViewerZoom(2.2);
                  }
                  lastTapTimeRef.current = 0;
                  return;
                }
                lastTapTimeRef.current = now;
                if (viewerZoom > 1) {
                  dragStartRef.current = {
                    x: e.touches[0].clientX,
                    y: e.touches[0].clientY,
                    panX: viewerPan.x,
                    panY: viewerPan.y,
                  };
                } else {
                  swipeStartXRef.current = e.touches[0].clientX;
                }
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchStartDistRef.current) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                const nextZoom = Math.min(4, Math.max(1, Math.round((pinchStartZoomRef.current * (dist / pinchStartDistRef.current)) * 100) / 100));
                setViewerZoom(nextZoom);
                if (nextZoom === 1) setViewerPan({ x: 0, y: 0 });
              } else if (e.touches.length === 1 && dragStartRef.current && viewerZoom > 1) {
                const dx = e.touches[0].clientX - dragStartRef.current.x;
                const dy = e.touches[0].clientY - dragStartRef.current.y;
                setViewerPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
              }
            }}
            onTouchEnd={(e) => {
              if (e.touches.length < 2) {
                pinchStartDistRef.current = null;
              }
              if (e.touches.length === 0) {
                if (swipeStartXRef.current !== null && viewerZoom === 1 && e.changedTouches.length > 0) {
                  const deltaX = e.changedTouches[0].clientX - swipeStartXRef.current;
                  if (Math.abs(deltaX) > 48) {
                    navigateFullscreen(deltaX < 0 ? 1 : -1);
                  }
                }
                swipeStartXRef.current = null;
                dragStartRef.current = null;
              }
            }}
            onMouseDown={(e) => {
              if (viewerZoom > 1) {
                dragStartRef.current = { x: e.clientX, y: e.clientY, panX: viewerPan.x, panY: viewerPan.y };
              }
            }}
            onMouseMove={(e) => {
              if (dragStartRef.current && viewerZoom > 1) {
                setViewerPan({
                  x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
                  y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
                });
              }
            }}
            onMouseUp={() => {
              dragStartRef.current = null;
            }}
            onMouseLeave={() => {
              dragStartRef.current = null;
            }}
            onWheel={(e) => {
              const delta = e.deltaY < 0 ? 0.25 : -0.25;
              setViewerZoom((z) => {
                const next = Math.min(4, Math.max(1, Math.round((z + delta) * 100) / 100));
                if (next === 1) setViewerPan({ x: 0, y: 0 });
                return next;
              });
            }}
          >
            <img
              src={fullscreenLightbox.images[fullscreenLightbox.index]}
              alt={`${fullscreenLightbox.storeName} Full Image ${fullscreenLightbox.index + 1}`}
              draggable={false}
              style={{
                transform: `translate3d(${viewerPan.x}px, ${viewerPan.y}px, 0) scale(${viewerZoom})`,
                transition: dragStartRef.current || pinchStartDistRef.current ? 'none' : 'transform 120ms ease-out',
              }}
              className="max-w-full max-h-full object-contain pointer-events-none"
            />

            {fullscreenLightbox.images.length > 1 && (
              <>
                <button
                  type="button"
                  data-testid="partner-fullscreen-prev"
                  aria-label="Previous image"
                  onClick={() => navigateFullscreen(-1)}
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/70 hover:bg-black/90 text-white border border-white/20 flex items-center justify-center shadow-lg"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  data-testid="partner-fullscreen-next"
                  aria-label="Next image"
                  onClick={() => navigateFullscreen(1)}
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/70 hover:bg-black/90 text-white border border-white/20 flex items-center justify-center shadow-lg"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {/* Bottom Strip: Thumbnails & Mobile Pinch Hint */}
          <div className="px-3 py-2.5 bg-black/85 border-t border-white/10 shrink-0 space-y-2">
            {fullscreenLightbox.images.length > 1 && (
              <div className="flex items-center justify-center gap-2 overflow-x-auto">
                {fullscreenLightbox.images.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setFullscreenLightbox((prev) => (prev ? { ...prev, index: idx } : prev));
                      setActiveStoreImageIdx(idx);
                      setViewerZoom(1);
                      setViewerPan({ x: 0, y: 0 });
                    }}
                    className={`w-14 h-12 rounded-lg overflow-hidden border-2 bg-neutral-900 shrink-0 ${
                      idx === fullscreenLightbox.index ? 'border-amber-400 ring-2 ring-amber-400/50' : 'border-white/25 opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt={`Thumb ${idx + 1}`} className="w-full h-full object-contain" />
                  </button>
                ))}
              </div>
            )}
            <p className="text-center text-[10px] text-gray-400">
              Pinch or double-tap to zoom on mobile &bull; Drag to pan when zoomed &bull; Swipe or use arrows for next photo
            </p>
          </div>
        </div>
      )}
    </div>
  );
};