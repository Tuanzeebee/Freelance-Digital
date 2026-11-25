'use client';
// Deliveries and acceptance of a signed contract (docs/planning/delivery-milestone, Phase 3): per milestone the
// freelancer uploads files, adds links and a note and submits; the client accepts or asks for a revision; both
// parties and moderators read every submission, its files and the decision. Nothing here moves money (D8).
import React, { useEffect, useId, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Link2, PlusCircle, Trash2, Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';

import { ApiError, errorMessage } from '../../../lib/api';
import { contractKeys, type ContractView } from '../../../lib/contracts';
import {
  DELIVERY_ACCEPT,
  DOWNLOAD_REASONS,
  MAX_DELIVERY_FILES,
  MAX_DELIVERY_LINKS,
  MAX_DELIVERY_NOTE,
  MAX_REVISION_REASON,
  downloadDeliveryFile,
  fileProblem,
  fileStatus,
  fileStatusLabel,
  linkHost,
  milestoneStateLabel,
  uploadDeliveryFile,
  useDeliveryMutations,
  validateDelivery,
  validateDownloadReason,
  validateRevisionReason,
  type Delivery,
  type DeliveryFile,
  type MilestoneDelivery,
  type MilestoneState,
} from '../../../lib/deliveries';
import { formatBytes, formatDate } from '../../../lib/format';
import { CopyValue } from '../marketplace/ui';
import { Dialog, DIALOG_BTN } from '../project-ui';
import PaymentPanel from './PaymentPanel';
import { PayeePanel } from './PayeePanel';

type Lang = 'VN' | 'EN';
type Errors = Record<string, string>;

const CARD = 'p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#121824] border border-slate-200/80 dark:border-slate-800 text-left space-y-4';
const H3 = 'text-base font-bold tracking-tight text-slate-900 dark:text-white';
const H4 = 'text-xs font-extrabold text-slate-900 dark:text-white';
const LABEL = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5';
const INPUT =
  'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500';
const ERR = 'text-[11px] font-bold text-red-600 dark:text-red-400';
const MUTED = 'text-[11px] text-text-muted';
const WARN = 'text-[11px] font-bold text-amber-700 dark:text-amber-400';
const ICON_BTN =
  'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50';

const CHIP: Record<MilestoneState | 'late' | 'overdue', string> = {
  open: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  in_review: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  revision_requested: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  accepted: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  auto_accepted: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  late: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  overdue: 'bg-red-500/10 text-red-600 dark:text-red-400',
};

function Chip({ tone, children }: { tone: keyof typeof CHIP; children: React.ReactNode }) {
  return <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${CHIP[tone]}`}>{children}</span>;
}

/** The server's 400 VALIDATION_ERROR carries the same field keys as the local rules. */
const serverFields = (err: unknown): Errors | null =>
  err instanceof ApiError && err.code === 'VALIDATION_ERROR' ? ((err.details as { fields?: Errors } | undefined)?.fields ?? null) : null;

export default function DeliveriesTab({ lang, v }: { lang: Lang; v: ContractView }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const qc = useQueryClient();
  const d = v.deliveries;
  // a file still being scanned or reviewed changes on the server: read the contract again until none is
  const waiting = (d?.pending_files ?? []).some((f) => ['scanning', 'moderating'].includes(fileStatus(f)));
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void qc.invalidateQueries({ queryKey: contractKeys.detail(v.contract.id) }), 5000);
    return () => clearInterval(timer);
  }, [waiting, qc, v.contract.id]);

  if (!d) return <p className={MUTED}>{t('Bàn giao bắt đầu sau khi hai bên ký hợp đồng.', 'Deliveries start once both parties signed the contract.')}</p>;
  return (
    <div className="space-y-4">
      <section aria-label={t('Bàn giao & nghiệm thu', 'Deliveries & acceptance')} className={CARD}>
        <h3 className={H3}>{t('Bàn giao & nghiệm thu', 'Deliveries & acceptance')}</h3>
        <p className="text-xs text-slate-700 dark:text-slate-300">
          {d.auto_accept
            ? t(
                'Hết hạn nghiệm thu mà client chưa quyết định thì hệ thống tự nghiệm thu lần nộp đó.',
                'When the review period ends without a decision, the system accepts the delivery.',
              )
            : t(
                'Hợp đồng này không có điều khoản tự nghiệm thu: quá hạn nghiệm thu, client vẫn nghiệm thu hoặc yêu cầu sửa được và hai bên được nhắc.',
                'This contract has no auto-acceptance clause: past the review period the client can still accept or ask for a revision, and both parties are reminded.',
              )}
        </p>
        <p className={WARN}>
          {t(
            'Nghiệm thu không chuyển tiền. Theo hợp đồng, quyền chỉ chuyển khi đã nghiệm thu và thanh toán; hai bên ghi nhận thanh toán ở từng milestone bên dưới.',
            'Acceptance moves no money. Under the contract, rights pass only once the work is accepted and paid for; both parties record the payment on each milestone below.',
          )}
        </p>
      </section>
      <PayeePanel lang={lang} v={v} />
      {d.milestones.map((md) => (
        <MilestoneCard key={md.seq} lang={lang} v={v} md={md} pending={d.pending_files.filter((f) => f.milestone_seq === md.seq)} />
      ))}
    </div>
  );
}

function MilestoneCard({ lang, v, md, pending }: { lang: Lang; v: ContractView; md: MilestoneDelivery; pending: DeliveryFile[] }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const signed = v.contract.status === 'signed';
  const auto = v.deliveries!.auto_accept;
  const title = `Milestone ${md.seq}: ${md.title}`;
  const canDeliver = v.my_role === 'freelancer' && signed && (md.state === 'open' || md.state === 'revision_requested');
  const canReview = v.my_role === 'client' && signed && md.state === 'in_review' && md.review_open;
  return (
    <section aria-label={title} className={CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={`${H3} mr-auto break-words`}>{title}</h3>
        <Chip tone={md.state}>{milestoneStateLabel(md.state, lang)}</Chip>
        {md.late && <Chip tone="late">{t('Nộp trễ', 'Late')}</Chip>}
        {md.state === 'in_review' && md.review_overdue && !auto && <Chip tone="overdue">{t('Quá hạn nghiệm thu', 'Review overdue')}</Chip>}
      </div>
      <p className={MUTED}>
        {t(`Đã yêu cầu sửa ${md.revisions_used}/${md.max_revisions} lần`, `Revisions requested ${md.revisions_used} of ${md.max_revisions}`)}
        {md.state === 'in_review' && md.review_due_at && <> · {t('Hạn nghiệm thu', 'Review until')} {formatDate(md.review_due_at, lang)}</>}
      </p>
      {md.state === 'in_review' && md.contract_ended && <p className={WARN}>{t('Chấm dứt khi đang chờ nghiệm thu.', 'Terminated while in review.')}</p>}
      {md.state === 'in_review' && md.review_overdue && auto && signed && (
        <p className={WARN}>{t('Đã hết hạn nghiệm thu: hệ thống sẽ tự nghiệm thu.', 'The review period ended: the system will accept it.')}</p>
      )}
      {canReview && <ReviewActions lang={lang} v={v} md={md} />}
      {canDeliver && <DeliverForm lang={lang} v={v} md={md} pending={pending} />}
      {md.deliveries.length === 0 && !canDeliver && <p className={MUTED}>{t('Chưa có lần nộp nào.', 'Nothing delivered yet.')}</p>}
      {md.deliveries.map((x) => (
        <DeliveryItem key={x.id} lang={lang} contractId={v.contract.id} seq={md.seq} delivery={x} moderator={v.my_role === 'moderator'} />
      ))}
      <PaymentPanel lang={lang} v={v} md={md} />
    </section>
  );
}

// --- the client's decision

function ReviewActions({ lang, v, md }: { lang: Lang; v: ContractView; md: MilestoneDelivery }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { accept, requestRevision } = useDeliveryMutations(v.contract.id);
  const latest = md.deliveries[0];
  const left = md.max_revisions - md.revisions_used;
  const [asking, setAsking] = useState<{ kind: 'accept' | 'revision'; trigger: HTMLElement } | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const invalid = asking?.kind === 'revision' && Object.keys(validateRevisionReason(reason, lang)).length > 0;
  const confirm = async () => {
    setError('');
    try {
      if (asking?.kind === 'accept') await accept.mutateAsync(latest.id);
      else await requestRevision.mutateAsync({ deliveryId: latest.id, reason: reason.trim() });
      setAsking(null);
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={DIALOG_BTN.primary} onClick={(e) => setAsking({ kind: 'accept', trigger: e.currentTarget })}>
        <CheckCircle2 size={14} aria-hidden="true" className="inline mr-1" />
        {t(`Nghiệm thu lần ${latest.version}`, `Accept version ${latest.version}`)}
      </button>
      <button type="button" className={DIALOG_BTN.cancel} disabled={left <= 0} onClick={(e) => setAsking({ kind: 'revision', trigger: e.currentTarget })}>
        {left > 0 ? t(`Yêu cầu sửa (còn ${left} lần)`, `Ask for a revision (${left} left)`) : t('Hết lượt sửa', 'No revisions left')}
      </button>
      {asking && (
        <Dialog
          title={asking.kind === 'accept' ? t('Nghiệm thu', 'Accept the delivery') : t('Yêu cầu sửa', 'Ask for a revision')}
          onClose={() => setAsking(null)}
          returnFocusTo={asking.trigger}
          actions={
            <>
              <button type="button" onClick={() => setAsking(null)} className={DIALOG_BTN.cancel}>
                {t('Quay lại', 'Back')}
              </button>
              <button type="button" disabled={invalid || accept.isPending || requestRevision.isPending} onClick={confirm} className={DIALOG_BTN.primary}>
                {asking.kind === 'accept' ? t('Xác nhận nghiệm thu', 'Confirm acceptance') : t('Gửi yêu cầu sửa', 'Send the request')}
              </button>
            </>
          }
        >
          {asking.kind === 'accept' ? (
            <p className={WARN}>
              {t(
                `Nghiệm thu milestone ${md.seq} (lần ${latest.version}) không hoàn tác được. Việc này không chuyển tiền.`,
                `Accepting milestone ${md.seq} (version ${latest.version}) cannot be undone. It moves no money.`,
              )}
            </p>
          ) : (
            <div>
              <label htmlFor="revision-reason" className={LABEL}>
                {t('Cần sửa gì', 'What needs to change')}
              </label>
              <textarea id="revision-reason" aria-required value={reason} maxLength={MAX_REVISION_REASON} rows={4} onChange={(e) => setReason(e.target.value)} className={INPUT} />
              <p className={MUTED}>{t(`Còn ${left} lần sửa; lượt đã dùng không hoàn lại.`, `${left} revision(s) left; a used one is not given back.`)}</p>
            </div>
          )}
          {error && (
            <p role="alert" className={ERR}>
              {error}
            </p>
          )}
        </Dialog>
      )}
    </div>
  );
}

// --- the freelancer's submission

interface Upload {
  key: string;
  name: string;
  progress: number;
  error: string;
}

function DeliverForm({ lang, v, md, pending }: { lang: Lang; v: ContractView; md: MilestoneDelivery; pending: DeliveryFile[] }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const id = useId();
  const qc = useQueryClient();
  const { deliver, removeFile } = useDeliveryMutations(v.contract.id);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [note, setNote] = useState('');
  const [links, setLinks] = useState<string[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const busy = uploads.some((u) => !u.error);
  const ready = pending.filter((f) => fileStatus(f) === 'ready');
  const checking = pending.some((f) => ['scanning', 'moderating'].includes(fileStatus(f)));
  const trimmed = links.map((l) => l.trim()).filter(Boolean);
  const local = validateDelivery(note, trimmed, ready.map((f) => f.id), lang);

  const pick = async (files: FileList | null) => {
    const list = [...(files ?? [])];
    const room = MAX_DELIVERY_FILES - pending.filter((f) => fileStatus(f) !== 'rejected').length - uploads.filter((u) => !u.error).length;
    await Promise.all(
      list.map(async (file, i) => {
        const key = `${file.name}-${file.size}-${Date.now()}-${i}`;
        const set = (patch: Partial<Upload>) => setUploads((us) => us.map((u) => (u.key === key ? { ...u, ...patch } : u)));
        const problem = i >= room ? t(`Tối đa ${MAX_DELIVERY_FILES} file chờ nộp.`, `At most ${MAX_DELIVERY_FILES} files waiting.`) : fileProblem(file, lang);
        setUploads((us) => [...us, { key, name: file.name, progress: 0, error: problem ?? '' }]);
        if (problem) return;
        try {
          await uploadDeliveryFile(v.contract.id, md.seq, file, (s) => s.progress !== undefined && set({ progress: s.progress }));
          setUploads((us) => us.filter((u) => u.key !== key));
        } catch (err) {
          set({ error: errorMessage(err, lang) });
        } finally {
          await qc.invalidateQueries({ queryKey: contractKeys.detail(v.contract.id) });
        }
      }),
    );
  };

  const submit = async () => {
    setError('');
    if (Object.keys(local).length > 0) return setErrors(local);
    try {
      await deliver.mutateAsync({ seq: md.seq, note: note.trim(), links: trimmed, fileIds: ready.map((f) => f.id) });
    } catch (err) {
      const fields = serverFields(err);
      if (fields) setErrors(fields);
      setError(errorMessage(err, lang));
    }
  };

  return (
    <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
      <h4 className={H4}>{md.state === 'revision_requested' ? t('Nộp bản sửa', 'Deliver a revision') : t('Nộp bàn giao', 'Deliver')}</h4>
      <div>
        <label htmlFor={`${id}-files`} className={`${DIALOG_BTN.cancel} inline-flex items-center gap-1.5`}>
          <Upload size={14} aria-hidden="true" />
          {t('Tải file lên', 'Upload files')}
        </label>
        <input id={`${id}-files`} type="file" multiple accept={DELIVERY_ACCEPT} className="sr-only" onChange={(e) => (void pick(e.target.files), (e.target.value = ''))} />
        <p className={`${MUTED} mt-1.5`}>
          {t(
            'PDF, PNG, JPG, WebP, DOCX; không nhận .zip. Ảnh tối đa 5 MB và 4096 px, ảnh lẻ được kiểm duyệt trước khi nộp; ảnh nằm trong DOCX/PDF chỉ được quét mã độc. Video, PSD, Figma: gửi link.',
            'PDF, PNG, JPG, WebP, DOCX; no .zip. Images up to 5 MB and 4096 px; a single image is reviewed before it can be delivered, images inside a DOCX/PDF are only scanned for malware. Video, PSD, Figma: send a link.',
          )}
        </p>
      </div>
      {(pending.length > 0 || uploads.length > 0) && (
        <ul className="space-y-1.5" aria-label={t('File chờ nộp', 'Files to deliver')}>
          {uploads.map((u) => (
            <li key={u.key} className="text-xs flex flex-wrap items-center gap-2">
              <span className="font-semibold break-all">{u.name}</span>
              {u.error ? (
                <>
                  <span className={ERR}>{u.error}</span>
                  <button type="button" className={ICON_BTN} onClick={() => setUploads((us) => us.filter((x) => x.key !== u.key))} aria-label={t(`Bỏ ${u.name}`, `Dismiss ${u.name}`)}>
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <span className={MUTED}>{u.progress < 1 ? t('Đang tải lên…', 'Uploading…') : t('Đang quét…', 'Scanning…')}</span>
              )}
            </li>
          ))}
          {pending.map((f) => {
            const s = fileStatus(f);
            return (
              <li key={f.id} className="text-xs flex flex-wrap items-center gap-2">
                <span className="font-semibold break-all">{f.filename}</span>
                <span className={MUTED}>{formatBytes(f.size_bytes)}</span>
                <span className={s === 'rejected' ? ERR : s === 'ready' ? 'text-[11px] font-bold text-emerald-600 dark:text-emerald-400' : WARN}>{fileStatusLabel(s, lang)}</span>
                <button
                  type="button"
                  className={ICON_BTN}
                  disabled={removeFile.isPending}
                  onClick={() => removeFile.mutate({ seq: md.seq, fileId: f.id })}
                  aria-label={t(`Xoá ${f.filename}`, `Remove ${f.filename}`)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div>
        <label htmlFor={`${id}-note`} className={LABEL}>
          {t('Mô tả công việc đã làm', 'What was done')} <span aria-hidden="true" className="text-red-600">*</span>
        </label>
        <textarea id={`${id}-note`} aria-required value={note} maxLength={MAX_DELIVERY_NOTE} rows={4} onChange={(e) => setNote(e.target.value)} className={INPUT} />
        <p className={MUTED}>{t('Nội dung tạm thời, chờ rà soát pháp lý.', 'Provisional wording, pending legal review.')}</p>
        {errors.note && <p className={ERR}>{errors.note}</p>}
      </div>
      <div className="space-y-1.5">
        <p className={LABEL}>{t(`Link (tối đa ${MAX_DELIVERY_LINKS})`, `Links (up to ${MAX_DELIVERY_LINKS})`)}</p>
        {links.map((l, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="url"
              value={l}
              placeholder="https://"
              aria-label={t(`Link ${i + 1}`, `Link ${i + 1}`)}
              onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))}
              className={INPUT}
            />
            <button type="button" className={ICON_BTN} onClick={() => setLinks(links.filter((_, j) => j !== i))} aria-label={t(`Xoá link ${i + 1}`, `Remove link ${i + 1}`)}>
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </div>
        ))}
        {Object.entries(errors)
          .filter(([k]) => k.startsWith('links'))
          .map(([k, m]) => (
            <p key={k} className={ERR}>
              {k}: {m}
            </p>
          ))}
        {links.length < MAX_DELIVERY_LINKS && (
          <button type="button" className={ICON_BTN} onClick={() => setLinks([...links, ''])}>
            <PlusCircle size={13} aria-hidden="true" />
            {t('Thêm link', 'Add a link')}
          </button>
        )}
        <p className={MUTED}>
          {t(
            'Nên dùng link tới một phiên bản cố định (commit SHA, Figma version). Nội dung tại link có thể thay đổi; chỉ file đính kèm được Prova lưu và băm.',
            'Prefer a link to a fixed version (commit SHA, Figma version). What a link shows can change; only attached files are stored and hashed by Prova.',
          )}
        </p>
      </div>
      {Object.entries(errors)
        .filter(([k]) => k.startsWith('file_ids'))
        .map(([k, m]) => (
          <p key={k} className={ERR}>
            {m}
          </p>
        ))}
      {checking && <p className={WARN}>{t('Còn file đang quét hoặc đang kiểm duyệt: chờ xong mới nộp được.', 'Some files are still being checked: wait before delivering.')}</p>}
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      <button type="button" className={DIALOG_BTN.primary} disabled={busy || checking || deliver.isPending || Object.keys(local).length > 0} onClick={submit}>
        {t(`Nộp lần ${md.deliveries.length + 1}`, `Deliver version ${md.deliveries.length + 1}`)}
      </button>
      <p className={MUTED}>{t('Lần nộp đã gửi không sửa và không rút lại được.', 'A delivery cannot be edited or withdrawn once sent.')}</p>
    </div>
  );
}

// --- one submission

function decisionLabel(r: NonNullable<Delivery['review']>, lang: Lang): string {
  const m = { accepted: ['Đã nghiệm thu', 'Accepted'], revision_requested: ['Yêu cầu sửa', 'Revision requested'], auto_accepted: ['Tự nghiệm thu (hết hạn)', 'Auto-accepted'] } as const;
  return m[r.decision][lang === 'VN' ? 0 : 1];
}

function DeliveryItem({ lang, contractId, seq, delivery: x, moderator }: { lang: Lang; contractId: string; seq: number; delivery: Delivery; moderator: boolean }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [asking, setAsking] = useState<{ file: DeliveryFile; trigger: HTMLElement } | null>(null);
  const [error, setError] = useState('');
  const download = async (f: DeliveryFile, reason?: { code: string; text: string }) => {
    setError('');
    try {
      await downloadDeliveryFile(contractId, seq, f, reason);
      return true;
    } catch (err) {
      setError(errorMessage(err, lang));
      return false;
    }
  };
  return (
    <article className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className={`${H4} mr-auto`}>
          {t(`Lần nộp ${x.version}`, `Version ${x.version}`)} · {formatDate(x.at, lang)}
        </h4>
        {x.review && <Chip tone={x.review.decision}>{decisionLabel(x.review, lang)}</Chip>}
      </div>
      <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">{x.note}</p>
      {x.links.length > 0 && (
        <ul className="space-y-1" aria-label={t('Link', 'Links')}>
          {x.links.map((l) => (
            <li key={l} className="text-xs flex items-center gap-1.5 min-w-0">
              <Link2 size={13} aria-hidden="true" className="shrink-0" />
              <span className="font-bold shrink-0">{linkHost(l)}</span>
              <a href={l} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-cobalt underline break-all">
                {l}
                <ExternalLink size={11} aria-hidden="true" className="inline ml-0.5" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {x.files.length > 0 && (
        <ul className="space-y-1" aria-label={t('File', 'Files')}>
          {x.files.map((f) => (
            <li key={f.id} className="text-xs flex flex-wrap items-center gap-2">
              <span className="font-semibold break-all">{f.filename}</span>
              <span className={MUTED}>{formatBytes(f.size_bytes)}</span>
              {f.expired ? (
                <span className={MUTED}>{t('Đã hết hạn lưu trữ, mã băm vẫn còn', 'Retention ended; the hash remains')}</span>
              ) : (
                <button
                  type="button"
                  className={ICON_BTN}
                  onClick={(e) => (moderator ? setAsking({ file: f, trigger: e.currentTarget }) : void download(f))}
                  aria-label={t(`Tải ${f.filename}`, `Download ${f.filename}`)}
                >
                  <Download size={13} aria-hidden="true" />
                  {t('Tải', 'Download')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className={`${MUTED} flex flex-wrap items-center gap-1`}>
        {t('Mã băm lần nộp', 'Delivery hash')} <span className="font-mono">{x.manifest_hash.slice(0, 16)}…</span>
        <CopyValue value={x.manifest_hash} lang={lang} />
      </p>
      {x.review && (
        <div className="text-xs text-slate-700 dark:text-slate-300">
          <p className="font-bold">
            {decisionLabel(x.review, lang)} · {formatDate(x.review.at, lang)}
          </p>
          {x.review.reason && <p className="whitespace-pre-wrap break-words">{x.review.reason}</p>}
        </div>
      )}
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      {asking && (
        <ReasonDialog
          lang={lang}
          file={asking.file}
          trigger={asking.trigger}
          onClose={() => setAsking(null)}
          onConfirm={async (code, text) => (await download(asking.file, { code, text })) && setAsking(null)}
        />
      )}
    </article>
  );
}

/** A moderator's reason for downloading a delivery file (D6b): logged with the download. */
function ReasonDialog({ lang, file, trigger, onClose, onConfirm }: {
  lang: Lang;
  file: DeliveryFile;
  trigger: HTMLElement;
  onClose: () => void;
  onConfirm: (code: string, text: string) => Promise<unknown>;
}) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [code, setCode] = useState('');
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const invalid = Object.keys(validateDownloadReason(code, text, lang)).length > 0;
  return (
    <Dialog
      title={t(`Lý do tải ${file.filename}`, `Why download ${file.filename}`)}
      onClose={onClose}
      returnFocusTo={trigger}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
            {t('Quay lại', 'Back')}
          </button>
          <button
            type="button"
            disabled={invalid || pending}
            className={DIALOG_BTN.primary}
            onClick={async () => {
              setPending(true);
              await onConfirm(code, text.trim());
              setPending(false);
            }}
          >
            {t('Tải xuống', 'Download')}
          </button>
        </>
      }
    >
      <p className={MUTED}>{t('Lần tải này được ghi vào nhật ký truy cập cùng lý do.', 'This download is logged with its reason.')}</p>
      <label htmlFor="download-reason" className={LABEL}>
        {t('Lý do', 'Reason')}
      </label>
      <select id="download-reason" aria-required value={code} onChange={(e) => setCode(e.target.value)} className={INPUT}>
        <option value="">{t('Chọn lý do', 'Choose a reason')}</option>
        {DOWNLOAD_REASONS.map(([c, vn, en]) => (
          <option key={c} value={c}>
            {t(vn, en)}
          </option>
        ))}
      </select>
      <label htmlFor="download-reason-text" className={LABEL}>
        {code === 'other' ? t('Mô tả (bắt buộc)', 'Details (required)') : t('Mô tả (không bắt buộc)', 'Details (optional)')}
      </label>
      <input id="download-reason-text" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} className={INPUT} />
    </Dialog>
  );
}
