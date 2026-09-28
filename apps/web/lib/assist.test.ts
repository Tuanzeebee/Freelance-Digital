import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AssistInput, draftDescription, recommendPrice, suggestTags } from './assist';

const base: AssistInput = { lang: 'VN', title: 'Dashboard quản trị kho hàng Next.js', asset_type: 'template_web', category: 'dashboard-admin', tags: [] };
const run = async <T,>(p: Promise<T>) => {
  await vi.runAllTimersAsync();
  return p;
};

describe('assist (mock)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('suggests tags from title keywords and skips ones already chosen', async () => {
    const tags = await run(suggestTags({ ...base, tags: ['react'] }));
    expect(tags).toEqual(expect.arrayContaining(['nextjs', 'dashboard', 'admin']));
    expect(tags).not.toContain('react');
  });

  it('drafts a description that uses the title', async () => {
    expect(await run(draftDescription(base))).toMatch(/^Dashboard quản trị kho hàng Next\.js là template web/);
  });

  it('returns ordered tiers rounded to 10.000 ₫ and reacts to inputs', async () => {
    const r = await run(recommendPrice(base));
    const [eco, rec, pre] = r.tiers.map((x) => x.vnd);
    expect(eco).toBeLessThan(rec);
    expect(rec).toBeLessThan(pre);
    r.tiers.forEach((x) => expect(x.vnd % 10_000).toBe(0));
    const extended = await run(recommendPrice({ ...base, license: 'extended', tags: ['nextjs', 'react', 'tailwindcss'] }));
    expect(extended.tiers[1].vnd).toBeGreaterThan(rec);
    expect(extended.confidence).toBeGreaterThan(r.confidence);
  });
});
