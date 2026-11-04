import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from './api';
import {
  ADMIN_LIST_PRESETS,
  DashboardConflictError,
  columnLabel,
  currencyOf,
  datasetLabel,
  formatCell,
  isForbidden,
  queueSpecs,
  readQueues,
  userSearchSpecs,
  useUserSearch,
  saveDashboard,
  useAdminQueries,
  useUserNames,
  type QuerySpec,
  type ResultColumn,
} from './adminQuery';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), api: m.api }));

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children);
  };
}

const amount: ResultColumn = { key: 'amount', column: 'amount', type: 'number' };
const currency: ResultColumn = { key: 'currency', column: 'currency', type: 'text' };
const orders: QuerySpec = { dataset: 'orders', columns: ['currency', 'amount'] };
const nbsp = (s: string) => s.replace(/\s/g, ' ');

describe('formatCell', () => {
  it('VND from the row currency column', () => {
    const cols = [currency, amount];
    const row = ['VND', '150000'];
    expect(nbsp(formatCell(amount, '150000', { spec: orders, cols, row }, 'VN'))).toBe('150.000 ₫');
  });

  it('VND from a currency eq filter when the result has no currency column', () => {
    const spec: QuerySpec = { dataset: 'orders', measures: [{ agg: 'sum', column: 'amount' }], filters: [{ column: 'currency', op: 'eq', values: ['VND'] }] };
    const m0: ResultColumn = { key: 'm0', column: 'amount', agg: 'sum', type: 'number' };
    expect(nbsp(formatCell(m0, '2500000', { spec, cols: [m0], row: ['2500000'] }, 'VN'))).toBe('2.500.000 ₫');
  });

  it('VND from a single-value currency in filter', () => {
    const spec: QuerySpec = { dataset: 'orders', columns: ['amount'], filters: [{ column: 'currency', op: 'in', values: ['VND'] }] };
    expect(currencyOf(spec, [amount], ['1'])).toBe('VND');
    expect(nbsp(formatCell(amount, '1000', { spec, cols: [amount], row: ['1000'] }, 'VN'))).toBe('1.000 ₫');
  });

  it('AVAX wei is shown raw and marked demo', () => {
    const cols = [currency, amount];
    expect(formatCell(amount, '1000000000000000000', { spec: orders, cols, row: ['AVAX_WEI', '1000000000000000000'] }, 'VN'))
      .toBe('1000000000000000000 (demo)');
  });

  it('money with an unknown currency stays raw', () => {
    const spec: QuerySpec = { dataset: 'orders', columns: ['amount'] };
    expect(currencyOf(spec, [amount], ['5'])).toBeNull();
    expect(formatCell(amount, '123456', { spec, cols: [amount], row: ['123456'] }, 'VN')).toBe('123456');
  });

  it('_vnd columns are VND', () => {
    const c: ResultColumn = { key: 'price_vnd', column: 'price_vnd', type: 'number' };
    expect(nbsp(formatCell(c, '99000', { spec: { dataset: 'assets' }, cols: [c], row: ['99000'] }, 'VN'))).toBe('99.000 ₫');
  });

  it('null is a dash, bool is Có/Không, array drops the braces', () => {
    const ctx = { spec: { dataset: 'users' }, cols: [], row: [] };
    expect(formatCell({ key: 'x', type: 'text' }, null, ctx, 'VN')).toBe('—');
    expect(formatCell({ key: 'b', type: 'bool' }, 'true', ctx, 'VN')).toBe('Có');
    expect(formatCell({ key: 'b', type: 'bool' }, 'false', ctx, 'EN')).toBe('No');
    expect(formatCell({ key: 'roles', column: 'roles', type: 'array' }, '{CLIENT,FREELANCER}', ctx, 'VN')).toBe('CLIENT, FREELANCER');
  });

  it('time is the Vietnam wall clock as the server wrote it', () => {
    const ctx = { spec: { dataset: 'users' }, cols: [], row: [] };
    expect(formatCell({ key: 'created_at', column: 'created_at', type: 'time' }, '2026-11-04 15:35:12.123+07', ctx, 'VN')).toBe('04/11/2026 15:35');
    expect(formatCell({ key: 'deadline', column: 'deadline', type: 'time' }, '2026-11-30', ctx, 'VN')).toBe('30/11/2026');
    expect(formatCell({ key: 'd0', column: 'created_at', bucket: 'month', type: 'time' }, '2026-11-01 00:00:00+07', ctx, 'VN')).toBe('11/2026');
    expect(formatCell({ key: 'd0', column: 'created_at', bucket: 'day', type: 'time' }, '2026-11-02 00:00:00+07', ctx, 'VN')).toBe('02/11/2026');
  });

  it('a NULL jobs title is a confidential job', () => {
    const t: ResultColumn = { key: 'title', column: 'title', type: 'text' };
    expect(formatCell(t, null, { spec: { dataset: 'jobs' }, cols: [t], row: [null] }, 'VN')).toBe('Job bảo mật');
    expect(formatCell(t, null, { spec: { dataset: 'assets' }, cols: [t], row: [null] }, 'VN')).toBe('—');
  });
});

