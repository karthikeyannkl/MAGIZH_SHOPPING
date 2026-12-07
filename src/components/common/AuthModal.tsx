import React, { useState, useEffect } from 'react';
import {
  X,
  Lock,
  User as UserIcon,
  Mail,
  Phone,
  CheckCircle2,
  ShieldAlert,
  ArrowRight,
  Sparkles,
  KeyRound,
  Eye,
  EyeOff,
  ShoppingBag,
  UserCheck,
  Copy,
  Check,
  BadgeCheck,
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import { User } from '../../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: User) => void;
  onRegistrationSuccess?: (user: User) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onRegistrationSuccess,
}) => {
  const [view, setView] = useState<'login' | 'register' | 'register-success' | 'forgot'>('login');

  // Unified Member ID Login Identifier (Primary: MG41477, fallback: Email)
  const [loginIdentifier, setLoginIdentifier] = useState('');

  // Registration Success Screen State
  const [registeredUser, setRegisteredUser] = useState<User | null>(null);
  const [registeredMemberId, setRegisteredMemberId] = useState('');
  const [registeredVerificationUrl, setRegisteredVerificationUrl] = useState('');
  const [copiedNewMemberId, setCopiedNewMemberId] = useState(false);

  // Customer Registration & Login Fields
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const readLockedReferralCode = () => {
    if (typeof window === 'undefined') return '';
    const urlRef = new URLSearchParams(window.location.search).get('ref');
    const joinMatch = window.location.pathname.match(/^\/join\/([A-Za-z0-9_-]+)/i);
    const direct = (urlRef || (joinMatch && joinMatch[1]) || '').trim().toUpperCase();
    if (direct) {
      try {
        sessionStorage.setItem('magizh_pending_sponsor', direct);
        localStorage.setItem('magizh_locked_sponsor', direct);
      } catch (_) {}
      return direct;
    }
    return (
      sessionStorage.getItem('magizh_pending_sponsor') ||
      sessionStorage.getItem('pending_sponsor_code') ||
      localStorage.getItem('magizh_locked_sponsor') ||
      ''
    ).trim().toUpperCase();
  };

  const [sponsorCode, setSponsorCode] = useState(() => readLockedReferralCode());
  const [sponsorInfo, setSponsorInfo] = useState<{ name: string; memberId: string } | null>(null);
  const [sponsorError, setSponsorError] = useState<string>('');
  const [referralLockToken, setReferralLockToken] = useState<string>('');
  const [isSponsorLocked, setIsSponsorLocked] = useState(() => Boolean(readLockedReferralCode()));
  const [validatingSponsor, setValidatingSponsor] = useState(false);

  // Check pending sponsor referral from URL (?ref=MGxxxxx or /join/MGxxxxx) or persisted storage on open
  useEffect(() => {
    if (isOpen && typeof window !== 'undefined') {
      const code = readLockedReferralCode();
      const isRegisterPath = window.location.pathname.toLowerCase().startsWith('/register');
      if (code) {
        setSponsorCode(code);
        setIsSponsorLocked(true);
        setView('register');
      } else if (isRegisterPath) {
        setView('register');
      }
    }
  }, [isOpen]);

  // Validate Sponsor ID in real-time on backend & retrieve tamper-proof lockToken
  useEffect(() => {
    if (!sponsorCode.trim()) {
      setSponsorInfo(null);
      setSponsorError('');
      setReferralLockToken('');
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setValidatingSponsor(true);
        setSponsorError('');
        const res = await fetch(`/api/referral/validate/${encodeURIComponent(sponsorCode.trim())}`);
        const data = await res.json();
        if (res.ok && data.valid && data.sponsor) {
          setSponsorInfo(data.sponsor);
          setSponsorError('');
          if (isSponsorLocked && data.lockToken) {
            setReferralLockToken(data.lockToken);
          }
        } else {
          setSponsorInfo(null);
          setReferralLockToken('');
          setSponsorError(data.error || `Invalid Referral Member ID "${sponsorCode.trim().toUpperCase()}". Please verify the referral link.`);
        }
      } catch {
        setSponsorInfo(null);
        setSponsorError('Unable to validate referral code right now.');
      } finally {
        setValidatingSponsor(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [sponsorCode, isSponsorLocked]);

  // Password visibility
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Forgot Password State
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'verify' | 'new-password'>('request');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [demoResetOtp, setDemoResetOtp] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Cooldown timer effect
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const interval = setInterval(() => {
      setCooldownSeconds((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldownSeconds]);

  if (!isOpen) return null;

  const resetMessages = () => {
    setError('');
    setSuccessMsg('');
  };

  // 1. Unified Member ID + Password Login (Supports MGxxxxx primary, Email fallback)
  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);

    const rawId = loginIdentifier.trim();
    if (!rawId) {
      setError('Please enter your Member ID (e.g., MG41477) or registered email address.');
      setLoading(false);
      return;
    }
    if (!password) {
      setError('Please enter your account password.');
      setLoading(false);
      return;
    }

    try {
      const payload: Record<string, string> = { password, identifier: rawId };
      if (/^MG\d{5}$/i.test(rawId)) {
        payload.memberId = rawId.toUpperCase();
      } else if (rawId.includes('@')) {
        payload.email = rawId.toLowerCase();
      } else if (/^\d{10}$/.test(rawId)) {
        payload.mobile = rawId;
      } else {
        payload.memberId = rawId.toUpperCase();
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.user) {
        try { sessionStorage.setItem('magizh_intro_shown', 'true'); } catch {}
        StorageService.setCurrentUser(data.user);
        StorageService.syncUnifiedMemberProfile(data.user.id);
        onSuccess(data.user);
        onClose();
        setLoading(false);
        return;
      } else {
        setError(data.error || 'Invalid credentials. Please verify your Member ID (e.g., MG41477) and password.');
        setLoading(false);
        return;
      }
    } catch {
      setError('Unable to reach authentication server. Please try again.');
      setLoading(false);
    }
  };

  // 2. Unified Customer Registration (Generates canonical MGxxxxx Member ID & shows Registration Success Screen)
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!name || name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }

    const cleanMobile = mobile.trim().replace(/\D/g, '');
    if (!/^\d{10}$/.test(cleanMobile)) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    if (isSponsorLocked && sponsorError) {
      setError(sponsorError);
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          mobile: cleanMobile,
          email: email.trim().toLowerCase(),
          password,
          confirmPassword,
          referredBy: sponsorCode.trim() || undefined,
          referralLockToken: isSponsorLocked && referralLockToken ? referralLockToken : undefined,
        }),
      });

      const data = await res.json();
      setLoading(false);

      if (res.ok && data.user) {
        try {
          sessionStorage.setItem('magizh_intro_shown', 'true');
          sessionStorage.removeItem('pending_sponsor_code');
          sessionStorage.removeItem('magizh_pending_sponsor');
          localStorage.removeItem('magizh_locked_sponsor');
        } catch {}
        StorageService.saveUser(data.user);
        StorageService.setCurrentUser(data.user);
        StorageService.syncUnifiedMemberProfile(data.user.id);

        const canonicalId = data.memberId || data.user.memberId || data.user.customerCode || '';
        setRegisteredUser(data.user);
        setRegisteredMemberId(canonicalId);
        setRegisteredVerificationUrl(data.verificationUrl || '');
        setLoginIdentifier(canonicalId);
        setView('register-success');
      } else {
        setError(data.error || 'Registration failed.');
      }
    } catch (err) {
      setLoading(false);
      setError('Registration failed due to network error.');
    }
  };

  const handleFinishRegistrationSuccess = () => {
    if (registeredUser) {
      if (onRegistrationSuccess) {
        onRegistrationSuccess(registeredUser);
      } else {
        onSuccess(registeredUser);
      }
    }
    setView('login');
    onClose();
  };

  // 3. Password Recovery Flow
  const handleRequestPasswordResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      const data = await res.json();
      setLoading(false);

      if (res.ok) {
        setForgotStep('verify');
        setCooldownSeconds(data.cooldownSeconds || 60);
        setDemoResetOtp(data.demoOtp || null);
        setSuccessMsg(data.message || 'Verification code sent to your registered email.');
      } else {
        setError(data.error || 'Failed to dispatch reset code.');
      }
    } catch {
      setLoading(false);
      setError('Could not connect to password recovery service.');
    }
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);

    try {
      const res = await fetch('/api/auth/verify-reset-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim(), otp: resetOtp.trim() }),
      });
      const data = await res.json();
      setLoading(false);

      if (res.ok && data.valid) {
        setForgotStep('new-password');
        setSuccessMsg('Verification code confirmed. Enter your new password below.');
      } else {
        setError(data.error || 'Invalid or expired verification code.');
      }
    } catch {
      setLoading(false);
      setError('Verification service unreachable.');
    }
  };

  const handleCommitNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== resetConfirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim(),
          otp: resetOtp.trim(),
          newPassword,
        }),
      });
      const data = await res.json();
      setLoading(false);

      if (res.ok) {
        setSuccessMsg('Your password has been securely updated! You may now sign in.');
        setTimeout(() => {
          setView('login');
          setForgotStep('request');
          resetMessages();
        }, 1800);
      } else {
        setError(data.error || 'Failed to update password.');
      }
    } catch {
      setLoading(false);
      setError('Failed to update password.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-darkbrown-950/70 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl border border-cream-300 w-full max-w-md overflow-hidden animate-in zoom-in-95">
        {/* Royal Modal Header */}
        <div className="bg-gradient-to-r from-magizh-900 to-magizh-800 text-white p-5 sm:p-6 relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-cream-200 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="bg-amber-500 text-darkbrown-950 text-[10px] font-black px-2 py-0.5 rounded uppercase tracking-wider">
              Magizh Customer Portal
            </span>
          </div>
          <h3 className="text-xl sm:text-2xl font-black tracking-tight">
            {view === 'login' && 'Unified Member Sign In'}
            {view === 'register' && 'Create Member Account'}
            {view === 'register-success' && 'Registration Successful!'}
            {view === 'forgot' && 'Password Recovery'}
          </h3>
          <p className="text-xs text-cream-200 mt-1">
            {view === 'login' && 'Sign in with your Member ID (e.g., MG41477) & Password for Shopping + MG Membership'}
            {view === 'register' && 'Get your permanent MG Member ID instantly — up to 5 accounts allowed per mobile'}
            {view === 'register-success' && 'Your unique permanent Magizh Member ID has been generated'}
            {view === 'forgot' && 'Reset your password securely via email verification'}
          </p>
        </div>

        {/* Modal Form Container */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 font-semibold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* VIEW 1: UNIFIED MEMBER ID SIGN IN */}
          {view === 'login' && (
            <form onSubmit={handlePasswordLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                  Member ID (e.g., MG41477)
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 absolute left-3 top-3 text-gray-400" />
                  <input
                    type="text"
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="MG41477 (or registered email)"
                    className="w-full pl-9 pr-3 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                    required
                  />
                </div>
                <p className="text-[10px] text-gray-500 mt-1">
                  Enter your 7-character Member ID (MG + 5 digits). One login works for both Shopping &amp; MG Membership.
                </p>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-bold text-darkbrown-900">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setView('forgot');
                      resetMessages();
                    }}
                    className="text-[11px] text-mgcoin-700 hover:text-mgcoin-800 hover:underline font-bold"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-3 text-gray-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-9 pr-10 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-3 text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-gradient-to-r from-magizh-800 to-magizh-900 hover:from-magizh-900 hover:to-darkbrown-900 text-white rounded-xl text-xs sm:text-sm font-black shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <KeyRound className="w-4 h-4 text-amber-300" />
                <span>{loading ? 'Authenticating...' : 'Sign In'}</span>
              </button>
            </form>
          )}

          {/* VIEW 2: CUSTOMER REGISTRATION */}
          {view === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                  Full Name *
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Saravanan K"
                    className="w-full pl-9 pr-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                  Mobile Number (10 Digits) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs font-bold text-gray-500 font-mono">+91</span>
                  <input
                    type="tel"
                    maxLength={10}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
                    placeholder="9876543210"
                    className="w-full pl-11 pr-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                    required
                  />
                </div>
                <p className="text-[10px] text-gray-500 mt-1">
                  Up to 5 separate Member IDs can be registered using the same mobile number. Each Member ID has its own independent login &amp; wallet.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="saravanan@magizh.in"
                    className="w-full pl-9 pr-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-darkbrown-900 mb-1 flex items-center justify-between">
                  <span>Sponsor ID / Referral Code (Optional)</span>
                  {isSponsorLocked && (
                    <span className="text-[10px] text-emerald-700 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full font-bold">
                      Referral Link Applied
                    </span>
                  )}
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                  <input
                    type="text"
                    value={sponsorCode}
                    onChange={(e) => {
                      if (!isSponsorLocked) setSponsorCode(e.target.value.toUpperCase());
                    }}
                    readOnly={isSponsorLocked}
                    disabled={isSponsorLocked}
                    data-testid="register-referral-input"
                    placeholder="e.g. MG41477"
                    className={`w-full pl-9 pr-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900 ${
                      isSponsorLocked ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950 cursor-not-allowed select-none' : ''
                    }`}
                  />
                </div>
                {validatingSponsor && (
                  <p className="text-[11px] text-gray-500 mt-1">Verifying referral Member ID on server...</p>
                )}
                {sponsorError && (
                  <div className="mt-1.5 p-2 bg-red-50 border border-red-200 rounded-lg text-[11px] text-red-800 flex items-center gap-1.5 font-bold">
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <span>{sponsorError}</span>
                  </div>
                )}
                {sponsorInfo && (
                  <div className="mt-1.5 p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900 flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      Direct Sponsor: <strong>{sponsorInfo.name}</strong> ({sponsorInfo.memberId})
                      {isSponsorLocked ? ' — Locked (Read-Only)' : ''}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                  Password (min 6 characters) *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create secure password"
                    className="w-full pl-9 pr-10 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                  Confirm Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm your password"
                    className="w-full pl-9 pr-10 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-gradient-to-r from-mgcoin-600 to-amber-600 hover:from-mgcoin-700 hover:to-amber-700 text-white rounded-xl text-xs sm:text-sm font-black shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4 text-yellow-200" />
                <span>{loading ? 'Creating Account...' : 'Create Account'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* VIEW 3: FORGOT PASSWORD */}
          {view === 'forgot' && (
            <div className="space-y-3.5">
              {forgotStep === 'request' && (
                <form onSubmit={handleRequestPasswordResetOtp} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                      Enter Registered Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                      <input
                        type="email"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="saravanan@magizh.in"
                        className="w-full pl-9 pr-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                        required
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || cooldownSeconds > 0}
                    className="w-full py-2.5 bg-magizh-800 hover:bg-magizh-900 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <span>{loading ? 'Sending Code...' : cooldownSeconds > 0 ? `Resend in ${cooldownSeconds}s` : 'Send Verification Code'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {forgotStep === 'verify' && (
                <form onSubmit={handleVerifyResetOtp} className="space-y-3">
                  {demoResetOtp && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 font-bold flex items-center justify-between">
                      <span>Demo Verification Code:</span>
                      <span className="font-mono bg-white px-2 py-0.5 rounded border border-amber-300">
                        {demoResetOtp}
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                      Enter 6-Digit Verification Code
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="123456"
                      className="w-full text-center tracking-widest text-lg font-mono font-bold py-2 bg-cream-50 border border-cream-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-magizh-800 hover:bg-magizh-900 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <span>{loading ? 'Verifying...' : 'Verify Code'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              {forgotStep === 'new-password' && (
                <form onSubmit={handleCommitNewPassword} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                      New Password (min 6 characters)
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full p-2.5 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-darkbrown-900 mb-1">
                      Confirm New Password
                    </label>
                    <input
                      type="password"
                      value={resetConfirmPassword}
                      onChange={(e) => setResetConfirmPassword(e.target.value)}
                      className="w-full p-2.5 bg-cream-50 border border-cream-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-magizh-700 text-darkbrown-900"
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <KeyRound className="w-4 h-4 text-emerald-200" />
                    <span>{loading ? 'Saving...' : 'Save New Password'}</span>
                  </button>
                </form>
              )}

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setView('login');
                    setForgotStep('request');
                    resetMessages();
                  }}
                  className="text-xs text-magizh-800 font-bold hover:underline"
                >
                  &larr; Back to Customer Sign In
                </button>
              </div>
            </div>
          )}

          {/* VIEW 2B: REGISTRATION SUCCESS SCREEN (DISPLAYS GENERATED MGxxxxx MEMBER ID) */}
          {view === 'register-success' && (
            <div className="space-y-4 text-center py-2">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 border-2 border-emerald-400 flex items-center justify-center">
                <BadgeCheck className="w-8 h-8 text-emerald-700" />
              </div>
              <div>
                <h4 className="text-lg font-black text-darkbrown-900">Welcome, {registeredUser?.name || name}!</h4>
                <p className="text-xs text-gray-600 mt-1">
                  Your unified account for Magizh Shopping &amp; MG Membership is ready.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-amber-50 border-2 border-emerald-300 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 block">
                  Your Permanent Member ID
                </span>
                <div className="flex items-center justify-center gap-2">
                  <span
                    data-testid="registered-member-id"
                    className="text-2xl sm:text-3xl font-mono font-black tracking-wider text-magizh-900"
                  >
                    {registeredMemberId}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(registeredMemberId);
                      setCopiedNewMemberId(true);
                      setTimeout(() => setCopiedNewMemberId(false), 2000);
                    }}
                    className="p-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 transition-colors"
                    title="Copy Member ID"
                  >
                    {copiedNewMemberId ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                {copiedNewMemberId && (
                  <p className="text-[11px] font-bold text-emerald-700">Member ID copied to clipboard!</p>
                )}
              </div>

              <div className="p-3 rounded-xl bg-cream-50 border border-cream-300 text-left text-xs text-darkbrown-800 space-y-1.5">
                <p className="font-bold text-darkbrown-900">Login Instructions:</p>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-gray-700">
                  <li>Always sign in using your Member ID (<strong className="font-mono">{registeredMemberId}</strong>) and your password.</li>
                  <li>This single login works for both <strong>Magizh Shopping</strong> and <strong>MG Membership</strong>.</li>
                  <li>A welcome &amp; email verification message has been dispatched to <strong>{registeredUser?.email || email}</strong>.</li>
                </ul>
                {registeredVerificationUrl && (
                  <div className="pt-2 border-t border-cream-200 mt-2">
                    <a
                      href={registeredVerificationUrl}
                      className="text-[11px] font-bold text-emerald-700 underline hover:text-emerald-900"
                    >
                      Verify Email Address Now &rarr;
                    </a>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleFinishRegistrationSuccess}
                className="w-full py-3 bg-gradient-to-r from-magizh-800 to-magizh-900 hover:from-magizh-900 hover:to-darkbrown-900 text-white rounded-xl text-xs sm:text-sm font-black shadow-md transition-all flex items-center justify-center gap-2"
              >
                <span>Continue to My Account</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Toggle Register / Login */}
          {view !== 'register-success' && (
          <div className="pt-3 border-t border-cream-200 text-center text-xs text-gray-600">
            {view === 'login' ? (
              <span>
                New to Magizh Shopping?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setView('register');
                    resetMessages();
                  }}
                  className="text-magizh-800 font-bold hover:underline"
                >
                  Create an account
                </button>
              </span>
            ) : view === 'register' ? (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setView('login');
                    resetMessages();
                  }}
                  className="text-magizh-800 font-bold hover:underline"
                >
                  Sign In
                </button>
              </span>
            ) : null}
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
