// Kept out of AuthView so ClientLayout can lazy-load the sign-in screen and still map sessions.
import { Session, isFreshAccount, legacyProfile, needsOnboarding } from '@/lib/session';

export interface AuthUserData {
  email: string;
  fullName: string;
  isNewUser?: boolean;
  needsOnboarding?: boolean;
  walletAddress?: string;
  role?: 'client' | 'freelancer' | 'admin';
}

/** Maps a session to the payload ClientLayout routes on (onboarding if new). */
export function toAuthUserData(s: Session): AuthUserData {
  const p = legacyProfile(s);
  return { ...p, role: p.role as AuthUserData['role'], isNewUser: isFreshAccount(s), needsOnboarding: needsOnboarding(s) };
}

