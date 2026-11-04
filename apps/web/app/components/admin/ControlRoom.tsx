'use client';
import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { ArrowUpRight, Flag, RefreshCw, Receipt, Scale, Search, ShieldCheck, type LucideIcon } from 'lucide-react';

import { formatCell, type AdminQueues } from '../../../lib/adminQuery';
import { t, type Lang } from '../marketplace/ui';

const ChainScene = dynamic(() => import('./ChainScene'), {
  ssr: false,
  loading: () => <div aria-hidden className="w-full h-full bg-adm-raised/40 motion-safe:animate-pulse" />,
});

interface ControlRoomProps {
  lang: Lang;
  dark: boolean;
  name: string;
  queues: AdminQueues | null;
  loading: boolean;
  fetching: boolean;
  /** ms epoch of the counts shown; 0 before the first answer. */
  updatedAt: number;
  error: unknown;
  onRefresh: () => void;
  canKyc: boolean;
  onOpen: (tab: string) => void;
  onFind: () => void;
}

interface Lane {
  id: string;
  tab: string;
  icon: LucideIcon;
  label: string;
  n: number | null | undefined;
  overdue?: number | null;
  note?: string | null;
  locked?: string;
}

const VN_TZ = 'Asia/Ho_Chi_Minh';
const EASE = [0.16, 1, 0.3, 1] as const;

/** The server wall clock (VN) as dd/mm/yyyy hh:mm. */
const wallClock = (v: string, lang: Lang) => formatCell({ key: '', type: 'time' }, v, { spec: { dataset: '' }, cols: [], row: [] }, lang);

function listJoin(parts: string[], lang: Lang) {
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} ${t(lang, 'và', 'and')} ${parts[parts.length - 1]}`;
}

/** One sentence that says what is waiting, built only from the counts that loaded. */
export function summarize(q: AdminQueues, lang: Lang): string {
  const parts = [
    [q.kyc, t(lang, 'hồ sơ KYC', 'KYC submissions')],
    [q.disputes, t(lang, 'tranh chấp', 'disputes')],
    [q.violations, t(lang, 'báo cáo vi phạm', 'violation reports')],
    [q.disputedOrders, t(lang, 'đơn đang tranh chấp', 'orders in dispute')],
  ].filter(([n]) => (n as number) > 0).map(([n, what]) => `${(n as number).toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US')} ${what}`);
  if (!parts.length) return t(lang, 'Không có việc nào đang chờ xử lý.', 'Nothing is waiting for review.');
  const late = q.overdue ? t(lang, ` ${q.overdue} case đã quá hạn SLA.`, ` ${q.overdue} cases are past their SLA.`) : '';
  return t(lang, `Đang chờ xử lý: ${listJoin(parts, lang)}.`, `Waiting for review: ${listJoin(parts, lang)}.`) + late;
}

function Count({ n, lang }: { n: number; lang: Lang }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? n : 0);
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US'));
  useEffect(() => {
    if (reduce) {
      mv.set(n);
      return;
    }
    const run = animate(mv, n, { duration: 0.9, ease: EASE });
    return () => run.stop();
  }, [n, reduce, mv]);
  return <motion.span>{text}</motion.span>;
}

