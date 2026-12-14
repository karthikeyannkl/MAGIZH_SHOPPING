import React from 'react';
import { Home, Grid, ShoppingBag, Coins, User as UserIcon, Store, BarChart2, Shield, Share2, PackageCheck, Crown } from 'lucide-react';
import { m } from '../ui/MotionPrimitives';
import { UserRole } from '../../types';

interface BottomNavProps {
  currentTab: string;
  onNavigate: (tab: string) => void;
  role: UserRole;
  cartCount: number;
  coinBalance: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentTab,
  onNavigate,
  role,
  cartCount,
  coinBalance,
}) => {
  // Mobile navigation tabs adapted to role (Strict customer isolation on customer views)
  const getTabs = () => {
    const isCustomerView = ['home', 'categories', 'cart', 'checkout', 'orders', 'wallet', 'account', 'partner-shops', 'user', 'membership'].includes(currentTab);
    if (!isCustomerView && role === 'partner') {
      return [
        { id: 'partner', label: 'Store', icon: Store },
        { id: 'partner-orders', label: 'Orders', icon: PackageCheck },
        { id: 'partner-inventory', label: 'Inventory', icon: Grid },
        { id: 'home', label: 'Shop View', icon: Home },
        { id: 'account', label: 'Profile', icon: UserIcon },
      ];
    }

    if (!isCustomerView && role === 'admin') {
      return [
        { id: 'admin', label: 'Dashboard', icon: Shield },
        { id: 'admin-orders', label: 'Orders', icon: PackageCheck },
        { id: 'home', label: 'Storefront', icon: Home },
        { id: 'wallet', label: 'Ledger', icon: Coins },
        { id: 'account', label: 'Admin', icon: UserIcon },
      ];
    }

    // Unified Customer Navigation: Shopping, My Orders, MG Membership, Cart, My Wallet
    return [
      { id: 'home', label: 'Shopping', icon: Home },
      { id: 'orders', label: 'My Orders', icon: PackageCheck },
      { id: 'membership', label: 'MG Member', icon: Crown },
      { id: 'cart', label: 'Cart', icon: ShoppingBag, badge: cartCount },
      { id: 'wallet', label: 'My Wallet', icon: Coins, badge: coinBalance },
    ];
  };

  const tabs = getTabs();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 fintech-glass border-t border-cream-300/90 py-1.5 px-2 md:hidden shadow-[0_-8px_24px_-6px_rgba(56,34,15,0.12)]">
      <div className="flex items-center justify-around max-w-lg mx-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = currentTab === tab.id;

          return (
            <m.button
              key={tab.id}
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => onNavigate(tab.id)}
              className={`relative flex flex-col items-center justify-center py-1 px-2.5 rounded-2xl transition-colors duration-200 ${
                isActive
                  ? 'text-magizh-800 font-bold bg-magizh-50/90'
                  : 'text-darkbrown-700/70 hover:text-darkbrown-900 font-medium'
              }`}
            >
              <div className="relative">
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.4px] text-magizh-800' : 'stroke-[1.8px]'}`} />
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2 bg-gradient-to-r from-mgcoin-500 to-mgcoin-600 text-white text-[9px] font-black tabular-nums px-1.5 py-0.2 rounded-full min-w-4 text-center shadow-sm ring-1 ring-white">
                    {tab.badge > 999 ? '999+' : tab.badge}
                  </span>
                )}
              </div>
              <span className={`text-[10px] mt-0.5 tracking-tight ${isActive ? 'font-extrabold text-magizh-900' : ''}`}>
                {tab.label}
              </span>
              {isActive && (
                <m.span
                  initial={{ scaleX: 0, opacity: 0 }}
                  animate={{ scaleX: 1, opacity: 1 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="w-5 h-0.5 rounded-full bg-magizh-700 mt-0.5 origin-center"
                />
              )}
            </m.button>
          );
        })}
      </div>
    </nav>
  );
};
