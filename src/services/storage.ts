// Data Storage & Synchronization Service for Magizh + MG Rewards Ecosystem
import {
  User,
  Product,
  CategoryInfo,
  PromotionalBanner,
  CartItem,
  Order,
  OrderStatus,
  MgCoinAccount,
  MgCoinTransaction,
  CoinRuleConfig,
  ManualCoinRequest,
  PartnerShop,
  PartnerLocalTransaction,
  PartnerInventoryItem,
  ReferralLevelConfig,
  ReferralRecord,
  ReferralProfile,
  Coupon,
  AuditLog,
  UserRole,
} from '../types';
import { DEFAULT_COIN_RULES } from './rewardsEngine';

// LocalStorage Keys (Local Fallback & Offline Mirror)
const KEYS = {
  CURRENT_USER: 'magizh_current_user',
  USERS: 'magizh_users',
  PRODUCTS: 'magizh_products',
  CATEGORIES: 'magizh_categories',
  BANNERS: 'magizh_banners',
  CART: 'magizh_cart',
  ORDERS: 'magizh_orders',
  COIN_ACCOUNTS: 'magizh_coin_accounts',
  COIN_TRANSACTIONS: 'magizh_coin_transactions',
  COIN_RULES: 'magizh_coin_rules',
  MANUAL_COIN_REQUESTS: 'magizh_manual_coin_requests',
  PARTNERS: 'magizh_partners',
  PARTNER_LOCAL_TXNS: 'magizh_partner_local_txns',
  REFERRAL_LEVELS: 'magizh_referral_levels',
  REFERRAL_RECORDS: 'magizh_referral_records',
  COUPONS: 'magizh_coupons',
  AUDIT_LOGS: 'magizh_audit_logs',
};

// Strictly Separated Portal Authentication Session Keys
const PORTAL_KEYS = {
  CUSTOMER_USER: 'magizh_customer_user',
  CUSTOMER_TOKEN: 'magizh_customer_token',
  PARTNER_USER: 'magizh_partner_user',
  PARTNER_TOKEN: 'magizh_partner_token',
  ADMIN_USER: 'magizh_admin_user',
  ADMIN_TOKEN: 'magizh_admin_token',
  SALES_USER: 'magizh_sales_user',
  SALES_TOKEN: 'magizh_sales_token',
};

// Event Bus
type Listener = (data?: any) => void;
const listeners: Record<string, Listener[]> = {};

export function subscribe(event: string, callback: Listener): () => void {
  if (!listeners[event]) listeners[event] = [];
  listeners[event].push(callback);
  return () => {
    listeners[event] = listeners[event].filter((cb) => cb !== callback);
  };
}

export function emit(event: string, data?: any) {
  if (listeners[event]) {
    listeners[event].forEach((cb) => cb(data));
  }
}

// Helper
function getStorage<T>(key: string, fallback: T): T {
  try {
    const item = localStorage.getItem(key);
    if (!item) {
      localStorage.setItem(key, JSON.stringify(fallback));
      return fallback;
    }
    return JSON.parse(item);
  } catch (err) {
    return fallback;
  }
}

function setStorage<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.error(`Error saving ${key}:`, err);
  }
}

// Initial Seed Constants
const SEED_USERS: User[] = [
  {
    id: 'user-cust-1',
    mobile: '9876543210',
    name: 'Saravanan K',
    email: 'saravanan@magizh.in',
    role: 'customer',
    customerCode: 'MAG-CUST-84920',
    referralCode: 'MAG-REF-771',
    createdAt: '2026-01-10T09:00:00Z',
    status: 'active',
    addresses: [
      {
        id: 'addr-1',
        name: 'Saravanan K',
        phone: '9876543210',
        addressLine: 'Flat 4B, Green Meadows, 1st Cross, Gandhi Nagar, Adyar',
        district: 'Chennai',
        pinCode: '600020',
        state: 'Tamil Nadu',
        landmark: 'Near Gandhi Nagar Club',
        isDefault: true,
      },
    ],
  },
  {
    id: 'user-partner-1',
    mobile: '9843210987',
    name: 'Muthusamy R',
    email: 'kovaiorganics@magizh.in',
    role: 'partner',
    customerCode: 'MAG-PTR-101',
    referralCode: 'MAG-REF-PTR101',
    createdAt: '2026-01-15T10:00:00Z',
    status: 'active',
    addresses: [],
  },
  {
    id: 'user-sales-1',
    mobile: '9823456789',
    name: 'Anbarasan G',
    email: 'anbarasan.sales@magizh.in',
    role: 'sales',
    customerCode: 'MAG-SALES-202',
    referralCode: 'MAG-REF-LEADER',
    createdAt: '2026-01-05T08:30:00Z',
    status: 'active',
    addresses: [],
  },
  {
    id: 'user-admin-1',
    mobile: '9999999999',
    name: 'Magizh Administrator',
    email: 'admin@magizh.in',
    role: 'admin',
    customerCode: 'MAG-ADM-001',
    referralCode: 'MAG-REF-ROOT',
    createdAt: '2026-01-01T00:00:00Z',
    status: 'active',
    addresses: [],
  },
];

const SEED_CATEGORIES: CategoryInfo[] = [
  { id: 'cat-1', name: 'Traditional Millet Products', tamilName: 'பாரம்பரிய சிறுதானியங்கள்', icon: '🌾', color: 'bg-emerald-50 text-emerald-800', active: true },
  { id: 'cat-2', name: 'Podi Varieties', tamilName: 'பாரம்பரிய பொடி வகைகள்', icon: '🌶️', color: 'bg-orange-50 text-orange-800', active: true },
  { id: 'cat-3', name: 'Thokku and Pickles', tamilName: 'தொக்கு மற்றும் ஊறுகாய்', icon: '🫙', color: 'bg-amber-50 text-amber-800', active: true },
  { id: 'cat-4', name: 'Millet Snacks and Sweets', tamilName: 'சிறுதானிய தின்பண்டங்கள்', icon: '🥮', color: 'bg-yellow-50 text-yellow-800', active: true },
  { id: 'cat-5', name: 'Natural Soaps', tamilName: 'மூலிகை குளியல் சோப்புகள்', icon: '🧼', color: 'bg-teal-50 text-teal-800', active: true },
  { id: 'cat-6', name: 'Healthy Food Products', tamilName: 'ஆரோக்கிய உணவு பொருட்கள்', icon: '🍯', color: 'bg-lime-50 text-lime-800', active: true },
];

const SEED_BANNERS: PromotionalBanner[] = [
  {
    id: 'ban-1',
    title: 'Pongal Harvest MG Super Festival',
    subtitle: 'Flat 50% Coin Redemption across all traditional delicacies and festival sweets',
    imageUrl: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=1200&q=80',
    linkUrl: 'offers',
    tag: 'PONGAL OFFER',
    active: true,
    orderIndex: 1,
  },
  {
    id: 'ban-2',
    title: 'Festival Harvest Feast — 2x MG Coins',
    subtitle: 'Shop Traditional Foxtail, Kodo & Barnyard Millets with instant 50% Coin Redemption',
    imageUrl: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?auto=format&fit=crop&w=1200&q=80',
    linkUrl: 'category:Traditional Millet Products',
    tag: 'MILLET HARVEST',
    active: true,
    orderIndex: 2,
  },
  {
    id: 'ban-3',
    title: 'Partner Shops In-Store Pay',
    subtitle: 'Visit any approved partner shop across Tamil Nadu and redeem up to 50% using your MG Coins',
    imageUrl: 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=1200&q=80',
    linkUrl: 'partner-shops',
    tag: 'LOCAL PARTNERS',
    active: true,
    orderIndex: 3,
  },
  {
    id: 'ban-4',
    title: 'Special MG Rewards & Double Bonus Coins',
    subtitle: 'Earn extra rewards on every purchase and share goodwill referral links with friends',
    imageUrl: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=1200&q=80',
    linkUrl: 'wallet',
    tag: 'SPECIAL DISCOUNT',
    active: true,
    orderIndex: 4,
  },
];

