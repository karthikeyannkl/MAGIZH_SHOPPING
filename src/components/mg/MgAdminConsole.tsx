import React, { useState, useEffect } from 'react';

import {
  LayoutDashboard,
  Crown,
  Users,
  TrendingUp,
  CreditCard,
  Layers,
  PieChart,
  Coins,
  History,
  Settings,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Search,
  Check,
  X,
  Plus,
  Edit,
  DollarSign,
  ShieldCheck,
  Building,
  Menu,
  Clock,
  Eye,
  EyeOff,
  Lock,
  Copy,
  ExternalLink,
  Upload,
  Image as ImageIcon
} from 'lucide-react';
import { StorageService } from '../../services/storage';
import { MgAdminPlanManager } from './MgAdminPlanManager';
import { MgAdminEmailManager, MgAdminFiveLevelReferralPanel } from './MgAdminEmailAndFiveLevelManager';
import {
  MembershipApplication,
  WithdrawalRequest,
  MembershipLevel,
  SolvencyOverview,
  PaymentConfig,
  UserProfile,
  AdminFullMemberDetails
} from '../../types/mg';

export type MgAdminSubTab =
  | 'dashboard'
  | 'plans'
  | 'approvals'
  | 'members'
  | 'leveltracking'
  | 'payouts'
  | 'levels'
  | 'referrals'
  | 'incentives'
  | 'solvency'
  | 'wallets'
  | 'email'
  | 'audit'
  | 'settings';

interface MgAdminConsoleProps {
  activeSection?: string;
  onSelectSection?: (tab: any) => void;
}

const mapSidebarSectionToSubTab = (section?: string): MgAdminSubTab => {
  switch (section) {
    case 'mg_dashboard':
    case 'membership':
      return 'dashboard';
    case 'mg_plans':
      return 'plans';
    case 'mg_approvals':
      return 'approvals';
    case 'mg_members':
      return 'members';
    case 'mg_referrals':
      return 'referrals';
    case 'mg_levels':
      return 'levels';
    case 'mg_seniority':
    case 'leveltracking':
      return 'leveltracking';
    case 'mg_incentives':
      return 'incentives';
    case 'mg_wallets':
      return 'wallets';
    case 'mg_withdrawals':
      return 'payouts';
    case 'mg_bank_details':
      return 'settings';
    case 'mg_email_settings':
      return 'email';
    case 'mg_reports_settings':
      return 'solvency';
    default:
      return 'dashboard';
  }
};

const SECTION_LABELS: Record<MgAdminSubTab, string> = {
  dashboard: 'MG Dashboard',
  plans: 'Plan Management (Multi-Plan)',
  approvals: 'Membership Approvals',
  members: 'Member Management',
  referrals: 'Referral Management',
  levels: 'Level Management',
  leveltracking: 'Seniority & Slot Tracking',
  incentives: 'Incentive & Commission Management',
  wallets: 'Wallet Management',
  payouts: 'Withdrawal Management',
  settings: 'Bank Details & Payment QR',
  email: 'Transactional Email Settings & Logs',
  solvency: 'Reports & Settings',
  audit: 'Audit History',
};

