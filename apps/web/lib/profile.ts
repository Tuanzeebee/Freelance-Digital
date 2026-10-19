'use client';
// The signed-in user's own profile (user-service GET /profiles/me). One shared query key so every
// screen that needs it hits the same cache entry.
import { useQuery } from '@tanstack/react-query';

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
