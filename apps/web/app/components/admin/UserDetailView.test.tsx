import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import type { Session } from '../../../lib/session';
import { roleChanges, type QuerySpec } from '../../../lib/adminQuery';
import UserDetailView from './UserDetailView';

const m = vi.hoisted(() => ({ api: vi.fn(), session: null as Session | null }));
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api: m.api }));
vi.mock('./UserBillingPanel', () => ({ default: () => <div data-testid="user-billing" /> }));
vi.mock('../../../lib/session', async (orig) => ({ ...(await orig<typeof import('../../../lib/session')>()), useSession: () => m.session }));

const ID = '11111111-1111-4111-8111-111111111111';
const admin = (permissions: string[]): Session =>
  ({ accountId: 'me', email: '', displayName: 'Ad', roles: ['ADMIN'], wallets: [], createdAt: 0, permissions });

afterEach(() => {
  cleanup();
  m.api.mockReset();
});

function serve(user: Record<string, string | null>, opts: { forbidden?: boolean } = {}) {
  const queries: QuerySpec[][] = [];
  m.api.mockImplementation(async (path: string, o?: { body?: { queries?: QuerySpec[] } }) => {
    if (path !== '/admin/query') return { account_id: ID, is_banned: true };
    if (opts.forbidden) throw new ApiError(403, 'FORBIDDEN', 'forbidden');
    queries.push(o!.body!.queries!);
    return {
      results: o!.body!.queries!.map((q) => {
        if (q.measures) return { data: { columns: [{ key: 'm0', agg: 'count', type: 'number' }], rows: [['2']], truncated: false } };
        const cols = q.columns ?? [];
        const row = q.dataset === 'users' && q.filters?.[0]?.op === 'eq' ? cols.map((c) => user[c] ?? null) : null;
        return { data: { columns: cols.map((c) => ({ key: c, column: c, type: 'text' })), rows: row ? [row] : [], truncated: false } };
      }),
    };
  });
  return queries;
}

const base = { id: ID, display_name: 'Nguyễn An', username: 'an', email: 'an@example.com', status: 'active', is_banned: 'false', roles: '{CLIENT}', kyc_status: 'approved', created_at: '2026-10-01 09:00:00+07' };

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><UserDetailView userId={ID} lang="VN" onOpenUser={() => {}} /></QueryClientProvider>);
}

describe('UserDetailView', () => {
  it('TestUserDetail_Open_OneRequestForHeaderAndCounts', async () => {
    m.session = admin(['ADMIN_VIEW_ALL', 'ADMIN_BAN_USER_ALL']);
    const queries = serve(base);
    renderView();
    await screen.findByText('Nguyễn An');
    const first = queries[0];
    expect(first[0]).toMatchObject({ dataset: 'users', filters: [{ column: 'id', op: 'eq', values: [ID] }] });
    expect(first.slice(1).every((q) => q.measures?.[0].agg === 'count')).toBe(true);
    expect(new Set(first.slice(1).map((q) => q.dataset))).toEqual(new Set(['jobs', 'proposals', 'contracts', 'assets', 'orders', 'cases', 'kyc_submissions', 'billing_invoices', 'billing_credit_usage']));
    expect(screen.getByText('an@example.com')).toBeTruthy();
    expect(screen.getByTestId('user-billing')).toBeTruthy();
  });

  it('TestUserDetail_Ban_ReasonRequiredThenBanned', async () => {
    m.session = admin(['ADMIN_VIEW_ALL', 'ADMIN_BAN_USER_ALL']);
    serve(base);
    renderView();
    await screen.findByText('Nguyễn An');
    fireEvent.click(screen.getByRole('button', { name: 'Khoá' }));
    const send = screen.getByRole('button', { name: 'Khoá tài khoản' });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: '  spam  ' } });
    fireEvent.click(send);
    await waitFor(() => expect(m.api).toHaveBeenCalledWith(`/admin/users/${ID}/ban`, { method: 'POST', body: { reason: 'spam' } }));
    expect(await screen.findByText('Bị khoá')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mở khoá' })).toBeTruthy();
  });

  it('TestUserDetail_ModeratorTarget_NoBanButton', async () => {
    m.session = admin(['ADMIN_VIEW_ALL', 'ADMIN_BAN_USER_ALL']);
    serve({ ...base, roles: '{CLIENT,MODERATOR}' });
    renderView();
    await screen.findByText('Nguyễn An');
    expect(screen.queryByRole('button', { name: 'Khoá' })).toBeNull();
  });

  it('TestUserDetail_AdminWithoutBanPermission_NoBanButton', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    serve(base);
    renderView();
    await screen.findByText('Nguyễn An');
    expect(screen.queryByRole('button', { name: 'Khoá' })).toBeNull();
  });

  it('TestUserDetail_AssetsTab_FiltersByOwner', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    const queries = serve(base);
    renderView();
    await screen.findByText('Nguyễn An');
    fireEvent.click(screen.getByRole('tab', { name: /Tài sản/ }));
    await waitFor(() => expect(queries.flat().some((q) => q.dataset === 'assets' && !q.measures
      && q.filters?.[0]?.column === 'owner_id' && q.filters[0].values?.[0] === ID)).toBe(true));
  });

  it('TestUserDetail_Forbidden_ShowsPermissionMessage', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    serve(base, { forbidden: true });
    renderView();
    expect((await screen.findByRole('alert')).textContent).toContain('Bạn không có quyền thực hiện thao tác này');
  });
});

