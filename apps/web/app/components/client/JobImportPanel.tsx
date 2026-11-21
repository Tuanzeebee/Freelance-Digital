'use client';
// "Create a job from a document" (ADR-059 §4.4). Inline under the AI bar, not a modal, so the
// Credit confirm dialog is the only dialog. Reading the file is free; the AI run costs Credits
// only after the usual confirm, and its result goes to the review panel, never straight into the form.
import React, { useEffect, useRef, useState } from 'react';
import { Download, FileUp, Loader2, X } from 'lucide-react';

import { ApiError, errorMessage } from '@/lib/api';
import { loadRun } from '@/lib/billing';
import { extractJobFile, IMPORT_ACCEPT, type ExtractedText } from '@/lib/jobImport';
import { useSession } from '@/lib/session';
import AiOptimizeButton, { type AiLabels } from '../billing/AiConfirmDialog';

type Lang = 'VN' | 'EN';
const tr = (lang: Lang, vn: string, en: string) => (lang === 'VN' ? vn : en);

interface Props {
  lang: Lang;
  /** The raw JSON of a succeeded job_import run. */
  onResult: (raw: string) => void;
  onClose: () => void;
  /** A file already picked (from the wizard's import button): read at once. */
  initialFile?: File;
  /** Where the confirmed run is remembered, so a reload resumes it instead of asking for the file again. */
  resumeKey?: string;
  /** True while the AI run is pending. */
  onBusy?: (busy: boolean) => void;
}

type State =
  | { s: 'pick' }
  | { s: 'resume' }
  | { s: 'reading'; name: string }
  | { s: 'ready'; name: string; doc: ExtractedText }
  | { s: 'error'; message: string };

function message(lang: Lang, err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'UNSUPPORTED_FORMAT') {
      return tr(lang, 'Định dạng chưa hỗ trợ. Hãy lưu lại thành .xlsx/.docx rồi tải lên (hỗ trợ .docx, .xlsx, .txt, .csv, .pdf).',
        'Format not supported. Save it as .xlsx/.docx and upload again (supported: .docx, .xlsx, .txt, .csv, .pdf).');
    }
    if (err.code === 'FILE_TOO_LARGE') return tr(lang, 'File tối đa 4 MB.', 'The file must be at most 4 MB.');
    if (err.code === 'EMPTY_DOCUMENT') return tr(lang, 'Không đọc được chữ nào trong tài liệu.', 'No text could be read from the document.');
  }
  return errorMessage(err, lang);
}

