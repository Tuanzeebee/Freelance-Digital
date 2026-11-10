'use client';
// The progress of a signed contract (Đợt 3 part C, C1–C7): the start day the freelancer confirmed, their
// progress updates, the reminders job-service sent and the current level. The freelancer confirms or
// changes the start day and posts updates here; the client and moderators read. A terminated contract
// keeps the history, read-only.
import React, { useId, useState } from 'react';
import { ExternalLink, Link2, PlusCircle, Trash2 } from 'lucide-react';

import { errorMessage } from '../../../lib/api';
import {
  MAX_PROGRESS_LINKS,
  MAX_PROGRESS_NOTE,
  PROGRESS_CHIPS,
  defaultStartDate,
  progressLevelLabel,
  reminderText,
  startChipLabel,
  startPlanChips,
  useContractMutations,
  validateProgress,
  validateStartPlan,
  withChipText,
  type ContractView,
  type ProgressChip,
  type ProgressView,
} from '../../../lib/contracts';
import { linkHost } from '../../../lib/deliveries';
import { formatDate } from '../../../lib/format';
import { addDays, formatDeadline, vnToday } from '../../../lib/jobs';
import { ChoiceChips, Dialog, DIALOG_BTN } from '../project-ui';

type Lang = 'VN' | 'EN';

const CARD = 'p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 text-left space-y-4';
const H3 = 'text-base font-bold tracking-tight text-slate-900 dark:text-white';
const H4 = 'text-xs font-extrabold text-slate-900 dark:text-white';
const LABEL = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5';
const INPUT =
  'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500';
const ERR = 'text-[11px] font-bold text-red-600 dark:text-red-400';
const WARN = 'text-[11px] font-bold text-amber-700 dark:text-amber-400';
const OVERDUE = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20';

/** "Overdue" at reminder level 2 or 3 (C7), nothing below; also on the contract lists. */
export function OverdueBadge({ level, lang }: { level: number; lang: Lang }) {
  const label = progressLevelLabel(level, lang);
  return label ? <span className={OVERDUE}>{label}</span> : null;
}

interface ProgressPanelProps {
  lang: Lang;
  v: ContractView;
  /** The clock of the chips and of overdue milestones; tests pass a fixed one. */
  now?: Date;
}

