import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MyProfileView from './MyProfileView';
import { api } from '../../../lib/api';
import { syncSessionProfile } from '../../../lib/session';

vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
vi.mock('../../../lib/session', () => ({ useSession: () => ({ accountId: 'wallet-account', email: '', displayName: 'Wallet User', wallets: ['0x1234'] }), syncSessionProfile: vi.fn() }));
vi.mock('../auth/TwoFactorAuthView', () => ({ default: () => null }));
vi.mock('../auth/KycVerificationView', () => ({ default: () => null }));
vi.mock('./ProfileOverviewPanel', () => ({ default: () => null }));
vi.mock('./LinkedWalletsPanel', () => ({ default: () => 'Linked wallets panel' }));
vi.mock('./ProfileSkillsEditor', () => ({ default: ({ onSaved }: { onSaved?: (message: string) => void }) => <button onClick={() => onSaved?.('Skills saved successfully!')}>Fake skills save</button> }));
vi.mock('wagmi', () => ({ useConnections: () => [], useAccount: () => ({}) }));
const profile = { id: 'wallet-account', username: 'wallet-user', display_name: 'Wallet User', bio: '', headline: '', country: '', skills: [], rating_count: 0, kyc_status: 'none', updated_at: 'v1' };
const overview = { rating_average: '0', review_count: 0, completed_projects: 0, nfts_owned: 0, linked_wallets: 1, totp_enabled: false, reputation_score: null, reputation_history: [], earnings: [], unknown_earnings: 0, activities: [] };
function renderProfile() {
 return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MyProfileView lang="EN" theme="light" /></QueryClientProvider>);
}
beforeEach(() => { vi.clearAllMocks(); vi.mocked(api).mockImplementation(async path => path === '/profiles/me/overview' ? overview : profile); });
afterEach(cleanup);
describe('own wallet profile', () => {
 it('uses real overview counts and status in the restored hero actions', async () => {
  vi.mocked(api).mockImplementation(async path => path === '/profiles/me/overview' ? { ...overview, nfts_owned: 7, totp_enabled: true } : profile);
  renderProfile();
  await screen.findByRole('button', { name: '7 Portfolio NFTs' });
  expect(screen.getByRole('button', { name: '2FA Active' })).toBeTruthy();
  expect(screen.queryByText('Top Rated Freelancer')).toBeNull();
  expect(screen.queryByText('ON-CHAIN')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '1 Linked Web3 Wallets' }));
  // The list, link and unlink live in LinkedWalletsPanel (its own tests).
  expect(screen.getByText('Linked wallets panel')).toBeTruthy();
 });
 it('opens the wallet tab directly when coming back from a reload to detect a new wallet', async () => {
  window.history.replaceState(null, '', '/?v=dashboard&tab=profile&linkWallet=okx');
  try {
   renderProfile();
   expect(await screen.findByText('Linked wallets panel')).toBeTruthy();
  } finally {
   window.history.replaceState(null, '', '/');
  }
 });
 it('shows the same success toast as the other profile saves when skills are saved', async () => {
  renderProfile();
  fireEvent.click(await screen.findByRole('button', { name: 'Skill Tags & Expertise' }));
  fireEvent.click(screen.getByRole('button', { name: 'Fake skills save' }));
  expect(await screen.findByText('Skills saved successfully!')).toBeTruthy();
 });
 it('loads the real identity and saves a name without requiring optional personal details', async () => {
  renderProfile();
  await screen.findByText('@wallet-user');
  expect(screen.queryByText('Nguyễn Minh Anh')).toBeNull();
  expect(screen.queryByText('minhanh.dev@prova.network')).toBeNull();
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit Profile' })[0]);
  fireEvent.change(screen.getByDisplayValue('Wallet User'), { target: { value: 'My Chat Name' } });
  vi.mocked(api).mockResolvedValueOnce({ ...profile, display_name: 'My Chat Name', updated_at: 'v2' });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/profiles/me', { method: 'PATCH', body: { display_name: 'My Chat Name' } }));
  await waitFor(() => expect(syncSessionProfile).toHaveBeenCalledWith('wallet-account', expect.objectContaining({ display_name: 'My Chat Name' })));
  await screen.findByText('My Chat Name', { selector: 'h1 span' });
 });
 it('stays on the edit tab after saving, shows the success toast and the saved values', async () => {
  renderProfile(); await screen.findByText('@wallet-user');
  // The tab, not the header button that opens the quick-edit modal (which closes after saving).
  const tabs = screen.getAllByRole('button', { name: 'Edit Profile' });
  fireEvent.click(tabs[tabs.length - 1]);
  expect(screen.getByRole('heading', { name: 'Social Profiles & Web3 Wallets' })).toBeTruthy();
  fireEvent.change(screen.getByDisplayValue('Wallet User'), { target: { value: '  Saved Name  ' } });
  // The server answers with what it stored (trimmed by the request body).
  vi.mocked(api).mockResolvedValueOnce({ ...profile, display_name: 'Saved Name', updated_at: 'v2' });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  expect(await screen.findByText('Profile updated successfully!')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Save Changes' })).toBeTruthy(); // still the edit tab
  expect(screen.getByDisplayValue('Saved Name')).toBeTruthy();
  expect(screen.getByText('Saved Name', { selector: 'h1 span' })).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Save Changes' }) as HTMLButtonElement).disabled).toBe(true); // nothing left to save
 });
 it('keeps the draft and reports a rejected save without reporting success', async () => {
  renderProfile(); await screen.findByText('@wallet-user');
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit Profile' })[0]);
  fireEvent.change(screen.getByDisplayValue('Wallet User'), { target: { value: 'Unsaved name' } });
  vi.mocked(api).mockRejectedValueOnce(new Error('Save rejected'));
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByRole('alert');
  expect(screen.getByDisplayValue('Unsaved name')).toBeTruthy();
  expect(syncSessionProfile).not.toHaveBeenCalled();
 });
});
