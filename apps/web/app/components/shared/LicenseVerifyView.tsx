'use client';
// Public license check (ADR-050 D5): /verify?code=PRV-…. Shows what was
// licensed, never who bought it — the server sends no buyer data at all.
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BadgeCheck, Loader2, Lock, XCircle } from 'lucide-react';

import { API_BASE } from '@/lib/api';
import type { LicenseVerification } from '@/lib/assets';
import { slotLabel, tierName, verifyHref } from '@/lib/licenses';

type Lang = 'VN' | 'EN';
const field = 'w-full h-10 px-3 rounded-xl bg-bg-card border border-border-primary text-sm text-text-primary focus:outline-none focus:border-brand-cobalt focus:ring-4 focus:ring-brand-cobalt/10';

export default function LicenseVerifyView() {
  // ssr: false (app/verify/page.tsx), so the browser globals are safe here.
  const [lang] = useState<Lang>(() => (localStorage.getItem('lang') === 'EN' ? 'EN' : 'VN'));
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [code] = useState(() => new URLSearchParams(window.location.search).get('code') ?? '');
  const [input, setInput] = useState(code);
  const [state, setState] = useState<{ busy: boolean; data?: LicenseVerification; err?: string }>({ busy: !!code });

  useEffect(() => {
    if (!code) return;
    let live = true;
    fetch(`${API_BASE}/licenses/${encodeURIComponent(code)}`, { headers: { 'X-Client-Type': 'web' } })
      .then(async (res) => {
        const env = await res.json().catch(() => null);
        if (!live) return;
        if (res.ok && env?.success) setState({ busy: false, data: env.data });
        else setState({ busy: false, err: res.status === 404 || res.status === 400
          ? tr('Không tìm thấy giấy phép với mã này.', 'No license has this ID.')
          : res.status === 429 ? tr('Bạn tra cứu quá nhanh, thử lại sau một phút.', 'Too many lookups, try again in a minute.')
          : env?.error?.message ?? `HTTP ${res.status}` });
      })
      .catch((e: Error) => live && setState({ busy: false, err: e.message }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, from the URL
  }, [code]);

  const d = state.data;
  const active = d?.status === 'ACTIVE';
  const rows: [string, React.ReactNode][] = d ? [
    ['License ID', <span key="c" className="font-mono">{d.code}</span>],
    [tr('Tài sản', 'Asset'), `${d.asset_title} · v${d.asset_version}`],
    [tr('Loại giấy phép', 'License type'), `${tierName(lang, d.tier)}${d.exclusive ? ` · ${slotLabel(lang, 1)}` : ''}`],
    [tr('Dự án', 'Project'), d.project_name || '—'],
    [tr('Ngày cấp', 'Issued date'), new Date(d.issued_at).toLocaleDateString(lang === 'VN' ? 'vi-VN' : 'en-GB')],
    [tr('Trạng thái', 'Status'), active ? tr('Còn hiệu lực', 'Active') : `${tr('Đã thu hồi', 'Revoked')}${d.revoked_at ? ` · ${new Date(d.revoked_at).toLocaleDateString(lang === 'VN' ? 'vi-VN' : 'en-GB')}` : ''}`],
    [tr('Ghi nguồn', 'Attribution'), d.attribution_required ? tr('Bắt buộc', 'Required') : tr('Không bắt buộc', 'Not required')],
  ] : [];

  return (
    <main className="min-h-[100dvh] bg-bg-secondary text-left">
      <div className="max-w-2xl mx-auto px-4 py-10 md:py-16 space-y-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-text-primary"><ArrowLeft className="w-3.5 h-3.5" aria-hidden />Prova</Link>
        <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-text-primary">Prova License Verification</h1>

        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (input.trim()) window.location.assign(verifyHref(input.trim())); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="PRV-XXXX-XXXX-X" aria-label="License ID" className={`${field} font-mono uppercase`} />
          <button type="submit" className="h-10 px-4 shrink-0 whitespace-nowrap rounded-xl bg-brand-cobalt text-white text-sm font-semibold cursor-pointer">{tr('Tra cứu', 'Check')}</button>
        </form>

        {state.busy && <p className="flex items-center gap-2 text-sm text-text-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />{tr('Đang tra cứu…', 'Checking…')}</p>}
        {state.err && (
          <p role="alert" className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            <XCircle className="w-5 h-5 shrink-0" aria-hidden />{state.err}
          </p>
        )}

        {d && (
          <section className="bg-bg-card border border-border-primary rounded-2xl overflow-hidden">
            <div className={`flex items-center gap-3 px-5 py-4 ${active ? 'bg-emerald-500/[0.08]' : 'bg-rose-500/[0.06]'}`}>
              {active ? <BadgeCheck className="w-7 h-7 text-emerald-600" aria-hidden /> : <XCircle className="w-7 h-7 text-rose-600" aria-hidden />}
              <div>
                <p className={`text-lg font-extrabold ${active ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>{active ? 'Verified' : 'Revoked'}</p>
                <p className="text-sm text-text-muted">{active ? tr('Giấy phép hợp lệ', 'This license is valid') : tr('Giấy phép không còn hiệu lực', 'This license is no longer valid')}</p>
              </div>
            </div>
            <dl className="divide-y divide-border-primary">
              {rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[140px_1fr] gap-3 px-5 py-3 text-sm">
                  <dt className="text-text-muted">{k}</dt>
                  <dd className="font-semibold text-text-primary break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <footer className="space-y-1.5 text-xs text-text-muted leading-relaxed">
          <p>{tr('Thông tin người mua được bảo mật. Trang này chỉ xác minh quyền sử dụng đã được cấp.', 'Buyer information is kept private. This page only verifies the usage rights that were granted.')}</p>
          <p className="inline-flex items-center gap-1.5 font-semibold"><Lock className="w-3.5 h-3.5" aria-hidden />Privacy protected by Prova</p>
        </footer>
      </div>
    </main>
  );
}
