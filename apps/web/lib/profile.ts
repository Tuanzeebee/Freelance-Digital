'use client';
// The signed-in user's own profile (user-service GET /profiles/me). One shared query key so every
// screen that needs it hits the same cache entry.
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import type { FreelancerProfileData } from '../app/components/workspace/ProfileView';
import { api } from './api';

export interface MyProfile {
  display_name?: string;
  headline?: string;
  /** NUMERIC(3,2) as a string, e.g. "4.80". */
  rating_avg?: string;
  rating_count?: number;
  skills?: { name?: string }[];
}

/** GET /profiles/:username, the public view (user-service PublicProfile). */
export interface PublicProfile {
  username: string;
  display_name?: string;
  headline?: string;
  bio?: string;
  /** ISO country code. */
  country?: string;
  /** NUMERIC(3,2) as a string, e.g. "4.80"; meaningless while rating_count is 0. */
  rating_avg?: string;
  rating_count?: number;
  kyc_verified?: boolean;
  skills?: { name?: string }[];
}

export const MY_PROFILE_KEY = ['profiles', 'me'] as const;

export function useMyProfile() {
  return useQuery({ queryKey: MY_PROFILE_KEY, queryFn: () => api<MyProfile>('/profiles/me') });
}

/** GET /profile-cards (user-service ProfileCard). A private profile has no card, except for its owner. */
export interface ProfileCard {
  account_id: string;
  username: string;
  display_name?: string;
  headline?: string;
  /** Avatar URL by size name ("sm", "md", ...). */
  avatar_urls?: Record<string, string>;
  /** NUMERIC(3,2) as a string; meaningless while rating_count is 0. */
  rating_avg: string;
  rating_count: number;
  kyc_verified: boolean;
  skills: string[];
}

/** user-service caps one call at this many ids. */
const MAX_CARDS = 50;

/** Cards keyed by account id; an id without a card (private, unknown) is absent. */
export function useProfileCards(ids: string[]) {
  const sorted = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ['profiles', 'cards', sorted] as const,
    enabled: sorted.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData, // names stay while a longer list loads
    queryFn: async () => {
      const out: Record<string, ProfileCard> = {};
      for (let i = 0; i < sorted.length; i += MAX_CARDS) {
        const { cards } = await api<{ cards: ProfileCard[] }>(`/profile-cards?ids=${sorted.slice(i, i + MAX_CARDS).join(',')}`);
        for (const c of cards) out[c.account_id] = c;
      }
      return out;
    },
  });
}

export const initialsOf = (name: string) =>
  name.trim().split(/\s+/).filter(Boolean).map((w) => w[0]).slice(-2).join('').toUpperCase() || '?';

/** What the screen opening a profile already knows about the person (a match, a card). */
export interface ProfileFallback {
  id: string;
  display_name?: string;
  avatar_url?: string;
  title?: string;
  rating?: number;
  /** 0..1 */
  score?: number;
}

/** Only what the public profile and the caller carry; everything else stays empty and ProfileView hides it. */
export function toProfileData(p: PublicProfile, fb: ProfileFallback): FreelancerProfileData {
  const name = p.display_name || fb.display_name || p.username;
  const reviews = p.rating_count ?? 0;
  const rating = reviews > 0 && p.rating_avg ? p.rating_avg : fb.rating && fb.rating > 0 ? fb.rating.toFixed(1) : undefined;
  return {
    id: fb.id,
    name,
    handle: `@${p.username}`,
    role: p.headline || fb.title || '',
    bio: p.bio ?? '',
    location: p.country,
    avatarUrl: fb.avatar_url,
    avatarInitials: initialsOf(name),
    skills: (p.skills ?? []).map((s) => s.name ?? '').filter(Boolean),
    matchScore: fb.score != null ? Math.round(fb.score * 100) : undefined,
    verified: p.kyc_verified === true,
    rating,
    reviewsCount: reviews > 0 ? reviews : undefined,
  };
}
