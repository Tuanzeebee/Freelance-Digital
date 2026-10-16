// Privy app id is public (NEXT_PUBLIC_*, baked at build). Without it sign-in
// offers wallets (SIWE) only; Privy hooks may be used only when ENABLED.
export const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? '';
export const PRIVY_ENABLED = !!PRIVY_APP_ID;

// Privy's logout lives in a hook; the component that mounts it registers it
// here so session.logout() can end the Privy session without using hooks.
let registeredLogout: (() => Promise<void>) | null = null;

export function setPrivyLogout(fn: (() => Promise<void>) | null) {
  registeredLogout = fn;
}

/** Best effort: never throws, no-op when Privy is not mounted. */
export async function privyLogout(): Promise<void> {
  try {
    await registeredLogout?.();
  } catch {
    // Privy unreachable: the Prova session is already gone, which is what matters
  }
}
