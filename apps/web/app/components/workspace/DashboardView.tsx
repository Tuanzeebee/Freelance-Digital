"use client";

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import dynamic from 'next/dynamic';
import CallLayer from './chat/CallLayer';
import { useConversations } from '@/lib/chat';
import { ProfileLevelNudge } from './ProfileLevelCard';
import { TourProvider } from '../tour/TourProvider';
import type { BillingView } from '../billing/BillingWorkspace';
import LimitBanner from '../billing/LimitBanner';
import LimitReachedDialog from '../billing/LimitReachedDialog';
import PlanActivatedDialog from '../billing/PlanActivatedDialog';
import WorkspaceShell from './WorkspaceShell';
import WorkspaceHero from './WorkspaceHero';
import type { ContractTab } from '../contracts/ContractDetail';
import { isSandbox } from '@/lib/sandboxWallet';
import { canSell, canUseRole, getSession, isModerator, useSession } from '@/lib/session';

// Each screen is its own chunk: the workspace loads the one that is open, and a menu entry warms its
// screen on hover/focus (SCREENS[id]()), so the click rarely waits. Keys are sidebar ids.
const SCREENS = {
  'post-job': () => import('../client/ClientPostJobView'),
  'manage-jobs': () => import('../client/ClientManageJobs'),
  'job-applicants': () => import('../client/JobApplicantsView'),
  'ai-suggest': () => import('../client/ClientAISuggest'),
  'close-job': () => import('../client/ClientCloseJob'),
  'ai-matching': () => import('../client/ClientAIMatchingView'),
  'job-recommendations': () => import('../freelancer/FreelancerRecommendations'),
  'job-list': () => import('../freelancer/FreelancerJobListView'),
  'apply-job': () => import('../freelancer/FreelancerApplyJobView'),
  'my-proposals': () => import('../freelancer/MyProposalsView'),
  invitations: () => import('../freelancer/MyInvitationsView'),
  contracts: () => import('../contracts/ContractsView'),
  'in-progress': () => import('../contracts/InProgressView'),
  messages: () => import('./ChatMessagesView'),
  profile: () => import('./MyProfileView'),
  wallet: () => import('../wallet/SandboxWalletView'),
  'stake-overview': () => import('../wallet/StakeOverviewView'),
  spending: () => import('./SpendingDashboardView'),
  earnings: () => import('./EarningsDashboardView'),
  'financial-report': () => import('./FinancialReportExportView'),
  transactions: () => import('./EscrowView'),
  escrow: () => import('../marketplace/MyOrdersView'),
  disputes: () => import('../marketplace/MyCasesView'),
  'staff-disputes': () => import('../admin/DisputeConsoleView'),
  'staff-wallets': () => import('../admin/ArbiterWalletsView'),
  'kyc-review': () => import('../admin/KycReviewView'),
  billing: () => import('../billing/BillingWorkspace'),
  settings: () => import('../shared/SettingsView'),
  cart: () => import('../marketplace/CartView'),
  'asset-marketplace': () => import('../marketplace/AssetMarketplaceView'),
  'asset-upload': () => import('../marketplace/UploadAssetView'),
  'asset-details': () => import('../marketplace/AssetDetailsView'),
  'asset-search': () => import('../marketplace/AssetSearchView'),
  'asset-update': () => import('../marketplace/AssetUpdateView'),
  'asset-unlist': () => import('../marketplace/AssetUnlistView'),
  'asset-preview-watermark': () => import('../presentation/AssetPreviewWatermarkView'),
  'asset-verify-ownership': () => import('../marketplace/VerifyNFTOwnershipView'),
  'asset-analytics': () => import('../marketplace/AssetAnalyticsView'),
  'asset-duplicate-fork': () => import('../marketplace/AssetDuplicateForkView'),
};
const SCREEN_ALIAS: Record<string, keyof typeof SCREENS> = { 'asset-orders': 'escrow', 'edit-job': 'post-job' };
const prefetchScreen = (id: string) => {
  const key = (SCREEN_ALIAS[id] ?? id) as keyof typeof SCREENS;
  SCREENS[key]?.().catch(() => {}); // a failed warm-up is retried by the real load on click
};
// Same box as the screens' own first paint, so opening one doesn't jump the layout.
const ScreenLoading = () => <div aria-busy="true" className="h-64 rounded-2xl bg-white/60 dark:bg-white/[0.04] motion-safe:animate-pulse" />;
const screen = <P,>(load: () => Promise<{ default: React.ComponentType<P> }>) => dynamic(load, { ssr: false, loading: ScreenLoading });

const ClientPostJobView = screen(SCREENS['post-job']);
const ClientManageJobs = screen(SCREENS['manage-jobs']);
const JobApplicantsView = screen(SCREENS['job-applicants']);
const ClientAISuggest = screen(SCREENS['ai-suggest']);
const ClientCloseJob = screen(SCREENS['close-job']);
const ClientAIMatchingView = screen(SCREENS['ai-matching']);
const FreelancerRecommendations = screen(SCREENS['job-recommendations']);
const FreelancerJobListView = screen(SCREENS['job-list']);
const FreelancerApplyJobView = screen(SCREENS['apply-job']);
const MyProposalsView = screen(SCREENS['my-proposals']);
const MyInvitationsView = screen(SCREENS['invitations']);
const ContractsView = screen(SCREENS['contracts']);
const InProgressView = screen(SCREENS['in-progress']);
const ChatMessagesView = screen(SCREENS['messages']);
const MyProfileView = screen(SCREENS['profile']);
const SandboxWalletView = screen(SCREENS['wallet']);
const StakeOverviewView = screen(SCREENS['stake-overview']);
const SpendingDashboardView = screen(SCREENS['spending']);
const EarningsDashboardView = screen(SCREENS['earnings']);
const FinancialReportExportView = screen(SCREENS['financial-report']);
const EscrowView = screen(SCREENS['transactions']);
const MyOrdersView = screen(SCREENS['escrow']);
const MyCasesView = screen(SCREENS['disputes']);
const DisputeConsoleView = screen(SCREENS['staff-disputes']);
const ArbiterWalletsView = screen(SCREENS['staff-wallets']);
const KycReviewView = screen(SCREENS['kyc-review']);
const BillingWorkspace = screen(SCREENS['billing']);
const SettingsView = screen(SCREENS['settings']);
const CartView = screen(SCREENS['cart']);
const AssetMarketplaceView = screen(SCREENS['asset-marketplace']);
const UploadAssetView = screen(SCREENS['asset-upload']);
const AssetDetailsView = screen(SCREENS['asset-details']);
const AssetSearchView = screen(SCREENS['asset-search']);
const AssetUpdateView = screen(SCREENS['asset-update']);
const AssetUnlistView = screen(SCREENS['asset-unlist']);
const AssetPreviewWatermarkView = screen(SCREENS['asset-preview-watermark']);
const VerifyNFTOwnershipView = screen(SCREENS['asset-verify-ownership']);
const AssetAnalyticsView = screen(SCREENS['asset-analytics']);
const AssetDuplicateForkView = screen(SCREENS['asset-duplicate-fork']);

