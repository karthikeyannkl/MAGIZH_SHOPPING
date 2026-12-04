import React, { useState, useEffect } from 'react';
import { Shield, ShieldAlert, Lock, ArrowRight, AlertTriangle, Mail } from 'lucide-react';
import { User } from '../../types';
import { StorageService, subscribe } from '../../services/storage';

interface AdminAuthGuardProps {
  currentUser: User;
  onLoginSuccess: (user: User) => void;
  onNavigateStorefront: () => void;
  children: React.ReactNode;
}

export const AdminAuthGuard: React.FC<AdminAuthGuardProps> = ({
  currentUser,
  onLoginSuccess,
  onNavigateStorefront,
  children,
}) => {
  // ALL HOOKS MUST BE DECLARED UNCONDITIONALLY AT THE TOP (Fixes React Error #300)
  const [adminUser, setAdminUser] = useState<User | null>(() => {
    const storedUser = StorageService.getAdminUser();
    const storedToken = StorageService.getAdminToken();
    return storedUser && storedUser.role === 'admin' && storedToken ? storedUser : null;
  });
  const [serverVerified, setServerVerified] = useState<boolean>(false);
  const [isVerifyingSession, setIsVerifyingSession] = useState<boolean>(() => {
    const storedUser = StorageService.getAdminUser();
    const storedToken = StorageService.getAdminToken();
    return Boolean(storedUser && storedUser.role === 'admin' && storedToken);
  });

  // Admin Login form state (unconditional hooks before any early return)
  const [identifier, setIdentifier] = useState('admin@magizh.in');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Listen to admin session changes (login / logout)
  useEffect(() => {
    const unsub = subscribe('adminUserChanged', (u: User | null) => {
      if (u && u.role === 'admin' && StorageService.getAdminToken()) {
        setAdminUser(u);
      } else {
        setAdminUser(null);
        setServerVerified(false);
        setIsVerifyingSession(false);
      }
    });
    return () => unsub();
  }, []);

  // Strict Server-Side Admin Session Verification on mount & refresh (No hardcoded password re-login or local bypass)
  useEffect(() => {
    const token = StorageService.getAdminToken();
    const hasAdminCandidate =
      (adminUser && adminUser.role === 'admin') || (currentUser && currentUser.role === 'admin');

    if (!hasAdminCandidate || !token) {
      if (adminUser && !token) {
        StorageService.adminLogout();
        setAdminUser(null);
      }
      setServerVerified(false);
      setIsVerifyingSession(false);
      return;
    }

    let cancelled = false;
    setIsVerifyingSession(true);

    fetch('/api/auth/verify-admin', {
      method: 'GET',
      headers: StorageService.getAdminAuthHeaders(),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && data?.success) {
          setServerVerified(true);
        } else {
          // Server rejected or expired token: clear client session immediately
          StorageService.adminLogout();
          setAdminUser(null);
          setServerVerified(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setServerVerified(false);
        }
      })
      .finally(() => {
        if (!cancelled) setIsVerifyingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [adminUser?.id, currentUser?.id]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Strictly Server-Side Admin Authentication via Backend API
      const res = await fetch('/api/auth/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: identifier.trim(),
          mobile: identifier.trim(),
          password,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success && data?.token && data?.user?.role === 'admin') {
        StorageService.setAdminToken(data.token);
        StorageService.setAdminUser(data.user);
        setServerVerified(true);
        setIsVerifyingSession(false);
        setAdminUser(data.user);
        setPassword('');
        onLoginSuccess(data.user);
        setLoading(false);
        return;
      }

      setError(data?.error || 'Invalid administrator credentials. Server verification failed.');
    } catch {
      setError('Unable to reach authentication server. Administrator login requires live server verification.');
    } finally {
      setLoading(false);
    }
  };

  // Show lightweight loading state while verifying restored server session on page refresh
  if (isVerifyingSession && adminUser) {
    return (
      <div className="max-w-lg mx-auto my-12 px-4 text-center">
        <div className="bg-white rounded-3xl border border-cream-300 shadow-lg p-8 space-y-3">
          <Shield className="w-10 h-10 text-red-800 mx-auto animate-pulse" />
          <p className="text-sm font-black text-darkbrown-900">Verifying Administrator Session...</p>
          <p className="text-xs text-gray-500">Confirming server-side clearance token</p>
        </div>
      </div>
    );
  }

  // Strict server-verified role check: Only authenticated admin can view Admin Panel
  if (serverVerified && adminUser && adminUser.role === 'admin' && StorageService.getAdminToken()) {
    return <>{children}</>;
  }

  return (
    <div className="max-w-lg mx-auto my-8 sm:my-14 px-4">
      <div className="bg-white rounded-3xl border border-cream-300 shadow-2xl overflow-hidden">
        {/* Portal Header */}
        <div className="bg-gradient-to-r from-red-950 via-red-900 to-darkbrown-900 text-white p-6 sm:p-8 text-center relative">
          <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 text-white flex items-center justify-center mx-auto mb-3 shadow-inner">
            <Shield className="w-8 h-8 text-red-300" />
          </div>
          <span className="inline-block bg-red-700/80 text-red-100 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider mb-2">
            Strict Role-Based Access Control
          </span>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">Magizh Administration Console</h1>
          <p className="text-xs text-red-200 mt-1 max-w-sm mx-auto">
            Restricted area for catalog curation, financial ledger audits, partner approvals, and coin rule management.
          </p>
        </div>

        {/* Unauthorized Current User Banner */}
        <div className="mx-6 mt-6 p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 text-xs text-red-900">
          <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              Current Session: {currentUser.name} ({currentUser.role.toUpperCase()})
            </p>
            <p className="text-[11px] text-red-800 mt-1 leading-relaxed">
              {currentUser.role === 'partner'
                ? 'Partners are restricted from accessing system administration. Please sign in with administrator credentials.'
                : 'Customer accounts do not possess administrative clearance. Please authenticate below.'}
            </p>
          </div>
        </div>

        {/* Login Form */}
        <form onSubmit={handleLogin} className="p-6 sm:p-8 space-y-4">
          {error && (
            <div className="p-3 bg-red-100 border border-red-300 text-red-900 rounded-xl text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-darkbrown-900 mb-1">
              Admin Email or Mobile
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3 top-3 text-gray-400" />
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin@magizh.in or 9999999999"
                className="w-full pl-9 pr-3 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-red-700 text-darkbrown-900"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-darkbrown-900 mb-1">
              Admin Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3 top-3 text-gray-400" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter administrator password"
                className="w-full pl-9 pr-3 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-red-700 text-darkbrown-900"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-red-900 hover:bg-red-950 text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? 'Verifying Admin Clearance...' : 'Authenticate & Open Admin Console'}
            <ArrowRight className="w-4 h-4" />
          </button>

          {/* Return to storefront */}
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={onNavigateStorefront}
              className="text-xs font-bold text-magizh-800 hover:text-magizh-900 hover:underline"
            >
              &larr; Return to Customer Shopping (Storefront)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
