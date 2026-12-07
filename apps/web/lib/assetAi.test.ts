import { describe, expect, it } from 'vitest';

import { applyAssetPicks, buildAssetRows, parseAssetAiOutput, type AssetAiForm, type AssetPick } from './assetAi';
import { blankDrafts } from './licenses';

const f = <T,>(value: T | null, status = 'found', reason = '') => ({ value, status, reason });
const reply = (over: Record<string, unknown> = {}) => JSON.stringify({
  title: f('Inventory admin kit'),
  description: f('Next.js dashboard for stock and orders.', 'inferred'),
  category: { ...f('dashboard-admin', 'inferred'), new_name: null },
  asset_type: f('source_code', 'inferred'),
  tags: f(['nextjs', 'Admin Panel']),
  license: f(null, 'unclear', 'README states no license'),
  suggested_price_vnd: f(null, 'unclear'),
  reference_price_vnd: { value: 1_500_000, low: 900_000, high: 2_400_000, source: 'baseline' },
  missing: ['license', 'suggested_price_vnd'],
  ...over,
});
const SLUGS = ['web-app', 'dashboard-admin', 'landing-page', 'other'];
const blank = (): AssetAiForm => ({
  title: '', description: '', category: '', customCategory: '', asset_type: 'source_code', tags: [], licenses: blankDrafts(),
});
const pick = (rows: ReturnType<typeof buildAssetRows>, over: Partial<Record<string, Partial<AssetPick>>> = {}): AssetPick[] =>
  rows.map((r) => ({ key: r.key, value: r.value, checked: r.value !== null, replace: false, ...over[r.key] }));

describe('parseAssetAiOutput', () => {
  it('accepts a full reply, with or without reference_price_vnd and new_name', () => {
    expect(parseAssetAiOutput(reply())?.title.value).toBe('Inventory admin kit');
    expect(parseAssetAiOutput(reply({ reference_price_vnd: undefined }))).not.toBeNull();
    expect(parseAssetAiOutput(reply({ reference_price_vnd: null }))).not.toBeNull();
    expect(parseAssetAiOutput(reply({ category: f('web-app') }))?.category.new_name ?? null).toBeNull();
  });

  it('rejects bad JSON, an unknown enum or a wrong value type', () => {
    expect(parseAssetAiOutput('{oops')).toBeNull();
    expect(parseAssetAiOutput(reply({ asset_type: f('game') }))).toBeNull();
    expect(parseAssetAiOutput(reply({ license: f('forever') }))).toBeNull();
    expect(parseAssetAiOutput(reply({ tags: f('nextjs') }))).toBeNull();
    expect(parseAssetAiOutput(reply({ title: f('x', 'maybe') }))).toBeNull();
    expect(parseAssetAiOutput(reply({ missing: 'license' }))).toBeNull();
  });
});

describe('buildAssetRows', () => {
  it('has a license row only when the bundle stated the tier, with the price only when stated too', () => {
    const lic = (over: Record<string, unknown>) => buildAssetRows(parseAssetAiOutput(reply(over))!, SLUGS).find((r) => r.key === 'license')?.value;
    expect(lic({})).toBeNull();
    expect(lic({ license: f('commercial'), suggested_price_vnd: f(2_000_000) })).toEqual({ tier: 'commercial', vnd: 2_000_000 });
    expect(lic({ license: f('commercial') })).toEqual({ tier: 'commercial', vnd: null });
    expect(lic({ suggested_price_vnd: f(2_000_000) })).toBeNull();
    expect(lic({ license: f('commercial', 'inferred'), suggested_price_vnd: f(2_000_000) })).toBeNull();
  });

  it('treats a category the server does not list as nothing to apply', () => {
    const rows = buildAssetRows(parseAssetAiOutput(reply({ category: f('smart-contract') }))!, SLUGS);
    expect(rows.find((r) => r.key === 'category')?.value).toBeNull();
  });
});

