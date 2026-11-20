'use client';
// Review panel for Smart Assist and Job Import (ADR-059 D9, D11, D12). Inline in the wizard, not a
// modal: the user keeps the form in view. Ticking only selects; the form changes on "Apply". A
// field the user already filled shows Keep / Replace, Keep by default. Fields with no value (the
// document did not say) cannot be applied and are marked "needs confirming".
import React, { useId, useMemo, useState } from 'react';
import { Sparkles, X } from 'lucide-react';

import {
  applicable, applyPicks, buildRows, type AiStatus, type ApplyContext, type JobAiOutput, type Pick, type Row,
  type RowKey, type WizardPatch,
} from '@/lib/jobAi';

type Lang = 'VN' | 'EN';
const tr = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

interface Props {
  lang: Lang;
  mode: 'assist' | 'import';
  output: JobAiOutput;
  /** Field label per row key base (title, level, budget, deliverables…). */
  labels: Record<string, string>;
  /** Human text of a suggested value (category, level, money…); defaults to the raw value. */
  format?: (key: RowKey, value: Row['value']) => string;
  /** Current form value of the filled fields, shown next to Keep / Replace. */
  current: Partial<Record<RowKey, string>>;
  ctx: ApplyContext;
  /** Credit balance after the run. */
  balance?: number;
  onApply: (patch: WizardPatch) => void;
  onClose: () => void;
}

