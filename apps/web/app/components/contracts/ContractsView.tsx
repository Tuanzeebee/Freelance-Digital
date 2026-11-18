'use client';
// The "Hợp đồng" menu item of both roles (spec 2026-10-21-dot2 D18): my contracts by side and status,
// or one contract when the dashboard holds its id (?contract= in the URL, a notification, Thuê).
import React, { useState } from 'react';
import { Info, FileText } from 'lucide-react';

import { CONTRACT_NOTICES, useMyContracts, type ContractListItem, type PartyRole } from '../../../lib/contracts';
import { FilterTabs } from '../project-ui';
import ContractDetail, { type ContractTab } from './ContractDetail';
import ContractListCard from './ContractListCard';
import styles from './contracts.module.css';

type Lang = 'VN' | 'EN';
type Filter = 'all' | 'open' | 'signed' | 'closed';

const IN: Record<Filter, (s: ContractListItem['contract']['status']) => boolean> = {
  all: () => true,
  open: (s) => s === 'draft' || s === 'sent',
  signed: (s) => s === 'signed',
  closed: (s) => s === 'declined' || s === 'cancelled' || s === 'terminated' || s === 'completed',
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
    <div className="min-w-0 text-left">
      <div className="space-y-2">
        <h2 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl dark:text-white">{t('Hợp đồng', 'Contracts')}</h2>
        <p className="flex items-start gap-2 text-sm text-amber-600 dark:text-amber-400"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{t('Vui lòng đọc kỹ các điều khoản trước khi ký.', 'Please read the terms carefully before signing.')}</p>
        {CONTRACT_NOTICES.map(([vn, en]) => (
          <p key={vn} className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'VN' ? vn : en}
          </p>
        ))}
      </div>
      <div data-tour="contracts-filters" className={styles.filters}>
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
        <div data-tour="contracts-list" className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-[#121824]">
          <FileText aria-hidden="true" className="mx-auto mb-3 size-9 text-blue-400" />
          <p className="text-sm text-text-muted">{t('Chưa có hợp đồng nào ở đây.', 'No contracts here yet.')}</p>
        </div>
      ) : (
        <div data-tour="contracts-list" className="space-y-3">{shown.map((x) => <ContractListCard key={x.contract.id} item={x} lang={lang} onOpen={onOpen} />)}</div>
      )}
    </div>
  );
}
