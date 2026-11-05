'use client';

// Escrow operations for admins (docs/escrow/01_DESIGN.md): two-admin
// resolution of payout commands the executor could not settle (§4.8), and the
// development/test demo controls — clock and sandbox faults (§4.6, §5).
import React, { useState } from 'react';
import { Clock3, FlaskConical, RefreshCw, Search, ShieldCheck, TimerReset, Zap } from 'lucide-react';

import { errorMessage } from '@/lib/api';
import {
  FAULT_MODES, formatOffset, isDevOff, lookupFresh, useDevActions, useDevClock, useProviderCommands, useResolution,
  useResolutionActions, type CommandStatus, type FaultMode, type ProviderCommand,
} from '@/lib/escrowAdmin';
import { formatAVAX, formatDayTime, formatVND } from '@/lib/format';
import { useSession } from '@/lib/session';
import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { Button, Chip, CopyValue } from '../marketplace/ui';
import SandboxBanner from '../shared/SandboxBanner';

type Lang = 'VN' | 'EN';
const panel = 'bg-bg-card border border-border-primary rounded-2xl';
const field = 'w-full h-9 px-3 rounded-xl bg-bg-secondary border border-border-primary text-[13px] text-text-primary focus:outline-none focus:border-brand-cobalt';
const sub = 'text-[11px] font-bold text-text-muted';

const STATUSES: CommandStatus[] = ['NEEDS_ADMIN', 'UNKNOWN', 'IN_FLIGHT', 'PENDING', 'SUCCEEDED', 'FAILED'];
const amountOf = (c: ProviderCommand) => (c.currency === 'AVAX_WEI' ? `${formatAVAX(c.amount)} AVAX (demo)` : formatVND(Number(c.amount)));

/* ---------- provider commands ---------- */

