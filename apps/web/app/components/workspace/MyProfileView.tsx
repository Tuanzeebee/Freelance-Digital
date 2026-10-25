'use client';
import React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import ProfileView from './ProfileView';
import type { FreelancerProfileData } from './ProfileView';
import { initialsOf, MY_PROFILE_KEY, updateMyProfile, useMyProfile } from '../../../lib/profile';
import { getSession, loadMe, syncSessionProfile, useSession } from '../../../lib/session';
import { api } from '../../../lib/api';

export default function MyProfileView({ lang, theme }: { lang: 'VN' | 'EN'; theme: 'light' | 'dark' }) {
  const session = useSession();
  const query = useMyProfile();
  const qc = useQueryClient();
  if (!session) return <p>{lang === 'VN' ? 'Vui lòng đăng nhập.' : 'Please sign in.'}</p>;
  if (query.isPending) return <p role="status">{lang === 'VN' ? 'Đang tải hồ sơ...' : 'Loading profile...'}</p>;
  if (query.isError || !query.data) return <button onClick={() => query.refetch()}>{lang === 'VN' ? 'Không tải được hồ sơ. Thử lại' : 'Could not load profile. Retry'}</button>;
  const p = query.data;
  const name = p.display_name || p.username;
  const profile: FreelancerProfileData = {
    id: p.id, name, handle: '@' + p.username, role: p.headline || '', bio: p.bio || '',
    email: p.contact_email || '', location: p.location || p.country || '', walletAddress: session.wallet || session.wallets[0] || '',
    timezone: p.timezone || '', github: p.github || '', twitter: p.twitter || '', telegram: p.telegram || '', portfolioUrl: p.portfolio_url || '',
    avatarUrl: session.avatarUrl, avatarInitials: initialsOf(name), verified: p.kyc_status === 'approved',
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
  return <>
    <p className="mb-4 text-sm text-text-muted">{lang === 'VN'
      ? `Tên tìm kiếm Chat: ${name} hoặc @${p.username}. Username chỉ được đổi một lần.`
      : `Find you in Chat: ${name} or @${p.username}. Your username can be changed once.`}</p>
    <ProfileView key={`${session.accountId}:${p.updated_at || ''}`} lang={lang} theme={theme} profileData={profile} onSaveProfile={save} linkedWallets={session.wallets} onUploadAvatar={uploadAvatar} />
  </>;
}