describe('UserDetailView roles', () => {
  const openRoles = async () => {
    renderView();
    await screen.findByText('Nguyễn An');
    fireEvent.click(screen.getByRole('button', { name: 'Sửa vai trò' }));
  };

  it('TestUserDetail_Roles_AddAdminCallsAssignAndShowsIt', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    serve(base);
    await openRoles();
    const save = screen.getByRole('button', { name: 'Lưu' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Quản trị viên/));
    fireEvent.click(save);
    await waitFor(() => expect(m.api).toHaveBeenCalledWith(`/admin/rbac/accounts/${ID}/roles/ADMIN`, { method: 'POST' }));
    expect(await screen.findByText('Client (người thuê/mua), Quản trị viên')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lưu' })).toBeNull();
  });

  it('TestUserDetail_Roles_UntickModeratorCallsRevoke', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    serve({ ...base, roles: '{CLIENT,MODERATOR}' });
    await openRoles();
    fireEvent.click(screen.getByLabelText(/Kiểm duyệt viên/));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(m.api).toHaveBeenCalledWith(`/admin/rbac/accounts/${ID}/roles/MODERATOR`, { method: 'DELETE' }));
    expect(m.api).not.toHaveBeenCalledWith(expect.stringContaining('/roles/CLIENT'), expect.anything());
  });

  it('TestUserDetail_Roles_OwnAdminRoleCannotBeRemoved', async () => {
    m.session = { ...admin(['ADMIN_VIEW_ALL']), accountId: ID };
    serve({ ...base, roles: '{CLIENT,ADMIN}' });
    await openRoles();
    expect((screen.getByLabelText(/Quản trị viên/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText(/Kiểm duyệt viên/) as HTMLInputElement).disabled).toBe(false);
    expect(screen.getByText(/Không gỡ được vai trò quản trị của chính bạn/)).toBeTruthy();
  });

  it('TestUserDetail_Roles_NoAdminPermission_NoEditButton', async () => {
    m.session = admin([]);
    serve(base);
    renderView();
    await screen.findByText('Nguyễn An');
    expect(screen.queryByRole('button', { name: 'Sửa vai trò' })).toBeNull();
  });

  it('TestUserDetail_Roles_ServerError_StaysOpenWithTheError', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    serve(base);
    const fallback = m.api.getMockImplementation()!;
    m.api.mockImplementation(async (path: string, o?: unknown) => {
      if (path.includes('/admin/rbac/')) throw new ApiError(404, 'ROLE_NOT_FOUND', 'role not found');
      return fallback(path, o);
    });
    await openRoles();
    fireEvent.click(screen.getByLabelText(/Kiểm duyệt viên/));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText(/role not found/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeTruthy();
  });

  it('TestRoleChanges_OnlyEditableRolesDiff', () => {
    expect(roleChanges(['CLIENT', 'GUEST'], ['FREELANCER', 'GUEST', 'ADMIN'])).toEqual({ add: ['FREELANCER', 'ADMIN'], remove: ['CLIENT'] });
    expect(roleChanges(['GUEST'], [])).toEqual({ add: [], remove: [] });
  });
});
