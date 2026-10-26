import React from 'react';
import { Ellipsis, Newspaper, UsersRound } from 'lucide-react';
import type { OnboardingData } from './OnboardingPageView';

// Keep the discovery artwork separate from the survey's selection and persistence logic.
export default function DiscoverySourceIcon({ source }: { source: OnboardingData['source'] }) {
  switch (source) {
    case 'youtube':
      return <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="3" y="9" width="42" height="30" rx="9" fill="#ff2525" /><path d="m20 17 12 7-12 7Z" fill="white" /></svg>;
    case 'tiktok':
      return <svg viewBox="0 0 48 48" aria-hidden="true">
        <path d="M28 6h7c.5 6 3.5 9.5 9 10v7a20 20 0 0 1-9-3v14a12 12 0 1 1-12-12v7a5 5 0 1 0 5 5Z" fill="#25f4ee" transform="translate(-2 1)" />
        <path d="M28 6h7c.5 6 3.5 9.5 9 10v7a20 20 0 0 1-9-3v14a12 12 0 1 1-12-12v7a5 5 0 1 0 5 5Z" fill="#fe2c55" transform="translate(1 2)" />
        <path d="M28 6h7c.5 6 3.5 9.5 9 10v7a20 20 0 0 1-9-3v14a12 12 0 1 1-12-12v7a5 5 0 1 0 5 5Z" fill="#080d21" />
      </svg>;
    case 'facebook_x':
      return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 6h10l26 36H32ZM10 8l24 32h4L14 8Z" fill="currentColor" fillRule="evenodd" /><path d="M37 6h5L11 42H6Z" fill="currentColor" /></svg>;
    case 'google':
      return <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
        <path d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.08H2.18C1.43 8.55 1 10.22 1 11.99s.43 3.44 1.18 4.91l3.66-2.8z" fill="#FBBC05" />
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.08l3.66 2.8c.87-2.6 3.3-4.5 6.16-4.5z" fill="#EA4335" />
      </svg>;
    case 'friend_referral': return <UsersRound aria-hidden="true" strokeWidth={2.5} />;
    case 'tech_news': return <Newspaper aria-hidden="true" strokeWidth={2.5} />;
    case 'other': return <Ellipsis aria-hidden="true" strokeWidth={3} />;
  }
}
