import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';

import type { MyProfile } from '../../../lib/profile';
import ProfileLevelCard, { ProfileLevelNudge, useProfileLevelUp } from './ProfileLevelCard';

const m = vi.hoisted(() => ({
  profile: { data: undefined as Partial<MyProfile> | undefined, isPending: false },
  plans: { data: undefined as unknown, isError: false },
  me: { data: undefined as unknown },
}));
vi.mock('../../../lib/profile', () => ({ useMyProfile: () => m.profile }));
vi.mock('../../../lib/billing', () => ({ usePlans: () => m.plans, useBillingMe: () => m.me }));

const free = { code: 'free', project_limit: 3, kyc_bonus_slots: 2, profile_bonus_slots: 2 };
const skill = { skill_id: 's', name: 'Go' };
const complete = { headline: 'Go dev', bio: 'APIs', skills: [skill] };

beforeEach(() => {
  m.profile = { data: {}, isPending: false };
  m.plans = { data: { plans: [free], ai_actions: [], rails: [] }, isError: false };
  m.me = { data: { plan: 'free' } };
  try { localStorage.clear(); } catch { /* ignore */ }
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('ProfileLevelCard', () => {
  it('TestProfileLevelCard_L1_ShowsMissingWithReward', () => {
    const onGo = vi.fn();
    render(<ProfileLevelCard lang="EN" onGo={onGo} />);
    expect(screen.getByText(/Level 1/)).toBeTruthy();
    expect(screen.getByText(/\+2 project\/job places/)).toBeTruthy();
    for (const name of [/headline/i, /bio/i, /skill/i]) expect(screen.getByRole('button', { name })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /bio/i }));
    expect(onGo).toHaveBeenCalledWith('bio');
  });

  it('TestProfileLevelCard_KycWithoutL2_ShowsL3AndL2Hint', () => {
    m.profile = { data: { kyc_status: 'approved', headline: 'Go dev' }, isPending: false };
    render(<ProfileLevelCard lang="EN" onGo={vi.fn()} />);
    expect(screen.getByText(/Level 3/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /bio/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /verify your identity/i })).toBeNull();
  });

  it('TestProfileLevelCard_PaidPlan_NoRewardText', () => {
    m.me = { data: { plan: 'plus' } };
    render(<ProfileLevelCard lang="EN" onGo={vi.fn()} />);
    expect(screen.queryByText(/\+2/)).toBeNull();
    expect(screen.getByText(/Level 1/)).toBeTruthy();
  });

  it('TestProfileLevelCard_PlansError_StillShowsLevel', () => {
    m.plans = { data: undefined, isError: true };
    render(<ProfileLevelCard lang="EN" onGo={vi.fn()} />);
    expect(screen.getByText(/Level 1/)).toBeTruthy();
    expect(screen.queryByText(/\+2/)).toBeNull();
  });

  it('TestProfileLevelCard_CatalogWithoutPlans_StillShowsLevel', () => {
    m.plans = { data: {}, isError: false };
    render(<ProfileLevelCard lang="EN" onGo={vi.fn()} />);
    expect(screen.getByText(/Level 1/)).toBeTruthy();
  });

  it('TestProfileLevelCard_Pending_RendersNothing', () => {
    m.profile = { data: undefined, isPending: true };
    const { container } = render(<ProfileLevelCard lang="EN" onGo={vi.fn()} />);
    expect(container.innerHTML).toBe('');
  });
});

// The tracker runs in ProfileView on every tab: bio, headline and skills are edited on tabs where the card is not mounted.
describe('useProfileLevelUp', () => {
  it('TestProfileLevelUp_Rise_CallsOnce', () => {
    const onLevelUp = vi.fn();
    const { rerender } = renderHook(() => useProfileLevelUp(onLevelUp));
    expect(onLevelUp).not.toHaveBeenCalled();
    m.profile = { data: complete, isPending: false };
    rerender();
    expect(onLevelUp).toHaveBeenCalledTimes(1);
    expect(onLevelUp).toHaveBeenCalledWith(2, 2);
    m.profile = { data: { ...complete }, isPending: false };
    rerender();
    expect(onLevelUp).toHaveBeenCalledTimes(1);
  });

  it('TestProfileLevelUp_FirstLoadAtL2_NoCall', () => {
    m.profile = { data: undefined, isPending: true };
    const onLevelUp = vi.fn();
    const { rerender } = renderHook(() => useProfileLevelUp(onLevelUp));
    m.profile = { data: complete, isPending: false };
    rerender();
    expect(onLevelUp).not.toHaveBeenCalled();
  });

  it('TestProfileLevelUp_KycRise_PassesKycBonus', () => {
    m.profile = { data: complete, isPending: false };
    const onLevelUp = vi.fn();
    const { rerender } = renderHook(() => useProfileLevelUp(onLevelUp));
    m.profile = { data: { ...complete, kyc_status: 'approved' }, isPending: false };
    rerender();
    expect(onLevelUp).toHaveBeenCalledWith(3, 2);
  });
});

describe('ProfileLevelNudge', () => {
  it('TestProfileLevelNudge_Dismiss_HiddenFor7Days', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-16T10:00:00Z'));
    const onOpen = vi.fn();
    render(<ProfileLevelNudge lang="EN" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /complete profile/i }));
    expect(onOpen).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /hide/i }));
    expect(screen.queryByRole('button', { name: /complete profile/i })).toBeNull();
    cleanup();
    vi.setSystemTime(new Date('2026-11-22T10:00:00Z'));
    render(<ProfileLevelNudge lang="EN" onOpen={onOpen} />);
    expect(screen.queryByRole('button', { name: /complete profile/i })).toBeNull();
    cleanup();
    vi.setSystemTime(new Date('2026-11-23T11:00:00Z'));
    render(<ProfileLevelNudge lang="EN" onOpen={onOpen} />);
    expect(screen.getByRole('button', { name: /complete profile/i })).toBeTruthy();
  });

  it('TestProfileLevelNudge_L2Done_RendersNothing', () => {
    m.profile = { data: complete, isPending: false };
    const { container } = render(<ProfileLevelNudge lang="EN" onOpen={vi.fn()} />);
    expect(container.innerHTML).toBe('');
  });
});
