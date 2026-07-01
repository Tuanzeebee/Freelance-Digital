"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import MyWalletView from './MyWalletView';
import ChatMessagesView from './ChatMessagesView';
import ProjectDetailsView from './ProjectDetailsView';
import TransactionSuccessView from './TransactionSuccessView';
import ProfileView from './ProfileView';
import PortfolioView from './PortfolioView';
import SettingsView from './SettingsView';
import ClientPostJobView from './ClientPostJobView';
import ClientAIMatchingView from './ClientAIMatchingView';
import FreelancerJobListView from './FreelancerJobListView';
import FreelancerApplyJobView from './FreelancerApplyJobView';
import { 
  LayoutGrid, 
  FolderGit, 
  MessageSquare, 
  Wallet, 
  Award, 
  ShoppingBag, 
  Heart, 
  Settings, 
  ChevronDown, 
  TrendingUp, 
  Plus, 
  Minus, 
  ArrowRightLeft, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Search, 
  Filter, 
  MoreVertical, 
  Eye, 
  CheckCircle, 
  Clock, 
  HelpCircle, 
  ArrowLeft, 
  Check, 
  Send, 
  Paperclip, 
  Smile, 
  Phone, 
  Video, 
  Info, 
  ThumbsUp, 
  Copy, 
  ExternalLink,
  ShieldCheck,
  Zap,
  Globe,
  Share2,
  User,
  PlusCircle,
  Cpu,
  Brain,
  List,
  FileCheck,
  UserCheck,
  Briefcase,
  Star
} from 'lucide-react';

interface DashboardViewProps {
  lang: 'VN' | 'EN';
  onBack?: () => void;
  theme: 'light' | 'dark';
}

interface ProjectData {
  title: string;
  category: string;
  budget: string;
  duration: string;
  skills: string[];
}

interface JobData {
  id: number;
  title: string;
  desc: string;
  skills: string[];
  budget: string;
  duration: string;
  clientName: string;
  category?: string;
  featured?: boolean;
  iconBg?: string;
}

