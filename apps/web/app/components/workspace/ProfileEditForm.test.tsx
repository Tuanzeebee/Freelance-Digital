import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ApiError } from '../../../lib/api';
import ProfileView, { type FreelancerProfileData } from './ProfileView';

vi.mock('../../../lib/session', () => ({ useSession: () => ({ accountId: 'me', email: '', displayName: 'Me', roles: [], wallets: [] }), canSell: () => true }));
vi.mock('../auth/TwoFactorAuthView', () => ({ default: () => null }));
vi.mock('../auth/KycVerificationView', () => ({ default: () => null }));
vi.mock('./ProfileOverviewPanel', () => ({ default: () => null }));
vi.mock('./LinkedWalletsPanel', () => ({ default: () => null }));
vi.mock('./ProfileSkillsEditor', () => ({ default: () => null }));
vi.mock('wagmi', () => ({ useConnections: () => [], useAccount: () => ({}) }));

const base: Partial<FreelancerProfileData> = {
  id: 'me', name: 'Ann', handle: '@ann', role: 'Smart contract developer', bio: '',
  location: 'Hà Nội', country: 'VN', timezone: 'Asia/Ho_Chi_Minh',
  github: 'https://github.com/legacy', twitter: '', telegram: 'prova_support', portfolioUrl: 'https://ann.dev', email: '',
};
function mount(onSaveProfile = vi.fn(async () => {}), profileData: Partial<FreelancerProfileData> = base, initialTab: 'edit' | 'overview' = 'edit') {
  render(<QueryClientProvider client={new QueryClient()}>
    <ProfileView lang="EN" theme="light" profileData={profileData} onSaveProfile={onSaveProfile} initialTab={initialTab} />
  </QueryClientProvider>);
  return onSaveProfile;
}
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
afterEach(cleanup);

describe('profile header facts', () => {
  it('gives role, place and timezone their own icons and links every network', () => {
    mount(undefined, base, 'overview');
    const role = screen.getByTitle('Professional Title / Role');
    expect(role.textContent).toBe('Smart contract developer');
    expect(role.querySelector('svg')).toBeTruthy();
    const place = screen.getByTitle('Location / City');
    expect(place.textContent).toBe('Hà Nội, Vietnam');
    expect(place.querySelector('svg')).toBeTruthy();
    expect(screen.getByTitle('Asia/Ho_Chi_Minh').textContent).toContain('UTC+07:00');
    expect(screen.getByRole('link', { name: 't.me/prova_support' }).getAttribute('href')).toBe('https://t.me/prova_support');
    expect(screen.getByRole('link', { name: 'github.com/legacy' }).getAttribute('href')).toBe('https://github.com/legacy'); // legacy pasted URL
    expect(screen.getByRole('link', { name: 'ann.dev' }).getAttribute('target')).toBe('_blank');
  });
});

describe('profile edit form', () => {
  it('puts Telegram with the other networks, once', () => {
    mount();
    expect(screen.getAllByLabelText('Telegram Username')).toHaveLength(1);
    const social = screen.getByRole('heading', { name: 'Social Profiles & Web3 Wallets' }).parentElement!;
    expect(within(social).getByLabelText('Telegram Username')).toBeTruthy();
  });

  it('picks the country and a Vietnamese province from lists and saves them', async () => {
    const onSave = mount(undefined, { ...base, country: '', location: '' });
    const country = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.change(country, { target: { value: 'viet' } });
    fireEvent.click(screen.getByRole('option', { name: /Vietnam/ }));
    const province = screen.getByRole('combobox', { name: 'Location / City' });
    fireEvent.change(province, { target: { value: 'da nang' } });
    fireEvent.click(screen.getByRole('option', { name: 'Đà Nẵng' }));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ country: 'VN', location: 'Đà Nẵng' })));
  });

  it('drops a Vietnamese province for another country and lets the city be typed', () => {
    mount();
    const country = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.change(country, { target: { value: 'japan' } });
    fireEvent.click(screen.getByRole('option', { name: /Japan/ }));
    const city = screen.getByRole('textbox', { name: 'Location / City' }) as HTMLInputElement;
    expect(city.value).toBe('');
    fireEvent.change(city, { target: { value: 'Osaka' } });
    expect(city.value).toBe('Osaka');
  });

  it('picks the timezone from a list or from the browser', () => {
    mount(undefined, { ...base, timezone: '' });
    const zone = screen.getByRole('combobox', { name: 'Working Timezone' }) as HTMLInputElement;
    fireEvent.click(screen.getByRole('button', { name: /Use this browser's timezone/ }));
    expect(zone.value).toMatch(/^\(UTC[+−]\d{2}:\d{2}\) /);
    fireEvent.change(zone, { target: { value: 'ho chi minh' } });
    fireEvent.click(screen.getByRole('option', { name: /Ho Chi Minh/ }));
    expect(zone.value).toBe('(UTC+07:00) Ho Chi Minh');
  });

  it('keeps only the username of a pasted link and reports a wrong one under its field', async () => {
    const onSave = mount();
    const github = screen.getByLabelText('GitHub Username') as HTMLInputElement;
    fireEvent.change(github, { target: { value: 'https://github.com/octocat' } });
    expect(github.value).toBe('octocat');
    const telegram = screen.getByLabelText('Telegram Username') as HTMLInputElement;
    fireEvent.change(telegram, { target: { value: 'abc' } });
    save();
    const message = await screen.findByText(/A Telegram username is 5–32/);
    expect(telegram.getAttribute('aria-describedby')).toBe(message.id);
    expect(telegram.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(telegram);
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(telegram, { target: { value: 'prova_team' } });
    expect(screen.queryByText(/A Telegram username is 5–32/)).toBeNull();
  });

  it('takes fresh data in place on the same tab, without overwriting an unsaved edit', () => {
    const view = (data: Partial<FreelancerProfileData>) => <QueryClientProvider client={new QueryClient()}>
      <ProfileView lang="EN" theme="light" profileData={data} onSaveProfile={vi.fn()} initialTab="edit" />
    </QueryClientProvider>;
    const { rerender } = render(view(base));
    rerender(view({ ...base, name: 'Ann Updated' })); // e.g. after an avatar upload or a refetch
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeTruthy();
    expect((document.getElementById('profile-edit-name') as HTMLInputElement).value).toBe('Ann Updated');
    fireEvent.change(document.getElementById('profile-edit-name')!, { target: { value: 'Typing…' } });
    rerender(view({ ...base, name: 'Ann Again', bio: 'New bio' }));
    expect((document.getElementById('profile-edit-name') as HTMLInputElement).value).toBe('Typing…');
    expect(screen.getByText('Ann Again', { selector: 'h1 span' })).toBeTruthy(); // the header shows saved data
  });

  it('shows a server field error under that field and a general error next to Save', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new ApiError(400, 'INVALID_PORTFOLIO_URL', 'portfolio_url is invalid')).mockRejectedValueOnce(new Error('Network down'));
    mount(onSave);
    const portfolio = screen.getByLabelText('Personal Portfolio URL') as HTMLInputElement;
    fireEvent.change(portfolio, { target: { value: 'https://new.example' } });
    save();
    expect(await screen.findByText(/The portfolio link must be a full web address/)).toBeTruthy();
    expect(document.activeElement).toBe(portfolio);
    fireEvent.change(portfolio, { target: { value: 'https://other.example' } });
    save();
    expect((await screen.findByRole('alert')).textContent).toBe('Network down');
  });
});
