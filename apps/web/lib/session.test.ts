import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, setAccessToken } from './api';
import { setPrivyLogout } from './privy';
import { getSession, isRestrictedError, logout, privyExchange, privySync, restoreSession } from './session';

const ok = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ success: true, data, meta: {} }), { status });

const jwt = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.s`;

const me = {
  account: { id: 'acc-1', email: 'a@b.co', display_name: 'Ann', created_at: '2026-01-01T00:00:00Z' },
  roles: [{ code: 'CLIENT' }],
  wallets: [],
};

describe('privy session', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken(null);
  });
  afterEach(() => {
    fetchMock.mockReset();
    setAccessToken(null);
  });

  it('privyExchange posts both tokens to /auth/privy/exchange', async () => {
    fetchMock.mockResolvedValueOnce(ok({ mfa_required: true, mfa_token: 'm' }));
    await privyExchange('at', 'it');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/auth/privy/exchange');
    expect(JSON.parse(init.body)).toEqual({ access_token: 'at', identity_token: 'it' });
  });

  it('privyExchange returns { mfaToken } when mfa_required', async () => {
    fetchMock.mockResolvedValueOnce(ok({ mfa_required: true, mfa_token: 'mfa-1' }));
    expect(await privyExchange('at', 'it')).toEqual({ mfaToken: 'mfa-1' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('privyExchange stores the access token and loads /me on success', async () => {
    const token = jwt({ sub: 'acc-1', roles: ['CLIENT'], exp: 9999999999 });
    fetchMock.mockResolvedValueOnce(ok({ access_token: token })).mockResolvedValueOnce(ok(me));
    const out = await privyExchange('at', 'it');
    expect('session' in out && out.session.accountId).toBe('acc-1');
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/v1/me');
    expect(init.headers.Authorization).toBe(`Bearer ${token}`);
  });

  it('privySync posts identity_token and returns linked_methods', async () => {
    const methods = [{ type: 'google', label: 'a@b.co' }];
    setAccessToken(jwt({ sub: 'acc-1', roles: [], exp: 9999999999 }));
    fetchMock.mockResolvedValueOnce(ok({ linked_methods: methods })).mockResolvedValueOnce(ok(me));
    expect(await privySync('it')).toEqual(methods);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/auth/privy/sync');
    expect(JSON.parse(init.body)).toEqual({ identity_token: 'it' });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/me');
  });

  it('isRestrictedError is true for ACCOUNT_BANNED and ACCOUNT_SUSPENDED, false for INVALID_TOKEN', () => {
    expect(isRestrictedError(new ApiError(403, 'ACCOUNT_BANNED', 'x'))).toBe(true);
    expect(isRestrictedError(new ApiError(403, 'ACCOUNT_SUSPENDED', 'x'))).toBe(true);
    expect(isRestrictedError(new ApiError(401, 'INVALID_TOKEN', 'x'))).toBe(false);
    expect(isRestrictedError(new Error('x'))).toBe(false);
  });

  it('logout also signs out of Privy, and a failing Privy logout does not break it', async () => {
    const privyOut = vi.fn().mockRejectedValue(new Error('privy down'));
    setPrivyLogout(privyOut);
    fetchMock.mockResolvedValueOnce(ok(null));
    await expect(logout()).resolves.toBeUndefined();
    expect(privyOut).toHaveBeenCalledTimes(1);
    expect(getSession()).toBeNull();
    setPrivyLogout(null);
  });

  it('concurrent restoreSession calls share one restore and both see the session', async () => {
    const token = jwt({ sub: 'acc-2', roles: ['CLIENT'], exp: 9999999999 });
    const me2 = { ...me, account: { ...me.account, id: 'acc-2' } };
    fetchMock.mockResolvedValueOnce(ok({ access_token: token })).mockResolvedValueOnce(ok(me2));
    const [a, b] = await Promise.all([restoreSession(), restoreSession()]);
    expect(a?.accountId).toBe('acc-2');
    expect(b?.accountId).toBe('acc-2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
