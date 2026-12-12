import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { Session } from '../../../lib/session';
import AdminWorkspaceView from './AdminWorkspaceView';

const m = vi.hoisted(() => ({ session: null as Session | null, waiting: 0, refunds: 0 }));
vi.mock('../../../lib/billingAdmin', () => ({ useMismatches: () => ({ data: Array.from({ length: m.waiting }, (_, i) => ({ id: i })) }) }));
vi.mock('../../../lib/refunds', () => ({ REFUND_LIMIT: 200, useRefunds: () => ({ data: Array.from({ length: m.refunds }, (_, i) => ({ id: i })) }) }));
vi.mock('./RefundQueueView', () => ({ default: () => <div data-testid="refund-queue" /> }));
vi.mock('./BillingAdminOverview', () => ({ default: () => <div data-testid="billing-overview" /> }));
vi.mock('./MismatchQueueView', () => ({ default: () => <div data-testid="mismatch-queue" /> }));
vi.mock('./PlanConfigView', () => ({ default: () => <div data-testid="plan-config" /> }));
vi.mock('../../../lib/session', async (orig) => ({ ...(await orig<typeof import('../../../lib/session')>()), useSession: () => m.session }));
vi.mock('./KycReviewView', () => ({ default: () => <div data-testid="kyc-review" /> }));
vi.mock('./SkillProposalsView', () => ({ default: () => <div data-testid="skill-proposals" /> }));
vi.mock('./AdminDemoFlows', () => ({ default: () => <div data-testid="demo-flows" /> }));
vi.mock('./EntityListView', () => ({
  default: (p: { preset: { dataset: string }; onRowClick?: (row: string[], cols: { key: string; type: string }[]) => void }) => (
    <button data-testid={`list-${p.preset.dataset}`} onClick={() => p.onRowClick?.(['u-1', 'acct-9'], [{ key: 'id', type: 'id' }, { key: 'account_id', type: 'id' }])}>open</button>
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
  window.history.replaceState(null, '', '/');
});

describe('AdminWorkspaceView (Prova Admin)', () => {
  it('TestAdminWorkspace_BillingGroup_PlanSettingsOnlyForSuperAdmin', () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    m.waiting = 2;
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    expect(screen.getByText('GÓI & CREDIT')).toBeTruthy();
    for (const l of ['Gói & doanh thu', 'Thuê bao', 'Hoá đơn gói', 'Đối soát']) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
    expect(screen.getByText('2')).toBeTruthy(); // waiting reconciliations badge
    expect(screen.queryByText('Cấu hình gói')).toBeNull();
    cleanup();
    m.waiting = 0;
    m.session = admin(['ADMIN_VIEW_ALL'], ['ADMIN', 'SUPER_ADMIN']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="admin-plans" />);
    expect(screen.getByTestId('plan-config')).toBeTruthy();
  });

  it('TestAdminWorkspace_SubscriptionRow_OpensItsAccount', async () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="admin-subscriptions" />);
    fireEvent.click(screen.getByTestId('list-billing_subscriptions'));
    expect((await screen.findByTestId('user-detail')).textContent).toBe('acct-9');
    cleanup();
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="admin-mismatches" />);
    expect(screen.getByTestId('mismatch-queue')).toBeTruthy();
  });

  it('TestAdminWorkspace_RefundTab_ShowsTheQueueAndItsCount', () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    m.refunds = 6;
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="admin-refunds" />);
    expect(screen.getByTestId('refund-queue')).toBeTruthy();
    expect(screen.getByText('6')).toBeTruthy();
    m.refunds = 0;
  });

  it('TestAdminWorkspace_Sidebar_ThreeGroupsAndDashboardByDefault', () => {
    m.session = admin(['ADMIN_VIEW_ALL', 'KYC_REVIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" />);
    for (const t of ['TỔNG QUAN', 'QUẢN LÝ', 'DEMO (MÔ PHỎNG)']) expect(screen.getByText(t)).toBeTruthy();
    expect(document.querySelector('[data-workspace-page="admin/admin-dashboard"]')).toBeTruthy();
    expect(screen.getByText('Prova Admin')).toBeTruthy();
    expect(screen.getAllByText('Người dùng').length).toBeGreaterThan(0);
  });

  it('TestAdminWorkspace_English_Labels', () => {
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="EN" theme="light" />);
    for (const t of ['OVERVIEW', 'MANAGE', 'DEMO (SIMULATED)']) expect(screen.getByText(t)).toBeTruthy();
  });

  it('TestAdminWorkspace_SkillTab_OnlyWithPermission', () => {
    m.session = admin(['ADMIN_VIEW_ALL', 'SKILL_CATALOG_MANAGE_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="skill-proposals" />);
    expect(screen.getByTestId('skill-proposals')).toBeTruthy();
    expect(screen.getAllByText('Kỹ năng chờ duyệt').length).toBeGreaterThan(0);
    cleanup();
    m.session = admin(['ADMIN_VIEW_ALL']);
    render(<AdminWorkspaceView lang="VN" theme="light" initialTab="skill-proposals" />);
    expect(screen.queryByTestId('skill-proposals')).toBeNull();
    expect(screen.queryByText('Kỹ năng chờ duyệt')).toBeNull();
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
});
