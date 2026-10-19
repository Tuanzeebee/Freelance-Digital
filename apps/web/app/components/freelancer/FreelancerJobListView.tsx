"use client";

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { 
  Search, 
  ChevronDown, 
  SlidersHorizontal, 
  Bookmark, 
  ShieldCheck, 
  Layers,
  Briefcase,
  Lock,
} from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { CATEGORY, formatBudget, useOpenJobs, type JobCategory, type JobView } from '../../../lib/jobs';

interface FreelancerJobListViewProps {
  lang: 'VN' | 'EN';
  onSelectJob: (job: JobView) => void;
  theme: 'light' | 'dark';
}

type JobTab = 'all' | JobCategory;

// VND ranges of the budget filter; a job matches when [min, max] overlaps the range.
const BUDGET_RANGES: Record<string, [number, number]> = {
  low: [0, 5_000_000],
  mid: [5_000_000, 20_000_000],
  high: [20_000_000, Infinity],
};

export default function FreelancerJobListView({ lang, onSelectJob }: FreelancerJobListViewProps) {
  const isVN = lang === 'VN';

  // Filters state
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<JobTab>('all');
  const [bookmarkedJobs, setBookmarkedJobs] = useState<string[]>([]);
  const [selectedBudget, setSelectedBudget] = useState('');
  const [selectedSkill, setSelectedSkill] = useState('');

  // Search hits the server, so wait for a pause in typing.
  const [q, setQ] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQ(searchTerm.trim()), 300);
    return () => clearTimeout(id);
  }, [searchTerm]);

  const { data, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useOpenJobs({
    category: activeTab === 'all' ? undefined : activeTab,
    q: q || undefined,
    skills: selectedSkill ? [selectedSkill] : undefined,
  });
  // ponytail: the budget filter only applies to the pages loaded so far; move it server-side (budget_min/max params) if lists get long
  const range = BUDGET_RANGES[selectedBudget];
  const jobs = (data?.pages.flatMap((p) => p.items) ?? []).filter(
    (v) => !range || (v.job.budget_min_vnd <= range[1] && v.job.budget_max_vnd >= range[0]),
  );

  const t = {
    VN: {
      title: "Danh sách Job",
      desc: "Khám phá các dự án phù hợp với kỹ năng của bạn.",
      searchPlaceholder: "Tìm kiếm job theo từ khóa...",
      catSelect: "Danh mục",
      skillsSelect: "Kỹ năng",
      budgetSelect: "Ngân sách",
      filterBtn: "Bộ lọc",
      
      tabAll: "Tất cả",
      tabDesign: "Thiết kế & Đồ họa",
      tabProgramming: "Lập trình & CNTT",
      tabBlockchain: "Blockchain",
      tabWriting: "Viết lách & Dịch thuật",
      tabMarketing: "Marketing",
      tabMusic: "Âm nhạc & Âm thanh",
      
      sortBy: "Sắp xếp: Mới nhất",
      loadMore: "Xem thêm",
      retry: "Thử lại",
      loading: "Đang tải...",
      guaranteed: "Thanh toán bảo đảm",
      confidential: "Bảo mật (NDA)",
      
      budgetLabel: "Ngân sách",
      timeLabel: "Thời gian",
      postedLabel: "Đăng tải",
      applyNow: "Ứng tuyển ngay",
      bookmark: "Lưu job",
    },
    EN: {
      title: "Job Board",
      desc: "Discover premium projects that match your expertise and skills.",
      searchPlaceholder: "Search jobs by keywords...",
      catSelect: "Category",
      skillsSelect: "Skills",
      budgetSelect: "Budget",
      filterBtn: "Filters",
      
      tabAll: "All",
      tabDesign: "Design & Creative",
      tabProgramming: "Programming & Tech",
      tabBlockchain: "Blockchain",
      tabWriting: "Writing & Translation",
      tabMarketing: "Marketing",
      tabMusic: "Music & Audio",
      
      sortBy: "Sort by: Newest",
      loadMore: "Load more",
      retry: "Try again",
      loading: "Loading...",
      guaranteed: "Secure Escrow Payment",
      confidential: "Confidential (NDA)",
      
      budgetLabel: "Budget",
      timeLabel: "Duration",
      postedLabel: "Posted",
      applyNow: "Apply Now",
      bookmark: "Save job",
    }
  }[lang];

  const toggleBookmark = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (bookmarkedJobs.includes(id)) {
      setBookmarkedJobs(bookmarkedJobs.filter(item => item !== id));
    } else {
      setBookmarkedJobs([...bookmarkedJobs, id]);
    }
  };

  return (
    <div id="freelancer-job-list-view" className="space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/60 dark:border-slate-800/60 pb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">
            {t.title}
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-semibold mt-1">
            {t.desc}
          </p>
        </div>
      </div>

      {/* FILTER PANEL */}
      <div className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-2xl p-4 md:p-5 space-y-4 shadow-sm">
        {/* Row 1: Search Inputs & Dropdowns */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search bar */}
          <div className="md:col-span-5 relative">
            <Search className="w-4.5 h-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input 
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-900 transition-all outline-none"
            />
          </div>

          {/* Category Dropdown */}
          <div className="md:col-span-2 relative">
            <select 
              value={activeTab === 'all' ? '' : activeTab} 
              onChange={(e) => setActiveTab((e.target.value || 'all') as JobTab)}
              className="w-full appearance-none pl-3.5 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="">{t.catSelect}</option>
              <option value="design">{isVN ? "Thiết kế & Đồ họa" : "Design & Creative"}</option>
              <option value="programming">{isVN ? "Lập trình & CNTT" : "Programming & Tech"}</option>
              <option value="blockchain">Blockchain</option>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Skills dropdown */}
          <div className="md:col-span-2 relative">
            <select
              value={selectedSkill}
              onChange={(e) => setSelectedSkill(e.target.value)}
              className="w-full appearance-none pl-3.5 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="">{t.skillsSelect}</option>
              <option value="Figma">Figma</option>
              <option value="Solidity">Solidity</option>
              <option value="Branding">Branding</option>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Budget dropdown */}
          <div className="md:col-span-2 relative">
            <select 
              value={selectedBudget}
              onChange={(e) => setSelectedBudget(e.target.value)}
              className="w-full appearance-none pl-3.5 pr-8 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs font-extrabold text-slate-700 dark:text-slate-300 outline-none"
            >
              <option value="">{t.budgetSelect}</option>
              <option value="low">{isVN ? "Dưới 5 triệu" : "Under 5M VND"}</option>
              <option value="mid">{isVN ? "5 – 20 triệu" : "5 – 20M VND"}</option>
              <option value="high">{isVN ? "Trên 20 triệu" : "Over 20M VND"}</option>
            </select>
            <ChevronDown className="w-4 h-4 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Filter toggle button */}
          <div className="md:col-span-1">
            <button className="w-full py-2.5 bg-blue-50 dark:bg-blue-900/10 hover:bg-blue-100 dark:hover:bg-blue-900/20 border border-blue-100 dark:border-blue-900/20 text-blue-600 dark:text-blue-400 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer">
              <SlidersHorizontal className="w-4.5 h-4.5" />
              <span className="md:hidden lg:inline">{t.filterBtn}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Sub-tabs Category Pills */}
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800/60 pt-4 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'all', label: t.tabAll },
              { id: 'design', label: t.tabDesign },
              { id: 'programming', label: t.tabProgramming },
              { id: 'blockchain', label: t.tabBlockchain },
              { id: 'writing', label: t.tabWriting },
              { id: 'marketing', label: t.tabMarketing },
              { id: 'music', label: t.tabMusic }
            ] as const).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button 
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                    isActive 
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/15' 
                      : 'bg-slate-50 dark:bg-slate-900/40 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-xs font-extrabold text-slate-500">
            <span>{t.sortBy}</span>
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </div>
        </div>
      </div>

      {/* JOBS BOARD LISTING */}
      <div className="space-y-4">
        {isLoading ? (
          <p role="status" className="text-xs font-bold text-slate-400 text-center py-12">{t.loading}</p>
        ) : error && !data ? (
          <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4">
            <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
            <button type="button" onClick={() => refetch()} className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer">
              {t.retry}
            </button>
          </div>
        ) : jobs.length > 0 ? (
          <>
          {error && (
            <p role="alert" className="text-[11px] font-bold text-red-600 dark:text-red-400">
              {errorMessage(error, lang)}{' '}
              <button type="button" onClick={() => refetch()} className="text-[#0052FF] dark:text-blue-400 font-extrabold hover:underline cursor-pointer">
                {t.retry}
              </button>
            </p>
          )}
          {jobs.map((view) => {
            const { job } = view;
            const isBookmarked = bookmarkedJobs.includes(job.id);
            const cat = job.category ? CATEGORY[job.category] : null;
            const CategoryIcon = cat?.icon ?? Briefcase;
            return (
              <motion.div
                key={job.id}
                onClick={() => onSelectJob(view)}
                className="group bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 rounded-3xl p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm transition-all cursor-pointer hover:shadow-md relative overflow-hidden"
              >
                <div className="flex items-start gap-4">
                  {/* Category icon (jobs have no cover image) */}
                  <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-slate-700/80 shadow-sm mt-1 md:mt-0 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                    <CategoryIcon className="w-7 h-7" />
                  </div>

                  <div className="text-left space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-extrabold font-heading text-slate-900 dark:text-white hover:text-blue-600 transition-colors">
                        {job.title}
                      </h3>
                      {job.visibility === 'nda' && (
                        <span className="flex items-center gap-1 px-2 py-0.5 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-[10px] font-extrabold rounded-lg border border-amber-200/60 dark:border-amber-900/30">
                          <Lock className="w-3 h-3" />
                          {t.confidential}
                        </span>
                      )}
                    </div>

                    {/* A confidential job's description stays behind the NDA; the list only has its summary. */}
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-bold max-w-[65ch] leading-relaxed line-clamp-2">
                      {job.visibility === 'nda' ? job.summary : job.description}
                    </p>

                    {/* Skill Tags */}
                    <div className="flex flex-wrap gap-1.5 pt-1.5">
                      {job.skills.map(skill => (
                        <span
                          key={skill}
                          className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 text-[10px] font-bold rounded-lg border border-slate-100 dark:border-slate-800/30"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>

                    {/* Verification standard */}
                    <div className="flex items-center gap-4 pt-2.5 text-[10px] font-extrabold text-slate-400">
                      <div className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{t.guaranteed}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right side specs */}
                <div className="flex flex-row md:flex-col items-end justify-between md:justify-center gap-4 pt-4 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800/60">
                  <div className="text-left md:text-right text-[11px] font-bold text-slate-400 space-y-1 md:space-y-1.5">
                    <div className="flex items-center md:justify-end gap-1.5">
                      <span className="font-bold text-slate-400">{t.budgetLabel}:</span>
                      <span className="font-extrabold text-slate-900 dark:text-slate-100">{formatBudget(job)}</span>
                    </div>
                    <div className="flex items-center md:justify-end gap-1.5">
                      <span className="font-bold text-slate-400">{t.timeLabel}:</span>
                      <span className="font-extrabold text-slate-900 dark:text-slate-100">{isVN ? `${job.duration_days} ngày` : `${job.duration_days} days`}</span>
                    </div>
                    <div className="flex items-center md:justify-end gap-1.5 text-[10px]">
                      <span className="font-bold text-slate-400">{t.postedLabel}:</span>
                      <span className="font-extrabold text-slate-800 dark:text-slate-300">{formatDate(job.published_at, lang)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={(e) => toggleBookmark(job.id, e)}
                      aria-label={t.bookmark}
                      aria-pressed={isBookmarked}
                      className={`p-2.5 rounded-xl border transition-all ${
                        isBookmarked
                          ? 'bg-rose-50 border-rose-200 text-rose-500'
                          : 'bg-white dark:bg-[#121824] border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500'
                      }`}
                    >
                      <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-rose-500' : ''}`} />
                    </button>

                    <button
                      onClick={(e) => { e.stopPropagation(); onSelectJob(view); }}
                      className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer"
                    >
                      {t.applyNow}
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
          {hasNextPage && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="px-6 py-2.5 bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-extrabold hover:bg-slate-50 transition-all shadow-sm cursor-pointer disabled:opacity-60"
              >
                {isFetchingNextPage ? t.loading : t.loadMore}
              </button>
            </div>
          )}
          </>
        ) : (
          <div className="text-center p-12 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl space-y-3">
            <Layers className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-400">
              {isVN ? "Không tìm thấy công việc nào phù hợp." : "No jobs found matching your criteria."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
