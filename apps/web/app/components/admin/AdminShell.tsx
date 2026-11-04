'use client';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { ChevronRight, PanelLeftClose, PanelLeftOpen, Search, type LucideIcon } from 'lucide-react';

import { shortAddress } from '../../../lib/format';
import { CopyValue, WalletAvatar, t, type Lang } from '../marketplace/ui';

export interface AdminNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Work waiting behind this tab; hidden when 0 or unknown. */
  count?: number | null;
  /** rose = something is overdue there. */
  tone?: 'amber' | 'rose';
}
export interface AdminNavGroup { title: string; items: AdminNavItem[] }

interface AdminShellProps {
  lang: Lang;
  /** data-workspace-page, e.g. "admin/admin-dashboard". */
  page: string;
  breadcrumb: string;
  roleLabel: string;
  groups: AdminNavGroup[];
  mobileTabs: AdminNavItem[];
  isActive: (id: string) => boolean;
  onSelect: (id: string) => void;
  onOpenPalette: () => void;
  /** The signed-in admin's wallet, if any. */
  wallet?: string;
  children: React.ReactNode;
}

const RAIL_KEY = 'prova_admin_rail';
const railListeners = new Set<() => void>();
const noop = () => () => {};
function subscribeRail(l: () => void) {
  railListeners.add(l);
  return () => railListeners.delete(l);
}
function readRail() {
  try {
    return localStorage.getItem(RAIL_KEY) === '1';
  } catch {
    return false; // storage blocked: start expanded
  }
}
function writeRail(on: boolean) {
  try {
    localStorage.setItem(RAIL_KEY, on ? '1' : '0');
  } catch {
    // storage blocked: the sidebar stays as it is
  }
  railListeners.forEach((l) => l());
}
const COUNT_TONE = {
  amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};
const DOT_TONE = { amber: 'bg-amber-500', rose: 'bg-rose-500' };
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent focus-visible:ring-offset-2 focus-visible:ring-offset-adm-surface';

function NavButton({ item, active, rail, onSelect }: { item: AdminNavItem; active: boolean; rail: boolean; onSelect: (id: string) => void }) {
  const Icon = item.icon;
  const count = item.count ? item.count : 0;
  const tone = item.tone ?? 'amber';
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      aria-current={active ? 'page' : undefined}
      aria-label={rail ? (count ? `${item.label} (${count})` : item.label) : undefined}
      title={rail ? item.label : undefined}
      className={`group relative w-full flex items-center gap-3 h-10 rounded-xl text-[13px] font-semibold cursor-pointer transition-colors duration-150 ${rail ? 'justify-center px-0' : 'px-3'} ${
        active ? 'text-adm-accent-ink' : 'text-adm-muted hover:text-adm-ink hover:bg-adm-raised'
      } ${focusRing}`}
    >
      {active && (
        <motion.span
          layoutId="adm-nav-active"
          aria-hidden
          className="absolute inset-0 rounded-xl bg-adm-accent-soft"
          transition={{ type: 'spring', stiffness: 520, damping: 42 }}
        />
      )}
      <span className="relative">
        <Icon className="w-4 h-4" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
        {rail && count > 0 && <span aria-hidden className={`absolute -top-1 -right-1.5 w-2 h-2 rounded-full ring-2 ring-adm-surface ${DOT_TONE[tone]}`} />}
      </span>
      {!rail && <span className="relative flex-1 text-left truncate">{item.label}</span>}
      {!rail && count > 0 && (
        <span className={`relative min-w-6 px-1.5 py-0.5 rounded-md font-mono text-[11px] font-semibold text-center ${COUNT_TONE[tone]}`}>
          {count > 999 ? '999+' : count}
        </span>
      )}
    </button>
  );
}

