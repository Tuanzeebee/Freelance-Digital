import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, setAccessToken } from './api';
import { setPrivyLogout } from './privy';
import { ensureWalletSession, getSession, isRestrictedError, loadMe, logout, privyExchange, privySync, restoreSession, setWalletType, siweLogin, unlinkWallet } from './session';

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

describe('linked wallet software (ADR-028)', () => {
  const fetchMock = vi.fn();
  const sign = vi.fn().mockResolvedValue('0xsig');
  const bodyOf = (suffix: string) => {
    const call = fetchMock.mock.calls.find(([u]) => (u as string).endsWith(suffix));
    return call && JSON.parse(call[1].body);
  };
  beforeEach(() => vi.stubGlobal('fetch', fetchMock));
  afterEach(() => {
    fetchMock.mockReset();
    setAccessToken(null);
  });

  it('keeps each linked wallet id and only a known stored type', async () => {
    setAccessToken(jwt({ sub: 'acc-1', exp: 9999999999 }));
    fetchMock.mockResolvedValueOnce(ok({ ...me, wallets: [
      { id: 'w1', wallet_address: '0xAAAA000000000000000000000000000000000001', wallet_type: 'okx', is_primary: true, created_at: '2026-10-01T00:00:00Z' },
      { id: 'w2', wallet_address: '0xbbbb000000000000000000000000000000000002', wallet_type: 'embedded', is_primary: false },
      { id: 'w3', wallet_address: '0xcccc000000000000000000000000000000000003', wallet_type: 'phantom' },
      { id: 'w4', wallet_address: '0xdddd000000000000000000000000000000000004' },
    ] }));
    const s = await loadMe();
    expect(s.walletInfo).toEqual({
      '0xaaaa000000000000000000000000000000000001': { id: 'w1', type: 'okx', primary: true, linkedAt: '2026-10-01T00:00:00Z' },
      '0xbbbb000000000000000000000000000000000002': { id: 'w2', type: 'embedded', primary: false },
      '0xcccc000000000000000000000000000000000003': { id: 'w3', type: undefined, primary: false },
      '0xdddd000000000000000000000000000000000004': { id: 'w4', type: undefined, primary: false },
    });
  });

  it('sends the wallet software with the SIWE login, and omits it when unknown', async () => {
    fetchMock.mockImplementation(async (url: string) => url.endsWith('/nonce') ? ok({ message: 'sign in' }) : ok({ mfa_required: true, mfa_token: 'm' }));
    await siweLogin('0xaaaa000000000000000000000000000000000001', 43113, sign, 'core');
    expect(bodyOf('/auth/wallet/verify')).toEqual({ message: 'sign in', signature: '0xsig', wallet_type: 'core' });
    fetchMock.mockClear();
    await siweLogin('0xaaaa000000000000000000000000000000000001', 43113, sign);
    expect(bodyOf('/auth/wallet/verify')).toEqual({ message: 'sign in', signature: '0xsig' });
  });

  it('records the software of an already linked wallet with PATCH', async () => {
    fetchMock.mockResolvedValueOnce(ok({ wallet: {} }));
    await setWalletType('w 1', 'metamask');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/auth/wallets/w%201');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ wallet_type: 'metamask' });
  });
});

describe('unlinkWallet', () => {
  const PRIMARY = '0xaaaa000000000000000000000000000000000001';
  const OTHER = '0xbbbb000000000000000000000000000000000002';
  const fetchMock = vi.fn();
  const token = (wallet?: string) => jwt({ sub: 'acc-1', roles: ['CLIENT'], wallet, exp: 9999999999 });
  const meWith = (wallets: string[]) => ({ ...me, wallets: wallets.map((wallet_address, i) => ({ id: `w${i}`, wallet_address, is_primary: i === 0 })) });
  const urls = () => fetchMock.mock.calls.map(([u]) => u as string);

  beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(ok({ access_token: token(PRIMARY) })).mockResolvedValueOnce(ok(meWith([PRIMARY, OTHER])));
    await privyExchange('at', 'it');
    fetchMock.mockReset();
  });
  afterEach(() => {
    fetchMock.mockReset();
    setAccessToken(null);
  });

  it('deletes another wallet and reloads /me without re-issuing the token', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/wallets/w1') && init.method === 'DELETE') return ok({ unlinked: true });
      if (url.endsWith('/me')) return ok(meWith([PRIMARY]));
      throw new Error(`unexpected ${url}`);
    });
    const s = await unlinkWallet('w1', OTHER);
    expect(s.wallets).toEqual([PRIMARY]);
    expect(urls()).not.toContain('/api/v1/auth/refresh');
  });

  it('re-issues the token when the unlinked wallet is the one it carries', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/auth/wallets/w0')) return ok({ unlinked: true });
      if (url.endsWith('/auth/refresh')) return ok({ access_token: token(OTHER) });
      if (url.endsWith('/me')) return ok(meWith([OTHER]));
      throw new Error(`unexpected ${url}`);
    });
    const s = await unlinkWallet('w0', PRIMARY.toUpperCase().replace('0X', '0x'));
    expect(urls()).toContain('/api/v1/auth/refresh');
    expect(s.wallet).toBe(OTHER);
  });

  it('surfaces the server refusal and keeps the session', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ success: false, error: { code: 'WALLET_LAST_CREDENTIAL', message: 'x' }, meta: {} }), { status: 400 }));
    await expect(unlinkWallet('w1', OTHER)).rejects.toMatchObject({ code: 'WALLET_LAST_CREDENTIAL' });
    expect(getSession()?.wallets).toEqual([PRIMARY, OTHER]);
  });
});