function LaneCard({ lane, lang, loading, onOpen }: { lane: Lane; lang: Lang; loading: boolean; onOpen: (tab: string) => void }) {
  const Icon = lane.icon;
  const n = lane.n;
  const waiting = typeof n === 'number' && n > 0;
  const status = loading ? null
    : n === null || n === undefined ? <span className="text-adm-muted">{t(lang, 'Không tải được số này', 'This count did not load')}</span>
    : lane.overdue ? <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold">{t(lang, `${lane.overdue} quá hạn SLA`, `${lane.overdue} past SLA`)}</span>
    : !waiting ? <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{t(lang, 'Không có việc chờ', 'Nothing waiting')}</span>
    : lane.note ? <span className="text-adm-muted">{lane.note}</span>
    : null;
  return (
    <motion.button
      type="button"
      variants={ITEM}
      disabled={!!lane.locked}
      onClick={() => onOpen(lane.tab)}
      aria-label={`${lane.label}: ${typeof n === 'number' ? n : t(lang, 'chưa rõ', 'unknown')}`}
      title={lane.locked}
      className="group relative flex flex-col gap-4 p-5 rounded-2xl border border-adm-line bg-adm-surface text-left cursor-pointer transition-[border-color,transform] duration-200 hover:border-adm-line-strong hover:-translate-y-px active:translate-y-0 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent"
    >
      <span className="flex items-center gap-2.5 text-[13px] font-semibold text-adm-muted">
        <span className="grid place-items-center w-7 h-7 rounded-lg bg-adm-raised text-adm-ink"><Icon className="w-3.5 h-3.5" aria-hidden /></span>
        <span className="flex-1">{lane.label}</span>
        {waiting && !lane.locked && (
          <span aria-hidden className="relative flex w-2 h-2">
            <span className={`absolute inset-0 rounded-full motion-safe:animate-ping opacity-60 ${lane.overdue ? 'bg-rose-500' : 'bg-amber-500'}`} />
            <span className={`relative w-2 h-2 rounded-full ${lane.overdue ? 'bg-rose-500' : 'bg-amber-500'}`} />
          </span>
        )}
        {!lane.locked && <ArrowUpRight className="w-4 h-4 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition duration-200" aria-hidden />}
      </span>
      <span className="font-mono text-[34px] leading-none font-semibold tracking-[-0.03em] text-adm-ink">
        {loading ? <span className="block h-[34px] w-16 rounded-lg bg-adm-raised motion-safe:animate-pulse" /> : typeof n === 'number' ? <Count n={n} lang={lang} /> : '—'}
      </span>
      <span className="text-[12px] min-h-5">{lane.locked ? <span className="text-adm-muted">{lane.locked}</span> : status}</span>
    </motion.button>
  );
}

const ITEM = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
};

