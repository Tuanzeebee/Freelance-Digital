"use client";

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import MyWalletView from '../wallet/MyWalletView';
import ChatMessagesView from './ChatMessagesView';
import ProfileView from './ProfileView';
import PortfolioView from './PortfolioView';
import SettingsView from '../shared/SettingsView';
import ClientPostJobView from '../client/ClientPostJobView';
import ClientAIMatchingView from '../client/ClientAIMatchingView';
import FreelancerJobListView from '../freelancer/FreelancerJobListView';
import FreelancerApplyJobView from '../freelancer/FreelancerApplyJobView';
import ClientManageJobs from '../client/ClientManageJobs';
import JobApplicantsView from '../client/JobApplicantsView';
import MyProposalsView from '../freelancer/MyProposalsView';
import MyInvitationsView from '../freelancer/MyInvitationsView';
import ClientAISuggest from '../client/ClientAISuggest';
import FreelancerRecommendations from '../freelancer/FreelancerRecommendations';
import ClientCloseJob from '../client/ClientCloseJob';
import EscrowView from './EscrowView';
import DisputeView from '../admin/DisputeView';
import AdminWorkspaceView from '../admin/AdminWorkspaceView';
import ContractsView from '../contracts/ContractsView';
import InProgressView from '../contracts/InProgressView';

// Asset Hub NFT Marketplace views
import UploadAssetView from '../marketplace/UploadAssetView';
import AssetMarketplaceView from '../marketplace/AssetMarketplaceView';
import { canSell, useSession } from '@/lib/session';
import AssetDetailsView from '../marketplace/AssetDetailsView';
import MyOrdersView from '../marketplace/MyOrdersView';
import AssetSearchView from '../marketplace/AssetSearchView';

// Image Mockup Screens
import AssetUpdateView from '../marketplace/AssetUpdateView';
import AssetUnlistView from '../marketplace/AssetUnlistView';
import AssetPreviewWatermarkView from '../presentation/AssetPreviewWatermarkView';
import VerifyNFTOwnershipView from '../marketplace/VerifyNFTOwnershipView';
import AssetAnalyticsView from '../marketplace/AssetAnalyticsView';
import AssetDuplicateForkView from '../marketplace/AssetDuplicateForkView';
import ForgotPasswordView from '../auth/ForgotPasswordView';

// Financial & Management Views
import SpendingDashboardView from './SpendingDashboardView';
import StakeOverviewView from '../wallet/StakeOverviewView';
import FinancialReportExportView from './FinancialReportExportView';
import UserManagementView from '../admin/UserManagementView';
import { useJob, type Job, type JobView } from '../../../lib/jobs';
import { readNav, useOpenRequests, writeNav } from '@/lib/nav';

import { 
  FolderGit, 
  MessageSquare, 
  Wallet, 
  Award, 
  ShoppingBag, 
  Settings, 
  ChevronDown, 
  TrendingUp, 
  Eye, 
  Clock, 
  ShieldCheck,
  Zap,
  User,
  PlusCircle,
  Brain,
  List,
  FileCheck,
  UserCheck,
  Star,
  Trash2,
  ShieldAlert,
  FileText,
  Sun,
  Moon,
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
  toggleTheme?: () => void;
  initialActiveSidebar?: string;
  initialUserRole?: 'client' | 'freelancer' | 'admin';
}

