'use client';
import React, { useEffect, useRef, useState } from 'react';

// Categorical slots 1-5 of the dataviz reference palette, light and dark steps,
// validated on the workspace card surfaces #ffffff / #121824 (adjacent CVD ΔE ≥ 8.4).
// Light aqua/yellow/magenta sit under 3:1, so every chart has a legend or value
// labels and a table view. Static class strings so Tailwind keeps them.
export const SERIES = [
  { stroke: 'stroke-[#2a78d6] dark:stroke-[#3987e5]', fill: 'fill-[#2a78d6] dark:fill-[#3987e5]', bg: 'bg-[#2a78d6] dark:bg-[#3987e5]' },
  { stroke: 'stroke-[#eb6834] dark:stroke-[#d95926]', fill: 'fill-[#eb6834] dark:fill-[#d95926]', bg: 'bg-[#eb6834] dark:bg-[#d95926]' },
  { stroke: 'stroke-[#1baf7a] dark:stroke-[#199e70]', fill: 'fill-[#1baf7a] dark:fill-[#199e70]', bg: 'bg-[#1baf7a] dark:bg-[#199e70]' },
  { stroke: 'stroke-[#eda100] dark:stroke-[#c98500]', fill: 'fill-[#eda100] dark:fill-[#c98500]', bg: 'bg-[#eda100] dark:bg-[#c98500]' },
  { stroke: 'stroke-[#e87ba4] dark:stroke-[#d55181]', fill: 'fill-[#e87ba4] dark:fill-[#d55181]', bg: 'bg-[#e87ba4] dark:bg-[#d55181]' },
];

type Lang = 'VN' | 'EN';
const tr = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

export interface ChartBucket { key: string; partial: boolean; values: number[] }

interface Props {
  buckets: ChartBucket[];
  unit: 'month' | 'year';
  /** One name per value index, in palette order. */
  series: string[];
  format: (n: number) => string;
  lang: Lang;
  /** What the chart shows, for screen readers. */
  title: string;
}

function niceStep(x: number): number {
  if (x <= 0) return 1;
  const e = 10 ** Math.floor(Math.log10(x));
  const f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
}

