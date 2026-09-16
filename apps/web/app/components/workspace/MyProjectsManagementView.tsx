"use client";

import React, { useState } from 'react';
import { 
  FolderGit, 
  UploadCloud, 
  CheckCircle2, 
  Clock, 
  ShieldCheck, 
  Tag, 
  Sparkles, 
  ArrowRight, 
  X, 
  Search, 
  ArrowLeft,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import ProjectDetailsView from './ProjectDetailsView';
import type { Asset } from '../marketplace/AssetMarketplaceView';

export interface ManagedProject {
  id: string;
  titleVN: string;
  titleEN: string;
  category: 'code' | 'design' | 'contract' | 'audio' | 'video';
  clientName: string;
  clientAvatar: string;
  clientVerified: boolean;
  budget: number;
  currency: 'USDC' | 'ETH';
  deadline: string;
  progress: number;
  status: 'in-progress' | 'completed' | 'ready-to-sell';
  escrowStatus: 'locked' | 'released';
  descriptionVN: string;
  descriptionEN: string;
  tags: string[];
  suggestedSellPrice?: number;
}

interface MyProjectsManagementViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  onNavigateToMarketplace?: () => void;
  onAddAsset?: (newAsset: Asset) => void;
  onNavigateToEscrow?: () => void;
  onNavigateToWallet?: () => void;
}

const INITIAL_PROJECTS: ManagedProject[] = [
  {
    id: 'PRJ-2025-0487',
    titleVN: 'Thiết kế Website SaaS Landing Page',
    titleEN: 'SaaS Landing Page Website Design',
    category: 'design',
    clientName: 'Trần Quang Huy',
    clientAvatar: 'https://picsum.photos/seed/huy/80/80',
    clientVerified: true,
    budget: 600,
    currency: 'USDC',
    deadline: '20/05/2025',
    progress: 65,
    status: 'in-progress',
    escrowStatus: 'locked',
    descriptionVN: 'Thiết kế website landing page cho sản phẩm SaaS quản lý công việc. Yêu cầu giao diện hiện đại, tối ưu UX/UI và responsive trên mọi thiết bị.',
    descriptionEN: 'Design a website landing page for a task management SaaS product. Modern UI/UX layout optimized for smooth experience.',
    tags: ['UI/UX Design', 'Figma', 'Responsive', 'Landing Page'],
    suggestedSellPrice: 0.85
  },
  {
    id: 'PRJ-2025-0392',
    titleVN: 'DeFi Portfolio Tracker & Staking dApp',
    titleEN: 'DeFi Portfolio Tracker & Staking dApp',
    category: 'code',
    clientName: 'Apex Web3 Capital',
    clientAvatar: 'https://picsum.photos/seed/apex/80/80',
    clientVerified: true,
    budget: 1250,
    currency: 'USDC',
    deadline: '12/04/2025',
    progress: 100,
    status: 'completed',
    escrowStatus: 'released',
    descriptionVN: 'Xây dựng dApp theo dõi tài sản DeFi đa chuỗi với React, Tailwind CSS và Web3.js. Đã kiểm thử bảo mật và bàn giao source code hoàn chỉnh.',
    descriptionEN: 'Built multi-chain DeFi asset tracker dApp using React, Tailwind and Web3.js. Fully tested with clean production code.',
    tags: ['DeFi', 'React', 'Web3', 'Dashboard', 'Solidity'],
    suggestedSellPrice: 1.25
  },
  {
    id: 'PRJ-2025-0210',
    titleVN: 'Smart Contract ERC-721A Minting & Staking',
    titleEN: 'ERC-721A NFT Minting & Staking Contract',
    category: 'contract',
    clientName: 'CyberGuild Studio',
    clientAvatar: 'https://picsum.photos/seed/cyber/80/80',
    clientVerified: true,
    budget: 980,
    currency: 'USDC',
    deadline: '28/03/2025',
    progress: 100,
    status: 'completed',
    escrowStatus: 'released',
    descriptionVN: 'Hợp đồng thông minh Solidity chuẩn ERC-721A tối ưu gas, tích hợp Merkle Proof Whitelist và cơ chế Staking nhận thưởng token.',
    descriptionEN: 'Gas-optimized ERC-721A Solidity contract with Merkle Proof Whitelist and staking reward distribution logic.',
    tags: ['Solidity', 'Smart Contract', 'ERC-721A', 'Security Audit'],
    suggestedSellPrice: 0.75
  },
  {
    id: 'PRJ-2025-0512',
    titleVN: 'Bộ UI/UX Kit Mobile Crypto App (Figma)',
    titleEN: 'Mobile Crypto App UI/UX Kit (Figma)',
    category: 'design',
    clientName: 'FinTech Innovations Co.',
    clientAvatar: 'https://picsum.photos/seed/fintech/80/80',
    clientVerified: true,
    budget: 850,
    currency: 'USDC',
    deadline: '15/06/2025',
    progress: 40,
    status: 'in-progress',
    escrowStatus: 'locked',
    descriptionVN: 'Thiết kế hơn 80 màn hình ứng dụng ví tiền điện tử, swap token và quản lý NFT trên nền tảng Figma, kèm design system đồng bộ.',
    descriptionEN: '80+ mobile screens for crypto wallet, token swap and NFT gallery with complete design tokens.',
    tags: ['Mobile UI', 'Figma', 'Design System', 'Crypto Wallet'],
    suggestedSellPrice: 0.95
  }
];