/** Prova Admin frame: collapsible sidebar with live work counts, a sub-header with the command palette and the admin's wallet. */
export default function AdminShell(p: AdminShellProps) {
  // localStorage and the platform are client-only: the server snapshot keeps the first paint identical (ADR-027).
  const rail = useSyncExternalStore(subscribeRail, () => readRail(), () => false);
  const shortcut = useSyncExternalStore(noop, () => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'), () => 'Ctrl K');
  const toggleRail = () => writeRail(!rail);

  // Ctrl/⌘+K opens the palette; caught on document so the header's own Ctrl+K (on window) does not also fire.
  const openRef = useRef(p.onOpenPalette);
  useEffect(() => {
    openRef.current = p.onOpenPalette;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        openRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const onOpenPalette = () => p.onOpenPalette();

  // Reduced motion: motion drops transform animations (sliding indicators, the drawer) and keeps fades.
  return (
    <MotionConfig reducedMotion="user">
      <div data-admin data-workspace-page={p.page} data-workspace-surface="canvas" className="flex w-full min-h-screen bg-adm-canvas text-adm-ink">
        <aside
          data-workspace-surface="nav"
          className={`hidden lg:block shrink-0 bg-adm-surface border-r border-adm-line transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${rail ? 'w-[72px]' : 'w-[272px]'}`}
        >
          <div className="sticky top-16 flex flex-col max-h-[calc(100dvh-4rem)] overflow-y-auto overflow-x-hidden">
            <div className={`flex items-center h-14 border-b border-adm-line ${rail ? 'justify-center' : 'justify-between pl-5 pr-3'}`}>
              {!rail && <span className="text-[13px] font-bold tracking-[-0.01em]">Prova Admin</span>}
              <button
                type="button"
                onClick={toggleRail}
                aria-label={rail ? t(p.lang, 'Mở rộng thanh bên', 'Expand sidebar') : t(p.lang, 'Thu gọn thanh bên', 'Collapse sidebar')}
                aria-expanded={!rail}
                className={`grid place-items-center w-8 h-8 rounded-lg text-adm-muted hover:text-adm-ink hover:bg-adm-raised cursor-pointer ${focusRing}`}
              >
                {rail ? <PanelLeftOpen className="w-4 h-4" aria-hidden /> : <PanelLeftClose className="w-4 h-4" aria-hidden />}
              </button>
            </div>
  
            <nav aria-label="Prova Admin" className="flex-1 px-3 py-4 space-y-5">
              {p.groups.map((g, gi) => (
                <div key={g.title} className="space-y-0.5">
                  {rail
                    ? gi > 0 && <div aria-hidden className="mx-3 mb-2 h-px bg-adm-line" />
                    : <p className="px-3 pb-1.5 text-[11px] font-semibold text-adm-muted">{g.title}</p>}
                  {g.items.map((item) => (
                    <NavButton key={item.id} item={item} active={p.isActive(item.id)} rail={rail} onSelect={p.onSelect} />
                  ))}
                </div>
              ))}
            </nav>
          </div>
        </aside>
  
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile: palette + scrolling tabs. */}
          <div data-workspace-surface="nav" className="lg:hidden bg-adm-surface border-b border-adm-line px-4 py-2.5 space-y-2.5">
            <button
              type="button"
              onClick={onOpenPalette}
              className={`w-full flex items-center gap-2 h-10 px-3 rounded-xl border border-adm-line bg-adm-raised text-[13px] text-adm-muted cursor-pointer ${focusRing}`}
            >
              <Search className="w-4 h-4" aria-hidden />
              {t(p.lang, 'Tìm user hoặc chuyển màn', 'Find a user or jump to a screen')}
            </button>
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              {p.mobileTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => p.onSelect(item.id)}
                  aria-current={p.isActive(item.id) ? 'page' : undefined}
                  className={`shrink-0 h-8 px-3 rounded-lg text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                    p.isActive(item.id) ? 'bg-adm-accent-soft text-adm-accent-ink' : 'bg-adm-raised text-adm-muted'
                  } ${focusRing}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
  
          <div className="hidden lg:flex items-center gap-4 h-14 px-8 bg-adm-surface border-b border-adm-line">
            <nav aria-label={t(p.lang, 'Vị trí', 'Breadcrumb')} className="flex items-center gap-1.5 text-[13px] text-adm-muted min-w-0 whitespace-nowrap">
              <span>Prova Admin</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden />
              <span className="font-bold text-adm-ink truncate">{p.breadcrumb}</span>
            </nav>
            <span className="shrink-0 px-2 py-0.5 rounded-md border border-adm-line font-mono text-[11px] text-adm-muted">{p.roleLabel}</span>
            <div className="flex-1" />
            <button
              type="button"
              onClick={onOpenPalette}
              className={`group shrink-0 flex items-center gap-2 xl:w-72 h-9 pl-3 pr-1.5 whitespace-nowrap rounded-xl border border-adm-line bg-adm-raised text-[13px] text-adm-muted hover:border-adm-line-strong cursor-pointer transition-colors ${focusRing}`}
            >
              <Search className="w-4 h-4" aria-hidden />
              <span className="flex-1 text-left">{t(p.lang, 'Tìm user hoặc chuyển màn', 'Find a user or jump')}</span>
              <kbd className="px-1.5 py-0.5 rounded-md border border-adm-line bg-adm-surface font-mono text-[11px]">{shortcut}</kbd>
            </button>
            {p.wallet && (
              <div className="hidden xl:flex shrink-0 items-center gap-2 h-9 pl-1.5 pr-3 rounded-xl border border-adm-line whitespace-nowrap">
                <WalletAvatar address={p.wallet} size={22} />
                <CopyValue value={p.wallet} display={shortAddress(p.wallet)} lang={p.lang} />
                <span
                  title={t(p.lang, 'Ví crypto chỉ chạy demo trên Avalanche Fuji (ADR-011)', 'The crypto wallet rail is a demo on Avalanche Fuji (ADR-011)')}
                  className="flex items-center gap-1.5 pl-2 border-l border-adm-line text-[11px] font-semibold text-adm-muted"
                >
                  <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  Fuji · demo
                </span>
              </div>
            )}
          </div>
  
          <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
            {p.children}
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}
