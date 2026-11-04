import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import type { Dashboard, QuerySpec, Widget } from '../../../lib/adminQuery';
import AdminDashboardView, { OVERVIEW_TEMPLATE } from './AdminDashboardView';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

const kpi = (id: string, title: string): Widget => ({ id, title, viz: 'kpi', size: 1, query: { dataset: 'users', measures: [{ agg: 'count' }] } });
const board = (widgets: Widget[], version = 3): Dashboard => ({ id: 'd1', name: 'Vận hành', widgets, version, updated_at: '2026-11-04T00:00:00Z' });

function serve(opts: { dashboards: Dashboard[]; put?: 'ok' | 'conflict'; failQuery?: number }) {
  m.api.mockImplementation(async (path: string, o?: { method?: string; body?: { queries?: QuerySpec[]; name?: string; widgets?: Widget[]; version?: number } }) => {
    if (path === '/admin/query') {
      return { results: o!.body!.queries!.map((_q, i) => i === opts.failQuery
        ? { error: { code: 'VALIDATION_ERROR', message: 'unknown column "x"' } }
        : { data: { columns: [{ key: 'm0', agg: 'count', type: 'number' }], rows: [[String(10 + i)]], truncated: false } }) };
    }
    if (path === '/admin/dashboards' && !o?.method) return { dashboards: opts.dashboards };
    if (path === '/admin/dashboards' && o?.method === 'POST') return { id: 'd2', name: o.body!.name, widgets: o.body!.widgets, version: 1, updated_at: '' };
    if (path.startsWith('/admin/dashboards/') && o?.method === 'PUT') {
      if (opts.put === 'conflict') throw new ApiError(409, 'DASHBOARD_CONFLICT', 'conflict');
      return { ...board(o.body!.widgets!, (o.body!.version ?? 0) + 1), name: o.body!.name };
    }
    throw new Error(`unexpected ${o?.method ?? 'GET'} ${path}`);
  });
}

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><AdminDashboardView lang="VN" onEditWidget={() => {}} /></QueryClientProvider>);
}

const calls = (path: string, method?: string) => m.api.mock.calls.filter((c) => c[0] === path && c[1]?.method === method);

describe('OVERVIEW_TEMPLATE', () => {
  it('TestOverviewTemplate_EverySumAmount_IsFixedToVND', () => {
    const money = OVERVIEW_TEMPLATE.filter((w) => w.query.measures?.some((x) => ['sum', 'avg', 'min', 'max'].includes(x.agg) && x.column === 'amount'));
    expect(money.length).toBeGreaterThan(0);
    for (const w of money) expect(w.query.filters).toContainEqual({ column: 'currency', op: 'eq', values: ['VND'] });
    expect(OVERVIEW_TEMPLATE).toHaveLength(6);
  });
});