import { useJob, type Job, type JobView } from '../../../lib/jobs';
import { readNav, useOpenRequests, writeNav } from '@/lib/nav';

import { 
  FolderGit, 
  MessageSquare, 
  Wallet, 
  ShoppingBag, 
  Settings, 
  Gem,
  TrendingUp, 
  Eye, 
  Clock, 
  ShieldCheck,
  Zap,
  PlusCircle,
  List,
  FileCheck,
  Star,
  ShieldAlert,
  Gavel,
  KeyRound,
  FileText,
  FileSpreadsheet,
  DollarSign,
  Send,
  Mail,
  ListChecks
} from 'lucide-react';

interface DashboardViewProps {
  lang: 'VN' | 'EN';
  setLang?: (lang: 'VN' | 'EN') => void;
  onBack?: () => void;
  currentUser?: { email: string; fullName: string } | null;
  onLogout?: () => void;
  theme: 'light' | 'dark';
  setTheme?: (theme: 'light' | 'dark') => void;
  initialActiveSidebar?: string;
  initialUserRole?: 'client' | 'freelancer';
}

export default function DashboardView({ 
  lang, 
  theme,
  setTheme,
  initialActiveSidebar,
  initialUserRole
}: DashboardViewProps) {
  // Dual-role selection; Prova Admin is its own view (ClientLayout, isAdmin).
  const [userRole, setUserRole] = useState<'client' | 'freelancer'>(initialUserRole || 'client');
  
  // Active sub-page tab state. Default depends on the active role
  const [requestedSidebar, setActiveSidebarState] = useState<string>(initialActiveSidebar || (initialUserRole === 'freelancer' ? 'job-recommendations' : 'spending'));
  const session = useSession();
  // The wallet screen is the testnet wallet of sandbox accounts (ADR-054); anyone else would
  // only see sample figures, so its entries are hidden and any other way in (header search,
  // account menu, a notification, a saved link) shows the default tab instead.
  const sandbox = isSandbox(session);
  const activeSidebar = requestedSidebar === 'wallet' && session && !sandbox
    ? (userRole === 'freelancer' ? 'job-recommendations' : 'spending')
    : requestedSidebar;
  const [conversationId, setConversationId] = useState<string | undefined>(() => initialActiveSidebar === 'messages' ? readNav().conversation : undefined);
  const [chatContext, setChatContext] = useState<string | undefined>(() => initialActiveSidebar === 'messages' ? readNav().cctx : undefined);
  // Asset Hub selection; declared before the open-request handler, which can set it.
  const [assetSearchQuery, setAssetSearchQuery] = useState<string>(() => (initialActiveSidebar === 'asset-search' ? readNav().q ?? '' : ''));
  const [selectedAssetId, setSelectedAssetId] = useState<string>(() => (initialActiveSidebar === 'asset-details' ? readNav().asset ?? '' : ''));
  // An asset draft an MCP app made without a file (ADR-060): the upload screen finishes it.
  const [uploadDraftId] = useState<string>(() => (initialActiveSidebar === 'asset-upload' ? readNav().draft ?? '' : ''));
  /** Cart item to preselect when the cart tab opens from one item's Buy button. */
  const [cartPreselect, setCartPreselect] = useState<string | undefined>();
  // true only after "Edit job" on the matching screen: the wizard re-opens createdJob instead of an empty form.
  const [editingJob, setEditingJob] = useState(false);
  // Any navigation (sidebar, mobile tabs, "post a new job" buttons) leaves edit mode, so the wizard can't
  // silently update the published job; "Edit job" re-enters it right after navigating.
  const setActiveSidebar = (id: string) => {
    setEditingJob(false);
    setContractId(null);
    setActiveSidebarState(id);
  };
  // The contract open on the contracts tab (null = the list); from ?contract= on reload.
  const [contractId, setContractId] = useState<string | null>(() => (initialActiveSidebar === 'contracts' ? readNav().contract ?? null : null));
  // The tab it is open on: "board" is its task board (?ctab=board), "deliveries" its deliveries, "doc" the document.
  const [contractTab, setContractTab] = useState<ContractTab>(() => {
    const ctab = initialActiveSidebar === 'contracts' ? readNav().ctab : undefined;
    return ctab === 'board' || ctab === 'deliveries' ? ctab : 'doc';
  });
  const openContract = (id: string, tab: ContractTab = 'doc') => {
    setActiveSidebar('contracts');
    setContractId(id);
    setContractTab(tab);
  };

  // Store previous props to adjust state during render when props change (official React recommended pattern)
  const [prevProps, setPrevProps] = useState({ initialActiveSidebar, initialUserRole });
  if (prevProps.initialActiveSidebar !== initialActiveSidebar || prevProps.initialUserRole !== initialUserRole) {
    setPrevProps({ initialActiveSidebar, initialUserRole });
    // Only the prop that changed: a role switch from the account menu has already opened its tab.
    if (initialActiveSidebar && initialActiveSidebar !== prevProps.initialActiveSidebar) {
      setActiveSidebar(initialActiveSidebar);
    }
    if (initialUserRole && initialUserRole !== prevProps.initialUserRole) {
      setUserRole(initialUserRole);
    }
  }
  
  // Dynamic project creation details
  const [createdJob, setCreatedJob] = useState<Job | null>(null);
  // Selected job for apply proposal
  const [selectedJobData, setSelectedJobData] = useState<JobView | null>(null);
  // Selected job to close/delete
  const [selectedCloseJob, setSelectedCloseJob] = useState<JobView | null>(null);

  // Applicants page (client): the job and the tab it opens on
  const [selectedApplicantsJob, setSelectedApplicantsJob] = useState<JobView | null>(null);
  const [applicantsTab, setApplicantsTab] = useState<'applicants' | 'viewers'>('applicants');
  // The edit page of an open job (spec 2026-10-20-dot1 D14); a draft still opens in the wizard.
  const [selectedEditJob, setSelectedEditJob] = useState<JobView | null>(null);

  // A tab about one job opens once that job is fetched: from the URL on reload (lib/nav: tab, role and job id),
  // or through openJob (the header bell). The job itself is never carried, always refetched.
  const [pendingOpen, setPendingOpen] = useState<{ jobId: string; tab: string } | null>(() => {
    const nav = readNav();
    return nav.job && nav.tab && nav.tab === initialActiveSidebar ? { jobId: nav.job, tab: nav.tab } : null;
  });
  const { data: pendingJob, isError: pendingFailed } = useJob(pendingOpen?.jobId);
  if (pendingOpen && (pendingJob || pendingFailed)) {
    setPendingOpen(null);
    if (!pendingJob) {
      setActiveSidebarState(userRole === 'freelancer' ? 'job-list' : 'manage-jobs');
    } else if (pendingOpen.tab === 'apply-job') {
      setSelectedJobData(pendingJob);
    } else if (pendingOpen.tab === 'close-job') {
      setSelectedCloseJob(pendingJob);
    } else if (pendingOpen.tab === 'job-applicants') {
      setSelectedApplicantsJob(pendingJob);
      setApplicantsTab('applicants');
    } else if (pendingOpen.tab === 'edit-job') {
      // only an open job is edited in place; one closed since the link was written goes back to the list
      if (pendingJob.job.status === 'open') setSelectedEditJob(pendingJob);
      else setActiveSidebarState('manage-jobs');
    } else {
      setCreatedJob(pendingJob.job);
      if (pendingOpen.tab === 'post-job') setEditingJob(true);
    }
  }
  const openJob = (jobId: string, tab: 'apply-job' | 'job-applicants' | 'edit-job' | 'ai-matching') => {
    // Drop the tab's previous job so it never shows while the requested one loads.
    if (tab === 'apply-job') setSelectedJobData(null);
    else if (tab === 'job-applicants') setSelectedApplicantsJob(null);
    else if (tab === 'ai-matching') setCreatedJob(null); // matching a reopened job for a replacement (Đợt 3 B10)
    else setSelectedEditJob(null);
    setActiveSidebar(tab);
    setPendingOpen({ jobId, tab });
  };
  // A case to open on the disputes tab (from an order, or from a dispute notification).
  const [openCase, setOpenCase] = useState<{ no: string; n: number }>();
  const showCase = (no: string) => { setOpenCase((o) => ({ no, n: (o?.n ?? 0) + 1 })); setActiveSidebar('disputes'); };
  useOpenRequests((r) => {
    if (r.role && canUseRole(getSession(), r.role)) setUserRole(r.role);
    if (r.jobId && (r.tab === 'apply-job' || r.tab === 'job-applicants' || r.tab === 'ai-matching')) openJob(r.jobId, r.tab);
    else if (r.tab === 'contracts' && r.contractId) openContract(r.contractId, r.contractTab);
    else if (r.tab === 'disputes' && r.caseNo) showCase(r.caseNo);
    else {
      if (r.tab === 'messages') { setConversationId(r.conversationId); setChatContext(r.chatContext); }
      if (r.tab === 'asset-details' && r.assetId) setSelectedAssetId(r.assetId);
      if (r.tab === 'cart') setCartPreselect(r.assetId);
      setActiveSidebar(r.tab);
    }
  });
  // A job tab without its job (old link, job gone) falls back to the list instead of a blank panel.
  if (
    !pendingOpen &&
    ((activeSidebar === 'apply-job' && !selectedJobData) ||
      (activeSidebar === 'close-job' && !selectedCloseJob) ||
      (activeSidebar === 'job-applicants' && !selectedApplicantsJob) ||
      (activeSidebar === 'edit-job' && !selectedEditJob))
  ) {
    setActiveSidebarState(activeSidebar === 'apply-job' ? 'job-list' : 'manage-jobs');
  }
  const navJobId = activeSidebar === 'apply-job' ? selectedJobData?.job.id
    : activeSidebar === 'close-job' ? selectedCloseJob?.job.id
    : activeSidebar === 'job-applicants' ? selectedApplicantsJob?.job.id
    : activeSidebar === 'edit-job' ? selectedEditJob?.job.id
    : activeSidebar === 'ai-matching' || activeSidebar === 'ai-suggest' || (activeSidebar === 'post-job' && editingJob) ? createdJob?.id
    : undefined;
  const navReady = !pendingOpen;
  // Opened from a URL that already names a tab (reload, Back): the first write only tidies that URL.
  const tidyFirstWrite = useRef(true);
  useEffect(() => {
    if (!navReady) return;
    const contract = activeSidebar === 'contracts' ? contractId ?? '' : '';
    const ctab = contract && contractTab !== 'doc' ? contractTab : '';
    const replace = tidyFirstWrite.current && !!readNav().tab;
    tidyFirstWrite.current = false;
    writeNav({ role: userRole, tab: activeSidebar, job: navJobId ?? '', contract, ctab, conversation: activeSidebar === 'messages' ? conversationId ?? '' : '', cctx: activeSidebar === 'messages' ? chatContext ?? '' : '', asset: activeSidebar === 'asset-details' ? selectedAssetId : '', q: activeSidebar === 'asset-search' ? assetSearchQuery : '', draft: activeSidebar === 'asset-upload' ? uploadDraftId : '' }, { replace });
  }, [navReady, userRole, activeSidebar, navJobId, contractId, contractTab, conversationId, chatContext, selectedAssetId, assetSearchQuery, uploadDraftId]);


  // Asset Hub (asset-service): views load their own data; only the selection lives here.
  const chatConversations = useConversations(session?.accountId ?? "");
  const chatUnread = chatConversations.data?.reduce((total, c) => total + c.unread, 0) ?? 0;
  const seller = canSell(session);
  // Each open (dialog, banner) starts the billing tab on the view it asked for.
  const [billingOpen, setBillingOpen] = useState<{ view: BillingView; n: number }>({ view: 'plan', n: 0 });
  const openBilling = (view: BillingView) => { setBillingOpen((o) => ({ view, n: o.n + 1 })); setActiveSidebar('billing'); };
  // Moderators rule on disputes from here (admins have Prova Admin); the server checks every call.
  const kycReviewItem: { id: string; label: string; icon: typeof ShieldCheck; badge?: string }[] = isModerator(session) ? [
    { id: 'kyc-review', label: lang === 'VN' ? "Duyệt KYC" : "KYC Review", icon: ShieldCheck },
    { id: 'staff-disputes', label: lang === 'VN' ? "Xét xử tranh chấp" : "Dispute review", icon: Gavel },
    { id: 'staff-wallets', label: lang === 'VN' ? "Ví trọng tài" : "Arbiter wallets", icon: KeyRound },
  ] : [];

  // Translations matching Vietnamese exactly from mockup and high quality English equivalents
  const t = {
    VN: {
      sidebar: {
        brand: "Prova",
        overview: "Tổng quan",
        messages: "Tin nhắn",
        wallet: "Ví",
        nfts: "NFT của tôi",
        portfolio: "Portfolio",
        orders: "Đơn hàng",
        favorites: "Yêu thích",
        settings: "Cài đặt",
        profile: "Trang cá nhân",
        role: "Freelancer"
      },
      wallet: {
        title: "Ví của tôi",
        desc: "Quản lý tài sản số và giao dịch của bạn",
        deposit: "Nạp",
        withdraw: "Rút",
        transfer: "Chuyển",
        estAsset: "Tổng tài sản ước tính",
        days7: "7 ngày",
        bal: "Số dư ví",
        escrow: "Đang ký quỹ",
        pending: "Chờ nhận",
        received: "Đã nhận",
        assetHeader: "Tài sản",
        assetCol: "Tài sản",
        balCol: "Số dư",
        priceCol: "Giá (USD)",
        valCol: "Giá trị (USD)"
      },
      messages: {
        title: "Tin nhắn",
        inbox: "Hộp thư",
        archive: "Lưu trữ",
        searchPlaceholder: "Tìm kiếm tin nhắn...",
        online: "Online",
        typePlaceholder: "Nhập tin nhắn..."
      },
      project: {
        back: "Quay lại",
        title: "Thiết kế Website Landing Page",
        statusInProgress: "Đang thực hiện",
        statusCompleted: "Giao dịch hoàn thành!",
        statusCompletedDesc: "Dự án đã được hoàn thành và thanh toán thành công.",
        client: "Client",
        budget: "Ngân sách",
        deadline: "Hạn chót",
        id: "ID dự án",
        tabSummary: "Tổng quan",
        tabReqs: "Yêu cầu",
        tabProgress: "Tiến độ",
        tabPayment: "Thanh toán",
        tabChat: "Tin nhắn",
        tabFiles: "Tệp tin",
        descTitle: "Mô tả dự án",
        descContent: "Thiết kế website landing page cho sản phẩm SaaS quản lý công việc. Yêu cầu giao diện hiện đại, tối ưu UX/UI và responsive trên mọi thiết bị.",
        progressTitle: "Tiến độ dự án",
        paymentInfo: "Thông tin thanh toán",
        totalBudget: "Tổng ngân sách",
        escrowAmt: "Đã ký quỹ",
        releasedAmt: "Đã giải ngân",
        remainingAmt: "Còn lại",
        escrowBoxTitle: "Escrow thông minh",
        escrowBoxDesc: "600 USDC đã được client ký quỹ. Tiền sẽ được giải ngân khi bạn và client xác nhận hoàn thành dự án.",
        completedGrid: {
          project: "Dự án",
          client: "Client",
          amount: "Số tiền",
          time: "Hoàn thành lúc",
          tx: "Mã giao dịch",
          nft: "NFT bàn giao",
          etherscan: "Xem trên Etherscan"
        },
        nftOwnership: "NFT Ownership",
        nftMinted: "Tài sản đã được mint NFT",
        nftDesc: "Quyền sở hữu và bằng chứng bàn giao đã được lưu trữ trên blockchain.",
        viewMyNFT: "Xem NFT của tôi",
        backToProject: "Quay về dự án",
        subTabInProgress: "Màn hình dự án đang làm",
        subTabSuccess: "Màn hình giao dịch thành công"
      }
    },
    EN: {
      sidebar: {
        brand: "Prova",
        overview: "Overview",
        messages: "Messages",
        wallet: "Wallet",
        nfts: "My NFTs",
        portfolio: "Portfolio",
        orders: "Orders",
        favorites: "Favorites",
        settings: "Settings",
        profile: "User Profile",
        role: "Freelancer"
      },
      wallet: {
        title: "My Wallet",
        desc: "Manage your digital assets and transactions",
        deposit: "Deposit",
        withdraw: "Withdraw",
        transfer: "Transfer",
        estAsset: "Estimated Total Assets",
        days7: "7 days",
        bal: "Wallet Balance",
        escrow: "In Escrow",
        pending: "Pending",
        received: "Received",
        assetHeader: "Assets",
        assetCol: "Asset",
        balCol: "Balance",
        priceCol: "Price (USD)",
        valCol: "Value (USD)"
      },
      messages: {
        title: "Messages",
        inbox: "Inbox",
        archive: "Archive",
        searchPlaceholder: "Search messages...",
        online: "Online",
        typePlaceholder: "Type a message..."
      },
      project: {
        back: "Back",
        title: "Landing Page Website Design",
        statusInProgress: "In Progress",
        statusCompleted: "Transaction Complete!",
        statusCompletedDesc: "The project has been completed and payment was successful.",
        client: "Client",
        budget: "Budget",
        deadline: "Deadline",
        id: "Project ID",
        tabSummary: "Overview",
        tabReqs: "Requirements",
        tabProgress: "Progress",
        tabPayment: "Payment",
        tabChat: "Messages",
        tabFiles: "Files",
        descTitle: "Project Description",
        descContent: "Design a website landing page for a task management SaaS product. Modern UI/UX layout optimized for smooth experience and mobile responsive on all devices.",
        progressTitle: "Project Progress",
        paymentInfo: "Payment Summary",
        totalBudget: "Total Budget",
        escrowAmt: "Deposited Escrow",
        releasedAmt: "Released",
        remainingAmt: "Remaining",
        escrowBoxTitle: "Smart Escrow",
        escrowBoxDesc: "600 USDC has been safely locked in smart escrow by client. Funds will be released upon mutual completion.",
        completedGrid: {
          project: "Project",
          client: "Client",
          amount: "Amount",
          time: "Completed at",
          tx: "Transaction Hash",
          nft: "Deliverable NFT",
          etherscan: "View on Etherscan"
        },
        nftOwnership: "NFT Ownership",
        nftMinted: "Asset minted as NFT",
        nftDesc: "Ownership rights and delivery proof have been cryptographically secured on chain.",
        viewMyNFT: "View My NFTs",
        backToProject: "Back to Project",
        subTabInProgress: "Project Working Screen",
        subTabSuccess: "Transaction Completed Screen"
      }
    }
  }[lang];

  const roleItems = (userRole === 'client' ? [
    { id: 'manage-jobs', label: lang === 'VN' ? "Quản lý Job" : "Manage Jobs", icon: List },
    { id: 'contracts', label: lang === 'VN' ? "Hợp đồng" : "Contracts", icon: FileText },
    { id: 'messages', label: lang === 'VN' ? "Tin nhắn" : "Messages", icon: MessageSquare, badge: chatUnread ? String(chatUnread) : undefined },
    { id: 'spending', label: lang === 'VN' ? "Tổng quan chi tiêu" : "Spending overview", icon: DollarSign },
    { id: 'wallet', label: lang === 'VN' ? "Ví & Thanh toán" : "Recruiter Wallet", icon: Wallet },
    { id: 'financial-report', label: lang === 'VN' ? "Export Báo cáo tài chính" : "Financial Report", icon: FileSpreadsheet },
    { id: 'escrow', label: lang === 'VN' ? "Giao dịch bảo chứng" : "Escrow Security", icon: ShieldCheck },
    { id: 'transactions', label: lang === 'VN' ? "Lịch sử giao dịch" : "Transaction History", icon: Clock },
    { id: 'disputes', label: lang === 'VN' ? "Tranh chấp & Bản quyền" : "Disputes & Copyright", icon: ShieldAlert },
    ...kycReviewItem,
    { id: 'billing', label: lang === 'VN' ? "Gói & AI Credit" : "Plan & AI Credits", icon: Gem },
    { id: 'settings', label: lang === 'VN' ? "Cài đặt" : "Settings", icon: Settings }
  ] : [
    { id: 'earnings', label: lang === 'VN' ? "Tổng quan thu nhập" : "Earnings overview", icon: TrendingUp },
    { id: 'job-recommendations', label: lang === 'VN' ? "Job Recommendations" : "Job Recommend", icon: Star },
    { id: 'job-list', label: lang === 'VN' ? "Danh sách Job" : "Job Board", icon: List },
    { id: 'my-proposals', label: lang === 'VN' ? "Đề xuất của tôi" : "My proposals", icon: Send },
    { id: 'invitations', label: lang === 'VN' ? "Lời mời" : "Invitations", icon: Mail },
    { id: 'contracts', label: lang === 'VN' ? "Hợp đồng" : "Contracts", icon: FileText },
    { id: 'in-progress', label: lang === 'VN' ? "Đang làm" : "In progress", icon: ListChecks },
    { id: 'messages', label: lang === 'VN' ? "Tin nhắn" : "Messages", icon: MessageSquare, badge: chatUnread ? String(chatUnread) : undefined },
    { id: 'wallet', label: lang === 'VN' ? "Thu nhập & Ví" : "Earnings & Wallet", icon: Wallet },
    { id: 'financial-report', label: lang === 'VN' ? "Export Báo cáo tài chính" : "Financial Report", icon: FileSpreadsheet },
    { id: 'escrow', label: lang === 'VN' ? "Giao dịch bảo chứng" : "Escrow Security", icon: ShieldCheck },
    { id: 'transactions', label: lang === 'VN' ? "Lịch sử giao dịch" : "Transaction History", icon: Clock },
    { id: 'disputes', label: lang === 'VN' ? "Tranh chấp & Bản quyền" : "Disputes & Copyright", icon: ShieldAlert },
    ...kycReviewItem,
    { id: 'billing', label: lang === 'VN' ? "Gói & AI Credit" : "Plan & AI Credits", icon: Gem },
    { id: 'settings', label: lang === 'VN' ? "Cài đặt" : "Settings", icon: Settings }
  ]).filter((item) => item.id !== 'wallet' || sandbox);
  const assetItems = [
    { id: 'asset-marketplace', label: lang === 'VN' ? "Marketplace" : "Marketplace", icon: ShoppingBag },
    { id: 'asset-orders', label: lang === 'VN' ? "Đơn hàng của tôi" : "My orders", icon: FileText },
    ...(seller ? [
    { id: 'asset-unlist', label: lang === 'VN' ? "Tài sản của tôi" : "My assets", icon: FolderGit },
    { id: 'asset-update', label: lang === 'VN' ? "Sửa thông tin & giá" : "Edit details & price", icon: FileCheck },
    { id: 'asset-preview-watermark', label: lang === 'VN' ? "Xem trước như người mua" : "Buyer preview", icon: Eye },
    { id: 'asset-analytics', label: lang === 'VN' ? "Thống kê tài sản" : "Asset analytics", icon: TrendingUp },
    { id: 'asset-duplicate-fork', label: lang === 'VN' ? "Phiên bản mới" : "New version", icon: PlusCircle },
    ] : []),
    { id: 'asset-verify-ownership', label: lang === 'VN' ? "Xác minh sở hữu" : "Verify ownership", icon: ShieldCheck }
  ];
  const mobileTabs = (userRole === 'client'
    ? [['manage-jobs', 'Manage Jobs'], ['contracts', 'Contracts'], ['wallet', 'Wallet'], ['transactions', 'Tx History']]
    : [['job-list', 'Job Board'], ['contracts', 'Contracts'], ['wallet', 'Earnings'], ['transactions', 'Tx History']]
  ).filter(([id]) => id !== 'wallet' || sandbox).map(([id, label]) => ({ id, label, icon: List }));
  // A sub-page keeps its menu entry lit: applicants / edit / post / close under Manage Jobs, apply under the Job Board.
  const isActive = (id: string) => activeSidebar === id
    || (id === 'manage-jobs' && ['job-applicants', 'edit-job', 'post-job', 'close-job', 'ai-matching'].includes(activeSidebar))
    || (id === 'job-list' && activeSidebar === 'apply-job');

  // Class .dark chỉ nằm trên <html> (do ClientLayout + inline script quản lý).
  // Không add thêm ở wrapper này để mọi variant dark: ăn theo một nguồn duy nhất.
  return (
    <TourProvider role={userRole} screen={activeSidebar} lang={lang}>
    <WorkspaceShell
      page={`${userRole}/${activeSidebar}`}
      section={lang === 'VN' ? 'Bảng điều khiển' : 'Dashboard'}
      breadcrumb={activeSidebar}
      roleLabel={userRole}
      // calls ring on every tab, not only while the messages tab is open (ADR-034)
      before={session && <CallLayer lang={lang} />}
      headerRight={
        <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-extrabold">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span>Arbitrum L2</span>
        </div>
      }
      groups={[
        { items: roleItems },
        { title: lang === 'VN' ? "CHỢ TÀI SẢN SỐ" : "ASSET MARKETPLACE", items: assetItems, tourId: 'sidebar-assets' },
      ]}
      mobileTabs={mobileTabs}
      isActive={isActive}
      onSelect={setActiveSidebar}
      onPrefetch={prefetchScreen}
      mainClassName={activeSidebar === 'asset-details' ? 'max-w-[1600px]' : 'max-w-[1280px]'}
    >
          <LimitReachedDialog lang={lang} onOpen={openBilling} />
          <PlanActivatedDialog lang={lang} onOpen={openBilling} />
          {activeSidebar !== 'billing' && <LimitBanner lang={lang} seller={seller} onOpen={() => openBilling('limits')} />}
          <AnimatePresence mode="wait">
            
            {/* SCREEN 1: POST JOB VIEW (CLIENT) */}
            {activeSidebar === 'post-job' && (
              <motion.div
                key="post-job-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <ClientPostJobView 
                  // New key when edit mode ends: a fresh, empty form instead of the edited job's state.
                  key={editingJob && createdJob ? `edit-${createdJob.id}` : 'new'}
                  lang={lang} 
                  theme={theme} 
                  initialJob={editingJob ? createdJob ?? undefined : undefined}
                  onContinueToMatching={(job) => {
                    setCreatedJob(job);
                    setActiveSidebar('ai-matching');
                  }}
                />
              </motion.div>
            )}

            {/* SCREEN 1B: MANAGE JOBS VIEW (CLIENT) */}
            {activeSidebar === 'manage-jobs' && (
              <motion.div
                key="manage-jobs-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <ClientManageJobs 
                  lang={lang} 
                  theme={theme} 
                  onNavigateToPostJob={() => setActiveSidebar('post-job')}
                  onNavigateToCloseJob={(job) => {
                    setSelectedCloseJob(job);
                    setActiveSidebar('close-job');
                  }}
                  onNavigateToAISuggest={(view) => {
                    setCreatedJob(view.job);
                    setActiveSidebar('ai-suggest');
                  }}
                  onEditJob={(view) => {
                    if (view.job.status === 'open') {
                      openJob(view.job.id, 'edit-job');
                      return;
                    }
                    setCreatedJob(view.job);
                    setActiveSidebar('post-job');
                    setEditingJob(true);
                  }}
                  onOpenApplicants={(view, tab) => {
                    setSelectedApplicantsJob(view);
                    setApplicantsTab(tab ?? 'applicants');
                    setActiveSidebar('job-applicants');
                  }}
                  onOpenMatching={(v) => { setCreatedJob(v.job); setActiveSidebar('ai-matching'); }} // the only way into AI Matching (ADR-058)
                  onOpenContract={(id) => openContract(id, 'board')}
                />
              </motion.div>
            )}

            {/* SCREEN 1B'': EDIT AN OPEN JOB (CLIENT) */}
            {activeSidebar === 'edit-job' && (
              <motion.div
                key="edit-job-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                {selectedEditJob && (
                  <ClientPostJobView
                    key={`edit-${selectedEditJob.job.id}`}
                    lang={lang}
                    theme={theme}
                    layout="edit"
                    initialJob={selectedEditJob.job}
                    onContinueToMatching={() => setActiveSidebar('manage-jobs')}
                    onSaved={() => setActiveSidebar('manage-jobs')}
                    onCancel={() => setActiveSidebar('manage-jobs')}
                  />
                )}
              </motion.div>
            )}

            {/* SCREEN 1B': APPLICANTS OF ONE JOB (CLIENT) */}
            {activeSidebar === 'job-applicants' && (
              <motion.div
                key="job-applicants-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                {selectedApplicantsJob && (
                  <JobApplicantsView
                    key={`${selectedApplicantsJob.job.id}-${applicantsTab}`}
                    lang={lang}
                    theme={theme}
                    job={selectedApplicantsJob}
                    initialTab={applicantsTab}
                    onBack={() => setActiveSidebar('manage-jobs')}
                    onOpenContract={openContract}
                  />
                )}
              </motion.div>
            )}

            {/* SCREEN 1C: AI SUGGEST PRICE VIEW (CLIENT) */}
            {activeSidebar === 'ai-suggest' && (
              <motion.div
                key="ai-suggest-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <ClientAISuggest 
                  lang={lang} 
                  theme={theme} 
                  job={createdJob ?? undefined}
                  onBack={() => setActiveSidebar('manage-jobs')}
                  onNext={() => setActiveSidebar('ai-matching')}
                />
              </motion.div>
            )}

            {/* SCREEN 1D: CLOSE/DELETE JOB VIEW (CLIENT) */}
            {activeSidebar === 'close-job' && (
              <motion.div
                key="close-job-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <ClientCloseJob 
                  lang={lang} 
                  theme={theme} 
                  selectedJob={selectedCloseJob || undefined}
                  onBack={() => setActiveSidebar('manage-jobs')}
                  onConfirmSuccess={() => {
                    setActiveSidebar('manage-jobs');
                  }}
                />
              </motion.div>
            )}

            {/* SCREEN 1E: JOB RECOMMENDATIONS VIEW (FREELANCER) */}
            {activeSidebar === 'job-recommendations' && (
              <motion.div
                key="job-recommendations-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <ProfileLevelNudge lang={lang} onOpen={() => setActiveSidebar('profile')} />
                <FreelancerRecommendations 
                  lang={lang} 
                  theme={theme} 
                  onSelectJob={(job) => {
                    setSelectedJobData(job);
                    setActiveSidebar('apply-job');
                  }}
                  onViewAllJobs={() => setActiveSidebar('job-list')}
                />
              </motion.div>
            )}

            {/* SCREEN 2: AI MATCHING ENGINE VIEW (CLIENT) */}
            {activeSidebar === 'ai-matching' && (
              <motion.div
                key="ai-matching-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <ClientAIMatchingView 
                  lang={lang} 
                  theme={theme} 
                  job={createdJob ?? undefined}
                  onBack={() => setActiveSidebar('manage-jobs')}
                  onEditJob={() => {
                    setActiveSidebar('post-job');
                    setEditingJob(true);
                  }}
                />
              </motion.div>
            )}

            {/* SCREEN 3: JOB BOARD VIEW (FREELANCER) */}
            {activeSidebar === 'job-list' && (
              <motion.div
                key="job-list-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <FreelancerJobListView 
                  lang={lang} 
                  theme={theme} 
                  onSelectJob={(job) => {
                    setSelectedJobData(job);
                    setActiveSidebar('apply-job');
                  }}
                />
              </motion.div>
            )}

            {/* FREELANCER: MY PROPOSALS AND INVITATIONS */}
            {activeSidebar === 'my-proposals' && (
              <motion.div
                key="my-proposals-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <MyProposalsView lang={lang} onOpenJob={(id) => openJob(id, 'apply-job')} />
              </motion.div>
            )}
            {activeSidebar === 'invitations' && (
              <motion.div
                key="invitations-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <MyInvitationsView lang={lang} onOpenJob={(id) => openJob(id, 'apply-job')} />
              </motion.div>
            )}

            {/* SCREEN 4: APPLY TO JOB PROPOSAL VIEW (FREELANCER) */}
            {activeSidebar === 'apply-job' && (
              <motion.div
                key="apply-job-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                {selectedJobData && (
                  // keyed by job: the form's prefilled price and days (and anything typed) belong to one job
                  <FreelancerApplyJobView
                    key={selectedJobData.job.id}
                    lang={lang}
                    theme={theme}
                    job={selectedJobData}
                    onViewProfile={() => setActiveSidebar('profile')}
                    onBack={() => {
                      setActiveSidebar('job-list');
                    }}
                    onSubmitSuccess={() => {
                      setActiveSidebar('job-list');
                    }}
                  />
                )}
              </motion.div>
            )}

            {/* WALLET VIEW */}
            {activeSidebar === 'wallet' && sandbox && (
              <motion.div
                key="wallet-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <SandboxWalletView lang={lang} />
              </motion.div>
            )}

            {/* TRANSACTIONS VIEW */}
            {activeSidebar === 'transactions' && (
              <motion.div
                key="transactions-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <EscrowView lang={lang} theme={theme} defaultTab="history" hideHeaderAndSidebar={true} />
              </motion.div>
            )}

            {/* MARKETPLACE CART (ADR-047) */}
            {activeSidebar === 'cart' && (
              <motion.div
                key="cart-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                {/* Keyed so a new preselect starts a fresh selection. */}
                <CartView key={cartPreselect ?? 'all'} lang={lang} preselect={cartPreselect} />
              </motion.div>
            )}

            {/* ESCROW SECURITY VIEW */}
            {activeSidebar === 'escrow' && (
              <motion.div
                key="escrow-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <MyOrdersView lang={lang} onOpenCase={showCase} onOpenAsset={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-details'); }} />
              </motion.div>
            )}

            {/* DISPUTES & COPYRIGHT VIEW */}
            {activeSidebar === 'disputes' && (
              <motion.div
                key="disputes-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <MyCasesView key={openCase?.n ?? 0} lang={lang} initialCase={openCase?.no} />
              </motion.div>
            )}

            {activeSidebar === 'staff-disputes' && (
              <motion.div key="staff-disputes-screen" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }} transition={{ duration: 0.35 }}>
                <DisputeConsoleView lang={lang} onOpenWallets={() => setActiveSidebar('staff-wallets')} />
              </motion.div>
            )}

            {activeSidebar === 'staff-wallets' && (
              <motion.div key="staff-wallets-screen" initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -15 }} transition={{ duration: 0.35 }}>
                <ArbiterWalletsView lang={lang} />
              </motion.div>
            )}

            {activeSidebar === 'kyc-review' && (
              <motion.div
                key="kyc-review-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <KycReviewView lang={lang} />
              </motion.div>
            )}

            {/* CONTRACTS LIFECYCLE MANAGEMENT VIEW */}
            {activeSidebar === 'contracts' && (
              <motion.div
                key="contracts-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <ContractsView
                  lang={lang}
                  role={userRole}
                  contractId={contractId ?? undefined}
                  onOpen={(id) => {
                    setContractTab('doc'); // another contract opens on its document, not on the last tab
                    setContractId(id);
                  }}
                  initialTab={contractTab}
                  onTabChange={setContractTab}
                />
              </motion.div>
            )}

            {/* SIGNED CONTRACTS WITH THEIR TASK BOARDS (FREELANCER) */}
            {activeSidebar === 'in-progress' && (
              <motion.div
                key="in-progress-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <div className="space-y-5 text-left">
                  <WorkspaceHero
                    art="inprogress"
                    title={lang === 'VN' ? 'Đang làm' : 'In progress'}
                    subtitle={lang === 'VN' ? 'Hợp đồng đã ký và tiến độ bảng task của từng dự án.' : 'Your signed contracts and the progress of each task board.'}
                  />
                  <InProgressView lang={lang} role="freelancer" onOpen={(id) => openContract(id, 'board')} />
                </div>
              </motion.div>
            )}

            {/* MESSAGES/CHAT VIEW */}
            {activeSidebar === 'messages' && (
              <motion.div
                key="messages-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <ChatMessagesView lang={lang} theme={theme} conversationId={conversationId} onConversationChange={(id) => { setConversationId(id); setChatContext(undefined); }} chatContext={chatContext} onChatContextChange={setChatContext} />
              </motion.div>
            )}

            {/* PROFILE VIEW */}
            {activeSidebar === 'profile' && (
              <motion.div
                key="profile-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <MyProfileView lang={lang} theme={theme} />
              </motion.div>
            )}

            {/* PLAN & AI CREDITS (ADR-048) */}
            {activeSidebar === 'billing' && (
              <motion.div
                key="billing-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <BillingWorkspace key={billingOpen.n} lang={lang} seller={seller} initialView={billingOpen.view} />
              </motion.div>
            )}

            {/* SETTINGS VIEW */}
            {activeSidebar === 'settings' && (
              <motion.div
                key="settings-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <SettingsView 
                  lang={lang} 
                  theme={theme} 
                  setTheme={setTheme} 
                  onNavigateToProfile={() => setActiveSidebar('profile')}
                  role={userRole}
                  onOpenScreen={setActiveSidebar}
                />
              </motion.div>
            )}

            {/* ASSET HUB (asset-service) */}
            {activeSidebar === 'asset-marketplace' && (
              <motion.div
                key="asset-marketplace-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <AssetMarketplaceView
                  lang={lang}
                  theme={theme}
                  onSelectAsset={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-details'); }}
                  onNavigateToSearch={(q) => { setAssetSearchQuery(q); setActiveSidebar('asset-search'); }}
                  onNavigateToUpload={() => setActiveSidebar('asset-upload')}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-upload' && (
              <motion.div
                key="asset-upload-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <UploadAssetView
                  lang={lang}
                  theme={theme}
                  draftAssetId={uploadDraftId || undefined}
                  onNavigateToMarketplace={() => setActiveSidebar('asset-marketplace')}
                  onOpenAsset={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-details'); }}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-details' && (
              <motion.div
                key="asset-details-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <AssetDetailsView
                  key={selectedAssetId}
                  lang={lang}
                  theme={theme}
                  assetId={selectedAssetId}
                  onBack={() => setActiveSidebar('asset-marketplace')}
                  onEdit={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-update'); }}
                  onNewVersion={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-duplicate-fork'); }}
                  onOpenAsset={(id) => setSelectedAssetId(id)}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-search' && (
              <motion.div
                key="asset-search-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <AssetSearchView
                  lang={lang}
                  theme={theme}
                  initialQuery={assetSearchQuery}
                  onQueryChange={setAssetSearchQuery}
                  onSelectAsset={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-details'); }}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-update' && (
              <motion.div
                key="asset-update-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <AssetUpdateView
                  lang={lang}
                  theme={theme}
                  assetId={selectedAssetId || undefined}
                  onBack={() => setActiveSidebar('asset-unlist')}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-orders' && (
              <motion.div
                key="asset-orders-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <MyOrdersView lang={lang} onOpenCase={showCase} onOpenAsset={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-details'); }} />
              </motion.div>
            )}

            {activeSidebar === 'asset-unlist' && (
              <motion.div
                key="asset-unlist-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <AssetUnlistView
                  lang={lang}
                  theme={theme}
                  onOpenAsset={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-details'); }}
                  onEdit={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-update'); }}
                  onUpload={() => setActiveSidebar('asset-upload')}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-preview-watermark' && (
              <motion.div
                key="asset-preview-watermark-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <AssetPreviewWatermarkView
                  lang={lang}
                  theme={theme}
                  assetId={selectedAssetId || undefined}
                  onBack={() => setActiveSidebar('asset-unlist')}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-verify-ownership' && (
              <motion.div
                key="asset-verify-ownership-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <VerifyNFTOwnershipView
                  lang={lang}
                  theme={theme}
                  assetId={selectedAssetId || undefined}
                  onBack={() => setActiveSidebar('asset-marketplace')}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-analytics' && (
              <motion.div
                key="asset-analytics-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <AssetAnalyticsView
                  lang={lang}
                  theme={theme}
                  onBack={() => setActiveSidebar('asset-unlist')}
                />
              </motion.div>
            )}

            {activeSidebar === 'asset-duplicate-fork' && (
              <motion.div
                key="asset-duplicate-fork-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <AssetDuplicateForkView
                  lang={lang}
                  theme={theme}
                  assetId={selectedAssetId || undefined}
                  onBack={() => setActiveSidebar('asset-unlist')}
                  onOpenAsset={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-details'); }}
                />
              </motion.div>
            )}

            {/* SPENDING DASHBOARD (CLIENT) */}
            {activeSidebar === 'spending' && (
              <motion.div
                key="spending-dashboard-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <ProfileLevelNudge lang={lang} onOpen={() => setActiveSidebar('profile')} />
                <SpendingDashboardView 
                  lang={lang} 
                  theme={theme} 
                  onNavigateToEscrow={() => setActiveSidebar('escrow')}
                  onNavigateToWallet={() => setActiveSidebar('wallet')}
                  onNavigateToMarketplace={() => setActiveSidebar('asset-marketplace')}
                  onNavigateToPostJob={() => setActiveSidebar('post-job')}
                  onNavigateToReport={() => setActiveSidebar('financial-report')}
                />
              </motion.div>
            )}

            {/* EARNINGS OVERVIEW (FREELANCER) */}
            {activeSidebar === 'earnings' && (
              <motion.div
                key="earnings-dashboard-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <EarningsDashboardView
                  lang={lang}
                  onNavigateToJobBoard={() => setActiveSidebar('job-list')}
                  onNavigateToUpload={() => setActiveSidebar('asset-upload')}
                  onNavigateToReport={() => setActiveSidebar('financial-report')}
                />
              </motion.div>
            )}

            {/* STAKE OVERVIEW (FREELANCER) */}
            {activeSidebar === 'stake-overview' && (
              <motion.div
                key="stake-overview-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <StakeOverviewView 
                  lang={lang} 
                  theme={theme} 
                  onNavigateToWallet={() => setActiveSidebar('wallet')}
                  onNavigateToEscrow={() => setActiveSidebar('escrow')}
                />
              </motion.div>
            )}

            {/* EXPORT FINANCIAL REPORT (FREELANCER & CLIENT) */}
            {activeSidebar === 'financial-report' && (
              <motion.div
                key="financial-report-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <FinancialReportExportView 
                  lang={lang} 
                  theme={theme} 
                  userRole={userRole}
                  onBack={() => setActiveSidebar(userRole === 'client' ? 'spending' : 'earnings')}
                />
              </motion.div>
            )}

            {/* FALLBACK GENERAL SUBVIEWS FOR PLACEHOLDER TABS */}
            {(!['wallet', 'messages', 'contracts', 'in-progress', 'profile', 'settings', 'billing', 'post-job', 'ai-matching', 'job-list', 'apply-job', 'manage-jobs', 'job-applicants', 'edit-job', 'my-proposals', 'invitations', 'ai-suggest', 'job-recommendations', 'close-job', 'asset-marketplace', 'asset-orders', 'cart', 'asset-upload', 'asset-details', 'asset-search', 'asset-update', 'asset-unlist', 'asset-preview-watermark', 'asset-verify-ownership', 'asset-analytics', 'asset-duplicate-fork', 'transactions', 'disputes', 'kyc-review', 'escrow', 'spending', 'earnings', 'stake-overview', 'financial-report'].includes(activeSidebar)) && (
              <motion.div
                key="fallback-placeholder"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className="min-h-[400px] flex flex-col items-center justify-center bg-white dark:bg-[#121824] border border-border-primary/60 rounded-3xl p-8 text-center space-y-4 shadow-sm"
              >
                <div className="w-14 h-14 rounded-full bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center scale-110">
                  <Zap className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl font-extrabold font-heading text-text-primary uppercase tracking-wider">
                    {(t.sidebar as Record<string, string>)[activeSidebar] || "Feature"}
                  </h2>
                  <p className="text-xs text-text-muted max-w-sm font-semibold leading-relaxed">
                    {lang === 'VN' 
                      ? 'Tính năng này đang được phát triển theo lộ trình Arbitrum L2 và Smart Contract Security.' 
                      : 'This module is actively being compiled as part of the Arbitrum L2 and secure smart contract roadmap.'}
                  </p>
                </div>
                <button 
                  onClick={() => setActiveSidebar(userRole === 'client' ? 'manage-jobs' : 'job-list')}
                  className="px-5 py-2.5 bg-brand-cobalt text-white hover:bg-[#0042D0] text-xs font-extrabold rounded-xl shadow-md shadow-[#0052FF]/10 transition-transform active:scale-95 cursor-pointer"
                >
                  {lang === 'VN' ? 'Về Bảng điều khiển' : 'Go to Dashboard'}
                </button>
              </motion.div>
            )}

          </AnimatePresence>
    </WorkspaceShell>
    </TourProvider>
  );
}
