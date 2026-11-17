'use client';
// Profile level ladder (spec 2026-11-16-profile-levels): where the user is, what is still missing and
// what finishing it earns. Reward numbers come from the billing catalog and only show on Free.
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { BadgeCheck, Check, Plus, X } from 'lucide-react';

import { usePlans, useBillingMe } from '../../../lib/billing';
import { useMyProfile } from '../../../lib/profile';
import { profileLevel, type L2Item, type Suggestion } from '../../../lib/profileLevel';

type Lang = 'VN' | 'EN';
export type ProfileLevelTarget = L2Item | 'kyc' | Suggestion;

const STEPS: [string, string][] = [['Cơ bản', 'Basic'], ['Hoàn chỉnh', 'Complete'], ['KYC Verified', 'KYC Verified']];
const L2_LABELS: Record<L2Item, [string, string]> = {
  headline: ['Thêm tiêu đề (headline)', 'Add a headline'],
  bio: ['Thêm giới thiệu (bio)', 'Add a bio'],
  skills: ['Thêm kỹ năng', 'Add a skill'],
};
const SUGGESTION_LABELS: Record<Suggestion, [string, string]> = {
  avatar: ['Ảnh đại diện', 'Avatar'],
  portfolio: ['Link portfolio', 'Portfolio link'],
  social: ['Mạng xã hội', 'Social links'],
};

/** The Free plan's bonus slots, or null when the account is on a paid plan or the catalog is unknown. */
function useBonus() {
  const plans = usePlans();
  const me = useBillingMe();
  const free = plans.data?.plans?.find(p => p.code === 'free');
  if (!free || (me.data && me.data.plan !== 'free')) return null;
  return { profile: free.profile_bonus_slots, kyc: free.kyc_bonus_slots };
}

/**
 * Calls onLevelUp once each time the profile level rises during this visit, never on the first load.
 * ProfileView runs it on every tab, since the items are edited on tabs where the card is not shown.
 */
export function useProfileLevelUp(onLevelUp: (level: 2 | 3, bonus: number | null) => void) {
  const profile = useMyProfile();
  const bonus = useBonus();
  const level = profile.data ? profileLevel(profile.data).level : undefined;
  const reward = level === 2 ? bonus?.profile : bonus?.kyc;
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (level === undefined) return;
    if (prev.current !== null && level > prev.current) onLevelUp(level as 2 | 3, reward ?? null);
    prev.current = level;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire on a level change only
  }, [level]);
}

