import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from './api';
import {
  creditCostFor, isOverLimit, projectLimitError, useGenerate, useGenerationPoll, type AiAction,
} from './billing';

const m = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock('./api', async (orig) => ({ ...(await orig<typeof import('./api')>()), api: m.api }));
vi.mock('./session', () => ({ useSession: () => ({ accountId: 'a1' }) }));

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: qc }, children);
  };
}

const action: AiAction = {
  code: 'asset_description_optimize', short_cost: 10, long_cost: 15, long_threshold_chars: 1000, max_input_chars: 8000,
};

describe('creditCostFor', () => {
  it('counts Unicode characters, not UTF-16 units or bytes', () => {
    // "ệ" is one character but more than one byte; 1.000 of them is still short.
    expect(creditCostFor(action, 'ệ'.repeat(1000))).toBe(10);
    expect(creditCostFor(action, 'ệ'.repeat(1001))).toBe(15);
    // An emoji is two UTF-16 units but one character.
    expect(creditCostFor(action, '😀'.repeat(1000))).toBe(10);
  });
});

describe('useGenerate', () => {
  it('retries a lost connection with the same Idempotency-Key', async () => {
    m.api
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ generation_id: 'g1', status: 'pending', cost: 10 });
    const { result } = renderHook(() => useGenerate(), { wrapper: wrapper() });
    const res = await result.current.mutateAsync({
      action: 'job_brief_optimize', input: 'Cần làm logo', lang: 'vi', expected_cost: 10, key: 'k-1',
    });
    expect(res.generation_id).toBe('g1');
    expect(m.api).toHaveBeenCalledTimes(2);
    const keys = m.api.mock.calls.map((c) => (c[1] as { headers: Record<string, string> }).headers['Idempotency-Key']);
    expect(keys).toEqual(['k-1', 'k-1']);
    // The key is a header, never part of the body sent to the server.
    expect((m.api.mock.calls[0][1] as { body: Record<string, unknown> }).body).not.toHaveProperty('key');
  });

  it('does not retry an answer from the server (402)', async () => {
    m.api.mockRejectedValue(new ApiError(402, 'INSUFFICIENT_CREDITS', 'not enough credits', { cost: 15, balance: 4 }));
    const { result } = renderHook(() => useGenerate(), { wrapper: wrapper() });
    await expect(result.current.mutateAsync({
      action: 'job_brief_optimize', input: 'x', lang: 'vi', expected_cost: 15, key: 'k-2',
    })).rejects.toBeInstanceOf(ApiError);
    expect(m.api).toHaveBeenCalledTimes(1);
  });
});

describe('useGenerationPoll', () => {
  it('stops polling once the generation failed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      m.api
        .mockResolvedValueOnce({ id: 'g1', status: 'pending', cost: 10 })
        .mockResolvedValue({ id: 'g1', status: 'failed', cost: 10, error_code: 'PROVIDER_ERROR' });
      const { result } = renderHook(() => useGenerationPoll('g1'), { wrapper: wrapper() });
      await waitFor(() => expect(result.current.data?.status).toBe('pending'));
      await vi.advanceTimersByTimeAsync(1600);
      await waitFor(() => expect(result.current.data?.status).toBe('failed'));
      const calls = m.api.mock.calls.length;
      await vi.advanceTimersByTimeAsync(6000);
      expect(m.api.mock.calls.length).toBe(calls);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('limits', () => {
  it('reads the 403 PROJECT_LIMIT_REACHED details', () => {
    const err = new ApiError(403, 'PROJECT_LIMIT_REACHED', 'limit', { limit: 10, active: 10 });
    expect(projectLimitError(err)).toEqual({ active: 10, limit: 10 });
    expect(projectLimitError(new ApiError(403, 'FORBIDDEN', 'no'))).toBeNull();
  });

  it('is over the limit only when more are open than allowed', () => {
    expect(isOverLimit({ active: 5, limit: 3 })).toBe(true);
    expect(isOverLimit({ active: 3, limit: 3 })).toBe(false);
    expect(isOverLimit({ active: 50, limit: null })).toBe(false);
  });
});
