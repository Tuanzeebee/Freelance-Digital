"use client";

import React, { useEffect, useId, useRef } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { NDA_DISCLAIMER, useJobNda } from '../../../lib/jobs';

interface NdaPreviewDialogProps {
  lang: 'VN' | 'EN';
  jobId: string;
  /** The button that opened the dialog; focus goes back to it on close. */
  returnFocusTo: HTMLElement;
  onClose: () => void;
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

// The NDA a freelancer would be asked to sign, as the server renders it from the job's saved fields. Same focus
// handling as JobApplicantsPanel: focus moves in on open, Tab stays inside, Escape closes, focus returns to the trigger.
export default function NdaPreviewDialog({ lang, jobId, returnFocusTo, onClose }: NdaPreviewDialogProps) {
  const isVN = lang === 'VN';
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  // Text held back while a refetch is running: after an edit the cached copy is the old NDA.
  const { data, isFetching, error, refetch } = useJobNda(jobId, true);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const trigger = returnFocusTo;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>('button')?.focus();

    // On document, not on the dialog: clicking plain text can leave focus on <body>, where a dialog-level handler never fires.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'Tab' && dialog) {
        const els = dialog.querySelectorAll<HTMLElement>(FOCUSABLE);
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        const active = document.activeElement;
        if (!dialog.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && (active === first || active === dialog)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      trigger.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per open
  }, []);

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
        className="w-full max-w-xl max-h-[85vh] outline-none bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col"
      >
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800/60">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-extrabold text-slate-950 dark:text-white font-heading">
              {isVN ? 'Xem trước NDA' : 'NDA preview'}
            </h2>
            <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 mt-0.5">
              {isVN ? 'Văn bản freelancer sẽ ký, tạo từ các trường bạn đã lưu.' : 'The text a freelancer will sign, built from the fields you saved.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isVN ? 'Đóng' : 'Close'}
            className="p-2 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-500 transition-all shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {isFetching ? (
            <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">
              {isVN ? 'Đang tải...' : 'Loading...'}
            </p>
          ) : error ? (
            <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
              <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
                <button type="button" onClick={() => refetch()} className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer">
                  {isVN ? 'Thử lại' : 'Try again'}
                </button>
              </div>
            </div>
          ) : (
            // Plain text node: line breaks kept, never parsed as markup.
            <pre tabIndex={0} className="whitespace-pre-wrap break-words font-sans text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/60 rounded-xl p-4">
              {data?.text}
            </pre>
          )}
          <p className="text-xs font-bold text-amber-700 dark:text-amber-400">{NDA_DISCLAIMER[isVN ? 0 : 1]}</p>
        </div>
      </motion.div>
    </div>
  );
}
