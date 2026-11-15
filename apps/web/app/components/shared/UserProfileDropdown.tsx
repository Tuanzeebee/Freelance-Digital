'use client';
import React, { useState } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ChevronDown, CheckCircle2, Sparkles, ArrowRight, LogOut } from 'lucide-react';
import { isAdmin, useSession } from '@/lib/session';
import { initialsOf, useMyProfile } from '@/lib/profile';
import { dashboardHref, requestOpen } from '@/lib/nav';
import { planLabel, useBillingMe } from '@/lib/billing';

type Role = 'client' | 'freelancer' | 'admin';
interface Props {
  lang: 'VN' | 'EN';
  userRole?: Role;
  currentUser?: { fullName: string; email: string; role?: string } | null;
  onNavigate?: (tab: string) => void;
  onLogout?: () => void;
  /** Workspace header: show the Client/Freelancer switch (it opens the role's home through requestOpen). */
  roleSwitch?: boolean;
}
export default function UserProfileDropdown({
  lang, userRole: selectedRole, currentUser, onNavigate, onLogout, roleSwitch,
}: Props) {
  const session = useSession();
  const sessionRole: Role = isAdmin(session) ? 'admin'
    : session?.roles?.some(r => r === 'FREELANCER' || r === 'BOTH') ? 'freelancer' : 'client';
  const fallbackRole = currentUser?.role === 'freelancer' || currentUser?.role === 'admin' ? currentUser.role : 'client';
  const userRole = selectedRole ?? (session ? sessionRole : fallbackRole);
  const ownProfile = useMyProfile();
  const plan = useBillingMe().data?.plan;
  const avatarUrl = session?.avatarUrl;
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const openMenuLink = (event: React.MouseEvent<HTMLAnchorElement>, tab: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!onNavigate) return;
    event.preventDefault();
    onNavigate(tab);
    setIsProfileMenuOpen(false);
  };
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const getUserDisplayName = () => session?.displayName || session?.username || currentUser?.fullName || (lang === 'VN' ? 'Tài khoản' : 'Account');
  const getUserInitial = () => initialsOf(getUserDisplayName());
  const getUserEmail = () => session ? (session.email || session.wallet || session.wallets?.[0] || '') : currentUser?.email || '';
 return (
          <div className="relative pl-1">
            <button
              type="button"
              aria-label={lang === 'VN' ? 'Menu tài khoản' : 'Account menu'}
              aria-expanded={isProfileMenuOpen}
              onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
              className="flex items-center gap-2 p-1.5 sm:px-3 sm:py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-blue-500/10 border border-border-primary/60 hover:border-brand-cobalt/30 transition-all cursor-pointer active:scale-95"
            >
              <div className="w-7 h-7 shrink-0 overflow-hidden rounded-lg bg-gradient-to-tr from-brand-cobalt to-[#0042D0] text-white flex items-center justify-center text-xs font-extrabold shadow-sm">
                {avatarUrl && failedAvatar !== avatarUrl ? <Image key={avatarUrl} src={avatarUrl} alt={lang === 'VN' ? 'Ảnh đại diện của bạn' : 'Your profile photo'} width={28} height={28} unoptimized className="w-full h-full object-cover" onError={() => setFailedAvatar(avatarUrl)} /> : getUserInitial()}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="text-xs font-bold text-text-primary leading-tight max-w-[110px] truncate">
                  {getUserDisplayName()}
                </span>
                <span className="text-[10px] font-semibold text-text-muted capitalize leading-none">
                  {userRole}
                </span>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-text-muted transition-transform duration-200 hidden sm:block ${isProfileMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {isProfileMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsProfileMenuOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    className="absolute right-0 mt-2 z-50 w-64 bg-white dark:bg-[#121824] border border-border-primary/70 rounded-2xl shadow-2xl overflow-hidden p-2 text-left"
                  >
                    {/* User Info Header */}
                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl mb-2">
                      <p className="text-xs font-extrabold text-text-primary truncate">{getUserDisplayName()}</p>
                      <p className="text-[11px] text-text-muted truncate mt-0.5">{getUserEmail()}</p>
                      <div className="mt-2 flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded text-[9px] font-extrabold uppercase bg-brand-cobalt text-white">
                          {userRole}
                        </span>
                        {plan && (
                          <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${plan === 'free' ? 'bg-slate-200 dark:bg-slate-800 text-text-muted' : 'bg-[#0A2540] text-white dark:bg-white dark:text-[#0A2540]'}`}>
                            {planLabel(lang, plan)}
                          </span>
                        )}
                        {ownProfile.data?.kyc_status === 'approved' && <a href={dashboardHref('profile',userRole)} onClick={e=>openMenuLink(e,'profile')} className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> KYC Verified</a>}
                      </div>
                    </div>

                    {/* Workspace role switch (moved here from the sidebar) */}
                    {roleSwitch && (
                      <div className="px-2 py-1.5">
                        <p id="workspace-role-label" className="text-[11px] font-bold text-text-muted mb-1.5">
                          {lang === 'VN' ? 'Đổi vai trò làm việc' : 'Switch workspace'}
                        </p>
                        <div role="radiogroup" aria-labelledby="workspace-role-label" className="grid grid-cols-2 gap-2">
                          {([
                            ['client', 'spending', 'Client', lang === 'VN' ? 'Thuê freelancer, mua tài sản' : 'Hire and buy'],
                            ['freelancer', 'job-recommendations', 'Freelancer', lang === 'VN' ? 'Nhận việc, bán tài sản' : 'Work and sell'],
                          ] as const).map(([role, tab, label, hint]) => {
                            const on = userRole === role;
                            return (
                              <button
                                key={role}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => {
                                  if (!on) requestOpen({ role, tab });
                                  setIsProfileMenuOpen(false);
                                }}
                                className={`relative aspect-square flex flex-col justify-end p-3 rounded-lg border text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cobalt ${on
                                  ? 'border-brand-cobalt bg-brand-cobalt/[0.06] dark:bg-brand-cobalt/15'
                                  : 'border-border-primary/70 bg-white dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-600'}`}
                              >
                                <span aria-hidden="true" className={`absolute top-2.5 right-2.5 w-4 h-4 rounded-[4px] border flex items-center justify-center ${on ? 'bg-brand-cobalt border-brand-cobalt text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                                  {on && <Check className="w-3 h-3" strokeWidth={3} />}
                                </span>
                                <span className={`text-[13px] font-extrabold leading-tight ${on ? 'text-brand-cobalt' : 'text-text-primary'}`}>{label}</span>
                                <span className="mt-1 text-[10.5px] font-semibold leading-snug text-text-muted">{hint}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="my-1.5 h-[1px] bg-border-primary/50" />

                    {/* Navigation shortcuts inside Dashboard */}
                    <div className="space-y-0.5">
                      <a href={dashboardHref('profile',userRole)}
                        onClick={event => openMenuLink(event, 'profile')}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>{lang === 'VN' ? 'Hồ sơ cá nhân' : 'My Profile'}</span>
                        <Sparkles className="w-3.5 h-3.5 text-brand-cobalt" />
                      </a>
                      <a href={dashboardHref('wallet',userRole)}
                        onClick={event => openMenuLink(event, 'wallet')}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <span>{lang === 'VN' ? 'Ví & Doanh thu' : 'Wallet & Earnings'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </a>
                      <a href={dashboardHref('billing',userRole)}
                        onClick={event => openMenuLink(event, 'billing')}
                        className="w-full flex items-center px-3 py-2 rounded-xl text-xs font-bold text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {lang === 'VN' ? 'Gói & AI Credit' : 'Plan & AI Credits'}
                      </a>
                      <a href={dashboardHref('settings',userRole)}
                        onClick={event => openMenuLink(event, 'settings')}
                        className="w-full flex items-center px-3 py-2 rounded-xl text-xs font-bold text-text-primary hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {lang === 'VN' ? 'Cài đặt tài khoản' : 'Account Settings'}
                      </a>
                    </div>

                    <div className="my-1.5 h-[1px] bg-border-primary/50" />

                    {/* Logout Button */}
                    <button
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onLogout?.();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{lang === 'VN' ? 'Đăng xuất an toàn' : 'Sign Out Securely'}</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
 );
}
