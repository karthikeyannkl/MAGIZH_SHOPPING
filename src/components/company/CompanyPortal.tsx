import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Lock,
  Eye,
  EyeOff,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Phone,
  Mail,
  Link2,
  Copy,
  Check,
  Share2,
  TrendingUp,
  ArrowUpRight,
  ShoppingBag,
  Coins,
  Users,
  Filter,
  AlertCircle,
  ArrowLeft,
  ShieldAlert,
} from 'lucide-react';

const COMPANY_TOKEN_KEY = 'magizh_company_portal_token_v1';

interface CompanyPortalProps {
  onBackToStorefront: () => void;
}

export const CompanyPortal: React.FC<CompanyPortalProps> = ({ onBackToStorefront }) => {
  const [token, setToken] = useState<string>(() => {
    try {
      return sessionStorage.getItem(COMPANY_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });

  // Login form state
  const [companyIdInput, setCompanyIdInput] = useState('MG786369');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Dashboard state
  const [report, setReport] = useState<any | null>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Filters & tabs
  const [planFilter, setPlanFilter] = useState('ALL');
  const [memberFilter, setMemberFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activeTab, setActiveTab] = useState<'TREE' | 'REFERRAL' | 'UPGRADE' | 'EXPIRED_SC' | 'EXPIRED_MC'>('TREE');

  const clearCompanySession = useCallback(() => {
    setToken('');
    setReport(null);
    try {
      sessionStorage.removeItem(COMPANY_TOKEN_KEY);
    } catch {}
  }, []);

  const fetchDashboard = useCallback(
    async (activeTok: string) => {
      if (!activeTok) return;
      setLoadingDash(true);
      setDashError(null);
      try {
        const qs = new URLSearchParams();
        if (planFilter && planFilter !== 'ALL') qs.set('planId', planFilter);
        if (memberFilter.trim()) qs.set('memberId', memberFilter.trim().toUpperCase());
        if (startDate) qs.set('startDate', startDate);
        if (endDate) qs.set('endDate', endDate);
        qs.set('_t', String(Date.now()));

        const res = await fetch(`/api/mg/company/dashboard?${qs.toString()}`, {
          headers: {
            Authorization: `Bearer ${activeTok}`,
            'x-company-token': activeTok,
          },
          cache: 'no-store',
        });
        const data = await res.json().catch(() => null);
        if (res.status === 401) {
          clearCompanySession();
          setLoginError(data?.error || 'Session expired. Please sign in again.');
          return;
        }
        if (res.ok && data?.success) {
          setReport(data.report);
          if (Array.isArray(data.plans)) setPlans(data.plans);
        } else {
          setDashError(data?.error || 'Failed to load Company Dashboard.');
        }
      } catch (err: any) {
        setDashError(err?.message || 'Network error while loading Company Dashboard.');
      } finally {
        setLoadingDash(false);
      }
    },
    [planFilter, memberFilter, startDate, endDate, clearCompanySession]
  );

  useEffect(() => {
    if (token) {
      fetchDashboard(token);
    }
  }, [token]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const cleanId = companyIdInput.trim().toUpperCase();
    if (!cleanId || !passwordInput) {
      setLoginError('Please enter Company ID and password.');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await fetch('/api/mg/company/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId: cleanId, password: passwordInput }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.token) {
        setLoginError(data?.error || 'Invalid Company ID or password.');
        return;
      }
      try {
        sessionStorage.setItem(COMPANY_TOKEN_KEY, data.token);
      } catch {}
      setPasswordInput('');
      setToken(data.token);
    } catch (err: any) {
      setLoginError(err?.message || 'Network error during Company login.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (token) {
        await fetch('/api/mg/company/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'x-company-token': token },
        });
      }
    } catch {}
    clearCompanySession();
  };

  // =========================================================================
  // UNAUTHENTICATED VIEW: DEDICATED COMPANY ROOT LOGIN SCREEN
  // =========================================================================
  if (!token) {
    return (
      <div className="min-h-screen bg-cream-100 flex flex-col justify-between p-4" data-testid="company-login-screen">
        <div className="max-w-md w-full mx-auto my-auto space-y-5">
          <div className="bg-white rounded-3xl border border-cream-300 shadow-xl overflow-hidden">
            <div className="fintech-mesh-obsidian text-white p-6 space-y-2 text-center">
              <img
                src="/magizh_logo.png"
                alt="Magizh Shopping"
                className="h-12 w-auto mx-auto object-contain"
              />
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-black uppercase tracking-wider">
                <Building2 className="w-3.5 h-3.5" />
                <span>Reserved Company Root Portal</span>
              </div>
              <h1 className="text-xl font-black tracking-tight">MAGIZH SHOPPING</h1>
              <p className="text-xs text-cream-200/85">
                Dedicated Read-Only Login for Permanent Company Root Account
              </p>
            </div>

            <form onSubmit={handleLogin} className="p-5 sm:p-6 space-y-4 text-xs" data-testid="company-login-form">
              {loginError && (
                <div
                  data-testid="company-login-error"
                  className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-800 font-bold flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{loginError}</span>
                </div>
              )}

              <div>
                <label className="block font-black text-darkbrown-900 mb-1.5">Company ID</label>
                <input
                  type="text"
                  data-testid="company-id-input"
                  value={companyIdInput}
                  onChange={(e) => setCompanyIdInput(e.target.value.toUpperCase())}
                  placeholder="MG786369"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 bg-cream-50/50 font-mono font-black text-sm text-darkbrown-900 uppercase focus:outline-none focus:ring-2 focus:ring-magizh-600"
                />
              </div>

              <div>
                <label className="block font-black text-darkbrown-900 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    data-testid="company-password-input"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter Company Account password"
                    required
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-cream-300 bg-cream-50/50 font-bold text-sm text-darkbrown-900 focus:outline-none focus:ring-2 focus:ring-magizh-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-darkbrown-900 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-gray-500 mt-1.5">
                  Password is configured exclusively by Super Admin inside Admin → Company Account (MG786369).
                </p>
              </div>

              <button
                type="submit"
                data-testid="company-login-submit"
                disabled={loginLoading}
                className="w-full py-3 rounded-xl bg-magizh-800 hover:bg-magizh-900 disabled:opacity-50 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>{loginLoading ? 'Verifying...' : 'Sign In to Company Dashboard'}</span>
              </button>

              <div className="pt-2 border-t border-cream-200 flex items-center justify-between text-[11px]">
                <button
                  type="button"
                  onClick={onBackToStorefront}
                  className="text-magizh-800 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Storefront</span>
                </button>
                <span className="text-gray-400 font-semibold">Separate Company Role</span>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // AUTHENTICATED VIEW: DEDICATED READ-ONLY COMPANY DASHBOARD (MG786369)
  // =========================================================================
  const acct = report?.companyAccount || {
    companyMemberId: 'MG786369',
    companyName: 'MAGIZH SHOPPING',
    mobile: '9345151709',
    email: 'magizhcafee@gmail.com',
    referralCode: 'MG786369',
    referralLinkPath: '/register?ref=MG786369',
    status: 'ACTIVE',
  };
  const sum = report?.summary || {};
  const directTree = report?.directReferralTree || {
    totalDirectMembers: 0,
    activeDirectMembers: 0,
    pendingDirectMembers: 0,
    members: [],
  };
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://magizhgroup.in';
  const fullReferralLink = `${origin}${acct.referralLinkPath || '/register?ref=MG786369'}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(fullReferralLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {}
  };

  const handleShareLink = async () => {
    const shareText = `Join ${acct.companyName} using our official Permanent Company Referral Link!\n\nLink: ${fullReferralLink}\nCompany Root ID: ${acct.companyMemberId}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: `${acct.companyName} — Referral Link`, text: shareText, url: fullReferralLink });
        return;
      }
    } catch {}
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="min-h-screen bg-cream-100 text-darkbrown-900" data-testid="company-dashboard-screen">
      {/* Dedicated Company Portal Top Header (NO Cart, NO Checkout, NO Member Wallet) */}
      <header className="sticky top-0 z-30 bg-darkbrown-950 text-white border-b border-emerald-500/20 shadow-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/magizh_logo.png" alt="Magizh" className="h-8 w-auto object-contain shrink-0" />
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black tracking-tight truncate">MAGIZH COMPANY PORTAL</div>
              <div className="text-[10px] text-emerald-300 font-mono font-bold truncate">
                {acct.companyMemberId} • READ-ONLY SYSTEM ACCOUNT
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchDashboard(token)}
              disabled={loadingDash}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              data-testid="company-logout-btn"
              onClick={handleLogout}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 space-y-5">
        {dashError && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{dashError}</span>
          </div>
        )}

        {/* Company Account Identity & Permanent Referral Link Card */}
        <div className="fintech-mesh-obsidian text-white rounded-3xl p-4 sm:p-6 shadow-fintech border border-emerald-500/30 space-y-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-black uppercase">
                <Building2 className="w-3.5 h-3.5" />
                <span>Permanent Company Root</span>
              </span>
              <span
                data-testid="company-portal-id-badge"
                className="font-mono font-black text-xs px-3 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200"
              >
                {acct.companyMemberId}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[10px] font-black uppercase">
                <ShieldCheck className="w-3 h-3" />
                <span>{acct.status || 'ACTIVE'}</span>
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black tracking-tight break-words">
              {acct.companyName} — Company Root Dashboard
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-cream-100/95">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Phone className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>{acct.mobile || '9345151709'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 break-all">
                <Mail className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{acct.email || 'magizhcafee@gmail.com'}</span>
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-black/25 border border-emerald-400/25 p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>Permanent Company Referral Link</span>
              </div>
              <div className="font-mono text-xs sm:text-sm font-bold text-white break-all">{fullReferralLink}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={handleShareLink}
                className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Link</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white/5 border border-white/15 px-3.5 py-2.5 text-[11px] text-cream-200/90 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              <strong>Restricted Reserved System Account:</strong> Customer shopping/checkout, ordinary member wallet operations, withdrawals, ordinary member registration, and permanent identity modifications are strictly blocked for {acct.companyMemberId}.
            </span>
          </div>
        </div>

        {/* 6 Separate KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-soft space-y-1">
            <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-800">
              <span>Direct Referrals</span>
              <Users className="w-4 h-4 text-emerald-700" />
            </div>
            <div className="text-xl font-mono font-black text-darkbrown-900">{Number(sum.directReferralCount || 0)}</div>
            <p className="text-[10px] text-gray-500">{Number(sum.activeDirectReferralCount || 0)} active</p>
          </div>

          <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-soft space-y-1">
            <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-800">
              <span>Referral Ledger</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-mono font-black text-emerald-950">₹{Number(sum.companyReferralIncomeTotal || 0).toLocaleString('en-IN')}</div>
            <p className="text-[10px] text-gray-500">{Number(sum.companyReferralTransactions || 0)} tx(s)</p>
          </div>

          <div className="bg-white rounded-2xl border border-sky-200 p-4 shadow-soft space-y-1">
            <div className="flex items-center justify-between text-[10px] font-black uppercase text-sky-800">
              <span>Upgrade Ledger</span>
              <ArrowUpRight className="w-4 h-4 text-sky-600" />
            </div>
            <div className="text-xl font-mono font-black text-sky-950">₹{Number(sum.companyUpgradeAllocationTotal || 0).toLocaleString('en-IN')}</div>
            <p className="text-[10px] text-gray-500">{Number(sum.companyUpgradeTransactions || 0)} tx(s)</p>
          </div>

          <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-soft space-y-1">
            <div className="flex items-center justify-between text-[10px] font-black uppercase text-amber-800">
              <span>Expired Shop Cash</span>
              <ShoppingBag className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-xl font-mono font-black text-amber-950">₹{Number(sum.companyExpiredShoppingCashTotal || 0).toLocaleString('en-IN')}</div>
            <p className="text-[10px] text-gray-500">{Number(sum.companyExpiredShoppingCashTransactions || 0)} batch(es)</p>
          </div>

          <div className="bg-white rounded-2xl border border-orange-200 p-4 shadow-soft space-y-1">
            <div className="flex items-center justify-between text-[10px] font-black uppercase text-mgcoin-800">
              <span>Expired MG Coins</span>
              <Coins className="w-4 h-4 text-mgcoin-600" />
            </div>
            <div className="text-xl font-mono font-black text-mgcoin-900">{Number(sum.companyExpiredMgCoinsTotal || 0).toLocaleString('en-IN')} <span className="text-xs font-bold">Coins</span></div>
            <p className="text-[10px] text-gray-500">{Number(sum.companyExpiredMgCoinTransactions || 0)} batch(es)</p>
          </div>

          <div className="bg-white rounded-2xl border border-cream-300 p-4 shadow-soft space-y-1">
            <div className="flex items-center justify-between text-[10px] font-black uppercase text-darkbrown-800">
              <span>Expiry Txns</span>
              <ShieldCheck className="w-4 h-4 text-magizh-700" />
            </div>
            <div className="text-xl font-mono font-black text-darkbrown-900">{Number(sum.totalExpiryTransactions || 0)}</div>
            <p className="text-[10px] text-gray-500">{Number(sum.totalMembersWithExpiredCredits || 0)} member(s)</p>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-cream-300 p-3.5 shadow-2xs flex flex-wrap items-end gap-2.5 text-xs">
          <div className="flex items-center gap-1.5 font-black text-darkbrown-900 self-center mr-1">
            <Filter className="w-4 h-4 text-amber-600" />
            <span>Filters:</span>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Plan</label>
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="bg-cream-50 border border-cream-300 rounded-xl px-3 py-1.5 text-xs font-bold"
            >
              <option value="ALL">All Plans</option>
              {plans.map((p) => (
                <option key={p.plan_id} value={p.plan_id}>{p.plan_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Member ID</label>
            <input
              type="text"
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              placeholder="e.g. MG50286"
              className="bg-cream-50 border border-cream-300 rounded-xl px-3 py-1.5 text-xs font-mono font-bold w-32"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">From</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-cream-50 border border-cream-300 rounded-xl px-2.5 py-1.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">To</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-cream-50 border border-cream-300 rounded-xl px-2.5 py-1.5 text-xs font-bold"
            />
          </div>
          <button
            type="button"
            onClick={() => fetchDashboard(token)}
            className="px-3.5 py-1.5 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white font-black text-xs cursor-pointer"
          >
            Apply
          </button>
        </div>

        {/* 5 Read-Only Ledger & Direct Referral Tabs */}
        <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b border-cream-200 pb-3">
            {[
              { id: 'TREE', label: `Direct Referrals (${directTree.totalDirectMembers || 0})` },
              { id: 'REFERRAL', label: `Company Referral Ledger (${(report?.companyReferralLedger || []).length})` },
              { id: 'UPGRADE', label: `Upgrade Allocation Ledger (${(report?.companyUpgradeLedger || []).length})` },
              { id: 'EXPIRED_SC', label: `Expired Shopping Cash ₹ (${(report?.expiredShoppingCashLedger || []).length})` },
              { id: 'EXPIRED_MC', label: `Expired MG Coins (${(report?.expiredMgCoinLedger || []).length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3 py-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                    : 'bg-cream-50 text-darkbrown-800 border-cream-300 hover:bg-cream-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'TREE' && (
            <div className="overflow-x-auto" data-testid="company-portal-tree-tab">
              {(directTree.members || []).length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">No direct referrals under MG786369 yet.</p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                      <th className="py-2 pr-2">Member ID</th>
                      <th className="py-2 px-2">Name</th>
                      <th className="py-2 px-2">Contact</th>
                      <th className="py-2 px-2">Status</th>
                      <th className="py-2 px-2 text-right">Active Plans</th>
                      <th className="py-2 pl-2 text-right">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {directTree.members.map((m: any) => (
                      <tr key={m.member_id}>
                        <td className="py-2 pr-2 font-mono font-black text-emerald-900">{m.member_id}</td>
                        <td className="py-2 px-2 font-bold text-darkbrown-900">{m.name}</td>
                        <td className="py-2 px-2 font-mono text-[11px] text-gray-600">{m.phone || '—'}</td>
                        <td className="py-2 px-2">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-800">
                            {m.membership_status || 'REGISTERED'}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-bold">{Number(m.active_plan_count || 0)}</td>
                        <td className="py-2 pl-2 text-right font-mono text-[10px] text-gray-500">{String(m.created_at || '').slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'REFERRAL' && (
            <div className="overflow-x-auto" data-testid="company-portal-referral-tab">
              {(report?.companyReferralLedger || []).length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">No company-routed referral entries recorded yet.</p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                      <th className="py-2 pr-2">Tx Code</th>
                      <th className="py-2 px-2">Downline / Sponsor</th>
                      <th className="py-2 px-2">Plan &amp; Level</th>
                      <th className="py-2 px-2">Reason</th>
                      <th className="py-2 pl-2 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {report.companyReferralLedger.map((r: any) => (
                      <tr key={r.entry_id}>
                        <td className="py-2 pr-2 font-mono text-[11px] font-bold">{r.tx_code}</td>
                        <td className="py-2 px-2 font-mono font-bold">{r.downline_member_id}</td>
                        <td className="py-2 px-2">{r.plan_name} (L{r.referral_level})</td>
                        <td className="py-2 px-2 text-[11px] text-gray-600 max-w-xs">{r.routing_reason}</td>
                        <td className="py-2 pl-2 text-right font-mono font-black text-emerald-800">₹{Number(r.amount || 0).toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'UPGRADE' && (
            <div className="overflow-x-auto" data-testid="company-portal-upgrade-tab">
              {(report?.companyUpgradeLedger || []).length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">No company upgrade allocations recorded yet.</p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                      <th className="py-2 pr-2">Tx Code</th>
                      <th className="py-2 px-2">Downline</th>
                      <th className="py-2 px-2">Plan &amp; Level</th>
                      <th className="py-2 px-2">Reason</th>
                      <th className="py-2 pl-2 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {report.companyUpgradeLedger.map((r: any) => (
                      <tr key={r.entry_id}>
                        <td className="py-2 pr-2 font-mono text-[11px] font-bold">{r.tx_code}</td>
                        <td className="py-2 px-2 font-mono font-bold">{r.downline_member_id}</td>
                        <td className="py-2 px-2">{r.plan_name} (L{r.target_level})</td>
                        <td className="py-2 px-2 text-[11px] text-gray-600 max-w-xs">{r.routing_reason}</td>
                        <td className="py-2 pl-2 text-right font-mono font-black text-sky-800">₹{Number(r.amount || 0).toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'EXPIRED_SC' && (
            <div className="overflow-x-auto" data-testid="company-portal-expired-sc-tab">
              {(report?.expiredShoppingCashLedger || []).length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">No expired Shopping Cash transfers recorded yet.</p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                      <th className="py-2 pr-2">Tx / Batch</th>
                      <th className="py-2 px-2">Member &amp; Plan</th>
                      <th className="py-2 px-2 text-right">Expired (₹)</th>
                      <th className="py-2 pl-2 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {report.expiredShoppingCashLedger.map((r: any) => (
                      <tr key={r.entry_id}>
                        <td className="py-2 pr-2 font-mono text-[10px]">{r.tx_code}</td>
                        <td className="py-2 px-2 font-mono font-bold">{r.member_id} • {r.plan_name}</td>
                        <td className="py-2 px-2 text-right font-mono font-black text-amber-800">₹{Number(r.expired_amount || 0).toLocaleString('en-IN')}</td>
                        <td className="py-2 pl-2 text-right font-mono text-[10px] text-gray-500">{String(r.expiry_date || '').slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'EXPIRED_MC' && (
            <div className="overflow-x-auto" data-testid="company-portal-expired-mc-tab">
              {(report?.expiredMgCoinLedger || []).length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">No expired MG Coin transfers recorded yet.</p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                      <th className="py-2 pr-2">Tx / Batch</th>
                      <th className="py-2 px-2">Member &amp; Plan</th>
                      <th className="py-2 px-2 text-right">Expired Coins</th>
                      <th className="py-2 pl-2 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {report.expiredMgCoinLedger.map((r: any) => (
                      <tr key={r.entry_id}>
                        <td className="py-2 pr-2 font-mono text-[10px]">{r.tx_code}</td>
                        <td className="py-2 px-2 font-mono font-bold">{r.member_id} • {r.plan_name}</td>
                        <td className="py-2 px-2 text-right font-mono font-black text-mgcoin-700">{Number(r.expired_coins || 0).toLocaleString('en-IN')} MG</td>
                        <td className="py-2 pl-2 text-right font-mono text-[10px] text-gray-500">{String(r.expiry_date || '').slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
