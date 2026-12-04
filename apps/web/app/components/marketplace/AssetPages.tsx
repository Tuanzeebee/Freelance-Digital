'use client';
// Buyer side of watermarked previews (PE-1 Part C): the pages viewer, the 15-minute key it runs on,
// and the Pages / Workflow tabs of the preview panel.
import React, { useCallback, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileCog, ShieldCheck } from 'lucide-react';

import {
  CONVERTED_NOTE, PREVIEW_NOTE, listPreviews, openPreviewSession, previewErrorText, previewKeys, previewPageUrl, publishedPreviews, renewDelay,
  type PreviewView,
} from '@/lib/previews';

import { SitePreview } from './SitePreview';
import { WorkflowGraph } from './WorkflowGraph';
import { Lang, heading, t } from './ui';

const navButton = 'w-9 h-9 grid place-items-center rounded-xl bg-white/90 dark:bg-black/60 text-slate-700 dark:text-slate-200 hover:text-brand-cobalt cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

/**
 * A preview key for <img> requests: fetched on open, renewed at 80 % of its life. A refused image
 * (the key expired early or was revoked) gets one silent renewal; if the new key is refused too,
 * `ended` turns on and the viewer says so instead of retrying forever.
 */
export function usePreviewKey(assetId: string, previewId: string, enabled = true) {
  const [stopped, setStopped] = useState(false);
  const renewedFrom = useRef<string | null>(null); // the key a silent renewal replaced
  const retryKey = useRef<string | null>(null); // the key that renewal gave: its failure is final
  const silent = useRef(false);
  const q = useQuery({
    queryKey: ['preview-key', assetId, previewId],
    queryFn: async () => {
      const s = await openPreviewSession(assetId, previewId);
      if (silent.current) retryKey.current = s.token;
      silent.current = false;
      return s;
    },
    enabled: enabled && !stopped,
    retry: false,
    staleTime: Infinity,
    gcTime: 0, // a closed viewer keeps no key
    refetchOnWindowFocus: false,
    refetchInterval: (query) => (query.state.data ? Math.max(1000, renewDelay(query.state.data.expires_at, query.state.dataUpdatedAt)) : false),
  });
  const key = q.data?.token ?? null;
  const { refetch } = q;

  /** Call from <img onError> with the key that image used. */
  const onDenied = useCallback((used: string) => {
    if (used !== key) return; // an older key; a newer one is already in place
    if (used === retryKey.current) return setStopped(true);
    if (renewedFrom.current === used) return; // renewal already on its way
    renewedFrom.current = used;
    silent.current = true;
    void refetch();
  }, [key, refetch]);

  /** Call from <img onLoad>: a working key earns the next failure another silent renewal. */
  const onLoaded = useCallback((used: string) => {
    if (used === retryKey.current) retryKey.current = null;
  }, []);

  const restart = useCallback(() => {
    renewedFrom.current = retryKey.current = null;
    setStopped(false);
    void refetch();
  }, [refetch]);

  return { key, ended: stopped || q.isError, onDenied, onLoaded, restart };
}

/** The permanent line under every preview viewer. */
export function PreviewNote({ lang }: { lang: Lang }) {
  return (
    <p className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-600 dark:text-slate-400">
      <ShieldCheck className="w-4 h-4 mt-px shrink-0 text-slate-400" strokeWidth={2} aria-hidden />
      {PREVIEW_NOTE[lang]}
    </p>
  );
}

/** Under a workflow diagram: graphs carry no watermark, so the note says what they do carry. */
export function WorkflowNote({ lang }: { lang: Lang }) {
  return (
    <p className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-600 dark:text-slate-400">
      <ShieldCheck className="w-4 h-4 mt-px shrink-0 text-slate-400" strokeWidth={2} aria-hidden />
      {t(lang, 'Sơ đồ chỉ gồm tên, loại và cách nối các bước. Tham số, thông tin đăng nhập và ghi chú của workflow không bao giờ được công khai.',
        'The diagram shows only step names, types and connections. Parameters, credentials and notes of the workflow are never shown.')}
    </p>
  );
}

export function KeyEnded({ lang, onRestart }: { lang: Lang; onRestart: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/[0.07] border border-amber-200/70 dark:border-amber-500/20 text-amber-800 dark:text-amber-300 text-[13px] font-medium">
      <span className="flex-1">{previewErrorText(lang, 'PREVIEW_TOKEN')}</span>
      <button type="button" onClick={onRestart} className="font-semibold hover:underline cursor-pointer">{t(lang, 'Xem tiếp', 'Keep viewing')}</button>
    </div>
  );
}

