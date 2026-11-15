import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OnboardingPageView from './OnboardingPageView';

vi.mock('../../../lib/billing', async (orig) => ({ ...(await orig<typeof import('../../../lib/billing')>()), useBillingMe: () => ({ data: undefined }) }));
vi.mock('../../../lib/session', async (orig) => ({ ...(await orig<typeof import('../../../lib/session')>()), useSession: () => null }));
vi.mock('../../../lib/profile', async original => ({
  ...await original<typeof import('../../../lib/profile')>(), useMyProfile: () => ({ data: null }),
}));

afterEach(cleanup);

describe('OnboardingPageView', () => {
  it('summarizes real preferences, edits every section and completes only on submission', async () => {
    const complete = vi.fn();
    render(<OnboardingPageView lang="EN" currentUser={{ fullName: 'Test Member', email: 'member@example.com' }} onComplete={complete} />);
    const headings = ['How did you hear about Prova?', 'What domains do you work in?', 'What matters most to you on Prova?', 'You’re all set, Test Member!'];
    const advance = async (from: number) => {
      for (const heading of headings.slice(from - 1)) {
        fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
        await screen.findByRole('heading', { name: heading });
      }
    };
    await advance(1);
    const summary = screen.getByRole('region', { name: 'Your Prova Profile' });
    expect(within(summary).getByText('Freelancer / Talent')).toBeTruthy();
    expect(within(summary).getByText('YouTube')).toBeTruthy();
    expect(within(summary).getByText('Web3 & Blockchain')).toBeTruthy();
    expect(within(summary).getByText('UI/UX & Product Design')).toBeTruthy();
    expect(within(summary).getByText('100% Smart Escrow Protection')).toBeTruthy();
    expect(complete).not.toHaveBeenCalled();
    for (const [section, step] of [['Role', 1], ['Source', 2], ['Domains', 3], ['Primary Goal', 4]] as const) {
      fireEvent.click(screen.getByRole('button', { name: `Edit ${section}` }));
      await screen.findByRole('heading', { name: step === 1 ? 'What brings you to Prova today?' : headings[step - 2] });
      if (step === 4) fireEvent.click(screen.getByRole('button', { name: /Instant Global Payouts/ }));
      await advance(step);
    }
    expect(within(screen.getByRole('region', { name: 'Your Prova Profile' })).getByText('Instant Global Payouts')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Complete Onboarding' }));
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ primaryGoal: 'instant_payout', domains: ['web3_blockchain', 'ui_ux_design'] }));
  }, 15_000); // walks the whole survey five times

  it.each([
    ['100% Smart Escrow Protection', 'smart_escrow'],
    ['Instant AI Skill Matching', 'ai_matching'],
    ['On-Chain IP Protection', 'nft_copyright'],
    ['Instant Global Payouts', 'instant_payout'],
  ])('retains the single objective %s and submits its existing ID', async (title, primaryGoal) => {
    const complete = vi.fn();
    render(<OnboardingPageView lang="EN" onComplete={complete} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('How did you hear about Prova?');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('What domains do you work in?');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const goals = await screen.findByRole('group', { name: 'What matters most to you on Prova?' });
    expect(within(goals).getAllByRole('button')).toHaveLength(4);
    fireEvent.click(within(goals).getByRole('button', { name: new RegExp(title) }));
    expect(within(goals).getAllByRole('button', { pressed: true })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByText('What domains do you work in?');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const restored = await screen.findByRole('group', { name: 'What matters most to you on Prova?' });
    expect(within(restored).getByRole('button', { name: new RegExp(title) }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: /Complete Onboarding/ }));
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ primaryGoal }));
  });

  it('renders Vietnamese copy and uses an account empty state', () => {
    render(<OnboardingPageView lang="VN" onComplete={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Bạn tham gia Prova với tư cách nào?' })).toBeTruthy();
    expect(screen.getByText('Thành viên')).toBeTruthy();
    expect(screen.getByText('Tài khoản')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Tiến độ hoàn thành' })).toBeTruthy();
  });

  it('numbers the survey as five steps with no settlement step', async () => {
    render(<OnboardingPageView lang="EN" onComplete={vi.fn()} />);
    expect(screen.getByText('STEP 1/5 • DEFINE YOUR ROLE')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Onboarding progress' }).children).toHaveLength(5);
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('STEP 5/5 • COMPLETE SETUP')).toBeTruthy();
    expect(screen.queryByText(/settlement/i)).toBeNull();
  });

  const toSummary = async () => {
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    return screen.findByRole('button', { name: /Complete Onboarding/ });
  };

  it('shows an error and stays on the summary when saving fails', async () => {
    const complete = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(undefined);
    render(<OnboardingPageView lang="EN" onComplete={complete} />);
    fireEvent.click(await toSummary());
    expect((await screen.findByRole('alert')).textContent).toBe('Could not save your answers. Please try again.');
    expect(screen.getByText('STEP 5/5 • COMPLETE SETUP')).toBeTruthy();
    const retry = screen.getByRole('button', { name: /Complete Onboarding/ }) as HTMLButtonElement;
    expect(retry.disabled).toBe(false);
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it('disables Complete while the answers are being saved', async () => {
    render(<OnboardingPageView lang="EN" onComplete={() => new Promise<void>(() => {})} />);
    const button = await toSummary() as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    fireEvent.click(button);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('exposes the selected role, shared account menu and survey progress', () => {
    render(<OnboardingPageView lang="EN" theme="light" currentUser={{ fullName: 'Test Member', email: 'member@example.com' }} onComplete={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Freelancer \/ Talent/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Account menu' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Survey Progress' }).getAttribute('aria-valuenow')).toBe('20');
  });

  it('shows all seven discovery sources and an accessible selected state', async () => {
    render(<OnboardingPageView lang="EN" onComplete={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const sources = await screen.findByRole('group', { name: 'How did you hear about Prova?' });
    expect(within(sources).getAllByRole('button')).toHaveLength(7);
    expect(within(sources).getByRole('button', { name: /YouTube/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(sources).getByRole('button', { name: /Other/ }));
    expect(within(sources).getByRole('button', { name: /Other/ }).getAttribute('aria-pressed')).toBe('true');
    expect(within(sources).getByRole('button', { name: /YouTube/ }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('progressbar', { name: 'Onboarding Progress' }).getAttribute('aria-valuenow')).toBe('40');
  });

  it.each(['tiktok', 'other'] as const)('preserves %s through back navigation and submits all five steps', async source => {
    const complete = vi.fn();
    render(<OnboardingPageView lang="EN" onComplete={complete} />);
    fireEvent.click(screen.getByRole('button', { name: /Digital Creator/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: source === 'tiktok' ? /TikTok/ : /Other/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect((await screen.findByRole('button', { name: /Digital Creator/ })).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('button', { name: /TikTok/ });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('What domains do you work in?');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('What matters most to you on Prova?');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: /Complete Onboarding/ }));
    expect(complete).toHaveBeenCalledWith({ role: 'creator', source, domains: ['web3_blockchain', 'ui_ux_design'], primaryGoal: 'smart_escrow' });
  });

  it('offers twelve domains, retains at least one and submits changed selections', async () => {
    const complete = vi.fn();
    render(<OnboardingPageView lang="EN" onComplete={complete} />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('button', { name: /YouTube/ });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const domains = await screen.findByRole('group', { name: 'What domains do you work in?' });
    expect(within(domains).getAllByRole('button')).toHaveLength(12);
    expect(within(domains).getAllByRole('button', { pressed: true })).toHaveLength(2);
    fireEvent.click(within(domains).getByRole('button', { name: /UI\/UX & Product Design/ }));
    fireEvent.click(within(domains).getByRole('button', { name: /Web3 & Blockchain/ }));
    expect(within(domains).getAllByRole('button', { pressed: true })).toHaveLength(1);
    fireEvent.click(within(domains).getByRole('button', { name: /Mobile App/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('What matters most to you on Prova?');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    const restored = await screen.findByRole('group', { name: 'What domains do you work in?' });
    expect(within(restored).getByRole('button', { name: /Mobile App/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByText('What matters most to you on Prova?');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: /Complete Onboarding/ }));
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ domains: ['web3_blockchain', 'mobile_app'] }));
  });
});
