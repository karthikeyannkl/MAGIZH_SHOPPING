import React, { useState, useEffect } from 'react';
import {
  Store,
  Package,
  TrendingUp,
  Coins,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  Plus,
  Edit2,
  DollarSign,
  UserCheck,
  Receipt,
  Search,
  Printer,
  X,
  CreditCard,
  QrCode,
  Sparkles,
  LogOut,
  Loader2,
  XCircle,
  Phone,
  MapPin,
  Calendar,
  Layers,
  Settings,
  FileText,
  BadgeCheck,
  Send,
  AlertCircle,
  Menu,
  Upload,
  Trash2,
  Image as ImageIcon,
  Save,
  Wallet,
  Building2,
} from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import { PartnerShop, Order, Product, User, PartnerLocalTransaction, PartnerBill } from '../../types';
import { PartnerSidebar, PartnerTab } from './PartnerSidebar';

export const PartnerDashboard: React.FC = () => {
  // Safe resolution of partner user and shop
  const partnerUser: User | null = StorageService.getPartnerUser();
  const currentUser: User = partnerUser || StorageService.getCurrentUser();

  const resolveInitialPartner = (): PartnerShop => {
    const active = StorageService.getActivePartner();
    if (active && active.id) return active;

    const partners = StorageService.getPartners();
    if (partnerUser) {
      const match = partners.find(
        (p) => p.id === partnerUser.id || p.mobile === partnerUser.mobile || p.partnerCode === partnerUser.customerCode
      );
      if (match) return match;
    }
    if (partners && partners.length > 0) return partners[0];

    return {
      id: 'ptr-1',
      shopName: 'Kovai Natural Organics & Millet Hub',
      ownerName: 'Muthusamy R',
      mobile: '9843210987',
      email: 'kovaiorganics@magizh.in',
      partnerCode: 'MAG-PTR-101',
      district: 'Coimbatore',
      city: 'Coimbatore',
      pinCode: '641002',
      address: 'Plot 12, West Sambandam Road, RS Puram, Coimbatore',
      merchantUpiId: 'magizhcafee-3@okhdfcbank',
      storeCategory: 'Cold Press & Millets',
      status: 'approved',
      commissionRate: 8,
      specialCoinBonusMultiplier: 1.5,
      partnerRedemptionCapPercentage: 50,
      createdAt: '2026-01-15T10:00:00Z',
      totalSales: 48250,
      totalOrders: 32,
      totalCommissionPaid: 3860,
      unsettledAmount: 4200,
    };
  };

  const [activePartner, setActivePartner] = useState<PartnerShop>(resolveInitialPartner);
  const [orders, setOrders] = useState<Order[]>(StorageService.getOrders());
  const [products, setProducts] = useState<Product[]>(StorageService.getProducts());
  const [localTxs, setLocalTxs] = useState<PartnerLocalTransaction[]>(
    StorageService.getPartnerLocalTransactions(activePartner?.id || 'ptr-1')
  );

  type TabType = PartnerTab;
  const [activeTab, setActiveTab] = useState<PartnerTab>('overview');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));

  // Server-backed bills state
  const [serverBills, setServerBills] = useState<PartnerBill[]>([]);
  const [isLoadingBills, setIsLoadingBills] = useState(false);
  const [approvingBillId, setApprovingBillId] = useState<string | null>(null);
  const [rejectingBillId, setRejectingBillId] = useState<string | null>(null);
  const [confirmingPaymentId, setConfirmingPaymentId] = useState<string | null>(null);

  // Customer Search & POS Billing State (Sections 4 & 5)
  const [searchPhoneInput, setSearchPhoneInput] = useState('');
  const [standalonePhone, setStandalonePhone] = useState('');
  const [searchedCustomer, setSearchedCustomer] = useState<any | null>(null);
  const [standaloneCustomer, setStandaloneCustomer] = useState<any | null>(null);
  const [isSearchingCustomer, setIsSearchingCustomer] = useState(false);
  const [standaloneLoading, setStandaloneLoading] = useState(false);
  const [customerSearchError, setCustomerSearchError] = useState<string | null>(null);
  const [standaloneError, setStandaloneError] = useState<string | null>(null);

  // Bill creation form fields
  const [billingAmount, setBillingAmount] = useState<number>(200);
  const [billingSummary, setBillingSummary] = useState('In-Store Natural Groceries & Millets');
  const [isCreatingBill, setIsCreatingBill] = useState(false);
  const [billCreationError, setBillCreationError] = useState<string | null>(null);

  // In-Store Billing POS Modal State (for legacy test compatibility)
  const [isBillingModalOpen, setIsBillingModalOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);
  const [posCustomerPhone, setPosCustomerPhone] = useState('9876543210');
  const [posCustomer, setPosCustomer] = useState<any | null>(null);
  const [posCustomerCoins, setPosCustomerCoins] = useState<number>(0);
  const [posBillAmount, setPosBillAmount] = useState<number>(600);
  const [posCoinsToRedeem, setPosCoinsToRedeem] = useState<number>(200);
  const [posSummary, setPosSummary] = useState('Native Cold-Pressed Gingelly Oil (1L), Karuppu Kavuni Millet (1kg)');
  const [posError, setPosError] = useState<string | null>(null);
  const [isLookingUpCustomer, setIsLookingUpCustomer] = useState(false);
  const [customerLookupError, setCustomerLookupError] = useState<string | null>(null);
  const [isSubmittingBill, setIsSubmittingBill] = useState(false);

  // Store Settings & Partner Business Configuration State (Correction 3)
  const [upiInput, setUpiInput] = useState(activePartner?.merchantUpiId || 'magizhcafee-3@okhdfcbank');
  const [commissionRateInput, setCommissionRateInput] = useState<number>(activePartner?.commissionRate ?? 8);
  const [discountCapInput, setDiscountCapInput] = useState<number>(activePartner?.partnerRedemptionCapPercentage ?? 50);
  const [bonusMultiplierInput, setBonusMultiplierInput] = useState<number>(activePartner?.specialCoinBonusMultiplier ?? 1.5);
  const [offerStartDateInput, setOfferStartDateInput] = useState<string>(activePartner?.partnerOfferStartDate || '');
  const [offerEndDateInput, setOfferEndDateInput] = useState<string>(activePartner?.partnerOfferEndDate || '');
  const [eligibilityRulesInput, setEligibilityRulesInput] = useState<string>(activePartner?.partnerEligibilityRules || '');
  const [storeCategoryInput, setStoreCategoryInput] = useState(activePartner?.storeCategory || 'Organic Groceries');
  const [shopNameInput, setShopNameInput] = useState(activePartner?.shopName || 'Kovai Natural Organics & Millet Hub');
  const [shopAddressInput, setShopAddressInput] = useState(activePartner?.address || '');
  const [bankAccountHolderInput, setBankAccountHolderInput] = useState(activePartner?.bankAccountHolder || activePartner?.ownerName || '');
  const [bankNameInput, setBankNameInput] = useState(activePartner?.bankName || '');
  const [bankAccountNumberInput, setBankAccountNumberInput] = useState(activePartner?.bankAccountNumber || '');
  const [bankIfscCodeInput, setBankIfscCodeInput] = useState(activePartner?.bankIfscCode || '');
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsSuccess, setSettingsSuccess] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  // Correction #9: Separate Partner Receivable Wallet & Withdrawal Request State
  const [receivablesData, setReceivablesData] = useState<any | null>(null);
  const [isLoadingReceivables, setIsLoadingReceivables] = useState(false);
  const [wdAmountInput, setWdAmountInput] = useState<string>('');
  const [wdPayoutMethod, setWdPayoutMethod] = useState<'UPI' | 'BANK'>('UPI');
  const [wdUpiInput, setWdUpiInput] = useState<string>(activePartner?.merchantUpiId || '');
  const [wdHolderInput, setWdHolderInput] = useState<string>(activePartner?.bankAccountHolder || activePartner?.ownerName || '');
  const [wdBankInput, setWdBankInput] = useState<string>(activePartner?.bankName || '');
  const [wdAccInput, setWdAccInput] = useState<string>(activePartner?.bankAccountNumber || '');
  const [wdIfscInput, setWdIfscInput] = useState<string>(activePartner?.bankIfscCode || '');
  const [isSubmittingWd, setIsSubmittingWd] = useState(false);
  const [wdFeedback, setWdFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const getPartnerAuthHeaders = () => {
    const token = StorageService.getPartnerToken() || StorageService.getAdminToken() || '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  // Store Showcase Images (Up to 4 images with preview, replace, delete)
  const [storeImages, setStoreImages] = useState<string[]>(() => {
    return Array.isArray(activePartner?.storeImages) ? activePartner.storeImages.slice(0, 4) : [];
  });
  const [isSavingImages, setIsSavingImages] = useState(false);
  const [imageNotice, setImageNotice] = useState<string | null>(null);

  const handleStoreImageUpload = (slotIndex: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      alert('Image file size exceeds 8 MB. Please select a smaller photo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxDim = 1200;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.88);
          setStoreImages((prev) => {
            const next = [...prev];
            next[slotIndex] = compressedDataUrl;
            return next.slice(0, 4);
          });
        }
      };
      img.src = loadEvent.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveStoreImage = (index: number) => {
    setStoreImages((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next;
    });
  };

  const handleSaveStoreImagesNow = async () => {
    if (!activePartner || !activePartner.id) return;
    setIsSavingImages(true);
    setImageNotice(null);
    try {
      const res = await fetch(`/api/partners/${encodeURIComponent(activePartner.id)}/store-images`, {
        method: 'POST',
        headers: getPartnerAuthHeaders(),
        body: JSON.stringify({ images: storeImages }),
      });
      const data = await res.json();
      if (data.success) {
        setActivePartner(data.partner);
        StorageService.setActivePartner(data.partner);
        setImageNotice('Store showcase images updated & saved to database successfully!');
        setTimeout(() => setImageNotice(null), 4000);
      } else {
        alert(data.error || 'Failed to save store images.');
      }
    } catch (err: any) {
      alert(err.message || 'Network error saving store images.');
    } finally {
      setIsSavingImages(false);
    }
  };

  // History Filter
  const [historyFilter, setHistoryFilter] = useState<'all' | 'completed' | 'pending' | 'cancelled' | 'upi' | 'cash'>('all');

  // Load authoritative bills for this partner from server
  const loadServerBills = () => {
    if (!activePartner || !activePartner.id) return;
    setIsLoadingBills(true);
    fetch(`/api/partners/${encodeURIComponent(activePartner.id)}/bills`)
      .then((r) => r.json())
      .then((data) => {
        setIsLoadingBills(false);
        if (data.success && Array.isArray(data.bills)) {
          setServerBills(data.bills);
        }
      })
      .catch(() => setIsLoadingBills(false));
  };

  // Load separate Partner Receivable Wallet balances, credit ledger & withdrawal history (Correction #9)
  const loadPartnerReceivables = async () => {
    if (!activePartner || !activePartner.id) return;
    setIsLoadingReceivables(true);
    try {
      const res = await fetch(`/api/partners/${encodeURIComponent(activePartner.id)}/receivables?_t=${Date.now()}`, {
        headers: getPartnerAuthHeaders(),
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setReceivablesData(data);
        if (data.registeredPayoutDetails) {
          setWdUpiInput((prev) => prev || data.registeredPayoutDetails.merchantUpiId || '');
          setWdHolderInput((prev) => prev || data.registeredPayoutDetails.bankAccountHolder || activePartner.ownerName || '');
          setWdBankInput((prev) => prev || data.registeredPayoutDetails.bankName || '');
          setWdAccInput((prev) => prev || data.registeredPayoutDetails.bankAccountNumber || '');
          setWdIfscInput((prev) => prev || data.registeredPayoutDetails.bankIfscCode || '');
        }
      }
    } catch {
      // ignore network error
    } finally {
      setIsLoadingReceivables(false);
    }
  };

  const handleSubmitPartnerWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWdFeedback(null);
    const amt = Number(wdAmountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      setWdFeedback({ ok: false, text: 'Please enter a valid withdrawal amount greater than ₹0.' });
      return;
    }
    setIsSubmittingWd(true);
    try {
      const res = await fetch(`/api/partners/${encodeURIComponent(activePartner.id)}/receivables/withdraw`, {
        method: 'POST',
        headers: getPartnerAuthHeaders(),
        body: JSON.stringify({
          amount: amt,
          payoutMethod: wdPayoutMethod,
          upiId: wdUpiInput.trim(),
          accountHolderName: wdHolderInput.trim(),
          bankName: wdBankInput.trim(),
          accountNumber: wdAccInput.trim(),
          ifscCode: wdIfscInput.trim().toUpperCase(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setWdFeedback({ ok: false, text: data.error || 'Could not submit withdrawal request.' });
      } else {
        setWdFeedback({ ok: true, text: data.message || 'Withdrawal request submitted for Admin approval.' });
        setWdAmountInput('');
        await loadPartnerReceivables();
      }
    } catch (err: any) {
      setWdFeedback({ ok: false, text: err?.message || 'Network error submitting withdrawal request.' });
    } finally {
      setIsSubmittingWd(false);
    }
  };

  // Sync partner data, bills and receivable wallet
  useEffect(() => {
    loadServerBills();
    loadPartnerReceivables();
  }, [activePartner.id]);

  // Sync partner identity from backend on mount
  useEffect(() => {
    fetch('/api/partners')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.partners) && d.partners.length > 0) {
          const pUser = StorageService.getPartnerUser();
          if (pUser) {
            const match = d.partners.find(
              (p: any) => p.id === pUser.id || p.mobile === pUser.mobile || p.partnerCode === pUser.customerCode
            );
            if (match) {
              setActivePartner(match);
              StorageService.setActivePartner(match);
              setUpiInput(match.merchantUpiId || 'magizhcafee-3@okhdfcbank');
              setCommissionRateInput(match.commissionRate ?? 8);
              setDiscountCapInput(match.partnerRedemptionCapPercentage ?? 50);
              setBonusMultiplierInput(match.specialCoinBonusMultiplier ?? 1.5);
              setOfferStartDateInput(match.partnerOfferStartDate || '');
              setOfferEndDateInput(match.partnerOfferEndDate || '');
              setEligibilityRulesInput(match.partnerEligibilityRules || '');
              setStoreCategoryInput(match.storeCategory || 'Organic Groceries');
              setBankAccountHolderInput(match.bankAccountHolder || match.ownerName || '');
              setBankNameInput(match.bankName || '');
              setBankAccountNumberInput(match.bankAccountNumber || '');
              setBankIfscCodeInput(match.bankIfscCode || '');
              if (Array.isArray(match.storeImages)) {
                setStoreImages(match.storeImages.slice(0, 4));
              }
            }
          }
        }
      })
      .catch(() => {});
  }, []);

  // Storage event subscriptions
  useEffect(() => {
    const unsub = subscribe('partnersChanged', (updatedPartners: PartnerShop[]) => {
      const current = updatedPartners.find((p) => p.id === activePartner.id) || updatedPartners[0];
      if (current) setActivePartner(current);
    });
    const unsubOrders = subscribe('ordersChanged', (updatedOrders: Order[]) => {
      setOrders(updatedOrders);
    });
    const unsubTxs = subscribe('partnerLocalTransactionsChanged', () => {
      setLocalTxs(StorageService.getPartnerLocalTransactions(activePartner.id));
    });

    return () => {
      unsub();
      unsubOrders();
      unsubTxs();
    };
  }, [activePartner.id]);

  // Customer search by mobile number (Section 4)
  const handleCustomerSearch = async (phoneToLookup?: string) => {
    const raw = phoneToLookup !== undefined ? phoneToLookup : searchPhoneInput;
    const cleaned = String(raw || '').trim();
    const isMobile = /^\d{10}$/.test(cleaned);
    const isMemberId = /^MG\d{5}$/i.test(cleaned);
    if (!isMobile && !isMemberId) {
      setCustomerSearchError('Please enter a valid 10-digit customer mobile number or MG Member ID (e.g. MG90228).');
      setSearchedCustomer(null);
      return;
    }

    setIsSearchingCustomer(true);
    setCustomerSearchError(null);

    try {
      const res = await fetch(`/api/partners/customer-lookup?query=${encodeURIComponent(cleaned)}&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setCustomerSearchError(data.error || 'No registered Magizh customer found with this mobile number.');
        setSearchedCustomer(null);
      } else {
        setSearchedCustomer(data.customer);
      }
    } catch (err: any) {
      setCustomerSearchError(err.message || 'Network error looking up customer.');
    } finally {
      setIsSearchingCustomer(false);
    }
  };

  // Standalone lookup handler (Issue 4 test compatibility)
  const handleStandaloneLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = standalonePhone.trim();
    if (cleaned.length < 10) {
      setStandaloneError('Please enter a valid 10-digit mobile number.');
      setStandaloneCustomer(null);
      return;
    }
    setStandaloneLoading(true);
    setStandaloneError(null);
    try {
      const res = await fetch(`/api/partners/customer-lookup?mobile=${encodeURIComponent(cleaned)}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        setStandaloneError(data.error || 'No customer found with this mobile number.');
        setStandaloneCustomer(null);
      } else {
        setStandaloneCustomer(data.customer);
        setSearchedCustomer(data.customer);
        setSearchPhoneInput(cleaned);
      }
    } catch (err: any) {
      setStandaloneError(err.message || 'Error looking up customer.');
    } finally {
      setStandaloneLoading(false);
    }
  };

  // Modal legacy customer lookup
  const handleLookupCustomer = async () => {
    const cleaned = posCustomerPhone.trim();
    if (cleaned.length < 10) {
      setCustomerLookupError('Please enter a 10-digit mobile number.');
      return;
    }
    setIsLookingUpCustomer(true);
    setCustomerLookupError(null);
    try {
      const res = await fetch(`/api/partners/customer-lookup?mobile=${encodeURIComponent(cleaned)}`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        setCustomerLookupError(data.error || 'No Magizh customer account found with this mobile number.');
        setPosCustomer(null);
        setPosCustomerCoins(0);
      } else {
        setPosCustomer(data.customer);
        setPosCustomerCoins(data.customer.coinBalance || 0);
      }
    } catch (err: any) {
      setCustomerLookupError(err.message || 'Error looking up customer.');
    } finally {
      setIsLookingUpCustomer(false);
    }
  };

  // Billing calculation formula (Section 5)
  // Store Coin Discount Percentage (0% to 50% max)
  const storeDiscountPercentage = Math.min(50, Math.max(0, activePartner.partnerRedemptionCapPercentage ?? 50));
  const partnerCapPercent = storeDiscountPercentage; // For test compatibility

  const billAmountNum = Math.max(0, Number(billingAmount) || 0);
  const eligibleCoinsRaw = Math.floor((billAmountNum * storeDiscountPercentage) / 100);
  const availableCustomerCoins = searchedCustomer ? Number(searchedCustomer.coinBalance || 0) : 0;
  const actualCoinsToRedeem = Math.min(eligibleCoinsRaw, availableCustomerCoins);
  const remainingPayableAmount = Math.max(0, billAmountNum - actualCoinsToRedeem);

  // Send in-store payment request to customer app (Section 6)
  const handleCreateBillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBillCreationError(null);

    if (!searchedCustomer) {
      setBillCreationError('Please search and select a verified customer first.');
      return;
    }
    if (billAmountNum <= 0) {
      setBillCreationError('Bill amount must be greater than zero.');
      return;
    }

    setIsCreatingBill(true);

    try {
      const res = await fetch('/api/partners/bills/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerId: activePartner.id,
          customerId: searchedCustomer.id,
          memberId: searchedCustomer.memberId || undefined,
          customerPhone: searchedCustomer.mobile,
          customerMobile: searchedCustomer.mobile,
          customerName: searchedCustomer.name,
          billSummary: billingSummary.trim() || 'In-store merchandise bill',
          billAmount: billAmountNum,
          coinsToRedeem: actualCoinsToRedeem,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setBillCreationError(data.error || 'Failed to generate customer bill.');
      } else {
        setStatusNotice(
          `Bill #${data.bill.billNumber} created! Request sent to ${searchedCustomer.name}'s Magizh Shopping App.`
        );
        loadServerBills();
        setActiveTab('pending');
        // Reset form
        setSearchPhoneInput('');
        setSearchedCustomer(null);
        setBillingAmount(200);
        setTimeout(() => setStatusNotice(null), 5000);
      }
    } catch (err: any) {
      setBillCreationError(err.message || 'Network error creating bill.');
    } finally {
      setIsCreatingBill(false);
    }
  };

  // Partner Approves Payment Received (Sections 8 & 9)
  const handlePartnerApproveBill = async (billId: string, notes: string = '') => {
    setApprovingBillId(billId);
    try {
      const res = await fetch(`/api/partners/bills/${billId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerId: activePartner.id,
          notes: notes || 'Payment verified in person by store partner',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to approve bill.');
      } else {
        setStatusNotice(
          data.message ||
            `Payment Confirmed for Bill #${data.bill.billNumber}! Receipt #${data.bill.receiptNumber} issued & ${data.bill.coinsToRedeem} MG Coins deducted.`
        );
        loadServerBills();
        loadPartnerReceivables();
        setTimeout(() => setStatusNotice(null), 5000);
      }
    } catch (err: any) {
      alert(err.message || 'Network error approving bill.');
    } finally {
      setApprovingBillId(null);
    }
  };

  // Partner cancels bill
  const handleCancelBill = async (billId: string) => {
    if (!window.confirm('Are you sure you want to cancel this bill? Any reserved coins will be released.')) return;
    try {
      const res = await fetch(`/api/partners/bills/${billId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partnerId: activePartner.id, reason: 'Cancelled by partner in store POS' }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to cancel bill.');
      } else {
        setStatusNotice(`Bill #${data.bill.billNumber} was cancelled. Zero coins were deducted.`);
        loadServerBills();
        setTimeout(() => setStatusNotice(null), 4000);
      }
    } catch (err: any) {
      alert(err.message || 'Network error cancelling bill.');
    }
  };

  // Partner rejects / disputes bill
  const handlePartnerRejectBill = async (billId: string) => {
    const reason = prompt('Please enter rejection or dispute reason (e.g. Cash not received in drawer / Invalid UPI UTR):');
    if (reason === null) return;
    setRejectingBillId(billId);
    try {
      const res = await fetch(`/api/partners/bills/${billId}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerId: activePartner.id,
          reason: reason.trim() || 'Payment not received in store counter',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to reject/dispute bill.');
      } else {
        setStatusNotice(`Bill #${data.bill.billNumber} was rejected/disputed. Zero customer coins deducted.`);
        loadServerBills();
        setTimeout(() => setStatusNotice(null), 4000);
      }
    } catch (err: any) {
      alert(err.message || 'Network error rejecting bill.');
    } finally {
      setRejectingBillId(null);
    }
  };

  // Confirm payment received (dual support for admin workflow test)
  const handleConfirmPaymentReceived = async (billId: string) => {
    setConfirmingPaymentId(billId);
    try {
      const res = await fetch(`/api/partners/bills/${billId}/confirm-payment-received`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partnerId: activePartner.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || 'Failed to confirm payment received.');
      } else {
        setStatusNotice(`Payment received for Bill #${data.bill.billNumber}! Submitted for Admin verification.`);
        loadServerBills();
        setTimeout(() => setStatusNotice(null), 4000);
      }
    } catch (err: any) {
      alert(err.message || 'Network error.');
    } finally {
      setConfirmingPaymentId(null);
    }
  };

  // Save Partner Store Settings & Business Configuration (Correction 3)
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsError(null);
    setSettingsSuccess(null);

    const upi = upiInput.trim();
    const upiRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
    if (!upiRegex.test(upi)) {
      setSettingsError('Please enter exactly ONE valid UPI ID (e.g. yourshop@okhdfcbank or 9843210987@okaxis).');
      return;
    }

    const commissionRate = Number(commissionRateInput);
    if (isNaN(commissionRate) || commissionRate < 0 || commissionRate > 50) {
      setSettingsError('Commission Percentage must be between 0% and 50%.');
      return;
    }

    const discountCap = Number(discountCapInput);
    if (isNaN(discountCap) || discountCap < 0 || discountCap > 50) {
      setSettingsError('MG Coin Redemption Percentage must be between 0% and 50%.');
      return;
    }

    const bonusMultiplier = Number(bonusMultiplierInput);
    if (isNaN(bonusMultiplier) || bonusMultiplier < 1 || bonusMultiplier > 5) {
      setSettingsError('Bonus Multiplier must be between 1.0x and 5.0x.');
      return;
    }

    setIsSavingSettings(true);

    try {
      const res = await fetch(`/api/partners/${encodeURIComponent(activePartner.id)}/settings`, {
        method: 'PUT',
        headers: getPartnerAuthHeaders(),
        body: JSON.stringify({
          merchantUpiId: upi,
          commissionRate,
          partnerRedemptionCapPercentage: discountCap,
          specialCoinBonusMultiplier: bonusMultiplier,
          partnerOfferStartDate: offerStartDateInput || null,
          partnerOfferEndDate: offerEndDateInput || null,
          partnerEligibilityRules: eligibilityRulesInput.trim() || null,
          storeCategory: storeCategoryInput.trim(),
          shopName: shopNameInput.trim(),
          address: shopAddressInput.trim(),
          bankAccountHolder: bankAccountHolderInput.trim() || null,
          bankName: bankNameInput.trim() || null,
          bankAccountNumber: bankAccountNumberInput.trim() || null,
          bankIfscCode: bankIfscCodeInput.trim().toUpperCase() || null,
          storeImages: storeImages,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setSettingsError(data.error || 'Failed to update store settings.');
      } else {
        setActivePartner(data.partner);
        StorageService.setActivePartner(data.partner);
        setSettingsSuccess('Partner store settings (Commission %, MG Coin Redemption %, Bonus Multiplier & UPI) saved successfully!');
        setTimeout(() => setSettingsSuccess(null), 4500);
      }
    } catch (err: any) {
      setSettingsError(err.message || 'Network error updating settings.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Partner Logout
  const handlePartnerLogout = () => {
    StorageService.partnerLogout();
    window.location.href = '/partner';
  };

  // Legacy modal POS transaction handler
  const handleProcessInStoreTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setPosError(null);

    if (!posCustomer) {
      setPosError('Please verify customer by mobile number first.');
      return;
    }
    if (posBillAmount <= 0) {
      setPosError('Bill amount must be greater than zero.');
      return;
    }

    const maxCap = Math.floor(posBillAmount * (partnerCapPercent / 100));
    if (posCoinsToRedeem > maxCap) {
      setPosError(`Redemption exceeds the ${partnerCapPercent}% cap (Max allowed: ${maxCap} MG Coins = ₹${maxCap}).`);
      return;
    }
    if (posCoinsToRedeem > posCustomerCoins) {
      setPosError(`Customer has only ${posCustomerCoins} MG Coins available.`);
      return;
    }

    setIsSubmittingBill(true);
    try {
      const res = await fetch('/api/partners/bills/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partnerId: activePartner.id,
          customerId: posCustomer.id,
          customerPhone: posCustomer.mobile,
          customerMobile: posCustomer.mobile,
          customerName: posCustomer.name,
          billSummary: posSummary,
          billAmount: posBillAmount,
          coinsToRedeem: posCoinsToRedeem,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setPosError(data.error || 'Failed to create in-store bill.');
      } else {
        setIsBillingModalOpen(false);
        setStatusNotice(`Bill #${data.bill.billNumber} created! Sent to customer for in-store payment selection.`);
        loadServerBills();
        setActiveTab('pending');
        setTimeout(() => setStatusNotice(null), 5000);
      }
    } catch (err: any) {
      setPosError(err.message || 'Failed to process transaction');
    } finally {
      setIsSubmittingBill(false);
    }
  };

  // Partner orders fulfillment
  const partnerOrders = orders.filter((o) => o.partnerId === activePartner.id);

  const handleUpdateOrderStatus = (orderId: string, nextStatus: any) => {
    StorageService.updateOrderStatus(orderId, nextStatus, `Updated by Partner Shop: ${activePartner.shopName}`);
    setStatusNotice(`Order status advanced to "${nextStatus}"`);
    setTimeout(() => setStatusNotice(null), 3000);
  };

  // Metrics (Section 2)
  const completedBills = serverBills.filter((b) => b.status === 'COMPLETED');
  const pendingBills = serverBills.filter(
    (b) =>
      b.status === 'PENDING_PARTNER_VERIFICATION' ||
      b.status === 'PAYMENT_CONFIRMED_BY_CUSTOMER' ||
      b.status === 'CUSTOMER_SELECTED_UPI' ||
      b.status === 'CUSTOMER_SELECTED_CASH' ||
      b.status === 'PENDING_ADMIN_APPROVAL'
  );
  const awaitingCustomerBills = serverBills.filter(
    (b) =>
      b.status === 'PENDING_CUSTOMER_APPROVAL' ||
      b.status === 'AWAITING_CUSTOMER_CONFIRMATION'
  );
  const totalTransactionsCount = completedBills.length + localTxs.length;

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayTransactions = completedBills.filter((b) => b.createdAt && b.createdAt.startsWith(todayStr));
  const totalCoinsRedeemedSum = completedBills.reduce((acc, b) => acc + (b.coinsToRedeem || 0), 0);

  // Filtered History (Section 10)
  const filteredHistoryBills = serverBills.filter((b) => {
    if (historyFilter === 'completed') return b.status === 'COMPLETED';
    if (historyFilter === 'pending') return b.status !== 'COMPLETED' && b.status !== 'CANCELLED' && b.status !== 'REJECTED';
    if (historyFilter === 'cancelled') return b.status === 'CANCELLED' || b.status === 'REJECTED';
    if (historyFilter === 'upi') return b.paymentMethod === 'upi';
    if (historyFilter === 'cash') return b.paymentMethod === 'cash';
    return true;
  });

  // Monthly Coin Summary Calculations (Section 5)
  const availableMonths = React.useMemo(() => {
    const list: { val: string; label: string }[] = [];
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const val = d.toISOString().slice(0, 7);
      const label = d.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
      list.push({ val, label });
    }
    return list;
  }, []);

  const monthBills = serverBills.filter((b) => {
    const dt = b.createdAt || b.updatedAt || '';
    return dt.startsWith(selectedMonth);
  });
  const monthCompletedBills = monthBills.filter((b) => b.status === 'COMPLETED');
  const partnerBonusMultiplier = activePartner?.specialCoinBonusMultiplier || 1.5;

  const totalMonthlyPartnerCoins = monthCompletedBills.reduce(
    (sum, b) =>
      sum +
      (b.partnerRewardCoins ||
        Math.round((b.originalBillAmount || b.billAmount || 0) * 0.05 * partnerBonusMultiplier)),
    0
  );
  const totalMonthlyCoinsRedeemed = monthCompletedBills.reduce((sum, b) => sum + (b.coinsToRedeem || 0), 0);
  const totalMonthlySales = monthCompletedBills.reduce(
    (sum, b) => sum + (b.originalBillAmount || b.billAmount || 0),
    0
  );
  const totalMonthlyCollected = monthCompletedBills.reduce((sum, b) => sum + (b.payableAmount || 0), 0);

  // Previous month comparison
  const prevMonthStr = React.useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const prevDate = new Date(y, m - 2, 1);
    return prevDate.toISOString().slice(0, 7);
  }, [selectedMonth]);

  const prevMonthCompleted = serverBills.filter(
    (b) => (b.createdAt || '').startsWith(prevMonthStr) && b.status === 'COMPLETED'
  );
  const prevMonthPartnerCoins = prevMonthCompleted.reduce(
    (sum, b) =>
      sum +
      (b.partnerRewardCoins ||
        Math.round((b.originalBillAmount || b.billAmount || 0) * 0.05 * partnerBonusMultiplier)),
    0
  );

  // Daily coin summary
  const dailySummary = React.useMemo(() => {
    const map = new Map<string, { date: string; billsCount: number; coinsRedeemed: number; collected: number; partnerCoins: number }>();
    monthCompletedBills.forEach((b) => {
      const d = (b.createdAt || '').slice(0, 10) || selectedMonth + '-01';
      const existing = map.get(d) || { date: d, billsCount: 0, coinsRedeemed: 0, collected: 0, partnerCoins: 0 };
      existing.billsCount += 1;
      existing.coinsRedeemed += b.coinsToRedeem || 0;
      existing.collected += b.payableAmount || 0;
      existing.partnerCoins +=
        b.partnerRewardCoins ||
        Math.round((b.originalBillAmount || b.billAmount || 0) * 0.05 * partnerBonusMultiplier);
      map.set(d, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [monthCompletedBills, partnerBonusMultiplier, selectedMonth]);

  return (
    <div className="min-h-screen bg-cream-50/60 flex flex-col lg:flex-row">
      {/* Left Sidebar Navigation (Desktop Fixed + Mobile Collapsible Drawer) */}
      <PartnerSidebar
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        currentShop={activePartner}
        pendingBillsCount={pendingBills.length}
        onLogout={handlePartnerLogout}
      />

      {/* Main Partner Content Area */}
      <div className="flex-1 min-w-0 p-3 sm:p-6 pb-28 space-y-6 overflow-y-auto">
        {/* Mobile Top App Bar with Menu Button */}
        <div className="lg:hidden flex items-center justify-between bg-white p-3.5 rounded-2xl border border-cream-300 shadow-2xs">
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            className="p-2 rounded-xl bg-magizh-900 text-white font-bold flex items-center gap-1.5 text-xs shadow-xs"
          >
            <Menu className="w-4 h-4" />
            <span>Partner Menu</span>
          </button>

          <div className="min-w-0 text-center px-2">
            <span className="font-black text-xs text-darkbrown-900 block truncate">
              {activePartner.shopName}
            </span>
            <span className="text-[10px] text-gray-500 font-mono">
              {activePartner.partnerCode}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {pendingBills.length > 0 && (
              <span
                onClick={() => setActiveTab('pending')}
                className="bg-red-500 text-white font-mono font-bold text-[10px] px-2 py-0.5 rounded-full cursor-pointer animate-pulse"
              >
                {pendingBills.length}
              </span>
            )}
            <button
              onClick={handlePartnerLogout}
              className="p-1.5 text-red-700 bg-red-50 hover:bg-red-100 rounded-lg text-xs"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 1. Partner Header Strip (Section 2) */}
        <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-blue-900 text-white rounded-3xl p-5 sm:p-6 shadow-card border border-blue-800/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white border border-blue-400/30 shrink-0 shadow-inner">
                <Store className="w-7 h-7 text-amber-300" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white">{activePartner.shopName}</h1>
                  <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                    {activePartner.status}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-200 border border-blue-400/30">
                    {activePartner.storeCategory || 'Organic Groceries'}
                  </span>
                </div>
                <p className="text-xs text-blue-200 mt-1">
                  Store ID: <span className="font-mono font-bold text-white bg-white/10 px-1.5 py-0.5 rounded">{activePartner.partnerCode || activePartner.id}</span>
                  <span className="mx-2">&bull;</span>
                  Owner: <span className="font-semibold text-white">{activePartner.ownerName}</span>
                  <span className="mx-2">&bull;</span>
                  Phone: <span className="font-mono">{activePartner.mobile}</span>
                </p>
                <p className="text-[11px] text-blue-300/80 mt-0.5 flex items-center gap-1">
                  <MapPin className="w-3 h-3 shrink-0 text-amber-400" />
                  <span>{activePartner.address}, {activePartner.district} - {activePartner.pinCode}</span>
                </p>
              </div>
            </div>

            {/* Quick Actions & Store Config Tags */}
            <div className="flex flex-wrap items-center gap-2 self-start md:self-center">
              <button
                onClick={() => setActiveTab('billing')}
                className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-darkbrown-950 font-black text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5"
              >
                <Receipt className="w-4 h-4 text-darkbrown-950" />
                <span>Customer Billing</span>
              </button>

              <button
                onClick={() => setActiveTab('settings')}
                className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/20 transition-all flex items-center gap-1.5"
                title="Configure Store UPI ID and Discount Cap"
              >
                <Settings className="w-4 h-4 text-amber-300" />
                <span>Payment Settings</span>
              </button>

              <button
                onClick={handlePartnerLogout}
                className="px-3 py-2 bg-red-900/60 hover:bg-red-800 text-red-100 font-bold text-xs rounded-xl border border-red-700/60 transition-all flex items-center gap-1.5"
                title="Sign out of Partner Portal"
              >
                <LogOut className="w-4 h-4 text-red-300" />
                <span>Logout</span>
              </button>
            </div>
          </div>

          {/* Highlight Pills Bar */}
          <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1 bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2.5 py-1 rounded-lg font-bold">
                <Coins className="w-3.5 h-3.5" />
                <span>Store Coin Discount: {storeDiscountPercentage}%</span>
              </span>
              <span className="inline-flex items-center gap-1 bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2.5 py-1 rounded-lg font-bold">
                <QrCode className="w-3.5 h-3.5" />
                <span>UPI: <span className="font-mono text-white">{activePartner.merchantUpiId || 'magizhcafee-3@okhdfcbank'}</span></span>
              </span>
            </div>
            <span className="text-[11px] text-blue-200">
              Commission Rate: <strong className="text-white">{activePartner.commissionRate}%</strong> &bull; Bonus: <strong className="text-amber-400">{activePartner.specialCoinBonusMultiplier}x</strong>
            </span>
          </div>
        </div>

        {statusNotice && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-2xl text-xs font-bold text-emerald-900 flex items-center gap-2.5 shadow-xs animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* Active Section Content (Controlled exclusively via Sidebar Navigation) */}

      {/* TAB 1: OVERVIEW & KEY METRICS (Section 2) */}
      {activeTab === 'overview' && (
        <div className="space-y-6 animate-in fade-in">
          {/* Key Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white p-4 rounded-2xl border border-cream-300 shadow-2xs">
              <span className="text-[11px] text-gray-500 font-bold uppercase block">Total Merchandise Sales</span>
              <span className="text-xl sm:text-2xl font-black text-darkbrown-900 mt-1 block">
                ₹{activePartner.totalSales.toLocaleString('en-IN')}
              </span>
              <span className="text-[10px] text-emerald-700 font-bold mt-1 block">Lifetime in-store &amp; online</span>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-cream-300 shadow-2xs">
              <span className="text-[11px] text-gray-500 font-bold uppercase block">Total Transactions</span>
              <span className="text-xl sm:text-2xl font-black text-blue-900 mt-1 block font-mono">
                {totalTransactionsCount}
              </span>
              <span className="text-[10px] text-blue-600 font-bold mt-1 block">
                Today: {todayTransactions.length} transaction(s)
              </span>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-cream-300 shadow-2xs">
              <span className="text-[11px] text-gray-500 font-bold uppercase block">Total MG Coin Redemptions</span>
              <span className="text-xl sm:text-2xl font-black text-amber-700 mt-1 block font-mono">
                {totalCoinsRedeemedSum} <span className="text-xs text-gray-500 font-normal">Coins</span>
              </span>
              <span className="text-[10px] text-amber-600 font-bold mt-1 block">₹{totalCoinsRedeemedSum} in discounts</span>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-cream-300 shadow-2xs">
              <span className="text-[11px] text-gray-500 font-bold uppercase block">Commission Earned</span>
              <span className="text-xl sm:text-2xl font-black text-emerald-800 mt-1 block font-mono">
                ₹{activePartner.totalCommissionPaid.toLocaleString('en-IN')}
              </span>
              <span className="text-[10px] text-gray-500 font-bold mt-1 block">Rate: {activePartner.commissionRate}%</span>
            </div>
          </div>

          {/* Quick Shortcuts Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-300 rounded-3xl p-5 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-emerald-950 font-extrabold text-sm mb-1">
                  <span className="flex items-center gap-2">
                    <Wallet className="w-5 h-5 text-emerald-700" />
                    <span>Partner Receivable Wallet</span>
                  </span>
                </div>
                <p className="text-2xl font-black font-mono text-emerald-900 mt-1">
                  ₹{Number(receivablesData?.balances?.availablePartnerWithdrawalBalance || 0).toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-emerald-800/90 mt-1 mb-4">
                  Available to Withdraw &bull; Total Receivables: <strong>₹{Number(receivablesData?.balances?.totalPartnerReceivables || 0).toLocaleString('en-IN')}</strong> &bull; Paid: <strong>₹{Number(receivablesData?.balances?.paidToPartner || 0).toLocaleString('en-IN')}</strong>
                </p>
              </div>
              <button
                onClick={() => {
                  setActiveTab('receivables');
                  loadPartnerReceivables();
                }}
                className="w-full py-2.5 bg-emerald-800 hover:bg-emerald-900 text-white font-extrabold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-2"
              >
                <span>Open Receivable Wallet &amp; Withdraw</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 rounded-3xl p-5 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm mb-1">
                  <Receipt className="w-5 h-5 text-amber-700" />
                  <span>Instant Customer Billing (POS)</span>
                </div>
                <p className="text-xs text-amber-800/80 mb-4">
                  Look up registered customer by mobile, calculate MG Coin redemption up to {storeDiscountPercentage}%, and send payment request.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('billing')}
                className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-2"
              >
                <span>Start In-Store Customer Billing</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 rounded-3xl p-5 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-blue-900 font-extrabold text-sm mb-1">
                  <QrCode className="w-5 h-5 text-blue-700" />
                  <span>Store UPI ID &amp; Payment Settings</span>
                </div>
                <p className="text-xs text-blue-800/80 mb-4">
                  Registered UPI: <strong className="font-mono">{activePartner.merchantUpiId || 'magizhcafee-3@okhdfcbank'}</strong>. Update your single store UPI ID and discount percentage anytime.
                </p>
              </div>
              <button
                onClick={() => setActiveTab('settings')}
                className="w-full py-2.5 bg-blue-800 hover:bg-blue-900 text-white font-extrabold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-2"
              >
                <span>Manage Store UPI &amp; Settings</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DEDICATED CUSTOMER BILLING PAGE (Sections 4 & 5) */}
      {activeTab === 'billing' && (
        <div className="bg-white rounded-3xl border border-cream-300 p-5 sm:p-7 shadow-2xs space-y-6 animate-in fade-in">
          <div>
            <h2 className="text-base sm:text-lg font-black text-darkbrown-900 flex items-center gap-2">
              <Receipt className="w-5 h-5 text-amber-600" />
              <span>Customer In-Store Billing &amp; Coin Redemption</span>
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Enter customer mobile number, calculate eligible MG Coins at {storeDiscountPercentage}%, and dispatch payment request.
            </p>
          </div>

          {/* STEP 1: CUSTOMER SEARCH (Section 4) */}
          <div className="bg-cream-50/70 border border-cream-300 rounded-2xl p-4 sm:p-5 space-y-3">
            <span className="text-[11px] font-black uppercase text-gray-500 tracking-wider block">
              Step 1: Look Up Registered Customer
            </span>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Phone className="w-4 h-4 absolute left-3.5 top-3 text-gray-400" />
                <input
                  type="tel"
                  maxLength={10}
                  value={searchPhoneInput}
                  onChange={(e) => setSearchPhoneInput(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCustomerSearch();
                    }
                  }}
                  placeholder="Enter 10-digit customer mobile number..."
                  className="w-full pl-10 pr-3 py-2 bg-white border border-cream-300 rounded-xl text-xs font-mono font-bold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <button
                type="button"
                onClick={() => handleCustomerSearch()}
                disabled={isSearchingCustomer}
                className="px-5 py-2 bg-blue-900 hover:bg-blue-800 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
              >
                {isSearchingCustomer ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Search Customer</span>
              </button>
            </div>

            {customerSearchError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{customerSearchError}</span>
              </div>
            )}

            {/* Customer Details Display Card */}
            {searchedCustomer && (
              <div className="bg-white border-2 border-emerald-500/40 rounded-2xl p-4 shadow-xs animate-in zoom-in-95">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-900 flex items-center justify-center font-black text-sm shrink-0">
                      <UserCheck className="w-5 h-5 text-emerald-700" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-darkbrown-900">{searchedCustomer.name}</span>
                        <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                          Verified Member
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Customer ID: <span className="font-mono font-bold text-darkbrown-900">{searchedCustomer.customerCode || searchedCustomer.id}</span>
                        <span className="mx-2">&bull;</span>
                        Mobile: <span className="font-mono font-semibold">{searchedCustomer.mobile}</span>
                      </p>
                    </div>
                  </div>

                  {/* Available Coin Balance Card */}
                  <div className="bg-amber-50 border border-amber-200 px-4 py-2.5 rounded-xl text-right sm:text-right shrink-0">
                    <span className="text-[10px] text-amber-800 font-bold uppercase block">Available MG Coins</span>
                    <div className="flex items-center justify-end gap-1.5 mt-0.5">
                      <Coins className="w-4 h-4 text-amber-600" />
                      <span className="text-lg font-black text-amber-900 font-mono">
                        {searchedCustomer.coinBalance}
                      </span>
                      <span className="text-xs text-amber-700 font-bold">Coins (= ₹{searchedCustomer.coinBalance})</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* STEP 2: BILL AMOUNT & AUTOMATIC CALCULATION (Section 5) */}
          <form onSubmit={handleCreateBillSubmit} className="space-y-5">
            <span className="text-[11px] font-black uppercase text-gray-500 tracking-wider block">
              Step 2: Enter Bill &amp; Calculate Coin Discount
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Actual Customer Bill Amount (₹) *
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-xs font-bold text-gray-500">₹</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={billingAmount}
                    onChange={(e) => setBillingAmount(Math.max(0, Number(e.target.value)))}
                    placeholder="e.g. 200"
                    className="w-full pl-8 pr-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-sm font-black text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    required
                  />
                </div>
                <span className="text-[10px] text-gray-500 mt-1 block">
                  Original merchandise or grocery purchase total
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Purchased Items / Bill Summary
                </label>
                <input
                  type="text"
                  value={billingSummary}
                  onChange={(e) => setBillingSummary(e.target.value)}
                  placeholder="e.g. Native Gingelly Oil (1L), Foxtail Millet (1kg)"
                  className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs font-semibold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <span className="text-[10px] text-gray-500 mt-1 block">
                  Item details shown to customer on receipt
                </span>
              </div>
            </div>

            {/* LIVE CALCULATION BREAKDOWN MATRIX */}
            <div className="bg-gradient-to-br from-cream-100 to-amber-50/50 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3">
              <span className="text-xs font-extrabold text-darkbrown-900 block border-b border-amber-200/60 pb-2">
                Live POS Coin Discount Breakdown
              </span>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 text-center">
                <div className="bg-white p-2.5 rounded-xl border border-cream-200 shadow-2xs">
                  <span className="text-[10px] text-gray-500 font-bold uppercase block">Original Bill</span>
                  <span className="text-sm font-black text-darkbrown-900 mt-0.5 block">₹{billAmountNum}</span>
                </div>

                <div className="bg-white p-2.5 rounded-xl border border-cream-200 shadow-2xs">
                  <span className="text-[10px] text-gray-500 font-bold uppercase block">Store Discount</span>
                  <span className="text-sm font-black text-blue-900 mt-0.5 block">{storeDiscountPercentage}%</span>
                </div>

                <div className="bg-white p-2.5 rounded-xl border border-cream-200 shadow-2xs">
                  <span className="text-[10px] text-gray-500 font-bold uppercase block">Eligible Coins</span>
                  <span className="text-sm font-black text-amber-700 mt-0.5 block font-mono">{eligibleCoinsRaw}</span>
                </div>

                <div className="bg-white p-2.5 rounded-xl border border-cream-200 shadow-2xs">
                  <span className="text-[10px] text-gray-500 font-bold uppercase block">Customer Coins</span>
                  <span className="text-sm font-black text-amber-800 mt-0.5 block font-mono">{availableCustomerCoins}</span>
                </div>

                <div className="bg-amber-100/70 p-2.5 rounded-xl border border-amber-300 shadow-2xs">
                  <span className="text-[10px] text-amber-900 font-black uppercase block">Coins Redeemed</span>
                  <span className="text-sm font-black text-amber-900 mt-0.5 block font-mono">
                    {actualCoinsToRedeem} <span className="text-[10px] font-normal">(-₹{actualCoinsToRedeem})</span>
                  </span>
                </div>

                <div className="bg-emerald-950 p-2.5 rounded-xl text-white shadow-sm">
                  <span className="text-[10px] text-emerald-300 font-black uppercase block">Final Payable</span>
                  <span className="text-sm sm:text-base font-black text-amber-300 mt-0.5 block">
                    ₹{remainingPayableAmount}
                  </span>
                </div>
              </div>

              {actualCoinsToRedeem < eligibleCoinsRaw && searchedCustomer && (
                <p className="text-[11px] text-amber-800 font-semibold bg-amber-100/60 p-2 rounded-lg flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Customer only has {availableCustomerCoins} MG Coins. Redeeming {actualCoinsToRedeem} coins, and the remaining payable is ₹{remainingPayableAmount}.</span>
                </p>
              )}
            </div>

            {billCreationError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{billCreationError}</span>
              </div>
            )}

            {/* Submit Action Button */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={isCreatingBill || !searchedCustomer || billAmountNum <= 0}
                className="w-full sm:w-auto px-7 py-3 bg-gradient-to-r from-emerald-800 via-emerald-700 to-magizh-800 hover:from-emerald-900 hover:to-magizh-900 text-white font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isCreatingBill ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4 text-amber-300" />
                )}
                <span>Send Payment Request to Customer (₹{remainingPayableAmount})</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: PENDING TRANSACTIONS & PAYMENT APPROVAL (Section 8 & 9) */}
      {activeTab === 'pending' && (
        <div className="bg-white rounded-3xl border border-cream-300 p-5 shadow-2xs space-y-6 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-600" />
                  <span>Pending In-Store Bills &amp; Payment Approval</span>
                </h2>
                <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                  {pendingBills.length} Ready for Cashier
                </span>
                {awaitingCustomerBills.length > 0 && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                    {awaitingCustomerBills.length} Awaiting Customer
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Customer confirmed payments appear here. Verify cash or bank alert with UTR, then click confirm to complete transaction and deduct MG Coins.
              </p>
            </div>
            <button
              onClick={loadServerBills}
              disabled={isLoadingBills}
              className="text-xs font-bold text-blue-800 hover:text-blue-900 flex items-center gap-1 self-start sm:self-center bg-blue-50 px-3 py-1.5 rounded-xl border border-blue-200"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{isLoadingBills ? 'Refreshing...' : 'Refresh Bills'}</span>
            </button>
          </div>

          {/* SECTION 1: VERIFIED BILLS READY FOR CASHIER CONFIRMATION */}
          {pendingBills.length === 0 ? (
            <div className="py-10 text-center bg-cream-50/50 rounded-2xl border border-cream-200 text-xs text-gray-500 space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="font-bold text-darkbrown-900 text-sm">No Pending Transactions Awaiting Verification</p>
              <p>All customer bills have been verified and processed by the cashier.</p>
              <button
                onClick={() => setActiveTab('billing')}
                className="mt-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-darkbrown-950 font-black rounded-xl text-xs shadow-xs"
              >
                Create New Customer Bill
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="text-xs font-bold text-darkbrown-900 flex items-center gap-1.5 text-emerald-800">
                <BadgeCheck className="w-4 h-4 text-emerald-600" />
                <span>Customer Confirmed — Action Required by Cashier ({pendingBills.length})</span>
              </div>

              {pendingBills.map((bill) => {
                const isUpi = bill.paymentMethod === 'upi' || bill.status === 'CUSTOMER_SELECTED_UPI';
                const isCash = bill.paymentMethod === 'cash' || bill.status === 'CUSTOMER_SELECTED_CASH';
                const hasUtr = !!bill.utrNumber;

                return (
                  <div
                    key={bill.id}
                    className="p-4 sm:p-5 rounded-2xl border-2 border-emerald-300 bg-gradient-to-r from-emerald-50/40 via-white to-amber-50/20 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    {/* Bill Detailed Information (All 8 Fields) */}
                    <div className="space-y-2 flex-1">
                      {/* 1. Bill #, 2. Customer Name, 3. Mobile */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-blue-950 bg-blue-100 border border-blue-300 px-2.5 py-1 rounded-lg shadow-2xs">
                          #{bill.billNumber}
                        </span>
                        <span className="font-black text-sm text-darkbrown-900">
                          {bill.customerName}
                        </span>
                        <span className="font-mono text-xs text-gray-600 bg-cream-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Phone className="w-3 h-3 text-gray-500" />
                          {bill.customerPhone}
                        </span>
                        {/* 7. Payment Method Badge */}
                        <span
                          className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                            isUpi
                              ? 'bg-blue-100 text-blue-900 border-blue-400'
                              : 'bg-emerald-100 text-emerald-900 border-emerald-400'
                          }`}
                        >
                          {isUpi ? 'Payment: GPay / UPI' : 'Payment: Cash at Store'}
                        </span>
                      </div>

                      {/* 4. Bill Amount, 5. Coins Redeemed, 5b. Central Withdrawal Balance, 6. Amount Received */}
                      <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                        <span className="text-gray-600 bg-white px-2.5 py-1 rounded-lg border border-cream-300">
                          Total Bill: <strong className="text-darkbrown-900 font-black">₹{bill.originalBillAmount || bill.billAmount}</strong>
                        </span>
                        <span className="text-amber-900 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-lg font-bold">
                          Coins Redeemed: <strong className="font-mono">{bill.coinsToRedeem}</strong> (-₹{bill.coinsToRedeem})
                        </span>
                        {Number(bill.centralWithdrawalUsed || 0) > 0 && (
                          <span className="text-purple-950 bg-purple-50 border border-purple-300 px-2.5 py-1 rounded-lg font-bold">
                            Central Wallet: <strong className="font-mono">₹{Number(bill.centralWithdrawalUsed).toLocaleString('en-IN')}</strong> (Credits Receivable Wallet)
                          </span>
                        )}
                        <span className="text-emerald-900 bg-emerald-100 border-2 border-emerald-400 px-3 py-1 rounded-lg font-black text-sm">
                          Cash / UPI Received: <strong className="text-base text-emerald-950">₹{bill.payableAmount}</strong>
                        </span>
                      </div>

                      {/* 7. UPI UTR Details (if UPI) */}
                      {isUpi && (
                        <div className="flex items-center gap-2 text-xs bg-blue-50/80 border border-blue-200 px-3 py-1.5 rounded-xl">
                          <QrCode className="w-4 h-4 text-blue-700 shrink-0" />
                          <span className="font-bold text-blue-900">UPI Ref / UTR:</span>
                          {hasUtr ? (
                            <span className="font-mono font-black text-blue-950 bg-white px-2 py-0.5 rounded border border-blue-300 tracking-wider">
                              {bill.utrNumber}
                            </span>
                          ) : (
                            <span className="italic text-gray-500">Not provided by customer (Check bank SMS / app notification)</span>
                          )}
                        </div>
                      )}

                      {/* 8. Transaction Date & Time & Confirmation Status */}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500 pt-0.5">
                        <span className="flex items-center gap-1 font-semibold">
                          <Calendar className="w-3 h-3 text-gray-400" />
                          Created: {bill.createdAt ? new Date(bill.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                        </span>
                        {bill.customerConfirmedAt && (
                          <span className="flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                            <BadgeCheck className="w-3 h-3 text-emerald-600" />
                            Customer Confirmed: {new Date(bill.customerConfirmedAt).toLocaleTimeString('en-IN', { timeStyle: 'short' })}
                          </span>
                        )}
                        {bill.itemsSummary && (
                          <span className="text-gray-400 italic">
                            Items: {bill.itemsSummary}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Cashier Action Buttons */}
                    <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch sm:items-center gap-2 shrink-0 pt-2 md:pt-0">
                      {/* Confirm Payment Received Button */}
                      <button
                        onClick={() =>
                          handlePartnerApproveBill(
                            bill.id,
                            isUpi
                              ? bill.utrNumber
                                ? `UPI confirmed with UTR ${bill.utrNumber}`
                                : 'UPI payment confirmed in store'
                              : 'Cash received in hand at store counter'
                          )
                        }
                        disabled={approvingBillId === bill.id || rejectingBillId === bill.id}
                        className="px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-green-700 hover:from-emerald-700 hover:to-green-800 text-white font-black text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {approvingBillId === bill.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-white" />
                        )}
                        <span>Confirm Payment Received (₹{bill.payableAmount})</span>
                      </button>

                      {/* Reject / Dispute Payment Button */}
                      <button
                        onClick={() => handlePartnerRejectBill(bill.id)}
                        disabled={approvingBillId === bill.id || rejectingBillId === bill.id}
                        className="px-3.5 py-2.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-300 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1 disabled:opacity-50"
                        title="Reject payment if cash/UPI was not received"
                      >
                        {rejectingBillId === bill.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-red-600" />
                        )}
                        <span>Reject / Dispute</span>
                      </button>

                      {/* Cancel Bill Button */}
                      <button
                        onClick={() => handleCancelBill(bill.id)}
                        disabled={approvingBillId === bill.id || rejectingBillId === bill.id}
                        className="px-2.5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-600 font-semibold text-xs rounded-xl border border-gray-300 transition-all flex items-center justify-center"
                        title="Cancel this bill and release customer coins"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* SECTION 2: BILLS AWAITING CUSTOMER CONFIRMATION */}
          {awaitingCustomerBills.length > 0 && (
            <div className="mt-6 border-t border-cream-200 pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-600" />
                  <h3 className="text-xs font-black text-darkbrown-900 uppercase tracking-wide">
                    Bills Awaiting Customer Payment Confirmation ({awaitingCustomerBills.length})
                  </h3>
                </div>
                <span className="text-[11px] text-gray-500">
                  Waiting for customer to tap &quot;I Have Paid Cash&quot; or &quot;I Have Completed UPI Payment&quot;
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {awaitingCustomerBills.map((b) => (
                  <div
                    key={b.id}
                    className="p-3.5 bg-cream-50/60 border border-cream-300 rounded-2xl flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-blue-900 bg-blue-100 px-2 py-0.5 rounded text-[11px]">
                          #{b.billNumber}
                        </span>
                        <span className="font-bold text-darkbrown-900">{b.customerName}</span>
                        <span className="font-mono text-gray-500 text-[11px]">({b.customerPhone})</span>
                      </div>
                      <div className="text-[11px] text-gray-600 mt-1 flex items-center gap-2">
                        <span>Payable: <strong className="text-emerald-800">₹{b.payableAmount}</strong></span>
                        <span>&bull;</span>
                        <span>Coins: <strong className="text-amber-800">{b.coinsToRedeem}</strong></span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-1 rounded-lg">
                        Customer Checkout Open
                      </span>
                      <button
                        onClick={() => handleCancelBill(b.id)}
                        className="text-gray-400 hover:text-red-600 p-1 rounded-lg hover:bg-red-50"
                        title="Cancel Bill"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TRANSACTION HISTORY & REPORTS (Section 10) */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-3xl border border-cream-300 p-5 shadow-2xs space-y-4 animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-3">
            <div>
              <h2 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <Receipt className="w-5 h-5 text-mgcoin-600" />
                <span>Store Transaction History &amp; Receipts</span>
              </h2>
              <p className="text-xs text-gray-500">
                Audit trail of completed, pending, and cancelled in-store customer bills.
              </p>
            </div>

            {/* Filter buttons */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(['all', 'completed', 'pending', 'cancelled', 'upi', 'cash'] as const).map((filter) => (
                <button
                  key={filter}
                  onClick={() => setHistoryFilter(filter)}
                  className={`px-2.5 py-1 rounded-lg font-bold capitalize transition-all ${
                    historyFilter === filter
                      ? 'bg-blue-900 text-white shadow-2xs'
                      : 'bg-cream-100 text-gray-600 hover:bg-cream-200'
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          {filteredHistoryBills.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500">
              No transactions found matching the selected filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-cream-200 text-gray-500 font-bold uppercase text-[10px]">
                    <th className="py-2.5 px-3">Bill / Receipt</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-3">Bill Amount</th>
                    <th className="py-2.5 px-3">Coins Redeemed</th>
                    <th className="py-2.5 px-3">Amount Received</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {filteredHistoryBills.map((b) => (
                    <tr key={b.id} className="hover:bg-cream-50/60 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-950">
                        <div>#{b.billNumber}</div>
                        {b.receiptNumber && (
                          <span className="text-[10px] text-emerald-700 block font-normal">
                            Receipt: {b.receiptNumber}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-darkbrown-900 block">{b.customerName}</span>
                        <span className="text-[10px] text-gray-500 font-mono">{b.customerPhone}</span>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-darkbrown-900">
                        ₹{b.originalBillAmount || b.billAmount}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-700">
                        {b.coinsToRedeem} Coins
                      </td>
                      <td className="py-2.5 px-3 font-mono font-black text-emerald-800">
                        ₹{b.payableAmount}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded-full bg-cream-100 text-darkbrown-800">
                          {b.paymentMethod || 'In-Store'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            b.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : b.status === 'CANCELLED' || b.status === 'REJECTED'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-gray-500 whitespace-nowrap">
                        {b.createdAt ? new Date(b.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: PARTNER RECEIVABLE WALLET & WITHDRAWALS (Correction #9) */}
      {activeTab === 'receivables' && (() => {
        const rb = receivablesData?.balances || {
          totalPartnerReceivables: 0,
          pendingPartnerWithdrawal: 0,
          approvedForPayment: 0,
          paidToPartner: 0,
          availablePartnerWithdrawalBalance: 0,
        };
        const creditEntries: any[] = receivablesData?.creditEntries || [];
        const wdHistory: any[] = receivablesData?.withdrawalRequests || [];

        return (
          <div data-testid="partner-receivable-wallet-tab" className="space-y-6 animate-in fade-in">
            <div className="bg-white rounded-3xl border border-cream-300 p-5 sm:p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-darkbrown-900 flex items-center gap-2">
                    <Wallet className="w-5 h-5 text-emerald-700" />
                    <span>Partner Receivable Wallet &amp; Payout Withdrawals</span>
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Separate settlement wallet credited exclusively from confirmed customer Central Withdrawal Balance partner bill payments (isolated from MG Coins &amp; Shopping Cash).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadPartnerReceivables}
                  disabled={isLoadingReceivables}
                  className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-xl text-xs font-black flex items-center gap-1.5 self-start sm:self-auto"
                >
                  <Clock className={`w-3.5 h-3.5 ${isLoadingReceivables ? 'animate-spin' : ''}`} />
                  <span>{isLoadingReceivables ? 'Refreshing...' : 'Refresh Balances'}</span>
                </button>
              </div>

              {/* 5 Separate Required Partner Receivable Balances */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200" data-testid="ptr-bal-total">
                  <span className="text-[10px] font-black uppercase text-emerald-800 block">Total Partner Receivables</span>
                  <span className="text-xl font-black font-mono text-emerald-950 mt-1 block">
                    ₹{Number(rb.totalPartnerReceivables || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-emerald-700">Confirmed bill credits</span>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300" data-testid="ptr-bal-pending">
                  <span className="text-[10px] font-black uppercase text-amber-900 block">Pending Partner Withdrawal</span>
                  <span className="text-xl font-black font-mono text-amber-950 mt-1 block">
                    ₹{Number(rb.pendingPartnerWithdrawal || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-amber-800">Awaiting Admin review</span>
                </div>

                <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200" data-testid="ptr-bal-approved">
                  <span className="text-[10px] font-black uppercase text-blue-900 block">Approved for Payment</span>
                  <span className="text-xl font-black font-mono text-blue-950 mt-1 block">
                    ₹{Number(rb.approvedForPayment || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-blue-700">Queued for transfer</span>
                </div>

                <div className="p-4 rounded-2xl bg-purple-50 border border-purple-200" data-testid="ptr-bal-paid">
                  <span className="text-[10px] font-black uppercase text-purple-900 block">Paid to Partner</span>
                  <span className="text-xl font-black font-mono text-purple-950 mt-1 block">
                    ₹{Number(rb.paidToPartner || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-purple-700">Settled with UTR</span>
                </div>

                <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-900 to-teal-900 text-white shadow-sm" data-testid="ptr-bal-available">
                  <span className="text-[10px] font-black uppercase text-emerald-200 block">Available Partner Withdrawal</span>
                  <span className="text-xl font-black font-mono text-white mt-1 block">
                    ₹{Number(rb.availablePartnerWithdrawalBalance || 0).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-emerald-200">Eligible to withdraw now</span>
                </div>
              </div>

              {/* Submit Partner Withdrawal Request Form */}
              <form
                onSubmit={handleSubmitPartnerWithdrawal}
                className="bg-cream-50/70 border border-cream-300 rounded-2xl p-4 sm:p-5 space-y-4 text-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-2">
                  <h3 className="font-black text-darkbrown-900 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-emerald-800" />
                    <span>Request Partner Receivable Withdrawal</span>
                  </h3>
                  <span className="text-[11px] text-gray-600">
                    Admin reviews &amp; confirms actual bank/UPI payout before marking Paid.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-darkbrown-900 mb-1">Withdrawal Amount (₹) *</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min="1"
                        max={Number(rb.availablePartnerWithdrawalBalance || 0)}
                        step="1"
                        value={wdAmountInput}
                        onChange={(e) => setWdAmountInput(e.target.value)}
                        placeholder={`Up to ₹${Number(rb.availablePartnerWithdrawalBalance || 0)}`}
                        className="flex-1 px-3 py-2 bg-white border border-cream-300 rounded-xl font-mono font-bold text-darkbrown-900"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setWdAmountInput(String(Number(rb.availablePartnerWithdrawalBalance || 0)))}
                        disabled={Number(rb.availablePartnerWithdrawalBalance || 0) <= 0}
                        className="px-3 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl font-black text-[11px] disabled:opacity-40"
                      >
                        Full (₹{Number(rb.availablePartnerWithdrawalBalance || 0)})
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-darkbrown-900 mb-1">Payout Method *</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setWdPayoutMethod('UPI')}
                        className={`py-2 px-3 rounded-xl font-black border transition-all ${
                          wdPayoutMethod === 'UPI'
                            ? 'bg-emerald-900 text-white border-emerald-900'
                            : 'bg-white text-darkbrown-800 border-cream-300'
                        }`}
                      >
                        Registered UPI ID
                      </button>
                      <button
                        type="button"
                        onClick={() => setWdPayoutMethod('BANK')}
                        className={`py-2 px-3 rounded-xl font-black border transition-all ${
                          wdPayoutMethod === 'BANK'
                            ? 'bg-emerald-900 text-white border-emerald-900'
                            : 'bg-white text-darkbrown-800 border-cream-300'
                        }`}
                      >
                        Bank Transfer
                      </button>
                    </div>
                  </div>
                </div>

                {wdPayoutMethod === 'UPI' ? (
                  <div>
                    <label className="block font-bold text-darkbrown-900 mb-1">Registered Store UPI ID *</label>
                    <input
                      type="text"
                      value={wdUpiInput}
                      onChange={(e) => setWdUpiInput(e.target.value.trim())}
                      placeholder="store@okhdfcbank"
                      className="w-full sm:w-1/2 px-3 py-2 bg-white border border-cream-300 rounded-xl font-mono font-bold text-darkbrown-900"
                      required
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-darkbrown-900 mb-1">Account Holder Name *</label>
                      <input
                        type="text"
                        value={wdHolderInput}
                        onChange={(e) => setWdHolderInput(e.target.value)}
                        placeholder="Account Holder Full Name"
                        className="w-full px-3 py-2 bg-white border border-cream-300 rounded-xl font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-darkbrown-900 mb-1">Bank Name *</label>
                      <input
                        type="text"
                        value={wdBankInput}
                        onChange={(e) => setWdBankInput(e.target.value)}
                        placeholder="e.g. HDFC Bank / SBI"
                        className="w-full px-3 py-2 bg-white border border-cream-300 rounded-xl font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-darkbrown-900 mb-1">Account Number *</label>
                      <input
                        type="text"
                        value={wdAccInput}
                        onChange={(e) => setWdAccInput(e.target.value.replace(/\s/g, ''))}
                        placeholder="Bank Account Number"
                        className="w-full px-3 py-2 bg-white border border-cream-300 rounded-xl font-mono font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-darkbrown-900 mb-1">IFSC Code *</label>
                      <input
                        type="text"
                        maxLength={11}
                        value={wdIfscInput}
                        onChange={(e) => setWdIfscInput(e.target.value.toUpperCase())}
                        placeholder="e.g. HDFC0001234"
                        className="w-full px-3 py-2 bg-white border border-cream-300 rounded-xl font-mono font-bold uppercase"
                        required
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={isSubmittingWd || Number(rb.availablePartnerWithdrawalBalance || 0) <= 0}
                    className="px-5 py-2.5 bg-gradient-to-r from-emerald-700 to-emerald-900 hover:from-emerald-800 hover:to-emerald-950 text-white rounded-xl font-black text-xs shadow-sm flex items-center gap-2 disabled:opacity-40"
                  >
                    {isSubmittingWd ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Submit Partner Withdrawal Request</span>
                  </button>
                  {Number(rb.availablePartnerWithdrawalBalance || 0) <= 0 && (
                    <span className="text-[11px] text-gray-500">
                      Available balance is ₹0. Credits appear here once a customer&apos;s Central Withdrawal partner bill is confirmed.
                    </span>
                  )}
                </div>

                {wdFeedback && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                      wdFeedback.ok
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : 'bg-rose-50 border-rose-300 text-rose-800'
                    }`}
                  >
                    {wdFeedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                    <span>{wdFeedback.text}</span>
                  </div>
                )}
              </form>

              {/* Separate Receivable Credit Ledger Entries */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wide text-darkbrown-900 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-emerald-700" />
                  <span>Receivable Credit Entries ({creditEntries.length})</span>
                </h3>
                {creditEntries.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-500 bg-cream-50/60 rounded-2xl border border-dashed border-cream-300">
                    No customer Central Withdrawal Balance credits recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-cream-200 rounded-2xl">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-cream-100/70 border-b border-cream-200 text-[10px] font-black uppercase text-gray-600">
                          <th className="p-3">Bill Number</th>
                          <th className="p-3">Customer Member ID</th>
                          <th className="p-3">Partner ID</th>
                          <th className="p-3">Amount Credited</th>
                          <th className="p-3">Transaction Ref</th>
                          <th className="p-3">Date &amp; Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-100">
                        {creditEntries.map((c) => (
                          <tr key={c.entryId} className="hover:bg-cream-50/50">
                            <td className="p-3 font-mono font-black text-darkbrown-900">#{c.billNumber}</td>
                            <td className="p-3 font-mono font-black text-emerald-900">{c.customerMemberId || c.customerId || '—'}</td>
                            <td className="p-3 font-mono text-gray-600">{c.partnerId}</td>
                            <td className="p-3 font-mono font-black text-emerald-800">+₹{Number(c.amount).toLocaleString('en-IN')}</td>
                            <td className="p-3 font-mono text-[11px] text-gray-700">{c.sourceUsageId || c.referenceCode || c.entryId}</td>
                            <td className="p-3 text-[11px] text-gray-500 whitespace-nowrap">
                              {c.createdAt ? new Date(c.createdAt).toLocaleString('en-IN') : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Complete Partner Withdrawal History */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wide text-darkbrown-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-700" />
                  <span>Partner Withdrawal History ({wdHistory.length})</span>
                </h3>
                {wdHistory.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-500 bg-cream-50/60 rounded-2xl border border-dashed border-cream-300">
                    No withdrawal requests submitted yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-cream-200 rounded-2xl">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-cream-100/70 border-b border-cream-200 text-[10px] font-black uppercase text-gray-600">
                          <th className="p-3">Request ID</th>
                          <th className="p-3">Amount</th>
                          <th className="p-3">Payout Destination</th>
                          <th className="p-3">Status</th>
                          <th className="p-3">Payment Ref / Notes</th>
                          <th className="p-3">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-100">
                        {wdHistory.map((w) => (
                          <tr key={w.requestCode} className="hover:bg-cream-50/50">
                            <td className="p-3 font-mono font-black text-darkbrown-900">{w.requestCode}</td>
                            <td className="p-3 font-mono font-black text-darkbrown-900">₹{Number(w.amount).toLocaleString('en-IN')}</td>
                            <td className="p-3 text-[11px]">
                              <span className="font-bold block">{w.payoutMethod}</span>
                              <span className="font-mono text-gray-600">
                                {w.payoutMethod === 'BANK'
                                  ? `${w.bankName} • ${w.accountNumber} (${w.ifscCode})`
                                  : w.upiId}
                              </span>
                            </td>
                            <td className="p-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                  w.status === 'PAID'
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : w.status === 'APPROVED'
                                    ? 'bg-blue-100 text-blue-900 border border-blue-300'
                                    : w.status === 'REJECTED'
                                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                    : 'bg-amber-100 text-amber-900 border border-amber-300'
                                }`}
                              >
                                {w.status}
                              </span>
                            </td>
                            <td className="p-3 text-[11px]">
                              {w.paymentReference ? (
                                <span className="font-mono font-black text-emerald-900">UTR: {w.paymentReference}</span>
                              ) : w.rejectionReason ? (
                                <span className="text-rose-700 font-bold">{w.rejectionReason}</span>
                              ) : (
                                <span className="text-gray-400">Awaiting Admin payout</span>
                              )}
                            </td>
                            <td className="p-3 text-[11px] text-gray-500 whitespace-nowrap">
                              {w.createdAt ? new Date(w.createdAt).toLocaleString('en-IN') : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB: PARTNER MONTHLY COIN REPORT (Section 5) */}
      {activeTab === 'monthlyCoinReport' && (
        <div className="bg-white rounded-3xl border border-cream-300 p-5 sm:p-6 shadow-2xs space-y-6 animate-in fade-in">
          {/* Header & Month Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cream-200 pb-4">
            <div>
              <h2 className="text-base sm:text-lg font-black text-darkbrown-900 flex items-center gap-2">
                <Coins className="w-5 h-5 text-amber-600" />
                <span>Partner Monthly Coin Ledger &amp; Earnings Summary</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Audit trail of partner reward coins earned (5% × {partnerBonusMultiplier} multiplier), customer coins redeemed, and store transactions.
              </p>
            </div>

            {/* 1. Month Selector */}
            <div className="flex items-center gap-2 bg-cream-50 p-1.5 rounded-2xl border border-cream-300 self-start sm:self-center">
              <Calendar className="w-4 h-4 text-amber-700 ml-2" />
              <label htmlFor="partner-month-select" className="text-xs font-bold text-gray-700">Month:</label>
              <select
                id="partner-month-select"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-white px-3 py-1.5 rounded-xl border border-cream-300 text-xs font-bold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {availableMonths.map((m) => (
                  <option key={m.val} value={m.val}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 2 & 6. Monthly Summary Cards (KPIs) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {/* Card 1: Total Partner Coins */}
            <div className="p-4 bg-gradient-to-br from-amber-500/15 via-amber-50 to-orange-50/20 border-2 border-amber-300 rounded-2xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-amber-900">Partner Coins Earned</span>
                <Coins className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-black text-amber-950 font-mono">
                {totalMonthlyPartnerCoins.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] text-amber-800 font-semibold">
                5% commission × {partnerBonusMultiplier} multiplier
              </p>
            </div>

            {/* Card 2: Customer Coins Redeemed */}
            <div className="p-4 bg-gradient-to-br from-blue-50 to-indigo-50/30 border border-blue-200 rounded-2xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-blue-900">Coins Redeemed</span>
                <TrendingUp className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-black text-blue-950 font-mono">
                {totalMonthlyCoinsRedeemed.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] text-blue-700 font-semibold">
                Customer savings at counter: ₹{totalMonthlyCoinsRedeemed.toLocaleString('en-IN')}
              </p>
            </div>

            {/* Card 3: Total Sales Volume */}
            <div className="p-4 bg-cream-50/80 border border-cream-300 rounded-2xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-darkbrown-800">Total In-Store Sales</span>
                <Receipt className="w-4 h-4 text-darkbrown-600" />
              </div>
              <p className="text-2xl font-black text-darkbrown-900 font-mono">
                ₹{totalMonthlySales.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] text-gray-500">
                {monthCompletedBills.length} completed transactions
              </p>
            </div>

            {/* Card 4: Store Cash / UPI Collected */}
            <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-emerald-900">Cash / UPI Collected</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-black text-emerald-950 font-mono">
                ₹{totalMonthlyCollected.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] text-emerald-700 font-semibold">
                Directly received by cashier
              </p>
            </div>
          </div>

          {/* 7. Previous Month Comparison */}
          <div className="p-3.5 bg-gradient-to-r from-cream-50 to-amber-50/30 border border-cream-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-700 shrink-0" />
              <span className="font-bold text-darkbrown-900">
                Previous Month Comparison ({prevMonthStr}):
              </span>
              <span className="text-gray-600">
                {prevMonthCompleted.length} transactions, {prevMonthPartnerCoins} partner coins earned.
              </span>
            </div>
            <div className="font-mono font-bold text-xs">
              {totalMonthlyPartnerCoins >= prevMonthPartnerCoins ? (
                <span className="text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md">
                  +{totalMonthlyPartnerCoins - prevMonthPartnerCoins} Coins vs Prev Month
                </span>
              ) : (
                <span className="text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                  -{prevMonthPartnerCoins - totalMonthlyPartnerCoins} Coins vs Prev Month
                </span>
              )}
            </div>
          </div>

          {/* 5. Daily Coin Summary */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-darkbrown-900 uppercase tracking-wide flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-600" />
                <span>Daily Coin Summary &amp; POS Settlements</span>
              </h3>
              <span className="text-[11px] text-gray-500">
                {dailySummary.length} Active Days
              </span>
            </div>

            {dailySummary.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-500 bg-cream-50/50 rounded-xl border border-cream-200">
                No verified transactions recorded for this month.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-cream-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-cream-100/60 border-b border-cream-200 text-gray-600 font-bold uppercase text-[10px]">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Bills Count</th>
                      <th className="py-2.5 px-3">Customer Coins Redeemed</th>
                      <th className="py-2.5 px-3">Amount Collected (₹)</th>
                      <th className="py-2.5 px-3">Partner Reward Coins</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {dailySummary.map((row) => (
                      <tr key={row.date} className="hover:bg-cream-50/60">
                        <td className="py-2.5 px-3 font-mono font-bold text-darkbrown-900">
                          {new Date(row.date).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-gray-700">
                          {row.billsCount} bills
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-800">
                          {row.coinsRedeemed} Coins
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-800">
                          ₹{row.collected.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-black text-amber-950 bg-amber-50/50">
                          +{row.partnerCoins} Coins
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 3 & 4. Per-Bill & Customer-Wise Transaction Details */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-darkbrown-900 uppercase tracking-wide flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-700" />
                <span>Per-Bill &amp; Customer-Wise Transaction Breakdown ({monthCompletedBills.length})</span>
              </h3>
            </div>

            {monthCompletedBills.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-500 bg-cream-50/50 rounded-xl border border-cream-200">
                No completed bills found for {selectedMonth}.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-cream-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-cream-100/60 border-b border-cream-200 text-gray-600 font-bold uppercase text-[10px]">
                      <th className="py-2.5 px-3">Bill / Receipt</th>
                      <th className="py-2.5 px-3">Customer Details</th>
                      <th className="py-2.5 px-3">Original Bill</th>
                      <th className="py-2.5 px-3">Coins Redeemed</th>
                      <th className="py-2.5 px-3">Cashier Collected</th>
                      <th className="py-2.5 px-3">Partner Reward</th>
                      <th className="py-2.5 px-3">Payment Method</th>
                      <th className="py-2.5 px-3">Date &amp; Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {monthCompletedBills.map((b) => {
                      const reward =
                        b.partnerRewardCoins ||
                        Math.round((b.originalBillAmount || b.billAmount || 0) * 0.05 * partnerBonusMultiplier);

                      return (
                        <tr key={b.id} className="hover:bg-cream-50/60">
                          <td className="py-2.5 px-3 font-mono font-bold text-blue-950">
                            <div>#{b.billNumber}</div>
                            {b.receiptNumber && (
                              <span className="text-[10px] text-emerald-700 block font-normal">
                                {b.receiptNumber}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-darkbrown-900 block">{b.customerName}</span>
                            <span className="text-[10px] text-gray-500 font-mono">{b.customerPhone}</span>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-darkbrown-900">
                            ₹{b.originalBillAmount || b.billAmount}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-amber-700">
                            {b.coinsToRedeem} Coins
                          </td>
                          <td className="py-2.5 px-3 font-mono font-black text-emerald-800">
                            ₹{b.payableAmount}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-black text-amber-900 bg-amber-50/40">
                            +{reward} Coins
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded-full bg-cream-100 text-darkbrown-800 block w-max">
                              {b.paymentMethod || 'In-Store'}
                            </span>
                            {b.utrNumber && (
                              <span className="font-mono text-[9px] text-blue-900 block mt-0.5">
                                UTR: {b.utrNumber}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-gray-500 whitespace-nowrap">
                            {b.createdAt ? new Date(b.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: DEDICATED STORE REGISTRATION & UPI SETTINGS (Section 3) */}
      {activeTab === 'settings' && (
        <div className="bg-white rounded-3xl border border-cream-300 p-5 sm:p-7 shadow-2xs space-y-6 animate-in fade-in">
          <div>
            <h2 className="text-base sm:text-lg font-black text-darkbrown-900 flex items-center gap-2">
              <Settings className="w-5 h-5 text-blue-700" />
              <span>Store Configuration &amp; Merchant UPI Settings</span>
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Every store registers exactly ONE UPI ID. Customer in-store payments are directed straight to your registered UPI ID.
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Partner Store Name
                </label>
                <input
                  type="text"
                  value={shopNameInput}
                  onChange={(e) => setShopNameInput(e.target.value)}
                  className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs font-bold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Store Category
                </label>
                <input
                  type="text"
                  value={storeCategoryInput}
                  onChange={(e) => setStoreCategoryInput(e.target.value)}
                  placeholder="e.g. Organic Groceries & Millets"
                  className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs font-bold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Store Owner Name (Registered)
                </label>
                <input
                  type="text"
                  value={activePartner.ownerName}
                  disabled
                  className="w-full px-3 py-2 bg-gray-100 border border-gray-300 rounded-xl text-xs text-gray-600 font-bold cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Registered Mobile Number
                </label>
                <input
                  type="text"
                  value={activePartner.mobile}
                  disabled
                  className="w-full px-3 py-2 bg-gray-100 border border-gray-300 rounded-xl text-xs font-mono text-gray-600 font-bold cursor-not-allowed"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Store Address
                </label>
                <input
                  type="text"
                  value={shopAddressInput}
                  onChange={(e) => setShopAddressInput(e.target.value)}
                  className="w-full px-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-blue-700 font-semibold"
                  required
                />
              </div>
            </div>

            {/* PARTNER STORE SHOWCASE IMAGES (UP TO 4 PHOTOS) */}
            <div className="bg-gradient-to-br from-amber-50/70 via-cream-50/80 to-emerald-50/50 border-2 border-amber-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200/60 pb-3">
                <div>
                  <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-amber-700" />
                    <span>Store Showcase Photos (Up to 4 Images)</span>
                  </h3>
                  <p className="text-xs text-gray-600 mt-0.5">
                    Upload photos of your storefront, aisles, counter, and organic products. Customers will see these in "View Store Details".
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold bg-amber-100 text-amber-900 px-2.5 py-1 rounded-full">
                    {storeImages.filter(Boolean).length}/4 Photos
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveStoreImagesNow}
                    disabled={isSavingImages}
                    className="px-3 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded-xl text-xs font-bold transition-all shadow-2xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {isSavingImages ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    <span>{isSavingImages ? 'Saving...' : 'Save Photos'}</span>
                  </button>
                </div>
              </div>

              {imageNotice && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-xs font-bold text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{imageNotice}</span>
                </div>
              )}

              {/* 4 Image Slots Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                {[0, 1, 2, 3].map((slotIdx) => {
                  const imgUrl = storeImages[slotIdx];
                  return (
                    <div
                      key={slotIdx}
                      className="relative rounded-2xl border-2 border-dashed border-amber-300 hover:border-amber-400 bg-white p-2.5 flex flex-col items-center justify-center text-center transition-all overflow-hidden group min-h-[140px] shadow-2xs"
                    >
                      {imgUrl ? (
                        <div className="w-full h-full flex flex-col items-center">
                          <div className="relative w-full h-24 rounded-xl overflow-hidden bg-black/5 mb-2">
                            <img
                              src={imgUrl}
                              alt={`Store Photo ${slotIdx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute top-1 left-1 bg-darkbrown-900/80 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md">
                              #{slotIdx + 1}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 w-full justify-center">
                            {/* Replace button with hidden file input */}
                            <label
                              htmlFor={`store-img-replace-${slotIdx}`}
                              className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[10px] font-bold cursor-pointer transition-colors flex items-center gap-1"
                              title="Replace Photo"
                            >
                              <Upload className="w-2.5 h-2.5" />
                              <span>Replace</span>
                            </label>
                            <input
                              id={`store-img-replace-${slotIdx}`}
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleStoreImageUpload(slotIdx, e)}
                              className="hidden"
                            />

                            {/* Delete button */}
                            <button
                              type="button"
                              onClick={() => handleRemoveStoreImage(slotIdx)}
                              className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[10px] font-bold transition-colors flex items-center gap-1 cursor-pointer"
                              title="Delete Photo"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label
                          htmlFor={`store-img-upload-${slotIdx}`}
                          className="w-full h-full flex flex-col items-center justify-center cursor-pointer py-4 hover:bg-amber-50/50 rounded-xl transition-colors"
                        >
                          <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center mb-1.5 shadow-2xs">
                            <Upload className="w-4 h-4" />
                          </div>
                          <span className="text-[11px] font-black text-darkbrown-900">
                            Photo #{slotIdx + 1}
                          </span>
                          <span className="text-[9px] text-gray-500 mt-0.5">Click to Upload</span>
                          <input
                            id={`store-img-upload-${slotIdx}`}
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleStoreImageUpload(slotIdx, e)}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SINGLE UPI ID CONFIGURATION (Section 3) */}
            <div className="bg-gradient-to-br from-blue-50/70 to-indigo-50/40 border-2 border-blue-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-blue-950 flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-blue-700" />
                    <span>Store Merchant UPI ID &amp; QR Code (Exactly One UPI ID)</span>
                  </h3>
                  <p className="text-xs text-blue-900/80 mt-0.5">
                    Customer UPI payments for in-store bills are routed exclusively to this UPI ID.
                  </p>
                </div>
                <span className="bg-blue-100 text-blue-800 text-[10px] font-black px-2 py-0.5 rounded-full uppercase shrink-0">
                  Direct Settlement
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-bold text-blue-950 mb-1">
                    Store UPI ID (VPA) *
                  </label>
                  <input
                    type="text"
                    value={upiInput}
                    onChange={(e) => setUpiInput(e.target.value.trim())}
                    placeholder="e.g. kovaiorganics@okhdfcbank"
                    className="w-full px-3 py-2.5 bg-white border border-blue-300 rounded-xl text-xs font-mono font-bold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                    required
                  />
                  <span className="text-[10px] text-gray-500 mt-1 block">
                    Must be in standard UPI format (e.g. mobile@bank or shopname@upi).
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-blue-950 mb-1">
                    MG Coin Redemption Percentage (%) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="50"
                      step="1"
                      data-testid="partner-setting-redemption-cap"
                      value={discountCapInput}
                      onChange={(e) => setDiscountCapInput(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-mono font-bold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                      required
                    />
                    <span className="absolute right-3.5 top-2 text-xs font-bold text-gray-500">%</span>
                  </div>
                  <span className="text-[10px] text-gray-500 mt-1 block">
                    Maximum bill percentage customer can redeem using MG Coins (0% to 50%, e.g. 50%).
                  </span>
                </div>
              </div>

              {/* CORRECTION 3: DEDICATED PARTNER PERCENTAGE & BONUS MULTIPLIER CONFIGURATION */}
              <div className="pt-3 border-t border-blue-200/70 space-y-3" data-testid="partner-business-settings-panel">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-blue-950 uppercase tracking-wide">
                    Partner Store Percentages &amp; Bonus Multiplier Controls
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                    Own Store Only
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-blue-950 mb-1">
                      Partner Commission Percentage (%) *
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        max="50"
                        step="0.5"
                        data-testid="partner-setting-commission-rate"
                        value={commissionRateInput}
                        onChange={(e) => setCommissionRateInput(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-mono font-bold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                        required
                      />
                      <span className="absolute right-3.5 top-2 text-xs font-bold text-gray-500">%</span>
                    </div>
                    <span className="text-[10px] text-gray-500 mt-1 block">
                      Store commission rate applied to your partner bills (0% to 50%, e.g. 8%).
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-blue-950 mb-1">
                      Special Coin Bonus Multiplier (x) *
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="1"
                        max="5"
                        step="0.1"
                        data-testid="partner-setting-bonus-multiplier"
                        value={bonusMultiplierInput}
                        onChange={(e) => setBonusMultiplierInput(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-mono font-bold text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-2xs"
                        required
                      />
                      <span className="absolute right-3.5 top-2 text-xs font-bold text-gray-500">x</span>
                    </div>
                    <span className="text-[10px] text-gray-500 mt-1 block">
                      Store coin reward multiplier displayed to shoppers &amp; used in billing (1.0x to 5.0x, e.g. 1.5x).
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-blue-950 mb-1">
                      Promotional Offer Start Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={offerStartDateInput}
                      onChange={(e) => setOfferStartDateInput(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-bold text-darkbrown-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-blue-950 mb-1">
                      Promotional Offer End Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={offerEndDateInput}
                      onChange={(e) => setOfferEndDateInput(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-bold text-darkbrown-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-blue-950 mb-1">
                    Store Offer Eligibility Rules / Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={eligibilityRulesInput}
                    onChange={(e) => setEligibilityRulesInput(e.target.value)}
                    placeholder="e.g. Valid on all organic groceries & millet products above ₹100"
                    className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs text-darkbrown-900"
                  />
                </div>
              </div>

              {/* Registered Bank Account Details for Receivable Withdrawals (Correction #9) */}
              <div className="pt-3 border-t border-blue-200/70 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-blue-950 uppercase tracking-wide flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-blue-700" />
                    <span>Registered Bank Account Details (For Partner Receivable Withdrawals)</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-blue-950 mb-1">Account Holder Name</label>
                    <input
                      type="text"
                      value={bankAccountHolderInput}
                      onChange={(e) => setBankAccountHolderInput(e.target.value)}
                      placeholder="Registered account holder name"
                      className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-bold text-darkbrown-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-blue-950 mb-1">Bank Name</label>
                    <input
                      type="text"
                      value={bankNameInput}
                      onChange={(e) => setBankNameInput(e.target.value)}
                      placeholder="e.g. HDFC Bank / SBI"
                      className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-bold text-darkbrown-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-blue-950 mb-1">Bank Account Number</label>
                    <input
                      type="text"
                      value={bankAccountNumberInput}
                      onChange={(e) => setBankAccountNumberInput(e.target.value.replace(/\s/g, ''))}
                      placeholder="Account number"
                      className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-mono font-bold text-darkbrown-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-blue-950 mb-1">IFSC Code</label>
                    <input
                      type="text"
                      maxLength={11}
                      value={bankIfscCodeInput}
                      onChange={(e) => setBankIfscCodeInput(e.target.value.toUpperCase())}
                      placeholder="e.g. HDFC0001234"
                      className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-mono font-bold uppercase text-darkbrown-900"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic QR Code Preview */}
              <div className="bg-white p-4 rounded-xl border border-blue-100 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-24 h-24 bg-cream-50 border border-blue-200 rounded-xl p-2 flex items-center justify-center shrink-0 shadow-inner">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
                      `upi://pay?pa=${encodeURIComponent(upiInput || 'magizhcafee-3@okhdfcbank')}&pn=${encodeURIComponent(activePartner.shopName)}&cu=INR`
                    )}`}
                    alt="Store UPI QR Code"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="text-xs text-gray-600 space-y-1">
                  <span className="font-extrabold text-blue-950 block">Live Store UPI QR Preview</span>
                  <p className="text-[11px]">
                    Payee: <strong className="text-darkbrown-900">{activePartner.shopName}</strong>
                  </p>
                  <p className="text-[11px]">
                    VPA: <strong className="font-mono text-blue-800">{upiInput}</strong>
                  </p>
                  <span className="text-[10px] text-emerald-700 font-bold block pt-1">
                    &bull; Scanning this QR inside GPay/PhonePe pays directly to your store account.
                  </span>
                </div>
              </div>
            </div>

            {settingsError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                <span>{settingsError}</span>
              </div>
            )}

            {settingsSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-xs font-bold text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{settingsSuccess}</span>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isSavingSettings}
                className="px-6 py-2.5 bg-blue-900 hover:bg-blue-800 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {isSavingSettings ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-amber-300" />
                )}
                <span>Save Store Settings &amp; UPI ID</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Legacy Modal POS In-Store Billing (Preserved for tests) */}
      {isBillingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-darkbrown-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-cream-300 w-full max-w-lg overflow-hidden animate-in zoom-in-95">
            <div className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white p-5 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-sm sm:text-base">In-Store MG Coin POS Billing</h3>
                <p className="text-xs text-blue-200">{activePartner.shopName}</p>
              </div>
              <button
                onClick={() => setIsBillingModalOpen(false)}
                className="text-white/80 hover:text-white p-1 rounded-full hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProcessInStoreTransaction} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-gray-700 font-bold mb-1">Customer Mobile Number *</label>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={posCustomerPhone}
                    onChange={(e) => setPosCustomerPhone(e.target.value.replace(/\D/g, ''))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleLookupCustomer();
                      }
                    }}
                    placeholder="Enter 10-digit mobile number"
                    className="flex-1 p-2 bg-cream-50 border border-cream-300 rounded-xl font-bold"
                  />
                  <button
                    type="button"
                    onClick={handleLookupCustomer}
                    disabled={isLookingUpCustomer}
                    className="px-3 py-2 bg-blue-800 text-white rounded-xl font-bold flex items-center gap-1"
                  >
                    {isLookingUpCustomer ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                    <span>Lookup</span>
                  </button>
                </div>
                {customerLookupError && (
                  <p className="text-[11px] text-red-600 font-bold mt-1">{customerLookupError}</p>
                )}
                {posCustomer && (
                  <p className="text-[11px] text-emerald-800 font-bold mt-1">
                    Customer: {posCustomer.name} &bull; Coins: {posCustomerCoins}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Bill Amount (₹) *</label>
                <input
                  type="number"
                  min="1"
                  value={posBillAmount}
                  onChange={(e) => {
                    const amt = Number(e.target.value);
                    setPosBillAmount(amt);
                    const cap = Math.floor(amt * (partnerCapPercent / 100));
                    setPosCoinsToRedeem(Math.min(posCustomerCoins, cap));
                  }}
                  className="w-full p-2 bg-cream-50 border border-cream-300 rounded-xl font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">
                  MG Coins to Redeem (Max {partnerCapPercent}%: ₹{Math.floor(posBillAmount * (partnerCapPercent / 100))}) *
                </label>
                <input
                  type="number"
                  min="0"
                  max={Math.floor(posBillAmount * (partnerCapPercent / 100))}
                  value={posCoinsToRedeem}
                  onChange={(e) => setPosCoinsToRedeem(Number(e.target.value))}
                  className="w-full p-2 bg-cream-50 border border-cream-300 rounded-xl font-bold"
                />
              </div>

              <div>
                <label className="block text-gray-700 font-bold mb-1">Item Purchase Summary</label>
                <input
                  type="text"
                  value={posSummary}
                  onChange={(e) => setPosSummary(e.target.value)}
                  className="w-full p-2 bg-cream-50 border border-cream-300 rounded-xl"
                />
              </div>

              {posError && (
                <p className="text-[11px] text-red-600 font-bold bg-red-50 p-2 rounded-xl border border-red-200">
                  {posError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-cream-200">
                <button
                  type="button"
                  onClick={() => setIsBillingModalOpen(false)}
                  className="px-4 py-2 border border-cream-300 text-gray-700 rounded-xl font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingBill || !posCustomer}
                  className="px-4 py-2 bg-gradient-to-r from-mgcoin-600 to-amber-600 text-white rounded-xl font-extrabold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmittingBill ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Receipt className="w-3.5 h-3.5" />}
                  <span>Generate In-Store Bill</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
