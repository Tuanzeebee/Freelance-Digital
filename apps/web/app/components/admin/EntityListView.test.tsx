import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ADMIN_LIST_PRESETS, type QuerySpec } from '../../../lib/adminQuery';
import EntityListView from './EntityListView';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

const OWNER = '11111111-1111-4111-8111-111111111111';

/** Answers each spec with one row per call (two rows of the page, truncated so there is a next page). */
function serve() {
  m.api.mockImplementation(async (_p: string, o: { body: { queries: QuerySpec[] } }) => ({
    results: o.body.queries.map((q) => ({
      data: q.dataset === 'users' && q.columns?.includes('display_name') && q.filters?.[0]?.column === 'id'
        ? { columns: [], rows: [[OWNER, 'Chủ An', 'an']], truncated: false }
        : { columns: (q.columns ?? []).map((c) => ({ key: c, column: c, type: c.endsWith('_id') || c === 'id' ? 'id' : 'text' })), rows: [(q.columns ?? []).map((c) => (c === 'owner_id' ? OWNER : c === 'id' ? 'x' : c))], truncated: true },
    })),
  }));
}

const lastSpecs = (): QuerySpec[] => m.api.mock.calls.map((c) => c[1].body.queries[0] as QuerySpec).filter((q) => q.dataset === 'assets');

function renderList(extra?: React.ComponentProps<typeof EntityListView>['extraFilters']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <EntityListView preset={ADMIN_LIST_PRESETS.assets} lang="VN" onOpenUser={() => {}} extraFilters={extra} />
    </QueryClientProvider>,
  );
}

describe('EntityListView', () => {
  it('TestEntityList_Search_SendsContainsAfterDebounce', async () => {
    serve();
    renderList();
    await screen.findByText('Chủ An');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'logo' } });
    await waitFor(() => expect(lastSpecs().at(-1)?.filters).toContainEqual({ column: 'title', op: 'contains', values: ['logo'] }), { timeout: 2000 });
  });

  it('TestEntityList_Chip_ChangesFilter', async () => {
    serve();
    renderList([{ column: 'owner_id', op: 'eq', values: [OWNER] }]);
    await screen.findByText('Chủ An');
    fireEvent.click(screen.getByRole('tab', { name: 'Đang bán' }));
    await waitFor(() => expect(lastSpecs().at(-1)?.filters).toEqual([
      { column: 'owner_id', op: 'eq', values: [OWNER] },
      { column: 'sale_status', op: 'eq', values: ['LISTED'] },
      { column: 'deleted_at', op: 'is_null' },
    ]));
  });

  // A soft-deleted row keeps its status ("open", "LISTED"), so it must not sit among the live ones.
  it('TestEntityList_DeletedRows_OnlyUnderTheDeletedChip', async () => {
    serve();
    renderList();
    await screen.findByText('Chủ An');
    expect(lastSpecs()[0].filters).toEqual([{ column: 'deleted_at', op: 'is_null' }]);
    fireEvent.click(screen.getByRole('tab', { name: 'Đã xoá' }));
    await waitFor(() => expect(lastSpecs().at(-1)?.filters).toEqual([{ column: 'deleted_at', op: 'not_null' }]));
  });

  it('TestEntityList_NextPage_Offset50', async () => {
    serve();
    renderList();
    await screen.findByText('Chủ An');
    expect(lastSpecs()[0]).toMatchObject({ limit: 50, offset: 0 });
    fireEvent.click(screen.getByRole('button', { name: /Trang sau/ }));
    await waitFor(() => expect(lastSpecs().at(-1)).toMatchObject({ limit: 50, offset: 50 }));
    expect(screen.getByText(/Trang 2/)).toBeTruthy();
  });

  // The search debounce must not reset the page when the search did not change (it fired 300 ms after mount).
  it('TestEntityList_NextPageRightAfterLoad_StaysOnPage2', async () => {
    serve();
    renderList();
    await screen.findByText('Chủ An');
    fireEvent.click(screen.getByRole('button', { name: /Trang sau/ }));
    await new Promise((r) => setTimeout(r, 400));
    expect(screen.getByText(/Trang 2/)).toBeTruthy();
    expect(lastSpecs().at(-1)).toMatchObject({ offset: 50 });
  });
});
