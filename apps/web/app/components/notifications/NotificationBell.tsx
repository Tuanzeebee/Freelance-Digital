"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bell } from 'lucide-react';

import {
  notificationTarget,
  notificationText,
  useNotificationMutations,
  useNotificationSocket,
  useNotifications,
  type AppNotification,
} from '../../../lib/notifications';

interface NotificationBellProps {
  lang: 'VN' | 'EN';
  enabled: boolean;
  setUserRole?: (role: 'client' | 'freelancer' | 'admin') => void;
  setActiveSidebar?: (tab: string) => void;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

function relativeTime(iso: string, lang: 'VN' | 'EN'): string {
  const rtf = new Intl.RelativeTimeFormat(lang === 'VN' ? 'vi' : 'en', { numeric: 'auto' });
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.trunc(seconds / size), unit);
  }
  return rtf.format(0, 'second');
}

export default function NotificationBell({ lang, enabled, setUserRole, setActiveSidebar }: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const { data } = useNotifications(enabled);
  const { markRead, markAllRead } = useNotificationMutations();
  useNotificationSocket(enabled);

  const unread = data?.unread_count ?? 0;
  const items = data?.items ?? [];

  const onSelect = (n: AppNotification) => {
    markRead.mutate(n.id);
    const target = notificationTarget(n);
    if (target) {
      if (target.role) setUserRole?.(target.role);
      setActiveSidebar?.(target.tab);
    }
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-xl bg-bg-card hover:bg-bg-secondary border border-border-primary/60 text-text-primary transition-colors cursor-pointer active:scale-90"
        title={lang === 'VN' ? 'Thông báo' : 'Notifications'}
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4 text-text-primary" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 flex items-center justify-center bg-red-500 text-white text-[9px] font-bold rounded-full ring-2 ring-white dark:ring-[#121824]">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className="absolute right-0 mt-2 z-50 w-80 sm:w-92 bg-white dark:bg-[#121824] border border-border-primary/70 rounded-2xl shadow-2xl overflow-hidden p-0"
            >
              <div className="px-4 py-3 border-b border-border-primary/60 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/40">
                <span className="text-xs font-extrabold uppercase tracking-wider text-text-primary font-heading">
                  {lang === 'VN' ? 'Thông báo' : 'Notifications'}
                </span>
                <button
                  type="button"
                  onClick={() => markAllRead.mutate()}
                  disabled={unread === 0}
                  className="text-[11px] font-semibold text-brand-cobalt hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:no-underline"
                >
                  {lang === 'VN' ? 'Đã đọc tất cả' : 'Mark all read'}
                </button>
              </div>

              <div className="divide-y divide-border-primary/40 max-h-80 overflow-y-auto">
                {items.length === 0 ? (
                  <p className="p-6 text-center text-xs text-text-muted">
                    {lang === 'VN' ? 'Chưa có thông báo' : 'No notifications yet'}
                  </p>
                ) : (
                  items.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onSelect(n)}
                      className="w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer flex items-start gap-2"
                    >
                      <span
                        className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.read_at ? 'bg-transparent' : 'bg-brand-cobalt'}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-xs leading-snug line-clamp-2 text-text-primary ${n.read_at ? '' : 'font-bold'}`}>
                          {notificationText(n, lang)}
                        </span>
                        <span className="block mt-1 text-[10px] text-text-muted">{relativeTime(n.created_at, lang)}</span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
