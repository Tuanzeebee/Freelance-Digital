"use client";

import React, { useState } from 'react';
import { 
  Plus, 
  Search, 
  Briefcase, 
  ChevronDown,
  Trash2,
  Brain,
  SlidersHorizontal,
} from 'lucide-react';

interface JobItem {
  id: string;
  title: string;
  category: string;
  tags: string[];
  postedDate: string;
  deadline: string;
  budget: string;
  applicants: number;
  status: 'recruiting' | 'in_progress' | 'completed' | 'closed';
  image: string;
}

interface ClientManageJobsProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToPostJob: () => void;
  onNavigateToCloseJob: (job: JobItem) => void;
  onNavigateToAISuggest: (jobTitle: string) => void;
}

export default function ClientManageJobs({ 
  lang, 
  onNavigateToPostJob,
  onNavigateToCloseJob,
  onNavigateToAISuggest
}: ClientManageJobsProps) {
  const isVN = lang === 'VN';
  const [activeTab, setActiveTab] = useState<'all' | 'recruiting' | 'in_progress' | 'completed' | 'closed'>('all');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Sample data exactly from the mockup
  const jobsData: JobItem[] = [
    {
      id: '1',
      title: isVN ? 'Thiết kế Landing Page SaaS' : 'SaaS Landing Page Design',
      category: 'Web Design / UI/UX',
      tags: ['Web Design', 'UI/UX'],
      postedDate: '20/05/2025',
      deadline: '01/06/2025',
      budget: '2,500 USDC',
      applicants: 3,
      status: 'recruiting',
      image: 'https://picsum.photos/seed/saas-landing-card/200/200'
    },
    {
      id: '2',
      title: isVN ? 'Phát triển DApp Staking Platform' : 'DApp Staking Platform Dev',
      category: 'Blockchain / Solidity',
      tags: ['Blockchain', 'Solidity'],
      postedDate: '18/05/2025',
      deadline: '28/05/2025',
      budget: '4,000 USDC',
      applicants: 7,
      status: 'in_progress',
      image: 'https://picsum.photos/seed/dapp-staking-platform/200/200'
    },
    {
      id: '3',
      title: isVN ? 'Thiết kế Logo & Brand Identity' : 'Logo & Brand Identity Design',
      category: 'Brand Design / Graphic',
      tags: ['Brand Design', 'Graphic'],
      postedDate: '15/05/2025',
      deadline: '25/05/2025',
      budget: '800 USDC',
      applicants: 5,
      status: 'completed',
      image: 'https://picsum.photos/seed/brand-identity-pack/200/200'
    },
    {
      id: '4',
      title: isVN ? 'Viết Smart Contract Audit' : 'Smart Contract Audit Report',
      category: 'Blockchain / Security',
      tags: ['Blockchain', 'Security'],
      postedDate: '10/05/2025',
      deadline: '20/05/2025',
      budget: '3,200 USDC',
      applicants: 4,
      status: 'closed',
      image: 'https://picsum.photos/seed/smart-contract-audit-shield/200/200'
    },
    {
      id: '5',
      title: isVN ? 'Xây dựng Mobile Wallet iOS & Android' : 'Build iOS & Android Mobile Wallet',
      category: 'Mobile / Flutter',
      tags: ['Mobile App', 'Web3 Wallet'],
      postedDate: '08/05/2025',
      deadline: '22/05/2025',
      budget: '3,500 USDC',
      applicants: 6,
      status: 'recruiting',
      image: 'https://picsum.photos/seed/mobile-wallet-app-dev/200/200'
    }
  ];

  const getStatusBadge = (status: JobItem['status']) => {
    switch (status) {
      case 'recruiting':
        return (
          <span className="px-3 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 font-extrabold text-[11px] rounded-full border border-emerald-100 dark:border-emerald-900/30">
            {isVN ? 'Đang tuyển' : 'Recruiting'}
          </span>
        );
      case 'in_progress':
        return (
          <span className="px-3 py-1 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-extrabold text-[11px] rounded-full border border-blue-100 dark:border-blue-900/30">
            {isVN ? 'Đang thực hiện' : 'In Progress'}
          </span>
        );
      case 'completed':
        return (
          <span className="px-3 py-1 bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 font-extrabold text-[11px] rounded-full border border-violet-100 dark:border-violet-900/30">
            {isVN ? 'Đã hoàn thành' : 'Completed'}
          </span>
        );
      case 'closed':
        return (
          <span className="px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-extrabold text-[11px] rounded-full border border-slate-200 dark:border-slate-700/60">
            {isVN ? 'Đã đóng' : 'Closed'}
          </span>
        );
    }
  };

  const filteredJobs = jobsData.filter(job => {
    const matchesTab = 
      activeTab === 'all' || 
      (activeTab === 'recruiting' && job.status === 'recruiting') ||
      (activeTab === 'in_progress' && job.status === 'in_progress') ||
      (activeTab === 'completed' && job.status === 'completed') ||
      (activeTab === 'closed' && job.status === 'closed');

    const matchesSearch = job.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          job.category.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesTab && matchesSearch;
  });

  return (
    <div className="space-y-6">
      
      {/* Page Header Area */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <span>{isVN ? 'Quản lý Job đã đăng (Client)' : 'Manage Posted Jobs (Client)'}</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1">
            {isVN ? 'Theo dõi trạng thái tuyển dụng, ngân sách và người ứng tuyển cho các dự án đã đăng.' : 'Track recruitment status, budgets, and applicants for your posted jobs.'}
          </p>
        </div>

        <button 
          onClick={onNavigateToPostJob}
          className="px-5 py-3 bg-[#0052FF] hover:bg-[#0042D0] text-white font-extrabold text-xs rounded-xl shadow-[0_4px_12px_rgba(0,82,255,0.18)] transition-all flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>{isVN ? 'Đăng Job mới' : 'Post New Job'}</span>
        </button>
      </div>

      {/* Main Filter & Tabs Bar */}
      <div className="bg-white dark:bg-[#121824] rounded-2xl p-4 border border-slate-200/60 dark:border-slate-800/80 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto w-full md:w-auto scrollbar-none pb-2 md:pb-0">
          {([
            { id: 'all', label: isVN ? 'Tất cả (12)' : 'All (12)' },
            { id: 'recruiting', label: isVN ? 'Đang tuyển (5)' : 'Recruiting (5)' },
            { id: 'in_progress', label: isVN ? 'Đang thực hiện (3)' : 'In Progress (3)' },
            { id: 'completed', label: isVN ? 'Đã hoàn thành (3)' : 'Completed (3)' },
            { id: 'closed', label: isVN ? 'Đã đóng (1)' : 'Closed (1)' }
          ] as const).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition-all ${
                activeTab === tab.id 
                  ? 'bg-slate-100 dark:bg-slate-800 text-[#0052FF] dark:text-blue-400' 
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search & Sliders */}
        <div className="flex items-center gap-2.5 w-full md:w-auto justify-end">
          <div className="relative flex-1 md:flex-initial">
            <input 
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isVN ? 'Tìm kiếm job...' : 'Search jobs...'}
              className="w-full md:w-60 pl-9 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-brand-cobalt focus:bg-white dark:focus:bg-slate-900"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          </div>

          <button 
            onClick={() => setShowFilterDropdown(!showFilterDropdown)}
            className="p-2.5 bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all flex items-center gap-1.5 text-xs font-bold"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>{isVN ? 'Bộ lọc' : 'Filters'}</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* List Grid View */}
      <div className="space-y-4">
        {filteredJobs.length > 0 ? (
          filteredJobs.map((job) => (
            <div 
              key={job.id}
              className="group bg-white dark:bg-[#121824] rounded-2xl p-5 border border-slate-200/60 dark:border-slate-800/80 shadow-sm hover:shadow-md transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative"
            >
              {/* Job Image Thumbnail & Primary Details */}
              <div className="flex items-center gap-4">
                <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-slate-700/80 shadow-sm bg-slate-100 dark:bg-slate-800">
                  <img
                    src={job.image}
                    alt={job.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/client-job-fallback/200/200';
                    }}
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-extrabold text-slate-950 dark:text-white group-hover:text-[#0052FF] transition-colors leading-snug">
                      {job.title}
                    </h3>
                    <button
                      onClick={() => onNavigateToAISuggest(job.title)}
                      className="p-1 rounded-md bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 hover:scale-105 transition-all"
                      title={isVN ? "Phân tích giá với AI" : "AI Price Suggestion"}
                    >
                      <Brain className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    {job.tags.map((tag) => (
                      <span 
                        key={tag}
                        className="px-2.5 py-0.5 bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-[10px] font-extrabold rounded-md"
                      >
                        {tag}
                      </span>
                    ))}
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 font-bold">
                      {isVN ? `Đăng ngày: ${job.postedDate}` : `Posted: ${job.postedDate}`}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 font-bold">
                      {isVN ? `Hạn nộp: ${job.deadline}` : `Deadline: ${job.deadline}`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Status & Options Block */}
              <div className="flex items-center justify-between md:justify-end w-full md:w-auto gap-8 border-t md:border-t-0 border-slate-100 dark:border-slate-800/40 pt-3 md:pt-0">
                {/* Applicants Counter */}
                <div className="text-left md:text-right">
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider">{isVN ? 'Ngân sách' : 'Budget'}</p>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white mt-0.5">{job.budget}</p>
                  <p className="text-[10px] text-[#0052FF] dark:text-blue-400 font-extrabold mt-0.5">
                    {isVN ? `${job.applicants} ứng tuyển` : `${job.applicants} applicants`}
                  </p>
                </div>

                {/* Badges and actions */}
                <div className="flex items-center gap-3">
                  {getStatusBadge(job.status)}

                  <div className="relative">
                    <button 
                      onClick={() => onNavigateToCloseJob(job)}
                      className="p-2 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 hover:bg-red-50 dark:hover:bg-red-950/20 hover:text-red-600 dark:hover:text-red-400 rounded-xl transition-all"
                      title={isVN ? "Đóng / Xóa Job" : "Close / Delete Job"}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

            </div>
          ))
        ) : (
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
            <Briefcase className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
            <p className="text-sm font-extrabold text-slate-900 dark:text-white">
              {isVN ? 'Không tìm thấy Job nào' : 'No jobs found'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {isVN ? 'Thay đổi từ khóa tìm kiếm hoặc đăng dự án mới.' : 'Adjust filters or post a brand new project.'}
            </p>
          </div>
        )}
      </div>

    </div>
  );
}
