import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { QuerySpec } from '../../../lib/adminQuery';
import AdminQueryView from './AdminQueryView';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

function serve(answer: (q: QuerySpec) => unknown) {
  m.api.mockImplementation(async (path: string, o?: { body: { queries: QuerySpec[] } }) => {
    if (path === '/admin/datasets') return { datasets: [{ name: 'jobs', columns: [{ name: 'id', type: 'id' }, { name: 'status', type: 'text' }] }] };
    return { results: o!.body.queries.map(answer) };
  });
}

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><AdminQueryView lang="VN" /></QueryClientProvider>);
}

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
});
