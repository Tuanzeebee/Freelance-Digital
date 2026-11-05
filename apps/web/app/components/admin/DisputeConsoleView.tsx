'use client';

// Staff console of dispute-service: queue → claim → ruling signed with the
// staff's arbiter wallet (EIP-712, docs/escrow/01_DESIGN.md §6) → four-eyes
// approval → stored signatures re-verified. Violations use the same queue but
// are decided unsigned (their own flow, ADR-006).
import React, { useEffect, useState } from 'react';
import { useAccount } from 'wagmi';
import {
  AlertTriangle, ArrowLeft, Check, CheckCircle2, Circle, ExternalLink, FileText, Gavel, Inbox, Link2, Loader2,
  MessageSquare, PenLine, RefreshCw, ShieldCheck, Undo2, Wallet, XCircle,
} from 'lucide-react';

import { API_BASE, errorMessage } from '@/lib/api';
import {
  actionLabel, b64ToHex, caseStatusLabel, evidenceLink, isSignedKind, outcomeLabel, QUEUE_STATUSES, signActionFor,
  useArbiterWallets, useCaseDetail, useCaseSignatures, useCaseTimeline, useRulingTypedData, useSignRuling, useStaffActions,
  useStaffQueue, type CaseDetail, type Outcome, type QueueStatus, type ServerTypedData, type SignAction, type StaffCase,
  type ViolationOutcome,
} from '@/lib/disputes';
import { formatOffset, useDevClock } from '@/lib/escrowAdmin';
import { formatAVAX, formatDayTime, formatVND, shortAddress } from '@/lib/format';
import { useSession } from '@/lib/session';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, Chip, CopyValue } from '../marketplace/ui';
import SandboxBanner from '../shared/SandboxBanner';

type Lang = 'VN' | 'EN';
const panel = 'bg-bg-card border border-border-primary rounded-2xl';
const sub = 'text-[11px] font-bold text-text-muted';

/** "now" on the business clock: deadlines are written on the demo clock in development/test (§5). */
function useBusinessNow() {
  const offset = useDevClock().data?.offset_seconds ?? 0;
  const [real, setReal] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setReal(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return real + offset * 1000;
}

function money(c: Pick<StaffCase, 'amount' | 'currency'>) {
  if (!c.amount) return '—';
  return c.currency === 'AVAX_WEI' ? `${formatAVAX(c.amount)} AVAX (demo)` : formatVND(Number(c.amount));
}

function due(lang: Lang, iso: string | undefined, now: number) {
  if (!iso) return null;
  const s = Math.round((new Date(iso).getTime() - now) / 1000);
  return s >= 0
    ? { text: lang === 'VN' ? `còn ${formatOffset(lang, s, 2)}` : `${formatOffset(lang, s, 2)} left`, late: false }
    : { text: lang === 'VN' ? `quá hạn ${formatOffset(lang, -s, 2)}` : `${formatOffset(lang, -s, 2)} overdue`, late: true };
}

export default function DisputeConsoleView({ lang, onOpenWallets }: { lang: Lang; onOpenWallets: () => void }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [status, setStatus] = useState<QueueStatus>('IN_REVIEW');
  const [open, setOpen] = useState<string>();
  const queue = useStaffQueue(status);
  const me = useSession()?.accountId;
  const now = useBusinessNow();

  return (
    <section aria-label={tr('Xét xử tranh chấp', 'Dispute review')} className="flex flex-col gap-4 text-left">
      <SandboxBanner lang={lang} />
      <div className="grid gap-4 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] items-start">
        <aside className={`${panel} p-3 space-y-3 ${open ? 'hidden lg:block' : ''}`}>
          <div className="flex items-center justify-between gap-2 px-1">
            <h1 className="text-base font-extrabold text-text-primary">{tr('Hàng chờ', 'Queue')}</h1>
            <button type="button" onClick={() => queue.refetch()} aria-label={tr('Tải lại hàng chờ', 'Reload queue')} className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${queue.isFetching ? 'motion-safe:animate-spin' : ''}`} />
            </button>
          </div>
          <label className="block px-1">
            <span className="sr-only">{tr('Trạng thái', 'Status')}</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as QueueStatus)} className="w-full h-9 px-3 rounded-xl bg-bg-secondary border border-border-primary text-[13px] font-semibold text-text-primary cursor-pointer focus-visible:outline-2 focus-visible:outline-brand-cobalt">
              {QUEUE_STATUSES.map((s) => <option key={s} value={s}>{caseStatusLabel(lang, s).text}</option>)}
            </select>
          </label>
          {queue.isPending && <div aria-busy="true" className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-[68px] rounded-xl bg-bg-secondary motion-safe:animate-pulse" />)}</div>}
          {queue.isError && <QueryError lang={lang} error={queue.error} onRetry={() => queue.refetch()} />}
          {queue.data?.length === 0 && (
            <div className="py-10 flex flex-col items-center gap-2 text-center">
              <Inbox className="w-7 h-7 text-text-muted opacity-60" aria-hidden />
              <p className="text-[13px] text-text-muted max-w-[28ch]">{tr('Không có case nào ở trạng thái này.', 'No cases in this status.')}</p>
            </div>
          )}
          {!!queue.data?.length && (
            <ul className="space-y-1.5">
              {queue.data.map((c) => {
                const d = due(lang, c.deadline_at, now);
                const active = c.case_no === open;
                return (
                  <li key={c.case_no}>
                    <button type="button" onClick={() => setOpen(c.case_no)} aria-current={active || undefined}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${active ? 'border-brand-cobalt/50 bg-brand-badge' : 'border-transparent hover:bg-bg-secondary'}`}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12px] font-bold text-text-primary">{c.case_no}</span>
                        <span className="text-[12px] font-bold text-text-primary">{money(c)}</span>
                      </span>
                      <span className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-text-muted truncate">
                          {c.kind === 'violation' ? tr('Vi phạm', 'Violation') : tr('Tranh chấp đơn', 'Order dispute')}
                          {c.assigned_to && ` · ${c.assigned_to === me ? tr('bạn đang xử lý', 'yours') : tr('người khác đang xử lý', 'claimed')}`}
                        </span>
                        {d && <span className={`shrink-0 font-semibold ${d.late ? 'text-rose-600 dark:text-rose-400' : 'text-text-muted'}`}>{d.text}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {open ? (
          <CaseDetailPane key={open} lang={lang} caseNo={open} now={now} onBack={() => setOpen(undefined)} onOpenWallets={onOpenWallets} />
        ) : (
          <div className={`${panel} hidden lg:flex flex-col items-center justify-center gap-3 py-24 text-center`}>
            <Gavel className="w-8 h-8 text-text-muted opacity-50" aria-hidden />
            <p className="text-sm text-text-muted max-w-[40ch]">{tr('Chọn một case trong hàng chờ để xem bằng chứng và ra quyết định.', 'Pick a case from the queue to read the evidence and rule on it.')}</p>
          </div>
        )}
      </div>
    </section>
  );
}

