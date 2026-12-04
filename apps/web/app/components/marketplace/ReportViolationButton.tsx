'use client';

// "Report a violation" on an asset (ADR-006 Phase 5, spec §7.2). Signed in, the report is triaged
// at once and the reporter follows the case in "My cases"; a guest confirms by email first
// (/reports/verify). The server rate-limits, refuses the seller's own asset (403) and sends a buyer
// with an open dispute on it back to that dispute (409 USE_DISPUTE).
import React, { useId, useState } from 'react';
import { CheckCircle2, Flag, MailCheck } from 'lucide-react';

import Dialog, { DIALOG_BTN } from '../project-ui/Dialog';
import { useSession } from '@/lib/session';
import {
  CLAIM_TYPES, STATEMENT_MAX, STATEMENT_MIN, checkReport, claimLabel, submitFailure, submitReport,
  type ClaimType, type ReportDraftError, type ReportInput, type ReportReceipt, type SubmitFailure,
} from '@/lib/reports';
import { input, t, type Lang } from './ui';

const fieldLabel = 'text-[13px] font-semibold text-slate-700 dark:text-slate-300';

const EMPTY: ReportInput ={ claim_type: 'copyright', is_rights_holder: false, original_url: '', statement: '', good_faith_ack: false, email: '' };

/** prefill starts the statement, e.g. naming the preview the report is about (PE-2 Part B). */
export default function ReportViolationButton({ lang, assetId, prefill }: { lang: Lang; assetId: string; prefill?: string }) {
  // The button that opened it, kept at click time: focus returns there on close.
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={(e) => setTrigger(e.currentTarget)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cobalt"
      >
        <Flag className="w-3.5 h-3.5" strokeWidth={2} aria-hidden /> {t(lang, 'Báo cáo vi phạm', 'Report a violation')}
      </button>
      {trigger && <ReportDialog lang={lang} assetId={assetId} prefill={prefill} onClose={() => setTrigger(null)} returnFocusTo={trigger} />}
    </>
  );
}

