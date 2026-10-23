'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Columns2, Eye, FileText } from 'lucide-react';

import { portfolioLabel, rightsLabel, type ContractInput, type ContractView, type PartyInput } from '../../../lib/contracts';
import { formatVND } from '../../../lib/format';
import { formatDeadline } from '../../../lib/jobs';
import ContractDocument from './ContractDocument';
import styles from './contract-compose.module.css';

/** A local summary of edits. The saved document and its signing hash remain server-owned. */
export default function ContractDraftPreview({ v, input, party, lang }: {
  v: ContractView; input: ContractInput; party: PartyInput; lang: 'VN' | 'EN';
}) {
  const t = (vn: string, en: string) => lang === 'VN' ? vn : en;
  const [saved, setSaved] = useState(false);
  const [compact, setCompact] = useState(false);
  const freelancer = v.parties.find((p) => p.role === 'freelancer');
  const total = input.milestones.reduce((sum, m) => sum + m.amount_vnd, 0);
  return (
    <aside aria-label={t('Xem trước hợp đồng', 'Contract preview')} className={styles.preview}>
      <div className={styles.previewToolbar}>
        <button type="button" aria-pressed={!saved} onClick={() => setSaved(false)}><Eye size={18} aria-hidden="true" />{t('Xem trước', 'Preview')}</button>
        <button type="button" aria-pressed={saved} onClick={() => setSaved(true)}><FileText size={18} aria-hidden="true" />{t('Văn bản đã lưu', 'Saved document')}</button>
        <button type="button" aria-pressed={compact} disabled={saved} onClick={() => setCompact(!compact)}><Columns2 size={18} aria-hidden="true" />{t('Dạng thu gọn', 'Compact view')}</button>
      </div>
      {saved ? <ContractDocument v={v} lang={lang} /> : (
        <div className={styles.previewCanvas} tabIndex={0} aria-label={t('Nội dung xem trước', 'Preview content')}>
          <article className={`${styles.previewPaper} ${compact ? styles.compact : ''}`}>
            <header className={styles.paperHeader}>
              <strong><Image src="/prova-logo-cobalt.svg" width={28} height={28} alt="" />Prova</strong>
              <div>{t('Hợp đồng dịch vụ', 'Service contract')}<small>{v.job_title}<br />v{v.contract.version}</small></div>
            </header>
            <h3>{t('BẢN XEM TRƯỚC ĐIỀU KHOẢN', 'TERMS PREVIEW')}</h3>
            <p className={styles.previewNotice}>{t('Chưa lưu · Chưa ký — đây là bản tóm tắt dữ liệu đang soạn.', 'Unsaved · Unsigned — a summary of the terms being edited.')}</p>
            <p>{t('Hợp đồng được thiết lập giữa các bên dưới đây:', 'The contract is between the following parties:')}</p>
            <div className={styles.partyGrid}>
              <section><h4>{t('Bên thuê (Client)', 'Client')}</h4><p>{party.legal_name || t('Chưa điền tên pháp lý', 'Legal name not entered')}</p><p>{party.address || t('Chưa điền địa chỉ', 'Address not entered')}</p></section>
              <section><h4>{t('Bên được thuê (Freelancer)', 'Freelancer')}</h4><p>{freelancer?.legal_name || t('Chưa điền tên pháp lý', 'Legal name not entered')}</p><p>{freelancer?.address || t('Chưa điền địa chỉ', 'Address not entered')}</p></section>
            </div>
            <section><h4>{t('1. Nội dung công việc', '1. Scope of work')}</h4><p>{v.job_title}</p></section>
            <section><h4>{t('2. Milestone và giá trị', '2. Milestones and value')}</h4>
              <div className={styles.total}>{t('Tổng giá trị', 'Total value')}<strong>{formatVND(total)}</strong></div>
              <ol className={styles.previewMilestones}>{input.milestones.map((m, i) => <li key={i}><strong>{m.title || t(`Milestone ${i + 1}`, `Milestone ${i + 1}`)}</strong><span>{formatVND(m.amount_vnd)} · {t('Hạn', 'Due')}: {formatDeadline(m.due_date)}</span><small>{t(`Nghiệm thu: ${m.review_days} ngày · Sửa tối đa: ${m.max_revisions} lần`, `Review: ${m.review_days} days · Up to ${m.max_revisions} revisions`)}</small></li>)}</ol>
            </section>
            <section><h4>{t('3. Quyền với sản phẩm', '3. Rights in the work')}</h4><div className={styles.termsBox}><strong>{rightsLabel(input.rights_kind, lang)}</strong><p>{t('Lãnh thổ', 'Territory')}: {input.territory || '—'}</p>{input.field && <p>{t('Lĩnh vực', 'Field')}: {input.field}</p>}{input.rights_kind !== 'assignment' && <p>{t('Thời hạn license', 'License term')}: {input.license_term_months} {t('tháng', 'months')}</p>}<p>{portfolioLabel(input.portfolio, lang)}{input.portfolio === 'after_days' && ` · ${input.portfolio_days} ${t('ngày', 'days')}`}</p></div></section>
            <footer>{t('Bản demo: Prova chưa thu, giữ hay chi tiền. Văn bản đầy đủ và mã SHA-256 được máy chủ xác định sau khi lưu.', 'Demo: Prova does not collect, hold or pay money. The server determines the full document and SHA-256 after saving.')}</footer>
          </article>
        </div>
      )}
    </aside>
  );
}
