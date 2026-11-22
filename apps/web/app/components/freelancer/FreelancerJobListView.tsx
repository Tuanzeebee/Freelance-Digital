"use client";

import React, { useEffect, useState } from 'react';
import { Search, SlidersHorizontal, Bookmark, ShieldCheck, Layers, Lock, Users, Zap, ArrowRight, Banknote, Clock3, CalendarDays, ListFilter, BriefcaseBusiness } from 'lucide-react';
import styles from './job-list.module.css';
import FreelancerRecommendations from './FreelancerRecommendations';
import { Pager, usePager } from '../project-ui';

import { errorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { JobLogo } from '../shared/JobLogo';
import { CATEGORY, formatBudget, useOpenJobs, type JobCategory, type JobView } from '../../../lib/jobs';
import { useSession } from '../../../lib/session';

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

export default function FreelancerJobListView({ lang, theme, onSelectJob }: FreelancerJobListViewProps) {
  const isVN = lang === 'VN';
  const signedIn = !!useSession();

  // Filters state
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<JobTab>('all');
  const [bookmarkedJobs, setBookmarkedJobs] = useState<string[]>([]);
  const [selectedBudget, setSelectedBudget] = useState('');
  const [selectedSkill, setSelectedSkill] = useState('');

  const [advanced, setAdvanced] = useState(false);
  const [maxDays, setMaxDays] = useState('');
  const [onlyNda, setOnlyNda] = useState(false);
  const [sort, setSort] = useState('newest');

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
  const loaded = data?.pages.flatMap((p) => p.items) ?? [];
  const jobs = loaded.filter(
    (v) => (!range || (v.job.budget_min_vnd <= range[1] && v.job.budget_max_vnd >= range[0]))
      && (!maxDays || v.job.duration_days <= Number(maxDays))
      && (!onlyNda || v.job.visibility === 'nda'),
  ).sort((a, b) => sort === 'budget'
    ? b.job.budget_max_vnd - a.job.budget_max_vnd
    : sort === 'duration' ? a.job.duration_days - b.job.duration_days
    : (Date.parse(b.job.published_at ?? b.job.created_at) || 0) - (Date.parse(a.job.published_at ?? a.job.created_at) || 0));
  const pager = usePager(jobs, { hasNextPage, fetchNextPage, isFetchingNextPage },
    [activeTab, q, selectedSkill, selectedBudget, maxDays, onlyNda, sort].join('|'));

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

  const categories = [
    { id: 'all', label: t.tabAll, icon: ListFilter },
    ...Object.entries(CATEGORY).map(([id, category]) => ({ id: id as JobCategory, label: ({ design: t.tabDesign, programming: t.tabProgramming, blockchain: t.tabBlockchain, writing: t.tabWriting, marketing: t.tabMarketing, music: t.tabMusic })[id as JobCategory], icon: category.icon })),
  ];
  const resetFilters = () => {
    setSearchTerm(''); setActiveTab('all'); setSelectedBudget(''); setSelectedSkill(''); setMaxDays(''); setOnlyNda(false);
  };

  return (
    <div id="freelancer-job-list-view" className={styles.page}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>FREELANCER</p>
        <h1>{t.title}</h1>
        <p className={styles.subtitle}>{t.desc}</p>
        <ul className={styles.benefits}>
          {[
            [ShieldCheck, isVN ? 'Dự án uy tín' : 'Trusted projects', isVN ? 'Thanh toán qua escrow' : 'Escrow payments'],
            [Users, isVN ? 'Nhiều cơ hội' : 'More opportunities', isVN ? 'Khám phá dự án mới' : 'Discover new projects'],
            [Zap, isVN ? 'Linh hoạt làm việc' : 'Flexible work', isVN ? 'Làm việc mọi nơi' : 'Work from anywhere'],
          ].map(([Icon, title, description]) => {
            const BenefitIcon = Icon as typeof ShieldCheck;
            return <li key={String(title)}><BenefitIcon aria-hidden="true" /><div><strong>{String(title)}</strong><span>{String(description)}</span></div></li>;
          })}
        </ul>
      </header>

      <section data-tour="joblist-filters" className={styles.filters} aria-label={isVN ? 'Lọc dự án' : 'Filter projects'}>
        <div className={styles.filterBar}>
          <label className={styles.search}><Search aria-hidden="true" /><input aria-label={isVN ? 'Tìm kiếm job' : 'Search jobs'} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder={t.searchPlaceholder} /></label>
          <select aria-label={t.catSelect} value={activeTab} onChange={e => setActiveTab(e.target.value as JobTab)}>
            <option value="all">{t.catSelect}</option>
            {categories.filter(c => c.id !== 'all').map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <select aria-label={t.skillsSelect} value={selectedSkill} onChange={e => setSelectedSkill(e.target.value)}>
            <option value="">{t.skillsSelect}</option>
            {['Figma', 'Solidity', 'Branding'].map(skill => <option key={skill}>{skill}</option>)}
          </select>
          <select aria-label={t.budgetSelect} value={selectedBudget} onChange={e => setSelectedBudget(e.target.value)}>
            <option value="">{t.budgetSelect}</option><option value="low">{isVN ? 'Dưới 5 triệu' : 'Under 5M VND'}</option><option value="mid">{isVN ? '5 – 20 triệu' : '5 – 20M VND'}</option><option value="high">{isVN ? 'Trên 20 triệu' : 'Over 20M VND'}</option>
          </select>
          <button type="button" className={styles.primary} aria-expanded={advanced} aria-controls="job-advanced-filters" onClick={() => setAdvanced(!advanced)}><SlidersHorizontal aria-hidden="true" />{isVN ? 'Bộ lọc nâng cao' : 'Advanced filters'}</button>
        </div>
        {advanced && <div id="job-advanced-filters" className={styles.advanced}>
          <label>{isVN ? 'Thời gian tối đa (ngày)' : 'Maximum duration (days)'}<input type="number" min="1" step="1" value={maxDays} onChange={e => setMaxDays(e.target.value)} /></label>
          <label><input type="checkbox" checked={onlyNda} onChange={e => setOnlyNda(e.target.checked)} />{isVN ? 'Chỉ dự án có NDA' : 'NDA projects only'}</label>
          <button type="button" onClick={resetFilters}>{isVN ? 'Đặt lại bộ lọc' : 'Reset filters'}</button>
        </div>}
      </section>

      <nav className={styles.categories} aria-label={t.catSelect}>
        {categories.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={activeTab === id} onClick={() => setActiveTab(id as JobTab)}><Icon aria-hidden="true" />{label}</button>)}
      </nav>

      <div className={styles.columns}>
        <section data-tour="joblist-results" className={styles.results} aria-label={isVN ? 'Danh sách dự án' : 'Project list'}>
          <div className={styles.resultBar}>
            <p>{isVN ? 'Tìm thấy' : 'Showing'} <strong>{jobs.length}{hasNextPage ? '+' : ''} {isVN ? 'dự án' : 'projects'}</strong>{hasNextPage && <small> ({isVN ? 'đã tải' : 'loaded'})</small>}</p>
            <label className={styles.sort}><ListFilter aria-hidden="true" /><select aria-label={isVN ? 'Sắp xếp job' : 'Sort jobs'} value={sort} onChange={e => setSort(e.target.value)}><option value="newest">{t.sortBy}</option><option value="budget">{isVN ? 'Ngân sách cao nhất' : 'Highest budget'}</option><option value="duration">{isVN ? 'Thời gian ngắn nhất' : 'Shortest duration'}</option></select></label>
          </div>
          {isLoading ? <p role="status" className={styles.message}>{t.loading}</p> : <>
            {error && <div role="alert" className={styles.error}>{errorMessage(error, lang)} <button type="button" onClick={() => refetch()}>{t.retry}</button></div>}
            {pager.pageItems.map(view => {
              const { job } = view;
              const saved = bookmarkedJobs.includes(job.id);
              return <article key={job.id} className={styles.job} aria-label={job.title} onClick={() => onSelectJob(view)}>
                <div className={styles.cover}><JobLogo job={job} size={74} fill /></div>
                <div className={styles.jobContent}>
                  <div className={styles.jobHeading}><h3><button type="button" onClick={e => { e.stopPropagation(); onSelectJob(view); }}>{job.title}</button></h3>
                    {job.visibility === 'nda' && <span className={styles.badge}><Lock aria-hidden="true" />{t.confidential}</span>}
                    <span className={styles.badge}><ShieldCheck aria-hidden="true" />{t.guaranteed}</span>
                  </div>
                  <p className={styles.description}>{job.visibility === 'nda' ? job.summary : job.description}</p>
                  <div className={styles.skills}>{job.skills.map(skill => <span key={skill}>{skill}</span>)}</div>
                </div>
                <dl className={styles.meta}>
                  <div><dt><Banknote aria-hidden="true" /><span className="sr-only">{t.budgetLabel}</span></dt><dd>{formatBudget(job)}</dd></div>
                  <div><dt><Clock3 aria-hidden="true" /><span className="sr-only">{t.timeLabel}</span></dt><dd>{job.duration_days} {isVN ? 'ngày' : 'days'}</dd></div>
                  <div><dt><CalendarDays aria-hidden="true" /><span className="sr-only">{t.postedLabel}</span></dt><dd>{formatDate(job.published_at, lang)}</dd></div>
                </dl>
                <div className={styles.actions}>
                  <button type="button" className={styles.bookmark} onClick={e => toggleBookmark(job.id, e)} aria-label={t.bookmark} aria-pressed={saved}><Bookmark aria-hidden="true" /></button>
                  <button type="button" className={styles.primary} onClick={e => { e.stopPropagation(); onSelectJob(view); }}>{t.applyNow}<ArrowRight aria-hidden="true" /></button>
                </div>
              </article>;
            })}
            {!error && jobs.length === 0 && <div className={styles.message}><Layers aria-hidden="true" /><p>{isVN ? 'Không tìm thấy công việc nào phù hợp.' : 'No jobs found matching your criteria.'}</p></div>}
            <Pager pager={pager} lang={lang} />
          </>}
        </section>

        <aside data-tour="joblist-side" className={styles.sidebar}>
          {/* Guests browse this list on the public products page: both panels need a profile. */}
          {signedIn && <FreelancerRecommendations compact lang={lang} theme={theme} onSelectJob={onSelectJob} onViewAllJobs={resetFilters} />}
          {signedIn && <section className={styles.tip}><Zap aria-hidden="true" /><div><h2>{isVN ? 'Tạo hồ sơ ấn tượng' : 'Make your profile stand out'}</h2><p>{isVN ? 'Hoàn chỉnh hồ sơ để nhà tuyển dụng hiểu rõ kỹ năng của bạn.' : 'Complete your profile to help clients understand your skills.'}</p></div></section>}
          <section className={styles.sidePanel}><h2>{isVN ? 'Thống kê Job' : 'Job overview'}</h2><p className={styles.scope}>{isVN ? 'Trong kết quả đã tải' : 'In loaded results'}</p>
            <dl className={styles.stats}>
              {[
                [BriefcaseBusiness, loaded.length, isVN ? 'Dự án' : 'Projects'],
                [Bookmark, loaded.filter(v => bookmarkedJobs.includes(v.job.id)).length, isVN ? 'Đã lưu' : 'Saved'],
                [Lock, loaded.filter(v => v.job.visibility === 'nda').length, isVN ? 'Có NDA' : 'With NDA'],
                [Layers, new Set(loaded.map(v => v.job.category).filter(Boolean)).size, isVN ? 'Danh mục' : 'Categories'],
              ].map(([Icon, count, label]) => {
                const StatIcon = Icon as typeof Layers;
                return <div key={String(label)}><StatIcon aria-hidden="true" /><dt>{String(label)}</dt><dd>{String(count)}</dd></div>;
              })}
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
