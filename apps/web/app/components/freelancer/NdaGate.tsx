"use client";

import React, { useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Lock, X } from 'lucide-react';

import { ApiError, errorMessage } from '../../../lib/api';
import { NDA_DISCLAIMER, useJobMutations, useJobNda, type JobView } from '../../../lib/jobs';
import { useDialogFocus } from '../../../lib/useDialogFocus';
import type { Lang } from '../marketplace/ui';

const T = {
  VN: {
    title: 'Ký NDA để xem chi tiết',
    desc: 'Job này bảo mật. Mô tả, tệp đính kèm và liên kết thiết kế chỉ mở sau khi bạn ký NDA.',
    open: 'Đọc và ký NDA',
    dialogTitle: 'Thoả thuận bảo mật (NDA)',
    agree: 'Tôi đã đọc và đồng ý NDA này',
    sign: 'Ký NDA',
    signing: 'Đang ký...',
    changed: 'NDA vừa thay đổi, vui lòng đọc lại.',
    login: 'Đăng nhập để ký NDA',
    forbidden: 'Chỉ tài khoản freelancer ký được NDA.',
    loading: 'Đang tải...',
    retry: 'Thử lại',
    close: 'Đóng',
  },
  EN: {
    title: 'Sign the NDA to see the details',
    desc: 'This job is confidential. Its description, attachments and design link open once you sign the NDA.',
    open: 'Read and sign the NDA',
    dialogTitle: 'Non-disclosure agreement (NDA)',
    agree: 'I have read and agree to this NDA',
    sign: 'Sign NDA',
    signing: 'Signing...',
    changed: 'The NDA has just changed, please read it again.',
    login: 'Sign in to sign the NDA',
    forbidden: 'Only freelancer accounts can sign an NDA.',
    loading: 'Loading...',
    retry: 'Try again',
    close: 'Close',
  },
};

// What a freelancer sees on a confidential job they have not signed: the public summary and the way to sign.
export default function NdaGate({ lang, view }: { lang: Lang; view: JobView }) {
  const t = T[lang];
  const [dialog, setDialog] = useState<{ trigger: HTMLElement } | null>(null);

  return (
    <section className="bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800/80 rounded-[2.5rem] p-6 md:p-8 space-y-5 shadow-sm text-left">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-600 flex items-center justify-center shrink-0">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">{t.title}</h2>
      </div>
      {view.job.summary && (
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">{view.job.summary}</p>
      )}
      <p className="text-[11px] font-bold text-slate-400">{t.desc}</p>
      <button
        type="button"
        onClick={(e) => setDialog({ trigger: e.currentTarget })}
        className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-2xl shadow-lg shadow-blue-500/10 cursor-pointer active:scale-95 transition-all"
      >
        {t.open}
      </button>
      {dialog && <SignDialog lang={lang} jobId={view.job.id} returnFocusTo={dialog.trigger} onClose={() => setDialog(null)} />}
    </section>
  );
}

function SignDialog({ lang, jobId, returnFocusTo, onClose }: { lang: Lang; jobId: string; returnFocusTo: HTMLElement; onClose: () => void }) {
  const t = T[lang];
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  // The text is held back while a refetch runs, so what is signed is always what is on screen.
  const { data, isFetching, error, refetch } = useJobNda(jobId, true);
  const { acceptNda } = useJobMutations();
  const [agreed, setAgreed] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  useDialogFocus(dialogRef, onClose, returnFocusTo);

  // A guest gets 401 from the gateway on the NDA itself, or when the session lapses while reading.
  const message = (e: unknown) => {
    if (e instanceof ApiError) {
      if (e.status === 401) return t.login;
      if (e.code === 'NDA_CHANGED') return t.changed;
      if (e.code === 'FORBIDDEN') return t.forbidden;
    }
    return errorMessage(e, lang);
  };

  const sign = async () => {
    if (!data || !agreed || acceptNda.isPending) return;
    setFailure(null);
    try {
      await acceptNda.mutateAsync({ jobId, ndaHash: data.nda_hash });
      onClose();
    } catch (err) {
      setFailure(err);
      if (err instanceof ApiError && err.code === 'NDA_CHANGED') {
        setAgreed(false); // the new text has to be read and agreed again
        refetch();
      }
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
        className="w-full max-w-xl max-h-[85vh] outline-none bg-white dark:bg-[#121824] border border-slate-200/60 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col"
      >
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800/60">
          <h2 id={titleId} className="text-base font-extrabold text-slate-950 dark:text-white font-heading">{t.dialogTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-2 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-500 transition-all shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {failure != null && (
            <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">{message(failure)}</p>
          )}
          {isFetching ? (
            <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">{t.loading}</p>
          ) : error ? (
            <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
              <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-red-600 dark:text-red-400 font-bold">{message(error)}</p>
                <button type="button" onClick={() => refetch()} className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline cursor-pointer">
                  {t.retry}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Plain text node: line breaks kept, never parsed as markup. */}
              <pre tabIndex={0} className="whitespace-pre-wrap break-words font-sans text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/60 rounded-xl p-4">
                {data?.text}
              </pre>
              <label className="flex items-start gap-2.5 text-xs font-extrabold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => {
                    setAgreed(e.target.checked);
                    setFailure(null);
                  }}
                  className="mt-0.5 w-4 h-4 shrink-0 accent-blue-600"
                />
                <span>{t.agree}</span>
              </label>
            </>
          )}
          <p className="text-xs font-bold text-amber-700 dark:text-amber-400">{NDA_DISCLAIMER[lang === 'VN' ? 0 : 1]}</p>
        </div>

        {data && !isFetching && !error && (
          <div className="flex justify-end p-5 border-t border-slate-100 dark:border-slate-800/60">
            <button
              type="button"
              onClick={sign}
              disabled={!agreed || acceptNda.isPending}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-extrabold rounded-2xl shadow-lg shadow-blue-500/10 cursor-pointer active:scale-95 transition-all"
            >
              {acceptNda.isPending ? t.signing : t.sign}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
