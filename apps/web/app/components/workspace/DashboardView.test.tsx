import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { Job } from '../../../lib/jobs';
import DashboardView from './DashboardView';

const s = vi.hoisted(() => ({ mounts: 0 }));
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
  afterEach(cleanup);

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
});