function QueryError({ lang, error, onRetry }: { lang: Lang; error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="p-3 rounded-xl bg-rose-500/10 text-[13px] text-rose-700 dark:text-rose-300 space-y-2">
      <p>{errorMessage(error, lang)}</p>
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 font-bold cursor-pointer hover:underline">
        <RefreshCw className="w-3.5 h-3.5" />{lang === 'VN' ? 'Thử lại' : 'Retry'}
      </button>
    </div>
  );
}

/* ---------- case detail ---------- */

function CaseDetailPane({ lang, caseNo, now, onBack, onOpenWallets }: {
  lang: Lang; caseNo: string; now: number; onBack: () => void; onOpenWallets: () => void;
}) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const detail = useCaseDetail(caseNo);

  if (detail.isPending) {
    return <div aria-busy="true" className="space-y-3"><div className={`${panel} h-28 motion-safe:animate-pulse`} /><div className={`${panel} h-72 motion-safe:animate-pulse`} /></div>;
  }
  if (detail.isError) return <div className={`${panel} p-4`}><QueryError lang={lang} error={detail.error} onRetry={() => detail.refetch()} /></div>;

  const d = detail.data;
  const c = d.case;
  const st = caseStatusLabel(lang, c.status);
  const dl = due(lang, c.deadline_at, now);
  return (
    <div className="min-w-0 space-y-4">
      <button type="button" onClick={onBack} className="lg:hidden inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-text-primary cursor-pointer">
        <ArrowLeft className="w-3.5 h-3.5" />{tr('Về hàng chờ', 'Back to queue')}
      </button>
      <header className={`${panel} p-5 grid gap-4 md:grid-cols-[1fr_auto] md:items-end`}>
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-lg font-bold text-text-primary">{c.case_no}</h2>
            <Chip tone={st.tone}>{st.text}</Chip>
          </div>
          <p className="text-[13px] text-text-muted">
            {c.kind === 'violation' ? tr('Báo cáo vi phạm', 'Violation report') : tr('Tranh chấp đơn hàng', 'Order dispute')}
            {' · '}{c.category}{' · '}{tr('chính sách', 'policy')} {c.policy_version}
            {c.seller_silent && ` · ${tr('người bán không trả lời', 'seller stayed silent')}`}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-right">
          <dt className={sub}>{tr('Giá trị', 'Amount')}</dt>
          <dt className={sub}>{tr('Hạn bước hiện tại', 'Current deadline')}</dt>
          <dd className="text-base font-extrabold text-text-primary">{money(c)}</dd>
          <dd className={`text-[13px] font-bold ${dl?.late ? 'text-rose-600 dark:text-rose-400' : 'text-text-primary'}`}>{dl?.text ?? '—'}</dd>
        </dl>
      </header>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px] items-start">
        <div className="space-y-4 min-w-0">
          <EvidenceList lang={lang} detail={d} />
          <MessagesAndDecisions lang={lang} detail={d} />
          <HashChain lang={lang} caseNo={caseNo} />
        </div>
        <div className="space-y-4 xl:sticky xl:top-4">
          <ActionRail lang={lang} c={c} onOpenWallets={onOpenWallets} />
          {isSignedKind(c.kind) && <SignatureChecks lang={lang} caseNo={caseNo} />}
        </div>
      </div>
    </div>
  );
}

