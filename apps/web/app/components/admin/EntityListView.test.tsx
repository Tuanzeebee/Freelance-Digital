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
    ]));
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

  it('TestEntityList_Slash_FocusesSearchUnlessTyping', async () => {
    serve();
    renderList();
    await screen.findByText('Chủ An');
    const box = screen.getByRole('searchbox');
    fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: 'a' } });
    fireEvent.keyDown(box, { key: '/' });
    expect(document.activeElement).toBe(box);
  });
});
