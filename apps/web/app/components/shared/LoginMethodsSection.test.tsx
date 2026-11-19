import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../../lib/api';
import { privyLogout } from '../../../lib/privy';
import { privySync } from '../../../lib/session';
import LoginMethodsSection from './LoginMethodsSection';

const sdk = vi.hoisted(() => ({
  authenticated: true,
  user: {} as Record<string, unknown>,
  unlinkGoogle: vi.fn(),
  unlinkGithub: vi.fn(),
  unlinkEmail: vi.fn(),
  linkGoogle: vi.fn(),
  linkGithub: vi.fn(),
  linkEmail: vi.fn(),
  getIdentityToken: vi.fn(),
  onError: undefined as undefined | ((code: string, details: unknown) => void),
}));

vi.mock('@privy-io/react-auth', () => ({
  usePrivy: () => ({
    ready: true,
    authenticated: sdk.authenticated,
    user: sdk.user,
    unlinkGoogle: sdk.unlinkGoogle,
    unlinkGithub: sdk.unlinkGithub,
    unlinkEmail: sdk.unlinkEmail,
  }),
  useLinkAccount: (cb?: { onError?: (code: string, details: unknown) => void }) => {
    sdk.onError = cb?.onError;
    return { linkGoogle: sdk.linkGoogle, linkGithub: sdk.linkGithub, linkEmail: sdk.linkEmail };
  },
  getIdentityToken: sdk.getIdentityToken,
}));

vi.mock('../../../lib/privy', async (orig) => ({ ...(await orig<typeof import('../../../lib/privy')>()), privyLogout: vi.fn() }));
vi.mock('../../../lib/session', () => ({ privySync: vi.fn() }));

const google = { subject: 'g-1', email: 'ann@gmail.com', name: 'Ann' };
const github = { subject: 'h-1', username: 'ann-dev' };
const email = { address: 'ann@mail.co' };

describe('LoginMethodsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sdk.authenticated = true;
    sdk.user = { google, github, email };
    sdk.getIdentityToken.mockResolvedValue('fresh-id');
    vi.mocked(privySync).mockResolvedValue([]);
  });
  afterEach(cleanup);

  it('lists linked Google, GitHub and email', () => {
    render(<LoginMethodsSection lang="VN" />);
    expect(screen.getByText('ann@gmail.com')).toBeTruthy();
    expect(screen.getByText('ann-dev')).toBeTruthy();
    expect(screen.getByText('ann@mail.co')).toBeTruthy();
  });

  it('unlink is disabled when only one method is linked', () => {
    sdk.user = { google, wallet: { address: '0xabc', walletClientType: 'privy' } }; // the embedded wallet is not a login method
    render(<LoginMethodsSection lang="VN" />);
    expect((screen.getByRole('button', { name: 'Gỡ Google' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Gỡ GitHub' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Liên kết GitHub' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('starts linking with the Privy link action', () => {
    sdk.user = { google };
    render(<LoginMethodsSection lang="VN" />);
    fireEvent.click(screen.getByRole('button', { name: 'Liên kết GitHub' }));
    expect(sdk.linkGithub).toHaveBeenCalledTimes(1);
  });

  it('unlinking calls privySync with the fresh identity token', async () => {
    sdk.unlinkGithub.mockResolvedValue({});
    render(<LoginMethodsSection lang="VN" />);
    fireEvent.click(screen.getByRole('button', { name: 'Gỡ GitHub' }));
    await waitFor(() => expect(privySync).toHaveBeenCalledWith('fresh-id'));
    expect(sdk.unlinkGithub).toHaveBeenCalledWith('h-1');
    expect(privySync).toHaveBeenCalledTimes(1);
  });

  it('logs out of Privy when the sync says the identities differ', async () => {
    sdk.unlinkGithub.mockResolvedValue({});
    vi.mocked(privySync).mockRejectedValue(new ApiError(403, 'PRIVY_IDENTITY_MISMATCH', 'mismatch'));
    render(<LoginMethodsSection lang="VN" />);
    fireEvent.click(screen.getByRole('button', { name: 'Gỡ GitHub' }));
    await waitFor(() => expect(privyLogout).toHaveBeenCalledTimes(1));
  });

  it('linking an identity owned by another user shows the conflict message', async () => {
    sdk.user = { google };
    render(<LoginMethodsSection lang="VN" />);
    sdk.onError?.('linked_to_another_user', { linkMethod: 'github' });
    expect(
      await screen.findByText('Phương thức này đã gắn với một tài khoản khác. Hãy đăng nhập tài khoản đó, gỡ phương thức ra rồi thử lại.'),
    ).toBeTruthy();
  });

  it('shows a note and no link buttons without a Privy session', () => {
    sdk.authenticated = false;
    sdk.user = {};
    render(<LoginMethodsSection lang="VN" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/đăng nhập bằng Google, GitHub hoặc email/)).toBeTruthy();
  });
});
