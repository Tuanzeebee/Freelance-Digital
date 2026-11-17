import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '@/lib/api';
import type { BillingMe } from '@/lib/billing';
import { freeMe, plusMe, renderWithQuery } from '../billing/test-utils';
import UserBillingPanel from './UserBillingPanel';

const h = vi.hoisted(() => ({ api: vi.fn(), me: 'admin-1' }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: h.me, roles: ['ADMIN'] }) }));

const ID = 'u-1';
function serve(state: BillingMe, write?: (path: string, body: Record<string, unknown>) => BillingMe) {
  h.api.mockImplementation(async (path: string, o?: { body?: Record<string, unknown> }) => {
    if (path === `/billing/admin/accounts/${ID}`) return state;
    if (write && path.startsWith(`/billing/admin/accounts/${ID}/`)) return write(path, o!.body!);
    throw new Error(`unexpected ${path}`);
  });
}
const posts = () => h.api.mock.calls.filter((c) => c[1]?.method === 'POST');

afterEach(() => { cleanup(); h.api.mockReset(); h.me = 'admin-1'; });

describe('UserBillingPanel', () => {
  it('TestUserBilling_Free_GrantPlus30Days_SendsReasonAndShowsNewPlan', async () => {
    serve(freeMe, () => plusMe({ rail: 'manual', renew: false }));
    renderWithQuery(<UserBillingPanel userId={ID} lang="VN" />);
    fireEvent.click(await screen.findByRole('button', { name: /Tặng \/ gia hạn gói/ }));
    const grant = screen.getByRole('button', { name: 'Tặng gói' }) as HTMLButtonElement;
    expect(grant.disabled).toBe(true); // reason first
    fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), { target: { value: '  bù sự cố  ' } });
    fireEvent.click(grant);
    await screen.findByText('Đã tặng Plus 30 ngày.');
    expect(posts()[0]).toEqual([`/billing/admin/accounts/${ID}/grant`, { method: 'POST', body: { plan: 'plus', days: 30, reason: 'bù sự cố' } }]);
    expect(screen.getByText('Admin tặng')).toBeTruthy();
  });

  it('TestUserBilling_StripePlan_GrantBlocked', async () => {
    serve(plusMe({ rail: 'stripe' }));
    renderWithQuery(<UserBillingPanel userId={ID} lang="VN" />);
    fireEvent.click(await screen.findByRole('button', { name: /Tặng \/ gia hạn gói/ }));
    fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), { target: { value: 'x' } });
    expect(screen.getByRole('alert').textContent).toContain('Stripe');
    expect((screen.getByRole('button', { name: 'Gia hạn' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('TestUserBilling_TakeCredits_OverBalanceRefusedThenServerErrorShown', async () => {
    serve(plusMe(), () => { throw new ApiError(409, 'INSUFFICIENT_CREDITS', 'not enough'); });
    renderWithQuery(<UserBillingPanel userId={ID} lang="VN" />);
    fireEvent.click(await screen.findByRole('button', { name: /Cộng \/ trừ Credit/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Trừ' }));
    fireEvent.change(screen.getByLabelText(/^Số Credit/), { target: { value: '211' } });
    fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), { target: { value: 'thu hồi' } });
    expect(screen.getByText(/Chỉ trừ được tối đa 210/)).toBeTruthy();
    const take = screen.getByRole('button', { name: 'Trừ Credit' }) as HTMLButtonElement;
    expect(take.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Số Credit/), { target: { value: '200' } });
    fireEvent.click(take);
    await screen.findByText(/Số dư không đủ để trừ/);
    expect(posts()[0][1].body).toEqual({ amount: -200, reason: 'thu hồi' });
  });

  it('TestUserBilling_RenewOff_OnlyWhenRenewing', async () => {
    serve(plusMe(), () => plusMe({ renew: false }));
    renderWithQuery(<UserBillingPanel userId={ID} lang="VN" />);
    fireEvent.click(await screen.findByRole('button', { name: /Tắt gia hạn/ }));
    fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), { target: { value: 'khách yêu cầu' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Tắt gia hạn' }));
    await screen.findByText('Đã tắt gia hạn.');
    await waitFor(() => expect(screen.queryByRole('button', { name: /Tắt gia hạn/ })).toBeNull());
  });

  it('TestUserBilling_OwnAccount_NoActions', async () => {
    h.me = ID;
    serve(freeMe);
    renderWithQuery(<UserBillingPanel userId={ID} lang="VN" />);
    await screen.findByText(/Đây là tài khoản của bạn/);
    expect(screen.queryByRole('button', { name: /Tặng/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Credit/ })).toBeNull();
  });
});
