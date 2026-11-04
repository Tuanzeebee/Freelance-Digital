'use client';
import React, { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { CornerDownLeft, Search, type LucideIcon } from 'lucide-react';

import { useUserSearch } from '../../../lib/adminQuery';
import { useDialogFocus } from '../../../lib/useDialogFocus';
import { t, type Lang } from '../marketplace/ui';

interface CommandPaletteProps {
  lang: Lang;
  screens: { id: string; label: string; icon: LucideIcon }[];
  onClose: () => void;
  onScreen: (id: string) => void;
  onUser: (id: string) => void;
}

type Option = { key: string; run: () => void };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase();

/** Ctrl/⌘+K: find an account (email, username, name or id) or jump to an admin screen. Mount it only while open. */
export default function CommandPalette({ lang, screens, onClose, onScreen, onUser }: CommandPaletteProps) {
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  useDialogFocus(panel, onClose);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const id = setTimeout(() => setQuery(text), 200);
    return () => clearTimeout(id);
  }, [text]);

  const { hits, searching, error } = useUserSearch(query);
  const needle = text.trim().toLowerCase();
  const matches = screens.filter((s) => !needle || s.label.toLowerCase().includes(needle));
  const options: Option[] = [
    ...hits.map((u) => ({ key: `u:${u.id}`, run: () => { onUser(u.id); onClose(); } })),
    ...matches.map((s) => ({ key: `s:${s.id}`, run: () => { onScreen(s.id); onClose(); } })),
  ];
  const current = Math.min(active, Math.max(options.length - 1, 0));
  const optionId = (i: number) => `${listId}-${i}`;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!options.length) return;
      const next = (current + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      setActive(next);
      document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && options[current]) {
      e.preventDefault();
      options[current].run();
    }
  };

  const row = (i: number, children: React.ReactNode) => (
    <li
      key={options[i].key}
      id={optionId(i)}
      role="option"
      aria-selected={i === current}
      onMouseMove={() => setActive(i)}
      onClick={options[i].run}
      className={`flex items-center gap-3 px-3 h-11 rounded-xl cursor-pointer ${i === current ? 'bg-adm-accent-soft text-adm-ink' : 'text-adm-ink'}`}
    >
      {children}
      {i === current && <CornerDownLeft className="w-3.5 h-3.5 ml-auto text-adm-muted shrink-0" aria-hidden />}
    </li>
  );
  const heading = (label: string) => <li role="presentation" className="px-3 pt-3 pb-1.5 text-[11px] font-semibold text-adm-muted">{label}</li>;

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center px-4 pt-[12vh]" data-admin>
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-slate-950/45"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'Tìm nhanh', 'Quick find')}
        initial={{ opacity: 0, y: -8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -4, scale: 0.99 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-[640px] rounded-2xl border border-adm-line bg-adm-surface text-adm-ink shadow-[0_24px_64px_-20px_rgba(2,8,23,0.5)] overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 h-14 border-b border-adm-line">
          <Search className="w-4 h-4 text-adm-muted shrink-0" aria-hidden />
          <input
            ref={input}
            value={text}
            onChange={(e) => { setText(e.target.value); setActive(0); }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={options.length ? optionId(current) : undefined}
            aria-label={t(lang, 'Tìm user theo email, username, tên hoặc id; hoặc tên màn', 'Find a user by email, username, name or id, or a screen')}
            placeholder={t(lang, 'Email, username, tên hoặc id của user…', 'Email, username, name or user id…')}
            className="flex-1 h-full bg-transparent text-[15px] placeholder:text-adm-muted outline-none"
          />
          <button type="button" onClick={onClose} className="px-1.5 py-0.5 rounded-md border border-adm-line font-mono text-[11px] text-adm-muted cursor-pointer">
            Esc
          </button>
        </div>

        <ul id={listId} role="listbox" aria-label={t(lang, 'Kết quả', 'Results')} className="max-h-[min(420px,60vh)] overflow-y-auto p-2">
          {query.trim().length >= 2 && heading(t(lang, 'Người dùng', 'Users'))}
          {searching && hits.length === 0 && [0, 1].map((i) => (
            <li key={`sk${i}`} role="presentation" aria-hidden className="flex items-center gap-3 px-3 h-11">
              <span className="w-7 h-7 rounded-full bg-adm-raised motion-safe:animate-pulse" />
              <span className="h-3 w-40 rounded bg-adm-raised motion-safe:animate-pulse" />
            </li>
          ))}
          {!!error && <li role="presentation" className="px-3 py-2 text-[13px] text-rose-600 dark:text-rose-400">{t(lang, 'Không tìm được user, thử lại sau.', 'User search failed, try again.')}</li>}
          {!searching && !error && query.trim().length >= 2 && hits.length === 0 && (
            <li role="presentation" className="px-3 py-2 text-[13px] text-adm-muted">{t(lang, `Không có user khớp “${query.trim()}”.`, `No user matches “${query.trim()}”.`)}</li>
          )}
          {hits.map((u, i) => row(i, (
            <>
              <span aria-hidden className="grid place-items-center w-7 h-7 rounded-full bg-adm-accent-soft text-adm-accent-ink text-[11px] font-bold shrink-0">{initials(u.name) || '?'}</span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold truncate">{u.name}</span>
                <span className="block text-[12px] text-adm-muted truncate">{u.email}</span>
              </span>
              {u.banned && <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[11px] font-semibold shrink-0">{t(lang, 'Bị khoá', 'Banned')}</span>}
              <span className="ml-auto font-mono text-[11px] text-adm-muted shrink-0">{u.id.slice(0, 8)}</span>
            </>
          )))}
          {matches.length > 0 && heading(t(lang, 'Chuyển tới', 'Go to'))}
          {matches.map((s, j) => {
            const Icon = s.icon;
            return row(hits.length + j, (
              <>
                <Icon className="w-4 h-4 text-adm-muted shrink-0" aria-hidden />
                <span className="text-[13px] font-semibold">{s.label}</span>
              </>
            ));
          })}
        </ul>
      </motion.div>
    </div>
  );
}
