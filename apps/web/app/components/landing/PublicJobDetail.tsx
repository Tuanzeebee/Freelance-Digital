'use client';
// A job as anyone may read it on the public products page: GET /jobs/:id is open to guests, and an
// nda job comes back as a summary until the freelancer signs. Applying needs an account, so the
// action is "sign in" for a guest and the workspace apply screen for a signed-in user.
import React from 'react';
import { CalendarDays, Clock3, Lock, LogIn, Send, Users } from 'lucide-react';

import { formatDay } from '@/lib/format';
import { CATEGORY, LEVEL_OPTIONS, formatBudget, useJob } from '@/lib/jobs';
import { dashboardHref } from '@/lib/nav';
import { requestSignIn } from '@/lib/signIn';
import { useSession } from '@/lib/session';
import { JobLogo } from '../shared/JobLogo';
import { Description } from '../marketplace/AssetDetailsView';
import { BackLink, Chip, ErrorBox, Shimmer, card, heading, t, type Lang } from '../marketplace/ui';

export const applyHref = (jobId: string) => `${dashboardHref('apply-job', 'freelancer')}&job=${encodeURIComponent(jobId)}`;

export default function PublicJobDetail({ lang, jobId, onBack }: { lang: Lang; jobId: string; onBack: () => void }) {
  const q = useJob(jobId);
  const signedIn = !!useSession();
  const back = <BackLink onClick={onBack}>{t(lang, 'Danh sách job', 'Job list')}</BackLink>;

  if (q.isLoading) return <div className="space-y-4" aria-busy="true">{back}<Shimmer className="h-12 w-3/4" /><Shimmer className="h-72" /></div>;
  if (q.error || !q.data) return <div className="space-y-4">{back}<ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} /></div>;

  const { job, access, applicants_count: applicants } = q.data;
  const summaryOnly = access === 'summary';
  const category = job.category ? CATEGORY[job.category] : null;
  const level = LEVEL_OPTIONS.find(([v]) => v === job.level);
  const facts = [
    { icon: Clock3, label: t(lang, 'Thời gian', 'Duration'), value: t(lang, `${job.duration_days} ngày`, `${job.duration_days} days`) },
    job.deadline && { icon: CalendarDays, label: t(lang, 'Hạn chót', 'Deadline'), value: formatDay(job.deadline) },
    { icon: Users, label: t(lang, 'Đã ứng tuyển', 'Applicants'), value: String(applicants) },
    { icon: CalendarDays, label: t(lang, 'Đăng ngày', 'Posted'), value: job.published_at ? formatDay(job.published_at) : '—' },
  ].filter(Boolean) as { icon: typeof Clock3; label: string; value: string }[];

  return (
    <div className="space-y-6">
      {back}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <article className="space-y-6 min-w-0">
          <header className="flex gap-4 items-start">
            <JobLogo job={job} size={64} />
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap gap-2">
                {category && <Chip>{lang === 'VN' ? category.vn : category.en}</Chip>}
                {level && <Chip>{lang === 'VN' ? level[1] : level[2]}</Chip>}
                {job.visibility === 'nda' && <Chip tone="warn">{t(lang, 'Có NDA', 'NDA')}</Chip>}
              </div>
              <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-[-0.025em] leading-tight text-balance ${heading}`}>{job.title}</h1>
            </div>
          </header>

          <section className={`${card} p-6 space-y-5`}>
            <h2 className={`text-[15px] font-bold ${heading}`}>{t(lang, 'Mô tả công việc', 'About the job')}</h2>
            {summaryOnly ? (
              <>
                {job.summary && <Description lang={lang} text={job.summary} />}
                <p className="flex gap-2 text-[13px] text-slate-500 leading-relaxed">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} aria-hidden="true" />
                  {t(lang, 'Job bảo mật: mô tả đầy đủ, tài liệu và link thiết kế chỉ hiện sau khi bạn đăng nhập và ký NDA.',
                    'Confidential job: the full brief, files and design link show once you sign in and sign the NDA.')}
                </p>
              </>
            ) : (
              job.description && <Description lang={lang} text={job.description} />
            )}
            {job.skills.length > 0 && (
              <div className="space-y-2">
                <h3 className={`text-[13px] font-semibold ${heading}`}>{t(lang, 'Kỹ năng cần có', 'Skills required')}</h3>
                <ul className="flex flex-wrap gap-2">
                  {job.skills.map((s) => <li key={s} className={`h-8 inline-flex items-center px-3 rounded-lg border border-slate-200 dark:border-white/[0.08] text-[13px] font-medium ${heading}`}>{s}</li>)}
                </ul>
              </div>
            )}
            {!summaryOnly && job.deliverables.length > 0 && (
              <div className="space-y-2">
                <h3 className={`text-[13px] font-semibold ${heading}`}>{t(lang, 'Sản phẩm bàn giao', 'Deliverables')}</h3>
                <ul className="list-disc pl-5 space-y-1 text-[14px] text-slate-600 dark:text-slate-300">
                  {job.deliverables.map((d) => <li key={d}>{d}</li>)}
                </ul>
              </div>
            )}
            {!summaryOnly && job.target_audience && (
              <div className="space-y-1">
                <h3 className={`text-[13px] font-semibold ${heading}`}>{t(lang, 'Người dùng mục tiêu', 'Target audience')}</h3>
                <p className="text-[14px] text-slate-600 dark:text-slate-300 leading-relaxed">{job.target_audience}</p>
              </div>
            )}
          </section>
        </article>

        <aside className={`${card} p-6 space-y-5 lg:sticky lg:top-24`} aria-label={t(lang, 'Ngân sách và ứng tuyển', 'Budget and applying')}>
          <div>
            <p className="text-sm font-medium text-slate-500">{t(lang, 'Ngân sách', 'Budget')}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums text-brand-cobalt">{formatBudget(job)}</p>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            {facts.map((f) => (
              <div key={f.label}>
                <dt className="flex items-center gap-1.5 text-xs text-slate-500"><f.icon className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />{f.label}</dt>
                <dd className={`mt-0.5 text-[13px] font-semibold tabular-nums ${heading}`}>{f.value}</dd>
              </div>
            ))}
          </dl>
          {job.status !== 'open' ? (
            <p className="text-[13px] text-slate-500">{t(lang, 'Job này đã đóng, không nhận ứng tuyển nữa.', 'This job is closed and no longer takes applications.')}</p>
          ) : signedIn ? (
            <a href={applyHref(job.id)} className="flex items-center justify-center gap-2 w-full h-11 rounded-xl bg-brand-cobalt text-white text-sm font-semibold hover:brightness-110">
              <Send className="w-4 h-4" strokeWidth={2} aria-hidden="true" />{t(lang, 'Ứng tuyển', 'Apply')}
            </a>
          ) : (
            <button type="button" data-auth-intent="" onClick={requestSignIn}
              className="flex items-center justify-center gap-2 w-full h-11 rounded-xl bg-brand-cobalt text-white text-sm font-semibold hover:brightness-110 cursor-pointer">
              <LogIn className="w-4 h-4" strokeWidth={2} aria-hidden="true" />{t(lang, 'Đăng nhập để ứng tuyển', 'Sign in to apply')}
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
