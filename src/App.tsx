import React, { useState, useEffect } from 'react';
import { CustomerHeader } from './components/common/CustomerHeader';
import { PartnerHeader } from './components/common/PartnerHeader';
import { AdminHeader } from './components/common/AdminHeader';
import { CustomerFooter } from './components/common/CustomerFooter';
import { BottomNav } from './components/common/BottomNav';
import { AuthModal } from './components/common/AuthModal';
import { HomePage } from './components/customer/HomePage';
import { ProductDetailModal } from './components/customer/ProductDetailModal';
import { CartPage } from './components/customer/CartPage';
import { CheckoutFlow } from './components/customer/CheckoutFlow';
import { OrderHistoryAndTracking } from './components/customer/OrderHistoryAndTracking';
import { MgCoinWalletPage } from './components/customer/MgCoinWalletPage';
import { ShoppingCashWalletPage } from './components/customer/ShoppingCashWalletPage';
import { CustomerAccount } from './components/customer/CustomerAccount';
import { PartnerDashboard } from './components/partner/PartnerDashboard';
import { AdminPanel } from './components/admin/AdminPanel';
import { PartnerShopsDirectory } from './components/customer/PartnerShopsDirectory';
import { MgMembershipPortal } from './components/mg/MgMembershipPortal';
import { MgIncentiveDedicatedPage } from './components/mg/MgIncentiveDedicatedPage';
import { PartnerAuthGuard } from './components/common/PartnerAuthGuard';
import { AdminAuthGuard } from './components/common/AdminAuthGuard';
import { CompanyPortal } from './components/company/CompanyPortal';
import { RoyalCelebrationModal, CelebrationData } from './components/common/RoyalCelebrationModal';
import { IntroVideoModal } from './components/common/IntroVideoModal';
import { LiveCreditCelebration } from './components/common/LiveCreditCelebration';
import { MotionProvider, PageTransition } from './components/ui/MotionPrimitives';
import { StorageService, subscribe } from './services/storage';
import { Product, WeightVariant, Coupon, Order, User } from './types';
import { Store, Shield, TrendingUp, Sparkles, Heart, ExternalLink } from 'lucide-react';

// Path-to-Route Mapper
export const getRouteFromPath = (pathname: string): string => {
  const p = (pathname || '/').toLowerCase().trim();
  if (p === '/register' || p.startsWith('/register/')) return 'home';
  if (p === '/membership' || p.startsWith('/membership/') || p === '/user' || p.startsWith('/user/')) return 'membership';
  if (p === '/join' || p.startsWith('/join/')) return 'home';
  if (p === '/admin' || p.startsWith('/admin/')) return 'admin';
  if (p === '/company' || p.startsWith('/company/')) return 'company';
  if (p === '/partner' || p.startsWith('/partner/')) return 'partner';
  if (p === '/referral' || p.startsWith('/referral/') || p === '/sales' || p.startsWith('/sales/')) return 'membership';
  if (p === '/cart' || p.startsWith('/cart/')) return 'cart';
  if (p === '/checkout' || p.startsWith('/checkout/')) return 'checkout';
  if (p === '/orders' || p.startsWith('/orders/')) return 'orders';
  if (p === '/shopping-cash' || p.startsWith('/shopping-cash/')) return 'shopping-cash';
  if (p === '/mg-coins' || p.startsWith('/mg-coins/')) return 'mg-coins';
  if (p === '/incentive' || p.startsWith('/incentive/')) return 'incentive';
  if (p === '/wallet' || p.startsWith('/wallet/')) return 'wallet';
  if (p === '/account' || p.startsWith('/account/')) return 'account';
  if (p === '/partner-shops' || p.startsWith('/partner-shops/')) return 'partner-shops';
  if (p === '/categories' || p.startsWith('/categories/')) return 'categories';
  return 'home';
};

