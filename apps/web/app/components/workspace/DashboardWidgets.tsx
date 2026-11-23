'use client';
// The incumbent Spending Dashboard look (metric cards, area trend, donut, transaction table with a
// receipt), fed with real stats (ADR-061). Period tags keep flows and snapshots apart.
import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Calendar, ExternalLink, Receipt, X, type LucideIcon } from 'lucide-react';

import { RANGE_KEYS, type Bucket, type RangeKey, type RecentRow } from '@/lib/dashboardStats';
import { bucketLabel } from '../shared/chartPalette';
import { t, type Lang } from '../marketplace/ui';
import { money, periodText, rangeText, statusText, typeText, type Period } from './DashboardBlocks';

export const panel = 'bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 rounded-2xl shadow-xs';

const TONE = {
  purple: { icon: 'bg-purple-500/10 text-purple-600 dark:text-purple-400', hover: 'hover:border-purple-300 dark:hover:border-purple-800/60' },
  emerald: { icon: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', hover: 'hover:border-emerald-300 dark:hover:border-emerald-800/60' },
  indigo: { icon: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400', hover: 'hover:border-indigo-300 dark:hover:border-indigo-800/60' },
  blue: { icon: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', hover: 'hover:border-blue-300 dark:hover:border-blue-800/60' },
  amber: { icon: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', hover: 'hover:border-amber-300 dark:hover:border-amber-800/60' },
} as const;
export type CardTone = keyof typeof TONE;

/** Old-style period dropdown (calendar button) over the four presets. */
export function RangeDropdown({ value, onChange, lang }: { value: RangeKey; onChange: (k: RangeKey) => void; lang: Lang }) {
  const [open, setOpen] = useState(false);
  const label = (k: RangeKey) => (k === 'all' ? t(lang, 'Toàn thời gian', 'All time') : t(lang, `${rangeText(lang, k)} qua`, `Last ${rangeText(lang, k)}`));
  return (
    <div className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 shadow-xs hover:border-blue-500 transition-all cursor-pointer">
        <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        <span>{label(value)}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="listbox" initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 5 }}
            className="absolute right-0 mt-1.5 w-48 bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-20 py-1.5 overflow-hidden">
            {RANGE_KEYS.map((k) => (
              <button key={k} type="button" role="option" aria-selected={value === k} onClick={() => { onChange(k); setOpen(false); }}
                className={`w-full text-left px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer flex items-center justify-between ${value === k
                  ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}>
                <span>{label(k)}</span>
                {value === k && <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** One metric card: label, colored icon, value, sub line, and the period it covers. */
export function MetricCard({ lang, label, value, sub, icon: Icon, tone, period, asOf, onClick, dashed, loading, error, onRetry }: {
  lang: Lang; label: string; value: React.ReactNode; sub?: React.ReactNode; icon: LucideIcon; tone: CardTone; period: Period;
  asOf?: string; onClick?: () => void; dashed?: boolean; loading?: boolean; error?: boolean; onRetry?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      title={asOf ? t(lang, `Số liệu lúc ${new Date(asOf).toLocaleString('vi-VN')}`, `As of ${new Date(asOf).toLocaleString('en-US')}`) : undefined}
      className={`text-left w-full rounded-2xl p-5 shadow-xs transition-all group ${dashed
        ? 'bg-slate-50/70 dark:bg-white/[0.02] border border-dashed border-slate-300 dark:border-slate-700'
        : `bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800/80 ${TONE[tone].hover}`} ${onClick ? 'cursor-pointer' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{label}</span>
        <div className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${TONE[tone].icon} ${onClick ? 'group-hover:scale-110 transition-transform' : ''}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div className="mt-3">
        {error ? (
          <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
            {t(lang, 'Không tải được', 'Could not load')}{' '}
            {onRetry && <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onRetry(); }} onKeyDown={(e) => e.key === 'Enter' && onRetry()} className="underline cursor-pointer">{t(lang, 'Thử lại', 'Retry')}</span>}
          </p>
        ) : loading ? (
          <div className="h-7 w-32 rounded-lg bg-slate-100 dark:bg-slate-800 motion-safe:animate-pulse" aria-busy="true" />
        ) : (
          <h3 className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums tracking-tight">{value}</h3>
        )}
        <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1">
          <span className={period === 'now' ? 'text-amber-600 dark:text-amber-400' : ''}>{periodText(lang, period)}</span>
          {sub != null && <span> · {sub}</span>}
        </p>
      </div>
    </Tag>
  );
}

/** Smooth area line over month buckets, a selectable point with a tooltip, VND on the axis. */
export function AreaTrend({ lang, buckets, format, color = '#8B5CF6', seriesLabel }: {
  lang: Lang; buckets: Bucket[]; format: (n: number) => string; color?: string; seriesLabel: string;
}) {
  const values = buckets.map((b) => b.values.reduce((a, v) => a + v, 0));
  const [active, setActive] = useState<number | null>(buckets.length ? buckets.length - 1 : null);
  if (buckets.length === 0) return <p className="py-16 text-center text-sm text-slate-400">{t(lang, 'Chưa có dữ liệu trong kỳ này.', 'No data in this range.')}</p>;
  const W = 540, H = 180;
  const raw = Math.max(0, ...values);
  const e = raw > 0 ? 10 ** Math.floor(Math.log10(raw)) : 1;
  const top = raw > 0 ? Math.ceil(raw / (e / 2)) * (e / 2) : 1;
  const pt = (i: number, v: number) => ({
    x: buckets.length === 1 ? W / 2 : (i / (buckets.length - 1)) * (W - 40) + 20,
    y: H - (v / top) * (H - 30) - 10,
  });
  const pts = values.map((v, i) => pt(i, v));
  const path = pts.reduce((acc, p, i, arr) => {
    if (i === 0) return `M ${p.x} ${p.y}`;
    const q = arr[i - 1], mx = q.x + (p.x - q.x) / 2;
    return `${acc} C ${mx} ${q.y}, ${mx} ${p.y}, ${p.x} ${p.y}`;
  }, '');
  const area = `${path} L ${pts[pts.length - 1].x} ${H} L ${pts[0].x} ${H} Z`;
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((f) => top * f);
  const every = Math.max(1, Math.ceil(buckets.length / 6));
  const gid = `trend-${color.slice(1)}`;
  return (
    <div>
      <div className="relative w-full h-[220px] flex items-center justify-center pt-2">
        <div className="absolute inset-0 flex flex-col justify-between pointer-events-none text-[10px] font-bold text-slate-400 dark:text-slate-600 tabular-nums">
          {ticks.map((v, i) => (
            <div key={i} className={`flex items-center w-full pb-1 border-b ${i === ticks.length - 1 ? 'border-slate-200 dark:border-slate-700/60' : 'border-dashed border-slate-100 dark:border-slate-800/60'}`}>
              <span className="w-14 truncate">{compact(v, lang)}</span><div className="flex-1" />
            </div>
          ))}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[180px] overflow-visible pl-14" preserveAspectRatio="none" role="img"
          aria-label={t(lang, `Biểu đồ ${seriesLabel} theo tháng`, `${seriesLabel} by month`)}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${gid})`} />
          <path d={path} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {pts.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={active === i ? 6 : 4} fill={active === i ? color : '#FFFFFF'} stroke={color}
              strokeWidth={active === i ? 3 : 2} vectorEffect="non-scaling-stroke" className="cursor-pointer" onClick={() => setActive(i)} onMouseEnter={() => setActive(i)}>
              <title>{`${bucketLabel(buckets[i].key, lang, true)}: ${format(values[i])}`}</title>
            </circle>
          ))}
        </svg>
        {active !== null && (
          <div className="absolute z-10 -translate-x-1/2 pointer-events-none" style={{
            left: `calc(56px + (100% - 56px) * ${pts[active].x / W})`,
            top: `${Math.max(0, (pts[active].y / H) * 180 - 46)}px`,
          }}>
            <div className="bg-slate-900 text-white dark:bg-black border border-slate-700 px-3 py-1.5 rounded-xl shadow-xl text-center whitespace-nowrap">
              <p className="text-xs font-bold tabular-nums" style={{ color: lighten(color) }}>{format(values[active])}</p>
              <p className="text-[10px] font-bold text-slate-300">
                {bucketLabel(buckets[active].key, lang, true)}{buckets[active].partial ? t(lang, ' (chưa trọn)', ' (partial)') : ''}
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="relative h-6 mt-2 text-[10px] font-bold text-slate-400 dark:text-slate-500 tabular-nums">
        {buckets.map((b, i) => (i % every === 0 || i === buckets.length - 1) && !(i !== buckets.length - 1 && buckets.length - 1 - i < every / 2) && (
          <button key={b.key} type="button" onClick={() => setActive(i)}
            className={`absolute -translate-x-1/2 whitespace-nowrap cursor-pointer transition-colors ${active === i ? 'font-extrabold' : ''}`}
            style={{ left: `calc(56px + (100% - 56px) * ${pts[i].x / W})`, ...(active === i ? { color } : {}) }}>
            {bucketLabel(b.key, lang)}
          </button>
        ))}
      </div>
    </div>
  );
}

const lighten = (hex: string) => (hex === '#8B5CF6' ? '#C4B5FD' : hex === '#10B981' ? '#6EE7B7' : '#93C5FD');

function compact(n: number, lang: Lang): string {
  const f = (v: number, s: string) => `${new Intl.NumberFormat(lang === 'VN' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 1 }).format(v)}${s}`;
  if (n >= 1e9) return f(n / 1e9, lang === 'VN' ? ' tỷ' : 'B');
  if (n >= 1e6) return f(n / 1e6, lang === 'VN' ? ' tr' : 'M');
  if (n >= 1e3) return f(n / 1e3, lang === 'VN' ? ' N' : 'K');
  return f(n, ' ₫');
}

export interface Slice { name: string; value: number; color: string }

/** Donut of parts of one whole, total in the middle, legend with amount and share. */
export function Donut({ slices, centerLabel, format }: { lang: Lang; slices: Slice[]; centerLabel: string; format: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = slices.reduce((a, s) => a + s.value, 0);
  const C = 2 * Math.PI * 38;
  let acc = 0;
  return (
    <>
      <div className="relative flex items-center justify-center my-4">
        <svg className="w-44 h-44 -rotate-90" viewBox="0 0 100 100" role="img" aria-label={centerLabel}>
          <circle cx="50" cy="50" r="38" fill="transparent" className="stroke-slate-100 dark:stroke-slate-800" strokeWidth="13" />
          {total > 0 && slices.map((s, i) => {
            const len = (s.value / total) * C;
            const el = (
              <circle key={i} cx="50" cy="50" r="38" fill="transparent" stroke={s.color} strokeWidth={hover === i ? 15 : 13}
                strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} className="transition-all duration-300 cursor-pointer"
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <title>{`${s.name}: ${format(s.value)}`}</title>
              </circle>
            );
            acc += len;
            return el;
          })}
        </svg>
        <div className="absolute text-center pointer-events-none px-6">
          <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tabular-nums leading-none">{format(hover != null ? slices[hover].value : total)}</p>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">{hover != null ? slices[hover].name : centerLabel}</p>
        </div>
      </div>
      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/60">
        {slices.map((s, i) => (
          <div key={s.name} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={`flex items-center justify-between gap-2 text-xs font-bold px-2 py-1 rounded-lg transition-colors ${hover === i ? 'bg-slate-50 dark:bg-slate-800/40' : ''}`}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
              <span className="text-slate-700 dark:text-slate-300 truncate">{s.name}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-slate-400 text-[11px] tabular-nums">{format(s.value)}</span>
              <span className="text-slate-900 dark:text-white tabular-nums w-9 text-right">{total > 0 ? `${Math.round((s.value / total) * 100)}%` : '—'}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

const TYPE_BADGE: Record<RecentRow['type'], string> = {
  asset_purchase: 'bg-purple-50 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300',
  asset_sale: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
  plan_invoice: 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300',
};
const DONE = new Set(['COMPLETED', 'PAID', 'REFUNDED']);

function StatusPill({ lang, status }: { lang: Lang; status: string }) {
  const done = DONE.has(status);
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${done
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
      : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200 dark:border-amber-800'}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${done ? 'bg-emerald-500' : 'bg-amber-500 motion-safe:animate-pulse'}`} />
      {statusText(lang, status)}
    </span>
  );
}

const when = (iso: string, lang: Lang) => new Date(iso).toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US', { dateStyle: 'short', timeStyle: 'short' });

/** Old-style transaction table: filter tabs, type badge, amount, status pill, receipt dialog. */
export function TxTable({ lang, rows, filters, empty, outflow, onViewAll }: {
  lang: Lang; rows: RecentRow[]; filters: { id: 'all' | RecentRow['type']; label: string }[]; empty: string;
  /** Spending tables show amounts as money out (rose); earnings as money in (emerald). */
  outflow: boolean; onViewAll?: () => void;
}) {
  const [filter, setFilter] = useState<'all' | RecentRow['type']>('all');
  const [open, setOpen] = useState<RecentRow | null>(null);
  const shown = rows.filter((r) => filter === 'all' || r.type === filter);
  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        {filters.length > 1 && <div role="tablist" className="flex bg-slate-100 dark:bg-slate-800/70 p-1 rounded-xl text-xs font-bold text-slate-500">
          {filters.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${filter === f.id ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs font-extrabold' : 'hover:text-slate-800 dark:hover:text-slate-200'}`}>
              {f.label}
            </button>
          ))}
        </div>}
        {onViewAll && (
          <button type="button" onClick={onViewAll} className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline px-2 py-1 cursor-pointer">
            {t(lang, 'Xuất báo cáo', 'Export report')}
          </button>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-400">{empty}</p>
      ) : (
        <div className="overflow-x-auto mt-5">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">{t(lang, 'Loại', 'Type')}</th>
                <th className="py-3 px-4">{t(lang, 'Mã', 'Reference')}</th>
                <th className="py-3 px-4">{t(lang, 'Thời gian', 'Date / Time')}</th>
                <th className="py-3 px-4">{t(lang, 'Số tiền', 'Amount')}</th>
                <th className="py-3 px-4">{t(lang, 'Trạng thái', 'Status')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'Chi tiết', 'Details')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs font-semibold">
              {shown.map((r) => (
                <tr key={`${r.type}-${r.reference}`} onClick={() => setOpen(r)} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors cursor-pointer group">
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${TYPE_BADGE[r.type]}`}>{typeText(lang, r)}</span>
                    {r.stripeTest && <span className="ml-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">Stripe test</span>}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px] text-slate-500 dark:text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400">{r.reference}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 tabular-nums text-[11px]">{when(r.at, lang)}</td>
                  <td className={`py-3.5 px-4 whitespace-nowrap font-bold tabular-nums ${r.stripeTest ? 'text-slate-400' : outflow ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {outflow ? '−' : '+'}{money(r.amount, r.currency)}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap"><StatusPill lang={lang} status={r.status} /></td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <span className="inline-flex p-1.5 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 rounded-lg"><ExternalLink className="w-3.5 h-3.5" aria-label={t(lang, 'Xem biên lai', 'View receipt')} /></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AnimatePresence>
        {open && <ReceiptDialog lang={lang} row={open} outflow={outflow} onClose={() => setOpen(null)} />}
      </AnimatePresence>
    </>
  );
}

function ReceiptDialog({ lang, row, outflow, onClose }: { lang: Lang; row: RecentRow; outflow: boolean; onClose: () => void }) {
  const line = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between items-center gap-4"><span className="text-slate-400">{k}</span><span className="font-bold text-slate-900 dark:text-white text-right">{v}</span></div>
  );
  const channel = row.type === 'plan_invoice'
    ? (row.stripeTest ? t(lang, 'Stripe (thử nghiệm, không tính vào tổng)', 'Stripe (test mode, not in totals)') : 'VietQR')
    : row.currency === 'AVAX_WEI' ? t(lang, 'Ví testnet (demo)', 'Testnet wallet (demo)') : t(lang, 'VietQR qua escrow Prova', 'VietQR through Prova escrow');
  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm" onClick={onClose}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby="receipt-title" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 max-w-md w-full rounded-3xl p-6 sm:p-8 shadow-2xl relative">
        <button type="button" autoFocus onClick={onClose} aria-label={t(lang, 'Đóng', 'Close')}
          className="absolute top-6 right-6 p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer">
          <X className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-12 h-12 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center"><Receipt className="w-6 h-6" /></div>
          <div>
            <h3 id="receipt-title" className="text-base font-extrabold text-slate-900 dark:text-white">{t(lang, 'Biên lai giao dịch', 'Transaction receipt')}</h3>
            <p className="text-xs font-mono text-slate-400">{row.reference}</p>
          </div>
        </div>
        <div className="space-y-3 bg-slate-50 dark:bg-slate-900/40 p-4 rounded-2xl border border-slate-200/60 dark:border-slate-800 text-xs">
          {line(t(lang, 'Loại', 'Type'), typeText(lang, row))}
          {line(t(lang, 'Số tiền', 'Amount'), <span className={`tabular-nums text-sm ${outflow ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{money(row.amount, row.currency)}</span>)}
          {line(t(lang, 'Thời gian', 'Time'), <span className="tabular-nums font-semibold">{when(row.at, lang)}</span>)}
          {line(t(lang, 'Kênh thanh toán', 'Paid via'), channel)}
          {line(t(lang, 'Trạng thái', 'Status'), <StatusPill lang={lang} status={row.status} />)}
        </div>
        <div className="mt-6">
          <button type="button" onClick={onClose} className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition-all shadow-md shadow-blue-500/10 cursor-pointer">
            {t(lang, 'Đóng biên lai', 'Close receipt')}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

/** Panel heading in the old style: uppercase title and one line of context. */
export function PanelTitle({ title, sub, aside }: { title: string; sub?: string; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
      <div>
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">{title}</h2>
        {sub && <p className="text-xs font-semibold text-slate-400 mt-0.5">{sub}</p>}
      </div>
      {aside}
    </div>
  );
}
