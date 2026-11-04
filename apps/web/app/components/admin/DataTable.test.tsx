import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { ApiError } from '../../../lib/api';
import type { QueryResult } from '../../../lib/adminQuery';
import DataTable, { toneOf } from './DataTable';

afterEach(cleanup);

const CLIENT = '11111111-1111-4111-8111-111111111111';
const JOB = '99999999-9999-4999-8999-999999999999';
const result: QueryResult = {
  columns: [
    { key: 'title', column: 'title', type: 'text' },
    { key: 'client_id', column: 'client_id', type: 'id' },
    { key: 'created_at', column: 'created_at', type: 'time' },
    { key: 'id', column: 'id', type: 'id' },
  ],
  rows: [[null, CLIENT, '2026-11-04 10:00:00+07', JOB]],
  truncated: false,
};
const spec = { dataset: 'jobs', columns: ['title', 'client_id', 'created_at', 'id'] };

describe('DataTable', () => {
  it('TestDataTable_HeaderClick_ChangesSort', () => {
    const onSort = vi.fn();
    render(<DataTable result={result} spec={spec} dataset="jobs" lang="VN" sort={{ key: 'created_at', desc: true }} onSort={onSort} />);
    const created = screen.getByRole('columnheader', { name: /Ngày tạo/ });
    expect(created.getAttribute('aria-sort')).toBe('descending');
    fireEvent.click(screen.getByRole('button', { name: /Ngày tạo/ }));
    expect(onSort).toHaveBeenLastCalledWith({ key: 'created_at', desc: false });
    fireEvent.click(screen.getByRole('button', { name: /Tiêu đề/ }));
    expect(onSort).toHaveBeenLastCalledWith({ key: 'title', desc: false });
  });

  it('TestDataTable_UserColumn_ShowsNameAndOpensUser', () => {
    const onOpenUser = vi.fn();
    const onRowClick = vi.fn();
    render(<DataTable result={result} spec={spec} dataset="jobs" lang="VN" userNames={new Map([[CLIENT, 'Chị An']])} onOpenUser={onOpenUser} onRowClick={onRowClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Chị An' }));
    expect(onOpenUser).toHaveBeenCalledWith(CLIENT);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('TestDataTable_NullJobTitle_IsConfidential', () => {
    render(<DataTable result={result} spec={spec} dataset="jobs" lang="VN" />);
    expect(screen.getByText('Job bảo mật')).toBeTruthy();
    expect(screen.getByText('04/11/2026 10:00')).toBeTruthy();
    expect(screen.getByText(JOB.slice(0, 8))).toBeTruthy();
  });

  it('TestDataTable_LoadingEmptyAndForbidden', () => {
    const { rerender } = render(<DataTable loading spec={spec} dataset="jobs" lang="VN" />);
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    rerender(<DataTable result={{ ...result, rows: [] }} spec={spec} dataset="jobs" lang="VN" />);
    expect(screen.getByText('Không có dữ liệu')).toBeTruthy();
    const onRetry = vi.fn();
    rerender(<DataTable error={new ApiError(403, 'FORBIDDEN', 'forbidden')} onRetry={onRetry} spec={spec} dataset="jobs" lang="VN" />);
    expect(screen.getByRole('alert').textContent).toContain('Bạn không có quyền thực hiện thao tác này');
    fireEvent.click(screen.getByText('Thử lại'));
    expect(onRetry).toHaveBeenCalled();
  });

  it('TestToneOf_StatusValues', () => {
    expect(['active', 'LISTED', 'COMPLETED'].map(toneOf)).toEqual(['ok', 'ok', 'ok']);
    expect(['pending_verification', 'AWAITING_PAYMENT', 'APPEAL_WINDOW', 'draft'].map(toneOf)).toEqual(['wait', 'wait', 'wait', 'wait']);
    expect(['DISPUTED', 'APPEALED', 'banned'].map(toneOf)).toEqual(['rose', 'rose', 'rose']);
    expect(['CLOSED', 'REFUNDED', 'whatever'].map(toneOf)).toEqual(['idle', 'idle', 'idle']);
  });

  it('TestDataTable_StatusIsAPill_RowOpensWithEnterButNotFromItsButtons', () => {
    const onRowClick = vi.fn();
    const withStatus: QueryResult = { ...result, columns: [...result.columns, { key: 'status', column: 'status', type: 'text' }], rows: [[...result.rows[0], 'open']] };
    render(<DataTable result={withStatus} spec={spec} dataset="jobs" lang="VN" onRowClick={onRowClick} onOpenUser={() => {}} userNames={new Map([[CLIENT, 'Chị An']])} />);
    expect(screen.getByText('open').className).toContain('emerald');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Chị An' }), { key: 'Enter' });
    expect(onRowClick).not.toHaveBeenCalled();
    const row = screen.getAllByRole('row')[1];
    expect(row.tabIndex).toBe(0);
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });
});
