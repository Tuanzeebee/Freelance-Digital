'use client';
// The signed contracts of one side with the progress of their task boards (plan 2026-10-21-dot2-phan-b,
// B14): the "Đang thực hiện" tab of the client's job manager and the freelancer's "Đang làm" menu item.
import React from 'react';

import { useMyContracts, type PartyRole } from '../../../lib/contracts';
import { ProgressBar } from '../project-ui';
import ContractListCard from './ContractListCard';

type Lang = 'VN' | 'EN';

interface InProgressViewProps {
  lang: Lang;
  role: PartyRole;
  /** Opens the contract on its task board. */
  onOpen: (contractId: string) => void;
}

export default function InProgressView({ lang, role, onOpen }: InProgressViewProps) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const signed = (useMyContracts(role).data ?? []).filter((x) => x.contract.status === 'signed');
  if (signed.length === 0) {
    return (
      <div data-tour="inprogress-list" className="p-12 text-center rounded-3xl bg-white dark:bg-[#121824] border border-dashed border-border-primary/60">
        <p className="text-sm font-bold text-slate-700 dark:text-slate-300">{t('Chưa có hợp đồng nào đang thực hiện', 'No contracts in progress')}</p>
        <p className="text-xs text-text-muted mt-1">
          {t('Hợp đồng xuất hiện ở đây sau khi cả hai bên đã ký.', 'A contract appears here once both parties have signed.')}
        </p>
      </div>
    );
  }
  return (
    <div data-tour="inprogress-list" className="space-y-4">
      {signed.map((x) => (
        <ContractListCard
          key={x.contract.id}
          item={x}
          lang={lang}
          onOpen={onOpen}
          board
        >
          {x.board ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-xs font-bold text-slate-900 dark:text-white">
                <span>{x.board.percent}%</span>
                {x.board.overdue > 0 && (
                  <span className="text-red-600 dark:text-red-400">{t(`${x.board.overdue} thẻ quá hạn`, `${x.board.overdue} overdue cards`)}</span>
                )}
              </div>
              <ProgressBar value={x.board.percent} label={t('Tiến độ hoàn thành', 'Completion')} />
            </div>
          ) : (
            <p className="text-xs text-text-muted">{t('Chưa có bảng', 'No board yet')}</p>
          )}
        </ContractListCard>
      ))}
    </div>
  );
}
