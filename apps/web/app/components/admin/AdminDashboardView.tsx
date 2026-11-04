'use client';
import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUp, GripVertical, LayoutDashboard, Pencil, Plus, Trash2 } from 'lucide-react';

import {
  DashboardConflictError, deleteDashboard, saveDashboard, useAdminQueries, useDashboards,
  type Dashboard, type Widget,
} from '../../../lib/adminQuery';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { EmptyState, ErrorBox, Shimmer, t, type Lang } from '../marketplace/ui';
import AdminChart from './AdminChart';

/** Shown while no dashboard exists yet; money is fixed to VND (ADR-036 D7). */
export const OVERVIEW_TEMPLATE: Widget[] = [
  { id: 'tpl-users', title: 'Tổng người dùng', viz: 'kpi', size: 1,
    query: { dataset: 'users', measures: [{ agg: 'count' }], filters: [{ column: 'deleted_at', op: 'is_null' }] } },
  { id: 'tpl-new-users', title: 'Người dùng mới theo tuần', viz: 'line', size: 2,
    query: { dataset: 'users', dimensions: [{ column: 'created_at', bucket: 'week' }], measures: [{ agg: 'count' }] } },
  { id: 'tpl-jobs', title: 'Job theo trạng thái', viz: 'bar', size: 1,
    query: { dataset: 'jobs', dimensions: [{ column: 'status' }], measures: [{ agg: 'count' }] } },
  { id: 'tpl-assets', title: 'Tài sản theo trạng thái bán', viz: 'bar', size: 1,
    query: { dataset: 'assets', dimensions: [{ column: 'sale_status' }], measures: [{ agg: 'count' }] } },
  { id: 'tpl-cases', title: 'Tranh chấp theo loại', viz: 'bar', size: 1,
    query: { dataset: 'cases', dimensions: [{ column: 'kind' }], measures: [{ agg: 'count' }] } },
  { id: 'tpl-revenue', title: 'Doanh thu đơn hoàn tất theo tháng (VND)', viz: 'line', size: 3,
    query: {
      dataset: 'orders', dimensions: [{ column: 'completed_at', bucket: 'month' }], measures: [{ agg: 'sum', column: 'amount' }],
      filters: [{ column: 'status', op: 'eq', values: ['COMPLETED'] }, { column: 'currency', op: 'eq', values: ['VND'] }],
    } },
];

// Three columns only from xl: with the sidebar, a third of a 1024px screen is too narrow for a chart.
const SPAN: Record<number, string> = { 1: 'xl:col-span-1', 2: 'xl:col-span-2', 3: 'xl:col-span-3' };
const SIZES: [number, string][] = [[1, 'S'], [2, 'M'], [3, 'L']];

interface AdminDashboardViewProps {
  lang: Lang;
  /** "Sửa truy vấn": open the Query tab on this widget. */
  onEditWidget: (w: Widget, dashboardId: string | null) => void;
  /** Told whenever the draft starts or stops differing from the saved dashboard. */
  onUnsavedChange?: (unsaved: boolean) => void;
  initialId?: string;
}

type Draft = { name: string; widgets: Widget[] };

