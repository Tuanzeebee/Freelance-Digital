import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { ResultColumn, Row } from '../../../lib/adminQuery';
import RowDrawer from './RowDrawer';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

const JOB = '99999999-9999-4999-8999-999999999999';
const columns: ResultColumn[] = [
  { key: 'title', column: 'title', type: 'text' },
  { key: 'status', column: 'status', type: 'text' },
  { key: 'budget_min_vnd', column: 'budget_min_vnd', type: 'number' },
  { key: 'id', column: 'id', type: 'id' },
  { key: 'deleted_at', column: 'deleted_at', type: 'time' },
];
const spec = { dataset: 'jobs', columns: columns.map((c) => c.key) };

function renderDrawer(row: Row, onClose = vi.fn()) {
  const qc = new QueryClient();
  render(<QueryClientProvider client={qc}><RowDrawer dataset="jobs" row={row} columns={columns} spec={spec} lang="VN" onClose={onClose} /></QueryClientProvider>);
  return onClose;
}

describe('RowDrawer', () => {
  it('TestRowDrawer_ShowsEveryColumnWithItsLabel', () => {
    renderDrawer([null, 'open', '5000000', JOB]);
    for (const l of ['Tiêu đề', 'Trạng thái', 'Ngân sách từ (VND)', 'ID']) expect(screen.getByText(l)).toBeTruthy();
    expect(screen.getByText('Job bảo mật')).toBeTruthy();
    expect(screen.getByText(/5\.000\.000/)).toBeTruthy();
    expect(screen.getByText(JOB)).toBeTruthy();
  });

  it('TestRowDrawer_Escape_Closes', () => {
    const onClose = renderDrawer([null, 'closed', null, JOB]);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('TestRowDrawer_OpenJob_CanBeClosedWithAReason', async () => {
    m.api.mockResolvedValue({ id: JOB, status: 'closed' });
    const onClose = renderDrawer(['Logo', 'open', null, JOB]);
    const btn = screen.getByRole('button', { name: 'Đóng job' });
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Lý do đóng/), { target: { value: ' spam ' } });
    fireEvent.click(btn);
    await waitFor(() => expect(m.api).toHaveBeenCalledWith(`/moderation/jobs/${JOB}/close`, { method: 'POST', body: { reason: 'spam' } }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('TestRowDrawer_ClosedJob_HasNoCloseButton', () => {
    renderDrawer(['Logo', 'closed', null, JOB]);
    expect(screen.queryByRole('button', { name: 'Đóng job' })).toBeNull();
  });

  it('TestRowDrawer_DeletedOpenJob_HasNoCloseButton', () => {
    renderDrawer(['Logo', 'open', null, JOB, '2026-12-11T15:00:00Z']);
    expect(screen.queryByRole('button', { name: 'Đóng job' })).toBeNull();
  });
});
