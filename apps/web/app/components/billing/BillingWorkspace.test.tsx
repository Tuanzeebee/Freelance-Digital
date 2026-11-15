import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

import { ApiError } from '@/lib/api';
import { announceProjectLimit } from '@/lib/billing';
import BillingHistory from './BillingHistory';
import BillingOverview from './BillingOverview';
import CreditWallet from './CreditWallet';
import LimitReachedDialog from './LimitReachedDialog';
import ProjectLimits from './ProjectLimits';
import { catalog, plusMe, renderWithQuery } from './test-utils';

const h = vi.hoisted(() => ({
  api: vi.fn(),
  routes: {} as Record<string, unknown>,
}));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));

const job = (id: string, title: string) => ({ job: { id, title, status: 'open' }, attachments: [], applicants_count: 2, access: 'full' });

beforeEach(() => {
  h.routes = {
    '/billing/plans': catalog,
    '/billing/me': plusMe(),
    '/me/assets/limit': { active: 2, limit: 10 },
    '/me/jobs/limit': { active: 3, limit: 10 },
    '/billing/credits/transactions?page=1&size=7&order=desc': { items: [], page: 1, size: 7, total: 0 },
    '/billing/invoices?page=1&size=7&order=desc': { items: [], page: 1, size: 7, total: 0 },
    '/billing/history?page=1&size=7&order=desc': { items: [], page: 1, size: 7, total: 0 },
    '/me/jobs?status=open': { items: [job('j1', 'Logo cho quán cà phê'), job('j2', 'Landing page'), job('j3', 'App đặt lịch')], next_cursor: '' },
  };
  h.api.mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
    if (/^\/jobs\/j\d\/close$/.test(path)) return { id: path.split('/')[2], status: 'closed' };
    if (path in h.routes) return h.routes[path];
    throw new Error(`unexpected ${path} ${JSON.stringify(opts)}`);
  });
});
afterEach(() => { cleanup(); h.api.mockReset(); });

describe('BillingOverview', () => {
  it('shows a plan granted by an admin as a gift with no renewal switch', async () => {
    h.routes['/billing/me'] = plusMe({ rail: 'manual', renew: false });
    renderWithQuery(<BillingOverview lang="VN" seller onCheckout={vi.fn()} />);
    await screen.findByText('Gói do Prova tặng, kết thúc ngày 14/12/2026.');
    screen.getByText('Prova tặng');
    expect(screen.queryByLabelText('Nhắc tôi trước 3 ngày')).toBeNull();
    screen.getByText(/không tính tiền và không tự gia hạn/);
  });

  it('makes "Renew" the main action during the grace period, with real dates', async () => {
    h.routes['/billing/me'] = plusMe({ status: 'grace', grace_ends_at: '2026-12-17T08:00:00Z' });
    const onCheckout = vi.fn();
    renderWithQuery(<BillingOverview lang="VN" seller onCheckout={onCheckout} />);
    await screen.findByText('Đang ân hạn');
    screen.getByText('Tháng Plus đã kết thúc ngày 14/12/2026. Gia hạn trước 17/12/2026 để giữ quyền lợi của gói.');
    const renew = await screen.findByRole('button', { name: /^Gia hạn 130\.000/ });
    fireEvent.click(renew);
    expect(onCheckout).toHaveBeenCalledWith({ plan: 'plus', kind: 'renewal' });
    // Upgrade is still there, as the second action.
    screen.getByRole('button', { name: 'Nâng cấp lên Pro' });
    expect(screen.queryByRole('button', { name: 'Gia hạn sớm' })).toBeNull();
  });

  it('labels the reminder switch for VietQR and sends the new value', async () => {
    renderWithQuery(<BillingOverview lang="VN" seller onCheckout={vi.fn()} />);
    const box = (await screen.findByLabelText('Nhắc tôi trước 3 ngày')) as HTMLInputElement;
    expect(box.checked).toBe(true);
    h.routes['/billing/subscription/renew'] = { renew: false };
    fireEvent.click(box);
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/billing/subscription/renew', { body: { renew: false } }));
  });
});

describe('CreditWallet', () => {
  it('reads every number of the meter out loud', async () => {
    renderWithQuery(<CreditWallet lang="VN" />);
    await screen.findByRole('img', { name: '300 Credit: đã dùng 75, đang xử lý 15, còn lại 210' });
    screen.getByText('Credit dùng được đến 14/12/2026. Credit còn lại không chuyển sang tháng sau.');
    await screen.findByText('Chưa dùng Credit nào');
  });
});

describe('ProjectLimits', () => {
  it('says live jobs stay open when over the limit, with no auto-close', async () => {
    h.routes['/me/jobs/limit'] = { active: 5, limit: 3 };
    renderWithQuery(<ProjectLimits lang="VN" seller={false} onUpgrade={vi.fn()} />);
    await screen.findByText(/Bạn đang có 5 job mở, gói hiện tại cho 3\. Các job vẫn mở và nhận ứng tuyển bình thường; muốn đăng thêm hãy đóng bớt 3 job/);
    expect(screen.queryByText(/Tự đóng|tự đóng/)).toBeNull();
  });

  it('closes the picked jobs only after a dialog that names them', async () => {
    renderWithQuery(<ProjectLimits lang="VN" seller={false} onUpgrade={vi.fn()} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /Logo cho quán cà phê/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /App đặt lịch/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng job (2)' }));
    const dialog = screen.getByRole('dialog', { name: 'Đóng 2 job?' });
    within(dialog).getByText('Logo cho quán cà phê');
    within(dialog).getByText('App đặt lịch');
    expect(h.api).not.toHaveBeenCalledWith('/jobs/j1/close', expect.anything());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng job' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(h.api).toHaveBeenCalledWith('/jobs/j1/close', { body: { reason: '' } });
    expect(h.api).toHaveBeenCalledWith('/jobs/j3/close', { body: { reason: '' } });
    expect(h.api).not.toHaveBeenCalledWith('/jobs/j2/close', expect.anything());
  });
});

describe('BillingHistory', () => {
  it('shows an empty state when there is no invoice', async () => {
    renderWithQuery(<BillingHistory lang="VN" onOpenInvoice={vi.fn()} />);
    await screen.findByText('Chưa có hoá đơn');
    await screen.findByText('Chưa có thay đổi nào.');
  });
});

describe('LimitReachedDialog', () => {
  it('opens on a 403 PROJECT_LIMIT_REACHED from any screen', () => {
    const onOpen = vi.fn();
    renderWithQuery(<LimitReachedDialog lang="VN" onOpen={onOpen} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => announceProjectLimit(new ApiError(403, 'PROJECT_LIMIT_REACHED', 'limit', { limit: 10, active: 10 })));
    screen.getByRole('dialog', { name: 'Đã dùng 10/10 chỗ của gói hiện tại' });
    fireEvent.click(screen.getByRole('button', { name: 'Xem gói' }));
    expect(onOpen).toHaveBeenCalledWith('plan');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ignores any other error', () => {
    renderWithQuery(<LimitReachedDialog lang="VN" onOpen={vi.fn()} />);
    act(() => announceProjectLimit(new ApiError(403, 'FORBIDDEN', 'no')));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
