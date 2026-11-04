import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { QueryResult } from '../../../lib/adminQuery';
import AdminChart from './AdminChart';
import { OVERVIEW_TEMPLATE } from './AdminDashboardView';

afterEach(cleanup);

const nbsp = (s: string | null) => (s ?? '').replace(/\s/g, ' ');

describe('AdminChart', () => {
  it('TestAdminChart_Kpi_ShowsTheFormattedNumberAndLabel', () => {
    const result: QueryResult = { columns: [{ key: 'm0', agg: 'count', type: 'number' }], rows: [['1284']], truncated: false };
    render(<AdminChart viz="kpi" result={result} spec={{ dataset: 'users', measures: [{ agg: 'count' }] }} lang="VN" />);
    expect(screen.getByText('1.284')).toBeTruthy();
    expect(screen.getByText('Số dòng')).toBeTruthy();
  });

  it('TestAdminChart_TemplateRevenue_IsVND', () => {
    const w = OVERVIEW_TEMPLATE.find((x) => x.query.measures?.some((m) => m.agg === 'sum' && m.column === 'amount'))!;
    const result: QueryResult = {
      columns: [{ key: 'd0', column: 'created_at', bucket: 'month', type: 'time' }, { key: 'm0', column: 'amount', agg: 'sum', type: 'number' }],
      rows: [['2026-09-01 00:00:00+07', '1000000'], ['2026-10-01 00:00:00+07', '2500000']],
      truncated: false,
    };
    render(<AdminChart viz={w.viz} result={result} spec={w.query} lang="VN" />);
    expect(nbsp(document.body.textContent)).toContain('2.500.000 ₫');
  });

  it('TestAdminChart_Bar_CapsAt30Groups', () => {
    const result: QueryResult = {
      columns: [{ key: 'd0', column: 'status', type: 'text' }, { key: 'm0', agg: 'count', type: 'number' }],
      rows: Array.from({ length: 35 }, (_, i) => [`g${i}`, String(100 - i)]),
      truncated: false,
    };
    render(<AdminChart viz="bar" result={result} spec={{ dataset: 'jobs', dimensions: [{ column: 'status' }], measures: [{ agg: 'count' }] }} lang="VN" />);
    expect(document.querySelectorAll('[data-bar]')).toHaveLength(30);
    expect(screen.getByText(/và 5 nhóm khác/)).toBeTruthy();
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/Biểu đồ cột/);
  });

  it('TestAdminChart_Line_HasAnAccessibleNameAndATableView', () => {
    const result: QueryResult = {
      columns: [{ key: 'd0', column: 'created_at', bucket: 'week', type: 'time' }, { key: 'm0', agg: 'count', type: 'number' }],
      rows: [['2026-10-05 00:00:00+07', '3'], ['2026-10-12 00:00:00+07', '7']],
      truncated: false,
    };
    render(<AdminChart viz="line" result={result} spec={{ dataset: 'users', dimensions: [{ column: 'created_at', bucket: 'week' }], measures: [{ agg: 'count' }] }} lang="VN" />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/Biểu đồ đường: Số dòng theo Ngày tạo theo tuần/);
    expect(document.querySelectorAll('svg title').length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole('button', { name: 'Xem bảng' }));
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Xem biểu đồ' })).toBeTruthy();
  });

  it('TestAdminChart_EmptyResult_SaysNoData', () => {
    render(<AdminChart viz="bar" result={{ columns: [], rows: [], truncated: false }} spec={{ dataset: 'jobs' }} lang="VN" />);
    expect(screen.getByText('Không có dữ liệu')).toBeTruthy();
  });

  it('TestAdminChart_TwoCurrencies_AreSeparateCharts', () => {
    const result: QueryResult = {
      columns: [{ key: 'd0', column: 'created_at', bucket: 'month', type: 'time' }, { key: 'd1', column: 'currency', type: 'text' }, { key: 'm0', column: 'amount', agg: 'sum', type: 'number' }],
      rows: [['2026-09-01 00:00:00+07', 'VND', '2500000'], ['2026-09-01 00:00:00+07', 'AVAX_WEI', '900'], ['2026-10-01 00:00:00+07', 'VND', '1800000'], ['2026-10-01 00:00:00+07', 'AVAX_WEI', '1400']],
      truncated: false,
    };
    render(<AdminChart viz="line" result={result} spec={{ dataset: 'orders' }} lang="VN" />);
    const charts = screen.getAllByRole('img');
    expect(charts).toHaveLength(2);
    expect(charts[0].getAttribute('aria-label')).toMatch(/VND/);
    expect(charts[1].getAttribute('aria-label')).toMatch(/AVAX_WEI/);
    expect(nbsp(document.body.textContent)).toContain('1.800.000 ₫');
    expect(document.body.textContent).toContain('1400 (demo)');
  });

  it('TestAdminChart_RawResultAsAChart_FallsBackToTheTable', () => {
    const result: QueryResult = { columns: [{ key: 'status', column: 'status', type: 'text' }], rows: [['open']], truncated: false };
    render(<AdminChart viz="line" result={result} spec={{ dataset: 'jobs', columns: ['status'] }} lang="VN" />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('table')).toBeTruthy();
  });
});
