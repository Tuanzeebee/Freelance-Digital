"use client";

import React, { useState } from 'react';
import { Plus, Search, Briefcase, Trash2, Brain, Pencil, Users, Mail, ShieldCheck, ListChecks } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { CATEGORY, formatBudget, formatDeadline, useMyJobs, useMyJobStats, type JobView } from '../../../lib/jobs';
import JobAccessLogPanel from './JobAccessLogPanel';
import JobApplicantsPanel from './JobApplicantsPanel';
import NdaVersionDialog from '../nda/NdaVersionDialog';
import { FilterTabs, ProjectCard, StatCard } from '../project-ui';

type TabId = 'all' | 'draft' | 'recruiting' | 'in_progress' | 'completed' | 'closed';
// Card badge: server status `open` is shown as "recruiting"; in_progress/completed exist only as empty tabs until contracts (wave 2).
type CardStatus = 'draft' | 'recruiting' | 'closed';

interface ClientManageJobsProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToPostJob: () => void;
  onNavigateToCloseJob: (job: JobView) => void;
  onNavigateToAISuggest: (job: JobView) => void;
  /** "Sửa" on a draft or an open job. */
  onEditJob: (job: JobView) => void;
}

const cardStatus = (v: JobView): CardStatus => (v.job.status === 'open' ? 'recruiting' : v.job.status);

const LINK = 'text-[11px] text-brand-cobalt dark:text-blue-400 font-extrabold hover:underline cursor-pointer';

