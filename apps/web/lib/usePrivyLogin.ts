'use client';
// Privy sign-in (ADR-010): Google / GitHub / email code through Privy, then the
// Privy tokens are swapped once for a Prova session. Mount it once
// (PrivyLoginGate): Google/GitHub come back by full-page redirect, usually with
// the login modal closed, and the exchange must still run. Tokens go straight
// from the SDK to privyExchange: never logged, never stored.
import { useEffect, useRef, useState } from 'react';
import { useIdentityToken, useLoginWithEmail, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth';

import { errorMessage } from './api';
import {
  captchaRetryUrl,
  claimCaptchaReload,
  clearCaptchaReloads,
  isCaptchaError,
  logLoginFailure,
  privyErrorCode,
  reloadForCaptcha,
  type CaptchaHandoff,
} from './captchaRetry';
import { FRESH_LOGIN_KEY, setPrivyLogout } from './privy';
import { isRestrictedError, privyExchange, restoreSession, type Session } from './session';

export type PrivyLoginStatus = 'idle' | 'exchanging' | 'mfa' | 'restricted' | 'done' | 'error';

interface State {
  status: PrivyLoginStatus;
  mfaToken?: string;
  /** A thrown error, or a Privy error code from the SDK's login.onError. */
  err?: unknown;
}

const IDLE: State = { status: 'idle' };

// Only a login marked in this tab (FRESH_LOGIN_KEY) may mint a Prova session.
const FRESH_LOGIN = FRESH_LOGIN_KEY;

function markFreshLogin() {
  try {
    sessionStorage.setItem(FRESH_LOGIN, '1');
  } catch {
    // storage blocked: the login then cannot be exchanged, never the reverse
  }
}

function hasFreshLogin(): boolean {
  try {
    return sessionStorage.getItem(FRESH_LOGIN) === '1';
  } catch {
    return false;
  }
}

// Privy sends the identity token right after login, but only when the app has
// "Return user data in an identity token" switched on in its dashboard.
const IDENTITY_TOKEN_WAIT_MS = 8_000;

function takeFreshLogin(): boolean {
  try {
    const marked = sessionStorage.getItem(FRESH_LOGIN) === '1';
    sessionStorage.removeItem(FRESH_LOGIN);
    return marked;
  } catch {
    return false;
  }
}

// Privy reports a cancelled Google/GitHub consent (back button included) as one
// of these: the user chose it, so it is not an error to show.
const OAUTH_CANCELLED = new Set(['invalid_credentials', 'oauth_user_denied', 'exited_auth_flow']);

export function usePrivyLogin(onSession: (s: Session) => void, lang: 'VN' | 'EN' = 'VN') {
  const { ready, authenticated, getAccessToken, logout } = usePrivy();
  const { identityToken } = useIdentityToken();
  const [state, setState] = useState<State>(IDLE);
  // login.onError also reports failures of the OAuth redirect completion,
  // which the SDK otherwise swallows. Stable object: the SDK re-subscribes on change.
  const [events] = useState(() => ({
    onError: (code: string) => {
      if (!OAUTH_CANCELLED.has(code)) return setState({ status: 'error', err: code });
      takeFreshLogin();
      setState(IDLE);
    },
  }));
  const { initOAuth } = useLoginWithOAuth(events);
  const { sendCode, loginWithCode } = useLoginWithEmail();
  const exchanged = useRef(false);
  // Captcha recovery (captchaRetry.ts): when Privy became ready, the last method started, and
  // whether the automatic reloads are used up.
  const readyAt = useRef<number | null>(null);
  const lastHandoff = useRef<CaptchaHandoff | null>(null);
  const [captchaStuck, setCaptchaStuck] = useState(false);
  useEffect(() => {
    if (ready && readyAt.current === null) readyAt.current = Date.now();
  }, [ready]);
  const onSessionRef = useRef(onSession);
  useEffect(() => {
    onSessionRef.current = onSession;
  });

  useEffect(() => {
    setPrivyLogout(logout);
    return () => setPrivyLogout(null);
  }, [logout]);

  useEffect(() => {
    if (!ready || !authenticated) {
      exchanged.current = false; // the next Privy login exchanges again
      return;
    }
    if (!identityToken || exchanged.current) return;
    exchanged.current = true;
    void (async () => {
      // Read the marker before waiting: a sign-in clicked during the wait must not turn this
      // (possibly stale) Privy session into a Prova one. Privy now mounts late (ADR-056 D4).
      const fresh = takeFreshLogin();
      // A reload restores the Prova session while Privy restores its own: wait for it.
      const existing = await restoreSession();
      if (!fresh) {
        // A Privy session alone must not outlive a revoked or expired Prova
        // session (logout-all, refresh revocation, the 7-day limit).
        if (!existing) void logout().catch(() => undefined);
        return;
      }
      // An explicit sign-in wins, even over another account's Prova session.
      setState({ status: 'exchanging' });
      try {
        const accessToken = await getAccessToken();
        if (!accessToken) throw new Error('Privy session expired');
        const out = await privyExchange(accessToken, identityToken);
        if ('mfaToken' in out) return setState({ status: 'mfa', mfaToken: out.mfaToken });
        setState({ status: 'done' });
        onSessionRef.current(out.session);
      } catch (err) {
        if (isRestrictedError(err)) return setState({ status: 'restricted' });
        setState({ status: 'error', err });
        void logout().catch(() => undefined); // a retry starts from a clean Privy login
      }
    })();
  }, [ready, authenticated, identityToken, getAccessToken, logout]);

  // A fresh login with no identity token would otherwise wait forever, silently.
  useEffect(() => {
    if (!ready || !authenticated || identityToken || !hasFreshLogin()) return;
    const id = setTimeout(() => {
      takeFreshLogin();
      console.warn('Privy sent no identity token: enable "Return user data in an identity token" in the Privy dashboard.');
      setState({ status: 'error', err: 'identity_token_missing' });
      void logout().catch(() => undefined);
    }, IDENTITY_TOKEN_WAIT_MS);
    return () => clearTimeout(id);
  }, [ready, authenticated, identityToken, logout]);

  // Every call that spends a Privy captcha token goes through here. A captcha error reloads
  // the page into the same method (at most twice); any other error is thrown as before.
  async function guard(h: CaptchaHandoff, start: () => Promise<unknown>): Promise<void> {
    lastHandoff.current = h;
    try {
      await start();
      clearCaptchaReloads();
      setCaptchaStuck(false);
    } catch (err) {
      const captcha = isCaptchaError(err);
      const attempt = captcha ? claimCaptchaReload() : null;
      logLoginFailure({
        code: privyErrorCode(err) ?? 'unknown',
        method: h.method,
        attempt,
        msSinceReady: readyAt.current === null ? null : Date.now() - readyAt.current,
      });
      if (!captcha) throw err;
      if (attempt === null) {
        setCaptchaStuck(true);
        throw err;
      }
      reloadForCaptcha(captchaRetryUrl(h, window.location.href));
      return new Promise<never>(() => undefined); // the page is leaving: show nothing meanwhile
    }
  }

  // After a Privy logout only an error is still worth showing.
  const view = authenticated || state.status === 'error' ? state : IDLE;

  return {
    /** The SDK has loaded: a login started before this can fail. */
    ready,
    status: view.status,
    mfaToken: view.mfaToken,
    error: view.status === 'error' ? errorMessage(view.err, lang) : undefined,
    /** Resolves once the redirect to the provider starts; rejects if it cannot. */
    loginWithGoogle: () => {
      setState(IDLE);
      markFreshLogin();
      return guard({ method: 'google' }, () => initOAuth({ provider: 'google' }));
    },
    loginWithGithub: () => {
      setState(IDLE);
      markFreshLogin();
      return guard({ method: 'github' }, () => initOAuth({ provider: 'github' }));
    },
    sendEmailCode: (email: string) => {
      setState(IDLE);
      return guard({ method: 'email', email }, () => sendCode({ email }));
    },
    /** True once a captcha error has used up the automatic reloads: offer reloadCaptcha. */
    captchaStuck,
    /** The user asked for it: a fresh pair of reloads, starting with this one. */
    reloadCaptcha: () => {
      clearCaptchaReloads();
      if (lastHandoff.current) reloadForCaptcha(captchaRetryUrl(lastHandoff.current, window.location.href));
      else window.location.reload();
    },
    /** Signs in to Privy; the exchange then runs on its own. */
    verifyEmailCode: async (code: string) => {
      setState(IDLE);
      markFreshLogin();
      await loginWithCode({ code });
    },
  };
}
