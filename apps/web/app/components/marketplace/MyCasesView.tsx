'use client';

// "Tranh chấp của tôi": the buyer's and the seller's side of a dispute
// (ADR-006): where the case stands, the deadline on the business clock, the
// thread, evidence, and the one or two actions the status allows.
import React, { useEffect, useState } from 'react';
import {
  ArrowLeft, Check, CircleDot, Download, ExternalLink, FileUp, Gavel, Inbox, Link2, MessageSquare, Scale, Send, ShieldCheck, Undo2, Wrench,
} from 'lucide-react';

import { askedForInfo, canDownload, downloadEvidence, isClosed, loserOf, PARTY_STEPS, partyActions, partyStep, secondsLeft, useMyCases, usePartyActions } from '@/lib/cases';
import { b64ToHex, caseStatusLabel, outcomeLabel, useCaseDetail, useCaseTimeline, type CaseDetail, type StaffCase } from '@/lib/disputes';
import { formatOffset } from '@/lib/escrowAdmin';
import { formatAVAX, formatDayTime, formatVND, shortAddress } from '@/lib/format';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, card, Chip, CopyValue, EmptyState, ErrorBox, heading, Lang, Shimmer, t } from './ui';
import SandboxBanner from '../shared/SandboxBanner';
import WorkspaceHero from '../workspace/WorkspaceHero';

const area = 'w-full px-3 py-2 text-sm rounded-xl bg-white dark:bg-[#0B111C] border border-slate-200 dark:border-white/[0.08] text-[#0A2540] dark:text-white focus:outline-none focus:border-brand-cobalt focus:ring-4 focus:ring-brand-cobalt/10';
const money = (c: Pick<StaffCase, 'amount' | 'currency'>) => (!c.amount ? '—' : c.currency === 'AVAX_WEI' ? `${formatAVAX(c.amount)} AVAX (demo)` : formatVND(Number(c.amount)));
const roleLabel = (lang: Lang, r: string) => ({ buyer: t(lang, 'người mua', 'buyer'), seller: t(lang, 'người bán', 'seller'), reporter: t(lang, 'người báo cáo', 'reporter') })[r] ?? r;

