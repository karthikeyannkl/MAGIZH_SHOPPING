import React, { useState, useEffect } from 'react';
import {
  User as UserIcon,
  MapPin,
  Building,
  Share2,
  ShieldCheck,
  Edit2,
  Copy,
  Check,
  MessageCircle,
  Lock,
  Mail,
  CheckCircle2,
  AlertCircle,
  X,
  Save,
  Key,
  Users,
} from 'lucide-react';
import { StorageService } from '../../services/storage';

interface UnifiedMyProfileSectionsProps {
  userId: string;
  memberId?: string | null;
  onProfileSynced?: () => void;
  onNavigateReferral?: () => void;
}

export const UnifiedMyProfileSections: React.FC<UnifiedMyProfileSectionsProps> = ({
  userId,
  memberId,
  onProfileSynced,
  onNavigateReferral,
}) => {
  const identifier = memberId || userId;
  const [profile, setProfile] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Centralized Edit Profile Modal State
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fName, setFName] = useState('');
  const [fDob, setFDob] = useState('');
  const [fDoor, setFDoor] = useState('');
  const [fStreet, setFStreet] = useState('');
  const [fArea, setFArea] = useState('');
  const [fCity, setFCity] = useState('');
  const [fDistrict, setFDistrict] = useState('');
  const [fState, setFState] = useState('');
  const [fPincode, setFPincode] = useState('');
  const [fBankHolder, setFBankHolder] = useState('');
  const [fBankName, setFBankName] = useState('');
  const [fBankAccount, setFBankAccount] = useState('');
  const [fBankIfsc, setFBankIfsc] = useState('');
  const [fBankUpi, setFBankUpi] = useState('');

  // Change Password Modal State
  const [pwdOpen, setPwdOpen] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [cfmPwd, setCfmPwd] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  // Email Verification Resend State
  const [resendingEmail, setResendingEmail] = useState(false);
  const [verifyUrlNotice, setVerifyUrlNotice] = useState('');

  const loadUnifiedProfile = async () => {
    if (!identifier) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/mg/profile/${encodeURIComponent(identifier)}?_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.profile) {
        const p = data.profile;
        setProfile(p);
        setFName(p.personalInfo?.fullName || '');
        setFDob(p.personalInfo?.dob || '');
        setFDoor(p.addressDetails?.doorNumber || '');
        setFStreet(p.addressDetails?.street || '');
        setFArea(p.addressDetails?.area || '');
        setFCity(p.addressDetails?.city || '');
        setFDistrict(p.addressDetails?.district || '');
        setFState(p.addressDetails?.state || '');
        setFPincode(p.addressDetails?.pincode || '');
        setFBankHolder(p.bankDetails?.accountHolderName || '');
        setFBankName(p.bankDetails?.bankName || '');
        setFBankAccount(''); // Never prefill unmasked account number; user enters only when updating
        setFBankIfsc(p.bankDetails?.ifscCode || '');
        setFBankUpi(p.bankDetails?.upiId || '');
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUnifiedProfile();
  }, [identifier]);

  const handleSaveUnifiedProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/mg/profile/${encodeURIComponent(identifier)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fName.trim(),
          dob: fDob.trim(),
          addressDetails: {
            doorNumber: fDoor.trim(),
            street: fStreet.trim(),
            area: fArea.trim(),
            city: fCity.trim(),
            district: fDistrict.trim(),
            state: fState.trim(),
            pincode: fPincode.trim(),
          },
          bankDetails: {
            accountHolderName: fBankHolder.trim(),
            bankName: fBankName.trim(),
            accountNumber: fBankAccount.trim() || undefined,
            ifscCode: fBankIfsc.trim().toUpperCase(),
            upiId: fBankUpi.trim(),
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setEditOpen(false);
        setNotice({ type: 'success', text: 'Profile updated and synchronized across Shopping & MG Membership!' });
        await loadUnifiedProfile();
        StorageService.syncUnifiedMemberProfile(userId);
        if (onProfileSynced) onProfileSynced();
      } else {
        setNotice({ type: 'error', text: data.error || 'Could not update profile.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error while updating profile.' });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (newPwd.length < 6) {
      setNotice({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPwd !== cfmPwd) {
      setNotice({ type: 'error', text: 'New password and confirm password do not match.' });
      return;
    }
    setSavingPwd(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: profile?.userId || userId,
          memberId: profile?.memberId || memberId,
          currentPassword: curPwd,
          newPassword: newPwd,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPwdOpen(false);
        setCurPwd('');
        setNewPwd('');
        setCfmPwd('');
        setNotice({ type: 'success', text: 'Password updated successfully! A confirmation email has been logged.' });
      } else {
        setNotice({ type: 'error', text: data.error || 'Password change failed.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error while changing password.' });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingEmail(true);
    setNotice(null);
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: profile?.userId || userId, memberId: profile?.memberId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVerifyUrlNotice(data.verificationUrl || '');
        setNotice({ type: 'success', text: data.message || 'Verification email sent.' });
      } else {
        setNotice({ type: 'error', text: data.error || 'Could not send verification link.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Network error sending verification email.' });
    } finally {
      setResendingEmail(false);
    }
  };

  if (loading && !profile) {
    return (
      <div className="bg-white rounded-3xl border border-cream-300 p-6 text-center text-xs text-gray-500">
        Loading centralized Member Profile...
      </div>
    );
  }

  if (!profile) return null;

  const pi = profile.personalInfo || {};
  const ad = profile.addressDetails || {};
  const bk = profile.bankDetails || {};
  const rf = profile.referralDetails || {};
  const ac = profile.accountSettings || {};
  const comp = profile.profileCompletion || { percent: 0, completedCount: 0, totalCount: 7, checks: [] };

  const referralLink = rf.referralCode
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/register?ref=${rf.referralCode}`
    : (rf.referralLink || '');

  const handleWhatsAppShare = () => {
    if (!referralLink) return;
    const msg = encodeURIComponent(
      `Join Magizh Shopping & MG Membership using my official referral link!\n\nLink: ${referralLink}\nSponsor Member ID: ${rf.referralCode}`
    );
    window.open(`https://api.whatsapp.com/send?text=${msg}`, '_blank');
  };

  return (
    <div className="space-y-4" data-testid="unified-my-profile">
      {notice && (
        <div
          className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Profile Completion & Centralized Header Bar */}
      <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-darkbrown-900">
                My Unified Profile (Single Source of Truth)
              </h2>
              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-magizh-100 text-magizh-900">
                {comp.percent}% Complete
              </span>
            </div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Changes made here automatically synchronize across Magizh Shopping &amp; MG Membership.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white text-xs font-black flex items-center gap-1.5 shadow-sm"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Edit My Profile</span>
            </button>
            <button
              type="button"
              onClick={() => setPwdOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-900 border border-cream-300 text-xs font-bold flex items-center gap-1.5"
            >
              <Key className="w-3.5 h-3.5 text-amber-700" />
              <span>Change Password</span>
            </button>
          </div>
        </div>
        <div className="w-full h-2.5 bg-cream-100 rounded-full overflow-hidden border border-cream-200">
          <div
            className="h-full bg-gradient-to-r from-magizh-700 to-emerald-500 rounded-full transition-all duration-500"
            style={{ width: `${comp.percent}%` }}
          />
        </div>
      </div>

      {/* GRID: A. Personal Info & B. Address Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Section A: Personal Info */}
        <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3">
          <h3 className="text-xs sm:text-sm font-black text-darkbrown-900 flex items-center gap-2 border-b border-cream-200 pb-2">
            <UserIcon className="w-4 h-4 text-magizh-700" />
            <span>A. Personal Information</span>
          </h3>
          <dl className="grid grid-cols-2 gap-y-2.5 gap-x-3 text-xs">
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Member ID</dt>
              <dd className="font-mono font-black text-amber-900 mt-0.5">{pi.memberId || 'Pending'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Full Name</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5 break-words">{pi.fullName || 'Not set'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Mobile Number</dt>
              <dd className="font-mono font-bold text-darkbrown-900 mt-0.5">+91 {pi.mobile || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Date of Birth</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5">{pi.dob || 'Not added'}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Email Address</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5 break-all">{pi.email || '—'}</dd>
            </div>
          </dl>
        </div>

        {/* Section B: Address Details */}
        <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3">
          <h3 className="text-xs sm:text-sm font-black text-darkbrown-900 flex items-center gap-2 border-b border-cream-200 pb-2">
            <MapPin className="w-4 h-4 text-magizh-700" />
            <span>B. Address Details</span>
          </h3>
          <dl className="grid grid-cols-2 gap-y-2.5 gap-x-3 text-xs">
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Door Number</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5">{ad.doorNumber || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Street</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5 break-words">{ad.street || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Area / Locality</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5 break-words">{ad.area || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">City</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5">{ad.city || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">District</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5">{ad.district || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">State &amp; Pincode</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5">
                {[ad.state, ad.pincode].filter(Boolean).join(' - ') || '—'}
              </dd>
            </div>
          </dl>
        </div>

        {/* Section C: Bank Details (Masked / Protected) */}
        <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between border-b border-cream-200 pb-2">
            <h3 className="text-xs sm:text-sm font-black text-darkbrown-900 flex items-center gap-2">
              <Building className="w-4 h-4 text-amber-700" />
              <span>C. Bank Details (Protected)</span>
            </h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cream-100 text-gray-600 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>Masked</span>
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-y-2.5 gap-x-3 text-xs">
            <div className="col-span-2">
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Account Holder Name</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5">{bk.accountHolderName || 'Not configured'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Bank Name</dt>
              <dd className="font-bold text-darkbrown-900 mt-0.5">{bk.bankName || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">Account Number</dt>
              <dd className="font-mono font-black text-darkbrown-900 mt-0.5" data-testid="masked-bank-account">
                {bk.maskedAccountNumber || 'Not added'}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">IFSC Code</dt>
              <dd className="font-mono font-bold text-darkbrown-900 mt-0.5">{bk.ifscCode || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-gray-500 uppercase">UPI ID</dt>
              <dd className="font-mono text-darkbrown-900 mt-0.5 break-all">{bk.upiId || '—'}</dd>
            </div>
          </dl>
        </div>

        {/* Section E: Account Settings */}
        <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-3">
          <h3 className="text-xs sm:text-sm font-black text-darkbrown-900 flex items-center gap-2 border-b border-cream-200 pb-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>E. Account Settings &amp; Security</span>
          </h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-cream-50 border border-cream-200">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="w-4 h-4 text-magizh-700 shrink-0" />
                <span className="font-bold text-darkbrown-900">Email Verification</span>
              </div>
              {ac.emailVerified ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                  Verified
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={resendingEmail}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-black"
                >
                  {resendingEmail ? 'Sending...' : 'Send Verify Link'}
                </button>
              )}
            </div>
            {verifyUrlNotice && !ac.emailVerified && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                <span>Verification link ready: </span>
                <a href={verifyUrlNotice} className="font-black underline">
                  Click here to verify email now &rarr;
                </a>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-cream-50 border border-cream-200">
              <span className="font-bold text-darkbrown-900">Membership Status</span>
              <span className="font-black text-[11px] text-magizh-800">{ac.membershipStatus || 'REGISTERED'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-cream-50 border border-cream-200">
              <span className="font-bold text-darkbrown-900">Profile Completion</span>
              <span className="font-black text-[11px] text-emerald-700">
                {comp.completedCount}/{comp.totalCount} ({comp.percent}%)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Section D: One Working Referral System (Canonical Code, Link, WhatsApp Share, Sponsor, Referred Members) */}
      <div className="bg-white rounded-3xl border border-cream-300 p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3">
          <div>
            <h3 className="text-xs sm:text-sm font-black text-darkbrown-900 flex items-center gap-2">
              <Share2 className="w-4 h-4 text-amber-600" />
              <span>D. Referral Details (One Canonical Referral Link)</span>
            </h3>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Works across all 4 Membership Plans &amp; 5-Level Referral Network.
            </p>
          </div>
          {onNavigateReferral && (
            <button
              type="button"
              onClick={onNavigateReferral}
              className="text-xs font-black text-amber-700 hover:underline self-start sm:self-auto"
            >
              Open 5-Level Referral Dashboard &rarr;
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
            <span className="text-[10px] font-bold text-amber-800 uppercase block">Referral Code</span>
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="font-mono text-base font-black text-darkbrown-900">{rf.referralCode || '—'}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(rf.referralCode || '');
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="p-1.5 rounded-lg bg-white border border-amber-300 text-amber-800"
                title="Copy Code"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200">
            <span className="text-[10px] font-bold text-gray-500 uppercase block">Sponsor Member ID</span>
            <span className="font-mono text-sm font-black text-darkbrown-900 mt-1 block">
              {rf.sponsorId ? `${rf.sponsorId}${rf.sponsorName ? ` (${rf.sponsorName})` : ''}` : 'Direct Member'}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
            <span className="text-[10px] font-bold text-emerald-800 uppercase block">5-Level Referred Network</span>
            <span className="text-sm font-black text-emerald-900 mt-1 block">
              {rf.directReferralsCount || 0} Direct • {rf.totalNetworkCount || 0} Total (L1–L5)
            </span>
          </div>
        </div>

        {referralLink && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2.5 bg-cream-50 border border-cream-300 rounded-2xl">
            <input
              type="text"
              readOnly
              value={referralLink}
              className="flex-1 bg-white px-3 py-2 rounded-xl border border-cream-200 font-mono text-xs text-darkbrown-900 min-w-0"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(referralLink);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>
            </div>
          </div>
        )}

        {/* Referred Members List */}
        {Array.isArray(rf.referredMembers) && rf.referredMembers.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-darkbrown-800 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-600" />
              <span>Direct Referred Members ({rf.referredMembers.length})</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {rf.referredMembers.slice(0, 6).map((rm: any) => (
                <div
                  key={rm.member_id}
                  className="p-2.5 rounded-xl bg-cream-50 border border-cream-200 flex items-center justify-between text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-darkbrown-900 block truncate">{rm.name}</span>
                    <span className="font-mono text-[11px] text-amber-800">{rm.member_id}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      rm.membership_status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {rm.membership_status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* CENTRALIZED EDIT PROFILE MODAL (ONE SINGLE SCREEN FOR PERSONAL, ADDRESS & BANK) */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl border border-cream-300 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <div>
                <h3 className="text-base font-black text-darkbrown-900">Edit Unified Member Profile</h3>
                <p className="text-[11px] text-gray-500">
                  Member ID: <strong className="font-mono text-amber-900">{pi.memberId}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setEditOpen(false)} className="p-1.5 rounded-full hover:bg-cream-100">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            <form onSubmit={handleSaveUnifiedProfile} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-darkbrown-800 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={fName}
                    onChange={(e) => setFName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-cream-50/60"
                  />
                </div>
                <div>
                  <label className="block font-bold text-darkbrown-800 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={fDob}
                    onChange={(e) => setFDob(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-cream-50/60"
                  />
                </div>
              </div>

              <div className="border-t border-cream-200 pt-3 space-y-3">
                <h4 className="font-black text-darkbrown-900">Structured Address Details</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">Door Number</label>
                    <input type="text" value={fDoor} onChange={(e) => setFDoor(e.target.value)} placeholder="e.g. 12/4A" className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-gray-600 mb-1">Street</label>
                    <input type="text" value={fStreet} onChange={(e) => setFStreet(e.target.value)} placeholder="Street Name" className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">Area</label>
                    <input type="text" value={fArea} onChange={(e) => setFArea(e.target.value)} placeholder="Locality / Area" className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">City</label>
                    <input type="text" value={fCity} onChange={(e) => setFCity(e.target.value)} placeholder="City" className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">District</label>
                    <input type="text" value={fDistrict} onChange={(e) => setFDistrict(e.target.value)} placeholder="District" className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">State</label>
                    <input type="text" value={fState} onChange={(e) => setFState(e.target.value)} placeholder="Tamil Nadu" className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">Pincode</label>
                    <input type="text" maxLength={6} value={fPincode} onChange={(e) => setFPincode(e.target.value.replace(/\D/g, ''))} placeholder="600001" className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono" />
                  </div>
                </div>
              </div>

              <div className="border-t border-cream-200 pt-3 space-y-3">
                <h4 className="font-black text-darkbrown-900">Bank Details (Protected Payout Account)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">Account Holder Name</label>
                    <input type="text" value={fBankHolder} onChange={(e) => setFBankHolder(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">Bank Name</label>
                    <input type="text" value={fBankName} onChange={(e) => setFBankName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">
                      Account Number {bk.maskedAccountNumber ? `(Current: ${bk.maskedAccountNumber})` : ''}
                    </label>
                    <input
                      type="text"
                      value={fBankAccount}
                      onChange={(e) => setFBankAccount(e.target.value)}
                      placeholder={bk.maskedAccountNumber ? 'Leave blank to keep existing' : 'Enter account number'}
                      className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-gray-600 mb-1">IFSC Code</label>
                    <input type="text" value={fBankIfsc} onChange={(e) => setFBankIfsc(e.target.value.toUpperCase())} placeholder="HDFC0001234" className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono uppercase" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-gray-600 mb-1">UPI ID (Optional)</label>
                    <input type="text" value={fBankUpi} onChange={(e) => setFBankUpi(e.target.value)} placeholder="name@upi" className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono" />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-cream-200">
                <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 rounded-xl font-bold text-gray-600 hover:bg-cream-100">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white font-black flex items-center gap-1.5 shadow-sm">
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Unified Profile'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CHANGE PASSWORD MODAL */}
      {pwdOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-cream-300 w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-black text-darkbrown-900">Change Account Password</h3>
              <button type="button" onClick={() => setPwdOpen(false)} className="p-1 rounded-full hover:bg-cream-100">
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-darkbrown-800 mb-1">Current Password *</label>
                <input type="password" required value={curPwd} onChange={(e) => setCurPwd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
              </div>
              <div>
                <label className="block font-bold text-darkbrown-800 mb-1">New Password (min 6 chars) *</label>
                <input type="password" required value={newPwd} onChange={(e) => setNewPwd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
              </div>
              <div>
                <label className="block font-bold text-darkbrown-800 mb-1">Confirm New Password *</label>
                <input type="password" required value={cfmPwd} onChange={(e) => setCfmPwd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPwdOpen(false)} className="px-4 py-2 rounded-xl font-bold text-gray-600 hover:bg-cream-100">
                  Cancel
                </button>
                <button type="submit" disabled={savingPwd} className="px-5 py-2 rounded-xl bg-magizh-800 hover:bg-magizh-900 text-white font-black">
                  {savingPwd ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