/** "2026-11" → "11/26" (VN) or "Nov 26"; a year stays as it is. */
export function bucketLabel(key: string, lang: Lang, long = false): string {
  if (key.length === 4) return key;
  const [y, m] = key.split('-');
  if (lang === 'VN') return long ? `Tháng ${Number(m)}/${y}` : `${m}/${y.slice(2)}`;
  const name = new Date(Date.UTC(Number(y), Number(m) - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return long ? `${name} ${y}` : `${name} ${y.slice(2)}`;
}

/** Short axis money: 1,2 tr / 350 N (VN), 1.2M / 350K (EN). */
function axisMoney(n: number, lang: Lang): string {
  const unit = (v: number, s: string) => `${new Intl.NumberFormat(lang === 'VN' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 1 }).format(v)}${s}`;
  if (n >= 1e9) return unit(n / 1e9, lang === 'VN' ? ' tỷ' : 'B');
  if (n >= 1e6) return unit(n / 1e6, lang === 'VN' ? ' tr' : 'M');
  if (n >= 1e3) return unit(n / 1e3, lang === 'VN' ? ' N' : 'K');
  return unit(n, '');
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Grouped vertical bars per month (or year), one axis, a legend, a hover readout and a table view.
 * A bucket the range only partly covers is drawn lighter and marked in the legend. */
export default function MonthlyBarChart({ buckets, unit, series, format, lang, title }: Props) {
  const [ref, W] = useWidth();
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const anyPartial = buckets.some((b) => b.partial);

  const H = 220, PADL = 56, PADB = 26, PADT = 8;
  const plotW = W - PADL - 4, plotH = H - PADB - PADT;
  const max = Math.max(0, ...buckets.flatMap((b) => b.values));
  const step = niceStep(max / 4 || 1);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const slot = plotW / Math.max(1, buckets.length);
  const gap = 2;
  const groupW = Math.min(slot * 0.72, 18 * series.length + gap * (series.length - 1));
  const barW = Math.max(2, (groupW - gap * (series.length - 1)) / series.length);
  const y = (v: number) => PADT + plotH - (v / top) * plotH;
  const every = Math.max(1, Math.ceil(buckets.length / Math.floor(plotW / 48)));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const label = (b: ChartBucket) => bucketLabel(b.key, lang, true) + (b.partial ? tr(lang, ' (một phần)', ' (partial)') : '');

  const legend = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
      {series.map((s, i) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={`w-2.5 h-2.5 rounded-sm ${SERIES[i].bg}`} aria-hidden="true" /> {s}
        </span>
      ))}
      {anyPartial && (
        <span className="inline-flex items-center gap-1.5">
          <span className={`w-2.5 h-2.5 rounded-sm ${SERIES[0].bg} opacity-40`} aria-hidden="true" />
          {unit === 'year' ? tr(lang, 'Năm chưa trọn trong kỳ', 'Year not fully in range') : tr(lang, 'Tháng chưa trọn trong kỳ', 'Month not fully in range')}
        </span>
      )}
      <button type="button" onClick={() => setTable((v) => !v)} className="ml-auto font-bold text-brand-cobalt hover:underline cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-brand-cobalt">
        {table ? tr(lang, 'Xem biểu đồ', 'Show chart') : tr(lang, 'Xem bảng', 'Show table')}
      </button>
    </div>
  );

  if (table) {
    return (
      <div className="space-y-3">
        {legend}
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-text-muted">
                <th className="py-2 pr-4 font-semibold">{unit === 'year' ? tr(lang, 'Năm', 'Year') : tr(lang, 'Tháng', 'Month')}</th>
                {series.map((s) => <th key={s} className="py-2 pr-4 font-semibold text-right">{s}</th>)}
              </tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.key} className="border-t border-border-primary">
                  <td className="py-2 pr-4 text-text-primary">{label(b)}</td>
                  {b.values.map((v, i) => <td key={i} className="py-2 pr-4 text-right text-text-primary">{format(v)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  const hb = hover != null ? buckets[hover] : null;
  return (
    <div className="space-y-3">
      {legend}
      <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
        <svg role="img" aria-label={title} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PADL} x2={W} y1={y(v)} y2={y(v)} className="stroke-slate-200 dark:stroke-slate-800" strokeWidth={1} />
              <text x={PADL - 8} y={y(v)} dominantBaseline="middle" textAnchor="end" className="fill-slate-500 dark:fill-slate-400 text-[11px] tabular-nums">{axisMoney(v, lang)}</text>
            </g>
          ))}
          {buckets.map((b, k) => {
            const x0 = PADL + k * slot + (slot - groupW) / 2;
            return (
              <g key={b.key} opacity={b.partial ? 0.45 : 1}>
                {b.values.map((v, i) => {
                  const h = Math.max(0, PADT + plotH - y(v));
                  const x = x0 + i * (barW + gap);
                  const r = Math.min(4, barW / 2, h);
                  const yt = PADT + plotH - h;
                  // rounded data end, square on the baseline
                  const d = h > 0 ? `M${x} ${PADT + plotH}V${yt + r}a${r} ${r} 0 0 1 ${r} -${r}h${barW - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}V${PADT + plotH}z` : '';
                  return d ? <path key={i} d={d} className={SERIES[i].fill} /> : null;
                })}
              </g>
            );
          })}
          {buckets.map((b, k) => (k % every === 0 || k === buckets.length - 1) && (
            <text key={b.key} x={PADL + k * slot + slot / 2} y={H - 8} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[11px]">{bucketLabel(b.key, lang)}</text>
          ))}
          {buckets.map((b, k) => (
            <rect key={b.key} x={PADL + k * slot} y={0} width={slot} height={H - PADB} fill="transparent"
              onMouseEnter={() => setHover(k)} onClick={() => setHover(k)}>
              <title>{`${label(b)}: ${series.map((s, i) => `${s} ${format(b.values[i])}`).join(', ')}`}</title>
            </rect>
          ))}
          {hover != null && <rect x={PADL + hover * slot} y={PADT} width={slot} height={plotH} className="fill-slate-500/[0.06] pointer-events-none" />}
        </svg>
        {hb && (
          <div
            className="pointer-events-none absolute top-0 z-10 min-w-44 rounded-xl border border-border-primary bg-bg-card px-3 py-2 text-xs shadow-[0_8px_24px_-12px_rgba(10,37,64,0.35)]"
            style={{ left: Math.min(Math.max(0, PADL + hover! * slot + slot / 2 - 88), W - 180) }}
          >
            <p className="font-bold text-text-primary mb-1">{label(hb)}</p>
            {series.map((s, i) => (
              <p key={s} className="flex items-center justify-between gap-4 text-text-muted">
                <span className="inline-flex items-center gap-1.5"><span className={`w-2 h-2 rounded-sm ${SERIES[i].bg}`} />{s}</span>
                <span className="font-semibold text-text-primary tabular-nums">{format(hb.values[i])}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
