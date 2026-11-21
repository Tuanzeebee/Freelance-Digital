import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { reloadForCaptcha } from './captchaRetry';
import { privyLogout } from './privy';
import { privyExchange, restoreSession, type Session } from './session';
import { usePrivyLogin } from './usePrivyLogin';

const privy = vi.hoisted(() => ({
  authenticated: false,
  identityToken: null as string | null,
  getAccessToken: vi.fn(),
  logout: vi.fn(),
  oauthEvents: undefined as undefined | { onError: (code: string) => void },
  initOAuth: vi.fn(),
  sendCode: vi.fn(),
  loginWithCode: vi.fn(),
}));

vi.mock('@privy-io/react-auth', () => ({
  usePrivy: () => ({ ready: true, authenticated: privy.authenticated, getAccessToken: privy.getAccessToken, logout: privy.logout }),
  useIdentityToken: () => ({ identityToken: privy.identityToken }),
  useLoginWithOAuth: (events: { onError: (code: string) => void }) => {
    privy.oauthEvents = events;
    return { initOAuth: privy.initOAuth, loading: false, state: { status: 'initial' } };
  },
  useLoginWithEmail: () => ({ sendCode: privy.sendCode, loginWithCode: privy.loginWithCode, state: { status: 'initial' } }),
}));

vi.mock('./captchaRetry', async (orig) => ({
  ...(await orig<typeof import('./captchaRetry')>()),
  reloadForCaptcha: vi.fn(),
}));

vi.mock('./session', async (orig) => ({
  ...(await orig<typeof import('./session')>()),
  privyExchange: vi.fn(),
  restoreSession: vi.fn(),
}));

const session: Session = { accountId: 'acc-1', email: 'a@b.co', displayName: 'Ann', roles: ['CLIENT'], wallets: [], createdAt: 0 };

// Lets the hook's async exchange settle.
const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));

function signInPrivy(identityToken: string | null = 'id-1') {
  privy.authenticated = true;
  privy.identityToken = identityToken;
}

// What loginWithGoogle / loginWithGithub / verifyEmailCode leave behind in this tab.
const markFreshLogin = () => sessionStorage.setItem('prova_privy_login', '1');

