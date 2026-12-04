'use client';

// Compares a bundle the visitor downloaded with the hashes in the asset's signed integrity receipt.
// The file is read in this browser only; nothing is uploaded.
import React, { useId, useState } from 'react';
import { CheckCircle2, FileArchive, Loader2, XCircle } from 'lucide-react';

import { BROWSER_MAX_BYTES, BundleError, hashBundle, type BundleHash } from '@/lib/bundleHash';
import { formatBytes } from '@/lib/format';

type Lang = 'VN' | 'EN';
export interface Expected { contentHash: string; fileRoot?: string }

export const scriptCommand = (assetId: string) => `node scripts/verify_asset.mjs ${assetId} --file bundle.zip`;

const ERR: Record<BundleError['code'], [string, string]> = {
  too_large: ['Tệp lớn hơn 200 MB, trình duyệt không kiểm. Chạy lệnh dưới đây trên máy của bạn.', 'The file is over 200 MB, too large to check in the browser. Run the command below on your computer.'],
  not_zip: ['Đây không phải tệp .zip.', 'This is not a .zip file.'],
  encrypted: ['Gói có tệp đặt mật khẩu. Gói trên Prova không bao giờ có mật khẩu, nên đây không phải gói đã tải từ Prova.', 'The bundle has a password-protected file. Prova bundles never do, so this is not the bundle downloaded from Prova.'],
  unsupported_method: ['Gói dùng kiểu nén mà gói trên Prova không dùng, nên đây không phải gói đã tải từ Prova.', 'The bundle uses a compression Prova bundles do not use, so this is not the bundle downloaded from Prova.'],
  corrupt: ['Không đọc được gói: tệp bị hỏng hoặc tải về chưa xong.', 'The bundle cannot be read: the file is damaged or the download did not finish.'],
};

export default function FileCheck({ lang, assetId, expected }: { lang: Lang; assetId: string; expected?: Expected }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BundleError['code'] | null>(null);
  const [result, setResult] = useState<BundleHash | null>(null);

  async function check(file: File | undefined) {
    if (!file) return;
    setResult(null);
    setError(null);
    setBusy(true);
    try {
      setResult(await hashBundle(file));
    } catch (e) {
      setError(e instanceof BundleError ? e.code : 'corrupt');
    } finally {
      setBusy(false);
    }
  }

  const match = result && expected
    ? result.contentHash === expected.contentHash && (!expected.fileRoot || result.fileRoot === expected.fileRoot)
    : null;
  return (
    <div className="bg-bg-card border border-border-primary rounded-2xl p-5 space-y-3" data-testid="file-check">
      <div className="space-y-1">
        <h3 className="text-[15px] font-bold text-text-primary">{tr('So gói bạn đã tải về', 'Check a bundle you downloaded')}</h3>
        <p className="text-[13px] text-text-muted max-w-[62ch] leading-relaxed">
          {tr(`Trình duyệt tính lại mã băm của gói và so với biên nhận ký số. Tệp không rời máy của bạn. Tối đa ${formatBytes(BROWSER_MAX_BYTES)}.`,
            `Your browser recomputes the bundle’s hashes and compares them with the signed receipt. The file never leaves your device. Up to ${formatBytes(BROWSER_MAX_BYTES)}.`)}
        </p>
      </div>
      <label htmlFor={inputId} className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-border-primary text-[13px] font-semibold text-text-primary cursor-pointer hover:border-brand-cobalt focus-within:ring-4 focus-within:ring-brand-cobalt/10">
        {busy ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden /> : <FileArchive className="w-4 h-4" aria-hidden />}
        {busy ? tr('Đang tính mã băm…', 'Hashing…') : tr('Chọn tệp .zip', 'Choose a .zip file')}
        <input id={inputId} type="file" accept=".zip,application/zip" className="sr-only" disabled={busy} onChange={(e) => { void check(e.target.files?.[0]); e.target.value = ''; }} />
      </label>

      <div aria-live="polite" className="space-y-2">
        {error && (
          <div role="alert" className="space-y-2">
            <p className="text-[13px] text-rose-600 dark:text-rose-400">{tr(...ERR[error])}</p>
            {error === 'too_large' && <code className="block p-3 rounded-xl bg-bg-secondary font-mono text-[12px] text-text-primary break-all">{scriptCommand(assetId)}</code>}
          </div>
        )}
        {result && (
          <div className={`flex items-start gap-3 p-4 rounded-2xl border ${match ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-300' : match === false ? 'bg-rose-500/10 border-rose-500/25 text-rose-800 dark:text-rose-300' : 'bg-bg-secondary border-border-primary text-text-primary'}`}>
            {match ? <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden /> : match === false ? <XCircle className="w-5 h-5 shrink-0" aria-hidden /> : <FileArchive className="w-5 h-5 shrink-0" aria-hidden />}
            <div className="text-sm min-w-0">
              <p className="font-extrabold">
                {match ? tr('Khớp với biên nhận ký số', 'Matches the signed receipt')
                  : match === false ? tr('Không khớp: đây không phải gói đã được kiểm', 'Does not match: this is not the bundle that was checked')
                    : tr('Chưa có biên nhận ký số để so', 'No signed receipt to compare with')}
              </p>
              <p className="font-mono text-[12px] opacity-80 break-all">{result.fileCount} {tr('tệp', result.fileCount === 1 ? 'file' : 'files')} · {result.contentHash}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
