'use client';

// Mounted once in ClientLayout, only when PRIVY_ENABLED (Privy hooks need the
// provider). Google/GitHub return by full-page redirect with the login modal
// usually closed, so the Privy → Prova exchange lives here and AuthView reads
// it from context. The embedded wallet is wired into wagmi here too.
// A finished link is mirrored to the Prova account here as well.
import { useLinkAccount } from '@privy-io/react-auth';
import React, { createContext, useEffect, useRef, type ReactNode } from 'react';

import { ApiError } from '@/lib/api';
import { privyLogout } from '@/lib/privy';
import { syncLinkedMethods } from '@/lib/privyLinkSync';
import { useSession, type Session } from '@/lib/session';
import { useEmbeddedWallet } from '@/lib/useEmbeddedWallet';
import { usePrivyLogin } from '@/lib/usePrivyLogin';

export type PrivyLogin = ReturnType<typeof usePrivyLogin>;

/** null when Privy is off: AuthView then offers wallets only. */
export const PrivyLoginContext = createContext<PrivyLogin | null>(null);

interface Props {
  lang: 'VN' | 'EN';
  onSession: (s: Session) => void;
  /** The user has to see the modal: TOTP step, restricted account or a failed login. */
  onNeedsModal: () => void;
  children: ReactNode;
}

// Code or status only: never the error text, which could echo a token
function warnSyncFailed(e: unknown) {
  console.warn('Privy link sync failed', e instanceof ApiError ? `${e.status} ${e.code}` : 'unexpected error');
}

export default function PrivyLoginGate({ lang, onSession, onNeedsModal, children }: Props) {
  const login = usePrivyLogin(onSession, lang);
  const { status } = login;
  useEmbeddedWallet();
  // OAuth links return by full-page redirect, so the sync is registered here, not in the Settings section.
  // Linking never sets the login marker: it must not trigger a token exchange.
  useLinkAccount({ onSuccess: () => void syncLinkedMethods().catch(warnSyncFailed) });
  useEffect(() => {
    if (status === 'mfa' || status === 'restricted' || status === 'error') onNeedsModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the status changes
  }, [status]);

  // The Prova session ended mid-page (logout-all elsewhere, revoked refresh, ban):
  // end Privy's too. Not on restore (null → A) or an account switch (A → B);
  // wallet-only mode (restricted) has no Prova session and keeps Privy's.
  const session = useSession();
  const hadSession = useRef(false);
  useEffect(() => {
    if (!session && hadSession.current && status !== 'restricted') void privyLogout();
    hadSession.current = !!session;
  }, [session, status]);
  return <PrivyLoginContext.Provider value={login}>{children}</PrivyLoginContext.Provider>;
}