describe('usePrivyLogin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    privy.authenticated = false;
    privy.identityToken = null;
    privy.getAccessToken.mockResolvedValue('privy-at');
    privy.logout.mockResolvedValue(undefined);
    vi.mocked(restoreSession).mockResolvedValue(null);
    vi.mocked(privyExchange).mockResolvedValue({ session });
  });

  it('exchanges exactly once when Privy becomes authenticated', async () => {
    const onSession = vi.fn();
    const { result, rerender } = renderHook(() => usePrivyLogin(onSession));
    await act(() => result.current.verifyEmailCode('123456'));
    await flush();
    expect(privyExchange).not.toHaveBeenCalled();

    signInPrivy('id-1');
    rerender();
    await flush();
    privy.identityToken = 'id-2'; // Privy refreshed its token
    rerender();
    await flush();

    expect(privyExchange).toHaveBeenCalledTimes(1);
    expect(privyExchange).toHaveBeenCalledWith('privy-at', 'id-1');
    expect(onSession).toHaveBeenCalledWith(session);
    expect(result.current.status).toBe('done');
  });

  it('does not exchange while identity token is missing', async () => {
    markFreshLogin();
    signInPrivy(null);
    const { result, rerender } = renderHook(() => usePrivyLogin(vi.fn()));
    await flush();
    rerender();
    await flush();
    expect(privyExchange).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');

    privy.identityToken = 'id-1';
    rerender();
    await flush();
    expect(privyExchange).toHaveBeenCalledTimes(1);
    expect(privyExchange).toHaveBeenCalledWith('privy-at', 'id-1');
  });

  it('reports an error instead of hanging when the identity token never arrives', async () => {
    vi.useFakeTimers();
    try {
      markFreshLogin();
      signInPrivy(null); // dashboard: identity tokens switched off
      const { result } = renderHook(() => usePrivyLogin(vi.fn()));
      await act(() => vi.advanceTimersByTimeAsync(9_000));
      expect(privyExchange).not.toHaveBeenCalled();
      expect(result.current.status).toBe('error');
      expect(result.current.error).toMatch(/thử lại sau/);
      expect(privy.logout).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats a cancelled Google/GitHub login as no error', async () => {
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    for (const code of ['invalid_credentials', 'oauth_user_denied', 'exited_auth_flow']) {
      act(() => privy.oauthEvents?.onError(code));
      expect(result.current.status).toBe('idle');
      expect(result.current.error).toBeUndefined();
    }
  });

  it('explains other OAuth failures in plain words', async () => {
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    act(() => privy.oauthEvents?.onError('disallowed_login_method'));
    expect(result.current.status).toBe('error');
    expect(result.current.error).not.toContain('disallowed_login_method');
  });

  it('skips exchange when a Prova session already exists', async () => {
    vi.mocked(restoreSession).mockResolvedValue(session);
    signInPrivy();
    const onSession = vi.fn();
    const { result } = renderHook(() => usePrivyLogin(onSession));
    await flush();
    expect(privyExchange).not.toHaveBeenCalled();
    expect(onSession).not.toHaveBeenCalled();
    expect(privy.logout).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('does not exchange and logs out of Privy when authenticated without a fresh-login marker', async () => {
    signInPrivy();
    const onSession = vi.fn();
    renderHook(() => usePrivyLogin(onSession));
    await flush();
    expect(privyExchange).not.toHaveBeenCalled();
    expect(onSession).not.toHaveBeenCalled();
    expect(privy.logout).toHaveBeenCalledTimes(1);
  });

  it('a sign-in clicked while the stale Privy session is being checked does not exchange that session', async () => {
    // Privy mounts when the sign-in modal opens (ADR-056), restoring an old session; the user clicks meanwhile.
    let finishRestore: (s: Session | null) => void = () => {};
    vi.mocked(restoreSession).mockReturnValue(new Promise((r) => { finishRestore = r; }));
    signInPrivy();
    const onSession = vi.fn();
    renderHook(() => usePrivyLogin(onSession));
    await flush();
    markFreshLogin();
    await act(async () => finishRestore(null));
    await flush();
    expect(privyExchange).not.toHaveBeenCalled();
    expect(onSession).not.toHaveBeenCalled();
    expect(privy.logout).toHaveBeenCalledTimes(1);
  });

  it('explicit login exchanges even when a Prova session exists', async () => {
    vi.mocked(restoreSession).mockResolvedValue(session);
    const other: Session = { ...session, accountId: 'acc-2' };
    vi.mocked(privyExchange).mockResolvedValue({ session: other });
    // Click Google, then the redirect reloads the page in the same tab.
    const before = renderHook(() => usePrivyLogin(vi.fn()));
    act(() => void before.result.current.loginWithGoogle());
    before.unmount();

    signInPrivy();
    const onSession = vi.fn();
    const { result } = renderHook(() => usePrivyLogin(onSession));
    await flush();
    expect(privyExchange).toHaveBeenCalledTimes(1);
    expect(onSession).toHaveBeenCalledWith(other);
    expect(result.current.status).toBe('done');
  });

  it('goes to mfa with mfaToken when exchange returns mfaToken', async () => {
    vi.mocked(privyExchange).mockResolvedValue({ mfaToken: 'mfa-1' });
    markFreshLogin();
    signInPrivy();
    const onSession = vi.fn();
    const { result } = renderHook(() => usePrivyLogin(onSession));
    await flush();
    expect(result.current.status).toBe('mfa');
    expect(result.current.mfaToken).toBe('mfa-1');
    expect(onSession).not.toHaveBeenCalled();
  });

  it('goes to restricted when exchange fails with ACCOUNT_BANNED', async () => {
    vi.mocked(privyExchange).mockRejectedValue(new ApiError(403, 'ACCOUNT_BANNED', 'banned'));
    markFreshLogin();
    signInPrivy();
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    await flush();
    expect(result.current.status).toBe('restricted');
  });

  it('registers Privy logout for session.logout', async () => {
    renderHook(() => usePrivyLogin(vi.fn()));
    await privyLogout();
    expect(privy.logout).toHaveBeenCalledTimes(1);
  });
});

describe('usePrivyLogin captcha recovery', () => {
  const captcha = (code: string) => Object.assign(new Error('Captcha failed'), { privyErrorCode: code });
  const COUNTER = 'prova.captchaReloads';
  // A reload leaves the page, so the call never settles: race it against a short timer.
  const settles = (p: Promise<unknown>) =>
    Promise.race([p.then(() => 'resolved', () => 'rejected'), new Promise((r) => setTimeout(() => r('pending'), 50))]);

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    privy.authenticated = false;
    privy.identityToken = null;
    vi.mocked(restoreSession).mockResolvedValue(null);
    for (const fn of [privy.sendCode, privy.initOAuth, privy.loginWithCode]) fn.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('reloads with the address kept when sending the code hits a captcha error', async () => {
    privy.sendCode.mockRejectedValue(captcha('captcha_failure'));
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    expect(await settles(result.current.sendEmailCode('a@x.vn'))).toBe('pending');
    const url = vi.mocked(reloadForCaptcha).mock.calls[0][0];
    expect(url).toContain('login=email');
    expect(url).toContain('#email=a%40x.vn');
    expect(result.current.captchaStuck).toBe(false);
  });

  it('stops after two reloads and shows the error instead', async () => {
    privy.sendCode.mockRejectedValue(captcha('invalid_captcha'));
    sessionStorage.setItem(COUNTER, JSON.stringify({ n: 2, at: Date.now() }));
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    let thrown: unknown;
    await act(async () => {
      await result.current.sendEmailCode('a@x.vn').catch((e) => (thrown = e));
    });
    expect((thrown as { privyErrorCode?: string }).privyErrorCode).toBe('invalid_captcha');
    expect(reloadForCaptcha).not.toHaveBeenCalled();
    expect(result.current.captchaStuck).toBe(true);
  });

  it('reloads into Google again on a captcha timeout, with no fragment', async () => {
    privy.initOAuth.mockRejectedValue(captcha('captcha_timeout'));
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    expect(await settles(result.current.loginWithGoogle())).toBe('pending');
    const url = vi.mocked(reloadForCaptcha).mock.calls[0][0];
    expect(new URL(url).searchParams.get('login')).toBe('google');
    expect(new URL(url).hash).toBe('');
  });

  it('never reloads for other sign-in errors', async () => {
    privy.sendCode.mockRejectedValue(Object.assign(new Error('x'), { privyErrorCode: 'invalid_credentials' }));
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    expect(await settles(result.current.sendEmailCode('a@x.vn'))).toBe('rejected');
    expect(reloadForCaptcha).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(COUNTER)).toBeNull();
  });

  it('never reloads while the code is being verified', async () => {
    privy.loginWithCode.mockRejectedValue(captcha('invalid_captcha'));
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    expect(await settles(result.current.verifyEmailCode('123456'))).toBe('rejected');
    expect(reloadForCaptcha).not.toHaveBeenCalled();
  });

  it('clears the counter once a code is sent', async () => {
    sessionStorage.setItem(COUNTER, JSON.stringify({ n: 1, at: Date.now() }));
    privy.sendCode.mockResolvedValue(undefined);
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    await act(() => result.current.sendEmailCode('a@x.vn'));
    expect(sessionStorage.getItem(COUNTER)).toBeNull();
  });

  it('reloads on request once retries are used up, restarting the same method', async () => {
    privy.sendCode.mockRejectedValue(captcha('captcha_failure'));
    sessionStorage.setItem(COUNTER, JSON.stringify({ n: 2, at: Date.now() }));
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    await act(async () => {
      await result.current.sendEmailCode('b@x.vn').catch(() => undefined);
    });
    act(() => result.current.reloadCaptcha());
    expect(sessionStorage.getItem(COUNTER)).toBeNull();
    expect(vi.mocked(reloadForCaptcha).mock.calls[0][0]).toContain('#email=b%40x.vn');
  });

  it('logs each failure without the address', async () => {
    privy.sendCode.mockRejectedValue(Object.assign(new Error('x'), { privyErrorCode: 'invalid_credentials' }));
    const { result } = renderHook(() => usePrivyLogin(vi.fn()));
    await settles(result.current.sendEmailCode('a@x.vn'));
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('a@x.vn');
  });
});
