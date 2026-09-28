'use client';
// Seller-assist widgets for the upload form (AI description, category + tag
// comboboxes, price recommendation). Data comes from lib/assist.ts (mock today).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, Plus, RotateCcw, Search, Sparkles, Tag, Undo2, Wand2, X } from 'lucide-react';

import {
  ASSIST_IS_MOCK, AssistInput, PriceRecommendation, PriceTier, TAG_GROUPS, draftDescription, recommendPrice, suggestTags,
} from '@/lib/assist';
import type { Category } from '@/lib/assets';
import { formatVND, vndToAvaxInput } from '@/lib/format';
import { useAvaxVndRate } from '@/lib/rate';

import { Button, Lang, card, heading, input, t } from './ui';

export const MAX_TAGS = 10;
export const normalizeTag = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 32);

function useClickOutside(ref: React.RefObject<HTMLElement | null>, onOutside: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, onOutside]);
}

function MockChip({ lang }: { lang: Lang }) {
  if (!ASSIST_IS_MOCK) return null;
  return (
    <span title={t(lang, 'Đang dùng bản mô phỏng, chưa nối mô hình AI thật', 'Simulated — not yet wired to the real AI model')} className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] text-[10px] font-semibold text-slate-500">
      {t(lang, 'Mô phỏng', 'Preview')}
    </span>
  );
}

/* ---------- AI description ---------- */

/**
 * Description textarea that drafts itself once the title is filled in (and the
 * seller hasn't typed anything), streams the draft in, and keeps an undo.
 */
export function AIDescriptionField({
  lang, assist, value, onChange,
}: { lang: Lang; assist: AssistInput; value: string; onChange: (v: string) => void }) {
  const [state, setState] = useState<'idle' | 'thinking' | 'streaming'>('idle');
  const [aiDraft, setAiDraft] = useState<string | null>(null); // last text the AI produced
  const [undo, setUndo] = useState<string | null>(null);
  const touched = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const titleOk = assist.title.trim().length >= 5;
  const busy = state !== 'idle';

  async function generate(auto: boolean) {
    if (!titleOk || busy) return;
    setUndo(value || null);
    setState('thinking');
    const text = await draftDescription({ ...assist, description: undefined });
    setState('streaming');
    let i = 0;
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      i = Math.min(text.length, i + 14);
      onChange(text.slice(0, i));
      if (i >= text.length) {
        clearInterval(timer.current);
        setAiDraft(text);
        setState('idle');
        if (auto) touched.current = false;
      }
    }, 16);
  }

  // Auto-draft: title settled for a moment, description still empty and untouched.
  useEffect(() => {
    if (!titleOk || value.trim() || touched.current) return;
    const id = setTimeout(() => generate(true), 900);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-arm only when the title/description change
  }, [assist.title, titleOk, value]);
  useEffect(() => () => clearInterval(timer.current), []);

  const isAiText = aiDraft !== null && value === aiDraft;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="asset-desc" className="text-[13px] font-semibold text-slate-700 dark:text-slate-300">{t(lang, 'Mô tả', 'Description')}</label>
        <div className="flex items-center gap-2">
          <MockChip lang={lang} />
          <button
            type="button"
            onClick={() => generate(false)}
            disabled={!titleOk || busy}
            title={titleOk ? undefined : t(lang, 'Nhập tiêu đề (≥ 5 ký tự) trước', 'Enter a title (≥ 5 chars) first')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-cobalt hover:underline cursor-pointer disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed"
          >
            <Sparkles className={`w-3.5 h-3.5 ${busy ? 'animate-pulse' : ''}`} strokeWidth={2} />
            {state === 'thinking' ? t(lang, 'AI đang viết…', 'AI is writing…') : value.trim() ? t(lang, 'Viết lại bằng AI', 'Rewrite with AI') : t(lang, 'Viết bằng AI', 'Write with AI')}
          </button>
        </div>
      </div>

      <div className="relative">
        <textarea
          id="asset-desc"
          className={`${input} min-h-44 leading-relaxed ${busy ? 'text-slate-500' : ''}`}
          value={value}
          readOnly={busy}
          maxLength={5000}
          placeholder={titleOk
            ? t(lang, 'AI sẽ viết nháp từ tiêu đề — hoặc tự viết tại đây.', 'AI will draft from the title — or write your own here.')
            : t(lang, 'Nhập tiêu đề ở trên, AI sẽ viết nháp mô tả giúp bạn.', 'Enter a title above and AI will draft the description.')}
          onChange={(e) => {
            touched.current = true;
            onChange(e.target.value);
          }}
        />
        {state === 'thinking' && (
          <div className="absolute inset-0 rounded-xl overflow-hidden pointer-events-none">
            <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.4s_infinite] bg-gradient-to-r from-transparent via-brand-cobalt/[0.08] to-transparent" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {isAiText ? (
          <span className="inline-flex items-center gap-1.5 text-brand-cobalt">
            <Wand2 className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Bản nháp do AI viết — hãy kiểm tra và sửa cho đúng sản phẩm của bạn.', 'AI draft — review and adjust it to match your product.')}
          </span>
        ) : (
          <span className="text-slate-500">{t(lang, 'Nêu công nghệ, tính năng chính và yêu cầu cài đặt.', 'Mention the stack, key features and setup requirements.')}</span>
        )}
        {undo !== null && !busy && value !== undo && (
          <button type="button" onClick={() => { onChange(undo); setUndo(null); touched.current = true; }} className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-[#0A2540] dark:hover:text-white cursor-pointer">
            <Undo2 className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Hoàn tác', 'Undo')}
          </button>
        )}
        <span className="ml-auto tabular-nums text-slate-400">{value.length}/5000</span>
      </div>
    </div>
  );
}

