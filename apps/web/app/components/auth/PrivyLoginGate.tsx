'use client';

// Mounted once in ClientLayout, only when PRIVY_ENABLED (Privy hooks need the
// provider). Google/GitHub return by full-page redirect with the login modal
// usually closed, so the Privy → Prova exchange lives here and AuthView reads
// it from context. The embedded wallet is wired into wagmi here too.
import { createContext, useEffect, type ReactNode } from 'react';

import type { Session } from '@/lib/session';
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

export default function PrivyLoginGate({ lang, onSession, onNeedsModal, children }: Props) {
  const login = usePrivyLogin(onSession, lang);
  const { status } = login;
  useEmbeddedWallet();
  useEffect(() => {
    if (status === 'mfa' || status === 'restricted' || status === 'error') onNeedsModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the status changes
  }, [status]);
  return <PrivyLoginContext.Provider value={login}>{children}</PrivyLoginContext.Provider>;
}
