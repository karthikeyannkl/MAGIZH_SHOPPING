import React, { useState, useEffect } from 'react';
import {
  Building2,
  RefreshCw,
  Filter,
  Coins,
  ShoppingBag,
  TrendingUp,
  Users,
  Clock,
  ShieldCheck,
  Calendar,
  AlertCircle,
  Copy,
  Check,
  Share2,
  Phone,
  Mail,
  Link2,
  ArrowUpRight,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  ExternalLink,
} from 'lucide-react';
import { StorageService } from '../../services/storage';

export const MgAdminCompanyAccountReport: React.FC = () => {
  const [report, setReport] = useState<any | null>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Company Portal Password Set/Reset state (Admin-only, no default/hardcoded password)
  const [authStatus, setAuthStatus] = useState<any | null>(null);
  const [newCompPassword, setNewCompPassword] = useState('');
  const [confirmCompPassword, setConfirmCompPassword] = useState('');
  const [showCompPwd, setShowCompPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [planFilter, setPlanFilter] = useState<string>('ALL');
  const [memberFilter, setMemberFilter] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [activeLedgerTab, setActiveLedgerTab] = useState<'REFERRAL' | 'UPGRADE' | 'EXPIRED_SC' | 'EXPIRED_MC' | 'TREE'>('REFERRAL');

  const getAdminHeaders = (): Record<string, string> => {
    const authHeaders = StorageService.getAdminAuthHeaders();
    return {
      'Content-Type': 'application/json',
      ...authHeaders,
      'x-admin-id': 'Admin',
    };
  };

  const fetchReport = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (planFilter && planFilter !== 'ALL') qs.set('planId', planFilter);
      if (memberFilter.trim()) qs.set('memberId', memberFilter.trim().toUpperCase());
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      qs.set('_t', String(Date.now()));

      const res = await fetch(`/api/mg/admin/company-account/report?${qs.toString()}`, {
        headers: getAdminHeaders(),
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setReport(data.report);
        if (Array.isArray(data.plans)) setPlans(data.plans);
      } else {
        setStatusMsg({ text: data.error || 'Failed to load Company Account report.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMsg({ text: err.message || 'Network error loading Company Account report.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const fetchAuthStatus = async () => {
    try {
      const res = await fetch(`/api/mg/admin/company-account/auth-status?_t=${Date.now()}`, {
        headers: getAdminHeaders(),
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setAuthStatus(data.authStatus);
      }
    } catch {}
  };

  useEffect(() => {
    fetchReport();
    fetchAuthStatus();
  }, []);

  const handleSetCompanyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (newCompPassword.length < 8) {
      setPwdMsg({ text: 'Password must be at least 8 characters long.', type: 'error' });
      return;
    }
    if (newCompPassword !== confirmCompPassword) {
      setPwdMsg({ text: 'Password and Confirm Password do not match.', type: 'error' });
      return;
    }
    setSavingPwd(true);
    try {
      const res = await fetch('/api/mg/admin/company-account/set-password', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({
          password: newCompPassword,
          confirmPassword: confirmCompPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setAuthStatus(data.authStatus);
        setNewCompPassword('');
        setConfirmCompPassword('');
        setPwdMsg({ text: data.message || 'Company Account password updated securely.', type: 'success' });
      } else {
        setPwdMsg({ text: data?.error || 'Failed to update Company password.', type: 'error' });
      }
    } catch (err: any) {
      setPwdMsg({ text: err?.message || 'Network error updating password.', type: 'error' });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleRunExpirySweep = async () => {
    setProcessing(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/mg/admin/company-account/process-expiry', {
        method: 'POST',
        headers: getAdminHeaders(),
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setStatusMsg({ text: data.message, type: 'success' });
        await fetchReport();
      } else {
        setStatusMsg({ text: data.error || 'Expiry sweep failed.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMsg({ text: err.message || 'Network error.', type: 'error' });
    } finally {
      setProcessing(false);
    }
  };

  const acct = report?.companyAccount || {
    companyMemberId: 'MG786369',
    companyName: 'MAGIZH SHOPPING',
    mobile: '9345151709',
    email: 'magizhcafee@gmail.com',
    referralCode: 'MG786369',
    referralLinkPath: '/register?ref=MG786369',
    accountType: 'COMPANY_RESERVED_SYSTEM',
    isRootSponsor: true,
    isPermanent: true,
    status: 'ACTIVE',
  };
  const sum = report?.summary || {
    companyReferralIncomeTotal: 0,
    companyReferralTransactions: 0,
    companyUpgradeAllocationTotal: 0,
    companyUpgradeTransactions: 0,
    companyExpiredShoppingCashTotal: 0,
    companyExpiredShoppingCashTransactions: 0,
    companyExpiredMgCoinsTotal: 0,
    companyExpiredMgCoinTransactions: 0,
    totalMembersWithExpiredCredits: 0,
    totalExpiryTransactions: 0,
    directReferralCount: 0,
    activeDirectReferralCount: 0,
  };
  const directTree = report?.directReferralTree || {
    totalDirectMembers: 0,
    activeDirectMembers: 0,
    pendingDirectMembers: 0,
    members: [],
  };
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://magizhgroup.in';
  const referralLinkPath = acct.referralLinkPath || '/register?ref=MG786369';
  const fullReferralLink = `${origin}${referralLinkPath}`;

  const handleCopyReferralLink = async () => {
    try {
      await navigator.clipboard.writeText(fullReferralLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setStatusMsg({ text: `Company Referral Link: ${fullReferralLink}`, type: 'success' });
    }
  };

  const handleShareReferralLink = async () => {
    const shareText = `Join ${acct.companyName} using our official Permanent Company Referral Link!\n\nLink: ${fullReferralLink}\nCompany Root ID: ${acct.companyMemberId}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `${acct.companyName} — Official Referral Link`,
          text: shareText,
          url: fullReferralLink,
        });
        return;
      }
    } catch {
      // Fall back to WhatsApp share URL if native share dismissed/unavailable
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-5" data-testid="admin-company-account-report">
      {/* PERMANENT RESERVED COMPANY ROOT ACCOUNT HEADER (MG786369) */}
      <div className="fintech-mesh-obsidian text-white rounded-3xl p-4 sm:p-6 shadow-fintech border border-emerald-500/30 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-black uppercase tracking-wider">
                <Building2 className="w-3.5 h-3.5" />
                <span>Permanent Company Root</span>
              </span>
              <span
                data-testid="company-account-id-badge"
                className="font-mono font-black text-xs px-3 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200"
              >
                Company ID: {acct.companyMemberId}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[10px] font-black uppercase">
                <ShieldCheck className="w-3 h-3" />
                <span>{acct.status || 'ACTIVE'}</span>
              </span>
              {acct.isRootSponsor !== false && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-400/30 text-sky-200 text-[10px] font-black uppercase">
                  <Lock className="w-3 h-3" />
                  <span>Root Sponsor • Reset-Protected</span>
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-2xl font-black tracking-tight break-words">
              {acct.companyName} — Company Account &amp; Expiry Accounting Report
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-cream-100/95 pt-0.5">
              <span className="inline-flex items-center gap-1.5 font-mono" data-testid="company-account-mobile">
                <Phone className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>{acct.mobile || '9345151709'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 break-all" data-testid="company-account-email">
                <Mail className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>{acct.email || 'magizhcafee@gmail.com'}</span>
              </span>
            </div>
            <p className="text-xs text-cream-200/85 max-w-3xl">
              Account Type: <strong>COMPANY_RESERVED_SYSTEM</strong> (Non-customer; blocked from ordinary shopping, Partner Bills &amp; member withdrawals). Maintains 4 strictly separated immutable ledgers: Company Referral Income, Company Upgrade Allocations, Expired Shopping Cash (₹), and Expired MG Coins.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRunExpirySweep}
              disabled={processing}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{processing ? 'Processing Expiry...' : 'Process Due Expiries'}</span>
            </button>
            <button
              type="button"
              onClick={fetchReport}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* PERMANENT SHAREABLE COMPANY REFERRAL LINK BAR */}
        <div
          data-testid="company-permanent-referral-link-box"
          className="rounded-2xl bg-black/25 border border-emerald-400/25 p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>Permanent Company Root Referral Link ({acct.companyMemberId})</span>
            </div>
            <div className="font-mono text-xs sm:text-sm font-bold text-white break-all" data-testid="company-referral-link-value">
              {fullReferralLink}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="company-copy-referral-link-btn"
              onClick={handleCopyReferralLink}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              data-testid="company-share-referral-link-btn"
              onClick={handleShareReferralLink}
              className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Link</span>
            </button>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            statusMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* ADMIN COMPANY PORTAL PASSWORD MANAGEMENT (MG786369 — NO DEFAULT/HARDCODED PASSWORD) */}
      <div
        data-testid="admin-company-password-panel"
        className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3 text-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-black text-darkbrown-900 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-magizh-700 shrink-0" />
              <span>Company Portal Password Security ({acct.companyMemberId})</span>
            </h3>
            <p className="text-[11px] text-gray-500">
              Set or reset the dedicated read-only login password for Company ID <strong>{acct.companyMemberId}</strong>. Stored strictly as a salted cryptographic hash; never hardcoded.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              data-testid="admin-company-pwd-status-badge"
              className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase border ${
                authStatus?.passwordConfigured
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {authStatus?.passwordConfigured ? 'Password Configured' : 'Not Configured Yet'}
            </span>
            <a
              href="/company"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-darkbrown-900 hover:bg-darkbrown-800 text-amber-300 text-[11px] font-black inline-flex items-center gap-1.5"
            >
              <span>Open Company Portal</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {pwdMsg && (
          <div
            data-testid="admin-company-pwd-feedback"
            className={`p-2.5 rounded-xl border font-bold flex items-center gap-2 ${
              pwdMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{pwdMsg.text}</span>
          </div>
        )}

        <form onSubmit={handleSetCompanyPassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">
              {authStatus?.passwordConfigured ? 'New Company Password' : 'Set Company Password'} (min 8 chars)
            </label>
            <div className="relative">
              <input
                type={showCompPwd ? 'text' : 'password'}
                data-testid="admin-company-new-pwd"
                value={newCompPassword}
                onChange={(e) => setNewCompPassword(e.target.value)}
                placeholder="Enter strong password"
                minLength={8}
                required
                className="w-full pl-3 pr-9 py-2 rounded-xl border border-cream-300 bg-cream-50/50 font-bold text-xs"
              />
              <button
                type="button"
                onClick={() => setShowCompPwd((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-500 cursor-pointer"
                aria-label="Toggle password visibility"
              >
                {showCompPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">Confirm Password</label>
            <input
              type={showCompPwd ? 'text' : 'password'}
              data-testid="admin-company-confirm-pwd"
              value={confirmCompPassword}
              onChange={(e) => setConfirmCompPassword(e.target.value)}
              placeholder="Re-enter password"
              minLength={8}
              required
              className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-cream-50/50 font-bold text-xs"
            />
          </div>

          <button
            type="submit"
            data-testid="admin-company-save-pwd-btn"
            disabled={savingPwd}
            className="px-4 py-2 rounded-xl bg-magizh-800 hover:bg-magizh-900 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{savingPwd ? 'Saving...' : authStatus?.passwordConfigured ? 'Reset Company Password' : 'Set Company Password'}</span>
          </button>
        </form>

        {authStatus?.passwordConfigured && (
          <div className="text-[11px] text-gray-500 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>Last Updated: <strong>{String(authStatus.passwordUpdatedAt || '').slice(0, 19).replace('T', ' ')} UTC</strong></span>
            <span>Set By: <strong>{authStatus.passwordSetBy || 'Admin'}</strong></span>
            {authStatus.lastLoginAt && (
              <span>Last Company Login: <strong>{String(authStatus.lastLoginAt).slice(0, 19).replace('T', ' ')} UTC</strong></span>
            )}
            {authStatus.isLocked && (
              <button
                type="button"
                data-testid="admin-company-unlock-btn"
                onClick={async () => {
                  setPwdMsg(null);
                  try {
                    const res = await fetch('/api/mg/admin/company-account/unlock', {
                      method: 'POST',
                      headers: getAdminHeaders(),
                      body: JSON.stringify({ reason: 'Super Admin unlocked MG786369 from Company Account Report' }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) throw new Error(data.error || 'Unlock failed');
                    if (data.authStatus) setAuthStatus(data.authStatus);
                    setPwdMsg({ type: 'success', text: data.message || 'Company Account lockout cleared.' });
                  } catch (err: any) {
                    setPwdMsg({ type: 'error', text: err.message });
                  }
                }}
                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-black text-[11px]"
              >
                Unlock Account ({authStatus.failedAttempts || 5} Failed Attempts)
              </button>
            )}
          </div>
        )}
      </div>

      {/* 6 SEPARATE ACCOUNTING & REFERRAL KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-800">
            <span>Company Referral</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div data-testid="company-referral-total" className="text-xl font-mono font-black text-emerald-950 tabular-nums">
            ₹{Number(sum.companyReferralIncomeTotal || 0).toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-gray-500">{sum.companyReferralTransactions} referral tx(s)</p>
        </div>

        <div className="bg-white rounded-2xl border border-sky-200 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-sky-800">
            <span>Upgrade Allocations</span>
            <ArrowUpRight className="w-4 h-4 text-sky-600" />
          </div>
          <div data-testid="company-upgrade-total" className="text-xl font-mono font-black text-sky-950 tabular-nums">
            ₹{Number(sum.companyUpgradeAllocationTotal || 0).toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-gray-500">{sum.companyUpgradeTransactions || 0} upgrade tx(s)</p>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-amber-800">
            <span>Expired Shop Cash</span>
            <ShoppingBag className="w-4 h-4 text-amber-600" />
          </div>
          <div data-testid="company-expired-sc-total" className="text-xl font-mono font-black text-amber-950 tabular-nums">
            ₹{Number(sum.companyExpiredShoppingCashTotal || 0).toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-gray-500">{sum.companyExpiredShoppingCashTransactions} SC batch(es)</p>
        </div>

        <div className="bg-white rounded-2xl border border-orange-200 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-mgcoin-800">
            <span>Expired MG Coins</span>
            <Coins className="w-4 h-4 text-mgcoin-600" />
          </div>
          <div data-testid="company-expired-mc-total" className="text-xl font-mono font-black text-mgcoin-900 tabular-nums">
            {Number(sum.companyExpiredMgCoinsTotal || 0).toLocaleString('en-IN')} <span className="text-xs font-bold">Coins</span>
          </div>
          <p className="text-[10px] text-gray-500">{sum.companyExpiredMgCoinTransactions} coin batch(es)</p>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-900">
            <span>Direct Referrals</span>
            <Users className="w-4 h-4 text-emerald-700" />
          </div>
          <div data-testid="company-direct-referrals-count" className="text-xl font-mono font-black text-darkbrown-900 tabular-nums">
            {Number(sum.directReferralCount || 0)}
          </div>
          <p className="text-[10px] text-gray-500">{Number(sum.activeDirectReferralCount || 0)} active under MG786369</p>
        </div>

        <div className="bg-white rounded-2xl border border-cream-300 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-darkbrown-800">
            <span>Expiry Txns</span>
            <ShieldCheck className="w-4 h-4 text-magizh-700" />
          </div>
          <div data-testid="company-expiry-tx-count" className="text-xl font-mono font-black text-darkbrown-900 tabular-nums">
            {Number(sum.totalExpiryTransactions || 0)}
          </div>
          <p className="text-[10px] text-gray-500">{Number(sum.totalMembersWithExpiredCredits || 0)} member(s)</p>
        </div>
      </div>

      {/* FILTERS BAR: PLAN, DATE RANGE, MEMBER ID */}
      <div className="bg-white rounded-2xl border border-cream-300 p-4 shadow-2xs flex flex-wrap items-end gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-darkbrown-900 font-black self-center mr-1">
          <Filter className="w-4 h-4 text-amber-600" />
          <span>Filters:</span>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">Plan</label>
          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="bg-cream-50 border border-cream-300 rounded-xl px-3 py-1.5 text-xs font-bold text-darkbrown-900"
          >
            <option value="ALL">All Plans</option>
            {plans.map((p) => (
              <option key={p.plan_id} value={p.plan_id}>
                {p.plan_name} ({p.plan_code})
              </option>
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
            className="bg-cream-50 border border-cream-300 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-darkbrown-900 w-36"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">From Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="bg-cream-50 border border-cream-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-darkbrown-900"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">To Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="bg-cream-50 border border-cream-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-darkbrown-900"
          />
        </div>
        <button
          type="button"
          onClick={fetchReport}
          className="px-4 py-1.5 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white font-black text-xs cursor-pointer"
        >
          Apply
        </button>
        <button
          type="button"
          onClick={() => {
            setPlanFilter('ALL');
            setMemberFilter('');
            setStartDate('');
            setEndDate('');
            setTimeout(() => fetchReport(), 0);
          }}
          className="px-3 py-1.5 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-800 font-bold text-xs cursor-pointer"
        >
          Reset
        </button>
      </div>

      {/* PLAN-WISE & DATE-WISE EXPIRY SUMMARIES */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3">
          <h3 className="text-xs sm:text-sm font-black text-darkbrown-900 uppercase tracking-wider">
            Plan-Wise Expiry Summary
          </h3>
          {(report?.planWiseExpirySummary || []).length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">No expired membership credits recorded for the selected filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                    <th className="py-2 pr-2">Plan</th>
                    <th className="py-2 px-2 text-right">Expired SC (₹)</th>
                    <th className="py-2 px-2 text-right">Expired Coins</th>
                    <th className="py-2 pl-2 text-right">Members / Txns</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {report.planWiseExpirySummary.map((row: any) => (
                    <tr key={row.planId}>
                      <td className="py-2 pr-2 font-bold text-darkbrown-900">{row.planName}</td>
                      <td className="py-2 px-2 text-right font-mono font-black text-amber-800">₹{Number(row.expiredShoppingCashRupees || 0).toLocaleString('en-IN')}</td>
                      <td className="py-2 px-2 text-right font-mono font-black text-mgcoin-700">{Number(row.expiredMgCoinsQuantity || 0).toLocaleString('en-IN')} MG</td>
                      <td className="py-2 pl-2 text-right font-mono text-gray-600">{row.membersAffected} / {row.totalExpiryTransactions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3">
          <h3 className="text-xs sm:text-sm font-black text-darkbrown-900 uppercase tracking-wider flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-amber-600" />
            <span>Date-Wise Expiry Summary</span>
          </h3>
          {(report?.dateWiseExpirySummary || []).length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">No expiry dates recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                    <th className="py-2 pr-2">Date</th>
                    <th className="py-2 px-2 text-right">Expired SC (₹)</th>
                    <th className="py-2 px-2 text-right">Expired Coins</th>
                    <th className="py-2 pl-2 text-right">Txns</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {report.dateWiseExpirySummary.map((row: any) => (
                    <tr key={row.date}>
                      <td className="py-2 pr-2 font-mono font-bold text-darkbrown-900">{row.date}</td>
                      <td className="py-2 px-2 text-right font-mono font-black text-amber-800">₹{Number(row.expiredShoppingCashRupees || 0).toLocaleString('en-IN')}</td>
                      <td className="py-2 px-2 text-right font-mono font-black text-mgcoin-700">{Number(row.expiredMgCoinsQuantity || 0).toLocaleString('en-IN')} MG</td>
                      <td className="py-2 pl-2 text-right font-mono text-gray-600">{row.expiryTransactions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 4 SEPARATE ACCOUNTING LEDGERS + DIRECT REFERRAL TREE */}
      <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-cream-200 pb-3">
          {[
            { id: 'REFERRAL', label: `Company Referral Ledger (${(report?.companyReferralLedger || []).length})` },
            { id: 'UPGRADE', label: `Upgrade Allocation Ledger (${(report?.companyUpgradeLedger || []).length})` },
            { id: 'EXPIRED_SC', label: `Expired Shopping Cash ₹ (${(report?.expiredShoppingCashLedger || []).length})` },
            { id: 'EXPIRED_MC', label: `Expired MG Coins Qty (${(report?.expiredMgCoinLedger || []).length})` },
            { id: 'TREE', label: `Direct Referral Tree (${directTree.totalDirectMembers || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveLedgerTab(tab.id as any)}
              className={`px-3 py-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                activeLedgerTab === tab.id
                  ? 'bg-darkbrown-900 text-amber-300 border-darkbrown-900'
                  : 'bg-cream-50 text-darkbrown-800 border-cream-300 hover:bg-cream-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeLedgerTab === 'REFERRAL' && (
          <div className="overflow-x-auto">
            {(report?.companyReferralLedger || []).length === 0 ? (
              <p className="text-xs text-gray-400 py-6 text-center">No company-routed referral entries recorded yet.</p>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                    <th className="py-2 pr-2">Tx Code</th>
                    <th className="py-2 px-2">Downline / Ineligible Sponsor</th>
                    <th className="py-2 px-2">Plan &amp; Level</th>
                    <th className="py-2 px-2">Routing Reason</th>
                    <th className="py-2 pl-2 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {report.companyReferralLedger.map((r: any) => (
                    <tr key={r.entry_id}>
                      <td className="py-2 pr-2 font-mono text-[11px] font-bold text-darkbrown-900">
                        <div>{r.tx_code}</div>
                        <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                          String(r.source_event_type || '').includes('UPGRADE')
                            ? 'bg-blue-100 text-blue-900'
                            : 'bg-emerald-100 text-emerald-900'
                        }`}>
                          {String(r.source_event_type || '').includes('UPGRADE') ? 'Upgrade Allocation' : 'Referral Income'}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        <span className="font-mono font-bold text-darkbrown-900">{r.downline_member_id}</span>
                        <span className="block text-[10px] text-gray-500">
                          Sponsor: {r.ineligible_sponsor_id || 'None'}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        <span className="font-bold text-darkbrown-900">{r.plan_name}</span>
                        <span className="block text-[10px] text-emerald-800 font-bold">
                          Level {r.referral_level} ({r.commission_percent}%)
                        </span>
                      </td>
                      <td className="py-2 px-2 text-[11px] text-gray-600 max-w-xs">{r.routing_reason}</td>
                      <td className="py-2 pl-2 text-right font-mono font-black text-emerald-800">
                        ₹{Number(r.amount || 0).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeLedgerTab === 'UPGRADE' && (
          <div className="overflow-x-auto" data-testid="company-upgrade-ledger-table">
            {(report?.companyUpgradeLedger || []).length === 0 ? (
              <p className="text-xs text-gray-400 py-6 text-center">No company-routed upgrade allocations recorded yet.</p>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                    <th className="py-2 pr-2">Tx Code</th>
                    <th className="py-2 px-2">Downline / Ineligible Sponsor</th>
                    <th className="py-2 px-2">Plan &amp; Target Level</th>
                    <th className="py-2 px-2">Routing Reason</th>
                    <th className="py-2 pl-2 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {report.companyUpgradeLedger.map((r: any) => (
                    <tr key={r.entry_id}>
                      <td className="py-2 pr-2 font-mono text-[11px] font-bold text-darkbrown-900">
                        <div>{r.tx_code}</div>
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-sky-100 text-sky-900">
                          Upgrade Allocation
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        <span className="font-mono font-bold text-darkbrown-900">{r.downline_member_id}</span>
                        <span className="block text-[10px] text-gray-500">
                          Sponsor: {r.ineligible_sponsor_id || 'None'}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        <span className="font-bold text-darkbrown-900">{r.plan_name}</span>
                        <span className="block text-[10px] text-sky-800 font-bold">
                          Level {r.target_level} ({r.commission_percent}%)
                        </span>
                      </td>
                      <td className="py-2 px-2 text-[11px] text-gray-600 max-w-xs">{r.routing_reason}</td>
                      <td className="py-2 pl-2 text-right font-mono font-black text-sky-800">
                        ₹{Number(r.amount || 0).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeLedgerTab === 'TREE' && (
          <div className="space-y-3" data-testid="company-direct-referral-tree">
            <div className="flex flex-wrap items-center gap-3 text-xs bg-emerald-50/70 border border-emerald-200 rounded-2xl px-3.5 py-2.5">
              <span>Direct Members under <strong>{acct.companyMemberId}</strong>: <strong>{directTree.totalDirectMembers}</strong></span>
              <span>Active Members: <strong className="text-emerald-800">{directTree.activeDirectMembers}</strong></span>
              <span>Registered / Pending: <strong className="text-amber-800">{directTree.pendingDirectMembers}</strong></span>
            </div>
            <div className="overflow-x-auto">
              {(directTree.members || []).length === 0 ? (
                <p className="text-xs text-gray-400 py-6 text-center">No members have joined directly under MG786369 yet. Share the Permanent Company Referral Link above to onboard members directly into the Company Root Tree.</p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                      <th className="py-2 pr-2">Member ID</th>
                      <th className="py-2 px-2">Member Name</th>
                      <th className="py-2 px-2">Contact</th>
                      <th className="py-2 px-2">Status</th>
                      <th className="py-2 px-2 text-right">Active Plans</th>
                      <th className="py-2 px-2 text-right">Direct Team</th>
                      <th className="py-2 pl-2 text-right">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {directTree.members.map((m: any) => (
                      <tr key={m.member_id}>
                        <td className="py-2 pr-2 font-mono font-black text-emerald-900">{m.member_id}</td>
                        <td className="py-2 px-2 font-bold text-darkbrown-900">{m.name}</td>
                        <td className="py-2 px-2 text-[11px] text-gray-600">
                          <span className="font-mono block">{m.phone || '—'}</span>
                          <span className="text-[10px] text-gray-400">{m.email || ''}</span>
                        </td>
                        <td className="py-2 px-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            String(m.membership_status || '').toUpperCase() === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {m.membership_status || 'REGISTERED'}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-bold text-darkbrown-900">{Number(m.active_plan_count || 0)}</td>
                        <td className="py-2 px-2 text-right font-mono text-gray-700">{Number(m.sub_direct_count || 0)}</td>
                        <td className="py-2 pl-2 text-right font-mono text-[10px] text-gray-500">{String(m.created_at || '').slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {activeLedgerTab === 'EXPIRED_SC' && (
          <div className="overflow-x-auto">
            {(report?.expiredShoppingCashLedger || []).length === 0 ? (
              <p className="text-xs text-gray-400 py-6 text-center">No expired Shopping Cash transfers recorded yet.</p>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                    <th className="py-2 pr-2">Tx / Batch</th>
                    <th className="py-2 px-2">Member &amp; Plan</th>
                    <th className="py-2 px-2 text-right">Original</th>
                    <th className="py-2 px-2 text-right">Redeemed</th>
                    <th className="py-2 px-2 text-right">Expired (₹)</th>
                    <th className="py-2 pl-2 text-right">Expiry Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {report.expiredShoppingCashLedger.map((r: any) => (
                    <tr key={r.entry_id}>
                      <td className="py-2 pr-2 font-mono text-[10px]">
                        <strong className="block text-darkbrown-900">{r.tx_code}</strong>
                        <span className="text-gray-500">{r.batch_code}</span>
                      </td>
                      <td className="py-2 px-2">
                        <strong className="font-mono text-darkbrown-900">{r.member_id}</strong>
                        <span className="block text-[10px] text-gray-500">{r.plan_name}</span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono">₹{Number(r.original_credit || 0).toLocaleString('en-IN')}</td>
                      <td className="py-2 px-2 text-right font-mono text-emerald-700">₹{Number(r.redeemed_amount || 0).toLocaleString('en-IN')}</td>
                      <td className="py-2 px-2 text-right font-mono font-black text-amber-800">₹{Number(r.expired_amount || 0).toLocaleString('en-IN')}</td>
                      <td className="py-2 pl-2 text-right font-mono text-[10px] text-gray-600">{String(r.expiry_date || '').slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeLedgerTab === 'EXPIRED_MC' && (
          <div className="overflow-x-auto">
            {(report?.expiredMgCoinLedger || []).length === 0 ? (
              <p className="text-xs text-gray-400 py-6 text-center">No expired MG Coin transfers recorded yet.</p>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-cream-200 text-[10px] uppercase text-gray-500">
                    <th className="py-2 pr-2">Tx / Batch</th>
                    <th className="py-2 px-2">Member &amp; Plan</th>
                    <th className="py-2 px-2 text-right">Original Coins</th>
                    <th className="py-2 px-2 text-right">Redeemed Coins</th>
                    <th className="py-2 px-2 text-right">Expired Coins</th>
                    <th className="py-2 pl-2 text-right">Expiry Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {report.expiredMgCoinLedger.map((r: any) => (
                    <tr key={r.entry_id}>
                      <td className="py-2 pr-2 font-mono text-[10px]">
                        <strong className="block text-darkbrown-900">{r.tx_code}</strong>
                        <span className="text-gray-500">{r.batch_code}</span>
                      </td>
                      <td className="py-2 px-2">
                        <strong className="font-mono text-darkbrown-900">{r.member_id}</strong>
                        <span className="block text-[10px] text-gray-500">{r.plan_name}</span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono">{Number(r.original_coins || 0).toLocaleString('en-IN')} MG</td>
                      <td className="py-2 px-2 text-right font-mono text-emerald-700">{Number(r.redeemed_coins || 0).toLocaleString('en-IN')} MG</td>
                      <td className="py-2 px-2 text-right font-mono font-black text-mgcoin-700">{Number(r.expired_coins || 0).toLocaleString('en-IN')} MG</td>
                      <td className="py-2 pl-2 text-right font-mono text-[10px] text-gray-600">{String(r.expiry_date || '').slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
