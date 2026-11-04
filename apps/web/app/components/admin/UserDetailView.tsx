'use client';
import React, { useMemo, useState } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

import {
  ADMIN_LIST_PRESETS, BANNABLE_ROLES, banUser, formatCell, parseArray, unbanUser, useAdminQueries,
  type Filter, type ListPreset, type QuerySpec,
} from '../../../lib/adminQuery';
import { hasPermission, useSession } from '../../../lib/session';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import DateField from '../shared/DateField';
import { CopyValue, ErrorBox, Shimmer, t, type Lang } from '../marketplace/ui';
import AdminTabs from './AdminTabs';
import EntityListView from './EntityListView';
import { TONE, shownError, toneOf } from './DataTable';

const HEADER = ['id', 'display_name', 'username', 'email', 'status', 'is_banned', 'ban_reason', 'ban_until', 'roles', 'kyc_status', 'created_at', 'last_login_at', 'deleted_at'];

const PROPOSALS: ListPreset = { dataset: 'proposals', columns: ['job_id', 'price_vnd', 'days', 'status', 'client_status', 'created_at', 'id'], filters: [] };
const CONTRACTS: ListPreset = { dataset: 'contracts', columns: ['job_id', 'client_id', 'freelancer_id', 'status', 'rights_kind', 'signed_at', 'created_at', 'id'], filters: [] };
const KYC: ListPreset = { dataset: 'kyc_submissions', columns: ['submitted_at', 'doc_type', 'status', 'reject_code', 'reviewed_at', 'reviewed_by', 'id'], filters: [] };

type TabId = 'jobs' | 'proposals' | 'contracts' | 'assets' | 'orders' | 'cases' | 'kyc';
interface Part { preset: ListPreset; column: string; title?: [string, string] }

/** Each tab is one or two lists of this user's rows; the tab count sums them. */
const TABS: { id: TabId; label: [string, string]; parts: Part[] }[] = [
  { id: 'jobs', label: ['Job đã đăng', 'Posted jobs'], parts: [{ preset: ADMIN_LIST_PRESETS.jobs, column: 'client_id' }] },
  { id: 'proposals', label: ['Đề xuất', 'Proposals'], parts: [{ preset: PROPOSALS, column: 'freelancer_id' }] },
  { id: 'contracts', label: ['Hợp đồng', 'Contracts'], parts: [
    { preset: CONTRACTS, column: 'client_id', title: ['Là client', 'As client'] },
    { preset: CONTRACTS, column: 'freelancer_id', title: ['Là freelancer', 'As freelancer'] },
  ] },
  { id: 'assets', label: ['Tài sản', 'Assets'], parts: [{ preset: ADMIN_LIST_PRESETS.assets, column: 'owner_id' }] },
  { id: 'orders', label: ['Đơn hàng', 'Orders'], parts: [
    { preset: ADMIN_LIST_PRESETS.orders, column: 'buyer_id', title: ['Mua', 'Bought'] },
    { preset: ADMIN_LIST_PRESETS.orders, column: 'seller_id', title: ['Bán', 'Sold'] },
  ] },
  { id: 'cases', label: ['Tranh chấp', 'Disputes'], parts: [
    { preset: ADMIN_LIST_PRESETS.cases, column: 'buyer_id', title: ['Là người mua', 'As buyer'] },
    { preset: ADMIN_LIST_PRESETS.cases, column: 'seller_id', title: ['Là người bán', 'As seller'] },
  ] },
  { id: 'kyc', label: ['KYC', 'KYC'], parts: [{ preset: KYC, column: 'profile_id' }] },
];

const STATUS: Record<string, [string, string]> = {
  active: ['Đang hoạt động', 'Active'],
  pending_verification: ['Chờ xác minh email', 'Email unverified'],
  pending_profile: ['Chưa xong hồ sơ', 'Profile pending'],
  suspended: ['Tạm khoá', 'Suspended'],
  banned: ['Bị khoá', 'Banned'],
  deleted: ['Đã xoá', 'Deleted'],
};

const own = (column: string, id: string): Filter[] => [{ column, op: 'eq', values: [id] }];

interface UserDetailViewProps {
  userId: string;
  lang: Lang;
  onOpenUser: (id: string) => void;
}

