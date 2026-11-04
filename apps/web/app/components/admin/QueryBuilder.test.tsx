import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Dataset, QuerySpec } from '../../../lib/adminQuery';
import QueryBuilder, { defaultViz, runnable } from './QueryBuilder';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));

const JOBS: Dataset = {
  name: 'jobs',
  columns: [
    { name: 'id', type: 'id' }, { name: 'status', type: 'text' }, { name: 'budget_max_vnd', type: 'number' },
    { name: 'flagged', type: 'bool' }, { name: 'created_at', type: 'time' },
  ],
};
const ORDERS: Dataset = {
  name: 'orders',
  columns: [{ name: 'id', type: 'id' }, { name: 'currency', type: 'text' }, { name: 'amount', type: 'number' }, { name: 'status', type: 'text' }],
};

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

function setup(initial: QuerySpec) {
  m.api.mockResolvedValue({ datasets: [JOBS, ORDERS] });
  const specs: QuerySpec[] = [];
  function Harness() {
    const [s, setS] = useState(initial);
    return <QueryBuilder value={s} onChange={(n) => { specs.push(n); setS(n); }} lang="VN" />;
  }
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><Harness /></QueryClientProvider>);
  return { last: () => specs[specs.length - 1] };
}

const field = (name: string) => document.querySelector(`[data-field="${name}"]`) as HTMLElement;
const zone = (label: string) => screen.getByRole('group', { name: label });
const dt = () => ({ setData: vi.fn(), getData: vi.fn(() => ''), effectAllowed: 'copy', dropEffect: 'copy' });

function drag(name: string, zoneLabel: string) {
  const d = dt();
  fireEvent.dragStart(field(name), { dataTransfer: d });
  fireEvent.dragOver(zone(zoneLabel), { dataTransfer: d });
  fireEvent.drop(zone(zoneLabel), { dataTransfer: d });
}

function pick(label: string, target: string) {
  fireEvent.click(screen.getByRole('button', { name: `Thêm ${label}` }));
  fireEvent.click(screen.getByRole('menuitem', { name: target }));
}

describe('QueryBuilder', () => {
  it('TestQueryBuilder_DropStatusOnGroupBy_AddsADimension', async () => {
    const { last } = setup({ dataset: 'jobs' });
    await screen.findByText('Trạng thái');
    drag('status', 'Nhóm theo');
    expect(last().dimensions).toEqual([{ column: 'status' }]);
  });

  it('TestQueryBuilder_DragOver_OnlyAcceptsValidFields', async () => {
    setup({ dataset: 'jobs' });
    await screen.findByText('Trạng thái');
    const d = dt();
    fireEvent.dragStart(field('status'), { dataTransfer: d });
    // a text column can be measured (count_distinct), and grouped; the event is cancelled only for valid zones
    expect(fireEvent.dragOver(zone('Đo lường'), { dataTransfer: d })).toBe(false);
    fireEvent.dragStart(field('created_at'), { dataTransfer: d });
    expect(fireEvent.dragOver(zone('Nhóm theo'), { dataTransfer: d })).toBe(false);
    drag('status', 'Nhóm theo');
    // already grouped by status: the zone no longer takes it
    fireEvent.dragStart(field('status'), { dataTransfer: d });
    expect(fireEvent.dragOver(zone('Nhóm theo'), { dataTransfer: d })).toBe(true);
  });

  it('TestQueryBuilder_PickMeasureOnNumber_IsSum', async () => {
    const { last } = setup({ dataset: 'jobs' });
    await screen.findByText('Trạng thái');
    pick('Ngân sách đến (VND)', 'Đo lường');
    expect(last().measures).toEqual([{ agg: 'sum', column: 'budget_max_vnd' }]);
  });

  it('TestQueryBuilder_TextMeasure_HasNoSum', async () => {
    const { last } = setup({ dataset: 'jobs' });
    await screen.findByText('Trạng thái');
    pick('Trạng thái', 'Đo lường');
    expect(last().measures).toEqual([{ agg: 'count_distinct', column: 'status' }]);
    const agg = within(zone('Đo lường')).getByRole('combobox', { name: /Hàm gộp/ }) as HTMLSelectElement;
    expect(Array.from(agg.options).map((o) => o.value)).not.toContain('sum');
  });

  it('TestQueryBuilder_TimeDimension_DefaultsToMonth', async () => {
    const { last } = setup({ dataset: 'jobs' });
    await screen.findByText('Trạng thái');
    drag('created_at', 'Nhóm theo');
    expect(last().dimensions).toEqual([{ column: 'created_at', bucket: 'month' }]);
  });

  it('TestQueryBuilder_MoneyMeasure_AddsCurrencyGroup', async () => {
    const { last } = setup({ dataset: 'orders' });
    await screen.findByText('Số tiền');
    drag('amount', 'Đo lường');
    expect(last().measures).toEqual([{ agg: 'sum', column: 'amount' }]);
    expect(last().dimensions).toEqual([{ column: 'currency' }]);
    expect(screen.getByRole('status').textContent).toMatch(/Tiền tệ/);
  });

  it('TestQueryBuilder_CountRowsButton_AddsCount', async () => {
    const { last } = setup({ dataset: 'jobs' });
    await screen.findByText('Trạng thái');
    fireEvent.click(screen.getByRole('button', { name: 'Đếm số dòng' }));
    expect(last().measures).toEqual([{ agg: 'count' }]);
  });

  it('TestQueryBuilder_FilterBetween_SendsTwoDates', async () => {
    const { last } = setup({ dataset: 'jobs' });
    await screen.findByText('Trạng thái');
    pick('Ngày tạo', 'Lọc');
    fireEvent.change(screen.getByRole('combobox', { name: 'Toán tử' }), { target: { value: 'between' } });
    fireEvent.change(screen.getByLabelText('Từ'), { target: { value: '01112026' } });
    fireEvent.change(screen.getByLabelText('Đến'), { target: { value: '30112026' } });
    expect(last().filters).toEqual([{ column: 'created_at', op: 'between', values: ['2026-11-01', '2026-11-30'] }]);
  });

  it('TestQueryBuilder_RemoveChip_WithEnter', async () => {
    const { last } = setup({ dataset: 'jobs', dimensions: [{ column: 'status' }], measures: [{ agg: 'count' }] });
    await screen.findAllByText('Trạng thái');
    const remove = screen.getByRole('button', { name: 'Xoá Trạng thái' });
    remove.focus();
    fireEvent.keyDown(remove, { key: 'Enter' });
    expect(last().dimensions).toEqual([]);
  });

  it('TestQueryBuilder_ChangeDataset_ClearsTheSpec', async () => {
    const { last } = setup({ dataset: 'jobs', dimensions: [{ column: 'status' }], measures: [{ agg: 'count' }] });
    await screen.findAllByText('Trạng thái');
    fireEvent.change(screen.getByRole('combobox', { name: 'Dữ liệu' }), { target: { value: 'orders' } });
    expect(last()).toEqual({ dataset: 'orders' });
  });
});