export default function MyProjectsManagementView({
  lang = 'VN',
  theme = 'light',
  onNavigateToMarketplace,
  onAddAsset,
  onNavigateToWallet
}: MyProjectsManagementViewProps) {
  const isVN = lang === 'VN';

  // Management filter tabs
  const [filterTab, setFilterTab] = useState<'all' | 'in-progress' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Selected project to view detailed breakdown
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  // M04 SELL ASSET MODAL STATE
  const [isSellModalOpen, setIsSellModalOpen] = useState(false);
  const [sellFormTitle, setSellFormTitle] = useState('');
  const [sellFormDesc, setSellFormDesc] = useState('');
  const [sellFormCategory, setSellFormCategory] = useState('Code');
  const [sellFormPrice, setSellFormPrice] = useState('1.25');
  const [sellFormLicense, setSellFormLicense] = useState<'commercial' | 'personal' | 'exclusive' | 'open-source'>('commercial');
  const [sellFormFile, setSellFormFile] = useState<File | null>(null);
  const [sellFormTags, setSellFormTags] = useState<string[]>(['Project', 'On-Chain', 'Verified']);
  const [tagInput, setTagInput] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishSuccessToast, setPublishSuccessToast] = useState(false);

  // Filter projects
  const filteredProjects = INITIAL_PROJECTS.filter((p) => {
    if (filterTab === 'in-progress' && p.status !== 'in-progress') return false;
    if (filterTab === 'completed' && p.status !== 'completed') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = (isVN ? p.titleVN : p.titleEN).toLowerCase().includes(q);
      const matchClient = p.clientName.toLowerCase().includes(q);
      const matchTag = p.tags.some(t => t.toLowerCase().includes(q));
      return matchTitle || matchClient || matchTag;
    }
    return true;
  });

  // Open M04 modal with optional prefill from a completed project
  const handleOpenSellModal = (project?: ManagedProject) => {
    if (project) {
      setSellFormTitle(isVN ? project.titleVN : project.titleEN);
      setSellFormDesc(isVN ? project.descriptionVN : project.descriptionEN);
      setSellFormCategory(
        project.category === 'code' ? 'Code' :
        project.category === 'design' ? 'UI/UX Design' :
        project.category === 'contract' ? 'Smart Contracts' : 'Code'
      );
      setSellFormPrice(project.suggestedSellPrice?.toString() || '1.0');
      setSellFormTags([...project.tags, 'Ready-To-Use']);
    } else {
      setSellFormTitle('');
      setSellFormDesc('');
      setSellFormCategory('Code');
      setSellFormPrice('1.25');
      setSellFormTags(['Project', 'Web3', 'Production-Ready']);
    }
    setSellFormLicense('commercial');
    setSellFormFile(null);
    setIsSellModalOpen(true);
  };

  // Submit M04 Sell Form
  const handlePublishAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellFormTitle.trim()) return;

    setIsPublishing(true);
    setTimeout(() => {
      setIsPublishing(false);

      if (onAddAsset) {
        onAddAsset({
          id: 'asset-sold-' + Date.now(),
          title: sellFormTitle,
          description: sellFormDesc || (isVN ? 'Tài sản số hoàn thiện từ dự án đã nghiệm thu.' : 'Complete digital asset from verified project deliverables.'),
          category: sellFormCategory,
          price: parseFloat(sellFormPrice) || 1.25,
          tags: sellFormTags,
          type: sellFormCategory.toLowerCase().includes('design') ? 'design' : 
                sellFormCategory.toLowerCase().includes('music') ? 'music' : 
                sellFormCategory.toLowerCase().includes('3d') ? 'video' : 'code',
          author: 'Nguyễn Minh Anh (Freelancer)',
          authorAddress: '0x7A3...8F2c',
          likes: 12,
          views: 45,
          isVerified: true,
          isNew: true,
          license: sellFormLicense
        });
      }

      setIsSellModalOpen(false);
      setPublishSuccessToast(true);
      setTimeout(() => setPublishSuccessToast(false), 5000);
    }, 900);
  };

  // If user clicked "View details" of a project, show the deep-dive ProjectDetailsView
  if (selectedProjectId) {
    return (
      <div className="space-y-6">
        <button
          onClick={() => setSelectedProjectId(null)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isVN ? 'Quay lại Quản lý Dự án' : 'Back to Projects Management'}</span>
        </button>

        <ProjectDetailsView
          lang={lang}
          theme={theme}
          onBackToWallet={onNavigateToWallet}
        />
      </div>
    );
  }

  return (
    <div className="space-y-8 text-left">
      
      {/* SUCCESS TOAST NOTIFICATION */}
      <AnimatePresence>
        {publishSuccessToast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-20 right-6 z-50 p-4 rounded-2xl bg-emerald-600 text-white shadow-xl shadow-emerald-600/30 flex items-center gap-3 border border-emerald-400/30 max-w-md"
          >
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 text-xs">
              <p className="font-extrabold text-sm">
                {isVN ? 'Đăng bán tài sản thành công!' : 'Asset Published Successfully!'}
              </p>
              <p className="text-white/80 mt-0.5">
                {isVN ? 'Tài sản đã được niêm yết trên Chợ NFT với bản quyền on-chain.' : 'Asset is now listed on NFT Marketplace with on-chain copyright.'}
              </p>
            </div>
            {onNavigateToMarketplace && (
              <button
                onClick={onNavigateToMarketplace}
                className="px-3 py-1.5 rounded-lg bg-white text-emerald-700 font-bold text-xs hover:bg-emerald-50 transition-colors shrink-0 cursor-pointer"
              >
                {isVN ? 'Xem ngay' : 'View Now'}
              </button>
            )}
            <button
              onClick={() => setPublishSuccessToast(false)}
              className="p-1 rounded-lg text-white/70 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── TOP HEADER SECTION WITH ACTIONS ──────────────────────────────── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border-primary/60 pb-6">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center">
                <FolderGit className="w-5 h-5" />
              </div>
              <span>{isVN ? 'Quản lý Dự án của tôi' : 'My Projects Management'}</span>
            </h1>
            <span className="px-3 py-1 rounded-full text-[10px] font-extrabold bg-blue-500/10 text-brand-cobalt border border-blue-500/20 uppercase tracking-wider">
              {isVN ? 'Quản lý & Đăng bán' : 'Manage & Monetize'}
            </span>
          </div>
          <p className="text-xs text-text-muted mt-2 max-w-2xl leading-relaxed">
            {isVN 
              ? 'Theo dõi tiến độ bàn giao, hợp đồng ký quỹ Escrow bảo đảm và đăng bán tài sản số hoàn thiện lên chợ NFT (Module M04).'
              : 'Track deliverables progress, secure smart escrow contracts, and publish completed assets to the NFT Marketplace (Module M04).'}
          </p>
        </div>

        {/* PRIMARY CALL TO ACTION: ĐĂNG BÁN TÀI SẢN (Module M04 - Core) */}
        <div className="flex items-center gap-3">
          <button
            id="btn-sell-asset-m04-header"
            onClick={() => handleOpenSellModal()}
            className="px-5 py-3 rounded-2xl bg-gradient-to-r from-brand-cobalt to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white font-extrabold text-xs shadow-lg shadow-brand-cobalt/25 hover:shadow-brand-cobalt/40 transition-all flex items-center gap-2 cursor-pointer active:scale-95"
            title={isVN ? 'Mở form Module M04 đăng bán tài sản' : 'Open Module M04 asset selling form'}
          >
            <Tag className="w-4 h-4 text-white" />
            <span>{isVN ? 'Đăng bán tài sản (M04)' : 'Sell Digital Asset (M04)'}</span>
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          </button>
        </div>
      </div>

      {/* ── KPI METRICS CARDS ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider">{isVN ? 'Tổng dự án' : 'Total Projects'}</span>
            <FolderGit className="w-4 h-4 text-brand-cobalt" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white">4</p>
          <p className="text-[10px] text-text-muted mt-1">{isVN ? '2 đang chạy · 2 đã nghiệm thu' : '2 active · 2 completed'}</p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider">{isVN ? 'Đang thực hiện' : 'In Progress'}</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-extrabold text-amber-500">2</p>
          <p className="text-[10px] text-text-muted mt-1">{isVN ? 'Đang giải ngân theo tiến độ' : 'Milestone payout active'}</p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider">{isVN ? 'Đã hoàn thành' : 'Completed'}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-500">2</p>
          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1 font-bold">
            {isVN ? 'Sẵn sàng đăng bán NFT' : 'Ready to monetize'}
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#121824] border border-border-primary/60 shadow-sm">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider">{isVN ? 'Giá trị Ký quỹ Escrow' : 'Total Escrow'}</span>
            <ShieldCheck className="w-4 h-4 text-brand-cobalt" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">3,680 <span className="text-xs font-mono font-bold text-brand-cobalt">USDC</span></p>
          <p className="text-[10px] text-text-muted mt-1">{isVN ? 'Bảo đảm trên Arbitrum L2' : 'Secured on Arbitrum L2'}</p>
        </div>
      </div>

      {/* ── TOOLBAR: FILTER TABS & SEARCH BAR ─────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white dark:bg-[#121824] p-3 rounded-2xl border border-border-primary/60 shadow-sm">
        
        {/* Filter Sub-Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-900/60 rounded-xl">
          {[
            { id: 'all', label: isVN ? 'Tất cả' : 'All', count: 4 },
            { id: 'in-progress', label: isVN ? 'Đang chạy' : 'In Progress', count: 2 },
            { id: 'completed', label: isVN ? 'Đã hoàn thành' : 'Completed', count: 2 }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterTab(tab.id as typeof filterTab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                filterTab === tab.id
                  ? 'bg-white dark:bg-[#161F2E] text-brand-cobalt shadow-sm border border-slate-200/50 dark:border-slate-700/50'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[9px] ${
                filterTab === tab.id ? 'bg-brand-cobalt/10 text-brand-cobalt' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Search in projects */}
        <div className="relative flex-1 max-w-xs">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={isVN ? 'Tìm dự án, đối tác, tag...' : 'Search project, client, tag...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-900/80 border border-border-primary/60 rounded-xl outline-none focus:border-brand-cobalt text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* ── MANAGED PROJECTS LIST ────────────────────────────────────────── */}
      <div className="space-y-4">
        {filteredProjects.length > 0 ? (
          filteredProjects.map((project) => {
            const isCompleted = project.status === 'completed';
            return (
              <div
                key={project.id}
                className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 shadow-sm hover:border-brand-cobalt/40 transition-all text-left space-y-4"
              >
                {/* Top Row: Title, ID, Status Badges */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                        {isVN ? project.titleVN : project.titleEN}
                      </h3>
                      <span className="font-mono text-[10px] font-bold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                        #{project.id}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted line-clamp-2 font-medium">
                      {isVN ? project.descriptionVN : project.descriptionEN}
                    </p>
                  </div>

                  {/* Badges */}
                  <div className="flex items-center gap-2 shrink-0">
                    {isCompleted ? (
                      <span className="px-3 py-1 rounded-full text-[10px] font-extrabold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5 uppercase tracking-wide">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{isVN ? 'Đã nghiệm thu' : 'Completed'}</span>
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full text-[10px] font-extrabold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1.5 uppercase tracking-wide">
                        <Clock className="w-3 h-3" />
                        <span>{isVN ? 'Đang thực hiện' : 'In Progress'}</span>
                      </span>
                    )}

                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-brand-cobalt" />
                      <span>{project.escrowStatus === 'locked' ? (isVN ? 'Escrow đã khóa' : 'Escrow Locked') : (isVN ? 'Escrow đã giải ngân' : 'Escrow Released')}</span>
                    </span>
                  </div>
                </div>

                {/* Middle Row: Client, Budget, Deadline & Progress */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/60">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={project.clientAvatar}
                      alt={project.clientName}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
                    />
                    <div className="min-w-0">
                      <p className="text-[9px] font-extrabold text-text-muted uppercase tracking-wider">{isVN ? 'Khách hàng' : 'Client'}</p>
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                        {project.clientName}
                        {project.clientVerified && <span className="text-brand-cobalt text-[10px]">✓</span>}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="text-[9px] font-extrabold text-text-muted uppercase tracking-wider">{isVN ? 'Ngân sách Escrow' : 'Escrow Budget'}</p>
                    <p className="text-xs font-bold text-slate-900 dark:text-white font-mono">
                      {project.budget} {project.currency}
                    </p>
                  </div>

                  <div>
                    <p className="text-[9px] font-extrabold text-text-muted uppercase tracking-wider">{isVN ? 'Hạn hoàn thành' : 'Deadline'}</p>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {project.deadline}
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[9px] font-extrabold text-text-muted uppercase tracking-wider mb-1">
                      <span>{isVN ? 'Tiến độ' : 'Progress'}</span>
                      <span className="text-brand-cobalt font-mono">{project.progress}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isCompleted ? 'bg-emerald-500' : 'bg-brand-cobalt'
                        }`}
                        style={{ width: `${project.progress}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Tags and Action Buttons */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {project.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {/* View Details Button */}
                    <button
                      onClick={() => setSelectedProjectId(project.id)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
                    >
                      {isVN ? 'Xem chi tiết' : 'View Details'}
                    </button>

                    {/* NÚT ĐĂNG BÁN DỰ ÁN (MODULE M04) - ĐẶC BIỆT NỔI BẬT CHO DỰ ÁN ĐÃ HOÀN THÀNH */}
                    {isCompleted ? (
                      <button
                        id={`btn-sell-project-${project.id}`}
                        onClick={() => handleOpenSellModal(project)}
                        className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold shadow-md shadow-emerald-500/20 transition-all flex items-center gap-1.5 cursor-pointer active:scale-95"
                        title={isVN ? 'Đăng bán dự án này lên chợ NFT (Module M04)' : 'Sell this completed project on NFT Marketplace'}
                      >
                        <Tag className="w-3.5 h-3.5 text-white" />
                        <span>{isVN ? 'Đăng bán tài sản (M04)' : 'Sell Asset (M04)'}</span>
                        <Sparkles className="w-3 h-3 text-amber-200" />
                      </button>
                    ) : (
                      <button
                        onClick={() => setSelectedProjectId(project.id)}
                        className="px-3.5 py-1.5 rounded-xl bg-brand-cobalt/10 hover:bg-brand-cobalt/20 text-brand-cobalt text-xs font-bold transition-colors cursor-pointer"
                      >
                        {isVN ? 'Cập nhật tiến độ' : 'Update Milestone'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-12 text-center rounded-3xl bg-white dark:bg-[#121824] border border-dashed border-border-primary/60">
            <FolderGit className="w-10 h-10 text-text-muted mx-auto mb-2 opacity-50" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              {isVN ? 'Không tìm thấy dự án phù hợp' : 'No projects match your filter'}
            </p>
            <p className="text-xs text-text-muted mt-1">
              {isVN ? 'Thử thay đổi từ khóa tìm kiếm hoặc lọc theo danh mục khác.' : 'Try changing your search term or filter category.'}
            </p>
          </div>
        )}
      </div>

      {/* ── MODULE M04: MODAL ĐĂNG BÁN SẢN PHẨM / TÀI SẢN SỐ (CORE FEATURE) ── */}
      <AnimatePresence>
        {isSellModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSellModalOpen(false)}
              className="fixed inset-0 bg-slate-950/80 dark:bg-black/85 backdrop-blur-sm"
            />

            {/* Modal Dialog Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="relative w-full max-w-3xl bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden z-10 my-8 text-left max-h-[90vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="px-6 py-5 border-b border-border-primary/60 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/60 shrink-0">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-brand-cobalt text-white">
                      Module: M04
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                      {isVN ? 'Ưu tiên: Core' : 'Priority: Core'}
                    </span>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      {isVN ? 'Đăng bán tài sản (Điểm khởi đầu hàng hóa)' : 'Sell Asset (Platform Initial Gateway)'}
                    </h2>
                  </div>
                  <p className="text-xs text-text-muted mt-1">
                    {isVN 
                      ? 'Người bán điền thông tin sản phẩm: tên, mô tả, danh mục, giá, loại giấy phép sử dụng, và tải tệp lên.'
                      : 'Seller enters product info: title, description, category, price, license type, and file upload.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsSellModalOpen(false)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Form Body */}
              <form onSubmit={handlePublishAsset} className="p-6 space-y-5 overflow-y-auto flex-1">
                
                {/* 1. TÊN SẢN PHẨM */}
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>{isVN ? '1. Tên sản phẩm / Tài sản *' : '1. Product Title *'}</span>
                    <span className="text-[10px] font-normal text-text-muted">{isVN ? 'Bắt buộc' : 'Required'}</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={isVN ? 'Vd: DeFi Portfolio Tracker Source Code, Bộ UI Kit Figma...' : 'e.g., DeFi Portfolio Tracker Source Code...'}
                    value={sellFormTitle}
                    onChange={(e) => setSellFormTitle(e.target.value)}
                    className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-brand-cobalt focus:ring-1 focus:ring-brand-cobalt outline-none font-semibold text-slate-900 dark:text-white"
                  />
                </div>

                {/* 2. MÔ TẢ */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                      {isVN ? '2. Mô tả sản phẩm *' : '2. Product Description *'}
                    </label>
                    <span className="text-[10px] font-mono text-text-muted">
                      {sellFormDesc.length}/1000
                    </span>
                  </div>
                  <textarea
                    required
                    rows={3}
                    placeholder={isVN ? 'Mô tả chi tiết công nghệ, tính năng, hướng dẫn triển khai và quyền lợi người mua...' : 'Describe features, technology stack, integration steps...'}
                    value={sellFormDesc}
                    onChange={(e) => setSellFormDesc(e.target.value)}
                    maxLength={1000}
                    className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-brand-cobalt focus:ring-1 focus:ring-brand-cobalt outline-none text-slate-900 dark:text-white resize-none"
                  />
                </div>

                {/* 3. DANH MỤC & 4. GIÁ BÁN (2 COLS) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Danh mục */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                      {isVN ? '3. Danh mục sản phẩm *' : '3. Product Category *'}
                    </label>
                    <select
                      value={sellFormCategory}
                      onChange={(e) => setSellFormCategory(e.target.value)}
                      className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-brand-cobalt outline-none font-semibold text-slate-900 dark:text-white cursor-pointer"
                    >
                      <option value="Code">{isVN ? 'Code & dApp Web3' : 'Code & Web3 dApp'}</option>
                      <option value="UI/UX Design">{isVN ? 'UI/UX Design & Figma' : 'UI/UX Design & Figma'}</option>
                      <option value="Smart Contracts">{isVN ? 'Smart Contract Solidity' : 'Solidity Smart Contract'}</option>
                      <option value="Music / Audio">{isVN ? 'Music / Audio & Beats' : 'Music & Audio Beats'}</option>
                      <option value="3D / Video">{isVN ? '3D Model & Animation' : '3D Models & Video'}</option>
                      <option value="Document">{isVN ? 'Tài liệu / Template / Ebook' : 'Document & Templates'}</option>
                    </select>
                  </div>

                  {/* Giá bán */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                      <span>{isVN ? '4. Giá bán (ETH) *' : '4. Price (ETH) *'}</span>
                      <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                        ≈ ${(parseFloat(sellFormPrice || '0') * 1968).toLocaleString()} USD
                      </span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      placeholder="1.25"
                      value={sellFormPrice}
                      onChange={(e) => setSellFormPrice(e.target.value)}
                      className="w-full px-4 py-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl focus:border-brand-cobalt outline-none font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* 5. LOẠI GIẤY PHÉP SỬ DỤNG (M04 SPECIAL CORE REQUIREMENT) */}
                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>{isVN ? '5. Loại giấy phép sử dụng (License Type) *' : '5. License Type *'}</span>
                    <span className="text-[10px] text-brand-cobalt font-bold">
                      {isVN ? 'Quy định bản quyền on-chain' : 'On-chain copyright spec'}
                    </span>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      {
                        id: 'commercial',
                        titleVN: 'Giấy phép Thương mại',
                        titleEN: 'Commercial License',
                        descVN: 'Cho phép người mua sử dụng vào sản phẩm kinh doanh thương mại và tạo lợi nhuận.',
                        descEN: 'Buyer can use in commercial products and profitable businesses.',
                        badge: 'Phổ biến nhất'
                      },
                      {
                        id: 'personal',
                        titleVN: 'Giấy phép Cá nhân / Tiêu chuẩn',
                        titleEN: 'Personal License',
                        descVN: 'Chỉ sử dụng phi thương mại, học tập, nghiên cứu và thử nghiệm cá nhân.',
                        descEN: 'Non-commercial personal learning and research only.',
                        badge: 'Tiêu chuẩn'
                      },
                      {
                        id: 'exclusive',
                        titleVN: 'Chuyển nhượng Độc quyền (Full IP)',
                        titleEN: 'Exclusive Full IP Transfer',
                        descVN: 'Chuyển giao 100% bản quyền sở hữu trí tuệ độc quyền cho người mua qua NFT token.',
                        descEN: 'Transfers 100% exclusive intellectual property ownership via NFT.',
                        badge: 'NFT Độc quyền'
                      },
                      {
                        id: 'open-source',
                        titleVN: 'Mã nguồn mở Thương mại',
                        titleEN: 'Open Source Commercial',
                        descVN: 'Chuẩn MIT/Apache 2.0: Tự do sửa đổi, phân phối lại và đóng góp cộng đồng.',
                        descEN: 'MIT/Apache 2.0: Freedom to modify and distribute.',
                        badge: 'Open Source'
                      }
                    ].map((lic) => {
                      const isSelected = sellFormLicense === lic.id;
                      return (
                        <div
                          key={lic.id}
                          onClick={() => setSellFormLicense(lic.id as typeof sellFormLicense)}
                          className={`p-3.5 rounded-2xl border transition-all cursor-pointer relative ${
                            isSelected
                              ? 'border-brand-cobalt bg-brand-cobalt/5 dark:bg-brand-cobalt/10 ring-2 ring-brand-cobalt/30 shadow-sm'
                              : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                              {isVN ? lic.titleVN : lic.titleEN}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                              isSelected ? 'bg-brand-cobalt text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}>
                              {lic.badge}
                            </span>
                          </div>
                          <p className="text-[11px] text-text-muted leading-relaxed">
                            {isVN ? lic.descVN : lic.descEN}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 6. TẢI TỆP LÊN (FILE UPLOAD) */}
                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    {isVN ? '6. Tải tệp sản phẩm lên (Source Code, Deliverable File) *' : '6. Upload Product Deliverable File *'}
                  </label>

                  <div className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center hover:border-brand-cobalt transition-colors bg-slate-50/50 dark:bg-slate-900/30">
                    <input
                      type="file"
                      id="m04-file-upload-input"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          setSellFormFile(e.target.files[0]);
                        }
                      }}
                      accept=".zip,.rar,.tar.gz,.fig,.mp3,.mp4,.png,.pdf,.sol"
                    />

                    {sellFormFile ? (
                      <div className="space-y-2">
                        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 mx-auto flex items-center justify-center">
                          <Check className="w-5 h-5" />
                        </div>
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {sellFormFile.name}
                        </p>
                        <p className="text-[10px] text-text-muted font-mono">
                          {(sellFormFile.size / (1024 * 1024)).toFixed(2)} MB · {isVN ? 'Đã sẵn sàng tải lên IPFS' : 'Ready for IPFS upload'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setSellFormFile(null)}
                          className="text-[11px] font-bold text-rose-500 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>{isVN ? 'Chọn lại tệp' : 'Change file'}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="w-10 h-10 rounded-xl bg-brand-cobalt/10 text-brand-cobalt mx-auto flex items-center justify-center">
                          <UploadCloud className="w-5 h-5" />
                        </div>
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          {isVN ? 'Kéo thả tệp vào đây hoặc bấm để tải lên' : 'Drag and drop files here, or click to browse'}
                        </p>
                        <label
                          htmlFor="m04-file-upload-input"
                          className="inline-flex px-4 py-2 rounded-xl bg-brand-cobalt text-white font-bold text-xs shadow-md shadow-brand-cobalt/20 hover:bg-blue-600 transition-colors cursor-pointer"
                        >
                          {isVN ? 'Chọn tệp từ máy' : 'Browse Computer'}
                        </label>
                        <p className="text-[10px] text-text-muted">
                          {isVN ? 'Hỗ trợ: .zip, .rar, .fig, .sol, .mp3, .mp4, .pdf (Tối đa 2GB)' : 'Supports: .zip, .rar, .fig, .sol, .mp3, .mp4, .pdf (Max 2GB)'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* 7. TAGS GỢI Ý */}
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    {isVN ? 'Tags & Từ khóa nhận diện' : 'Tags & Keywords'}
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {sellFormTags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                      >
                        {t}
                        <X
                          className="w-3 h-3 cursor-pointer hover:text-rose-500"
                          onClick={() => setSellFormTags(sellFormTags.filter(tag => tag !== t))}
                        />
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder={isVN ? 'Thêm tag (nhấn Enter)' : 'Add tag...'}
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && tagInput.trim()) {
                          e.preventDefault();
                          if (!sellFormTags.includes(tagInput.trim())) {
                            setSellFormTags([...sellFormTags, tagInput.trim()]);
                          }
                          setTagInput('');
                        }
                      }}
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (tagInput.trim() && !sellFormTags.includes(tagInput.trim())) {
                          setSellFormTags([...sellFormTags, tagInput.trim()]);
                          setTagInput('');
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      {isVN ? 'Thêm' : 'Add'}
                    </button>
                  </div>
                </div>

                {/* MODAL FOOTER BUTTONS */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-primary/60 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsSellModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {isVN ? 'Hủy bỏ' : 'Cancel'}
                  </button>

                  <button
                    id="btn-confirm-publish-m04"
                    type="submit"
                    disabled={isPublishing || !sellFormTitle.trim()}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-brand-cobalt to-indigo-600 hover:from-blue-600 hover:to-indigo-700 disabled:opacity-50 text-white font-extrabold text-xs shadow-lg shadow-brand-cobalt/25 transition-all flex items-center gap-2 cursor-pointer active:scale-95"
                  >
                    {isPublishing ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>{isVN ? 'Đang tạo hợp đồng NFT...' : 'Minting NFT Asset...'}</span>
                      </>
                    ) : (
                      <>
                        <Tag className="w-4 h-4 text-white" />
                        <span>{isVN ? 'Đăng bán ngay (Niêm yết On-Chain)' : 'Publish & List On-Chain'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
