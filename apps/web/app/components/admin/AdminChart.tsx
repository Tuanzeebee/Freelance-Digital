'use client';
import React, { useEffect, useRef, useState } from 'react';

import { formatCell, resultLabel, type QueryResult, type QuerySpec, type ResultColumn, type Row } from '../../../lib/adminQuery';
import { t, type Lang } from '../marketplace/ui';
import DataTable from './DataTable';
import type { Viz } from './QueryBuilder';

// Categorical slots 1-5 of the dataviz reference palette, light and dark steps,
// validated on the workspace card surfaces #ffffff / #121824 (adjacent CVD ΔE ≥ 8.4).
// Light aqua/yellow/magenta sit under 3:1, so every chart has a legend or value
// labels and a table view. Static class strings so Tailwind keeps them.
const SERIES = [
  { stroke: 'stroke-[#2a78d6] dark:stroke-[#3987e5]', fill: 'fill-[#2a78d6] dark:fill-[#3987e5]', bg: 'bg-[#2a78d6] dark:bg-[#3987e5]' },
  { stroke: 'stroke-[#eb6834] dark:stroke-[#d95926]', fill: 'fill-[#eb6834] dark:fill-[#d95926]', bg: 'bg-[#eb6834] dark:bg-[#d95926]' },
  { stroke: 'stroke-[#1baf7a] dark:stroke-[#199e70]', fill: 'fill-[#1baf7a] dark:fill-[#199e70]', bg: 'bg-[#1baf7a] dark:bg-[#199e70]' },
  { stroke: 'stroke-[#eda100] dark:stroke-[#c98500]', fill: 'fill-[#eda100] dark:fill-[#c98500]', bg: 'bg-[#eda100] dark:bg-[#c98500]' },
  { stroke: 'stroke-[#e87ba4] dark:stroke-[#d55181]', fill: 'fill-[#e87ba4] dark:fill-[#d55181]', bg: 'bg-[#e87ba4] dark:bg-[#d55181]' },
];
// Admin surface tokens (globals.css [data-admin]); the dark steps keep their contrast on the darker #0F1626.
const RING = 'stroke-adm-surface';
const GRID = 'stroke-adm-line';
const MUTED = 'fill-adm-muted';
const INK = 'fill-adm-ink';
const MAX_BARS = 30;
const MAX_LINES = 5;

interface AdminChartProps {
  viz: Viz | string;
  result: QueryResult;
  spec: QuerySpec;
  lang: Lang;
}

const num = (v: string | null) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function niceStep(x: number): number {
  if (x <= 0) return 1;
  const e = 10 ** Math.floor(Math.log10(x));
  const f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
}

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The rendered width, so the SVG draws 1:1 and its text keeps its size in a narrow widget. */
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

/** One query result drawn as a stat, bars, lines or a table; every value goes through formatCell. */
export default function AdminChart({ viz, result, spec, lang }: AdminChartProps) {
  const [table, setTable] = useState(false);
  const dataset = spec.dataset;
  // A raw result (no aggregate column) has nothing to plot: it is always a table.
  const plottable = result.columns.some((c) => c.agg);
  if (viz === 'table' || table || !plottable) {
    return (
      <div className="space-y-2">
        {viz !== 'table' && plottable && <Toggle lang={lang} table onClick={() => setTable(false)} />}
        <DataTable result={result} spec={spec} dataset={dataset} lang={lang} />
      </div>
    );
  }
  if (result.rows.length === 0) return <p className="text-sm text-adm-muted py-6 text-center">{t(lang, 'Không có dữ liệu', 'No data')}</p>;

  const cols = result.columns;
  const mi = Math.max(0, cols.findIndex((c) => c.agg));
  const cell = (i: number, row: Row) => formatCell(cols[i], row[i], { spec, cols, row }, lang);

  if (viz === 'kpi') {
    const row = result.rows[0];
    return (
      <div className="py-1 space-y-2">
        <p className="font-mono text-[34px] leading-none font-semibold tracking-[-0.03em] text-adm-ink">{cell(mi, row)}</p>
        <p className="text-[12px] text-adm-muted">{resultLabel(dataset, cols[mi], lang)}</p>
      </div>
    );
  }

  const dims = cols.map((c, i) => ({ c, i })).filter(({ c }) => !c.agg);
  // Amounts in different currencies never share an axis: one small chart per currency.
  const cur = dims.find(({ c }) => c.column === 'currency');
  const groups = cur ? Array.from(new Set(result.rows.map((r) => r[cur.i] ?? ''))) : [];
  const facets = cur && groups.length > 1
    ? groups.map((g) => ({ key: g, rows: result.rows.filter((r) => (r[cur.i] ?? '') === g), dims: dims.filter((d) => d !== cur) }))
    : [{ key: '', rows: result.rows, dims }];
  const draw = (f: (typeof facets)[number]) => {
    const props = { cols, rows: f.rows, spec, lang, cell, dims: f.dims, facet: f.key };
    return viz === 'line' && f.dims.length > 0 ? <LineChart {...props} /> : <BarChart {...props} mi={mi} />;
  };
  return (
    <div className="space-y-2">
      {facets.map((f) => (
        <div key={f.key} className="space-y-1">
          {f.key && <p className="text-xs font-bold text-adm-muted">{f.key}</p>}
          {draw(f)}
        </div>
      ))}
      <Toggle lang={lang} table={false} onClick={() => setTable(true)} />
    </div>
  );
}

