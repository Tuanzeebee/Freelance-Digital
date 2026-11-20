"use client";

import React, { useState } from 'react';
import { Plus, Search, Briefcase, Trash2, Brain, Pencil, Users, Mail, ShieldCheck, ListChecks, FileText, CalendarDays, Clock3, Eye, ShieldPlus, Archive, SlidersHorizontal, Sparkles } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { useMyContracts } from '../../../lib/contracts';
import { formatDate } from '../../../lib/format';
import { JobLogo } from '../shared/JobLogo';
import { CATEGORY, formatBudget, formatDeadline, jobLogoUrl, useMyJobs, useMyJobStats, type JobView } from '../../../lib/jobs';
import InProgressView from '../contracts/InProgressView';
import NdaVersionDialog from '../nda/NdaVersionDialog';
import { FilterTabs, Pager, usePager } from '../project-ui';
import styles from './manage-jobs.module.css';

type TabId = 'all' | 'draft' | 'recruiting' | 'in_progress' | 'completed' | 'closed';
// Card badge: server status `open` is shown as "recruiting". The in_progress tab lists signed contracts instead of jobs
// (InProgressView); completed is still an empty tab until a contract can be marked done.
type CardStatus = 'draft' | 'recruiting' | 'closed';

interface ClientManageJobsProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onNavigateToPostJob: () => void;
  onNavigateToCloseJob: (job: JobView) => void;
  onNavigateToAISuggest: (job: JobView) => void;
  /** "Sửa" on a draft or an open job. */
  onEditJob: (job: JobView) => void;
  /** The applicants page of a job; `viewers` opens its "who viewed / downloaded" tab (nda jobs). */
  onOpenApplicants: (job: JobView, tab?: 'applicants' | 'viewers') => void;
  /** A signed contract, opened on its task board. */
  onOpenContract: (contractId: string) => void;
  /** The AI Matching page of a job: its stored result (ADR-058). The only way into that page. */
  onOpenMatching: (job: JobView) => void;
}

const cardStatus = (v: JobView): CardStatus => (v.job.status === 'open' ? 'recruiting' : v.job.status);

const LINK = 'text-[11px] text-brand-cobalt dark:text-blue-400 font-extrabold hover:underline cursor-pointer';

