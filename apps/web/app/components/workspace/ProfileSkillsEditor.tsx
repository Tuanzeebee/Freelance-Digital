'use client';
// Skill tags from the admin-managed catalog (profile-5): pick up to 20, each with a self-declared
// level and years of experience (PUT /profiles/me/skills). AI Matching reads the same rows.
import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, RefreshCw, RotateCcw, Save, Search, Sparkles, Tags, X } from 'lucide-react';
import { api, errorMessage } from '../../../lib/api';
import { canSell, useSession } from '../../../lib/session';
import { MY_PROFILE_KEY, useMyProfile } from '../../../lib/profile';

interface Skill { id: string; name: string; category: string }
type Level = 'beginner' | 'intermediate' | 'expert';
interface Picked { skill_id: string; level: Level; years: number }

/** user-service maxSkillsPerProfile. */
export const MAX_SKILLS = 20;
const MAX_YEARS = 50;
/** The years slider stops here and reads "20+"; a saved value above it is kept until the slider moves. */
const SLIDER_YEARS = 20;
const CATEGORY_LABELS: Record<string, [string, string]> = {
  frontend: ['Frontend', 'Frontend'],
  backend: ['Backend', 'Backend'],
  blockchain: ['Blockchain & Web3', 'Blockchain & Web3'],
  design: ['Thiết kế', 'Design'],
  mobile: ['Di động', 'Mobile'],
  'data-ai': ['Dữ liệu & AI', 'Data & AI'],
  content: ['Nội dung', 'Content'],
};
const LEVELS: [Level, string, string][] = [['beginner', 'Cơ bản', 'Beginner'], ['intermediate', 'Trung cấp', 'Intermediate'], ['expert', 'Chuyên gia', 'Expert']];
const isLevel = (value: unknown): value is Level => value === 'beginner' || value === 'intermediate' || value === 'expert';
const sameSkills = (a: Picked[], b: Picked[]) => a.length === b.length && a.every((p, i) => p.skill_id === b[i].skill_id && p.level === b[i].level && p.years === b[i].years);