/** Published watermarked pages: one large page with arrows, the strip of all pages below. */
export function AssetPages({ lang, assetId, preview }: { lang: Lang; assetId: string; preview: PreviewView }) {
  const { key, ended, onDenied, onLoaded, restart } = usePreviewKey(assetId, preview.id);
  const [at, setAt] = useState(0);
  const pages = preview.pages;
  const n = pages.length;
  const page = pages[Math.min(at, n - 1)];
  const img = (size: 'thumb' | 'lg', p: (typeof pages)[number], className: string, alt: string) =>
    key && (
      <img
        src={previewPageUrl(assetId, preview.id, p.n, size, key)} alt={alt} className={className} loading={size === 'thumb' ? 'lazy' : undefined}
        draggable={false} onContextMenu={(e) => e.preventDefault()}
        onError={() => onDenied(key)} onLoad={() => onLoaded(key)}
      />
    );

  return (
    <div className="p-5 space-y-4">
      {ended ? <KeyEnded lang={lang} onRestart={restart} /> : page && (
        <>
          <figure className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-white/[0.03]"
            style={{ aspectRatio: `${page.w} / ${page.h}` }} aria-busy={!key}>
            {img('lg', page, 'w-full h-full object-contain select-none', t(lang, `Trang ${at + 1} / ${n}`, `Page ${at + 1} of ${n}`))}
            {n > 1 && (
              <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 flex justify-between pointer-events-none">
                <button type="button" className={`${navButton} pointer-events-auto`} disabled={at === 0} onClick={() => setAt(at - 1)} aria-label={t(lang, 'Trang trước', 'Previous page')}>
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button type="button" className={`${navButton} pointer-events-auto`} disabled={at === n - 1} onClick={() => setAt(at + 1)} aria-label={t(lang, 'Trang sau', 'Next page')}>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            <figcaption className="absolute right-2 bottom-2 px-2 h-6 inline-flex items-center rounded-full bg-white/90 dark:bg-black/60 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200">
              {at + 1} / {n}
            </figcaption>
          </figure>
          {n > 1 && (
            <ul className="flex gap-2 overflow-x-auto pb-1" aria-label={t(lang, 'Các trang', 'Pages')}>
              {pages.map((p, i) => (
                <li key={p.n} className="shrink-0">
                  <button type="button" onClick={() => setAt(i)} aria-current={i === at ? 'true' : undefined}
                    aria-label={t(lang, `Trang ${i + 1}`, `Page ${i + 1}`)}
                    className={`block w-24 aspect-[4/3] rounded-lg overflow-hidden border cursor-pointer ${i === at ? 'border-brand-cobalt ring-2 ring-brand-cobalt/30' : 'border-slate-200 dark:border-white/[0.08] hover:border-brand-cobalt/50'}`}>
                    {img('thumb', p, 'w-full h-full object-cover select-none', '')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {preview.strategy === 'office' && (
        <p className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-600 dark:text-slate-400">
          <FileCog className="w-4 h-4 mt-px shrink-0 text-slate-400" strokeWidth={2} aria-hidden />
          {CONVERTED_NOTE[lang]}
        </p>
      )}
      <PreviewNote lang={lang} />
    </div>
  );
}

/** The Document tab: one viewer, or the PDF and the Office document one after the other, each named. */
function Documents({ lang, assetId, documents }: { lang: Lang; assetId: string; documents: PreviewView[] }) {
  if (documents.length === 1) return <AssetPages key={documents[0].id} lang={lang} assetId={assetId} preview={documents[0]} />;
  return (
    <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
      {documents.map((d) => (
        <section key={d.id} aria-labelledby={`doc-${d.id}`}>
          <h3 id={`doc-${d.id}`} className={`px-5 pt-5 text-sm font-bold ${heading}`}>
            {d.strategy === 'office' ? t(lang, 'Tài liệu văn phòng (đã chuyển đổi)', 'Office document (converted)') : t(lang, 'Tài liệu PDF', 'PDF document')}
          </h3>
          <AssetPages lang={lang} assetId={assetId} preview={d} />
        </section>
      ))}
    </div>
  );
}

/**
 * Pages / Workflow / Document / Live preview tabs for PreviewPanel; empty while nothing is published or
 * previews are off (404). canReport adds the violation report under a live preview (not for the owner).
 */
export function usePreviewTabs(lang: Lang, assetId?: string, canReport = false) {
  const q = useQuery({
    queryKey: previewKeys.list(assetId ?? ''),
    queryFn: () => listPreviews(assetId!),
    enabled: !!assetId,
    retry: false,
    staleTime: 60_000,
  });
  const { pages, workflow, documents, site } = publishedPreviews(q.data ?? []);
  return {
    pages: pages && assetId ? { count: pages.pages.length, node: <AssetPages key={pages.id} lang={lang} assetId={assetId} preview={pages} /> } : undefined,
    pdf: documents && assetId ? {
      count: documents.reduce((n, d) => n + d.pages.length, 0),
      node: <Documents lang={lang} assetId={assetId} documents={documents} />,
    } : undefined,
    live: site && assetId ? { node: <SitePreview key={site.id} lang={lang} assetId={assetId} preview={site} canReport={canReport} /> } : undefined,
    workflow: workflow?.graph ? {
      count: workflow.graph.nodes.length,
      node: (
        <div className="p-5 space-y-4">
          <WorkflowGraph lang={lang} graph={workflow.graph} labels={workflow.labels} />
          <WorkflowNote lang={lang} />
        </div>
      ),
    } : undefined,
  };
}
