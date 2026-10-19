"use client";

import React, { useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { FileText, Loader2, Trash2, X } from 'lucide-react';

import { ApiError, errorMessage } from '../../../lib/api';
import { parseVND } from '../../../lib/format';
import { NDA_DISCLAIMER, uploadAttachment, useJobMutations, useNdaTemplates, type Job, type NdaArticle, type NdaInput, type NdaPreview, type ScanStatus } from '../../../lib/jobs';
import { useDialogFocus } from '../../../lib/useDialogFocus';
import MoneyInput from '../client/MoneyInput';
import NdaArticleEditor from './NdaArticleEditor';
import NdaDocument from './NdaDocument';

const T = {
  VN: {
    title: 'Tạo phiên bản NDA mới',
    sub: (n: number) => `Phiên bản hiện hành: ${n}. Phiên bản cũ và chữ ký cũ được giữ nguyên.`,
    template: 'Mẫu theo ngành',
    file: 'File PDF',
    choose: 'Mẫu NDA',
    penalty: 'Mức phạt vi phạm (VND)',
    pick: 'Chọn file PDF',
    replace: 'Chọn file khác',
    remove: 'Xoá file',
    scan: { pending: 'Đang quét an toàn...', clean: 'Đã quét: an toàn', rejected: 'Bị từ chối' } as Record<ScanStatus, string>,
    preview: 'Xem trước',
    back: 'Sửa lại',
    agree: 'Tôi xác nhận nội dung mới; freelancer đã ký sẽ phải ký lại',
    create: (n: number) => `Tạo phiên bản ${n}`,
    changed: 'NDA vừa đổi ở nơi khác, hãy xem lại.',
    exists: (n: number) => `Nội dung này trùng phiên bản ${n}.`,
    onlyPdf: 'Chỉ nhận file .pdf',
    fileHash: 'SHA-256 của file',
    close: 'Đóng',
  },
  EN: {
    title: 'New NDA version',
    sub: (n: number) => `Current version: ${n}. Older versions and signatures are kept.`,
    template: 'Industry template',
    file: 'PDF file',
    choose: 'NDA template',
    penalty: 'Breach penalty (VND)',
    pick: 'Choose a PDF',
    replace: 'Choose another file',
    remove: 'Remove file',
    scan: { pending: 'Scanning...', clean: 'Scanned: safe', rejected: 'Rejected' } as Record<ScanStatus, string>,
    preview: 'Preview',
    back: 'Edit',
    agree: 'I confirm the new text; freelancers who signed must sign again',
    create: (n: number) => `Create version ${n}`,
    changed: 'The NDA just changed elsewhere, please review it again.',
    exists: (n: number) => `This text equals version ${n}.`,
    onlyPdf: 'Only .pdf files',
    fileHash: 'SHA-256 of the file',
    close: 'Close',
  },
};

// The owner of an open nda job publishes a new NDA in two steps: preview (nothing stored),
// then an explicit confirmation of exactly that preview (its hash and the version it was
// built on). A change made elsewhere meanwhile is NDA_CHANGED: back to the preview.
export default function NdaVersionDialog({ lang, job, returnFocusTo, onClose }: { lang: 'VN' | 'EN'; job: Job; returnFocusTo: HTMLElement; onClose: () => void }) {
  const t = T[lang];
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose, returnFocusTo);
  const templates = useNdaTemplates().data ?? [];
  const { previewNdaVersion, createNdaVersion, removeAttachment } = useJobMutations();

  const [mode, setMode] = useState<'template' | 'file'>(job.nda_mode === 'file' ? 'file' : 'template');
  const [code, setCode] = useState(job.nda_mode === 'template' ? job.nda_template : 'general-v2');
  // null = the chosen template's own articles (loaded with the templates)
  const [articles, setArticles] = useState<NdaArticle[] | null>(job.nda_mode === 'template' ? job.nda_articles : null);
  const [penalty, setPenalty] = useState(job.nda_penalty_vnd ? String(job.nda_penalty_vnd) : '');
  const [file, setFile] = useState<{ id?: string; name: string; status: ScanStatus; reason?: string; uploading?: boolean } | null>(null);
  const [preview, setPreview] = useState<NdaPreview | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const tpl = templates.find((x) => x.code === code);
  const shown = articles ?? tpl?.articles ?? [];

  const input = (): NdaInput =>
    mode === 'file'
      ? { nda_mode: 'file', nda_file_id: file?.id ?? null }
      : { nda_mode: 'template', nda_template: code, nda_articles: shown, nda_penalty_vnd: parseVND(penalty) ?? 0 };

  const message = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'NDA_CHANGED') return t.changed;
    if (e instanceof ApiError && e.code === 'NDA_VERSION_EXISTS') return t.exists(Number((e.details as { version?: number })?.version));
    return errorMessage(e, lang);
  };

  // A file uploaded here is no version's yet, so the server lets it go: picking another one
  // deletes the previous (best effort), and "Xoá file" deletes it outright.
  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.pdf')) {
      setFailure(new Error(t.onlyPdf));
      return;
    }
    setFailure(null);
    const previous = file?.id;
    setFile({ name: f.name, status: 'pending', uploading: true });
    try {
      const done = await uploadAttachment(
        job.id,
        f,
        (s) => setFile((p) => ({ name: f.name, id: s.id ?? p?.id, status: s.scan_status ?? p?.status ?? 'pending', reason: s.reject_reason || p?.reason, uploading: true })),
        undefined,
        'nda',
      );
      setFile((p) => p && { ...p, uploading: false });
      if (previous && previous !== done.id) removeAttachment.mutateAsync({ jobId: job.id, attachmentId: previous }).catch(() => {});
    } catch (err) {
      setFile((p) => p && { ...p, uploading: false });
      setFailure(err);
    }
  };

  const removeFile = async () => {
    if (!file) return;
    setFailure(null);
    if (file.id) {
      try {
        await removeAttachment.mutateAsync({ jobId: job.id, attachmentId: file.id });
      } catch (err) {
        setFailure(err);
        return;
      }
    }
    setFile(null);
  };

  const doPreview = async () => {
    setFailure(null);
    try {
      setPreview(await previewNdaVersion.mutateAsync({ jobId: job.id, input: input() }));
      setAgreed(false);
    } catch (err) {
      setFailure(err);
    }
  };

  const doCreate = async () => {
    if (!preview || !agreed) return;
    setFailure(null);
    try {
      await createNdaVersion.mutateAsync({ jobId: job.id, input: input(), baseVersion: preview.base_version, confirmedHash: preview.terms.nda_hash });
      onClose();
    } catch (err) {
      setFailure(err);
      if (err instanceof ApiError && err.code === 'NDA_CHANGED') setPreview(null);
    }
  };

  const busy = previewNdaVersion.isPending || createNdaVersion.isPending;
  const BTN = 'px-5 py-2.5 text-xs font-extrabold rounded-xl cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-all';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="w-full max-w-3xl max-h-[90vh] outline-none bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col"
      >
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800/60">
          <div>
            <h2 id={titleId} className="text-base font-extrabold text-slate-950 dark:text-white font-heading">{t.title}</h2>
            <p className="text-[11px] font-bold text-slate-400 mt-0.5">{t.sub(job.nda_version)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t.close} className="p-2 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 rounded-xl text-slate-500 shrink-0 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {failure != null && <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">{message(failure)}</p>}

          {preview ? (
            preview.terms.mode === 'file' ? (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
                <p className="flex items-center gap-2 font-extrabold text-slate-800 dark:text-slate-200">
                  <FileText className="w-4 h-4" aria-hidden />
                  {preview.terms.file?.filename}
                </p>
                <p className="text-slate-500">
                  {t.fileHash}: <span className="font-mono break-all">{preview.terms.nda_hash}</span>
                </p>
              </div>
            ) : (
              <NdaDocument lang={lang} terms={preview.terms} jobId={job.id} />
            )
          ) : (
            <>
              <div role="radiogroup" aria-label={t.title} className="flex gap-2">
                {(['template', 'file'] as const).map((m) => (
                  <label key={m} className={`px-3 py-2 rounded-xl border text-xs font-extrabold cursor-pointer ${mode === m ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20' : 'border-slate-200 dark:border-slate-800'}`}>
                    <input type="radio" name="nda-version-mode" className="mr-2" checked={mode === m} onChange={() => setMode(m)} />
                    {t[m]}
                  </label>
                ))}
              </div>
              {mode === 'template' ? (
                <div className="space-y-3">
                  <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                    {t.choose}
                    <select
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value);
                        setArticles(null);
                      }}
                      className="mt-1 block w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-xs"
                    >
                      {templates.map((x) => (
                        <option key={x.code} value={x.code}>{x.name}</option>
                      ))}
                    </select>
                  </label>
                  <div className="space-y-1">
                    <span className="block text-xs font-extrabold text-slate-700 dark:text-slate-300">{t.penalty}</span>
                    <MoneyInput value={penalty} onChange={setPenalty} ariaLabel={t.penalty} placeholder="50.000.000" />
                  </div>
                  <NdaArticleEditor lang={lang} articles={shown} template={tpl} onChange={setArticles} />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-extrabold ${file?.uploading ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                      <FileText className="w-4 h-4" aria-hidden />
                      {file ? t.replace : t.pick}
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        aria-label={t.file}
                        disabled={file?.uploading}
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = ''; // picking the same file again still fires onChange
                          pickFile(f);
                        }}
                      />
                    </label>
                    {file && (
                      <button
                        type="button"
                        onClick={removeFile}
                        disabled={file.uploading}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/50 text-xs font-extrabold text-rose-600 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden />
                        {t.remove}
                      </button>
                    )}
                  </div>
                  {file && (
                    <p className={`text-xs font-bold ${file.status === 'rejected' ? 'text-rose-500' : file.status === 'clean' ? 'text-emerald-600' : 'text-slate-500'}`}>
                      {file.name}: {t.scan[file.status]}
                      {file.reason ? ` (${file.reason})` : ''}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
          <p className="text-xs font-bold text-amber-700 dark:text-amber-400">{NDA_DISCLAIMER[lang === 'VN' ? 0 : 1]}</p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 p-5 border-t border-slate-100 dark:border-slate-800/60">
          {preview ? (
            <>
              <label className="flex items-start gap-2 text-xs font-extrabold text-slate-800 dark:text-slate-200 cursor-pointer sm:mr-auto">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-blue-600" />
                <span>{t.agree}</span>
              </label>
              <button type="button" onClick={() => setPreview(null)} className={`${BTN} border border-slate-200 dark:border-slate-800 text-slate-600`}>
                {t.back}
              </button>
              <button type="button" onClick={doCreate} disabled={!agreed || busy} className={`${BTN} bg-blue-600 hover:bg-blue-700 text-white`}>
                {createNdaVersion.isPending && <Loader2 className="inline w-3.5 h-3.5 mr-1 animate-spin" aria-hidden />}
                {t.create(preview.terms.version)}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={doPreview}
              disabled={busy || (mode === 'file' && file?.status !== 'clean')}
              className={`${BTN} bg-blue-600 hover:bg-blue-700 text-white`}
            >
              {previewNdaVersion.isPending && <Loader2 className="inline w-3.5 h-3.5 mr-1 animate-spin" aria-hidden />}
              {t.preview}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
