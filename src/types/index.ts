// Core Domain Types for Magizh Shopping and MG Coin Ecosystem

export type UserRole = 'customer' | 'partner' | 'sales' | 'admin';

export type AddressType = 'Home' | 'Work' | 'Other';

export interface Address {
  id: string;
  name: string;
  phone: string;
  addressLine: string;
  doorNo?: string;
  street?: string;
  area?: string;
  postOffice?: string;
  city?: string;
  district: string;
  pinCode: string;
  state: string;
  isDefault: boolean;
  landmark?: string;
  addressType?: AddressType;
}

export interface User {
  id: string;
  mobile: string;
  name: string;
  email: string; // Registered email address
  passwordHash?: string; // Hashed password
  role: UserRole;
  customerCode: string; // e.g. MAG-CUST-84920
  memberId?: string; // e.g. MC63171
  referralCode: string; // e.g. MAG-REF-771
  referredBy?: string;
  addresses: Address[];
  createdAt: string;
  status: 'active' | 'suspended';
  profilePhoto?: string;
  emailVerified?: boolean;
  isGuest?: boolean;
}

export interface ProductImage {
  id: string;
  filename: string;
  url: string;
  dataBase64?: string;
  mimeType?: string;
  sizeBytes?: number;
  title?: string;
  assignedProductId?: string;
  assignedCategoryId?: string;
  isPrimary?: boolean;
  sortOrder?: number;
  createdAt: string;
}

export interface PasswordResetRecord {
  email: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
  cooldownUntil: number;
  createdAt: string;
}

export interface WeightVariant {
  weight: string; // e.g. '250g', '500g', '1kg'
  price: number;
  originalPrice: number;
  stock: number;
  sku: string;
  isComingSoon?: boolean; // Variant-specific coming soon flag
}

export type ProductCategory = 
  | 'Traditional Millet Products'
  | 'Podi Varieties'
  | 'Thokku and Pickles'
  | 'Millet Snacks and Sweets'
  | 'Natural Soaps'
  | 'Healthy Food Products';

export interface CategoryInfo {
  id: string;
  name: string;
  tamilName: string;
  icon: string;
  color: string;
  active: boolean;
}

export interface Product {
  id: string;
  name: string;
  tamilName?: string;
  category: ProductCategory;
  description: string;
  benefits?: string[];
  ingredients?: string[];
  netWeight?: string;
  sku?: string;
  barcode?: string;
  origin?: string;
  images: string[]; // Up to 3 images per product
  rating: number;
  reviewsCount: number;
  variants: WeightVariant[];
  status: 'active' | 'archived' | 'coming_soon'; // Coming soon items are visible but non-purchasable
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  isTodayOffer?: boolean;
  isPremium?: boolean;
  mgRewardPercentage?: number; // Configurable product-specific reward % (defaults to global rule)
  mgCoinRedemptionPercentage?: number; // Configurable product-specific coin redemption cap % (e.g. 10%, 30%, 50%)
  partnerShopId?: string; // If sold by a specific partner shop
}

export interface PromotionalBanner {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  linkUrl?: string;
  tag: string;
  active: boolean;
  startDate?: string;
  endDate?: string;
  orderIndex?: number;
}

export interface CartItem {
  productId: string;
  variantWeight: string;
  quantity: number;
  price: number;
  originalPrice: number;
  name: string;
  image: string;
  category: ProductCategory;
}

export interface Coupon {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderValue: number;
  maxDiscount?: number;
  description: string;
  validUntil: string;
  active: boolean;
}

export type OrderStatus =
  | 'Pending Payment'
  | 'Confirmed'
  | 'Processing'
  | 'Packed'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Completed'
  | 'Cancelled'
  | 'Refund Pending'
  | 'Refunded';

export type PaymentMethod = 'UPI' | 'Card' | 'NetBanking' | 'Cash on Delivery';

export type PaymentStatus = 'Pending' | 'Paid' | 'Failed' | 'Refunded' | 'PAYMENT_PENDING';

export interface OrderItem {
  productId: string;
  name: string;
  variantWeight: string;
  price: number;
  quantity: number;
  total: number;
  image: string;
}

