'use client';
// Privy sign-in (ADR-010): Google / GitHub / email code through Privy, then the
// Privy tokens are swapped once for a Prova session. Mount it once
// (PrivyLoginGate): Google/GitHub come back by full-page redirect, usually with
// the login modal closed, and the exchange must still run. Tokens go straight
// from the SDK to privyExchange: never logged, never stored.
import { useEffect, useRef, useState } from 'react';
import { useIdentityToken, useLoginWithEmail, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth';

import { errorMessage } from './api';
import { setPrivyLogout } from './privy';
import { isRestrictedError, privyExchange, restoreSession, type Session } from './session';

export type PrivyLoginStatus = 'idle' | 'exchanging' | 'mfa' | 'restricted' | 'done' | 'error';

interface State {
  status: PrivyLoginStatus;
  mfaToken?: string;
  /** A thrown error, or a Privy error code from the SDK's login.onError. */
  err?: unknown;
}

const IDLE: State = { status: 'idle' };

// Set when this tab starts a Privy sign-in; sessionStorage survives the
// same-tab OAuth redirect. Only a marked login may mint a Prova session.
const FRESH_LOGIN = 'prova_privy_login';

function markFreshLogin() {
  try {
    sessionStorage.setItem(FRESH_LOGIN, '1');
  } catch {
    // storage blocked: the login then cannot be exchanged, never the reverse
  }
}

function takeFreshLogin(): boolean {
  try {
    const marked = sessionStorage.getItem(FRESH_LOGIN) === '1';
    sessionStorage.removeItem(FRESH_LOGIN);
    return marked;
  } catch {
    return false;
  }
}

function message(err: unknown, lang: 'VN' | 'EN') {
  if (typeof err !== 'string') return errorMessage(err, lang);
  return `${lang === 'VN' ? 'Đăng nhập không thành công' : 'Sign-in failed'} (${err})`;
}

export function usePrivyLogin(onSession: (s: Session) => void, lang: 'VN' | 'EN' = 'VN') {
  const { ready, authenticated, getAccessToken, logout } = usePrivy();
  const { identityToken } = useIdentityToken();
  const [state, setState] = useState<State>(IDLE);
  // login.onError also reports failures of the OAuth redirect completion,
  // which the SDK otherwise swallows. Stable object: the SDK re-subscribes on change.
  const [events] = useState(() => ({ onError: (code: string) => setState({ status: 'error', err: code }) }));
  const { initOAuth } = useLoginWithOAuth(events);
  const { sendCode, loginWithCode } = useLoginWithEmail();
  const exchanged = useRef(false);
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
      // A reload restores the Prova session while Privy restores its own: wait for it.
      const existing = await restoreSession();
      if (!takeFreshLogin()) {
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

  // After a Privy logout only an error is still worth showing.
  const view = authenticated || state.status === 'error' ? state : IDLE;

  return {
    status: view.status,
    mfaToken: view.mfaToken,
    error: view.status === 'error' ? message(view.err, lang) : undefined,
    /** Resolves once the redirect to the provider starts; rejects if it cannot. */
    loginWithGoogle: () => {
      setState(IDLE);
      markFreshLogin();
      return initOAuth({ provider: 'google' });
    },
    loginWithGithub: () => {
      setState(IDLE);
      markFreshLogin();
      return initOAuth({ provider: 'github' });
    },
    sendEmailCode: async (email: string) => {
      setState(IDLE);
      await sendCode({ email });
    },
    /** Signs in to Privy; the exchange then runs on its own. */
    verifyEmailCode: async (code: string) => {
      setState(IDLE);
      markFreshLogin();
      await loginWithCode({ code });
    },
  };
}
