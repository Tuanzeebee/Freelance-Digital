import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';

import { ApiError } from '@/lib/api';
import type { AdminPlans } from '@/lib/billingAdmin';
import { catalog, renderWithQuery } from '../billing/test-utils';
import { overviewSpecs } from './BillingAdminOverview';
import MismatchQueueView from './MismatchQueueView';
import PlanConfigView from './PlanConfigView';

const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));

afterEach(() => { cleanup(); h.api.mockReset(); });
const calls = (method: string) => h.api.mock.calls.filter((c) => c[1]?.method === method);
const noNames = { results: [] };

describe('BillingAdminOverview', () => {
  it('TestBillingOverview_Specs_VietnamDaysAndPaidRevenueOnly', () => {
    const specs = overviewSpecs(Date.parse('2026-11-15T20:00:00Z')); // 03:00 on 16/11 in Vietnam
    expect(specs[3].filters).toContainEqual({ column: 'current_period_end', op: 'between', values: ['2026-11-16', '2026-11-23'] });
    expect(specs[5]).toMatchObject({ dataset: 'billing_invoices', measures: [{ agg: 'sum', column: 'amount_vnd' }] });
    expect(specs[5].filters).toContainEqual({ column: 'status', op: 'eq', values: ['paid'] });
    expect(specs.every((s) => s.dataset.startsWith('billing_'))).toBe(true);
  });
});

describe('MismatchQueueView', () => {
  const row = { id: 7, account_id: null, invoice_id: null, provider: 'sepay', provider_txn_id: 'TX1', amount_vnd: 25_000, note: 'amount differs from the invoice', created_at: '2026-11-15T03:00:00Z' };

  it('TestMismatchQueue_ResolveNeedsNote_ThenRecords', async () => {
    let items = [row];
    h.api.mockImplementation(async (path: string) => {
      if (path === '/billing/admin/mismatches') return { items };
      if (path === '/billing/admin/mismatches/7/resolve') { items = []; return { resolved: true }; }
      if (path === '/admin/query') return noNames;
      throw new Error(path);
    });
    renderWithQuery(<MismatchQueueView lang="VN" onOpenUser={vi.fn()} />);
    expect(await screen.findByText('Số tiền khác hoá đơn')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đã xử lý' }));
    const dialog = screen.getByRole('dialog');
    const record = within(dialog).getByRole('button', { name: 'Ghi nhận' }) as HTMLButtonElement;
    expect(record.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Lý do (bắt buộc)'), { target: { value: 'đã hoàn về STK người chuyển' } });
    fireEvent.click(record);
    await screen.findByText('Đã ghi nhận khoản đối soát.');
    expect(calls('POST')[0][1].body).toEqual({ note: 'đã hoàn về STK người chuyển' });
    expect(await screen.findByText('Không có khoản nào chờ đối soát')).toBeTruthy();
  });

  it('TestMismatchQueue_AlreadyResolved_Explains', async () => {
    h.api.mockImplementation(async (path: string) => {
      if (path === '/billing/admin/mismatches') return { items: [row] };
      if (path.endsWith('/resolve')) throw new ApiError(409, 'ALREADY_RESOLVED', 'resolved');
      return noNames;
    });
    renderWithQuery(<MismatchQueueView lang="VN" onOpenUser={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Đã xử lý' }));
    fireEvent.change(screen.getByLabelText('Lý do (bắt buộc)'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ghi nhận' }));
    expect(await screen.findByText(/Admin khác vừa xử lý/)).toBeTruthy();
  });
});

describe('PlanConfigView', () => {
  const data: AdminPlans = {
    plans: catalog.plans,
    ai_actions: catalog.ai_actions.map((a) => ({ ...a, enabled: true })),
    accounts: { free: 120, plus: 8, pro: 2 },
    audit: [],
  };
  const serve = () => h.api.mockImplementation(async (path: string, o?: { body?: Record<string, unknown> }) => {
    if (path === '/billing/admin/plans') return data;
    if (path === '/billing/admin/plans/plus') return { plan: { ...catalog.plans[1], ...o!.body }, republished: 8 };
    if (path === '/admin/query') return noNames;
    throw new Error(path);
  });

  it('TestPlanConfig_PlusLimit_ReviewShowsOldNewAndAccounts_ThenSaves', async () => {
    serve();
    renderWithQuery(<PlanConfigView lang="VN" />);
    const limit = await screen.findByLabelText('Giới hạn dự án', { selector: '#plan-plus-limit' });
    const form = limit.closest('form')!;
    const review = within(form).getByRole('button', { name: 'Xem thay đổi' }) as HTMLButtonElement;
    expect(review.disabled).toBe(true); // nothing changed yet
    fireEvent.change(limit, { target: { value: '12' } });
    fireEvent.click(review);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('10')).toBeTruthy();
    expect(within(dialog).getByText('12')).toBeTruthy();
    expect(within(dialog).getByText(/gửi ngay tới 8 tài khoản/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Lý do (bắt buộc)'), { target: { value: 'nới giới hạn' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    await screen.findByText('Đã lưu gói Plus và gửi giới hạn mới cho 8 tài khoản.');
    expect(calls('PUT')[0]).toEqual(['/billing/admin/plans/plus', { method: 'PUT',
      body: { price_vnd: 130_000, intro_price_vnd: 26_000, project_limit: 12, period_credits: 300, reason: 'nới giới hạn' } }]);
  });

  it('TestPlanConfig_IntroNotBelowPrice_BlocksReview', async () => {
    serve();
    renderWithQuery(<PlanConfigView lang="VN" />);
    const intro = await screen.findByLabelText('Giá tháng đầu');
    fireEvent.change(intro, { target: { value: '130000' } });
    expect(screen.getByText('Phải lớn hơn 0 và nhỏ hơn giá tháng')).toBeTruthy();
    expect((within(intro.closest('form')!).getByRole('button', { name: 'Xem thay đổi' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('TestPlanConfig_FreePrice_Locked', async () => {
    serve();
    renderWithQuery(<PlanConfigView lang="VN" />);
    expect((await screen.findByLabelText('Giá mỗi tháng', { selector: '#plan-free-price' }) as HTMLInputElement).disabled).toBe(true);
  });
});
