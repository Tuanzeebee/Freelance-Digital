"use client";

import React, { useEffect, useId, useRef } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Clock, Users, X } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { formatDate, formatVND } from '../../../lib/format';
import { useJobProposals } from '../../../lib/jobs';

interface JobApplicantsPanelProps {
  lang: 'VN' | 'EN';
  jobId: string;
  jobTitle: string;
  /** The element that opened the panel; focus goes back to it on close. */
  returnFocusTo?: HTMLElement | null;
  onClose: () => void;
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

// Right-hand drawer listing a job's proposals (server order: newest first). Opened from the applicants counter on a
// job card; focus moves in on open and returns to the trigger on close.
export default function JobApplicantsPanel({ lang, jobId, jobTitle, returnFocusTo, onClose }: JobApplicantsPanelProps) {
  const isVN = lang === 'VN';
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const { data, isLoading, error, refetch } = useJobProposals(jobId);
  const proposals = data ?? []; // the server returns them newest first
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const trigger = returnFocusTo ?? (document.activeElement as HTMLElement | null);
    const panel = panelRef.current;
    panel?.querySelector<HTMLElement>('button')?.focus();

    // On document, not on the dialog: clicking plain text can leave focus on <body>, where a dialog-level handler never fires.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'Tab' && panel) {
        const els = panel.querySelectorAll<HTMLElement>(FOCUSABLE);
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        const active = document.activeElement;
        if (!panel.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && (active === first || active === panel)) {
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
      trigger?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per open
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex justify-end bg-slate-950/40 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="h-full w-full max-w-md outline-none bg-white dark:bg-[#121824] border-l border-slate-200/60 dark:border-slate-800 shadow-xl flex flex-col"
      >
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800/60">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-extrabold text-slate-950 dark:text-white font-heading">
              {isVN ? 'Người ứng tuyển' : 'Applicants'}
            </h2>
            <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 mt-0.5 truncate">{jobTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isVN ? 'Đóng' : 'Close'}
            className="p-2 bg-slate-50 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-500 transition-all shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {isLoading ? (
            <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">
              {isVN ? 'Đang tải...' : 'Loading...'}
            </p>
          ) : error ? (
            <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
              <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
                <button type="button" onClick={() => refetch()} className="mt-2 text-[11px] font-extrabold text-[#0052FF] dark:text-blue-400 hover:underline">
                  {isVN ? 'Thử lại' : 'Try again'}
                </button>
              </div>
            </div>
          ) : proposals.length === 0 ? (
            <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
              <Users className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">{isVN ? 'Chưa có ai ứng tuyển' : 'No applicants yet'}</p>
              <p className="text-xs text-slate-400 mt-1">
                {isVN ? 'Đề xuất của freelancer sẽ hiện ở đây ngay khi được gửi.' : 'Freelancer proposals show up here as soon as they are sent.'}
              </p>
            </div>
          ) : (
            proposals.map((p) => (
              <article key={p.id} className="bg-slate-50 dark:bg-slate-900/20 p-4 rounded-2xl border border-slate-100 dark:border-slate-800/40 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-extrabold text-slate-900 dark:text-white">{formatVND(p.price_vnd)}</span>
                  <span className="px-2.5 py-0.5 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 text-[10px] font-extrabold rounded-md border border-blue-100 dark:border-blue-900/30 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {isVN ? `${p.days} ngày` : `${p.days} days`}
                  </span>
                </div>
                {/* Plain text node: line breaks kept, links never turned into anchors. */}
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">{p.cover_letter}</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 font-bold">
                  {isVN ? 'Gửi lúc: ' : 'Sent: '}
                  {formatDate(p.created_at, lang)}
                </p>
              </article>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}
