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
} from 'lucide-react';
import { StorageService } from '../../services/storage';

export const MgAdminCompanyAccountReport: React.FC = () => {
  const [report, setReport] = useState<any | null>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [planFilter, setPlanFilter] = useState<string>('ALL');
  const [memberFilter, setMemberFilter] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [activeLedgerTab, setActiveLedgerTab] = useState<'REFERRAL' | 'EXPIRED_SC' | 'EXPIRED_MC'>('REFERRAL');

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

  useEffect(() => {
    fetchReport();
  }, []);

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
    accountType: 'COMPANY_RESERVED_SYSTEM',
  };
  const sum = report?.summary || {
    companyReferralIncomeTotal: 0,
    companyReferralTransactions: 0,
    companyExpiredShoppingCashTotal: 0,
    companyExpiredShoppingCashTransactions: 0,
    companyExpiredMgCoinsTotal: 0,
    companyExpiredMgCoinTransactions: 0,
    totalMembersWithExpiredCredits: 0,
    totalExpiryTransactions: 0,
  };

  return (
    <div className="space-y-5" data-testid="admin-company-account-report">
      {/* RESERVED COMPANY ACCOUNT HEADER (MG786369) */}
      <div className="fintech-mesh-obsidian text-white rounded-3xl p-5 sm:p-6 shadow-fintech border border-emerald-500/30 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] font-black uppercase tracking-wider">
                <Building2 className="w-3.5 h-3.5" />
                <span>Reserved System Account</span>
              </span>
              <span
                data-testid="company-account-id-badge"
                className="font-mono font-black text-xs px-3 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200"
              >
                Company ID: {acct.companyMemberId}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">
              {acct.companyName} — Company Account &amp; Expiry Accounting Report
            </h2>
            <p className="text-xs text-cream-200/90 max-w-3xl">
              Account Type: <strong>COMPANY / RESERVED SYSTEM ACCOUNT</strong> (Non-customer, non-withdrawable via ordinary member flows). Maintains strictly separated ledgers for Company-Routed Referral Income, Expired Membership Shopping Cash (₹), and Expired Membership MG Coins (Coin Quantity).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRunExpirySweep}
              disabled={processing}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer"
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

      {/* 5 SEPARATE ACCOUNTING KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-emerald-800">
            <span>Company Referral Income</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div data-testid="company-referral-total" className="text-2xl font-mono font-black text-emerald-950 tabular-nums">
            ₹{Number(sum.companyReferralIncomeTotal || 0).toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-gray-500">{sum.companyReferralTransactions} routed tx(s)</p>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-amber-800">
            <span>Expired Shopping Cash</span>
            <ShoppingBag className="w-4 h-4 text-amber-600" />
          </div>
          <div data-testid="company-expired-sc-total" className="text-2xl font-mono font-black text-amber-950 tabular-nums">
            ₹{Number(sum.companyExpiredShoppingCashTotal || 0).toLocaleString('en-IN')}
          </div>
          <p className="text-[10px] text-gray-500">{sum.companyExpiredShoppingCashTransactions} expired SC batch(es)</p>
        </div>

        <div className="bg-white rounded-2xl border border-orange-200 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-mgcoin-800">
            <span>Expired MG Coins</span>
            <Coins className="w-4 h-4 text-mgcoin-600" />
          </div>
          <div data-testid="company-expired-mc-total" className="text-2xl font-mono font-black text-mgcoin-900 tabular-nums">
            {Number(sum.companyExpiredMgCoinsTotal || 0).toLocaleString('en-IN')} <span className="text-xs font-bold">Coins</span>
          </div>
          <p className="text-[10px] text-gray-500">{sum.companyExpiredMgCoinTransactions} expired coin batch(es) (not ₹)</p>
        </div>

        <div className="bg-white rounded-2xl border border-cream-300 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-darkbrown-800">
            <span>Members w/ Expired</span>
            <Users className="w-4 h-4 text-darkbrown-700" />
          </div>
          <div data-testid="company-expired-members-count" className="text-2xl font-mono font-black text-darkbrown-900 tabular-nums">
            {Number(sum.totalMembersWithExpiredCredits || 0)}
          </div>
          <p className="text-[10px] text-gray-500">Unique members affected</p>
        </div>

        <div className="bg-white rounded-2xl border border-cream-300 p-4 shadow-soft space-y-1">
          <div className="flex items-center justify-between text-[10px] font-black uppercase text-darkbrown-800">
            <span>Total Expiry Txns</span>
            <ShieldCheck className="w-4 h-4 text-magizh-700" />
          </div>
          <div data-testid="company-expiry-tx-count" className="text-2xl font-mono font-black text-darkbrown-900 tabular-nums">
            {Number(sum.totalExpiryTransactions || 0)}
          </div>
          <p className="text-[10px] text-gray-500">Immutable expiry transfers</p>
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

      {/* SEPARATE DETAILED LEDGERS: REFERRAL INCOME | EXPIRED SHOPPING CASH | EXPIRED MG COINS */}
      <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-cream-200 pb-3">
          {[
            { id: 'REFERRAL', label: `Company Referral & Upgrade Ledger (${(report?.companyReferralLedger || []).length})` },
            { id: 'EXPIRED_SC', label: `Expired Shopping Cash ₹ (${(report?.expiredShoppingCashLedger || []).length})` },
            { id: 'EXPIRED_MC', label: `Expired MG Coins Qty (${(report?.expiredMgCoinLedger || []).length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveLedgerTab(tab.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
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
