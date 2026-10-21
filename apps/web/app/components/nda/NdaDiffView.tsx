"use client";

import React from 'react';

import { formatVND } from '../../../lib/format';
import type { NdaDiff } from '../../../lib/ndaDiff';

const T = {
  VN: {
    none: 'Không so sánh từng điều được; hãy đọc lại toàn bộ',
    penalty: (a: string, b: string) => `Mức phạt: ${a} → ${b}`,
    kind: { added: 'Điều mới', removed: 'Đã bỏ', changed: 'Đã sửa', same: 'Giữ nguyên' },
    old: 'Bản bạn đã ký',
    next: 'Bản mới',
  },
  EN: {
    none: 'Cannot compare article by article; read the whole NDA again',
    penalty: (a: string, b: string) => `Penalty: ${a} → ${b}`,
    kind: { added: 'New article', removed: 'Removed', changed: 'Changed', same: 'Unchanged' },
    old: 'What you signed',
    next: 'New version',
  },
};

const BODY = 'text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words';

// A new NDA against the version the freelancer signed: added articles framed green, removed ones struck through,
// changed ones old above new.
export default function NdaDiffView({ lang, diff }: { lang: 'VN' | 'EN'; diff: NdaDiff }) {
  const t = T[lang];
  if (!diff.comparable) return <p className="text-xs font-bold text-amber-700 dark:text-amber-400">{t.none}</p>;
  return (
    <div className="space-y-3 text-left">
      {diff.penalty && (
        <p className="text-sm text-slate-900 dark:text-white">
          <strong className="font-extrabold">{t.penalty(formatVND(diff.penalty[0]), formatVND(diff.penalty[1]))}</strong>
        </p>
      )}
      <ul className="space-y-2">
        {diff.articles.map((a, i) => (
          <li
            key={i}
            className={`rounded-2xl border p-3 space-y-1.5 ${a.kind === 'added' ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20' : 'border-slate-200/60 dark:border-slate-800'}`}
          >
            <p className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-extrabold text-slate-900 dark:text-white ${a.kind === 'removed' ? 'line-through' : ''}`}>{a.title}</span>
              <span className="text-[10px] font-extrabold uppercase text-slate-400">{t.kind[a.kind]}</span>
            </p>
            {a.kind === 'removed' && <p className={`${BODY} line-through`}>{a.old}</p>}
            {a.kind === 'added' && <p className={BODY}>{a.next}</p>}
            {a.kind === 'changed' && (
              <div className="grid gap-2 md:grid-cols-2">
                <div>
                  <p className="text-[10px] font-extrabold text-slate-400">{t.old}</p>
                  <p className={`${BODY} line-through decoration-red-400`}>{a.old}</p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold text-emerald-600">{t.next}</p>
                  <p className={BODY}>{a.next}</p>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
