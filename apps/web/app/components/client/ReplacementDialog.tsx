'use client';
// Hiring after a termination (Đợt 3 B11): the new draft may start from the job's terminated contract, its
// terms and the milestones the client keeps. The milestones not done yet, by the old board's progress
// (milestone_progress, computed by the server), are ticked to begin with.
import React, { useState } from 'react';

import { defaultCopySeqs, useBoard } from '../../../lib/boards';
import type { Contract } from '../../../lib/contracts';
import { formatVND } from '../../../lib/format';
import { formatDeadline, vnToday } from '../../../lib/jobs';
import { Dialog, DIALOG_BTN } from '../project-ui';

export interface CopyChoice {
  contractId: string;
  milestoneSeqs: number[];
}

interface ReplacementDialogProps {
  lang: 'VN' | 'EN';
  /** The job's terminated contract. */
  previous: Contract;
  /** Who is hired, for the title line. */
  name: string;
  pending: boolean;
  trigger: HTMLElement;
  onClose: () => void;
  /** undefined: a draft from the proposal, as without a previous contract. */
  onConfirm: (copy: CopyChoice | undefined) => Promise<unknown>;
}

export default function ReplacementDialog({ lang, previous, name, pending, trigger, onClose, onConfirm }: ReplacementDialogProps) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const board = useBoard(previous.id).data;
  const [copy, setCopy] = useState(true);
  // null until the old board loads: then the milestones not done are picked
  const [picked, setPicked] = useState<number[] | null>(null);
  const seqs = picked ?? (board ? defaultCopySeqs(board.milestone_progress ?? []) : []);
  const today = vnToday(new Date());
  const toggle = (seq: number) => setPicked(seqs.includes(seq) ? seqs.filter((x) => x !== seq) : [...seqs, seq].sort((a, b) => a - b));
  const confirm = () => onConfirm(copy ? { contractId: previous.id, milestoneSeqs: seqs } : undefined);
  return (
    <Dialog
      title={t('Thuê người thay thế', 'Hire a replacement')}
      onClose={onClose}
      returnFocusTo={trigger}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
            {t('Quay lại', 'Back')}
          </button>
          <button type="button" disabled={pending || (copy && !board)} onClick={confirm} className={DIALOG_BTN.primary}>
            {t('Tạo hợp đồng', 'Draft the contract')}
          </button>
        </>
      }
    >
      <p className="text-xs text-text-muted">
        {t(`Soạn hợp đồng mới với ${name}. Bạn vẫn sửa được mọi điều khoản trước khi gửi.`, `Draft a new contract with ${name}. You can still edit every term before sending it.`)}
      </p>
      <label className="flex items-start gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
        <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} className="mt-0.5" />
        <span>{t('Chép điều khoản và milestone từ hợp đồng trước', 'Copy the terms and milestones of the previous contract')}</span>
      </label>
      {copy && !board && <p className="text-[11px] text-text-muted">{t('Đang tải các milestone…', 'Loading the milestones…')}</p>}
      {copy && board && (
        <fieldset className="space-y-1.5">
          <legend className="text-[10px] font-extrabold text-text-muted uppercase tracking-wider mb-1">{t('Milestone chép sang', 'Milestones to copy')}</legend>
          {board.milestones.map((ms) => {
            const progress = board.milestone_progress?.find((p) => p.seq === ms.seq);
            return (
              <label key={ms.seq} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={seqs.includes(ms.seq)} onChange={() => toggle(ms.seq)} className="mt-0.5" />
                <span>
                  <span className="font-bold">{ms.title}</span> · {formatVND(ms.amount_vnd)} · {t('hạn', 'due')} {formatDeadline(ms.due_date)} ·{' '}
                  {progress && progress.units_total > 0 ? t(`${progress.percent}% xong`, `${progress.percent}% done`) : t('chưa có task', 'no tasks')}
                  {ms.due_date < today && seqs.includes(ms.seq) && (
                    <span className="block text-[11px] font-bold text-amber-700 dark:text-amber-400">
                      {t('Hạn đã qua: sửa hạn trong hợp đồng mới trước khi gửi.', 'The due date has passed: change it in the new contract before sending.')}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
    </Dialog>
  );
}
