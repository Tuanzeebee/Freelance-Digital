import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, setAccessToken } from './api';
import { setPrivyLogout } from './privy';
import { canUseRole, completeOnboarding, ensureWalletSession, getSession, isRestrictedError, loadMe, logout, markTourSeen, privyExchange, privySync, restoreSession } from './session';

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

  it('privySync posts identity_token, re-issues the token (it may now carry the wallet) and returns linked_methods', async () => {
    const methods = [{ type: 'google', label: 'a@b.co' }];
    setAccessToken(jwt({ sub: 'acc-1', roles: [], exp: 9999999999 }));
    fetchMock
      .mockResolvedValueOnce(ok({ linked_methods: methods }))
      .mockResolvedValueOnce(ok({ access_token: jwt({ sub: 'acc-1', roles: [], wallet: '0xe1', exp: 9999999999 }) }))
      .mockResolvedValueOnce(ok(me));
    expect(await privySync('it')).toEqual(methods);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/auth/privy/sync');
    expect(JSON.parse(init.body)).toEqual({ identity_token: 'it' });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/auth/refresh');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/me');
    expect(getSession()?.wallet).toBe('0xe1');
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

describe('ensureWalletSession', () => {
  const PRIMARY = '0xaaaa000000000000000000000000000000000001';
  const OTHER = '0xbbbb000000000000000000000000000000000002';
  const fetchMock = vi.fn();
  const sign = vi.fn().mockResolvedValue('0xsig');
  const token = (wallet?: string) => jwt({ sub: 'acc-1', roles: ['CLIENT'], wallet, exp: 9999999999 });
  const meWith = (wallets: string[]) => ({ ...me, wallets: wallets.map((wallet_address) => ({ wallet_address })) });
  const urls = () => fetchMock.mock.calls.map(([u]) => u as string);

  async function signIn(wallet: string | undefined, wallets: string[]) {
    fetchMock.mockResolvedValueOnce(ok({ access_token: token(wallet) })).mockResolvedValueOnce(ok(meWith(wallets)));
    await privyExchange('at', 'it');
    fetchMock.mockReset();
    sign.mockClear();
  }

  beforeEach(() => vi.stubGlobal('fetch', fetchMock));
  afterEach(() => {
    fetchMock.mockReset();
    setAccessToken(null);
  });

  it('returns at once when the token already carries the wallet', async () => {
    await signIn(PRIMARY, [PRIMARY]);
    expect((await ensureWalletSession(PRIMARY, 43113, sign)).wallet).toBe(PRIMARY);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a wallet that is not the primary one, without linking or signing anything', async () => {
    await signIn(PRIMARY, [PRIMARY]);
    await expect(ensureWalletSession(OTHER, 43113, sign)).rejects.toMatchObject({ code: 'WALLET_NOT_PRIMARY' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sign).not.toHaveBeenCalled();
  });

  it('links the first wallet and re-issues the token, with no second wallet sign-in', async () => {
    await signIn(undefined, []);
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/wallets/nonce')) return ok({ message: 'link me' });
      if (url.endsWith('/auth/wallets')) return ok({}, 201);
      if (url.endsWith('/auth/refresh')) return ok({ access_token: token(PRIMARY) });
      if (url.endsWith('/me')) return ok(meWith([PRIMARY]));
      throw new Error(`unexpected ${url}`);
    });
    expect((await ensureWalletSession(PRIMARY, 43113, sign)).wallet).toBe(PRIMARY);
    expect(sign).toHaveBeenCalledTimes(1);
    expect(urls()).toContain('/api/v1/auth/refresh');
    expect(urls().some((u) => u.includes('/auth/wallet/'))).toBe(false); // no SIWE login, so no second TOTP prompt
  });

  it('reports a still-different primary after the re-issue instead of looping', async () => {
    await signIn(undefined, [OTHER]);
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/refresh')) return ok({ access_token: token(OTHER) });
      if (url.endsWith('/me')) return ok(meWith([OTHER, PRIMARY]));
      if (url.endsWith('/auth/wallets/nonce')) return ok({ message: 'link me' });
      if (url.endsWith('/auth/wallets')) return ok({}, 201);
      throw new Error(`unexpected ${url}`);
    });
    await expect(ensureWalletSession(PRIMARY, 43113, sign)).rejects.toMatchObject({ code: 'WALLET_NOT_PRIMARY' });
  });
});