/** Top of Prova Admin: what is waiting, as a sentence, a chain and four lanes into the queues. */
export default function ControlRoom(p: ControlRoomProps) {
  const { lang, queues: q } = p;
  const reduce = useReducedMotion();
  const [now] = useState(() => new Date());
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: VN_TZ }).format(now));
  const greet = hour < 11 ? t(lang, 'Chào buổi sáng', 'Good morning') : hour < 18 ? t(lang, 'Chào buổi chiều', 'Good afternoon') : t(lang, 'Chào buổi tối', 'Good evening');
  const date = new Intl.DateTimeFormat(lang === 'VN' ? 'vi-VN' : 'en-GB', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: VN_TZ }).format(now);
  const time = (ms: number) => new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: VN_TZ }).format(ms);

  const pending = q ? [q.kyc, q.disputes, q.violations, q.disputedOrders].reduce<number>((s, n) => s + (n ?? 0), 0) : 0;
  const lanes: Lane[] = [
    {
      id: 'kyc', tab: 'kyc-review', icon: ShieldCheck, label: t(lang, 'Hồ sơ KYC chờ duyệt', 'KYC waiting for review'), n: q?.kyc,
      note: q?.oldestKyc ? t(lang, `Cũ nhất nộp lúc ${wallClock(q.oldestKyc, lang)}`, `Oldest sent ${wallClock(q.oldestKyc, lang)}`) : null,
      locked: p.canKyc ? undefined : t(lang, 'Cần quyền duyệt KYC', 'Needs the KYC review permission'),
    },
    { id: 'disputes', tab: 'admin-cases', icon: Scale, label: t(lang, 'Tranh chấp đang mở', 'Open disputes'), n: q?.disputes, overdue: q?.overdueDisputes },
    { id: 'violations', tab: 'admin-cases', icon: Flag, label: t(lang, 'Vi phạm đang mở', 'Open violations'), n: q?.violations, overdue: q?.overdueViolations },
    { id: 'orders', tab: 'admin-orders', icon: Receipt, label: t(lang, 'Đơn đang tranh chấp', 'Orders in dispute'), n: q?.disputedOrders },
  ];
  const sceneLabel = t(lang, `Chuỗi khối: ${pending} khối màu amber là việc đang chờ`, `Block chain: ${pending} amber blocks are work waiting`);

  return (
    <motion.div
      className="space-y-4"
      initial={reduce ? false : 'hidden'}
      animate="show"
      variants={{ show: { transition: { staggerChildren: 0.05 } } }}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <motion.section variants={ITEM} className="lg:col-span-6 xl:col-span-5 flex flex-col p-6 rounded-2xl border border-adm-line bg-adm-surface">
          <p className="text-[13px] text-adm-muted first-letter:uppercase">{date}</p>
          <h1 className="mt-1.5 text-[26px] leading-tight font-bold tracking-[-0.02em] text-adm-ink">{greet}, {p.name}</h1>
          <div className="mt-3 min-h-[3.25rem] text-[15px] leading-relaxed text-adm-ink/85 max-w-[46ch]" aria-live="polite">
            {p.loading ? (
              <span aria-hidden className="block space-y-2 pt-1"><span className="block h-3.5 w-11/12 rounded bg-adm-raised motion-safe:animate-pulse" /><span className="block h-3.5 w-2/3 rounded bg-adm-raised motion-safe:animate-pulse" /></span>
            ) : q ? summarize(q, lang) : t(lang, 'Chưa tải được số việc đang chờ.', 'Could not load the waiting work.')}
          </div>
          <div className="mt-auto pt-6 space-y-3">
            <button
              type="button"
              onClick={p.onFind}
              className="w-full flex items-center gap-3 h-12 px-4 rounded-xl border border-adm-line bg-adm-raised text-[14px] text-adm-muted hover:border-adm-line-strong transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent"
            >
              <Search className="w-4 h-4" aria-hidden />
              <span className="flex-1 text-left">{t(lang, 'Tìm user theo email, username, tên hoặc id', 'Find a user by email, username, name or id')}</span>
            </button>
            <p className="flex items-center gap-2 text-[12px] text-adm-muted">
              <span aria-hidden className={`w-1.5 h-1.5 rounded-full ${p.error ? 'bg-rose-500' : 'bg-emerald-500'}`} />
              {p.updatedAt ? t(lang, `Số liệu lúc ${time(p.updatedAt)}`, `Counts as of ${time(p.updatedAt)}`) : t(lang, 'Đang tải số liệu', 'Loading counts')}
              <button
                type="button"
                onClick={p.onRefresh}
                disabled={p.fetching}
                className="inline-flex items-center gap-1 ml-1 font-semibold text-adm-accent-ink hover:underline underline-offset-2 cursor-pointer disabled:opacity-50 disabled:no-underline"
              >
                <RefreshCw className={`w-3 h-3 ${p.fetching ? 'motion-safe:animate-spin' : ''}`} aria-hidden />
                {t(lang, 'Làm mới', 'Refresh')}
              </button>
            </p>
          </div>
        </motion.section>

        <motion.section variants={ITEM} className="lg:col-span-6 xl:col-span-7 relative min-h-[260px] lg:min-h-[300px] rounded-2xl border border-adm-line bg-adm-surface overflow-hidden">
          <div className="absolute inset-0">
            <ChainScene pending={pending} dark={p.dark} label={sceneLabel} />
          </div>
          <p className="absolute left-5 bottom-4 flex items-center gap-2 text-[12px] text-adm-muted pointer-events-none">
            <span aria-hidden className="w-2.5 h-2.5 rounded-[3px] bg-amber-500" />
            {t(lang, `Mỗi khối amber là một việc đang chờ: ${pending}`, `Each amber block is one item waiting: ${pending}`)}
            {pending > 36 && t(lang, ' (vẽ tối đa 36)', ' (36 drawn at most)')}
          </p>
        </motion.section>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {lanes.map((lane) => <LaneCard key={lane.id} lane={lane} lang={lang} loading={p.loading} onOpen={p.onOpen} />)}
      </div>
    </motion.div>
  );
}
