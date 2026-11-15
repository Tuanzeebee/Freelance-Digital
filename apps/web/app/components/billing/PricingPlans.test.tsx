import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';

import { formatVND } from '@/lib/format';
import PricingPlans from './PricingPlans';
import { catalog, freeMe, plusMe, renderWithQuery } from './test-utils';

const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));

const card = (name: string) => screen.getByRole('heading', { name }).closest('article') as HTMLElement;

describe('PricingPlans', () => {
  beforeEach(() => h.api.mockImplementation(async (path: string) => {
    if (path === '/billing/plans') return catalog;
    throw new Error(`unexpected ${path}`);
  }));
  afterEach(() => { cleanup(); h.api.mockReset(); });

  it('reads the three prices from the API', async () => {
    renderWithQuery(<PricingPlans lang="VN" onChoose={vi.fn()} />);
    await screen.findByRole('heading', { name: 'Plus' });
    // First month: the full price struck through, the intro price in its place.
    within(card('Plus')).getByText(/^130\.000/, { selector: 's' });
    within(card('Plus')).getByText(/^26\.000/);
    within(card('Plus')).getByText(/Từ tháng thứ hai 130\.000/);
    within(card('Pro')).getByText(/^520\.000/);
    within(card('Free')).getByText('3 đến 6 dự án mỗi loại');
    within(card('Pro')).getByText('Không giới hạn dự án');
    // Signed out: the intro price is the call to action.
    within(card('Plus')).getByRole('button', { name: `Dùng Plus với ${formatVND(26_000)}` });
  });

  it('offers plain "Choose Plus" once the intro was used, and locks the current plan', async () => {
    const choose = vi.fn();
    renderWithQuery(<PricingPlans lang="VN" me={{ ...freeMe, intro_available: false }} onChoose={choose} />);
    await screen.findByRole('heading', { name: 'Plus' });
    expect(within(card('Plus')).queryByText(/tháng đầu/i)).toBeNull();
    expect(card('Plus').querySelector('s')).toBeNull();
    within(card('Plus')).getByText(/^130\.000/);
    fireEvent.click(within(card('Plus')).getByRole('button', { name: 'Chọn Plus' }));
    expect(choose).toHaveBeenCalledWith({ plan: 'plus', kind: 'new' });
    expect((within(card('Free')).getByRole('button', { name: 'Gói hiện tại của bạn' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('turns Pro into an upgrade for a Plus account', async () => {
    const choose = vi.fn();
    renderWithQuery(<PricingPlans lang="VN" me={plusMe()} onChoose={choose} />);
    await screen.findByRole('heading', { name: 'Plus' });
    expect((within(card('Plus')).getByRole('button', { name: 'Gói hiện tại của bạn' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(card('Pro')).getByRole('button', { name: 'Nâng cấp lên Pro' }));
    expect(choose).toHaveBeenCalledWith({ plan: 'pro', kind: 'upgrade' });
  });
});
