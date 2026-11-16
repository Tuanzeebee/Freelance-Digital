// Skill proposals (ADR-049): a freelancer adds a skill missing from the catalog; an admin
// approves, merges or rejects it. user-service owns the rules; this file only calls it.
import { api } from './api';

export type SkillStatus = 'approved' | 'pending';
export interface ProposedSkill { id: string; name: string; category: string; status: SkillStatus }
export interface SkillProposal {
  id: string; name: string; slug: string; category: string; status: 'pending';
  proposed_by: string; proposed_at: string; proposer_username: string; used_by: number;
}
export type SkillReviewAction = 'approve' | 'reject' | 'merge';
export interface SkillReviewBody { action: SkillReviewAction; merge_into?: string; name?: string; category?: string }

/** The server's dedup key (usecase.SkillSlug): lower case, no diacritics, đ→d, only [a-z0-9+#]. */
export function skillKey(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/đ/g, 'd').replace(/[^a-z0-9+#]/g, '');
}

/** 201 creates a pending skill; 200 hands back the approved or already proposed one with that name. */
export const proposeSkill = (name: string, category: string) =>
  api<ProposedSkill>('/profiles/me/skills/proposals', { method: 'POST', body: { name, category } });

export const skillProposals = async () => (await api<{ pending: SkillProposal[] | null }>('/admin/skills/proposals?limit=50')).pending ?? [];

export const reviewSkill = (id: string, body: SkillReviewBody) => api(`/admin/skills/${id}/review`, { method: 'POST', body });