const BADGE: Record<AiStatus, [vn: string, en: string, cls: string]> = {
  found: ['Từ tài liệu', 'From the document', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'],
  inferred: ['AI suy đoán', 'AI inferred', 'bg-blue-500/10 text-blue-700 dark:text-blue-300'],
  unclear: ['Cần xác nhận', 'Needs confirming', 'bg-amber-500/10 text-amber-700 dark:text-amber-400'],
};
const EDITABLE_TEXT = new Set<string>(['title', 'target_audience']);
const EDITABLE_NUM = new Set<string>(['effort_days', 'duration_days']);
const FIELD_INPUT =
  'w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 focus:border-blue-500 focus:bg-white dark:focus:bg-[#121824] text-xs md:text-sm font-medium text-slate-900 dark:text-white outline-none transition-colors';

const baseKey = (k: RowKey) => (k.startsWith('deliverable:') ? 'deliverables' : k);

function Badge({ lang, status }: { lang: Lang; status: AiStatus }) {
  const [vn, en, cls] = BADGE[status];
  return <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-extrabold ${cls}`}>{tr(lang, vn, en)}</span>;
}

export default function JobAiSuggestions({ lang, mode, output, labels, format, current, ctx, balance, onApply, onClose }: Props) {
  const headingId = useId();
  const rows = useMemo(() => buildRows(output), [output]);
  const [picks, setPicks] = useState<Record<string, Pick>>(() =>
    Object.fromEntries(rows.map((r) => [r.key, {
      key: r.key, value: r.value, replace: false,
      // D12: in import mode what the document states starts ticked, but nothing is applied yet.
      checked: mode === 'import' && r.status === 'found' && applicable(r),
    }])));
  const set = (k: RowKey, patch: Partial<Pick>) => setPicks((p) => ({ ...p, [k]: { ...p[k], ...patch } }));
  const show = (k: RowKey, v: Row['value']) =>
    format?.(k, v) ?? (Array.isArray(v) ? v.filter((x) => x !== null).join(', ') : String(v ?? ''));

  const usable = rows.filter(applicable);
  const unclear = rows.filter((r) => !applicable(r));
  const fields = usable.filter((r) => !r.key.startsWith('deliverable:'));
  const deliverables = usable.filter((r) => r.key.startsWith('deliverable:'));
  const chosen = Object.values(picks).filter((p) => p.checked && p.value !== null).length;
  const missing = output.missing.filter((m, i, all) => all.indexOf(m) === i);
  const empty = usable.length === 0 && missing.length === 0 && unclear.length === 0;

  const apply = () => onApply(applyPicks(Object.values(picks), ctx));

  const row = (r: Row) => {
    const p = picks[r.key];
    const id = `ai-sugg-${r.key.replace(':', '-')}`;
    const filled = !!ctx.filled[r.key] && r.key !== 'skills';
    // Same as the form already holds: nothing to keep or replace.
    const same = filled && (current[r.key] ?? '') === show(r.key, r.value);
    // A deliverable is labelled by the AI's own name, so editing the name does not move the label.
    const label = r.key.startsWith('deliverable:') ? show(r.key, r.value) : labels[baseKey(r.key)] ?? r.key;
    return (
      <li key={r.key} className="py-3 flex gap-3">
        <input
          id={id}
          type="checkbox"
          checked={p.checked}
          onChange={(e) => set(r.key, { checked: e.target.checked })}
          className="mt-0.5 w-4 h-4 shrink-0 accent-blue-600 cursor-pointer"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={id} className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white cursor-pointer">{label}</label>
            <Badge lang={lang} status={r.status} />
          </div>

          {r.key.startsWith('deliverable:') ? (
            <>
              <input aria-label={tr(lang, 'Tên sản phẩm bàn giao', 'Deliverable name')} value={String(p.value ?? '')} maxLength={200}
                onChange={(e) => set(r.key, { value: e.target.value })} className={FIELD_INPUT} />
              {r.explanation && <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"><span className="font-bold">{tr(lang, 'Là gì: ', 'What it is: ')}</span>{r.explanation}</p>}
              {r.expected && <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"><span className="font-bold">{tr(lang, 'Kết quả mong đợi: ', 'Expected result: ')}</span>{r.expected}</p>}
            </>
          ) : EDITABLE_TEXT.has(r.key) ? (
            <input aria-label={label} value={String(p.value ?? '')} onChange={(e) => set(r.key, { value: e.target.value })} className={FIELD_INPUT} />
          ) : r.key === 'description' ? (
            <textarea aria-label={label} rows={4} value={String(p.value ?? '')} onChange={(e) => set(r.key, { value: e.target.value })}
              className={`${FIELD_INPUT} resize-y leading-relaxed`} />
          ) : EDITABLE_NUM.has(r.key) ? (
            <div className="flex items-center gap-2">
              <input aria-label={label} type="number" min={1} max={365} value={String(p.value ?? '')}
                onChange={(e) => set(r.key, { value: e.target.value === '' ? null : Number(e.target.value) })} className={FIELD_INPUT.replace('w-full', 'w-28')} />
              <span className="text-xs font-bold text-slate-500">{tr(lang, 'ngày', 'days')}</span>
            </div>
          ) : (
            <p className="text-xs md:text-sm font-semibold text-slate-800 dark:text-slate-100">{show(r.key, p.value)}</p>
          )}

          {r.reason && <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{r.reason}</p>}

          {same && <p className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Giống giá trị đang có trong form.', 'Same as the form already has.')}</p>}
          {filled && !same && (
            <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
              <legend className="sr-only">{tr(lang, `${label} đã có giá trị`, `${label} already has a value`)}</legend>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {tr(lang, 'Đang có: ', 'Current: ')}<span className="font-semibold text-slate-700 dark:text-slate-200">{current[r.key] || '…'}</span>
              </span>
              {([[false, 'Giữ nguyên', 'Keep'], [true, 'Thay thế', 'Replace']] as const).map(([rep, vn, en]) => (
                <label key={vn} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input type="radio" name={`${id}-replace`} checked={p.replace === rep} onChange={() => set(r.key, { replace: rep })} className="accent-blue-600" />
                  {tr(lang, vn, en)}
                </label>
              ))}
            </fieldset>
          )}
        </div>
      </li>
    );
  };

  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-blue-200/80 dark:border-blue-900/50 bg-white dark:bg-[#121824] shadow-sm text-left">
      <header className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="flex items-start gap-2.5 min-w-0">
          <Sparkles className="w-4 h-4 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden />
          <div>
            <h3 id={headingId} className="text-sm md:text-base font-extrabold text-slate-900 dark:text-white">
              {mode === 'import' ? tr(lang, 'Kết quả đọc tài liệu', 'What AI read from the document') : tr(lang, 'Gợi ý của Trợ lý AI', 'AI Assistant suggestions')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {tr(lang, 'Chọn mục muốn dùng, sửa nếu cần, rồi bấm Áp dụng. Form chưa thay đổi gì.',
                'Tick what you want, edit it if needed, then press Apply. Nothing in the form has changed yet.')}
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label={tr(lang, 'Đóng gợi ý', 'Close suggestions')}
          className="p-1.5 -mr-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <X className="w-4 h-4" aria-hidden />
        </button>
      </header>

      <div className="px-4">
        {empty ? (
          <p className="py-6 text-sm text-slate-500 dark:text-slate-400">
            {tr(lang, 'AI không tìm thấy đề xuất nào. Hãy viết thêm mô tả rồi thử lại.', 'The AI found nothing to suggest. Add more to the description and try again.')}
          </p>
        ) : (
          <>
            {fields.length > 0 && <ul className="divide-y divide-slate-100 dark:divide-slate-800">{fields.map(row)}</ul>}
            {deliverables.length > 0 && (
              <div className="pt-2">
                <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">{labels.deliverables}</h4>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">{deliverables.map(row)}</ul>
              </div>
            )}
            {(unclear.length > 0 || missing.length > 0) && (
              <div className="my-3 p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 space-y-1.5">
                <h4 className="text-xs font-extrabold text-amber-800 dark:text-amber-300">{tr(lang, 'Bạn cần tự điền', 'You still need to fill in')}</h4>
                <ul className="space-y-1">
                  {unclear.map((r) => (
                    <li key={r.key} className="text-xs text-slate-700 dark:text-slate-200 flex flex-wrap items-center gap-2">
                      <span className="font-bold">{labels[baseKey(r.key)] ?? r.key}</span>
                      <Badge lang={lang} status="unclear" />
                      {r.reason && <span className="text-slate-500 dark:text-slate-400">{r.reason}</span>}
                    </li>
                  ))}
                  {missing.filter((m) => !unclear.some((r) => baseKey(r.key) === m || (r.key === 'budget' && m.startsWith('budget')))).map((m) => (
                    <li key={m} className="text-xs font-bold text-slate-700 dark:text-slate-200">{labels[m] ?? m}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 dark:border-slate-800">
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {balance != null && tr(lang, `Còn ${balance} Credit`, `${balance} Credits left`)}
        </span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-extrabold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            {tr(lang, 'Đóng', 'Close')}
          </button>
          <button type="button" onClick={apply} disabled={chosen === 0}
            className="px-3.5 py-2 rounded-xl text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
            {tr(lang, `Áp dụng ${chosen} mục đã chọn`, `Apply ${chosen} selected`)}
          </button>
        </div>
      </footer>
    </section>
  );
}
