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
const profile = { id: 'wallet-account', username: 'wallet-user', display_name: 'Wallet User', bio: '', headline: '', country: '', skills: [], rating_count: 0, kyc_status: 'none', updated_at: 'v1' };
function renderProfile() {
 return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MyProfileView lang="EN" theme="light" /></QueryClientProvider>);
}
beforeEach(() => { vi.clearAllMocks(); vi.mocked(api).mockResolvedValue(profile); });
afterEach(cleanup);
describe('own wallet profile', () => {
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
