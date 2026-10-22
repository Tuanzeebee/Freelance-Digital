"use client";

import React, { useId, useState } from 'react';

import { ApiError, errorMessage } from '../../../lib/api';
import { MAX_INVITE_MESSAGE, useJobMutations, type InviteResult } from '../../../lib/jobs';
import { Dialog, DIALOG_BTN } from '../project-ui';

interface InviteDialogProps {
  lang: 'VN' | 'EN';
  jobId: string;
  freelancerIds: string[];
  onClose: () => void;
  /** After the server answered; the dialog stays open on the result until closed. */
  onDone?: (r: InviteResult) => void;
}

// Invites up to 20 freelancers to apply (spec 2026-10-20-dot1 D7), with an optional message. The server refuses a
// message carrying contact details, and the whole batch past the per-job quota.
export default function InviteDialog({ lang, jobId, freelancerIds, onClose, onDone }: InviteDialogProps) {
  const isVN = lang === 'VN';
  const t = (vn: string, en: string) => (isVN ? vn : en);
  const [ids] = useState(freelancerIds); // the people the dialog was opened for, even if the caller's selection resets
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<InviteResult | null>(null);
  // the former contractor of a terminated contract on this job is never invited again (Đợt 3 B7)
  const skippedFormer = result?.skipped.filter((x) => x.reason === 'former_contractor').length ?? 0;
  const skippedBefore = (result?.skipped.length ?? 0) - skippedFormer;
  const { invite } = useJobMutations();
  const messageId = useId();
  const length = [...message.trim()].length;

  const send = () =>
    invite.mutate(
      { jobId, freelancerIds: ids, message: message.trim() },
      {
        onSuccess: (r) => {
          setResult(r);
          onDone?.(r);
        },
      },
    );

  const failure = (err: unknown) => {
    if (err instanceof ApiError && err.code === 'INVITATION_LIMIT') {
      const d = (err.details ?? {}) as { daily_left?: number; total_left?: number };
      return t(
        `Hôm nay còn mời được ${d.daily_left ?? 0} người; job này còn ${d.total_left ?? 0} lời mời`,
        `You can invite ${d.daily_left ?? 0} more today; this job has ${d.total_left ?? 0} invitations left`,
      );
    }
    if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && (err.details as { fields?: Record<string, string> } | undefined)?.fields?.message) {
      return t('Lời nhắn không được có số điện thoại, email hay link liên hệ.', 'The message cannot contain a phone number, email or contact link.');
    }
    return errorMessage(err, lang);
  };

  return (
    <Dialog
      title={t(`Mời ${ids.length} người ứng tuyển`, `Invite ${ids.length} to apply`)}
      onClose={onClose}
      actions={
        result ? (
          <button type="button" onClick={onClose} className={DIALOG_BTN.primary}>
            {t('Đóng', 'Close')}
          </button>
        ) : (
          <>
            <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
              {t('Huỷ', 'Cancel')}
            </button>
            <button type="button" onClick={send} disabled={length > MAX_INVITE_MESSAGE || invite.isPending} className={DIALOG_BTN.primary}>
              {invite.isPending ? t('Đang gửi...', 'Sending...') : t('Gửi lời mời', 'Send invitations')}
            </button>
          </>
        )
      }
    >
      {result ? (
        <p role="status" className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
          {t(`Đã mời ${result.invited.length} người`, `Invited ${result.invited.length}`)}
          {skippedBefore > 0 && t(`; ${skippedBefore} người đã được mời hoặc đã ứng tuyển trước đó`, `; ${skippedBefore} had already been invited or applied`)}
          {skippedFormer > 0 &&
            t(
              `; ${skippedFormer} người từng bị chấm dứt hợp đồng ở job này nên không được mời lại`,
              `; ${skippedFormer} had a contract on this job terminated and cannot be invited again`,
            )}
        </p>
      ) : (
        <>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed">
            {t(
              'Freelancer tự đặt giá và thời gian khi ứng tuyển. Lời mời không mở NDA: job bảo mật vẫn cần ký NDA để xem chi tiết.',
              'Freelancers set their own price and time when they apply. An invitation does not open the NDA: a confidential job still needs it signed.',
            )}
          </p>
          <div className="space-y-1.5">
            <label htmlFor={messageId} className="text-[11px] font-extrabold text-text-muted uppercase tracking-wider">
              {t('Lời nhắn (không bắt buộc)', 'Message (optional)')}
            </label>
            <textarea
              id={messageId}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1320] text-xs text-slate-800 dark:text-slate-200"
            />
            <div className="flex justify-between gap-3 text-[10px] font-bold">
              <span className="text-text-muted">{t('Không ghi số điện thoại, email hay link liên hệ.', 'No phone numbers, emails or contact links.')}</span>
              <span className={length > MAX_INVITE_MESSAGE ? 'text-red-600 dark:text-red-400' : 'text-text-muted'}>
                {length}/{MAX_INVITE_MESSAGE}
              </span>
            </div>
          </div>
          {invite.error && (
            <p role="alert" className="text-xs font-bold text-red-600 dark:text-red-400">
              {failure(invite.error)}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}
