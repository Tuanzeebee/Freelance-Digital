import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import type { Job } from '../../../lib/jobs';
import ClientAISuggest from './ClientAISuggest';

const job = {
  id: 'j1', title: 'Thiết kế landing page', category: 'design', level: 'beginner', skills: ['Figma'], description: 'Landing page cho app',
  budget_type: 'range', budget_min_vnd: 1_000_000, budget_max_vnd: 2_000_000, duration_days: 10,
} as Job;

const noop = () => {};

describe('ClientAISuggest', () => {
  afterEach(cleanup);

  it('derives the tiers from the client budget and labels them as a demo estimate', () => {
    render(<ClientAISuggest lang="VN" theme="light" job={job} onBack={noop} onNext={noop} />);
    const body = (document.body.textContent ?? '').replace(/ /g, ' ');
    expect(body).toContain('1.000.000 ₫');
    expect(body).toContain('2.000.000 ₫');
    expect(body).toContain('2.600.000 ₫'); // premium upper bound = max * 1.3
    expect(screen.getByText(/Ước lượng tham khảo — demo/)).toBeTruthy();
    expect(body).not.toMatch(/82\/100|96\.8%|v3\.2|USDC|1,248/);
    expect(screen.getByText('Thiết kế landing page')).toBeTruthy();
  });

  it('still shows the tiers when the category is unknown', () => {
    render(<ClientAISuggest lang="VN" theme="light" job={{ ...job, category: '' }} onBack={noop} onNext={noop} />);
    expect((document.body.textContent ?? '').replace(/ /g, ' ')).toContain('2.600.000 ₫');
    expect(screen.queryByText(/Chọn một job/)).toBeNull();
  });

  it('shows a short hint instead of numbers when there is no job', () => {
    render(<ClientAISuggest lang="EN" theme="light" onBack={noop} onNext={noop} />);
    expect(screen.getByText(/Pick a job/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/USDC|₫/);
  });
});
