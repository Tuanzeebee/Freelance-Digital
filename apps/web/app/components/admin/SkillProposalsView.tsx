'use client';
// Admin queue of skill proposals (ADR-049): approve (optionally renamed or recategorised), merge
// into an approved catalog skill, or reject. user-service checks SKILL_CATALOG_MANAGE_ALL.
import React, { useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, Loader2, RefreshCw, Tags } from 'lucide-react';

import { api, ApiError, errorMessage } from '../../../lib/api';
import { formatDay } from '../../../lib/format';
import type { Choice } from '../../../lib/geo';
import { CATEGORY_LABELS } from '../../../lib/skillCategories';
import { reviewSkill, skillProposals, type SkillProposal, type SkillReviewBody } from '../../../lib/skillProposals';
import SearchSelect from '../shared/SearchSelect';

type Lang = 'VN' | 'EN';
interface CatalogSkill { id: string; name: string; category: string }
type Mode = 'idle' | 'approve' | 'merge' | 'reject';

const QUEUE_KEY = ['admin', 'skill-proposals'] as const;
const CATALOG_KEY = ['skills', 'catalog'] as const; // same cache as ProfileSkillsEditor

const ERRORS: Record<string, [string, string]> = {
  SKILL_NOT_PENDING: ['Đề xuất này đã được duyệt hoặc xử lý rồi.', 'This proposal was already reviewed.'],
  SKILL_UNKNOWN: ['Kỹ năng đích không còn trong danh mục.', 'The target skill is no longer in the catalog.'],
};