/* ---------- category combobox ---------- */

/**
 * Pick a category or type a new one. Categories are a fixed server list, so a
 * custom name is stored as "other" and carried as a tag (see UploadAssetView).
 */
export function CategoryCombobox({
  lang, categories, value, custom, onChange,
}: {
  lang: Lang; categories: Category[]; value: string; custom: string; onChange: (v: { slug: string; custom: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useClickOutside(box, () => setOpen(false));
  const name = (c: Category) => (lang === 'VN' ? c.name_vi : c.name_en);
  const selected = categories.find((c) => c.slug === value);
  const shown = custom || (selected ? name(selected) : '');
  const needle = q.trim().toLowerCase();
  const list = categories.filter((c) => !needle || name(c).toLowerCase().includes(needle) || c.slug.includes(needle));
  const exact = categories.some((c) => name(c).toLowerCase() === needle);

  const pick = (slug: string, customName = '') => {
    onChange({ slug, custom: customName });
    setQ('');
    setOpen(false);
  };

  return (
    <div className="relative" ref={box}>
      <div
        className={`${input} flex items-center gap-2 cursor-text ${open ? 'border-brand-cobalt ring-4 ring-brand-cobalt/10' : ''}`}
        onClick={() => setOpen(true)}
      >
        <Search className="w-4 h-4 text-slate-400 shrink-0" strokeWidth={2} />
        <input
          value={open ? q : shown}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (list.length === 1) pick(list[0].slug);
              else if (needle && !exact) pick('other', q.trim().slice(0, 32));
            } else if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={t(lang, 'Chọn hoặc nhập danh mục…', 'Choose or type a category…')}
          className="flex-1 min-w-0 bg-transparent focus:outline-none"
          aria-label={t(lang, 'Danh mục', 'Category')}
          role="combobox"
          aria-expanded={open}
          aria-controls="category-listbox"
        />
        {custom && <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] text-[10px] font-semibold text-slate-500">{t(lang, 'Tự nhập', 'Custom')}</span>}
        <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} strokeWidth={2} />
      </div>
      <AnimatePresence>
        {open && (
          <motion.ul
            id="category-listbox"
            role="listbox"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className={`${card} absolute z-30 left-0 right-0 mt-1.5 p-1.5 max-h-64 overflow-auto`}
          >
            {needle && !exact && (
              <li>
                <button type="button" onClick={() => pick('other', q.trim().slice(0, 32))} className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-[13px] font-semibold text-brand-cobalt bg-blue-50/70 dark:bg-brand-cobalt/10 hover:bg-blue-100/70 cursor-pointer">
                  <span className="inline-flex items-center gap-2 min-w-0"><Plus className="w-4 h-4 shrink-0" strokeWidth={2} /><span className="truncate">{t(lang, `Dùng danh mục mới “${q.trim()}”`, `Use new category “${q.trim()}”`)}</span></span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand-cobalt text-white shrink-0">Enter ↵</span>
                </button>
                <p className="px-3 pt-1 pb-2 text-[11px] text-slate-500">{t(lang, 'Được lưu vào nhóm “Khác” và gắn thành tag để người mua tìm thấy.', 'Saved under “Other” and added as a tag so buyers can find it.')}</p>
              </li>
            )}
            {list.map((c) => (
              <li key={c.slug}>
                <button
                  type="button"
                  role="option"
                  aria-selected={c.slug === value && !custom}
                  onClick={() => pick(c.slug)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-[13px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  {name(c)}
                  {c.slug === value && !custom && <Check className="w-4 h-4 text-brand-cobalt" strokeWidth={2} />}
                </button>
              </li>
            ))}
            {list.length === 0 && !needle && <li className="px-3 py-2 text-xs text-slate-500">{t(lang, 'Đang tải danh mục…', 'Loading categories…')}</li>}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- tag combobox ---------- */

export function TagCombobox({
  lang, value, onChange, assist,
}: { lang: Lang; value: string[]; onChange: (tags: string[]) => void; assist: AssistInput }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('suggested');
  const [suggested, setSuggested] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useClickOutside(box, () => setOpen(false));
  const full = value.length >= MAX_TAGS;

  // Refresh suggestions when the title/type change (debounced).
  const key = `${assist.title}|${assist.asset_type}|${value.join(',')}`;
  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      suggestTags(assist).then((s) => live && setSuggested(s));
    }, 500);
    return () => { live = false; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the inputs that matter
  }, [key]);

  const needle = normalizeTag(q);
  const pool = useMemo(() => {
    const base = group === 'suggested' ? suggested : group === 'all' ? TAG_GROUPS.flatMap((g) => g.tags) : TAG_GROUPS.find((g) => g.id === group)?.tags ?? [];
    return [...new Set(base)].filter((x) => !needle || x.includes(needle));
  }, [group, suggested, needle]);
  const known = TAG_GROUPS.some((g) => g.tags.includes(needle)) || suggested.includes(needle);

  const add = (tag: string) => {
    const n = normalizeTag(tag);
    if (!n || value.includes(n) || full) return;
    onChange([...value, n]);
    setQ('');
  };
  const toggle = (tag: string) => (value.includes(tag) ? onChange(value.filter((x) => x !== tag)) : add(tag));

  const groups = [
    { id: 'suggested', label: <span className="inline-flex items-center gap-1"><Sparkles className="w-3 h-3" strokeWidth={2} />{t(lang, 'AI gợi ý', 'AI picks')}</span> },
    { id: 'all', label: t(lang, 'Tất cả', 'All') },
    ...TAG_GROUPS.map((g) => ({ id: g.id, label: lang === 'VN' ? g.vn : g.en })),
  ];

  return (
    <div className="relative" ref={box}>
      <div
        onClick={() => setOpen(true)}
        className={`${input} flex flex-wrap items-center gap-1.5 min-h-11 cursor-text ${open ? 'border-brand-cobalt ring-4 ring-brand-cobalt/10' : ''}`}
      >
        {value.map((tag) => (
          <span key={tag} className="inline-flex items-center gap-1 h-7 pl-2 pr-1 rounded-lg bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt text-xs font-semibold">
            <Tag className="w-3 h-3 opacity-70" strokeWidth={2} /> {tag}
            <button type="button" onClick={(e) => { e.stopPropagation(); onChange(value.filter((x) => x !== tag)); }} aria-label={t(lang, `Bỏ tag ${tag}`, `Remove tag ${tag}`)} className="p-0.5 rounded hover:bg-brand-cobalt/10 cursor-pointer">
              <X className="w-3 h-3" strokeWidth={2} />
            </button>
          </span>
        ))}
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(q); }
            else if (e.key === 'Backspace' && !q && value.length) onChange(value.slice(0, -1));
            else if (e.key === 'Escape') setOpen(false);
          }}
          disabled={full}
          placeholder={full ? t(lang, 'Đã đủ 10 tag', '10 tags max') : value.length ? t(lang, 'Thêm tag…', 'Add a tag…') : t(lang, 'Tìm hoặc nhập tag, Enter để thêm', 'Search or type a tag, Enter to add')}
          className="flex-1 min-w-[140px] bg-transparent focus:outline-none disabled:cursor-not-allowed"
          aria-label="Tags"
        />
        <span className="text-[11px] tabular-nums text-slate-400 shrink-0">{value.length}/{MAX_TAGS}</span>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className={`${card} absolute z-30 left-0 right-0 mt-1.5 p-3 space-y-3`}
          >
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroup(g.id)}
                  className={`h-7 px-2.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors ${group === g.id ? 'bg-[#0A2540] text-white dark:bg-white dark:text-[#0A2540]' : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-slate-200'}`}
                >
                  {g.label}
                </button>
              ))}
            </div>
            {needle && !known && !value.includes(needle) && (
              <button type="button" onClick={() => add(q)} disabled={full} className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold text-brand-cobalt bg-blue-50/70 dark:bg-brand-cobalt/10 hover:bg-blue-100/70 cursor-pointer disabled:opacity-50">
                <span className="inline-flex items-center gap-2 min-w-0"><Plus className="w-4 h-4 shrink-0" strokeWidth={2} /><span className="truncate">{t(lang, `Thêm tag mới “${needle}”`, `Add new tag “${needle}”`)}</span></span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand-cobalt text-white shrink-0">Enter ↵</span>
              </button>
            )}
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-auto">
              {pool.map((tag) => {
                const on = value.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggle(tag)}
                    disabled={!on && full}
                    className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      on ? 'border-brand-cobalt bg-blue-50 dark:bg-brand-cobalt/10 text-brand-cobalt' : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    {on ? <Check className="w-3 h-3" strokeWidth={2.5} /> : <Plus className="w-3 h-3 opacity-50" strokeWidth={2} />}
                    {tag}
                  </button>
                );
              })}
              {pool.length === 0 && (
                <p className="text-xs text-slate-500 py-1">
                  {group === 'suggested'
                    ? t(lang, 'Nhập tiêu đề để AI gợi ý tag phù hợp.', 'Enter a title to get AI tag suggestions.')
                    : t(lang, 'Không có tag khớp — nhấn Enter để thêm tag mới.', 'No match — press Enter to add it.')}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- price recommendation ---------- */

const tierText = (lang: Lang, id: PriceTier['id']) =>
  ({
    economy: { name: t(lang, 'Dễ bán', 'Quick sale'), note: t(lang, 'Giá thấp để có đơn đầu tiên và đánh giá sớm.', 'Lower price to win first sales and reviews.') },
    recommended: { name: t(lang, 'Khuyên dùng', 'Recommended'), note: t(lang, 'Cân bằng giữa lượt mua và doanh thu cho sản phẩm tương tự.', 'Balances conversion and revenue for similar products.') },
    premium: { name: t(lang, 'Cao cấp', 'Premium'), note: t(lang, 'Khi có tài liệu kỹ, hỗ trợ sau bán hoặc tính năng hiếm.', 'When you offer thorough docs, support or rare features.') },
  })[id];

/**
 * "Suggest a price" panel: three tiers, the factors behind them, and one click
 * to fill both price fields (AVAX from the live rate when available).
 */
export function PriceRecommendationPanel({
  lang, assist, onApply,
}: { lang: Lang; assist: AssistInput; onApply: (p: { vnd: string; avax: string }) => void }) {
  const rate = useAvaxVndRate();
  const [rec, setRec] = useState<PriceRecommendation | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<PriceTier['id']>('recommended');
  const [applied, setApplied] = useState<PriceTier['id'] | null>(null);
  const ready = assist.title.trim().length >= 5 && !!assist.category;

  async function run() {
    setBusy(true);
    setApplied(null);
    try {
      setRec(await recommendPrice(assist));
      setPick('recommended');
    } finally {
      setBusy(false);
    }
  }

  function apply(tier: PriceTier) {
    const vnd = tier.vnd.toLocaleString('vi-VN');
    onApply({ vnd, avax: rate.data ? vndToAvaxInput(String(tier.vnd), rate.data.vndPerAvax) : '' });
    setApplied(tier.id);
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-9 h-9 rounded-xl grid place-items-center bg-white dark:bg-white/[0.05] border border-slate-200/70 dark:border-white/[0.08] text-brand-cobalt">
          <Sparkles className="w-4 h-4" strokeWidth={2} />
        </span>
        <div className="flex-1 min-w-[180px]">
          <p className={`text-[13px] font-bold flex items-center gap-2 ${heading}`}>{t(lang, 'Gợi ý giá bằng AI', 'AI price suggestion')} <MockChip lang={lang} /></p>
          <p className="text-xs text-slate-500">
            {ready
              ? t(lang, 'Dựa trên loại, danh mục, tag, giấy phép và dung lượng gói.', 'Based on type, category, tags, license and bundle size.')
              : t(lang, 'Nhập tiêu đề và chọn danh mục để nhận gợi ý.', 'Enter a title and a category to get a suggestion.')}
          </p>
        </div>
        <Button type="button" size="sm" variant={rec ? 'ghost' : 'dark'} onClick={run} loading={busy} disabled={!ready}>
          {rec ? <><RotateCcw className="w-3.5 h-3.5" strokeWidth={2} /> {t(lang, 'Tính lại', 'Recalculate')}</> : t(lang, 'Gợi ý giá', 'Suggest price')}
        </Button>
      </div>

      <AnimatePresence initial={false}>
        {rec && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="space-y-4 overflow-hidden">
            <div role="radiogroup" aria-label={t(lang, 'Mức giá', 'Price tier')} className="grid sm:grid-cols-3 gap-2">
              {rec.tiers.map((tier) => {
                const on = pick === tier.id;
                const txt = tierText(lang, tier.id);
                return (
                  <button
                    key={tier.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPick(tier.id)}
                    className={`relative text-left p-3.5 rounded-2xl border bg-white dark:bg-[#0F1522] cursor-pointer transition-all ${
                      on ? 'border-brand-cobalt ring-4 ring-brand-cobalt/10' : 'border-slate-200 dark:border-white/[0.08] hover:border-slate-300'
                    }`}
                  >
                    <span className={`text-[11px] font-semibold uppercase tracking-wider ${tier.id === 'recommended' ? 'text-brand-cobalt' : 'text-slate-500'}`}>{txt.name}</span>
                    <span className={`block mt-1 text-lg font-extrabold tabular-nums ${heading}`}>{formatVND(tier.vnd)}</span>
                    {rate.data && <span className="block text-[11px] font-mono text-slate-500">≈ {vndToAvaxInput(String(tier.vnd), rate.data.vndPerAvax)} AVAX</span>}
                    <span className="block mt-2 text-xs text-slate-500 leading-snug">{txt.note}</span>
                    {applied === tier.id && <Check className="absolute top-3 right-3 w-4 h-4 text-emerald-600" strokeWidth={2.5} />}
                  </button>
                );
              })}
            </div>

            <div className="grid md:grid-cols-[1fr_auto] gap-4 items-end">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-500">
                  {t(lang, 'Yếu tố ảnh hưởng', 'What moved the price')} · {t(lang, 'độ tin cậy', 'confidence')} <b className={`tabular-nums ${heading}`}>{rec.confidence}%</b>
                </p>
                <ul className="flex flex-wrap gap-1.5">
                  {rec.factors.length === 0 && <li className="text-xs text-slate-500">{t(lang, 'Giá nền theo loại tài sản.', 'Base price for the asset type.')}</li>}
                  {rec.factors.map((f) => {
                    const pct = Math.round((f.effect - 1) * 100);
                    return (
                      <li key={f.en} className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-white dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06] text-xs text-slate-600 dark:text-slate-300">
                        {lang === 'VN' ? f.vn : f.en}
                        <b className={`tabular-nums ${pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{pct >= 0 ? '+' : ''}{pct}%</b>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <Button type="button" onClick={() => apply(rec.tiers.find((x) => x.id === pick)!)}>
                <Check className="w-4 h-4" strokeWidth={2} /> {applied === pick ? t(lang, 'Đã áp dụng', 'Applied') : t(lang, 'Áp dụng mức giá này', 'Use this price')}
              </Button>
            </div>
            <p className="text-[11px] text-slate-500">{t(lang, 'Đây chỉ là gợi ý — bạn vẫn có thể sửa giá ở trên bất cứ lúc nào.', 'This is only a suggestion — you can edit the price above at any time.')}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
