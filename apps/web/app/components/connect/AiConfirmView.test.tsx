import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const get = vi.fn();
const confirm = vi.fn();
const cancel = vi.fn();
const session = { token: 'web' as string | null, refresh: true, username: 'linh' as string | undefined };

vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  getAccessToken: () => session.token,
  refreshSession: async () => session.refresh,
  tokenClaims: () => ({ sub: 'x', roles: [], exp: 0, username: session.username }),
}));
vi.mock('@/lib/aiQuotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/aiQuotes')>()),
  getQuote: (id: string) => get(id),
  confirmQuote: (id: string) => confirm(id),
  cancelQuote: (id: string) => cancel(id),
}));

import { ApiError } from '@/lib/api';
import AiConfirmView from './AiConfirmView';

const quote = (over = {}) => ({
  quote_id: ID, action: 'job_import', lang: 'vi', cost: 50, balance: 80, client_id: 'https://claude.ai/mcp.json',
  status: 'pending', expires_at: new Date(Date.now() + 9 * 60_000).toISOString(), input: 'Need a landing page', ...over,
});

let assigned: string[] = [];

describe('AiConfirmView', () => {
  beforeEach(() => {
    get.mockReset(); confirm.mockReset(); cancel.mockReset(); assigned = [];
    session.token = 'web'; session.refresh = true; session.username = 'linh';
    localStorage.setItem('lang', 'EN');
    sessionStorage.clear();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign: (u: string) => assigned.push(u) } });
  });
  afterEach(cleanup);

  it('shows cost, balance after and the app, then confirms', async () => {
    get.mockResolvedValue(quote());
    confirm.mockResolvedValue({ status: 'confirmed' });
    render(<AiConfirmView id={ID} />);
    expect(await screen.findByText('Create a job from a document')).toBeTruthy();
    expect(screen.getByText('claude.ai asks to run Prova AI with your Credits.')).toBeTruthy();
    expect(screen.getByText('30')).toBeTruthy();
    expect(screen.getByText('Need a landing page')).toBeTruthy();
    fireEvent.click(screen.getByText('Confirm 50 Credits'));
    expect(await screen.findByText('Confirmed')).toBeTruthy();
    expect(confirm).toHaveBeenCalledWith(ID);
  });

  it('cancel sends cancel and says no Credits were used', async () => {
    get.mockResolvedValue(quote());
    cancel.mockResolvedValue({ status: 'cancelled' });
    render(<AiConfirmView id={ID} />);
    fireEvent.click(await screen.findByText('Cancel'));
    expect(await screen.findByText('Cancelled')).toBeTruthy();
    expect(cancel).toHaveBeenCalledWith(ID);
  });

  it('the countdown reaching zero shows expired', async () => {
    get.mockResolvedValue(quote({ expires_at: new Date(Date.now() - 1000).toISOString() }));
    render(<AiConfirmView id={ID} />);
    expect(await screen.findByText('This request has expired')).toBeTruthy();
  });

  it('an expired quote shows expired, no buttons', async () => {
    get.mockResolvedValue(quote({ status: 'expired' }));
    render(<AiConfirmView id={ID} />);
    expect(await screen.findByText('This request has expired')).toBeTruthy();
    expect(screen.queryByText('Confirm 50 Credits')).toBeNull();
  });

  it('a confirm that lost the race to expiry shows expired', async () => {
    get.mockResolvedValue(quote());
    confirm.mockRejectedValue(new ApiError(409, 'QUOTE_NOT_OPEN', 'no', { status: 'expired' }));
    render(<AiConfirmView id={ID} />);
    fireEvent.click(await screen.findByText('Confirm 50 Credits'));
    expect(await screen.findByText('This request has expired')).toBeTruthy();
  });

  it("another account's quote: names the signed-in user and asks for the connected account", async () => {
    get.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'not found'));
    render(<AiConfirmView id={ID} />);
    expect(await screen.findByText(/You are signed in as @linh/)).toBeTruthy();
  });

  it('not enough Credits disables confirm', async () => {
    get.mockResolvedValue(quote({ balance: 20 }));
    render(<AiConfirmView id={ID} />);
    await screen.findByText(/Not enough Credits/);
    expect((screen.getByText('Confirm 50 Credits').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a long input is cut at 2,000 characters with a show-all toggle', async () => {
    get.mockResolvedValue(quote({ input: 'a'.repeat(2500) }));
    render(<AiConfirmView id={ID} />);
    fireEvent.click(await screen.findByText('Show all (2500 characters)'));
    expect(screen.getByText('Show less')).toBeTruthy();
  });

  it('signed out: remembers this page and sends to sign in', async () => {
    session.token = null; session.refresh = false;
    render(<AiConfirmView id={ID} />);
    fireEvent.click(await screen.findByText('Sign in to Prova'));
    expect(assigned).toEqual(['/?v=login']);
    expect(sessionStorage.getItem('prova_return_to')).toBe(`/ai/confirm/${ID}`);
  });
});