function Toggle({ lang, table, onClick }: { lang: Lang; table: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-[12px] font-semibold text-adm-accent-ink hover:underline underline-offset-2 cursor-pointer">
      {table ? t(lang, 'Xem biểu đồ', 'Show chart') : t(lang, 'Xem bảng', 'Show table')}
    </button>
  );
}

interface PartProps {
  cols: ResultColumn[];
  rows: Row[];
  /** The currency this chart is limited to, when the result was split by currency. */
  facet: string;
  spec: QuerySpec;
  lang: Lang;
  cell: (i: number, row: Row) => string;
  dims: { c: ResultColumn; i: number }[];
}

function BarChart({ cols, rows: all, facet, spec, lang, cell, dims, mi }: PartProps & { mi: number }) {
  const [ref, W] = useWidth();
  const rows = all.slice(0, MAX_BARS);
  const rest = all.length - rows.length;
  const label = (row: Row) => dims.map(({ i }) => cell(i, row)).join(' · ') || '—';
  const max = Math.max(0, ...rows.map((r) => num(r[mi]))) || 1;
  const LW = Math.min(170, Math.round(W * 0.32)), VW = 100, RH = 28, BH = 16, R = 4;
  const plot = W - LW - VW;
  const H = rows.length * RH;
  const measure = resultLabel(spec.dataset, cols[mi], lang);
  const by = dims.map(({ c }) => resultLabel(spec.dataset, c, lang)).join(', ');
  const tag = facet ? ` (${facet})` : '';

  return (
    <div ref={ref}>
      <svg
        role="img"
        aria-label={t(lang, `Biểu đồ cột: ${measure}${tag} theo ${by}, ${rows.length} nhóm`, `Bar chart: ${measure}${tag} by ${by}, ${rows.length} groups`)}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
      >
        <line x1={LW} x2={LW} y1={0} y2={H} className={GRID} strokeWidth={1} />
        {rows.map((row, k) => {
          const w = Math.max(0, (num(row[mi]) / max) * plot);
          const y = k * RH + (RH - BH) / 2;
          const tip = `${label(row)}: ${cell(mi, row)}`;
          // Rounded data end, square at the baseline.
          const d = w > R
            ? `M${LW} ${y}h${w - R}a${R} ${R} 0 0 1 ${R} ${R}v${BH - 2 * R}a${R} ${R} 0 0 1 -${R} ${R}h-${w - R}z`
            : `M${LW} ${y}h${w}v${BH}h-${w}z`;
          return (
            <g key={k}>
              <text x={LW - 8} y={y + BH / 2} dominantBaseline="middle" textAnchor="end" className={`${MUTED} text-[12px]`}>{short(label(row), 24)}</text>
              <path data-bar d={d} className={SERIES[0].fill}><title>{tip}</title></path>
              <text x={LW + w + 6} y={y + BH / 2} dominantBaseline="middle" className={`${INK} text-[12px] font-semibold`}>{cell(mi, row)}</text>
              <rect x={0} y={k * RH} width={W} height={RH} fill="transparent"><title>{tip}</title></rect>
            </g>
          );
        })}
      </svg>
      {rest > 0 && (
        <p className="text-[11px] text-adm-muted">
          {t(lang, `và ${rest} nhóm khác — bấm "Xem bảng" để thấy đủ.`, `and ${rest} more groups — use "Show table" to see them all.`)}
        </p>
      )}
    </div>
  );
}

