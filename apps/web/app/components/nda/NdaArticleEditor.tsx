"use client";

import React from 'react';
import { ArrowDown, ArrowUp, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';

import { MAX_ARTICLE_BODY, MAX_ARTICLE_TITLE, MAX_NDA_ARTICLES, type NdaArticle, type NdaTemplate } from '../../../lib/jobs';

const T = {
  VN: {
    heading: (n: number) => `Các điều khoản (${n}/${MAX_NDA_ARTICLES})`,
    article: (n: number) => `Điều ${n}`,
    title: 'Tiêu đề',
    body: 'Nội dung',
    locked: 'Điều khoản cố định: mức phạt và việc Prova ghi nhận được điền tự động, không sửa được.',
    up: 'Lên',
    down: 'Xuống',
    remove: 'Xoá điều',
    add: 'Thêm điều',
    restore: 'Khôi phục mẫu',
    full: `Tối đa ${MAX_NDA_ARTICLES} điều.`,
  },
  EN: {
    heading: (n: number) => `Articles (${n}/${MAX_NDA_ARTICLES})`,
    article: (n: number) => `Article ${n}`,
    title: 'Title',
    body: 'Text',
    locked: 'Fixed article: the penalty and Prova record are filled in for you and cannot be edited.',
    up: 'Up',
    down: 'Down',
    remove: 'Remove article',
    add: 'Add article',
    restore: 'Restore template',
    full: `At most ${MAX_NDA_ARTICLES} articles.`,
  },
};

const INPUT =
  'w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 focus:border-blue-500 text-xs font-medium text-slate-900 dark:text-white outline-none disabled:opacity-60';
const ICON_BTN = 'p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer';

// Edits the articles of a template-mode NDA: the editable ones freely (text, order, add,
// remove), the locked ones not at all; the server refuses any change to a locked article.
export default function NdaArticleEditor({
  lang,
  articles,
  template,
  onChange,
  disabled = false,
  errors = {},
}: {
  lang: 'VN' | 'EN';
  articles: NdaArticle[];
  template?: NdaTemplate;
  onChange: (next: NdaArticle[]) => void;
  disabled?: boolean;
  /** Validation messages keyed like the server: nda_articles[i], nda_articles[i].title / .body. */
  errors?: Record<string, string>;
}) {
  const t = T[lang];
  const set = (i: number, patch: Partial<NdaArticle>) => onChange(articles.map((a, k) => (k === i ? { ...a, ...patch } : a)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...articles];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  const full = articles.length >= MAX_NDA_ARTICLES;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">{t.heading(articles.length)}</p>
        {template && (
          <button type="button" disabled={disabled} onClick={() => onChange(template.articles.map((a) => ({ ...a })))} className={`${ICON_BTN} flex items-center gap-1.5 text-xs font-bold px-2.5`}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden />
            {t.restore}
          </button>
        )}
      </div>
      {errors.nda_articles && <p role="alert" className="text-xs font-bold text-rose-500">{errors.nda_articles}</p>}
      <ol className="space-y-2">
        {articles.map((a, i) => {
          const err = errors[`nda_articles[${i}]`] || errors[`nda_articles[${i}].title`] || errors[`nda_articles[${i}].body`];
          return (
            <li key={i} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/20 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-500">{t.article(i + 1)}</span>
                <div className="flex items-center gap-1">
                  <button type="button" aria-label={`${t.up} ${t.article(i + 1)}`} disabled={disabled || i === 0} onClick={() => move(i, -1)} className={ICON_BTN}>
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" aria-label={`${t.down} ${t.article(i + 1)}`} disabled={disabled || i === articles.length - 1} onClick={() => move(i, 1)} className={ICON_BTN}>
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  {!a.locked && (
                    <button type="button" aria-label={`${t.remove} ${i + 1}`} disabled={disabled} onClick={() => onChange(articles.filter((_, k) => k !== i))} className={ICON_BTN}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {a.locked ? (
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-label={t.locked} />
                    {a.title}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line">{a.body}</p>
                  <p className="text-[11px] font-bold text-slate-400">{t.locked}</p>
                </div>
              ) : (
                <>
                  <input
                    aria-label={`${t.title} ${t.article(i + 1)}`}
                    value={a.title}
                    maxLength={MAX_ARTICLE_TITLE}
                    disabled={disabled}
                    onChange={(e) => set(i, { title: e.target.value })}
                    className={INPUT}
                  />
                  <textarea
                    aria-label={`${t.body} ${t.article(i + 1)}`}
                    value={a.body}
                    rows={3}
                    disabled={disabled}
                    onChange={(e) => set(i, { body: e.target.value })}
                    className={`${INPUT} resize-y`}
                  />
                  <p className={`text-[11px] font-bold text-right ${[...a.body.trim()].length > MAX_ARTICLE_BODY ? 'text-rose-500' : 'text-slate-400'}`}>
                    {[...a.body.trim()].length}/{MAX_ARTICLE_BODY}
                  </p>
                </>
              )}
              {err && <p className="text-xs font-bold text-rose-500">{err}</p>}
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        disabled={disabled || full}
        onClick={() => onChange([...articles, { title: '', body: '', locked: false }])}
        className="flex items-center gap-1.5 px-3 py-2 text-xs font-extrabold text-blue-600 dark:text-blue-400 border border-dashed border-blue-300 dark:border-blue-900/50 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" aria-hidden />
        {t.add}
      </button>
      {full && <p className="text-[11px] font-bold text-slate-400">{t.full}</p>}
    </div>
  );
}
