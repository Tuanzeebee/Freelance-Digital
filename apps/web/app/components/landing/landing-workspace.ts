import { canSell, isAdmin, legacyProfile, type Session } from '@/lib/session';
import type { LandingAction } from './landing-types';

export function landingActionForTab(tab?: string): LandingAction | null {
  return new Map<string, LandingAction>([['asset-marketplace', 'marketplace'], ['asset-upload', 'sell'], ['post-job', 'post-project'], ['wallet', 'wallet']]).get(tab ?? '') ?? null;
}

const INTENT_KEY = 'prova_landing_action';
// Same-tab OAuth and the wallet guide reload the app. This contains only an
// allowlisted destination, never an identity, token, role or arbitrary URL.
export function rememberLandingAction(action: LandingAction | null) {
  try {
    if (action) sessionStorage.setItem(INTENT_KEY, action);
    else sessionStorage.removeItem(INTENT_KEY);
  } catch { /* The current mount still carries the intent if storage is blocked. */ }
}
export function recallLandingAction(): LandingAction | null {
  try {
    const action = sessionStorage.getItem(INTENT_KEY);
    return action && ['marketplace', 'sell', 'post-project', 'wallet', 'get-started'].includes(action) ? action as LandingAction : null;
  } catch { return null; }
}

export function landingWorkspace(session: Session, action: LandingAction) {
  if (isAdmin(session)) return { role: 'admin' as const, tab: 'admin-dashboard', view: 'admin' as const };
  let role = legacyProfile(session).role as 'client' | 'freelancer';
  let tab = role === 'client' ? 'spending' : 'job-recommendations';
  if (action === 'marketplace') tab = 'asset-marketplace';
  if (action === 'wallet') tab = 'wallet';
  if (action === 'sell') tab = canSell(session) ? 'asset-upload' : 'profile';
  if (action === 'post-project') {
    if (session.roles.some((r) => r === 'CLIENT' || r === 'BOTH')) { role = 'client'; tab = 'post-job'; }
    else tab = 'profile';
  }
  return { role, tab, view: 'dashboard' as const };
}