export default function ClientManageJobs({ lang, onNavigateToPostJob, onNavigateToCloseJob, onNavigateToAISuggest, onEditJob, onOpenApplicants, onOpenContract, onOpenMatching }: ClientManageJobsProps) {
  const isVN = lang === 'VN';
  const [activeTab, setActiveTab] = useState<TabId>('all');
  // What the card says of the job's stored AI matching result; '' = no link (a draft, or a closed job never matched).
  const matchLabel = ({ job, match }: JobView) => {
    if (match?.status === 'ready' && match.matched_at) {
      const at = new Date(match.matched_at).toLocaleString(isVN ? 'vi-VN' : 'en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return isVN ? `${match.count} freelancer, lưu ${at}` : `${match.count} freelancers, saved ${at}`;
    }
    if (match?.status === 'pending') return isVN ? 'Đang tìm freelancer…' : 'Finding freelancers…';
    if (match?.status === 'failed') return isVN ? 'Chưa có kết quả, xem lại' : 'No result yet, check again';
    return job.status === 'open' ? (isVN ? 'Xem freelancer phù hợp' : 'See matching freelancers') : '';
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState('');
  const [budget, setBudget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [sort, setSort] = useState('newest');
  // The trigger element is kept so focus can return to it on close (Safari does not focus buttons on click).
  const [ndaVersionOf, setNdaVersionOf] = useState<{ view: JobView; trigger: HTMLElement } | null>(null);

  const { data, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useMyJobs();
  // Counts come from the server: the list is paged, so counting the loaded pages would undercount.
  const { data: stats } = useMyJobStats();
  const jobsData = data?.pages.flatMap((p) => p.items) ?? [];
  const inProgress = (useMyContracts('client').data ?? []).filter((x) => x.contract.status === 'signed').length;

  const badge = (status: CardStatus) => {
    const [cls, vn, en] = {
      draft: ['bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20', 'Nháp', 'Draft'],
      recruiting: ['bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20', 'Đang tuyển', 'Recruiting'],
      closed: ['bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/60', 'Đã đóng', 'Closed'],
    }[status];
    return <span className={`px-3 py-1 rounded-full text-[10px] font-extrabold border uppercase tracking-wide ${cls}`}>{isVN ? vn : en}</span>;
  };

  // Filters apply to loaded pages; server stats and pagination remain independent.
  const filteredJobs = jobsData.filter((v) => {
    const { job } = v;
    const cat = job.category ? CATEGORY[job.category] : null;
    const text = [job.title, ...job.skills, cat?.vn, cat?.en].join(' ').toLocaleLowerCase();
    const matchesBudget = !budget || (budget === 'low' ? job.budget_min_vnd < 5_000_000
      : budget === 'mid' ? job.budget_min_vnd >= 5_000_000 && job.budget_min_vnd <= 15_000_000
        : job.budget_min_vnd > 15_000_000);
    return (activeTab === 'all' || cardStatus(v) === activeTab)
      && text.includes(searchQuery.trim().toLocaleLowerCase())
      && (!category || job.category === category) && matchesBudget
      && (!deadline || (deadline === 'set' ? !!job.deadline : !job.deadline));
  }).sort((a, b) => {
    if (sort === 'deadline') return (a.job.deadline || '9999').localeCompare(b.job.deadline || '9999');
    const order = (a.job.published_at ?? a.job.created_at).localeCompare(b.job.published_at ?? b.job.created_at);
    return sort === 'oldest' ? order : -order;
  });
  const pager = usePager(filteredJobs, { hasNextPage, fetchNextPage, isFetchingNextPage },
    [activeTab, searchQuery, category, budget, deadline, sort].join('|'));
  const n = (k: keyof NonNullable<typeof stats>) => (stats ? stats[k] : '—');

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span>{isVN ? 'Quản lý Job đã đăng' : 'Manage Posted Jobs'}</span>
          </h1>
          <p className={styles.subtitle}>
            {isVN
              ? 'Theo dõi trạng thái tuyển dụng, ngân sách và người ứng tuyển cho các job đã đăng.'
              : 'Track recruitment status, budgets and applicants for your posted jobs.'}
          </p>
        </div>
        <button data-tour="jobs-post"
          type="button"
          onClick={onNavigateToPostJob}
          className="px-5 py-3 bg-[#0052FF] hover:bg-[#0042D0] text-white font-extrabold text-xs rounded-xl shadow-[0_4px_12px_rgba(0,82,255,0.18)] transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{isVN ? 'Đăng Job mới' : 'Post New Job'}</span>
        </button>
      </div>

      <section data-tour="jobs-stats" aria-label={isVN ? 'Thống kê job' : 'Job stats'} className={styles.stats}>
        {[
          { label: isVN ? 'Đang tuyển' : 'Recruiting', value: n('open'), sub: isVN ? 'Job đang nhận đề xuất' : 'Jobs taking proposals', icon: Users, tone: 'green' },
          { label: isVN ? 'Ứng viên mới' : 'New applicants', value: n('new_applicants'), sub: isVN ? 'Chưa xem' : 'Not opened yet', icon: Users, tone: 'blue' },
          { label: isVN ? 'Lời mời chờ trả lời' : 'Pending invitations', value: n('pending_invitations'), sub: isVN ? 'Đã mời, chưa ứng tuyển' : 'Invited, not applied yet', icon: Mail, tone: 'orange' },
          { label: isVN ? 'Job NDA đang mở' : 'Open NDA jobs', value: n('nda_open'), sub: isVN ? 'Phải ký NDA mới xem' : 'Need a signed NDA to read', icon: ShieldCheck, tone: 'purple' },
        ].map(({ label, value, sub, icon: Icon, tone }) => (
          <div key={label} className={styles.stat} data-tone={tone}>
            <span className={styles.statIcon}><Icon aria-hidden="true" /></span>
            <div><strong>{value}</strong><div><b>{label}</b><p>{sub}</p></div></div>
          </div>
        ))}
      </section>

      <div data-tour="jobs-status" className={styles.tabs}>
        <FilterTabs<TabId>
          ariaLabel={isVN ? 'Lọc job theo trạng thái' : 'Filter jobs by status'}
          active={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: 'all', label: isVN ? 'Tất cả' : 'All', count: stats && stats.draft + stats.open + stats.closed },
            { id: 'draft', label: isVN ? 'Nháp' : 'Drafts', count: stats?.draft },
            { id: 'recruiting', label: isVN ? 'Đang tuyển' : 'Recruiting', count: stats?.open },
            { id: 'in_progress', label: isVN ? 'Đang thực hiện' : 'In progress', count: inProgress },
            { id: 'completed', label: isVN ? 'Đã hoàn thành' : 'Completed', count: 0 },
            { id: 'closed', label: isVN ? 'Đã đóng' : 'Closed', count: stats?.closed },
          ]}
        />
      </div>
      <div data-tour="jobs-filters" className={styles.filters}>
        <div className={styles.search}>
          <Search aria-hidden="true" className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label={isVN ? 'Tìm kiếm job theo tiêu đề, kỹ năng, danh mục' : 'Search jobs by title, skill or category'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isVN ? 'Tìm kiếm job...' : 'Search jobs...'}
            className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900/80 border border-border-primary/60 rounded-xl outline-none focus:border-brand-cobalt text-slate-900 dark:text-white"
          />
        </div>
        <label className={styles.select}><SlidersHorizontal aria-hidden="true" /><select aria-label={isVN ? 'Danh mục' : 'Category'} value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">{isVN ? 'Danh mục' : 'Category'}</option>
          {Object.entries(CATEGORY).map(([key, cat]) => <option key={key} value={key}>{isVN ? cat.vn : cat.en}</option>)}
        </select></label>
        <label className={styles.select}><FileText aria-hidden="true" /><select aria-label={isVN ? 'Ngân sách tối thiểu' : 'Minimum budget'} value={budget} onChange={e => setBudget(e.target.value)}>
          <option value="">{isVN ? 'Ngân sách' : 'Budget'}</option>
          <option value="low">{isVN ? 'Từ dưới 5 triệu' : 'Starting below 5M VND'}</option>
          <option value="mid">{isVN ? 'Từ 5 – 15 triệu' : 'Starting at 5–15M VND'}</option>
          <option value="high">{isVN ? 'Từ trên 15 triệu' : 'Starting above 15M VND'}</option>
        </select></label>
        <label className={styles.select}><CalendarDays aria-hidden="true" /><select aria-label={isVN ? 'Hạn chót' : 'Deadline'} value={deadline} onChange={e => setDeadline(e.target.value)}>
          <option value="">{isVN ? 'Hạn chót' : 'Deadline'}</option>
          <option value="set">{isVN ? 'Có hạn chót' : 'Has a deadline'}</option>
          <option value="none">{isVN ? 'Chưa đặt hạn' : 'No deadline'}</option>
        </select></label>
        <label className={styles.select}><ListChecks aria-hidden="true" /><select aria-label={isVN ? 'Sắp xếp' : 'Sort jobs'} value={sort} onChange={e => setSort(e.target.value)}>
          <option value="newest">{isVN ? 'Mới nhất' : 'Newest'}</option>
          <option value="oldest">{isVN ? 'Cũ nhất' : 'Oldest'}</option>
          <option value="deadline">{isVN ? 'Hạn gần nhất' : 'Nearest deadline'}</option>
        </select></label>
      </div>

      <div className={styles.list}>
        {activeTab === 'in_progress' ? (
          <InProgressView lang={lang} role="client" onOpen={onOpenContract} />
        ) : isLoading ? (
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
            {pager.pageItems.map((v) => {
              const { job } = v;
              const cat = job.category ? CATEGORY[job.category] : null;
              const CategoryIcon = cat?.icon ?? Briefcase;
              const tags = [...new Set([...(cat ? [isVN ? cat.vn : cat.en] : []), ...job.skills.slice(0, 2)])];
              const isNDA = job.visibility === 'nda';
              return (
                <article key={job.id} aria-label={job.title} className={styles.job}>
                  <div className={styles.thumbnail} data-category={job.category}>{jobLogoUrl(job) ? <span className={styles.logo}><JobLogo job={job} size={56} fill /></span> : <><CategoryIcon aria-hidden="true" /><span>{cat ? (isVN ? cat.vn : cat.en) : 'Job'}</span></>}</div>
                  <div className={styles.jobContent}>
                    <div className={styles.badges}>
                      {badge(cardStatus(v))}
                      <button type="button" onClick={() => onNavigateToAISuggest(v)} className={styles.ai} aria-label={isVN ? 'Phân tích giá với AI' : 'AI Price Suggestion'}><Brain aria-hidden="true" />{isVN ? 'Phân tích giá với AI' : 'AI price analysis'}</button>
                    </div>
                    <h2>{job.title}</h2>
                    <div className={styles.tags}>{tags.map(tag => <span key={tag}>{tag}</span>)}</div>
                    {job.description && <p className={styles.description}>{job.description}</p>}
                    <dl className={styles.meta}>
                      {[
                        { icon: FileText, label: isVN ? 'Ngân sách' : 'Budget', value: formatBudget(job) },
                        { icon: CalendarDays, label: isVN ? 'Hạn chót' : 'Deadline', value: job.deadline ? formatDeadline(job.deadline) : '—' },
                        { icon: Clock3, label: isVN ? 'Đăng ngày' : 'Posted', value: formatDate(job.published_at ?? job.created_at, lang) },
                        { icon: Users, label: isVN ? 'Ứng viên' : 'Applicants', value: <button type="button" onClick={() => onOpenApplicants(v)} className={LINK}>{isVN ? `${v.applicants_count} ứng tuyển` : `${v.applicants_count} applicants`}</button> },
                      ].map(({ icon: Icon, label, value }) => <div key={label}><Icon aria-hidden="true" /><div><dt>{label}</dt><dd>{value}</dd></div></div>)}
                    </dl>
                  </div>
                  <div className={styles.actions}>
                    <div className={styles.ndaActions}>
                      <div data-tour="jobs-match" className={styles.match}>
                        <Sparkles aria-hidden="true" />
                        <div>
                          <span>AI Matching</span>
                          {matchLabel(v)
                            ? <button type="button" onClick={() => onOpenMatching(v)} className={LINK}>{matchLabel(v)}</button>
                            : <span aria-hidden="true">—</span>}
                        </div>
                      </div>
                      {isNDA && <button type="button" onClick={() => onOpenApplicants(v, 'viewers')} className={LINK}><Eye aria-hidden="true" />{isVN ? 'Ai đã xem / tải' : 'Who viewed / downloaded'}</button>}
                      {isNDA && job.status === 'open' && <button type="button" onClick={e => setNdaVersionOf({ view: v, trigger: e.currentTarget })} className={LINK}><ShieldPlus aria-hidden="true" />{isVN ? `Tạo phiên bản NDA mới (đang v${job.nda_version})` : `New NDA version (now v${job.nda_version})`}</button>}
                    </div>
                    <div className={styles.editActions}>
                      {job.status !== 'closed' ? <button type="button" onClick={() => onEditJob(v)} className={styles.edit}><Pencil aria-hidden="true" />{isVN ? 'Sửa' : 'Edit'}</button>
                        : <span className={styles.closed}><Archive aria-hidden="true" />{isVN ? 'Đã đóng' : 'Closed'}</span>}
                      <button type="button" onClick={() => onNavigateToCloseJob(v)} className={styles.remove} title={isVN ? 'Đóng / Xóa Job' : 'Close / Delete Job'} aria-label={isVN ? 'Đóng / Xóa Job' : 'Close / Delete Job'}><Trash2 aria-hidden="true" /></button>
                    </div>
                  </div>
                </article>
              );
            })}
          </>
        ) : (
          <div className="p-12 text-center rounded-3xl bg-white dark:bg-[#121824] border border-dashed border-border-primary/60">
            <Briefcase aria-hidden="true" className="w-10 h-10 text-text-muted mx-auto mb-2 opacity-50" />
            {activeTab === 'completed' ? (
              <>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">{isVN ? 'Chưa có job nào hoàn thành' : 'No completed jobs'}</p>
                <p className="text-xs text-text-muted mt-1">
                  {isVN
                    ? 'Việc đánh dấu hoàn thành hợp đồng chưa có. Các hợp đồng đã ký nằm ở tab Đang thực hiện.'
                    : 'Marking a contract as completed is not available yet. Signed contracts are under the In progress tab.'}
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
                    ? (isVN ? 'Bấm Trang sau để tải các job cũ hơn.' : 'Press Next page to fetch older jobs.')
                    : (isVN ? 'Thay đổi từ khóa tìm kiếm hoặc đăng dự án mới.' : 'Adjust filters or post a brand new project.')}
                </p>
              </>
            )}
          </div>
        )}

        {activeTab !== 'in_progress' && activeTab !== 'completed' && <Pager pager={pager} lang={lang} />}
      </div>

      {ndaVersionOf && (
        <NdaVersionDialog lang={lang} job={ndaVersionOf.view.job} returnFocusTo={ndaVersionOf.trigger} onClose={() => setNdaVersionOf(null)} />
      )}
    </div>
  );
}
