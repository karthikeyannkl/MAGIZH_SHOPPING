import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Layers,
  Image,
  Users,
  Coins,
  CreditCard,
  Building2,
  Receipt,
  Boxes,
  BarChart3,
  Settings,
  Database,
  X,
  ChevronRight,
  ChevronDown,
  ShieldAlert,
  Tag,
  Crown,
  TrendingUp,
  CheckCircle2,
  Share2,
  Percent,
  Wallet,
  Banknote,
  Landmark,
  FileBarChart2,
  Mail,
} from 'lucide-react';

export type AdminTab =
  | 'dashboard'
  | 'orders'
  | 'membership'
  | 'leveltracking'
  | 'mg_dashboard'
  | 'mg_plans'
  | 'mg_approvals'
  | 'mg_members'
  | 'mg_referrals'
  | 'mg_levels'
  | 'mg_seniority'
  | 'mg_incentives'
  | 'mg_wallets'
  | 'mg_withdrawals'
  | 'mg_bank_details'
  | 'mg_email_settings'
  | 'mg_reports_settings'
  | 'mg_company_account'
  | 'products'
  | 'categories'
  | 'gallery'
  | 'banners'
  | 'customers'
  | 'coins'
  | 'payments'
  | 'partners'
  | 'inventory'
  | 'reports'
  | 'settings'
  | 'database';