export default function ProfileLevelCard({ lang, onGo }: { lang: Lang; onGo: (item: ProfileLevelTarget) => void }) {
  const vn = lang === 'VN';
  const tr = (a: string, b: string) => (vn ? a : b);
  const profile = useMyProfile();
  const bonus = useBonus();
  const lv = profile.data ? profileLevel(profile.data) : null;

  if (!lv) return null;
  const reached = [true, lv.l2Done, lv.kyc];
  const left = lv.l2Missing.length;
  const itemBtn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-border-primary bg-bg-secondary text-text-primary hover:border-brand-cobalt/50 hover:text-brand-cobalt transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cobalt';

  return <section aria-labelledby="profile-level-title" className="p-5 sm:p-6 rounded-2xl border border-border-primary bg-bg-card text-left">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id="profile-level-title" className="text-base font-extrabold text-text-primary">Level {lv.level}: {tr(...STEPS[lv.level - 1])}</h2>
      {lv.l2Done && lv.kyc && <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{tr('Hồ sơ đã đạt mọi cấp.', 'Every level reached.')}</p>}
    </div>

    <ol className="mt-4 grid grid-cols-3 gap-2" aria-label={tr('Các cấp hồ sơ', 'Profile levels')}>
      {STEPS.map(([vi, en], i) => <li key={en} aria-current={lv.level === i + 1 ? 'step' : undefined}>
        <span className={`block h-1.5 rounded-full ${reached[i] ? (i === 2 ? 'bg-emerald-500' : 'bg-brand-cobalt') : 'bg-border-primary'}`} />
        <span className={`mt-2 flex items-center gap-1 text-[11px] font-bold ${reached[i] ? 'text-text-primary' : 'text-text-muted'}`}>
          {reached[i] && (i === 2 ? <BadgeCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden /> : <Check className="w-3.5 h-3.5 text-brand-cobalt" aria-hidden />)}
          L{i + 1} {vn ? vi : en}
        </span>
      </li>)}
    </ol>

    {left > 0 && <div className="mt-5">
      <p className="text-sm text-text-primary">
        {bonus
          ? tr(`Còn ${left} mục nữa là +${bonus.profile} lượt đăng dự án/job.`, `${left} more to go for +${bonus.profile} project/job places.`)
          : tr(`Còn ${left} mục để hồ sơ hoàn chỉnh.`, `${left} more to complete your profile.`)}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {lv.l2Missing.map(item => <button key={item} type="button" onClick={() => onGo(item)} className={itemBtn}><Plus className="w-3.5 h-3.5" aria-hidden />{tr(...L2_LABELS[item])}</button>)}
      </div>
    </div>}

    {!lv.kyc && <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      <button type="button" onClick={() => onGo('kyc')} className={itemBtn}><BadgeCheck className="w-3.5 h-3.5" aria-hidden />{tr('Xác minh danh tính', 'Verify your identity')}</button>
      <span className="text-xs text-text-muted">{bonus ? tr(`KYC được duyệt: +${bonus.kyc} lượt và huy hiệu Verified.`, `Approved KYC: +${bonus.kyc} places and a Verified badge.`) : tr('KYC được duyệt: huy hiệu Verified.', 'Approved KYC: a Verified badge.')}</span>
    </div>}

    {lv.suggestions.length > 0 && <div className="mt-5 pt-4 border-t border-border-primary flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="text-xs text-text-muted">{tr('Gợi ý thêm', 'Also worth adding')}</span>
      {lv.suggestions.map(s => <button key={s} type="button" onClick={() => onGo(s)} className="text-xs font-bold text-brand-cobalt underline-offset-4 hover:underline cursor-pointer">{tr(...SUGGESTION_LABELS[s])}</button>)}
    </div>}
  </section>;
}

const NUDGE_KEY = 'prova:profile-nudge-dismissed';
const NUDGE_QUIET_MS = 7 * 24 * 60 * 60 * 1000;
const nudgeListeners = new Set<() => void>();
const subscribeNudge = (fn: () => void) => { nudgeListeners.add(fn); return () => { nudgeListeners.delete(fn); }; };
let dismissedThisVisit = 0; // storage blocked: hiding still lasts until reload
const isQuiet = () => {
  let at = dismissedThisVisit;
  try { at = Number(localStorage.getItem(NUDGE_KEY)) || at; } catch { /* storage blocked */ }
  return Date.now() - at < NUDGE_QUIET_MS;
};

/** One quiet line on the dashboard until the profile reaches L2; hiding it keeps it away for 7 days. */
export function ProfileLevelNudge({ lang, onOpen }: { lang: Lang; onOpen: () => void }) {
  const vn = lang === 'VN';
  const profile = useMyProfile();
  // The server snapshot says "hidden" so the first render matches the server (ADR-027).
  const quiet = useSyncExternalStore(subscribeNudge, isQuiet, () => true);
  if (quiet || !profile.data || profileLevel(profile.data).l2Done) return null;
  const hide = () => {
    dismissedThisVisit = Date.now();
    try { localStorage.setItem(NUDGE_KEY, String(dismissedThisVisit)); } catch { /* kept in memory */ }
    nudgeListeners.forEach(fn => fn());
  };
  return <div className="mb-4 flex items-center gap-3 px-4 py-2.5 rounded-xl border border-border-primary bg-bg-card text-left">
    <p className="flex-1 min-w-0 text-xs text-text-primary">{vn ? 'Hồ sơ đầy đủ giúp client tin bạn hơn và mở thêm lượt đăng dự án/job.' : 'A complete profile earns client trust and more project/job places.'}</p>
    <button type="button" onClick={onOpen} className="shrink-0 text-xs font-extrabold text-brand-cobalt hover:underline underline-offset-4 cursor-pointer">{vn ? 'Hoàn thiện hồ sơ' : 'Complete profile'}</button>
    <button type="button" onClick={hide} aria-label={vn ? 'Ẩn' : 'Hide'} className="shrink-0 p-1 rounded-lg text-text-muted hover:bg-bg-secondary cursor-pointer"><X className="w-3.5 h-3.5" /></button>
  </div>;
}
