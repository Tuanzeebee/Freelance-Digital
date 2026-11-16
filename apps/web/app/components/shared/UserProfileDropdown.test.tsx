import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useOpenRequests } from '@/lib/nav';

const sess = vi.hoisted(() => ({ roles: ['BOTH'] as string[] }));
vi.mock('@/lib/session', async (orig) => ({ ...(await orig<typeof import('@/lib/session')>()), useSession: () => ({ accountId: 'self', displayName: 'Ann', email: 'a@b.co', roles: sess.roles, wallets: [], createdAt: 0 }) }));
vi.mock('@/lib/profile', async (orig) => ({ ...(await orig<typeof import('@/lib/profile')>()), useMyProfile: () => ({ data: undefined }) }));
vi.mock('@/lib/billing', async (orig) => ({ ...(await orig<typeof import('@/lib/billing')>()), useBillingMe: () => ({ data: undefined }) }));

import UserProfileDropdown from './UserProfileDropdown';

afterEach(cleanup);

const opened = vi.fn();
function Menu(p: { roleSwitch?: boolean }) {
  useOpenRequests(opened);
  return <UserProfileDropdown lang="VN" userRole="client" roleSwitch={p.roleSwitch} />;
}

describe('UserProfileDropdown workspace role switch', () => {
  afterEach(() => { opened.mockReset(); sess.roles = ['BOTH']; });

  // A switch to a role the account lacks opens screens its API refuses (403), and a reload drops back.
  it('TestRoleSwitch_ClientOnlyAccount_HasNoSwitch', () => {
    sess.roles = ['CLIENT'];
    render(<Menu roleSwitch />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu tài khoản' }));
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('TestRoleSwitch_PickFreelancer_OpensItsHomeAndCloses', async () => {
    render(<Menu roleSwitch />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu tài khoản' }));
    expect(screen.getByRole('radio', { name: /Client/ }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: /Freelancer/ }));
    expect(opened).toHaveBeenCalledWith({ role: 'freelancer', tab: 'job-recommendations' });
    await waitFor(() => expect(screen.queryByRole('radiogroup')).toBeNull()); // after the close animation
  });

  it('TestRoleSwitch_PickTheCurrentRole_KeepsTheOpenTab', () => {
    render(<Menu roleSwitch />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu tài khoản' }));
    fireEvent.click(screen.getByRole('radio', { name: /Client/ }));
    expect(opened).not.toHaveBeenCalled();
  });

  it('TestRoleSwitch_PublicHeader_HasNoSwitch', () => {
    render(<Menu />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu tài khoản' }));
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });
});
