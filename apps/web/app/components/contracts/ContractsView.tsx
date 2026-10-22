'use client';
// The "Hợp đồng" menu item of both roles (spec 2026-10-21-dot2 D18): my contracts by side and status,
// or one contract when the dashboard holds its id (?contract= in the URL, a notification, Thuê).
import React, { useState } from 'react';

import { CONTRACT_NOTICES, contractStatusLabel, useMyContracts, type ContractListItem, type PartyRole } from '../../../lib/contracts';
import { formatDate } from '../../../lib/format';
import { FilterTabs, ProjectCard } from '../project-ui';
import ContractDetail, { type ContractTab } from './ContractDetail';
import { OverdueBadge } from './ProgressPanel';

type Lang = 'VN' | 'EN';
type Filter = 'all' | 'open' | 'signed' | 'closed';

const IN: Record<Filter, (s: ContractListItem['contract']['status']) => boolean> = {
  all: () => true,
  open: (s) => s === 'draft' || s === 'sent',
  signed: (s) => s === 'signed',
  closed: (s) => s === 'declined' || s === 'cancelled' || s === 'terminated',
};

interface ContractsViewProps {
  lang: Lang;
  /** The dashboard role picks the side the list starts on. */
  role: string;
  contractId?: string;
  onOpen: (id: string | null) => void;
  /** Tab the open contract starts on (?ctab=board); the dashboard keeps it in the URL through onTabChange. */
  initialTab?: ContractTab;
  onTabChange?: (tab: ContractTab) => void;
}

export default function ContractsView({ lang, role, contractId, onOpen, initialTab, onTabChange }: ContractsViewProps) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [side, setSide] = useState<PartyRole>(role === 'freelancer' ? 'freelancer' : 'client');
  const [filter, setFilter] = useState<Filter>('all');
  const items = useMyContracts(side).data ?? [];
  if (contractId) return <ContractDetail key={contractId} lang={lang} id={contractId} onBack={() => onOpen(null)} initialTab={initialTab} onTabChange={onTabChange} />;

  const shown = items.filter((x) => IN[filter](x.contract.status));
  return (
    <div className="space-y-5 text-left">
      <div className="space-y-1">
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">{t('Hợp đồng', 'Contracts')}</h2>
        {CONTRACT_NOTICES.map(([vn, en]) => (
          <p key={vn} className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
            {lang === 'VN' ? vn : en}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <FilterTabs
          ariaLabel={t('Vai trong hợp đồng', 'Side of the contract')}
          active={side}
          onChange={setSide}
          tabs={[
            { id: 'client', label: t('Tôi thuê', 'I hired') },
            { id: 'freelancer', label: t('Tôi được thuê', 'I was hired') },
          ]}
        />
        <FilterTabs
          ariaLabel={t('Trạng thái', 'Status')}
          active={filter}
          onChange={setFilter}
          tabs={(
            [
              ['all', 'Tất cả', 'All'],
              ['open', 'Đang soạn / chờ ký', 'Draft / awaiting'],
              ['signed', 'Đã ký', 'Signed'],
              ['closed', 'Đã đóng', 'Closed'],
            ] as const
          ).map(([id, vn, en]) => ({ id, label: t(vn, en), count: items.filter((x) => IN[id](x.contract.status)).length }))}
        />
      </div>
      {shown.length === 0 ? (
        <p className="text-xs text-text-muted">{t('Chưa có hợp đồng nào ở đây.', 'No contracts here yet.')}</p>
      ) : (
        shown.map((x) => (
          <ProjectCard
            key={x.contract.id}
            title={x.job_title}
            badges={
              <>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20">
                  {contractStatusLabel(x.contract.status, lang)}
                </span>
                {x.contract.status === 'signed' && <OverdueBadge level={x.progress_level} lang={lang} />}
              </>
            }
            meta={[
              { label: t('Phiên bản', 'Version'), value: x.contract.version },
              { label: t('Cập nhật', 'Updated'), value: formatDate(x.contract.updated_at, lang) },
            ]}
            actions={
              <button
                type="button"
                aria-label={t(`Mở hợp đồng ${x.job_title}`, `Open the contract ${x.job_title}`)}
                onClick={() => onOpen(x.contract.id)}
                className="px-3 py-1.5 rounded-xl bg-brand-cobalt text-white hover:opacity-90 text-xs font-bold cursor-pointer"
              >
                {t('Mở hợp đồng', 'Open contract')}
              </button>
            }
          />
        ))
      )}
    </div>
  );
}
