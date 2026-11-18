'use client';
// Sandbox Bank (ADR-054): where a testnet top-up is confirmed. It is not a bank
// and must never look like one that moves money. The token sits in the URL
// fragment, which browsers do not send to servers.
import React, { useEffect, useState } from 'react';
import { CheckCircle2, FlaskConical, Loader2, XCircle } from 'lucide-react';

import { ApiError, errorMessage } from '@/lib/api';
import { formatAVAX } from '@/lib/format';
import { confirmTopup, previewTopup, type Topup } from '@/lib/sandboxWallet';

type Lang = 'VN' | 'EN';
type State = 'loading' | 'ready' | 'busy' | 'done' | 'invalid' | 'unreachable';

const invalid = (e: unknown) => e instanceof ApiError && e.code === 'TOPUP_INVALID';
const NETWORKS: Record<number, string> = { 43113: 'Avalanche Fuji', 11155111: 'Sepolia' };

export default function SandboxBankView({ id }: { id: string }) {
  // Rendered in the browser only (SandboxBankClient), so these globals are safe.
  const [lang] = useState<Lang>(() => (localStorage.getItem('lang') === 'EN' ? 'EN' : 'VN'));
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [token] = useState(() => window.location.hash.slice(1));
  const [topup, setTopup] = useState<Topup | null>(null);
  const [state, setState] = useState<State>(token ? 'loading' : 'invalid');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!token) return;
    let live = true;
    previewTopup(id, token)
      .then((t) => { if (live) { setTopup(t); setState('ready'); } })
      .catch((e) => { if (live) setState(invalid(e) ? 'invalid' : 'unreachable'); });
    return () => { live = false; };
  }, [id, token]);

  async function confirm() {
    setState('busy');
    setErr('');
    try {
      setTopup(await confirmTopup(id, token));
      setState('done');
    } catch (e) {
      if (invalid(e)) {
        setState('invalid');
      } else {
        setErr(errorMessage(e, lang));
        setState('ready');
      }
    }
  }

  return (
    <main className="min-h-dvh bg-bg-secondary text-text-primary flex flex-col items-center px-4 py-8 sm:py-14">
      <div className="w-full max-w-sm space-y-4">
        <header className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl grid place-items-center bg-amber-500/15 text-amber-700 dark:text-amber-300">
            <FlaskConical className="w-[18px] h-[18px]" aria-hidden />
          </span>
          <div className="leading-tight">
            <h1 className="text-base font-extrabold">Sandbox Bank</h1>
            <p className="text-xs text-text-muted">{tr('Trang thử nghiệm của Prova, không phải ngân hàng', 'A Prova test page, not a bank')}</p>
          </div>
        </header>

        <section className="rounded-2xl bg-bg-card border border-border-primary overflow-hidden" aria-live="polite">
          {state === 'loading' && (
            <p className="flex items-center gap-2 p-6 text-sm text-text-muted">
              <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden /> {tr('Đang kiểm tra mã nạp…', 'Checking the top-up code…')}
            </p>
          )}

          {state === 'invalid' && (
            <div className="p-6 space-y-1.5">
              <p className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-300">
                <XCircle className="w-4 h-4 shrink-0" aria-hidden /> {tr('Mã nạp không hợp lệ hoặc đã hết hạn', 'This top-up code is invalid or has expired')}
              </p>
              <p className="text-sm text-text-muted">{tr('Hãy tạo mã mới trong Ví của tôi trên Prova.', 'Create a new code in My Wallet on Prova.')}</p>
            </div>
          )}

          {state === 'unreachable' && (
            <div className="p-6 space-y-3">
              <p className="text-sm text-text-muted">{tr('Không kết nối được tới Prova.', 'Could not reach Prova.')}</p>
              <button type="button" onClick={() => window.location.reload()} className="h-10 px-4 rounded-xl border border-border-primary text-sm font-bold cursor-pointer hover:bg-bg-secondary">
                {tr('Thử lại', 'Try again')}
              </button>
            </div>
          )}

          {topup && (state === 'ready' || state === 'busy' || state === 'done') && (
            <>
              <div className="p-6 pb-5">
                <p className="text-sm text-text-muted">{tr('Bạn nhận', 'You receive')}</p>
                <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums">{formatAVAX(topup.amount_wei)}</p>
                <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">{tr('Token testnet, không có giá trị', 'Testnet tokens, no value')}</p>
              </div>
              <dl className="px-6 py-4 space-y-2 text-sm border-t border-dashed border-border-primary">
                <div className="flex justify-between gap-4"><dt className="text-text-muted">{tr('Ví nhận', 'Wallet')}</dt><dd className="font-mono text-[13px]">{topup.address}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-text-muted">{tr('Mạng', 'Network')}</dt><dd>{NETWORKS[topup.chain_id] ?? topup.chain_id}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-text-muted">{tr('Phí', 'Fee')}</dt><dd>{tr('Miễn phí', 'Free')}</dd></div>
              </dl>
              <div className="p-6 pt-2">
                {state === 'done' ? (
                  <p role="status" className="flex items-start gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
                    {tr('Đã xác nhận. Token đang được gửi tới ví, bạn có thể đóng trang này.', 'Confirmed. The tokens are on their way, you can close this page.')}
                  </p>
                ) : (
                  <button type="button" onClick={confirm} disabled={state === 'busy'}
                    className="w-full h-12 rounded-xl bg-brand-cobalt text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed">
                    {state === 'busy' && <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden />}
                    {tr('Xác nhận nhận token', 'Confirm and receive tokens')}
                  </button>
                )}
                {err && <p role="alert" className="mt-3 text-sm text-rose-700 dark:text-rose-300">{err}</p>}
              </div>
            </>
          )}
        </section>

        <p className="text-xs leading-relaxed text-text-muted">
          {tr('Bản demo: không có tiền thật nào được chuyển. Token testnet không mua bán được và không đổi được thành tiền.',
            'Demo: no real money moves. Testnet tokens cannot be sold or exchanged for money.')}
        </p>
      </div>
    </main>
  );
}
