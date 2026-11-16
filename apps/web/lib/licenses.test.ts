import { describe, expect, it } from 'vitest';

import {
  blankDrafts, cheapestTier, draftError, draftsFromAsset, draftsToInput, offeredLicenses, projectNameError, slotLabel,
} from './licenses';

describe('slotLabel', () => {
  it('names ADR-050 D3 bands', () => {
    expect([1, 2, 3, 4, 5, 6, 10].map((n) => slotLabel('VN', n))).toEqual([
      'Độc quyền', 'Rất khan hiếm', 'Rất khan hiếm', 'Giới hạn', 'Giới hạn', 'Số lượng giới hạn', 'Số lượng giới hạn',
    ]);
  });
});

describe('drafts', () => {
  const three = () => {
    const d = blankDrafts();
    d.personal = { ...d.personal, on: true, price_vnd: '250.000', price_avax: '0.01' };
    d.commercial = { ...d.commercial, on: true, price_vnd: '625000', price_avax: '0.025', attribution: true };
    d.extended = { ...d.extended, on: true, price_vnd: '2500000', price_avax: '0.1', slots: 3 };
    return d;
  };

  it('needs at least one license', () => {
    expect(draftError('EN', blankDrafts())).toMatch(/at least one/);
  });

  it('builds the PATCH payload in tier order', () => {
    const d = three();
    expect(draftError('EN', d)).toBeNull();
    expect(draftsToInput(d)).toEqual([
      { tier: 'personal', price_vnd: 250000, price_avax_wei: '10000000000000000' },
      { tier: 'commercial', price_vnd: 625000, price_avax_wei: '25000000000000000', attribution_required: true },
      { tier: 'extended', price_vnd: 2500000, price_avax_wei: '100000000000000000', slots: 3 },
    ]);
    expect(cheapestTier(d)).toBe('personal');
  });

  it('requires the prior-license declaration for an exclusive license', () => {
    const d = three();
    d.extended = { ...d.extended, slots: 1 };
    expect(draftError('EN', d)).toMatch(/declare/);
    d.extended.prior = 'some';
    expect(draftError('EN', d)).toMatch(/describe/i);
    d.extended.note = '  2 Personal elsewhere ';
    expect(draftError('EN', d)).toBeNull();
    expect(draftsToInput(d)[2]).toEqual({ tier: 'extended', price_vnd: 2500000, price_avax_wei: '100000000000000000',
      slots: 1, prior_licenses: 'some', prior_licenses_note: '2 Personal elsewhere' });
  });

  it('rejects bad prices and slots', () => {
    const d = three();
    d.commercial.price_vnd = '0';
    expect(draftError('EN', d)).toMatch(/VND price for Commercial/);
    const e = three();
    e.extended.slots = 11;
    expect(draftError('EN', e)).toMatch(/1 to 10/);
  });

  it('reads a legacy asset as its single license', () => {
    const d = draftsFromAsset({ license: 'commercial', price_vnd: 300000, price_avax_wei: '20000000000000000' });
    expect(d.commercial).toMatchObject({ on: true, price_vnd: '300000', price_avax: '0.02' });
    expect(d.personal.on).toBe(false);
    expect(offeredLicenses({ license: 'commercial', price_vnd: 300000, price_avax_wei: '1' })).toHaveLength(1);
    expect(offeredLicenses({ license: 'commercial', price_vnd: null, price_avax_wei: null })).toHaveLength(0);
  });
});

describe('projectNameError', () => {
  it('requires a name for Commercial only', () => {
    expect(projectNameError('EN', 'commercial', '  ')).toMatch(/Name the product/);
    expect(projectNameError('EN', 'commercial', 'Shop A')).toBeNull();
    expect(projectNameError('EN', 'extended', '')).toBeNull();
    expect(projectNameError('EN', 'extended', 'x'.repeat(121))).toMatch(/120/);
  });
});

describe('sanitizeDrafts', async () => {
  const { sanitizeDrafts } = await import('./licenses');
  it('keeps valid fields and drops the rest', () => {
    const d = sanitizeDrafts({ personal: { on: true, price_vnd: '1000', slots: 99, prior: 'maybe' }, extended: 'x' });
    expect(d.personal).toEqual({ on: true, price_vnd: '1000', price_avax: '', slots: 3, attribution: false, prior: '', note: '' });
    expect(d.extended.on).toBe(false);
    expect(sanitizeDrafts(null).commercial.on).toBe(false);
  });
});
