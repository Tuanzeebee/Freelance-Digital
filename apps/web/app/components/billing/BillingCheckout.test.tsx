import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

import type { CheckoutResult, Invoice } from '@/lib/billing';
import { formatVND } from '@/lib/format';
import BillingCheckout from './BillingCheckout';
import { catalog, freeMe, plusMe, renderWithQuery } from './test-utils';

const h = vi.hoisted(() => ({ api: vi.fn(), invoiceStatus: 'open' as Invoice['status'], rails: ['vietqr'] as string[], me: null as unknown }));
vi.mock('@/lib/api', async (o) => ({ ...(await o<typeof import('@/lib/api')>()), api: h.api }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ accountId: 'a1' }) }));
vi.mock('../shared/SandboxBanner', () => ({ default: () => null }));

const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  id: 'inv1', number: 'PVS-2026-000001', subscription_id: null, kind: 'new', plan: 'plus', rail: 'vietqr', amount_vnd: 26_000,
  is_intro: true, payment_code: 'PVS7K2Q9MX', status: 'open', expires_at: new Date(Date.now() + 900_000).toISOString(),
  paid_at: null, created_at: '2026-11-14T08:00:00Z', ...over,
});
const result = (over: Partial<Invoice> = {}): CheckoutResult => ({
  invoice: invoice(over),
  qr: { image_url: 'https://img.vietqr.io/x.png', bank_bin: '970422', account_no: '0123456789', account_name: 'PROVA', amount_vnd: 26_000, content: over.payment_code ?? 'PVS7K2Q9MX' },
});

describe('BillingCheckout', () => {
  beforeEach(() => {
    h.invoiceStatus = 'open';
    h.rails = ['vietqr'];
    h.me = freeMe;
    h.api.mockImplementation(async (path: string) => {
      if (path === '/billing/plans') return { ...catalog, rails: h.rails };
      if (path === '/billing/me') return h.me;
      if (path === '/billing/checkout') return result();
      if (path === '/billing/invoices/inv1') return invoice({ status: h.invoiceStatus });
      if (path === '/billing/invoices/inv1/refresh') return result({ id: 'inv2', payment_code: 'PVSNEWCODE' });
      if (path === '/billing/invoices/inv2') return invoice({ id: 'inv2', payment_code: 'PVSNEWCODE' });
      throw new Error(`unexpected ${path}`);
    });
  });
  afterEach(() => { cleanup(); h.api.mockReset(); });

  const open = () => renderWithQuery(<BillingCheckout lang="VN" plan="plus" kind="new" onChangePlan={vi.fn()} onDone={vi.fn()} />);

  it('shows no way to pay before the invoice details are confirmed', async () => {
    open();
    await screen.findByRole('heading', { name: 'Thông tin hoá đơn' });
    expect(screen.queryByRole('button', { name: /Lấy mã VietQR/ })).toBeNull();
    // The first-month price is what the summary asks for.
    expect(screen.getAllByText(/^26\.000/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    screen.getByRole('button', { name: `Lấy mã VietQR ${formatVND(26_000)}` });
  });

  it('sends one Idempotency-Key per opened checkout and shows the QR', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('button', { name: /Lấy mã VietQR/ }));
    await screen.findByAltText('Mã VietQR cho hoá đơn PVS-2026-000001');
    const call = h.api.mock.calls.find((c) => c[0] === '/billing/checkout')!;
    const opts = call[1] as { body: Record<string, unknown>; headers: Record<string, string> };
    expect(opts.body).toEqual({ plan: 'plus', kind: 'new', rail: 'vietqr' });
    expect(opts.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('offers a new code once the invoice expired', async () => {
    h.invoiceStatus = 'expired';
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('button', { name: /Lấy mã VietQR/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo mã mới' }));
    screen.getByText(/Nếu bạn đã chuyển khoản, gói vẫn được kích hoạt/);
    await screen.findByAltText('Mã VietQR cho hoá đơn PVS-2026-000001');
    await waitFor(() => expect(h.api).toHaveBeenCalledWith('/billing/invoices/inv1/refresh', { method: 'POST' }));
  });

  it('hides the card tab when the server offers no stripe rail', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    expect(screen.queryByRole('tab', { name: 'Thẻ quốc tế' })).toBeNull();
  });

  it('shows the card tab when stripe is on', async () => {
    h.rails = ['vietqr', 'stripe'];
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Thẻ quốc tế' }));
    screen.getByRole('button', { name: 'Thanh toán bằng thẻ' });
  });

  it('goes back to the plans from the back button', async () => {
    const back = vi.fn();
    renderWithQuery(<BillingCheckout lang="VN" plan="plus" kind="renewal" onChangePlan={back} onDone={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Quay lại' }));
    expect(back).toHaveBeenCalled();
  });

  it('strikes the full price next to the first-month price', async () => {
    open();
    await screen.findByRole('heading', { name: 'Thông tin hoá đơn' });
    expect(screen.getByText(/^130\.000/, { selector: 's' })).toBeTruthy();
  });

  it('asks a person for no tax code', async () => {
    open();
    await screen.findByRole('tab', { name: 'Cá nhân' });
    expect(screen.queryByLabelText('Mã số thuế')).toBeNull();
    screen.getByLabelText('Họ và tên');
  });

  it('requires a company name and a valid tax code for a business', async () => {
    open();
    fireEvent.click(await screen.findByRole('tab', { name: 'Doanh nghiệp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    screen.getByText('Nhập tên công ty');
    screen.getByText('Nhập mã số thuế');
    expect(screen.queryByRole('button', { name: /Lấy mã VietQR/ })).toBeNull();

    fireEvent.change(screen.getByLabelText(/^Tên công ty/), { target: { value: 'Công ty ABC' } });
    fireEvent.change(screen.getByLabelText(/^Mã số thuế/), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    screen.getByText(/10 chữ số/);

    fireEvent.change(screen.getByLabelText(/^Mã số thuế/), { target: { value: '0123456789' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('button', { name: /Lấy mã VietQR/ }));
    await screen.findByAltText('Mã VietQR cho hoá đơn PVS-2026-000001');
    const call = h.api.mock.calls.find((c) => c[0] === '/billing/checkout')!;
    expect((call[1] as { body: Record<string, unknown> }).body).toMatchObject({ buyer_name: 'Công ty ABC', buyer_tax_code: '0123456789' });
  });

  it('goes back to the plan once billing reports the invoice paid', async () => {
    h.invoiceStatus = 'paid';
    h.me = plusMe();
    const done = vi.fn();
    renderWithQuery(<BillingCheckout lang="VN" plan="plus" kind="new" onChangePlan={vi.fn()} onDone={done} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('button', { name: /Lấy mã VietQR/ }));
    await waitFor(() => expect(done).toHaveBeenCalled());
  });
});