export default function DashboardView({ lang, onBack, theme }: DashboardViewProps) {
  // Dual-role selection: 'client' or 'freelancer' matching mockup roles
  const [userRole, setUserRole] = useState<'client' | 'freelancer'>('client');
  
  // Active sub-page tab state. Default depends on the active role
  const [activeSidebar, setActiveSidebar] = useState<string>('post-job');
  
  // Dynamic project creation details
  const [createdProjectData, setCreatedProjectData] = useState<ProjectData | null>(null);
  // Selected job for apply proposal
  const [selectedJobData, setSelectedJobData] = useState<JobData | null>(null);

  // Projects sub-tabs state (to show both bottom panels from mockup)
  const [projectSubTab, setProjectSubTab] = useState<'in-progress' | 'completed'>('in-progress');
  const [projectActiveTab, setProjectActiveTab] = useState<'summary' | 'requirements' | 'progress' | 'payment' | 'chat' | 'files'>('summary');
  
  // Chat active chat messaging mock
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([
    { id: 1, sender: 'huy', text: lang === 'VN' ? 'Chào Anh, mình đã xem qua bản thiết kế.' : 'Hi Anh, I have reviewed the design.', time: '10:28 AM' },
    { id: 2, sender: 'me', text: lang === 'VN' ? 'Chào Huy, mình vừa cập nhật phiên bản mới theo yêu cầu nhé.' : 'Hi Huy, I have just updated the new version as requested.', time: '10:29 AM', read: true },
    { id: 3, sender: 'huy', text: lang === 'VN' ? 'Tuyệt vời! Đúng những gì mình cần. Cảm ơn bạn!' : 'Excellent! Exactly what I need. Thank you!', time: '10:30 AM', liked: true }
  ]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    
    setChatMessages([
      ...chatMessages,
      {
        id: chatMessages.length + 1,
        sender: 'me',
        text: chatInput,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        read: true
      }
    ]);
    setChatInput('');
  };

  // Translations matching Vietnamese exactly from mockup and high quality English equivalents
  const t = {
    VN: {
      sidebar: {
        brand: "FDASmart",
        overview: "Tổng quan",
        projects: "Dự án",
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
        brand: "FDASmart",
        overview: "Overview",
        projects: "Projects",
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

  return (
    <div className="flex w-full min-h-screen bg-[#F4F6F9] dark:bg-[#0D111A] text-text-primary transition-colors duration-350">
      
      {/* ---------------- SIDBAR CONTAINER (Matching exact mock branding and font) ---------------- */}
      <aside className="w-64 hidden lg:flex flex-col bg-white dark:bg-[#121824] border-r border-border-primary/60 transition-colors duration-300">
        {/* Brand Header */}
        <div className="p-6 border-b border-border-primary/40 flex items-center gap-3.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-brand-cobalt to-[#0042D0] flex items-center justify-center text-white shadow-md shadow-[#0052FF]/15">
            <ShieldCheck className="w-5 h-5 stroke-[2]" />
          </div>
          <span className="text-xl font-black font-heading tracking-tight bg-gradient-to-r from-text-primary to-brand-cobalt bg-clip-text text-transparent">
            {t.sidebar.brand}
          </span>
        </div>

        {/* ROLE TOGGLE SWITCHER (🏢 Client Mode vs 💻 Freelancer Mode) */}
        <div className="px-4 pt-5 pb-1">
          <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 rounded-xl p-1 relative flex items-center">
            <button 
              onClick={() => {
                setUserRole('client');
                setActiveSidebar('post-job');
              }}
              className={`flex-1 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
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
              className={`flex-1 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                userRole === 'freelancer' 
                  ? 'bg-blue-600 text-white shadow-sm' 
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              💻 Freelance
            </button>
          </div>
        </div>

        {/* Sidebar Nav Items */}
        <nav className="flex-1 px-4 py-4 space-y-1">
          {/* CLIENT SIDEBAR ITEMS */}
          {userRole === 'client' && [
            { id: 'post-job', label: lang === 'VN' ? "Đăng Job" : "Post Job", icon: PlusCircle },
            { id: 'ai-matching', label: lang === 'VN' ? "AI Matching Engine" : "AI Match Engine", icon: Brain },
            { id: 'projects', label: lang === 'VN' ? "Dự án của tôi" : "My Projects", icon: FolderGit },
            { id: 'messages', label: lang === 'VN' ? "Tin nhắn" : "Messages", icon: MessageSquare, badge: "2" },
            { id: 'wallet', label: lang === 'VN' ? "Ví & Thanh toán" : "Recruiter Wallet", icon: Wallet },
            { id: 'settings', label: lang === 'VN' ? "Cài đặt" : "Settings", icon: Settings }
          ].map((item) => {
            const isActive = activeSidebar === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveSidebar(item.id);
                  if (item.id === 'projects') {
                    setProjectSubTab('in-progress');
                  }
                }}
                className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer ${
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
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-brand-cobalt text-white border border-white/10">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {/* FREELANCER SIDEBAR ITEMS */}
          {userRole === 'freelancer' && [
            { id: 'job-list', label: lang === 'VN' ? "Danh sách Job" : "Job Board", icon: List },
            { id: 'projects', label: lang === 'VN' ? "Dự án của tôi" : "My Projects", icon: FolderGit },
            { id: 'messages', label: lang === 'VN' ? "Tin nhắn" : "Messages", icon: MessageSquare, badge: "2" },
            { id: 'profile', label: lang === 'VN' ? "Hồ sơ của tôi" : "My Profile", icon: User },
            { id: 'portfolio', label: lang === 'VN' ? "Portfolio" : "Portfolio", icon: Award },
            { id: 'wallet', label: lang === 'VN' ? "Thu nhập & Ví" : "Earnings & Wallet", icon: Wallet },
            { id: 'settings', label: lang === 'VN' ? "Cài đặt" : "Settings", icon: Settings }
          ].map((item) => {
            const isActive = activeSidebar === item.id || (item.id === 'job-list' && activeSidebar === 'apply-job');
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveSidebar(item.id);
                  if (item.id === 'projects') {
                    setProjectSubTab('in-progress');
                  }
                }}
                className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-black transition-all duration-200 cursor-pointer ${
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
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-brand-cobalt text-white border border-white/10">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* User profile section matching mockup at the bottom of sidebar */}
        <div className="p-4 border-t border-border-primary/40">
          <div className="flex items-center justify-between p-2 rounded-xl bg-bg-secondary/40 border border-border-primary/20 text-left">
            <div className="flex items-center gap-2.5">
              {userRole === 'client' ? (
                <>
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500 to-blue-500 text-white font-black text-xs flex items-center justify-center shrink-0 border border-white/10">
                    TH
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-black text-text-primary leading-tight font-heading">Trần Quang Huy</p>
                    <p className="text-[9px] font-bold text-text-muted">Client / Recruiter</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-500 to-emerald-500 text-white font-black text-xs flex items-center justify-center shrink-0 border border-white/10">
                    MA
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-black text-text-primary leading-tight font-heading">Nguyễn Minh Anh</p>
                    <p className="text-[9px] font-bold text-text-muted">Freelancer / Designer</p>
                  </div>
                </>
              )}
            </div>
            <ChevronDown className="w-4 h-4 text-text-muted" />
          </div>
        </div>
      </aside>

      {/* ---------------- MOBILE SIDEBAR TOP BAR (for small screens) ---------------- */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="lg:hidden w-full bg-white dark:bg-[#121824] border-b border-border-primary/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between w-full sm:w-auto">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-brand-cobalt flex items-center justify-center text-white">
                <ShieldCheck className="w-4.5 h-4.5" />
              </div>
              <span className="text-lg font-black font-heading tracking-tight bg-gradient-to-r from-text-primary to-brand-cobalt bg-clip-text text-transparent">
                {t.sidebar.brand}
              </span>
            </div>

            {/* Simple Role Button for Mobile Screens */}
            <button 
              onClick={() => {
                const nextRole = userRole === 'client' ? 'freelancer' : 'client';
                setUserRole(nextRole);
                setActiveSidebar(nextRole === 'client' ? 'post-job' : 'job-list');
              }}
              className="px-3 py-1 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 text-[10px] font-black rounded-lg uppercase border border-blue-100 dark:border-blue-900/10 cursor-pointer"
            >
              Role: {userRole}
            </button>
          </div>

          {/* Quick Select Mobile tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-1">
            {userRole === 'client' ? (
              <>
                <button onClick={() => setActiveSidebar('post-job')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap ${activeSidebar === 'post-job' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Post Job</button>
                <button onClick={() => setActiveSidebar('ai-matching')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap ${activeSidebar === 'ai-matching' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>AI Match</button>
                <button onClick={() => setActiveSidebar('projects')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap ${activeSidebar === 'projects' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Projects</button>
                <button onClick={() => setActiveSidebar('wallet')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap ${activeSidebar === 'wallet' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Wallet</button>
              </>
            ) : (
              <>
                <button onClick={() => setActiveSidebar('job-list')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap ${activeSidebar === 'job-list' || activeSidebar === 'apply-job' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Job Board</button>
                <button onClick={() => setActiveSidebar('projects')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap ${activeSidebar === 'projects' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Projects</button>
                <button onClick={() => setActiveSidebar('profile')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap ${activeSidebar === 'profile' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Profile</button>
                <button onClick={() => setActiveSidebar('wallet')} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black whitespace-nowrap ${activeSidebar === 'wallet' ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>Earnings</button>
              </>
            )}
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
                  lang={lang} 
                  theme={theme} 
                  onContinueToMatching={(projectData) => {
                    setCreatedProjectData(projectData ?? null);
                    setActiveSidebar('ai-matching');
                  }}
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
                  projectData={createdProjectData ?? undefined}
                  onEditJob={() => setActiveSidebar('post-job')}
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

            {/* SCREEN 4: APPLY TO JOB PROPOSAL VIEW (FREELANCER) */}
            {activeSidebar === 'apply-job' && (
              <motion.div
                key="apply-job-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeInOut" }}
              >
                <FreelancerApplyJobView 
                  lang={lang} 
                  theme={theme}
                  jobData={selectedJobData ?? undefined}
                  onBack={() => setActiveSidebar('job-list')}
                  onSubmitSuccess={() => {
                    setActiveSidebar('job-list');
                  }}
                />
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

            {/* PROJECTS VIEW */}
            {activeSidebar === 'projects' && (
              <motion.div
                key="projects-screen"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35 }}
                className="space-y-6"
              >
                {/* Visual selector to switch between active working state (bottom-left) and completed state (bottom-right) */}
                <div className="flex items-center justify-between flex-wrap gap-4 border-b border-border-primary/50 pb-4">
                  <div className="text-left">
                    <h1 className="text-2xl sm:text-3xl font-black font-heading text-text-primary tracking-tight">
                      {projectSubTab === 'in-progress' ? t.project.title : t.project.statusCompleted}
                    </h1>
                  </div>

                  <div className="flex items-center gap-2 p-1 bg-white dark:bg-[#121824] rounded-xl border border-border-primary/50 shadow-sm">
                    <button 
                      onClick={() => setProjectSubTab('in-progress')}
                      className={`px-4 py-2 rounded-lg text-xs font-black cursor-pointer transition-all ${
                        projectSubTab === 'in-progress' 
                          ? 'bg-brand-cobalt text-white shadow-sm' 
                          : 'text-text-muted hover:text-text-primary'
                      }`}
                    >
                      {t.project.subTabInProgress}
                    </button>
                    <button 
                      onClick={() => setProjectSubTab('completed')}
                      className={`px-4 py-2 rounded-lg text-xs font-black cursor-pointer transition-all ${
                        projectSubTab === 'completed' 
                          ? 'bg-brand-cobalt text-white shadow-sm' 
                          : 'text-text-muted hover:text-text-primary'
                      }`}
                    >
                      {t.project.subTabSuccess}
                    </button>
                  </div>
                </div>

                <AnimatePresence mode="wait">
                  {projectSubTab === 'in-progress' ? (
                    <motion.div
                      key="project-in-progress"
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 20 }}
                      transition={{ duration: 0.3 }}
                    >
                      <ProjectDetailsView 
                        lang={lang} 
                        theme={theme} 
                        onBackToWallet={() => setActiveSidebar('wallet')} 
                      />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="project-completed"
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ duration: 0.3 }}
                    >
                      <TransactionSuccessView 
                        lang={lang} 
                        theme={theme} 
                        onViewNFTs={() => setActiveSidebar('portfolio')} 
                        onBackToProject={() => setProjectSubTab('in-progress')} 
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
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
                <SettingsView lang={lang} theme={theme} />
              </motion.div>
            )}

            {/* FALLBACK GENERAL SUBVIEWS FOR PLACEHOLDER TABS */}
            {(!['wallet', 'messages', 'projects', 'profile', 'portfolio', 'settings', 'post-job', 'ai-matching', 'job-list', 'apply-job'].includes(activeSidebar)) && (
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
                  <h2 className="text-xl font-black font-heading text-text-primary uppercase tracking-wider">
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
                  className="px-5 py-2.5 bg-brand-cobalt text-white hover:bg-[#0042D0] text-xs font-black rounded-xl shadow-md shadow-[#0052FF]/10 transition-transform active:scale-95 cursor-pointer"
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