describe('admin checks (ADR-036 D12)', () => {
  const s = (roles: string[], permissions?: string[]) =>
    ({ accountId: 'a', email: '', displayName: '', roles, wallets: [], createdAt: 0, permissions });

  it('TestIsAdmin_AdminAndSuperAdminOnly', async () => {
    const { isAdmin } = await import('./session');
    expect(isAdmin(s(['ADMIN']))).toBe(true);
    expect(isAdmin(s(['CLIENT', 'SUPER_ADMIN']))).toBe(true);
    expect(isAdmin(s(['CLIENT']))).toBe(false);
    expect(isAdmin(s(['MODERATOR']))).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });

  it('TestHasPermission_ReadsTheSessionPermissions', async () => {
    const { hasPermission } = await import('./session');
    expect(hasPermission(s(['ADMIN'], ['KYC_REVIEW_ALL']), 'KYC_REVIEW_ALL')).toBe(true);
    expect(hasPermission(s(['ADMIN'], ['ADMIN_VIEW_ALL']), 'KYC_REVIEW_ALL')).toBe(false);
    expect(hasPermission(s(['ADMIN']), 'KYC_REVIEW_ALL')).toBe(false);
    expect(hasPermission(null, 'KYC_REVIEW_ALL')).toBe(false);
  });

  it('TestLegacyProfile_SuperAdminIsAdmin', async () => {
    const { legacyProfile } = await import('./session');
    expect(legacyProfile(s(['SUPER_ADMIN'])).role).toBe('admin');
  });

  it('TestLoadMe_MapsPermissionsFromBothShapes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok({ ...me, permissions: [{ code: 'KYC_REVIEW_ALL' }, 'ADMIN_VIEW_ALL'] })));
    try {
      const out = await loadMe();
      expect(out.permissions).toEqual(['KYC_REVIEW_ALL', 'ADMIN_VIEW_ALL']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('canUseRole', () => {
  const s = (...roles: string[]) => ({ accountId: 'a', roles, wallets: [], email: '', displayName: '', createdAt: 0 }) as unknown as Parameters<typeof canUseRole>[0];
  it('TestCanUseRole_MatchesTheAccountRoles', () => {
    expect(canUseRole(s('CLIENT'), 'client')).toBe(true);
    expect(canUseRole(s('CLIENT'), 'freelancer')).toBe(false);
    expect(canUseRole(s('FREELANCER'), 'client')).toBe(false);
    expect(canUseRole(s('BOTH'), 'client') && canUseRole(s('BOTH'), 'freelancer')).toBe(true);
    expect(canUseRole(s('BOTH'), 'admin')).toBe(false);
    expect(canUseRole(s('ADMIN'), 'admin')).toBe(true);
    expect(canUseRole(null, 'client')).toBe(false);
    expect(canUseRole(s('BOTH'), 'owner')).toBe(false);
  });
});

describe('product tours (ADR-051)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => vi.stubGlobal('fetch', fetchMock));
  afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); });

  it('TestLoadMe_MapsToursSeen_MissingIsEmpty', async () => {
    fetchMock.mockResolvedValueOnce(ok(me));
    expect((await loadMe()).toursSeen).toEqual([]);
    fetchMock.mockResolvedValueOnce(ok({ ...me, account: { ...me.account, tours_seen: ['main'] } }));
    expect((await loadMe()).toursSeen).toEqual(['main']);
  });

  it('TestMarkTourSeen_PutsAndUpdatesTheSession', async () => {
    fetchMock.mockResolvedValueOnce(ok(me));
    await loadMe();
    fetchMock.mockResolvedValueOnce(ok({ tours_seen: ['main'] }));
    await markTourSeen('main');
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/v1/me/tours/main');
    expect(init.method).toBe('PUT');
    expect(getSession()?.toursSeen).toEqual(['main']);
  });

  it('TestMarkTourSeen_SaveFails_StillSeenNoThrow', async () => {
    fetchMock.mockResolvedValueOnce(ok(me));
    await loadMe();
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(markTourSeen('wallet')).resolves.toBeUndefined();
    expect(getSession()?.toursSeen).toEqual(['wallet']);
    warn.mockRestore();
  });

  it('TestMarkTourSeen_AlreadySeen_NoRequest', async () => {
    fetchMock.mockResolvedValueOnce(ok({ ...me, account: { ...me.account, tours_seen: ['main'] } }));
    await loadMe();
    await markTourSeen('main');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