export default function DashboardView({ 
  lang, 
  onBack, 
  theme,
  setTheme,
  toggleTheme,
  initialActiveSidebar,
  initialUserRole
}: DashboardViewProps) {
  // Handle dark mode toggle across both global state & direct DOM/localStorage fallback
  const handleToggleTheme = () => {
    if (toggleTheme) {
      toggleTheme();
      return;
    }
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    if (setTheme) {
      setTheme(nextTheme);
    } else {
      const root = document.documentElement;
      if (nextTheme === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      localStorage.setItem('theme', nextTheme);
    }
  };

  // Dual-role selection: 'client', 'freelancer', or 'admin' matching mockup roles
  const [userRole, setUserRole] = useState<'client' | 'freelancer' | 'admin'>(initialUserRole || 'client');
  
  // Active sub-page tab state. Default depends on the active role
  const [activeSidebar, setActiveSidebarState] = useState<string>(initialActiveSidebar || (initialUserRole === 'freelancer' ? 'job-recommendations' : 'post-job'));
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
  // The tab it is open on: "board" is its task board (?ctab=board), "doc" the document.
  const [contractTab, setContractTab] = useState<'doc' | 'board'>(() => (initialActiveSidebar === 'contracts' && readNav().ctab === 'board' ? 'board' : 'doc'));
  const openContract = (id: string, tab: 'doc' | 'board' = 'doc') => {
    setActiveSidebar('contracts');
    setContractId(id);
    setContractTab(tab);
  };

  // Store previous props to adjust state during render when props change (official React recommended pattern)
  const [prevProps, setPrevProps] = useState({ initialActiveSidebar, initialUserRole });
  if (prevProps.initialActiveSidebar !== initialActiveSidebar || prevProps.initialUserRole !== initialUserRole) {
    setPrevProps({ initialActiveSidebar, initialUserRole });
    if (initialActiveSidebar) {
      setActiveSidebar(initialActiveSidebar);
    }
    if (initialUserRole) {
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
  useOpenRequests((r) => {
    if (r.role) setUserRole(r.role);
    if (r.jobId && (r.tab === 'apply-job' || r.tab === 'job-applicants' || r.tab === 'ai-matching')) openJob(r.jobId, r.tab);
    else if (r.tab === 'contracts' && r.contractId) openContract(r.contractId, r.contractTab);
    else setActiveSidebar(r.tab);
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
  useEffect(() => {
    const contract = activeSidebar === 'contracts' ? contractId ?? '' : '';
    const ctab = contract && contractTab === 'board' ? 'board' : '';
    if (navReady) writeNav({ role: userRole, tab: activeSidebar, job: navJobId ?? '', contract, ctab });
  }, [navReady, userRole, activeSidebar, navJobId, contractId, contractTab]);


  // Asset Hub (asset-service): views load their own data; only the selection lives here.
  const session = useSession();
  const seller = canSell(session);
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [assetSearchQuery, setAssetSearchQuery] = useState<string>('');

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

  if (userRole === 'admin') {
    return (
      <AdminWorkspaceView 
        lang={lang} 
        theme={theme} 
        setTheme={setTheme}
        onBack={onBack ? onBack : () => {
          setUserRole('client');
          setActiveSidebar('post-job');
        }} 
      />
    );
  }

  // Class .dark chỉ nằm trên <html> (do ClientLayout + inline script quản lý).
  // Không add thêm ở wrapper này để mọi variant dark: ăn theo một nguồn duy nhất.
  return (
    <div data-workspace-page={`${userRole}/${activeSidebar}`} data-workspace-surface="canvas" className="flex w-full min-h-screen bg-[#F4F6F9] dark:bg-[#0D111A] text-text-primary transition-colors duration-350">
      
      {/* ---------------- SIDBAR CONTAINER (Matching exact mock branding and font) ---------------- */}
      <aside data-workspace-surface="nav" className="w-64 hidden lg:flex flex-col bg-white dark:bg-[#121824] border-r border-border-primary/60 transition-colors duration-300">
        {/* ROLE TOGGLE SWITCHER (🏢 Client Mode vs 💻 Freelancer Mode) */}
        <div className="p-4 border-b border-border-primary/40">
          <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 rounded-xl p-1 relative flex items-center gap-1">
            <button 
              onClick={() => {
                setUserRole('client');
                setActiveSidebar('post-job');
              }}
              className={`flex-1 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer text-center ${
                userRole === 'client' 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              🏢 Client
            </button>
            <button 
              onClick={() => {
                setUserRole('freelancer');
                setActiveSidebar('job-list');
              }}
              className={`flex-1 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer text-center ${
                userRole === 'freelancer' 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              💻 Free
            </button>
          </div>
        </div>

        {/* Sidebar Nav Items */}
        <nav className="flex-1 px-4 py-4 space-y-1">
          {/* CLIENT SIDEBAR ITEMS */}
          {userRole === 'client' && [
            { id: 'post-job', label: lang === 'VN' ? "Đăng Job mới" : "Post Job", icon: PlusCircle },
            { id: 'manage-jobs', label: lang === 'VN' ? "Quản lý Job" : "Manage Jobs", icon: List },
            { id: 'ai-matching', label: lang === 'VN' ? "AI Matching Engine" : "AI Match Engine", icon: Brain },
            { id: 'close-job', label: lang === 'VN' ? "Đóng / Xóa Job" : "Close / Delete Job", icon: Trash2 },
            { id: 'contracts', label: lang === 'VN' ? "Hợp đồng" : "Contracts", icon: FileText },
            { id: 'messages', label: lang === 'VN' ? "Tin nhắn" : "Messages", icon: MessageSquare, badge: "2" },
            { id: 'spending', label: lang === 'VN' ? "Spending Dashboard" : "Spending Dashboard", icon: DollarSign },
            { id: 'wallet', label: lang === 'VN' ? "Ví & Thanh toán" : "Recruiter Wallet", icon: Wallet },
            { id: 'financial-report', label: lang === 'VN' ? "Export Báo cáo tài chính" : "Financial Report", icon: FileSpreadsheet },
            { id: 'escrow', label: lang === 'VN' ? "Giao dịch bảo chứng" : "Escrow Security", icon: ShieldCheck },
            { id: 'transactions', label: lang === 'VN' ? "Lịch sử giao dịch" : "Transaction History", icon: Clock },
            { id: 'disputes', label: lang === 'VN' ? "Tranh chấp & Bản quyền" : "Disputes & Copyright", icon: ShieldAlert },
            { id: 'settings', label: lang === 'VN' ? "Cài đặt" : "Settings", icon: Settings }
          ].map((item) => {
            const isActive = activeSidebar === item.id || (item.id === 'manage-jobs' && (activeSidebar === 'job-applicants' || activeSidebar === 'edit-job'));
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setActiveSidebar(item.id)}
                className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all duration-200 cursor-pointer ${
                  isActive 
                    ? 'bg-brand-cobalt text-white shadow-sm' 
                    : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/60'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-white' : 'text-text-muted'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-brand-cobalt text-white border border-white/10">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* FREELANCER SIDEBAR ITEMS */}
          {userRole === 'freelancer' && [
            { id: 'job-recommendations', label: lang === 'VN' ? "Job Recommendations" : "Job Recommend", icon: Star },
            { id: 'job-list', label: lang === 'VN' ? "Danh sách Job" : "Job Board", icon: List },
            { id: 'my-proposals', label: lang === 'VN' ? "Đề xuất của tôi" : "My proposals", icon: Send },
            { id: 'invitations', label: lang === 'VN' ? "Lời mời" : "Invitations", icon: Mail },
            { id: 'contracts', label: lang === 'VN' ? "Hợp đồng" : "Contracts", icon: FileText },
            { id: 'in-progress', label: lang === 'VN' ? "Đang làm" : "In progress", icon: ListChecks },
            { id: 'messages', label: lang === 'VN' ? "Tin nhắn" : "Messages", icon: MessageSquare, badge: "2" },
            { id: 'profile', label: lang === 'VN' ? "Hồ sơ của tôi" : "My Profile", icon: User },
            { id: 'portfolio', label: lang === 'VN' ? "Portfolio" : "Portfolio", icon: Award },
            { id: 'wallet', label: lang === 'VN' ? "Thu nhập & Ví" : "Earnings & Wallet", icon: Wallet },
            { id: 'financial-report', label: lang === 'VN' ? "Export Báo cáo tài chính" : "Financial Report", icon: FileSpreadsheet },
            { id: 'escrow', label: lang === 'VN' ? "Giao dịch bảo chứng" : "Escrow Security", icon: ShieldCheck },
            { id: 'transactions', label: lang === 'VN' ? "Lịch sử giao dịch" : "Transaction History", icon: Clock },
            { id: 'disputes', label: lang === 'VN' ? "Tranh chấp & Bản quyền" : "Disputes & Copyright", icon: ShieldAlert },
            { id: 'settings', label: lang === 'VN' ? "Cài đặt" : "Settings", icon: Settings }
          ].map((item) => {
            const isActive = activeSidebar === item.id || (item.id === 'job-list' && activeSidebar === 'apply-job');
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setActiveSidebar(item.id)}
                className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all duration-200 cursor-pointer ${
                  isActive 
                    ? 'bg-brand-cobalt text-white shadow-sm' 
                    : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/60'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-white' : 'text-text-muted'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-brand-cobalt text-white border border-white/10">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* SHARED NFT ASSET HUB SECTION CATEGORY */}
          <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/60">
            <p className="px-4 text-[9px] font-extrabold tracking-widest text-text-muted uppercase mb-2">
              {lang === 'VN' ? "CHỢ TÀI SẢN SỐ" : "ASSET MARKETPLACE"}
            </p>
            {[
              { id: 'asset-marketplace', label: lang === 'VN' ? "Marketplace" : "Marketplace", icon: ShoppingBag },
              { id: 'asset-orders', label: lang === 'VN' ? "Đơn hàng của tôi" : "My orders", icon: FileText },
              ...(seller ? [
                { id: 'asset-unlist', label: lang === 'VN' ? "Tài sản của tôi" : "My assets", icon: FolderGit },
                { id: 'asset-upload', label: lang === 'VN' ? "Đăng bán tài sản" : "Sell an asset", icon: PlusCircle },
                { id: 'asset-update', label: lang === 'VN' ? "Sửa thông tin & giá" : "Edit details & price", icon: FileCheck },
                { id: 'asset-preview-watermark', label: lang === 'VN' ? "Xem trước như người mua" : "Buyer preview", icon: Eye },
                { id: 'asset-analytics', label: lang === 'VN' ? "Thống kê tài sản" : "Asset analytics", icon: TrendingUp },
                { id: 'asset-duplicate-fork', label: lang === 'VN' ? "Phiên bản mới" : "New version", icon: PlusCircle },
              ] : []),
              { id: 'asset-verify-ownership', label: lang === 'VN' ? "Xác minh sở hữu" : "Verify ownership", icon: ShieldCheck },
              { id: 'user-management', label: lang === 'VN' ? "Quản lý User (Admin)" : "User Management (Admin)", icon: UserCheck },
              { id: 'forgot-password', label: lang === 'VN' ? "Quên mật khẩu" : "Forgot Password", icon: Clock }
            ].map((item) => {
              const isActive = activeSidebar === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveSidebar(item.id);
                  }}
                  className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all duration-200 cursor-pointer ${
                    isActive 
                      ? 'bg-brand-cobalt text-white shadow-sm' 
                      : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/60'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-white' : 'text-text-muted'}`} />
                    <span>{item.label}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Theme Switcher Widget inside Desktop Sidebar */}
        <div className="px-4 py-3 border-t border-border-primary/40">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-bg-secondary/60 border border-border-primary/30">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-bg-card border border-border-primary/40 flex items-center justify-center text-text-primary shadow-xs">
                {theme === 'light' ? (
                  <Sun className="w-4 h-4 text-amber-500" />
                ) : (
                  <Moon className="w-4 h-4 text-blue-400" />
                )}
              </div>
              <div className="text-left">
                <p className="text-[11px] font-bold text-text-primary leading-none font-heading">
                  {theme === 'light' ? (lang === 'VN' ? 'Chế độ Sáng' : 'Light Mode') : (lang === 'VN' ? 'Chế độ Tối' : 'Dark Mode')}
                </p>
                <p className="text-[9px] text-text-muted mt-0.5">
                  {lang === 'VN' ? 'Giao diện nền tảng' : 'Theme display'}
                </p>
              </div>
            </div>

            {/* Toggle Switch */}
            <button
              id="sidebar-theme-toggle-btn"
              type="button"
              onClick={handleToggleTheme}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                theme === 'dark' ? 'bg-brand-cobalt' : 'bg-slate-300 dark:bg-slate-700'
              }`}
              title={theme === 'light' ? (lang === 'VN' ? 'Chuyển sang Chế độ Tối' : 'Switch to Dark Mode') : (lang === 'VN' ? 'Chuyển sang Chế độ Sáng' : 'Switch to Light Mode')}
              aria-label="Toggle Theme"
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                  theme === 'dark' ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* User profile section matching mockup at the bottom of sidebar */}
        <div className="p-4 border-t border-border-primary/40">
          <div className="flex items-center justify-between p-2 rounded-xl bg-bg-secondary/40 border border-border-primary/20 text-left">
            <div className="flex items-center gap-2.5">
              {['asset-preview-watermark', 'asset-verify-ownership'].includes(activeSidebar) ? (
                <>
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-slate-400 to-slate-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0 border border-white/10">
                    K
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-extrabold text-text-primary leading-tight font-heading">
                      {lang === 'VN' ? "Khách" : "Guest"}
                    </p>
                    <p className="text-[9px] font-bold text-text-muted">
                      {lang === 'VN' ? "Khách vãng lai" : "Guest / Client"}
                    </p>
                  </div>
                </>
              ) : ['asset-update', 'asset-unlist', 'asset-upload', 'portfolio', 'profile'].includes(activeSidebar) || userRole === 'freelancer' ? (
                <>
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-500 to-emerald-500 text-white font-extrabold text-xs flex items-center justify-center shrink-0 border border-white/10">
                    MA
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-extrabold text-text-primary leading-tight font-heading">Nguyễn Minh Anh</p>
                    <p className="text-[9px] font-bold text-text-muted">
                      {lang === 'VN' ? "Freelancer" : "Freelancer"}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500 to-blue-500 text-white font-extrabold text-xs flex items-center justify-center shrink-0 border border-white/10">
                    TH
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-extrabold text-text-primary leading-tight font-heading">Trần Quang Huy</p>
                    <p className="text-[9px] font-bold text-text-muted">Client / Recruiter</p>
                  </div>
                </>
              )}
            </div>
            <ChevronDown className="w-4 h-4 text-text-muted" />
          </div>
        </div>
      </aside>

      {/* ---------------- MOBILE ROLE SWITCHER & TABS BAR (for small screens) ---------------- */}
      <div className="flex-1 flex flex-col min-w-0">
        <div data-workspace-surface="nav" className="lg:hidden w-full bg-white dark:bg-[#121824] border-b border-border-primary/60 px-4 py-2.5 space-y-2">
          {/* CLIENT / FREE Role Switcher on Mobile */}
          <div className="bg-slate-100/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-1 flex items-center gap-1">
            <button 
              onClick={() => {
                setUserRole('client');
                setActiveSidebar('post-job');
              }}
              className={`flex-1 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer text-center ${
                userRole === 'client' 
                  ? 'bg-blue-600 text-white shadow-xs' 
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              🏢 Client
            </button>
            <button 
              onClick={() => {
                setUserRole('freelancer');
                setActiveSidebar('job-list');
              }}
              className={`flex-1 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-all cursor-pointer text-center ${
                userRole === 'freelancer' 
                  ? 'bg-blue-600 text-white shadow-xs' 
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              💻 Free
            </button>
          </div>

          {/* Quick Select Mobile tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
            {userRole === 'client' ? (
              <>
                <button onClick={() => setActiveSidebar('post-job')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'post-job' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Post Job</button>
                <button onClick={() => setActiveSidebar('ai-matching')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'ai-matching' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>AI Match</button>
                <button onClick={() => setActiveSidebar('contracts')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'contracts' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Contracts</button>
                <button onClick={() => setActiveSidebar('wallet')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'wallet' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Wallet</button>
                <button onClick={() => setActiveSidebar('transactions')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'transactions' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Tx History</button>
              </>
            ) : (
              <>
                <button onClick={() => setActiveSidebar('job-list')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'job-list' || activeSidebar === 'apply-job' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Job Board</button>
                <button onClick={() => setActiveSidebar('contracts')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'contracts' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Contracts</button>
                <button onClick={() => setActiveSidebar('profile')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'profile' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Profile</button>
                <button onClick={() => setActiveSidebar('wallet')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'wallet' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Earnings</button>
                <button onClick={() => setActiveSidebar('transactions')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${activeSidebar === 'transactions' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Tx History</button>
              </>
            )}
          </div>
        </div>

        {/* ---------------- DESKTOP TOP SUB-HEADER BAR ---------------- */}
        <div className="hidden lg:flex w-full bg-white dark:bg-[#121824] border-b border-border-primary/60 px-8 py-3.5 items-center justify-between transition-colors duration-300">
          {/* Left Breadcrumbs & Status */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-text-muted">
              <span>{lang === 'VN' ? 'Bảng điều khiển' : 'Dashboard'}</span>
              <span>/</span>
              <span className="text-text-primary font-extrabold uppercase tracking-wide">
                {activeSidebar}
              </span>
            </div>

            <span className="px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-brand-cobalt/10 text-brand-cobalt border border-brand-cobalt/20">
              {userRole}
            </span>
          </div>

          {/* Right Controls: Network Badge */}
          <div className="flex items-center gap-3">
            <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-extrabold">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Arbitrum L2</span>
            </div>
          </div>
        </div>

        {/* ---------------- MAIN DYNAMIC WRAPPER ---------------- */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto max-w-[1280px] w-full mx-auto">
          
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
            {activeSidebar === 'wallet' && (
              <motion.div
                key="wallet-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <MyWalletView lang={lang} theme={theme} />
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

            {/* ESCROW SECURITY VIEW */}
            {activeSidebar === 'escrow' && (
              <motion.div
                key="escrow-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <EscrowView lang={lang} theme={theme} hideHeaderAndSidebar={true} />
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
                <DisputeView lang={lang} theme={theme} />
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
                  <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">{lang === 'VN' ? 'Đang làm' : 'In progress'}</h2>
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
                <ChatMessagesView lang={lang} theme={theme} />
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
                <ProfileView lang={lang} theme={theme} />
              </motion.div>
            )}

            {/* PORTFOLIO VIEW */}
            {activeSidebar === 'portfolio' && (
              <motion.div
                key="portfolio-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <PortfolioView lang={lang} theme={theme} />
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
                  canSell={seller}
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
                <MyOrdersView lang={lang} onOpenAsset={(id) => { setSelectedAssetId(id); setActiveSidebar('asset-details'); }} />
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

            {/* FORGOT PASSWORD VIEW */}
            {activeSidebar === 'forgot-password' && (
              <motion.div
                key="forgot-password-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <ForgotPasswordView 
                  lang={lang} 
                  theme={theme} 
                  onBack={() => setActiveSidebar('asset-marketplace')}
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
                <SpendingDashboardView 
                  lang={lang} 
                  theme={theme} 
                  onNavigateToEscrow={() => setActiveSidebar('escrow')}
                  onNavigateToWallet={() => setActiveSidebar('wallet')}
                  onNavigateToMarketplace={() => setActiveSidebar('asset-marketplace')}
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
                  onBack={() => setActiveSidebar(userRole === 'client' ? 'spending' : 'wallet')}
                />
              </motion.div>
            )}

            {/* USER MANAGEMENT (ADMIN) */}
            {activeSidebar === 'user-management' && (
              <motion.div
                key="user-management-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
              >
                <UserManagementView 
                  lang={lang} 
                  theme={theme} 
                />
              </motion.div>
            )}

            {/* FALLBACK GENERAL SUBVIEWS FOR PLACEHOLDER TABS */}
            {(!['wallet', 'messages', 'profile', 'portfolio', 'settings', 'post-job', 'ai-matching', 'job-list', 'apply-job', 'manage-jobs', 'job-applicants', 'edit-job', 'my-proposals', 'invitations', 'ai-suggest', 'job-recommendations', 'close-job', 'asset-marketplace', 'asset-orders', 'asset-upload', 'asset-details', 'asset-search', 'asset-update', 'asset-unlist', 'asset-preview-watermark', 'asset-verify-ownership', 'asset-analytics', 'asset-duplicate-fork', 'forgot-password', 'transactions', 'disputes', 'escrow', 'spending', 'stake-overview', 'financial-report', 'user-management'].includes(activeSidebar)) && (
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
                  onClick={() => setActiveSidebar(userRole === 'client' ? 'post-job' : 'job-list')}
                  className="px-5 py-2.5 bg-brand-cobalt text-white hover:bg-[#0042D0] text-xs font-extrabold rounded-xl shadow-md shadow-[#0052FF]/10 transition-transform active:scale-95 cursor-pointer"
                >
                  {lang === 'VN' ? 'Về Bảng điều khiển' : 'Go to Dashboard'}
                </button>
              </motion.div>
            )}

          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