interface AdminSidebarProps {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  badges?: {
    newOrders?: number;
    pendingMemberships?: number;
    pendingCoins?: number;
    pendingPartners?: number;
    pendingBills?: number;
    lowStock?: number;
    totalProducts?: number;
    totalImages?: number;
  };
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  activeTab,
  onSelectTab,
  isOpenMobile,
  onCloseMobile,
  badges = {},
}) => {
  const isMgTabActive = activeTab.startsWith('mg_') || activeTab === 'membership' || activeTab === 'leveltracking';
  const [isMgExpanded, setIsMgExpanded] = useState<boolean>(isMgTabActive);

  useEffect(() => {
    if (isMgTabActive) {
      setIsMgExpanded(true);
    }
  }, [isMgTabActive]);

  const mgSubmenuItems: Array<{ id: AdminTab; label: string; icon: any; badge?: number | string; badgeColor?: string }> = [
    { id: 'mg_dashboard', label: 'MG Dashboard', icon: LayoutDashboard },
    { id: 'mg_plans', label: 'Plan Management', icon: Crown },
    {
      id: 'mg_approvals',
      label: 'Membership Approvals',
      icon: CheckCircle2,
      badge: badges.pendingMemberships && badges.pendingMemberships > 0 ? badges.pendingMemberships : undefined,
      badgeColor: 'bg-red-500 text-white',
    },
    { id: 'mg_members', label: 'Member Management', icon: Users },
    { id: 'mg_referrals', label: 'Referral Management', icon: Share2 },
    { id: 'mg_levels', label: 'Level Management', icon: Layers },
    { id: 'mg_seniority', label: 'Seniority & Slot Tracking', icon: TrendingUp },
    { id: 'mg_incentives', label: 'Incentive Management', icon: Percent },
    { id: 'mg_wallets', label: 'Wallet Management', icon: Wallet },
    { id: 'mg_withdrawals', label: 'Withdrawal Management', icon: Banknote },
    { id: 'mg_bank_details', label: 'Bank Details', icon: Landmark },
    { id: 'mg_email_settings', label: 'Email Settings & Logs', icon: Mail },
    { id: 'mg_reports_settings', label: 'Reports & Settings', icon: FileBarChart2 },
    { id: 'mg_company_account', label: 'Company Account (MG786369)', icon: Landmark },
  ];

  const topMenuItems = [
    {
      id: 'dashboard' as AdminTab,
      label: 'Dashboard',
      icon: LayoutDashboard,
      badge: undefined,
    },
    {
      id: 'orders' as AdminTab,
      label: 'Orders',
      icon: ShoppingBag,
      badge: badges.newOrders && badges.newOrders > 0 ? badges.newOrders : undefined,
      badgeColor: 'bg-red-500 text-white',
    },
  ];

  const storeMenuItems = [
    {
      id: 'products' as AdminTab,
      label: 'Products & Variants',
      icon: Package,
      badge: badges.totalProducts ? String(badges.totalProducts) : undefined,
      badgeColor: 'bg-emerald-100 text-emerald-800',
    },
    {
      id: 'categories' as AdminTab,
      label: 'Categories',
      icon: Layers,
      badge: undefined,
    },
    {
      id: 'gallery' as AdminTab,
      label: 'Image Gallery',
      icon: Image,
      badge: badges.totalImages ? String(badges.totalImages) : undefined,
      badgeColor: 'bg-indigo-100 text-indigo-800',
    },
    {
      id: 'banners' as AdminTab,
      label: 'Promotional Banners',
      icon: Tag,
      badge: undefined,
    },
    {
      id: 'customers' as AdminTab,
      label: 'Customers',
      icon: Users,
      badge: undefined,
    },
    {
      id: 'coins' as AdminTab,
      label: 'MG Coins & Ledger',
      icon: Coins,
      badge: badges.pendingCoins && badges.pendingCoins > 0 ? badges.pendingCoins : undefined,
      badgeColor: 'bg-amber-500 text-white',
    },
    {
      id: 'payments' as AdminTab,
      label: 'Payments & UTR',
      icon: CreditCard,
      badge: undefined,
    },
    {
      id: 'partners' as AdminTab,
      label: 'Partner Franchise',
      icon: Building2,
      badge: badges.pendingPartners && badges.pendingPartners > 0 ? badges.pendingPartners : undefined,
      badgeColor: 'bg-orange-500 text-white',
    },
    {
      id: 'inventory' as AdminTab,
      label: 'Inventory & Stock',
      icon: Boxes,
      badge: badges.lowStock && badges.lowStock > 0 ? `${badges.lowStock} Low` : undefined,
      badgeColor: 'bg-red-100 text-red-700',
    },
    {
      id: 'reports' as AdminTab,
      label: 'Reports & Analytics',
      icon: BarChart3,
      badge: undefined,
    },
    {
      id: 'settings' as AdminTab,
      label: 'Store Settings',
      icon: Settings,
      badge: undefined,
    },
    {
      id: 'database' as AdminTab,
      label: 'Database & Backup',
      icon: Database,
      badge: 'Live',
      badgeColor: 'bg-emerald-600 text-white',
    },
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/60 z-40 lg:hidden backdrop-blur-xs transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-darkbrown-900 text-cream-100 flex flex-col shadow-2xl transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 border-b border-darkbrown-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/magizh_logo.png"
              alt="Magizh Logo"
              className="h-9 w-auto object-contain shrink-0"
            />
            <div>
              <h2 className="text-sm font-black text-white tracking-wide uppercase">Magizh Admin</h2>
              <p className="text-[10px] text-amber-400 font-semibold">Management Console</p>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-darkbrown-800 transition-colors"
            aria-label="Close Sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation List */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1 text-xs font-semibold scrollbar-thin scrollbar-thumb-darkbrown-800">
          {topMenuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all duration-150 active:scale-[0.98] ${
                  isActive
                    ? 'bg-gradient-to-r from-amber-600 to-amber-700 text-white font-extrabold shadow-md'
                    : 'text-gray-300 hover:bg-darkbrown-800/80 hover:text-white hover:translate-x-0.5'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-amber-500/80'}`} />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge !== undefined && (
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${
                      item.badgeColor || 'bg-darkbrown-800 text-gray-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* EXPANDABLE / COLLAPSIBLE MG MEMBERSHIP PARENT MENU (11 SUBMENU ITEMS) */}
          <div className="pt-0.5 pb-0.5">
            <button
              type="button"
              onClick={() => setIsMgExpanded((prev) => !prev)}
              aria-expanded={isMgExpanded}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all ${
                isMgTabActive
                  ? 'bg-amber-900/60 border border-amber-500/40 text-amber-200 font-extrabold'
                  : 'text-amber-200/90 hover:bg-darkbrown-800/80 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Crown className="w-4 h-4 shrink-0 text-amber-400" />
                <span className="truncate font-bold">MG Membership</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {badges.pendingMemberships && badges.pendingMemberships > 0 ? (
                  <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-amber-600 text-white">
                    {badges.pendingMemberships}
                  </span>
                ) : null}
                {isMgExpanded ? (
                  <ChevronDown className="w-4 h-4 text-amber-400" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-gray-400" />
                )}
              </div>
            </button>

            {isMgExpanded && (
              <div className="mt-1 ml-3 pl-2.5 border-l border-amber-500/30 space-y-0.5">
                {mgSubmenuItems.map((sub) => {
                  const SubIcon = sub.icon;
                  const isSubActive =
                    activeTab === sub.id ||
                    (sub.id === 'mg_dashboard' && activeTab === 'membership') ||
                    (sub.id === 'mg_seniority' && activeTab === 'leveltracking');
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(sub.id);
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[11px] transition-all ${
                        isSubActive
                          ? 'bg-gradient-to-r from-amber-600 to-amber-700 text-white font-extrabold shadow-xs'
                          : 'text-gray-300 hover:bg-darkbrown-800/70 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <SubIcon className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? 'text-white' : 'text-amber-400/80'}`} />
                        <span className="truncate">{sub.label}</span>
                      </div>
                      {sub.badge !== undefined && (
                        <span
                          className={`text-[9px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${
                            sub.badgeColor || 'bg-darkbrown-800 text-gray-200'
                          }`}
                        >
                          {sub.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {storeMenuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all duration-150 active:scale-[0.98] ${
                  isActive
                    ? 'bg-gradient-to-r from-amber-600 to-amber-700 text-white font-extrabold shadow-md'
                    : 'text-gray-300 hover:bg-darkbrown-800/80 hover:text-white hover:translate-x-0.5'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-amber-500/80'}`} />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge !== undefined && (
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${
                      item.badgeColor || 'bg-darkbrown-800 text-gray-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Info */}
        <div className="p-3 border-t border-darkbrown-800 bg-darkbrown-950/60 text-[11px] text-gray-400 flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-mono text-[10px]">Production Active</span>
          </div>
          <span className="text-[10px] font-mono text-gray-500">v1.2.0</span>
        </div>
      </aside>
    </>
  );
};