export function ProviderCommandsView({ lang }: { lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [status, setStatus] = useState<CommandStatus>('NEEDS_ADMIN');
  const [open, setOpen] = useState<string>();
  const list = useProviderCommands(status);

  return (
    <section aria-label={tr('Lệnh giải ngân cần xử lý', 'Payout commands')} className="flex flex-col gap-4 text-left">
      <SandboxBanner lang={lang} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-text-primary">{tr('Lệnh giải ngân', 'Payout commands')}</h1>
          <p className="text-xs text-text-muted mt-1 max-w-[70ch]">{tr('Lệnh mà executor không tự kết luận được. Một admin đề xuất kết quả, một admin khác duyệt; kết luận "thất bại" cần tra cứu provider ngay trước khi duyệt.', 'Commands the executor could not settle. One admin proposes the outcome, another approves; a "failed" outcome needs a fresh provider lookup first.')}</p>
        </div>
        <div className="flex items-center gap-2">
          <label>
            <span className="sr-only">{tr('Trạng thái', 'Status')}</span>
            <select value={status} onChange={(e) => { setStatus(e.target.value as CommandStatus); setOpen(undefined); }} className={`${field} w-auto font-semibold cursor-pointer`}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => list.refetch()} aria-label={tr('Tải lại', 'Reload')} className="p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-secondary cursor-pointer">
            <RefreshCw className={`w-4 h-4 ${list.isFetching ? 'motion-safe:animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {list.isPending && <div aria-busy="true" className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className={`${panel} h-16 motion-safe:animate-pulse`} />)}</div>}
      {list.isError && (
        <div role="alert" className={`${panel} p-4 text-[13px] text-text-muted space-y-2`}>
          <p>{errorMessage(list.error, lang)}</p>
          <button type="button" onClick={() => list.refetch()} className="font-bold text-brand-cobalt cursor-pointer">{tr('Thử lại', 'Retry')}</button>
        </div>
      )}
      {list.data?.length === 0 && (
        <div className={`${panel} p-10 text-center text-[13px] text-text-muted`}>
          {status === 'NEEDS_ADMIN' ? tr('Không có lệnh nào chờ admin. Executor đang tự xử lý được mọi lệnh.', 'Nothing waits for an admin. The executor settles every command on its own.') : tr('Không có lệnh nào ở trạng thái này.', 'No commands in this status.')}
        </div>
      )}
      {!!list.data?.length && (
        <ul className="space-y-2">
          {list.data.map((c) => (
            <li key={c.command_id} className={panel}>
              <button type="button" aria-expanded={open === c.command_id} onClick={() => setOpen(open === c.command_id ? undefined : c.command_id)}
                className="w-full p-4 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-center text-left cursor-pointer">
                <span className="min-w-0">
                  <span className="block font-mono text-[12px] font-bold text-text-primary truncate">{c.command_id}</span>
                  <span className="block text-[11px] text-text-muted">{c.provider} · {tr('gửi', 'sends')} {c.sends} · {tr('tra cứu', 'lookups')} {c.lookups} · {formatDayTime(c.updated_at)}</span>
                  {c.last_error && <span className="block text-[11px] text-rose-600 truncate">{c.last_error}</span>}
                </span>
                <span className="text-[13px] font-extrabold text-text-primary">{amountOf(c)}</span>
                <Chip tone={c.status === 'NEEDS_ADMIN' ? 'warn' : c.status === 'SUCCEEDED' ? 'success' : c.status === 'FAILED' ? 'danger' : 'progress'}>{c.status}</Chip>
              </button>
              {open === c.command_id && <ResolutionPanel lang={lang} c={c} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ResolutionPanel({ lang, c }: { lang: Lang; c: ProviderCommand }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const me = useSession()?.accountId;
  const res = useResolution(c.command_id);
  const act = useResolutionActions(c.command_id);
  const [outcome, setOutcome] = useState<'succeeded' | 'failed'>('succeeded');
  const [reason, setReason] = useState('');
  const [ref, setRef] = useState('');
  const [confirm, setConfirm] = useState(false);
  const r = res.data;
  const live = r?.status === 'PROPOSED';
  const caused = (c.caused_by ?? []).includes(me ?? '');
  const reasonLen = [...reason.trim()].length;
  const canPropose = reasonLen >= 10 && reasonLen <= 500 && (outcome === 'failed' || ref.trim() !== '');
  const err = act.propose.error ?? act.lookup.error ?? act.approve.error;

  if (c.status !== 'NEEDS_ADMIN') {
    return (
      <div className="px-4 pb-4 text-[12px] text-text-muted space-y-1">
        <p>{tr('Lệnh order', 'Order')}: <CopyValue lang={lang} value={c.order_id} /></p>
        {c.provider_ref && <p>provider_ref: <span className="font-mono">{c.provider_ref}</span></p>}
        {c.resolution_outcome && <p>{tr('Đã kết luận', 'Resolved')}: {c.resolution_outcome} · {c.resolved_at && formatDayTime(c.resolved_at)}</p>}
      </div>
    );
  }

  return (
    <div className="px-4 pb-4 pt-1 border-t border-border-primary space-y-3">
      {res.isPending && <div className="h-20 rounded-xl bg-bg-secondary motion-safe:animate-pulse" aria-busy="true" />}
      {res.isError && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(res.error, lang)}</p>}
      {!!err && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(err, lang)}</p>}

      {!res.isPending && !live && (
        <form className="grid gap-3 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (canPropose) act.propose.mutate({ outcome, reason: reason.trim(), transfer_ref: ref.trim() }); }}>
          {r?.status === 'EXPIRED' && <p className="md:col-span-2 text-[12px] text-amber-700 dark:text-amber-400">{tr('Đề xuất trước đã hết hạn 24 giờ.', 'The previous proposal expired after 24 hours.')}</p>}
          <fieldset className="md:col-span-2 flex gap-2">
            <legend className={`${sub} mb-1.5`}>{tr('Kết luận đề xuất', 'Proposed outcome')}</legend>
            {(['succeeded', 'failed'] as const).map((o) => (
              <button key={o} type="button" aria-pressed={outcome === o} onClick={() => setOutcome(o)}
                className={`flex-1 h-9 rounded-xl border text-[12px] font-bold cursor-pointer ${outcome === o ? 'border-brand-cobalt/60 bg-brand-badge text-text-primary' : 'border-border-primary text-text-muted hover:bg-bg-secondary'}`}>
                {o === 'succeeded' ? tr('Đã chuyển tiền', 'Money was sent') : tr('Chưa chuyển', 'Not sent')}
              </button>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1.5">
            <span className={sub}>{tr('Lý do (10–500 ký tự)', 'Reason (10–500 characters)')}</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} className={`${field} h-auto py-2`} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={sub}>{tr('Mã giao dịch ngân hàng/provider', 'Bank or provider transfer ID')}{outcome === 'succeeded' && ' *'}</span>
            <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={128} className={`${field} font-mono`} />
            <span className="text-[11px] text-text-muted">{outcome === 'succeeded' ? tr('Bắt buộc khi kết luận đã chuyển tiền.', 'Required when the money was sent.') : tr('Không bắt buộc.', 'Optional.')}</span>
          </label>
          <div className="md:col-span-2">
            <Button size="sm" type="submit" disabled={!canPropose} loading={act.propose.isPending}>{tr('Gửi đề xuất', 'Send proposal')}</Button>
            {caused && <span className="ml-3 text-[11px] text-text-muted">{tr('Bạn đã gây ra lệnh này nên không duyệt được, nhưng vẫn đề xuất được.', 'You caused this command so you cannot approve it, but you can propose.')}</span>}
          </div>
        </form>
      )}

      {live && r && (
        <div className="space-y-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
            <dt className="text-text-muted">{tr('Kết luận', 'Outcome')}</dt><dd className="font-bold text-text-primary">{r.outcome === 'succeeded' ? tr('Đã chuyển tiền', 'Money was sent') : tr('Chưa chuyển', 'Not sent')}</dd>
            <dt className="text-text-muted">{tr('Lý do', 'Reason')}</dt><dd className="text-text-primary break-words">{r.reason}</dd>
            {r.transfer_ref && <><dt className="text-text-muted">{tr('Mã giao dịch', 'Transfer ID')}</dt><dd className="font-mono text-text-primary">{r.transfer_ref}</dd></>}
            <dt className="text-text-muted">{tr('Đề xuất', 'Proposed')}</dt><dd className="text-text-primary">{formatDayTime(r.proposed_at)} · <span className="font-mono">{r.proposed_by.slice(0, 8)}</span> · {tr('hết hạn', 'expires')} {formatDayTime(r.expires_at)}</dd>
            <dt className="text-text-muted">{tr('Tra cứu', 'Lookup')}</dt>
            <dd className="text-text-primary">{r.lookup.at ? `${formatDayTime(r.lookup.at)} · ${r.lookup.found ? tr('provider có lệnh', 'provider has it') : tr('provider không tìm thấy', 'not found at provider')}${r.lookup.status ? ` (${r.lookup.status})` : ''}` : tr('chưa tra cứu', 'not looked up')}</dd>
          </dl>
          {r.proposed_by === me ? (
            <p role="status" className="p-2.5 rounded-xl bg-amber-500/10 text-[12px] font-bold text-amber-800 dark:text-amber-300">{tr('Bạn là người đề xuất. Cần một admin khác duyệt.', 'You proposed this. Another admin must approve.')}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={act.lookup.isPending} onClick={() => act.lookup.mutate()}><Search className="w-3.5 h-3.5" />{tr('Tra cứu provider', 'Look up at provider')}</Button>
              <Button size="sm" disabled={caused || (r.outcome === 'failed' && !lookupFresh(r))} onClick={() => setConfirm(true)}><ShieldCheck className="w-3.5 h-3.5" />{tr('Duyệt', 'Approve')}</Button>
              {r.outcome === 'failed' && !lookupFresh(r) && <span className="self-center text-[11px] text-text-muted">{tr('Cần tra cứu trong 10 phút gần nhất và provider trả "không tìm thấy".', 'Needs a lookup in the last 10 minutes answering "not found".')}</span>}
            </div>
          )}
        </div>
      )}

      {confirm && r && (
        <Dialog title={tr('Duyệt kết luận này?', 'Approve this outcome?')} onClose={() => setConfirm(false)}
          actions={<>
            <button type="button" className={DIALOG_BTN.cancel} onClick={() => setConfirm(false)}>{tr('Huỷ', 'Cancel')}</button>
            <button type="button" className={DIALOG_BTN.primary} disabled={act.approve.isPending} onClick={() => act.approve.mutate(undefined, { onSettled: () => setConfirm(false) })}>{tr('Duyệt', 'Approve')}</button>
          </>}>
          <p className="text-sm text-text-muted">
            {r.outcome === 'succeeded'
              ? tr(`Khoản ${amountOf(c)} sẽ được ghi là ĐÃ TRẢ với mã ${r.transfer_ref}. Không hoàn tác được.`, `${amountOf(c)} is recorded as PAID with ID ${r.transfer_ref}. This cannot be undone.`)
              : tr('Lệnh sẽ thành FAILED; lượt executor sau tạo lệnh mới và gửi lại. Không hoàn tác được.', 'The command becomes FAILED; the executor creates a new command and sends again. This cannot be undone.')}
          </p>
        </Dialog>
      )}
    </div>
  );
}

/* ---------- demo controls (development/test) ---------- */

const JUMPS: { s: number; vn: string; en: string }[] = [
  { s: 3600, vn: '+1 giờ', en: '+1 hour' },
  { s: 86_400, vn: '+1 ngày', en: '+1 day' },
  { s: 3 * 86_400, vn: '+3 ngày', en: '+3 days' },
  { s: 7 * 86_400, vn: '+7 ngày', en: '+7 days' },
];

export function DemoControlsView({ lang }: { lang: Lang }) {
  const tr = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const clock = useDevClock();
  const dev = useDevActions();
  const [kind, setKind] = useState<'payout' | 'refund'>('payout');
  const [mode, setMode] = useState<FaultMode>('timeout_then_success');
  const [count, setCount] = useState(1);
  const [latency, setLatency] = useState(2000);
  const [notice, setNotice] = useState('');

  if (clock.isError && isDevOff(clock.error)) {
    return (
      <div className={`${panel} p-10 text-center space-y-2`}>
        <FlaskConical className="w-7 h-7 mx-auto text-text-muted opacity-60" aria-hidden />
        <p className="text-sm font-bold text-text-primary">{tr('Không có bảng điều khiển demo ở môi trường này', 'No demo controls in this environment')}</p>
        <p className="text-[13px] text-text-muted">{tr('Đồng hồ demo và fault chỉ có khi APP_ENV là development hoặc test.', 'The demo clock and faults exist only with APP_ENV development or test.')}</p>
      </div>
    );
  }

  return (
    <section aria-label={tr('Điều khiển demo', 'Demo controls')} className="flex flex-col gap-4 text-left">
      <SandboxBanner lang={lang} force />
      <div>
        <h1 className="text-xl font-extrabold text-text-primary">{tr('Điều khiển demo', 'Demo controls')}</h1>
        <p className="text-xs text-text-muted mt-1 max-w-[70ch]">{tr('Chỉ development/test. Tua đồng hồ nghiệp vụ cho escrow và dispute (cùng một offset), hoặc cho provider sandbox lỗi có chủ đích.', 'Development/test only. Move the business clock for escrow and dispute (one shared offset), or make the sandbox provider fail on purpose.')}</p>
      </div>
      {notice && <p role="status" className="p-3 rounded-xl bg-emerald-500/10 text-xs font-bold text-emerald-700 dark:text-emerald-400">{notice}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-start">
        <div className={`${panel} p-5 space-y-4`}>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-text-primary"><Clock3 className="w-4 h-4 text-brand-cobalt" aria-hidden />{tr('Đồng hồ demo', 'Demo clock')}</h2>
          {clock.isPending ? <div className="h-16 rounded-xl bg-bg-secondary motion-safe:animate-pulse" /> : clock.data && (
            <dl className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-bg-secondary">
                <dt className={sub}>{tr('Giờ nghiệp vụ', 'Business time')}</dt>
                <dd className="font-mono text-[15px] font-bold text-text-primary">{formatDayTime(clock.data.demo_now)}</dd>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary">
                <dt className={sub}>{tr('Đã tua', 'Ahead by')}</dt>
                <dd className="text-[15px] font-bold text-text-primary">{formatOffset(lang, clock.data.offset_seconds)}</dd>
              </div>
            </dl>
          )}
          {clock.isError && !isDevOff(clock.error) && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(clock.error, lang)}</p>}
          <div className="flex flex-wrap gap-2">
            {JUMPS.map((j) => (
              <Button key={j.s} size="sm" variant="secondary" disabled={dev.advance.isPending}
                onClick={() => dev.advance.mutate(j.s, { onSuccess: () => setNotice(tr(`Đã tua ${j.vn}. Dispute-service nhận qua sự kiện, chậm vài giây.`, `Moved ${j.en}. Dispute-service follows through an event, a few seconds later.`)) })}>
                <TimerReset className="w-3.5 h-3.5" />{tr(j.vn, j.en)}
              </Button>
            ))}
          </div>
          {dev.advance.isError && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(dev.advance.error, lang)}</p>}
          <p className="text-[11px] text-text-muted leading-relaxed">{tr('Chỉ tiến, không lùi. Hạn chữ ký EIP-712, lease, rate limit và anchoring vẫn chạy theo giờ thật.', 'Forward only. EIP-712 signature deadlines, leases, rate limits and anchoring stay on real time.')}</p>
        </div>

        <form className={`${panel} p-5 space-y-3`} onSubmit={(e) => {
          e.preventDefault();
          dev.fault.mutate({ kind, mode, count, ...(mode === 'latency' ? { latency_ms: latency } : {}) },
            { onSuccess: () => setNotice(tr(`${count} lệnh ${kind} tiếp theo sẽ chạy như ${mode}.`, `The next ${count} ${kind} calls behave as ${mode}.`)) });
        }}>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-text-primary"><Zap className="w-4 h-4 text-amber-500" aria-hidden />{tr('Lỗi provider sandbox', 'Sandbox provider faults')}</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5"><span className={sub}>{tr('Loại lệnh', 'Kind')}</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as 'payout' | 'refund')} className={field}><option value="payout">payout</option><option value="refund">refund</option></select>
            </label>
            <label className="flex flex-col gap-1.5"><span className={sub}>{tr('Số lệnh', 'Count')}</span>
              <input type="number" min={0} max={100} value={count} onChange={(e) => setCount(Math.max(0, Number(e.target.value) || 0))} className={field} />
            </label>
          </div>
          <label className="flex flex-col gap-1.5"><span className={sub}>{tr('Chế độ', 'Mode')}</span>
            <select value={mode} onChange={(e) => setMode(e.target.value as FaultMode)} className={`${field} font-mono`}>
              {FAULT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          {mode === 'latency' && (
            <label className="flex flex-col gap-1.5"><span className={sub}>{tr('Độ trễ (ms, ≤ 10000)', 'Latency (ms, ≤ 10000)')}</span>
              <input type="number" min={1} max={10000} value={latency} onChange={(e) => setLatency(Number(e.target.value) || 1)} className={field} />
            </label>
          )}
          <p className="text-[11px] text-text-muted">{tr('Số lệnh 0 = xoá fault. Chỉ có tác dụng khi ESCROW_PROVIDER=sandbox.', 'Count 0 clears the fault. Works only with ESCROW_PROVIDER=sandbox.')}</p>
          {dev.fault.isError && <p role="alert" className="text-[12px] text-rose-600">{errorMessage(dev.fault.error, lang)}</p>}
          <Button size="sm" type="submit" loading={dev.fault.isPending}>{tr('Đặt fault', 'Set fault')}</Button>
        </form>
      </div>
    </section>
  );
}
