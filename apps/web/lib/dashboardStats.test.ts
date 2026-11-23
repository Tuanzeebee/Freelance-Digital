import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import {
  chartBuckets, csvCell, mergeRecent, rangeBounds, rangeQuery, useDashboardStats, useRangeKey,
  type BillingStats, type EscrowStats,
} from './dashboardStats';

const m = vi.hoisted(() => ({ api: vi.fn(), session: { accountId: 'A' } as { accountId: string } | null }));
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), api: m.api }));
vi.mock('./session', () => ({ useSession: () => m.session }));

afterEach(() => {
  cleanup();
  m.api.mockReset();
  m.session = { accountId: 'A' };
  vi.restoreAllMocks();
});

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children);
  };
}

describe('rangeBounds (Vietnam time)', () => {
  it('12 months start at 00:00 VN on the 1st, 11 months back', () => {
    const now = new Date('2026-11-23T03:00:00Z');
    expect(rangeBounds('12m', now)).toEqual({ from: new Date('2025-12-01T00:00:00+07:00'), to: now });
  });

  it('30 days use the VN calendar day: 17:30 UTC on 1 Nov is already 2 Nov', () => {
    const now = new Date('2026-11-01T17:30:00Z');
    expect(rangeBounds('30d', now).from).toEqual(new Date('2026-10-04T00:00:00+07:00'));
    expect(rangeBounds('90d', now).from).toEqual(new Date('2026-08-05T00:00:00+07:00'));
  });

  it('all has no lower bound and sends all=true, never from', () => {
    const q = rangeQuery('all', new Date('2026-11-23T03:00:00Z'), 500);
    expect(q).toContain('all=true');
    expect(q).toContain('limit=500');
    expect(q).not.toContain('from=');
  });
});

describe('chartBuckets', () => {
  const now = new Date('2026-11-23T03:00:00Z');

  it('fills every month of the range with 0 and marks the running month partial', () => {
    const { buckets, unit } = chartBuckets([{ month: '2026-03', spent: '1000' }, { month: '2026-03', paid_vnd: 500 }], ['spent', 'paid_vnd'], '12m', now);
    expect(unit).toBe('month');
    expect(buckets).toHaveLength(12);
    expect(buckets[0]).toEqual({ key: '2025-12', partial: false, values: [0, 0] });
    expect(buckets.find((b) => b.key === '2026-03')?.values).toEqual([1000, 500]);
    expect(buckets[11]).toMatchObject({ key: '2026-11', partial: true });
  });

  it('a 30-day range cuts its first month', () => {
    const { buckets } = chartBuckets([], ['spent'], '30d', now);
    expect(buckets.map((b) => [b.key, b.partial])).toEqual([['2026-10', true], ['2026-11', true]]);
  });

  it('all starts at the first month with data, and is empty without data', () => {
    expect(chartBuckets([{ month: '2026-09', spent: '1' }], ['spent'], 'all', now).buckets.map((b) => b.key)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(chartBuckets([], ['spent'], 'all', now).buckets).toEqual([]);
  });

  it('groups by year above 36 months', () => {
    const { buckets, unit } = chartBuckets([{ month: '2022-05', spent: '7' }, { month: '2023-01', spent: '3' }], ['spent'], 'all', now);
    expect(unit).toBe('year');
    expect(buckets.map((b) => [b.key, b.values[0], b.partial])).toEqual([
      ['2022', 7, true], ['2023', 3, false], ['2024', 0, false], ['2025', 0, false], ['2026', 0, true],
    ]);
  });
});

describe('mergeRecent', () => {
  const wei = '12345678901234567890123';
  const escrow = {
    recent: [
      { order_id: '1', order_code: 'A1', side: 'buyer', asset_id: 'x', currency: 'VND', amount: '150000', status: 'COMPLETED', at: '2026-11-02T00:00:00Z' },
      { order_id: '2', order_code: 'A2', side: 'buyer', asset_id: 'x', currency: 'AVAX_WEI', amount: wei, status: 'COMPLETED', at: '2026-11-03T00:00:00Z' },
      { order_id: '3', order_code: 'A3', side: 'seller', asset_id: 'x', currency: 'VND', amount: '138000', status: 'COMPLETED', at: '2026-11-04T00:00:00Z' },
    ],
  } as EscrowStats;
  const billing = { recent: [{ invoice_id: 'i', number: 'PV-1', plan_code: 'plus', rail: 'stripe', amount_vnd: 130000, paid_at: '2026-11-05T00:00:00+07:00' }] } as BillingStats;

  it('one side plus invoices, newest first; Stripe tagged', () => {
    const rows = mergeRecent('buyer', false, escrow, billing);
    expect(rows.map((r) => [r.type, r.reference, r.stripeTest])).toEqual([['plan_invoice', 'PV-1', true], ['asset_purchase', 'A1', false]]);
  });

  it('AVAX only for SANDBOX, kept as the exact string', () => {
    const rows = mergeRecent('buyer', true, escrow, undefined);
    expect(rows[0]).toMatchObject({ currency: 'AVAX_WEI', amount: wei });
  });
});

describe('useDashboardStats', () => {
  it('one endpoint failing leaves the other two resolved', async () => {
    m.api.mockImplementation((path: string) => (path.startsWith('/billing') ? Promise.reject(new Error('down')) : Promise.resolve({ as_of: 'x' })));
    const { result } = renderHook(() => useDashboardStats('12m'), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.billing.isError).toBe(true));
    expect(result.current.escrow.data).toEqual({ as_of: 'x' });
    expect(result.current.job.data).toEqual({ as_of: 'x' });
  });

  it('switching account while the old requests are in flight never shows the old numbers', async () => {
    const pending: ((v: unknown) => void)[] = [];
    m.api.mockImplementation(() => new Promise((res) => { pending.push(res); }));
    const { result, rerender } = renderHook(() => useDashboardStats('12m'), { wrapper: wrapper() });
    await waitFor(() => expect(pending).toHaveLength(3));
    m.session = { accountId: 'B' };
    rerender();
    await waitFor(() => expect(pending).toHaveLength(6));
    act(() => pending.slice(0, 3).forEach((r) => r({ as_of: 'A-data' })));
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.escrow.data).toBeUndefined();
    expect(result.current.job.data).toBeUndefined();
    act(() => pending.slice(3).forEach((r) => r({ as_of: 'B-data' })));
    await waitFor(() => expect(result.current.escrow.data).toEqual({ as_of: 'B-data' }));
  });

  it('signed out: nothing is fetched', () => {
    m.session = null;
    renderHook(() => useDashboardStats('12m'), { wrapper: wrapper() });
    expect(m.api).not.toHaveBeenCalled();
  });
});