export default function ClientManageJobs({ lang, onNavigateToPostJob, onNavigateToCloseJob, onNavigateToAISuggest, onEditJob }: ClientManageJobsProps) {
  const isVN = lang === 'VN';
  const [activeTab, setActiveTab] = useState<TabId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  // The trigger element is kept so focus can return to it on close (Safari does not focus buttons on click).
  const [applicantsOf, setApplicantsOf] = useState<{ view: JobView; trigger: HTMLElement } | null>(null);
  const [accessLogOf, setAccessLogOf] = useState<{ view: JobView; trigger: HTMLElement } | null>(null);
  const [ndaVersionOf, setNdaVersionOf] = useState<{ view: JobView; trigger: HTMLElement } | null>(null);

  const { data, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useMyJobs();
  // Counts come from the server: the list is paged, so counting the loaded pages would undercount.
  const { data: stats } = useMyJobStats();
  const jobsData = data?.pages.flatMap((p) => p.items) ?? [];

  const badge = (status: CardStatus) => {
    const [cls, vn, en] = {
      draft: ['bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20', 'Nháp', 'Draft'],
      recruiting: ['bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20', 'Đang tuyển', 'Recruiting'],
      closed: ['bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/60', 'Đã đóng', 'Closed'],
    }[status];
    return <span className={`px-3 py-1 rounded-full text-[10px] font-extrabold border uppercase tracking-wide ${cls}`}>{isVN ? vn : en}</span>;
  };

  const filteredJobs = jobsData.filter((v) => {
    const matchesTab = activeTab === 'all' || cardStatus(v) === activeTab;
    return matchesTab && v.job.title.toLowerCase().includes(searchQuery.toLowerCase());
  });
  const n = (k: keyof NonNullable<typeof stats>) => (stats ? stats[k] : '—');

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-primary/60 pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-2xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0">
              <Briefcase aria-hidden="true" className="w-5 h-5" />
            </span>
            <span>{isVN ? 'Quản lý Job đã đăng' : 'Manage Posted Jobs'}</span>
          </h1>
          <p className="text-xs text-text-muted mt-2 max-w-2xl leading-relaxed">
            {isVN
              ? 'Theo dõi trạng thái tuyển dụng, ngân sách và người ứng tuyển cho các job đã đăng.'
              : 'Track recruitment status, budgets and applicants for your posted jobs.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateToPostJob}
          className="px-5 py-3 bg-[#0052FF] hover:bg-[#0042D0] text-white font-extrabold text-xs rounded-xl shadow-[0_4px_12px_rgba(0,82,255,0.18)] transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{isVN ? 'Đăng Job mới' : 'Post New Job'}</span>
        </button>
      </div>

      <section aria-label={isVN ? 'Thống kê job' : 'Job stats'} className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label={isVN ? 'Đang tuyển' : 'Recruiting'} value={n('open')} sub={isVN ? 'job đang nhận đề xuất' : 'jobs taking proposals'} icon={ListChecks} tone="emerald" />
        <StatCard label={isVN ? 'Ứng viên mới' : 'New applicants'} value={n('new_applicants')} sub={isVN ? 'chưa xem' : 'not opened yet'} icon={Users} />
        <StatCard
          label={isVN ? 'Lời mời chờ trả lời' : 'Pending invitations'}
          value={n('pending_invitations')}
          sub={isVN ? 'đã mời, chưa ứng tuyển' : 'invited, not applied yet'}
          icon={Mail}
          tone="amber"
        />
        <StatCard label={isVN ? 'Job NDA đang mở' : 'Open NDA jobs'} value={n('nda_open')} sub={isVN ? 'phải ký NDA mới xem' : 'need a signed NDA to read'} icon={ShieldCheck} tone="violet" />
      </section>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white dark:bg-[#121824] p-3 rounded-2xl border border-border-primary/60 shadow-sm">
        <FilterTabs<TabId>
          ariaLabel={isVN ? 'Lọc job theo trạng thái' : 'Filter jobs by status'}
          active={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: 'all', label: isVN ? 'Tất cả' : 'All', count: stats && stats.draft + stats.open + stats.closed },
            { id: 'draft', label: isVN ? 'Nháp' : 'Drafts', count: stats?.draft },
            { id: 'recruiting', label: isVN ? 'Đang tuyển' : 'Recruiting', count: stats?.open },
            { id: 'in_progress', label: isVN ? 'Đang thực hiện' : 'In progress', count: 0 },
            { id: 'completed', label: isVN ? 'Đã hoàn thành' : 'Completed', count: 0 },
            { id: 'closed', label: isVN ? 'Đã đóng' : 'Closed', count: stats?.closed },
          ]}
        />
        <div className="relative flex-1 sm:max-w-xs">
          <Search aria-hidden="true" className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isVN ? 'Tìm kiếm job...' : 'Search jobs...'}
            className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900/80 border border-border-primary/60 rounded-xl outline-none focus:border-brand-cobalt text-slate-900 dark:text-white"
          />
        </div>
      </div>

      <div className="space-y-4">
        {isLoading ? (
          <p role="status" className="text-xs font-bold text-slate-400 text-center py-12">
            {isVN ? 'Đang tải...' : 'Loading...'}
          </p>
        ) : error && !data ? (
          <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4">
            <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
            <button type="button" onClick={() => refetch()} className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline">
              {isVN ? 'Thử lại' : 'Try again'}
            </button>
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
              const isNDA = job.visibility === 'nda';
              return (
                <ProjectCard
                  key={job.id}
                  title={
                    <span className="flex items-center gap-2">
                      <CategoryIcon aria-hidden="true" className="w-5 h-5 text-brand-cobalt shrink-0" />
                      <span>{job.title}</span>
                      <button
                        type="button"
                        onClick={() => onNavigateToAISuggest(v)}
                        className="p-1 rounded-md bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 hover:scale-105 transition-all cursor-pointer"
                        title={isVN ? 'Phân tích giá với AI' : 'AI Price Suggestion'}
                        aria-label={isVN ? 'Phân tích giá với AI' : 'AI Price Suggestion'}
                      >
                        <Brain className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  }
                  description={job.description || undefined}
                  badges={badge(cardStatus(v))}
                  meta={[
                    { label: isVN ? 'Ngân sách' : 'Budget', value: formatBudget(job) },
                    { label: isVN ? 'Hạn chót' : 'Deadline', value: job.deadline ? formatDeadline(job.deadline) : '—' },
                    { label: isVN ? 'Đăng ngày' : 'Posted', value: formatDate(job.published_at ?? job.created_at, lang) },
                    {
                      label: isVN ? 'Ứng viên' : 'Applicants',
                      value: (
                        <button type="button" onClick={(e) => setApplicantsOf({ view: v, trigger: e.currentTarget })} className={LINK}>
                          {isVN ? `${v.applicants_count} ứng tuyển` : `${v.applicants_count} applicants`}
                        </button>
                      ),
                    },
                  ]}
                  tags={tags}
                  actions={
                    <>
                      {isNDA && (
                        <button type="button" onClick={(e) => setAccessLogOf({ view: v, trigger: e.currentTarget })} className={LINK}>
                          {isVN ? 'Ai đã xem / tải' : 'Who viewed / downloaded'}
                        </button>
                      )}
                      {isNDA && job.status === 'open' && (
                        <button type="button" onClick={(e) => setNdaVersionOf({ view: v, trigger: e.currentTarget })} className={LINK}>
                          {isVN ? `Tạo phiên bản NDA mới (đang v${job.nda_version})` : `New NDA version (now v${job.nda_version})`}
                        </button>
                      )}
                      {job.status !== 'closed' && (
                        <button
                          type="button"
                          onClick={() => onEditJob(v)}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
                          <span>{isVN ? 'Sửa' : 'Edit'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigateToCloseJob(v)}
                        className="p-2 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 hover:bg-red-50 dark:hover:bg-red-950/20 hover:text-red-600 dark:hover:text-red-400 rounded-xl transition-all cursor-pointer"
                        title={isVN ? 'Đóng / Xóa Job' : 'Close / Delete Job'}
                        aria-label={isVN ? 'Đóng / Xóa Job' : 'Close / Delete Job'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  }
                />
              );
            })}
          </>
        ) : (
          <div className="p-12 text-center rounded-3xl bg-white dark:bg-[#121824] border border-dashed border-border-primary/60">
            <Briefcase aria-hidden="true" className="w-10 h-10 text-text-muted mx-auto mb-2 opacity-50" />
            {activeTab === 'in_progress' || activeTab === 'completed' ? (
              <>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  {activeTab === 'in_progress'
                    ? (isVN ? 'Chưa có job nào đang thực hiện' : 'No jobs in progress')
                    : (isVN ? 'Chưa có job nào hoàn thành' : 'No completed jobs')}
                </p>
                <p className="text-xs text-text-muted mt-1">
                  {isVN
                    ? 'Job sẽ xuất hiện ở đây sau khi bạn chọn freelancer. Hiện bạn có thể xem người ứng tuyển ở tab Đang tuyển.'
                    : 'Jobs appear here once you hire a freelancer. For now, review applicants under the Recruiting tab.'}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                  {hasNextPage
                    ? (isVN ? 'Chưa thấy job nào trong các trang đã tải' : 'No jobs in the pages loaded so far')
                    : (isVN ? 'Không tìm thấy Job nào' : 'No jobs found')}
                </p>
                <p className="text-xs text-text-muted mt-1">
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