// Route-to-Path Mapper
export const getPathFromRoute = (route: string): string => {
  switch (route) {
    case 'admin':
    case 'admin-orders':
    case 'test-suite':
      return '/admin';
    case 'company':
      return '/company';
    case 'membership':
    case 'user':
    case 'referral':
    case 'sales':
      return '/membership';
    case 'partner':
    case 'partner-orders':
    case 'partner-inventory':
      return '/partner';
    case 'cart':
      return '/cart';
    case 'checkout':
      return '/checkout';
    case 'orders':
      return '/orders';
    case 'shopping-cash':
      return '/shopping-cash';
    case 'mg-coins':
      return '/mg-coins';
    case 'incentive':
      return '/incentive';
    case 'wallet':
      return '/wallet';
    case 'account':
      return '/account';
    case 'partner-shops':
      return '/partner-shops';
    case 'categories':
      return '/categories';
    case 'home':
    default:
      return '/';
  }
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<User>(() => StorageService.getCustomerUser());
  
  // Initialize route directly from browser URL so refreshing opens the exact route
  const [currentTab, setCurrentTab] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return getRouteFromPath(window.location.pathname);
    }
    return 'home';
  });

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [checkoutCoupon, setCheckoutCoupon] = useState<Coupon | undefined>(undefined);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const p = (window.location.pathname || '').toLowerCase();
      const refParam = new URLSearchParams(window.location.search).get('ref');
      const joinMatch = window.location.pathname.match(/^\/join\/([A-Za-z0-9_-]+)/i);
      if (p === '/register' || p.startsWith('/register/') || Boolean(refParam) || Boolean(joinMatch)) {
        return true;
      }
    }
    return false;
  });
  const [returnToCheckoutAfterLogin, setReturnToCheckoutAfterLogin] = useState(false);
  const [pendingSponsorCode, setPendingSponsorCode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const urlRef = new URLSearchParams(window.location.search).get('ref');
      const m = window.location.pathname.match(/^\/join\/([A-Za-z0-9_-]+)/i);
      const rawCode = (urlRef || (m && m[1]) || '').trim().toUpperCase();
      if (rawCode) {
        try {
          sessionStorage.setItem('magizh_pending_sponsor', rawCode);
          sessionStorage.setItem('pending_sponsor_code', rawCode);
          localStorage.setItem('magizh_locked_sponsor', rawCode);
          sessionStorage.setItem('magizh_intro_shown', 'true');
        } catch (_) {}
        return rawCode;
      }
      try {
        return (
          sessionStorage.getItem('magizh_pending_sponsor') ||
          sessionStorage.getItem('pending_sponsor_code') ||
          localStorage.getItem('magizh_locked_sponsor') ||
          ''
        );
      } catch (_) {}
    }
    return '';
  });
  const [pendingWalletFocus, setPendingWalletFocus] = useState<'ALL' | 'SHOPPING_CASH' | 'MG_COIN' | 'WITHDRAWAL_CASH' | null>(null);
  const [cartCount, setCartCount] = useState(
    StorageService.getCart().reduce((acc, it) => acc + it.quantity, 0)
  );
  const [coinBalance, setCoinBalance] = useState(() => {
    const cachedMg = StorageService.getCachedMgStatus();
    if (cachedMg?.isMgMember && cachedMg?.wallets) {
      return Number(cachedMg.wallets.mgCoinBalance || 0);
    }
    return StorageService.getCoinAccount(currentUser.id).availableBalance;
  });

  // Royal Celebration Modal State
  const [globalCelebration, setGlobalCelebration] = useState<CelebrationData | null>(null);
  const [isCelebrationOpen, setIsCelebrationOpen] = useState(false);

  // Track previous route so Back from dedicated full-page wallet/incentive views returns smoothly
  const [previousTab, setPreviousTab] = useState<string>('home');

  // Intro Brand Video Modal State (V6.5: Plays on EVERY fresh browsing/PWA session when opening Home,
  // even for logged-in users reopening the app; never replays within the same session!)
  const [showIntroVideo, setShowIntroVideo] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        if (sessionStorage.getItem('magizh_intro_shown_v65') === 'true') return false;
        const p = (window.location.pathname || '').toLowerCase();
        const hasRefParam = Boolean(new URLSearchParams(window.location.search).get('ref'));
        if (hasRefParam) return false;
        return p === '/' || p === '' || p === '/home';
      } catch {
        return false;
      }
    }
    return false;
  });

  // Initial live synchronization with authoritative server backend
  useEffect(() => {
    StorageService.syncFromBackend();
  }, []);

  // Poll or check unread coin credit notifications for current customer
  useEffect(() => {
    if (currentUser && currentUser.role === 'customer' && currentUser.mobile) {
      fetch(`/api/customer/unread-notifications?customerId=${encodeURIComponent(currentUser.id)}`)
        .then((r) => r.json())
        .then((data) => {
          if (data.success && Array.isArray(data.notifications) && data.notifications.length > 0) {
            const unread = data.notifications[0];
            setGlobalCelebration({
              type: 'coin_credit',
              title: 'MG Coins Arrived in Your Wallet!',
              message: unread.reason,
              coinsCredited: unread.coins,
              previousBalance: unread.previousBalance,
              newBalance: unread.newBalance,
              notificationId: unread.id,
            });
            setIsCelebrationOpen(true);
          }
        })
        .catch(() => {});
    }
  }, [currentUser.id, currentUser.mobile]);

  const handleCloseCelebration = () => {
    setIsCelebrationOpen(false);
    if (globalCelebration?.notificationId) {
      fetch(`/api/customer/notifications/${globalCelebration.notificationId}/mark-viewed`, {
        method: 'POST',
      }).catch(() => {});
    }
    setGlobalCelebration(null);
  };

  // Sync tab navigation with browser history & route-aware scroll restoration
  const navigateTo = (tab: string) => {
    // Protected tabs that strictly require customer login
    const protectedTabs = ['wallet', 'mg-coins', 'shopping-cash', 'incentive', 'orders', 'partner-shops'];
    if (protectedTabs.includes(tab) && !StorageService.isAuthenticated()) {
      setAuthModalOpen(true);
      return;
    }

    if (tab !== currentTab) {
      setPreviousTab(currentTab);
    }
    setCurrentTab(tab);
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const targetPath = getPathFromRoute(tab);
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({ tab }, '', targetPath);
    }
  };

  const handleBackFromDedicatedPage = () => {
    const fallback = previousTab && !['shopping-cash', 'mg-coins', 'incentive', 'wallet'].includes(previousTab)
      ? previousTab
      : 'home';
    navigateTo(fallback);
  };

  // Browser Back / Forward Button Listener + Unified Navigation Event + Email Verification Link Handler
  const [emailVerifyResult, setEmailVerifyResult] = useState<{ status: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      const route = getRouteFromPath(window.location.pathname);
      setCurrentTab(route);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };

    const handleCustomNavigate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.view) {
        navigateTo(detail.view);
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('magizh:navigate', handleCustomNavigate);

    // Automatically process /verify-email?token=... links
    if (window.location.pathname.toLowerCase().startsWith('/verify-email')) {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token');
      if (token) {
        fetch(`/api/auth/verify-email-link?token=${encodeURIComponent(token)}`)
          .then((r) => r.json())
          .then((d) => {
            if (d.success) {
              setEmailVerifyResult({ status: 'success', message: d.message || 'Email verified successfully!' });
              if (currentUser?.id && !currentUser.isGuest) {
                StorageService.syncUnifiedMemberProfile(currentUser.id);
              }
            } else {
              setEmailVerifyResult({ status: 'error', message: d.error || 'Email verification failed.' });
            }
          })
          .catch(() => {
            setEmailVerifyResult({ status: 'error', message: 'Unable to verify email link right now.' });
          });
      }
    }

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('magizh:navigate', handleCustomNavigate);
    };
  }, []);

  // Guarantee route-aware scroll restoration on every view/tab change
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [currentTab]);

  // Sync storage subscriptions (listen to currentUserChanged, customerUserChanged & authoritative mgUnifiedStatusChanged)
  useEffect(() => {
    if (currentUser?.id && !currentUser.isGuest && currentUser.id !== 'cust-guest') {
      StorageService.syncUnifiedMemberProfile(currentUser.id);
    }
    const handleUserSync = (u: User) => {
      const resolved = (u && u.id && !u.isGuest && u.id !== 'cust-guest') ? u : StorageService.getCurrentUser();
      setCurrentUser(resolved);
      const cachedMg = StorageService.getCachedMgStatus();
      if (cachedMg?.isMgMember && cachedMg?.wallets && cachedMg.shoppingUserId === resolved.id) {
        setCoinBalance(Number(cachedMg.wallets.mgCoinBalance || 0));
      } else {
        setCoinBalance(StorageService.getCoinAccount(resolved.id).availableBalance);
      }
    };
    const unsubUser = subscribe('currentUserChanged', handleUserSync);
    const unsubCust = subscribe('customerUserChanged', handleUserSync);
    const unsubCart = subscribe('cartChanged', (c) => {
      setCartCount(c.reduce((acc: number, it: any) => acc + it.quantity, 0));
    });
    const unsubCoin = subscribe('coinAccountChanged', () => {
      const cachedMg = StorageService.getCachedMgStatus();
      if (cachedMg?.isMgMember && cachedMg?.wallets) {
        setCoinBalance(Number(cachedMg.wallets.mgCoinBalance || 0));
      } else {
        setCoinBalance(StorageService.getCoinAccount(StorageService.getCurrentUser().id).availableBalance);
      }
    });
    const unsubMg = subscribe('mgUnifiedStatusChanged', (st: any) => {
      if (st?.isMgMember && st?.wallets) {
        setCoinBalance(Number(st.wallets.mgCoinBalance || 0));
      }
    });

    return () => {
      unsubUser();
      unsubCust();
      unsubCart();
      unsubCoin();
      unsubMg();
    };
  }, [currentUser.id]);

  const handleAddToCart = (product: Product, variant: WeightVariant, quantity: number) => {
    StorageService.addToCart({
      productId: product.id,
      variantWeight: variant.weight,
      quantity,
      price: variant.price,
      originalPrice: variant.originalPrice,
      name: product.name,
      image: product.images[0],
      category: product.category,
    });
  };

  const handleBuyNow = (product: Product, variant: WeightVariant, quantity: number) => {
    handleAddToCart(product, variant, quantity);
    setSelectedProduct(null);
    // Buy Now strictly navigates to Cart / Order Review & Coupon stage
    navigateTo('cart');
  };

  const handleProceedToCheckout = (coupon?: Coupon) => {
    setCheckoutCoupon(coupon);
    if (!StorageService.isAuthenticated()) {
      setReturnToCheckoutAfterLogin(true);
      setAuthModalOpen(true);
      return;
    }
    navigateTo('checkout');
  };

  const handleOrderSuccess = (order: Order) => {
    if (currentUser?.id && !currentUser.isGuest) {
      StorageService.syncUnifiedMemberProfile(currentUser.id);
    }
    navigateTo('orders');
  };

  // Render Page Content based on Route & Role Guard
  const renderContent = () => {
    // 4. /admin — Admin Login and Administration Dashboard
    if (currentTab === 'admin' || currentTab === 'admin-orders' || currentTab === 'test-suite') {
      return (
        <AdminAuthGuard
          currentUser={currentUser}
          onLoginSuccess={(_adminUser) => {
            // Admin portal session is isolated in StorageService.setAdminUser
          }}
          onNavigateStorefront={() => navigateTo('home')}
        >
          <AdminPanel />
        </AdminAuthGuard>
      );
    }

    // 2. /partner — Partner Login and Partner Dashboard
    if (currentTab === 'partner' || currentTab === 'partner-orders' || currentTab === 'partner-inventory') {
      return (
        <PartnerAuthGuard
          currentUser={currentUser}
          onLoginSuccess={(_partnerUser) => {
            // Partner portal session is isolated in StorageService.setPartnerUser
          }}
          onNavigateStorefront={() => navigateTo('home')}
        >
          <PartnerDashboard />
        </PartnerAuthGuard>
      );
    }

    // 1. / — Customer Shopping Website and Sub-Views
    switch (currentTab) {
      case 'cart':
        return (
          <CartPage
            onProceedToCheckout={handleProceedToCheckout}
            onContinueShopping={() => navigateTo('home')}
          />
        );
      case 'checkout':
        return (
          <CheckoutFlow
            coupon={checkoutCoupon}
            onOrderSuccess={handleOrderSuccess}
            onCancel={() => navigateTo('cart')}
            onOpenAuth={() => {
              setReturnToCheckoutAfterLogin(true);
              setAuthModalOpen(true);
            }}
          />
        );
      case 'orders':
        if (!StorageService.isAuthenticated()) {
          return (
            <div className="max-w-md mx-auto my-12 p-6 sm:p-8 bg-white rounded-3xl border border-cream-300 text-center space-y-4 shadow-xl">
              <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto shadow-inner">
                <Store className="w-8 h-8 text-amber-700" />
              </div>
              <h2 className="text-lg font-black text-darkbrown-900">Sign In to View Your Orders</h2>
              <p className="text-xs text-gray-600">Track shipments, live delivery timelines, and view tax invoices by signing in.</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="w-full py-3 bg-magizh-800 hover:bg-magizh-900 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all"
              >
                Sign In to Your Account
              </button>
            </div>
          );
        }
        return <OrderHistoryAndTracking onContinueShopping={() => navigateTo('home')} />;
      case 'shopping-cash':
        if (!StorageService.isAuthenticated()) {
          return (
            <div className="max-w-md mx-auto my-12 p-6 sm:p-8 bg-white rounded-3xl border border-cream-300 text-center space-y-4 shadow-xl">
              <h2 className="text-lg font-black text-darkbrown-900">Sign In to View Shopping Cash</h2>
              <p className="text-xs text-gray-600">Sign in to inspect your Shopping Cash balance and Credit/Debit ledger.</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="w-full py-3 bg-magizh-800 hover:bg-magizh-900 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md"
              >
                Sign In
              </button>
            </div>
          );
        }
        return (
          <ShoppingCashWalletPage
            onBack={handleBackFromDedicatedPage}
            onStartShopping={() => navigateTo('home')}
          />
        );
      case 'incentive': {
        const activeUserForIncentive =
          currentUser && currentUser.id && !currentUser.isGuest && currentUser.id !== 'cust-guest'
            ? currentUser
            : StorageService.getCurrentUser();
        if (!StorageService.isAuthenticated()) {
          return (
            <div className="max-w-md mx-auto my-12 p-6 sm:p-8 bg-white rounded-3xl border border-cream-300 text-center space-y-4 shadow-xl">
              <h2 className="text-lg font-black text-darkbrown-900">Sign In to View Incentive Dashboard</h2>
              <p className="text-xs text-gray-600">Sign in to view your Total Earnings, Claims, and Central Withdrawal options.</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md"
              >
                Sign In
              </button>
            </div>
          );
        }
        return (
          <MgIncentiveDedicatedPage
            shoppingUser={activeUserForIncentive}
            onBack={handleBackFromDedicatedPage}
            onNavigateMembershipPlans={() => navigateTo('membership')}
          />
        );
      }
      case 'mg-coins':
      case 'wallet':
        if (!StorageService.isAuthenticated()) {
          return (
            <div className="max-w-md mx-auto my-12 p-6 sm:p-8 bg-white rounded-3xl border border-cream-300 text-center space-y-4 shadow-xl">
              <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto shadow-inner">
                <TrendingUp className="w-8 h-8 text-amber-700" />
              </div>
              <h2 className="text-lg font-black text-darkbrown-900">Sign In to Access Your MG Wallet</h2>
              <p className="text-xs text-gray-600">View available coin balance, transaction ledger, and special loyalty rewards.</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="w-full py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all"
              >
                Sign In to View Wallet
              </button>
            </div>
          );
        }
        return (
          <MgCoinWalletPage
            onBack={handleBackFromDedicatedPage}
            onStartShopping={() => navigateTo('home')}
            onNavigateReferral={() => navigateTo('membership')}
          />
        );
      case 'membership':
      case 'user': {
        // Use existing authenticated MAGIZH SHOPPING session directly — NEVER ask for a second password!
        const activeShoppingUser =
          currentUser && currentUser.id && !currentUser.isGuest && currentUser.id !== 'cust-guest'
            ? currentUser
            : StorageService.getCurrentUser();
        const isLoggedIn = Boolean(
          activeShoppingUser && activeShoppingUser.id && !activeShoppingUser.isGuest && activeShoppingUser.id !== 'cust-guest'
        );
        if (!isLoggedIn) {
          return (
            <div className="max-w-md mx-auto my-12 p-6 sm:p-8 bg-white rounded-3xl border border-cream-300 text-center space-y-4 shadow-xl">
              <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto shadow-inner">
                <Shield className="w-8 h-8 text-amber-800" />
              </div>
              <h2 className="text-lg font-black text-darkbrown-900">Sign In to Access MG Membership</h2>
              {pendingSponsorCode && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
                  Referral Invite Active: Sponsor <span className="font-mono font-black">{pendingSponsorCode}</span>
                </div>
              )}
              <p className="text-xs text-gray-600">
                Sign in once with your Magizh Shopping account to directly access MG Membership, Referrals, Wallets, Withdrawals &amp; Level Tracking.
              </p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="w-full py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer"
              >
                Sign In / Register with Magizh Shopping
              </button>
            </div>
          );
        }
        return (
          <MgMembershipPortal
            shoppingUser={activeShoppingUser}
            initialSponsorCode={pendingSponsorCode}
            initialSubTab={pendingWalletFocus ? 'wallets' : 'membership'}
            initialWalletFilter={pendingWalletFocus || 'ALL'}
            onNavigateShopping={() => {
              setPendingWalletFocus(null);
              navigateTo('home');
            }}
          />
        );
      }
      case 'account':
        return (
          <CustomerAccount
            onNavigateOrders={() => navigateTo('orders')}
            onNavigateWallet={() => navigateTo('wallet')}
            onNavigateReferral={() => navigateTo('referral')}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        );
      case 'partner-shops':
        if (!StorageService.isAuthenticated()) {
          return (
            <div className="max-w-md mx-auto my-12 p-6 sm:p-8 bg-white rounded-3xl border border-cream-300 text-center space-y-4 shadow-xl">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto shadow-inner">
                <Store className="w-8 h-8 text-emerald-800" />
              </div>
              <h2 className="text-lg font-black text-darkbrown-900">Sign In for Partner Shopping</h2>
              <p className="text-xs text-gray-600">Please sign in to locate authorized franchise shops and redeem your MG Coins in-store.</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="w-full py-3 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all"
              >
                Sign In to Continue
              </button>
            </div>
          );
        }
        return <PartnerShopsDirectory key={currentUser.id} onBackToShopping={() => navigateTo('home')} />;
      case 'company':
        return <CompanyPortal onBackToStorefront={() => navigateTo('home')} />;
      case 'categories':
      case 'home':
      default:
        return (
          <HomePage
            onSelectProduct={(p) => setSelectedProduct(p)}
            onAddToCart={handleAddToCart}
            onBuyNow={handleBuyNow}
            onNavigateCategory={() => navigateTo('home')}
            onNavigateTab={(tab) => {
              setPendingWalletFocus(null);
              navigateTo(tab);
            }}
            onOpenWalletCard={(walletType) => {
              if (!StorageService.isAuthenticated()) {
                setAuthModalOpen(true);
              } else if (walletType === 'SHOPPING_CASH') {
                navigateTo('shopping-cash');
              } else if (walletType === 'MG_COIN') {
                navigateTo('mg-coins');
              } else {
                navigateTo('incentive');
              }
            }}
            onOpenAuth={() => setAuthModalOpen(true)}
            onNavigatePartnerShops={() => {
              if (!StorageService.isAuthenticated()) {
                setAuthModalOpen(true);
              } else {
                navigateTo('partner-shops');
              }
            }}
          />
        );
    }
  };

  const relatedProducts = selectedProduct
    ? StorageService.getProducts().filter((p) => p.id !== selectedProduct.id && p.category === selectedProduct.category)
    : [];

  const isAdminRoute =
    currentTab === 'admin' || currentTab === 'admin-orders' || currentTab === 'test-suite';
  const isCompanyRoute = currentTab === 'company';
  const isPartnerRoute =
    currentTab === 'partner' ||
    currentTab === 'partner-orders' ||
    currentTab === 'partner-inventory';
  const isCustomerRoute = !isAdminRoute && !isPartnerRoute && !isCompanyRoute;

  return (
    <MotionProvider>
    <div className="min-h-screen flex flex-col bg-cream-100 text-darkbrown-900 selection:bg-magizh-100 selection:text-magizh-900">
      {/* Route-Specific Authenticated Layout Headers */}
      {isAdminRoute && (
        <AdminHeader
          onNavigateStorefront={() => navigateTo('home')}
          onLogout={() => {
            StorageService.adminLogout();
            navigateTo('admin');
          }}
        />
      )}

      {isPartnerRoute && (
        <PartnerHeader
          onNavigateStorefront={() => navigateTo('home')}
          onLogout={() => {
            StorageService.partnerLogout();
            navigateTo('partner');
          }}
        />
      )}

      {isCustomerRoute && (
        <CustomerHeader
          currentTab={currentTab}
          onNavigate={(tab) => navigateTo(tab)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLogout={() => {
            StorageService.customerLogout();
            setCurrentUser(StorageService.getCurrentUser());
          }}
        />
      )}

      {/* Email Verification Result Banner (when arriving via /verify-email?token=...) */}
      {emailVerifyResult && (
        <div
          data-testid="email-verify-banner"
          className={`max-w-4xl mx-auto mt-3 px-4 py-3 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
            emailVerifyResult.status === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          <span>{emailVerifyResult.message}</span>
          <button
            type="button"
            onClick={() => setEmailVerifyResult(null)}
            className="px-2.5 py-1 rounded-lg bg-white/80 hover:bg-white text-[11px] font-black"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Dynamic View with Smooth GPU-Only Page Transition */}
      <main className="flex-1 w-full">
        <PageTransition routeKey={currentTab} className="w-full">
          {renderContent()}
        </PageTransition>
      </main>

      {/* Customer Footer (Strictly isolated to Customer view, never on Partner or Admin) */}
      {isCustomerRoute && <CustomerFooter onNavigate={navigateTo} />}

      {/* Product Detail Modal */}
      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
        relatedProducts={relatedProducts}
        onSelectProduct={(p) => setSelectedProduct(p)}
      />

      {/* Customer Registration & Login Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setReturnToCheckoutAfterLogin(false);
        }}
        onSuccess={(u) => {
          setCurrentUser(u);
          StorageService.syncUnifiedMemberProfile(u.id).then((st) => {
            if (st?.isMgMember && st?.wallets) {
              setCoinBalance(Number(st.wallets.mgCoinBalance || 0));
            } else {
              setCoinBalance(StorageService.getCoinAccount(u.id).availableBalance);
            }
          });
          if (returnToCheckoutAfterLogin) {
            setReturnToCheckoutAfterLogin(false);
            navigateTo('checkout');
          }
        }}
        onRegistrationSuccess={(registeredUser) => {
          setCurrentUser(registeredUser);
          StorageService.syncUnifiedMemberProfile(registeredUser.id);
          const currentBal = StorageService.getCoinAccount(registeredUser.id).availableBalance;
          setCoinBalance(currentBal);
          setGlobalCelebration({
            type: 'registration_success',
            customerName: registeredUser.name,
            customerCode: /^MG\d{5}$/i.test((registeredUser as any)?.memberId || '')
              ? (registeredUser as any).memberId
              : undefined,
            coinsCredited: 0,
            newBalance: currentBal,
          });
          setIsCelebrationOpen(true);
          if (returnToCheckoutAfterLogin) {
            setReturnToCheckoutAfterLogin(false);
            navigateTo('checkout');
          }
        }}
      />

      {/* Intro Brand Reveal Video Modal */}
      {showIntroVideo && (
        <IntroVideoModal
          onFinish={() => {
            setShowIntroVideo(false);
            if (currentTab !== 'home') navigateTo('home');
          }}
        />
      )}

      {/* V6.5 Real-Time Member Credit Celebration Popup (Authenticated Member ID only, non-blocking!) */}
      {isCustomerRoute && <LiveCreditCelebration currentUser={currentUser} />}

      {/* Royal Celebration Modal */}
      <RoyalCelebrationModal
        isOpen={isCelebrationOpen}
        data={globalCelebration}
        onClose={handleCloseCelebration}
        onNavigateOrders={() => {
          handleCloseCelebration();
          navigateTo('orders');
        }}
        onNavigateWallet={() => {
          handleCloseCelebration();
          navigateTo('wallet');
        }}
        onContinueShopping={() => {
          handleCloseCelebration();
          navigateTo('home');
        }}
      />

      {/* Mobile Bottom Navigation (Isolated strictly to Customer Shopping view) */}
      {isCustomerRoute && (
        <BottomNav
          currentTab={currentTab}
          onNavigate={(tab) => navigateTo(tab)}
          role={currentUser.role}
          cartCount={cartCount}
          coinBalance={coinBalance}
        />
      )}
    </div>
    </MotionProvider>
  );
}
