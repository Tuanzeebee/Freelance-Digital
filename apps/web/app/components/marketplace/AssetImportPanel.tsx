'use client';
// "AI fills the form from the bundle" (spec 2026-12-07 §3.3), the asset twin of JobImportPanel. Reading
// the .zip is free and local; the AI run costs Credits only after the usual confirm (AiConfirmDialog:
// running, offline, failed + refunded, resume after a reload), and its result goes to the review
// panel, never straight into the form.
import React, { useEffect, useState } from 'react';
import { FileArchive, Loader2, X } from 'lucide-react';

import { ApiError, errorMessage } from '@/lib/api';
import { readBundleDigest, type BundleDigest } from '@/lib/assetImport';
import { loadRun } from '@/lib/billing';
import { BundleError } from '@/lib/bundleHash';
import { useSession } from '@/lib/session';

import AiOptimizeButton, { type AiLabels } from '../billing/AiConfirmDialog';
import { Lang, t } from './ui';
import styles from './upload-asset.module.css';

interface Props {
  lang: Lang;
  /** The picked .zip: read at once. Absent when only a run confirmed before a reload is resumed. */
  file?: File;
  /** Where the confirmed run is remembered, so a reload resumes it. */
  resumeKey?: string;
  /** The raw JSON of a succeeded asset_draft_fill run. */
  onResult: (raw: string) => void;
  onClose: () => void;
  /** True while the AI run is pending. */
  onBusy?: (busy: boolean) => void;
}

type State =
  | { s: 'resume' }
  | { s: 'reading'; name: string }
  | { s: 'ready'; name: string; digest: BundleDigest }
  | { s: 'error'; message: string };

function message(lang: Lang, err: unknown): string {
  if (err instanceof BundleError) {
    return {
      not_zip: t(lang, 'File này không phải tệp .zip hợp lệ.', 'This file is not a valid .zip archive.'),
      encrypted: t(lang, 'Gói có tệp đặt mật khẩu nên AI không đọc được. Hãy nén lại không đặt mật khẩu.', 'The bundle has password-protected files the AI cannot read. Zip it again without a password.'),
      unsupported_method: t(lang, 'Gói dùng kiểu nén chưa hỗ trợ. Hãy nén lại bằng ZIP thường.', 'The bundle uses an unsupported compression. Zip it again as a standard ZIP.'),
      corrupt: t(lang, 'Gói bị hỏng, không đọc được. Hãy nén lại rồi chọn lại.', 'The bundle is damaged and cannot be read. Zip it again and pick it again.'),
      too_large: t(lang, 'Gói có quá nhiều tệp để đọc trên trình duyệt. Bạn vẫn tự điền form được.', 'The bundle has too many files to read in the browser. You can still fill in the form yourself.'),
    }[err.code];
  }
  if (err instanceof ApiError && err.code === 'EMPTY_DOCUMENT') return t(lang, 'Gói không có tệp nào để đọc.', 'The bundle has no files to read.');
  return errorMessage(err, lang);
}

export default function AssetImportPanel({ lang, file, resumeKey, onResult, onClose, onBusy }: Props) {
  const accountId = useSession()?.accountId;
  const [st, setSt] = useState<State>(() =>
    file ? { s: 'reading', name: file.name } : loadRun(accountId, resumeKey) ? { s: 'resume' } : { s: 'error', message: '' });
  const fmt = (n: number) => n.toLocaleString(lang === 'VN' ? 'vi-VN' : 'en-US');
  const labels: AiLabels = {
    idle: t(lang, 'Phân tích bằng AI', 'Analyse with AI'),
    running: t(lang, 'AI đang đọc gói…', 'AI is reading the bundle…'),
    title: t(lang, 'Phân tích gói bằng AI?', 'Analyse the bundle with AI?'),
    failed: (n) => t(lang, `AI chưa phân tích được gói. Đã hoàn ${n} Credit.`, `The AI could not analyse the bundle. ${n} Credits refunded.`),
    note: t(lang,
      'AI đề xuất tiêu đề, mô tả, danh mục, loại tài sản và tag từ gói. Giấy phép và giá chỉ đề xuất khi README ghi rõ. Bạn xem và chọn từng mục trước khi điền.',
      'The AI suggests the title, description, category, asset type and tags from the bundle. License and price only when the README states them. You review and pick each item before it is filled in.'),
  };

  // The panel is keyed by the file, so each picked file is read once.
  useEffect(() => {
    if (!file) return;
    let live = true;
    readBundleDigest(file).then(
      (digest) => live && setSt({ s: 'ready', name: file.name, digest }),
      (err) => live && setSt({ s: 'error', message: message(lang, err) }),
    );
    return () => { live = false; };
  }, [file, lang]);

  // Enter in a field inside the upload <form> must not submit the upload.
  const noSubmit = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault(); };

  return (
    <section className={styles.aiPanel} aria-label={t(lang, 'AI đọc gói', 'AI reads the bundle')} onKeyDown={noSubmit}>
      <div className={styles.aiHead}>
        <div>
          <h3>{t(lang, 'AI đọc gói của bạn', 'AI reads your bundle')}</h3>
          <p>{t(lang,
            'Trình duyệt đọc cây thư mục, README và file cấu hình (package.json, pubspec.yaml…). Không mở mã nguồn, .env hay khoá, không tải gì lên. Chỉ phần tóm tắt dưới đây được gửi cho AI sau khi bạn xác nhận.',
            'Your browser reads the file tree, the README and config files (package.json, pubspec.yaml…). Source code, .env and keys are never opened and nothing is uploaded. Only the summary below goes to the AI, after you confirm.')}</p>
        </div>
        <button type="button" className={styles.aiClose} onClick={onClose} aria-label={t(lang, 'Đóng', 'Close')}><X className="w-4 h-4" aria-hidden /></button>
      </div>

      {st.s === 'reading' && (
        <p role="status" className={styles.aiStatus}>
          <span><Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" aria-hidden />{t(lang, `Đang đọc ${st.name}…`, `Reading ${st.name}…`)}</span>
        </p>
      )}
      {st.s === 'error' && st.message && <p role="alert" className={styles.aiError}>{st.message}</p>}
      {st.s === 'resume' && (
        <AiOptimizeButton lang={lang} action="asset_draft_fill" variant="primary" text="" onApply={onResult}
          onBusy={onBusy} resumeKey={resumeKey} labels={labels} />
      )}
      {st.s === 'ready' && <>
        <p role="status" className={styles.aiStatus}>
          <span><FileArchive className="w-3.5 h-3.5 text-[var(--upload-blue)]" aria-hidden />
            {t(lang, `Đọc được ${fmt(st.digest.files)} tệp, ${fmt(st.digest.chars)} ký tự từ ${st.name}.`, `Read ${fmt(st.digest.files)} files, ${fmt(st.digest.chars)} characters from ${st.name}.`)}</span>
          {st.digest.truncated && <span className={styles.aiWarn}>
            {t(lang, 'Gói lớn, AI chỉ đọc một phần cây thư mục và README.', 'The bundle is large; the AI reads only part of the tree and README.')}
          </span>}
        </p>
        <details className={styles.aiDigest}>
          <summary>{t(lang, 'Xem phần AI sẽ đọc', 'See what the AI will read')}</summary>
          <pre className="font-mono">{st.digest.text}</pre>
        </details>
        <AiOptimizeButton lang={lang} action="asset_draft_fill" variant="primary" text={st.digest.text} onApply={onResult}
          onBusy={onBusy} resumeKey={resumeKey} labels={labels} />
      </>}
    </section>
  );
}
