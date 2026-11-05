import { afterEach, describe, expect, it } from 'vitest';

import { assetDraftKey, clearAssetDraft, loadAssetDraft, sameBundle, saveAssetDraft } from './assetDraft';

const base = { title: '', tags: [] as string[], license: 'commercial', price_vnd: '' };

describe('assetDraft (upload form kept in this browser until the asset is listed)', () => {
  afterEach(() => localStorage.clear());

  it('keys drafts per account and per parent asset', () => {
    expect(assetDraftKey('acc-1')).toBe('prova_asset_draft:acc-1:new');
    expect(assetDraftKey('acc-1', 'p9')).toBe('prova_asset_draft:acc-1:p9');
  });

  it('round-trips the form and the uploaded asset id, filling missing fields from base', () => {
    const key = assetDraftKey('acc-1');
    const older: Partial<typeof base> = { title: 'Dashboard', tags: ['next.js'] };
    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: 'a1', form: older as typeof base });
    const d = loadAssetDraft(key, base);
    expect(d?.assetId).toBe('a1');
    expect(d?.form).toEqual({ ...base, title: 'Dashboard', tags: ['next.js'] });
  });

  it('ignores corrupt, wrongly typed and month-old drafts', () => {
    const key = assetDraftKey('acc-1');
    localStorage.setItem(key, '{not json');
    expect(loadAssetDraft(key, base)).toBeNull();

    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: 42 as unknown as string, form: { ...base, tags: 'x' as unknown as string[], title: 7 as unknown as string } });
    const d = loadAssetDraft(key, base);
    expect(d?.assetId).toBeNull();
    expect(d?.form).toEqual(base);

    saveAssetDraft(key, { v: 1, savedAt: Date.now() - 29 * 60_000, assetId: null, form: base });
    expect(loadAssetDraft(key, base)).not.toBeNull();
    saveAssetDraft(key, { v: 1, savedAt: Date.now() - 31 * 60_000, assetId: null, form: base });
    expect(loadAssetDraft(key, base)).toBeNull();
  });

  it('keeps the uploaded bundle only with an asset and only when well-formed', () => {
    const key = assetDraftKey('acc-1');
    const bundle = { name: 'a.zip', size: 3, lastModified: 1, hash: 'h1' };
    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: 'a1', bundle, form: base });
    expect(loadAssetDraft(key, base)?.bundle).toEqual(bundle);
    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: null, bundle, form: base });
    expect(loadAssetDraft(key, base)?.bundle).toBeNull();
    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: 'a1', bundle: { ...bundle, size: '3' as unknown as number }, form: base });
    expect(loadAssetDraft(key, base)?.bundle).toBeNull();
  });

  it('keeps the asset a replacement is checked against, only alongside a current asset', () => {
    const key = assetDraftKey('acc-1');
    const previous = { assetId: 'a0', bundle: { name: 'old.zip', size: 3, lastModified: 1 } };
    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: 'a1', previous, form: base });
    expect(loadAssetDraft(key, base)?.previous).toEqual(previous);
    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: 'a1', previous: { assetId: 'a0', bundle: 'x' as never }, form: base });
    expect(loadAssetDraft(key, base)?.previous).toEqual({ assetId: 'a0', bundle: null });
    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: null, previous, form: base });
    expect(loadAssetDraft(key, base)?.previous).toBeNull();
  });

  it('matches a re-picked bundle by hash, or by name, size and mtime when unhashed (>100 MB)', () => {
    const a = { name: 'a.zip', size: 3, lastModified: 1, hash: 'h1' };
    expect(sameBundle(a, { ...a, name: 'renamed.zip', lastModified: 9 })).toBe(true);
    expect(sameBundle(a, { ...a, hash: 'h2' })).toBe(false);
    const big = { name: 'big.zip', size: 200 << 20, lastModified: 1 };
    expect(sameBundle(big, { ...big })).toBe(true);
    expect(sameBundle(big, { ...big, lastModified: 2 })).toBe(false);
  });

  it('clears a draft', () => {
    const key = assetDraftKey('acc-1');
    saveAssetDraft(key, { v: 1, savedAt: Date.now(), assetId: null, form: base });
    clearAssetDraft(key);
    expect(loadAssetDraft(key, base)).toBeNull();
  });
});
