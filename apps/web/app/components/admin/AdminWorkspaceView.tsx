"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Briefcase,
  Construction,
  FlaskConical,
  FolderGit,
  Gavel,
  KeyRound,
  LayoutDashboard,
  Timer,
  Waypoints,
  Receipt,
  SlidersHorizontal,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';

import { hasPermission, useSession } from '@/lib/session';
import { ADMIN_LIST_PRESETS, type ResultColumn, type Row } from '@/lib/adminQuery';
import { readNav, writeNav } from '@/lib/nav';
import WorkspaceShell, { type ShellNavGroup } from '../workspace/WorkspaceShell';
import { EmptyState } from '../marketplace/ui';
import KycReviewView from './KycReviewView';
import AdminDemoFlows from './AdminDemoFlows';
import DisputeConsoleView from './DisputeConsoleView';
import ArbiterWalletsView from './ArbiterWalletsView';
import { DemoControlsView, ProviderCommandsView } from './EscrowOpsView';
import EntityListView from './EntityListView';
import UserDetailView from './UserDetailView';
import RowDrawer from './RowDrawer';
import AdminQueryView, { type QueryEdit } from './AdminQueryView';
import AdminDashboardView from './AdminDashboardView';

interface AdminWorkspaceViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  /** Tab to open first (from ?tab=); an unknown or forbidden one falls back to the dashboard. */
  initialTab?: string;
}

const DEFAULT_TAB = 'admin-dashboard';
const LIST_TABS = { 'admin-jobs': 'jobs', 'admin-assets': 'assets', 'admin-orders': 'orders', 'admin-cases': 'cases' } as const;

