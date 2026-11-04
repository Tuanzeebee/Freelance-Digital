'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Download, ImageOff, X } from 'lucide-react';

import { useAttachmentImage, type Attachment } from '@/lib/jobs';
import { useDialogFocus } from '@/lib/useDialogFocus';

import { Shimmer } from '../marketplace/ui';

type Lang = 'VN' | 'EN';
const t = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

/** True once el has been on screen (always true where IntersectionObserver is missing). */
function useSeen(ref: React.RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setSeen(true);
    }, { rootMargin: '200px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [ref, seen]);
  return seen;
}

function Thumb({ lang, jobId, a, onOpen, onDownload }: {
  lang: Lang; jobId: string; a: Attachment; onOpen: (url: string) => void; onDownload: (a: Attachment) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const { data: url, isError } = useAttachmentImage(jobId, a, seen);
  return (
    <div ref={ref} className="w-[120px] h-[120px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40">
      {url ? (
        <button type="button" onClick={() => onOpen(url)} aria-label={t(lang, `Mở ${a.filename}`, `Open ${a.filename}`)} className="w-full h-full">
          <img src={url} alt={a.filename} className="w-full h-full object-cover" />
        </button>
      ) : isError ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-2 text-center text-[11px] font-bold text-slate-500">
          <ImageOff className="w-5 h-5" aria-hidden="true" />
          <span className="w-full truncate" title={a.filename}>{a.filename}</span>
          <button type="button" onClick={() => onDownload(a)} aria-label={t(lang, `Tải về ${a.filename}`, `Download ${a.filename}`)}
            className="inline-flex items-center gap-1 text-blue-600 hover:underline">
            <Download className="w-3.5 h-3.5" aria-hidden="true" />{t(lang, 'Tải về', 'Download')}
          </button>
        </div>
      ) : <Shimmer className="w-full h-full" />}
    </div>
  );
}

/** A 40px thumbnail of one of the owner's approved images (the wizard's file list). */
export function AttachmentThumb({ jobId, id, mime }: { jobId: string; id: string; mime: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const { data: url } = useAttachmentImage(jobId, { id, mime_type: mime } as Attachment, seen);
  return (
    <div ref={ref} className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800">
      {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : <Shimmer className="w-full h-full" />}
    </div>
  );
}

function Viewer({ lang, a, url, onDownload, onClose }: {
  lang: Lang; a: Attachment; url: string; onDownload: (a: Attachment) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(ref, onClose);
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/90 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={a.filename} tabIndex={-1} className="relative w-full max-w-5xl outline-none">
        <div className="absolute right-2 top-2 z-10 flex gap-2">
          <button type="button" onClick={() => onDownload(a)} aria-label={t(lang, `Tải về ${a.filename}`, `Download ${a.filename}`)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/90 px-3 py-2 text-xs font-bold text-slate-900 hover:bg-white">
            <Download className="w-4 h-4" aria-hidden="true" />{t(lang, 'Tải về', 'Download')}
          </button>
          <button type="button" onClick={onClose} aria-label={t(lang, 'Đóng', 'Close')} className="rounded-lg bg-white/90 p-2 text-slate-900 hover:bg-white">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <img src={url} alt={a.filename} className="w-full max-h-[85vh] object-contain rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Approved image attachments of a job as a grid of 120px thumbnails (ADR-035). Each is fetched only once
 * it scrolls into view; a click opens it large, with a download button.
 */
export function AttachmentImages({ lang, jobId, items, onDownload }: {
  lang: Lang; jobId: string; items: Attachment[]; onDownload: (a: Attachment) => void;
}) {
  const [open, setOpen] = useState<{ a: Attachment; url: string } | null>(null);
  if (!items.length) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {items.map((a) => <Thumb key={a.id} lang={lang} jobId={jobId} a={a} onOpen={(url) => setOpen({ a, url })} onDownload={onDownload} />)}
      </div>
      {open && <Viewer lang={lang} a={open.a} url={open.url} onDownload={onDownload} onClose={() => setOpen(null)} />}
    </>
  );
}
