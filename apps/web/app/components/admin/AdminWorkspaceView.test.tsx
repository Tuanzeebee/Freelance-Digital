import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { Session } from '../../../lib/session';
import AdminWorkspaceView from './AdminWorkspaceView';

const m = vi.hoisted(() => ({
  session: null as Session | null,
  queues: null as null | { kyc: number | null; oldestKyc: string | null; disputes: number | null; violations: number | null; overdue: number | null; overdueDisputes?: number | null; overdueViolations?: number | null; disputedOrders: number | null },
}));
vi.mock('../../../lib/session', async (orig) => ({ ...(await orig<typeof import('../../../lib/session')>()), useSession: () => m.session }));
vi.mock('../../../lib/adminQuery', async (orig) => ({
  ...(await orig<typeof import('../../../lib/adminQuery')>()),
  useAdminQueues: () => ({ queues: m.queues, isLoading: false, error: null, refetch: () => {} }),
  useUserSearch: (q: string) => ({
    hits: q.length >= 2 ? [{ id: 'u-7', name: 'Lâm Khuê', email: 'khue@prova.vn', banned: false }] : [],
    searching: false,
    error: null,
  }),
}));
vi.mock('./KycReviewView', () => ({ default: () => <div data-testid="kyc-review" /> }));
vi.mock('./AdminDemoFlows', () => ({ default: () => <div data-testid="demo-flows" /> }));
vi.mock('./EntityListView', () => ({
  default: (p: { preset: { dataset: string }; onRowClick?: (row: string[], cols: { key: string; type: string }[]) => void }) => (
    <button data-testid={`list-${p.preset.dataset}`} onClick={() => p.onRowClick?.(['u-1'], [{ key: 'id', type: 'id' }])}>open</button>
  ),
}));
vi.mock('./AdminQueryView', () => ({
  default: (p: { initial?: { spec: { dataset: string } }; onSaved?: (id: string) => void }) => (
    <button data-testid="admin-query" onClick={() => p.onSaved?.('d9')}>{p.initial?.spec.dataset ?? 'empty'}</button>
  ),
}));
vi.mock('./AdminDashboardView', () => ({
  default: (p: { initialId?: string; onEditWidget: (w: unknown, id: string | null) => void; onUnsavedChange?: (u: boolean) => void }) => (
    <>
      <button data-testid="admin-dashboard" onClick={() => p.onEditWidget({ id: 'w', title: 'W', viz: 'kpi', size: 1, query: { dataset: 'orders' } }, 'd1')}>
        {p.initialId ?? 'none'}
      </button>
      <button data-testid="make-unsaved" onClick={() => p.onUnsavedChange?.(true)}>dirty</button>
    </>
  ),
}));
vi.mock('./RowDrawer', () => ({
  default: (p: { dataset: string; onClose: () => void }) => <button data-testid="row-drawer" onClick={p.onClose}>{p.dataset}</button>,
}));
vi.mock('./UserDetailView', () => ({ default: (p: { userId: string }) => <div data-testid="user-detail">{p.userId}</div> }));

const admin = (permissions: string[], roles = ['ADMIN']): Session =>
  ({ accountId: 'a', email: '', displayName: 'Ad', roles, wallets: [], createdAt: 0, permissions });

afterEach(() => {
  cleanup();
  m.queues = null;
  window.history.replaceState(null, '', '/');
});