export const MgAdminConsole: React.FC<MgAdminConsoleProps> = ({ activeSection, onSelectSection }) => {
  const adminUser = StorageService.getAdminUser();
  const [activeTab, setActiveTab] = useState<MgAdminSubTab>(() => mapSidebarSectionToSubTab(activeSection));

  useEffect(() => {
    if (activeSection) {
      setActiveTab(mapSidebarSectionToSubTab(activeSection));
    }
  }, [activeSection]);

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Stats
  const [stats, setStats] = useState<any>(null);
  const [applications, setApplications] = useState<MembershipApplication[]>([]);
  const [appFilter, setAppFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [levels, setLevels] = useState<MembershipLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [queueMembers, setQueueMembers] = useState<any[]>([]);
  const [queueSlots, setQueueSlots] = useState<any[]>([]);
  const [solvency, setSolvency] = useState<SolvencyOverview | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);

  // Modals
  const [approvalModalApp, setApprovalModalApp] = useState<MembershipApplication | null>(null);
  const [isApprovingApp, setIsApprovingApp] = useState(false);

  // Full Member Details & Bank Details Modal (Correction 2)
  const [selectedMemberDetails, setSelectedMemberDetails] = useState<AdminFullMemberDetails | null>(null);
  const [isLoadingMemberDetails, setIsLoadingMemberDetails] = useState(false);
  const [memberDetailsError, setMemberDetailsError] = useState<string | null>(null);
  const [revealFullAccountNo, setRevealFullAccountNo] = useState(false);

  const [payoutModalReq, setPayoutModalReq] = useState<WithdrawalRequest | null>(null);
  const [payoutReviewDetails, setPayoutReviewDetails] = useState<any | null>(null);
  const [isLoadingPayoutReview, setIsLoadingPayoutReview] = useState(false);
  const [revealPayoutAccountNo, setRevealPayoutAccountNo] = useState(false);
  const [payoutUtr, setPayoutUtr] = useState('');
  const [payoutRemarks, setPayoutRemarks] = useState('');
  const [isSubmittingPayout, setIsSubmittingPayout] = useState(false);

  const [editingLevel, setEditingLevel] = useState<MembershipLevel | null>(null);
  const [isAddingLevel, setIsAddingLevel] = useState(false);
  const [levelFormData, setLevelFormData] = useState({
    level_number: 8,
    name: 'Level 8',
    upgrade_amount: 100000,
    required_qualifying_count: 5,
    max_slots_per_member: 5,
    incentive_amount_per_slot: 40000,
    referral_qualification_required: 3,
    reason: ''
  });

  // Wallet adjustment verified member search
  const [searchMemberInput, setSearchMemberInput] = useState('');
  const [verifiedMember, setVerifiedMember] = useState<any | null>(null);
  const [isSearchingMember, setIsSearchingMember] = useState(false);
  const [searchMemberError, setSearchMemberError] = useState<string | null>(null);

  // 7th Menu: Referral Network & Tracking states
  const [referralSubmenu, setReferralSubmenu] = useState<
    'members' | 'sponsors' | 'counts' | 'income' | 'levelreport' | 'pendingapproved' | 'search'
  >('members');
  const [refOverview, setRefOverview] = useState<any>(null);
  const [refMembers, setRefMembers] = useState<any[]>([]);
  const [refSponsors, setRefSponsors] = useState<any[]>([]);
  const [refIncomeLedger, setRefIncomeLedger] = useState<any[]>([]);
  const [refLevelReport, setRefLevelReport] = useState<any[]>([]);
  const [refPendingApproved, setRefPendingApproved] = useState<{ pending: any[]; approved: any[] }>({ pending: [], approved: [] });
  const [refTreeQuery, setRefTreeQuery] = useState('');
  const [refTreeResult, setRefTreeResult] = useState<any | null>(null);
  const [isSearchingTree, setIsSearchingTree] = useState(false);
  const [isRefLoading, setIsRefLoading] = useState(false);
  const [adjMemberId, setAdjMemberId] = useState('');
  const [adjWalletType, setAdjWalletType] = useState<'SHOPPING_CASH' | 'MG_COIN' | 'WITHDRAWAL_CASH'>('MG_COIN');
  const [adjType, setAdjType] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDescription, setAdjDescription] = useState('');

  // Incentive / Configurable Commission Settings State (Section A + Section B)
  const [commissionConfigs, setCommissionConfigs] = useState<any[]>([]);
  const [commissionAuditLogs, setCommissionAuditLogs] = useState<any[]>([]);
  const [commissionLedger, setCommissionLedger] = useState<any[]>([]);
  const [commissionReason, setCommissionReason] = useState('');
  const [isSavingCommission, setIsSavingCommission] = useState<string | null>(null);
  const [bankLookupQuery, setBankLookupQuery] = useState('');

  const getAdminAuthHeaders = (): Record<string, string> => {
    return {
      'Content-Type': 'application/json',
      ...StorageService.getAdminAuthHeaders(),
      'x-admin-id': adminUser?.name || 'Admin',
    };
  };

  const handleOpenMemberDetails = async (memberId: string) => {
    setIsLoadingMemberDetails(true);
    setMemberDetailsError(null);
    setSelectedMemberDetails(null);
    setRevealFullAccountNo(false);
    try {
      const res = await fetch(`/api/mg/admin/members/${encodeURIComponent(memberId)}/details`, {
        headers: getAdminAuthHeaders()
      });
      const data = await res.json();
      if (data.success && data.details) {
        setSelectedMemberDetails(data.details);
      } else {
        setMemberDetailsError(data.error || 'Failed to load member details. Please re-login as authorized Admin.');
        setStatusMessage({ text: data.error || 'Unauthorized or failed to load member details.', type: 'error' });
      }
    } catch (err: any) {
      setMemberDetailsError(err.message || 'Network error loading member details.');
    } finally {
      setIsLoadingMemberDetails(false);
    }
  };

  const handleOpenPayoutReviewModal = async (w: WithdrawalRequest) => {
    setPayoutModalReq(w);
    setPayoutUtr('');
    setPayoutRemarks('');
    setPayoutReviewDetails(null);
    setRevealPayoutAccountNo(false);
    setIsLoadingPayoutReview(true);
    try {
      const res = await fetch(`/api/mg/admin/withdrawals/${encodeURIComponent(w.request_code)}/review`, {
        headers: getAdminAuthHeaders()
      });
      const data = await res.json();
      if (data.success) {
        setPayoutReviewDetails(data);
      }
    } catch (err) {
      console.error('Failed to load withdrawal review bank details:', err);
    } finally {
      setIsLoadingPayoutReview(false);
    }
  };

  const handleSelectTab = (tab: MgAdminSubTab) => {
    setActiveTab(tab);
    if (onSelectSection) {
      const reverseMap: Partial<Record<MgAdminSubTab, string>> = {
        dashboard: 'mg_dashboard',
        approvals: 'mg_approvals',
        members: 'mg_members',
        referrals: 'mg_referrals',
        levels: 'mg_levels',
        leveltracking: 'mg_seniority',
        incentives: 'mg_incentives',
        wallets: 'mg_wallets',
        payouts: 'mg_withdrawals',
        settings: 'mg_bank_details',
        solvency: 'mg_reports_settings',
        audit: 'mg_reports_settings',
      };
      const target = reverseMap[tab];
      if (target) onSelectSection(target);
    }
  };

  const fetchCommissionData = async () => {
    try {
      const headers = getAdminAuthHeaders();
      const [cfgRes, audRes, ledRes] = await Promise.all([
        fetch('/api/mg/admin/commissions/config', { headers }),
        fetch('/api/mg/admin/commissions/audit?limit=30', { headers }),
        fetch('/api/mg/admin/commissions/ledger?limit=50', { headers }),
      ]);
      const [cfgData, audData, ledData] = await Promise.all([cfgRes.json(), audRes.json(), ledRes.json()]);
      if (cfgData.success) setCommissionConfigs(cfgData.configs || []);
      if (audData.success) setCommissionAuditLogs(audData.logs || []);
      if (ledData.success) setCommissionLedger(ledData.ledger || []);
    } catch (err) {
      console.error('Failed to load commission configs:', err);
    }
  };

  const handleSaveCommissionConfig = async (cfg: any) => {
    setIsSavingCommission(cfg.config_type);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/mg/admin/commissions/config/${encodeURIComponent(cfg.config_type)}`, {
        method: 'PUT',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          l1_percent: Number(cfg.l1_percent),
          l2_percent: Number(cfg.l2_percent),
          l3_percent: Number(cfg.l3_percent),
          l4_percent: Number(cfg.l4_percent),
          l1_enabled: Boolean(cfg.l1_enabled),
          l2_enabled: Boolean(cfg.l2_enabled),
          l3_enabled: Boolean(cfg.l3_enabled),
          l4_enabled: Boolean(cfg.l4_enabled),
          policy_approved: Boolean(cfg.policy_approved),
          calculation_base_policy: cfg.calculation_base_policy,
          calculation_base_description: cfg.calculation_base_description,
          reason: commissionReason.trim() || 'Admin Commission Configuration Update',
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage({
          text: `${cfg.display_name || cfg.config_type} saved & audited. Historical transactions retain original rates.`,
          type: 'success',
        });
        setCommissionReason('');
        fetchCommissionData();
      } else {
        setStatusMessage({ text: data.error || 'Failed to update commission config.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Network error saving commission settings.', type: 'error' });
    } finally {
      setIsSavingCommission(null);
    }
  };

  const fetchDashboardStats = async () => {
    try {
      const res = await fetch('/api/mg/admin/dashboard-stats', { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success && data.stats) {
        setStats(data.stats);
        if (data.stats.solvency) setSolvency(data.stats.solvency);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchApplications = async () => {
    try {
      const res = await fetch(`/api/mg/admin/applications?status=${appFilter}`, { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success) setApplications(data.applications || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchMembers = async () => {
    try {
      const res = await fetch('/api/mg/admin/members', { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success) setMembers(data.members || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchWithdrawals = async () => {
    try {
      const res = await fetch('/api/mg/admin/withdrawals', { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success) setWithdrawals(data.requests || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchLevels = async () => {
    try {
      const res = await fetch('/api/mg/seniority/levels', { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success) setLevels(data.levels || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchQueueData = async (lvl: number) => {
    try {
      const res = await fetch(`/api/mg/admin/queue/${lvl}`, { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success) {
        setQueueMembers(data.queue || []);
        setQueueSlots(data.slots || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAuditLogs = async () => {
    try {
      const res = await fetch('/api/mg/admin/audit-logs', { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success) setAuditLogs(data.logs || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchPaymentConfig = async () => {
    try {
      const res = await fetch('/api/mg/admin/payment-config', { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success && data.config) setPaymentConfig(data.config);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchReferralData = async () => {
    setIsRefLoading(true);
    try {
      const [ovRes, memRes, spRes, incRes, lvlRes, paRes] = await Promise.all([
        fetch('/api/mg/admin/referrals/overview', { headers: getAdminAuthHeaders() }).then(r => r.json()),
        fetch('/api/mg/admin/referrals/members', { headers: getAdminAuthHeaders() }).then(r => r.json()),
        fetch('/api/mg/admin/referrals/sponsors', { headers: getAdminAuthHeaders() }).then(r => r.json()),
        fetch('/api/mg/admin/referrals/income-ledger', { headers: getAdminAuthHeaders() }).then(r => r.json()),
        fetch('/api/mg/admin/referrals/level-report', { headers: getAdminAuthHeaders() }).then(r => r.json()),
        fetch('/api/mg/admin/referrals/pending-vs-approved', { headers: getAdminAuthHeaders() }).then(r => r.json())
      ]);
      if (ovRes.success) setRefOverview(ovRes.stats);
      if (memRes.success) setRefMembers(memRes.members || []);
      if (spRes.success) setRefSponsors(spRes.sponsors || []);
      if (incRes.success) setRefIncomeLedger(incRes.ledger || []);
      if (lvlRes.success) setRefLevelReport(lvlRes.report || []);
      if (paRes.success) setRefPendingApproved({ pending: paRes.pending || [], approved: paRes.approved || [] });
    } catch (err) {
      console.error('Failed to load referral report data:', err);
    } finally {
      setIsRefLoading(false);
    }
  };

  const handleVerifyMember = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchMemberInput.trim()) {
      setSearchMemberError('Please enter a Member ID');
      return;
    }
    setIsSearchingMember(true);
    setSearchMemberError(null);
    setVerifiedMember(null);
    try {
      const res = await fetch(`/api/mg/user/verify-for-adjustment/${encodeURIComponent(searchMemberInput.trim().toUpperCase())}`, { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success && data.member) {
        setVerifiedMember(data.member);
        setAdjMemberId(data.member.memberId);
      } else {
        setSearchMemberError(data.error || 'Member Not Found');
      }
    } catch (err: any) {
      setSearchMemberError(err.message || 'Error searching member');
    } finally {
      setIsSearchingMember(false);
    }
  };

  const handleSearchTree = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refTreeQuery.trim()) return;
    setIsSearchingTree(true);
    setRefTreeResult(null);
    try {
      const res = await fetch(`/api/mg/admin/referrals/search/${encodeURIComponent(refTreeQuery.trim().toUpperCase())}`, { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success && data.result) {
        setRefTreeResult(data.result);
      } else {
        setStatusMessage({ text: data.error || 'Member not found in referral genealogy.', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Search failed', type: 'error' });
    } finally {
      setIsSearchingTree(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();
    fetchLevels();
    fetchApplications();
    fetchWithdrawals();
    fetchPaymentConfig();
  }, []);

  useEffect(() => {
    if (activeTab === 'dashboard') fetchDashboardStats();
    else if (activeTab === 'approvals') fetchApplications();
    else if (activeTab === 'members') fetchMembers();
    else if (activeTab === 'leveltracking') fetchQueueData(selectedLevel);
    else if (activeTab === 'payouts') fetchWithdrawals();
    else if (activeTab === 'levels') fetchLevels();
    else if (activeTab === 'referrals') fetchReferralData();
    else if (activeTab === 'incentives') fetchCommissionData();
    else if (activeTab === 'solvency') {
      fetchDashboardStats();
      fetchAuditLogs();
    } else if (activeTab === 'audit') fetchAuditLogs();
    else if (activeTab === 'settings') {
      fetchPaymentConfig();
      fetchMembers();
    }
  }, [activeTab, selectedLevel, appFilter]);

  // Actions
  const handleConfirmApproveApp = async () => {
    if (!approvalModalApp || isApprovingApp) return;
    setIsApprovingApp(true);
    try {
      const res = await fetch(`/api/mg/admin/applications/${approvalModalApp.id}/approve`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({ notes: 'Verified payment screenshot & approved via Admin Confirmation Modal' })
      });
      const data = await res.json();
      if (data.success) {
        if (data.result?.duplicatePrevented) {
          setStatusMessage({
            text: `Member ${data.result.memberId} was already approved. Duplicate credit prevented.`,
            type: 'success'
          });
        } else {
          setStatusMessage({
            text: `Application ${data.result.applicationCode} approved! Member ${data.result.memberId} is now ACTIVE (Seniority #${data.result.seniorityNumber}) • ₹1,000 Shopping Cash + 1,000 MG Coins credited.`,
            type: 'success'
          });
        }
        setApprovalModalApp(null);
        fetchApplications();
        fetchDashboardStats();
      } else {
        setStatusMessage({ text: data.error || 'Approval failed', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Error', type: 'error' });
    } finally {
      setIsApprovingApp(false);
    }
  };

  const handleRejectApp = async (id: number) => {
    const reason = prompt('Enter rejection reason:') || 'Invalid payment proof';
    try {
      const res = await fetch(`/api/mg/admin/applications/${id}/reject`, {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({ reason })
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage({ text: 'Application rejected.', type: 'success' });
        fetchApplications();
        fetchDashboardStats();
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message, type: 'error' });
    }
  };

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutModalReq || !payoutUtr.trim()) return;
    setIsSubmittingPayout(true);
    try {
      const res = await fetch('/api/mg/admin/withdrawals/pay', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          requestCode: payoutModalReq.request_code,
          utr: payoutUtr.trim(),
          remarks: payoutRemarks.trim() || 'Bank transfer completed'
        })
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage({ text: `Payout confirmed! UTR: ${payoutUtr}`, type: 'success' });
        setPayoutModalReq(null);
        setPayoutUtr('');
        setPayoutRemarks('');
        fetchWithdrawals();
        fetchDashboardStats();
      } else {
        setStatusMessage({ text: data.error || 'Failed', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message, type: 'error' });
    } finally {
      setIsSubmittingPayout(false);
    }
  };

  const handleSaveLevel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingLevel) {
        const res = await fetch(`/api/mg/admin/level/${editingLevel.level_number}`, {
          method: 'PUT',
          headers: getAdminAuthHeaders(),
          body: JSON.stringify(levelFormData)
        });
        const data = await res.json();
        if (data.success) {
          setStatusMessage({ text: `Level ${editingLevel.level_number} updated.`, type: 'success' });
          setEditingLevel(null);
          fetchLevels();
        }
      } else if (isAddingLevel) {
        const res = await fetch('/api/mg/admin/level', {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          body: JSON.stringify(levelFormData)
        });
        const data = await res.json();
        if (data.success) {
          setStatusMessage({ text: `Level ${levelFormData.level_number} created.`, type: 'success' });
          setIsAddingLevel(false);
          fetchLevels();
        }
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message, type: 'error' });
    }
  };

  const handleAdjustWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjMemberId || !adjAmount) return;
    try {
      const res = await fetch('/api/mg/admin/wallet/adjust', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          memberId: adjMemberId.trim(),
          walletType: adjWalletType,
          type: adjType,
          amount: Number(adjAmount),
          description: adjDescription.trim() || 'Admin manual balance adjustment'
        })
      });
      const data = await res.json();
      if (data.success) {
        setStatusMessage({ text: `Wallet adjusted successfully for ${adjMemberId}!`, type: 'success' });
        setAdjAmount('');
        setAdjDescription('');
      } else {
        setStatusMessage({ text: data.error || 'Failed', type: 'error' });
      }
    } catch (err: any) {
      setStatusMessage({ text: err.message, type: 'error' });
    }
  };

  const pendingApprovalsCount = applications.filter(a => a.status === 'PENDING').length;
  const pendingPayoutsCount = withdrawals.filter(w => w.cash_paid_status === 'UNPAID').length;

  return (
    <div className="space-y-5">
      {/* CLEAN SECTION HEADER (CONTROLLED BY EXPANDABLE SIDEBAR SUBMENU) */}
      <div className="bg-gradient-to-r from-darkbrown-900 via-darkbrown-800 to-amber-900 rounded-3xl p-5 text-white shadow-lg border border-amber-500/30">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-400" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                MG Membership
              </span>
              <span className="text-amber-500">/</span>
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight">
                {SECTION_LABELS[activeTab] || 'MG Membership Console'}
              </h2>
            </div>
            <p className="text-xs text-amber-200/90 mt-1">
              Unified Magizh Admin Authorization Active • Select any MG Membership module from the collapsible left sidebar menu.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {(activeTab === 'solvency' || activeTab === 'audit') && (
              <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('solvency')}
                  className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all ${
                    activeTab === 'solvency' ? 'bg-amber-500 text-darkbrown-950' : 'text-cream-100 hover:bg-white/10'
                  }`}
                >
                  Solvency Reports
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('audit')}
                  className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all ${
                    activeTab === 'audit' ? 'bg-amber-500 text-darkbrown-950' : 'text-cream-100 hover:bg-white/10'
                  }`}
                >
                  Audit History
                </button>
              </div>
            )}
            <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[11px] font-black">
              Unified Admin Session
            </span>
          </div>
        </div>
      </div>

      {/* MAIN MG ADMIN CONTENT AREA */}
      <div className="space-y-6">
        <div className="hidden">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsMobileSidebarOpen(true)}
              className="p-2 rounded-xl bg-cream-100 text-darkbrown-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs font-black uppercase text-darkbrown-900">Admin Console</span>
          </div>
          <span className="font-mono text-xs font-black text-amber-700 uppercase">{activeTab}</span>
        </div>

        {/* Status Message */}
        {statusMessage && (
          <div
            className={`p-4 rounded-2xl flex items-center justify-between text-xs font-bold ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-600" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button onClick={() => setStatusMessage(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 0: MULTI-PLAN MANAGEMENT */}
        {activeTab === 'plans' && <MgAdminPlanManager />}

        {/* TAB 0B: TRANSACTIONAL EMAIL SETTINGS & DELIVERY LOGS */}
        {activeTab === 'email' && <MgAdminEmailManager />}

        {/* TAB 1: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="bg-gradient-to-r from-darkbrown-900 via-darkbrown-800 to-amber-950 p-6 rounded-3xl text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 border border-amber-600/30">
              <div>
                <h1 className="text-xl md:text-2xl font-black text-white">Magizh Admin Master Dashboard</h1>
                <p className="text-xs text-cream-200 mt-1">Real-time overview of MG Memberships, Seniority Queues & Solvency Pool</p>
              </div>
              <div className="px-4 py-2 rounded-2xl bg-emerald-950 border border-emerald-500/40 text-center">
                <span className="text-[10px] text-emerald-300 uppercase tracking-widest block font-bold">Solvency Status</span>
                <span className="text-sm font-black text-emerald-200">🟢 100% Fully Solvent</span>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                <span className="text-[10px] font-bold text-gray-500 uppercase">Total Members</span>
                <span className="text-2xl font-black text-darkbrown-900 mt-1 block">{stats?.totalMembers || 0}</span>
                <span className="text-[10px] text-emerald-700 font-bold block mt-1">{stats?.activeMembers || 0} Active Level 1+</span>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                <span className="text-[10px] font-bold text-gray-500 uppercase">Pending Approvals</span>
                <span className="text-2xl font-black text-amber-700 mt-1 block">{stats?.pendingApplications || 0}</span>
                <span className="text-[10px] text-gray-400 block mt-1">₹1,100 Payments</span>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                <span className="text-[10px] font-bold text-gray-500 uppercase">Pending Payouts</span>
                <span className="text-2xl font-black text-red-600 mt-1 block">{stats?.pendingWithdrawals || 0}</span>
                <span className="text-[10px] text-gray-400 block mt-1">Awaiting Bank UTR</span>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                <span className="text-[10px] font-bold text-gray-500 uppercase">Incentive Budget Pool</span>
                <span className="text-2xl font-black text-emerald-700 mt-1 block">
                  ₹{(solvency?.salesIncentiveBudgetPool || 0).toLocaleString()}
                </span>
                <span className="text-[10px] text-emerald-600 font-bold block mt-1">40% Net Retail Profit</span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MEMBERSHIP APPROVALS */}
        {activeTab === 'approvals' && (
          <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
              <div>
                <h3 className="text-base font-black text-darkbrown-900">Membership Activation Approvals</h3>
                <p className="text-xs text-gray-500">Verify member ₹1,100 payment proof, assign sequential Seniority # and trigger 4-tier commissions.</p>
              </div>
              <div className="flex items-center gap-1 bg-cream-100 p-1 rounded-2xl self-start">
                {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map(f => (
                  <button
                    key={f}
                    onClick={() => setAppFilter(f)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold ${
                      appFilter === f ? 'bg-white text-darkbrown-900 shadow-2xs' : 'text-gray-500'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {applications.length === 0 ? (
              <div className="p-8 text-center text-gray-400">
                <Crown className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                <p className="text-xs font-bold">No applications matching filter.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                    <tr>
                      <th className="p-3">App Code</th>
                      <th className="p-3">Member ID / Name</th>
                      <th className="p-3">Sponsor ID</th>
                      <th className="p-3">Bank UTR</th>
                      <th className="p-3">Screenshot</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Submitted</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-100">
                    {applications.map(app => (
                      <tr key={app.id} className="hover:bg-cream-50">
                        <td className="p-3 font-mono font-bold text-amber-800">{app.application_code}</td>
                        <td className="p-3">
                          <div className="font-bold font-mono text-darkbrown-900">{app.member_id}</div>
                          <div className="text-[10px] text-gray-500">{app.member_name} ({app.member_phone})</div>
                        </td>
                        <td className="p-3 font-mono text-gray-600">{app.sponsor_id || 'None (Direct)'}</td>
                        <td className="p-3 font-mono font-black text-darkbrown-900">{app.payment_utr}</td>
                        <td className="p-3">
                          {app.payment_screenshot_url ? (
                            <button
                              type="button"
                              onClick={() => setApprovalModalApp(app)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-[10px]"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View Proof</span>
                            </button>
                          ) : (
                            <span className="text-[10px] text-gray-400">No Image</span>
                          )}
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            app.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' :
                            app.status === 'REJECTED' ? 'bg-red-100 text-red-800' :
                            'bg-amber-100 text-amber-800'
                          }`}>
                            {app.status}
                          </span>
                        </td>
                        <td className="p-3 text-gray-500 text-[11px]">{new Date(app.created_at).toLocaleDateString()}</td>
                        <td className="p-3">
                          {app.status === 'PENDING' ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => setApprovalModalApp(app)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] shadow-2xs flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" />
                                <span>Approve ₹1,100</span>
                              </button>
                              <button
                                onClick={() => handleRejectApp(app.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 font-bold text-[11px]"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-gray-400">Processed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MEMBER MANAGEMENT */}
        {activeTab === 'members' && (
          <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
              <div>
                <h3 className="text-base font-black text-darkbrown-900">MG Member Management Directory</h3>
                <p className="text-xs text-gray-500">List of all registered and activated members with unique MG Member IDs.</p>
              </div>
              <input
                type="text"
                placeholder="Search member ID or name..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-cream-300 text-xs w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                  <tr>
                    <th className="p-3">MG Member ID</th>
                    <th className="p-3">Name</th>
                    <th className="p-3">Phone</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Sponsor ID</th>
                    <th className="p-3">Level</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Joined Date</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {members.filter(m => m.name.toLowerCase().includes(memberSearch.toLowerCase()) || m.member_id.toLowerCase().includes(memberSearch.toLowerCase())).map(m => (
                    <tr key={m.id} className="hover:bg-cream-50">
                      <td className="p-3 font-mono font-black text-amber-800">{m.member_id}</td>
                      <td className="p-3 font-bold text-darkbrown-900">{m.name}</td>
                      <td className="p-3 font-mono text-gray-600">{m.phone}</td>
                      <td className="p-3 text-gray-600">{m.email}</td>
                      <td className="p-3 font-mono text-gray-500">{m.sponsor_id || '—'}</td>
                      <td className="p-3 font-bold">Level {m.mg_level}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          m.membership_status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {m.membership_status}
                        </span>
                      </td>
                      <td className="p-3 text-gray-500 text-[11px]">{new Date(m.created_at).toLocaleDateString()}</td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => handleOpenMemberDetails(m.member_id)}
                          className="px-3 py-1.5 rounded-xl bg-darkbrown-900 hover:bg-black text-amber-300 font-black text-[11px] shadow-2xs inline-flex items-center gap-1.5 transition-all"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Details</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: MG LEVEL TRACKING & SENIORITY */}
        {activeTab === 'leveltracking' && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 overflow-x-auto pb-2">
              {levels.map((lvl) => (
                <button
                  key={lvl.level_number}
                  onClick={() => setSelectedLevel(lvl.level_number)}
                  className={`px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all ${
                    selectedLevel === lvl.level_number
                      ? 'bg-darkbrown-900 text-amber-400 shadow-md ring-2 ring-amber-500'
                      : 'bg-white text-darkbrown-800 hover:bg-cream-100 border border-cream-200'
                  }`}
                >
                  <span>Level {lvl.level_number}</span>
                  <span className="text-[10px] text-amber-600 ml-1">({lvl.required_qualifying_count}/slot)</span>
                </button>
              ))}
            </div>

            <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
              <h3 className="text-base font-black text-darkbrown-900">
                Level {selectedLevel} Seniority Queue & Active Head ({queueMembers.length} Members)
              </h3>

              {queueMembers.length === 0 ? (
                <div className="p-8 text-center text-gray-400">
                  <Users className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                  <p className="text-xs font-bold">No members in Level {selectedLevel} queue yet.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                      <tr>
                        <th className="p-3">Rank / Head</th>
                        <th className="p-3">Seniority #</th>
                        <th className="p-3">Member ID</th>
                        <th className="p-3">Member Name</th>
                        <th className="p-3">Slots Earned</th>
                        <th className="p-3">Queue Status</th>
                        <th className="p-3">Assigned Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream-100">
                      {queueMembers.map((qm, idx) => (
                        <tr key={qm.queue_id} className={qm.is_active_head === 1 ? 'bg-amber-50 font-bold' : 'hover:bg-cream-50'}>
                          <td className="p-3">
                            {qm.is_active_head === 1 ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white font-black text-[10px]">
                                👑 Queue Head
                              </span>
                            ) : (
                              <span className="text-gray-400">#{idx + 1}</span>
                            )}
                          </td>
                          <td className="p-3 font-mono font-black text-amber-900">#{qm.seniority_number}</td>
                          <td className="p-3 font-mono font-bold">{qm.member_id}</td>
                          <td className="p-3">{qm.member_name || '—'}</td>
                          <td className="p-3 font-bold text-emerald-700">
                            <div>
                              {qm.active_slots_earned} / {levels.find(l => l.level_number === selectedLevel)?.max_slots_per_member || 5}
                            </div>
                            {qm.is_active_head === 1 && qm.queue_status === 'ACTIVE' && (
                              <div className="text-[10px] text-amber-800 font-semibold">
                                Next Slot Progress: {qm.current_slot_progress || 0} / {levels.find(l => l.level_number === selectedLevel)?.required_qualifying_count || 5}
                              </div>
                            )}
                          </td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              qm.queue_status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'
                            }`}>
                              {qm.queue_status}
                            </span>
                          </td>
                          <td className="p-3 text-gray-500 text-[11px]">{new Date(qm.approval_timestamp).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: INCENTIVE PAYOUTS & UTR */}
        {activeTab === 'payouts' && (
          <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
              <div>
                <h3 className="text-base font-black text-darkbrown-900">Incentive Withdrawal Payout Console</h3>
                <p className="text-xs text-gray-500">Record Bank UTR reference for Option A (Upgrade) and Option B (Close) cashout requests.</p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-black bg-red-100 text-red-800">
                {pendingPayoutsCount} Pending Processing
              </span>
            </div>

            <div className="space-y-3">
              {withdrawals.map(w => (
                <div key={w.request_code} className="p-4 rounded-2xl bg-cream-50 border border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-darkbrown-900">{w.request_code}</span>
                      <span className="font-mono font-bold text-amber-800">Member: {w.member_id}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-darkbrown-900 text-white">
                        Level {w.current_level}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        w.chosen_option === 'OPTION_A_UPGRADE' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {w.chosen_option === 'OPTION_A_UPGRADE' ? 'Option A: Upgrade' : 'Option B: Close'}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-500 mt-1">
                      Bank: {w.bank_name} • A/C: {w.bank_account_number} • IFSC: {w.bank_ifsc} • UPI: {w.upi_id || '—'}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-base font-black text-emerald-700 block">
                        ₹{w.requested_cash_withdrawal.toLocaleString()}
                      </span>
                      {w.next_level_upgrade_amount > 0 && (
                        <span className="text-[10px] text-purple-700 font-bold block">
                          Upgrade: -₹{w.next_level_upgrade_amount.toLocaleString()}
                        </span>
                      )}
                    </div>

                    {w.cash_paid_status === 'PAID' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenMemberDetails(w.member_id)}
                          className="px-3 py-1.5 rounded-xl bg-cream-100 hover:bg-cream-200 text-darkbrown-900 font-bold text-[11px]"
                        >
                          View Bank
                        </button>
                        <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800">
                          PAID (UTR: {w.payment_reference_utr})
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenPayoutReviewModal(w)}
                          className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-md"
                        >
                          Review Bank &amp; Pay
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 6: LEVEL RULES & CONFIG */}
        {activeTab === 'levels' && (
          <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cream-200 pb-4">
              <div>
                <h3 className="text-base font-black text-darkbrown-900">Membership Levels & Dynamic Rules Configurator</h3>
                <p className="text-xs text-gray-500">Edit Level Slot Counts, Qualifying Activations, and add Dynamic Levels (Level 8+).</p>
              </div>
              <button
                onClick={() => {
                  setLevelFormData({
                    level_number: levels.length + 1,
                    name: `Level ${levels.length + 1}`,
                    upgrade_amount: 100000,
                    required_qualifying_count: 5,
                    max_slots_per_member: 5,
                    incentive_amount_per_slot: 40000,
                    referral_qualification_required: 3,
                    reason: 'Dynamic level creation'
                  });
                  setIsAddingLevel(true);
                  setEditingLevel(null);
                }}
                className="px-4 py-2 rounded-xl bg-darkbrown-900 text-white font-black text-xs flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4 text-amber-400" />
                <span>Add Dynamic Level</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                  <tr>
                    <th className="p-3">Level #</th>
                    <th className="p-3">Name</th>
                    <th className="p-3">Upgrade Fee</th>
                    <th className="p-3">Count/Slot</th>
                    <th className="p-3">Max Slots</th>
                    <th className="p-3">Incentive/Slot</th>
                    <th className="p-3">Total Incentive</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {levels.map(lvl => (
                    <tr key={lvl.level_number} className="hover:bg-cream-50">
                      <td className="p-3 font-mono font-black text-amber-800">Level {lvl.level_number}</td>
                      <td className="p-3 font-bold">{lvl.name}</td>
                      <td className="p-3 font-mono">₹{lvl.upgrade_amount.toLocaleString()}</td>
                      <td className="p-3 font-bold">{lvl.required_qualifying_count}</td>
                      <td className="p-3 font-bold">{lvl.max_slots_per_member}</td>
                      <td className="p-3 font-mono text-emerald-700 font-black">₹{lvl.incentive_amount_per_slot.toLocaleString()}</td>
                      <td className="p-3 font-mono text-amber-700 font-black">₹{lvl.total_level_incentive.toLocaleString()}</td>
                      <td className="p-3">
                        <button
                          onClick={() => {
                            setEditingLevel(lvl);
                            setIsAddingLevel(false);
                            setLevelFormData({
                              level_number: lvl.level_number,
                              name: lvl.name,
                              upgrade_amount: lvl.upgrade_amount,
                              required_qualifying_count: lvl.required_qualifying_count,
                              max_slots_per_member: lvl.max_slots_per_member,
                              incentive_amount_per_slot: lvl.incentive_amount_per_slot,
                              referral_qualification_required: lvl.referral_qualification_required,
                              reason: ''
                            });
                          }}
                          className="p-1.5 rounded-lg bg-cream-100 hover:bg-amber-100 text-darkbrown-900"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 7: RETAIL SOLVENCY ACCOUNTING */}
        {activeTab === 'solvency' && (
          <div className="space-y-6">
            <div className="bg-emerald-950 p-6 rounded-3xl text-white border border-emerald-500/30 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-black text-white flex items-center gap-2">
                  <ShieldCheck className="w-6 h-6 text-emerald-400" />
                  <span>100% Retail Sales Solvency Guarantee</span>
                </h3>
                <p className="text-xs text-emerald-200 mt-1">
                  Referral and seniority payouts are strictly funded by verified Magizh retail sales profits, never by joining fees.
                </p>
              </div>
              <div className="px-4 py-2 rounded-2xl bg-emerald-800/60 border border-emerald-400/40 text-center">
                <span className="text-[10px] text-emerald-300 uppercase tracking-widest block font-bold">Solvency Status</span>
                <span className="text-base font-black text-emerald-200">🟢 100% Solvent (No Deficit)</span>
              </div>
            </div>

            {solvency && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                  <span className="text-[10px] font-bold text-gray-500 uppercase">Gross Retail Sales</span>
                  <span className="text-xl font-black text-darkbrown-900 mt-1 block">₹{solvency.grossSales.toLocaleString()}</span>
                  <span className="text-[10px] text-gray-500 mt-1 block">COGS (55%): ₹{solvency.cogs.toLocaleString()}</span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                  <span className="text-[10px] font-bold text-gray-500 uppercase">Net Retail Profit</span>
                  <span className="text-xl font-black text-emerald-700 mt-1 block">₹{solvency.netProfit.toLocaleString()}</span>
                  <span className="text-[10px] text-gray-500 mt-1 block">Opex (15%): ₹{solvency.opex.toLocaleString()}</span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                  <span className="text-[10px] font-bold text-gray-500 uppercase">Incentive Budget Pool</span>
                  <span className="text-xl font-black text-amber-600 mt-1 block">₹{solvency.salesIncentiveBudgetPool.toLocaleString()}</span>
                  <span className="text-[10px] text-amber-700 font-bold mt-1 block">40% of Net Profit</span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                  <span className="text-[10px] font-bold text-gray-500 uppercase">Total Disbursed</span>
                  <span className="text-xl font-black text-purple-700 mt-1 block">₹{solvency.totalDisbursed.toLocaleString()}</span>
                  <span className="text-[10px] text-emerald-700 font-bold mt-1 block">Buffer: ₹{solvency.remainingBuffer.toLocaleString()}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 7: REFERRAL NETWORK & TRACKING (7TH MENU WITH 7 SUBMENUS) */}
        {activeTab === 'referrals' && (
          <div className="space-y-6">
            <MgAdminFiveLevelReferralPanel />
            <div className="bg-gradient-to-r from-purple-900 to-indigo-950 p-6 rounded-3xl text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 border border-purple-500/30">
              <div>
                <div className="flex items-center gap-2">
                  <span className="p-2 rounded-xl bg-purple-500/20 text-purple-300 border border-purple-400/30">
                    <Users className="w-6 h-6" />
                  </span>
                  <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">
                    7. Referral Network & Tracking Console
                  </h2>
                </div>
                <p className="text-xs md:text-sm text-purple-200 mt-1">
                  Complete 7-Report Suite: Direct Referrals, Sponsor Genealogy, 4-Tier Commissions & Network Search
                </p>
              </div>

              <button
                onClick={fetchReferralData}
                disabled={isRefLoading}
                className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white self-start md:self-auto transition-colors flex items-center gap-1.5 text-xs font-bold"
              >
                <RefreshCw className={`w-4 h-4 ${isRefLoading ? 'animate-spin' : ''}`} />
                <span>{isRefLoading ? 'Refreshing...' : 'Refresh Reports'}</span>
              </button>
            </div>

            {/* 7 SUBMENU NAVIGATION TABS */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-cream-200">
              {[
                { id: 'members', label: '1. Referral Members' },
                { id: 'sponsors', label: '2. Sponsor Details' },
                { id: 'counts', label: '3. Referral Counts' },
                { id: 'income', label: '4. Referral Income' },
                { id: 'levelreport', label: '5. Level-wise Report' },
                { id: 'pendingapproved', label: '6. Pending / Approved' },
                { id: 'search', label: '7. Member-wise Search' }
              ].map((sub) => (
                <button
                  key={sub.id}
                  onClick={() => setReferralSubmenu(sub.id as any)}
                  className={`px-4 py-2 rounded-2xl text-xs font-black whitespace-nowrap transition-all ${
                    referralSubmenu === sub.id
                      ? 'bg-purple-900 text-purple-200 shadow-md ring-2 ring-purple-500'
                      : 'bg-white text-gray-700 hover:bg-cream-100 border border-cream-200'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {/* SUBMENU 1: REFERRAL MEMBERS */}
            {referralSubmenu === 'members' && (
              <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black text-darkbrown-900">Referral Members Directory</h3>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-purple-100 text-purple-900">
                    Total: {refMembers.length} Referred Members
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                      <tr>
                        <th className="p-3">Member ID</th>
                        <th className="p-3">Member Name</th>
                        <th className="p-3">Phone</th>
                        <th className="p-3">Sponsor ID</th>
                        <th className="p-3">Sponsor Name</th>
                        <th className="p-3">Level</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Joined Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream-200">
                      {refMembers.length === 0 ? (
                        <tr><td colSpan={8} className="p-6 text-center text-gray-400">No referral members found.</td></tr>
                      ) : (
                        refMembers.map((m) => (
                          <tr key={m.member_id} className="hover:bg-cream-50/50">
                            <td className="p-3 font-mono font-bold text-amber-800">{m.member_id}</td>
                            <td className="p-3 font-bold text-darkbrown-900">{m.name}</td>
                            <td className="p-3 font-mono text-gray-600">{m.phone}</td>
                            <td className="p-3 font-mono font-bold text-purple-700">{m.sponsor_id}</td>
                            <td className="p-3 text-gray-700">{m.sponsor_name || 'N/A'}</td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900">
                                Level {m.mg_level}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                m.membership_status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                              }`}>
                                {m.membership_status}
                              </span>
                            </td>
                            <td className="p-3 text-gray-500">{new Date(m.created_at).toLocaleDateString()}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUBMENU 2: SPONSOR DETAILS */}
            {referralSubmenu === 'sponsors' && (
              <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black text-darkbrown-900">Sponsor Performance Details</h3>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-purple-100 text-purple-900">
                    {refSponsors.length} Active Sponsors
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                      <tr>
                        <th className="p-3">Sponsor ID</th>
                        <th className="p-3">Sponsor Name</th>
                        <th className="p-3">Contact</th>
                        <th className="p-3">Total Referrals</th>
                        <th className="p-3">Active Referrals</th>
                        <th className="p-3">Total Commission Earned</th>
                        <th className="p-3">Level</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream-200">
                      {refSponsors.length === 0 ? (
                        <tr><td colSpan={7} className="p-6 text-center text-gray-400">No active sponsors found.</td></tr>
                      ) : (
                        refSponsors.map((s) => (
                          <tr key={s.member_id} className="hover:bg-cream-50/50">
                            <td className="p-3 font-mono font-bold text-amber-800">{s.member_id}</td>
                            <td className="p-3 font-bold text-darkbrown-900">{s.name}</td>
                            <td className="p-3 font-mono text-gray-600">{s.phone}</td>
                            <td className="p-3 font-bold">{s.total_referrals}</td>
                            <td className="p-3 font-bold text-emerald-700">{s.active_referrals} Active</td>
                            <td className="p-3 font-mono font-black text-purple-800">₹{Number(s.total_earned_commission || 0).toLocaleString()}</td>
                            <td className="p-3"><span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900">Level {s.mg_level}</span></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUBMENU 3: REFERRAL COUNTS */}
            {referralSubmenu === 'counts' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                    <span className="text-[10px] font-bold text-gray-500 uppercase">Total Referred Members</span>
                    <span className="text-2xl font-black text-darkbrown-900 mt-1 block">
                      {refOverview?.totalReferredMembers || 0}
                    </span>
                    <span className="text-[10px] text-gray-400 mt-1 block">With sponsor attribution</span>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                    <span className="text-[10px] font-bold text-gray-500 uppercase">Active Referrals</span>
                    <span className="text-2xl font-black text-emerald-700 mt-1 block">
                      {refOverview?.activeReferrals || 0}
                    </span>
                    <span className="text-[10px] text-emerald-600 font-bold mt-1 block">Approved & Active Members</span>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                    <span className="text-[10px] font-bold text-gray-500 uppercase">Pending Referrals</span>
                    <span className="text-2xl font-black text-amber-700 mt-1 block">
                      {refOverview?.pendingReferrals || 0}
                    </span>
                    <span className="text-[10px] text-amber-600 font-bold mt-1 block">Awaiting ₹1,100 Approval</span>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                    <span className="text-[10px] font-bold text-gray-500 uppercase">Unique Sponsors</span>
                    <span className="text-2xl font-black text-purple-800 mt-1 block">
                      {refOverview?.totalActiveSponsors || 0}
                    </span>
                    <span className="text-[10px] text-gray-400 mt-1 block">Members sharing referral links</span>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                    <span className="text-[10px] font-bold text-gray-500 uppercase">Total Referral Commission</span>
                    <span className="text-2xl font-black text-emerald-700 mt-1 block">
                      ₹{Number(refOverview?.totalIncentiveDisbursed || 0).toLocaleString()}
                    </span>
                    <span className="text-[10px] text-emerald-600 font-bold mt-1 block">Paid across 4 Tiers</span>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-cream-200 shadow-2xs">
                    <span className="text-[10px] font-bold text-gray-500 uppercase">Average Per Sponsor</span>
                    <span className="text-2xl font-black text-amber-900 mt-1 block">
                      {refOverview?.averageReferralsPerSponsor || '0.0'}
                    </span>
                    <span className="text-[10px] text-gray-400 mt-1 block">Active referrals / sponsor</span>
                  </div>
                </div>
              </div>
            )}

            {/* SUBMENU 4: REFERRAL INCOME LEDGER */}
            {referralSubmenu === 'income' && (
              <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-black text-darkbrown-900">4-Tier Referral Commission Ledger</h3>
                    <p className="text-xs text-gray-500">L1: ₹20 • L2: ₹30 • L3: ₹50 • L4: ₹100</p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-purple-100 text-purple-900">
                    {refIncomeLedger.length} Ledger Entries
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                      <tr>
                        <th className="p-3">Tx ID</th>
                        <th className="p-3">Activation Reference</th>
                        <th className="p-3">Source Member</th>
                        <th className="p-3">Beneficiary Sponsor</th>
                        <th className="p-3">Referral Tier</th>
                        <th className="p-3">Amount</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream-200">
                      {refIncomeLedger.length === 0 ? (
                        <tr><td colSpan={8} className="p-6 text-center text-gray-400">No referral commission entries found.</td></tr>
                      ) : (
                        refIncomeLedger.map((row) => (
                          <tr key={row.id} className="hover:bg-cream-50/50">
                            <td className="p-3 font-mono font-bold">#{row.id}</td>
                            <td className="p-3 font-mono text-gray-500">{row.source_activation_id}</td>
                            <td className="p-3 font-mono font-bold text-amber-800">{row.new_member_id} ({row.new_member_name || 'Member'})</td>
                            <td className="p-3 font-mono font-bold text-purple-800">{row.beneficiary_member_id} ({row.beneficiary_name || 'Sponsor'})</td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-800">
                                Tier {row.referral_tier}
                              </span>
                            </td>
                            <td className="p-3 font-mono font-black text-emerald-700">₹{row.incentive_amount}</td>
                            <td className="p-3"><span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">{row.commission_status}</span></td>
                            <td className="p-3 text-gray-500">{new Date(row.created_at).toLocaleString()}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUBMENU 5: LEVEL-WISE REFERRAL REPORT */}
            {referralSubmenu === 'levelreport' && (
              <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
                <div>
                  <h3 className="text-base font-black text-darkbrown-900">Level-wise Referral Requirements & Progress</h3>
                  <p className="text-xs text-gray-500">Monitoring members achieving referral requirements for each level (L1:3, L2:6, L3:9, L4:12, L5:15, L6:18, L7:21)</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                      <tr>
                        <th className="p-3">Level</th>
                        <th className="p-3">Level Name</th>
                        <th className="p-3">Required Active Referrals</th>
                        <th className="p-3">Members Currently in Level</th>
                        <th className="p-3">Members Achieved Threshold</th>
                        <th className="p-3">Compliance Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cream-200">
                      {refLevelReport.map((lvl) => (
                        <tr key={lvl.levelNumber} className="hover:bg-cream-50/50">
                          <td className="p-3 font-mono font-bold text-amber-800">Level {lvl.levelNumber}</td>
                          <td className="p-3 font-bold text-darkbrown-900">{lvl.levelName}</td>
                          <td className="p-3 font-mono font-black text-purple-700">{lvl.requiredReferrals} Referrals</td>
                          <td className="p-3 font-bold">{lvl.totalEnrolledInLevel} enrolled</td>
                          <td className="p-3 font-black text-emerald-700">{lvl.membersAchievedThreshold} qualified</td>
                          <td className="p-3">
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                              Active Policy
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUBMENU 6: PENDING VS APPROVED REFERRALS */}
            {referralSubmenu === 'pendingapproved' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-3">
                  <div className="flex items-center justify-between border-b border-cream-200 pb-3">
                    <h3 className="text-base font-black text-amber-900 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-600" />
                      <span>Pending Referrals ({refPendingApproved.pending.length})</span>
                    </h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      Awaiting Payment Approval
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-96">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-cream-100 font-bold border-b border-cream-200">
                        <tr>
                          <th className="p-2">Member</th>
                          <th className="p-2">Sponsor</th>
                          <th className="p-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200">
                        {refPendingApproved.pending.length === 0 ? (
                          <tr><td colSpan={3} className="p-4 text-center text-gray-400">No pending referrals.</td></tr>
                        ) : (
                          refPendingApproved.pending.map((m) => (
                            <tr key={m.member_id}>
                              <td className="p-2 font-mono font-bold text-darkbrown-900">{m.member_id} ({m.name})</td>
                              <td className="p-2 font-mono text-purple-800">{m.sponsor_id}</td>
                              <td className="p-2"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">{m.membership_status}</span></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-3">
                  <div className="flex items-center justify-between border-b border-cream-200 pb-3">
                    <h3 className="text-base font-black text-emerald-900 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Approved Active Referrals ({refPendingApproved.approved.length})</span>
                    </h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      Active In Queue
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-96">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-cream-100 font-bold border-b border-cream-200">
                        <tr>
                          <th className="p-2">Member</th>
                          <th className="p-2">Sponsor</th>
                          <th className="p-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200">
                        {refPendingApproved.approved.length === 0 ? (
                          <tr><td colSpan={3} className="p-4 text-center text-gray-400">No approved referrals yet.</td></tr>
                        ) : (
                          refPendingApproved.approved.map((m) => (
                            <tr key={m.member_id}>
                              <td className="p-2 font-mono font-bold text-darkbrown-900">{m.member_id} ({m.name})</td>
                              <td className="p-2 font-mono text-purple-800">{m.sponsor_id}</td>
                              <td className="p-2"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">ACTIVE</span></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* SUBMENU 7: MEMBER-WISE SEARCH */}
            {referralSubmenu === 'search' && (
              <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-6">
                <div>
                  <h3 className="text-base font-black text-darkbrown-900">Member Referral Genealogy Search</h3>
                  <p className="text-xs text-gray-500">Search any Member ID or email to view their direct sponsor and full 4-tier referral team breakdown.</p>
                </div>

                <form onSubmit={handleSearchTree} className="flex gap-2 max-w-lg">
                  <input
                    type="text"
                    required
                    placeholder="Enter Member ID (e.g. MG00001)"
                    value={refTreeQuery}
                    onChange={(e) => setRefTreeQuery(e.target.value.toUpperCase())}
                    className="flex-1 px-4 py-2.5 rounded-xl border border-cream-300 font-mono font-bold text-xs uppercase"
                  />
                  <button
                    type="submit"
                    disabled={isSearchingTree}
                    className="px-5 py-2.5 rounded-xl bg-purple-900 hover:bg-purple-950 text-white font-bold text-xs shadow-md"
                  >
                    {isSearchingTree ? 'Searching...' : 'Search Tree'}
                  </button>
                </form>

                {refTreeResult && (
                  <div className="space-y-4 pt-2">
                    <div className="p-4 bg-purple-50 rounded-2xl border border-purple-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div><span className="text-[10px] font-bold text-gray-500 uppercase block">Member</span><span className="font-mono font-black text-darkbrown-900">{refTreeResult.profile.member_id} ({refTreeResult.profile.name})</span></div>
                      <div><span className="text-[10px] font-bold text-gray-500 uppercase block">Sponsor</span><span className="font-mono font-black text-purple-800">{refTreeResult.profile.sponsor_id || 'Root'} ({refTreeResult.profile.sponsor_name})</span></div>
                      <div><span className="text-[10px] font-bold text-gray-500 uppercase block">Direct Referrals</span><span className="font-black text-emerald-700">{refTreeResult.summary.directReferralsCount} Total ({refTreeResult.summary.activeDirectCount} Active)</span></div>
                      <div><span className="text-[10px] font-bold text-gray-500 uppercase block">Total Earned</span><span className="font-mono font-black text-emerald-800">₹{refTreeResult.summary.totalReferralEarnings}</span></div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      {[1, 2, 3, 4].map((tier) => (
                        <div key={tier} className="p-4 rounded-2xl bg-cream-50 border border-cream-200 text-xs">
                          <span className="text-[10px] font-black uppercase tracking-wider block text-purple-800">
                            Tier {tier} Network
                          </span>
                          <span className="text-xl font-black mt-1 block">
                            {refTreeResult.summary.network[tier]?.length || 0} Members
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 8: WALLET ADJUSTMENTS (SEARCH MEMBER ID FIRST) */}
        {activeTab === 'wallets' && (
          <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4 max-w-xl">
            <div>
              <h3 className="text-base font-black text-darkbrown-900">Manual MG Coin & Wallet Adjustments</h3>
              <p className="text-xs text-gray-500">Search and verify Member ID before applying credit or debit adjustments.</p>
            </div>

            {/* STEP 1: MEMBER SEARCH */}
            <div className="p-4 bg-cream-50 rounded-2xl border border-cream-200 space-y-3">
              <label className="block text-xs font-black text-darkbrown-900">
                Step 1: Search & Confirm Member ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. MG00001"
                  value={searchMemberInput}
                  onChange={(e) => {
                    setSearchMemberInput(e.target.value.toUpperCase());
                    setSearchMemberError(null);
                  }}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-cream-300 font-mono font-bold text-xs uppercase"
                />
                <button
                  type="button"
                  onClick={handleVerifyMember}
                  disabled={isSearchingMember}
                  className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50"
                >
                  {isSearchingMember ? 'Searching...' : 'Search Member'}
                </button>
              </div>

              {searchMemberError && (
                <div className="p-3 rounded-xl bg-red-50 text-red-800 border border-red-200 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{searchMemberError}</span>
                </div>
              )}

              {verifiedMember && (
                <div className="p-3.5 bg-white rounded-xl border border-emerald-400 shadow-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-black text-darkbrown-900 text-sm">{verifiedMember.name}</span>
                      <span className="font-mono text-xs text-amber-800 ml-2 font-bold">({verifiedMember.memberId})</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                      ✓ Confirmed ({verifiedMember.status})
                    </span>
                  </div>
                  <div className="text-[11px] text-gray-600 grid grid-cols-2 gap-2">
                    <div><strong>Email:</strong> {verifiedMember.email}</div>
                    <div><strong>Current Level:</strong> Level {verifiedMember.level}</div>
                  </div>
                  <div className="pt-2 border-t border-cream-200 grid grid-cols-3 gap-2 text-[10px] font-bold text-center">
                    <div className="bg-cream-50 p-2 rounded-lg border border-cream-200">
                      <span className="text-gray-500 block">Shopping Cash</span>
                      <span className="font-black text-darkbrown-900 text-xs mt-0.5 block">₹{verifiedMember.wallets.shoppingCash.toLocaleString()}</span>
                    </div>
                    <div className="bg-amber-50 p-2 rounded-lg border border-amber-200">
                      <span className="text-amber-800 block">MG Coin</span>
                      <span className="font-black text-amber-900 text-xs mt-0.5 block">{verifiedMember.wallets.mgCoin.toLocaleString()}</span>
                    </div>
                    <div className="bg-emerald-50 p-2 rounded-lg border border-emerald-200">
                      <span className="text-emerald-800 block">Withdrawal Cash</span>
                      <span className="font-black text-emerald-900 text-xs mt-0.5 block">₹{verifiedMember.wallets.withdrawalCash.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* STEP 2: ADJUSTMENT FORM (UNLOCKED ONLY AFTER VERIFICATION) */}
            {verifiedMember ? (
              <form onSubmit={handleAdjustWallet} className="space-y-3 text-xs pt-2">
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                  Target Member Confirmed: <strong>{verifiedMember.name}</strong> ({verifiedMember.memberId})
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-darkbrown-900 mb-1">Wallet Type</label>
                    <select
                      value={adjWalletType}
                      onChange={(e) => setAdjWalletType(e.target.value as any)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 font-bold bg-white"
                    >
                      <option value="MG_COIN">MG Coin</option>
                      <option value="SHOPPING_CASH">Shopping Cash</option>
                      <option value="WITHDRAWAL_CASH">Withdrawal Cash</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-darkbrown-900 mb-1">Action Type</label>
                    <select
                      value={adjType}
                      onChange={(e) => setAdjType(e.target.value as any)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 font-bold bg-white"
                    >
                      <option value="CREDIT">CREDIT (+)</option>
                      <option value="DEBIT">DEBIT (-)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-darkbrown-900 mb-1">Amount</label>
                  <input
                    type="number"
                    required
                    placeholder="Enter amount"
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-darkbrown-900 mb-1">Audit Description / Reason <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    required
                    placeholder="Reason for adjustment"
                    value={adjDescription}
                    onChange={(e) => setAdjDescription(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs shadow-md transition-all"
                >
                  Execute Wallet Adjustment
                </button>
              </form>
            ) : (
              <div className="p-4 rounded-2xl bg-cream-50 text-gray-500 text-center text-xs font-medium border border-cream-200">
                🔒 Search and verify Member ID above to unlock wallet adjustment options.
              </div>
            )}
          </div>
        )}

        {/* TAB 9: AUDIT LOGS */}
        {activeTab === 'audit' && (
          <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-4">
            <h3 className="text-base font-black text-darkbrown-900">Admin Configuration Audit Trail</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-cream-100 text-darkbrown-900 font-black border-b border-cream-200">
                  <tr>
                    <th className="p-3">Audit ID</th>
                    <th className="p-3">Entity</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Admin ID</th>
                    <th className="p-3">Reason</th>
                    <th className="p-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-100">
                  {auditLogs.map(log => (
                    <tr key={log.audit_id} className="hover:bg-cream-50">
                      <td className="p-3 font-mono text-gray-500">#{log.audit_id}</td>
                      <td className="p-3 font-bold">{log.entity_type} ({log.entity_id})</td>
                      <td className="p-3 font-black text-amber-800">{log.action_type}</td>
                      <td className="p-3 font-bold">{log.admin_id}</td>
                      <td className="p-3 text-gray-600">{log.reason}</td>
                      <td className="p-3 text-gray-500 text-[11px]">{new Date(log.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 10: SETTINGS (TWO BANK ACCOUNTS & PRIMARY SELECTION) */}
        {activeTab === 'settings' && paymentConfig && (
          <div className="bg-white rounded-3xl border border-cream-200 shadow-sm p-6 space-y-6 max-w-4xl">
            <div>
              <h3 className="text-base font-black text-darkbrown-900">
                Activation Bank & UPI Settings (Dual Bank Accounts)
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Configure both official bank accounts and designate which one is <strong>Primary</strong>. ONLY the Primary Account will be displayed to new members for ₹1,100 payment. Existing payment history is preserved.
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const active = paymentConfig.primary_account === '2' ? '2' : '1';
                if (active === '1') {
                  const b1 = paymentConfig.bank_name_1 || paymentConfig.bank_name;
                  const h1 = paymentConfig.account_holder_name_1 || paymentConfig.account_holder_name;
                  const a1 = paymentConfig.account_number_1 || paymentConfig.account_number;
                  const i1 = paymentConfig.ifsc_code_1 || paymentConfig.ifsc_code;
                  if (!b1 || !h1 || !a1 || !i1) {
                    setStatusMessage({ text: 'Bank Account 1 is Primary: Please fill Bank Name, Account Holder, Account Number, and IFSC.', type: 'error' });
                    return;
                  }
                } else {
                  if (!paymentConfig.bank_name_2 || !paymentConfig.account_holder_name_2 || !paymentConfig.account_number_2 || !paymentConfig.ifsc_code_2) {
                    setStatusMessage({ text: 'Bank Account 2 is Primary: Please fill Bank Name, Account Holder, Account Number, and IFSC.', type: 'error' });
                    return;
                  }
                }

                try {
                  const res = await fetch('/api/mg/admin/payment-config', {
                    method: 'PUT',
                    headers: getAdminAuthHeaders(),
                    body: JSON.stringify(paymentConfig)
                  });
                  const data = await res.json();
                  if (data.success) {
                    setStatusMessage({ text: `Bank settings saved! Primary Account is Bank Account ${paymentConfig.primary_account || '1'}.`, type: 'success' });
                    fetchPaymentConfig();
                  } else {
                    setStatusMessage({ text: data.error || 'Failed to update settings', type: 'error' });
                  }
                } catch (err: any) {
                  setStatusMessage({ text: err.message, type: 'error' });
                }
              }}
              className="space-y-6 text-xs"
            >
              {/* PRIMARY ACCOUNT SELECTOR */}
              <div className="p-4 bg-amber-50 rounded-2xl border border-amber-300 space-y-2">
                <span className="text-xs font-black text-amber-900 uppercase tracking-wider block">
                  Select Primary Bank Account (Mandatory)
                </span>
                <p className="text-[11px] text-gray-600">
                  Choose which bank account will receive new ₹1,100 membership activations:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label
                    onClick={() => setPaymentConfig({ ...paymentConfig, primary_account: '1' })}
                    className={`p-3.5 rounded-2xl border cursor-pointer flex items-center justify-between transition-all ${
                      (paymentConfig.primary_account || '1') === '1'
                        ? 'bg-white border-amber-500 shadow-md ring-2 ring-amber-500'
                        : 'bg-white/60 border-cream-300 hover:bg-white'
                    }`}
                  >
                    <div>
                      <span className="font-black text-xs text-darkbrown-900 block">Bank Account 1</span>
                      <span className="text-[10px] text-gray-500">{paymentConfig.bank_name_1 || paymentConfig.bank_name || 'State Bank of India'}</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      (paymentConfig.primary_account || '1') === '1' ? 'bg-amber-600 text-white' : 'bg-gray-200 text-gray-600'
                    }`}>
                      {(paymentConfig.primary_account || '1') === '1' ? 'PRIMARY' : 'Make Primary'}
                    </span>
                  </label>

                  <label
                    onClick={() => setPaymentConfig({ ...paymentConfig, primary_account: '2' })}
                    className={`p-3.5 rounded-2xl border cursor-pointer flex items-center justify-between transition-all ${
                      paymentConfig.primary_account === '2'
                        ? 'bg-white border-amber-500 shadow-md ring-2 ring-amber-500'
                        : 'bg-white/60 border-cream-300 hover:bg-white'
                    }`}
                  >
                    <div>
                      <span className="font-black text-xs text-darkbrown-900 block">Bank Account 2</span>
                      <span className="text-[10px] text-gray-500">{paymentConfig.bank_name_2 || 'HDFC Bank'}</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      paymentConfig.primary_account === '2' ? 'bg-amber-600 text-white' : 'bg-gray-200 text-gray-600'
                    }`}>
                      {paymentConfig.primary_account === '2' ? 'PRIMARY' : 'Make Primary'}
                    </span>
                  </label>
                </div>
              </div>

              {/* DUAL ACCOUNT FORM CARDS */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* ACCOUNT 1 */}
                <div className={`p-5 rounded-2xl border space-y-3 ${
                  (paymentConfig.primary_account || '1') === '1' ? 'bg-amber-50/40 border-amber-300 ring-1 ring-amber-300' : 'bg-cream-50/50 border-cream-200'
                }`}>
                  <div className="flex items-center justify-between border-b border-cream-200 pb-2">
                    <h4 className="font-black text-darkbrown-900">Bank Account 1</h4>
                    {(paymentConfig.primary_account || '1') === '1' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-600 text-white">
                        ACTIVE PRIMARY
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Bank Name <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      required={(paymentConfig.primary_account || '1') === '1'}
                      value={paymentConfig.bank_name_1 || paymentConfig.bank_name || ''}
                      onChange={(e) => setPaymentConfig({
                        ...paymentConfig,
                        bank_name_1: e.target.value,
                        bank_name: (paymentConfig.primary_account || '1') === '1' ? e.target.value : paymentConfig.bank_name
                      })}
                      className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Account Holder Name <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      required={(paymentConfig.primary_account || '1') === '1'}
                      value={paymentConfig.account_holder_name_1 || paymentConfig.account_holder_name || ''}
                      onChange={(e) => setPaymentConfig({
                        ...paymentConfig,
                        account_holder_name_1: e.target.value,
                        account_holder_name: (paymentConfig.primary_account || '1') === '1' ? e.target.value : paymentConfig.account_holder_name
                      })}
                      className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold mb-1">Account Number <span className="text-red-500">*</span></label>
                      <input
                        type="text"
                        required={(paymentConfig.primary_account || '1') === '1'}
                        value={paymentConfig.account_number_1 || paymentConfig.account_number || ''}
                        onChange={(e) => setPaymentConfig({
                          ...paymentConfig,
                          account_number_1: e.target.value,
                          account_number: (paymentConfig.primary_account || '1') === '1' ? e.target.value : paymentConfig.account_number
                        })}
                        className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">IFSC Code <span className="text-red-500">*</span></label>
                      <input
                        type="text"
                        required={(paymentConfig.primary_account || '1') === '1'}
                        value={paymentConfig.ifsc_code_1 || paymentConfig.ifsc_code || ''}
                        onChange={(e) => setPaymentConfig({
                          ...paymentConfig,
                          ifsc_code_1: e.target.value.toUpperCase(),
                          ifsc_code: (paymentConfig.primary_account || '1') === '1' ? e.target.value.toUpperCase() : paymentConfig.ifsc_code
                        })}
                        className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono uppercase bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold mb-1">Branch</label>
                      <input
                        type="text"
                        value={paymentConfig.branch_1 || paymentConfig.branch || ''}
                        onChange={(e) => setPaymentConfig({
                          ...paymentConfig,
                          branch_1: e.target.value,
                          branch: (paymentConfig.primary_account || '1') === '1' ? e.target.value : paymentConfig.branch
                        })}
                        className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">UPI ID</label>
                      <input
                        type="text"
                        value={paymentConfig.upi_id_1 || paymentConfig.upi_id || ''}
                        onChange={(e) => setPaymentConfig({
                          ...paymentConfig,
                          upi_id_1: e.target.value,
                          upi_id: (paymentConfig.primary_account || '1') === '1' ? e.target.value : paymentConfig.upi_id
                        })}
                        className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono bg-white"
                      />
                    </div>
                  </div>

                  {/* Optional Custom QR Image Upload for Account 1 */}
                  <div className="pt-1">
                    <label className="block font-bold mb-1 text-[11px]">Custom QR Code Image (Optional — auto-generated from UPI ID if empty)</label>
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-lg bg-white border border-cream-300 hover:bg-cream-50 cursor-pointer text-[11px] font-bold flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-amber-600" />
                        <span>{paymentConfig.qr_code_url_1 ? 'Replace QR Image' : 'Upload QR Image'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/jpg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (typeof reader.result === 'string') {
                                setPaymentConfig({
                                  ...paymentConfig,
                                  qr_code_url_1: reader.result,
                                  qr_code_url: (paymentConfig.primary_account || '1') === '1' ? reader.result : paymentConfig.qr_code_url
                                });
                              }
                            };
                            reader.readAsDataURL(f);
                          }}
                        />
                      </label>
                      {paymentConfig.qr_code_url_1 && (
                        <>
                          <img src={paymentConfig.qr_code_url_1} alt="QR 1" className="w-9 h-9 rounded-lg object-contain border border-cream-300 bg-white" />
                          <button
                            type="button"
                            onClick={() => setPaymentConfig({ ...paymentConfig, qr_code_url_1: '' })}
                            className="text-[11px] text-red-600 font-bold hover:underline"
                          >
                            Clear
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* ACCOUNT 2 */}
                <div className={`p-5 rounded-2xl border space-y-3 ${
                  paymentConfig.primary_account === '2' ? 'bg-amber-50/40 border-amber-300 ring-1 ring-amber-300' : 'bg-cream-50/50 border-cream-200'
                }`}>
                  <div className="flex items-center justify-between border-b border-cream-200 pb-2">
                    <h4 className="font-black text-darkbrown-900">Bank Account 2</h4>
                    {paymentConfig.primary_account === '2' && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-600 text-white">
                        ACTIVE PRIMARY
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Bank Name <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      required={paymentConfig.primary_account === '2'}
                      value={paymentConfig.bank_name_2 || ''}
                      onChange={(e) => setPaymentConfig({
                        ...paymentConfig,
                        bank_name_2: e.target.value,
                        bank_name: paymentConfig.primary_account === '2' ? e.target.value : paymentConfig.bank_name
                      })}
                      className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-bold mb-1">Account Holder Name <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      required={paymentConfig.primary_account === '2'}
                      value={paymentConfig.account_holder_name_2 || ''}
                      onChange={(e) => setPaymentConfig({
                        ...paymentConfig,
                        account_holder_name_2: e.target.value,
                        account_holder_name: paymentConfig.primary_account === '2' ? e.target.value : paymentConfig.account_holder_name
                      })}
                      className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold mb-1">Account Number <span className="text-red-500">*</span></label>
                      <input
                        type="text"
                        required={paymentConfig.primary_account === '2'}
                        value={paymentConfig.account_number_2 || ''}
                        onChange={(e) => setPaymentConfig({
                          ...paymentConfig,
                          account_number_2: e.target.value,
                          account_number: paymentConfig.primary_account === '2' ? e.target.value : paymentConfig.account_number
                        })}
                        className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">IFSC Code <span className="text-red-500">*</span></label>
                      <input
                        type="text"
                        required={paymentConfig.primary_account === '2'}
                        value={paymentConfig.ifsc_code_2 || ''}
                        onChange={(e) => setPaymentConfig({
                          ...paymentConfig,
                          ifsc_code_2: e.target.value.toUpperCase(),
                          ifsc_code: paymentConfig.primary_account === '2' ? e.target.value.toUpperCase() : paymentConfig.ifsc_code
                        })}
                        className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono uppercase bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold mb-1">Branch</label>
                      <input
                        type="text"
                        value={paymentConfig.branch_2 || ''}
                        onChange={(e) => setPaymentConfig({
                          ...paymentConfig,
                          branch_2: e.target.value,
                          branch: paymentConfig.primary_account === '2' ? e.target.value : paymentConfig.branch
                        })}
                        className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">UPI ID</label>
                      <input
                        type="text"
                        value={paymentConfig.upi_id_2 || ''}
                        onChange={(e) => setPaymentConfig({
                          ...paymentConfig,
                          upi_id_2: e.target.value,
                          upi_id: paymentConfig.primary_account === '2' ? e.target.value : paymentConfig.upi_id
                        })}
                        className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono bg-white"
                      />
                    </div>
                  </div>

                  {/* Optional Custom QR Image Upload for Account 2 */}
                  <div className="pt-1">
                    <label className="block font-bold mb-1 text-[11px]">Custom QR Code Image (Optional — auto-generated from UPI ID if empty)</label>
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-lg bg-white border border-cream-300 hover:bg-cream-50 cursor-pointer text-[11px] font-bold flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-amber-600" />
                        <span>{paymentConfig.qr_code_url_2 ? 'Replace QR Image' : 'Upload QR Image'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/jpg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (typeof reader.result === 'string') {
                                setPaymentConfig({
                                  ...paymentConfig,
                                  qr_code_url_2: reader.result,
                                  qr_code_url: paymentConfig.primary_account === '2' ? reader.result : paymentConfig.qr_code_url
                                });
                              }
                            };
                            reader.readAsDataURL(f);
                          }}
                        />
                      </label>
                      {paymentConfig.qr_code_url_2 && (
                        <>
                          <img src={paymentConfig.qr_code_url_2} alt="QR 2" className="w-9 h-9 rounded-lg object-contain border border-cream-300 bg-white" />
                          <button
                            type="button"
                            onClick={() => setPaymentConfig({ ...paymentConfig, qr_code_url_2: '' })}
                            className="text-[11px] text-red-600 font-bold hover:underline"
                          >
                            Clear
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-cream-200">
                <span className="text-xs text-gray-500">
                  Primary Account: <strong>Bank Account {paymentConfig.primary_account || '1'}</strong> will be displayed on Membership Activation.
                </span>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black shadow-md transition-all"
                >
                  Save Two Bank Accounts Configuration
                </button>
              </div>
            </form>

            {/* Quick Member Bank Details Lookup */}
            <div className="bg-white rounded-3xl border border-cream-300 p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-black text-darkbrown-900">Member Payout Bank Accounts Directory</h4>
                  <p className="text-xs text-gray-500">
                    Inspect member primary &amp; secondary bank accounts with role-based masking and full-number reveal.
                  </p>
                </div>
                <input
                  type="text"
                  value={bankLookupQuery}
                  onChange={(e) => setBankLookupQuery(e.target.value)}
                  placeholder="Search Member ID, Name or Phone..."
                  className="px-3 py-2 rounded-xl border border-cream-300 text-xs w-full sm:w-64"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-[11px] uppercase text-gray-500">
                    <tr>
                      <th className="py-2.5 px-3">Member ID</th>
                      <th className="py-2.5 px-3">Name</th>
                      <th className="py-2.5 px-3">Bank Name</th>
                      <th className="py-2.5 px-3">Masked Account</th>
                      <th className="py-2.5 px-3">IFSC</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {members
                      .filter((m) => {
                        const q = bankLookupQuery.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          (m.member_id || '').toLowerCase().includes(q) ||
                          (m.name || '').toLowerCase().includes(q) ||
                          (m.phone || '').includes(q)
                        );
                      })
                      .slice(0, 25)
                      .map((m) => (
                        <tr key={m.member_id} className="hover:bg-cream-50/70">
                          <td className="py-2.5 px-3 font-mono font-bold text-amber-900">{m.member_id}</td>
                          <td className="py-2.5 px-3 font-semibold text-darkbrown-900">{m.name}</td>
                          <td className="py-2.5 px-3 text-gray-700">{m.bank_name || 'Not Set'}</td>
                          <td className="py-2.5 px-3 font-mono text-gray-700">{m.bank_account_number || 'Not Set'}</td>
                          <td className="py-2.5 px-3 font-mono text-gray-600">{m.bank_ifsc || '—'}</td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleOpenMemberDetails(m.member_id)}
                              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px]"
                            >
                              View Full Bank Details
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 12: INCENTIVE MANAGEMENT – CONFIGURABLE COMMISSION SETTINGS (SECTION A & B) */}
        {activeTab === 'incentives' && (
          <div className="space-y-6">
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-black text-sm text-amber-900">
                  Admin Commission Configuration (Zero Hardcoded Rates)
                </h3>
                <p className="text-amber-900/90 mt-0.5">
                  All L1–L4 percentages, enable/disable switches, and calculation bases are read dynamically from the database. Changes apply only to future transactions and never alter historical records.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  value={commissionReason}
                  onChange={(e) => setCommissionReason(e.target.value)}
                  placeholder="Optional audit reason for change..."
                  className="px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs w-56"
                />
                <button
                  type="button"
                  onClick={fetchCommissionData}
                  className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {commissionConfigs.map((cfg) => {
                const isPurchase = cfg.config_type === 'PRODUCT_PURCHASE_MG_COIN';
                const totalPct =
                  (cfg.l1_enabled ? Number(cfg.l1_percent) || 0 : 0) +
                  (cfg.l2_enabled ? Number(cfg.l2_percent) || 0 : 0) +
                  (cfg.l3_enabled ? Number(cfg.l3_percent) || 0 : 0) +
                  (cfg.l4_enabled ? Number(cfg.l4_percent) || 0 : 0);

                const updateLocal = (patch: Record<string, any>) => {
                  setCommissionConfigs((prev) =>
                    prev.map((item) => (item.config_type === cfg.config_type ? { ...item, ...patch } : item))
                  );
                };

                return (
                  <div
                    key={cfg.config_type}
                    className="bg-white rounded-3xl border border-cream-300 p-5 shadow-xs space-y-4"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-cream-200 pb-3">
                      <div>
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            isPurchase ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {isPurchase ? 'Section A • Credits MG Coin Wallet' : 'Section B • Credits Shopping Cash Wallet'}
                        </span>
                        <h4 className="text-base font-black text-darkbrown-900 mt-1.5">
                          {isPurchase
                            ? 'Product Purchase Commission – MG Coin'
                            : 'Level Upgrade Commission – Shopping Cash'}
                        </h4>
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px] font-bold bg-cream-50 px-2.5 py-1.5 rounded-xl border border-cream-200 cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={Boolean(cfg.policy_approved)}
                          onChange={(e) => updateLocal({ policy_approved: e.target.checked })}
                          className="accent-emerald-600"
                        />
                        <span className={cfg.policy_approved ? 'text-emerald-700' : 'text-amber-800'}>
                          {cfg.policy_approved ? 'Policy Active' : 'Pending Approval'}
                        </span>
                      </label>
                    </div>

                    {/* Transparent Calculation Base Documentation */}
                    <div className="p-3 rounded-2xl bg-cream-50 border border-cream-200 text-xs space-y-1">
                      <div className="font-black text-darkbrown-900 text-[11px] uppercase">
                        Calculation Base Policy: <span className="font-mono text-amber-800">{cfg.calculation_base_policy}</span>
                      </div>
                      <p className="text-gray-600 text-[11px] leading-relaxed">
                        {cfg.calculation_base_description}
                      </p>
                    </div>

                    {/* Level 1 to Level 4 Configurable Inputs */}
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      {[1, 2, 3, 4].map((lvl) => {
                        const pctKey = `l${lvl}_percent`;
                        const enKey = `l${lvl}_enabled`;
                        return (
                          <div
                            key={lvl}
                            className="p-3 rounded-2xl border border-cream-200 bg-white space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-black text-darkbrown-900">Level {lvl} (L{lvl})</span>
                              <label className="flex items-center gap-1 text-[10px] font-bold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cfg[enKey])}
                                  onChange={(e) => updateLocal({ [enKey]: e.target.checked })}
                                  className="accent-amber-600"
                                />
                                <span>{cfg[enKey] ? 'Enabled' : 'Disabled'}</span>
                              </label>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                max={50}
                                step="0.5"
                                value={cfg[pctKey]}
                                onChange={(e) => updateLocal({ [pctKey]: Number(e.target.value) })}
                                className="w-full px-2.5 py-1.5 rounded-xl border border-cream-300 font-mono font-bold text-sm"
                              />
                              <span className="font-black text-gray-500">%</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-cream-200 text-xs">
                      <div>
                        <span className="text-gray-500">Combined Active Rate:</span>{' '}
                        <strong className={`font-mono ${totalPct > 100 ? 'text-red-600' : 'text-darkbrown-900'}`}>
                          {totalPct}%
                        </strong>
                        <span className="block text-[10px] text-gray-400">
                          Last updated by {cfg.updated_by || 'System'} • {cfg.updated_at ? new Date(cfg.updated_at).toLocaleString() : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isSavingCommission === cfg.config_type}
                        onClick={() => handleSaveCommissionConfig(cfg)}
                        className="px-4 py-2 rounded-xl bg-darkbrown-900 hover:bg-darkbrown-800 text-amber-400 font-black shadow-sm disabled:opacity-50"
                      >
                        {isSavingCommission === cfg.config_type ? 'Saving...' : 'Save Settings'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Commission Distribution Ledger */}
            <div className="bg-white rounded-3xl border border-cream-300 p-5 shadow-xs space-y-3">
              <h4 className="text-sm font-black text-darkbrown-900">
                Upline Commission Ledger (Product Purchase MG Coin &amp; Level Upgrade Shopping Cash)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-[11px] uppercase text-gray-500">
                    <tr>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Source ID</th>
                      <th className="py-2.5 px-3">Buyer</th>
                      <th className="py-2.5 px-3">Beneficiary</th>
                      <th className="py-2.5 px-3">Level / %</th>
                      <th className="py-2.5 px-3">Base</th>
                      <th className="py-2.5 px-3">Credited</th>
                      <th className="py-2.5 px-3">Wallet</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {commissionLedger.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-gray-500">
                          No product purchase or level upgrade upline commissions recorded yet.
                        </td>
                      </tr>
                    ) : (
                      commissionLedger.map((row) => (
                        <tr key={row.commission_id} className="hover:bg-cream-50/70">
                          <td className="py-2 px-3 font-bold text-[11px]">
                            {row.commission_type === 'PRODUCT_PURCHASE_MG_COIN' ? 'Purchase' : 'Upgrade'}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px]">{row.source_id}</td>
                          <td className="py-2 px-3 font-mono">{row.buyer_member_id}</td>
                          <td className="py-2 px-3 font-mono font-bold text-amber-900">{row.beneficiary_member_id}</td>
                          <td className="py-2 px-3 font-mono">L{row.upline_level} ({row.commission_percent}%)</td>
                          <td className="py-2 px-3 font-mono">₹{Number(row.calculation_base_amount || 0).toLocaleString()}</td>
                          <td className="py-2 px-3 font-mono font-black text-emerald-700">
                            {row.destination_wallet === 'MG_COIN'
                              ? `${row.credited_amount} Coins`
                              : `₹${Number(row.credited_amount || 0).toLocaleString()}`}
                          </td>
                          <td className="py-2 px-3 text-[11px] font-bold">{row.destination_wallet}</td>
                          <td className="py-2 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                row.status === 'CREDITED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Commission Config Audit Trail */}
            <div className="bg-white rounded-3xl border border-cream-300 p-5 shadow-xs space-y-3">
              <h4 className="text-sm font-black text-darkbrown-900">
                Commission Configuration Audit Trail
              </h4>
              {commissionAuditLogs.length === 0 ? (
                <p className="text-xs text-gray-500">No commission configuration modifications recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {commissionAuditLogs.map((a) => (
                    <div key={a.audit_id} className="p-3 rounded-xl bg-cream-50 border border-cream-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <div>
                        <span className="font-black text-darkbrown-900">{a.config_type}</span>{' '}
                        <span className="text-gray-600">— {a.reason}</span>
                      </div>
                      <div className="text-[11px] text-gray-500 font-mono">
                        By {a.changed_by} • {new Date(a.created_at).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODAL: MEMBERSHIP APPROVAL VERIFICATION & YES / NO CONFIRMATION */}
      {approvalModalApp && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl border border-cream-300 p-6 max-w-2xl w-full shadow-2xl space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <span>Verify Payment & Confirm Membership Approval</span>
              </h3>
              <button
                type="button"
                onClick={() => !isApprovingApp && setApprovalModalApp(null)}
                className="p-1 rounded-lg hover:bg-cream-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Member & Payment Details Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-cream-50 p-4 rounded-2xl border border-cream-200 text-xs">
              <div><span className="text-gray-500">Application Code:</span> <strong className="font-mono text-amber-900">{approvalModalApp.application_code}</strong></div>
              <div><span className="text-gray-500">Member ID:</span> <strong className="font-mono text-darkbrown-900">{approvalModalApp.member_id}</strong></div>
              <div><span className="text-gray-500">Member Name:</span> <strong className="text-darkbrown-900">{approvalModalApp.member_name || 'N/A'}</strong></div>
              <div><span className="text-gray-500">Phone:</span> <strong className="font-mono">{approvalModalApp.member_phone || 'N/A'}</strong></div>
              <div><span className="text-gray-500">Email:</span> <strong>{approvalModalApp.member_email || 'N/A'}</strong></div>
              <div><span className="text-gray-500">Sponsor ID:</span> <strong className="font-mono text-purple-800">{approvalModalApp.sponsor_id || 'Direct (None)'}</strong></div>
              <div><span className="text-gray-500">Payment Method:</span> <strong>{approvalModalApp.payment_method}</strong></div>
              <div><span className="text-gray-500">Amount Paid:</span> <strong className="text-emerald-700">₹{(approvalModalApp.fee_amount || 1100).toLocaleString()}</strong></div>
              <div className="sm:col-span-2 pt-1 border-t border-cream-200">
                <span className="text-gray-500">Bank UTR / Ref Number:</span>{' '}
                <strong className="font-mono text-sm text-darkbrown-900 select-all">{approvalModalApp.payment_utr}</strong>
              </div>
              <div className="sm:col-span-2 text-[11px] text-gray-500">
                Submitted: {new Date(approvalModalApp.created_at).toLocaleString()}
              </div>
            </div>

            {/* Payment Screenshot Viewer */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-darkbrown-900 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-amber-600" />
                  <span>Uploaded Payment Screenshot</span>
                </span>
                {approvalModalApp.payment_screenshot_url && (
                  <a
                    href={approvalModalApp.payment_screenshot_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-bold text-amber-800 hover:underline flex items-center gap-1"
                  >
                    <span>Open Full Size</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {approvalModalApp.payment_screenshot_url ? (
                <div className="bg-cream-100 rounded-2xl border border-cream-300 p-3 flex items-center justify-center max-h-72 overflow-hidden">
                  <img
                    src={approvalModalApp.payment_screenshot_url}
                    alt="Member Payment Proof Screenshot"
                    className="max-h-64 w-auto object-contain rounded-xl shadow-xs bg-white"
                  />
                </div>
              ) : (
                <div className="p-6 rounded-2xl border border-dashed border-amber-300 bg-amber-50/50 text-center text-xs text-amber-900">
                  No payment screenshot was uploaded with this application. Please verify Bank UTR manually.
                </div>
              )}
            </div>

            {/* Activation Credit & Rule Notice */}
            {approvalModalApp.status === 'PENDING' && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                <div className="font-black text-emerald-900">On Clicking &ldquo;Yes, Approve Membership&rdquo;:</div>
                <ul className="list-disc list-inside text-[11px] text-emerald-800 space-y-0.5">
                  <li>Member Status becomes <strong>ACTIVE</strong> & joins Level 1 Seniority Queue</li>
                  <li><strong>₹1,000 Shopping Cash</strong> credited to Shopping Cash Wallet (One-Time)</li>
                  <li><strong>1,000 MG Coins</strong> credited to MG Coin Wallet (One-Time)</li>
                  <li>Eligible 4-Tier Referral Income distributed (<strong>L1: ₹20, L2: ₹30, L3: ₹50, L4: ₹100</strong>)</li>
                </ul>
              </div>
            )}

            {/* Final Yes / No Confirmation Footer */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-cream-200">
              {approvalModalApp.status === 'PENDING' ? (
                <>
                  <span className="text-xs font-black text-darkbrown-900">
                    Confirm final approval for {approvalModalApp.member_id}?
                  </span>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isApprovingApp}
                      onClick={() => setApprovalModalApp(null)}
                      className="px-5 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-darkbrown-900 font-black text-xs transition-all"
                    >
                      No, Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isApprovingApp}
                      onClick={handleConfirmApproveApp}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md flex items-center gap-1.5 transition-all disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      <span>{isApprovingApp ? 'Approving...' : 'Yes, Approve Membership'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="w-full flex justify-end">
                  <button
                    type="button"
                    onClick={() => setApprovalModalApp(null)}
                    className="px-5 py-2 rounded-xl bg-darkbrown-900 text-white font-black text-xs"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN FULL MEMBER PROFILE, BANK DETAILS & AUDIT HISTORY (CORRECTION 2) */}
      {(selectedMemberDetails || isLoadingMemberDetails || memberDetailsError) && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl border border-cream-300 p-6 max-w-3xl w-full shadow-2xl space-y-5 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-600" />
                <span>Full Member Profile &amp; Bank Details</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedMemberDetails(null);
                  setMemberDetailsError(null);
                  setRevealFullAccountNo(false);
                }}
                className="p-1 rounded-lg hover:bg-cream-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isLoadingMemberDetails && (
              <div className="p-8 text-center text-xs text-gray-500 font-bold">
                Loading full member profile &amp; verified bank records...
              </div>
            )}

            {memberDetailsError && !isLoadingMemberDetails && (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{memberDetailsError}</span>
              </div>
            )}

            {selectedMemberDetails && !isLoadingMemberDetails && (
              <div className="space-y-5 text-xs">
                {/* SECTION 1: FULL MEMBER PROFILE */}
                <div className="bg-cream-50 rounded-2xl border border-cream-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-sm text-amber-900">{selectedMemberDetails.profile.member_id}</span>
                      <span className="font-black text-sm text-darkbrown-900">{selectedMemberDetails.profile.full_name}</span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                      selectedMemberDetails.profile.membership_status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {selectedMemberDetails.profile.membership_status} • LEVEL {selectedMemberDetails.profile.mg_level}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div><span className="text-gray-500">Member ID:</span> <strong className="font-mono">{selectedMemberDetails.profile.member_id}</strong></div>
                    <div><span className="text-gray-500">Member Full Name:</span> <strong>{selectedMemberDetails.profile.full_name}</strong></div>
                    <div><span className="text-gray-500">Mobile Number:</span> <strong className="font-mono">{selectedMemberDetails.profile.mobile_number}</strong></div>
                    <div><span className="text-gray-500">Email Address:</span> <strong>{selectedMemberDetails.profile.email_address}</strong></div>
                    <div><span className="text-gray-500">Membership Status:</span> <strong>{selectedMemberDetails.profile.membership_status}</strong></div>
                    <div>
                      <span className="text-gray-500">Membership Activation Date:</span>{' '}
                      <strong>
                        {selectedMemberDetails.profile.membership_activation_date
                          ? new Date(selectedMemberDetails.profile.membership_activation_date).toLocaleString()
                          : 'Not yet activated'}
                      </strong>
                    </div>
                    <div><span className="text-gray-500">Referral ID:</span> <strong className="font-mono text-amber-800">{selectedMemberDetails.profile.referral_id}</strong></div>
                    <div><span className="text-gray-500">Sponsor Name:</span> <strong>{selectedMemberDetails.profile.sponsor_name || 'Direct (No Sponsor)'}</strong></div>
                    <div><span className="text-gray-500">Sponsor Member ID:</span> <strong className="font-mono text-purple-800">{selectedMemberDetails.profile.sponsor_member_id || '—'}</strong></div>
                    <div>
                      <span className="text-gray-500">Registration Date:</span>{' '}
                      <strong>{new Date(selectedMemberDetails.profile.registration_date).toLocaleString()}</strong>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-gray-500">Address:</span>{' '}
                      <strong>{selectedMemberDetails.profile.address.formatted}</strong>
                    </div>
                    <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-cream-200">
                      <div className="truncate">
                        <span className="text-gray-500">Referral Link:</span>{' '}
                        <span className="font-mono text-amber-900 font-bold select-all">{selectedMemberDetails.profile.referral_link}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigator?.clipboard?.writeText(selectedMemberDetails.profile.referral_link)}
                        className="px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 text-darkbrown-900 font-bold text-[10px] inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* SECTION 2: SEPARATE BANK DETAILS SECTION (UP TO 2 ACCOUNTS + PRIMARY + MASKING) */}
                <div className="bg-white rounded-2xl border-2 border-amber-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 pb-2">
                    <div className="flex items-center gap-2">
                      <Building className="w-4 h-4 text-amber-700" />
                      <h4 className="font-black text-darkbrown-900 text-sm">
                        Registered Bank Details ({selectedMemberDetails.bankAccounts.length})
                      </h4>
                    </div>

                    {selectedMemberDetails.canViewFullAccountNumber ? (
                      <button
                        type="button"
                        onClick={() => setRevealFullAccountNo(!revealFullAccountNo)}
                        className="px-3 py-1 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-black text-[11px] inline-flex items-center gap-1.5"
                      >
                        {revealFullAccountNo ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{revealFullAccountNo ? 'Mask Account Numbers' : 'Reveal Full Account Number'}</span>
                      </button>
                    ) : (
                      <span className="px-2.5 py-1 rounded-xl bg-gray-100 text-gray-600 font-bold text-[10px] inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        <span>Account Number Masked (Authorized Admin Only)</span>
                      </span>
                    )}
                  </div>

                  {selectedMemberDetails.bankAccounts.length === 0 ? (
                    <div className="p-4 text-center text-gray-400 font-bold bg-cream-50 rounded-xl">
                      No bank details registered by this member yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {selectedMemberDetails.bankAccounts.map((acc) => (
                        <div
                          key={acc.account_slot}
                          className={`p-4 rounded-2xl border space-y-1.5 ${
                            acc.is_primary
                              ? 'bg-emerald-50/60 border-emerald-300 ring-1 ring-emerald-300'
                              : 'bg-cream-50 border-cream-200'
                          }`}
                        >
                          <div className="flex items-center justify-between pb-1.5 border-b border-cream-200">
                            <span className="font-black text-darkbrown-900">Bank Account {acc.account_slot}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              acc.is_primary ? 'bg-emerald-600 text-white' : 'bg-gray-200 text-gray-700'
                            }`}>
                              {acc.is_primary ? 'PRIMARY BANK' : 'SECONDARY'}
                            </span>
                          </div>
                          <div><span className="text-gray-500">Account Holder:</span> <strong>{acc.account_holder_name || '—'}</strong></div>
                          <div><span className="text-gray-500">Bank Name:</span> <strong>{acc.bank_name || '—'}</strong></div>
                          <div>
                            <span className="text-gray-500">Account Number:</span>{' '}
                            <strong className="font-mono text-darkbrown-900">
                              {selectedMemberDetails.canViewFullAccountNumber && revealFullAccountNo
                                ? acc.account_number
                                : acc.account_number_masked}
                            </strong>
                          </div>
                          <div><span className="text-gray-500">IFSC Code:</span> <strong className="font-mono">{acc.ifsc_code || '—'}</strong></div>
                          <div><span className="text-gray-500">UPI ID:</span> <strong className="font-mono text-amber-900">{acc.upi_id || '—'}</strong></div>
                          <div className="pt-1.5 border-t border-cream-200 text-[10px] text-gray-500 space-y-0.5">
                            <div>Added: {acc.created_at ? new Date(acc.created_at).toLocaleString() : '—'}</div>
                            <div>Last Updated: {acc.updated_at ? new Date(acc.updated_at).toLocaleString() : '—'}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* SECTION 3: BANK DETAILS AUDIT HISTORY */}
                <div className="bg-cream-50 rounded-2xl border border-cream-200 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-darkbrown-900 flex items-center gap-1.5">
                      <History className="w-4 h-4 text-amber-700" />
                      <span>Bank Details Change Audit History ({selectedMemberDetails.bankAuditHistory.length})</span>
                    </h4>
                    <span className="text-[10px] text-gray-500 font-bold">Immutable Audit Log (Masked)</span>
                  </div>

                  {selectedMemberDetails.bankAuditHistory.length === 0 ? (
                    <p className="text-[11px] text-gray-400">No bank modification audit records yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {selectedMemberDetails.bankAuditHistory.map((h) => (
                        <div key={h.audit_id} className="p-2.5 rounded-xl bg-white border border-cream-200 text-[11px] space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-amber-900">
                              Slot {h.account_slot} • {h.action_type}
                            </span>
                            <span className="text-[10px] text-gray-500">
                              {new Date(h.created_at).toLocaleString()} ({h.changed_by})
                            </span>
                          </div>
                          {h.previous_details && (
                            <div className="text-gray-500">
                              <strong>Previous:</strong> {h.previous_details.bank_name} ({h.previous_details.account_number_masked}) • IFSC: {h.previous_details.ifsc_code} • Primary: {h.previous_details.is_primary ? 'Yes' : 'No'}
                            </div>
                          )}
                          {h.new_details && (
                            <div className="text-emerald-800">
                              <strong>Updated:</strong> {h.new_details.bank_name} ({h.new_details.account_number_masked}) • IFSC: {h.new_details.ifsc_code} • Primary: {h.new_details.is_primary ? 'Yes' : 'No'}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMemberDetails(null);
                      setRevealFullAccountNo(false);
                    }}
                    className="px-5 py-2 rounded-xl bg-darkbrown-900 text-white font-black text-xs"
                  >
                    Close Member Profile
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: PROCESS CASH PAYOUT WITH BANK UTR & VERIFIED MEMBER BANK DETAILS */}
      {payoutModalReq && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl border border-cream-300 p-6 max-w-xl w-full shadow-2xl space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-amber-600" />
                <span>Review Member Bank Details &amp; Process Payout</span>
              </h3>
              <button onClick={() => setPayoutModalReq(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-cream-50 p-4 rounded-2xl text-xs space-y-1.5 border border-cream-200">
              <div className="flex items-center justify-between">
                <div><strong>Request Code:</strong> <span className="font-mono">{payoutModalReq.request_code}</span></div>
                <button
                  type="button"
                  onClick={() => handleOpenMemberDetails(payoutModalReq.member_id)}
                  className="text-[11px] font-bold text-amber-800 hover:underline inline-flex items-center gap-1"
                >
                  <Eye className="w-3 h-3" />
                  <span>Full Member Profile</span>
                </button>
              </div>
              <div><strong>Member ID:</strong> <span className="font-mono font-bold text-amber-800">{payoutModalReq.member_id}</span></div>
              <div><strong>Option:</strong> {payoutModalReq.chosen_option}</div>
              <div className="text-sm font-black text-emerald-700 pt-1">
                Net Cash Bank Transfer: ₹{payoutModalReq.requested_cash_withdrawal.toLocaleString()}
              </div>
            </div>

            {/* Verified Member Bank Details Panel right inside Withdrawal Review */}
            <div className="bg-emerald-50/50 p-4 rounded-2xl border border-emerald-200 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-black text-emerald-950 flex items-center gap-1.5">
                  <Building className="w-4 h-4 text-emerald-700" />
                  <span>Member Bank Details for Payout</span>
                </span>
                {payoutReviewDetails?.memberBankDetails?.canViewFullAccountNumber && (
                  <button
                    type="button"
                    onClick={() => setRevealPayoutAccountNo(!revealPayoutAccountNo)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold text-[10px] inline-flex items-center gap-1"
                  >
                    {revealPayoutAccountNo ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{revealPayoutAccountNo ? 'Mask' : 'Reveal Full A/C'}</span>
                  </button>
                )}
              </div>

              {isLoadingPayoutReview ? (
                <div className="text-[11px] text-gray-500">Verifying member bank details...</div>
              ) : (
                <div className="space-y-1.5">
                  <div className="bg-white p-3 rounded-xl border border-emerald-200 space-y-1">
                    <div className="text-[10px] font-black text-emerald-800 uppercase">Submitted Payout Bank Account</div>
                    <div><strong>Holder:</strong> {payoutReviewDetails?.request?.bank_account_holder || payoutModalReq.bank_account_holder || '—'}</div>
                    <div><strong>Bank:</strong> {payoutReviewDetails?.request?.bank_name || payoutModalReq.bank_name || '—'}</div>
                    <div>
                      <strong>Account Number:</strong>{' '}
                      <span className="font-mono font-bold">
                        {payoutReviewDetails?.memberBankDetails?.canViewFullAccountNumber && revealPayoutAccountNo
                          ? payoutReviewDetails.request.bank_account_number
                          : (payoutReviewDetails?.request?.bank_account_number_masked || payoutModalReq.bank_account_number)}
                      </span>
                    </div>
                    <div><strong>IFSC:</strong> <span className="font-mono">{payoutReviewDetails?.request?.bank_ifsc || payoutModalReq.bank_ifsc || '—'}</span></div>
                    <div><strong>UPI ID:</strong> <span className="font-mono">{payoutReviewDetails?.request?.upi_id || payoutModalReq.upi_id || '—'}</span></div>
                  </div>

                  {payoutReviewDetails?.memberBankDetails?.primaryBankAccount && (
                    <div className="text-[11px] text-emerald-900 px-1">
                      <strong>Profile Primary Bank:</strong> {payoutReviewDetails.memberBankDetails.primaryBankAccount.bank_name} • A/C:{' '}
                      <span className="font-mono">
                        {payoutReviewDetails.memberBankDetails.canViewFullAccountNumber && revealPayoutAccountNo
                          ? payoutReviewDetails.memberBankDetails.primaryBankAccount.account_number
                          : payoutReviewDetails.memberBankDetails.primaryBankAccount.account_number_masked}
                      </span>{' '}
                      • IFSC: <span className="font-mono">{payoutReviewDetails.memberBankDetails.primaryBankAccount.ifsc_code}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleRecordPayout} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-darkbrown-900 mb-1">
                  Bank UTR / Transaction Reference Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. UTR123456789012"
                  value={payoutUtr}
                  onChange={(e) => setPayoutUtr(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300 font-mono font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-darkbrown-900 mb-1">Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. NEFT transfer via SBI NetBanking"
                  value={payoutRemarks}
                  onChange={(e) => setPayoutRemarks(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-cream-300"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayoutModalReq(null)}
                  className="px-4 py-2 rounded-xl font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPayout}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black shadow-md flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Confirm Payout & Update Status</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT / ADD LEVEL */}
      {(editingLevel || isAddingLevel) && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-cream-300 p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-cream-200 pb-3">
              <h3 className="text-base font-black text-darkbrown-900 flex items-center gap-2">
                <Layers className="w-5 h-5 text-amber-600" />
                <span>{editingLevel ? `Edit Level ${editingLevel.level_number}` : 'Add Dynamic Level'}</span>
              </h3>
              <button onClick={() => { setEditingLevel(null); setIsAddingLevel(false); }}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLevel} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Level Number</label>
                  <input
                    type="number"
                    disabled={!!editingLevel}
                    value={levelFormData.level_number}
                    onChange={(e) => setLevelFormData({ ...levelFormData, level_number: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono disabled:bg-cream-100"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Level Name</label>
                  <input
                    type="text"
                    required
                    value={levelFormData.name}
                    onChange={(e) => setLevelFormData({ ...levelFormData, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Upgrade Fee (₹)</label>
                  <input
                    type="number"
                    required
                    value={levelFormData.upgrade_amount}
                    onChange={(e) => setLevelFormData({ ...levelFormData, upgrade_amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Qualifying Count/Slot</label>
                  <input
                    type="number"
                    required
                    value={levelFormData.required_qualifying_count}
                    onChange={(e) => setLevelFormData({ ...levelFormData, required_qualifying_count: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Max Slots</label>
                  <input
                    type="number"
                    required
                    value={levelFormData.max_slots_per_member}
                    onChange={(e) => setLevelFormData({ ...levelFormData, max_slots_per_member: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Incentive / Slot (₹)</label>
                  <input
                    type="number"
                    required
                    value={levelFormData.incentive_amount_per_slot}
                    onChange={(e) => setLevelFormData({ ...levelFormData, incentive_amount_per_slot: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Audit Reason</label>
                <input
                  type="text"
                  required
                  placeholder="Reason for change"
                  value={levelFormData.reason}
                  onChange={(e) => setLevelFormData({ ...levelFormData, reason: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => { setEditingLevel(null); setIsAddingLevel(false); }}
                  className="px-4 py-2 rounded-xl font-bold text-gray-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black shadow-md"
                >
                  Save Rules
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