/** Prova Admin: the Workspace frame with admin tabs (ADR-036 D12). ClientLayout only mounts it for isAdmin(session). */
export default function AdminWorkspaceView({ lang, theme, initialTab }: AdminWorkspaceViewProps) {
  const session = useSession();
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);

  const groups: ShellNavGroup[] = [
    {
      title: t('TỔNG QUAN', 'OVERVIEW'),
      items: [
        { id: 'admin-dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'admin-query', label: t('Truy vấn', 'Query'), icon: SlidersHorizontal },
      ],
    },
    {
      title: t('QUẢN LÝ', 'MANAGE'),
      items: [
        { id: 'admin-users', label: t('Người dùng', 'Users'), icon: Users },
        { id: 'admin-jobs', label: 'Job', icon: Briefcase },
        { id: 'admin-assets', label: t('Tài sản', 'Assets'), icon: FolderGit },
        { id: 'admin-orders', label: t('Đơn hàng & thanh toán', 'Orders & payments'), icon: Receipt },
        { id: 'admin-cases', label: t('Tranh chấp & vi phạm', 'Disputes & violations'), icon: ShieldAlert },
        ...(hasPermission(session, 'KYC_REVIEW_ALL') ? [{ id: 'kyc-review', label: t('Duyệt KYC', 'KYC review'), icon: ShieldCheck }] : []),
      ],
    },
    {
      // Verified escrow workflow (docs/escrow/01_DESIGN.md §4.8, §6): real actions, not mocks.
      title: t('XÉT XỬ & GIẢI NGÂN', 'RULINGS & PAYOUTS'),
      items: [
        { id: 'dispute-console', label: t('Xét xử tranh chấp', 'Dispute review'), icon: Gavel },
        { id: 'arbiter-wallets', label: t('Ví trọng tài', 'Arbiter wallets'), icon: KeyRound },
        { id: 'provider-commands', label: t('Lệnh giải ngân', 'Payout commands'), icon: Waypoints },
      ],
    },
    {
      title: t('DEMO (MÔ PHỎNG)', 'DEMO (SIMULATED)'),
      items: [
        { id: 'demo-controls', label: t('Đồng hồ & lỗi demo', 'Demo clock & faults'), icon: Timer },
        { id: 'demo-flows', label: t('Luồng mô phỏng', 'Simulated flows'), icon: FlaskConical },
      ],
    },
  ];
  const tabs = new Set(groups.flatMap((g) => g.items.map((i) => i.id)).concat('admin-user'));
  const [tab, setTabState] = useState(() => {
    const want = initialTab ?? readNav().tab;
    return want && tabs.has(want) ? want : DEFAULT_TAB;
  });
  const [userId, setUserId] = useState<string | undefined>(() => readNav().user);
  const [drawer, setDrawer] = useState<{ row: Row; cols: ResultColumn[] } | null>(null);
  // "Sửa truy vấn" on a widget opens the Query tab on it; a save goes back to that dashboard.
  const [queryEdit, setQueryEdit] = useState<{ n: number; edit?: QueryEdit }>({ n: 0 });
  const [dashboardId, setDashboardId] = useState<string>();
  const [dashboardUnsaved, setDashboardUnsaved] = useState(false);
  const setTab = (id: string) => {
    if (dashboardUnsaved && id !== 'admin-dashboard'
      && !window.confirm(t('Dashboard có thay đổi chưa lưu. Bỏ thay đổi và rời đi?', 'This dashboard has unsaved changes. Discard them and leave?'))) return;
    setDashboardUnsaved(false);
    setTabState(id);
    setDrawer(null);
    setUserId(undefined);
    writeNav({ tab: id, user: '' });
  };
  const openUser = (id: string) => {
    setTabState('admin-user');
    setUserId(id);
    writeNav({ tab: 'admin-user', user: id });
  };
  // A user page without a user id is the user list.
  const visible = !tabs.has(tab) ? DEFAULT_TAB : tab === 'admin-user' && !userId ? 'admin-users' : tab;
  const label = visible === 'admin-user'
    ? t('Chi tiết người dùng', 'User detail')
    : groups.flatMap((g) => g.items).find((i) => i.id === visible)?.label ?? visible;
  const listPreset = visible in LIST_TABS ? ADMIN_LIST_PRESETS[LIST_TABS[visible as keyof typeof LIST_TABS]] : null;
  const pick = (id: string) => groups.flatMap((g) => g.items).find((i) => i.id === id)!;

  const placeholder = (
    <EmptyState
      icon={Construction}
      title={t('Đang xây dựng', 'Under construction')}
      body={t('Màn này sẽ có ở các phần tiếp theo của Prova Admin.', 'This screen arrives in the next parts of Prova Admin.')}
    />
  );

  return (
    <WorkspaceShell
      page={`admin/${visible}`}
      section="Prova Admin"
      breadcrumb={label}
      roleLabel={session?.roles.includes('SUPER_ADMIN') ? 'SUPER_ADMIN' : 'ADMIN'}
      groups={groups}
      mobileTabs={['admin-dashboard', 'dispute-console', 'admin-users', 'admin-jobs', 'admin-assets', 'admin-orders'].map(pick)}
      isActive={(id) => id === visible || (id === 'admin-users' && visible === 'admin-user')}
      onSelect={setTab}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={visible}
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -15 }}
          transition={{ duration: 0.35, ease: 'easeInOut' }}
        >
          {visible === 'admin-dashboard' ? (
            <AdminDashboardView
              lang={lang}
              initialId={dashboardId}
              onUnsavedChange={setDashboardUnsaved}
              onEditWidget={(widget, id) => {
                setQueryEdit({ n: queryEdit.n + 1, edit: { spec: widget.query, target: { dashboardId: id, widget } } });
                setTab('admin-query');
              }}
            />
          ) : visible === 'admin-query' ? (
            <AdminQueryView
              key={queryEdit.n}
              lang={lang}
              initial={queryEdit.edit}
              onSaved={(id) => {
                setDashboardId(id);
                setQueryEdit({ n: queryEdit.n + 1 });
                setTab('admin-dashboard');
              }}
            />
          ) : visible === 'admin-users' ? (
            <EntityListView
              preset={ADMIN_LIST_PRESETS.users}
              lang={lang}
              onOpenUser={openUser}
              onRowClick={(row, cols) => {
                const id = row[cols.findIndex((c) => c.key === 'id')];
                if (id) openUser(id);
              }}
            />
          ) : visible === 'admin-user' && userId ? (
            <div className="space-y-4">
              <button type="button" onClick={() => setTab('admin-users')} className="inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-text-primary cursor-pointer">
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden />{t('Người dùng', 'Users')}
              </button>
              <UserDetailView key={userId} userId={userId} lang={lang} onOpenUser={openUser} />
            </div>
          ) : listPreset ? (
            <EntityListView key={visible} preset={listPreset} lang={lang} onOpenUser={openUser} onRowClick={(row, cols) => setDrawer({ row, cols })} />
          ) : visible === 'kyc-review' ? <KycReviewView lang={lang} />
            : visible === 'dispute-console' ? <DisputeConsoleView lang={lang} onOpenWallets={() => setTab('arbiter-wallets')} />
            : visible === 'arbiter-wallets' ? <ArbiterWalletsView lang={lang} />
            : visible === 'provider-commands' ? <ProviderCommandsView lang={lang} />
            : visible === 'demo-controls' ? <DemoControlsView lang={lang} />
            : visible === 'demo-flows' ? <AdminDemoFlows lang={lang} theme={theme} />
            : placeholder}
        </motion.div>
      </AnimatePresence>
      {drawer && listPreset && (
        <RowDrawer
          dataset={listPreset.dataset}
          row={drawer.row}
          columns={drawer.cols}
          spec={{ dataset: listPreset.dataset, columns: listPreset.columns }}
          lang={lang}
          onClose={() => setDrawer(null)}
        />
      )}
    </WorkspaceShell>
  );
}
