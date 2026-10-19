"use client";

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

import { errorMessage } from '../../../lib/api';
import { MAX_PDF_PAGES } from '../../../lib/jobs';

const T = {
  VN: {
    loading: 'Đang tải file NDA...',
    retry: 'Thử lại',
    tooMany: (n: number) => `File dài ${n} trang, quá ${MAX_PDF_PAGES} trang để xem tại đây. Hãy tải về để đọc toàn bộ trước khi ký.`,
    download: 'Tải file PDF',
    page: (i: number, n: number) => `Trang ${i} / ${n}`,
  },
  EN: {
    loading: 'Loading the NDA file...',
    retry: 'Try again',
    tooMany: (n: number) => `The file has ${n} pages, more than the ${MAX_PDF_PAGES} shown here. Download it and read all of it before signing.`,
    download: 'Download the PDF',
    page: (i: number, n: number) => `Page ${i} of ${n}`,
  },
};

type State = { kind: 'loading' } | { kind: 'error'; error: unknown } | { kind: 'ready'; pages: number };

// Draws a PDF NDA page by page with pdf.js into canvases: the file is never opened by the
// browser's own viewer or run as a document, and eval stays off (CVE-2024-4367). `load`
// fetches the bytes once; the download button reuses them, so reading and saving is one
// logged download (download_nda), not two.
export default function PdfViewer({ lang, load, filename }: { lang: 'VN' | 'EN'; load: () => Promise<ArrayBuffer>; filename: string }) {
  const t = T[lang];
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const pagesRef = useRef<HTMLDivElement>(null);
  const bytes = useRef<ArrayBuffer | null>(null);
  const docRef = useRef<PDFDocumentProxy | null>(null);

  // 1. fetch (once) and parse
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = bytes.current ?? (await load());
        bytes.current = data;
        const pdfjs = await import('pdfjs-dist');
        // Copied into public/ by predev/prebuild from the installed pdfjs-dist (same version);
        // bundling it instead breaks Next 14's minifier, which parses the .mjs worker as a script.
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        // pdf.js may transfer the buffer to its worker: hand it a copy and keep ours for the download.
        const doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false }).promise;
        if (cancelled) return;
        docRef.current = doc;
        setState({ kind: 'ready', pages: doc.numPages });
      } catch (err) {
        if (!cancelled) setState({ kind: 'error', error: err });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load, attempt]);

  // 2. draw, once the canvases are on the page
  const pages = state.kind === 'ready' ? state.pages : 0;
  useEffect(() => {
    const doc = docRef.current;
    if (!doc || !pages || pages > MAX_PDF_PAGES) return;
    let cancelled = false;
    (async () => {
      try {
        for (let i = 1; i <= pages && !cancelled; i++) {
          const page = await doc.getPage(i);
          const viewport = page.getViewport({ scale: 1.5 });
          const canvas = pagesRef.current?.querySelector<HTMLCanvasElement>(`canvas[data-page="${i}"]`);
          const ctx = canvas?.getContext('2d');
          if (!canvas || !ctx) continue;
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvasContext: ctx, viewport }).promise;
        }
      } catch (err) {
        if (!cancelled) setState({ kind: 'error', error: err });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pages]);

  const save = () => {
    if (!bytes.current) return;
    const url = URL.createObjectURL(new Blob([bytes.current], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  if (state.kind === 'loading') {
    return <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">{t.loading}</p>;
  }
  if (state.kind === 'error') {
    return (
      <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
        <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
        <div>
          <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(state.error, lang)}</p>
          <button
            type="button"
            onClick={() => {
              setState({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
            className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer">
            {t.retry}
          </button>
        </div>
      </div>
    );
  }
  const downloadBtn = (
    <button type="button" onClick={save} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
      <Download className="w-3.5 h-3.5" aria-hidden />
      {t.download}
    </button>
  );
  if (state.pages > MAX_PDF_PAGES) {
    return (
      <div className="space-y-3">
        <p role="note" className="text-xs font-bold text-amber-700 dark:text-amber-400">{t.tooMany(state.pages)}</p>
        {downloadBtn}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div ref={pagesRef} className="space-y-3">
        {Array.from({ length: state.pages }, (_, i) => (
          <canvas key={i} data-page={i + 1} aria-label={t.page(i + 1, state.pages)} className="mx-auto block w-full max-w-[210mm] bg-white shadow-sm border border-slate-200" />
        ))}
      </div>
      {downloadBtn}
    </div>
  );
}
