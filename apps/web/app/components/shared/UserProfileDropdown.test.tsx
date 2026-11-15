import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/session', async (orig) => ({ ...(await orig<typeof import('@/lib/session')>()), useSession: () => ({ accountId: 'self', displayName: 'Ann', email: 'a@b.co', roles: ['BOTH'], wallets: [], createdAt: 0 }) }));
vi.mock('@/lib/profile', async (orig) => ({ ...(await orig<typeof import('@/lib/profile')>()), useMyProfile: () => ({ data: undefined }) }));
vi.mock('@/lib/billing', async (orig) => ({ ...(await orig<typeof import('@/lib/billing')>()), useBillingMe: () => ({ data: undefined }) }));

import UserProfileDropdown from './UserProfileDropdown';

afterEach(cleanup);

describe('UserProfileDropdown workspace role switch', () => {
  it('TestRoleSwitch_PickFreelancer_SwitchesRoleOpensItsHomeAndCloses', async () => {
    const setUserRole = vi.fn();
    const setActiveSidebar = vi.fn();
    render(<UserProfileDropdown lang="VN" userRole="client" setUserRole={setUserRole} setActiveSidebar={setActiveSidebar} />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu tài khoản' }));
    expect(screen.getByRole('radio', { name: /Client/ }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: /Freelancer/ }));
    expect(setUserRole).toHaveBeenCalledWith('freelancer');
    expect(setActiveSidebar).toHaveBeenCalledWith('job-recommendations');
    await waitFor(() => expect(screen.queryByRole('radiogroup')).toBeNull()); // after the close animation
  });

  it('TestRoleSwitch_PickTheCurrentRole_KeepsTheOpenTab', () => {
    const setActiveSidebar = vi.fn();
    render(<UserProfileDropdown lang="VN" userRole="client" setUserRole={vi.fn()} setActiveSidebar={setActiveSidebar} />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu tài khoản' }));
    fireEvent.click(screen.getByRole('radio', { name: /Client/ }));
    expect(setActiveSidebar).not.toHaveBeenCalled();
  });

  it('TestRoleSwitch_PublicHeader_HasNoSwitch', () => {
    render(<UserProfileDropdown lang="VN" />);
    fireEvent.click(screen.getByRole('button', { name: 'Menu tài khoản' }));
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });
});
