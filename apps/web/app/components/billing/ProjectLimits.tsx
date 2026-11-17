'use client';
// Project limits (UI spec §3, ADR-048 D12): how many assets are on sale and jobs are open against the
// plan, and a way to pause or close some. Nothing closes by itself; the owner picks, then confirms.
import React, { useMemo, useState } from 'react';
import { FolderGit, List } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

import { useAssetMutations, useMyAssets } from '@/lib/assets';
import { isOverLimit, type ProjectLimit, useAssetLimit, useJobLimit } from '@/lib/billing';
import { formatVND } from '@/lib/format';
import { useJobMutations, useMyJobs } from '@/lib/jobs';

import { Button, EmptyState, ErrorBox, Lang, Shimmer, t } from '../marketplace/ui';
import { Dialog, DIALOG_BTN, FilterTabs } from '../project-ui';
import { overLimitText } from './LimitBanner';

type Kind = 'assets' | 'jobs';

interface Row {
  id: string;
  title: string;
  meta: string;
}

export default function ProjectLimits({ lang, seller, onUpgrade }: { lang: Lang; seller: boolean; onUpgrade: () => void }) {
  const assetLimit = useAssetLimit(seller);
  const jobLimit = useJobLimit();
  const [kind, setKind] = useState<Kind>(seller ? 'assets' : 'jobs');
  const limit = kind === 'assets' ? assetLimit : jobLimit;
  const count = (l?: ProjectLimit) => (l ? (l.limit == null ? String(l.active) : `${l.active}/${l.limit}`) : '');

  return (
    <div className="space-y-6">
      {seller && (
        <FilterTabs<Kind>
          ariaLabel={t(lang, 'Loại dự án', 'Project kind')}
          active={kind}
          onChange={setKind}
          tabs={[
            { id: 'assets', label: `${t(lang, 'Tài sản', 'Assets')} ${count(assetLimit.data)}`.trim() },
            { id: 'jobs', label: `${t(lang, 'Job', 'Jobs')} ${count(jobLimit.data)}`.trim() },
          ]}
        />
      )}
      {limit.isError ? <ErrorBox lang={lang} error={limit.error} onRetry={() => void limit.refetch()} />
        : !limit.data ? <Shimmer className="h-16 rounded-xl" />
          : <LimitLine lang={lang} kind={kind} l={limit.data} onUpgrade={onUpgrade} />}
      {kind === 'assets' ? <AssetList lang={lang} /> : <JobList lang={lang} />}
    </div>
  );
}

function LimitLine({ lang, kind, l, onUpgrade }: { lang: Lang; kind: Kind; l: ProjectLimit; onUpgrade: () => void }) {
  if (isOverLimit(l)) {
    return (
      <div role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200 flex flex-wrap items-center gap-3">
        <p className="flex-1 min-w-[14rem]">{overLimitText(lang, kind, l)}</p>
        <button type="button" onClick={onUpgrade} className="font-semibold underline underline-offset-[3px] cursor-pointer">{t(lang, 'Xem gói', 'See plans')}</button>
      </div>
    );
  }
  const what = kind === 'assets' ? t(lang, 'tài sản đang bán', 'assets on sale') : t(lang, 'job đang mở', 'open jobs');
  return (
    <p className="text-sm text-text-muted">
      {l.limit == null
        ? t(lang, `${l.active} ${what}. Gói của bạn không giới hạn.`, `${l.active} ${what}. Your plan has no limit.`)
        : t(lang, `${l.active} trên ${l.limit} ${what}. Còn ${Math.max(0, l.limit - l.active)} chỗ.`, `${l.active} of ${l.limit} ${what}. ${Math.max(0, l.limit - l.active)} left.`)}
    </p>
  );
}

function AssetList({ lang }: { lang: Lang }) {
  const q = useMyAssets();
  const { unlist } = useAssetMutations();
  const rows = useMemo<Row[]>(() => (q.data?.pages.flatMap((p) => p.items) ?? [])
    .filter((a) => a.sale_status === 'LISTED')
    .map((a) => ({ id: a.id, title: a.title, meta: a.price_vnd != null ? formatVND(a.price_vnd) : '' })), [q.data]);
  return (
    <Picker
      lang={lang} q={q} rows={rows} icon={FolderGit}
      empty={t(lang, 'Chưa có tài sản nào đang bán', 'No assets on sale')}
      action={t(lang, 'Tạm dừng bán', 'Pause sale')}
      confirm={(n) => t(lang, `Tạm dừng bán ${n} tài sản?`, `Pause ${n} assets?`)}
      body={t(lang, 'Tài sản thôi hiện trên Marketplace, đơn đang mở vẫn giữ nguyên. Bạn đăng bán lại được khi còn chỗ.', 'They leave the marketplace; open orders are kept. You can list them again when there is room.')}
      run={(id) => unlist.mutateAsync(id)}
    />
  );
}

