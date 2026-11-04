'use client';
import React, { useId, useState } from 'react';
import { Binary, Calendar, Fingerprint, Hash, List, Plus, ToggleLeft, Type, X } from 'lucide-react';

import {
  aggLabel, bucketLabel, columnLabel, datasetLabel, useDatasets,
  type ColumnType, type Dataset, type Dimension, type Filter, type FilterOp, type Measure, type QuerySpec,
} from '../../../lib/adminQuery';
import DateField from '../shared/DateField';
import { ErrorBox, Shimmer, t, type Lang } from '../marketplace/ui';

export type Viz = 'kpi' | 'line' | 'bar' | 'table';
type Zone = 'dimensions' | 'measures' | 'filters' | 'columns';

// Server limits (admin_query_build.go).
const MAX: Record<Zone, number> = { dimensions: 3, measures: 5, filters: 10, columns: 30 };
const MONEY = new Set(['amount', 'platform_fee', 'seller_net']);
const OPS: Record<ColumnType, FilterOp[]> = {
  number: ['eq', 'neq', 'in', 'gt', 'gte', 'lt', 'lte', 'between', 'is_null', 'not_null'],
  time: ['between', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is_null', 'not_null'],
  text: ['contains', 'eq', 'neq', 'in', 'is_null', 'not_null'],
  id: ['eq', 'neq', 'in', 'is_null', 'not_null'],
  bool: ['eq', 'neq', 'is_null', 'not_null'],
  array: ['has', 'is_null', 'not_null'],
};
const OP_LABEL: Record<FilterOp, [string, string]> = {
  eq: ['=', '='], neq: ['≠', '≠'], in: ['thuộc', 'in'], gt: ['>', '>'], gte: ['≥', '≥'], lt: ['<', '<'], lte: ['≤', '≤'],
  between: ['trong khoảng', 'between'], contains: ['chứa', 'contains'], has: ['có', 'has'], is_null: ['trống', 'is empty'], not_null: ['không trống', 'is not empty'],
};
const ICONS: Record<ColumnType, React.ElementType> = { number: Hash, text: Type, id: Fingerprint, time: Calendar, bool: ToggleLeft, array: List };

function aggsFor(type: ColumnType): Measure['agg'][] {
  if (type === 'number') return ['sum', 'avg', 'min', 'max', 'count_distinct'];
  if (type === 'time') return ['min', 'max', 'count_distinct'];
  return ['count_distinct'];
}

function valuesFor(op: FilterOp, prev: string[] = []): string[] {
  if (op === 'is_null' || op === 'not_null') return [];
  if (op === 'between') return [prev[0] ?? '', prev[1] ?? ''];
  if (op === 'in') return prev.filter(Boolean);
  return [prev[0] ?? ''];
}

/** 0 dimensions + 1 measure ⇒ kpi; a time first dimension ⇒ line; one dimension ⇒ bar; otherwise a table. */
export function defaultViz(spec: QuerySpec, ds: Dataset): Viz {
  const dims = spec.dimensions ?? [];
  const measures = spec.measures ?? [];
  if (measures.length === 0) return 'table';
  if (dims.length === 0 && measures.length === 1) return 'kpi';
  if (dims.length > 0 && ds.columns.find((c) => c.name === dims[0].column)?.type === 'time') return 'line';
  if (dims.length === 1) return 'bar';
  return 'table';
}

/** The spec as the server takes it: aggregate or raw (never both), unfinished filters left out. Null without a dataset. */
export function runnable(spec: QuerySpec): QuerySpec | null {
  if (!spec.dataset) return null;
  const out: QuerySpec = { dataset: spec.dataset };
  if (spec.measures?.length) {
    out.measures = spec.measures;
    if (spec.dimensions?.length) out.dimensions = spec.dimensions;
  } else if (spec.columns?.length) {
    out.columns = spec.columns;
  }
  const filters = (spec.filters ?? []).filter((f) => {
    const v = f.values ?? [];
    if (f.op === 'is_null' || f.op === 'not_null') return true;
    return v.length > 0 && v.every((x) => x.trim() !== '');
  });
  if (filters.length) out.filters = filters;
  // A sort key must still name an output column (d0.., m0.. or a raw column).
  const sort = (spec.sort ?? []).filter(({ key }) => {
    const k = /^([dm])(\d)$/.exec(key);
    if (out.measures) return !!k && Number(k[2]) < (k[1] === 'd' ? out.dimensions?.length ?? 0 : out.measures.length);
    return !out.columns || out.columns.includes(key);
  });
  if (sort.length) out.sort = sort;
  if (spec.limit) out.limit = spec.limit;
  return out;
}

/** D7: money summed across currencies is refused, so a money measure groups by currency unless one currency is fixed. */
function withCurrency(spec: QuerySpec, ds: Dataset): [QuerySpec, boolean] {
  if (!ds.columns.some((c) => c.name === 'currency')) return [spec, false];
  const money = (spec.measures ?? []).some((m) => ['sum', 'avg', 'min', 'max'].includes(m.agg) && m.column && MONEY.has(m.column));
  const fixed = (spec.dimensions ?? []).some((d) => d.column === 'currency')
    || (spec.filters ?? []).some((f) => f.column === 'currency' && (f.op === 'eq' || f.op === 'in') && f.values?.length === 1);
  const dims = spec.dimensions ?? [];
  if (!money || fixed || dims.length >= MAX.dimensions) return [spec, false];
  return [{ ...spec, dimensions: [...dims, { column: 'currency' }] }, true];
}

interface QueryBuilderProps {
  value: QuerySpec;
  onChange: (s: QuerySpec) => void;
  lang: Lang;
}

/** Pick or drag a dataset's fields into Group by / Measures / Filters / Columns. */
export default function QueryBuilder({ value, onChange, lang }: QueryBuilderProps) {
  const datasets = useDatasets();
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<Zone | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [notice, setNotice] = useState(false);

  if (datasets.error) return <ErrorBox lang={lang} error={datasets.error} onRetry={() => datasets.refetch()} />;
  if (!datasets.data) return <div aria-busy="true"><Shimmer className="h-48" /></div>;

  const ds = datasets.data.find((d) => d.name === value.dataset);
  const typeOf = (name: string): ColumnType => ds?.columns.find((c) => c.name === name)?.type ?? 'text';
  const label = (name: string) => columnLabel(value.dataset, name, lang);
  const count = (z: Zone) => (value[z] as unknown[] | undefined)?.length ?? 0;

  const accepts = (z: Zone, name: string) => {
    if (count(z) >= MAX[z]) return false;
    if (z === 'dimensions') return typeOf(name) !== 'array' && !(value.dimensions ?? []).some((d) => d.column === name);
    if (z === 'columns') return !(value.columns ?? []).includes(name);
    return true;
  };

  const emit = (next: QuerySpec) => {
    const [spec, added] = ds ? withCurrency(next, ds) : [next, false];
    if (added) setNotice(true);
    onChange(spec);
  };

  const add = (z: Zone, name: string) => {
    if (!accepts(z, name)) return;
    const type = typeOf(name);
    if (z === 'dimensions') emit({ ...value, dimensions: [...(value.dimensions ?? []), type === 'time' ? { column: name, bucket: 'month' } : { column: name }] });
    if (z === 'measures') emit({ ...value, measures: [...(value.measures ?? []), { agg: type === 'number' ? 'sum' : 'count_distinct', column: name }] });
    if (z === 'columns') emit({ ...value, columns: [...(value.columns ?? []), name] });
    if (z === 'filters') {
      const op = OPS[type][0];
      const f: Filter = { column: name, op, values: type === 'bool' ? ['true'] : valuesFor(op) };
      setEditing(count('filters'));
      emit({ ...value, filters: [...(value.filters ?? []), f] });
    }
  };

  const removeAt = (z: Zone, i: number) => {
    const list = [...((value[z] as unknown[] | undefined) ?? [])];
    list.splice(i, 1);
    if (z === 'filters') setEditing(null);
    onChange({ ...value, [z]: list });
  };

  const zoneNames: Record<Zone, string> = {
    dimensions: t(lang, 'Nhóm theo', 'Group by'),
    measures: t(lang, 'Đo lường', 'Measures'),
    filters: t(lang, 'Lọc', 'Filters'),
    columns: t(lang, 'Cột (chế độ bảng)', 'Columns (table mode)'),
  };

  const removeButton = (z: Zone, i: number, name: string) => (
    <button
      type="button"
      aria-label={`${t(lang, 'Xoá', 'Remove')} ${name}`}
      onClick={() => removeAt(z, i)}
      onKeyDown={(e) => {
        // Enter and Delete remove the chip; preventDefault keeps Enter from also clicking.
        if (e.key === 'Enter' || e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          removeAt(z, i);
        }
      }}
      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
    >
      <X className="w-3 h-3" aria-hidden />
    </button>
  );

  const chip = 'inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold';
  const select = 'bg-transparent text-xs font-bold outline-none cursor-pointer';

  const renderZone = (z: Zone) => {
    const valid = drag !== null && accepts(z, drag);
    return (
      <div
        key={z}
        role="group"
        aria-label={zoneNames[z]}
        onDragOver={(e) => {
          if (drag !== null && accepts(z, drag)) {
            e.preventDefault();
            setOver(z);
          }
        }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          const name = drag ?? e.dataTransfer?.getData('text/plain');
          setOver(null);
          setDrag(null);
          if (name) add(z, name);
        }}
        className={`min-h-[64px] rounded-2xl border-2 border-dashed p-3 space-y-2 transition-colors ${
          over === z && valid ? 'border-brand-cobalt bg-brand-cobalt/5' : valid ? 'border-brand-cobalt/40' : 'border-slate-200 dark:border-slate-700'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">{zoneNames[z]}</p>
          {z === 'measures' && (
            <button
              type="button"
              disabled={count('measures') >= MAX.measures}
              onClick={() => emit({ ...value, measures: [...(value.measures ?? []), { agg: 'count' }] })}
              className="text-[11px] font-bold text-brand-cobalt hover:underline cursor-pointer disabled:opacity-40"
            >
              {t(lang, 'Đếm số dòng', 'Count rows')}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {z === 'dimensions' && (value.dimensions ?? []).map((d: Dimension, i) => (
            <span key={`${d.column}-${i}`} className={chip}>
              {label(d.column)}
              {typeOf(d.column) === 'time' && (
                <select
                  aria-label={`${t(lang, 'Nhóm thời gian', 'Time bucket')} ${label(d.column)}`}
                  value={d.bucket ?? ''}
                  onChange={(e) => {
                    const dims = [...(value.dimensions ?? [])];
                    dims[i] = e.target.value ? { column: d.column, bucket: e.target.value as Dimension['bucket'] } : { column: d.column };
                    onChange({ ...value, dimensions: dims });
                  }}
                  className={select}
                >
                  <option value="">{t(lang, 'giá trị', 'value')}</option>
                  {(['day', 'week', 'month'] as const).map((b) => <option key={b} value={b}>{bucketLabel(b, lang)}</option>)}
                </select>
              )}
              {removeButton(z, i, label(d.column))}
            </span>
          ))}
          {z === 'measures' && (value.measures ?? []).map((m: Measure, i) => {
            const name = m.column ? label(m.column) : aggLabel('count', lang);
            return (
              <span key={`${m.agg}-${m.column}-${i}`} className={chip}>
                {m.column ? (
                  <>
                    <select
                      aria-label={`${t(lang, 'Hàm gộp', 'Aggregate')} ${name}`}
                      value={m.agg}
                      onChange={(e) => {
                        const ms = [...(value.measures ?? [])];
                        ms[i] = { agg: e.target.value as Measure['agg'], column: m.column };
                        emit({ ...value, measures: ms });
                      }}
                      className={select}
                    >
                      {aggsFor(typeOf(m.column)).map((a) => <option key={a} value={a}>{aggLabel(a, lang)}</option>)}
                    </select>
                    {name}
                  </>
                ) : name}
                {removeButton(z, i, name)}
              </span>
            );
          })}
          {z === 'columns' && (value.columns ?? []).map((c, i) => (
            <span key={c} className={chip}>{label(c)}{removeButton(z, i, label(c))}</span>
          ))}
          {z === 'filters' && (value.filters ?? []).map((f, i) => (
            <span key={`${f.column}-${i}`} className={`${chip} flex-col items-start`}>
              <span className="inline-flex items-center gap-1.5">
                <button type="button" onClick={() => setEditing(editing === i ? null : i)} className="cursor-pointer hover:underline">
                  {label(f.column)} {OP_LABEL[f.op][lang === 'VN' ? 0 : 1]} {(f.values ?? []).filter(Boolean).join(f.op === 'between' ? ' – ' : ', ')}
                </button>
                {removeButton(z, i, label(f.column))}
              </span>
              {editing === i && (
                <FilterEditor
                  filter={f}
                  type={typeOf(f.column)}
                  lang={lang}
                  onChange={(nf) => {
                    const fs = [...(value.filters ?? [])];
                    fs[i] = nf;
                    onChange({ ...value, filters: fs });
                  }}
                  onDone={() => setEditing(null)}
                />
              )}
            </span>
          ))}
        </div>
        {z === 'columns' && count('measures') > 0 && count('columns') > 0 && (
          <p className="text-[11px] text-slate-500">{t(lang, 'Bỏ qua khi đã có Đo lường.', 'Ignored while there are measures.')}</p>
        )}
      </div>
    );
  };

  const sorted = [...datasets.data].sort((a, b) => datasetLabel(a.name, lang).localeCompare(datasetLabel(b.name, lang)));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4">
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-xs font-bold">{t(lang, 'Dữ liệu', 'Dataset')}</span>
          <select
            value={value.dataset}
            onChange={(e) => {
              setNotice(false);
              setEditing(null);
              onChange({ dataset: e.target.value });
            }}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121824] p-2 text-sm"
          >
            <option value="">{t(lang, 'Chọn dữ liệu…', 'Pick a dataset…')}</option>
            {sorted.map((d) => <option key={d.name} value={d.name}>{datasetLabel(d.name, lang)}</option>)}
          </select>
        </label>
        {ds && (
          <ul className="space-y-1" aria-label={t(lang, 'Trường', 'Fields')}>
            {ds.columns.map((c) => {
              const Icon = ICONS[c.type] ?? Binary;
              return (
                <li
                  key={c.name}
                  data-field={c.name}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer?.setData('text/plain', c.name);
                    setDrag(c.name);
                  }}
                  onDragEnd={() => { setDrag(null); setOver(null); }}
                  className="relative flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121824] border border-slate-200/70 dark:border-slate-800 text-xs font-semibold cursor-grab"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden />
                    <span className="truncate">{label(c.name)}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`${t(lang, 'Thêm', 'Add')} ${label(c.name)}`}
                    aria-haspopup="menu"
                    aria-expanded={menu === c.name}
                    onClick={() => setMenu(menu === c.name ? null : c.name)}
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden />
                  </button>
                  {menu === c.name && (
                    <div
                      role="menu"
                      onKeyDown={(e) => e.key === 'Escape' && setMenu(null)}
                      className="absolute right-0 top-full z-20 mt-1 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161F2E] shadow-lg p-1"
                    >
                      {(['dimensions', 'measures', 'filters', 'columns'] as Zone[]).map((z) => (
                        <button
                          key={z}
                          type="button"
                          role="menuitem"
                          disabled={!accepts(z, c.name)}
                          onClick={() => { setMenu(null); add(z, c.name); }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {zoneNames[z]}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {ds ? (
        <div className="space-y-3">
          {(['dimensions', 'measures', 'filters', 'columns'] as Zone[]).map(renderZone)}
          {notice && (
            <p role="status" className="text-[12px] text-amber-700 dark:text-amber-300">
              {t(lang,
                `Đã thêm Nhóm theo "${label('currency')}": không cộng tiền VND với AVAX (demo) được.`,
                `Added Group by "${label('currency')}": VND and AVAX (demo) cannot be added together.`)}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-500 self-center">{t(lang, 'Chọn một bộ dữ liệu để bắt đầu.', 'Pick a dataset to start.')}</p>
      )}
    </div>
  );
}

function FilterEditor({ filter, type, lang, onChange, onDone }: {
  filter: Filter; type: ColumnType; lang: Lang; onChange: (f: Filter) => void; onDone: () => void;
}) {
  const id = useId();
  const values = filter.values ?? [];
  const setValue = (i: number, v: string) => {
    const next = [...values];
    next[i] = v;
    onChange({ ...filter, values: next });
  };
  const input = 'rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121824] px-2 py-1 text-xs';
  const one = (i: number, text: string) => {
    const fid = `${id}-${i}`;
    return (
      <span key={i} className="inline-flex items-center gap-1">
        <label htmlFor={fid} className="text-[11px] text-slate-500">{text}</label>
        {type === 'time' ? (
          <DateField id={fid} value={values[i] ?? ''} onChange={(iso, valid) => setValue(i, valid ? iso : '')} className={`${input} w-28`} />
        ) : type === 'bool' ? (
          <select id={fid} value={values[i] ?? 'true'} onChange={(e) => setValue(i, e.target.value)} className={input}>
            <option value="true">{t(lang, 'Có', 'Yes')}</option>
            <option value="false">{t(lang, 'Không', 'No')}</option>
          </select>
        ) : (
          <input id={fid} value={values[i] ?? ''} onChange={(e) => setValue(i, e.target.value)} inputMode={type === 'number' ? 'decimal' : undefined} className={`${input} w-32`} />
        )}
      </span>
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1.5 pb-1 pr-1">
      <select
        aria-label={t(lang, 'Toán tử', 'Operator')}
        value={filter.op}
        onChange={(e) => {
          const op = e.target.value as FilterOp;
          onChange({ ...filter, op, values: type === 'bool' && (op === 'eq' || op === 'neq') ? [values[0] || 'true'] : valuesFor(op, values) });
        }}
        className={input}
      >
        {OPS[type].map((op) => <option key={op} value={op}>{OP_LABEL[op][lang === 'VN' ? 0 : 1]}</option>)}
      </select>
      {filter.op === 'between' && <>{one(0, t(lang, 'Từ', 'From'))}{one(1, t(lang, 'Đến', 'To'))}</>}
      {filter.op === 'in' && (
        <span className="inline-flex items-center gap-1">
          <label htmlFor={`${id}-in`} className="text-[11px] text-slate-500">{t(lang, 'Các giá trị, cách nhau bởi dấu phẩy', 'Values, comma separated')}</label>
          <input
            id={`${id}-in`}
            defaultValue={values.join(', ')}
            onChange={(e) => onChange({ ...filter, values: e.target.value.split(',').map((v) => v.trim()).filter(Boolean).slice(0, 100) })}
            className={`${input} w-48`}
          />
        </span>
      )}
      {!['between', 'in', 'is_null', 'not_null'].includes(filter.op) && one(0, t(lang, 'Giá trị', 'Value'))}
      <button type="button" onClick={onDone} className="text-[11px] font-bold text-brand-cobalt hover:underline cursor-pointer">{t(lang, 'Xong', 'Done')}</button>
    </div>
  );
}