/** Shared admin dashboards: one batch for every widget, edits saved against the version read. */
export default function AdminDashboardView({ lang, onEditWidget, onUnsavedChange, initialId }: AdminDashboardViewProps) {
  const dashboards = useDashboards();
  const [selected, setSelected] = useState<string | undefined>(initialId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dialog, setDialog] = useState<'conflict' | 'create' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>();
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const list = dashboards.data ?? [];
  const current: Dashboard | null = list.find((d) => d.id === selected) ?? list[0] ?? null;
  const base = current ? current.widgets : OVERVIEW_TEMPLATE;
  // The draft only reorders, resizes, renames or drops widgets, so results are looked up by widget id.
  const { items, isLoading, isPlaceholderData, error, refetch } = useAdminQueries(dashboards.data ? base.map((w) => w.query) : []);
  // Placeholder items answer another dashboard's widgets: show nothing from them.
  const byId = new Map(base.map((w, i) => [w.id, isPlaceholderData ? undefined : items?.[i]]));
  const shown = draft ?? { name: current?.name ?? t(lang, 'Tổng quan', 'Overview'), widgets: base };
  // Unsaved edits: the Query tab, other tabs and leaving the page all wait for Save or Cancel.
  const unsaved = !!draft && !!current && JSON.stringify(draft) !== JSON.stringify({ name: current.name, widgets: current.widgets });
  useEffect(() => {
    onUnsavedChange?.(unsaved);
    if (!unsaved) return;
    const guard = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [unsaved, onUnsavedChange]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(undefined);
    try {
      await fn();
    } catch (e) {
      if (e instanceof DashboardConflictError) setDialog('conflict');
      else setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const reloadTo = async (id?: string) => {
    await dashboards.refetch();
    setSelected(id);
    setDraft(null);
  };

  if (dashboards.error) return <ErrorBox lang={lang} error={dashboards.error} onRetry={() => dashboards.refetch()} />;
  if (!dashboards.data) return <div aria-busy="true" className="grid grid-cols-1 lg:grid-cols-3 gap-4"><Shimmer className="h-40" /><Shimmer className="h-40 lg:col-span-2" /></div>;

  const edit = (fn: (w: Widget[]) => Widget[]) => setDraft({ ...shown, widgets: fn([...shown.widgets]) });
  const move = (from: number, to: number) => edit((w) => {
    if (to < 0 || to >= w.length) return w;
    const [x] = w.splice(from, 1);
    w.splice(to, 0, x);
    return w;
  });

  const save = () => run(async () => {
    const d = await saveDashboard({ id: current!.id, name: shown.name.trim() || current!.name, widgets: shown.widgets, version: current!.version });
    await reloadTo(d.id);
  });
  const saveAsNew = () => run(async () => {
    setDialog(null);
    const d = await saveDashboard({ name: `${shown.name} (${t(lang, 'bản của tôi', 'my copy')})`.slice(0, 100), widgets: shown.widgets });
    await reloadTo(d.id);
  });

  const btn = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-adm-line bg-adm-surface text-[13px] font-semibold cursor-pointer transition-colors hover:bg-adm-raised hover:border-adm-line-strong disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent';
  const icon = 'p-1.5 rounded-lg text-adm-muted hover:text-adm-ink hover:bg-adm-raised cursor-pointer disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-1 text-[17px] font-bold tracking-[-0.01em]">{t(lang, 'Số liệu', 'Metrics')}</h2>
        {current ? (
          <select
            aria-label={t(lang, 'Dashboard', 'Dashboard')}
            value={current.id}
            disabled={!!draft}
            onChange={(e) => setSelected(e.target.value)}
            className="h-9 rounded-xl border border-adm-line bg-adm-surface px-3 text-[13px] font-semibold cursor-pointer disabled:opacity-60"
          >
            {list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        ) : (
          <p className="text-[13px] font-semibold text-adm-muted">{t(lang, 'Mẫu tổng quan', 'Overview template')}</p>
        )}
        <div className="flex-1" />
        {!current && (
          <button type="button" className={DIALOG_BTN.primary} disabled={busy}
            onClick={() => run(async () => reloadTo((await saveDashboard({ name: t(lang, 'Tổng quan', 'Overview'), widgets: OVERVIEW_TEMPLATE })).id))}>
            {t(lang, 'Lưu mẫu này thành dashboard', 'Save this template as a dashboard')}
          </button>
        )}
        {current && !draft && (
          <>
            <button type="button" className={btn} onClick={() => setDraft({ name: current.name, widgets: [...current.widgets] })}>
              <Pencil className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Sửa', 'Edit')}
            </button>
            <button type="button" className={btn} onClick={() => setDialog('delete')}><Trash2 className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Xoá', 'Delete')}</button>
          </>
        )}
        {!draft && (
          <button type="button" className={btn} onClick={() => setDialog('create')}><Plus className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Tạo mới', 'New')}</button>
        )}
        {draft && (
          <>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setDraft(null)}>{t(lang, 'Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.primary} disabled={busy} onClick={save}>{t(lang, 'Lưu', 'Save')}</button>
          </>
        )}
      </div>

      {draft && (
        <label className="block max-w-md space-y-1">
          <span className="text-[12px] font-semibold text-adm-muted">{t(lang, 'Tên dashboard', 'Dashboard name')}</span>
          <input value={draft.name} maxLength={100} onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="w-full h-10 rounded-xl border border-adm-line bg-adm-surface px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adm-accent" />
        </label>
      )}
      {err !== undefined && <ErrorBox lang={lang} error={err} />}
      {error && <ErrorBox lang={lang} error={error} onRetry={() => refetch()} />}

      {shown.widgets.length === 0 ? (
        <EmptyState icon={LayoutDashboard} title={t(lang, 'Dashboard chưa có widget', 'This dashboard has no widgets')}
          body={t(lang, 'Dựng một truy vấn ở tab Truy vấn rồi bấm "Lưu vào dashboard".', 'Build a query in the Query tab, then use "Save to dashboard".')} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
          {shown.widgets.map((w, i) => {
            const item = byId.get(w.id);
            return (
              <motion.div key={w.id} layout transition={{ type: 'spring', stiffness: 380, damping: 36 }} className={`${SPAN[w.size] ?? SPAN[1]} min-w-0`}>
                <section
                  data-widget={w.id}
                  draggable={!!draft}
                  onDragStart={() => setDragFrom(i)}
                  onDragOver={(e) => draft && dragFrom !== null && e.preventDefault()}
                  onDrop={() => { if (dragFrom !== null) move(dragFrom, i); setDragFrom(null); }}
                  className={`rounded-2xl border bg-adm-surface p-5 space-y-4 min-w-0 transition-colors ${draft ? 'border-dashed border-adm-line-strong' : 'border-adm-line'} ${dragFrom === i ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-center gap-2">
                    {draft && <GripVertical className="w-4 h-4 text-adm-muted cursor-grab shrink-0" aria-hidden />}
                    {draft ? (
                      <input aria-label={t(lang, 'Tên widget', 'Widget title')} value={w.title} maxLength={100}
                        onChange={(e) => edit((ws) => { ws[i] = { ...w, title: e.target.value }; return ws; })}
                        className="flex-1 min-w-0 h-8 rounded-lg border border-adm-line bg-adm-surface px-2 text-[13px] font-semibold" />
                    ) : (
                      <h3 className="flex-1 min-w-0 text-[13px] font-semibold text-adm-muted truncate">{w.title}</h3>
                    )}
                    {draft && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button type="button" className={icon} disabled={i === 0} aria-label={t(lang, `Chuyển ${w.title} lên`, `Move ${w.title} up`)} onClick={() => move(i, i - 1)}><ArrowUp className="w-3.5 h-3.5" aria-hidden /></button>
                        <button type="button" className={icon} disabled={i === shown.widgets.length - 1} aria-label={t(lang, `Chuyển ${w.title} xuống`, `Move ${w.title} down`)} onClick={() => move(i, i + 1)}><ArrowDown className="w-3.5 h-3.5" aria-hidden /></button>
                        <select aria-label={t(lang, `Cỡ ${w.title}`, `Size of ${w.title}`)} value={w.size}
                          onChange={(e) => edit((ws) => { ws[i] = { ...w, size: Number(e.target.value) }; return ws; })}
                          className="h-7 rounded-md bg-transparent text-[12px] font-semibold text-adm-muted cursor-pointer">
                          {SIZES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                        <button type="button" className={icon} disabled={unsaved} title={unsaved ? t(lang, 'Lưu hoặc huỷ thay đổi trước', 'Save or cancel your changes first') : undefined}
                          aria-label={t(lang, `Sửa truy vấn ${w.title}`, `Edit the query of ${w.title}`)} onClick={() => onEditWidget(w, current?.id ?? null)}><Pencil className="w-3.5 h-3.5" aria-hidden /></button>
                        <button type="button" className={icon} aria-label={t(lang, `Xoá ${w.title}`, `Remove ${w.title}`)} onClick={() => edit((ws) => ws.filter((_, j) => j !== i))}><Trash2 className="w-3.5 h-3.5" aria-hidden /></button>
                      </div>
                    )}
                  </div>
                  {item?.error ? <ErrorBox lang={lang} error={new Error(item.error.message)} />
                    : item?.data ? <AdminChart viz={w.viz} result={item.data} spec={w.query} lang={lang} />
                    : isLoading || !item ? <Shimmer className="h-24" />
                    : null}
                </section>
              </motion.div>
            );
          })}
        </div>
      )}

      {dialog === 'conflict' && (
        <Dialog
          title={t(lang, 'Có admin khác vừa sửa dashboard này', 'Another admin just changed this dashboard')}
          onClose={() => setDialog(null)}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => { setDialog(null); void reloadTo(current?.id); }}>{t(lang, 'Tải lại', 'Reload')}</button>
            <button type="button" className={DIALOG_BTN.primary} onClick={saveAsNew}>{t(lang, 'Lưu thành dashboard mới', 'Save as a new dashboard')}</button>
          </>}
        >
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t(lang, 'Tải lại sẽ bỏ thay đổi của bạn để xem bản mới. Hoặc lưu thay đổi của bạn thành một dashboard riêng.',
              'Reload drops your changes and shows the new version. Or keep your changes as a separate dashboard.')}
          </p>
        </Dialog>
      )}
      {dialog === 'create' && (
        <CreateDialog lang={lang} onClose={() => setDialog(null)}
          onCreate={(name) => run(async () => { setDialog(null); await reloadTo((await saveDashboard({ name, widgets: [] })).id); })} />
      )}
      {dialog === 'delete' && current && (
        <Dialog
          title={t(lang, `Xoá dashboard "${current.name}"?`, `Delete dashboard "${current.name}"?`)}
          onClose={() => setDialog(null)}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setDialog(null)}>{t(lang, 'Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.danger} disabled={busy}
              onClick={() => run(async () => { setDialog(null); await deleteDashboard(current.id); await reloadTo(undefined); })}>
              {t(lang, 'Xoá', 'Delete')}
            </button>
          </>}
        >
          <p className="text-sm text-slate-600 dark:text-slate-400">{t(lang, 'Mọi admin sẽ không còn thấy dashboard này.', 'No admin will see this dashboard any more.')}</p>
        </Dialog>
      )}
    </div>
  );
}

function CreateDialog({ lang, onClose, onCreate }: { lang: Lang; onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState('');
  const trimmed = name.trim();
  return (
    <Dialog
      title={t(lang, 'Tạo dashboard mới', 'New dashboard')}
      onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.primary} disabled={!trimmed} onClick={() => onCreate(trimmed)}>{t(lang, 'Tạo', 'Create')}</button>
      </>}
    >
      <label className="block space-y-1">
        <span className="text-xs font-bold">{t(lang, 'Tên', 'Name')}</span>
        <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent px-3 py-1.5 text-sm" />
      </label>
    </Dialog>
  );
}
