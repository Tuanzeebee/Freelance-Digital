import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const get = vi.fn();
const decide = vi.fn();
const session = { token: 'web' as string | null, refresh: true };

vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  getAccessToken: () => session.token,
  refreshSession: async () => session.refresh,
}));
vi.mock('@/lib/oauthConsent', async (orig) => ({
  ...(await orig<typeof import('@/lib/oauthConsent')>()),
  getConsent: (id: string) => get(id),
  decideConsent: (id: string, body: unknown) => decide(id, body),
}));

import { ApiError } from '@/lib/api';
import ConnectAuthorizeView from './ConnectAuthorizeView';

const view = (over = {}) => ({
  client_name: 'Claude', verified_host: 'claude.ai', redirect_host: 'claude.ai',
  scopes: ['search', 'credits', 'ai.generate'], expires_at: '2026-11-21T10:00:00Z', mfa_required: false, ...over,
});

let assigned: string[] = [];

describe('ConnectAuthorizeView', () => {
  beforeEach(() => {
    get.mockReset(); decide.mockReset(); assigned = [];
    session.token = 'web'; session.refresh = true;
    localStorage.setItem('lang', 'EN');
    sessionStorage.clear();
    window.history.replaceState(null, '', `/connect/authorize?id=${ID}`);
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, search: `?id=${ID}`, assign: (u: string) => assigned.push(u) } });
  });
  afterEach(cleanup);

  it('untick a permission, approve: sends only the ticked ones and follows the redirect', async () => {
    get.mockResolvedValue(view());
    decide.mockResolvedValue({ redirect_url: 'https://provaspace.app/oauth/authorize/callback?id=x' });
    render(<ConnectAuthorizeView />);
    expect(await screen.findByText('Claude wants to use your Prova account')).toBeTruthy();
    expect(screen.getByText('Verified domain claude.ai')).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/See your Credit balance/));
    fireEvent.click(screen.getByText('Allow'));
    await waitFor(() => expect(assigned).toEqual(['https://provaspace.app/oauth/authorize/callback?id=x']));
    expect(decide).toHaveBeenCalledWith(ID, { decision: 'approve', scopes: ['search', 'ai.generate'] });
  });

  it('deny sends deny', async () => {
    get.mockResolvedValue(view({ verified_host: null }));
    decide.mockResolvedValue({ redirect_url: 'https://claude.ai/cb?error=access_denied' });
    render(<ConnectAuthorizeView />);
    expect(await screen.findByText('Self-registered app, not verified by Prova')).toBeTruthy();
    fireEvent.click(screen.getByText('Deny'));
    await waitFor(() => expect(decide).toHaveBeenCalledWith(ID, { decision: 'deny' }));
  });

  it('with MFA, Allow waits for the code and sends it', async () => {
    get.mockResolvedValue(view({ mfa_required: true }));
    decide.mockResolvedValue({ redirect_url: '/cb' });
    render(<ConnectAuthorizeView />);
    await screen.findByText('Two-factor code');
    expect((screen.getByText('Allow').closest('button') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Two-factor code'), { target: { value: '123 456' } });
    fireEvent.click(screen.getByText('Allow'));
    await waitFor(() => expect(decide).toHaveBeenCalled());
    expect(decide.mock.calls[0][1].mfa_code).toBe('123456');
  });

  it('unticking every permission disables Allow', async () => {
    get.mockResolvedValue(view({ scopes: ['search'] }));
    render(<ConnectAuthorizeView />);
    await screen.findByText('Allow');
    fireEvent.click(screen.getByLabelText(/Search jobs and freelancers/));
    expect((screen.getByText('Allow').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('signed out: asks to sign in and remembers this page for after', async () => {
    session.token = null; session.refresh = false;
    render(<ConnectAuthorizeView />);
    fireEvent.click(await screen.findByText('Sign in to Prova'));
    expect(assigned).toEqual(['/?v=login']);
    expect(sessionStorage.getItem('prova_return_to')).toBe(`/connect/authorize?id=${ID}`);
    expect(get).not.toHaveBeenCalled();
  });

  it('an expired or used request says to connect again', async () => {
    get.mockRejectedValue(new ApiError(404, 'CONSENT_NOT_FOUND', 'gone'));
    render(<ConnectAuthorizeView />);
    expect(await screen.findByText('This request has expired')).toBeTruthy();
  });

  it('a staff account is told to use a regular account', async () => {
    get.mockRejectedValue(new ApiError(403, 'STAFF_ACCOUNT_NOT_ALLOWED', 'staff'));
    render(<ConnectAuthorizeView />);
    expect(await screen.findByText('Admin and moderator accounts cannot connect AI apps. Use a regular account.')).toBeTruthy();
  });
});
