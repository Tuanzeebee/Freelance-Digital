import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

import type { AppNotification } from '@/lib/notifications';
import PlanActivatedDialog from './PlanActivatedDialog';
import { catalog, renderWithQuery } from './test-utils';

const h = vi.hoisted(() => ({ api: vi.fn(), items: [] as AppNotification[] }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));

const activated = (over: Partial<AppNotification> = {}, data: Record<string, string> = {}): AppNotification => ({
  id: 'n1', kind: 'billing.subscription.activated', created_at: new Date().toISOString(), read_at: null,
  data: { plan: 'plus', change: 'new', period_end: '2026-12-15T04:40:11Z', ...data }, ...over,
});

describe('PlanActivatedDialog', () => {
  beforeEach(() => {
    localStorage.clear();
    h.api.mockImplementation(async (path: string) => {
      if (path.startsWith('/me/notifications')) return { items: h.items, unread_count: h.items.length };
      if (path === '/billing/plans') return catalog;
      throw new Error(`unexpected ${path}`);
    });
  });
  afterEach(() => { cleanup(); h.api.mockReset(); });

  it('celebrates a plan that just started and says what it unlocks', async () => {
    h.items = [activated()];
    const open = vi.fn();
    renderWithQuery(<PlanActivatedDialog lang="VN" onOpen={open} />);
    await screen.findByRole('dialog', { name: 'Gói Plus đã kích hoạt' });
    screen.getByText(/10 tài sản đang bán và 10 job đang mở/);
    screen.getByText(/300 AI Credit/);
    screen.getByText(/15\/12\/2026/);
    fireEvent.click(screen.getByRole('button', { name: 'Xem gói của tôi' }));
    expect(open).toHaveBeenCalledWith('plan');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('names a renewal as one', async () => {
    h.items = [activated({}, { change: 'renewed' })];
    renderWithQuery(<PlanActivatedDialog lang="VN" onOpen={vi.fn()} />);
    await screen.findByRole('dialog', { name: 'Đã gia hạn gói Plus' });
  });

  it('stays quiet for old or read activations', async () => {
    h.items = [
      activated({ id: 'old', created_at: new Date(Date.now() - 3_600_000).toISOString() }),
      activated({ id: 'read', read_at: new Date().toISOString() }),
    ];
    renderWithQuery(<PlanActivatedDialog lang="VN" onOpen={vi.fn()} />);
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/me/notifications?limit=20'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows each activation once, even after a reload', async () => {
    h.items = [activated()];
    renderWithQuery(<PlanActivatedDialog lang="VN" onOpen={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Đóng' }));
    cleanup();
    h.api.mockClear();
    renderWithQuery(<PlanActivatedDialog lang="VN" onOpen={vi.fn()} />);
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/me/notifications?limit=20'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