export interface OrderTimeline {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface ProductCoinRedemption {
  productId: string;
  productName: string;
  itemSubtotal: number;
  percentage: number;
  maxCoins: number;
  coinsRedeemed: number;
}

export interface Order {
  id: string;
  orderNumber: string; // e.g. MAG-2026-94817
  customerId: string;
  memberId?: string; // Canonical MG Member ID (e.g. MG27221) — always separate from orderNumber!
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  shippingAddress: Address;
  merchandiseSubtotal: number;
  couponCode?: string;
  couponDiscount: number;
  eligibleMerchandiseAmount: number; // Amount eligible for MG Coin redemption
  coinsRedeemed: number; // 1 MG Coin = ₹1 (Max 50% of eligible merchandise)
  coinDiscountAmount: number; // Value in INR = coinsRedeemed
  deliveryCharge: number;
  taxAmount: number;
  finalPayableAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  rewardCoinsEarned: number; // Coins rewarded on completion
  rewardCoinsCredited: boolean;
  paymentUtr?: string;
  upiTransactionRef?: string;
  createdAt: string;
  updatedAt: string;
  timeline: OrderTimeline[];
  productCoinRedemptions?: ProductCoinRedemption[];
  shoppingCashUsed?: number;
  centralWithdrawalUsed?: number;
  centralUsageId?: string;
  sponsorRewardCredited?: boolean;
  partnerId?: string;
}

export interface MgCoinTransaction {
  id: string;
  customerId: string;
  orderId?: string;
  orderNumber?: string;
  type: 'credit' | 'debit' | 'reversal' | 'pending' | 'manual_credit' | 'referral_bonus' | 'partner_local_redemption';
  amount: number;
  reason: string;
  timestamp: string;
  balanceAfter: number;
  status: 'completed' | 'pending' | 'reversed';
  referenceId?: string;
}

export interface MgCoinAccount {
  customerId: string;
  availableBalance: number;
  totalEarned: number;
  totalRedeemed: number;
  pendingBalance: number;
  reversedBalance: number;
}

export interface CoinRuleConfig {
  coinToInrRate: number; // 1 MG Coin = ₹1
  maxRedemptionCapPercentage: number; // Default 50%
  earningPercentage: number; // Default 5% or 10%
  minQualifyingOrderAmount: number; // Min amount to earn coins
  maxRewardPerOrder: number; // Max reward coins per single order
  expiryDays: number; // Expiry in days (e.g. 365)
  referralRewardCoins: number; // Coins for successful referral qualification
  enablePartnerBonus: boolean;
}

export interface ManualCoinRequest {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  mgMemberRefId?: string; // Manual reference only for Magizh admin verification
  coins: number;
  approvedAmount?: number;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  adminId?: string;
  adminNotes?: string;
  previousBalance?: number;
  newBalance?: number;
  resolvedAt?: string;
}

export interface PartnerShop {
  id: string;
  ownerName: string;
  shopName: string;
  mobile: string;
  email: string;
  partnerCode: string; // e.g. MAG-PTR-104
  district: string;
  city?: string;
  pinCode: string;
  address: string;
  merchantUpiId?: string;
  gstNumber?: string;
  documents?: string[];
  status: 'pending' | 'approved' | 'suspended' | 'rejected' | 'archived';
  applicationStatus?: 'pending' | 'approved' | 'rejected' | 'suspended' | 'archived';
  isVisible?: boolean;
  archivedAt?: string | null;
  archivedBy?: string | null;
  archiveReason?: string | null;
  protectedReferences?: {
    total: number;
    bills: number;
    localTransactions: number;
    receivableEntries: number;
    withdrawals: number;
    orders: number;
    centralUsage: number;
  };
  canPermanentlyDelete?: boolean;
  rejectionReason?: string;
  commissionRate: number; // e.g. 8%
  specialCoinBonusMultiplier: number; // e.g. 1.5x
  partnerRedemptionCapPercentage: number; // Partner-specific coin redemption cap (default 50%, max 50%)
  partnerOfferStartDate?: string;
  partnerOfferEndDate?: string;
  partnerEligibilityRules?: string;
  createdAt: string;
  totalSales: number;
  totalOrders: number;
  totalCommissionPaid: number;
  unsettledAmount: number;
  storeCategory?: string;
  storeImages?: string[];
  bankAccountHolder?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
  fssaiNumber?: string;
  fssaiCertificateUrl?: string;
  verificationNotes?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export type PartnerBillStatus =
  | 'PENDING_CUSTOMER_APPROVAL'
  | 'AWAITING_CUSTOMER_CONFIRMATION'
  | 'CUSTOMER_SELECTED_CASH'
  | 'CUSTOMER_SELECTED_UPI'
  | 'PAYMENT_CONFIRMED_BY_CUSTOMER'
  | 'PENDING_PARTNER_VERIFICATION'
  | 'PENDING_ADMIN_APPROVAL'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export interface PartnerBill {
  id: string;
  billNumber: string;
  partnerId: string;
  partnerName: string;
  merchantUpiId?: string;
  customerId: string;
  memberId?: string;
  customerName: string;
  customerPhone: string;
  billAmount: number;
  originalBillAmount?: number;
  coinsToRedeem: number;
  discountAmount?: number;
  centralWithdrawalUsed?: number;
  centralUsageId?: string;
  customerAvailableMgCoins?: number;
  partnerRedemptionCapPercentage?: number;
  maxCapCoins?: number;
  maxRedeemableCoins?: number;
  centralWithdrawalAvailable?: number;
  payableAmount: number;
  itemsSummary?: string;
  paymentMethod?: string;
  customerPaymentChoice?: string;
  utrNumber?: string;
  customerConfirmedAt?: string;
  partnerRewardCoins?: number;
  status: PartnerBillStatus;
  rejectionReason?: string;
  customerApprovedAt?: string;
  partnerReceivedAt?: string;
  adminDecisionAt?: string;
  adminDecisionBy?: string;
  adminNotes?: string;
  receiptNumber?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CoinNotification {
  id: string;
  customerId: string;
  type: 'credit' | 'redemption';
  coins: number;
  previousBalance: number;
  newBalance: number;
  title: string;
  message: string;
  isViewed: boolean;
  createdAt: string;
  viewedAt?: string;
}

export interface PartnerLocalTransaction {
  id: string;
  receiptNumber: string; // e.g. RCP-PTR-89210
  partnerId: string;
  partnerName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  eligiblePurchaseAmount: number;
  coinsRedeemed: number; // Up to 50% system ceiling & partner cap
  netCashPaid: number;
  commissionRate: number; // e.g. 8%
  partnerCommissionEarned: number;
  partnerSettlementDue: number; // eligiblePurchaseAmount - commission
  status: 'completed' | 'cancelled' | 'reversed';
  createdAt: string;
  notes?: string;
}

export interface PartnerInventoryItem {
  id: string;
  partnerId: string;
  productId: string;
  productName: string;
  weightVariant: string;
  partnerStock: number;
  allocatedPrice: number;
  lastUpdated: string;
}

export interface ReferralLevelConfig {
  level: number; // 1 to 7
  title: string;
  minReferrals: number;
  minTeamVolume: number;
  rewardBonusCoins: number;
  commissionPercentage: number;
  badgeColor: string;
}

export interface ReferralRecord {
  id: string;
  referrerId: string;
  refereeId: string;
  refereeName: string;
  refereePhone: string;
  registeredAt: string;
  hasPurchased: boolean;
  totalSpent: number;
  status: 'pending' | 'qualified';
  rewardCredited: boolean;
}

export interface ReferralProfile {
  userId: string;
  referralCode: string;
  currentLevel: number;
  totalReferrals: number;
  activeReferrals: number;
  qualifiedReferrals: number;
  totalTeamVolume: number;
  totalReferralCoinsEarned: number;
  levelUpgradeHistory: {
    level: number;
    title: string;
    unlockedAt: string;
  }[];
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  actorName: string;
  action: string;
  details: string;
  ipAddress?: string;
}

// Unified User Portal & Three-Wallet System Types
export interface MembershipPaymentConfig {
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  upiId: string;
  qrCodeImage?: string;
  qrCodeUrl?: string;
  branch?: string;
  joiningFee?: number;
  directCommissionPercentage?: number;
  shoppingCashSponsorPercentage?: number;
  rewardCoinSponsorPercentage?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface MembershipApplication {
  id: string;
  userId: string;
  memberId: string;
  name: string;
  mobile: string;
  email: string;
  sponsorId?: string;
  sponsorName?: string;
  planName?: string;
  joiningAmount?: number;
  shoppingCashCredit?: number;
  rewardCoinsCredit?: number;
  membershipFee?: number;
  amount?: number;
  directCommissionAmount?: number;
  paymentMethod?: string;
  paymentMode?: string;
  utrNumber?: string;
  paymentDate?: string;
  paymentScreenshot?: string;
  paymentProofUrl?: string;
  status: 'PENDING_APPROVAL' | 'ACTIVE' | 'REJECTED' | 'PENDING';
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  mgActivated?: boolean;
  commissionPaid?: boolean;
  createdAt: string;
}

export interface ShoppingCashWallet {
  availableBalance: number;
  totalCredited: number;
  totalSpent: number;
}

export interface RewardCoinWallet {
  availableCoins: number;
  totalEarned: number;
  totalRedeemed: number;
}

export interface WithdrawalCashWallet {
  availableBalance: number;
  totalCommissionEarned: number;
  totalWithdrawn: number;
  pendingWithdrawal: number;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  accountHolderName?: string;
  upiId?: string;
}

export interface UnifiedWalletTransaction {
  id: string;
  userId: string;
  memberId: string;
  walletType: 'SHOPPING_CASH' | 'REWARD_COIN' | 'WITHDRAWAL_CASH';
  type: 'CREDIT' | 'DEBIT';
  amount: number;
  balanceAfter: number;
  category: string;
  referenceId?: string;
  description: string;
  createdAt: string;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  memberId: string;
  amount: number;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  accountHolderName: string;
  upiId?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface UnifiedWalletOverview {
  userId: string;
  memberId: string;
  name: string;
  mobile: string;
  email: string;
  membershipStatus: string;
  wallets: {
    shoppingCash: ShoppingCashWallet;
    rewardCoins: RewardCoinWallet;
    withdrawalCash: WithdrawalCashWallet;
  };
  referralStats: {
    directReferralsCount: number;
    totalCommissionEarned: number;
  };
  membershipApplication?: MembershipApplication | null;
}
