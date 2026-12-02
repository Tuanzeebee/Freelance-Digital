'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ChevronDown, CircleDashed, CircleMinus, XCircle } from 'lucide-react';

import {
  checkTitle, checkTone, checkedLine, doesNotProveLine, evidenceLine, neverCheckedLabel, notCheckedLines, statusLabel, useVerification,
  type Check, type CheckTone,
} from '@/lib/verification';

import styles from './VerificationReport.module.css';
import { ErrorBox, Lang, Shimmer, card, heading, t } from './ui';

const ICON: Record<CheckTone, React.ElementType> = { good: CheckCircle2, info: CircleDashed, warn: AlertTriangle, bad: XCircle, muted: CircleMinus };

function CheckRow({ lang, assetId, check: c }: { lang: Lang; assetId: string; check: Check }) {
  const tone = checkTone(c);
  const Icon = ICON[tone];
  const rows: [string, React.ReactNode][] = [
    [t(lang, 'Đã kiểm', 'Checked'), checkedLine(lang, c)],
    [t(lang, 'Chưa kiểm', 'Not checked'), notCheckedLines(lang, c).map((line) => <span key={line} className="block">{line}</span>)],
    [t(lang, 'Bằng chứng', 'Evidence'), c.receipt_id
      ? <>{evidenceLine(lang, c)} <Link href={`/verify?asset=${assetId}#receipt-${c.receipt_id}`} className="text-brand-cobalt hover:underline">{t(lang, 'Tự kiểm biên nhận', 'Check the receipt yourself')}</Link></>
      : evidenceLine(lang, c)],
    [t(lang, 'Không chứng minh', 'Does not prove'), doesNotProveLine(lang, c) || t(lang, 'bất kỳ điều gì', 'anything')],
  ];
  return (
    <li className={styles.check} data-testid="verification-check" data-check={c.id} data-tone={tone}>
      <details>
        <summary className={styles.summary}>
          <Icon className={styles.icon} strokeWidth={2} aria-hidden="true" />
          <span className={styles.what}>
            <span className={`${styles.title} ${heading}`}>{checkTitle(lang, c.id)}</span>
            <span className={styles.line}>{checkedLine(lang, c)}</span>
          </span>
          <span className={styles.status}>{statusLabel(lang, c)}</span>
          <ChevronDown className={styles.chevron} strokeWidth={2} aria-hidden="true" />
        </summary>
        <dl className={styles.facts}>
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </details>
    </li>
  );
}

/** What Prova checked, did not check and cannot prove about one asset. No total score on purpose. */
export default function VerificationReport({ lang, assetId, className = '' }: { lang: Lang; assetId: string; className?: string }) {
  const q = useVerification(assetId);
  if (q.isLoading) return <Shimmer className={`h-72 rounded-[.875rem] ${className}`} />;
  if (q.error) return <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />;
  const checks = q.data?.checks ?? [];
  const never = q.data?.not_checked ?? [];
  return (
    <section className={`${card} ${styles.report} ${className}`} aria-labelledby="verification-title">
      <h2 id="verification-title" className={heading}>{t(lang, 'Báo cáo kiểm tra', 'Check report')}</h2>
      <p className={styles.lead}>
        {t(lang, 'Mỗi mục ghi rõ đã kiểm gì, chưa kiểm gì và kết quả không chứng minh điều gì. Không có điểm tổng.',
          'Each line says what was checked, what was not, and what the result does not prove. There is no total score.')}
        {q.data?.evidence_status === 'unavailable' && <> {t(lang, 'Chưa có biên nhận ký số cho tài sản này.', 'No signed receipt exists for this asset yet.')}</>}
        {q.data?.evidence_status === 'pending' && <> {t(lang, 'Biên nhận ký số đang được tạo; các dòng dưới đây tạm lấy từ bản ghi cũ.', 'Signed receipts are being made; until then the lines below come from older records.')}</>}
      </p>
      {checks.length > 0
        ? <ul className={styles.checks}>{checks.map((c) => <CheckRow key={c.id} lang={lang} assetId={assetId} check={c} />)}</ul>
        : <p className={styles.lead}>{t(lang, 'Không có mục kiểm tra nào được ghi lại cho tài sản này.', 'No check is recorded for this asset.')}</p>}
      {never.length > 0 && (
        <div className={styles.never}>
          <h3 className={heading}>{t(lang, 'Prova không kiểm những điều này', 'Prova does not check these')}</h3>
          <ul>{never.map((code) => <li key={code}>{neverCheckedLabel(lang, code)}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
