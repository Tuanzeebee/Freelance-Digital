"use client";

import React, { useId, useRef } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Eye, X } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { useAccessLog, type JobView } from '../../../lib/jobs';
import { useDialogFocus } from '../../../lib/useDialogFocus';

interface JobAccessLogPanelProps {
  lang: 'VN' | 'EN';
  view: JobView;
  /** The element that opened the panel; focus goes back to it on close. */
  returnFocusTo?: HTMLElement | null;
  onClose: () => void;
}

// Right-hand drawer with the owner's access log of a confidential (nda) job: who opened the details or downloaded a file,
// newest first. The server never sends IP or user agent, so none is shown.
export default function JobAccessLogPanel({ lang, view, returnFocusTo, onClose }: JobAccessLogPanelProps) {
  const isVN = lang === 'VN';
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const { data, isLoading, error, refetch } = useAccessLog(view.job.id);
  // ponytail: first page only (50 rows), and the panel says so on `data.next_cursor`; add a "Xem thêm" button when owners need older rows.
  const entries = data?.items ?? []; // the server returns them newest first
  useDialogFocus(panelRef, onClose, returnFocusTo);

  const actionLabel = (a: { action: string; attachment_id: string | null }) => {
    if (a.action === 'download_nda') return isVN ? 'Tải file NDA' : 'Downloaded the NDA file';
    if (a.action !== 'download') return isVN ? 'Xem chi tiết' : 'Viewed details';
    const file = view.attachments.find((f) => f.id === a.attachment_id);
    if (!file) return isVN ? 'Tải tệp (đã xoá)' : 'Downloaded a file (removed)';
    return isVN ? `Tải tệp ${file.filename}` : `Downloaded ${file.filename}`;
  };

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
              {isVN ? 'Ai đã xem / tải' : 'Who viewed / downloaded'}
            </h2>
            <p className="text-[11px] font-bold text-slate-400 dark:text-slate-500 mt-0.5 truncate">{view.job.title}</p>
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

        <div className="flex-1 overflow-y-auto p-5">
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
          ) : entries.length === 0 ? (
            <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
              <Eye className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                {isVN ? 'Chưa ai mở tài liệu của job này.' : "Nobody has opened this job's documents yet."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {entries.map((e) => (
                <li key={e.id} className="bg-slate-50 dark:bg-slate-900/20 p-4 rounded-2xl border border-slate-100 dark:border-slate-800/40 space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">{e.account_id.slice(0, 8)}</span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 font-bold">{formatDate(e.at, lang)}</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 break-words">{actionLabel(e)}</p>
                </li>
              ))}
            </ul>
          )}
          {data?.next_cursor && entries.length > 0 && (
            <p className="mt-3 text-center text-[11px] font-bold text-slate-400 dark:text-slate-500">
              {isVN ? 'Đang hiện 50 lượt mới nhất.' : 'Showing the latest 50 entries.'}
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
}
