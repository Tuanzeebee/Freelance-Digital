'use client';
// /ai/confirm/:id : the user confirms, on Prova itself, the Credit cost of an AI run an MCP app
// (Claude, ChatGPT, …) asked for (ADR-060). Nothing runs and no Credit moves until this page,
// or an elicitation in the app, gets a yes from the human.
import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';

import { ApiError, errorMessage, getAccessToken, refreshSession, tokenClaims } from '@/lib/api';
import {
  type AiQuote, PREVIEW_CHARS, actionText, balanceAfter, cancelQuote, clientLabel, confirmQuote, getQuote,
} from '@/lib/aiQuotes';
import { rememberReturnTo } from '@/lib/oauthConsent';
import { LogoSVG } from '../shared/LogoSVG';

type Lang = 'VN' | 'EN';
type Phase = 'loading' | 'signin' | 'ready' | 'sending' | 'confirmed' | 'cancelled' | 'expired' | 'used' | 'notfound' | 'error';

function useCountdown(until: string | undefined) {
  const [left, setLeft] = useState<number | null>(null); // null until the first tick
  useEffect(() => {
    if (!until) return;
    const tick = () => setLeft(Math.max(0, Math.floor((Date.parse(until) - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until]);
  return left;
}

function Done({ ok, title, body }: { ok: boolean; title: string; body: string }) {
  return (
    <div className="space-y-3">
      <h1 id="confirm-title" className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
        {ok ? <CheckCircle2 className="w-6 h-6 text-emerald-600" aria-hidden /> : <XCircle className="w-6 h-6 text-text-muted" aria-hidden />}{title}
      </h1>
      <p className="text-sm text-text-muted">{body}</p>
    </div>
  );
}

export default function AiConfirmView({ id }: { id: string }) {
  const [lang] = useState<Lang>(() => (localStorage.getItem('lang') === 'EN' ? 'EN' : 'VN'));
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [phase, setPhase] = useState<Phase>('loading');
  const [quote, setQuote] = useState<AiQuote | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [err, setErr] = useState('');
  const left = useCountdown(quote?.expires_at);

  const fromStatus = (s: AiQuote['status']): Phase =>
    s === 'pending' ? 'ready' : s === 'confirmed' ? 'confirmed' : s === 'consumed' ? 'used' : s === 'cancelled' ? 'cancelled' : 'expired';

  useEffect(() => {
    let live = true;
    (async () => {
      if (!getAccessToken() && !(await refreshSession())) {
        if (live) setPhase('signin');
        return;
      }
      try {
        const q = await getQuote(id);
        if (!live) return;
        setQuote(q);
        setPhase(fromStatus(q.status));
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && e.status === 404) setPhase('notfound');
        else { setErr(errorMessage(e, lang)); setPhase('error'); }
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per quote
  }, [id]);


  const signIn = () => {
    rememberReturnTo(`/ai/confirm/${id}`);
    window.location.assign('/?v=login');
  };

  const act = async (yes: boolean) => {
    setErr('');
    setPhase('sending');
    try {
      const r = yes ? await confirmQuote(id) : await cancelQuote(id);
      setPhase(fromStatus(r.status));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const s = (e.details as { status?: AiQuote['status'] } | undefined)?.status;
        setPhase(s ? fromStatus(s) : 'expired');
      } else {
        setPhase('ready');
        setErr(errorMessage(e, lang));
      }
    }
  };

  const shown: Phase = (phase === 'ready' || phase === 'sending') && left === 0 ? 'expired' : phase;
  const username = tokenClaims()?.username;
  const after = quote ? balanceAfter(quote.cost, quote.balance) : 0;
  const text = quote?.input ?? '';
  const long = text.length > PREVIEW_CHARS;
  const secs = left ?? 0;
  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <main className="min-h-[100dvh] bg-bg-secondary text-text-primary flex items-start sm:items-center justify-center px-4 py-10">
      <section aria-labelledby="confirm-title" className="w-full max-w-lg rounded-3xl border border-border-primary bg-bg-card shadow-sm p-6 sm:p-8 text-left">
        <div className="flex items-center gap-3 mb-6">
          <LogoSVG className="w-9 h-9" />
          <span className="text-sm font-bold text-text-muted">Prova</span>
        </div>

        {shown === 'loading' && (
          <p className="flex items-center gap-2 text-sm text-text-muted"><Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden />{tr('Đang tải yêu cầu…', 'Loading the request…')}</p>
        )}

        {shown === 'signin' && (
          <div className="space-y-4">
            <h1 id="confirm-title" className="text-xl font-extrabold tracking-tight">{tr('Đăng nhập để xác nhận chi phí', 'Sign in to confirm the cost')}</h1>
            <p className="text-sm text-text-muted">{tr('Một ứng dụng AI muốn dùng AI Prova bằng Credit của bạn. Đăng nhập Prova bằng tài khoản đã kết nối với ứng dụng đó, rồi bạn quay lại đây.',
              'An AI app wants to use Prova AI with your Credits. Sign in to Prova with the account you connected to that app, then you come back here.')}</p>
            <button type="button" onClick={signIn} className="w-full h-11 rounded-xl bg-brand-cobalt text-white text-sm font-semibold hover:bg-[#0042D0] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/30">{tr('Đăng nhập Prova', 'Sign in to Prova')}</button>
          </div>
        )}

        {shown === 'notfound' && (
          <Done ok={false} title={tr('Không tìm thấy yêu cầu này', 'We could not find this request')}
            body={username
              ? tr(`Bạn đang đăng nhập là @${username}. Yêu cầu có thể thuộc tài khoản khác: đăng nhập bằng tài khoản bạn đã kết nối với ứng dụng AI.`,
                `You are signed in as @${username}. The request may belong to another account: sign in with the account you connected to the AI app.`)
              : tr('Đăng nhập bằng tài khoản bạn đã kết nối với ứng dụng AI.', 'Sign in with the account you connected to the AI app.')} />
        )}
        {shown === 'expired' && <Done ok={false} title={tr('Yêu cầu đã hết hạn', 'This request has expired')} body={tr('Không Credit nào bị trừ. Quay lại ứng dụng AI và yêu cầu lại.', 'No Credits were used. Go back to the AI app and ask again.')} />}
        {shown === 'cancelled' && <Done ok={false} title={tr('Đã huỷ', 'Cancelled')} body={tr('Không Credit nào bị trừ. Bạn có thể đóng trang này.', 'No Credits were used. You can close this page.')} />}
        {shown === 'confirmed' && <Done ok title={tr('Đã xác nhận', 'Confirmed')} body={tr('Quay lại ứng dụng AI để chạy. Credit chỉ bị trừ khi AI trả kết quả; nếu lỗi, Credit được hoàn.', 'Go back to the AI app to run it. Credits are charged only when the AI returns a result; on failure they are refunded.')} />}
        {shown === 'used' && <Done ok title={tr('Yêu cầu đã chạy', 'This request already ran')} body={tr('Xem kết quả trong ứng dụng AI.', 'See the result in the AI app.')} />}
        {shown === 'error' && (
          <p role="alert" className="flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            <XCircle className="w-5 h-5 shrink-0" aria-hidden />{err}
          </p>
        )}

        {quote && (shown === 'ready' || shown === 'sending') && (
          <div className="space-y-6">
            <div>
              <h1 id="confirm-title" className="text-xl sm:text-2xl font-extrabold tracking-tight break-words">{actionText(quote.action, lang)}</h1>
              <p className="mt-1 text-sm text-text-muted">{tr(`${clientLabel(quote.client_id, lang)} yêu cầu chạy AI Prova bằng Credit của bạn.`, `${clientLabel(quote.client_id, lang)} asks to run Prova AI with your Credits.`)}</p>
            </div>

            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-2xl border border-border-primary px-3 py-3">
                <dt className="text-xs text-text-muted">{tr('Chi phí', 'Cost')}</dt>
                <dd className="text-lg font-extrabold">{quote.cost}</dd>
              </div>
              <div className="rounded-2xl border border-border-primary px-3 py-3">
                <dt className="text-xs text-text-muted">{tr('Số dư', 'Balance')}</dt>
                <dd className="text-lg font-extrabold">{quote.balance}</dd>
              </div>
              <div className={`rounded-2xl border px-3 py-3 ${after < 0 ? 'border-rose-500/40 bg-rose-500/[0.06]' : 'border-border-primary'}`}>
                <dt className="text-xs text-text-muted">{tr('Còn lại', 'After')}</dt>
                <dd className="text-lg font-extrabold">{after}</dd>
              </div>
            </dl>
            {after < 0 && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{tr('Không đủ Credit. Nạp thêm trong Cài đặt → Gói & Credit rồi mở lại trang này.', 'Not enough Credits. Top up in Settings → Plan & Credits, then reopen this page.')}</p>}

            <div>
              <p className="text-sm font-bold mb-2">{tr('Nội dung sẽ gửi cho AI', 'What goes to the AI')}</p>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-2xl border border-border-primary bg-bg-secondary px-4 py-3 text-xs font-sans">{long && !showAll ? `${text.slice(0, PREVIEW_CHARS)}…` : text}</pre>
              {long && (
                <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-1 text-xs font-semibold text-brand-cobalt hover:underline">
                  {showAll ? tr('Thu gọn', 'Show less') : tr(`Xem toàn bộ (${text.length} ký tự)`, `Show all (${text.length} characters)`)}
                </button>
              )}
            </div>

            <p className="text-xs text-text-muted" aria-live="polite">{tr(`Yêu cầu hết hạn sau ${mm}.`, `This request expires in ${mm}.`)} {tr('Credit chỉ bị trừ khi AI trả kết quả.', 'Credits are charged only when the AI returns a result.')}</p>

            {err && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{err}</p>}

            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <button type="button" disabled={shown === 'sending'} onClick={() => void act(false)}
                className="h-11 flex-1 rounded-xl border border-border-primary text-sm font-semibold hover:bg-bg-secondary disabled:opacity-60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/20">{tr('Huỷ', 'Cancel')}</button>
              <button type="button" disabled={shown === 'sending' || after < 0} onClick={() => void act(true)}
                className="h-11 flex-1 rounded-xl bg-brand-cobalt text-white text-sm font-semibold hover:bg-[#0042D0] disabled:opacity-60 inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-cobalt/30">
                {shown === 'sending' && <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden />}{tr(`Xác nhận dùng ${quote.cost} Credit`, `Confirm ${quote.cost} Credits`)}
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
