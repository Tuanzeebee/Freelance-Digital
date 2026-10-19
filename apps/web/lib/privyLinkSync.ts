import { getIdentityToken } from '@privy-io/react-auth';

import { ApiError } from './api';
import { privyLogout } from './privy';
import { privySync } from './session';

/**
 * Mirrors the Privy user's current login methods onto the Prova account.
 * getIdentityToken() refetches the user, so a link or unlink made a moment ago
 * is in the token. Privy-only: call under PRIVY_ENABLED.
 */
export async function syncLinkedMethods(): Promise<void> {
  const token = await getIdentityToken();
  if (!token) {
    console.warn('Privy link sync skipped: no identity token');
    return;
  }
  try {
    await privySync(token);
  } catch (e) {
    // The Privy user is not this Prova account: end the Privy session, keep Prova's
    if (e instanceof ApiError && e.status === 403 && e.code === 'PRIVY_IDENTITY_MISMATCH') await privyLogout();
    throw e;
  }
}
