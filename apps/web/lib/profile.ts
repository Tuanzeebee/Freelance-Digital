'use client';
// The signed-in user's own profile (user-service GET /profiles/me). One shared query key so every
// screen that needs it hits the same cache entry.
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { avatarOrDefault } from './avatar';

import type { FreelancerProfileData } from '../app/components/workspace/ProfileView';
import { api } from './api';
import { useSession } from './session';

export interface MyProfile {
  id: string;
  username: string;
  avatar_url?: string;
  bio?: string;
  country?: string;
  location?: string;
  timezone?: string;
  contact_email?: string;
  github?: string;
  twitter?: string;
  telegram?: string;
  portfolio_url?: string;
  hourly_rate?: string;
  kyc_status?: string;
  updated_at?: string;
  display_name?: string;
  headline?: string;
  /** NUMERIC(3,2) as a string, e.g. "4.80". */
  rating_avg?: string;
  rating_count?: number;
  skills?: { name?: string; skill_id?: string; level?: string; years?: number; status?: 'approved' | 'pending' }[];
}

/** GET /profiles/:username, the public view (user-service PublicProfile). */
export interface PublicProfile {
 location?:string; timezone?:string; contact_email?:string; github?:string; twitter?:string; telegram?:string; portfolio_url?:string;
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
  const accountId = useSession()?.accountId;
  return useQuery({ queryKey: [...MY_PROFILE_KEY, accountId], queryFn: () => api<MyProfile>('/profiles/me'), enabled: !!accountId });
}

export interface ProfileUpdate { username?: string; display_name?: string; headline?: string; bio?: string; country?: string; location?: string; timezone?: string; contact_email?: string; github?: string; twitter?: string; telegram?: string; portfolio_url?: string }
export function updateMyProfile(body: ProfileUpdate) {
  return api<MyProfile>('/profiles/me', { method: 'PATCH', body });
}

export interface ProfileActivity { id: string; kind: string; title: string; at: string; tx_hash?: string; chain_id?: number }
export interface ProfileOverview {
 rating_average: string; review_count: number; completed_projects: number; nfts_owned: number; assets_registered: number;
 linked_wallets: number; totp_enabled: boolean; reputation_score: number | null;
 reputation_method: string; reputation_history: { at: string; score: number }[];
 earnings: { currency: string; amount: string }[]; unknown_earnings: number;
 activities: ProfileActivity[]; next_cursor?: string;
}

/** The hero and overview share one account-scoped statistics/history snapshot. */
export function useMyProfileOverview(account: string) {
  return useInfiniteQuery({
    queryKey: ['profiles', 'overview', account],
    enabled: !!account,
    initialPageParam: '',
    queryFn: ({ pageParam }) => api<ProfileOverview>('/profiles/me/overview' + (pageParam ? '?cursor=' + encodeURIComponent(pageParam) : '')),
    getNextPageParam: page => page.next_cursor || undefined,
    refetchInterval: 30_000,
  });
}
export function profileExplorer(chain: number | undefined, tx: string | undefined) {
 if (!tx || !/^0x[0-9a-fA-F]{64}$/.test(tx)) return undefined;
 const base = chain === 43113 ? 'https://testnet.snowtrace.io/tx/' : chain === 43114 ? 'https://snowtrace.io/tx/' : undefined;
 return base ? base + tx : undefined;
}
export function formatProfileMoney(currency: string, amount: string) {
 if (!/^\d+$/.test(amount)) return '—';
 const value = BigInt(amount);
 if (currency === 'AVAX_WEI') {
  const digits = value.toString().padStart(19, '0');
  const fraction = digits.slice(-18).replace(/0+$/, '');
  return digits.slice(0,-18) + (fraction ? '.' + fraction : '') + ' AVAX';
 }
 return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' ' + currency;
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
    location: p.location, country: p.country, timezone:p.timezone, email:p.contact_email, github:p.github, twitter:p.twitter, telegram:p.telegram, portfolioUrl:p.portfolio_url,
    avatarUrl: avatarOrDefault(fb.avatar_url, fb.id),
    avatarInitials: initialsOf(name),
    skills: (p.skills ?? []).map((s) => s.name ?? '').filter(Boolean),
    matchScore: fb.score != null ? Math.round(fb.score * 100) : undefined,
    verified: p.kyc_verified === true,
    rating,
    reviewsCount: reviews > 0 ? reviews : undefined,
  };
}