export default function ProfileSkillsEditor({ lang, onSaved, compact = false }: { lang: 'VN' | 'EN'; onSaved?: (message: string) => void; compact?: boolean }) {
  const vn = lang === 'VN';
  const tr = (a: string, b: string) => (vn ? a : b);
  const session = useSession();
  const profile = useMyProfile();
  const qc = useQueryClient();
  const catalog = useQuery({ queryKey: ['skills', 'catalog'], queryFn: () => api<Skill[]>('/skills') });
  const [draft, setDraft] = useState<Picked[] | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editable = canSell(session);

  const saved = useMemo<Picked[]>(() => (profile.data?.skills ?? [])
    .filter(s => s.skill_id)
    .map(s => ({ skill_id: s.skill_id!, level: isLevel(s.level) ? s.level : 'beginner', years: s.years ?? 0 })), [profile.data?.skills]);
  const picked = draft ?? saved;
  const dirty = !sameSkills(picked, saved);
  const full = picked.length >= MAX_SKILLS;
  const byId = useMemo(() => new Map((catalog.data ?? []).map(s => [s.id, s])), [catalog.data]);
  const nameOf = (id: string) => byId.get(id)?.name ?? profile.data?.skills?.find(s => s.skill_id === id)?.name ?? id;

  // Known categories in a fixed order, then any new ones the catalog adds.
  const categories = useMemo(() => {
    const present = [...new Set((catalog.data ?? []).map(s => s.category))];
    return [...Object.keys(CATEGORY_LABELS).filter(c => present.includes(c)), ...present.filter(c => !CATEGORY_LABELS[c]).sort()];
  }, [catalog.data]);
  const labelOf = (c: string) => CATEGORY_LABELS[c]?.[vn ? 0 : 1] ?? c.replace(/-/g, ' ').replace(/^\w/, ch => ch.toUpperCase());
  const needle = query.trim().toLowerCase();
  const visible = (catalog.data ?? []).filter(s => (category === 'all' || s.category === category) && (!needle || s.name.toLowerCase().includes(needle)));
  const groups = categories.map(c => ({ category: c, skills: visible.filter(s => s.category === c) })).filter(g => g.skills.length);

  const update = (next: Picked[]) => { setDraft(next); setError(''); };
  const toggle = (id: string) => {
    if (picked.some(p => p.skill_id === id)) update(picked.filter(p => p.skill_id !== id));
    else if (!full) update([...picked, { skill_id: id, level: 'beginner', years: 0 }]);
  };
  const change = (id: string, patch: Partial<Picked>) => update(picked.map(p => (p.skill_id === id ? { ...p, ...patch } : p)));
  const save = async () => {
    setBusy(true); setError('');
    try {
      await api('/profiles/me/skills', { method: 'PUT', body: { skills: picked } });
      await Promise.all([
        qc.invalidateQueries({ queryKey: MY_PROFILE_KEY }),
        qc.invalidateQueries({ queryKey: ['profiles', 'overview', session?.accountId] }),
        qc.invalidateQueries({ queryKey: ['profiles', 'cards'] }),
      ]);
      setDraft(null);
      onSaved?.(tr('Đã lưu kỹ năng thành công!', 'Skills saved successfully!'));
    } catch (e) {
      setError(errorMessage(e, lang)); // the draft stays so nothing chosen is lost
    } finally {
      setBusy(false);
    }
  };

  const card = 'bg-bg-card border border-border-primary rounded-3xl p-5 sm:p-6';
  const slider = 'mt-1.5 block w-full h-1.5 accent-brand-cobalt cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
  const levelIndex = (l: Level) => Math.max(0, LEVELS.findIndex(([value]) => value === l));
  const levelName = (l: Level) => { const [, vi, en] = LEVELS[levelIndex(l)]; return vn ? vi : en; };
  const yearsText = (y: number) => `${y >= SLIDER_YEARS ? `${SLIDER_YEARS}+` : y} ${tr('năm', 'yrs')}`;
  const pill = (active: boolean) => `px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${active ? 'bg-brand-cobalt text-white border-brand-cobalt' : 'bg-bg-secondary text-text-muted border-border-primary hover:border-brand-cobalt/40'}`;

  return <section aria-label={tr('Kỹ năng chuyên môn', 'Professional skills')} className="flex flex-col gap-5 text-left">
    <div className={`${card} flex flex-wrap items-center justify-between gap-4`}>
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0"><Tags className="w-5 h-5" /></span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-text-primary">{tr('Kỹ năng chuyên môn', 'Professional skills')}</h2>
          {!compact && <p className="text-xs text-text-muted">{tr('Chọn từ danh mục chuẩn; AI Matching dùng kỹ năng, cấp độ và số năm để ghép bạn với job.', 'Pick from the standard catalog; AI Matching uses skill, level and years to match you with jobs.')}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`px-2.5 py-1 rounded-lg text-xs font-extrabold font-mono ${full ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-bg-secondary text-text-muted'}`}>{picked.length}/{MAX_SKILLS} {tr('đã chọn', 'selected')}</span>
        {editable && <>
          <button onClick={() => { setDraft(null); setError(''); }} disabled={busy || !dirty} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-border-primary text-text-muted hover:bg-bg-secondary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" />{tr('Huỷ thay đổi', 'Discard changes')}
          </button>
          <button onClick={save} disabled={busy || !dirty} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-brand-cobalt text-white hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}{tr('Lưu kỹ năng', 'Save skills')}
          </button>
        </>}
      </div>
      {editable && dirty && !busy && <p className="w-full text-[11px] font-bold text-amber-600 dark:text-amber-400">{tr('Bạn có thay đổi chưa lưu.', 'You have unsaved changes.')}</p>}
      {error && <p role="alert" className="w-full text-xs font-bold text-rose-600">{error}</p>}
      {!editable && <p className="w-full text-xs text-text-muted">{tr('Kỹ năng chuyên môn dành cho vai trò Freelancer. Bạn có thể xem nhưng không chỉnh sửa.', 'Professional skills apply to the Freelancer role. You can view them but not edit.')}</p>}
    </div>

    <div className={`grid grid-cols-1 gap-5 items-start ${compact ? '' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]'}`}>
      <div className={`${card} space-y-4 ${compact ? 'max-h-80 overflow-y-auto' : ''}`}>
        <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-bg-secondary border border-border-primary focus-within:border-brand-cobalt">
          <Search className="w-4 h-4 text-text-muted shrink-0" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder={tr('Tìm kỹ năng…', 'Search skills…')} aria-label={tr('Tìm kỹ năng', 'Search skills')} className="flex-1 min-w-0 bg-transparent text-sm text-text-primary outline-none" />
          {query && <button onClick={() => setQuery('')} aria-label={tr('Xoá tìm kiếm', 'Clear search')} className="text-text-muted cursor-pointer"><X className="w-4 h-4" /></button>}
        </label>
        <div role="group" aria-label={tr('Lọc theo nhóm', 'Filter by category')} className="flex flex-wrap gap-2">
          {['all', ...categories].map(c => <button key={c} onClick={() => setCategory(c)} aria-pressed={category === c} className={pill(category === c)}>{c === 'all' ? tr('Tất cả', 'All') : labelOf(c)}</button>)}
        </div>
        {full && editable && <p className="text-[11px] text-amber-600 dark:text-amber-400">{tr(`Đã đạt tối đa ${MAX_SKILLS} kỹ năng. Bỏ bớt một kỹ năng để chọn kỹ năng khác.`, `You reached the maximum of ${MAX_SKILLS} skills. Remove one to pick another.`)}</p>}

        {catalog.isPending && <div role="status" aria-label={tr('Đang tải danh mục', 'Loading catalog')} className="space-y-3">{[0, 1, 2].map(i => <div key={i} className="h-16 rounded-2xl bg-bg-secondary motion-safe:animate-pulse" />)}</div>}
        {catalog.isError && <button onClick={() => catalog.refetch()} className="inline-flex items-center gap-2 text-sm font-bold text-brand-cobalt cursor-pointer"><RefreshCw className="w-4 h-4" />{tr('Không tải được danh mục. Thử lại', 'Could not load the catalog. Retry')}</button>}
        {catalog.data && !groups.length && <p className="text-sm text-text-muted py-6 text-center">{tr('Không tìm thấy kỹ năng phù hợp.', 'No matching skills.')}</p>}
        {groups.map(g => <div key={g.category}>
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-text-muted mb-2">{labelOf(g.category)}</h3>
          <div className="flex flex-wrap gap-2">
            {g.skills.map(s => {
              const on = picked.some(p => p.skill_id === s.id);
              return <button key={s.id} onClick={() => toggle(s.id)} aria-pressed={on} disabled={!editable || busy || (!on && full)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors disabled:cursor-not-allowed ${on ? 'bg-brand-cobalt text-white border-brand-cobalt' : 'bg-bg-secondary text-text-primary border-border-primary hover:border-brand-cobalt/50 disabled:opacity-40'} ${editable ? 'cursor-pointer' : ''}`}>
                {on && <Check className="w-3.5 h-3.5" />}{s.name}
              </button>;
            })}
          </div>
        </div>)}
      </div>

      <div className={`${card} space-y-3 ${compact ? '' : 'lg:sticky lg:top-4'}`}>
        <h3 className="text-sm font-extrabold text-text-primary flex items-center gap-2"><Sparkles className="w-4 h-4 text-brand-cobalt" />{tr('Đã chọn', 'Selected')} ({picked.length})</h3>
        {profile.isPending && <p className="text-xs text-text-muted">{tr('Đang tải...', 'Loading...')}</p>}
        {!profile.isPending && !picked.length && <p className="text-xs text-text-muted py-4">{tr('Chưa chọn kỹ năng nào. Bấm vào kỹ năng ở danh mục để thêm.', 'No skills yet. Click a skill in the catalog to add it.')}</p>}
        <ul className="space-y-2">
          {picked.map(p => {
            const name = nameOf(p.skill_id);
            return <li key={p.skill_id} className="p-3 rounded-2xl bg-bg-secondary/60 border border-border-primary/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-text-primary truncate">{name}</span>
                {editable && <button onClick={() => toggle(p.skill_id)} disabled={busy} aria-label={`${tr('Bỏ', 'Remove')} ${name}`} className="p-1 rounded-lg text-text-muted hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40"><X className="w-4 h-4" /></button>}
              </div>
              <div className="space-y-3 pt-1">
                <div>
                  <div className="flex items-baseline justify-between text-[11px]"><span className="text-text-muted">{tr('Cấp độ', 'Level')}</span><span className="font-extrabold text-text-primary">{levelName(p.level)}</span></div>
                  <input type="range" min={0} max={LEVELS.length - 1} step={1} value={levelIndex(p.level)} disabled={!editable || busy}
                    aria-label={`${name}: ${tr('cấp độ', 'level')}`} aria-valuetext={levelName(p.level)}
                    onChange={e => change(p.skill_id, { level: LEVELS[Number(e.target.value)]?.[0] ?? 'beginner' })} className={slider} />
                  <div className="grid grid-cols-3 text-[10px] text-text-muted" aria-hidden="true">{LEVELS.map(([value, vi, en], i) => <span key={value} className={i === 1 ? 'text-center' : i === 2 ? 'text-right' : ''}>{vn ? vi : en}</span>)}</div>
                </div>
                <div>
                  <div className="flex items-baseline justify-between text-[11px]"><span className="text-text-muted">{tr('Kinh nghiệm', 'Experience')}</span><span className="font-extrabold text-text-primary tabular-nums">{yearsText(p.years)}</span></div>
                  <input type="range" min={0} max={SLIDER_YEARS} step={1} value={Math.min(p.years, SLIDER_YEARS)} disabled={!editable || busy}
                    aria-label={`${name}: ${tr('số năm kinh nghiệm', 'years of experience')}`} aria-valuetext={yearsText(p.years)}
                    onChange={e => change(p.skill_id, { years: Math.min(MAX_YEARS, Math.max(0, Math.trunc(Number(e.target.value) || 0))) })} className={slider} />
                </div>
              </div>
            </li>;
          })}
        </ul>
      </div>
    </div>
  </section>;
}