describe('labels', () => {
  it('known names are translated, unknown ones fall back to the name', () => {
    expect(datasetLabel('users', 'VN')).toBe('Người dùng');
    expect(datasetLabel('nope', 'VN')).toBe('nope');
    expect(columnLabel('users', 'created_at', 'EN')).toBe('Created');
    expect(columnLabel('users', 'mystery_col', 'VN')).toBe('mystery_col');
  });

  it('every preset column has a label', () => {
    for (const p of Object.values(ADMIN_LIST_PRESETS)) {
      for (const c of p.columns) expect(columnLabel(p.dataset, c, 'VN'), `${p.dataset}.${c}`).not.toBe(c);
    }
  });
});

describe('useAdminQueries', () => {
  it('sends three specs in one request', async () => {
    m.api.mockResolvedValue({ results: [{ data: { columns: [], rows: [], truncated: false } }, { data: null }, { error: { code: 'X', message: 'x' } }] });
    const specs: QuerySpec[] = [{ dataset: 'users' }, { dataset: 'jobs' }, { dataset: 'orders' }];
    const { result } = renderHook(() => useAdminQueries(specs), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.items).toHaveLength(3));
    expect(m.api).toHaveBeenCalledTimes(1);
    expect(m.api).toHaveBeenCalledWith('/admin/query', { method: 'POST', body: { queries: specs } });
  });

  it('splits more than 25 specs into batches of 25', async () => {
    m.api.mockImplementation(async (_p: string, o: { body: { queries: QuerySpec[] } }) => ({ results: o.body.queries.map(() => ({ data: { columns: [], rows: [], truncated: false } })) }));
    const specs: QuerySpec[] = Array.from({ length: 30 }, () => ({ dataset: 'users' }));
    const { result } = renderHook(() => useAdminQueries(specs), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.items).toHaveLength(30));
    expect(m.api).toHaveBeenCalledTimes(2);
  });
});

describe('useUserNames', () => {
  it('three ids are one request and come back as a map', async () => {
    const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
    m.api.mockResolvedValue({
      results: [{ data: { columns: [], truncated: false, rows: [[ids[0], 'An', 'an'], [ids[1], null, 'binh'], [ids[2], null, null]] } }],
    });
    const { result } = renderHook(() => useUserNames([...ids, ids[0], 'not-a-uuid']), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.size).toBe(2));
    expect(m.api).toHaveBeenCalledTimes(1);
    const q = m.api.mock.calls[0][1].body.queries;
    expect(q).toHaveLength(1);
    expect(q[0].filters[0]).toEqual({ column: 'id', op: 'in', values: ids });
    expect(result.current.get(ids[0])).toBe('An');
    expect(result.current.get(ids[1])).toBe('binh');
  });
});