function LineChart({ cols, rows, facet, spec, lang, cell, dims }: PartProps) {
  const [ref, W] = useWidth();
  const x0 = dims[0];
  const others = dims.slice(1);
  const measures = cols.map((c, i) => ({ c, i })).filter(({ c }) => c.agg);

  const xs: string[] = [];
  const xRow = new Map<string, Row>();
  for (const r of rows) {
    const k = r[x0.i] ?? '';
    if (!xRow.has(k)) { xs.push(k); xRow.set(k, r); }
  }
  // One series per measure × combination of the other dimensions, at most five.
  type Series = { key: string; label: string; m: number; points: { x: number; row: Row }[] };
  const all = new Map<string, Series>();
  for (const r of rows) {
    const restKey = others.map(({ i }) => cell(i, r)).join(' · ');
    for (const { c, i } of measures) {
      const key = `${i}|${restKey}`;
      if (!all.has(key)) {
        const name = resultLabel(spec.dataset, c, lang);
        all.set(key, { key, m: i, label: [measures.length > 1 || !restKey ? name : '', restKey].filter(Boolean).join(' · '), points: [] });
      }
      all.get(key)!.points.push({ x: xs.indexOf(r[x0.i] ?? ''), row: r });
    }
  }
  const series = Array.from(all.values()).slice(0, MAX_LINES);
  const dropped = all.size - series.length;

  // End labels get the room their text needs (~6.5px a character at 11px); without it, none (tooltip and table keep the values).
  const ends = series.map((s) => cell(s.m, s.points[s.points.length - 1].row));
  const room = Math.max(...ends.map((e) => e.length)) * 6.5 + 14;
  const labelled = series.length <= 4 && room <= W * 0.4;
  const H = 240, L = 56, Rt = labelled ? room : 16, T = 12, B = 28;
  const max = Math.max(0, ...series.flatMap((s) => s.points.map((p) => num(p.row[s.m]))));
  const step = niceStep(max / 4);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const px = (x: number) => (xs.length === 1 ? L + (W - L - Rt) / 2 : L + (x / (xs.length - 1)) * (W - L - Rt));
  const py = (v: number) => T + (1 - v / top) * (H - T - B);
  const compact = new Intl.NumberFormat(lang === 'VN' ? 'vi-VN' : 'en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, k) => k * step);
  const xLabels = Array.from(new Set([0, Math.floor((xs.length - 1) / 2), xs.length - 1]));
  const xText = (k: number) => cell(x0.i, xRow.get(xs[k])!);
  const measure = measures.map(({ c }) => resultLabel(spec.dataset, c, lang)).join(', ');
  const by = resultLabel(spec.dataset, x0.c, lang);
  const tag = facet ? ` (${facet})` : '';

  return (
    <div ref={ref} className="space-y-2">
      {series.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-adm-muted">
          {series.map((s, k) => (
            <li key={s.key} className="inline-flex items-center gap-1.5"><span aria-hidden className={`inline-block w-3 h-0.5 rounded ${SERIES[k].bg}`} />{s.label}</li>
          ))}
        </ul>
      )}
      <svg
        role="img"
        aria-label={t(lang, `Biểu đồ đường: ${measure}${tag} theo ${by}, ${xs.length} điểm`, `Line chart: ${measure}${tag} by ${by}, ${xs.length} points`)}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - Rt} y1={py(v)} y2={py(v)} className={GRID} strokeWidth={1} />
            <text x={L - 8} y={py(v)} dominantBaseline="middle" textAnchor="end" className={`${MUTED} text-[11px] tabular-nums`}>{compact.format(v)}</text>
          </g>
        ))}
        {xLabels.map((k) => (
          <text key={k} x={px(k)} y={H - 8} textAnchor={xs.length === 1 ? 'middle' : k === 0 ? 'start' : k === xs.length - 1 ? 'end' : 'middle'} className={`${MUTED} text-[11px]`}>
            {xText(k)}
          </text>
        ))}
        {series.map((s, k) => {
          const pts = s.points.map((p) => ({ x: px(p.x), y: py(num(p.row[s.m])), p }));
          const end = pts[pts.length - 1];
          return (
            <g key={s.key}>
              {pts.length > 1 && (
                <path d={pts.map((q, j) => `${j ? 'L' : 'M'}${q.x} ${q.y}`).join('')} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className={SERIES[k].stroke} />
              )}
              {pts.map((q, j) => {
                const tip = `${xText(q.p.x)} · ${s.label}: ${cell(s.m, q.p.row)}`;
                return (
                  <g key={j}>
                    {(j === pts.length - 1 || pts.length <= 24) && <circle cx={q.x} cy={q.y} r={4} strokeWidth={2} className={`${SERIES[k].fill} ${RING}`} />}
                    <circle cx={q.x} cy={q.y} r={10} fill="transparent"><title>{tip}</title></circle>
                  </g>
                );
              })}
              {labelled && (
                <text x={end.x + 8} y={end.y} dominantBaseline="middle" className={`${INK} text-[11px] font-semibold`}>{ends[k]}</text>
              )}
            </g>
          );
        })}
      </svg>
      {dropped > 0 && (
        <p className="text-[11px] text-adm-muted">{t(lang, `và ${dropped} chuỗi khác — bấm "Xem bảng" để thấy đủ.`, `and ${dropped} more series — use "Show table" to see them all.`)}</p>
      )}
    </div>
  );
}