export default function MyCasesView({ lang, initialCase }: { lang: Lang; initialCase?: string }) {
  // The parent remounts this view (key) to open another case.
  const [open, setOpen] = useState<string | undefined>(initialCase);
  const q = useMyCases();

  if (open) return <CasePage lang={lang} caseNo={open} onBack={() => setOpen(undefined)} />;
  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-16">
      <WorkspaceHero
        art="disputes"
        title={t(lang, 'Tranh chấp của tôi', 'My disputes')}
        subtitle={t(lang, 'Tiền vẫn được giữ trung gian trong lúc tranh chấp được giải quyết. Mỗi bước được ghi vào chuỗi sự kiện và neo lên chain.', 'Funds stay in escrow while a dispute is resolved. Every step is recorded in an event chain anchored on chain.')}
      />
      <SandboxBanner lang={lang} />
      {q.isPending ? (
        <div className="space-y-2">{[0, 1].map((i) => <Shimmer key={i} className="h-16" />)}</div>
      ) : q.error ? (
        <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState icon={Inbox} title={t(lang, 'Bạn chưa có tranh chấp nào', 'No disputes yet')}
          body={t(lang, 'Khiếu nại một đơn trong "Đơn hàng của tôi" khi gói nhận được không đúng mô tả.', 'Dispute an order from "My orders" when the bundle is not as described.')} />
      ) : (
        <ul className={`${card} divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden`}>
          {q.data.map((c) => {
            const s = caseStatusLabel(lang, c.status);
            return (
              <li key={c.case_no}>
                <button type="button" onClick={() => setOpen(c.case_no)} className="w-full grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] cursor-pointer">
                  <Scale className="w-5 h-5 text-slate-400" strokeWidth={1.75} aria-hidden />
                  <span className="min-w-0">
                    <span className={`block font-mono text-[13px] font-bold ${heading}`}>{c.case_no}</span>
                    <span className="block text-xs text-slate-500">{c.category} · {formatDayTime(c.created_at)}{c.deadline_at && !isClosed(c.status) && ` · ${t(lang, 'hạn', 'due')} ${formatDayTime(c.deadline_at)}`}</span>
                  </span>
                  <span className="text-right space-y-1">
                    <span className={`block text-[13px] font-semibold tabular-nums ${heading}`}>{money(c)}</span>
                    <Chip tone={s.tone}>{s.text}</Chip>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function useTick(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function CasePage({ lang, caseNo, onBack }: { lang: Lang; caseNo: string; onBack: () => void }) {
  const q = useCaseDetail(caseNo);
  const now = useTick();
  if (q.isPending) return <div className="max-w-5xl mx-auto space-y-3"><Shimmer className="h-28" /><Shimmer className="h-64" /></div>;
  if (q.error) return <div className="max-w-5xl mx-auto space-y-3"><BackBtn lang={lang} onBack={onBack} /><ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} /></div>;
  const d = q.data;
  const c = d.case;
  const st = caseStatusLabel(lang, c.status);
  const step = partyStep(c.status);
  const left = isClosed(c.status) ? null : secondsLeft(c.deadline_at, d.now, q.dataUpdatedAt, now);

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-16">
      <BackBtn lang={lang} onBack={onBack} />
      <SandboxBanner lang={lang} />
      <header className={`${card} p-5 md:p-6 space-y-5`}>
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className={`font-mono text-xl font-bold ${heading}`}>{c.case_no}</h1>
              <Chip tone={st.tone}>{st.text}</Chip>
            </div>
            <p className="text-[13px] text-slate-500">{t(lang, 'Bạn là', 'You are the')} {roleLabel(lang, d.your_role)} · {c.category} · {t(lang, 'chính sách', 'policy')} {c.policy_version}</p>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 text-right">
            <dt className="text-[11px] font-bold text-slate-500">{t(lang, 'Giá trị', 'Amount')}</dt>
            <dt className="text-[11px] font-bold text-slate-500">{t(lang, 'Hạn bước này', 'This step ends')}</dt>
            <dd className={`text-base font-extrabold tabular-nums ${heading}`}>{money(c)}</dd>
            <dd className={`text-[13px] font-bold tabular-nums ${left !== null && left <= 0 ? 'text-rose-600' : heading}`}>
              {left === null ? '—' : left <= 0 ? t(lang, 'đã hết hạn', 'passed') : t(lang, `còn ${formatOffset(lang, left, 2)}`, `${formatOffset(lang, left, 2)} left`)}
            </dd>
          </dl>
        </div>
        <ol aria-label={t(lang, 'Tiến trình tranh chấp', 'Dispute progress')} className="grid grid-cols-4 gap-2">
          {PARTY_STEPS.map((p, i) => (
            <li key={p.key} aria-current={i === step ? 'step' : undefined} className="space-y-1.5">
              <span className={`block h-1 rounded-full ${i < step || (i === step && isClosed(c.status)) ? 'bg-emerald-500' : i === step ? 'bg-brand-cobalt' : 'bg-slate-200 dark:bg-white/10'}`} />
              <span className={`text-[11px] font-semibold ${i <= step ? heading : 'text-slate-400'}`}>{t(lang, p.vn, p.en)}</span>
            </li>
          ))}
        </ol>
      </header>

      {askedForInfo(d.your_role, c) && (
        <section aria-label={t(lang, 'Kiểm duyệt viên cần thêm thông tin', 'The moderator needs more information')}
          className="p-4 rounded-2xl border border-amber-500/25 bg-amber-500/10 space-y-1">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-amber-900 dark:text-amber-200">
            <MessageSquare className="w-4 h-4" aria-hidden />{t(lang, 'Kiểm duyệt viên cần thêm thông tin từ bạn', 'The moderator needs more information from you')}
          </h2>
          <p className="text-[13px] text-amber-900 dark:text-amber-200">
            {t(lang, 'Đọc câu hỏi ở phần Trao đổi và trả lời bằng tin nhắn, kèm bằng chứng nếu có.', 'Read the question under Messages and answer with a message, with evidence if you have it.')}
            {left !== null && left > 0 && ` ${t(lang, `Còn ${formatOffset(lang, left, 2)}.`, `${formatOffset(lang, left, 2)} left.`)}`}
            {' '}{t(lang, 'Tin nhắn trả lời đưa case quay lại xét. Hết hạn mà chưa trả lời thì case được xét với những gì đang có.', 'Your answer returns the case to review. Without one, the case is decided on what it already has.')}
          </p>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <div className="space-y-5 min-w-0">
          <Rulings lang={lang} d={d} />
          <Thread lang={lang} d={d} />
          <EvidenceBlock lang={lang} d={d} />
          <Timeline lang={lang} caseNo={caseNo} />
        </div>
        <ActionPanel lang={lang} d={d} />
      </div>
    </div>
  );
}

const BackBtn = ({ lang, onBack }: { lang: Lang; onBack: () => void }) => (
  <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-500 hover:text-[#0A2540] dark:hover:text-white cursor-pointer">
    <ArrowLeft className="w-4 h-4" aria-hidden />{t(lang, 'Tranh chấp của tôi', 'My disputes')}
  </button>
);

function Rulings({ lang, d }: { lang: Lang; d: CaseDetail }) {
  const ds = d.decisions ?? [];
  const appeals = d.appeals ?? [];
  if (!ds.length) return null;
  return (
    <section aria-label={t(lang, 'Quyết định', 'Ruling')} className={`${card} p-5 space-y-3`}>
      <h2 className={`flex items-center gap-2 text-sm font-extrabold ${heading}`}><Gavel className="w-4 h-4 text-slate-400" aria-hidden />{t(lang, 'Quyết định', 'Ruling')}</h2>
      {ds.map((x) => (
        <div key={x.created_at + x.stage} className="space-y-1">
          <p className="text-[14px] font-bold text-[#0A2540] dark:text-white">{outcomeLabel(lang, x.outcome)}</p>
          <p className="text-[12px] text-slate-500">{x.stage} · {formatDayTime(x.created_at)}</p>
          <p className="text-[13px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">{x.rationale}</p>
        </div>
      ))}
      {appeals.map((a) => (
        <div key={a.party + a.created_at} className="space-y-1 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
          <p className={`text-[13px] font-bold ${heading}`}>
            {a.party === d.your_role ? t(lang, 'Kháng nghị của bạn', 'Your appeal') : t(lang, `Kháng nghị của ${roleLabel(lang, a.party)}`, `The ${roleLabel(lang, a.party)}'s appeal`)}
          </p>
          <p className="text-[12px] text-slate-500">{formatDayTime(a.created_at)} · {t(lang, `${a.new_evidence_ids.length} bằng chứng mới`, `${a.new_evidence_ids.length} new piece(s) of evidence`)}</p>
          <p className="text-[13px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">{a.reason}</p>
        </div>
      ))}
    </section>
  );
}

function Thread({ lang, d }: { lang: Lang; d: CaseDetail }) {
  const act = usePartyActions(d.case.case_no);
  const [body, setBody] = useState('');
  const msgs = d.messages ?? [];
  const can = partyActions(d.your_role, d.case).message;
  return (
    <section aria-label={t(lang, 'Trao đổi', 'Messages')} className={`${card} p-5 space-y-3`}>
      <h2 className={`flex items-center gap-2 text-sm font-extrabold ${heading}`}><MessageSquare className="w-4 h-4 text-slate-400" aria-hidden />{t(lang, 'Trao đổi', 'Messages')}</h2>
      {msgs.length === 0 ? <p className="text-[13px] text-slate-500">{t(lang, 'Chưa có tin nhắn.', 'No messages yet.')}</p> : (
        <ul className="space-y-3">
          {msgs.map((m) => (
            <li key={m.id} className="text-[13px]">
              <p><span className={`font-semibold ${heading}`}>{roleLabel(lang, m.party)}</span><span className="text-slate-400"> · {formatDayTime(m.created_at)}</span></p>
              <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{m.body}</p>
            </li>
          ))}
        </ul>
      )}
      {can && (
        <form className="flex gap-2 items-end" onSubmit={(e) => { e.preventDefault(); act.message.mutate(body.trim(), { onSuccess: () => setBody('') }); }}>
          <label className="flex-1"><span className="sr-only">{t(lang, 'Tin nhắn', 'Message')}</span>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={4000} placeholder={t(lang, 'Viết cho bên kia và kiểm duyệt viên…', 'Write to the other side and the moderator…')} className={area} /></label>
          <Button size="md" type="submit" disabled={!body.trim()} loading={act.message.isPending} aria-label={t(lang, 'Gửi tin nhắn', 'Send message')}><Send className="w-4 h-4" /></Button>
        </form>
      )}
      {act.message.error && <ErrorBox lang={lang} error={act.message.error} />}
    </section>
  );
}

function EvidenceBlock({ lang, d }: { lang: Lang; d: CaseDetail }) {
  const act = usePartyActions(d.case.case_no);
  const [kind, setKind] = useState<'text' | 'link' | 'file'>('text');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const items = d.evidence ?? [];
  const can = partyActions(d.your_role, d.case).evidence;
  const [saveErr, setSaveErr] = useState<unknown>(null);
  const submit = () => act.evidence.mutate(kind === 'file' ? { kind, file: file! } : kind === 'link' ? { kind, url: text.trim() } : { kind, text: text.trim() },
    { onSuccess: () => { setText(''); setFile(null); } });
  return (
    <section aria-label={t(lang, 'Bằng chứng', 'Evidence')} className={`${card} p-5 space-y-3`}>
      <h2 className={`flex items-center gap-2 text-sm font-extrabold ${heading}`}><FileUp className="w-4 h-4 text-slate-400" aria-hidden />{t(lang, 'Bằng chứng', 'Evidence')}</h2>
      {items.length === 0 ? <p className="text-[13px] text-slate-500">{t(lang, 'Chưa có bằng chứng.', 'No evidence yet.')}</p> : (
        <ol className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {items.map((e) => (
            <li key={e.id} className="py-2.5 space-y-0.5 text-[13px]">
              <div className="flex items-start justify-between gap-2">
                <p className={`font-semibold break-words min-w-0 ${heading}`}>{e.kind === 'file' || e.kind === 'screenshot' ? e.filename : e.kind === 'link' ? e.url : e.text}</p>
                {canDownload(e) && (
                  <button type="button" aria-label={t(lang, `Tải ${e.filename}`, `Download ${e.filename}`)}
                    onClick={() => { setSaveErr(null); downloadEvidence(d.case.case_no, e).catch(setSaveErr); }}
                    className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-brand-cobalt hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer">
                    <Download className="w-4 h-4" aria-hidden />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">{roleLabel(lang, e.party)} · {formatDayTime(e.created_at)}{e.scan_status !== 'clean' && ` · ${t(lang, 'quét', 'scan')}: ${e.scan_status}`}</p>
              <CopyValue lang={lang} value={b64ToHex(e.content_hash)} display={`sha256 ${shortAddress(b64ToHex(e.content_hash))}`} />
            </li>
          ))}
        </ol>
      )}
      {!!saveErr && <ErrorBox lang={lang} error={saveErr} />}
      {can && (
        <div className="space-y-2 pt-1">
          <div role="radiogroup" aria-label={t(lang, 'Loại bằng chứng', 'Evidence type')} className="flex gap-1.5">
            {([['text', t(lang, 'Văn bản', 'Text')], ['link', t(lang, 'Liên kết', 'Link')], ['file', t(lang, 'Tệp', 'File')]] as const).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                className={`h-8 px-3 rounded-xl border text-[12px] font-bold cursor-pointer ${kind === k ? 'border-brand-cobalt/60 bg-brand-badge text-[#0A2540] dark:text-white' : 'border-slate-200 dark:border-white/[0.08] text-slate-500'}`}>{label}</button>
            ))}
          </div>
          {kind === 'file'
            ? <input type="file" aria-label={t(lang, 'Chọn tệp', 'Choose a file')} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block text-[13px] text-slate-600 dark:text-slate-300" />
            : <textarea aria-label={kind === 'link' ? t(lang, 'Đường dẫn', 'Link') : t(lang, 'Nội dung', 'Text')} value={text} onChange={(e) => setText(e.target.value)} rows={kind === 'link' ? 1 : 3} maxLength={kind === 'link' ? 2000 : 10000}
                placeholder={kind === 'link' ? 'https://…' : ''} className={area} />}
          <p className="text-[11px] text-slate-500">{t(lang, 'Mỗi bằng chứng được băm SHA-256 và ghi vào chuỗi sự kiện; nộp sau khi kiểm duyệt viên đã ký thì họ phải ký lại.', 'Each item is SHA-256 hashed into the event chain; adding one after the moderator signed makes them sign again.')}</p>
          <Button size="sm" disabled={kind === 'file' ? !file : !text.trim()} loading={act.evidence.isPending} onClick={submit}>{t(lang, 'Nộp bằng chứng', 'Add evidence')}</Button>
          {act.evidence.error && <ErrorBox lang={lang} error={act.evidence.error} />}
        </div>
      )}
    </section>
  );
}

function Timeline({ lang, caseNo }: { lang: Lang; caseNo: string }) {
  const tl = useCaseTimeline(caseNo);
  return (
    <section aria-label={t(lang, 'Chuỗi sự kiện', 'Event chain')} className={`${card} p-5 space-y-3`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className={`text-sm font-extrabold ${heading}`}>{t(lang, 'Chuỗi sự kiện', 'Event chain')}</h2>
        <a href={`/verify?case=${caseNo}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-cobalt hover:underline">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden />{t(lang, 'Kiểm chứng', 'Verify')}<ExternalLink className="w-3 h-3" aria-hidden />
        </a>
      </div>
      {tl.isPending ? <Shimmer className="h-20" /> : tl.error ? <ErrorBox lang={lang} error={tl.error} onRetry={() => tl.refetch()} /> : (
        <ol className="relative border-l border-slate-200 dark:border-white/10 ml-1.5 space-y-2.5">
          {(tl.data ?? []).map((e) => (
            <li key={e.seq} className="pl-4 relative text-[12px]">
              <CircleDot aria-hidden className={`absolute -left-[7px] top-0.5 w-3.5 h-3.5 bg-white dark:bg-[#0F1522] ${e.anchor?.tx_hash ? 'text-emerald-500' : 'text-slate-300'}`} />
              <p className={`font-semibold ${heading}`}><span className="font-mono text-slate-400 mr-1">#{e.seq}</span>{e.public_summary || e.action}</p>
              <p className="text-slate-500">{formatDayTime(e.created_at)} · {e.anchor?.tx_hash ? t(lang, 'đã neo', 'anchored') : t(lang, 'chờ neo', 'not anchored yet')}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function ActionPanel({ lang, d }: { lang: Lang; d: CaseDetail }) {
  const c = d.case;
  const role = d.your_role;
  const act = usePartyActions(c.case_no);
  const last = (d.decisions ?? []).at(-1);
  const accepted = role === 'buyer' ? !!c.buyer_accepted_at : role === 'seller' ? !!c.seller_accepted_at : false;
  const a = partyActions(role, c, { loserRole: loserOf(last?.outcome), accepted });
  const [confirm, setConfirm] = useState<null | 'withdraw' | 'refund' | 'accept'>(null);
  const [notice, setNotice] = useState('');
  const err = act.sellerRespond.error ?? act.offerResponse.error ?? act.withdraw.error ?? act.acceptDecision.error ?? act.appeal.error;
  const none = !a.withdraw && !a.sellerRespond && !a.offerResponse && !a.acceptDecision && !a.appeal;
  const asked = askedForInfo(role, c);
  const offer = [...(d.messages ?? [])].reverse().find((m) => (m as { offer?: { due_at?: string } }).offer) as { offer?: { due_at?: string }; body: string } | undefined;

  const run = (k: NonNullable<typeof confirm>) => {
    const ok = (msg: string) => ({ onSuccess: () => { setConfirm(null); setNotice(msg); } });
    if (k === 'withdraw') act.withdraw.mutate(undefined, ok(t(lang, 'Đã rút khiếu nại. Đơn tiếp tục như bình thường.', 'Dispute withdrawn. The order carries on.')));
    if (k === 'refund') act.sellerRespond.mutate({ action: 'accept_refund' }, ok(t(lang, 'Đã đồng ý hoàn tiền.', 'Refund accepted.')));
    if (k === 'accept') act.acceptDecision.mutate(undefined, ok(t(lang, 'Đã chấp nhận quyết định. Khi cả hai bên chấp nhận, case đóng ngay.', 'Decision accepted. Once both sides accept, the case closes at once.')));
  };

  return (
    <aside aria-label={t(lang, 'Việc bạn có thể làm', 'What you can do')} className={`${card} p-5 space-y-4 lg:sticky lg:top-4`}>
      <h2 className={`text-sm font-extrabold ${heading}`}>{t(lang, 'Việc bạn có thể làm', 'What you can do')}</h2>
      {notice && <p role="status" className="p-2.5 rounded-xl bg-emerald-500/10 text-[12px] font-bold text-emerald-700 dark:text-emerald-400">{notice}</p>}
      {none && <p className="text-[13px] text-slate-500">{isClosed(c.status) ? t(lang, 'Case đã kết thúc.', 'The case is closed.') : asked ? t(lang, 'Trả lời câu hỏi của kiểm duyệt viên bằng một tin nhắn ở phần Trao đổi.', "Answer the moderator's question with a message under Messages.") : t(lang, 'Không có bước nào cần bạn lúc này. Bạn vẫn nhắn tin và nộp bằng chứng được.', 'Nothing waits for you now. You can still message and add evidence.')}</p>}

      {a.sellerRespond && <SellerAnswer lang={lang} caseNo={c.case_no} onRefund={() => setConfirm('refund')} onDone={setNotice} />}
      {a.offerResponse && (
        <div className="space-y-2">
          <p className="text-[13px] text-slate-600 dark:text-slate-300">
            <Wrench className="inline w-4 h-4 mr-1 text-slate-400" aria-hidden />
            {t(lang, 'Người bán đề xuất sửa', 'The seller offers a fix')}{offer?.offer?.due_at && ` ${t(lang, 'trước', 'by')} ${formatDayTime(offer.offer.due_at)}`}.
          </p>
          {offer?.body && <p className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] text-[13px] whitespace-pre-wrap break-words">{offer.body}</p>}
          <div className="flex gap-2">
            <Button size="sm" loading={act.offerResponse.isPending} onClick={() => act.offerResponse.mutate({ decision: 'accept' }, { onSuccess: () => setNotice(t(lang, 'Đã chấp nhận đề xuất.', 'Offer accepted.')) })}>{t(lang, 'Chấp nhận', 'Accept')}</Button>
            <Button size="sm" variant="secondary" onClick={() => act.offerResponse.mutate({ decision: 'reject' }, { onSuccess: () => setNotice(t(lang, 'Đã từ chối; case chuyển sang phân tích.', 'Rejected; the case goes to analysis.')) })}>{t(lang, 'Từ chối', 'Reject')}</Button>
          </div>
        </div>
      )}
      {a.withdraw && <Button size="sm" variant="ghost" onClick={() => setConfirm('withdraw')}><Undo2 className="w-3.5 h-3.5" />{t(lang, 'Rút khiếu nại', 'Withdraw dispute')}</Button>}
      {a.acceptDecision && <Button size="sm" onClick={() => setConfirm('accept')}><Check className="w-3.5 h-3.5" />{t(lang, 'Chấp nhận quyết định', 'Accept the ruling')}</Button>}
      {accepted && c.status === 'APPEAL_WINDOW' && <p className="text-[12px] text-slate-500">{t(lang, 'Bạn đã chấp nhận quyết định.', 'You accepted the ruling.')}</p>}
      {a.appeal && last && <AppealForm lang={lang} d={d} after={last.created_at} onDone={setNotice} />}
      {err && <ErrorBox lang={lang} error={err} />}

      {confirm && (
        <Dialog title={{ withdraw: t(lang, 'Rút khiếu nại?', 'Withdraw the dispute?'), refund: t(lang, 'Đồng ý hoàn tiền?', 'Accept the refund?'), accept: t(lang, 'Chấp nhận quyết định?', 'Accept the ruling?') }[confirm]}
          onClose={() => setConfirm(null)}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setConfirm(null)}>{t(lang, 'Huỷ', 'Cancel')}</button>
            <button type="button" className={confirm === 'accept' ? DIALOG_BTN.primary : DIALOG_BTN.danger} onClick={() => run(confirm)}>{t(lang, 'Xác nhận', 'Confirm')}</button>
          </>}>
          <p className="text-sm text-slate-500">
            {{ withdraw: t(lang, 'Không mở lại được khiếu nại này.', 'This dispute cannot be reopened.'),
               refund: t(lang, `Người mua được hoàn ${money(c)}. Không hoàn tác được.`, `The buyer is refunded ${money(c)}. This cannot be undone.`),
               accept: t(lang, 'Bạn sẽ không kháng nghị được nữa.', 'You will no longer be able to appeal.') }[confirm]}
          </p>
        </Dialog>
      )}
    </aside>
  );
}

function SellerAnswer({ lang, caseNo, onRefund, onDone }: { lang: Lang; caseNo: string; onRefund: () => void; onDone: (s: string) => void }) {
  const act = usePartyActions(caseNo);
  const [mode, setMode] = useState<'offer' | 'contest' | null>(null);
  const [msg, setMsg] = useState('');
  const [due, setDue] = useState('');
  const [[today, maxDue]] = useState(() => [0, 29].map((d) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10)));
  return (
    <div className="space-y-2">
      <p className="text-[13px] text-slate-600 dark:text-slate-300">{t(lang, 'Người mua khiếu nại đơn này. Trả lời trước hạn, nếu không case chuyển sang xét xử.', 'The buyer disputes this order. Answer before the deadline, or the case goes to review.')}</p>
      <div className="grid gap-1.5">
        <Button size="sm" variant="secondary" onClick={onRefund}>{t(lang, 'Đồng ý hoàn tiền', 'Accept a refund')}</Button>
        <Button size="sm" variant="secondary" aria-pressed={mode === 'offer'} onClick={() => setMode('offer')}><Wrench className="w-3.5 h-3.5" />{t(lang, 'Đề xuất sửa', 'Offer a fix')}</Button>
        <Button size="sm" variant="secondary" aria-pressed={mode === 'contest'} onClick={() => setMode('contest')}><Link2 className="w-3.5 h-3.5" />{t(lang, 'Phản đối khiếu nại', 'Contest')}</Button>
      </div>
      {mode && (
        <form className="space-y-2 pt-1" onSubmit={(e) => {
          e.preventDefault();
          act.sellerRespond.mutate(mode === 'offer'
            ? { action: 'offer', message: msg.trim(), fix_due_at: new Date(`${due}T23:59:00`).toISOString() }
            : { action: 'contest', message: msg.trim() },
          { onSuccess: () => onDone(mode === 'offer' ? t(lang, 'Đã gửi đề xuất sửa.', 'Fix offer sent.') : t(lang, 'Đã phản đối; case chuyển sang phân tích.', 'Contested; the case goes to analysis.')) });
        }}>
          {mode === 'offer' && (
            <label className="flex flex-col gap-1.5"><span className="text-[12px] font-semibold text-slate-600 dark:text-slate-300">{t(lang, 'Sửa xong trước ngày', 'Fixed by')}</span>
              <input type="date" required value={due} min={today} max={maxDue} onChange={(e) => setDue(e.target.value)} className={area} /></label>
          )}
          <label className="flex flex-col gap-1.5"><span className="text-[12px] font-semibold text-slate-600 dark:text-slate-300">{mode === 'offer' ? t(lang, 'Bạn sẽ sửa gì', 'What you will fix') : t(lang, 'Vì sao gói đúng mô tả', 'Why the bundle is as described')}</span>
            <textarea required value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} maxLength={4000} className={area} /></label>
          <Button size="sm" type="submit" disabled={!msg.trim() || (mode === 'offer' && !due)} loading={act.sellerRespond.isPending}>{t(lang, 'Gửi trả lời', 'Send answer')}</Button>
        </form>
      )}
    </div>
  );
}

function AppealForm({ lang, d, after, onDone }: { lang: Lang; d: CaseDetail; after: string; onDone: (s: string) => void }) {
  const act = usePartyActions(d.case.case_no);
  const [reason, setReason] = useState('');
  const fresh = (d.evidence ?? []).filter((e) => new Date(e.created_at) > new Date(after));
  const [picked, setPicked] = useState<string[]>([]);
  const len = [...reason.trim()].length;
  return (
    <form className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]" onSubmit={(e) => {
      e.preventDefault();
      act.appeal.mutate({ reason: reason.trim(), evidence_ids: picked }, { onSuccess: () => onDone(t(lang, 'Đã kháng nghị. Một kiểm duyệt viên khác sẽ xét lại.', 'Appeal sent. Another moderator reviews the case.')) });
    }}>
      <p className={`text-[13px] font-bold ${heading}`}>{t(lang, 'Kháng nghị (một lần)', 'Appeal (once)')}</p>
      <p className="text-[12px] text-slate-500">{t(lang, 'Cần ít nhất một bằng chứng mới nộp sau quyết định. Nộp ở mục Bằng chứng trước.', 'Needs at least one piece of evidence added after the ruling. Add it under Evidence first.')}</p>
      {fresh.length > 0 && (
        <fieldset className="space-y-1">
          <legend className="sr-only">{t(lang, 'Bằng chứng mới', 'New evidence')}</legend>
          {fresh.map((e) => (
            <label key={e.id} className="flex items-center gap-2 text-[12px]">
              <input type="checkbox" checked={picked.includes(e.id)} onChange={(x) => setPicked(x.target.checked ? [...picked, e.id] : picked.filter((p) => p !== e.id))} />
              <span className="truncate">{e.filename ?? e.url ?? e.text}</span>
            </label>
          ))}
        </fieldset>
      )}
      <textarea aria-label={t(lang, 'Lý do kháng nghị', 'Appeal reason')} value={reason} onChange={(e) => setReason(e.target.value)} rows={4} maxLength={5000} className={area} />
      <p className={`text-[11px] ${len > 0 && len < 100 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>{t(lang, `${len}/5000 ký tự, tối thiểu 100`, `${len}/5000 characters, at least 100`)}</p>
      <Button size="sm" type="submit" variant="dark" disabled={len < 100 || picked.length === 0} loading={act.appeal.isPending}>{t(lang, 'Gửi kháng nghị', 'Send appeal')}</Button>
    </form>
  );
}
