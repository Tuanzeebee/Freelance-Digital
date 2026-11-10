'use client';
// One contract (spec 2026-10-21-dot2 D18): the rendered document, what changed since the previous
// version, each side's legal identity, signing, decline/cancel, terminating a signed contract and what
// follows (Đợt 3 part B), the freelancer's progress (part C), and the anchoring status. The client
// edits the terms here while the contract is a draft or sent; Thuê on the applicants page lands here.
import React, { useEffect, useId, useState } from 'react';
import { ArrowLeft, BriefcaseBusiness, CheckCircle2, ClipboardList, Crown, Download, ExternalLink, MessageSquare, FileText, PackageCheck, PanelsTopLeft, PlusCircle, Save, Send, ShieldCheck, Trash2, Users } from 'lucide-react';

import { ApiError, errorMessage } from '../../../lib/api';
import ChatOpenError from '../workspace/chat/ChatOpenError';
import { useOpenChatAbout } from '../workspace/chat/useOpenChatAbout';
import {
  CONTRACT_NOTICES,
  MAX_TERMINATION_TEXT,
  contractInputOf,
  contractStatusLabel,
  portfolioLabel,
  reasonsFor,
  rightsLabel,
  sameContractInput,
  samePartyInput,
  termLabel,
  terminationReasonLabel,
  termsChanges,
  useContract,
  useContractMutations,
  useJobContracts,
  useContractProof,
  validateContract,
  validateParty,
  validateTermination,
  validateTerminationReply,
  withSample,
  type BackgroundItem,
  type ContractInput,
  type ContractView,
  type PartyInput,
  type PartyRole,
  type Portfolio,
  type RightsKind,
} from '../../../lib/contracts';
import { formatDate } from '../../../lib/format';
import { addDays, MAX_DAYS, reopenDeadline, useJob, useJobMutations, vnToday } from '../../../lib/jobs';
import { requestOpen } from '../../../lib/nav';
import MoneyInput from '../client/MoneyInput';
import { ChoiceChips, Dialog, DIALOG_BTN } from '../project-ui';
import BoardTab from './BoardTab';
import ContractDocument, { ContractFiles } from './ContractDocument';
import ContractDraftPreview from './ContractDraftPreview';
import DeliveriesTab from './DeliveriesTab';
import ProgressPanel from './ProgressPanel';
import styles from './contract-detail.module.css';
import compose from './contract-compose.module.css';

type Lang = 'VN' | 'EN';
type Errors = Record<string, string>;

const CARD = `${styles.card} space-y-4`;
const H3 = 'text-base font-bold tracking-tight text-slate-900 dark:text-white';
const LABEL = 'block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5';
const INPUT =
  'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500';
const ERR = 'text-[11px] font-bold text-red-600 dark:text-red-400';

/** Quick picks of the editor (spec Đợt 3 A8), all within the contract rules (spec Đợt 2 D5). */
const PICKS = {
  reviewDays: [3, 5, 7, 14], // 3..14
  revisions: [0, 1, 2, 3], // 0..3
  licenseMonths: [12, 24, 36, 60], // 1..120
  portfolioDays: [30, 60, 90, 180], // 1..365
};
const TERRITORIES: [string, string][] = [['Việt Nam', 'Vietnam'], ['Đông Nam Á', 'Southeast Asia'], ['Toàn cầu', 'Worldwide']];

const RIGHTS: [RightsKind, string, string][] = [
  ['assignment', 'Client nắm quyền tài sản với sản phẩm; freelancer giữ quyền nhân thân (đứng tên tác giả).', 'The client owns the economic rights; the freelancer keeps the moral rights (credited as author).'],
  ['exclusive_license', 'Chỉ client được dùng trong thời hạn và lãnh thổ đã ghi; freelancer vẫn là chủ sở hữu.', 'Only the client may use it for the term and territory stated; the freelancer stays the owner.'],
  ['non_exclusive_license', 'Client được dùng; freelancer vẫn được cấp phép cho người khác.', 'The client may use it; the freelancer may license it to others too.'],
];

/** The server's 400 VALIDATION_ERROR carries the same field keys as the local rules. */
const serverFields = (err: unknown): Errors | null =>
  err instanceof ApiError && err.code === 'VALIDATION_ERROR' ? ((err.details as { fields?: Errors } | undefined)?.fields ?? null) : null;

/**
 * A labelled field. `required` puts a visible star next to the label, outside it so the field's accessible
 * name does not change; the input itself carries aria-required (spec Đợt 3 A2).
 */
function Field({ id, label, error, required, children, className = '' }: { id: string; label: string; error?: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex items-baseline gap-0.5">
        <label htmlFor={id} className={LABEL}>
          {label}
        </label>
        {required && (
          <span aria-hidden="true" className="text-[10px] font-extrabold text-red-600 dark:text-red-400">
            *
          </span>
        )}
      </div>
      {children}
      {error && (
        <p id={`${id}-err`} className={ERR}>
          {error}
        </p>
      )}
    </div>
  );
}

export type ContractTab = 'doc' | 'deliveries' | 'board';

interface ContractDetailProps {
  lang: Lang;
  id: string;
  onBack: () => void;
  /** Tab to open on; "board" is the task board of a signed contract (?ctab=board), "deliveries" its deliveries. */
  initialTab?: ContractTab;
  onTabChange?: (tab: ContractTab) => void;
}

export default function ContractDetail({ lang, id, onBack, initialTab = 'doc', onTabChange }: ContractDetailProps) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { data: v, refetch } = useContract(id);
  // held here, not in Loaded: signing or cancelling re-keys Loaded and must not throw the user off their tab
  const [tab, setTab] = useState<ContractTab>(initialTab);
  if (!v) return <p className="text-xs text-text-muted">{t('Đang tải hợp đồng…', 'Loading the contract…')}</p>;
  const choose = (next: ContractTab) => {
    setTab(next);
    onTabChange?.(next);
  };
  // keyed by version: a new version (saved here or by the other side) resets every form to it
  return <Loaded key={`${v.contract.id}-${v.contract.version}-${v.contract.status}`} lang={lang} v={v} refetch={refetch} onBack={onBack} tab={tab} onTab={choose} />;
}

