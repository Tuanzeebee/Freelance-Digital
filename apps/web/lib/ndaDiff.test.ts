import { describe, expect, it } from 'vitest';

import type { NdaArticle, NdaTerms } from './jobs';
import { diffNda } from './ndaDiff';

const art = (title: string, body: string): NdaArticle => ({ title, body, locked: false });
const terms = (articles: NdaArticle[], over: Partial<NdaTerms> = {}): NdaTerms => ({
  version: 1, current: false, mode: 'template', template: 'general-v2', text: '', articles, file: null, penalty_vnd: 10_000_000,
  nda_hash: '', confirmed_at: null, accepted: false, signed_versions: [1], ...over,
});

// spec 2026-10-20-dot1 D17
describe('diffNda', () => {
  it('article 1 edited, article 2 dropped, article 3 added -> changed, removed, added', () => {
    const old = terms([art('Điều 1. Bảo mật', 'Giữ bí mật.'), art('Điều 2. Thời hạn', 'Hai năm.')]);
    const next = terms([art('Điều 1. Bảo mật', 'Giữ bí mật tuyệt đối.'), art('Điều 3. Bàn giao', 'Xoá tài liệu.')]);
    expect(diffNda(old, next)).toEqual({
      comparable: true,
      articles: [
        { kind: 'changed', title: 'Điều 1. Bảo mật', old: 'Giữ bí mật.', next: 'Giữ bí mật tuyệt đối.' },
        { kind: 'removed', title: 'Điều 2. Thời hạn', old: 'Hai năm.' },
        { kind: 'added', title: 'Điều 3. Bàn giao', next: 'Xoá tài liệu.' },
      ],
    });
  });

  it('matches titles trimmed and case-insensitively', () => {
    const d = diffNda(terms([art('Điều 1. Bảo mật', 'Giữ bí mật.')]), terms([art('  điều 1. BẢO MẬT ', 'Giữ bí mật.')]));
    expect(d).toEqual({ comparable: true, articles: [{ kind: 'same', title: '  điều 1. BẢO MẬT ' }] });
  });

  it('matches two articles with the same title in order', () => {
    const d = diffNda(terms([art('Phụ lục', 'A'), art('Phụ lục', 'B')]), terms([art('Phụ lục', 'A'), art('Phụ lục', 'C')]));
    expect(d.comparable && d.articles.map((a) => [a.kind, a.old, a.next])).toEqual([
      ['same', undefined, undefined],
      ['changed', 'B', 'C'],
    ]);
  });

  it('an article added in the middle stays in the middle', () => {
    const d = diffNda(terms([art('A', '1'), art('B', '2')]), terms([art('A', '1'), art('X', '9'), art('B', '2')]));
    expect(d.comparable && d.articles.map((a) => `${a.kind} ${a.title}`)).toEqual(['same A', 'added X', 'same B']);
  });

  it('has a penalty only when it changed', () => {
    const a = [art('A', '1')];
    expect(diffNda(terms(a), terms(a, { penalty_vnd: 20_000_000 }))).toMatchObject({ comparable: true, penalty: [10_000_000, 20_000_000] });
    expect('penalty' in diffNda(terms(a), terms(a))).toBe(false);
  });

  it('a PDF or an NDA without articles (nda-v1) cannot be compared', () => {
    const a = [art('A', '1')];
    expect(diffNda(terms(a), terms([], { mode: 'file' }))).toEqual({ comparable: false });
    expect(diffNda(terms([], { mode: 'file' }), terms(a))).toEqual({ comparable: false });
    expect(diffNda(terms([], { template: 'nda-v1' }), terms(a))).toEqual({ comparable: false });
    expect(diffNda(terms(a), terms([]))).toEqual({ comparable: false });
  });
});
