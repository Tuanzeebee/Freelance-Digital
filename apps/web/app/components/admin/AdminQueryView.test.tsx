import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Dashboard, QuerySpec, Widget } from '../../../lib/adminQuery';
import AdminQueryView from './AdminQueryView';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

const A: Widget = { id: 'a', title: 'Tổng user', viz: 'kpi', size: 1, query: { dataset: 'users', measures: [{ agg: 'count' }] } };
const D1: Dashboard = { id: 'd1', name: 'Vận hành', widgets: [A], version: 2, updated_at: '' };

function serve(answer: (q: QuerySpec) => unknown) {
  m.api.mockImplementation(async (path: string, o?: { method?: string; body: { queries: QuerySpec[]; widgets: Widget[] } }) => {
    if (path === '/admin/datasets') return { datasets: [{ name: 'jobs', columns: [{ name: 'id', type: 'id' }, { name: 'status', type: 'text' }] }] };
    if (path === '/admin/dashboards' && !o?.method) return { dashboards: [D1] };
    if (path === '/admin/dashboards/d1' && o?.method === 'PUT') return { ...D1, widgets: o.body.widgets, version: 3 };
    return { results: o!.body.queries.map(answer) };
  });
}

function renderView(props: Partial<React.ComponentProps<typeof AdminQueryView>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><AdminQueryView lang="VN" {...props} /></QueryClientProvider>);
}

const rows = () => ({ data: { columns: [{ key: 'status', column: 'status', type: 'text' }], rows: [['open']], truncated: false } });

const queryCalls = () => m.api.mock.calls.filter((c) => c[0] === '/admin/query');

describe('AdminQueryView', () => {
  it('TestAdminQuery_PickDataset_RunsAfterDebounceAndShowsRows', async () => {
    serve(() => ({ data: { columns: [{ key: 'status', column: 'status', type: 'text' }], rows: [['open']], truncated: false } }));
    renderView();
    fireEvent.change(await screen.findByRole('combobox', { name: 'Dữ liệu' }), { target: { value: 'jobs' } });
    expect(queryCalls()).toHaveLength(0);
    expect(await screen.findByText('open', {}, { timeout: 2000 })).toBeTruthy();
    expect(queryCalls()).toHaveLength(1);
    expect(queryCalls()[0][1].body.queries).toEqual([{ dataset: 'jobs' }]);
  });

  it('TestAdminQuery_QueryError_ShownUnderTheBuilder', async () => {
    serve(() => ({ error: { code: 'QUERY_TIMEOUT', message: 'query took too long' } }));
    renderView();
    fireEvent.change(await screen.findByRole('combobox', { name: 'Dữ liệu' }), { target: { value: 'jobs' } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('query took too long'), { timeout: 2000 });
  });

  it('TestAdminQuery_SaveToDashboard_AppendsAWidgetWithTheVersion', async () => {
    serve(rows);
    const onSaved = vi.fn();
    renderView({ onSaved });
    fireEvent.change(await screen.findByRole('combobox', { name: 'Dữ liệu' }), { target: { value: 'jobs' } });
    await screen.findByText('open', {}, { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu vào dashboard' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: 'Vận hành' });
    fireEvent.change(within(dialog).getByLabelText('Tên widget'), { target: { value: 'Danh sách job' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('d1'));
    const put = m.api.mock.calls.find((c) => c[0] === '/admin/dashboards/d1')![1].body;
    expect(put.version).toBe(2);
    expect(put.widgets).toHaveLength(2);
    expect(put.widgets[1]).toMatchObject({ title: 'Danh sách job', viz: 'table', query: { dataset: 'jobs' } });
  });

  it('TestAdminQuery_EditWidget_ReplacesItInPlace', async () => {
    serve(() => ({ data: { columns: [{ key: 'm0', agg: 'count', type: 'number' }], rows: [['5']], truncated: false } }));
    const onSaved = vi.fn();
    const spec: QuerySpec = { dataset: 'jobs', measures: [{ agg: 'count' }] };
    renderView({ onSaved, initial: { spec, target: { dashboardId: 'd1', widget: A } } });
    await screen.findByText('5', {}, { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu vào dashboard' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: 'Vận hành' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cập nhật widget' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('d1'));
    const put = m.api.mock.calls.find((c) => c[0] === '/admin/dashboards/d1')![1].body;
    expect(put.widgets).toEqual([{ ...A, query: spec }]);
  });

  it('TestAdminQuery_NewSpecRunning_DoesNotShowTheOldAnswer', async () => {
    let calls = 0;
    m.api.mockImplementation(async (path: string, o?: { body: { queries: QuerySpec[] } }) => {
      if (path === '/admin/datasets') return { datasets: [{ name: 'jobs', columns: [{ name: 'id', type: 'id' }, { name: 'status', type: 'text' }] }] };
      if (path === '/admin/dashboards') return { dashboards: [] };
      const mine = ++calls;
      if (mine > 1) await new Promise(() => {});
      return { results: o!.body.queries.map(() => ({ data: { columns: [{ key: 'm0', agg: 'count', type: 'number' }], rows: [['777']], truncated: false } })) };
    });
    renderView({ initial: { spec: { dataset: 'jobs', measures: [{ agg: 'count' }] } } });
    await screen.findByText('777', {}, { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'Đếm số dòng' }));
    await waitFor(() => expect(calls).toBe(2), { timeout: 2000 });
    expect(screen.queryByText('777')).toBeNull();
  });
});
