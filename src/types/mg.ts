// =========================================================================
// MAGIZH SHOPPING – MG MEMBERSHIP & LEVEL TRACKING SYSTEM TYPES
// =========================================================================

export interface UserProfile {
  id: string;
  member_id: string;
  memberId?: string;
  userId?: string;
  name: string;
  email: string;
  phone: string;
  role: 'USER' | 'ADMIN';
  sponsor_id: string | null;
  sponsor_name?: string;
  membership_status: 'REGISTERED' | 'PAYMENT_SUBMITTED' | 'ACTIVE' | 'REJECTED';
  membershipStatus?: 'REGISTERED' | 'PAYMENT_SUBMITTED' | 'ACTIVE' | 'REJECTED';
  membership_activated_at: string | null;
  mg_level: number;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  bank_holder_name?: string;
  bank_name?: string;
  bank_account_number?: string;
  bank_ifsc?: string;
  upi_id?: string;
  created_at: string;
}

export interface MemberWallet {
  memberId: string;
  shoppingCashBalance: number;
  mgCoinBalance: number;
  withdrawalCashBalance: number;
  lifetimeEarnings: number;
  updatedAt?: string;
}

export interface WalletTransaction {
  tx_id: number;
  member_id: string;
  wallet_type: 'SHOPPING_CASH' | 'MG_COIN' | 'WITHDRAWAL_CASH';
  type: 'CREDIT' | 'DEBIT';
  category: string;
  amount: number;
  balance_after: number;
  reference_id: string | null;
  description: string;
  created_at: string;
}

export interface MembershipLevel {
  level_number: number;
  name: string;
  upgrade_amount: number;
  required_qualifying_count: number;
  max_slots_per_member: number;
  incentive_amount_per_slot: number;
  total_level_incentive: number;
  referral_qualification_required: number;
  status: 'ACTIVE' | 'INACTIVE';
  created_at?: string;
  updated_at?: string;
}

export interface SeniorityQueueMember {
  queue_id: number;
  level_number: number;
  seniority_number: number;
  member_id: string;
  user_id: string;
  member_name?: string;
  member_phone?: string;
  active_slots_earned: number;
  is_active_head: number;
  queue_status: 'ACTIVE' | 'COMPLETED' | 'CLOSED';
  approval_timestamp: string;
}

export interface SenioritySlotItem {
  slot_id: number;
  level_number: number;
  slot_number: number;
  member_id: string;
  incentive_amount: number;
  eligibility_status: string;
  admin_review_status: string;
  payment_status: string;
  cash_payment_utr: string | null;
  created_at: string;
}

export interface MembershipApplication {
  id: number;
  application_code: string;
  user_id: string;
  member_id: string;
  member_name?: string;
  member_phone?: string;
  member_email?: string;
  sponsor_id: string | null;
  fee_amount: number;
  payment_method: string;
  payment_utr: string;
  payment_screenshot_url: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  admin_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface WithdrawalRequest {
  request_id: number;
  request_code: string;
  member_id: string;
  current_level: number;
  chosen_option: 'OPTION_A_UPGRADE' | 'OPTION_B_CLOSE';
  total_approved_incentive: number;
  next_level_upgrade_amount: number;
  requested_cash_withdrawal: number;
  bank_account_holder: string;
  bank_account_number: string;
  bank_ifsc: string;
  bank_name: string;
  upi_id: string;
  admin_review_status: string;
  cash_paid_status: 'UNPAID' | 'PAID';
  payment_reference_utr: string | null;
  payment_timestamp: string | null;
  admin_id: string | null;
  admin_remarks: string | null;
  created_at: string;
}

export interface ReferralSummary {
  memberId: string;
  directReferralsCount: number;
  activeDirectCount: number;
  totalNetworkCount: number;
  totalReferralEarnings: number;
  network: {
    1: Array<{ member_id: string; name: string; phone: string; membership_status: string; created_at: string }>;
    2: Array<{ member_id: string; name: string; phone: string; membership_status: string; created_at: string; sponsor_id: string }>;
    3: Array<{ member_id: string; name: string; phone: string; membership_status: string; created_at: string; sponsor_id: string }>;
    4: Array<{ member_id: string; name: string; phone: string; membership_status: string; created_at: string; sponsor_id: string }>;
  };
  threeReferralRequirement: {
    required: number;
    completed: number;
    percent: number;
    status: 'QUALIFIED' | 'IN_PROGRESS';
    isBlocking: boolean;
  };
}

export interface SolvencyOverview {
  grossSales: number;
  cogs: number;
  grossProfit: number;
  opex: number;
  netProfit: number;
  salesIncentiveBudgetPool: number;
  totalReferralsPaid: number;
  totalSeniorityPaid: number;
  totalDisbursed: number;
  remainingBuffer: number;
  isSolvent: boolean;
  solvencyRatioPercent: number;
}

export interface PaymentConfig {
  primary_account?: '1' | '2';
  bank_name: string;
  account_holder_name: string;
  account_number: string;
  ifsc_code: string;
  branch: string;
  upi_id: string;
  qr_code_url: string;
  bank_name_1?: string;
  account_holder_name_1?: string;
  account_number_1?: string;
  ifsc_code_1?: string;
  branch_1?: string;
  upi_id_1?: string;
  qr_code_url_1?: string;
  bank_name_2?: string;
  account_holder_name_2?: string;
  account_number_2?: string;
  ifsc_code_2?: string;
  branch_2?: string;
  upi_id_2?: string;
  qr_code_url_2?: string;
  phonepe_upi_id?: string;
  phonepe_qr_url?: string;
  phonepe_merchant_name?: string;
}

export interface IncomeDisplaySummary {
  isDisplayOnly: boolean;
  levelIncentiveIncome: number;
  referralIncome: number;
  totalIncomeDisplay: number;
  referralMinWithdrawal: number;
  referralWithdrawalEligible: boolean;
  levelWithdrawalEligible: boolean;
  currentLevel: number;
  currentLevelEligibility?: {
    levelNumber: number;
    requiredSlots: number;
    completedSlots: number;
    isSlotsCompleted: boolean;
    requiredReferrals: number;
    completedReferrals: number;
    isReferralsCompleted: boolean;
    isEligible: boolean;
    reason?: string;
  } | null;
}

export interface MemberBankAccount {
  account_slot: 1 | 2;
  account_holder_name: string;
  bank_name: string;
  account_number_masked: string;
  account_number: string;
  ifsc_code: string;
  upi_id: string;
  is_primary: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export interface MemberBankAuditEntry {
  audit_id: number;
  member_id: string;
  account_slot: number;
  action_type: 'CREATED' | 'UPDATED' | 'PRIMARY_CHANGED';
  previous_details: any;
  new_details: any;
  changed_by: string;
  created_at: string;
}

export interface AdminFullMemberDetails {
  profile: {
    id: string;
    member_id: string;
    full_name: string;
    mobile_number: string;
    email_address: string;
    membership_status: string;
    membership_activation_date: string | null;
    mg_level: number;
    referral_id: string;
    sponsor_member_id: string | null;
    sponsor_name: string | null;
    referral_link: string;
    address: {
      line1: string;
      line2: string;
      city: string;
      state: string;
      pincode: string;
      formatted: string;
    };
    registration_date: string;
  };
  bankAccounts: MemberBankAccount[];
  primaryBankAccount: MemberBankAccount | null;
  canViewFullAccountNumber: boolean;
  bankAuditHistory: MemberBankAuditEntry[];
}
