"use client";

import React from 'react';
import { AlertTriangle, Mail } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import { formatDate } from '../../../lib/format';
import { useJobMutations, useMyInvitations, type Invitation } from '../../../lib/jobs';
import { ProjectCard } from '../project-ui';
import ChatOpenError from '../workspace/chat/ChatOpenError';
import { useOpenChatAbout } from '../workspace/chat/useOpenChatAbout';

interface MyInvitationsViewProps {
  lang: 'VN' | 'EN';
  onOpenJob: (jobId: string) => void;
}

const BADGE = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border';
const GREY = 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700/60';
const STATUS: Record<Invitation['status'], [string, string, string]> = {
  invited: ['Mới', 'New', 'bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 border-blue-100 dark:border-blue-900/30'],
  viewed: ['Đã xem', 'Seen', GREY],
  applied: ['Đã ứng tuyển', 'Applied', 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'],
  declined: ['Đã từ chối', 'Declined', GREY],
};

// Invitations to apply the freelancer received (spec 2026-10-20-dot1 D7/D8). An invitation does not open an nda job;
// the job page still asks for the NDA.
export default function MyInvitationsView({ lang, onOpenJob }: MyInvitationsViewProps) {
  const isVN = lang === 'VN';
  const t = (vn: string, en: string) => (isVN ? vn : en);
  const { data, isLoading, error, refetch } = useMyInvitations();
  const { declineInvitation } = useJobMutations();
  // The client invited this freelancer, so the job can be the chat topic without revealing anything (ADR-034).
  const chat = useOpenChatAbout();
  const items = data ?? [];

  return (
    <div className="space-y-6 text-left">
      <ChatOpenError lang={lang} failed={chat.failed} hidden={chat.hidden} />
      <div className="border-b border-slate-200/60 dark:border-slate-800/60 pb-5">
        <h1 className="text-2xl md:text-3xl font-extrabold font-heading tracking-tight text-slate-900 dark:text-white">{t('Lời mời', 'Invitations')}</h1>
        <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 font-semibold mt-1">
          {t('Client mời bạn ứng tuyển. Bạn tự đặt giá và thời gian khi gửi đề xuất.', 'Clients invited you to apply. You set your own price and time.')}
        </p>
      </div>

      {declineInvitation.error && (
        <p role="alert" className="text-[11px] font-bold text-red-600 dark:text-red-400">
          {errorMessage(declineInvitation.error, lang)}
        </p>
      )}

      {isLoading ? (
        <p role="status" className="text-xs font-bold text-slate-400 text-center py-10">
          {t('Đang tải...', 'Loading...')}
        </p>
      ) : error ? (
        <div role="alert" className="bg-red-50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/20 rounded-2xl p-4 flex gap-3">
          <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs text-red-600 dark:text-red-400 font-bold">{errorMessage(error, lang)}</p>
            <button type="button" onClick={() => refetch()} className="mt-2 text-[11px] font-extrabold text-brand-cobalt hover:underline cursor-pointer">
              {t('Thử lại', 'Try again')}
            </button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-[#121824] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
          <Mail className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-sm font-extrabold text-slate-900 dark:text-white">{t('Chưa có lời mời nào.', 'No invitations yet.')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map(({ invitation: i, job_title, job_status }) => {
            const [vn, en, tone] = STATUS[i.status];
            return (
              <ProjectCard
                key={i.id}
                title={job_title}
                badges={
                  <>
                    <span className={`${BADGE} ${tone}`}>{isVN ? vn : en}</span>
                    {job_status === 'closed' && <span className={`${BADGE} ${GREY}`}>{t('Job đã đóng', 'Job closed')}</span>}
                  </>
                }
                meta={[{ label: t('Nhận lúc', 'Received'), value: formatDate(i.created_at, lang) }]}
                actions={
                  <>
                    {job_status === 'open' && (
                      <button type="button" onClick={() => onOpenJob(i.job_id)} className="text-[11px] text-brand-cobalt dark:text-blue-400 font-extrabold hover:underline cursor-pointer">
                        {t('Xem job & ứng tuyển', 'View job & apply')}
                      </button>
                    )}
                    <button type="button" disabled={chat.opening} onClick={() => chat.open({ kind: 'job', id: i.job_id })} className="text-[11px] text-brand-cobalt dark:text-blue-400 font-extrabold hover:underline cursor-pointer disabled:opacity-60">
                      {t('Nhắn khách hàng', 'Message client')}
                    </button>
                    {(i.status === 'invited' || i.status === 'viewed') && (
                      <button
                        type="button"
                        onClick={() => declineInvitation.mutate(i.id)}
                        disabled={declineInvitation.isPending}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {t('Từ chối', 'Decline')}
                      </button>
                    )}
                  </>
                }
              >
                {/* Plain text node: line breaks kept, links never turned into anchors. */}
                {i.message && (
                  <div className="space-y-1">
                    <p className="text-[9px] font-extrabold text-text-muted uppercase tracking-wider">{t('Lời nhắn của client', "Client's message")}</p>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">{i.message}</p>
                  </div>
                )}
              </ProjectCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
