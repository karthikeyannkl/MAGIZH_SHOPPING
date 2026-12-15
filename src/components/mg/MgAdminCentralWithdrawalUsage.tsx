import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Building2,
  ShoppingBag,
  Store,
  Clock,
  RotateCcw,
  RefreshCw,
  Search,
} from 'lucide-react';
import { StorageService } from '../../services/storage';

export const MgAdminCentralWithdrawalUsage: React.FC = () => {
  const [report, setReport] = useState<any | null>(null);
  const [category, setCategory] = useState<'ALL' | 'BANK_WITHDRAWAL' | 'SHOPPING_PURCHASE' | 'PARTNER_BILL_PAYMENT' | 'RESERVED' | 'RELEASED'>('ALL');
  const [memberIdFilter, setMemberIdFilter] = useState('');
  const [loading, setLoading] = useState(false);

  const fetchReport = async (cat = category, mem = memberIdFilter) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (cat && cat !== 'ALL') qs.set('category', cat);
      if (mem.trim()) qs.set('memberId', mem.trim().toUpperCase());
      const headers = StorageService.getAdminAuthHeaders();
      const res = await fetch(`/api/mg/admin/central-withdrawal/usage-history?${qs.toString()}&_t=${Date.now()}`, {
        headers,
        cache: 'no-store',
      });
      const data = await res.json();
      if (data.success && data.report) {
        setReport(data.report);
      }
    } catch (err) {
      console.error('Failed to fetch Central Withdrawal Usage report:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport(category, memberIdFilter);
  }, [category]);

  const s = report?.summary || {};
  const entries: any[] = report?.allEntries || [];

  return (
    <div className="bg-white rounded-3xl border border-cream-300 p-5 sm:p-6 shadow-sm space-y-5" data-testid="admin-central-withdrawal-usage">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
        <div>
          <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-700" />
            <span>Central Withdrawal Balance — Usage &amp; Reconciliation History</span>
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Tracks Bank Withdrawals, MAGIZH Shopping Purchases, Partner Store Bill Payments, Pending/Reserved Balances &amp; Released/Failed Transactions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={memberIdFilter}
              onChange={(e) => setMemberIdFilter(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === 'Enter' && fetchReport(category, memberIdFilter)}
              placeholder="Filter MG ID..."
              className="pl-8 pr-3 py-1.5 bg-cream-50 border border-cream-300 rounded-xl text-xs font-mono w-36"
            />
          </div>
          <button
            type="button"
            onClick={() => fetchReport(category, memberIdFilter)}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-darkbrown-900 text-amber-300 text-xs font-black flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 5 Authoritative KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-emerald-800">
            <Building2 className="w-3.5 h-3.5" />
            <span>Bank Withdrawals Paid</span>
          </div>
          <div className="text-lg font-black font-mono text-emerald-950 mt-1">
            ₹{Number(s.bankWithdrawalsPaidTotal || 0).toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-emerald-700">Pending: ₹{Number(s.bankWithdrawalsPendingTotal || 0).toLocaleString('en-IN')}</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-blue-800">
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>MAGIZH Shopping</span>
          </div>
          <div className="text-lg font-black font-mono text-blue-950 mt-1">
            ₹{Number(s.shoppingPurchasesTotal || 0).toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-blue-700">{s.shoppingPurchasesCount || 0} confirmed order(s)</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-purple-800">
            <Store className="w-3.5 h-3.5" />
            <span>Partner Store Bills</span>
          </div>
          <div className="text-lg font-black font-mono text-purple-950 mt-1">
            ₹{Number(s.partnerBillPaymentsTotal || 0).toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-purple-700">{s.partnerBillPaymentsCount || 0} settled bill(s)</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-amber-900">
            <Clock className="w-3.5 h-3.5" />
            <span>Pending / Reserved</span>
          </div>
          <div className="text-lg font-black font-mono text-amber-950 mt-1">
            ₹{Number(s.reservedTotal || 0).toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-amber-800">{s.reservedCount || 0} active hold(s)</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-gray-100 border border-gray-300">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-gray-700">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Released / Failed</span>
          </div>
          <div className="text-lg font-black font-mono text-gray-900 mt-1">
            ₹{Number(s.releasedOrFailedTotal || 0).toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-gray-600">{s.releasedOrFailedCount || 0} restored txn(s)</span>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'ALL', label: 'All Entries' },
          { id: 'BANK_WITHDRAWAL', label: '1. Bank Withdrawals' },
          { id: 'SHOPPING_PURCHASE', label: '2. MAGIZH Shopping Purchases' },
          { id: 'PARTNER_BILL_PAYMENT', label: '3. Partner Store Bills' },
          { id: 'RESERVED', label: '4. Pending / Reserved' },
          { id: 'RELEASED', label: '5. Released / Failed' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setCategory(tab.id as any)}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-black border transition-all ${
              category === tab.id
                ? 'bg-emerald-900 text-white border-emerald-900'
                : 'bg-cream-50 text-darkbrown-800 border-cream-300 hover:bg-cream-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Ledger Table */}
      {entries.length === 0 ? (
        <p className="text-center py-6 text-xs text-gray-400">No Central Withdrawal usage transactions match this filter.</p>
      ) : (
        <div className="overflow-x-auto border border-cream-200 rounded-2xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-cream-50 text-[10px] uppercase text-gray-600 border-b border-cream-200">
                <th className="p-3 font-black">Member</th>
                <th className="p-3 font-black">Usage Category</th>
                <th className="p-3 font-black">Reference</th>
                <th className="p-3 font-black">Amount</th>
                <th className="p-3 font-black">Status</th>
                <th className="p-3 font-black">Details / Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-100">
              {entries.map((e) => (
                <tr key={`${e.category}-${e.id}`} className="hover:bg-cream-50/60">
                  <td className="p-3">
                    <span className="font-mono font-black text-darkbrown-900 block">{e.memberId}</span>
                    {e.memberName && <span className="text-[10px] text-gray-500">{e.memberName}</span>}
                  </td>
                  <td className="p-3 font-bold text-darkbrown-900">
                    {e.label}
                    {e.partnerName && <span className="text-[10px] text-gray-500 block">{e.partnerName}</span>}
                  </td>
                  <td className="p-3 font-mono text-[11px] text-gray-700">{e.referenceNumber || e.id}</td>
                  <td className="p-3 font-mono font-black text-darkbrown-900">₹{Number(e.amount || 0).toLocaleString('en-IN')}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      e.status === 'CONFIRMED' || e.status === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800'
                        : e.status === 'RESERVED' || e.status === 'PENDING' || e.status === 'APPROVED'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-rose-100 text-rose-800'
                    }`}>
                      {e.status}
                    </span>
                  </td>
                  <td className="p-3 text-[11px] text-gray-600">
                    <div className="truncate max-w-[220px]">{e.notes || '—'}</div>
                    <div className="text-[10px] text-gray-400">
                      {e.createdAt ? new Date(e.createdAt).toLocaleString('en-IN') : ''}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
