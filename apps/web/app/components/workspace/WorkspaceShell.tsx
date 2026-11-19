import React from 'react';
import type { LucideIcon } from 'lucide-react';

export interface ShellNavItem { id: string; label: string; icon: LucideIcon; badge?: string }
export interface ShellNavGroup { title?: string; items: ShellNavItem[]; /** data-tour of the group (ADR-052). */ tourId?: string }

export interface WorkspaceShellProps {
  /** data-workspace-page, e.g. "client/post-job" (the shell background keys off it). */
  page: string;
  /** Breadcrumb root ("Bảng điều khiển", "Prova Admin"). */
  section: string;
  /** The open tab, shown after the root. */
  breadcrumb: string;
  /** Badge next to the breadcrumb. */
  roleLabel: string;
  /** Top cell of the desktop sidebar (the Workspace Client/Free switch). */
  top?: React.ReactNode;
  /** Same slot in the mobile bar. */
  mobileTop?: React.ReactNode;
  /** Rendered first inside the canvas, e.g. the call layer. */
  before?: React.ReactNode;
  /** Right side of the desktop sub-header. */
  headerRight?: React.ReactNode;
  groups: ShellNavGroup[];
  mobileTabs: ShellNavItem[];
  isActive: (id: string) => boolean;
  onSelect: (id: string) => void;
  /** Called on hover/focus of a menu entry, to start loading its screen before the click. */
  onPrefetch?: (id: string) => void;
  /** Width class of <main>; default 'max-w-[1280px]'. */
  mainClassName?: string;
  children: React.ReactNode;
}

function NavButton({ item, active, onSelect, onPrefetch }: { item: ShellNavItem; active: boolean; onSelect: (id: string) => void; onPrefetch?: (id: string) => void }) {
  const Icon = item.icon;
  return (
    <button
      onClick={() => onSelect(item.id)}
      onPointerEnter={onPrefetch && (() => onPrefetch(item.id))}
      onFocus={onPrefetch && (() => onPrefetch(item.id))}
      className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all duration-200 cursor-pointer ${
        active
          ? 'bg-brand-cobalt text-white shadow-sm'
          : 'text-text-muted hover:text-text-primary hover:bg-bg-secondary/60'
      }`}
    >
      <div className="flex items-center gap-3">
        <Icon className={`w-4 h-4 transition-colors ${active ? 'text-white' : 'text-text-muted'}`} />
        <span>{item.label}</span>
      </div>
      {item.badge && (
        <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-brand-cobalt text-white border border-white/10">
          {item.badge}
        </span>
      )}
    </button>
  );
}

/** The Prova Workspace frame: sidebar, mobile tab bar, sub-header and main area, shared by Workspace and Prova Admin. */
export default function WorkspaceShell(p: WorkspaceShellProps) {
  return (
    <div data-workspace-page={p.page} data-workspace-surface="canvas" className="flex w-full min-h-screen bg-[#F4F6F9] dark:bg-[#0D111A] text-text-primary transition-colors duration-350">
      {p.before}

      <aside data-tour="sidebar" data-workspace-surface="nav" className="w-64 hidden lg:flex flex-col bg-white dark:bg-[#121824] border-r border-border-primary/60 transition-colors duration-300">
        {p.top && <div className="p-4 border-b border-border-primary/40">{p.top}</div>}

        <nav className="flex-1 px-4 py-4 space-y-1">
          {p.groups.map((g, i) => {
            const buttons = g.items.map((item) => (
              <NavButton key={item.id} item={item} active={p.isActive(item.id)} onSelect={p.onSelect} onPrefetch={p.onPrefetch} />
            ));
            if (!g.title) return <React.Fragment key={i}>{buttons}</React.Fragment>;
            return (
              <div key={i} data-tour={g.tourId} className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800/60">
                <p className="px-4 text-[9px] font-extrabold tracking-widest text-text-muted uppercase mb-2">{g.title}</p>
                {buttons}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <div data-workspace-surface="nav" className="lg:hidden w-full bg-white dark:bg-[#121824] border-b border-border-primary/60 px-4 py-2.5 space-y-2">
          {p.mobileTop}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
            {p.mobileTabs.map((t) => (
              <button key={t.id} onClick={() => p.onSelect(t.id)} onPointerDown={p.onPrefetch && (() => p.onPrefetch!(t.id))} className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${p.isActive(t.id) ? 'bg-brand-cobalt text-white' : 'bg-bg-secondary text-text-muted'}`}>{t.label}</button>
            ))}
          </div>
        </div>

        <div className="hidden lg:flex w-full bg-white dark:bg-[#121824] border-b border-border-primary/60 px-8 py-3.5 items-center justify-between transition-colors duration-300">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-text-muted">
              <span>{p.section}</span>
              <span>/</span>
              <span className="text-text-primary font-extrabold uppercase tracking-wide">{p.breadcrumb}</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-brand-cobalt/10 text-brand-cobalt border border-brand-cobalt/20">
              {p.roleLabel}
            </span>
          </div>
          <div className="flex items-center gap-3">{p.headerRight}</div>
        </div>

        <main className={`flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto ${p.mainClassName ?? 'max-w-[1280px]'} w-full mx-auto`}>
          {p.children}
        </main>
      </div>
    </div>
  );
}
