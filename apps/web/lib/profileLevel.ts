// Profile levels (docs/superpowers/specs/2026-11-16-profile-levels-design.md).
// L2 is ADR-048 D8, the same rule user-service uses for the billing bonus: bio, headline, one skill.
// L3 is an approved KYC and does not need L2. Avatar, portfolio link and social links are suggestions.
import type { MyProfile } from './profile';

export type L2Item = 'headline' | 'bio' | 'skills';
export type Suggestion = 'avatar' | 'portfolio' | 'social';
export interface ProfileLevel { level: 1 | 2 | 3; l2Done: boolean; kyc: boolean; l2Missing: L2Item[]; suggestions: Suggestion[] }

const filled = (v?: string) => !!v?.trim();
const hasSkill = (p: Partial<MyProfile>) => (p.skills ?? []).some(s => !!s.skill_id || filled(s.name));

export function profileLevel(p: Partial<MyProfile>): ProfileLevel {
  const l2Missing: L2Item[] = [];
  if (!filled(p.headline)) l2Missing.push('headline');
  if (!filled(p.bio)) l2Missing.push('bio');
  if (!hasSkill(p)) l2Missing.push('skills');
  const suggestions: Suggestion[] = [];
  if (!filled(p.avatar_url)) suggestions.push('avatar');
  if (!filled(p.portfolio_url)) suggestions.push('portfolio');
  if (![p.github, p.twitter, p.telegram].some(filled)) suggestions.push('social');
  const kyc = p.kyc_status === 'approved';
  const l2Done = l2Missing.length === 0;
  return { level: kyc ? 3 : l2Done ? 2 : 1, l2Done, kyc, l2Missing, suggestions };
}

/** What Apply Now still needs: a headline and one skill, the two things a client reads first. */
export function applyMissing(p: Partial<MyProfile>): ('headline' | 'skills')[] {
  const out: ('headline' | 'skills')[] = [];
  if (!filled(p.headline)) out.push('headline');
  if (!hasSkill(p)) out.push('skills');
  return out;
}
