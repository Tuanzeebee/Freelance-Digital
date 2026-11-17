import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), api: m.api }));

import { useOrderMutations } from './orders';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>{children}</QueryClientProvider>
);

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

describe('useOrderMutations.dispute', () => {
  it('Dispute_SendsTheCategoryTheBuyerPicked', async () => {
    m.api.mockResolvedValue({ order_id: 'o1', status: 'DISPUTED' });
    const { result } = renderHook(() => useOrderMutations(), { wrapper });
    await act(() => result.current.dispute.mutateAsync({ id: 'o1', reason: 'the assets folder is empty', category: 'missing_files' }));
    expect(m.api).toHaveBeenCalledWith('/orders/o1/dispute', { body: { reason: 'the assets folder is empty', category: 'missing_files' } });
  });

  it('Dispute_WithoutCategory_LeavesItToEscrow', async () => {
    m.api.mockResolvedValue({ order_id: 'o1', status: 'DISPUTED' });
    const { result } = renderHook(() => useOrderMutations(), { wrapper });
    await act(() => result.current.dispute.mutateAsync({ id: 'o1', reason: 'the assets folder is empty' }));
    expect(m.api).toHaveBeenCalledWith('/orders/o1/dispute', { body: { reason: 'the assets folder is empty' } });
  });
});