function JobList({ lang }: { lang: Lang }) {
  const q = useMyJobs('open');
  const { close } = useJobMutations();
  const rows = useMemo<Row[]>(() => (q.data?.pages.flatMap((p) => p.items) ?? []).map((v) => ({
    id: v.job.id, title: v.job.title, meta: t(lang, `${v.applicants_count} ứng tuyển`, `${v.applicants_count} applicants`),
  })), [q.data, lang]);
  return (
    <Picker
      lang={lang} q={q} rows={rows} icon={List}
      empty={t(lang, 'Chưa có job nào đang mở', 'No open jobs')}
      action={t(lang, 'Đóng job', 'Close jobs')}
      confirm={(n) => t(lang, `Đóng ${n} job?`, `Close ${n} jobs?`)}
      body={t(lang, 'Job đóng thôi nhận ứng tuyển, freelancer đã ứng tuyển được báo. Hợp đồng đã ký không bị ảnh hưởng.', 'Closed jobs stop taking applications and applicants are told. Signed contracts are not affected.')}
      run={(id) => close.mutateAsync({ id })}
    />
  );
}

interface PagedQuery {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
}

function Picker({ lang, q, rows, icon, empty, action, confirm, body, run }: {
  lang: Lang; q: PagedQuery; rows: Row[]; icon: React.ElementType; empty: string; action: string;
  confirm: (n: number) => string; body: string; run: (id: string) => Promise<unknown>;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const qc = useQueryClient();
  const chosen = rows.filter((r) => picked.has(r.id));

  if (q.isError) return <ErrorBox lang={lang} error={q.error} onRetry={() => void q.refetch()} />;
  if (q.isPending) return <Shimmer className="h-48 rounded-2xl" />;
  if (!rows.length) return <EmptyState icon={icon} title={empty} />;

  const toggle = (id: string) => setPicked((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  // One by one, so a refusal names the project it stopped at; what already went through stays done.
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      for (const r of chosen) {
        await run(r.id);
        setPicked((s) => { const n = new Set(s); n.delete(r.id); return n; });
      }
      setAsking(false);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: ['billing', 'limit'] });
    }
  };

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-border-primary border-y border-border-primary">
        {rows.map((r) => (
          <li key={r.id}>
            <label className="flex items-center gap-3 py-3 min-h-11 cursor-pointer">
              <input type="checkbox" className="w-5 h-5 accent-brand-cobalt shrink-0" checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
              <span className="flex-1 min-w-0 truncate text-sm text-text-primary">{r.title}</span>
              {r.meta && <span className="text-sm text-text-muted tabular-nums shrink-0">{r.meta}</span>}
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" className="h-11" disabled={!chosen.length} onClick={(e) => { setOpener(e.currentTarget); setErr(null); setAsking(true); }}>
          {chosen.length ? `${action} (${chosen.length})` : action}
        </Button>
        {q.hasNextPage && (
          <Button variant="ghost" className="h-11" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{t(lang, 'Xem thêm', 'Show more')}</Button>
        )}
      </div>
      {asking && (
        <Dialog
          title={confirm(chosen.length)}
          onClose={() => !busy && setAsking(false)}
          returnFocusTo={opener}
          actions={
            <>
              <button type="button" className={DIALOG_BTN.cancel} disabled={busy} onClick={() => setAsking(false)}>{t(lang, 'Huỷ', 'Cancel')}</button>
              <button type="button" className={DIALOG_BTN.danger} disabled={busy || !chosen.length} onClick={() => void go()}>{action}</button>
            </>
          }
        >
          <p className="text-sm text-text-muted">{body}</p>
          <ul className="text-sm text-text-primary list-disc pl-5 space-y-1 max-h-48 overflow-y-auto">
            {chosen.map((r) => <li key={r.id} className="break-words">{r.title}</li>)}
          </ul>
          {!!err && <ErrorBox lang={lang} error={err} />}
        </Dialog>
      )}
    </div>
  );
}