function ReportDialog({ lang, assetId, prefill, onClose, returnFocusTo }: {
  lang: Lang; assetId: string; prefill?: string; onClose: () => void; returnFocusTo: HTMLElement | null;
}) {
  const guest = !useSession();
  const [draft, setDraft] = useState<ReportInput>({ ...EMPTY, statement: prefill ?? '' });
  const [shown, setShown] = useState<ReportDraftError | null>(null); // only after a send attempt
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);
  const [receipt, setReceipt] = useState<ReportReceipt | null>(null);
  const ids = { claim: useId(), url: useId(), statement: useId(), email: useId() };
  const set = <K extends keyof ReportInput>(k: K, v: ReportInput[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const count = [...draft.statement.trim()].length;
  const draftError = checkReport(draft, guest);

  async function send() {
    setShown(draftError);
    if (draftError) return;
    setSending(true);
    setFailure(null);
    try {
      setReceipt(await submitReport(assetId, draft, guest));
    } catch (e) {
      setFailure(submitFailure(e));
    } finally {
      setSending(false);
    }
  }

  if (receipt) {
    const confirmByMail = receipt.status === 'awaiting_email_confirmation';
    return (
      <Dialog title={t(lang, 'Đã gửi báo cáo', 'Report sent')} onClose={onClose} returnFocusTo={returnFocusTo}
        actions={<button type="button" className={DIALOG_BTN.primary} onClick={onClose}>{t(lang, 'Đóng', 'Close')}</button>}>
        <div role="status" className="flex items-start gap-3 p-4 rounded-2xl border bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-sm">
          {confirmByMail ? <MailCheck className="w-5 h-5 shrink-0" aria-hidden /> : <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden />}
          <p>
            {confirmByMail
              ? t(lang, 'Hãy mở email chúng tôi vừa gửi và bấm link xác nhận. Báo cáo chỉ được xem xét sau khi bạn xác nhận.', 'Open the email we just sent and follow the confirmation link. The report is reviewed only once you confirm.')
              : t(lang, `Báo cáo đã được ghi nhận trong vụ ${receipt.case_no ?? ''}. Bạn theo dõi diễn biến ở mục "Tranh chấp & Bản quyền".`, `Your report was filed in case ${receipt.case_no ?? ''}. Follow it under "Disputes & Copyright".`)}
          </p>
        </div>
      </Dialog>
    );
  }

  const fieldError = (k: ReportDraftError) => shown === k;
  return (
    <Dialog
      size="wide"
      title={t(lang, 'Báo cáo vi phạm', 'Report a violation')}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      actions={
        <>
          <button type="button" className={DIALOG_BTN.cancel} onClick={onClose}>{t(lang, 'Huỷ', 'Cancel')}</button>
          <button type="button" className={DIALOG_BTN.danger} disabled={sending} onClick={send}>
            {sending ? t(lang, 'Đang gửi…', 'Sending…') : t(lang, 'Gửi báo cáo', 'Send report')}
          </button>
        </>
      }
    >
      <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
        {t(lang,
          'Asset vẫn được bán trong lúc kiểm duyệt xem xét, trừ khi có căn cứ rõ ràng. Báo cáo sai sự thật có chủ ý sẽ bị ghi lỗi.',
          'The asset stays on sale while a moderator reviews it, unless the grounds are clear. Reports made in bad faith are penalised.')}
      </p>

      <div className="space-y-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.claim} className={fieldLabel}>{t(lang, 'Loại vi phạm', 'Kind of violation')}</label>
          <select id={ids.claim} className={input} value={draft.claim_type} onChange={(e) => set('claim_type', e.target.value as ClaimType)}>
            {CLAIM_TYPES.map((c) => <option key={c} value={c}>{claimLabel(lang, c)}</option>)}
          </select>
        </div>

        <label className="flex items-start gap-2.5 text-[13px] text-slate-700 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" className="mt-0.5 accent-brand-cobalt" checked={draft.is_rights_holder} onChange={(e) => set('is_rights_holder', e.target.checked)} />
          <span>{t(lang, 'Tôi là chủ sở hữu quyền, hoặc được chủ sở hữu uỷ quyền.', 'I own the rights, or act for the owner.')}</span>
        </label>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.url} className={fieldLabel}>{t(lang, 'Link tới bản gốc (không bắt buộc)', 'Link to the original (optional)')}</label>
          <input id={ids.url} type="url" inputMode="url" className={input} placeholder="https://…" value={draft.original_url}
            aria-invalid={fieldError('url')} aria-describedby={fieldError('url') ? `${ids.url}-err` : undefined}
            onChange={(e) => set('original_url', e.target.value)} />
          {fieldError('url') && <span id={`${ids.url}-err`} className="text-xs font-medium text-rose-600">{t(lang, 'Link phải bắt đầu bằng http:// hoặc https://.', 'The link must start with http:// or https://.')}</span>}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={ids.statement} className={fieldLabel}>{t(lang, 'Mô tả vi phạm', 'What is wrong')}</label>
          <textarea id={ids.statement} rows={5} maxLength={STATEMENT_MAX + 200} className={`${input} resize-y`} value={draft.statement}
            aria-invalid={fieldError('statement')} aria-describedby={`${ids.statement}-count`}
            placeholder={t(lang, 'Phần nào bị sao chép, từ đâu, và vì sao bạn cho rằng đây là vi phạm.', 'Which part is copied, from where, and why you believe it is a violation.')}
            onChange={(e) => set('statement', e.target.value)} />
          <span id={`${ids.statement}-count`} className={`text-xs ${fieldError('statement') ? 'font-medium text-rose-600' : 'text-slate-500'}`}>
            {fieldError('statement')
              ? t(lang, `Cần từ ${STATEMENT_MIN} đến ${STATEMENT_MAX} ký tự (hiện ${count}).`, `Needs ${STATEMENT_MIN} to ${STATEMENT_MAX} characters (now ${count}).`)
              : `${count}/${STATEMENT_MAX}`}
          </span>
        </div>

        {guest && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={ids.email} className={fieldLabel}>Email</label>
            <input id={ids.email} type="email" autoComplete="email" className={input} value={draft.email ?? ''}
              aria-invalid={fieldError('email')} aria-describedby={`${ids.email}-hint`} onChange={(e) => set('email', e.target.value)} />
            <span id={`${ids.email}-hint`} className={`text-xs ${fieldError('email') ? 'font-medium text-rose-600' : 'text-slate-500'}`}>
              {fieldError('email')
                ? t(lang, 'Nhập một địa chỉ email hợp lệ.', 'Enter a valid email address.')
                : t(lang, 'Bạn chưa đăng nhập: chúng tôi gửi link xác nhận tới email này.', 'You are not signed in: we send a confirmation link to this address.')}
            </span>
          </div>
        )}

        <div>
          <label className="flex items-start gap-2.5 text-[13px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" className="mt-0.5 accent-brand-cobalt" checked={draft.good_faith_ack}
              aria-invalid={fieldError('good_faith')} aria-describedby={fieldError('good_faith') ? 'report-good-faith-err' : undefined}
              onChange={(e) => set('good_faith_ack', e.target.checked)} />
            <span>{t(lang, 'Tôi cam kết thông tin trên là trung thực, gửi với thiện chí.', 'I confirm this information is true and sent in good faith.')}</span>
          </label>
          {fieldError('good_faith') && <span id="report-good-faith-err" className="block pl-6 text-xs font-medium text-rose-600">{t(lang, 'Cần xác nhận để gửi.', 'Required to send.')}</span>}
        </div>
      </div>

      {failure && (
        <p role="alert" className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-[13px] text-rose-700 dark:text-rose-300">
          {failureText(failure, lang)}
        </p>
      )}
    </Dialog>
  );
}

function failureText(f: SubmitFailure, lang: Lang): string {
  switch (f) {
    case 'own_asset': return t(lang, 'Bạn không thể báo cáo asset của chính mình.', 'You cannot report your own asset.');
    case 'use_dispute': return t(lang, 'Bạn đang có khiếu nại mở với asset này. Hãy bổ sung bằng chứng vào khiếu nại đó.', 'You have an open dispute on this asset. Add your evidence to that dispute instead.');
    case 'rate_limited': return t(lang, 'Bạn đã gửi quá nhiều báo cáo hôm nay. Vui lòng thử lại sau.', 'You sent too many reports today. Please try again later.');
    case 'not_found': return t(lang, 'Asset này không còn tồn tại hoặc chưa được niêm yết.', 'This asset no longer exists or is not listed.');
    case 'invalid': return t(lang, 'Thông tin chưa hợp lệ. Kiểm tra lại các trường rồi gửi lại.', 'Some details are not valid. Check the fields and send again.');
    default: return t(lang, 'Không gửi được báo cáo. Vui lòng thử lại.', 'Could not send the report. Please try again.');
  }
}