function Loaded({ lang, v, refetch, onBack, tab, onTab }: { lang: Lang; v: ContractView; refetch: () => unknown; onBack: () => void; tab: ContractTab; onTab: (t: ContractTab) => void }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const c = v.contract;
  const mine = v.my_role;
  const party = mine === 'client' || mine === 'freelancer' ? mine : null;
  const open = c.status === 'draft' || c.status === 'sent';
  const other = v.parties.find((p) => p.role !== party);
  const changes = v.previous ? termsChanges(v.previous.terms, v.terms, lang) : null;
  // a board can only exist once the contract was signed, and stays readable after it is cancelled or terminated
  const hasBoard = c.status === 'signed' || ((c.status === 'cancelled' || c.status === 'terminated' || c.status === 'completed') && c.signed_at !== null);
  const onBoard = hasBoard && tab === 'board';
  // deliveries likewise exist from signing on and stay readable after the contract ended (D5)
  const onDeliveries = v.deliveries != null && tab === 'deliveries';
  const onDoc = !onBoard && !onDeliveries;
  const away = onBoard || onDeliveries;
  // what the forms below hold and is not saved yet; Loaded is keyed by version, so a save that makes a new
  // version starts clean (spec Đợt 3 A4)
  const [unsaved, setUnsaved] = useState<Unsaved>({ party: false, terms: false });
  const [composeOpen, setComposeOpen] = useState(party === 'client' && c.status === 'draft');
  const composing = composeOpen && party === 'client' && open && onDoc;
  const filesId = useId();
  const chat = useOpenChatAbout();
  const statusLabel = contractStatusLabel(c.status, lang);
  const badge = <span className={styles.badge} data-status={c.status}>{statusLabel}</span>;
  const date = (value: string | null) => value ? new Date(value).toLocaleDateString(lang === 'VN' ? 'vi-VN' : 'en-GB') : '—';

  return (
    <div className={`${styles.detail} ${composing ? compose.page : ''}`}>
      <button type="button" onClick={composing ? () => setComposeOpen(false) : away ? () => onTab('doc') : onBack} className={styles.back} aria-label={composing || away ? t('Quay lại chi tiết hợp đồng', 'Back to contract details') : t('Danh sách hợp đồng', 'All contracts')}>
        <ArrowLeft size={17} aria-hidden="true" />{composing || away ? t('Quay lại chi tiết hợp đồng', 'Back to contract details') : t('Quay lại danh sách hợp đồng', 'Back to all contracts')}
      </button>
      <header className={styles.header}>
        <div className="min-w-0">
          <div className={styles.heading}><h2>{composing ? t('Soạn hợp đồng', 'Compose contract') : v.job_title}</h2>{!composing && badge}{onBoard && c.status === 'signed' && <span className={styles.badge} data-status="sent">{t('Đang thực hiện', 'In progress')}</span>}</div>
          {composing ? <p className={compose.subtitle}>{t('Thiết lập các điều khoản, milestone và thông tin pháp lý cho hợp đồng.', 'Set the terms, milestones and legal details for the contract.')}</p> : <div className={styles.metadata}>
            {other?.legal_name && <span>{other.legal_name}</span>}
            {c.field && <span>{c.field}</span>}
            <span>{t('Phiên bản', 'Version')} {c.version}</span>
            <span>{onBoard ? t('Ký ngày', 'Signed on') : t('Cập nhật', 'Updated')} {date(onBoard ? c.signed_at : c.updated_at)}</span>
          </div>}
        </div>
        {!composing && party && <button type="button" className={styles.headerAction} disabled={chat.opening} onClick={() => chat.open({ kind: 'contract', id: c.id })}><MessageSquare size={18} aria-hidden="true" />{party === 'client' ? t('Nhắn freelancer', 'Message freelancer') : t('Nhắn khách hàng', 'Message client')}</button>}
        {!composing && party === 'client' && open && <button type="button" className={styles.headerAction} onClick={() => setComposeOpen(true)}><FileText size={18} aria-hidden="true" />{t('Soạn hợp đồng', 'Compose contract')}</button>}
        {!composing && <button type="button" className={styles.headerAction} onClick={() => {
          if (away) return onTab('doc');
          const files = document.getElementById(filesId);
          files?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          files?.querySelector('button')?.focus({ preventScroll: true });
        }}>{away ? <FileText size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}{away ? t('Xem văn bản hợp đồng', 'View contract document') : t('Tải xuống', 'Download')}</button>}
      </header>
      <ChatOpenError lang={lang} failed={chat.failed} hidden={chat.hidden} />
      {!composing && <div className={styles.tabs} role="tablist" aria-label={t('Phần của hợp đồng', 'Part of the contract')}>
        <button type="button" role="tab" aria-selected={onDoc} aria-label={t('Văn bản', 'Document')} onClick={() => onTab('doc')}><FileText size={19} aria-hidden="true" />{t('Văn bản hợp đồng', 'Contract document')}</button>
        {v.deliveries && <button type="button" role="tab" aria-selected={onDeliveries} aria-label={t('Bàn giao', 'Deliveries')} onClick={() => onTab('deliveries')}><PackageCheck size={19} aria-hidden="true" />{t('Bàn giao & nghiệm thu', 'Deliveries & acceptance')}</button>}
        {hasBoard && <button type="button" role="tab" aria-selected={onBoard} aria-label={t('Bảng task', 'Task board')} onClick={() => onTab('board')}><PanelsTopLeft size={19} aria-hidden="true" />{t('Bảng task', 'Task board')}</button>}
      </div>}
      <div className={composing ? compose.contents : away ? styles.boardColumns : styles.columns}>
        <div className={composing ? compose.contents : styles.main}>
          {(c.decline_reason || c.cancel_reason) && (
            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
              {t('Lý do', 'Reason')}: {c.decline_reason || c.cancel_reason}
            </p>
          )}
          {c.status === 'completed' && !onBoard && <Completed lang={lang} closedAt={c.closed_at} />}
          {/* progress sits under the board's timeline, in its right column (owner, 10/11/2026) */}
          {onBoard && <BoardTab lang={lang} contract={c} myRole={mine} progress={v.progress && <ProgressPanel lang={lang} v={v} />} />}
          {onDeliveries && <DeliveriesTab lang={lang} v={v} />}
          {away && <Notices lang={lang} />}
          {onDoc && <JobScope lang={lang} jobId={c.job_id} composing={composing} />}
          {onDoc && !composing && <ContractDocument v={v} lang={lang} />}
          {onDoc && v.termination && <Termination lang={lang} v={v} party={party} />}
          {onDoc && party === 'client' && open && <Editor lang={lang} v={v} onUnsaved={setUnsaved} composing={composing} />}
          {composing && <div className={compose.afterForm}><Actions lang={lang} v={v} party="client" refetch={refetch} unsaved={unsaved} /><Notices lang={lang} /></div>}
          {onDoc && party === 'freelancer' && open && <PartyForm lang={lang} v={v} onUnsaved={setUnsaved} />}
          {onDoc && changes && (
            <section aria-label={t(`Thay đổi so với phiên bản ${v.previous!.version}`, `Changes since version ${v.previous!.version}`)} className={CARD}>
              <h3 className={H3}>{t(`Thay đổi so với phiên bản ${v.previous!.version}`, `Changes since version ${v.previous!.version}`)}</h3>
              {changes.length === 0 ? (
                <p className="text-xs text-text-muted">{t('Không đổi điều khoản nào.', 'No term changed.')}</p>
              ) : (
                <ul className="space-y-1.5">
                  {changes.map((x) => (
                    <li key={x.field} className="text-xs text-slate-700 dark:text-slate-300 break-words">
                      <span className="font-bold">{termLabel(x.field, lang)}:</span> <s className="text-text-muted">{x.before}</s> → {x.after}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
        {onDoc && !composing && <aside className={styles.aside} aria-label={t('Thông tin hợp đồng', 'Contract information')}>
          <section aria-label={t('Trạng thái hợp đồng', 'Contract status')} className={styles.card}>
            <h3>{t('Trạng thái hợp đồng', 'Contract status')}</h3>
            {badge}
            <p className={styles.statusDescription}>{c.status === 'signed' ? t('Hợp đồng đã được ký bởi cả hai bên.', 'The contract has been signed by both parties.') : c.status === 'completed' ? t('Mọi milestone đã được nghiệm thu.', 'Every milestone has been accepted.') : statusLabel}</p>
            <dl className={styles.statusMeta}>
              <div><dt>{t('Phiên bản', 'Version')}</dt><dd>v{c.version}</dd></div>
              <div><dt>{t('Cập nhật lần cuối', 'Last updated')}</dt><dd>{date(c.updated_at)}</dd></div>
              <div><dt>{t('Ngày ký', 'Signed on')}</dt><dd>{date(c.signed_at)}</dd></div>
            </dl>
          </section>
          <div id={filesId}><ContractFiles v={v} lang={lang} /></div>
          <section className={styles.card} aria-label={t('Thông tin dự án liên quan', 'Related project')}>
            <h3>{t('Thông tin dự án liên quan', 'Related project')}</h3>
            <div className={styles.related}>
              <span className={styles.fileIcon}><BriefcaseBusiness size={22} aria-hidden="true" /></span>
              <div className={styles.relatedTitle}>{v.job_title}{c.field && <small>{c.field}</small>}</div>
              {party && <button type="button" onClick={() => requestOpen({ role: party, tab: party === 'client' ? 'job-applicants' : 'apply-job', jobId: c.job_id })}>{t('Xem dự án', 'View project')}<ExternalLink size={14} aria-hidden="true" /></button>}
            </div>
          </section>
          {party && <Actions lang={lang} v={v} party={party} refetch={refetch} unsaved={unsaved} />}
          <Notices lang={lang} />
          {party && <section className={styles.card}>
            <h3>{party === 'client' ? 'Freelancer' : 'Client'}</h3>
            <p className="text-sm font-semibold">{other?.legal_name || t('Chưa điền tên pháp lý', 'No legal name yet')}</p>
            <p className="mt-1 text-xs text-text-muted">{other?.address || t('Chưa điền địa chỉ', 'No address yet')}</p>
          </section>}
          <Anchoring lang={lang} id={c.id} />
          <p className={styles.hash}>SHA-256 <span className="font-mono">{v.contract_hash.slice(0, 16)}…</span></p>
        </aside>}
      </div>
    </div>
  );
}

/**
 * The deliverables and target audience of the job as it is now (spec Đợt 3 A1); the contract text below holds
 * the scope as agreed. Read through GET /jobs/:id with the viewer's own access: nothing shows when that read
 * fails (a former freelancer gets a 404) or is only a summary. For an nda job the read is logged like any
 * other (view_details, at most once an hour per account); the editor shares the same cached query.
 */
function JobScope({ lang, jobId, composing = false }: { lang: Lang; jobId: string; composing?: boolean }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const jv = useJob(jobId).data;
  if (!jv || jv.access === 'summary') return null;
  const deliverables = jv.job.deliverables ?? [];
  const audience = jv.job.target_audience?.trim() ?? '';
  if (deliverables.length === 0 && !audience) return null;
  return (
    <section aria-label={t('Yêu cầu của job', 'Job requirements')} className={composing ? compose.jobScope : CARD}>
      <div className={compose.scopeHeading}>{composing && <span className={compose.scopeIcon}><FileText size={26} aria-hidden="true" /></span>}<h3 className={H3}>{t('Yêu cầu của job', 'Job requirements')}</h3>{composing && <span className={compose.scopeBadge}>{t('Đối chiếu trước khi soạn', 'Review before drafting')}</span>}</div>
      <p className="text-[11px] text-text-muted">
        {t('Theo job hiện tại. Văn bản hợp đồng bên dưới là bản đã chốt.', 'As the job is now. The contract text below is what was agreed.')}
      </p>
      <div className={composing ? compose.scopeColumns : 'space-y-3'}>
      {deliverables.length > 0 && (
        <div>
          <p id="scope-deliverables" className={LABEL}>{composing && <ClipboardList size={19} aria-hidden="true" />}{t('Sản phẩm bàn giao', 'Deliverables')}</p>
          <ul aria-labelledby="scope-deliverables" className="list-disc pl-4 space-y-0.5 text-xs text-slate-800 dark:text-slate-200">
            {deliverables.map((d, i) => (
              <li key={i} className="break-words">{composing && <CheckCircle2 size={15} aria-hidden="true" />}{d}</li>
            ))}
          </ul>
        </div>
      )}
      {audience && (
        <div>
          <p className={LABEL}>{composing && <Users size={20} aria-hidden="true" />}{t('Đối tượng người dùng mục tiêu', 'Target audience')}</p>
          <p className="text-xs text-slate-800 dark:text-slate-200 break-words">{audience}</p>
        </div>
      )}
      </div>
    </section>
  );
}

/** A completed contract (D18): every milestone accepted; nothing more to do, and no money moved. */
function Completed({ lang, closedAt }: { lang: Lang; closedAt: string | null }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  return (
    <section role="status" className="flex items-start gap-3 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30">
      <CheckCircle2 size={20} aria-hidden="true" className="shrink-0 text-emerald-600 dark:text-emerald-400" />
      <div className="space-y-0.5">
        <p className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300">
          {t('Hợp đồng đã hoàn tất', 'Contract completed')}
          {closedAt && ` · ${formatDate(closedAt, lang)}`}
        </p>
        <p className="text-xs text-emerald-800 dark:text-emerald-300">
          {t(
            'Mọi milestone đã được nghiệm thu. Bảng task chỉ còn để xem; hai bên vẫn tải được file bàn giao. Prova không chuyển tiền tự động.',
            'Every milestone was accepted. The task board is read-only; both parties can still download the delivered files. Prova moves no money.',
          )}
        </p>
      </div>
    </section>
  );
}

/** Said once at the top of a form that has starred fields. */
function RequiredNote({ lang }: { lang: Lang }) {
  return <p className="text-[11px] text-text-muted">{lang === 'VN' ? '* là trường bắt buộc' : '* marks a required field'}</p>;
}

function Notices({ lang }: { lang: Lang }) {
  return (
    <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-1">
      {CONTRACT_NOTICES.map(([vn, en]) => (
        <p key={vn} className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
          {lang === 'VN' ? vn : en}
        </p>
      ))}
    </div>
  );
}

// --- signing, decline, cancel

/** Edits on screen that are not saved yet: the legal identity, and (client only) the terms. */
interface Unsaved {
  party: boolean;
  terms: boolean;
}

function Actions({ lang, v, party, refetch, unsaved }: { lang: Lang; v: ContractView; party: PartyRole; refetch: () => unknown; unsaved: Unsaved }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const c = v.contract;
  const { sign, decline, cancel, terminate } = useContractMutations();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  // initial: the reason the termination dialog opens with (late from the level 3 shortcut, Đợt 3 C4)
  const [asking, setAsking] = useState<{ kind: 'decline' | 'cancel' | 'terminate'; trigger: HTMLElement; initial?: string } | null>(null);
  const signedAt = (r: PartyRole) => v.signatures.find((s) => s.role === r)?.signed_at;
  const canSign = c.status === 'sent' && !signedAt(party);
  // A4: sign only what is saved: my own saved name and address are there and nothing of them is being edited.
  // The other side's are the server's to check (400 PARTY_INFO_REQUIRED).
  const mine = v.parties.find((p) => p.role === party);
  const identityReady = !!mine?.legal_name.trim() && !!mine.address.trim() && !unsaved.party;
  const hintId = useId();
  const canDecline = c.status === 'sent' && party === 'freelancer';
  // before signing the client withdraws the contract; once signed either party terminates it (Đợt 3 B1)
  const canCancel = party === 'client' && (c.status === 'draft' || c.status === 'sent');
  const canTerminate = c.status === 'signed';
  // at level 3 the client's way out comes first, with late already picked (Đợt 3 C4)
  const shortcut = canTerminate && party === 'client' && (v.progress?.level ?? 0) >= 3;

  const doSign = async () => {
    setError('');
    try {
      await sign.mutateAsync({ id: c.id, version: c.version, hash: v.contract_hash });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CONTRACT_CHANGED') refetch();
      setError(errorMessage(err, lang));
    }
  };

  if (c.status !== 'sent' && c.status !== 'signed' && !canCancel) return null;
  return (
    <div className={CARD}>
      <h3 className={H3}>{t('Thao tác', 'Actions')}</h3>
      {shortcut && (
        <button
          type="button"
          onClick={(e) => setAsking({ kind: 'terminate', trigger: e.currentTarget, initial: 'late' })}
          className={`${DIALOG_BTN.danger} w-full`}
        >
          {t('Chấm dứt & tìm người khác', 'Terminate & find someone else')}
        </button>
      )}
      {(c.status === 'sent' || c.status === 'signed') && (
        <ul className="space-y-1">
          {(['client', 'freelancer'] as const).map((r) => {
            const at = signedAt(r);
            return (
              <li key={r} className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {r === 'client' ? 'Client' : 'Freelancer'}: {at ? `${t('đã ký', 'signed')} ${formatDate(at, lang)}` : t('chưa ký', 'not signed')}
              </li>
            );
          })}
        </ul>
      )}
      {canSign && (
        <>
          <label className="flex items-start gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
            <span>{t(`Tôi đã đọc và đồng ý với hợp đồng phiên bản ${c.version}`, `I have read and agree to version ${c.version} of the contract`)}</span>
          </label>
          {!identityReady && (
            <p id={hintId} className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
              {t('Lưu thông tin pháp lý trước khi ký.', 'Save your legal details before signing.')}
            </p>
          )}
          {identityReady && unsaved.terms && (
            <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
              {t(
                `Bạn có điều khoản chưa lưu. Ký là ký phiên bản ${c.version} đã gửi, không gồm các thay đổi đó.`,
                `You have unsaved terms. Signing signs version ${c.version} as sent, without those changes.`,
              )}
            </p>
          )}
          <button
            type="button"
            disabled={!agreed || !identityReady || sign.isPending}
            onClick={doSign}
            aria-describedby={identityReady ? undefined : hintId}
            className={`${DIALOG_BTN.primary} w-full`}
          >
            {t('Ký hợp đồng', 'Sign the contract')}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canDecline && (
          <button type="button" onClick={(e) => setAsking({ kind: 'decline', trigger: e.currentTarget })} className={DIALOG_BTN.cancel}>
            {t('Từ chối', 'Decline')}
          </button>
        )}
        {canCancel && (
          <button type="button" onClick={(e) => setAsking({ kind: 'cancel', trigger: e.currentTarget })} className={DIALOG_BTN.cancel}>
            {t('Huỷ hợp đồng', 'Cancel the contract')}
          </button>
        )}
        {canTerminate && !shortcut && (
          <button type="button" onClick={(e) => setAsking({ kind: 'terminate', trigger: e.currentTarget })} className={DIALOG_BTN.cancel}>
            {t('Chấm dứt hợp đồng', 'Terminate the contract')}
          </button>
        )}
      </div>
      {asking?.kind === 'terminate' && (
        <TerminateDialog
          lang={lang}
          party={party}
          initial={asking.initial}
          trigger={asking.trigger}
          pending={terminate.isPending}
          onClose={() => setAsking(null)}
          onConfirm={(reasonCode, explanation) => terminate.mutateAsync({ id: c.id, reasonCode, explanation })}
        />
      )}
      {asking && asking.kind !== 'terminate' && (
        <ReasonDialog
          lang={lang}
          kind={asking.kind}
          trigger={asking.trigger}
          pending={decline.isPending || cancel.isPending}
          onClose={() => setAsking(null)}
          onConfirm={(reason) => (asking.kind === 'decline' ? decline : cancel).mutateAsync({ id: c.id, reason })}
        />
      )}
    </div>
  );
}

/**
 * Terminating a signed contract (Đợt 3 B4, B12): a reason of the party's own list and an explanation. Picking a
 * reason fills its sample sentence in only while the explanation is empty (A9); only the two fields are sent.
 * `initial` opens it with that reason picked and its sample filled in (the level 3 shortcut, C4).
 */
function TerminateDialog({ lang, party, initial = '', trigger, pending, onClose, onConfirm }: {
  lang: Lang;
  party: PartyRole;
  initial?: string;
  trigger: HTMLElement;
  pending: boolean;
  onClose: () => void;
  onConfirm: (reasonCode: string, explanation: string) => Promise<unknown>;
}) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [code, setCode] = useState(initial);
  const [text, setText] = useState(() => (initial ? withSample('', initial, lang) : ''));
  const [error, setError] = useState('');
  const invalid = Object.keys(validateTermination(party, code, text, lang)).length > 0;
  const pick = (next: string) => {
    setCode(next);
    setText((cur) => withSample(cur, next, lang));
  };
  const confirm = async () => {
    setError('');
    try {
      await onConfirm(code, text.trim());
      onClose();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <Dialog
      title={t('Chấm dứt hợp đồng', 'Terminate the contract')}
      onClose={onClose}
      returnFocusTo={trigger}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
            {t('Quay lại', 'Back')}
          </button>
          <button type="button" disabled={invalid || pending} onClick={confirm} className={DIALOG_BTN.danger}>
            {t('Xác nhận chấm dứt', 'Confirm termination')}
          </button>
        </>
      }
    >
      <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
        {t(
          'Chấm dứt có hiệu lực ngay, bảng task sẽ khoá và không hoàn tác được. Bên kia được báo và có thể gửi giải trình một lần.',
          'Termination takes effect at once and the task board locks; it cannot be undone. The other party is told and may reply once.',
        )}
      </p>
      <Field id="termination-reason" label={t('Lý do chấm dứt', 'Reason for terminating')} required>
        <select id="termination-reason" aria-required value={code} onChange={(e) => pick(e.target.value)} className={INPUT}>
          <option value="">{t('Chọn lý do', 'Choose a reason')}</option>
          {reasonsFor(party).map((r) => (
            <option key={r.code} value={r.code}>
              {r.label[lang === 'VN' ? 0 : 1]}
            </option>
          ))}
        </select>
      </Field>
      <Field id="termination-explanation" label={t('Giải thích', 'Explanation')} required>
        <textarea
          id="termination-explanation"
          aria-required
          value={text}
          maxLength={MAX_TERMINATION_TEXT}
          rows={4}
          onChange={(e) => setText(e.target.value)}
          className={INPUT}
        />
      </Field>
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
    </Dialog>
  );
}

/**
 * A terminated contract (Đợt 3 B3, B5, B12): who ended it, why and when, to both parties and moderators; the
 * other party's one reply, or the box to write it; and for the client the way on to a replacement.
 */
function Termination({ lang, v, party }: { lang: Lang; v: ContractView; party: PartyRole | null }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const tv = v.termination!;
  const who = (r: PartyRole) => (r === 'client' ? 'Client' : 'Freelancer');
  const title = t('Hợp đồng đã chấm dứt', 'Contract terminated');
  return (
    <section aria-label={title} className={CARD}>
      <h3 className={H3}>{title}</h3>
      <p className="text-xs font-bold text-slate-900 dark:text-white">
        {t(`${who(tv.by_role)} đã chấm dứt hợp đồng ngày ${formatDate(tv.at, lang)}.`, `${who(tv.by_role)} terminated the contract on ${formatDate(tv.at, lang)}.`)}
      </p>
      <p className="text-xs text-slate-700 dark:text-slate-300">
        <span className="font-bold">{t('Lý do', 'Reason')}:</span> {terminationReasonLabel(tv.reason_code, lang)}
      </p>
      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{tv.explanation}</p>
      {tv.response ? (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
          <p className="text-xs font-bold text-slate-900 dark:text-white">
            {t(`Giải trình của ${who(tv.response.role)}`, `Reply from the ${who(tv.response.role).toLowerCase()}`)} · {formatDate(tv.response.at, lang)}
          </p>
          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{tv.response.text}</p>
        </div>
      ) : party && party !== tv.by_role ? (
        <Reply lang={lang} id={v.contract.id} />
      ) : (
        <p className="text-[11px] text-text-muted">
          {party ? t('Bên kia chưa gửi giải trình.', 'No reply from the other party yet.') : t('Chưa có giải trình.', 'No reply yet.')}
        </p>
      )}
      {party === 'client' && <NextSteps lang={lang} jobId={v.contract.job_id} contractId={v.contract.id} />}
    </section>
  );
}

function Reply({ lang, id }: { lang: Lang; id: string }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { respond } = useContractMutations();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const invalid = Object.keys(validateTerminationReply(text, lang)).length > 0;
  const send = async () => {
    setError('');
    try {
      await respond.mutateAsync({ id, text: text.trim() });
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
      <Field id="termination-reply" label={t('Giải trình của bạn', 'Your reply')}>
        <textarea id="termination-reply" value={text} maxLength={MAX_TERMINATION_TEXT} rows={3} onChange={(e) => setText(e.target.value)} className={INPUT} />
      </Field>
      <p className="text-[11px] text-text-muted">
        {t('Chỉ gửi được một lần và được lưu làm bằng chứng, không sửa được.', 'You can send it once; it is kept as evidence and cannot be edited.')}
      </p>
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      <button type="button" disabled={invalid || respond.isPending} onClick={send} className={DIALOG_BTN.primary}>
        {t('Gửi giải trình', 'Send the reply')}
      </button>
    </div>
  );
}

type NextTab = 'job-applicants' | 'ai-matching';

/**
 * The client's way on (Đợt 3 B8–B10): a job closed as hired is reopened first, with a deadline; once it is
 * open, the buttons go straight to its applicants or to AI Matching. Only the job's latest contract reopens
 * it: an older terminated one of a job hired again since offers nothing (the server would answer 409).
 */
function NextSteps({ lang, jobId, contractId }: { lang: Lang; jobId: string; contractId: string }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const job = useJob(jobId).data?.job;
  const latest = useJobContracts(jobId).data?.[0]; // newest first
  const [reopening, setReopening] = useState<{ to: NextTab; trigger: HTMLElement } | null>(null);
  if (!job) return null;
  const go = (to: NextTab) => requestOpen({ role: 'client', tab: to, jobId });
  const closedHired = job.status === 'closed' && job.close_reason === 'hired' && latest?.id === contractId;
  if (!closedHired && job.status !== 'open') return null;
  const click = (to: NextTab) => (e: React.MouseEvent<HTMLButtonElement>) => (closedHired ? setReopening({ to, trigger: e.currentTarget }) : go(to));
  return (
    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
      <button type="button" onClick={click('job-applicants')} className={DIALOG_BTN.primary}>
        {closedHired ? t('Mở lại job để tìm người mới', 'Reopen the job to find someone new') : t('Xem ứng viên của job', 'See the job’s applicants')}
      </button>
      <button type="button" onClick={click('ai-matching')} className={DIALOG_BTN.cancel}>
        {t('Mời người thay thế', 'Invite a replacement')}
      </button>
      {reopening && (
        <ReopenDialog
          lang={lang}
          jobId={jobId}
          initial={reopenDeadline(job, vnToday(new Date()))}
          trigger={reopening.trigger}
          onClose={() => setReopening(null)}
          onDone={() => go(reopening.to)}
        />
      )}
    </div>
  );
}

function ReopenDialog({ lang, jobId, initial, trigger, onClose, onDone }: {
  lang: Lang;
  jobId: string;
  initial: string;
  trigger: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { reopen } = useJobMutations();
  const [deadline, setDeadline] = useState(initial);
  const [error, setError] = useState('');
  const today = vnToday(new Date());
  const confirm = async () => {
    setError('');
    try {
      await reopen.mutateAsync({ jobId, deadline });
      onClose();
      onDone();
    } catch (err) {
      setError(serverFields(err)?.deadline ?? errorMessage(err, lang));
    }
  };
  return (
    <Dialog
      title={t('Mở lại job', 'Reopen the job')}
      onClose={onClose}
      returnFocusTo={trigger}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
            {t('Quay lại', 'Back')}
          </button>
          <button type="button" disabled={!deadline || reopen.isPending} onClick={confirm} className={DIALOG_BTN.primary}>
            {t('Mở lại job', 'Reopen the job')}
          </button>
        </>
      }
    >
      <p className="text-xs text-text-muted">
        {t(
          'Job mở lại cho ứng viên. Những người còn đang ứng tuyển sẽ được báo; nếu đổi hạn chót, họ cần xác nhận lại đề xuất.',
          'The job opens to applicants again. Those still applying are told; if the deadline changes, they must reconfirm their proposal.',
        )}
      </p>
      <Field id="reopen-deadline" label={t('Hạn chót mới', 'New deadline')} required>
        <input
          id="reopen-deadline"
          type="date"
          aria-required
          value={deadline}
          min={addDays(today, 1)}
          max={addDays(today, MAX_DAYS)}
          onChange={(e) => setDeadline(e.target.value)}
          className={INPUT}
        />
      </Field>
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
    </Dialog>
  );
}

function ReasonDialog({ lang, kind, trigger, pending, onClose, onConfirm }: {
  lang: Lang;
  kind: 'decline' | 'cancel';
  trigger: HTMLElement;
  pending: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<unknown>;
}) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const confirm = async () => {
    setError('');
    try {
      await onConfirm(reason.trim());
      onClose();
    } catch (err) {
      setError(errorMessage(err, lang));
    }
  };
  return (
    <Dialog
      title={kind === 'decline' ? t('Từ chối hợp đồng', 'Decline the contract') : t('Huỷ hợp đồng', 'Cancel the contract')}
      onClose={onClose}
      returnFocusTo={trigger}
      actions={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BTN.cancel}>
            {t('Quay lại', 'Back')}
          </button>
          <button type="button" disabled={!reason.trim() || pending} onClick={confirm} className={DIALOG_BTN.danger}>
            {kind === 'decline' ? t('Từ chối hợp đồng', 'Decline the contract') : t('Xác nhận huỷ', 'Confirm cancel')}
          </button>
        </>
      }
    >
      <Field id="contract-reason" label={t('Lý do', 'Reason')} required>
        <textarea id="contract-reason" aria-required value={reason} maxLength={500} rows={3} onChange={(e) => setReason(e.target.value)} className={INPUT} />
      </Field>
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
    </Dialog>
  );
}

// --- legal identity

function PartyFields({ lang, role, value, onChange, errors }: {
  lang: Lang;
  role: PartyRole;
  value: PartyInput;
  onChange: (p: PartyInput) => void;
  errors: Errors;
}) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const bg = value.background ?? [];
  const setBg = (next: BackgroundItem[]) => onChange({ ...value, background: next });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id="party-name" label={t('Tên pháp lý', 'Legal name')} error={errors.legal_name} required>
          <input id="party-name" aria-required value={value.legal_name} maxLength={200} onChange={(e) => onChange({ ...value, legal_name: e.target.value })} className={INPUT} />
        </Field>
        <Field id="party-address" label={t('Địa chỉ', 'Address')} error={errors.address} required>
          <input id="party-address" aria-required value={value.address} maxLength={300} onChange={(e) => onChange({ ...value, address: e.target.value })} className={INPUT} />
        </Field>
      </div>
      {role === 'freelancer' && (
        <div className="space-y-2">
          <p className="text-[11px] text-text-muted">
            {t('Thành phần có sẵn (thư viện, font, mã cũ…) bạn dùng trong sản phẩm, kèm giấy phép hoặc chủ sở hữu.', 'Background components (libraries, fonts, earlier code…) used in the work, with their licence or owner.')}
          </p>
          {bg.map((b, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
              <input aria-label={t(`Tên thành phần ${i + 1}`, `Component ${i + 1}`)} value={b.name} maxLength={120}
                onChange={(e) => setBg(bg.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={INPUT} />
              <input aria-label={t(`Giấy phép hoặc chủ sở hữu ${i + 1}`, `Licence or owner ${i + 1}`)} value={b.license_or_owner} maxLength={120}
                onChange={(e) => setBg(bg.map((x, j) => (j === i ? { ...x, license_or_owner: e.target.value } : x)))} className={INPUT} />
              <button type="button" onClick={() => setBg(bg.filter((_, j) => j !== i))} className={DIALOG_BTN.cancel}>
                {t(`Xoá thành phần ${i + 1}`, `Remove component ${i + 1}`)}
              </button>
            </div>
          ))}
          {errors.background && <p className={ERR}>{errors.background}</p>}
          {bg.length < 30 && (
            <button type="button" onClick={() => setBg([...bg, { name: '', license_or_owner: '' }])} className={DIALOG_BTN.cancel}>
              {t('Thêm thành phần có sẵn', 'Add a background component')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function partyOf(v: ContractView, role: PartyRole): PartyInput {
  const p = v.parties.find((x) => x.role === role);
  const base = { legal_name: p?.legal_name ?? '', address: p?.address ?? '' };
  return role === 'freelancer' ? { ...base, background: p?.background ?? [] } : base;
}

function PartyForm({ lang, v, onUnsaved }: { lang: Lang; v: ContractView; onUnsaved: (u: Unsaved) => void }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const { setParty } = useContractMutations();
  const [value, setValue] = useState(() => partyOf(v, 'freelancer'));
  const partyUnsaved = !samePartyInput(value, partyOf(v, 'freelancer'));
  useEffect(() => onUnsaved({ party: partyUnsaved, terms: false }), [partyUnsaved, onUnsaved]);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const save = async () => {
    const e = validateParty(value, 'freelancer', lang);
    setErrors(e);
    setError('');
    if (Object.keys(e).length) return;
    try {
      await setParty.mutateAsync({ id: v.contract.id, input: value });
    } catch (err) {
      const f = serverFields(err);
      if (f) setErrors(f);
      else setError(errorMessage(err, lang));
    }
  };
  return (
    <div className={CARD}>
      <h3 className={H3}>{t('Thông tin pháp lý của bạn', 'Your legal identity')}</h3>
      <RequiredNote lang={lang} />
      <p className="text-[11px] text-text-muted">
        {t('Đổi thông tin này tạo phiên bản hợp đồng mới; chữ ký trên phiên bản cũ hết hiệu lực.', 'Changing this makes a new contract version; signatures on the old one no longer count.')}
      </p>
      <PartyFields lang={lang} role="freelancer" value={value} onChange={setValue} errors={errors} />
      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      <button type="button" onClick={save} disabled={setParty.isPending} className={DIALOG_BTN.primary}>
        {t('Lưu thông tin', 'Save details')}
      </button>
    </div>
  );
}

// --- the client's editor

interface Row {
  title: string;
  /** digits, as MoneyInput keeps them */
  amount: string;
  due_date: string;
  review_days: number;
  max_revisions: number;
}

function Editor({ lang, v, onUnsaved, composing = false }: { lang: Lang; v: ContractView; onUnsaved: (u: Unsaved) => void; composing?: boolean }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const c = v.contract;
  const { update, setParty, send } = useContractMutations();
  const anonymous = useJob(c.job_id).data?.job.visibility === 'anonymous';
  const init = contractInputOf(v);
  // terms.milestones is the saved list; the rows below are what is being edited
  const [terms, setTerms] = useState<ContractInput>(init);
  const [rows, setRows] = useState<Row[]>(() => init.milestones.map(({ amount_vnd, ...m }) => ({ ...m, amount: String(amount_vnd) })));
  const [party, setPartyValue] = useState(() => partyOf(v, 'client'));
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState('');
  const busy = update.isPending || setParty.isPending || send.isPending;
  const set = (patch: Partial<typeof terms>) => setTerms({ ...terms, ...patch });
  const setRow = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () => setRows([...rows, { title: '', amount: '', due_date: rows[rows.length - 1]?.due_date ?? '', review_days: 5, max_revisions: 2 }]);
  // O1: one milestone is a single delivery; picking it with more asks before keeping milestone 1 only
  const [askSingle, setAskSingle] = useState(false);
  const input: ContractInput = { ...terms, milestones: rows.map(({ amount, ...r }) => ({ ...r, amount_vnd: Number(amount) || 0 })) };
  const partyUnsaved = !samePartyInput(party, partyOf(v, 'client'));
  const termsUnsaved = !sameContractInput(input, init);
  useEffect(() => onUnsaved({ party: partyUnsaved, terms: termsUnsaved }), [partyUnsaved, termsUnsaved, onUnsaved]);

  const save = async (sending: boolean) => {
    // the identity may wait while drafting, but signing needs it, so sending does too
    const withParty = sending || !!(party.legal_name.trim() || party.address.trim());
    const e = { ...validateContract(input, new Date(), lang), ...(withParty ? validateParty(party, 'client', lang) : {}) };
    setErrors(e);
    setError('');
    if (Object.keys(e).length) return;
    try {
      await update.mutateAsync({ id: c.id, input });
      if (withParty) await setParty.mutateAsync({ id: c.id, input: party });
      if (sending) await send.mutateAsync(c.id);
    } catch (err) {
      const f = serverFields(err);
      if (f) setErrors(f);
      else setError(errorMessage(err, lang));
    }
  };

  // every number of the editor is required (review days, revisions, license term, portfolio days); each has
  // quick picks that only fill the field in
  const num = (id: string, label: string, value: number, onChange: (n: number) => void, error: string | undefined,
    picks: { values: number[]; unit: [string, string]; ariaLabel: string }) => (
    <Field id={id} label={label} error={error} required className={compose.numericField}>
      <input id={id} type="number" inputMode="numeric" value={value} onChange={(e) => onChange(Number(e.target.value))} className={INPUT}
        aria-required aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} />
      <ChoiceChips ariaLabel={picks.ariaLabel} value={value} onPick={onChange}
        options={picks.values.map((n) => ({ value: n, label: `${n} ${t(...picks.unit)}` }))} />
    </Field>
  );

  return (
    <div className={composing ? compose.contents : ''}>
      <div className={compose.editor}>
      {!composing && <h3 className={H3}>{t('Soạn hợp đồng', 'Edit the contract')}</h3>}
      <RequiredNote lang={lang} />
      {c.status === 'sent' && (
        <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
          {t(
            'Sửa điều khoản sẽ đưa hợp đồng về nháp: chữ ký cũ hết hiệu lực và bạn phải gửi lại. Sửa thông tin pháp lý thì tạo phiên bản mới, hai bên ký lại.',
            'Editing the terms sends the contract back to draft: earlier signatures no longer count and you must send it again. Editing your identity makes a new version both sides sign again.',
          )}
        </p>
      )}
      {anonymous && (
        <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
          {t('Job này ẩn danh: khi ký hợp đồng, hai bên sẽ thấy tên và địa chỉ của nhau.', 'This job is anonymous: once you contract, both sides will see each other’s name and address.')}
        </p>
      )}

      <fieldset className={compose.panel}>
        <legend>{t('Milestone (1–5)', 'Milestones (1–5)')} <span aria-hidden="true">*</span></legend>
        <p className={compose.helper}>{t('Chia nhỏ công việc thành các milestone để theo dõi và nghiệm thu.', 'Break the work into milestones to track and review delivery.')}</p>
        <ChoiceChips
          ariaLabel={t('Cách bàn giao', 'How the work is delivered')}
          value={rows.length === 1 ? 'single' : 'milestones'}
          options={[
            { value: 'single', label: t('Bàn giao một lần', 'Single delivery') },
            { value: 'milestones', label: t('Theo milestone', 'By milestone') },
          ]}
          onPick={(m) => (m === 'single' ? rows.length > 1 && setAskSingle(true) : rows.length === 1 && addRow())}
        />
        {askSingle && (
          <Dialog
            title={t('Bàn giao một lần', 'Single delivery')}
            onClose={() => setAskSingle(false)}
            actions={
              <>
                <button type="button" onClick={() => setAskSingle(false)} className={DIALOG_BTN.cancel}>{t('Quay lại', 'Back')}</button>
                <button type="button" onClick={() => (setRows(rows.slice(0, 1)), setAskSingle(false))} className={DIALOG_BTN.danger}>{t('Chỉ giữ milestone 1', 'Keep milestone 1 only')}</button>
              </>
            }
          >
            <p className="text-xs text-slate-700 dark:text-slate-300">
              {t(`Bàn giao một lần chỉ có một milestone. Milestone 2–${rows.length} sẽ bị xoá khỏi bản nháp.`, `A single delivery has one milestone. Milestones 2–${rows.length} will be removed from the draft.`)}
            </p>
          </Dialog>
        )}
        {errors.milestones && <p className={ERR}>{errors.milestones}</p>}
        <div className={compose.milestoneList}>
        {rows.map((r, i) => {
          const k = (f: string) => `milestones.${i}.${f}`;
          const n = i + 1;
          return (
            <div key={i} className={compose.milestone}>
              <span className={compose.milestoneNumber} aria-hidden="true">{n}</span>
              <div className={compose.milestoneHeading}><h4>Milestone {n}</h4>
                <button type="button" disabled={rows.length <= 1} aria-label={t(`Xoá milestone ${n}`, `Remove milestone ${n}`)} onClick={() => setRows(rows.filter((_, j) => j !== i))} className={compose.removeMilestone}><Trash2 size={15} aria-hidden="true" />{t('Xoá milestone', 'Remove milestone')}</button>
              </div>
              <div className={compose.milestoneGrid}>
                <Field id={`ms-${i}-title`} label={t(`Tiêu đề milestone ${n}`, `Milestone ${n} title`)} error={errors[k('title')]} required>
                  <input id={`ms-${i}-title`} aria-required value={r.title} placeholder={t('Ví dụ: Thiết kế giao diện trang chủ', 'e.g. Design the homepage')} maxLength={120} onChange={(e) => setRow(i, { title: e.target.value })} className={INPUT}
                    aria-invalid={!!errors[k('title')]} />
                </Field>
                <Field id={`ms-${i}-amount`} label={t(`Giá trị (VND)`, `Amount (VND)`)} error={errors[k('amount_vnd')]} required>
                  <MoneyInput required value={r.amount} onChange={(d) => setRow(i, { amount: d })} ariaLabel={t(`Giá trị milestone ${n}`, `Milestone ${n} amount`)}
                    invalid={!!errors[k('amount_vnd')]} describedBy={errors[k('amount_vnd')] ? `ms-${i}-amount-err` : undefined} />
                </Field>
                <Field id={`ms-${i}-due`} label={t(`Hạn milestone ${n}`, `Milestone ${n} due date`)} error={errors[k('due_date')]} required>
                  <input id={`ms-${i}-due`} type="date" aria-required value={r.due_date} onChange={(e) => setRow(i, { due_date: e.target.value })} className={INPUT}
                    aria-invalid={!!errors[k('due_date')]} />
                </Field>
              <div className={compose.reviewFields}>
                {num(`ms-${i}-review`, t(`Ngày nghiệm thu milestone ${n}`, `Milestone ${n} review days`), r.review_days, (x) => setRow(i, { review_days: x }), errors[k('review_days')],
                  { values: PICKS.reviewDays, unit: ['ngày', 'days'], ariaLabel: t(`Chọn nhanh ngày nghiệm thu milestone ${n}`, `Quick pick: milestone ${n} review days`) })}
                {num(`ms-${i}-rev`, t(`Số lần sửa milestone ${n}`, `Milestone ${n} revisions`), r.max_revisions, (x) => setRow(i, { max_revisions: x }), errors[k('max_revisions')],
                  { values: PICKS.revisions, unit: ['lần', 'times'], ariaLabel: t(`Chọn nhanh số lần sửa milestone ${n}`, `Quick pick: milestone ${n} revisions`) })}
              </div>
              </div>
            </div>
          );
        })}
        </div>
        {rows.length < 5 && (
          <button type="button" className={compose.addMilestone} aria-label={t('Thêm milestone', 'Add a milestone')}
            onClick={addRow}>
            <PlusCircle size={23} aria-hidden="true" /><span>{t('Thêm milestone', 'Add a milestone')}<small>{t('Tối đa 5 milestone', 'Up to 5 milestones')}</small></span>
          </button>
        )}
      </fieldset>

      <fieldset className={compose.panel}>
        <legend>{t('Quyền với sản phẩm', 'Rights in the work')} <span aria-hidden="true">*</span></legend>
        <p className={compose.helper}>{t('Chọn cách thức sử dụng và sở hữu sản phẩm sau khi hoàn thành công việc.', 'Choose how the work may be used and owned after delivery.')}</p>
        <div className={compose.rightsChoices}>
          {RIGHTS.map(([kind, vn, en]) => (
            <label key={kind} className={compose.rightsChoice} data-selected={terms.rights_kind === kind}>
              <input type="radio" name="rights" checked={terms.rights_kind === kind} onChange={() => set({ rights_kind: kind })} className="mr-1.5" />
              {kind === 'assignment' ? <Crown size={19} aria-hidden="true" /> : kind === 'exclusive_license' ? <ShieldCheck size={19} aria-hidden="true" /> : <Users size={19} aria-hidden="true" />}
              <span><strong>{rightsLabel(kind, lang)}</strong><small>{lang === 'VN' ? vn : en}</small></span>
            </label>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {terms.rights_kind !== 'assignment' &&
            num('license-term', t('Thời hạn license (tháng)', 'License term (months)'), terms.license_term_months, (x) => set({ license_term_months: x }), errors.license_term_months,
              { values: PICKS.licenseMonths, unit: ['tháng', 'months'], ariaLabel: t('Chọn nhanh thời hạn license', 'Quick pick: license term') })}
          <Field id="territory" label={t('Lãnh thổ', 'Territory')} error={errors.territory} required>
            <input id="territory" aria-required value={terms.territory} maxLength={100} onChange={(e) => set({ territory: e.target.value })} className={INPUT} />
            <ChoiceChips ariaLabel={t('Chọn nhanh lãnh thổ', 'Quick pick: territory')} value={terms.territory} onPick={(x) => set({ territory: x })}
              options={TERRITORIES.map(([vn, en]) => ({ value: vn, label: t(vn, en) }))} />
          </Field>
          <Field id="field" label={t('Lĩnh vực', 'Field')} error={errors.field}>
            <input id="field" value={terms.field} maxLength={200} onChange={(e) => set({ field: e.target.value })} className={INPUT} />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Field id="portfolio" label="Portfolio">
            <select id="portfolio" value={terms.portfolio} onChange={(e) => set({ portfolio: e.target.value as Portfolio })} className={INPUT}>
              {(['none', 'after_days', 'allowed'] as const).map((p) => (
                <option key={p} value={p}>
                  {portfolioLabel(p, lang)}
                </option>
              ))}
            </select>
          </Field>
          {terms.portfolio === 'after_days' &&
            num('portfolio-days', t('Portfolio sau (ngày)', 'Portfolio after (days)'), terms.portfolio_days, (x) => set({ portfolio_days: x }), errors.portfolio_days,
              { values: PICKS.portfolioDays, unit: ['ngày', 'days'], ariaLabel: t('Chọn nhanh số ngày portfolio', 'Quick pick: portfolio days') })}
        </div>
      </fieldset>

      <fieldset className={compose.panel}>
        <legend>{t('Thông tin pháp lý của bạn', 'Your legal identity')}</legend>
        <PartyFields lang={lang} role="client" value={party} onChange={setPartyValue} errors={errors} />
      </fieldset>

      {error && (
        <p role="alert" className={ERR}>
          {error}
        </p>
      )}
      <div className={compose.footer}>
        <button type="button" disabled={busy} onClick={() => save(false)} className={c.status === 'draft' ? DIALOG_BTN.cancel : DIALOG_BTN.primary}>
          <Save size={17} aria-hidden="true" />
          {c.status === 'draft' ? t('Lưu nháp', 'Save draft') : t('Lưu thay đổi', 'Save changes')}
        </button>
        {c.status === 'draft' && (
          <button type="button" disabled={busy} onClick={() => save(true)} className={DIALOG_BTN.primary}>
            <Send size={17} aria-hidden="true" />
            {t('Gửi cho freelancer', 'Send to the freelancer')}
          </button>
        )}
      </div>
      </div>
      {composing && <ContractDraftPreview v={v} input={input} party={party} lang={lang} />}
    </div>
  );
}

// --- anchoring (spec D13): every chain event of the contract ends up in a Merkle root on Avalanche Fuji

function Anchoring({ lang, id }: { lang: Lang; id: string }) {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const events = useContractProof(id).data?.events ?? [];
  const anchored = events.filter((e) => e.anchor?.status === 'ANCHORED');
  const last = anchored[anchored.length - 1]?.anchor;
  return (
    <div className={CARD}>
      <h3 className={H3}>{t('Bằng chứng trên blockchain', 'On-chain proof')}</h3>
      {events.length === 0 ? (
        <p className="text-xs text-text-muted">{t('Chưa có sự kiện nào để neo.', 'Nothing to anchor yet.')}</p>
      ) : anchored.length < events.length ? (
        <p className="text-xs text-text-muted">
          {t(`Chưa neo hết: ${anchored.length}/${events.length} sự kiện. Prova neo theo lô định kỳ.`, `Not all anchored: ${anchored.length}/${events.length} events. Prova anchors in periodic batches.`)}
        </p>
      ) : (
        <p className="text-xs text-text-muted">
          {t('Đã neo lên Avalanche Fuji', 'Anchored on Avalanche Fuji')}
          {last?.explorer_url && (
            <>
              {' · '}
              <a href={last.explorer_url} target="_blank" rel="noreferrer" className="font-mono text-brand-cobalt hover:underline break-all">
                {last.tx_hash}
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );
}
