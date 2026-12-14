import React, { useState, useEffect } from 'react';
import { ShoppingBag, Coins, User as UserIcon, Store, LogOut, ChevronDown, Sparkles, MapPin, FileText, Crown } from 'lucide-react';
import { StorageService, subscribe } from '../../services/storage';
import { User } from '../../types';

interface CustomerHeaderProps {
  currentTab: string;
  onNavigate: (tab: string) => void;
  onOpenAuth: () => void;
  onLogout?: () => void;
}

export const CustomerHeader: React.FC<CustomerHeaderProps> = ({
  currentTab,
  onNavigate,
  onOpenAuth,
  onLogout,
}) => {
  const [currentUser, setCurrentUser] = useState<User>(StorageService.getCurrentUser());
  const [coinAccount, setCoinAccount] = useState(StorageService.getCoinAccount(currentUser.id));
  const [mgStatus, setMgStatus] = useState<any | null>(StorageService.getCachedMgStatus());
  const [cartCount, setCartCount] = useState(
    StorageService.getCart().reduce((acc, item) => acc + item.quantity, 0)
  );
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const isLoggedIn = Boolean(currentUser && currentUser.id && !currentUser.isGuest && currentUser.id !== 'cust-guest');
  const canonicalMemberId =
    mgStatus?.isMgMember && mgStatus?.memberId
      ? mgStatus.memberId
      : /^MG\d{5}$/i.test((currentUser as any)?.memberId || '')
        ? (currentUser as any).memberId
        : /^MG\d{5}$/i.test(currentUser?.customerCode || '')
          ? currentUser.customerCode
          : null;
  const authoritativeCoinBalance =
    mgStatus?.isMgMember && mgStatus?.wallets
      ? Number(mgStatus.wallets.mgCoinBalance || 0)
      : Number(coinAccount?.availableBalance || 0);

  useEffect(() => {
    if (isLoggedIn) {
      StorageService.syncUnifiedMemberProfile(currentUser.id);
    }
    const handleUserChange = (user: User) => {
      const resolved = user && user.id && !user.isGuest ? user : StorageService.getCurrentUser();
      setCurrentUser(resolved);
      setCoinAccount(StorageService.getCoinAccount(resolved.id));
    };
    const unsubUser = subscribe('currentUserChanged', handleUserChange);
    const unsubCust = subscribe('customerUserChanged', handleUserChange);
    const unsubCoin = subscribe('coinAccountChanged', () => {
      setCoinAccount(StorageService.getCoinAccount(StorageService.getCurrentUser().id));
    });
    const unsubMg = subscribe('mgUnifiedStatusChanged', (st: any) => {
      setMgStatus(st);
    });
    const unsubCart = subscribe('cartChanged', (cart) => {
      setCartCount(cart.reduce((acc: number, item: any) => acc + item.quantity, 0));
    });

    return () => {
      unsubUser();
      unsubCust();
      unsubCoin();
      unsubMg();
      unsubCart();
    };
  }, [currentUser.id]);

  const handleLogout = () => {
    StorageService.customerLogout();
    setShowProfileMenu(false);
    if (onLogout) onLogout();
    onNavigate('home');
  };

  return (
    <header className="sticky top-0 z-40 fintech-glass border-b border-cream-300/90 shadow-nav-glass w-full max-w-full">
      {/* Top Brand Announcement Bar */}
      <div className="bg-gradient-to-r from-magizh-950 via-magizh-900 to-darkbrown-950 text-white text-xs px-2.5 sm:px-4 py-1 sm:py-1.5 flex items-center justify-between overflow-hidden">
        <div className="flex items-center space-x-1.5 sm:space-x-2 min-w-0 flex-1 mr-2">
          <span className="bg-mgcoin-600 px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-bold uppercase tracking-wider shrink-0">
            MG Rewards
          </span>
          <span className="truncate text-[10px] sm:text-xs text-cream-100">
            Earn MG Coins on all Traditional Millets, Cold-Pressed Oils &amp; MG Membership!
          </span>
        </div>
        <div className="flex items-center space-x-2 text-[10px] sm:text-[11px] shrink-0 font-medium">
          <span className="text-cream-200">1 MG Coin = ₹1</span>
        </div>
      </div>

      {/* Main App Bar */}
      <div className="max-w-7xl mx-auto px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-1.5 sm:gap-3">
        {/* Brand Logo & Name */}
        <div
          onClick={() => onNavigate('home')}
          className="flex items-center gap-1.5 sm:gap-2 cursor-pointer select-none group min-w-0 shrink"
        >
          <img
            src="/magizh_logo.png"
            alt="Magizh Logo"
            className="h-9 sm:h-10 w-auto object-contain shrink-0 group-hover:scale-105 transition-transform"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1 sm:gap-1.5">
              <span className="font-extrabold text-base sm:text-lg tracking-tight text-magizh-900">
                MAGIZH
              </span>
              <span className="text-[9px] sm:text-xs uppercase font-bold tracking-widest text-mgcoin-700 bg-mgcoin-100 px-1 sm:px-1.5 py-0.5 rounded shrink-0">
                SHOPPING
              </span>
            </div>
            <p className="hidden sm:block text-[10px] text-darkbrown-700 font-medium -mt-1 tracking-tight truncate">
              Pure Natural Living &bull; MG Membership &amp; Rewards
            </p>
          </div>
        </div>

        {/* Right Navigation & Badges */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Shopping Home Link (Desktop) */}
          <button
            onClick={() => onNavigate('home')}
            className={`hidden md:inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition-all duration-200 active:scale-95 border ${
              currentTab === 'home'
                ? 'bg-magizh-800 border-magizh-900 text-white shadow-sm'
                : 'bg-cream-100 hover:bg-cream-200 border-cream-300 text-darkbrown-800'
            }`}
          >
            <span>Shopping</span>
          </button>

          {/* My Orders Link (Desktop) */}
          {isLoggedIn && (
            <button
              onClick={() => onNavigate('orders')}
              className={`hidden lg:inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition-all duration-200 active:scale-95 border ${
                currentTab === 'orders'
                  ? 'bg-magizh-800 border-magizh-900 text-white shadow-sm'
                  : 'bg-cream-100 hover:bg-cream-200 border-cream-300 text-darkbrown-800'
              }`}
            >
              <span>My Orders</span>
            </button>
          )}

          {/* Native MG Membership Link (Desktop only — mobile uses BottomNav & Profile Dropdown to prevent logo obstruction) */}
          <button
            onClick={() => {
              if (!isLoggedIn) onOpenAuth();
              else onNavigate('membership');
            }}
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full text-xs font-bold transition-all duration-200 active:scale-95 border cursor-pointer ${
              currentTab === 'membership' || currentTab === 'user'
                ? 'bg-amber-600 border-amber-700 text-white shadow-sm'
                : 'bg-gradient-to-r from-amber-50 to-amber-100 hover:from-amber-100 hover:to-amber-200 border-amber-300 text-amber-900 shadow-2xs'
            }`}
            title="MG Membership, Referrals, Wallets & Level Tracking"
          >
            <Crown className={`w-3.5 h-3.5 ${currentTab === 'membership' || currentTab === 'user' ? 'text-white' : 'text-amber-600'}`} />
            <span className="font-extrabold tracking-tight">MG Membership</span>
          </button>

          {/* Partner Shops Directory (Customer Facing) */}
          <button
            onClick={() => {
              if (!isLoggedIn) onOpenAuth();
              else onNavigate('partner-shops');
            }}
            className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all duration-200 active:scale-95 border ${
              currentTab === 'partner-shops'
                ? 'bg-magizh-50 border-magizh-400 text-magizh-900 shadow-2xs'
                : 'bg-cream-100 hover:bg-cream-200 border-cream-300 text-darkbrown-800'
            }`}
            title="Explore Local Partner Shops"
          >
            <Store className="w-3.5 h-3.5 text-magizh-700" />
            <span>Partner Shops</span>
          </button>

          {/* My Wallet (MG Coin Wallet Badge — Live Authoritative Balance) */}
          {isLoggedIn && (
            <button
              onClick={() => onNavigate('wallet')}
              className="flex items-center gap-1 sm:gap-1.5 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 hover:border-amber-500 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-full shadow-2xs hover:shadow transition-all group shrink-0"
              title="Click to view your MG Coin Wallet"
            >
              <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-inner group-hover:rotate-12 transition-transform shrink-0">
                <Coins className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              </div>
              <div className="text-left pr-0.5 sm:pr-1">
                <span className="hidden sm:block text-[10px] font-semibold text-amber-900 leading-none">MG Coins</span>
                <span className="text-xs font-black text-amber-800 leading-tight font-mono">
                  {authoritativeCoinBalance.toLocaleString()}
                </span>
              </div>
            </button>
          )}

          {/* Cart Icon (Desktop/Tablet header — mobile uses BottomNav Cart tab to prevent logo obstruction) */}
          <button
            onClick={() => onNavigate('cart')}
            className="hidden sm:inline-flex relative p-1.5 sm:p-2 text-darkbrown-800 hover:text-magizh-800 hover:bg-cream-200 rounded-full transition-colors shrink-0"
            title="Shopping Cart"
          >
            <ShoppingBag className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-amber-600 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center animate-pulse">
                {cartCount}
              </span>
            )}
          </button>

          {/* Customer Profile / Account Button (Compact avatar on mobile so logo is 100% unobstructed) */}
          {isLoggedIn ? (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowProfileMenu((prev) => !prev)}
                className={`flex items-center gap-1 sm:gap-1.5 p-1 sm:px-3 sm:py-1.5 rounded-full text-xs font-bold transition-all border cursor-pointer ${
                  currentTab === 'account'
                    ? 'bg-magizh-800 text-white border-magizh-900 shadow-sm'
                    : 'bg-white hover:bg-cream-100 text-darkbrown-900 border-cream-300'
                }`}
                title={`Logged in as ${currentUser.name} - Click for Account Menu`}
              >
                <div className="w-6 h-6 sm:w-5 sm:h-5 rounded-full bg-magizh-100 text-magizh-800 flex items-center justify-center text-[11px] sm:text-[10px] font-extrabold shrink-0 border border-magizh-200">
                  {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'C'}
                </div>
                <span className="hidden sm:inline-block max-w-[120px] truncate text-left text-xs font-bold">
                  {currentUser.name || 'Account'}
                </span>
                <ChevronDown className={`w-3 h-3 opacity-60 transition-transform ${showProfileMenu ? 'rotate-180' : ''}`} />
              </button>

              {/* Backdrop Overlay for outside click closing */}
              {showProfileMenu && (
                <div
                  className="fixed inset-0 z-40 bg-black/5"
                  onClick={() => setShowProfileMenu(false)}
                />
              )}

              {/* Customer Account Dropdown Menu */}
              {showProfileMenu && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-cream-300 py-2 z-50 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-4 py-2.5 border-b border-cream-200 bg-cream-50/70 rounded-t-2xl">
                    <p className="text-xs font-black text-darkbrown-900 truncate">{currentUser.name}</p>
                    <p className="text-[11px] text-gray-600 font-mono mt-0.5">{currentUser.mobile}</p>
                    {canonicalMemberId ? (
                      <span className="inline-block mt-1 text-[10px] font-mono font-black bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
                        Member ID: {canonicalMemberId}
                      </span>
                    ) : (
                      <span className="inline-block mt-1 text-[9px] font-bold bg-cream-200 text-darkbrown-700 px-1.5 py-0.5 rounded">
                        Shopping Account
                      </span>
                    )}
                  </div>

                  <div className="py-1">
                    {/* 0. Native MG Membership */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onNavigate('membership');
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs flex items-center gap-2.5 bg-amber-50/80 hover:bg-amber-100/80 text-amber-950 font-bold transition-colors border-b border-cream-200"
                    >
                      <Crown className="w-4 h-4 text-amber-600 shrink-0" />
                      <div className="flex items-center justify-between flex-1">
                        <span>MG Membership</span>
                        <span className="text-[9px] font-black uppercase bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded">
                          L1–L7
                        </span>
                      </div>
                    </button>

                    {/* 1. My Profile */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onNavigate('account');
                      }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-cream-100 text-darkbrown-900 font-semibold transition-colors"
                    >
                      <UserIcon className="w-4 h-4 text-magizh-700 shrink-0" />
                      <span>My Profile</span>
                    </button>

                    {/* 2. My Orders */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onNavigate('orders');
                      }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-cream-100 text-darkbrown-900 font-semibold transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4 text-magizh-700 shrink-0" />
                      <span>My Orders</span>
                    </button>

                    {/* 3. My Address */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onNavigate('account');
                      }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-cream-100 text-darkbrown-900 font-semibold transition-colors"
                    >
                      <MapPin className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>My Address</span>
                    </button>

                    {/* 4. MG Coin Wallet */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onNavigate('wallet');
                      }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-cream-100 text-darkbrown-900 font-semibold transition-colors"
                    >
                      <Coins className="w-4 h-4 text-mgcoin-600 shrink-0" />
                      <div className="flex items-center justify-between flex-1">
                        <span>MG Coin Wallet</span>
                        <span className="text-[10px] font-black text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-mono">
                          {authoritativeCoinBalance.toLocaleString()}
                        </span>
                      </div>
                    </button>

                    {/* 5. Account Details */}
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onNavigate('account');
                      }}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-cream-100 text-darkbrown-900 font-semibold transition-colors"
                    >
                      <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>Account Details</span>
                    </button>
                  </div>

                  <div className="border-t border-cream-200 pt-1 mt-1">
                    {/* 6. Logout */}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full text-left px-4 py-2 text-xs flex items-center gap-2.5 hover:bg-red-50 text-red-700 font-bold transition-colors"
                    >
                      <LogOut className="w-4 h-4 text-red-600 shrink-0" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-magizh-800 hover:bg-magizh-900 text-white shadow-xs transition-colors"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
