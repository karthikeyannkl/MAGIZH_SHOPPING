import React, { useState, useEffect } from 'react';
import {
  Crown,
  Wallet,
  TrendingUp,
  User as UserIcon,
  CheckCircle2,
  Edit,
  Building,
  Home,
  Save,
  X,
  ArrowLeft,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  Share2
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import { User as ShoppingUser } from '../../types';
import { UserProfile as MgMemberProfile, IncomeDisplaySummary } from '../../types/mg';
import { MembershipActivation } from './MgMembershipActivation';
import { ReferralHub } from './MgReferralHub';
import { WalletsRewards } from './MgWalletsRewards';
import { MgLevelTracking } from './MgLevelTracking';
import { MgMultiPlanHub } from './MgMultiPlanHub';

interface MgMembershipPortalProps {
  shoppingUser: ShoppingUser;
  initialSponsorCode?: string;
  initialSubTab?: 'plans' | 'membership' | 'wallets' | 'leveltracking';
  initialWalletFilter?: 'ALL' | 'SHOPPING_CASH' | 'MG_COIN' | 'WITHDRAWAL_CASH';
  onNavigateShopping: () => void;
}

export const MgMembershipPortal: React.FC<MgMembershipPortalProps> = ({
  shoppingUser,
  initialSponsorCode = '',
  initialSubTab = 'plans',
  initialWalletFilter = 'ALL',
  onNavigateShopping
}) => {
  const [mgMember, setMgMember] = useState<MgMemberProfile | null>(null);
  const [incomeSummary, setIncomeSummary] = useState<IncomeDisplaySummary | null>(null);
  const [isLoadingBridge, setIsLoadingBridge] = useState(true);
  const [activeTab, setActiveTab] = useState<'plans' | 'membership' | 'wallets' | 'leveltracking'>(
    initialSubTab === 'membership' ? 'plans' : initialSubTab
  );

  useEffect(() => {
    if (initialSubTab) {
      setActiveTab(initialSubTab === 'membership' ? 'plans' : initialSubTab);
    }
  }, [initialSubTab, initialWalletFilter]);

  // Join MG Membership onboarding state (pre-filled from authenticated Shopping User — NO second password!)
  const [joinName, setJoinName] = useState(shoppingUser.name || '');
  const [joinEmail, setJoinEmail] = useState(shoppingUser.email || '');
  const [joinPhone, setJoinPhone] = useState(shoppingUser.mobile || '');
  const [sponsorInput, setSponsorInput] = useState(initialSponsorCode || '');
  const [sponsorValidation, setSponsorValidation] = useState<{ valid: boolean; name?: string; error?: string } | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    if (shoppingUser.name && !joinName) setJoinName(shoppingUser.name);
    if (shoppingUser.email && !joinEmail) setJoinEmail(shoppingUser.email);
    if (shoppingUser.mobile && !joinPhone) setJoinPhone(shoppingUser.mobile);
  }, [shoppingUser.id, shoppingUser.name, shoppingUser.email, shoppingUser.mobile]);

  // Edit Profile & Dual Bank Accounts Modal
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('Tamil Nadu');
  const [pincode, setPincode] = useState('');
  const [primaryBankSlot, setPrimaryBankSlot] = useState<1 | 2>(1);
  const [bankHolderName, setBankHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [upiId, setUpiId] = useState('');
  const [bankHolderName2, setBankHolderName2] = useState('');
  const [bankName2, setBankName2] = useState('');
  const [bankAccountNumber2, setBankAccountNumber2] = useState('');
  const [bankIfsc2, setBankIfsc2] = useState('');
  const [upiId2, setUpiId2] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const loadBridgeStatus = async () => {
    if (!shoppingUser?.id) return;
    setIsLoadingBridge(true);
    try {
      const qs = new URLSearchParams();
      if (shoppingUser.email) qs.set('email', shoppingUser.email);
      if (shoppingUser.mobile) qs.set('phone', shoppingUser.mobile);
      const res = await fetch(`/api/mg/bridge/status/${encodeURIComponent(shoppingUser.id)}?${qs.toString()}`);
      const data = await res.json();
      if (data.success && data.hasMembershipProfile && data.member) {
        setMgMember(data.member);
        if (data.incomeSummary) setIncomeSummary(data.incomeSummary);
        syncEditFields(data.member);
        fetchOwnBankAccounts(data.member.member_id);
      } else {
        setMgMember(null);
      }
    } catch (err) {
      console.error('Failed to check MG Membership bridge status:', err);
    } finally {
      setIsLoadingBridge(false);
    }
  };

  const syncEditFields = (m: MgMemberProfile) => {
    setAddressLine1(m.address_line1 || '');
    setCity(m.city || '');
    setState(m.state || 'Tamil Nadu');
    setPincode(m.pincode || '');
    setBankHolderName(m.bank_holder_name || m.name || '');
    setBankName(m.bank_name || '');
    setBankAccountNumber(m.bank_account_number || '');
    setBankIfsc(m.bank_ifsc || '');
    setUpiId(m.upi_id || '');
  };

  const fetchOwnBankAccounts = async (memberId: string) => {
    try {
      const res = await fetch(`/api/mg/user/bank-accounts/${encodeURIComponent(memberId)}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.bankAccounts)) {
        const acc1 = data.bankAccounts.find((a: any) => a.account_slot === 1);
        const acc2 = data.bankAccounts.find((a: any) => a.account_slot === 2);
        if (acc1) {
          setBankHolderName(acc1.account_holder_name || shoppingUser.name || '');
          setBankName(acc1.bank_name || '');
          setBankAccountNumber(acc1.account_number || '');
          setBankIfsc(acc1.ifsc_code || '');
          setUpiId(acc1.upi_id || '');
        }
        if (acc2) {
          setBankHolderName2(acc2.account_holder_name || '');
          setBankName2(acc2.bank_name || '');
          setBankAccountNumber2(acc2.account_number || '');
          setBankIfsc2(acc2.ifsc_code || '');
          setUpiId2(acc2.upi_id || '');
        }
        const primary = data.bankAccounts.find((a: any) => a.is_primary);
        setPrimaryBankSlot(primary?.account_slot === 2 ? 2 : 1);
      }
    } catch (err) {
      console.error('Failed to load member bank accounts:', err);
    }
  };

  const validateSponsorCode = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setSponsorValidation(null);
      return;
    }
    try {
      const res = await fetch(`/api/mg/referral/validate/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (data.success && data.valid) {
        setSponsorValidation({ valid: true, name: data.sponsorName });
      } else {
        setSponsorValidation({ valid: false, error: data.error || 'Sponsor ID not found' });
      }
    } catch (_) {
      setSponsorValidation({ valid: false, error: 'Could not validate Sponsor ID' });
    }
  };

  useEffect(() => {
    loadBridgeStatus();
  }, [shoppingUser?.id]);

  useEffect(() => {
    if (initialSponsorCode) {
      setSponsorInput(initialSponsorCode);
      validateSponsorCode(initialSponsorCode);
    }
  }, [initialSponsorCode]);

  const handleJoinMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);

    const cleanName = (joinName || shoppingUser.name || '').trim();
    const cleanEmail = (joinEmail || shoppingUser.email || '').trim().toLowerCase();
    const cleanPhone = (joinPhone || shoppingUser.mobile || '').trim().replace(/\D/g, '');

    if (cleanName.length < 2) {
      setJoinError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setJoinError('Please enter a valid email address.');
      return;
    }
    if (!/^\d{10}$/.test(cleanPhone)) {
      setJoinError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setIsJoining(true);
    try {
      const res = await fetch('/api/mg/bridge/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shoppingUserId: shoppingUser.id,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          sponsorId: sponsorInput.trim().toUpperCase() || undefined
        })
      });
      const data = await res.json();
      if (res.ok && data.success && data.member) {
        setMgMember(data.member);
        if (data.incomeSummary) setIncomeSummary(data.incomeSummary);
        syncEditFields(data.member);
        StorageService.syncUnifiedMemberProfile(shoppingUser.id);
        try {
          sessionStorage.removeItem('magizh_pending_sponsor');
          sessionStorage.removeItem('pending_sponsor_code');
        } catch (_) {}
      } else {
        setJoinError(data.error || 'Could not create MG Membership profile. Please check your details and try again.');
      }
    } catch (err: any) {
      setJoinError(err.message || 'Network error while joining MG Membership.');
    } finally {
      setIsJoining(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mgMember) return;
    setIsSaving(true);
    try {
      const bankAccountsPayload: any[] = [];
      if (bankHolderName.trim() || bankName.trim() || bankAccountNumber.trim() || bankIfsc.trim() || upiId.trim()) {
        bankAccountsPayload.push({
          account_slot: 1,
          account_holder_name: bankHolderName.trim(),
          bank_name: bankName.trim(),
          account_number: bankAccountNumber.trim(),
          ifsc_code: bankIfsc.trim().toUpperCase(),
          upi_id: upiId.trim(),
          is_primary: primaryBankSlot === 1
        });
      }
      if (bankHolderName2.trim() || bankName2.trim() || bankAccountNumber2.trim() || bankIfsc2.trim() || upiId2.trim()) {
        bankAccountsPayload.push({
          account_slot: 2,
          account_holder_name: bankHolderName2.trim(),
          bank_name: bankName2.trim(),
          account_number: bankAccountNumber2.trim(),
          ifsc_code: bankIfsc2.trim().toUpperCase(),
          upi_id: upiId2.trim(),
          is_primary: primaryBankSlot === 2
        });
      }

      const res = await fetch(`/api/mg/user/profile/${encodeURIComponent(mgMember.member_id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: { line1: addressLine1, city, state, pincode },
          bankDetails: { holderName: bankHolderName, bankName, accountNumber: bankAccountNumber, ifsc: bankIfsc, upiId },
          bankAccounts: bankAccountsPayload,
          primaryBankSlot
        })
      });
      const data = await res.json();
      if (data.success) {
        setIsEditProfileOpen(false);
        loadBridgeStatus();
      }
    } catch (err) {
      console.error('Failed to update MG profile:', err);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoadingBridge) {
    return (
      <div className="max-w-3xl mx-auto my-12 p-8 bg-white rounded-3xl border border-cream-200 text-center space-y-3 shadow-sm">
        <Crown className="w-10 h-10 mx-auto text-amber-600 animate-pulse" />
        <p className="text-sm font-black text-darkbrown-900">Loading Your Unified MG Membership Account...</p>
        <p className="text-xs text-gray-500">Checking linked Magizh Shopping profile for {shoppingUser.name}</p>
      </div>
    );
  }

  // CASE B: Authenticated Shopping User does not have an MG Membership Profile yet -> Seamless 1-Click Join (No Second Password!)
  if (!mgMember) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-8 pb-24 space-y-6">
        <button
          type="button"
          onClick={onNavigateShopping}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-magizh-800 hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Magizh Shopping</span>
        </button>

        <div className="bg-white rounded-3xl border border-cream-200 shadow-xl overflow-hidden">
          <div className="bg-gradient-to-r from-magizh-900 via-darkbrown-900 to-amber-900 text-white p-6 sm:p-8 space-y-2">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-2xl bg-amber-500/20 border border-amber-400/30 text-amber-300">
                <Crown className="w-6 h-6" />
              </span>
              <span className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                Single Sign-On • Same Magizh Account
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white">Join MG Membership</h1>
            <p className="text-xs text-cream-200 leading-relaxed">
              Activate MG Membership right inside your existing Magizh Shopping account. Unlock ₹1,000 Shopping Cash + 1,000 MG Coins upon ₹1,100 approval, 4-tier Referral Income, and Level 1–7 Sales Incentives.
            </p>
          </div>

          <form onSubmit={handleJoinMembership} className="p-6 sm:p-8 space-y-5 text-xs">
            {/* Verified Shopping Account Info (Pre-filled & Editable if missing — Zero Second Password!) */}
            <div className="bg-cream-50 p-4 rounded-2xl border border-cream-200 space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] font-black text-magizh-900 uppercase">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Linked Magizh Shopping Customer Account (No Second Password)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-darkbrown-900">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">Mobile Number (10 digits) *</label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={joinPhone}
                    onChange={(e) => setJoinPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit mobile"
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={joinEmail}
                    onChange={(e) => setJoinEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* Sponsor Referral Code (Optional or Locked from /join/:refCode) */}
            <div className="space-y-1.5">
              <label className="block font-black text-darkbrown-900 flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5 text-amber-600" />
                <span>Sponsor MG Member ID (Optional)</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="e.g. MG00000"
                  value={sponsorInput}
                  onChange={(e) => setSponsorInput(e.target.value.toUpperCase())}
                  onBlur={() => validateSponsorCode(sponsorInput)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-cream-300 font-mono font-bold uppercase focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <button
                  type="button"
                  onClick={() => validateSponsorCode(sponsorInput)}
                  className="px-4 py-2.5 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-900 font-black"
                >
                  Verify
                </button>
              </div>
              {sponsorValidation && (
                <p className={`text-[11px] font-bold flex items-center gap-1 ${sponsorValidation.valid ? 'text-emerald-700' : 'text-red-600'}`}>
                  {sponsorValidation.valid ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verified Sponsor: {sponsorValidation.name} ({sponsorInput.toUpperCase()})</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{sponsorValidation.error}</span>
                    </>
                  )}
                </p>
              )}
            </div>

            {joinError && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{joinError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isJoining}
              className="w-full py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-black text-sm shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isJoining ? 'Creating MG Member Profile...' : 'Continue & Create My MG Membership Profile'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // CASE A: Authenticated Shopping Customer has an MG Member Profile -> Full Integrated MG Dashboard
  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 pb-24 space-y-6">
      {/* MEMBER IDENTITY HEADER BANNER */}
      <div className="bg-white rounded-3xl border border-cream-200 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-magizh-700 to-amber-500 text-white flex items-center justify-center font-black text-xl shadow-md shrink-0">
            {mgMember.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-darkbrown-900">{mgMember.name}</h2>
              <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                {mgMember.member_id}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  mgMember.membership_status === 'ACTIVE'
                    ? 'bg-emerald-100 text-emerald-800'
                    : mgMember.membership_status === 'PAYMENT_SUBMITTED'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-gray-100 text-gray-700'
                }`}
              >
                {mgMember.membership_status}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              {mgMember.email} • {mgMember.phone} • Sponsor: {mgMember.sponsor_id || 'Direct'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onNavigateShopping}
            className="px-3.5 py-2 rounded-xl bg-magizh-50 hover:bg-magizh-100 text-magizh-900 border border-magizh-200 text-xs font-bold transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Shopping</span>
          </button>
          <button
            type="button"
            onClick={() => setIsEditProfileOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-900 text-xs font-bold transition-colors flex items-center gap-1.5"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>Edit Profile &amp; Bank</span>
          </button>
        </div>
      </div>

      {/* MEMBER DASHBOARD: TOTAL INCOME SUMMARY STRIP (DISPLAY-ONLY) */}
      {incomeSummary && (
        <div className="bg-white rounded-3xl border border-cream-200 p-4 sm:p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 flex-1">
            <div className="bg-cream-50 rounded-2xl p-3 border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Level Incentive</span>
              <span className="text-sm sm:text-lg font-black text-amber-800 mt-0.5 block">
                ₹{incomeSummary.levelIncentiveIncome.toLocaleString()}
              </span>
            </div>
            <div className="bg-cream-50 rounded-2xl p-3 border border-cream-200">
              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">Referral Income</span>
              <span className="text-sm sm:text-lg font-black text-emerald-700 mt-0.5 block">
                ₹{incomeSummary.referralIncome.toLocaleString()}
              </span>
            </div>
            <div className="bg-emerald-50 rounded-2xl p-3 border border-emerald-200">
              <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">Total Income</span>
              <span className="text-sm sm:text-lg font-black text-emerald-950 mt-0.5 block">
                ₹{incomeSummary.totalIncomeDisplay.toLocaleString()}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('wallets')}
            className="px-4 py-2.5 rounded-2xl bg-darkbrown-900 hover:bg-black text-amber-300 text-xs font-black transition-all shrink-0 self-start md:self-center"
          >
            Open Withdrawal →
          </button>
        </div>
      )}

      {/* 4 MAIN MG MEMBERSHIP SUB-TABS (MULTI-PLAN + PRESERVED STARTER TABS) */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-cream-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('plans')}
          className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-black whitespace-nowrap transition-all ${
            activeTab === 'plans'
              ? 'bg-amber-600 text-white shadow-md'
              : 'bg-white text-darkbrown-800 hover:bg-cream-100 border border-cream-200'
          }`}
        >
          <Sparkles className="w-4 h-4 text-amber-200" />
          <span>1. Membership Plans</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('membership')}
          className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-black whitespace-nowrap transition-all ${
            activeTab === 'membership'
              ? 'bg-darkbrown-900 text-amber-400 shadow-md'
              : 'bg-white text-darkbrown-800 hover:bg-cream-100 border border-cream-200'
          }`}
        >
          <Crown className="w-4 h-4 text-amber-400" />
          <span>2. Starter &amp; Referrals</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('wallets')}
          className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-black whitespace-nowrap transition-all ${
            activeTab === 'wallets'
              ? 'bg-darkbrown-900 text-amber-400 shadow-md'
              : 'bg-white text-darkbrown-800 hover:bg-cream-100 border border-cream-200'
          }`}
        >
          <Wallet className="w-4 h-4 text-amber-400" />
          <span>3. Wallets &amp; Withdrawal</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('leveltracking')}
          className={`flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-black whitespace-nowrap transition-all ${
            activeTab === 'leveltracking'
              ? 'bg-darkbrown-900 text-amber-400 shadow-md'
              : 'bg-white text-darkbrown-800 hover:bg-cream-100 border border-cream-200'
          }`}
        >
          <TrendingUp className="w-4 h-4 text-amber-400" />
          <span>4. Starter Level Tracking</span>
        </button>
      </div>

      {/* SUB-TAB 1: MULTI-PLAN MEMBERSHIP HUB */}
      {activeTab === 'plans' && (
        <MgMultiPlanHub
          memberId={mgMember.member_id}
          shoppingUser={shoppingUser}
          onRefreshParent={loadBridgeStatus}
          onOpenWallets={() => setActiveTab('wallets')}
        />
      )}

      {/* SUB-TAB 2: STARTER MEMBERSHIP ACTIVATION + REFERRAL HUB */}
      {activeTab === 'membership' && (
        <div className="space-y-6">
          <MembershipActivation user={mgMember} onActivated={loadBridgeStatus} />
          <ReferralHub user={mgMember} />
        </div>
      )}

      {/* SUB-TAB 2: SEPARATE 3-WALLET LEDGERS + TOTAL INCOME DISPLAY + WITHDRAWAL */}
      {activeTab === 'wallets' && <WalletsRewards user={mgMember} initialFilter={initialWalletFilter} />}

      {/* SUB-TAB 3: MG LEVEL TRACKING (L1-L7, OPTION A / OPTION B) */}
      {activeTab === 'leveltracking' && <MgLevelTracking user={mgMember} />}

      {/* MODAL: EDIT ADDRESS & DUAL BANK ACCOUNTS */}
      {isEditProfileOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-cream-300 p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <Edit className="w-4 h-4 text-amber-600" />
                <span>Edit Address &amp; Bank Details</span>
              </h3>
              <button onClick={() => setIsEditProfileOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              <div className="space-y-2">
                <h4 className="font-bold text-darkbrown-900 flex items-center gap-1">
                  <Home className="w-3.5 h-3.5 text-amber-600" />
                  <span>Delivery Address</span>
                </h4>
                <input
                  type="text"
                  placeholder="Address Line 1"
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input type="text" placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  <input type="text" placeholder="State" value={state} onChange={(e) => setState(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  <input type="text" placeholder="Pincode" value={pincode} onChange={(e) => setPincode(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono" />
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-cream-200">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-darkbrown-900 flex items-center gap-1">
                    <Building className="w-3.5 h-3.5 text-amber-600" />
                    <span>Bank Account 1</span>
                  </h4>
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800 cursor-pointer">
                    <input type="radio" name="primaryBankSlot" checked={primaryBankSlot === 1} onChange={() => setPrimaryBankSlot(1)} />
                    <span>Primary Account</span>
                  </label>
                </div>
                <input type="text" placeholder="Account Holder Name" value={bankHolderName} onChange={(e) => setBankHolderName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" placeholder="Bank Name" value={bankName} onChange={(e) => setBankName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  <input type="text" placeholder="IFSC Code" value={bankIfsc} onChange={(e) => setBankIfsc(e.target.value.toUpperCase())} className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono uppercase" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" placeholder="Account Number" value={bankAccountNumber} onChange={(e) => setBankAccountNumber(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono" />
                  <input type="text" placeholder="UPI ID (e.g. name@upi)" value={upiId} onChange={(e) => setUpiId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono" />
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-cream-200">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-darkbrown-900 flex items-center gap-1">
                    <Building className="w-3.5 h-3.5 text-gray-500" />
                    <span>Bank Account 2 (Optional)</span>
                  </h4>
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800 cursor-pointer">
                    <input type="radio" name="primaryBankSlot" checked={primaryBankSlot === 2} onChange={() => setPrimaryBankSlot(2)} />
                    <span>Primary Account</span>
                  </label>
                </div>
                <input type="text" placeholder="Account 2 Holder Name" value={bankHolderName2} onChange={(e) => setBankHolderName2(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" placeholder="Bank 2 Name" value={bankName2} onChange={(e) => setBankName2(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  <input type="text" placeholder="Bank 2 IFSC Code" value={bankIfsc2} onChange={(e) => setBankIfsc2(e.target.value.toUpperCase())} className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono uppercase" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" placeholder="Bank 2 Account Number" value={bankAccountNumber2} onChange={(e) => setBankAccountNumber2(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono" />
                  <input type="text" placeholder="Bank 2 UPI ID" value={upiId2} onChange={(e) => setUpiId2(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono" />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button type="button" onClick={() => setIsEditProfileOpen(false)} className="px-4 py-2 rounded-xl font-bold text-gray-600 hover:bg-cream-100">
                  Cancel
                </button>
                <button type="submit" disabled={isSaving} className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black shadow-md flex items-center gap-1.5">
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