function EvidenceList({ lang, detail }: { lang: Lang; detail: CaseDetail }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const items = detail.evidence ?? [];
  const [err, setErr] = useState<unknown>(null);
  return (
    <section aria-label={tr('Bằng chứng', 'Evidence')} className={`${panel} p-4 space-y-3`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-extrabold text-text-primary">{tr('Bằng chứng', 'Evidence')}</h3>
        <span className="text-[11px] text-text-muted">{tr(`${items.length} mục · cùng thứ tự được băm vào chữ ký`, `${items.length} items · hashed into the signature in this order`)}</span>
      </div>
      {!!err && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(err, lang)}</p>}
      {items.length === 0 ? (
        <p className="text-[13px] text-text-muted">{tr('Chưa bên nào nộp bằng chứng.', 'No party has submitted evidence yet.')}</p>
      ) : (
        <ol className="divide-y divide-border-primary">
          {items.map((e, i) => (
            <li key={e.id} className="py-2.5 grid grid-cols-[1.5rem_1fr_auto] gap-x-3 gap-y-1 items-start">
              <span className="font-mono text-[11px] text-text-muted pt-0.5">{i + 1}</span>
              <div className="min-w-0 space-y-1">
                <p className="text-[13px] font-semibold text-text-primary break-words">
                  {e.kind === 'file' || e.kind === 'screenshot' ? e.filename : e.kind === 'link' ? e.url : e.text}
                </p>
                <p className="text-[11px] text-text-muted">
                  {e.party} · {e.kind} · {formatDayTime(e.created_at)}
                  {e.visibility === 'staff_only' && ` · ${tr('chỉ staff', 'staff only')}`}
                  {e.scan_status !== 'clean' && ` · ${tr('quét', 'scan')}: ${e.scan_status}`}
                </p>
                <CopyValue lang={lang} value={b64ToHex(e.content_hash)} display={`sha256 ${shortAddress(b64ToHex(e.content_hash))}`} />
              </div>
              {(e.kind === 'file' || e.kind === 'screenshot') && e.scan_status === 'clean' && (
                <button type="button" aria-label={tr(`Mở ${e.filename}`, `Open ${e.filename}`)} title={tr('Mở qua link 60 giây (được ghi log)', 'Open through a 60 s link (logged)')}
                  onClick={async () => {
                    setErr(null);
                    try {
                      const url = await evidenceLink(detail.case.case_no, e.id);
                      window.open(API_BASE.replace(/\/api\/v1$/, '') + url, '_blank', 'noopener');
                    } catch (x) { setErr(x); }
                  }}
                  className="p-1.5 rounded-lg text-text-muted hover:text-brand-cobalt hover:bg-bg-secondary cursor-pointer">
                  <ExternalLink className="w-4 h-4" />
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function MessagesAndDecisions({ lang, detail }: { lang: Lang; detail: CaseDetail }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const msgs = detail.messages ?? [];
  const decisions = detail.decisions ?? [];
  const analyses = detail.analyses ?? [];
  return (
    <section aria-label={tr('Trao đổi và quyết định', 'Messages and rulings')} className={`${panel} p-4 space-y-4`}>
      {!!analyses.length && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-extrabold text-text-primary">{tr('Gợi ý phân tích (tham khảo)', 'Analysis (advisory)')}</h3>
          {analyses.map((a) => (
            <p key={a.id} className="text-[13px] text-text-primary">
              <span className="font-semibold">{outcomeLabel(lang, a.recommendation)}</span>
              <span className="text-text-muted"> · {a.source} {a.model_version}{a.confidence != null && ` · ${Math.round(a.confidence * 100)}%`}</span>
            </p>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-text-primary"><MessageSquare className="w-4 h-4 text-text-muted" aria-hidden />{tr('Trao đổi', 'Messages')}</h3>
        {msgs.length === 0 ? <p className="text-[13px] text-text-muted">{tr('Chưa có tin nhắn.', 'No messages yet.')}</p> : (
          <ul className="space-y-2">
            {msgs.map((m) => (
              <li key={m.id} className="text-[13px]">
                <span className="font-semibold text-text-primary">{m.party}</span>
                <span className="text-text-muted"> · {formatDayTime(m.created_at)}</span>
                <p className="text-text-primary whitespace-pre-wrap break-words">{m.body}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
      {!!decisions.length && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-text-primary"><Gavel className="w-4 h-4 text-text-muted" aria-hidden />{tr('Quyết định đã ra', 'Rulings')}</h3>
          <ul className="space-y-2">
            {decisions.map((x) => (
              <li key={x.created_at + x.stage} className="text-[13px] space-y-0.5">
                <p><span className="font-semibold text-text-primary">{outcomeLabel(lang, x.outcome)}</span><span className="text-text-muted"> · {x.stage} · {x.decided_via} · {formatDayTime(x.created_at)}</span></p>
                <p className="text-text-primary whitespace-pre-wrap break-words">{x.rationale}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function HashChain({ lang, caseNo }: { lang: Lang; caseNo: string }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const tl = useCaseTimeline(caseNo);
  return (
    <section aria-label={tr('Chuỗi sự kiện', 'Event chain')} className={`${panel} p-4 space-y-3`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-extrabold text-text-primary">{tr('Chuỗi sự kiện (hash chain)', 'Event chain (hash chain)')}</h3>
        <span className="text-[11px] text-text-muted">{tr('chỉ thêm, không sửa', 'append-only')}</span>
      </div>
      {tl.isPending && <div className="h-24 rounded-xl bg-bg-secondary motion-safe:animate-pulse" aria-busy="true" />}
      {tl.isError && <QueryError lang={lang} error={tl.error} onRetry={() => tl.refetch()} />}
      {tl.data && (
        <ol className="relative border-l border-border-primary ml-1.5 space-y-3">
          {tl.data.map((e) => {
            const signed = e.action === 'decision_signed';
            return (
              <li key={e.seq} className="pl-4 relative">
                <span aria-hidden className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full border-2 border-bg-card ${signed ? 'bg-brand-cobalt' : 'bg-slate-300 dark:bg-slate-600'}`} />
                <p className="text-[13px] text-text-primary">
                  <span className="font-mono text-[11px] text-text-muted mr-1.5">#{e.seq}</span>
                  {signed && <PenLine className="inline w-3.5 h-3.5 mr-1 text-brand-cobalt" aria-hidden />}
                  <span className="font-semibold">{e.public_summary || e.action}</span>
                </p>
                <p className="text-[11px] text-text-muted">
                  {e.actor_role} · {formatDayTime(e.created_at)}
                  {e.from_status !== e.to_status && ` · ${e.from_status} → ${e.to_status}`}
                  {' · '}{e.anchor ? (e.anchor.tx_hash ? tr('đã neo lên chain', 'anchored') : tr('đã gom lô', 'batched')) : tr('chờ neo', 'not anchored yet')}
                </p>
                <CopyValue lang={lang} value={e.event_hash} display={shortAddress('0x' + e.event_hash)} />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/* ---------- actions ---------- */

function ActionRail({ lang, c, onOpenWallets }: { lang: Lang; c: StaffCase; onOpenWallets: () => void }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const me = useSession()?.accountId;
  const act = useStaffActions(c.case_no);
  const [notice, setNotice] = useState('');
  const action = signActionFor(c.status);

  let body: React.ReactNode;
  if (c.status === 'IN_REVIEW' && c.assigned_to !== me) {
    body = c.assigned_to ? (
      <p className="text-[13px] text-text-muted">{tr('Một kiểm duyệt viên khác đang xử lý case này. Quyền xử lý tự hết hạn nếu họ không ra quyết định.', 'Another moderator holds this case. The claim lapses if they do not rule.')}</p>
    ) : (
      <div className="space-y-2">
        <p className="text-[13px] text-text-muted">{tr('Nhận xử lý để khoá case cho bạn trước khi ra quyết định.', 'Claim the case to lock it for you before ruling.')}</p>
        {act.claim.isError && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(act.claim.error, lang)}</p>}
        <Button size="sm" loading={act.claim.isPending} onClick={() => act.claim.mutate()}>{tr('Nhận xử lý', 'Claim case')}</Button>
      </div>
    );
  } else if (action === 'decide' || action === 'appeal_decide') {
    body = c.kind === 'violation'
      ? <ViolationRuling lang={lang} c={c} onDone={setNotice} />
      : <SignedRuling key={c.status} lang={lang} c={c} action={action} onOpenWallets={onOpenWallets} onDone={setNotice} />;
  } else if (action === 'approve') {
    body = <Approval lang={lang} c={c} me={me} onOpenWallets={onOpenWallets} onDone={setNotice} />;
  } else {
    body = <p className="text-[13px] text-text-muted">{tr('Không có thao tác của staff ở trạng thái này.', 'No staff action in this status.')}</p>;
  }

  return (
    <section aria-label={tr('Thao tác', 'Actions')} className={`${panel} p-4 space-y-3`}>
      <h3 className="text-sm font-extrabold text-text-primary">{tr('Thao tác', 'Actions')}</h3>
      {notice && <p role="status" className="p-2.5 rounded-xl bg-emerald-500/10 text-[12px] font-bold text-emerald-700 dark:text-emerald-400">{notice}</p>}
      {body}
    </section>
  );
}

/** Who will sign: the staff member's active arbiter wallet vs the one connected right now. */
function useArbiterReadiness() {
  const me = useSession()?.accountId;
  const wallets = useArbiterWallets();
  const { address } = useAccount();
  const mine = wallets.data?.find((w) => w.account_id === me && w.state === 'active');
  const pending = wallets.data?.some((w) => w.account_id === me && w.state === 'pending');
  const mismatch = !!mine && !!address && address.toLowerCase() !== mine.address;
  return { loading: wallets.isPending, mine, pending, address, mismatch };
}

function WalletLine({ lang, onOpenWallets }: { lang: Lang; onOpenWallets: () => void }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const r = useArbiterReadiness();
  if (r.loading) return <div className="h-10 rounded-xl bg-bg-secondary motion-safe:animate-pulse" />;
  if (!r.mine) {
    return (
      <div role="status" className="p-2.5 rounded-xl bg-amber-500/10 text-[12px] text-amber-800 dark:text-amber-300 space-y-1">
        <p className="font-bold">{r.pending ? tr('Ví trọng tài của bạn đang chờ admin khác duyệt.', 'Your arbiter wallet is waiting for another admin.') : tr('Bạn chưa có ví trọng tài đang hiệu lực.', 'You have no active arbiter wallet.')}</p>
        <button type="button" onClick={onOpenWallets} className="font-bold underline cursor-pointer">{tr('Mở sổ ví trọng tài', 'Open the arbiter wallets')}</button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-bg-secondary text-[12px]">
      <Wallet className="w-4 h-4 text-text-muted shrink-0" aria-hidden />
      <span className="text-text-muted">{tr('Ký bằng', 'Signs with')}</span>
      <span className="font-mono font-bold text-text-primary">{shortAddress(r.mine.address)}</span>
      {r.mismatch && <span className="ml-auto text-amber-700 dark:text-amber-400 font-bold">{tr('ví đang mở khác', 'other wallet open')}</span>}
    </div>
  );
}

/** The memorable bit: the exact payload the wallet will sign, read in plain words first. */
function SigningSheet({ lang, td, c, loading, error }: { lang: Lang; td?: ServerTypedData; c: StaffCase; loading: boolean; error: unknown }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  if (loading) return <div className="h-44 rounded-xl bg-bg-secondary motion-safe:animate-pulse" aria-busy="true" />;
  if (error) return <p role="alert" className="text-[12px] text-rose-600">{errorMessage(error, lang)}</p>;
  if (!td) return null;
  const m = td.message;
  const amount = String(m.amount);
  const rows: [string, React.ReactNode][] = [
    [tr('Case', 'Case'), <span key="c" className="font-mono">{c.case_no}</span>],
    [tr('Hành động', 'Action'), actionLabel(lang, Number(m.action) as 1 | 2 | 3)],
    [tr('Kết quả', 'Outcome'), Number(m.outcome) === 1 ? outcomeLabel(lang, 'favor_buyer') : outcomeLabel(lang, 'favor_seller')],
    [tr('Số tiền hoàn', 'Refund amount'), amount === '0' ? tr('0 (không hoàn)', '0 (no refund)') : money({ amount, currency: m.currency as StaffCase['currency'] })],
    [tr('Bằng chứng', 'Evidence'), <CopyValue key="e" lang={lang} value={String(m.evidenceHash)} display={shortAddress(String(m.evidenceHash))} />],
    [tr('Miền ký', 'Domain'), `${td.domain.name} v${td.domain.version} · chain ${td.domain.chainId}`],
  ];
  return (
    <figure className="rounded-xl border border-dashed border-border-primary bg-bg-secondary/60 p-3 space-y-2">
      <figcaption className="flex items-center gap-1.5 text-[12px] font-bold text-text-primary">
        <FileText className="w-3.5 h-3.5 text-brand-cobalt" aria-hidden />{tr('Nội dung ví sẽ ký (EIP-712)', 'What your wallet will sign (EIP-712)')}
      </figcaption>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12px]">
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-text-muted">{k}</dt>
            <dd className="text-text-primary font-semibold min-w-0 break-words">{v}</dd>
          </React.Fragment>
        ))}
      </dl>
      <p className="text-[11px] text-text-muted leading-relaxed">{tr('Máy chủ dựng nội dung này từ dữ liệu của case; bạn chỉ thêm nonce ngẫu nhiên và hạn 10 phút theo giờ thật. Có bằng chứng mới sau lúc ký thì phải ký lại.', 'The server builds this from the case; you only add a random nonce and a 10-minute deadline on real time. New evidence after you sign means signing again.')}</p>
    </figure>
  );
}

type Step = 0 | 1 | 2 | 3; // idle · signing in wallet · sending · done

function Steps({ lang, step, failed }: { lang: Lang; step: Step; failed: boolean }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const items = [tr('Đọc nội dung', 'Read the payload'), tr('Ký trong ví', 'Sign in wallet'), tr('Gửi và kiểm chữ ký', 'Send and verify')];
  return (
    <ol aria-label={tr('Tiến trình ký', 'Signing progress')} className="flex items-center gap-2 text-[11px] font-semibold">
      {items.map((label, i) => {
        const doneStep = step > i + 1 || step === 3;
        const current = step === i + 1 || (step === 0 && i === 0);
        const Icon = doneStep ? CheckCircle2 : current && failed ? XCircle : current && step > 0 ? Loader2 : Circle;
        return (
          <li key={label} aria-current={current ? 'step' : undefined} className={`flex items-center gap-1 ${doneStep ? 'text-emerald-600 dark:text-emerald-400' : current ? (failed ? 'text-rose-600' : 'text-text-primary') : 'text-text-muted'}`}>
            <Icon className={`w-3.5 h-3.5 ${current && step > 0 && !failed ? 'motion-safe:animate-spin' : ''}`} aria-hidden />
            {label}
            {i < items.length - 1 && <span aria-hidden className="w-3 h-px bg-border-primary ml-1" />}
          </li>
        );
      })}
    </ol>
  );
}

function SignedRuling({ lang, c, action, onOpenWallets, onDone }: {
  lang: Lang; c: StaffCase; action: SignAction; onOpenWallets: () => void; onDone: (s: string) => void;
}) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [rationale, setRationale] = useState('');
  const [step, setStep] = useState<Step>(0);
  const [err, setErr] = useState<unknown>(null);
  const [unsignedAsk, setUnsignedAsk] = useState(false);
  const td = useRulingTypedData(c.case_no, action, outcome);
  const sign = useSignRuling();
  const act = useStaffActions(c.case_no);
  const ready = useArbiterReadiness();
  const len = [...rationale.trim()].length;
  const valid = !!outcome && len >= 50 && len <= 5000;
  const fourEyes = c.currency !== 'VND' || Number(c.amount ?? 0) > 2_000_000;

  async function submit(signed: boolean) {
    if (!outcome || !valid) return;
    setErr(null);
    try {
      let signature;
      if (signed) {
        if (!td.data) return;
        setStep(1);
        const s = await sign.mutateAsync(td.data);
        signature = { nonce: s.nonce, deadline: s.deadline, signature: s.signature, evidence_hash: s.evidence_hash };
      }
      setStep(2);
      const k = await act.decide.mutateAsync({ outcome, rationale: rationale.trim(), signature });
      setStep(3);
      onDone(k.status === 'AWAITING_APPROVAL'
        ? tr('Đã gửi đề xuất có chữ ký. Một admin khác phải duyệt và ký.', 'Signed proposal sent. Another admin must approve and sign.')
        : tr('Đã ra quyết định. Case vào hạn kháng nghị.', 'Ruling recorded. The case is in its appeal window.'));
    } catch (e) {
      setErr(e);
      if ((e as { code?: string }).code === 'STALE_CASE') td.refetch();
    }
  }

  return (
    <div className="space-y-3">
      <WalletLine lang={lang} onOpenWallets={onOpenWallets} />
      <fieldset className="space-y-1.5">
        <legend className={sub}>{tr('Kết quả', 'Outcome')}</legend>
        {(['favor_buyer', 'favor_seller'] as const).map((o) => (
          <label key={o} className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${outcome === o ? 'border-brand-cobalt/60 bg-brand-badge' : 'border-border-primary hover:bg-bg-secondary'}`}>
            <input type="radio" name={`outcome-${c.case_no}`} checked={outcome === o} onChange={() => { setOutcome(o); setStep(0); setErr(null); }} className="mt-0.5 accent-[var(--color-brand-cobalt)]" />
            <span className="text-[13px]">
              <span className="block font-semibold text-text-primary">{outcomeLabel(lang, o)}</span>
              <span className="block text-[11px] text-text-muted">{o === 'favor_buyer' ? tr(`Hoàn ${money(c)} cho người mua`, `Refund ${money(c)} to the buyer`) : tr('Giữ giao dịch, không hoàn tiền', 'Keep the sale, no refund')}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className={sub}>{tr('Lý do (cả hai bên sẽ đọc)', 'Rationale (both parties read it)')}</span>
        <textarea value={rationale} onChange={(e) => setRationale(e.target.value)} rows={5} maxLength={5000}
          className="w-full px-3 py-2 rounded-xl bg-bg-secondary border border-border-primary text-[13px] text-text-primary focus:outline-none focus:border-brand-cobalt focus:ring-4 focus:ring-brand-cobalt/10" />
        <span className={`text-[11px] ${len > 0 && len < 50 ? 'text-amber-700 dark:text-amber-400' : 'text-text-muted'}`}>{tr(`${len}/5000 ký tự, tối thiểu 50`, `${len}/5000 characters, at least 50`)}</span>
      </label>
      {fourEyes && <p className="text-[12px] text-text-muted">{tr('Trên 2.000.000 ₫ (hoặc không phải VND): đây là đề xuất, cần admin thứ hai duyệt và ký.', 'Above 2,000,000 ₫ (or not VND): this is a proposal; a second admin must approve and sign.')}</p>}
      {outcome && <SigningSheet lang={lang} td={td.data} c={c} loading={td.isPending} error={td.error} />}
      {outcome && <Steps lang={lang} step={step} failed={!!err} />}
      {!!err && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(err, lang)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!valid || !td.data || !ready.mine} loading={step === 1 || step === 2} onClick={() => submit(true)}>
          <PenLine className="w-3.5 h-3.5" />{tr('Ký và gửi quyết định', 'Sign and send ruling')}
        </Button>
        {!ready.loading && !ready.mine && (
          <Button size="sm" variant="ghost" disabled={!valid || act.decide.isPending} onClick={() => setUnsignedAsk(true)}>{tr('Gửi không ký', 'Send unsigned')}</Button>
        )}
      </div>
      {unsignedAsk && (
        <Dialog title={tr('Gửi quyết định không có chữ ký?', 'Send the ruling unsigned?')} onClose={() => setUnsignedAsk(false)}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setUnsignedAsk(false)}>{tr('Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.primary} onClick={() => { setUnsignedAsk(false); submit(false); }}>{tr('Gửi không ký', 'Send unsigned')}</button>
          </>}>
          <p className="text-sm text-text-muted">{tr('Chỉ được khi máy chủ không bắt buộc chữ ký (DISPUTE_DECISION_SIGNATURE=off). Quyết định sẽ không có bằng chứng ai đã ký; máy chủ trả lỗi nếu chữ ký là bắt buộc.', 'Only works while the server does not require signatures (DISPUTE_DECISION_SIGNATURE=off). The ruling carries no proof of who signed; the server refuses if signatures are required.')}</p>
        </Dialog>
      )}
    </div>
  );
}

function ViolationRuling({ lang, c, onDone }: { lang: Lang; c: StaffCase; onDone: (s: string) => void }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [outcome, setOutcome] = useState<ViolationOutcome | null>(null);
  const [rationale, setRationale] = useState('');
  const act = useStaffActions(c.case_no);
  const len = [...rationale.trim()].length;
  return (
    <div className="space-y-3">
      <p className="text-[12px] text-text-muted">{tr('Vi phạm không có tiền chuyển đi nên không cần chữ ký ví.', 'Violations move no money, so no wallet signature.')}</p>
      <div className="flex gap-2">
        {(['confirm_violation', 'reject_violation'] as const).map((o) => (
          <button key={o} type="button" aria-pressed={outcome === o} onClick={() => setOutcome(o)}
            className={`flex-1 h-9 rounded-xl border text-[12px] font-bold cursor-pointer ${outcome === o ? 'border-brand-cobalt/60 bg-brand-badge text-text-primary' : 'border-border-primary text-text-muted hover:bg-bg-secondary'}`}>
            {outcomeLabel(lang, o)}
          </button>
        ))}
      </div>
      <textarea aria-label={tr('Lý do', 'Rationale')} value={rationale} onChange={(e) => setRationale(e.target.value)} rows={4} maxLength={5000}
        className="w-full px-3 py-2 rounded-xl bg-bg-secondary border border-border-primary text-[13px] text-text-primary focus:outline-none focus:border-brand-cobalt" />
      <p className="text-[11px] text-text-muted">{tr(`${len}/5000 ký tự, tối thiểu 50`, `${len}/5000 characters, at least 50`)}</p>
      {act.decide.isError && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(act.decide.error, lang)}</p>}
      <Button size="sm" disabled={!outcome || len < 50} loading={act.decide.isPending}
        onClick={() => outcome && act.decide.mutate({ outcome, rationale: rationale.trim() }, { onSuccess: () => onDone(tr('Đã gửi quyết định.', 'Ruling sent.')) })}>
        {tr('Gửi quyết định', 'Send ruling')}
      </Button>
    </div>
  );
}

function Approval({ lang, c, me, onOpenWallets, onDone }: {
  lang: Lang; c: StaffCase; me?: string; onOpenWallets: () => void; onDone: (s: string) => void;
}) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const own = !!me && c.proposed_by === me;
  const outcome = (c.proposed_outcome ?? null) as Outcome | null;
  const td = useRulingTypedData(c.case_no, own ? null : 'approve', outcome);
  const sign = useSignRuling();
  const act = useStaffActions(c.case_no);
  const ready = useArbiterReadiness();
  const [step, setStep] = useState<Step>(0);
  const [err, setErr] = useState<unknown>(null);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');

  async function approve() {
    if (!td.data) return;
    setErr(null);
    try {
      setStep(1);
      const s = await sign.mutateAsync(td.data);
      setStep(2);
      await act.approve.mutateAsync({ decision: 'approve', signature: { nonce: s.nonce, deadline: s.deadline, signature: s.signature, evidence_hash: s.evidence_hash } });
      setStep(3);
      onDone(tr('Đã duyệt và ký. Quyết định có hai chữ ký, case vào hạn kháng nghị.', 'Approved and signed. The ruling carries two signatures and enters its appeal window.'));
    } catch (e) {
      setErr(e);
    }
  }

  return (
    <div className="space-y-3">
      <div className="p-3 rounded-xl bg-bg-secondary space-y-1 text-[13px]">
        <p className={sub}>{tr('Đề xuất của admin thứ nhất', 'First admin’s proposal')}</p>
        <p className="font-semibold text-text-primary">{outcome ? outcomeLabel(lang, outcome) : '—'}</p>
        {c.proposed_rationale && <p className="text-text-primary whitespace-pre-wrap break-words">{c.proposed_rationale}</p>}
        <p className="text-[11px] text-text-muted">{c.proposed_at && formatDayTime(c.proposed_at)} · <span className="font-mono">{c.proposed_by?.slice(0, 8)}</span></p>
      </div>
      {own ? (
        <p role="status" className="p-2.5 rounded-xl bg-amber-500/10 text-[12px] font-bold text-amber-800 dark:text-amber-300">{tr('Bạn là người đề xuất. Four-eyes cần một admin khác duyệt.', 'You proposed this. Four-eyes needs a different admin.')}</p>
      ) : (
        <>
          <WalletLine lang={lang} onOpenWallets={onOpenWallets} />
          <SigningSheet lang={lang} td={td.data} c={c} loading={td.isPending} error={td.error} />
          <Steps lang={lang} step={step} failed={!!err} />
          {!!err && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(err, lang)}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!td.data || !ready.mine} loading={step === 1 || step === 2} onClick={approve}>
              <ShieldCheck className="w-3.5 h-3.5" />{tr('Duyệt và ký', 'Approve and sign')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setRejecting(true)}><Undo2 className="w-3.5 h-3.5" />{tr('Trả lại xét lại', 'Send back')}</Button>
          </div>
        </>
      )}
      {rejecting && (
        <Dialog title={tr('Trả đề xuất về xét lại?', 'Send the proposal back?')} onClose={() => setRejecting(false)}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setRejecting(false)}>{tr('Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.danger} disabled={[...note.trim()].length < 10 || act.approve.isPending}
              onClick={() => act.approve.mutate({ decision: 'reject', note: note.trim() }, {
                onSuccess: () => { setRejecting(false); onDone(tr('Đã trả đề xuất. Case quay về hàng chờ xét xử.', 'Proposal sent back. The case is in review again.')); },
              })}>{tr('Trả lại', 'Send back')}</button>
          </>}>
          <p className="text-sm text-text-muted">{tr('Không cần ký vì không có tiền chuyển đi. Ghi chú chỉ staff thấy, 10–2000 ký tự.', 'No signature: no money moves. The note is staff-only, 10–2000 characters.')}</p>
          <textarea aria-label={tr('Ghi chú', 'Note')} value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={2000}
            className="w-full px-3 py-2 rounded-xl bg-bg-secondary border border-border-primary text-[13px] text-text-primary focus:outline-none focus:border-brand-cobalt" />
          {act.approve.isError && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(act.approve.error, lang)}</p>}
        </Dialog>
      )}
    </div>
  );
}

function SignatureChecks({ lang, caseNo }: { lang: Lang; caseNo: string }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const sigs = useCaseSignatures(caseNo);
  return (
    <section aria-label={tr('Chữ ký đã lưu', 'Stored signatures')} className={`${panel} p-4 space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-text-primary">{tr('Chữ ký đã lưu', 'Stored signatures')}</h3>
        <button type="button" onClick={() => sigs.refetch()} className="inline-flex items-center gap-1 text-[12px] font-bold text-brand-cobalt cursor-pointer hover:underline">
          <RefreshCw className={`w-3.5 h-3.5 ${sigs.isFetching ? 'motion-safe:animate-spin' : ''}`} aria-hidden />{tr('Kiểm lại', 'Re-verify')}
        </button>
      </div>
      {sigs.isPending && <div className="h-16 rounded-xl bg-bg-secondary motion-safe:animate-pulse" aria-busy="true" />}
      {sigs.isError && <QueryError lang={lang} error={sigs.error} onRetry={() => sigs.refetch()} />}
      {sigs.data?.length === 0 && <p className="text-[13px] text-text-muted">{tr('Case này chưa có quyết định nào được ký.', 'No signed ruling on this case yet.')}</p>}
      {!!sigs.data?.length && (
        <ul className="divide-y divide-border-primary">
          {sigs.data.map((s) => (
            <li key={s.id} className="py-2.5 space-y-1">
              <p className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-semibold text-text-primary">{actionLabel(lang, s.action)}</span>
                {s.valid
                  ? <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400"><Check className="w-3.5 h-3.5" aria-hidden />{tr('Hợp lệ', 'Valid')}</span>
                  : <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600"><AlertTriangle className="w-3.5 h-3.5" aria-hidden />{tr('Không hợp lệ', 'Invalid')}</span>}
              </p>
              <p className="text-[11px] text-text-muted">{formatDayTime(s.signed_at)}</p>
              <CopyValue lang={lang} value={s.signer_address} display={`${tr('ví', 'wallet')} ${shortAddress(s.signer_address)}`} />
              <CopyValue lang={lang} value={s.typed_data_hash} display={`digest ${shortAddress(s.typed_data_hash)}`} />
              {s.reason && <p className="text-[11px] text-rose-600">{s.reason}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="flex gap-1.5 text-[11px] text-text-muted leading-relaxed"><Link2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />{tr('Máy chủ băm lại từ các cột đã lưu, khôi phục người ký và kiểm ví có hiệu lực lúc ký. Ví thu hồi sau đó không làm hỏng quyết định cũ.', 'The server re-hashes the stored columns, recovers the signer and checks the wallet was valid when signed. A wallet revoked later does not break an earlier ruling.')}</p>
    </section>
  );
}
