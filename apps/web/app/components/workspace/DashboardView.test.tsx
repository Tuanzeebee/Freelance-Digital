import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { Job } from '../../../lib/jobs';
import DashboardView from './DashboardView';

const s = vi.hoisted(() => ({ mounts: 0 }));
const api = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/api', async (orig) => ({ ...(await orig<typeof import('../../../lib/api')>()), api }));
vi.mock('../freelancer/FreelancerJobListView', () => ({ default: () => <div data-testid="job-list" /> }));

const render = (ui: React.ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const published = { id: 'j1', title: 'Logo quán cà phê', status: 'open' } as Job;

// Stubs expose exactly the wiring under test: which job the wizard opens, and the matching screen's buttons.
vi.mock('../client/ClientPostJobView', async () => {
  const { useState } = await import('react');
  return {
    default: function WizardStub(p: { initialJob?: Job; onContinueToMatching: (j: Job) => void }) {
      const [mount] = useState(() => ++s.mounts);
      return (
        <div data-testid="wizard">
          {p.initialJob ? `edit:${p.initialJob.id}` : 'new'}#{mount}
          <button onClick={() => p.onContinueToMatching(published)}>stub-publish</button>
        </div>
      );
    },
  };
});
vi.mock('../client/ClientManageJobs', () => ({
  default: (p: { onEditJob: (v: { job: Job }) => void }) => (
    <div data-testid="manage-jobs">
      <button onClick={() => p.onEditJob({ job: { id: 'd1', title: 'Nháp logo', status: 'draft' } as Job })}>stub-edit-draft</button>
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

// Screens swap through AnimatePresence mode="wait", so every check waits for the exit animation.
const wizardIs = (re: RegExp) => waitFor(() => expect(screen.getByTestId('wizard').textContent).toMatch(re));
const tab = async (label: string) => fireEvent.click(await screen.findByRole('button', { name: label }));

describe('DashboardView post-job wiring', () => {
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

  it('TestDashboard_Reload_JobGone_FallsBackToTheList', async () => {
    window.history.replaceState(null, '', '/?v=dashboard&role=freelancer&tab=apply-job&job=gone');
    api.mockRejectedValue(new Error('404'));
    render(<DashboardView lang="VN" theme="light" initialUserRole="freelancer" initialActiveSidebar="apply-job" />);
    await screen.findByTestId('job-list');
    await waitFor(() => expect(window.location.search).toBe('?v=dashboard&role=freelancer&tab=job-list'));
  });

  it('TestDashboard_EditJob_OnlyExplicitEditReopensPublishedJob', async () => {
    render(<DashboardView lang="VN" theme="light" initialActiveSidebar="post-job" />);
    await wizardIs(/^new/);

    await tab('stub-publish');
    expect((await screen.findByTestId('matching')).textContent).toContain('Logo quán cà phê');

    await tab('stub-edit'); // the only way into edit mode
    await wizardIs(/^edit:j1/);

    // "Đăng Job mới" while editing: a fresh, remounted, empty wizard (not the published job)
    const before = s.mounts;
    fireEvent.click(screen.getAllByText('Đăng Job mới')[0]);
    await wizardIs(/^new/);
    expect(s.mounts).toBe(before + 1);

    // edit, leave via the mobile tabs, come back: still a new post
    await tab('AI Match');
    await tab('stub-edit');
    await wizardIs(/^edit:j1/);
    await tab('AI Match');
    await tab('Post Job');
    await wizardIs(/^new/);
  });

  it('TestDashboard_ManageJobsEdit_OpensTheDraftInTheWizard', async () => {
    render(<DashboardView lang="VN" theme="light" initialUserRole="client" initialActiveSidebar="manage-jobs" />);
    await tab('stub-edit-draft');
    await wizardIs(/^edit:d1/);
  });

  it('TestDashboard_MyProjectsMockup_IsGoneForBothRoles', async () => {
    for (const role of ['client', 'freelancer'] as const) {
      render(<DashboardView lang="VN" theme="light" initialUserRole={role} initialActiveSidebar="settings" />);
      expect(screen.queryByRole('button', { name: /Dự án của tôi|My Projects/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Projects' })).toBeNull();
      cleanup();
    }
  });
});