describe('applyAssetPicks', () => {
  it('fills the empty form with the ticked rows', () => {
    const rows = buildAssetRows(parseAssetAiOutput(reply())!, SLUGS);
    const p = applyAssetPicks(pick(rows), blank());
    expect(p).toMatchObject({
      title: 'Inventory admin kit', description: 'Next.js dashboard for stock and orders.',
      category: 'dashboard-admin', customCategory: '', asset_type: 'source_code', tags: ['nextjs', 'admin-panel'],
    });
    expect(p.licenses).toBeUndefined();
  });

  it('sets other + the AI name for a new category', () => {
    const rows = buildAssetRows(parseAssetAiOutput(reply({ category: { ...f('other'), new_name: 'Chatbot AI' } }))!, SLUGS);
    expect(applyAssetPicks(pick(rows), blank())).toMatchObject({ category: 'other', customCategory: 'Chatbot AI' });
  });

  it('clears a typed category when a listed one is applied', () => {
    const rows = buildAssetRows(parseAssetAiOutput(reply())!, SLUGS);
    const form = { ...blank(), category: 'other', customCategory: 'Old name' };
    expect(applyAssetPicks(pick(rows, { category: { replace: true } }), form)).toMatchObject({ category: 'dashboard-admin', customCategory: '' });
  });

  it('keeps a filled field unless Replace is chosen', () => {
    const rows = buildAssetRows(parseAssetAiOutput(reply())!, SLUGS);
    const form = { ...blank(), title: 'My own title', category: 'web-app' };
    const keep = applyAssetPicks(pick(rows), form);
    expect(keep.title).toBeUndefined();
    expect(keep.category).toBeUndefined();
    expect(applyAssetPicks(pick(rows, { title: { replace: true } }), form).title).toBe('Inventory admin kit');
  });

  it('applies nothing for an unticked row', () => {
    const rows = buildAssetRows(parseAssetAiOutput(reply())!, SLUGS);
    expect(applyAssetPicks(pick(rows, { title: { checked: false } }), blank()).title).toBeUndefined();
  });

  it('merges tags with the form, deduped and at most 10', () => {
    const rows = buildAssetRows(parseAssetAiOutput(reply({ tags: f(['nextjs', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) }))!, SLUGS);
    const tags = applyAssetPicks(pick(rows), { ...blank(), tags: ['nextjs', 'react'] }).tags!;
    expect(tags.slice(0, 3)).toEqual(['nextjs', 'react', 'a']);
    expect(tags).toHaveLength(10);
    expect(new Set(tags).size).toBe(10);
  });

  it('turns the stated tier on with the stated price, never the reference price', () => {
    const out = parseAssetAiOutput(reply({ license: f('commercial'), suggested_price_vnd: f(2_000_000) }))!;
    const p = applyAssetPicks(pick(buildAssetRows(out, SLUGS)), blank());
    expect(p.licenses?.commercial).toMatchObject({ on: true, price_vnd: '2000000' });
    expect(p.licenses?.personal.on).toBe(false);
    const tierOnly = applyAssetPicks(pick(buildAssetRows(parseAssetAiOutput(reply({ license: f('personal') }))!, SLUGS)), blank());
    expect(tierOnly.licenses?.personal).toMatchObject({ on: true, price_vnd: '' });
    const none = applyAssetPicks(pick(buildAssetRows(parseAssetAiOutput(reply())!, SLUGS)), blank());
    expect(none.licenses).toBeUndefined();
  });

  it('keeps a tier the seller already turned on unless Replace is chosen', () => {
    const out = parseAssetAiOutput(reply({ license: f('commercial'), suggested_price_vnd: f(2_000_000) }))!;
    const form = blank();
    form.licenses.commercial = { ...form.licenses.commercial, on: true, price_vnd: '500000' };
    expect(applyAssetPicks(pick(buildAssetRows(out, SLUGS)), form).licenses).toBeUndefined();
    expect(applyAssetPicks(pick(buildAssetRows(out, SLUGS), { license: { replace: true } }), form).licenses?.commercial.price_vnd).toBe('2000000');
  });
});
