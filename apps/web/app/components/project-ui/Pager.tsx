import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const PAGE_SIZE = 7;

interface More {
  hasNextPage?: boolean;
  fetchNextPage: () => Promise<unknown>;
  isFetchingNextPage?: boolean;
}

/**
 * Numbered pages over a cursor-paged list: `items` are the rows loaded so far, and "next" on the last
 * loaded page fetches the next server page first. A new `resetKey` (filters, tab) goes back to page 1.
 */
export function usePager<T>(items: T[], more: More, resetKey: string, size = PAGE_SIZE) {
  const [state, setState] = useState({ page: 0, key: resetKey });
  if (state.key !== resetKey) setState({ page: 0, key: resetKey });
  const loadedPages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(state.key === resetKey ? state.page : 0, loadedPages - 1);
  const go = (p: number) => setState({ page: p, key: resetKey });
  const next = async () => {
    if (page + 1 < loadedPages) return go(page + 1);
    if (!more.hasNextPage) return;
    await more.fetchNextPage();
    go(page + 1); // clamped back if that server page came back empty
  };
  return {
    page, loadedPages, go, next,
    pageItems: items.slice(page * size, page * size + size),
    hasNext: page + 1 < loadedPages || !!more.hasNextPage,
    loading: !!more.isFetchingNextPage,
  };
}

/** What the Pager draws: usePager's result, or a server-numbered list (page of total). */
export interface PagerState {
  page: number; // 0-based
  loadedPages: number;
  go: (page: number) => void;
  next: () => unknown;
  hasNext: boolean;
  loading?: boolean;
}

/** The page numbers to draw: all of them up to 7, else the first, the last and the current one ±1. */
export function pageSlots(page: number, count: number): (number | null)[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const keep = [...new Set([0, page - 1, page, page + 1, count - 1])].filter((i) => i >= 0 && i < count).sort((a, b) => a - b);
  return keep.flatMap((p, i) => (i > 0 && p - keep[i - 1] > 1 ? [null, p] : [p]));
}

/** Prev / page numbers / next. Nothing to page through: renders nothing. */
export function Pager({ pager, lang }: { pager: PagerState; lang: 'VN' | 'EN' }) {
  const { page, loadedPages, go, next, hasNext, loading } = pager;
  if (loadedPages <= 1 && !hasNext) return null;
  const vn = lang === 'VN';
  const btn = 'min-w-9 h-9 px-2 rounded-xl text-sm font-bold inline-flex items-center justify-center border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
  const idle = 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-cobalt hover:text-brand-cobalt';
  return (
    <nav aria-label={vn ? 'Phân trang' : 'Pagination'} className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
      <button type="button" className={`${btn} ${idle}`} disabled={page === 0} onClick={() => go(page - 1)} aria-label={vn ? 'Trang trước' : 'Previous page'}>
        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
      </button>
      {pageSlots(page, loadedPages).map((i, k) => i == null ? (
        <span key={`gap-${k}`} className="min-w-6 text-center text-sm text-slate-400" aria-hidden="true">…</span>
      ) : (
        <button key={i} type="button" onClick={() => go(i)} aria-current={i === page ? 'page' : undefined}
          className={`${btn} tabular-nums ${i === page ? 'bg-brand-cobalt border-brand-cobalt text-white' : idle}`}>
          {i + 1}
        </button>
      ))}
      <button type="button" className={`${btn} ${idle}`} disabled={!hasNext || loading} onClick={() => void next()} aria-label={vn ? 'Trang sau' : 'Next page'}>
        <ChevronRight className="w-4 h-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