/** One person: who they are, their ban state, and everything they own or take part in. */
export default function UserDetailView({ userId, lang, onOpenUser }: UserDetailViewProps) {
  const session = useSession();
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabId>('jobs');
  const [banned, setBanned] = useState<boolean>();
  const [dialog, setDialog] = useState<'ban' | 'unban' | null>(null);

  // Header and every tab count in one batch.
  const specs = useMemo<QuerySpec[]>(() => [
    { dataset: 'users', columns: HEADER, filters: own('id', userId), limit: 1 },
    ...TABS.flatMap((tb) => tb.parts.map((pt) => ({ dataset: pt.preset.dataset, measures: [{ agg: 'count' as const }], filters: own(pt.column, userId) }))),
  ], [userId]);
  const { items, isLoading, error, refetch } = useAdminQueries(specs);

  if (error) return <ErrorBox lang={lang} error={shownError(error, lang)} onRetry={() => refetch()} />;
  if (isLoading || !items) {
    return <div aria-busy="true" className="space-y-3"><Shimmer className="h-28" /><Shimmer className="h-10" /><Shimmer className="h-64" /></div>;
  }

  const head = items[0]?.data;
  const row = head?.rows[0];
  if (!head || !row) {
    return <ErrorBox lang={lang} error={items[0]?.error ? new Error(items[0].error.message) : new Error(t(lang, 'Không tìm thấy người dùng.', 'User not found.'))} />;
  }
  const v = (c: string) => row[head.columns.findIndex((x) => x.key === c)] ?? null;
  const show = (c: string) => {
    const col = head.columns.find((x) => x.key === c);
    return col ? formatCell(col, v(c), { spec: specs[0], cols: head.columns, row }, lang) : '—';
  };

  const roles = parseArray(v('roles'));
  const isBanned = banned ?? v('is_banned') === 'true';
  const canBan = hasPermission(session, 'ADMIN_BAN_USER_ALL') && roles.every((r) => BANNABLE_ROLES.has(r));
  const status = isBanned ? t(lang, 'Bị khoá', 'Banned')
    : v('deleted_at') ? t(lang, 'Đã xoá', 'Deleted')
    : (STATUS[v('status') ?? ''] ?? [v('status') ?? '—', v('status') ?? '—'])[lang === 'VN' ? 0 : 1];

  let n = 1;
  const tabs = TABS.map((tb) => {
    let count: number | undefined = 0;
    tb.parts.forEach(() => {
      const raw = items[n++]?.data?.rows[0]?.[0];
      count = raw == null || count === undefined ? undefined : count + Number(raw);
    });
    return { id: tb.id, label: lang === 'VN' ? tb.label[0] : tb.label[1], count };
  });
  const active = TABS.find((tb) => tb.id === tab)!;

  const done = (now: boolean) => {
    setBanned(now);
    setDialog(null);
    qc.invalidateQueries({ queryKey: ['admin-query'] });
  };

  const fact = (label: string, value: React.ReactNode) => (
    <div className="space-y-1"><dt className="text-[12px] text-adm-muted">{label}</dt><dd className="text-[14px] font-semibold break-words">{value}</dd></div>
  );
  const name = v('display_name') || v('username') || userId;
  const initials = name.split(/\s+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase();
  const tone = isBanned ? 'rose' : v('deleted_at') ? 'idle' : toneOf(v('status') ?? '');

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-adm-line bg-adm-surface p-6 space-y-5">
        <div className="flex flex-wrap items-start gap-4">
          <span aria-hidden className="grid place-items-center w-12 h-12 shrink-0 rounded-2xl bg-adm-accent-soft text-adm-accent-ink text-[15px] font-bold">{initials || '?'}</span>
          <div className="flex-1 min-w-0">
            <h2 className="text-[22px] leading-tight font-bold tracking-[-0.02em] break-words">{name}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-adm-muted">
              <span>{v('email')}</span>
              {v('username') && <span className="font-mono text-[12px]">@{v('username')}</span>}
              <CopyValue value={userId} display={userId.slice(0, 8)} lang={lang} />
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-semibold ${TONE[tone].pill}`}>{status}</span>
            {canBan && (isBanned
              ? <button type="button" className={DIALOG_BTN.cancel} onClick={() => setDialog('unban')}><LockOpen className="inline w-3.5 h-3.5 mr-1" aria-hidden />{t(lang, 'Mở khoá', 'Unban')}</button>
              : <button type="button" className={DIALOG_BTN.danger} onClick={() => setDialog('ban')}><Lock className="inline w-3.5 h-3.5 mr-1" aria-hidden />{t(lang, 'Khoá', 'Ban')}</button>)}
          </div>
        </div>
        {isBanned && banned === undefined && v('ban_reason') && (
          <p role="status" className="px-4 py-3 rounded-xl bg-rose-500/10 text-[13px] text-rose-800 dark:text-rose-200">
            <span className="font-semibold">{t(lang, 'Lý do khoá', 'Ban reason')}:</span> {show('ban_reason')}
            {v('ban_until') && <span className="text-rose-700/80 dark:text-rose-300/80"> {t(lang, `(đến ${show('ban_until')})`, `(until ${show('ban_until')})`)}</span>}
          </p>
        )}
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-5 pt-5 border-t border-adm-line">
          {fact(t(lang, 'Vai trò', 'Roles'), roles.join(', ') || '—')}
          {fact('KYC', show('kyc_status'))}
          {fact(t(lang, 'Ngày tạo', 'Created'), show('created_at'))}
          {fact(t(lang, 'Đăng nhập gần nhất', 'Last login'), show('last_login_at'))}
        </dl>
      </section>

      <AdminTabs tabs={tabs} active={tab} onChange={setTab} ariaLabel={t(lang, 'Dữ liệu của người dùng', 'User data')} />
      <div className="space-y-6">
        {active.parts.map((pt) => (
          <div key={`${active.id}-${pt.column}`} className="space-y-2">
            {pt.title && <h3 className="text-[13px] font-semibold text-adm-muted">{lang === 'VN' ? pt.title[0] : pt.title[1]}</h3>}
            <EntityListView preset={pt.preset} lang={lang} extraFilters={own(pt.column, userId)} onOpenUser={onOpenUser} />
          </div>
        ))}
      </div>

      {dialog === 'ban' && <BanDialog lang={lang} userId={userId} onClose={() => setDialog(null)} onDone={() => done(true)} />}
      {dialog === 'unban' && (
        <UnbanDialog lang={lang} userId={userId} onClose={() => setDialog(null)} onDone={() => done(false)} />
      )}
    </div>
  );
}

function BanDialog({ lang, userId, onClose, onDone }: { lang: Lang; userId: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [untilOk, setUntilOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>();
  const trimmed = reason.trim();
  const ok = trimmed.length > 0 && trimmed.length <= 500 && untilOk && !busy;

  const submit = async () => {
    setBusy(true);
    setErr(undefined);
    try {
      // A date means the whole day, in Vietnam time.
      await banUser(userId, trimmed, until ? `${until}T23:59:59+07:00` : undefined);
      onDone();
    } catch (e) {
      setErr(e);
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={t(lang, 'Khoá tài khoản này?', 'Ban this account?')}
      onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.danger} disabled={!ok} onClick={submit}>{t(lang, 'Khoá tài khoản', 'Ban account')}</button>
      </>}
    >
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {t(lang, 'Người dùng bị đăng xuất ngay và không đăng nhập được cho tới khi mở khoá hoặc hết hạn.', 'The user is signed out at once and cannot sign in until unbanned or the ban ends.')}
      </p>
      <label className="block space-y-1">
        <span className="text-xs font-bold">{t(lang, 'Lý do (bắt buộc)', 'Reason (required)')}</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          rows={3}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent p-2 text-sm outline-none focus:border-brand-cobalt"
        />
      </label>
      <div className="space-y-1">
        <label htmlFor="ban-until" className="text-xs font-bold">{t(lang, 'Khoá đến hết ngày (để trống: vô thời hạn)', 'Banned through (empty: no end)')}</label>
        <DateField
          id="ban-until"
          value={until}
          onChange={(iso, valid) => { setUntil(iso); setUntilOk(valid); }}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent p-2 text-sm outline-none focus:border-brand-cobalt"
        />
      </div>
      {err !== undefined && <ErrorBox lang={lang} error={shownError(err, lang)} />}
    </Dialog>
  );
}

function UnbanDialog({ lang, userId, onClose, onDone }: { lang: Lang; userId: string; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>();
  const submit = async () => {
    setBusy(true);
    setErr(undefined);
    try {
      await unbanUser(userId);
      onDone();
    } catch (e) {
      setErr(e);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t(lang, 'Mở khoá tài khoản này?', 'Unban this account?')}
      onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.primary} disabled={busy} onClick={submit}>{t(lang, 'Mở khoá', 'Unban')}</button>
      </>}
    >
      {err !== undefined && <ErrorBox lang={lang} error={shownError(err, lang)} />}
    </Dialog>
  );
}
