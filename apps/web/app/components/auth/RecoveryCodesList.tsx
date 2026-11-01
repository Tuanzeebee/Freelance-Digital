'use client';
// Recovery codes are shown only once, so every place that shows them offers the same ways to keep them.
import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

export const RECOVERY_CODES_FILE = 'prova-recovery-codes.txt';

export default function RecoveryCodesList({ codes, lang }: { codes: string[]; lang: 'VN' | 'EN' }) {
  const vn = lang === 'VN';
  const [copied, setCopied] = useState(false);
  const text = codes.join('\n');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // clipboard blocked: the codes are selectable on screen, or use the download
    }
  };
  const button = 'flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-extrabold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer';
  return <div className="space-y-3">
    <ul className="grid grid-cols-2 gap-2 font-mono text-xs text-center text-slate-800 dark:text-slate-100">
      {codes.map(c => <li key={c} className="py-1.5 rounded-lg bg-slate-50 dark:bg-[#1C2534] select-all">{c}</li>)}
    </ul>
    <div className="flex gap-2">
      <button type="button" onClick={copy} className={button}>
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? (vn ? 'Đã sao chép' : 'Copied') : (vn ? 'Sao chép mã khôi phục' : 'Copy recovery codes')}
      </button>
      <a href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`} download={RECOVERY_CODES_FILE} className={button}>
        <Download className="w-3.5 h-3.5" />{vn ? 'Tải file .txt' : 'Download .txt'}
      </a>
    </div>
  </div>;
}