describe('QueryBuilder limits', () => {
  it('TestQueryBuilder_Columns_CapAt30LikeTheServer', async () => {
    setup({ dataset: 'jobs', columns: Array.from({ length: 30 }, (_, i) => `c${i}`) });
    await screen.findByText('Trạng thái');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm Trạng thái' }));
    expect((screen.getByRole('menuitem', { name: 'Cột (chế độ bảng)' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('defaultViz and runnable', () => {
  it('TestDefaultViz_FourCases', () => {
    expect(defaultViz({ dataset: 'jobs', measures: [{ agg: 'count' }] }, JOBS)).toBe('kpi');
    expect(defaultViz({ dataset: 'jobs', dimensions: [{ column: 'created_at', bucket: 'month' }], measures: [{ agg: 'count' }] }, JOBS)).toBe('line');
    expect(defaultViz({ dataset: 'jobs', dimensions: [{ column: 'status' }], measures: [{ agg: 'count' }] }, JOBS)).toBe('bar');
    expect(defaultViz({ dataset: 'jobs', columns: ['status'] }, JOBS)).toBe('table');
  });

  it('TestRunnable_DropsTheInactivePartAndUnfinishedFilters', () => {
    expect(runnable({ dataset: 'jobs', columns: ['status'], dimensions: [{ column: 'status' }], measures: [{ agg: 'count' }], filters: [
      { column: 'created_at', op: 'between', values: ['2026-11-01', ''] },
      { column: 'status', op: 'is_null' },
    ] })).toEqual({ dataset: 'jobs', dimensions: [{ column: 'status' }], measures: [{ agg: 'count' }], filters: [{ column: 'status', op: 'is_null' }] });
    expect(runnable({ dataset: 'jobs', columns: ['status'], dimensions: [{ column: 'status' }] })).toEqual({ dataset: 'jobs', columns: ['status'] });
    expect(runnable({ dataset: '' })).toBeNull();
  });

  it('TestRunnable_DropsASortKeyTheOutputNoLongerHas', () => {
    const agg = { dataset: 'jobs', dimensions: [{ column: 'status' }], measures: [{ agg: 'count' as const }] };
    expect(runnable({ ...agg, sort: [{ key: 'd1' }] })?.sort).toBeUndefined();
    expect(runnable({ ...agg, sort: [{ key: 'm0', desc: true }] })?.sort).toEqual([{ key: 'm0', desc: true }]);
    expect(runnable({ dataset: 'jobs', columns: ['id'], sort: [{ key: 'status' }] })?.sort).toBeUndefined();
    expect(runnable({ dataset: 'jobs', sort: [{ key: 'status' }] })?.sort).toEqual([{ key: 'status' }]);
  });
});