describe('AdminWorkspaceView (Prova Admin)', () => {
  it('TestAdminWorkspace_Sidebar_ThreeGroupsAndDashboardByDefault', () => {
    m.session = admin(['ADMIN_VIEW_ALL', 'KYC_REVIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    for (const t of ['Tổng quan', 'Quản lý', 'Demo (mô phỏng)']) expect(screen.getByText(t)).toBeTruthy();
    expect(document.querySelector('[data-workspace-page="admin/admin-dashboard"]')).toBeTruthy();
    expect(screen.getAllByText('Prova Admin').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Người dùng').length).toBeGreaterThan(0);
  });

  it('TestAdminWorkspace_English_Labels', () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="EN" theme="light" />);
    for (const t of ['Overview', 'Manage', 'Demo (simulated)']) expect(screen.getByText(t)).toBeTruthy();
  });

  it('TestAdminWorkspace_KycTab_NeedsThePermission', () => {
    m.session = admin(['ADMIN_VIEW_ALL', 'KYC_REVIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="kyc-review" />);
    expect(screen.getByTestId('kyc-review')).toBeTruthy();
    cleanup();
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="kyc-review" />);
    expect(screen.queryByTestId('kyc-review')).toBeNull();
    expect(screen.queryByText('Duyệt KYC')).toBeNull();
    expect(document.querySelector('[data-workspace-page="admin/admin-dashboard"]')).toBeTruthy();
  });

  it('TestAdminWorkspace_DemoTab_IsLabelledAndMirrorsTheUrl', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    fireEvent.click(screen.getAllByText('Luồng mô phỏng')[0]);
    expect(await screen.findByTestId('demo-flows')).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get('tab')).toBe('demo-flows');
  });

  it('TestAdminWorkspace_UnknownTab_FallsBackToTheDashboard', () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="verify" />);
    expect(document.querySelector('[data-workspace-page="admin/admin-dashboard"]')).toBeTruthy();
  });

  it('TestAdminWorkspace_RoleBadge_ShowsSuperAdmin', () => {
    m.session = admin(['ADMIN_VIEW_ALL'], ['CLIENT', 'SUPER_ADMIN']);
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    expect(screen.getByText('SUPER_ADMIN')).toBeTruthy();
  });

  it('TestAdminWorkspace_UsersTab_OpensAUserAndMirrorsTheUrl', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="admin-users" />);
    fireEvent.click(await screen.findByTestId('list-users'));
    expect((await screen.findByTestId('user-detail')).textContent).toBe('u-1');
    const q = new URLSearchParams(window.location.search);
    expect([q.get('tab'), q.get('user')]).toEqual(['admin-user', 'u-1']);
    fireEvent.click(screen.getAllByRole('button', { name: /Người dùng/ })[0]);
    expect(await screen.findByTestId('list-users')).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get('user')).toBeNull();
  });

  it('TestAdminWorkspace_UserTabWithoutId_FallsBackToTheUserList', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="admin-user" />);
    expect(await screen.findByTestId('list-users')).toBeTruthy();
  });

  it('TestAdminWorkspace_ListTabs_RowOpensTheDrawer', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    for (const [tab, dataset] of [['admin-jobs', 'jobs'], ['admin-assets', 'assets'], ['admin-orders', 'orders'], ['admin-cases', 'cases']]) {
      render(<AdminWorkspaceView lang="VN" theme="light" initialTab={tab} />);
      fireEvent.click(await screen.findByTestId(`list-${dataset}`));
      const drawer = await screen.findByTestId('row-drawer');
      expect(drawer.textContent).toBe(dataset);
      fireEvent.click(drawer);
      expect(screen.queryByTestId('row-drawer')).toBeNull();
      cleanup();
    }
  });

  it('TestAdminWorkspace_QueryTab_ShowsTheBuilder', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="admin-query" />);
    expect(await screen.findByTestId('admin-query')).toBeTruthy();
  });

  it('TestAdminWorkspace_EditWidget_OpensTheQueryAndSavesBackToTheDashboard', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    fireEvent.click(await screen.findByTestId('admin-dashboard'));
    const q = await screen.findByTestId('admin-query');
    expect(q.textContent).toBe('orders');
    fireEvent.click(q);
    expect((await screen.findByTestId('admin-dashboard')).textContent).toBe('d9');
  });

  it('TestAdminWorkspace_LeavingADashboardWithUnsavedEdits_AsksFirst', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    fireEvent.click(await screen.findByTestId('make-unsaved'));
    fireEvent.click(screen.getAllByRole('button', { name: /Người dùng/ })[0]);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('admin-dashboard')).toBeTruthy();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getAllByRole('button', { name: /Người dùng/ })[0]);
    expect(await screen.findByTestId('list-users')).toBeTruthy();
    confirm.mockRestore();
  });

  it('TestAdminWorkspace_NavCounts_ShowWaitingWork', () => {
    m.session = admin(['ADMIN_VIEW_ALL', 'KYC_REVIEW_ALL']);
    m.queues = { kyc: 7, oldestKyc: null, disputes: 2, violations: 1, overdue: 1, disputedOrders: 0 };
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    expect(screen.getByRole('button', { name: /Duyệt KYC\s*7/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tranh chấp & vi phạm\s*3/ })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Đơn hàng & thanh toán$/ }).length).toBe(2);
  });

  it('TestAdminWorkspace_CtrlK_FindsAUserAndOpensTheirPage', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    const box = await screen.findByRole('combobox');
    fireEvent.change(box, { target: { value: 'khue' } });
    expect(await screen.findByText('Lâm Khuê')).toBeTruthy();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect((await screen.findByTestId('user-detail')).textContent).toBe('u-7');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('TestAdminWorkspace_Palette_JumpsToAScreenAndEscCloses', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    fireEvent.click(screen.getAllByRole('button', { name: /Tìm user hoặc chuyển màn/ })[0]);
    const box = await screen.findByRole('combobox');
    fireEvent.change(box, { target: { value: 'truy' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(await screen.findByTestId('admin-query')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /Tìm user hoặc chuyển màn/ })[0]);
    await screen.findByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('TestAdminWorkspace_Rail_CollapsesAndIsRemembered', () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    localStorage.removeItem('prova_admin_rail');
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn thanh bên' }));
    expect(localStorage.getItem('prova_admin_rail')).toBe('1');
    expect(screen.getByRole('button', { name: 'Mở rộng thanh bên' })).toBeTruthy();
    cleanup();
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    expect(screen.getByRole('button', { name: 'Mở rộng thanh bên' })).toBeTruthy();
    localStorage.removeItem('prova_admin_rail');
  });
});