describe('useRangeKey', () => {
  it('survives a throwing localStorage and still changes', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const { result } = renderHook(() => useRangeKey());
    expect(result.current[0]).toBe('12m');
    act(() => result.current[1]('30d'));
    expect(result.current[0]).toBe('30d');
  });
});

describe('CSV', () => {
  it('csvCell neutralises formulas and quotes', () => {
    expect(['=1+1', '+1', '-1', '@x', '\tx', '\rx'].map(csvCell)).toEqual(["'=1+1", "'+1", "'-1", "'@x", "'\tx", "\"'\rx\""]);
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell('PV-0001')).toBe('PV-0001');
  });

  it('buildCsv: VN date, plain-digit amount, no BOM', async () => {
    const { buildCsv } = await import('./dashboardStats');
    const csv = buildCsv([{ at: '2026-10-31T17:30:00Z', type: 'asset_purchase', reference: '=HACK()', amount: '150000', currency: 'VND', status: 'COMPLETED', stripeTest: false }]);
    expect(csv).toBe("date,type,reference,amount,currency,status\r\n2026-11-01 00:30,asset_purchase,'=HACK(),150000,VND,COMPLETED\r\n");
    expect(csv.charCodeAt(0)).not.toBe(0xfeff);
  });

  it('reportFileName marks partial exports and all-time ranges in VN days', async () => {
    const { reportFileName } = await import('./dashboardStats');
    expect(reportFileName('client', new Date('2025-11-30T17:00:00Z'), new Date('2026-11-23T03:00:00Z'), false)).toBe('prova-report-client-20251201-20261123.csv');
    expect(reportFileName('freelancer', undefined, new Date('2026-11-23T03:00:00Z'), true)).toBe('prova-report-freelancer-all-20261123-partial.csv');
  });

  it('downloadCsv prefixes the BOM and revokes the URL', async () => {
    const { downloadCsv } = await import('./dashboardStats');
    let blob: Blob | undefined;
    const create = vi.fn((b: Blob) => { blob = b; return 'blob:x'; });
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadCsv('a.csv', 'x\r\n');
    await new Promise((r) => setTimeout(r, 5));
    expect(create).toHaveBeenCalled();
    const bytes = await new Promise<Uint8Array>((res) => { const r = new FileReader(); r.onload = () => res(new Uint8Array(r.result as ArrayBuffer)); r.readAsArrayBuffer(blob!); });
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(blob!.type).toBe('text/csv;charset=utf-8');
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});
