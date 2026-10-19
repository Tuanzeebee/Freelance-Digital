"use client";

import React, { useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { NDA_DISCLAIMER, useJobNda } from '../../../lib/jobs';
import { useDialogFocus } from '../../../lib/useDialogFocus';
import NdaTermsView from '../nda/NdaTermsView';

interface NdaPreviewDialogProps {
  lang: 'VN' | 'EN';
  jobId: string;
  /** The button that opened the dialog; focus goes back to it on close. */
  returnFocusTo: HTMLElement;
  onClose: () => void;
  /** Publish mode (ADR-014 C2): the client ticks a confirmation and publishes with the hash on screen. */
  onConfirm?: (ndaHash: string) => Promise<void>;
}

// The NDA a freelancer would be asked to sign, as the server renders it from the job's saved fields.
export default function NdaPreviewDialog({ lang, jobId, returnFocusTo, onClose, onConfirm }: NdaPreviewDialogProps) {
  const isVN = lang === 'VN';
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  // Text held back while a refetch is running: after an edit the cached copy is the old NDA.
  const { data, isFetching, error, refetch } = useJobNda(jobId, true);
  useDialogFocus(dialogRef, onClose, returnFocusTo);
  const [agreed, setAgreed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const confirm = async () => {
    if (!onConfirm || !data || !agreed || confirming) return;
    setConfirming(true);
    try {
      await onConfirm(data.nda_hash);
    } finally {
      setConfirming(false);
    }
  };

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
            data && <NdaTermsView lang={lang} terms={data} jobId={jobId} />
          )}
          <p className="text-xs font-bold text-amber-700 dark:text-amber-400">{NDA_DISCLAIMER[isVN ? 0 : 1]}</p>
        </div>

        {onConfirm && data && !isFetching && !error && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-t border-slate-100 dark:border-slate-800/60">
            <label className="flex items-start gap-2.5 text-xs font-extrabold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 shrink-0 accent-blue-600" />
              <span>{isVN ? 'Tôi đã đọc và xác nhận đúng nội dung NDA này' : 'I have read and confirm this exact NDA'}</span>
            </label>
            <button
              type="button"
              onClick={confirm}
              disabled={!agreed || confirming}
              className="px-6 py-3 shrink-0 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-extrabold rounded-2xl cursor-pointer transition-all"
            >
              {isVN ? 'Xác nhận NDA & Đăng job' : 'Confirm NDA & publish'}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