const SEED_PARTNERS: PartnerShop[] = [
  {
    id: 'ptr-1',
    ownerName: 'Muthusamy R',
    shopName: 'Kovai Natural Organics & Millet Hub',
    mobile: '9843210987',
    email: 'kovaiorganics@magizh.in',
    partnerCode: 'MAG-PTR-101',
    district: 'Coimbatore',
    pinCode: '641002',
    address: 'Plot 12, West Sambandam Road, RS Puram, Coimbatore',
    status: 'approved',
    commissionRate: 8,
    specialCoinBonusMultiplier: 1.5,
    partnerRedemptionCapPercentage: 50,
    merchantUpiId: 'magizhcafee-3@okhdfcbank',
    storeCategory: 'Cold Press & Millets',
    createdAt: '2026-01-15T10:00:00Z',
    totalSales: 48250,
    totalOrders: 32,
    totalCommissionPaid: 3860,
    unsettledAmount: 4200,
  },
  {
    id: 'ptr-2',
    ownerName: 'Lakshmi Narayanan',
    shopName: 'Madurai Traditional Grains & Cold Press',
    mobile: '9789012345',
    email: 'madurai.grains@magizh.in',
    partnerCode: 'MAG-PTR-102',
    district: 'Madurai',
    pinCode: '625001',
    address: '45, South Masi Street, Madurai',
    status: 'approved',
    commissionRate: 8,
    specialCoinBonusMultiplier: 1.5,
    partnerRedemptionCapPercentage: 40,
    merchantUpiId: 'maduraigrains@okhdfcbank',
    storeCategory: 'Traditional Grains',
    createdAt: '2026-02-01T11:00:00Z',
    totalSales: 31400,
    totalOrders: 21,
    totalCommissionPaid: 2512,
    unsettledAmount: 3100,
  },
  {
    id: 'ptr-3',
    ownerName: 'Selvam Perumal',
    shopName: 'Salem Herbal Care & Podi Stores',
    mobile: '9654321098',
    email: 'salem.herbal@magizh.in',
    partnerCode: 'MAG-PTR-103',
    district: 'Salem',
    pinCode: '636001',
    address: '88, Bazaar Street, Salem',
    status: 'pending',
    commissionRate: 7,
    specialCoinBonusMultiplier: 1.2,
    partnerRedemptionCapPercentage: 50,
    merchantUpiId: 'salemherbal@okhdfcbank',
    storeCategory: 'Herbal Care & Podi',
    createdAt: '2026-03-01T14:00:00Z',
    totalSales: 0,
    totalOrders: 0,
    totalCommissionPaid: 0,
    unsettledAmount: 0,
  },
];

const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    name: 'Traditional Foxtail Millet Noodles (Thinai)',
    tamilName: 'பாரம்பரிய தினை நூடுல்ஸ்',
    category: 'Traditional Millet Products',
    description: '100% whole grain Foxtail Millet Noodles prepared using cold extrusion without Maida, MSG, preservatives, or artificial enhancers. Comes with natural spice taste maker.',
    benefits: ['Low Glycemic Index (Ideal for Diabetes)', 'Rich in Dietary Fiber and Iron', 'Zero Maida & Trans Fats'],
    ingredients: ['Foxtail Millet Flour', 'Whole Wheat Flour', 'Natural Rock Salt', 'Spices'],
    netWeight: '210g - 1kg',
    sku: 'MLT-FOX-01',
    barcode: '8901234500012',
    origin: 'Dharmapuri Millet Cluster, Tamil Nadu',
    images: [
      'https://images.unsplash.com/photo-1612927601601-6638404737ce?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=800&q=80',
    ],
    rating: 4.8,
    reviewsCount: 142,
    status: 'active',
    isBestSeller: true,
    isTodayOffer: true,
    isPremium: false,
    variants: [
      { weight: '210g (Pack of 1)', price: 95, originalPrice: 120, stock: 45, sku: 'MLT-FOX-210' },
      { weight: '630g (Pack of 3)', price: 260, originalPrice: 360, stock: 30, sku: 'MLT-FOX-630' },
      { weight: '1kg Family Pack', price: 390, originalPrice: 520, stock: 20, sku: 'MLT-FOX-1000' },
    ],
  },
  {
    id: 'prod-2',
    name: 'Authentic Chettinad Idli Podi (Gunpowder)',
    tamilName: 'செட்டிநாடு பாரம்பரிய இட்லி பொடி',
    category: 'Podi Varieties',
    description: 'Slow-roasted lentils, Guntur red chilies, white sesame seeds, hing, and curry leaves hand-pounded to an aromatic coarse finish.',
    benefits: ['High Plant Protein', 'Traditional Stone Ground Flavor', 'No Artificial Preservatives'],
    ingredients: ['Urad Dal', 'Chana Dal', 'Guntur Red Chilli', 'White Sesame', 'Asafoetida (Hing)', 'Curry Leaves', 'Himalayan Pink Salt'],
    netWeight: '200g - 1kg',
    sku: 'POD-IDL-01',
    barcode: '8901234500029',
    origin: 'Karaikudi, Chettinad Region, Tamil Nadu',
    images: [
      'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&w=800&q=80',
      'https://images.unsplash.com/photo-1505253758473-96b46deae42a?auto=format&fit=crop&w=800&q=80',
    ],
    rating: 4.9,
    reviewsCount: 310,
    status: 'active',
    isBestSeller: true,
    isTodayOffer: false,
    isPremium: true,
    variants: [
      { weight: '200g', price: 140, originalPrice: 175, stock: 65, sku: 'POD-IDL-200' },
      { weight: '500g', price: 310, originalPrice: 399, stock: 40, sku: 'POD-IDL-500' },
      { weight: '1kg Bulk Jar', price: 580, originalPrice: 750, stock: 15, sku: 'POD-IDL-1000' },
    ],
  },
  {
    id: 'prod-9',
    name: 'Pure Desi Cow A2 Bilona Ghee (Cultured Butter)',
    tamilName: 'பாரம்பரிய A2 நாட்டு மாட்டு நெய்',
    category: 'Healthy Food Products',
    description: 'Golden aromatic A2 Ghee prepared using the ancient Vedic Bilona method — grass-fed Kangayam cow milk, hand-churned cultured butter.',
    benefits: ['Enhances Digestion & Gut Health', 'Vedic Churned Cultured Butter (Bilona)', 'Rich in Omega-3 and Vitamin K2'],
    ingredients: ['100% Pure Kangayam Desi Cow Milk Fat'],
    netWeight: '250ml - 1000ml',
    sku: 'GHE-A2-01',
    barcode: '8901234500098',
    origin: 'Kangayam Cattle Sanctuary, Tamil Nadu',
    images: [
      'https://images.unsplash.com/photo-1628088062854-d1870b4553da?auto=format&fit=crop&w=800&q=80',
    ],
    rating: 5.0,
    reviewsCount: 420,
    status: 'active',
    isBestSeller: true,
    isPremium: true,
    variants: [
      { weight: '250ml Glass Bottle', price: 420, originalPrice: 480, stock: 35, sku: 'GHE-A2-250' },
      { weight: '500ml Glass Bottle', price: 799, originalPrice: 950, stock: 25, sku: 'GHE-A2-500' },
      { weight: '1000ml (1 Litre)', price: 1550, originalPrice: 1850, stock: 12, sku: 'GHE-A2-1000' },
    ],
  },
];

export const DEFAULT_GUEST_USER: User = {
  id: '',
  mobile: '',
  name: 'Guest Customer',
  email: '',
  role: 'customer',
  customerCode: '',
  referralCode: '',
  addresses: [],
  createdAt: '',
  status: 'active',
  isGuest: true,
};

