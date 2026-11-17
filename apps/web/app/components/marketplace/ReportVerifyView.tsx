'use client';

// Landing page of the one-time link a guest reporter gets by email
// (ADR-006 Phase 5). The report only counts once the guest presses the button:
// the page POSTs the token, so a mail scanner that opens the link confirms nothing.
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, MailCheck, ShieldCheck } from 'lucide-react';

import { tokenFromSearch, verifyFailure, verifyReportEmail, type ReportReceipt, type VerifyFailure } from '@/lib/reports';

type Lang = 'VN' | 'EN';
type State =
  | { kind: 'loading' } // before the effect has read the URL (server and first client render)
  | { kind: 'ready'; token: string }
  | { kind: 'sending'; token: string }
  | { kind: 'done'; receipt: ReportReceipt }
  | { kind: 'failed'; why: VerifyFailure; token: string | null };

export default function ReportVerifyView() {
  const [lang, setLang] = useState<Lang>('VN');
  const [state, setState] = useState<State>({ kind: 'loading' });
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);

  useEffect(() => {
    // After hydration on purpose: the first render must match the server (ADR-027),
    // and the language and the token only exist in the browser.
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      if (localStorage.getItem('lang') === 'EN') setLang('EN');
    } catch {
      // storage blocked: keep Vietnamese
    }
    const token = tokenFromSearch(window.location.search);
    // The token is a one-time secret: keep it out of the history and of later shares of the URL.
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    setState(token ? { kind: 'ready', token } : { kind: 'failed', why: 'missing', token: null });
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  async function confirm(token: string) {
    setState({ kind: 'sending', token });
    try {
      setState({ kind: 'done', receipt: await verifyReportEmail(token) });
    } catch (e) {
      setState({ kind: 'failed', why: verifyFailure(e), token });
    }
  }

  return (
    <main className="min-h-[100dvh] bg-bg-secondary text-left">
      <div className="max-w-xl mx-auto px-4 py-10 md:py-16 space-y-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt rounded">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden />Prova
        </Link>
        <header className="space-y-2">
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-text-primary">{tr('Xác nhận báo cáo vi phạm', 'Confirm your violation report')}</h1>
          <p className="text-sm text-text-muted leading-relaxed">
            {tr(
              'Báo cáo của bạn chỉ được chuyển tới đội kiểm duyệt sau khi bạn xác nhận email này là của bạn. Link chỉ dùng được một lần.',
              'Your report reaches the moderation team only after you confirm this email address is yours. The link works once.',
            )}
          </p>
        </header>

        <section aria-live="polite" className="bg-bg-card border border-border-primary rounded-2xl shadow-sm p-5 space-y-4">
          {state.kind === 'loading' && (
            <div className="space-y-3" aria-hidden>
              <div className="h-4 w-2/3 rounded bg-bg-secondary motion-safe:animate-pulse" />
              <div className="h-10 w-40 rounded-xl bg-bg-secondary motion-safe:animate-pulse" />
            </div>
          )}

          {(state.kind === 'ready' || state.kind === 'sending') && (
            <>
              <div className="flex items-start gap-3">
                <MailCheck className="w-5 h-5 mt-0.5 text-brand-cobalt shrink-0" aria-hidden />
                <p className="text-sm text-text-primary">
                  {tr('Bấm nút bên dưới để xác nhận báo cáo bạn đã gửi.', 'Press the button below to confirm the report you sent.')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => confirm(state.token)}
                disabled={state.kind === 'sending'}
                className="h-10 px-5 rounded-xl bg-brand-cobalt text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer shadow-sm shadow-brand-cobalt/20 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/30"
              >
                {state.kind === 'sending' ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden /> : <ShieldCheck className="w-4 h-4" aria-hidden />}
                {tr('Xác nhận báo cáo', 'Confirm report')}
              </button>
            </>
          )}

          {state.kind === 'done' && (
            <div className="flex items-start gap-3 p-4 rounded-xl border bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden />
              <div className="text-sm space-y-1.5">
                <p className="font-extrabold">{tr('Đã nhận báo cáo', 'Report received')}</p>
                <p>{tr('Đội kiểm duyệt sẽ xem xét. Bạn có thể theo dõi diễn biến công khai của vụ việc bằng mã dưới đây.', 'The moderation team will review it. You can follow the public history of the case with the number below.')}</p>
                {state.receipt.case_no && (
                  <p className="pt-1">
                    <span className="font-mono font-bold">{state.receipt.case_no}</span>
                    {' · '}
                    <Link href={`/verify?case=${encodeURIComponent(state.receipt.case_no)}`} className="font-semibold underline underline-offset-2">
                      {tr('Xem diễn biến', 'View history')}
                    </Link>
                  </p>
                )}
              </div>
            </div>
          )}

          {state.kind === 'failed' && (
            <div role="alert" className="flex items-start gap-3 p-4 rounded-xl border bg-rose-500/10 border-rose-500/20 text-rose-800 dark:text-rose-300">
              <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden />
              <div className="text-sm space-y-2">
                <p className="font-extrabold">{failureTitle(state.why, tr)}</p>
                <p>{failureHint(state.why, tr)}</p>
                {state.token && (state.why === 'error' || state.why === 'rate_limited') && (
                  <button
                    type="button"
                    onClick={() => state.token && confirm(state.token)}
                    className="h-9 px-4 rounded-xl border border-rose-500/30 text-[13px] font-semibold cursor-pointer hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                  >
                    {tr('Thử lại', 'Try again')}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

type Tr = (vn: string, en: string) => string;

function failureTitle(why: VerifyFailure, tr: Tr): string {
  switch (why) {
    case 'missing': return tr('Link không đầy đủ', 'Incomplete link');
    case 'expired': return tr('Link đã hết hạn hoặc đã được dùng', 'This link has expired or was already used');
    case 'rate_limited': return tr('Thử quá nhiều lần', 'Too many attempts');
    default: return tr('Chưa xác nhận được', 'Could not confirm');
  }
}

function failureHint(why: VerifyFailure, tr: Tr): string {
  switch (why) {
    case 'missing': return tr('Hãy mở lại đúng link trong email, hoặc chép toàn bộ link vào trình duyệt.', 'Open the link from the email again, or paste the whole link into your browser.');
    case 'expired': return tr('Link chỉ dùng được một lần và có thời hạn. Nếu bạn chưa xác nhận, hãy gửi lại báo cáo để nhận link mới.', 'The link works once and expires after a while. If you have not confirmed yet, send the report again to get a new link.');
    case 'rate_limited': return tr('Vui lòng đợi một phút rồi thử lại.', 'Please wait a minute and try again.');
    default: return tr('Có lỗi kết nối hoặc máy chủ. Báo cáo chưa được ghi nhận, bạn có thể thử lại.', 'A network or server error occurred. The report was not recorded yet; you can try again.');
  }
}
