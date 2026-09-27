"use client";

import React, { useState } from 'react';
import { 
  FolderGit, 
  CheckCircle2, 
  Clock, 
  ShieldCheck, 
  Tag, 
  Sparkles, 
  Search, 
  ArrowLeft
} from 'lucide-react';
import ProjectDetailsView from './ProjectDetailsView';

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
  /** Opens the asset upload flow (M04 sell). */
  onSellAsset?: () => void;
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
  onSellAsset,
  onNavigateToWallet
}: MyProjectsManagementViewProps) {
  const isVN = lang === 'VN';

  // Management filter tabs
  const [filterTab, setFilterTab] = useState<'all' | 'in-progress' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Selected project to view detailed breakdown
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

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

  // M04: selling goes through the real asset pipeline (Asset Hub → upload).
  const handleOpenSellModal = () => onSellAsset?.();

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
                        onClick={() => handleOpenSellModal()}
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


    </div>
  );
}