export default function SkillProposalsView({ lang }: { lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const qc = useQueryClient();
  const queue = useQuery({ queryKey: QUEUE_KEY, queryFn: skillProposals, refetchInterval: 30000 });
  const catalog = useQuery({ queryKey: CATALOG_KEY, queryFn: () => api<CatalogSkill[]>('/skills') });
  const [notice, setNotice] = useState('');
  const card = 'bg-bg-card border border-border-primary rounded-3xl';

  const categories = useMemo(() => {
    const present = [...new Set((catalog.data ?? []).map(s => s.category))];
    return [...Object.keys(CATEGORY_LABELS).filter(c => present.includes(c)), ...present.filter(c => !CATEGORY_LABELS[c]).sort()];
  }, [catalog.data]);
  const labelOf = (c: string) => CATEGORY_LABELS[c]?.[lang === 'VN' ? 0 : 1] ?? c;
  const targets = useMemo<Choice[]>(() => (catalog.data ?? []).map(s => ({ value: s.id, label: s.name, hint: labelOf(s.category) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- labelOf only depends on lang
    [catalog.data, lang]);

  const done = async (message: string) => {
    setNotice(message);
    await Promise.all([qc.invalidateQueries({ queryKey: QUEUE_KEY }), qc.invalidateQueries({ queryKey: CATALOG_KEY })]);
  };

  return <section aria-label={tr('Kỹ năng chờ duyệt', 'Skill proposals')} className="flex flex-col gap-4 text-left">
    <div>
      <h1 className="text-xl font-extrabold text-text-primary">{tr('Kỹ năng chờ duyệt', 'Skill proposals')}</h1>
      <p className="text-xs text-text-muted mt-1">{tr('Freelancer đề xuất kỹ năng chưa có trong danh mục. AI Matching chỉ dùng kỹ năng đã duyệt.', 'Freelancers propose skills missing from the catalog. AI Matching uses approved skills only.')}</p>
    </div>
    {notice && <p role="status" className="p-3 rounded-xl bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400">{notice}</p>}
    {queue.isPending && <div role="status" aria-label={tr('Đang tải', 'Loading')} className={`${card} h-32 motion-safe:animate-pulse`} />}
    {queue.isError && <div className={`${card} p-5`}>
      <p role="alert" className="text-sm text-text-muted mb-3">{errorMessage(queue.error, lang)}</p>
      <button onClick={() => queue.refetch()} className="inline-flex items-center gap-2 text-sm font-bold text-brand-cobalt cursor-pointer"><RefreshCw className="w-4 h-4" />{tr('Thử lại', 'Retry')}</button>
    </div>}
    {queue.data?.length === 0 && <div className={`${card} p-10 flex flex-col items-center gap-3 text-center`}>
      <Inbox className="w-8 h-8 text-text-muted opacity-60" />
      <p className="text-sm text-text-muted">{tr('Không có kỹ năng nào đang chờ duyệt.', 'No skills are waiting for review.')}</p>
    </div>}
    {!!queue.data?.length && <ul className="space-y-2">
      {queue.data.map(item => <ProposalRow key={item.id} item={item} lang={lang} categories={categories} labelOf={labelOf}
        targets={targets.filter(t => t.value !== item.id)} onDone={done} onStart={() => setNotice('')} />)}
    </ul>}
  </section>;
}

function ProposalRow({ item, lang, categories, labelOf, targets, onDone, onStart }: {
  item: SkillProposal; lang: Lang; categories: string[]; labelOf: (c: string) => string; targets: Choice[];
  onDone: (message: string) => Promise<void>; onStart: () => void;
}) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const ids = useId();
  const [mode, setMode] = useState<Mode>('idle');
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = (m: Mode) => { onStart(); setError(''); setMode(m); };

  const submit = async (body: SkillReviewBody, message: string) => {
    setBusy(true); setError('');
    try {
      await reviewSkill(item.id, body);
      await onDone(message);
    } catch (e) {
      const known = e instanceof ApiError ? ERRORS[e.code] : undefined;
      setError(known ? known[lang === 'VN' ? 0 : 1] : errorMessage(e, lang));
    } finally {
      setBusy(false);
    }
  };
  const approve = () => {
    const body: SkillReviewBody = { action: 'approve' };
    if (name.trim() && name.trim() !== item.name) body.name = name.trim();
    if (category !== item.category) body.category = category;
    return submit(body, tr(`Đã duyệt "${body.name ?? item.name}".`, `Approved "${body.name ?? item.name}".`));
  };
  const targetName = targets.find(t => t.value === target)?.label ?? '';

  const btn = 'px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
  const quiet = `${btn} border-border-primary text-text-primary hover:bg-bg-secondary`;
  const primary = `${btn} inline-flex items-center gap-1.5 border-brand-cobalt bg-brand-cobalt text-white hover:opacity-90`;
  const danger = `${btn} inline-flex items-center gap-1.5 border-rose-600 bg-rose-600 text-white hover:opacity-90`;
  const field = 'px-2.5 py-1.5 rounded-lg bg-bg-secondary border border-border-primary text-xs font-bold text-text-primary';

  return <li className="bg-bg-card border border-border-primary rounded-2xl p-4 space-y-3">
    <div className="flex flex-wrap items-start gap-3">
      <Tags className="w-5 h-5 text-brand-cobalt shrink-0 mt-0.5" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-extrabold text-text-primary break-words">{item.name}</p>
        <p className="text-xs text-text-muted">
          {item.proposer_username ? `@${item.proposer_username}` : item.proposed_by}{', '}{formatDay(item.proposed_at)}{', '}
          {tr(`${item.used_by} hồ sơ đang dùng`, `${item.used_by} profiles use it`)}
        </p>
      </div>
      <span className="px-2 py-1 rounded-lg bg-bg-secondary text-[11px] font-bold text-text-primary shrink-0">{labelOf(item.category)}</span>
    </div>

    {mode === 'idle' && <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => open('approve')} className={quiet}>{tr('Duyệt', 'Approve')}</button>
      <button type="button" onClick={() => open('merge')} className={quiet}>{tr('Gộp vào…', 'Merge into…')}</button>
      <button type="button" onClick={() => open('reject')} className={`${quiet} text-rose-600`}>{tr('Từ chối', 'Reject')}</button>
    </div>}

    {mode === 'approve' && <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-[11px] text-text-muted">{tr('Tên kỹ năng', 'Skill name')}
        <input value={name} onChange={e => setName(e.target.value)} maxLength={40} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-[11px] text-text-muted">{tr('Nhóm', 'Category')}
        <select value={category} onChange={e => setCategory(e.target.value)} className={`${field} cursor-pointer`}>
          {(categories.includes(item.category) ? categories : [item.category, ...categories]).map(c => <option key={c} value={c}>{labelOf(c)}</option>)}
        </select>
      </label>
      <button type="button" onClick={approve} disabled={busy || !name.trim()} className={primary}>{busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{tr('Xác nhận duyệt', 'Confirm approval')}</button>
      <button type="button" onClick={() => setMode('idle')} disabled={busy} className={quiet}>{tr('Huỷ', 'Cancel')}</button>
    </div>}

    {mode === 'merge' && <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1 min-w-[14rem] flex-1">
        <label htmlFor={`${ids}-target`} className="text-[11px] text-text-muted">{tr('Kỹ năng đích', 'Target skill')}</label>
        <SearchSelect id={`${ids}-target`} value={target} options={targets} onChange={setTarget}
          placeholder={tr('Tìm kỹ năng đã duyệt', 'Search approved skills')} noResults={tr('Không có kỹ năng phù hợp.', 'No matching skill.')} />
      </div>
      <button type="button" disabled={busy || !target} className={primary}
        onClick={() => submit({ action: 'merge', merge_into: target }, tr(`Đã gộp "${item.name}" vào "${targetName}".`, `Merged "${item.name}" into "${targetName}".`))}>
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{tr('Gộp', 'Merge')}
      </button>
      <button type="button" onClick={() => setMode('idle')} disabled={busy} className={quiet}>{tr('Huỷ', 'Cancel')}</button>
    </div>}

    {mode === 'reject' && <div className="flex flex-wrap items-center gap-2">
      <p className="text-xs text-text-primary">{tr(`Kỹ năng sẽ bị gỡ khỏi ${item.used_by} hồ sơ đang dùng.`, `The skill is removed from the ${item.used_by} profiles that use it.`)}</p>
      <button type="button" disabled={busy} className={danger}
        onClick={() => submit({ action: 'reject' }, tr(`Đã từ chối "${item.name}".`, `Rejected "${item.name}".`))}>
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{tr('Xác nhận từ chối', 'Confirm rejection')}
      </button>
      <button type="button" onClick={() => setMode('idle')} disabled={busy} className={quiet}>{tr('Huỷ', 'Cancel')}</button>
    </div>}

    {error && <p role="alert" className="text-xs font-bold text-rose-600">{error}</p>}
  </li>;
}
