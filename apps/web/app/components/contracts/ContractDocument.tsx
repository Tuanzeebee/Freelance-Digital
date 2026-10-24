'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Download, FileJson, FileText, Maximize2, Minimize2, Minus, Plus, Printer } from 'lucide-react';

import type { ContractView } from '../../../lib/contracts';
import styles from './contract-detail.module.css';

type Lang = 'VN' | 'EN';
type Format = 'txt' | 'json';

function download(v: ContractView, format: Format) {
  const content = format === 'txt' ? v.doc_text : JSON.stringify({
    contract: v.contract, terms: v.terms, contract_hash: v.contract_hash,
    doc_text: v.doc_text, signatures: v.signatures,
  }, null, 2);
  const url = URL.createObjectURL(new Blob([content], { type: format === 'txt' ? 'text/plain;charset=utf-8' : 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `contract-${v.contract.id}-v${v.contract.version}.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Print the exact server document in a separate window, without dashboard navigation or forms. */
function printDocument(v: ContractView): boolean {
  const preview = window.open('', '_blank', 'width=900,height=900');
  if (!preview) return false;
  preview.opener = null;
  preview.document.title = v.job_title;
  preview.document.documentElement.lang = 'vi';
  const style = preview.document.createElement('style');
  style.textContent = '@page{size:A4;margin:20mm}body{margin:24px;color:#0f172a}pre{font:14px/1.7 Arial,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere}';
  preview.document.head.appendChild(style);
  const text = preview.document.createElement('pre');
  text.textContent = v.doc_text;
  preview.document.body.appendChild(text);
  preview.focus();
  preview.print();
  return true;
}

export function ContractFiles({ v, lang }: { v: ContractView; lang: Lang }) {
  const t = (vn: string, en: string) => lang === 'VN' ? vn : en;
  return (
    <section aria-label={t('Tệp hợp đồng', 'Contract files')} className={styles.card}>
      <h3>{t('Tệp hợp đồng', 'Contract files')}</h3>
      <div className={styles.fileList}>
        {(['txt', 'json'] as const).map((format) => {
          const Icon = format === 'txt' ? FileText : FileJson;
          const label = format === 'txt' ? t('Văn bản hợp đồng (TXT)', 'Contract text (TXT)') : t('Dữ liệu hợp đồng (JSON)', 'Contract data (JSON)');
          return (
            <button key={format} type="button" className={styles.file} onClick={() => download(v, format)} aria-label={format === 'txt' ? t('Tải văn bản hợp đồng (TXT)', 'Download contract text (TXT)') : t('Tải dữ liệu hợp đồng (JSON)', 'Download contract data (JSON)')}>
              <span className={styles.fileIcon}><Icon size={20} aria-hidden="true" /></span>
              <span className={styles.fileName}><span>{label}</span><small>v{v.contract.version} · {t('Tải từ dữ liệu hiện tại', 'Export current data')}</small></span>
              <span className={styles.fileDownload}><Download size={17} aria-hidden="true" /></span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function ContractDocument({ v, lang }: { v: ContractView; lang: Lang }) {
  const t = (vn: string, en: string) => lang === 'VN' ? vn : en;
  const [zoom, setZoom] = useState(100);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState('');
  const print = () => setError(printDocument(v) ? '' : t('Trình duyệt đã chặn cửa sổ in. Hãy cho phép cửa sổ bật lên và thử lại.', 'The browser blocked the print window. Allow pop-ups and try again.'));
  return (
    <section aria-label={t('Văn bản hợp đồng', 'Contract document')} className={`${styles.viewer} ${expanded ? styles.expanded : ''}`}>
      <div className={styles.toolbar} role="toolbar" aria-label={t('Công cụ đọc hợp đồng', 'Document tools')}>
        <span className={styles.documentMode}><FileText size={18} aria-hidden="true" />{t('Xem văn bản', 'Document view')}</span>
        <div className={styles.zoom}>
          <button type="button" aria-label={t('Thu nhỏ văn bản', 'Zoom out')} disabled={zoom <= 75} onClick={() => setZoom(zoom - 25)}><Minus size={17} aria-hidden="true" /></button>
          <button type="button" aria-label={t('Đặt lại tỷ lệ 100%', 'Reset zoom to 100%')} onClick={() => setZoom(100)}>{zoom}%</button>
          <button type="button" aria-label={t('Phóng to văn bản', 'Zoom in')} disabled={zoom >= 150} onClick={() => setZoom(zoom + 25)}><Plus size={17} aria-hidden="true" /></button>
        </div>
        <span className={styles.toolbarVersion}>v{v.contract.version}</span>
        <div className={styles.toolbarActions}>
          <button type="button" aria-label={t('Mở rộng vùng đọc', 'Expand document')} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={19} aria-hidden="true" /> : <Maximize2 size={19} aria-hidden="true" />}</button>
          <button type="button" aria-label={t('Tải văn bản TXT', 'Download TXT')} onClick={() => download(v, 'txt')}><Download size={19} aria-hidden="true" /></button>
          <button type="button" aria-label={t('In / lưu PDF', 'Print / save PDF')} onClick={print}><Printer size={19} aria-hidden="true" /></button>
        </div>
      </div>
      {error && <p role="alert" className={styles.printError}>{error}</p>}
      <div className={styles.documentCanvas} tabIndex={0} aria-label={t('Nội dung văn bản hợp đồng', 'Contract document content')}>
        <div className={styles.paper}>
          <div className={styles.paperHeader} aria-hidden="true"><strong><Image src="/prova-logo-cobalt.svg" width={28} height={28} alt="" /> Prova</strong><span>{t('Văn bản hợp đồng', 'Contract document')}<br />v{v.contract.version}</span></div>
          <pre style={{ fontSize: `${14 * zoom / 100}px` }}>{v.doc_text.split(/(^\d+\.\s+[^\n]+$)/m).map((part, i) => /^\d+\.\s/.test(part) ? <strong key={i}>{part}</strong> : part)}</pre>
          <footer>SHA-256 <span>{v.contract_hash}</span></footer>
        </div>
      </div>
    </section>
  );
}
