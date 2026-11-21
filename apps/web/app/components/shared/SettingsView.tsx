"use client";

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Sun, Moon, Palette, CheckCircle2, ShieldCheck, Bell, ExternalLink, Compass, Play, Plug } from 'lucide-react';
import { PRIVY_ENABLED } from '@/lib/privy';
import LoginMethodsSection from './LoginMethodsSection';
import DeleteAccountPanel from './DeleteAccountPanel';
import { useSession } from '@/lib/session';
import { toursForRole, type TourRole } from '@/lib/tours';
import { useTour } from '../tour/TourProvider';
import ConnectedAppsPanel from './ConnectedAppsPanel';

interface SettingsViewProps {
  lang: 'VN' | 'EN';
  theme?: 'light' | 'dark';
  setTheme?: (theme: 'light' | 'dark') => void;
  onNavigateToProfile?: () => void;
  /** Workspace role: which product tours to list (ADR-052). */
  role?: TourRole;
  /** Opens a workspace screen before replaying its tour. */
  onOpenScreen?: (screen: string) => void;
}

type SettingsTab = 'appearance' | 'notifications' | 'preferences' | 'guide' | 'apps';

export default function SettingsView({ lang = 'VN', theme = 'light', setTheme, onNavigateToProfile, role, onOpenScreen }: SettingsViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const session = useSession();
  const deleteConfirm = session?.email || session?.username;
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [smartContractAlerts, setSmartContractAlerts] = useState(true);
  const [escrowMilestonePings, setEscrowMilestonePings] = useState(true);

  const handleSelectTheme = (newTheme: 'light' | 'dark') => {
    if (setTheme) {
      setTheme(newTheme);
    } else {
      const root = document.documentElement;
      if (newTheme === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      localStorage.setItem('theme', newTheme);
    }
  };

  const t = {
    VN: {
      settingsHeaderTitle: "Cài đặt hệ thống & Tùy chọn",
      settingsHeaderSubtitle: "Tùy chỉnh giao diện hiển thị, thông báo và trải nghiệm không gian làm việc của bạn.",
      tabAppearance: "Giao diện (Theme)",
      tabNotifications: "Thông báo & Cảnh báo",
      tabPreferences: "Tùy chọn nền tảng",
      
      themeTitle: "Tùy chỉnh Giao diện Nền tảng",
      themeDesc: "Lựa chọn chế độ hiển thị phù hợp với thị giác và môi trường làm việc của bạn.",
      lightTitle: "Chế độ Sáng (Light Mode)",
      lightDesc: "Giao diện nền sáng tối ưu cho không gian làm việc ban ngày với độ tương phản cao, rõ ràng.",
      darkTitle: "Chế độ Tối (Dark Mode)",
      darkDesc: "Giao diện ban đêm giúp dịu mắt, tiết kiệm năng lượng và tăng cường trải nghiệm công nghệ Web3.",
      activeBadge: "Đang áp dụng",
      applyBtn: "Áp dụng chế độ này",
      
      securityNoticeTitle: "Bảo mật 2FA & Xác minh danh tính KYC",
      securityNoticeDesc: "Xác thực 2 lớp (2FA), định danh KYC và Quản lý danh sách Ví Web3 đã được tích hợp tập trung vào trang Hồ sơ của tôi (My Profile) để bạn quản lý thuận tiện và đồng bộ.",
      goToProfileBtn: "Mở Hồ sơ của tôi",

      notifTitle: "Cài đặt Thông báo & Smart Contract Alerts",
      notifDesc: "Quản lý cách nền tảng gửi thông báo giao dịch Escrow, tiến độ milestone và tin nhắn quan trọng.",
      notifEmail: "Thông báo qua Email",
      notifEmailDesc: "Nhận tóm tắt về trạng thái milestone và thanh toán hợp đồng.",
      notifContract: "Cảnh báo Smart Contract On-Chain",
      notifContractDesc: "Thông báo tức thì khi tiền ký quỹ Escrow được nạp hoặc giải ngân trên Avalanche.",
      notifMilestone: "Cập nhật tiến độ dự án",
      notifMilestoneDesc: "Nhận thông báo khi khách hàng hoặc freelancer hoàn tất mốc kiểm thử."
    },
    EN: {
      settingsHeaderTitle: "System Settings & Preferences",
      settingsHeaderSubtitle: "Customize your theme display, alert notifications, and workspace environment.",
      tabAppearance: "Theme & Display",
      tabNotifications: "Notifications & Alerts",
      tabPreferences: "Workspace Preferences",
      
      themeTitle: "Platform Appearance Settings",
      themeDesc: "Select your preferred visual style and display theme for your workspace.",
      lightTitle: "Light Theme",
      lightDesc: "Optimized for bright daylight environments with crisp contrast and readability.",
      darkTitle: "Dark Theme",
      darkDesc: "Deep neutral dark palette designed for low-light focus and immersive Web3 experience.",
      activeBadge: "Currently Active",
      applyBtn: "Apply This Theme",

      securityNoticeTitle: "Security 2FA & Identity KYC Management",
      securityNoticeDesc: "Two-factor authentication (2FA), Identity KYC verification, and Multi-wallet connections are now unified inside your dedicated My Profile tab for streamlined control.",
      goToProfileBtn: "Go to My Profile",

      notifTitle: "Notification & Smart Contract Alert Settings",
      notifDesc: "Configure real-time notifications for Escrow events, project milestones, and contract updates.",
      notifEmail: "Email Notifications",
      notifEmailDesc: "Receive email summaries of milestone updates and payment releases.",
      notifContract: "On-Chain Smart Contract Alerts",
      notifContractDesc: "Instant notification when funds are locked or disbursed in Avalanche Escrow.",
      notifMilestone: "Milestone & Task Progress",
      notifMilestoneDesc: "Real-time updates when deliverables are submitted or accepted."
    }
  }[lang];

  return (
    <div className="space-y-6 text-left max-w-4xl">
      {/* ---------------- NOTICE BANNER: 2FA & KYC MOVED TO PROFILE ---------------- */}
      <div className="bg-gradient-to-r from-brand-cobalt/5 via-purple-500/5 to-transparent border border-brand-cobalt/20 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-9 h-9 rounded-xl bg-brand-cobalt/10 text-brand-cobalt flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-text-primary flex items-center gap-2">
              <span>{t.securityNoticeTitle}</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                ✓ Live on Profile
              </span>
            </h4>
            <p className="text-xs text-text-muted mt-0.5 leading-relaxed max-w-2xl">
              {t.securityNoticeDesc}
            </p>
          </div>
        </div>

        {onNavigateToProfile && (
          <button
            type="button"
            onClick={onNavigateToProfile}
            className="px-4 py-2 rounded-xl bg-brand-cobalt hover:bg-brand-cobalt/90 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 shrink-0 cursor-pointer transition-all active:scale-95"
          >
            <span>{t.goToProfileBtn}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {PRIVY_ENABLED && <LoginMethodsSection lang={lang} />}

      {/* ---------------- SETTINGS HORIZONTAL NAVIGATION ---------------- */}
      <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121824] p-1.5 rounded-2xl gap-1 max-w-lg shadow-[0_2px_8px_rgba(0,0,0,0.01)]">
        {/* Tab Appearance / Theme */}
        <button
          id="btn-settings-tab-appearance"
          onClick={() => setActiveTab('appearance')}
          className={`flex-1 min-w-[130px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${
            activeTab === 'appearance'
              ? 'bg-brand-cobalt text-white shadow-sm shadow-[#0052FF]/10'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <Palette className="w-4 h-4" />
          <span>{t.tabAppearance}</span>
        </button>

        {/* Tab Notifications */}
        <button
          onClick={() => setActiveTab('notifications')}
          className={`flex-1 min-w-[130px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${
            activeTab === 'notifications'
              ? 'bg-brand-cobalt text-white shadow-sm shadow-[#0052FF]/10'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>{t.tabNotifications}</span>
        </button>

        {role && (
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`flex-1 min-w-[130px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${
              activeTab === 'guide'
                ? 'bg-brand-cobalt text-white shadow-sm shadow-[#0052FF]/10'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
            }`}
          >
            <Compass className="w-4 h-4" />
            <span>{lang === 'VN' ? 'Hướng dẫn sử dụng' : 'Product tours'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('apps')}
          className={`flex-1 min-w-[130px] py-2.5 px-3.5 rounded-xl text-xs font-extrabold tracking-tight whitespace-nowrap flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer ${
            activeTab === 'apps'
              ? 'bg-brand-cobalt text-white shadow-sm shadow-[#0052FF]/10'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <Plug className="w-4 h-4" />
          <span>{lang === 'VN' ? 'Ứng dụng đã kết nối' : 'Connected apps'}</span>
        </button>
      </div>

      {/* ---------------- RENDER TAB CONTAINER WITH ANIMATION ---------------- */}
      <div className="pt-2">
        {/* TAB 1: APPEARANCE & THEME */}
        {activeTab === 'appearance' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="bg-white dark:bg-[#121824] border border-border-primary/60 rounded-3xl p-6 sm:p-8 max-w-3xl shadow-sm text-left"
          >
            <div className="mb-6">
              <span className="text-xs font-bold text-brand-cobalt uppercase tracking-wider block mb-1">
                Display Preferences
              </span>
              <h3 className="text-xl font-extrabold text-text-primary font-heading">
                {t.themeTitle}
              </h3>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                {t.themeDesc}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-6">
              {/* Light Mode Card */}
              <button
                id="btn-settings-choose-light"
                type="button"
                onClick={() => handleSelectTheme('light')}
                className={`flex flex-col p-5 rounded-2xl border-2 transition-all cursor-pointer text-left relative group ${
                  theme === 'light'
                    ? 'border-brand-cobalt bg-brand-cobalt/[0.04] shadow-md shadow-brand-cobalt/5'
                    : 'border-border-primary bg-bg-secondary/40 hover:border-border-primary hover:bg-bg-secondary'
                }`}
              >
                {theme === 'light' && (
                  <span className="absolute top-4 right-4 inline-flex items-center gap-1 text-[10px] font-extrabold text-brand-cobalt bg-brand-cobalt/10 px-2 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3 h-3" />
                    {t.activeBadge}
                  </span>
                )}
                
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center mb-4">
                  <Sun className="w-5 h-5" />
                </div>
                
                <h4 className="text-sm font-bold text-text-primary mb-1">
                  {t.lightTitle}
                </h4>
                <p className="text-xs text-text-muted leading-relaxed">
                  {t.lightDesc}
                </p>

                <div className="mt-4 pt-3 border-t border-border-primary/40 flex items-center justify-between w-full">
                  <span className="text-[11px] font-mono text-text-muted">theme = &apos;light&apos;</span>
                  <span className={`text-xs font-bold ${theme === 'light' ? 'text-brand-cobalt' : 'text-text-muted group-hover:text-text-primary'}`}>
                    {theme === 'light' ? '✓ Selected' : t.applyBtn}
                  </span>
                </div>
              </button>

              {/* Dark Mode Card */}
              <button
                id="btn-settings-choose-dark"
                type="button"
                onClick={() => handleSelectTheme('dark')}
                className={`flex flex-col p-5 rounded-2xl border-2 transition-all cursor-pointer text-left relative group ${
                  theme === 'dark'
                    ? 'border-brand-cobalt bg-brand-cobalt/[0.08] shadow-md shadow-brand-cobalt/10'
                    : 'border-border-primary bg-bg-secondary/40 hover:border-border-primary hover:bg-bg-secondary'
                }`}
              >
                {theme === 'dark' && (
                  <span className="absolute top-4 right-4 inline-flex items-center gap-1 text-[10px] font-extrabold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3 h-3" />
                    {t.activeBadge}
                  </span>
                )}

                <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center mb-4">
                  <Moon className="w-5 h-5" />
                </div>

                <h4 className="text-sm font-bold text-text-primary mb-1">
                  {t.darkTitle}
                </h4>
                <p className="text-xs text-text-muted leading-relaxed">
                  {t.darkDesc}
                </p>

                <div className="mt-4 pt-3 border-t border-border-primary/40 flex items-center justify-between w-full">
                  <span className="text-[11px] font-mono text-text-muted">theme = &apos;dark&apos;</span>
                  <span className={`text-xs font-bold ${theme === 'dark' ? 'text-brand-cobalt dark:text-blue-400' : 'text-text-muted group-hover:text-text-primary'}`}>
                    {theme === 'dark' ? '✓ Selected' : t.applyBtn}
                  </span>
                </div>
              </button>
            </div>

            <div className="p-4 rounded-xl bg-bg-secondary/60 border border-border-primary/40 flex items-center justify-between">
              <span className="text-xs font-medium text-text-muted">
                {lang === 'VN' ? 'Cấu hình giao diện sẽ được tự động lưu trên trình duyệt của bạn.' : 'Theme preference is automatically persisted across your browser sessions.'}
              </span>
              <button
                type="button"
                onClick={() => handleSelectTheme(theme === 'light' ? 'dark' : 'light')}
                className="px-3.5 py-1.5 bg-brand-cobalt text-white text-xs font-bold rounded-lg hover:bg-[#0042D0] transition-colors cursor-pointer shrink-0"
              >
                {lang === 'VN' ? 'Đổi qua lại nhanh' : 'Quick Toggle'}
              </button>
            </div>
          </motion.div>
        )}

        {activeTab === 'guide' && role && <ToursPanel lang={lang} role={role} onOpenScreen={onOpenScreen} />}
        {activeTab === 'apps' && <ConnectedAppsPanel lang={lang} />}

        {/* TAB 2: NOTIFICATIONS */}
        {activeTab === 'notifications' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="bg-white dark:bg-[#121824] border border-border-primary/60 rounded-3xl p-6 sm:p-8 max-w-3xl shadow-sm text-left"
          >
            <div className="mb-6">
              <span className="text-xs font-bold text-brand-cobalt uppercase tracking-wider block mb-1">
                Real-Time Communication
              </span>
              <h3 className="text-xl font-extrabold text-text-primary font-heading">
                {t.notifTitle}
              </h3>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                {t.notifDesc}
              </p>
            </div>

            <div className="space-y-4">
              {/* Notification Item 1 */}
              <div className="p-4 rounded-2xl bg-bg-secondary/40 border border-border-primary/60 flex items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold text-text-primary">{t.notifEmail}</h4>
                  <p className="text-[11px] text-text-muted mt-0.5">{t.notifEmailDesc}</p>
                </div>
                <input 
                  type="checkbox"
                  checked={emailNotifications}
                  onChange={(e) => setEmailNotifications(e.target.checked)}
                  className="w-4 h-4 text-brand-cobalt rounded cursor-pointer accent-brand-cobalt"
                />
              </div>

              {/* Notification Item 2 */}
              <div className="p-4 rounded-2xl bg-bg-secondary/40 border border-border-primary/60 flex items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold text-text-primary">{t.notifContract}</h4>
                  <p className="text-[11px] text-text-muted mt-0.5">{t.notifContractDesc}</p>
                </div>
                <input 
                  type="checkbox"
                  checked={smartContractAlerts}
                  onChange={(e) => setSmartContractAlerts(e.target.checked)}
                  className="w-4 h-4 text-brand-cobalt rounded cursor-pointer accent-brand-cobalt"
                />
              </div>

              {/* Notification Item 3 */}
              <div className="p-4 rounded-2xl bg-bg-secondary/40 border border-border-primary/60 flex items-center justify-between gap-4">
                <div>
                  <h4 className="text-xs font-bold text-text-primary">{t.notifMilestone}</h4>
                  <p className="text-[11px] text-text-muted mt-0.5">{t.notifMilestoneDesc}</p>
                </div>
                <input 
                  type="checkbox"
                  checked={escrowMilestonePings}
                  onChange={(e) => setEscrowMilestonePings(e.target.checked)}
                  className="w-4 h-4 text-brand-cobalt rounded cursor-pointer accent-brand-cobalt"
                />
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {deleteConfirm && <DeleteAccountPanel lang={lang} confirmValue={deleteConfirm} />}
    </div>
  );
}

/** Every product tour for the role, each replayable (ADR-052). */
function ToursPanel({ lang, role, onOpenScreen }: { lang: 'VN' | 'EN'; role: TourRole; onOpenScreen?: (screen: string) => void }) {
  const vn = lang === 'VN';
  const L = vn ? 0 : 1;
  const { start } = useTour();
  const seen = useSession()?.toursSeen ?? [];
  return (
    <section className="bg-white dark:bg-[#121824] border border-border-primary/60 rounded-3xl p-6 sm:p-8 max-w-3xl shadow-sm text-left">
      <h3 className="text-xl font-extrabold text-text-primary font-heading">{vn ? 'Hướng dẫn sử dụng' : 'Product tours'}</h3>
      <p className="mt-1 text-sm text-text-muted">
        {vn ? 'Xem lại cách dùng từng phần của workspace. Dấu ? trên thanh trên cùng mở hướng dẫn của trang đang xem.'
          : 'Replay how each part of the workspace works. The ? in the top bar opens the guide for the page you are on.'}
      </p>
      <ul className="mt-6 divide-y divide-border-primary/60">
        {toursForRole(role).map((tour) => (
          <li key={tour.id} className="flex items-center gap-4 py-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-text-primary">{tour.title[L]}</p>
              <p className="text-xs text-text-muted">
                {tour.steps.length} {vn ? 'bước' : 'steps'}
                {seen.includes(tour.id) && <span className="ml-2 text-emerald-600 dark:text-emerald-400">{vn ? 'Đã xem' : 'Seen'}</span>}
              </p>
            </div>
            <button
              type="button"
              onClick={() => { if (tour.screens[0]) onOpenScreen?.(tour.screens[0]); start(tour.id); }}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl text-xs font-semibold bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-[#0A2540] dark:text-slate-100 hover:border-slate-300 dark:hover:border-white/20 cursor-pointer focus-visible:outline-2 focus-visible:outline-brand-cobalt"
            >
              <Play className="w-3.5 h-3.5" />
              {vn ? 'Xem lại' : 'Replay'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
