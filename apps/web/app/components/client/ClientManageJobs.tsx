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

import { errorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { CATEGORY, formatBudget, formatDeadline, useMyJobs, type JobView } from '../../../lib/jobs';
import JobAccessLogPanel from './JobAccessLogPanel';
import JobApplicantsPanel from './JobApplicantsPanel';
import NdaVersionDialog from '../nda/NdaVersionDialog';

type TabId = 'all' | 'draft' | 'recruiting' | 'in_progress' | 'completed' | 'closed';
// Card badge: server status `open` is shown as "recruiting"; in_progress/completed exist only as empty tabs for now.
type CardStatus = 'draft' | 'recruiting' | 'closed';

interface ClientManageJobsProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToPostJob: () => void;
  onNavigateToCloseJob: (job: JobView) => void;
  onNavigateToAISuggest: (job: JobView) => void;
}

const cardStatus = (v: JobView): CardStatus => (v.job.status === 'open' ? 'recruiting' : v.job.status);

export default function ClientManageJobs({ 
  lang, 
  onNavigateToPostJob,
  onNavigateToCloseJob,
  onNavigateToAISuggest
}: ClientManageJobsProps) {
  const isVN = lang === 'VN';
  const [activeTab, setActiveTab] = useState<TabId>('all');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // The trigger element is kept so focus can return to it on close (Safari does not focus buttons on click).
  const [applicantsOf, setApplicantsOf] = useState<{ view: JobView; trigger: HTMLElement } | null>(null);
  const [accessLogOf, setAccessLogOf] = useState<{ view: JobView; trigger: HTMLElement } | null>(null);
  const [ndaVersionOf, setNdaVersionOf] = useState<{ view: JobView; trigger: HTMLElement } | null>(null);

  const { data, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useMyJobs();
  const jobsData = data?.pages.flatMap((p) => p.items) ?? [];

  const getStatusBadge = (status: CardStatus) => {
    switch (status) {
      case 'draft':
        return (
          <span className="px-3 py-1 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 font-extrabold text-[11px] rounded-full border border-amber-100 dark:border-amber-900/30">
            {isVN ? 'Nháp' : 'Draft'}
          </span>
        );
      case 'recruiting':
        return (
          <span className="px-3 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 font-extrabold text-[11px] rounded-full border border-emerald-100 dark:border-emerald-900/30">
            {isVN ? 'Đang tuyển' : 'Recruiting'}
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

  const countOf = (status: CardStatus) => jobsData.filter((v) => cardStatus(v) === status).length;
  const more = hasNextPage ? '+' : '';

  const filteredJobs = jobsData.filter(v => {
    const matchesTab = activeTab === 'all' || cardStatus(v) === activeTab;
    const matchesSearch = v.job.title.toLowerCase().includes(searchQuery.toLowerCase());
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
            { id: 'all', label: isVN ? `Tất cả (${jobsData.length}${more})` : `All (${jobsData.length}${more})` },
            { id: 'draft', label: isVN ? `Nháp (${countOf('draft')}${more})` : `Drafts (${countOf('draft')}${more})` },
            { id: 'recruiting', label: isVN ? `Đang tuyển (${countOf('recruiting')}${more})` : `Recruiting (${countOf('recruiting')}${more})` },
            { id: 'in_progress', label: isVN ? 'Đang thực hiện (0)' : 'In Progress (0)' },
            { id: 'completed', label: isVN ? 'Đã hoàn thành (0)' : 'Completed (0)' },
            { id: 'closed', label: isVN ? `Đã đóng (${countOf('closed')}${more})` : `Closed (${countOf('closed')}${more})` }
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
        {isLoading ? (
          <p role="status" className="text-xs font-bold text-slate-400 text-center py-12">
            {isVN ? 'Đang tải...' : 'Loading...'}
          </p>
        ) : error && !data ? (
          <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
            <div>
              <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
              <button type="button" onClick={() => refetch()} className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline">
                {isVN ? 'Thử lại' : 'Try again'}
              </button>
            </div>
          </div>
        ) : filteredJobs.length > 0 ? (
          <>
          {error && (
            <p role="alert" className="text-[11px] font-bold text-red-600 dark:text-red-400">
              {errorMessage(error, lang)}{' '}
              <button type="button" onClick={() => refetch()} className="text-[#0052FF] dark:text-blue-400 font-extrabold hover:underline">
                {isVN ? 'Thử lại' : 'Try again'}
              </button>
            </p>
          )}
          {filteredJobs.map((v) => {
            const { job } = v;
            const cat = job.category ? CATEGORY[job.category] : null;
            const CategoryIcon = cat?.icon ?? Briefcase;
            const tags = [...new Set([...(cat ? [isVN ? cat.vn : cat.en] : []), ...job.skills.slice(0, 2)])];
            return (
            <div
              key={job.id}
              className="group bg-white dark:bg-[#121824] rounded-2xl p-5 border border-slate-200/60 dark:border-slate-800/80 shadow-sm hover:shadow-md transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative"
            >
              {/* Job Image Thumbnail & Primary Details */}
              <div className="flex items-center gap-4">
                <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden shrink-0 border border-slate-200/80 dark:border-slate-700/80 shadow-sm bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[#0052FF] dark:text-blue-400">
                  <CategoryIcon aria-hidden="true" className="w-6 h-6 group-hover:scale-105 transition-transform duration-300" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-extrabold text-slate-950 dark:text-white group-hover:text-[#0052FF] transition-colors leading-snug">
                      {job.title}
                    </h3>
                    <button
                      onClick={() => onNavigateToAISuggest(v)}
                      className="p-1 rounded-md bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 hover:scale-105 transition-all"
                      title={isVN ? "Phân tích giá với AI" : "AI Price Suggestion"}
                    >
                      <Brain className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-[10px] font-extrabold rounded-md"
                      >
                        {tag}
                      </span>
                    ))}
                    <span className="text-slate-300 dark:text-slate-700">•</span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 font-bold">
                      {isVN ? `Đăng ngày: ${formatDate(job.published_at ?? job.created_at, lang)}` : `Posted: ${formatDate(job.published_at ?? job.created_at, lang)}`}
                    </span>
                    {job.deadline && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">•</span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-bold">
                          {isVN ? `Hạn nộp: ${formatDeadline(job.deadline)}` : `Deadline: ${formatDeadline(job.deadline)}`}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Status & Options Block */}
              <div className="flex items-center justify-between md:justify-end w-full md:w-auto gap-8 border-t md:border-t-0 border-slate-100 dark:border-slate-800/40 pt-3 md:pt-0">
                {/* Applicants Counter */}
                <div className="text-left md:text-right">
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider">{isVN ? 'Ngân sách' : 'Budget'}</p>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white mt-0.5">{formatBudget(job)}</p>
                  <button
                    type="button"
                    onClick={(e) => setApplicantsOf({ view: v, trigger: e.currentTarget })}
                    className="text-[10px] text-[#0052FF] dark:text-blue-400 font-extrabold mt-0.5 hover:underline"
                  >
                    {isVN ? `${v.applicants_count} ứng tuyển` : `${v.applicants_count} applicants`}
                  </button>
                  {job.visibility === 'nda' && (
                    <button
                      type="button"
                      onClick={(e) => setAccessLogOf({ view: v, trigger: e.currentTarget })}
                      className="block text-[10px] text-[#0052FF] dark:text-blue-400 font-extrabold mt-0.5 hover:underline md:ml-auto"
                    >
                      {isVN ? 'Ai đã xem / tải' : 'Who viewed / downloaded'}
                    </button>
                  )}
                  {job.visibility === 'nda' && job.status === 'open' && (
                    <button
                      type="button"
                      onClick={(e) => setNdaVersionOf({ view: v, trigger: e.currentTarget })}
                      className="block text-[10px] text-[#0052FF] dark:text-blue-400 font-extrabold mt-0.5 hover:underline md:ml-auto"
                    >
                      {isVN ? `Tạo phiên bản NDA mới (đang v${job.nda_version})` : `New NDA version (now v${job.nda_version})`}
                    </button>
                  )}
                </div>

                {/* Badges and actions */}
                <div className="flex items-center gap-3">
                  {getStatusBadge(cardStatus(v))}

                  <div className="relative">
                    <button
                      onClick={() => onNavigateToCloseJob(v)}
                      className="p-2 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 hover:bg-red-50 dark:hover:bg-red-950/20 hover:text-red-600 dark:hover:text-red-400 rounded-xl transition-all"
                      title={isVN ? "Đóng / Xóa Job" : "Close / Delete Job"}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

            </div>
            );
          })}
          </>
        ) : (
          <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
            <Briefcase className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
            {activeTab === 'in_progress' || activeTab === 'completed' ? (
              <>
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {activeTab === 'in_progress'
                    ? (isVN ? 'Chưa có job nào đang thực hiện' : 'No jobs in progress')
                    : (isVN ? 'Chưa có job nào hoàn thành' : 'No completed jobs')}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {isVN
                    ? 'Job sẽ xuất hiện ở đây sau khi bạn chọn freelancer. Hiện bạn có thể xem người ứng tuyển ở tab Đang tuyển.'
                    : 'Jobs appear here once you hire a freelancer. For now, review applicants under the Recruiting tab.'}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {hasNextPage
                    ? (isVN ? 'Chưa thấy job nào trong các trang đã tải' : 'No jobs in the pages loaded so far')
                    : (isVN ? 'Không tìm thấy Job nào' : 'No jobs found')}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {hasNextPage
                    ? (isVN ? 'Bấm Xem thêm để tải các job cũ hơn.' : 'Press Load more to fetch older jobs.')
                    : (isVN ? 'Thay đổi từ khóa tìm kiếm hoặc đăng dự án mới.' : 'Adjust filters or post a brand new project.')}
                </p>
              </>
            )}
          </div>
        )}

        {hasNextPage && activeTab !== 'in_progress' && activeTab !== 'completed' && (
          <button
            type="button"
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
            className="w-full py-3 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-xs font-extrabold text-[#0052FF] transition-all disabled:opacity-60"
          >
            {isFetchingNextPage ? (isVN ? 'Đang tải...' : 'Loading...') : (isVN ? 'Xem thêm' : 'Load more')}
          </button>
        )}
      </div>

      {applicantsOf && (
        <JobApplicantsPanel lang={lang} jobId={applicantsOf.view.job.id} jobTitle={applicantsOf.view.job.title} returnFocusTo={applicantsOf.trigger} onClose={() => setApplicantsOf(null)} />
      )}
      {accessLogOf && (
        <JobAccessLogPanel lang={lang} view={accessLogOf.view} returnFocusTo={accessLogOf.trigger} onClose={() => setAccessLogOf(null)} />
      )}
      {ndaVersionOf && (
        <NdaVersionDialog lang={lang} job={ndaVersionOf.view.job} returnFocusTo={ndaVersionOf.trigger} onClose={() => setNdaVersionOf(null)} />
      )}

    </div>
  );
}
