import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Building2,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Banknote,
  Receipt,
  Loader2,
} from 'lucide-react';
import { StorageService } from '../../services/storage';

export const AdminPartnerReceivablesPanel: React.FC = () => {
  const [data, setData] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED'>('ALL');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [payRefInputs, setPayRefInputs] = useState<Record<string, string>>({});
  const [rejectInputs, setRejectInputs] = useState<Record<string, string>>({});
  const [rowFeedback, setRowFeedback] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [activeSubView, setActiveSubView] = useState<'requests' | 'wallets' | 'ledger'>('requests');

  const fetchOverview = async (st = statusFilter) => {
    setLoading(true);
    try {
      const headers = StorageService.getAdminAuthHeaders();
      const qs = st !== 'ALL' ? `?status=${encodeURIComponent(st)}&_t=${Date.now()}` : `?_t=${Date.now()}`;
      const res = await fetch(`/api/admin/partner-withdrawals${qs}`, { headers, cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setData(json);
      }
    } catch (err) {
      console.error('Failed to load partner receivables overview:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview(statusFilter);
  }, [statusFilter]);

  const handleDecision = async (requestCode: string, decision: 'approve' | 'mark_paid' | 'reject') => {
    setBusyId(requestCode);
    setRowFeedback((prev) => ({ ...prev, [requestCode]: { ok: true, text: '' } }));
    try {
      const headers = {
        ...StorageService.getAdminAuthHeaders(),
        'Content-Type': 'application/json',
      };
      const body: any = { decision };
      if (decision === 'mark_paid') {
        const ref = (payRefInputs[requestCode] || '').trim();
        if (!ref || ref.length < 4) {
          setRowFeedback((prev) => ({
            ...prev,
            [requestCode]: { ok: false, text: 'Enter actual Bank/UPI payment reference (UTR) before marking Paid.' },
          }));
          setBusyId(null);
          return;
        }
        body.paymentReference = ref;
      }
      if (decision === 'reject') {
        body.rejectionReason = (rejectInputs[requestCode] || '').trim() || 'Rejected by Admin';
      }

      const res = await fetch(`/api/admin/partner-withdrawals/${encodeURIComponent(requestCode)}/decision`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setRowFeedback((prev) => ({
          ...prev,
          [requestCode]: { ok: false, text: json.error || 'Action failed.' },
        }));
      } else {
        setRowFeedback((prev) => ({
          ...prev,
          [requestCode]: { ok: true, text: json.message || 'Updated successfully.' },
        }));
        await fetchOverview(statusFilter);
      }
    } catch (err: any) {
      setRowFeedback((prev) => ({
        ...prev,
        [requestCode]: { ok: false, text: err?.message || 'Network error.' },
      }));
    } finally {
      setBusyId(null);
    }
  };

  const s = data?.summary || {};
  const requests: any[] = data?.requests || [];
  const wallets: any[] = data?.partnerWallets || [];
  const ledger: any[] = data?.ledgerEntries || [];
  const variance = Number(s.reconciliationVariance || 0);

  return (
    <div
      data-testid="admin-partner-receivables-panel"
      className="bg-white rounded-3xl border border-cream-300 p-5 shadow-2xs space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-3">
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-darkbrown-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-800" />
            <span>Partner Receivable Wallet &amp; Withdrawal Approvals</span>
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Separate Partner Receivable Wallet funded exclusively by confirmed Customer Central Withdrawal Balance partner bill payments.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchOverview(statusFilter)}
          disabled={loading}
          className="px-3 py-1.5 bg-darkbrown-900 hover:bg-darkbrown-800 text-amber-300 rounded-xl text-xs font-black flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Receivables</span>
        </button>
      </div>

      {/* 5 Separate Authoritative Receivable Balances */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
          <span className="text-[10px] font-black uppercase text-emerald-800 block">Total Partner Receivables</span>
          <span className="text-lg font-black font-mono text-emerald-950 mt-1 block">
            ₹{Number(s.totalPartnerReceivables || 0).toLocaleString('en-IN')}
          </span>
          <span className="text-[10px] text-emerald-700">Confirmed bill credits</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300">
          <span className="text-[10px] font-black uppercase text-amber-900 block">Pending Partner Withdrawal</span>
          <span className="text-lg font-black font-mono text-amber-950 mt-1 block">
            ₹{Number(s.pendingPartnerWithdrawal || 0).toLocaleString('en-IN')}
          </span>
          <span className="text-[10px] text-amber-800">{s.pendingRequestsCount || 0} awaiting review</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200">
          <span className="text-[10px] font-black uppercase text-blue-900 block">Approved for Payment</span>
          <span className="text-lg font-black font-mono text-blue-950 mt-1 block">
            ₹{Number(s.approvedForPayment || 0).toLocaleString('en-IN')}
          </span>
          <span className="text-[10px] text-blue-700">{s.approvedRequestsCount || 0} awaiting UTR</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200">
          <span className="text-[10px] font-black uppercase text-purple-900 block">Paid to Partner</span>
          <span className="text-lg font-black font-mono text-purple-950 mt-1 block">
            ₹{Number(s.paidToPartner || 0).toLocaleString('en-IN')}
          </span>
          <span className="text-[10px] text-purple-700">Confirmed payouts</span>
        </div>

        <div className="p-3.5 rounded-2xl bg-cream-100 border border-cream-300">
          <span className="text-[10px] font-black uppercase text-darkbrown-800 block">Available Partner Balance</span>
          <span className="text-lg font-black font-mono text-darkbrown-950 mt-1 block">
            ₹{Number(s.availablePartnerWithdrawalBalance || 0).toLocaleString('en-IN')}
          </span>
          <span className="text-[10px] text-gray-600">Withdrawable now</span>
        </div>
      </div>

      {/* Reconciliation Proof Banner */}
      <div
        className={`p-3 rounded-2xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
          Math.abs(variance) < 0.01
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
            : 'bg-amber-50 border-amber-300 text-amber-950'
        }`}
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="font-bold">
            Reconciliation: Customer Confirmed Partner Bill Central Payments ={' '}
            <strong className="font-mono">₹{Number(s.customerConfirmedPartnerBillTotal || 0).toLocaleString('en-IN')}</strong>
            {' '}vs Partner Receivable Credits ={' '}
            <strong className="font-mono">₹{Number(s.totalPartnerReceivables || 0).toLocaleString('en-IN')}</strong>
          </span>
        </div>
        <span className="font-mono font-black text-[11px] px-2.5 py-0.5 rounded-full bg-white border border-emerald-300">
          Variance: ₹{variance.toLocaleString('en-IN')}
        </span>
      </div>

      {/* Sub-view Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 pb-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'requests', label: `Withdrawal Requests (${requests.length})`, icon: Banknote },
            { id: 'wallets', label: `Partner Receivable Wallets (${wallets.length})`, icon: Building2 },
            { id: 'ledger', label: `Immutable Ledger (${ledger.length})`, icon: Receipt },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubView(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all ${
                  activeSubView === tab.id
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-cream-50 text-darkbrown-800 border-cream-300 hover:bg-cream-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeSubView === 'requests' && (
          <div className="flex flex-wrap gap-1 bg-cream-100 p-1 rounded-xl text-[10px] font-black">
            {(['ALL', 'PENDING', 'APPROVED', 'PAID', 'REJECTED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg uppercase ${
                  statusFilter === st ? 'bg-white text-darkbrown-900 shadow-xs' : 'text-gray-500 hover:text-darkbrown-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* VIEW 1: PARTNER WITHDRAWAL REQUESTS */}
      {activeSubView === 'requests' && (
        <div className="space-y-3">
          {requests.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500 bg-cream-50/50 rounded-2xl border border-dashed border-cream-300">
              No partner withdrawal requests found for this filter.
            </div>
          ) : (
            requests.map((req) => {
              const fb = rowFeedback[req.requestCode];
              const isBusy = busyId === req.requestCode;
              return (
                <div
                  key={req.requestCode}
                  data-testid={`admin-partner-wd-${req.requestCode}`}
                  className="p-4 rounded-2xl border border-cream-300 bg-cream-50/40 space-y-3 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-darkbrown-900 bg-white px-2 py-0.5 rounded border border-cream-300">
                        {req.requestCode}
                      </span>
                      <span className="font-extrabold text-darkbrown-900">{req.partnerName}</span>
                      <span className="font-mono text-[11px] text-gray-500">({req.partnerCode})</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          req.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : req.status === 'APPROVED'
                            ? 'bg-blue-100 text-blue-900 border border-blue-300'
                            : req.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : 'bg-amber-100 text-amber-900 border border-amber-300'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <span className="text-base font-black font-mono text-emerald-900">
                      ₹{Number(req.amount).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Payout Details */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white p-3 rounded-xl border border-cream-200 text-[11px]">
                    <div className="space-y-0.5">
                      <span className="text-[10px] font-black uppercase text-gray-500 block">
                        Payout Method: {req.payoutMethod}
                      </span>
                      {req.payoutMethod === 'BANK' ? (
                        <>
                          <div><strong>Account Holder:</strong> {req.accountHolderName}</div>
                          <div><strong>Bank:</strong> {req.bankName}</div>
                          <div><strong>A/C No:</strong> <span className="font-mono font-bold">{req.accountNumber}</span> &bull; <strong>IFSC:</strong> <span className="font-mono font-bold">{req.ifscCode}</span></div>
                        </>
                      ) : (
                        <div><strong>Registered UPI ID:</strong> <span className="font-mono font-bold text-blue-900">{req.upiId}</span></div>
                      )}
                    </div>
                    <div className="space-y-0.5 text-gray-600">
                      <div><strong>Requested:</strong> {req.createdAt ? new Date(req.createdAt).toLocaleString('en-IN') : '—'}</div>
                      {req.reviewedBy && (
                        <div><strong>Reviewed By:</strong> {req.reviewedBy} ({req.reviewedAt ? new Date(req.reviewedAt).toLocaleString('en-IN') : ''})</div>
                      )}
                      {req.paymentReference && (
                        <div className="text-emerald-900 font-bold">
                          <strong>Payment Ref / UTR:</strong> <code className="font-mono bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">{req.paymentReference}</code>
                        </div>
                      )}
                      {req.rejectionReason && (
                        <div className="text-rose-700 font-bold"><strong>Rejection Reason:</strong> {req.rejectionReason}</div>
                      )}
                    </div>
                  </div>

                  {/* Admin Decision Controls */}
                  {req.status === 'PENDING' && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(req.requestCode, 'approve')}
                        className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl font-black text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        <span>Approve for Payment</span>
                      </button>
                      <input
                        type="text"
                        value={rejectInputs[req.requestCode] || ''}
                        onChange={(e) => setRejectInputs((prev) => ({ ...prev, [req.requestCode]: e.target.value }))}
                        placeholder="Optional rejection reason..."
                        className="flex-1 px-3 py-1.5 bg-white border border-cream-300 rounded-xl text-xs"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(req.requestCode, 'reject')}
                        className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject &amp; Restore</span>
                      </button>
                    </div>
                  )}

                  {req.status === 'APPROVED' && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-blue-50/70 p-3 rounded-xl border border-blue-200">
                      <input
                        type="text"
                        value={payRefInputs[req.requestCode] || ''}
                        onChange={(e) => setPayRefInputs((prev) => ({ ...prev, [req.requestCode]: e.target.value }))}
                        placeholder="Enter actual Bank/UPI Payment Reference (UTR) *"
                        className="flex-1 px-3 py-2 bg-white border border-blue-300 rounded-xl font-mono text-xs font-bold"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(req.requestCode, 'mark_paid')}
                        className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl font-black text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        <span>Confirm Payment &amp; Mark Paid</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(req.requestCode, 'reject')}
                        className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-xl font-bold text-xs disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </div>
                  )}

                  {fb && fb.text && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                        fb.ok
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-rose-50 border-rose-300 text-rose-800'
                      }`}
                    >
                      {fb.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                      <span>{fb.text}</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* VIEW 2: PARTNER RECEIVABLE WALLETS */}
      {activeSubView === 'wallets' && (
        <div className="overflow-x-auto border border-cream-200 rounded-2xl">
          {wallets.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500">No partner receivable balances recorded yet.</div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-cream-50 border-b border-cream-200 text-[10px] font-black uppercase text-gray-600">
                  <th className="p-3">Partner</th>
                  <th className="p-3">Total Receivables</th>
                  <th className="p-3">Pending WD</th>
                  <th className="p-3">Approved</th>
                  <th className="p-3">Paid</th>
                  <th className="p-3">Available</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {wallets.map((w) => (
                  <tr key={w.partnerId} className="hover:bg-cream-50/50">
                    <td className="p-3">
                      <div className="font-bold text-darkbrown-900">{w.shopName}</div>
                      <div className="text-[10px] font-mono text-gray-500">{w.partnerCode} &bull; {w.merchantUpiId || 'No UPI'}</div>
                    </td>
                    <td className="p-3 font-mono font-black text-emerald-900">₹{Number(w.totalPartnerReceivables).toLocaleString('en-IN')}</td>
                    <td className="p-3 font-mono font-bold text-amber-800">₹{Number(w.pendingPartnerWithdrawal).toLocaleString('en-IN')}</td>
                    <td className="p-3 font-mono font-bold text-blue-800">₹{Number(w.approvedForPayment).toLocaleString('en-IN')}</td>
                    <td className="p-3 font-mono font-bold text-purple-800">₹{Number(w.paidToPartner).toLocaleString('en-IN')}</td>
                    <td className="p-3 font-mono font-black text-darkbrown-950">₹{Number(w.availablePartnerWithdrawalBalance).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* VIEW 3: IMMUTABLE RECEIVABLE LEDGER */}
      {activeSubView === 'ledger' && (
        <div className="overflow-x-auto border border-cream-200 rounded-2xl">
          {ledger.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-500">No partner receivable ledger entries yet.</div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-cream-50 border-b border-cream-200 text-[10px] font-black uppercase text-gray-600">
                  <th className="p-3">Entry / Ref</th>
                  <th className="p-3">Partner</th>
                  <th className="p-3">Bill # / Customer ID</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">Balance After</th>
                  <th className="p-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-100">
                {ledger.map((e) => (
                  <tr key={e.entryId} className="hover:bg-cream-50/50">
                    <td className="p-3 font-mono text-[11px]">
                      <div className="font-bold text-darkbrown-900">{e.entryId}</div>
                      <div className="text-[10px] text-gray-500">{e.referenceCode || '—'}</div>
                    </td>
                    <td className="p-3 font-bold text-darkbrown-900">{e.partnerName || e.partnerId}</td>
                    <td className="p-3 font-mono text-[11px]">
                      <div>{e.billNumber ? `#${e.billNumber}` : '—'}</div>
                      {e.customerMemberId && <div className="text-[10px] font-black text-emerald-800">{e.customerMemberId}</div>}
                    </td>
                    <td className="p-3 text-[10px] font-black uppercase">{e.entryType}</td>
                    <td className={`p-3 font-mono font-black ${e.direction === 'CREDIT' ? 'text-emerald-800' : e.direction === 'DEBIT' ? 'text-amber-800' : 'text-blue-800'}`}>
                      {e.direction === 'CREDIT' ? '+' : e.direction === 'DEBIT' ? '-' : ''}₹{Number(e.amount).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 font-mono font-bold text-darkbrown-900">₹{Number(e.balanceAfter).toLocaleString('en-IN')}</td>
                    <td className="p-3 text-[10px] text-gray-500 whitespace-nowrap">
                      {e.createdAt ? new Date(e.createdAt).toLocaleString('en-IN') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