describe('dashboards and errors', () => {
  it('a 409 on save is a DashboardConflictError', async () => {
    m.api.mockRejectedValue(new ApiError(409, 'DASHBOARD_CONFLICT', 'conflict'));
    await expect(saveDashboard({ id: 'd1', name: 'A', widgets: [], version: 2 })).rejects.toBeInstanceOf(DashboardConflictError);
    expect(m.api).toHaveBeenCalledWith('/admin/dashboards/d1', { method: 'PUT', body: { name: 'A', widgets: [], version: 2 } });
  });

  it('a new dashboard is a POST', async () => {
    m.api.mockResolvedValue({ id: 'n', name: 'A', widgets: [], version: 1, updated_at: '' });
    await saveDashboard({ name: 'A', widgets: [] });
    expect(m.api).toHaveBeenCalledWith('/admin/dashboards', { method: 'POST', body: { name: 'A', widgets: [] } });
  });

  it('isForbidden is true only for 403', () => {
    expect(isForbidden(new ApiError(403, 'FORBIDDEN', 'no'))).toBe(true);
    expect(isForbidden(new ApiError(401, 'UNAUTHORIZED', 'no'))).toBe(false);
    expect(isForbidden(new Error('x'))).toBe(false);
  });
});

describe('work queues', () => {
  it('TestReadQueues_CountsByKindAndOldestKyc', () => {
    const q = readQueues([
      { data: { columns: [], rows: [['7', '2026-11-01 08:30:00']], truncated: false } },
      { data: { columns: [], rows: [['order_dispute', '2'], ['system_dispute', '1'], ['violation', '4']], truncated: false } },
      { data: { columns: [], rows: [['order_dispute', '1'], ['violation', '2']], truncated: false } },
      { data: { columns: [], rows: [['5']], truncated: false } },
    ]);
    expect(q).toEqual({
      kyc: 7, oldestKyc: '2026-11-01 08:30:00', disputes: 3, violations: 4,
      overdue: 3, overdueDisputes: 1, overdueViolations: 2, disputedOrders: 5,
    });
  });

  it('TestReadQueues_FailedItemIsNullNotZero', () => {
    const q = readQueues([{ error: { code: 'FORBIDDEN', message: '' } }, { data: { columns: [], rows: [], truncated: false } }, {}, {}]);
    expect([q?.kyc, q?.oldestKyc, q?.disputes, q?.violations, q?.overdue]).toEqual([null, null, 0, 0, null]);
    expect(readQueues(undefined)).toBeNull();
  });

  it('TestQueueSpecs_SlaCutOffIsTheGivenNow', () => {
    const specs = queueSpecs('2026-11-04T10:00:00.000Z');
    expect(specs[2].filters?.[1]).toEqual({ column: 'sla_due_at', op: 'lt', values: ['2026-11-04T10:00:00.000Z'] });
    expect(specs.map((s) => s.dataset)).toEqual(['kyc_submissions', 'cases', 'cases', 'orders']);
  });
});

describe('user search', () => {
  it('TestUserSearchSpecs_IdShortAndText', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    expect(userSearchSpecs(` ${id} `)[0].filters).toEqual([{ column: 'id', op: 'eq', values: [id] }]);
    expect(userSearchSpecs('a')).toEqual([]);
    expect(userSearchSpecs('an').map((s) => s.filters?.[0].column)).toEqual(['email', 'username', 'display_name']);
  });

  it('TestUseUserSearch_MergesHitsById', async () => {
    m.api.mockResolvedValue({
      results: [
        { data: { columns: [], rows: [['u1', 'Lâm Khuê', 'khue', 'khue@prova.vn', 'false']], truncated: false } },
        { data: { columns: [], rows: [['u1', 'Lâm Khuê', 'khue', 'khue@prova.vn', 'false'], ['u2', null, 'khuong', 'k@x.vn', 'true']], truncated: false } },
        { data: { columns: [], rows: [], truncated: false } },
      ],
    });
    const { result } = renderHook(() => useUserSearch('khu'), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.hits).toHaveLength(2));
    expect(result.current.hits[1]).toEqual({ id: 'u2', name: 'khuong', email: 'k@x.vn', banned: true });
  });
});