describe('AdminDashboardView', () => {
  it('TestDashboard_NoDashboard_ShowsTheTemplateInOneRequest', async () => {
    serve({ dashboards: [] });
    renderView();
    for (const w of OVERVIEW_TEMPLATE) expect(await screen.findByText(w.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu mẫu này thành dashboard' })).toBeTruthy();
    await waitFor(() => expect(calls('/admin/query', 'POST')).toHaveLength(1));
    expect(calls('/admin/query', 'POST')[0][1].body.queries).toHaveLength(6);
  });

  it('TestDashboard_OneWidgetError_OthersStillShow', async () => {
    serve({ dashboards: [board([kpi('a', 'Một'), kpi('b', 'Hai'), kpi('c', 'Ba')])], failQuery: 1 });
    renderView();
    const two = (await screen.findByText('Hai')).closest('[data-widget]') as HTMLElement;
    expect((await within(two).findByRole('alert')).textContent).toContain('unknown column');
    const one = screen.getByText('Một').closest('[data-widget]') as HTMLElement;
    expect(await within(one).findByText('10')).toBeTruthy();
    expect(within(one).queryByRole('alert')).toBeNull();
  });

  it('TestDashboard_EditMoveDownThenSave_SendsTheNewOrderAndVersion', async () => {
    serve({ dashboards: [board([kpi('a', 'Một'), kpi('b', 'Hai')])], put: 'ok' });
    renderView();
    await screen.findByText('Một');
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển Một xuống' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(calls('/admin/dashboards/d1', 'PUT')).toHaveLength(1));
    const body = calls('/admin/dashboards/d1', 'PUT')[0][1].body;
    expect(body.widgets.map((w: Widget) => w.id)).toEqual(['b', 'a']);
    expect(body.version).toBe(3);
  });

  it('TestDashboard_SaveConflict_ReloadOrSaveAsNew', async () => {
    serve({ dashboards: [board([kpi('a', 'Một'), kpi('b', 'Hai')])], put: 'conflict' });
    renderView();
    await screen.findByText('Một');
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển Một xuống' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    const dialog = await screen.findByRole('dialog', { name: /Có admin khác vừa sửa dashboard này/ });
    expect(within(dialog).queryByRole('button', { name: /Ghi đè/ })).toBeNull();
    const gets = calls('/admin/dashboards', undefined).length;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tải lại' }));
    await waitFor(() => expect(calls('/admin/dashboards', undefined).length).toBeGreaterThan(gets));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Lưu thành dashboard mới' }));
    await waitFor(() => expect(calls('/admin/dashboards', 'POST')).toHaveLength(1));
    expect(calls('/admin/dashboards', 'POST')[0][1].body.name).toBe('Vận hành (bản của tôi)');
  });

  it('TestDashboard_SwitchDashboard_NeverShowsTheOtherDashboardsResults', async () => {
    const zeta: Widget = { ...kpi('z', 'Zeta'), query: { dataset: 'jobs', measures: [{ agg: 'count' }] } };
    const d2: Dashboard = { id: 'd2', name: 'Khác', widgets: [zeta], version: 1, updated_at: '' };
    let calls = 0;
    let release: () => void = () => {};
    m.api.mockImplementation(async (path: string, o?: { body?: { queries?: QuerySpec[] } }) => {
      if (path === '/admin/dashboards') return { dashboards: [board([kpi('a', 'Một')]), d2] };
      const mine = ++calls;
      if (mine > 1) await new Promise<void>((r) => { release = r; });
      return { results: o!.body!.queries!.map(() => ({ data: { columns: [{ key: 'm0', agg: 'count', type: 'number' }], rows: [[mine === 1 ? '111' : '222']], truncated: false } })) };
    });
    renderView();
    expect(await screen.findByText('111')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'Dashboard' }), { target: { value: 'd2' } });
    const card = (await screen.findByText('Zeta')).closest('[data-widget]') as HTMLElement;
    expect(within(card).queryByText('111')).toBeNull();
    release();
    expect(await within(card).findByText('222')).toBeTruthy();
  });

  it('TestDashboard_EditQueryWithUnsavedChanges_IsBlocked', async () => {
    serve({ dashboards: [board([kpi('a', 'Một'), kpi('b', 'Hai')])] });
    const onEditWidget = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><AdminDashboardView lang="VN" onEditWidget={onEditWidget} /></QueryClientProvider>);
    await screen.findByText('Một');
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sửa truy vấn Một' }));
    expect(onEditWidget).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển Một xuống' }));
    const edit = screen.getByRole('button', { name: 'Sửa truy vấn Một' }) as HTMLButtonElement;
    expect(edit.disabled).toBe(true);
  });

  it('TestDashboard_UnsavedEdits_AreReportedAndGuardThePage', async () => {
    serve({ dashboards: [board([kpi('a', 'Một'), kpi('b', 'Hai')])] });
    const onUnsavedChange = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><AdminDashboardView lang="VN" onEditWidget={() => {}} onUnsavedChange={onUnsavedChange} /></QueryClientProvider>);
    await screen.findByText('Một');
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    const unload = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(unload()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Chuyển Một xuống' }));
    expect(onUnsavedChange).toHaveBeenLastCalledWith(true);
    expect(unload()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(onUnsavedChange).toHaveBeenLastCalledWith(false);
    expect(unload()).toBe(false);
  });
});
