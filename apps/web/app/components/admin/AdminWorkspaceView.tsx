"use client";

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Briefcase,
  Construction,
  FlaskConical,
  FolderGit,
  LayoutDashboard,
  Receipt,
  SlidersHorizontal,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';

import { hasPermission, useSession } from '@/lib/session';
import { readNav, writeNav } from '@/lib/nav';
import WorkspaceShell, { type ShellNavGroup } from '../workspace/WorkspaceShell';
import { EmptyState } from '../marketplace/ui';
import KycReviewView from './KycReviewView';
import AdminDemoFlows from './AdminDemoFlows';

interface AdminWorkspaceViewProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  /** Tab to open first (from ?tab=); an unknown or forbidden one falls back to the dashboard. */
  initialTab?: string;
}

const DEFAULT_TAB = 'admin-dashboard';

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
      title: t('DEMO (MÔ PHỎNG)', 'DEMO (SIMULATED)'),
      items: [{ id: 'demo-flows', label: t('Luồng mô phỏng', 'Simulated flows'), icon: FlaskConical }],
    },
  ];
  const tabs = new Set(groups.flatMap((g) => g.items.map((i) => i.id)).concat('admin-user'));
  const [tab, setTabState] = useState(() => {
    const want = initialTab ?? readNav().tab;
    return want && tabs.has(want) ? want : DEFAULT_TAB;
  });
  const [userId, setUserId] = useState<string | undefined>(() => readNav().user);
  const setTab = (id: string) => {
    setTabState(id);
    if (id !== 'admin-user') setUserId(undefined);
    writeNav({ tab: id, user: id === 'admin-user' ? userId : '' });
  };
  const visible = tabs.has(tab) ? tab : DEFAULT_TAB;
  const label = groups.flatMap((g) => g.items).find((i) => i.id === visible)?.label ?? visible;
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
      mobileTabs={['admin-dashboard', 'admin-users', 'admin-jobs', 'admin-assets', 'admin-orders'].map(pick)}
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
          {visible === 'kyc-review' ? <KycReviewView lang={lang} />
            : visible === 'demo-flows' ? <AdminDemoFlows lang={lang} theme={theme} />
            : placeholder}
        </motion.div>
      </AnimatePresence>
    </WorkspaceShell>
  );
}