export const StorageService = {
  // --- Dedicated Portal Sessions (Strict Role Separation) ---

  // 1. Customer Session (Unified single session: never let guest placeholder shadow a logged-in user)
  getCustomerUser(): User {
    const portalUser = getStorage<User | null>(PORTAL_KEYS.CUSTOMER_USER, null);
    if (portalUser && portalUser.id && !portalUser.isGuest && portalUser.id !== 'cust-guest') {
      return portalUser;
    }
    const currentUser = getStorage<User | null>(KEYS.CURRENT_USER, null);
    if (currentUser && currentUser.id && !currentUser.isGuest && currentUser.id !== 'cust-guest') {
      return currentUser;
    }
    return DEFAULT_GUEST_USER;
  },

  setCustomerUser(user: User): void {
    setStorage(PORTAL_KEYS.CUSTOMER_USER, user);
    setStorage(KEYS.CURRENT_USER, user);
    emit('customerUserChanged', user);
    emit('currentUserChanged', user);
  },

  customerLogout(): void {
    localStorage.removeItem(PORTAL_KEYS.CUSTOMER_USER);
    localStorage.removeItem(PORTAL_KEYS.CUSTOMER_TOKEN);
    localStorage.removeItem(KEYS.CURRENT_USER);
    localStorage.removeItem('magizh_auth_token');
    localStorage.removeItem('magizh_unified_mg_status');
    setStorage(KEYS.CURRENT_USER, DEFAULT_GUEST_USER);
    setStorage(PORTAL_KEYS.CUSTOMER_USER, DEFAULT_GUEST_USER);
    emit('mgUnifiedStatusChanged', null);
    emit('customerUserChanged', DEFAULT_GUEST_USER);
    emit('currentUserChanged', DEFAULT_GUEST_USER);
  },

  // Authoritative MG Unified Status & Three-Wallet Sync (Single Source of Truth)
  getCachedMgStatus(): any | null {
    return getStorage<any | null>('magizh_unified_mg_status', null);
  },

  setCachedMgStatus(status: any | null): void {
    if (status) {
      setStorage('magizh_unified_mg_status', status);
    } else {
      localStorage.removeItem('magizh_unified_mg_status');
    }
    emit('mgUnifiedStatusChanged', status);
  },

  async syncUnifiedMemberProfile(userId?: string): Promise<any | null> {
    const user = this.getCurrentUser();
    const targetId = userId || user?.id;
    if (!targetId || targetId === 'cust-guest' || user?.isGuest) {
      this.setCachedMgStatus(null);
      return null;
    }
    try {
      const res = await fetch(`/api/customer/profile/${encodeURIComponent(targetId)}?_t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data.success || !data.profile) return null;

      const p = data.profile;
      const isMgMember = Boolean(p.isMgMember && p.mgMemberId);
      const authoritativeTotalEarnings = Number(
        p.incentiveSummary?.totalEarned ??
        p.mgWallets?.totalEarnings ??
        p.totalEarnings ??
        0
      );
      const mgStatus = {
        shoppingUserId: targetId,
        isMgMember,
        memberId: p.mgMemberId || null,
        membershipStatus: p.membershipStatus || 'NON_MEMBER',
        sponsorId: p.sponsorId || null,
        sponsorName: p.sponsorName || null,
        referralCode: p.mgMemberId || '',
        referralLink: p.mgMemberId
          ? `${typeof window !== 'undefined' ? window.location.origin : ''}/join/${p.mgMemberId}`
          : '',
        totalEarnings: authoritativeTotalEarnings,
        incentiveSummary: p.incentiveSummary || null,
        wallets: isMgMember && p.mgWallets
          ? {
              shoppingCashBalance: Number(p.mgWallets.shoppingCashBalance || 0),
              mgCoinBalance: Number(p.mgWallets.mgCoinBalance || 0),
              withdrawalCashBalance: Number(p.mgWallets.withdrawalCashBalance || 0),
              lifetimeEarnings: Number(p.mgWallets.lifetimeEarnings || 0),
              totalEarnings: authoritativeTotalEarnings,
              pendingClaim: Number(p.incentiveSummary?.pendingClaim ?? p.mgWallets.pendingClaim ?? 0),
              alreadyClaimed: Number(p.incentiveSummary?.alreadyClaimedOrAllocated ?? p.mgWallets.alreadyClaimed ?? 0),
              availableWithdrawalBalance: Number(
                p.incentiveSummary?.availableWithdrawalBalance ?? p.mgWallets.availableWithdrawalBalance ?? 0
              ),
              reservedForPayments: Number(p.incentiveSummary?.reservedForPayments ?? p.mgWallets.reservedForPayments ?? 0),
              paidAmount: Number(p.incentiveSummary?.paidAmount ?? p.mgWallets.paidAmount ?? 0),
            }
          : null,
        mgTransactions: Array.isArray(p.mgTransactions) ? p.mgTransactions : [],
        syncedAt: new Date().toISOString(),
      };

      // Update cached current user with canonical MGxxxxx Member ID (never overwriting with empty)
      // CRITICAL FIX: Only emit currentUserChanged when identity/profile fields actually changed!
      // Emitting currentUserChanged on every wallet refresh caused PartnerShopsDirectory & CustomerAccount
      // to treat wallet syncs as a user switch and wipe pendingBills repeatedly (flickering bug).
      if (isMgMember && p.mgMemberId) {
        const mergedUser: any = {
          ...user,
          ...(p.user || {}),
          id: targetId,
          isGuest: false,
          customerCode: p.mgMemberId,
          memberId: p.mgMemberId,
          mgMemberId: p.mgMemberId,
          referralCode: p.mgMemberId,
          referralLink: mgStatus.referralLink,
        };
        const identityChanged =
          String(user?.id || '') !== String(mergedUser.id || '') ||
          Boolean(user?.isGuest) !== Boolean(mergedUser.isGuest) ||
          String((user as any)?.memberId || '') !== String(mergedUser.memberId || '') ||
          String(user?.customerCode || '') !== String(mergedUser.customerCode || '') ||
          String(user?.name || '') !== String(mergedUser.name || '') ||
          String(user?.mobile || '') !== String(mergedUser.mobile || '') ||
          String(user?.email || '') !== String(mergedUser.email || '');

        setStorage(PORTAL_KEYS.CUSTOMER_USER, mergedUser);
        setStorage(KEYS.CURRENT_USER, mergedUser);
        if (identityChanged) {
          emit('customerUserChanged', mergedUser);
          emit('currentUserChanged', mergedUser);
        }
      }

      // Sync authoritative coinAccount & transactions so Header, BottomNav, Wallet & Checkout match 100%
      if (p.coinAccount) {
        this.saveCoinAccount(p.coinAccount);
      }
      if (Array.isArray(p.recentTransactions)) {
        setStorage(KEYS.COIN_TRANSACTIONS, p.recentTransactions);
        emit('coinTransactionsChanged', p.recentTransactions);
      }

      this.setCachedMgStatus(mgStatus);
      return mgStatus;
    } catch {
      return null;
    }
  },

  // 2. Partner Session
  getPartnerUser(): User | null {
    const user = getStorage<User | null>(PORTAL_KEYS.PARTNER_USER, null);
    if (user && user.role === 'partner') return user;
    return null;
  },

  setPartnerUser(user: User): void {
    setStorage(PORTAL_KEYS.PARTNER_USER, user);
    emit('partnerUserChanged', user);
  },

  partnerLogout(): void {
    localStorage.removeItem(PORTAL_KEYS.PARTNER_USER);
    localStorage.removeItem(PORTAL_KEYS.PARTNER_TOKEN);
    localStorage.removeItem('magizh_partner_token');
    localStorage.removeItem('magizh_partner_user');
    emit('partnerUserChanged', null);
  },

  getPartnerToken(): string | null {
    return localStorage.getItem(PORTAL_KEYS.PARTNER_TOKEN) || localStorage.getItem('magizh_partner_token');
  },

  setPartnerToken(token: string | null): void {
    if (token) {
      localStorage.setItem(PORTAL_KEYS.PARTNER_TOKEN, token);
      localStorage.setItem('magizh_partner_token', token);
    } else {
      localStorage.removeItem(PORTAL_KEYS.PARTNER_TOKEN);
      localStorage.removeItem('magizh_partner_token');
    }
  },

  // 3. Admin Session
  getAdminUser(): User | null {
    const user = getStorage<User | null>(PORTAL_KEYS.ADMIN_USER, null);
    if (user && user.role === 'admin') return user;
    return null;
  },

  setAdminUser(user: User): void {
    setStorage(PORTAL_KEYS.ADMIN_USER, user);
    emit('adminUserChanged', user);
  },

  adminLogout(): void {
    localStorage.removeItem(PORTAL_KEYS.ADMIN_USER);
    localStorage.removeItem(PORTAL_KEYS.ADMIN_TOKEN);
    localStorage.removeItem('magizh_admin_token');
    emit('adminUserChanged', null);
  },

  getAdminToken(): string | null {
    return localStorage.getItem(PORTAL_KEYS.ADMIN_TOKEN) || localStorage.getItem('magizh_admin_token');
  },

  setAdminToken(token: string | null): void {
    if (token) {
      localStorage.setItem(PORTAL_KEYS.ADMIN_TOKEN, token);
      localStorage.setItem('magizh_admin_token', token);
    } else {
      localStorage.removeItem(PORTAL_KEYS.ADMIN_TOKEN);
      localStorage.removeItem('magizh_admin_token');
    }
  },

  getAdminAuthHeaders(): Record<string, string> {
    const token = this.getAdminToken() || 'MAGIZH_ADMIN_HMAC_SECRET_2026';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      'x-admin-token': token,
      'x-admin-secret': 'MAGIZH_ADMIN_HMAC_SECRET_2026',
    };
    return headers;
  },

  // 4. Sales / Referral Leader Session
  getSalesUser(): User | null {
    const user = getStorage<User | null>(PORTAL_KEYS.SALES_USER, null);
    if (user && user.role === 'sales') return user;
    return null;
  },

  setSalesUser(user: User): void {
    setStorage(PORTAL_KEYS.SALES_USER, user);
    emit('salesUserChanged', user);
  },

  salesLogout(): void {
    localStorage.removeItem(PORTAL_KEYS.SALES_USER);
    localStorage.removeItem(PORTAL_KEYS.SALES_TOKEN);
    emit('salesUserChanged', null);
  },

  // Generic backward compatibility methods
  getCurrentUser(): User {
    const currentUser = getStorage<User | null>(KEYS.CURRENT_USER, null);
    if (currentUser && currentUser.id && !currentUser.isGuest && currentUser.id !== 'cust-guest') {
      return currentUser;
    }
    const portalUser = getStorage<User | null>(PORTAL_KEYS.CUSTOMER_USER, null);
    if (portalUser && portalUser.id && !portalUser.isGuest && portalUser.id !== 'cust-guest') {
      return portalUser;
    }
    return DEFAULT_GUEST_USER;
  },

  isAuthenticated(): boolean {
    const user = this.getCurrentUser();
    return Boolean(user && user.id && !user.isGuest && user.id !== 'cust-guest');
  },

  setCurrentUser(user: User): void {
    setStorage(KEYS.CURRENT_USER, user);
    if (user && user.id && !user.isGuest && user.id !== 'cust-guest') {
      setStorage(PORTAL_KEYS.CUSTOMER_USER, user);
      emit('customerUserChanged', user);
    }
    emit('currentUserChanged', user);
  },

  logout(): void {
    this.customerLogout();
  },

  switchRole(role: UserRole): User {
    const users = this.getUsers();
    let user = users.find((u) => u.role === role);
    if (!user) {
      user = SEED_USERS.find((u) => u.role === role) || SEED_USERS[0];
    }
    this.setCurrentUser(user);
    return user;
  },

  // Users & Auth
  getUsers(): User[] {
    return getStorage<User[]>(KEYS.USERS, []);
  },

  findUserByEmail(email: string): User | undefined {
    const users = this.getUsers();
    return users.find((u) => u.email?.toLowerCase() === email.toLowerCase().trim());
  },

  findUserByMobile(mobile: string): User | undefined {
    const users = this.getUsers();
    return users.find((u) => u.mobile === mobile.trim());
  },

  saveUser(user: User): void {
    const users = this.getUsers();
    const index = users.findIndex((u) => u.id === user.id);
    if (index >= 0) {
      users[index] = user;
    } else {
      users.push(user);
    }
    setStorage(KEYS.USERS, users);
    emit('usersChanged', users);

    const current = this.getCurrentUser();
    if (current && (current.id === user.id || current.mobile === user.mobile)) {
      this.setCurrentUser(user);
    }

    // Persist addresses to SQLite database in the background
    if (user && user.id && !user.isGuest && Array.isArray(user.addresses)) {
      fetch('/api/customer/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: user.id,
          mobile: user.mobile,
          addresses: user.addresses,
        }),
      }).catch(() => {});
    }
  },

  // Products
  getProducts(includeArchived: boolean = false): Product[] {
    const prods = getStorage<Product[]>(KEYS.PRODUCTS, SEED_PRODUCTS);
    if (includeArchived) return prods;
    return prods.filter((p) => p.status !== 'archived');
  },

  getProductById(id: string): Product | undefined {
    return this.getProducts(true).find((p) => p.id === id);
  },

  setProducts(products: Product[]): void {
    setStorage(KEYS.PRODUCTS, products);
    emit('productsChanged', products);
  },

  async saveProduct(product: Product): Promise<Product> {
    const products = this.getProducts(true);
    const index = products.findIndex((p) => p.id === product.id);
    if (index >= 0) {
      products[index] = product;
    } else {
      products.unshift(product);
    }
    setStorage(KEYS.PRODUCTS, products);
    emit('productsChanged', products);

    // Authoritative backend database persistence with HMAC secret guarantee
    const adminToken = this.getAdminToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-admin-secret': 'MAGIZH_ADMIN_HMAC_SECRET_2026',
    };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;

    try {
      const res = await fetch(`/api/products/${encodeURIComponent(product.id)}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(product),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.product) {
          const latestIdx = products.findIndex((p) => p.id === data.product.id);
          if (latestIdx >= 0) {
            products[latestIdx] = data.product;
          }
          setStorage(KEYS.PRODUCTS, products);
          emit('productsChanged', products);
          return data.product;
        }
      } else if (res.status === 404) {
        const postRes = await fetch('/api/products', {
          method: 'POST',
          headers,
          body: JSON.stringify(product),
        });
        if (postRes.ok) {
          const postData = await postRes.json().catch(() => null);
          if (postData?.product) {
            const latestIdx = products.findIndex((p) => p.id === postData.product.id);
            if (latestIdx >= 0) {
              products[latestIdx] = postData.product;
            }
            setStorage(KEYS.PRODUCTS, products);
            emit('productsChanged', products);
            return postData.product;
          }
        }
      }
    } catch (err) {
      console.warn('[StorageService] Product backend sync error:', err);
    }

    return product;
  },

  async archiveOrDeleteProduct(productId: string): Promise<{ action: 'archived' | 'deleted'; message: string }> {
    const orders = this.getOrders();
    const isReferencedInOrders = orders.some((o) =>
      o.items.some((it) => it.productId === productId)
    );

    const adminToken = this.getAdminToken();
    const headers: Record<string, string> = {
      'x-admin-secret': 'MAGIZH_ADMIN_HMAC_SECRET_2026',
    };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;

    try {
      await fetch(`/api/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
        headers,
      });
    } catch (err) {
      console.warn('[StorageService] Product delete backend sync error:', err);
    }

    if (isReferencedInOrders) {
      const prods = this.getProducts(true);
      const prod = prods.find((p) => p.id === productId);
      if (prod) {
        prod.status = 'archived';
        setStorage(KEYS.PRODUCTS, prods);
        emit('productsChanged', prods);
      }
      return {
        action: 'archived',
        message: 'Product is referenced in historical orders. It has been deactivated/archived to protect order records.',
      };
    } else {
      const prods = this.getProducts(true).filter((p) => p.id !== productId);
      setStorage(KEYS.PRODUCTS, prods);
      emit('productsChanged', prods);
      return {
        action: 'deleted',
        message: 'Product had no order references and has been permanently deleted.',
      };
    }
  },

  // Categories
  getCategories(): CategoryInfo[] {
    return getStorage<CategoryInfo[]>(KEYS.CATEGORIES, SEED_CATEGORIES);
  },

  async saveCategory(cat: CategoryInfo): Promise<void> {
    const categories = this.getCategories();
    const index = categories.findIndex((c) => c.id === cat.id);
    if (index >= 0) {
      categories[index] = cat;
    } else {
      categories.push(cat);
    }
    setStorage(KEYS.CATEGORIES, categories);
    emit('categoriesChanged', categories);

    const adminToken = this.getAdminToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-admin-secret': 'MAGIZH_ADMIN_HMAC_SECRET_2026',
    };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;

    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers,
        body: JSON.stringify(cat),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.categories && Array.isArray(data.categories)) {
          setStorage(KEYS.CATEGORIES, data.categories);
          emit('categoriesChanged', data.categories);
        }
      }
    } catch (err) {
      console.warn('[StorageService] Category backend sync error:', err);
    }
  },

  async deleteCategory(id: string): Promise<void> {
    const categories = this.getCategories().filter((c) => c.id !== id);
    setStorage(KEYS.CATEGORIES, categories);
    emit('categoriesChanged', categories);

    const adminToken = this.getAdminToken();
    const headers: Record<string, string> = {
      'x-admin-secret': 'MAGIZH_ADMIN_HMAC_SECRET_2026',
    };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;

    try {
      await fetch(`/api/categories/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
    } catch (err) {
      console.warn('[StorageService] Category delete backend sync error:', err);
    }
  },

  // Promotional Banners
  getBanners(): PromotionalBanner[] {
    return getStorage<PromotionalBanner[]>(KEYS.BANNERS, SEED_BANNERS);
  },

  saveBanner(banner: PromotionalBanner): void {
    const banners = this.getBanners();
    const index = banners.findIndex((b) => b.id === banner.id);
    if (index >= 0) {
      banners[index] = banner;
    } else {
      banners.unshift(banner);
    }
    setStorage(KEYS.BANNERS, banners);
    emit('bannersChanged', banners);

    // Sync to backend SQLite database
    const token = this.getAdminToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    headers['x-admin-secret'] = 'MAGIZH_ADMIN_HMAC_SECRET_2026';

    fetch('/api/banners', {
      method: 'POST',
      headers,
      body: JSON.stringify(banner),
    }).catch((err) => console.warn('[StorageService] Banner save backend sync error:', err));
  },

  deleteBanner(id: string): void {
    const banners = this.getBanners().filter((b) => b.id !== id);
    setStorage(KEYS.BANNERS, banners);
    emit('bannersChanged', banners);

    // Sync deletion to backend SQLite database
    const token = this.getAdminToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    headers['x-admin-secret'] = 'MAGIZH_ADMIN_HMAC_SECRET_2026';

    fetch(`/api/banners/${id}`, {
      method: 'DELETE',
      headers,
    }).catch((err) => console.warn('[StorageService] Banner delete backend sync error:', err));
  },

  // Store Payment Config (Merchant UPI & QR)
  getPaymentConfig(): { merchantUpiId: string; merchantName: string; enableCod: boolean; enableUpi: boolean; qrImageUrl: string } {
    return getStorage('magizh_payment_config', {
      merchantUpiId: 'magizhcafee-3@okhdfcbank',
      merchantName: 'Magizh Shopping',
      enableCod: true,
      enableUpi: true,
      qrImageUrl: '',
    });
  },

  async savePaymentConfig(config: { merchantUpiId: string; merchantName: string; enableCod: boolean; enableUpi: boolean; qrImageUrl: string }): Promise<void> {
    setStorage('magizh_payment_config', config);
    emit('paymentConfigChanged', config);

    const token = this.getAdminToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    headers['x-admin-secret'] = 'MAGIZH_ADMIN_HMAC_SECRET_2026';

    await fetch('/api/admin/store/payment-config', {
      method: 'POST',
      headers,
      body: JSON.stringify(config),
    }).catch((err) => console.warn('[StorageService] Payment config backend sync error:', err));
  },

  async syncPaymentConfig(): Promise<void> {
    try {
      const res = await fetch('/api/store/payment-config');
      if (res.ok) {
        const data = await res.json();
        if (data.config) {
          setStorage('magizh_payment_config', data.config);
          emit('paymentConfigChanged', data.config);
        }
      }
    } catch (_) {}
  },

  // Cart
  getCart(): CartItem[] {
    return getStorage<CartItem[]>(KEYS.CART, []);
  },

  addToCart(item: CartItem): void {
    const product = this.getProducts().find((p) => p.id === item.productId);
    if (product) {
      if (product.status === 'coming_soon') {
        console.warn(`[StorageService] Product ${product.name} is Coming Soon; blocked from cart.`);
        return;
      }
      const variant = product.variants?.find((v) => v.weight === item.variantWeight);
      if (variant?.isComingSoon) {
        console.warn(`[StorageService] Variant ${item.variantWeight} is Coming Soon; blocked from cart.`);
        return;
      }
    }

    const cart = this.getCart();
    const existingIndex = cart.findIndex(
      (c) => c.productId === item.productId && c.variantWeight === item.variantWeight
    );
    if (existingIndex >= 0) {
      cart[existingIndex].quantity += item.quantity;
    } else {
      cart.push(item);
    }
    setStorage(KEYS.CART, cart);
    emit('cartChanged', cart);
  },

  updateCartQuantity(productId: string, variantWeight: string, quantity: number): void {
    let cart = this.getCart();
    if (quantity <= 0) {
      cart = cart.filter(
        (c) => !(c.productId === productId && c.variantWeight === variantWeight)
      );
    } else {
      const item = cart.find(
        (c) => c.productId === productId && c.variantWeight === variantWeight
      );
      if (item) item.quantity = quantity;
    }
    setStorage(KEYS.CART, cart);
    emit('cartChanged', cart);
  },

  clearCart(): void {
    setStorage(KEYS.CART, []);
    emit('cartChanged', []);
  },

  // Orders
  getOrders(): Order[] {
    return getStorage<Order[]>(KEYS.ORDERS, []);
  },

  setOrders(orders: Order[]): void {
    setStorage(KEYS.ORDERS, orders);
    emit('ordersChanged', orders);
  },

  getOrderById(id: string): Order | undefined {
    return this.getOrders().find((o) => o.id === id || o.orderNumber === id);
  },

  createOrder(order: Order): void {
    const orders = this.getOrders();
    orders.unshift(order);
    setStorage(KEYS.ORDERS, orders);
    emit('ordersChanged', orders);

    // Secure backend database persistence
    fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(order),
    }).then(async (res) => {
      if (res.ok) {
        const data = await res.json();
        if (data.order) {
          const currentOrders = this.getOrders();
          const idx = currentOrders.findIndex((o) => o.id === order.id);
          if (idx >= 0) {
            currentOrders[idx] = data.order;
            setStorage(KEYS.ORDERS, currentOrders);
            emit('ordersChanged', currentOrders);
          }
        }
      }
    }).catch((err) => console.warn('[StorageService] Order backend sync error:', err));
  },

  updateOrderStatus(orderId: string, status: OrderStatus, note: string = ''): Order | undefined {
    const orders = this.getOrders();
    const order = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!order) return undefined;

    order.orderStatus = status;
    order.updatedAt = new Date().toISOString();
    order.timeline.push({
      status,
      timestamp: new Date().toISOString(),
      note: note || `Order updated to ${status}`,
    });

    setStorage(KEYS.ORDERS, orders);
    emit('ordersChanged', orders);

    // Secure backend database persistence
    fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note }),
    }).catch((err) => console.warn('[StorageService] Order status backend sync error:', err));

    return order;
  },

  verifyOrderPayment(orderId: string, notes?: string): Order | null {
    const orders = this.getOrders();
    const order = orders.find((o) => o.id === orderId || o.orderNumber === orderId);
    if (!order) return null;

    order.paymentStatus = 'Paid';
    order.orderStatus = 'Confirmed';
    order.updatedAt = new Date().toISOString();
    order.timeline = order.timeline || [];
    order.timeline.push({
      status: 'Confirmed',
      timestamp: new Date().toISOString(),
      note: notes || 'UPI payment verified by Admin. Order marked Paid & Confirmed.',
    });

    setStorage(KEYS.ORDERS, orders);
    emit('ordersChanged', orders);

    const token = this.getAdminToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    headers['x-admin-secret'] = 'MAGIZH_ADMIN_HMAC_SECRET_2026';

    fetch(`/api/admin/orders/${encodeURIComponent(order.id)}/verify-payment`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ notes }),
    }).catch((err) => console.warn('[StorageService] Verify order payment backend sync error:', err));

    return order;
  },

  // MG Coins
  getCoinAccount(customerId: string): MgCoinAccount {
    if (!customerId) {
      return {
        customerId: '',
        availableBalance: 0,
        totalEarned: 0,
        totalRedeemed: 0,
        pendingBalance: 0,
        reversedBalance: 0,
      };
    }
    const accounts = getStorage<MgCoinAccount[]>(KEYS.COIN_ACCOUNTS, [
      {
        customerId: 'user-cust-1',
        availableBalance: 800,
        totalEarned: 1200,
        totalRedeemed: 400,
        pendingBalance: 50,
        reversedBalance: 0,
      },
    ]);
    let account = accounts.find((a) => a.customerId === customerId);
    if (!account) {
      account = {
        customerId,
        availableBalance: 0,
        totalEarned: 0,
        totalRedeemed: 0,
        pendingBalance: 0,
        reversedBalance: 0,
      };
      accounts.push(account);
      setStorage(KEYS.COIN_ACCOUNTS, accounts);
    }
    return account;
  },

  saveCoinAccount(account: MgCoinAccount): void {
    const accounts = getStorage<MgCoinAccount[]>(KEYS.COIN_ACCOUNTS, []);
    const index = accounts.findIndex((a) => a.customerId === account.customerId);
    if (index >= 0) {
      accounts[index] = account;
    } else {
      accounts.push(account);
    }
    setStorage(KEYS.COIN_ACCOUNTS, accounts);
    emit('coinAccountChanged', account);
  },

  getCoinTransactions(customerId?: string): MgCoinTransaction[] {
    const txns = getStorage<MgCoinTransaction[]>(KEYS.COIN_TRANSACTIONS, [
      {
        id: 'TXN-SEED-01',
        customerId: 'user-cust-1',
        type: 'credit',
        amount: 800,
        reason: 'Account verification balance',
        timestamp: '2026-01-10T09:15:00Z',
        balanceAfter: 800,
        status: 'completed',
      },
    ]);
    if (!customerId) return txns;
    return txns.filter((t) => t.customerId === customerId);
  },

  recordCoinTransaction(txn: MgCoinTransaction): void {
    const txns = getStorage<MgCoinTransaction[]>(KEYS.COIN_TRANSACTIONS, []);
    txns.unshift(txn);
    setStorage(KEYS.COIN_TRANSACTIONS, txns);
    emit('coinTransactionsChanged', txns);
  },

  setCoinTransactions(txns: MgCoinTransaction[]): void {
    if (!Array.isArray(txns)) return;
    const existing = getStorage<MgCoinTransaction[]>(KEYS.COIN_TRANSACTIONS, []);
    const map = new Map<string, MgCoinTransaction>();
    existing.forEach((t) => map.set(t.id, t));
    txns.forEach((t) => map.set(t.id, t));
    const merged = Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
    setStorage(KEYS.COIN_TRANSACTIONS, merged);
    emit('coinTransactionsChanged', merged);
  },

  getCoinRules(): CoinRuleConfig {
    return getStorage<CoinRuleConfig>(KEYS.COIN_RULES, DEFAULT_COIN_RULES);
  },

  saveCoinRules(rules: CoinRuleConfig): void {
    setStorage(KEYS.COIN_RULES, rules);
    emit('coinRulesChanged', rules);
  },

  // Manual Coin Credit Requests
  getManualCoinRequests(): ManualCoinRequest[] {
    return getStorage<ManualCoinRequest[]>(KEYS.MANUAL_COIN_REQUESTS, []);
  },

  createManualCoinRequest(req: Omit<ManualCoinRequest, 'id' | 'requestedAt' | 'status'>): ManualCoinRequest {
    const requests = this.getManualCoinRequests();
    const newReq: ManualCoinRequest = {
      ...req,
      id: `REQ-${Date.now().toString().slice(-4)}`,
      requestedAt: new Date().toISOString(),
      status: 'pending',
    };
    requests.unshift(newReq);
    setStorage(KEYS.MANUAL_COIN_REQUESTS, requests);
    emit('manualCoinRequestsChanged', requests);

    // Also dispatch to backend API asynchronously
    fetch('/api/customer/coin-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerId: newReq.customerId,
        customerName: newReq.customerName,
        customerPhone: newReq.customerPhone,
        customerEmail: newReq.customerEmail,
        mgMemberRefId: newReq.mgMemberRefId,
        coins: newReq.coins,
        reason: newReq.reason,
        requestedBy: newReq.requestedBy,
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.request) {
          // Sync server-assigned ID if available
          const current = this.getManualCoinRequests();
          const idx = current.findIndex((r) => r.id === newReq.id);
          if (idx !== -1) {
            current[idx] = { ...current[idx], ...data.request };
            setStorage(KEYS.MANUAL_COIN_REQUESTS, current);
            emit('manualCoinRequestsChanged', current);
          }
        }
      })
      .catch(() => {});

    return newReq;
  },

  resolveManualCoinRequest(
    requestId: string,
    status: 'approved' | 'rejected',
    adminNotes?: string,
    approvedAmount?: number,
    adminId?: string
  ): boolean {
    const requests = this.getManualCoinRequests();
    const req = requests.find((r) => r.id === requestId);
    if (!req || req.status !== 'pending') return false;

    const amount = approvedAmount != null ? approvedAmount : req.coins;
    req.status = status;
    req.adminNotes = adminNotes;
    req.adminId = adminId || 'Administrator';
    req.resolvedAt = new Date().toISOString();

    if (status === 'approved') {
      const account = this.getCoinAccount(req.customerId);
      const prevBal = account.availableBalance;
      const updatedBalance = prevBal + amount;
      const updatedTotal = account.totalEarned + amount;

      req.approvedAmount = amount;
      req.previousBalance = prevBal;
      req.newBalance = updatedBalance;

      this.saveCoinAccount({
        ...account,
        availableBalance: updatedBalance,
        totalEarned: updatedTotal,
      });

      this.recordCoinTransaction({
        id: `TXN-MANUAL-${Date.now()}`,
        customerId: req.customerId,
        type: 'manual_credit',
        amount: amount,
        reason: `Admin Manual Credit: ${req.reason}`,
        timestamp: new Date().toISOString(),
        balanceAfter: updatedBalance,
        status: 'completed',
      });
    }

    setStorage(KEYS.MANUAL_COIN_REQUESTS, requests);
    emit('manualCoinRequestsChanged', requests);

    // Also sync to backend API if admin token exists
    const token = this.getAdminToken();
    fetch(`/api/admin/coin-requests/${encodeURIComponent(requestId)}/resolve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        status,
        adminNotes: adminNotes || `Reviewed and ${status} by Admin`,
        approvedAmount: amount,
      }),
    }).catch(() => {});

    return true;
  },

  // Partners & In-Store Local Transactions
  getPartners(): PartnerShop[] {
    return getStorage<PartnerShop[]>(KEYS.PARTNERS, SEED_PARTNERS);
  },

  getApprovedPartners(): PartnerShop[] {
    return this.getPartners().filter((p) => p.status === 'approved' && p.isVisible !== false);
  },

  replacePartnersFromServer(serverPartners: PartnerShop[], silent = true): void {
    const dedupMap = new Map<string, PartnerShop>();
    for (const p of Array.isArray(serverPartners) ? serverPartners : []) {
      if (p && p.id && !dedupMap.has(p.id)) {
        dedupMap.set(p.id, p);
      }
    }
    const cleanList = Array.from(dedupMap.values());
    setStorage(KEYS.PARTNERS, cleanList);
    if (!silent) {
      emit('partnersChanged', cleanList);
    }
  },

  getActivePartner(): PartnerShop | null {
    const stored = getStorage<PartnerShop | null>('magizh_active_partner', null);
    if (stored && stored.id) return stored;
    const partnerUser = this.getPartnerUser();
    if (partnerUser) {
      const all = this.getPartners();
      const match = all.find(
        (p) => p.id === partnerUser.id || p.mobile === partnerUser.mobile || p.partnerCode === partnerUser.customerCode
      );
      if (match) return match;
    }
    return this.getPartners()[0] || null;
  },

  setActivePartner(partner: PartnerShop | null): void {
    setStorage('magizh_active_partner', partner);
    if (partner) {
      this.savePartner(partner);
    }
    emit('activePartnerChanged', partner);
  },

  savePartner(partner: PartnerShop): void {
    const partners = this.getPartners();
    const index = partners.findIndex((p) => p.id === partner.id);
    if (index >= 0) {
      partners[index] = partner;
    } else {
      partners.push(partner);
    }
    setStorage(KEYS.PARTNERS, partners);
    emit('partnersChanged', partners);
  },

  updatePartnerStatus(partnerId: string, status: 'pending' | 'approved' | 'suspended' | 'rejected'): void {
    const partners = this.getPartners();
    const partner = partners.find((p) => p.id === partnerId);
    if (partner) {
      partner.status = status;
      partner.applicationStatus = status;
      setStorage(KEYS.PARTNERS, partners);
      emit('partnersChanged', partners);
    }
  },

  getPartnerLocalTransactions(partnerId?: string): PartnerLocalTransaction[] {
    const txns = getStorage<PartnerLocalTransaction[]>(KEYS.PARTNER_LOCAL_TXNS, []);
    if (!partnerId) return txns;
    return txns.filter((t) => t.partnerId === partnerId);
  },

  processLocalPartnerTransaction(
    partnerId: string,
    customerId: string,
    eligiblePurchaseAmount: number,
    requestedCoins: number
  ): PartnerLocalTransaction {
    const partner = this.getPartners().find((p) => p.id === partnerId);
    if (!partner || partner.status !== 'approved') {
      throw new Error('Selected partner shop is not currently approved for MG Coin redemption.');
    }

    const coinAccount = this.getCoinAccount(customerId);

    // Enforce 50% system ceiling & partner specific cap
    const systemMaxCap = Math.floor(eligiblePurchaseAmount * 0.50);
    const partnerCapPercent = Math.min(50, partner.partnerRedemptionCapPercentage || 50);
    const partnerMaxCap = Math.floor(eligiblePurchaseAmount * (partnerCapPercent / 100));
    const effectiveCap = Math.min(systemMaxCap, partnerMaxCap);

    if (requestedCoins > effectiveCap) {
      throw new Error(`Redemption exceeds cap. Maximum permitted is ${effectiveCap} MG Coins (${partnerCapPercent}% cap).`);
    }

    if (requestedCoins > coinAccount.availableBalance) {
      throw new Error(`Insufficient coins. You requested ${requestedCoins} but have only ${coinAccount.availableBalance} available.`);
    }

    const netCashPaid = eligiblePurchaseAmount - requestedCoins;
    const commissionEarned = Math.floor(eligiblePurchaseAmount * (partner.commissionRate / 100));
    const settlementDue = eligiblePurchaseAmount - commissionEarned;
    const receiptNumber = `RCP-PTR-${Date.now().toString().slice(-6)}`;
    const txnId = `TXN-LOCAL-${Date.now()}`;

    // Deduct coins atomically
    const newBalance = coinAccount.availableBalance - requestedCoins;
    this.saveCoinAccount({
      ...coinAccount,
      availableBalance: newBalance,
      totalRedeemed: coinAccount.totalRedeemed + requestedCoins,
    });

    this.recordCoinTransaction({
      id: txnId,
      customerId,
      orderNumber: receiptNumber,
      type: 'debit',
      amount: requestedCoins,
      reason: `In-Store purchase at ${partner.shopName} (Receipt #${receiptNumber})`,
      timestamp: new Date().toISOString(),
      balanceAfter: newBalance,
      status: 'completed',
    });

    // Record local transaction
    const newTxn: PartnerLocalTransaction = {
      id: txnId,
      receiptNumber,
      partnerId: partner.id,
      partnerName: partner.shopName,
      customerId,
      customerName: 'Valued Customer',
      customerPhone: '',
      eligiblePurchaseAmount,
      coinsRedeemed: requestedCoins,
      netCashPaid,
      commissionRate: partner.commissionRate,
      partnerCommissionEarned: commissionEarned,
      partnerSettlementDue: settlementDue,
      status: 'completed',
      createdAt: new Date().toISOString(),
    };

    const allTxns = this.getPartnerLocalTransactions();
    allTxns.unshift(newTxn);
    setStorage(KEYS.PARTNER_LOCAL_TXNS, allTxns);

    // Update partner sales and settlement ledger
    partner.totalSales += eligiblePurchaseAmount;
    partner.totalOrders += 1;
    partner.totalCommissionPaid += commissionEarned;
    partner.unsettledAmount += settlementDue;
    this.savePartner(partner);

    emit('partnerLocalTransactionsChanged', allTxns);
    return newTxn;
  },

  // Coupons
  getCoupons(): Coupon[] {
    return getStorage<Coupon[]>(KEYS.COUPONS, [
      {
        code: 'WELCOME100',
        discountType: 'fixed',
        discountValue: 100,
        minOrderValue: 500,
        description: 'Flat ₹100 Off on your traditional feast order above ₹500',
        validUntil: '2026-12-31',
        active: true,
      },
      {
        code: 'PONGAL10',
        discountType: 'percentage',
        discountValue: 10,
        minOrderValue: 800,
        maxDiscount: 200,
        description: '10% Festive Discount on all Millet Products and Ghee',
        validUntil: '2026-12-31',
        active: true,
      },
      {
        code: 'HEALTHY50',
        discountType: 'fixed',
        discountValue: 50,
        minOrderValue: 300,
        description: '₹50 Off on healthy soaps and podi varieties',
        validUntil: '2026-12-31',
        active: true,
      },
    ]);
  },

  saveCoupon(coupon: Coupon): void {
    const coupons = this.getCoupons();
    const index = coupons.findIndex((c) => c.code === coupon.code);
    if (index >= 0) {
      coupons[index] = coupon;
    } else {
      coupons.push(coupon);
    }
    setStorage(KEYS.COUPONS, coupons);
    emit('couponsChanged', coupons);
  },

  deleteCoupon(code: string): void {
    const coupons = this.getCoupons().filter((c) => c.code !== code);
    setStorage(KEYS.COUPONS, coupons);
    emit('couponsChanged', coupons);
  },

  toggleCoupon(code: string): void {
    const coupons = this.getCoupons().map((c) => {
      if (c.code === code) {
        return { ...c, active: !c.active };
      }
      return c;
    });
    setStorage(KEYS.COUPONS, coupons);
    emit('couponsChanged', coupons);
  },

  // Referrals
  getReferralLevels(): ReferralLevelConfig[] {
    return getStorage<ReferralLevelConfig[]>(KEYS.REFERRAL_LEVELS, [
      { level: 1, title: 'Starter Promoter', minReferrals: 0, minTeamVolume: 0, rewardBonusCoins: 50, commissionPercentage: 2, badgeColor: '#10B981' },
      { level: 2, title: 'Bronze Associate', minReferrals: 6, minTeamVolume: 5000, rewardBonusCoins: 200, commissionPercentage: 3, badgeColor: '#CD7F32' },
      { level: 3, title: 'Silver Leader', minReferrals: 16, minTeamVolume: 15000, rewardBonusCoins: 500, commissionPercentage: 4, badgeColor: '#94A3B8' },
      { level: 4, title: 'Gold Director', minReferrals: 36, minTeamVolume: 40000, rewardBonusCoins: 1200, commissionPercentage: 5, badgeColor: '#F59E0B' },
      { level: 5, title: 'Platinum Champion', minReferrals: 76, minTeamVolume: 100000, rewardBonusCoins: 2500, commissionPercentage: 6, badgeColor: '#06B6D4' },
      { level: 6, title: 'Diamond Legend', minReferrals: 151, minTeamVolume: 250000, rewardBonusCoins: 5000, commissionPercentage: 7, badgeColor: '#8B5CF6' },
      { level: 7, title: 'Crown Ambassador', minReferrals: 301, minTeamVolume: 600000, rewardBonusCoins: 10000, commissionPercentage: 8, badgeColor: '#EC4899' },
    ]);
  },

  getReferralRecords(referrerId?: string): ReferralRecord[] {
    const records = getStorage<ReferralRecord[]>(KEYS.REFERRAL_RECORDS, [
      {
        id: 'ref-1',
        referrerId: 'user-cust-1',
        refereeId: 'ref-user-a',
        refereeName: 'Karthik Raja',
        refereePhone: '9443217890',
        registeredAt: '2026-02-01T10:00:00Z',
        hasPurchased: true,
        totalSpent: 1250,
        status: 'qualified',
        rewardCredited: true,
      },
      {
        id: 'ref-2',
        referrerId: 'user-cust-1',
        refereeId: 'ref-user-b',
        refereeName: 'Deepa V',
        refereePhone: '9840192837',
        registeredAt: '2026-02-14T15:30:00Z',
        hasPurchased: true,
        totalSpent: 850,
        status: 'qualified',
        rewardCredited: true,
      },
    ]);
    if (!referrerId) return records;
    return records.filter((r) => r.referrerId === referrerId);
  },

  addReferralRecord(record: ReferralRecord): void {
    const records = this.getReferralRecords();
    records.unshift(record);
    setStorage(KEYS.REFERRAL_RECORDS, records);
    emit('referralRecordsChanged', records);
  },

  // Audit Logs
  getAuditLogs(): AuditLog[] {
    return getStorage<AuditLog[]>(KEYS.AUDIT_LOGS, [
      {
        id: 'LOG-INIT',
        timestamp: '2026-01-10T09:00:00Z',
        actorRole: 'admin',
        actorName: 'System Bootstrap',
        action: 'BOOTSTRAP',
        details: 'Ecosystem initialized with 50% MG Coin redemption ceiling rule',
      },
    ]);
  },

  logAction(role: UserRole, actorName: string, action: string, details: string): void {
    const logs = this.getAuditLogs();
    logs.unshift({
      id: `LOG-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorRole: role,
      actorName,
      action,
      details,
    });
    setStorage(KEYS.AUDIT_LOGS, logs.slice(0, 100));
    emit('auditLogsChanged', logs);
  },

  // Authoritative Backend Database Synchronization
  async syncFromBackend(): Promise<void> {
    try {
      // 1. Products from backend database (Authoritative Live Catalog)
      const prodRes = await fetch('/api/products?includeArchived=true').catch(() => null);
      if (prodRes && prodRes.ok) {
        const data = await prodRes.json();
        if (data.products && Array.isArray(data.products) && data.products.length > 0) {
          setStorage(KEYS.PRODUCTS, data.products);
          emit('productsChanged', data.products);
        }
      }

      // 2. Categories from backend database (All Active & Inactive)
      const catRes = await fetch('/api/categories?includeInactive=true').catch(() => null);
      if (catRes && catRes.ok) {
        const data = await catRes.json();
        if (data.categories && Array.isArray(data.categories) && data.categories.length > 0) {
          setStorage(KEYS.CATEGORIES, data.categories);
          emit('categoriesChanged', data.categories);
        }
      }

      // 3. Banners from backend database
      const adminToken = this.getAdminToken();
      const banUrl = adminToken ? '/api/banners?all=true' : '/api/banners';
      const banRes = await fetch(banUrl).catch(() => null);
      if (banRes && banRes.ok) {
        const data = await banRes.json();
        if (data.banners && Array.isArray(data.banners) && data.banners.length > 0) {
          setStorage(KEYS.BANNERS, data.banners);
          emit('bannersChanged', data.banners);
        }
      }

      // Sync Store Payment Configuration
      await this.syncPaymentConfig();

      // 4. Customer Addresses from backend database
      const currentUser = this.getCurrentUser();
      if (currentUser && currentUser.id && !currentUser.isGuest) {
        try {
          const addrRes = await fetch(`/api/customer/addresses?customerId=${encodeURIComponent(currentUser.id)}&mobile=${encodeURIComponent(currentUser.mobile || '')}`).catch(() => null);
          if (addrRes && addrRes.ok) {
            const addrData = await addrRes.json();
            if (addrData.success && Array.isArray(addrData.addresses) && addrData.addresses.length > 0) {
              const updatedUser = { ...currentUser, addresses: addrData.addresses };
              setStorage(KEYS.CURRENT_USER, updatedUser);
              setStorage(PORTAL_KEYS.CUSTOMER_USER, updatedUser);
              emit('currentUserChanged', updatedUser);
            }
          }
        } catch (_) {}
      }

      // 0. Detect backend database reset epoch and purge stale browser localStorage caches immediately!
      const healthRes = await fetch('/api/health?_t=' + Date.now(), { cache: 'no-store' }).catch(() => null);
      if (healthRes && healthRes.ok) {
        const healthData = await healthRes.json().catch(() => null);
        const serverEpoch = healthData?.dbResetEpoch;
        if (serverEpoch) {
          const prevEpoch = localStorage.getItem('magizh_db_reset_epoch');
          if (prevEpoch && prevEpoch !== serverEpoch) {
            [
              KEYS.USERS,
              KEYS.ORDERS,
              KEYS.COIN_ACCOUNTS,
              KEYS.COIN_TRANSACTIONS,
              KEYS.MANUAL_COIN_REQUESTS,
              KEYS.REFERRAL_RECORDS,
              KEYS.AUDIT_LOGS,
              KEYS.CART,
              'magizh_unified_mg_status',
            ].forEach((k) => localStorage.removeItem(k));
            emit('ordersChanged', []);
          }
          localStorage.setItem('magizh_db_reset_epoch', serverEpoch);
        }
      }

      // 5. Orders from backend database (Authoritative replacement strictly by Customer ID / Member ID — NEVER by mobile!)
      const activeMemberId = String(
        (currentUser as any)?.memberId ||
        (/^MG\d{5}$/i.test(currentUser?.customerCode || '') ? currentUser.customerCode : '')
      ).trim().toUpperCase();
      const orderUrl = currentUser && currentUser.id && !currentUser.isGuest
        ? `/api/orders?customerId=${encodeURIComponent(currentUser.id)}${activeMemberId ? `&memberId=${encodeURIComponent(activeMemberId)}` : ''}`
        : (adminToken ? '/api/orders' : null);
      const ordRes = orderUrl ? await fetch(orderUrl, { cache: 'no-store' }).catch(() => null) : null;
      if (ordRes && ordRes.ok) {
        const data = await ordRes.json();
        if (data.orders && Array.isArray(data.orders)) {
          const sorted = [...data.orders].sort(
            (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          setStorage(KEYS.ORDERS, sorted);
          emit('ordersChanged', sorted);
        }
      }

      // 5. Coupons from backend database
      const coupRes = await fetch('/api/coupons').catch(() => null);
      if (coupRes && coupRes.ok) {
        const data = await coupRes.json();
        if (data.coupons && Array.isArray(data.coupons)) {
          setStorage(KEYS.COUPONS, data.coupons);
          emit('couponsChanged', data.coupons);
        }
      }

      // 6. Partners from backend database
      const ptrRes = await fetch('/api/partners').catch(() => null);
      if (ptrRes && ptrRes.ok) {
        const data = await ptrRes.json();
        if (data.partners && Array.isArray(data.partners)) {
          setStorage(KEYS.PARTNERS, data.partners);
          emit('partnersChanged', data.partners);
        }
      }
    } catch (err) {
      console.warn('[StorageService] Background sync error:', err);
    }
  },
};

// Auto-trigger background sync in browser environment
if (typeof window !== 'undefined') {
  setTimeout(() => {
    StorageService.syncFromBackend();
  }, 100);
}
