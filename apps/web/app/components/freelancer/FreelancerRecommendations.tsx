"use client";

import React, { useState } from 'react';
import {
  Sparkles,
  ArrowRight,
  Clock,
  Bookmark,
  Target,
  ChevronDown,
  Briefcase,
} from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { JobLogo } from '../shared/JobLogo';
import { CATEGORY, LEVEL_OPTIONS, MAX_SEARCH_SKILLS, formatBudget, formatDeadline, useOpenJobs, type JobView } from '../../../lib/jobs';
import { useMyProfile } from '../../../lib/profile';
import styles from './job-list.module.css';

interface FreelancerRecommendationsProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onSelectJob: (job: JobView) => void;
  onViewAllJobs: () => void;
  compact?: boolean;
}

const lower = (s: string) => s.trim().toLowerCase();

export default function FreelancerRecommendations({
  lang,
  onSelectJob,
  onViewAllJobs,
  compact = false,
}: FreelancerRecommendationsProps) {
  const isVN = lang === 'VN';
  const [savedJobs, setSavedJobs] = useState<string[]>([]);

  // My own skills come from the profile; open jobs sharing at least one of them are the recommendations.
  const profile = useMyProfile();
  // job-service rejects more than MAX_SEARCH_SKILLS skills in one filter (and matches case-insensitively).
  const seen = new Set<string>();
  const mySkills = (profile.data?.skills ?? [])
    .map((s) => s.name?.trim() ?? '')
    .filter((n) => n && !seen.has(lower(n)) && seen.add(lower(n)))
    .slice(0, MAX_SEARCH_SKILLS);
  const hasSkills = mySkills.length > 0;

  const jobsQuery = useOpenJobs({ skills: mySkills }, { enabled: hasSkills });
  const mine = new Set(mySkills.map(lower));
  const overlap = (v: JobView) => v.job.skills.filter((s) => mine.has(lower(s))).length;
  // Array.sort is stable: equal overlap keeps the server's newest-first order.
  const jobs = (jobsQuery.data?.pages.flatMap((p) => p.items) ?? []).sort((a, b) => overlap(b) - overlap(a));

  const isLoading = profile.isLoading || (hasSkills && jobsQuery.isLoading);
  const error = profile.error ?? jobsQuery.error;
  const retry = () => {
    if (profile.error) profile.refetch();
    else jobsQuery.refetch();
  };

  const handleSaveToggle = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (savedJobs.includes(id)) {
      setSavedJobs(savedJobs.filter(j => j !== id));
    } else {
      setSavedJobs([...savedJobs, id]);
    }
  };

  if (compact) {
    return <section className={styles.sidePanel} aria-label={isVN ? 'Gợi ý cho bạn' : 'Suggested for you'}>
      <h2>{isVN ? 'Gợi ý cho bạn' : 'Suggested for you'}</h2>
      {isLoading ? <p role="status">{isVN ? 'Đang tải...' : 'Loading...'}</p>
        : error ? <p role="alert">{errorMessage(error, lang)} <button type="button" onClick={retry}>{isVN ? 'Thử lại' : 'Retry'}</button></p>
        : !hasSkills ? <p>{isVN ? 'Thêm kỹ năng vào hồ sơ để nhận gợi ý job phù hợp.' : 'Add skills to your profile to get matching jobs.'}</p>
        : jobs.length === 0 ? <p>{isVN ? 'Chưa có job khớp với kỹ năng của bạn.' : 'No jobs match your skills yet.'}</p>
        : jobs.slice(0, 3).map(view => <div className={styles.suggestion} key={view.job.id}>
          <JobLogo job={view.job} size={45} />
          <div><button type="button" onClick={() => onSelectJob(view)}>{view.job.title}</button><p>{formatBudget(view.job)}</p><p><Clock aria-hidden="true" />{view.job.duration_days} {isVN ? 'ngày' : 'days'}</p></div>
        </div>)}
    </section>;
  }

  return (
    <div className="space-y-6">

      {/* Upper Title Area */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-[#0052FF]" />
            <span>{isVN ? 'Job Recommendations cho Freelancer' : 'Job Recommendations for Freelancer'}</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-bold mt-1">
            {isVN
              ? 'Các job đang mở có kỹ năng trùng với hồ sơ của bạn.'
              : 'Open jobs that share skills with your profile.'
            }
          </p>
        </div>

        <button
          onClick={onViewAllJobs}
          className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-xl text-xs font-extrabold text-[#0052FF] dark:text-blue-400 transition-all cursor-pointer"
        >
          <span>{isVN ? 'Tất cả Job' : 'All Jobs'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {isLoading ? (
        <p role="status" className="text-xs font-bold text-slate-400 text-center py-12">
          {isVN ? 'Đang tải...' : 'Loading...'}
        </p>
      ) : error && jobs.length === 0 ? (
        <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4">
          <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
          <button type="button" onClick={retry} className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer">
            {isVN ? 'Thử lại' : 'Try again'}
          </button>
        </div>
      ) : !hasSkills ? (
        <div className="text-center p-12 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl space-y-3">
          <Target className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-xs font-bold text-slate-400">
            {isVN
              ? 'Hồ sơ của bạn chưa có kỹ năng nào. Thêm kỹ năng vào hồ sơ để nhận gợi ý job phù hợp.'
              : 'Your profile has no skills yet. Add skills to your profile to get matching jobs.'}
          </p>
          <button
            type="button"
            onClick={onViewAllJobs}
            className="text-xs font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer"
          >
            {isVN ? 'Xem tất cả job' : 'Browse all jobs'}
          </button>
        </div>
      ) : jobs.length === 0 ? (
        <div className="text-center p-12 bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-3xl space-y-3">
          <Target className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-xs font-bold text-slate-400">
            {isVN ? 'Chưa có job đang mở nào khớp với kỹ năng của bạn.' : 'No open job matches your skills yet.'}
          </p>
        </div>
      ) : (
      <>
      {error && (
        <p role="alert" className="text-[11px] font-bold text-red-600 dark:text-red-400">
          {errorMessage(error, lang)}{' '}
          <button type="button" onClick={retry} className="text-[#0052FF] dark:text-blue-400 font-extrabold hover:underline cursor-pointer">
            {isVN ? 'Thử lại' : 'Try again'}
          </button>
        </p>
      )}
      <div data-tour="recs-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {jobs.map((view) => {
          const { job } = view;
          const isSaved = savedJobs.includes(job.id);
          const cat = job.category ? CATEGORY[job.category] : null;
          const CategoryIcon = cat?.icon ?? Briefcase;
          return (
            <div
              key={job.id}
              className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between hover:shadow-md transition-all group relative overflow-hidden"
            >
              <div>
                {/* Banner with category icon and gradient */}
                <div className="h-28 rounded-xl relative overflow-hidden flex items-center justify-center mb-4 bg-slate-900">
                  <div className="absolute inset-0 bg-gradient-to-br from-blue-600/30 to-indigo-900/40" />
                  <CategoryIcon className="relative w-10 h-10 text-white/60" />

                  {/* Absolute Top Rating badge and Save icon */}
                  <div className="absolute top-2 left-2 right-2 flex justify-between items-center z-10">
                    <div className="px-2.5 py-1 bg-white/95 dark:bg-[#121824]/95 rounded-lg flex items-center gap-1 shadow-sm text-[10px] font-extrabold text-slate-800 dark:text-white">
                      <Target className="w-3.5 h-3.5 text-emerald-500" />
                      <span>
                        {isVN
                          ? `${overlap(view)}/${job.skills.length} kỹ năng khớp`
                          : `${overlap(view)}/${job.skills.length} skills match`}
                      </span>
                    </div>

                    <button
                      onClick={(e) => handleSaveToggle(job.id, e)}
                      aria-label={isVN ? 'Lưu job' : 'Save job'}
                      aria-pressed={isSaved}
                      className="w-7 h-7 bg-white/95 dark:bg-[#121824]/95 hover:bg-white text-slate-400 hover:text-slate-900 rounded-full flex items-center justify-center shadow-sm cursor-pointer"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-blue-600 text-blue-600' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Tags */}
                <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                  {job.skills.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 bg-blue-50/70 dark:bg-blue-900/15 text-[#0052FF] dark:text-blue-400 text-[9px] font-extrabold rounded"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                {/* Heading details */}
                <h3 className="text-xs font-extrabold text-slate-950 dark:text-white tracking-tight leading-snug group-hover:text-[#0052FF] transition-all min-h-[32px] line-clamp-2">
                  {job.title}
                </h3>

                <div className="flex items-center gap-1.5 mt-2 text-[10px] text-slate-400 font-bold">
                  <div className="w-4 h-4 rounded-full bg-blue-100 flex items-center justify-center font-extrabold text-[8px] text-[#0052FF]">
                    C
                  </div>
                  {/* ponytail: no client-name projection yet */}
                  <span className="text-slate-800 dark:text-slate-200 font-extrabold">Client</span>
                </div>

                {/* Divider */}
                <div className="border-t border-slate-100 dark:border-slate-800/60 my-3" />

                {/* Quick spec indicators */}
                <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-400 font-bold pb-2">
                  <div>
                    <span className="block uppercase tracking-wider text-[8px] text-slate-400">{isVN ? "NGÂN SÁCH" : "BUDGET"}</span>
                    <span className="text-slate-950 dark:text-white font-extrabold mt-0.5 block">{formatBudget(job)}</span>
                  </div>
                  <div>
                    <span className="block uppercase tracking-wider text-[8px] text-slate-400">{isVN ? "HẠN NỘP" : "DEADLINE"}</span>
                    <span className="text-slate-950 dark:text-white font-extrabold mt-0.5 block">{formatDeadline(job.deadline)}</span>
                  </div>
                  <div className="col-span-2 pt-1 flex items-center gap-3 border-t border-slate-100 dark:border-slate-800/40 mt-1">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{isVN ? `${job.duration_days} ngày` : `${job.duration_days} days`}</span>
                    </span>
                    {job.level && (
                      <>
                        <span>•</span>
                        <span className="text-[#0052FF] dark:text-blue-400 font-extrabold truncate min-w-0">
                          {LEVEL_OPTIONS.find(([v]) => v === job.level)?.[isVN ? 1 : 2]}
                        </span>
                      </>
                    )}
                  </div>
                </div>

              </div>

              {/* Action Trigger Button */}
              <button
                onClick={() => onSelectJob(view)}
                className="w-full mt-4 py-2.5 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/40 dark:hover:bg-slate-800 border border-slate-200/50 dark:border-slate-800 rounded-xl text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 transition-all text-center cursor-pointer"
              >
                {isVN ? 'Xem chi tiết' : 'View Details'}
              </button>

            </div>
          );
        })}
      </div>

      {jobsQuery.hasNextPage && (
        <div className="pt-4 flex justify-center">
          <button
            onClick={() => jobsQuery.fetchNextPage()}
            disabled={jobsQuery.isFetchingNextPage}
            className="flex items-center gap-1.5 px-6 py-2.5 bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-extrabold hover:bg-slate-50 transition-all shadow-sm cursor-pointer disabled:opacity-60"
          >
            <span>{isVN ? "Xem thêm job phù hợp" : "Load more matched jobs"}</span>
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      )}
      </>
      )}

    </div>
  );
}
