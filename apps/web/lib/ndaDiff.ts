// A new NDA version against the one a freelancer signed, article by article (spec 2026-10-20-dot1 D17).
import type { NdaArticle, NdaTerms } from './jobs';

export interface NdaArticleDiff {
  kind: 'added' | 'removed' | 'changed' | 'same';
  title: string;
  old?: string;
  next?: string;
}

export type NdaDiff = { comparable: false } | { comparable: true; penalty?: [number, number]; articles: NdaArticleDiff[] };

const key = (a: NdaArticle) => a.title.trim().toLowerCase();

/**
 * Articles are matched by title, trimmed and case-insensitive; a repeated title is matched in order. The result
 * follows the new version, a removed article right after the kept one it followed. A PDF, or a version without
 * articles (nda-v1), cannot be compared.
 */
export function diffNda(old: NdaTerms, next: NdaTerms): NdaDiff {
  if (old.mode === 'file' || next.mode === 'file' || !old.articles?.length || !next.articles?.length) return { comparable: false };
  const unmatched = new Map<string, number[]>();
  old.articles.forEach((a, i) => unmatched.set(key(a), [...(unmatched.get(key(a)) ?? []), i]));
  const match = next.articles.map((a) => unmatched.get(key(a))?.shift());
  const kept = new Set(match);
  const articles: NdaArticleDiff[] = [];
  const removedFrom = (i: number) => {
    for (; i < old.articles.length && !kept.has(i); i++) articles.push({ kind: 'removed', title: old.articles[i].title, old: old.articles[i].body });
  };
  removedFrom(0);
  next.articles.forEach((a, n) => {
    const i = match[n];
    if (i === undefined) {
      articles.push({ kind: 'added', title: a.title, next: a.body });
      return;
    }
    const was = old.articles[i].body;
    articles.push(was === a.body ? { kind: 'same', title: a.title } : { kind: 'changed', title: a.title, old: was, next: a.body });
    removedFrom(i + 1);
  });
  return old.penalty_vnd === next.penalty_vnd
    ? { comparable: true, articles }
    : { comparable: true, penalty: [old.penalty_vnd, next.penalty_vnd], articles };
}