export default function ProgressPanel({ lang, v, now = new Date() }: ProgressPanelProps) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const p = v.progress!;
  const writer = v.my_role === 'freelancer' && v.contract.status === 'signed';
  const plan = p.plans[0];
  const today = vnToday(now);
  // a milestone past its date that the server warned about (it skips one done on the board)
  const warned = new Set(p.reminders.filter((r) => r.kind === 'milestone_overdue').map((r) => r.milestone_seq));
  const overdue = v.contract.status === 'signed' ? v.milestones.filter((m) => m.due_date < today && warned.has(m.seq)) : [];
  const [editing, setEditing] = useState<{ kind: 'plan' | 'progress'; trigger: HTMLElement } | null>(null);
  const title = t('Tiến độ', 'Progress');
  return (
    <section aria-label={title} className={CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={H3}>{title}</h3>
        {v.contract.status === 'signed' && <OverdueBadge level={p.level} lang={lang} />}
      </div>
      {plan ? (
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-slate-900 dark:text-white">
            {t(`Bắt đầu ngày ${formatDeadline(plan.start_date)}`, `Starts on ${formatDeadline(plan.start_date)}`)}
            <span className="font-medium text-text-muted"> · {t('xác nhận', 'confirmed')} {formatDate(plan.at, lang)}</span>
          </p>
          {plan.note && <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{plan.note}</p>}
        </div>
      ) : (
        <p className="text-xs text-text-muted">{t('Freelancer chưa xác nhận ngày bắt đầu.', 'The freelancer has not confirmed a start day yet.')}</p>
      )}
      {v.contract.status === 'signed' && p.level >= 3 && (
        <p className={WARN}>
          {v.my_role === 'freelancer'
            ? t(
                'Hãy cập nhật tiến độ ngay: client có thể chấm dứt hợp đồng với lý do trễ hạn. ',
                'Post a progress update now: the client may terminate the contract for being late. ',
              )
            : t('Freelancer chưa phản hồi sau cảnh báo; client có thể chấm dứt hợp đồng. ', 'The freelancer has not responded to the warning; the client may terminate the contract. ')}
          {t(
            'Nếu hai bên bất đồng, hãy ghi giải trình; chức năng tranh chấp cho hợp đồng job sẽ có sau.',
            'If the parties disagree, write it down in a reply; disputes for job contracts come later.',
          )}
        </p>
      )}
      {overdue.map((m) => (
        <p key={m.seq} className={WARN}>
          {t(`Milestone ${m.seq} đã quá hạn (${formatDeadline(m.due_date)}).`, `Milestone ${m.seq} is overdue (${formatDeadline(m.due_date)}).`)}
          {v.my_role === 'freelancer' && t(' Hãy ghi lý do trong một lần cập nhật tiến độ.', ' Give the reason in a progress update.')}
        </p>
      ))}
      {writer && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={(e) => setEditing({ kind: 'progress', trigger: e.currentTarget })} className={DIALOG_BTN.primary}>
            {t('Cập nhật tiến độ', 'Post a progress update')}
          </button>
          <button type="button" onClick={(e) => setEditing({ kind: 'plan', trigger: e.currentTarget })} className={DIALOG_BTN.cancel}>
            {plan ? t('Sửa kế hoạch bắt đầu', 'Change the start plan') : t('Xác nhận kế hoạch bắt đầu', 'Confirm the start plan')}
          </button>
        </div>
      )}
      {p.updates.length > 0 && (
        <div className="space-y-1.5">
          <h4 className={H4}>{t('Các lần cập nhật', 'Updates')}</h4>
          <ul className="space-y-1.5">
            {p.updates.map((u) => (
              <li key={u.at} className="text-xs text-slate-700 dark:text-slate-300">
                <span className="text-text-muted">{formatDate(u.at, lang)}</span>
                <p className="whitespace-pre-wrap break-words">{u.note}</p>
                {u.expected_date && (
                  <p className="text-text-muted">{t(`Hạn mới dự kiến: ${formatDeadline(u.expected_date)}`, `Expected by: ${formatDeadline(u.expected_date)}`)}</p>
                )}
                {(u.links ?? []).length > 0 && (
                  <ul className="mt-0.5 space-y-0.5" aria-label={t('Link', 'Links')}>
                    {u.links!.map((l) => (
                      <li key={l} className="flex items-center gap-1.5 min-w-0">
                        <Link2 size={12} aria-hidden="true" className="shrink-0" />
                        <span className="font-bold shrink-0">{linkHost(l)}</span>
                        <a href={l} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-cobalt underline break-all">
                          {l}
                          <ExternalLink size={11} aria-hidden="true" className="inline ml-0.5" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {p.reminders.length > 0 && (
        <div className="space-y-1.5">
          <h4 className={H4}>{t('Nhắc nhở', 'Reminders')}</h4>
          <ul className="space-y-1">
            {p.reminders.map((r) => (
              <li key={`${r.kind}-${r.milestone_seq}-${r.at}`} className="text-xs text-slate-700 dark:text-slate-300">
                {reminderText(r, lang)} · <span className="text-text-muted">{formatDate(r.at, lang)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {editing?.kind === 'plan' && (
        <StartPlanDialog lang={lang} id={v.contract.id} p={p} now={now} trigger={editing.trigger} onClose={() => setEditing(null)} />
      )}
      {editing?.kind === 'progress' && (
        <ProgressDialog lang={lang} id={v.contract.id} today={today} trigger={editing.trigger} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

/** Confirming or changing the start day (C1, A9): chips today / tomorrow / next Monday, tomorrow by default. */
function StartPlanDialog({ lang, id, p, now, trigger, onClose }: {
  lang: Lang;
  id: string;
  p: ProgressView;
  now: Date;
  trigger: HTMLElement;
  onClose: () => void;
}) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { startPlan } = useContractMutations();
  const chips = startPlanChips(now, p.start_min, p.start_max);
  // changing a plan keeps its day while it can still be chosen (at level 2 or 3 it usually has passed)
  const current = p.plans[0]?.start_date;
  const [date, setDate] = useState(current && current >= p.start_min && current <= p.start_max ? current : defaultStartDate(chips, p.start_min));
  const [note, setNote] = useState(p.plans[0]?.note ?? '');
  const [error, setError] = useState('');
  const dateId = useId();
  const noteId = useId();
  const errors = validateStartPlan(date, note, p.start_min, p.start_max, lang);
  const confirm = async () => {
    setError('');
    try {
      await startPlan.mutateAsync({ id, startDate: date, note: note.trim() });
      onClose();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <Dialog
      title={t('Kế hoạch bắt đầu', 'Start plan')}
      onClose={onClose}
      returnFocusTo={trigger}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
            {t('Quay lại', 'Back')}
          </button>
          <button type="button" disabled={Object.keys(errors).length > 0 || startPlan.isPending} onClick={confirm} className={DIALOG_BTN.primary}>
            {t('Xác nhận', 'Confirm')}
          </button>
        </>
      }
    >
      <p className="text-xs text-text-muted">
        {t(
          'Client được báo ngày bạn bắt đầu. Ngày này không đổi văn bản hợp đồng; bạn sửa lại được, mỗi lần sửa đều được ghi lại.',
          'The client is told the day you start. It does not change the contract text; you can change it, and every change is recorded.',
        )}
      </p>
      <div>
        <label htmlFor={dateId} className={LABEL}>
          {t('Ngày bắt đầu', 'Start day')}
        </label>
        <input id={dateId} type="date" aria-required value={date} min={p.start_min} max={p.start_max} onChange={(e) => setDate(e.target.value)} className={INPUT} />
        <ChoiceChips
          ariaLabel={t('Chọn nhanh ngày bắt đầu', 'Quick pick: start day')}
          value={date}
          onPick={setDate}
          options={chips.map((c) => ({ value: c.date, label: startChipLabel(c.key, lang), disabled: c.disabled }))}
        />
        {errors.start_date && <p className={ERR}>{errors.start_date}</p>}
      </div>
      <div>
        <label htmlFor={noteId} className={LABEL}>
          {t('Ghi chú (không bắt buộc)', 'Note (optional)')}
        </label>
        <textarea id={noteId} value={note} maxLength={MAX_PROGRESS_NOTE} rows={3} onChange={(e) => setNote(e.target.value)} className={INPUT} />
        {errors.note && <p className={ERR}>{errors.note}</p>}
      </div>
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
    </Dialog>
  );
}

/** A progress update (C2, A9): chips put a sentence into an empty note; "late" asks for an expected date. */
function ProgressDialog({ lang, id, today, trigger, onClose }: { lang: Lang; id: string; today: string; trigger: HTMLElement; onClose: () => void }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { progress } = useContractMutations();
  const [chip, setChip] = useState<ProgressChip | null>(null);
  const [note, setNote] = useState('');
  const [expected, setExpected] = useState('');
  const [links, setLinks] = useState<string[]>([]);
  const [error, setError] = useState('');
  const noteId = useId();
  const dateId = useId();
  const asksDate = chip?.expectedDays !== undefined;
  const expectedDate = asksDate ? expected : null;
  const sent = links.map((l) => l.trim()).filter(Boolean);
  const errors = validateProgress(note, expectedDate, today, lang, sent);
  const pick = (code: ProgressChip['code']) => {
    const next = PROGRESS_CHIPS.find((c) => c.code === code)!;
    setChip(next);
    setNote((cur) => withChipText(cur, next, lang));
    if (next.expectedDays !== undefined) setExpected(addDays(today, next.expectedDays));
  };
  const confirm = async () => {
    setError('');
    try {
      await progress.mutateAsync({ id, note: note.trim(), expectedDate, links: sent });
      onClose();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <Dialog
      title={t('Cập nhật tiến độ', 'Progress update')}
      onClose={onClose}
      returnFocusTo={trigger}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
            {t('Quay lại', 'Back')}
          </button>
          <button type="button" disabled={Object.keys(errors).length > 0 || progress.isPending} onClick={confirm} className={DIALOG_BTN.primary}>
            {t('Gửi cập nhật', 'Send update')}
          </button>
        </>
      }
    >
      <ChoiceChips
        ariaLabel={t('Chọn nhanh tình trạng', 'Quick pick: status')}
        value={chip?.code ?? null}
        onPick={pick}
        options={PROGRESS_CHIPS.map((c) => ({ value: c.code, label: c.label[lang === 'VN' ? 0 : 1] }))}
      />
      <div>
        <label htmlFor={noteId} className={LABEL}>
          {t('Ghi chú', 'Note')}
        </label>
        <textarea id={noteId} aria-required value={note} maxLength={MAX_PROGRESS_NOTE} rows={4} onChange={(e) => setNote(e.target.value)} className={INPUT} />
        {note.trim() !== '' && errors.note && <p className={ERR}>{errors.note}</p>}
      </div>
      {asksDate && (
        <div>
          <label htmlFor={dateId} className={LABEL}>
            {t('Hạn mới dự kiến', 'Expected by')}
          </label>
          <input id={dateId} type="date" value={expected} min={today} onChange={(e) => setExpected(e.target.value)} className={INPUT} />
          <p className="text-[11px] text-text-muted mt-1">
            {t('Chỉ để thông tin, không đổi hạn milestone trong hợp đồng.', 'For information only; it does not change any milestone date.')}
          </p>
          {errors.expected_date && <p className={ERR}>{errors.expected_date}</p>}
        </div>
      )}
      <div className="space-y-1.5">
        <p className={LABEL}>{t(`Link (không bắt buộc, tối đa ${MAX_PROGRESS_LINKS})`, `Links (optional, up to ${MAX_PROGRESS_LINKS})`)}</p>
        {links.map((l, i) => (
          <div key={i} className="flex items-center gap-2">
            <input type="url" value={l} placeholder="https://" aria-label={t(`Link ${i + 1}`, `Link ${i + 1}`)} onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))} className={INPUT} />
            <button
              type="button"
              onClick={() => setLinks(links.filter((_, j) => j !== i))}
              aria-label={t(`Xoá link ${i + 1}`, `Remove link ${i + 1}`)}
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        ))}
        {Object.entries(errors)
          .filter(([k]) => k.startsWith('links'))
          .map(([k, m]) => (
            <p key={k} className={ERR}>
              {m}
            </p>
          ))}
        {links.length < MAX_PROGRESS_LINKS && (
          <button
            type="button"
            onClick={() => setLinks([...links, ''])}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <PlusCircle size={13} aria-hidden="true" />
            {t('Thêm link', 'Add a link')}
          </button>
        )}
        <p className="text-[11px] text-text-muted">
          {t('Ví dụ link commit hoặc bản Figma đang làm. Nội dung tại link có thể thay đổi.', 'For example a commit or the Figma file in progress. What a link shows can change.')}
        </p>
      </div>
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
    </Dialog>
  );
}