export default function JobImportPanel({ lang, onResult, onClose, initialFile, resumeKey, onBusy }: Props) {
  const accountId = useSession()?.accountId;
  const [st, setSt] = useState<State>(() => (!initialFile && loadRun(accountId, resumeKey) ? { s: 'resume' } : { s: 'pick' }));
  const [busy, setBusy] = useState(false);
  const busyChanged = React.useCallback((b: boolean) => { setBusy(b); onBusy?.(b); }, [onBusy]);
  const labels: AiLabels = {
    idle: tr(lang, 'Phân tích bằng AI', 'Analyse with AI'),
    running: tr(lang, 'AI đang đọc tài liệu…', 'AI is reading the document…'),
    title: tr(lang, 'Phân tích tài liệu bằng AI?', 'Analyse the document with AI?'),
    failed: (n) => tr(lang, `AI chưa phân tích được. Đã hoàn ${n} Credit.`, `The AI could not analyse it. ${n} Credits refunded.`),
    note: tr(lang, 'AI điền các trường từ tài liệu và đánh dấu chỗ chưa rõ. Bạn xem và chọn từng mục trước khi điền.',
      'The AI maps the document to fields and flags what is unclear. You review and pick each item before it is filled in.'),
  };
  const input = useRef<HTMLInputElement>(null);
  const fmt = (n: number) => n.toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US');
  const started = useRef(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setSt({ s: 'reading', name: file.name });
    try {
      setSt({ s: 'ready', name: file.name, doc: await extractJobFile(file) });
    } catch (err) {
      setSt({ s: 'error', message: message(lang, err) });
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  // The panel is keyed by the file, so this reads each picked file once.
  useEffect(() => {
    if (initialFile && !started.current) {
      started.current = true;
      void pick(initialFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  return (
    <section aria-label={tr(lang, 'Tạo job từ tài liệu', 'Create a job from a document')}
      className="rounded-2xl border border-slate-200/70 dark:border-slate-800/80 bg-white dark:bg-[#121824] shadow-2xs p-4 space-y-3 text-left">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{tr(lang, 'Tạo job từ tài liệu', 'Create a job from a document')}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
            {tr(lang,
              'Tải lên bản mô tả có sẵn (.docx, .xlsx, .txt, .csv, .pdf, tối đa 4 MB). Đọc file miễn phí; AI chỉ phân tích sau khi bạn xác nhận số Credit. File không được lưu lại.',
              'Upload a brief you already have (.docx, .xlsx, .txt, .csv, .pdf, up to 4 MB). Reading it is free; the AI analyses it only after you confirm the Credits. The file is not stored.')}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label={tr(lang, 'Đóng', 'Close')}
          className="p-1.5 -mr-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <X className="w-4 h-4" aria-hidden />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20 cursor-pointer focus-within:outline-2 focus-within:outline-blue-500 focus-within:outline-offset-2">
          <FileUp className="w-4 h-4" aria-hidden />
          {st.s === 'pick' ? tr(lang, 'Chọn tài liệu', 'Choose a document') : tr(lang, 'Chọn file khác', 'Choose another file')}
          <input ref={input} type="file" accept={IMPORT_ACCEPT} className="sr-only" disabled={st.s === 'reading' || busy}
            onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        <span className="text-xs text-slate-500 dark:text-slate-400">{tr(lang, 'Chưa có tài liệu? Tải mẫu:', 'No document yet? Templates:')}</span>
        <a href="/templates/prova-job-template.docx" download className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline underline-offset-[3px]">
          <Download className="w-3.5 h-3.5" aria-hidden />Word
        </a>
        <a href="/templates/prova-job-template.xlsx" download className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline underline-offset-[3px]">
          <Download className="w-3.5 h-3.5" aria-hidden />Excel
        </a>
      </div>

      {st.s === 'reading' && (
        <p role="status" className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" aria-hidden />
          {tr(lang, `Đang đọc ${st.name}…`, `Reading ${st.name}…`)}
        </p>
      )}
      {st.s === 'resume' && (
        <AiOptimizeButton lang={lang} action="job_import" variant="primary" text="" onApply={onResult}
          onBusy={busyChanged} resumeKey={resumeKey} labels={labels} />
      )}
      {st.s === 'error' && <p role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">{st.message}</p>}
      {st.s === 'ready' && (
        <div className="space-y-2.5">
          <p role="status" className="text-xs font-bold text-slate-700 dark:text-slate-200">
            {tr(lang, `Đọc được ${fmt(st.doc.chars)} ký tự từ ${st.name}.`, `Read ${fmt(st.doc.chars)} characters from ${st.name}.`)}
            {st.doc.truncated && (
              <span className="block font-medium text-amber-700 dark:text-amber-400">
                {tr(lang, `Tài liệu dài, AI chỉ đọc ${fmt(st.doc.chars)} ký tự đầu.`, `The document is long; the AI reads only the first ${fmt(st.doc.chars)} characters.`)}
              </span>
            )}
          </p>
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap p-3 rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 font-sans leading-relaxed">
            {st.doc.text.slice(0, 500)}{st.doc.text.length > 500 ? '…' : ''}
          </pre>
          <div>
            <AiOptimizeButton
              lang={lang}
              action="job_import"
              variant="primary"
              text={st.doc.text}
              onApply={onResult}
              onBusy={busyChanged}
              resumeKey={resumeKey}
              labels={labels}
            />
          </div>
        </div>
      )}
    </section>
  );
}
