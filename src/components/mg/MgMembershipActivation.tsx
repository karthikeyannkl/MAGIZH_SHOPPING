import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  Crown,
  CheckCircle2,
  Clock,
  AlertTriangle,
  QrCode,
  ArrowRight,
  Upload,
  Download,
  Image as ImageIcon,
  X,
  Wallet,
  Coins,
  Copy,
  Check
} from 'lucide-react';
import { UserProfile, PaymentConfig } from '../../types/mg';

interface MembershipActivationProps {
  user: UserProfile;
  onActivated: () => void;
}

export const MembershipActivation: React.FC<MembershipActivationProps> = ({ user, onActivated }) => {
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [generatedQrDataUrl, setGeneratedQrDataUrl] = useState<string>('');
  const [utr, setUtr] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [screenshotFilename, setScreenshotFilename] = useState('');
  const [screenshotSizeKb, setScreenshotSizeKb] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'NEFT' | 'IMPS'>('UPI');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCopyField = async (label: string, val: string) => {
    const text = String(val || '').trim();
    if (!text) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedField(label);
      window.setTimeout(() => setCopiedField((c) => (c === label ? null : c)), 2200);
    } catch (_) {}
  };

  const fetchConfig = async () => {
    try {
      const res = await fetch('/api/mg/membership/payment-config');
      const data = await res.json();
      if (data.success && data.config) {
        setConfig(data.config);
      }
    } catch (err) {
      console.error('Failed to load payment config:', err);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  // Generate scannable UPI QR Code whenever active Primary Bank config loads
  useEffect(() => {
    if (!config) return;
    const upiId = (config.upi_id || '').trim();
    const payeeName = (config.account_holder_name || 'MAGIZH SHOPPING').trim();
    if (!upiId) return;

    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=1100&cu=INR&tn=${encodeURIComponent('Magizh Shopping MG Membership Fee')}`;
    QRCode.toDataURL(upiUri, {
      width: 512,
      margin: 2,
      color: {
        dark: '#1C100B',
        light: '#FFFFFF'
      }
    })
      .then((url) => setGeneratedQrDataUrl(url))
      .catch((err) => console.error('Failed to generate UPI QR:', err));
  }, [config]);

  const activeQrSrc = (config?.qr_code_url && config.qr_code_url.trim()) ? config.qr_code_url.trim() : generatedQrDataUrl;

  const handleDownloadQr = async () => {
    if (!activeQrSrc) return;
    const filename = `Magizh_Shopping_QR_1100_${(config?.upi_id || 'UPI').replace(/[^a-zA-Z0-9]/g, '_')}.png`;
    try {
      if (activeQrSrc.startsWith('data:')) {
        const link = document.createElement('a');
        link.href = activeQrSrc;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        const res = await fetch(activeQrSrc);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      }
    } catch (err) {
      console.error('QR Download failed:', err);
      setStatusMessage({ text: 'Could not download QR image. Please try again.', type: 'error' });
    }
  };

  const handleScreenshotFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setStatusMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setStatusMessage({ text: 'Please select a valid image file (PNG, JPG, JPEG, or WEBP).', type: 'error' });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setStatusMessage({ text: 'Screenshot file size must be under 5 MB.', type: 'error' });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotDataUrl(reader.result);
        setScreenshotFilename(file.name);
        setScreenshotSizeKb(Math.max(1, Math.round(file.size / 1024)));
      }
    };
    reader.onerror = () => {
      setStatusMessage({ text: 'Failed to read the selected image file.', type: 'error' });
    };
    reader.readAsDataURL(file);
  };

  const handleClearScreenshot = () => {
    setScreenshotDataUrl('');
    setScreenshotFilename('');
    setScreenshotSizeKb(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!utr.trim()) {
      setStatusMessage({ text: 'Please enter a valid Bank UTR / Reference Number.', type: 'error' });
      return;
    }

    if (!screenshotDataUrl) {
      setStatusMessage({ text: 'Please upload your Payment Screenshot image before submitting.', type: 'error' });
      return;
    }

    const currentMemberId = user?.member_id || (user as any)?.memberId;
    if (!currentMemberId) {
      setStatusMessage({ text: 'Unable to identify Member ID. Please refresh page or re-login.', type: 'error' });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/mg/membership/submit-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: currentMemberId,
          member_id: currentMemberId,
          paymentUtr: utr.trim(),
          paymentScreenshotData: screenshotDataUrl,
          paymentScreenshotFilename: screenshotFilename,
          paymentMethod
        })
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage({ text: 'Payment screenshot & UTR submitted! Awaiting Admin verification & approval.', type: 'success' });
        onActivated();
      } else {
        setStatusMessage({ text: data.error || 'Submission failed.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Network error.', type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (user.membership_status === 'ACTIVE') {
    return (
      <div className="bg-gradient-to-r from-emerald-900 to-magizh-900 text-white p-6 rounded-3xl shadow-lg border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-white">Active MG Member</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white">
                LEVEL {user.mg_level || 1}
              </span>
            </div>
            <p className="text-xs text-emerald-200 mt-0.5">
              Activated on {user.membership_activated_at ? new Date(user.membership_activated_at).toLocaleDateString() : 'Active'} • ₹1,000 Shopping Cash + 1,000 MG Coins Credited
            </p>
          </div>
        </div>
        <div className="bg-black/30 backdrop-blur-md px-4 py-2 rounded-2xl border border-white/10 text-center self-start sm:self-auto">
          <span className="text-[10px] text-emerald-300 uppercase tracking-widest block font-bold">Status</span>
          <span className="text-sm font-black text-white font-mono">{user.member_id} ACTIVE</span>
        </div>
      </div>
    );
  }

  if (user.membership_status === 'PAYMENT_SUBMITTED') {
    return (
      <div className="bg-amber-50 rounded-3xl p-6 border border-amber-300 text-darkbrown-900 shadow-sm space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-800 border border-amber-400/40 flex items-center justify-center shrink-0">
            <Clock className="w-7 h-7 animate-pulse text-amber-700" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black text-darkbrown-900">
                Payment Proof Submitted – Under Admin Review
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-200 text-amber-900">
                PENDING
              </span>
            </div>
            <p className="text-xs text-gray-600 mt-0.5">
              Your ₹1,100 activation payment screenshot & UTR are being verified by Admin. Upon approval, ₹1,000 Shopping Cash and 1,000 MG Coins will be credited automatically.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-cream-200 p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Crown className="w-5 h-5 text-amber-600" />
            <h3 className="text-base sm:text-lg font-black text-darkbrown-900">
              Activate MG Membership (₹1,100)
            </h3>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Scan QR or transfer ₹1,100, upload your payment screenshot, and receive instant activation benefits upon Admin approval.
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-300 self-start sm:self-auto">
          One-Time Entry Fee: ₹1,100
        </span>
      </div>

      {/* Activation Dual-Wallet Credit Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-black text-emerald-950">₹1,000 Shopping Cash</div>
            <div className="text-[11px] text-emerald-700">Credited to Shopping Cash Wallet on approval</div>
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-black text-amber-950">1,000 MG Coins</div>
            <div className="text-[11px] text-amber-800">Credited to MG Coin Wallet on approval</div>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Payment Details + Scannable Downloadable QR Card */}
      {config && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 bg-cream-50 p-5 rounded-2xl border border-cream-200">
          {/* Left: Official Primary Bank & UPI Details with Individual Copy Buttons */}
          <div className="space-y-3">
            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">
              Official Bank Transfer &amp; UPI Account Details
            </span>
            {copiedField && (
              <div className="p-2.5 rounded-xl bg-emerald-600 text-white font-black text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Copied Successfully ({copiedField})</span>
              </div>
            )}
            <div className="space-y-2 text-xs text-darkbrown-900">
              {[
                { label: 'Account Holder Name', val: config.account_holder_name || (config as any).merchant_name || '', mono: false },
                { label: 'Bank Name', val: config.bank_name || '', mono: false },
                { label: 'Account Number', val: config.account_number || '', mono: true },
                { label: 'IFSC Code', val: config.ifsc_code || '', mono: true },
                { label: 'UPI ID', val: config.upi_id || '', mono: true },
              ].map((item) => (
                <div key={item.label} className="p-2.5 bg-white rounded-xl border border-cream-200 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] text-gray-500 font-bold uppercase block">{item.label}</span>
                    <span className={`${item.mono ? 'font-mono' : ''} text-xs sm:text-sm font-black text-darkbrown-900 break-all block`}>
                      {item.val || '—'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!item.val}
                    onClick={() => handleCopyField(item.label, item.val)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 shrink-0 border transition-all ${
                      copiedField === item.label
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 disabled:opacity-40'
                    }`}
                  >
                    {copiedField === item.label ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied Successfully</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-gray-500 leading-relaxed">
              Tap <strong>Pay ₹1,100 via UPI App</strong> below or copy any bank detail / UPI ID above to pay using GPay, PhonePe, Paytm or NetBanking, then return here to enter the UTR Number and upload your real Payment Screenshot file for Admin verification.
            </p>

            {/* CORRECTION 5: AUTOMATIC UPI APP OPENING WITH PREFILLED AMOUNT */}
            {config.upi_id && (() => {
              const upiIdClean = String(config.upi_id || '').trim();
              const payeeName = String(config.account_holder_name || (config as any).merchant_name || 'MAGIZH SHOPPING').trim();
              const cleanMid = String(user?.member_id || (user as any)?.memberId || '').replace(/[^A-Za-z0-9]/g, '');
              const refCode = `MG${cleanMid || 'MEM'}STARTER`.slice(0, 28);
              const upiIntentUri = `upi://pay?pa=${encodeURIComponent(upiIdClean)}&pn=${encodeURIComponent(payeeName)}&am=1100.00&cu=INR&tr=${encodeURIComponent(refCode)}&tn=${encodeURIComponent(`Magizh Starter Membership ${cleanMid}`.trim())}`;
              return (
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-amber-50/70 border-2 border-emerald-400/70 space-y-2" data-testid="activation-upi-intent-box">
                  <a
                    href={upiIntentUri}
                    data-testid="activation-pay-upi-btn"
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-700 via-emerald-800 to-darkbrown-900 hover:from-emerald-800 hover:to-black text-white font-black text-xs sm:text-sm shadow-md flex items-center justify-center gap-2 transition-all"
                  >
                    <span>Pay ₹1,100 via UPI App (GPay / PhonePe / Paytm)</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </a>
                  <p className="text-[10px] text-gray-600">
                    Opens your installed UPI app with ₹1,100 prefilled to <strong>{payeeName}</strong> (<span className="font-mono">{upiIdClean}</span>). No UPI app? Scan the QR or copy Bank details. Activation requires UTR + screenshot upload and Admin approval.
                  </p>
                </div>
              );
            })()}
          </div>

          {/* Right: Scan & Download QR Code Box */}
          <div className="flex flex-col items-center justify-center bg-white p-5 rounded-2xl border border-amber-200 shadow-2xs space-y-3 text-center">
            <div className="flex items-center gap-1.5 text-xs font-black text-darkbrown-900">
              <QrCode className="w-4 h-4 text-amber-600" />
              <span>Scan & Pay ₹1,100 via UPI QR</span>
            </div>

            {activeQrSrc ? (
              <div className="p-3 bg-white rounded-2xl border-2 border-amber-300 shadow-xs inline-block">
                <img
                  src={activeQrSrc}
                  alt="Magizh Shopping UPI Payment QR Code"
                  className="w-44 h-44 sm:w-48 sm:h-48 object-contain mx-auto"
                />
              </div>
            ) : (
              <div className="w-44 h-44 rounded-2xl bg-cream-100 border border-dashed border-cream-300 flex items-center justify-center text-xs text-gray-400">
                Generating QR Code...
              </div>
            )}

            <div className="text-[11px] text-gray-600">
              <div className="font-bold text-darkbrown-900">{config.account_holder_name}</div>
              <div className="font-mono text-amber-800">{config.upi_id}</div>
            </div>

            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!activeQrSrc}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-darkbrown-900 hover:bg-black text-amber-300 font-black text-xs shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Download QR Code (Scan & Pay)</span>
            </button>
          </div>
        </div>
      )}

      {/* Submission Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-darkbrown-900 mb-1">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as any)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 text-xs bg-white font-bold"
            >
              <option value="UPI">UPI / QR Scan (GPay / PhonePe / Paytm)</option>
              <option value="NEFT">Bank NEFT Transfer</option>
              <option value="IMPS">Bank IMPS Transfer</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-darkbrown-900 mb-1">
              Bank UTR / Reference Number <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="12-digit UTR number"
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* Direct Screenshot File Upload (Replaces Image URL Input) */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-darkbrown-900">
            Upload Payment Screenshot <span className="text-red-500">*</span>
          </label>

          {!screenshotDataUrl ? (
            <label className="flex flex-col items-center justify-center w-full p-6 border-2 border-dashed border-amber-300 rounded-2xl bg-amber-50/40 hover:bg-amber-50 cursor-pointer transition-colors text-center">
              <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mb-2">
                <Upload className="w-5 h-5" />
              </div>
              <span className="text-xs font-black text-darkbrown-900">
                Click to Choose Payment Screenshot / Image
              </span>
              <span className="text-[11px] text-gray-500 mt-0.5">
                PNG, JPG, JPEG, or WEBP (Max 5 MB) • Uploaded directly from your device
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                onChange={handleScreenshotFileChange}
                className="hidden"
              />
            </label>
          ) : (
            <div className="p-4 rounded-2xl border border-emerald-300 bg-emerald-50/50 flex flex-col sm:flex-row items-center gap-4">
              <img
                src={screenshotDataUrl}
                alt="Payment Screenshot Preview"
                className="w-28 h-28 object-cover rounded-xl border border-emerald-200 bg-white shadow-xs shrink-0"
              />
              <div className="flex-1 text-center sm:text-left space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs font-black text-emerald-900">
                  <ImageIcon className="w-4 h-4 text-emerald-600" />
                  <span className="truncate max-w-[220px]">{screenshotFilename}</span>
                </div>
                <p className="text-[11px] text-emerald-700 font-bold">
                  Screenshot attached ({screenshotSizeKb} KB) • Ready to submit for Admin verification
                </p>
                <div className="flex items-center justify-center sm:justify-start gap-2 pt-1">
                  <label className="px-3 py-1.5 rounded-lg bg-white border border-cream-300 text-xs font-bold text-darkbrown-900 cursor-pointer hover:bg-cream-50">
                    Change Image
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp"
                      onChange={handleScreenshotFileChange}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleClearScreenshot}
                    className="px-3 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 text-xs font-bold flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {isSubmitting ? (
            <span>Uploading Screenshot & Submitting Payment...</span>
          ) : (
            <>
              <span>Submit ₹1,100 Payment Proof for Admin Approval</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
};
