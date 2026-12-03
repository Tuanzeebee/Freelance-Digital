import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Job, JobView } from '../../../lib/jobs';
import { requestOpen } from '../../../lib/nav';
import DashboardView from './DashboardView';

const s = vi.hoisted(() => ({ mounts: 0 }));
const api = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api }));
// Role requests are checked against the signed-in account; this one has both workspaces.
vi.mock('@/lib/session', async (orig) => ({ ...(await orig<typeof import('@/lib/session')>()), getSession: () => ({ accountId: 'self', roles: ['BOTH'], wallets: [], email: '', displayName: '', createdAt: 0 }) }));
vi.mock('../freelancer/FreelancerJobListView', () => ({ default: () => <div data-testid="job-list" /> }));

const render = (ui: React.ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const published = { id: 'j1', title: 'Logo quán cà phê', status: 'open' } as Job;

// Stubs expose exactly the wiring under test: which job the wizard opens, and the matching screen's buttons.
vi.mock('../client/ClientPostJobView', async () => {
  const { useState } = await import('react');
  return {
    default: function WizardStub(p: { initialJob?: Job; layout?: string; onContinueToMatching: (j: Job) => void; onSaved?: (j: Job) => void; onCancel?: () => void }) {
      const [mount] = useState(() => ++s.mounts);
      return (
        <div data-testid="wizard">
          {p.initialJob ? `edit:${p.initialJob.id}` : 'new'}#{mount}|{p.layout ?? 'wizard'}
          <button onClick={() => p.onContinueToMatching(published)}>stub-publish</button>
          {p.onSaved && <button onClick={() => p.onSaved?.(p.initialJob as Job)}>stub-saved</button>}
          {p.onCancel && <button onClick={p.onCancel}>stub-cancel</button>}
        </div>
      );
    },
  };
});
const listed = { job: { id: 'j5', title: 'Brief mật', status: 'open', visibility: 'nda' }, attachments: [], applicants_count: 2, access: 'full' } as unknown as JobView;
vi.mock('../client/ClientManageJobs', () => ({
  default: (p: { onEditJob: (v: { job: Job }) => void; onOpenApplicants: (v: JobView, tab?: string) => void; onNavigateToPostJob: () => void; onOpenMatching: (v: JobView) => void }) => (
    <div data-testid="manage-jobs">
      <button onClick={p.onNavigateToPostJob}>stub-new-job</button>
      <button onClick={() => p.onEditJob({ job: { id: 'd1', title: 'Nháp logo', status: 'draft' } as Job })}>stub-edit-draft</button>
      <button onClick={() => p.onEditJob({ job: { id: 'o1', title: 'Logo đang tuyển', status: 'open' } as Job })}>stub-edit-open</button>
      <button onClick={() => p.onOpenApplicants(listed, 'viewers')}>stub-open-viewers</button>
      <button onClick={() => p.onOpenMatching({ job: { id: 'j1', title: 'Logo quán cà phê', status: 'open' } as Job } as JobView)}>stub-open-matching</button>
    </div>
  ),
}));
vi.mock('../freelancer/MyProposalsView', () => ({
  default: (p: { onOpenJob: (id: string) => void }) => (
    <div data-testid="my-proposals">
      <button onClick={() => p.onOpenJob('J7')}>stub-open-job</button>
    </div>
  ),
}));
vi.mock('../freelancer/MyInvitationsView', () => ({ default: () => <div data-testid="my-invitations" /> }));
vi.mock('../freelancer/FreelancerApplyJobView', () => ({ default: (p: { job: JobView }) => <div data-testid="apply">{p.job.job.title}</div> }));
vi.mock('../client/JobApplicantsView', () => ({
  default: (p: { job: JobView; initialTab?: string; onBack: () => void; onOpenContract?: (id: string) => void }) => (
    <div data-testid="applicants">
      {p.job.job.title}|{p.initialTab ?? ''}
      <button onClick={p.onBack}>stub-back</button>
      <button onClick={() => p.onOpenContract?.('k1')}>stub-hire</button>
    </div>
  ),
}));
vi.mock('../contracts/InProgressView', () => ({
  default: (p: { role: string; onOpen: (id: string) => void }) => (
    <div data-testid="in-progress">
      {p.role}
      <button onClick={() => p.onOpen('k1')}>stub-open-board</button>
    </div>
  ),
}));
vi.mock('../contracts/ContractsView', () => ({
  default: (p: { role: string; contractId?: string; initialTab?: string; onOpen: (id: string | null) => void; onTabChange?: (t: string) => void }) => (
    <div data-testid="contracts">
      {p.role}|{p.contractId ?? 'list'}|{p.initialTab ?? 'doc'}
      <button onClick={() => p.onTabChange?.('board')}>stub-board-tab</button>
      <button onClick={() => p.onOpen('k5')}>stub-open-contract</button>
      <button onClick={() => p.onOpen(null)}>stub-contract-list</button>
    </div>
  ),
}));
vi.mock('../client/ClientAIMatchingView', () => ({
  default: (p: { job?: Job; onEditJob: () => void }) => (
    <div data-testid="matching">
      {p.job?.title}
      <button onClick={p.onEditJob}>stub-edit</button>
    </div>
  ),
}));

vi.mock('../marketplace/MyCasesView', () => ({
  default: (p: { initialCase?: string }) => <div data-testid="my-cases">{p.initialCase ?? 'list'}</div>,
}));

// Screens swap through AnimatePresence mode="wait", so every check waits for the exit animation.
const wizardIs = (re: RegExp) => waitFor(() => expect(screen.getByTestId('wizard').textContent).toMatch(re));
const tab = async (label: string) => fireEvent.click(await screen.findByRole('button', { name: label }));

describe('DashboardView post-job wiring', () => {
  it('identifies the current role/page for the shell background and updates it on navigation', async () => {
    const { container } = render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="manage-jobs" />);
    const workspace = container.querySelector('[data-workspace-page]');
    expect(workspace?.getAttribute('data-workspace-page')).toBe('client/manage-jobs');
    expect(workspace?.getAttribute('data-workspace-surface')).toBe('canvas');
    expect(container.querySelector('aside')?.getAttribute('data-workspace-surface')).toBe('nav');
    await tab('stub-new-job');
    await wizardIs(/new/);
    expect(workspace?.getAttribute('data-workspace-page')).toBe('client/post-job');
  });

  afterEach(() => {
    cleanup();
    api.mockReset();
    window.history.replaceState(null, '', '/');
  });

  it('TestDashboard_Reload_RestoresTheJobTabFromTheUrl', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=ai-matching&job=j9');
    api.mockResolvedValue({ job: { id: 'j9', title: 'Website nông sản', status: 'open' }, attachments: [], applicants_count: 0 });
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="ai-matching" />);
    await waitFor(() => expect(screen.getByTestId('matching').textContent).toContain('Website nông sản'));
    expect(api).toHaveBeenCalledWith('/jobs/j9');
    expect(window.location.search).toBe('?v=dashboard&role=client&tab=ai-matching&job=j9');
  });
  it('opens a chat notification conversation and preserves its ID in the URL', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="settings" />);
    act(()=>requestOpen({tab:'messages',conversationId:'chat-123'}));
    await waitFor(()=>{
      const nav=new URLSearchParams(window.location.search);
      expect(nav.get('role')).toBe('client');expect(nav.get('tab')).toBe('messages');expect(nav.get('conversation')).toBe('chat-123');
    });
  });
  it('TestDashboard_History_ReloadAddsNoEntry_EachTabClickAddsOne', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=manage-jobs');
    await new Promise((r) => setTimeout(r, 0));
    const before = window.history.length;
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="manage-jobs" />);
    await screen.findByTestId('manage-jobs');
    expect(window.history.length).toBe(before);
    fireEvent.click(screen.getAllByRole('button', { name: 'Hợp đồng' })[0]);
    await waitFor(() => expect(window.location.search).toContain('tab=contracts'));
    expect(window.history.length).toBe(before + 1);
  });
  it('TestDashboard_RoleSwitchFromTheMenu_KeepsTheRequestedTab', async () => {
    // the account menu sends requestOpen; ClientLayout then passes the new role down as a prop
    const ui = (role: 'client' | 'freelancer') => <DashboardView lang="VN" theme="light" initialUserRole={role} initialActiveSidebar="job-list" />;
    const { container, rerender } = render(ui('freelancer'));
    act(() => requestOpen({ role: 'client', tab: 'manage-jobs' }));
    rerender(<QueryClientProvider client={new QueryClient()}>{ui('client')}</QueryClientProvider>);
    await waitFor(() => expect(container.querySelector('[data-workspace-page]')?.getAttribute('data-workspace-page')).toBe('client/manage-jobs'));
  });
  it('TestDashboard_Sidebar_LeavesActionsToTheirOwnScreens', () => {
    const { container } = render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="post-job" />);
    const sidebar = container.querySelector('aside')!;
    for (const gone of ['Đăng Job mới', 'Đóng / Xóa Job', 'Quên mật khẩu', 'Đăng bán tài sản', 'Client', 'Free']) expect(sidebar.textContent).not.toContain(gone);
    // posting a job is a Manage Jobs sub-page, so that entry stays lit
    expect(screen.getAllByRole('button', { name: 'Quản lý Job' })[0].className).toContain('bg-brand-cobalt');
  });
  it('TestDashboard_FreelancerSidebar_HasNoPortfolioOrProfileEntry', () => {
    const { container } = render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="job-list" />);
    // both open from the account menu / the profile page
    expect(container.querySelector('aside')!.textContent).not.toContain('Portfolio');
    expect(container.querySelector('aside')!.textContent).not.toContain('Hồ sơ của tôi');
    expect(screen.queryByRole('button', { name: 'Profile' })).toBeNull(); // mobile tab
  });
  it('TestDashboard_EarningsOverview_FreelancerOnly', () => {
    const { container, unmount } = render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="job-list" />);
    expect(container.querySelector('aside')!.textContent).toContain('Tổng quan thu nhập');
    unmount();
    const client = render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="manage-jobs" />);
    expect(client.container.querySelector('aside')!.textContent).not.toContain('Tổng quan thu nhập');
    expect(client.container.querySelector('aside')!.textContent).toContain('Tổng quan chi tiêu');
  });
  it('TestDashboard_AssetSearch_KeepsTheQueryInTheUrl', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=asset-search&q=nextjs');
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="asset-search" />);
    const box = await screen.findByRole('textbox', { name: 'Tìm kiếm' });
    expect((box as HTMLInputElement).value).toBe('nextjs');
    fireEvent.change(box, { target: { value: ' flutter ' } });
    fireEvent.submit(box.closest('form')!);
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('q')).toBe('flutter'));
  });
  it('TestDashboard_Contracts_ShowsNoPlaceholder', () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="contracts" />);
    expect(screen.queryByText(/đang được phát triển/)).toBeNull();
  });
  it('keeps duplicate theme and account widgets out of the desktop sidebar', () => {
    const {container}=render(<DashboardView lang="EN" theme="dark" initialUserRole="client" initialActiveSidebar="settings" />);
    const sidebar=container.querySelector('aside');expect(sidebar).toBeTruthy();
    expect(sidebar?.querySelector('#sidebar-theme-toggle-btn')).toBeNull();
    expect(sidebar?.textContent).not.toContain('Theme display');
    expect(sidebar?.textContent).not.toContain('Guest / Client');
  });

  it('TestDashboard_Reload_JobGone_FallsBackToTheList', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=freelancer&tab=apply-job&job=gone');
    api.mockRejectedValue(new Error('404'));
    render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="apply-job" />);
    await screen.findByTestId('job-list');
    await waitFor(() => expect(window.location.search).toBe('?v=dashboard&role=freelancer&tab=job-list'));
  });

  it('TestDashboard_Reload_JobApplicants_RestoresThePage', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=job-applicants&job=j9');
    api.mockResolvedValue({ job: { id: 'j9', title: 'Website nông sản', status: 'open' }, attachments: [], applicants_count: 1 });
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="job-applicants" />);
    await waitFor(() => expect(screen.getByTestId('applicants').textContent).toContain('Website nông sản'));
    expect(api).toHaveBeenCalledWith('/jobs/j9');
    expect(window.location.search).toBe('?v=dashboard&role=client&tab=job-applicants&job=j9');
  });

  it('TestDashboard_Reload_JobApplicants_JobGone_FallsBackToManageJobs', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=job-applicants&job=gone');
    api.mockRejectedValue(new Error('404'));
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="job-applicants" />);
    await screen.findByTestId('manage-jobs');
    await waitFor(() => expect(window.location.search).toBe('?v=dashboard&role=client&tab=manage-jobs'));
  });

  it('TestDashboard_OpenRequest_WithJob_OpensItsPageInTheRequestedRole', async () => {
    api.mockResolvedValue({ job: { id: 'J', title: 'Logo', status: 'open' }, attachments: [], applicants_count: 1 });
    render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="settings" />);
    act(() => requestOpen({ role: 'client', tab: 'job-applicants', jobId: 'J' }));
    await waitFor(() => expect(screen.getByTestId('applicants').textContent).toBe('Logo|applicantsstub-backstub-hire'));
    expect(api).toHaveBeenCalledWith('/jobs/J');
    await waitFor(() => expect(window.location.search).toBe('?role=client&tab=job-applicants&job=J'));
  });

  it('TestDashboard_OpenRequest_AIMatchingWithJob_OpensMatchingForThatJob', async () => {
    api.mockResolvedValue({ job: { id: 'J9', title: 'Thay người', status: 'open' }, attachments: [], applicants_count: 2 });
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="contracts" />);
    act(() => requestOpen({ role: 'client', tab: 'ai-matching', jobId: 'J9' }));
    await waitFor(() => expect(screen.getByTestId('matching').textContent).toContain('Thay người'));
    expect(api).toHaveBeenCalledWith('/jobs/J9');
    await waitFor(() => expect(window.location.search).toBe('?role=client&tab=ai-matching&job=J9'));
  });

  it('TestDashboard_OpenRequest_TabOnly_SwitchesTab', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="settings" />);
    act(() => requestOpen({ role: 'client', tab: 'manage-jobs' }));
    await screen.findByTestId('manage-jobs');
  });

  it('TestDashboard_ManageJobs_OpensTheApplicantsPageOnTheAskedTab_BackReturns', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="manage-jobs" />);
    await tab('stub-open-viewers');
    await waitFor(() => expect(screen.getByTestId('applicants').textContent).toBe('Brief mật|viewersstub-backstub-hire'));
    await waitFor(() => expect(window.location.search).toBe('?role=client&tab=job-applicants&job=j5'));
    await tab('stub-back');
    await screen.findByTestId('manage-jobs');
  });

  it('TestDashboard_FreelancerMenu_ProposalsAndInvitations_OpenTheJob', async () => {
    api.mockResolvedValue({ job: { id: 'J7', title: 'Logo mới', status: 'open' }, attachments: [], applicants_count: 0 });
    render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="job-list" />);
    await tab('Đề xuất của tôi');
    await tab('stub-open-job');
    await waitFor(() => expect(screen.getByTestId('apply').textContent).toBe('Logo mới'));
    expect(api).toHaveBeenCalledWith('/jobs/J7');
    await waitFor(() => expect(window.location.search).toBe('?role=freelancer&tab=apply-job&job=J7'));
    await tab('Lời mời');
    await screen.findByTestId('my-invitations');
    expect(screen.queryByText(/đang được phát triển/)).toBeNull(); // a known tab, not the placeholder
  });

  it('TestDashboard_EditJob_OnlyExplicitEditReopensPublishedJob', async () => {
    render(<DashboardView lang="VN" theme="light" initialActiveSidebar="post-job" />);
    await wizardIs(/^new/);

    await tab('stub-publish');
    expect((await screen.findByTestId('matching')).textContent).toContain('Logo quán cà phê');

    await tab('stub-edit'); // the only way into edit mode
    await wizardIs(/^edit:j1/);

    // a new post from Manage Jobs while editing: a fresh, remounted, empty wizard (not the published job)
    const before = s.mounts;
    await tab('Manage Jobs');
    await tab('stub-new-job');
    await wizardIs(/^new/);
    expect(s.mounts).toBe(before + 1);

    // edit, leave through Manage Jobs (the only way into AI Matching, ADR-058), come back: still a new post
    await tab('Manage Jobs');
    await tab('stub-open-matching');
    await tab('stub-edit');
    await wizardIs(/^edit:j1/);
    await tab('Manage Jobs');
    await tab('stub-open-matching');
    await tab('Manage Jobs');
    await tab('stub-new-job');
    await wizardIs(/^new/);
  }, 15_000); // several AnimatePresence screen swaps; slow under a parallel run

  it('TestDashboard_ManageJobsEdit_OpensTheDraftInTheWizard', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="manage-jobs" />);
    await tab('stub-edit-draft');
    await wizardIs(/^edit:d1.*\|wizard/);
  });

  // spec 2026-10-20-dot1 D14
  const openJobRow = { job: { id: 'o1', title: 'Logo đang tuyển', status: 'open' }, attachments: [], applicants_count: 2, access: 'full' };

  it('TestDashboard_ManageJobsEdit_OpenJob_OpensTheEditPageWithTheJobInTheUrl', async () => {
    api.mockResolvedValue(openJobRow);
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="manage-jobs" />);
    await tab('stub-edit-open');
    await wizardIs(/^edit:o1.*\|edit/);
    expect(api).toHaveBeenCalledWith('/jobs/o1');
    await waitFor(() => expect(window.location.search).toBe('?role=client&tab=edit-job&job=o1'));
  });

  it('TestDashboard_Reload_EditJob_StaysOnTheEditPage', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=edit-job&job=o1');
    api.mockResolvedValue(openJobRow);
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="edit-job" />);
    await wizardIs(/^edit:o1.*\|edit/);
    expect(window.location.search).toBe('?v=dashboard&role=client&tab=edit-job&job=o1');
  });

  it('TestDashboard_Reload_EditJob_NoLongerOpen_FallsBackToManageJobs', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=edit-job&job=o1');
    api.mockResolvedValue({ ...openJobRow, job: { ...openJobRow.job, status: 'closed' } });
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="edit-job" />);
    await screen.findByTestId('manage-jobs');
  });

  it('TestDashboard_EditJob_SavedOrCancelled_BackToManageJobs', async () => {
    api.mockResolvedValue(openJobRow);
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="manage-jobs" />);
    await tab('stub-edit-open');
    await tab('stub-saved');
    await screen.findByTestId('manage-jobs');
    await tab('stub-edit-open');
    await tab('stub-cancel');
    await screen.findByTestId('manage-jobs');
  });

  it('TestDashboard_OpenRequest_Contract_OpensItWithTheIdInTheUrl', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="settings" />);
    act(() => requestOpen({ role: 'freelancer', tab: 'contracts', contractId: 'k7' }));
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('freelancer|k7'));
    await waitFor(() => expect(window.location.search).toBe('?role=freelancer&tab=contracts&contract=k7'));
    await tab('stub-contract-list');
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('freelancer|list'));
    await waitFor(() => expect(window.location.search).toBe('?role=freelancer&tab=contracts'));
  });

  it('TestDashboard_OpenRequest_Case_OpensItOnTheDisputesTabInTheCurrentRole', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="settings" />);
    // a dispute notification: the case number, no role (either side of the case may be reading)
    act(() => requestOpen({ tab: 'disputes', caseNo: 'DSP-2026-000042' }));
    await waitFor(() => expect(screen.getByTestId('my-cases').textContent).toBe('DSP-2026-000042'));
    expect(window.location.search).toContain('role=freelancer');
    // a second request for another case remounts the view on it
    act(() => requestOpen({ tab: 'disputes', caseNo: 'VIO-2026-000007' }));
    await waitFor(() => expect(screen.getByTestId('my-cases').textContent).toBe('VIO-2026-000007'));
  });

  it('TestDashboard_Reload_Contract_RestoresIt', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=contracts&contract=k7');
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="contracts" />);
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('client|k7'));
    await tab('stub-open-contract');
    await waitFor(() => expect(window.location.search).toBe('?v=dashboard&role=client&tab=contracts&contract=k5'));
  });

  it('TestDashboard_FreelancerInProgress_OpensTheContractOnItsBoard_AndTheUrlKeepsIt', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="job-list" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Đang làm' }));
    expect((await screen.findByTestId('in-progress')).textContent).toContain('freelancer');
    await tab('stub-open-board');
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('freelancer|k1|board'));
    await waitFor(() => expect(window.location.search).toBe('?role=freelancer&tab=contracts&contract=k1&ctab=board'));
    await tab('stub-contract-list');
    await waitFor(() => expect(window.location.search).toBe('?role=freelancer&tab=contracts'));
  });

  it('TestDashboard_Reload_BoardTab_RestoresIt_AndTabChangesAreMirrored', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=contracts&contract=k7&ctab=board');
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="contracts" />);
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('client|k7|board'));
    await tab('stub-open-contract'); // another contract opens on its document, not on the last tab
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('client|k5|doc'));
    await waitFor(() => expect(window.location.search).toBe('?v=dashboard&role=client&tab=contracts&contract=k5'));
    await tab('stub-board-tab');
    await waitFor(() => expect(window.location.search).toBe('?v=dashboard&role=client&tab=contracts&contract=k5&ctab=board'));
  });

  it('TestDashboard_OpenRequest_ContractTab_OpensTheBoard', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="settings" />);
    act(() => requestOpen({ tab: 'contracts', contractId: 'k8', contractTab: 'board' }));
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('client|k8|board'));
  });

  it('TestDashboard_Hire_OpensTheNewContract_MenuReturnsToTheList', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=client&tab=job-applicants&job=j9');
    api.mockResolvedValue({ job: { id: 'j9', title: 'Website nông sản', status: 'open' }, attachments: [], applicants_count: 1 });
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="job-applicants" />);
    await tab('stub-hire');
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('client|k1'));
    await tab('Hợp đồng');
    await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain('client|list'));
  });

  it('TestDashboard_ContractsMenu_BothRoles_NoMockupLeft', async () => {
    for (const [role, lang, label] of [['client', 'VN', 'Hợp đồng'], ['freelancer', 'EN', 'Contracts']] as const) {
      render(<DashboardView lang={lang} theme="light" initialUserRole={role} initialActiveSidebar="settings" />);
      fireEvent.click((await screen.findAllByRole('button', { name: label }))[0]); // EN also has the mobile tab
      await waitFor(() => expect(screen.getByTestId('contracts').textContent).toContain(`${role}|list`));
      expect(screen.queryByText(/Smart Contracts/)).toBeNull();
      cleanup();
    }
  });

  it('TestDashboard_MyProjectsMockup_IsGoneForBothRoles', async () => {
    for (const role of ['client', 'freelancer'] as const) {
      render(<DashboardView lang="VN" theme="light" initialUserRole={role} initialActiveSidebar="settings" />);
      expect(screen.queryByRole('button', { name: /Dự án của tôi|My Projects/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Projects' })).toBeNull();
      cleanup();
    }
  });
  it('TestDashboard_Sidebar_HasNoAdminUserManagementItem', () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" />);
    expect(screen.queryByText('Quản lý User (Admin)')).toBeNull();
  });
});
describe('DashboardView tab fallback', () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
  });
  const page = (c: HTMLElement) => c.querySelector('[data-workspace-page]')?.getAttribute('data-workspace-page');

  it('TestDashboard_UnknownTab_OpensTheRoleHome_NotAPlaceholder', async () => {
    const { container } = render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="notifications" />);
    expect(page(container)).toBe('client/spending');
    expect(screen.queryByText(/đang được phát triển|Arbitrum/)).toBeNull();
    await waitFor(() => expect(window.location.search).toContain('tab=spending'));
  });

  it('TestDashboard_RetiredTransactionsTab_OpensTheRealOrders', () => {
    const { container } = render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="transactions" />);
    expect(page(container)).toBe('freelancer/escrow');
    expect(screen.queryByText('Lịch sử giao dịch')).toBeNull(); // no sidebar entry for the sample screen
  });

  it('TestDashboard_NetworkBadge_IsTheRealTestnet', () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="spending" />);
    expect(screen.getByText('Avalanche Fuji · testnet')).toBeTruthy();
  });
});
