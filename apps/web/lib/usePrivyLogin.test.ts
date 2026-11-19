import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { privyLogout } from './privy';
import { privyExchange, restoreSession, type Session } from './session';
import { usePrivyLogin } from './usePrivyLogin';

const privy = vi.hoisted(() => ({
  authenticated: false,
  identityToken: null as string | null,
  getAccessToken: vi.fn(),
  logout: vi.fn(),
  oauthEvents: undefined as undefined | { onError: (code: string) => void },
}));

vi.mock('@privy-io/react-auth', () => ({
  usePrivy: () => ({ ready: true, authenticated: privy.authenticated, getAccessToken: privy.getAccessToken, logout: privy.logout }),
  useIdentityToken: () => ({ identityToken: privy.identityToken }),
  useLoginWithOAuth: (events: { onError: (code: string) => void }) => {
    privy.oauthEvents = events;
    return { initOAuth: vi.fn(), loading: false, state: { status: 'initial' } };
  },
  useLoginWithEmail: () => ({ sendCode: vi.fn(), loginWithCode: vi.fn(), state: { status: 'initial' } }),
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
