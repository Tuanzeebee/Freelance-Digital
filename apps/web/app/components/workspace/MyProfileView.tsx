'use client';
import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import ProfileView from './ProfileView';
import type { FreelancerProfileData, ProfileMainTab } from './ProfileView';
import { LINK_WALLET_PARAM, walletFromUrl } from '../../../lib/wallets';
import { initialsOf, MY_PROFILE_KEY, updateMyProfile, useMyProfile, useMyProfileOverview } from '../../../lib/profile';
import { getSession, loadMe, syncSessionProfile, useSession } from '../../../lib/session';
import { api } from '../../../lib/api';
import { avatarOrDefault } from '../../../lib/avatar';
import { useLinkedWalletBrands } from '../../../lib/useLinkedWalletBrands';

const NO_WALLETS: readonly string[] = [];

export default function MyProfileView({ lang, theme }: { lang: 'VN' | 'EN'; theme: 'light' | 'dark' }) {
  const session = useSession();
  const query = useMyProfile();
  const overview = useMyProfileOverview(session?.accountId || '');
  const walletBrands = useLinkedWalletBrands(session?.accountId || '', session?.wallets || NO_WALLETS, session?.walletInfo);
  const qc = useQueryClient();
  // Back from a reload made to detect a newly installed wallet: straight to the wallet tab.
  const [initialTab] = useState<ProfileMainTab>(() => (walletFromUrl(LINK_WALLET_PARAM) ? 'wallets' : 'overview'));
  if (!session) return <p>{lang === 'VN' ? 'Vui lòng đăng nhập.' : 'Please sign in.'}</p>;
  if (query.isPending) return <p role="status">{lang === 'VN' ? 'Đang tải hồ sơ...' : 'Loading profile...'}</p>;
  if (query.isError || !query.data) return <button onClick={() => query.refetch()}>{lang === 'VN' ? 'Không tải được hồ sơ. Thử lại' : 'Could not load profile. Retry'}</button>;
  const p = query.data;
  const name = p.display_name || p.username;
  const profile: FreelancerProfileData = {
    id: p.id, name, handle: '@' + p.username, role: p.headline || '', bio: p.bio || '',
    email: p.contact_email || '', location: p.location || '', country: p.country || '', walletAddress: session.wallet || session.wallets[0] || '',
    timezone: p.timezone || '', github: p.github || '', twitter: p.twitter || '', telegram: p.telegram || '', portfolioUrl: p.portfolio_url || '',
    avatarUrl: avatarOrDefault(session.avatarUrl, session.accountId), avatarInitials: initialsOf(name), verified: p.kyc_status === 'approved',
    skills: p.skills?.map(s => s.name || '').filter(Boolean) || [], portfolioProjects: [],
    rating: p.rating_count ? p.rating_avg : undefined, reviewsCount: p.rating_count || undefined,
  };
  const save = async (draft: Partial<FreelancerProfileData>) => {
    const body = {
      ...(draft.name !== profile.name && { display_name: draft.name?.trim() || '' }),
      ...(draft.handle !== profile.handle && { username: draft.handle?.replace(/^@/, '').trim().toLowerCase() || '' }),
      ...(draft.role !== profile.role && { headline: draft.role || '' }),
      ...(draft.bio !== profile.bio && { bio: draft.bio || '' }),
      ...(draft.location !== profile.location && { location: draft.location?.trim() || '' }),
      ...(draft.country !== profile.country && { country: draft.country || '' }),
      ...(draft.timezone !== profile.timezone && { timezone: draft.timezone || '' }),
      ...(draft.email !== profile.email && { contact_email: draft.email || '' }),
      ...(draft.github !== profile.github && { github: draft.github || '' }),
      ...(draft.twitter !== profile.twitter && { twitter: draft.twitter || '' }),
      ...(draft.telegram !== profile.telegram && { telegram: draft.telegram || '' }),
      ...(draft.portfolioUrl !== profile.portfolioUrl && { portfolio_url: draft.portfolioUrl || '' }),
    };
    const saved = await updateMyProfile(body);
    syncSessionProfile(session.accountId, saved);
    qc.setQueryData([...MY_PROFILE_KEY, session.accountId], saved);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['profiles', 'cards'] }),
      qc.invalidateQueries({ queryKey: ['chat', session.accountId] }),
      qc.invalidateQueries({ queryKey: ['profiles', 'overview', session.accountId] }),
    ]);
  };
  const uploadAvatar = async (file: File) => {
    const body = new FormData(); body.set('file', file);
    await api('/profiles/me/avatar', { body });
    if (getSession()?.accountId === session.accountId) await loadMe();
    await qc.invalidateQueries({ queryKey: MY_PROFILE_KEY });
  };
  // Keyed by account only: a save updates the view in place, so the open tab and the toast stay.
  return <ProfileView key={session.accountId} lang={lang} theme={theme} profileData={profile}
    ownOverview={overview.data?.pages[0]} kycStatus={p.kyc_status} onSaveProfile={save}
    linkedWallets={session.wallets} walletBrands={walletBrands} onUploadAvatar={uploadAvatar} initialTab={initialTab} />;
}
