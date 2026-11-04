'use client';
import React, { useEffect, useState } from 'react';
import { LayoutDashboard } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

import {
  DashboardConflictError, datasetLabel, saveDashboard, useAdminQuery, useDashboards, useDatasets,
  type QuerySpec, type Widget,
} from '../../../lib/adminQuery';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { ErrorBox, t, type Lang } from '../marketplace/ui';
import AdminChart from './AdminChart';
import DataTable from './DataTable';
import QueryBuilder, { defaultViz, runnable, type Viz } from './QueryBuilder';

/** A widget opened from a dashboard with "Sửa truy vấn": saving replaces it there. */
export interface QueryEdit {
  spec: QuerySpec;
  target?: { dashboardId: string | null; widget: Widget };
}

interface AdminQueryViewProps {
  lang: Lang;
  initial?: QueryEdit;
  onSaved?: (dashboardId: string) => void;
}

/** The Query tab: a builder and its result, run 400 ms after the last change. */
export default function AdminQueryView({ lang, initial, onSaved }: AdminQueryViewProps) {
  const [spec, setSpec] = useState<QuerySpec>(initial?.spec ?? { dataset: '' });
  const [run, setRun] = useState<QuerySpec | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setRun(runnable(spec)), 400);
    return () => clearTimeout(id);
  }, [spec]);
  const q = useAdminQuery(run);
  const { isLoading, error, refetch } = q;
  // While the new spec runs, the previous answer would be drawn with the new spec: wait instead.
  const item = q.isPlaceholderData ? undefined : q.item;
  const ds = useDatasets().data?.find((d) => d.name === run?.dataset);
  const viz: Viz = run && ds ? defaultViz(run, ds) : 'table';

  return (
    <div className="space-y-5">
      <QueryBuilder value={spec} onChange={setSpec} lang={lang} />
      {item?.error && <ErrorBox lang={lang} error={new Error(item.error.message)} />}
      {run && !item?.error && (
        <section className="space-y-3">
          {item?.data && (
            <div className="flex justify-end">
              <button type="button" className={DIALOG_BTN.primary} onClick={() => setSaving(true)}>
                <LayoutDashboard className="inline w-3.5 h-3.5 mr-1" aria-hidden />{t(lang, 'Lưu vào dashboard', 'Save to dashboard')}
              </button>
            </div>
          )}
          {item?.data && viz !== 'table' ? (
            <div className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-[#121824] p-4">
              <AdminChart viz={viz} result={item.data} spec={run} lang={lang} />
            </div>
          ) : (
            <DataTable
              result={item?.data}
              loading={isLoading || q.isPlaceholderData}
              error={error}
              onRetry={() => refetch()}
              spec={run}
              dataset={run.dataset}
              lang={lang}
              sort={run.sort?.[0]}
              onSort={(s) => setSpec({ ...spec, sort: [s] })}
            />
          )}
        </section>
      )}
      {saving && run && (
        <SaveWidgetDialog
          lang={lang}
          spec={run}
          viz={viz}
          target={initial?.target}
          onClose={() => setSaving(false)}
          onSaved={(id) => { setSaving(false); onSaved?.(id); }}
        />
      )}
    </div>
  );
}

const NEW = '__new';
const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `w-${Date.now()}-${Math.random().toString(36).slice(2)}`);

function SaveWidgetDialog({ lang, spec, viz, target, onClose, onSaved }: {
  lang: Lang; spec: QuerySpec; viz: Viz; target?: QueryEdit['target']; onClose: () => void; onSaved: (id: string) => void;
}) {
  const qc = useQueryClient();
  const dashboards = useDashboards();
  const list = dashboards.data ?? [];
  const [pick, setPick] = useState<string>();
  const chosen = pick ?? target?.dashboardId ?? list[0]?.id ?? NEW;
  const [name, setName] = useState('');
  const [title, setTitle] = useState(target?.widget.title ?? datasetLabel(spec.dataset, lang));
  const [shape, setShape] = useState<Viz>((target?.widget.viz as Viz) ?? viz);
  const [size, setSize] = useState(target?.widget.size ?? (viz === 'kpi' ? 1 : 2));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>();
  const replacing = !!target && chosen === target.dashboardId && list.some((d) => d.id === chosen && d.widgets.some((w) => w.id === target.widget.id));
  const ok = title.trim() && (chosen !== NEW || name.trim()) && !busy && dashboards.data;

  const submit = async () => {
    setBusy(true);
    setErr(undefined);
    const w: Widget = { id: replacing ? target!.widget.id : newId(), title: title.trim(), viz: shape, size, query: spec };
    try {
      const d = chosen === NEW
        ? await saveDashboard({ name: name.trim(), widgets: [w] })
        : await (async () => {
          const cur = list.find((x) => x.id === chosen)!;
          const widgets = replacing ? cur.widgets.map((x) => (x.id === w.id ? w : x)) : [...cur.widgets, w];
          return saveDashboard({ id: cur.id, name: cur.name, widgets, version: cur.version });
        })();
      await qc.invalidateQueries({ queryKey: ['admin-dashboards'] });
      onSaved(d.id);
    } catch (e) {
      setErr(e instanceof DashboardConflictError
        ? new Error(t(lang, 'Có admin khác vừa sửa dashboard này. Danh sách đã được tải lại, hãy lưu lại.', 'Another admin just changed this dashboard. It was reloaded; save again.'))
        : e);
      if (e instanceof DashboardConflictError) await dashboards.refetch();
      setBusy(false);
    }
  };

  const field = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent px-3 py-1.5 text-sm';
  return (
    <Dialog
      title={t(lang, 'Lưu vào dashboard', 'Save to dashboard')}
      onClose={onClose}
      actions={<>
        <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
        <button type="button" className={DIALOG_BTN.primary} disabled={!ok} onClick={submit}>
          {replacing ? t(lang, 'Cập nhật widget', 'Update widget') : t(lang, 'Lưu', 'Save')}
        </button>
      </>}
    >
      <label className="block space-y-1">
        <span className="text-xs font-bold">Dashboard</span>
        <select value={chosen} onChange={(e) => setPick(e.target.value)} className={field}>
          {list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          <option value={NEW}>{t(lang, '＋ Dashboard mới', '＋ New dashboard')}</option>
        </select>
      </label>
      {chosen === NEW && (
        <label className="block space-y-1">
          <span className="text-xs font-bold">{t(lang, 'Tên dashboard mới', 'New dashboard name')}</span>
          <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} className={field} />
        </label>
      )}
      <label className="block space-y-1">
        <span className="text-xs font-bold">{t(lang, 'Tên widget', 'Widget title')}</span>
        <input value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} className={field} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-bold">{t(lang, 'Kiểu hiển thị', 'Display')}</span>
          <select value={shape} onChange={(e) => setShape(e.target.value as Viz)} className={field}>
            <option value="kpi">{t(lang, 'Con số', 'Number')}</option>
            <option value="bar">{t(lang, 'Cột', 'Bars')}</option>
            <option value="line">{t(lang, 'Đường', 'Line')}</option>
            <option value="table">{t(lang, 'Bảng', 'Table')}</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-bold">{t(lang, 'Cỡ', 'Size')}</span>
          <select value={size} onChange={(e) => setSize(Number(e.target.value))} className={field}>
            <option value={1}>S</option>
            <option value={2}>M</option>
            <option value={3}>L</option>
          </select>
        </label>
      </div>
      {err !== undefined && <ErrorBox lang={lang} error={err} />}
    </Dialog>
  );
}
