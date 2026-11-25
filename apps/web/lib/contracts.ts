'use client';
// Types, field rules and TanStack Query hooks for contracts (job-service, spec 2026-10-21-dot2).
// Shapes follow the server JSON; the rules mirror services/job-service/internal/usecase/contract.go,
// with the same field keys (milestones.0.amount_vnd), so a 400 from the server lands on the same input.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import type { DeliveriesView } from './deliveries';
import { ApiError } from './api';
import { formatVND } from './format';
import { addDays, jobKeys, vnToday } from './jobs';

type Lang = 'VN' | 'EN';

/** completed: every milestone accepted (delivery Phase 1); like terminated, the contract has ended. */
export type ContractStatus = 'draft' | 'sent' | 'signed' | 'declined' | 'cancelled' | 'terminated' | 'completed';
export type RightsKind = 'assignment' | 'exclusive_license' | 'non_exclusive_license';
export type Portfolio = 'none' | 'after_days' | 'allowed';
export type PartyRole = 'client' | 'freelancer';

export interface MilestoneInput {
  title: string;
  amount_vnd: number;
  /** YYYY-MM-DD */
  due_date: string;
  review_days: number;
  max_revisions: number;
}

export interface Milestone extends MilestoneInput {
  id: string;
  seq: number;
}

export interface ContractInput {
  rights_kind: RightsKind;
  license_term_months: number;
  territory: string;
  field: string;
  portfolio: Portfolio;
  portfolio_days: number;
  milestones: MilestoneInput[];
}

export interface BackgroundItem {
  name: string;
  license_or_owner: string;
}

export interface PartyInput {
  legal_name: string;
  address: string;
  /** Freelancer only. */
  background?: BackgroundItem[];
}

export interface ContractParty {
  role: PartyRole;
  account_id: string;
  legal_name: string;
  address: string;
  background: BackgroundItem[];
  updated_at: string;
}

export interface ContractSignature {
  contract_id: string;
  version: number;
  account_id: string;
  role: PartyRole;
  signed_at: string;
}

export interface Contract {
  id: string;
  job_id: string;
  proposal_id: string;
  client_id: string;
  freelancer_id: string;
  status: ContractStatus;
  version: number;
  template: string;
  rights_kind: RightsKind;
  license_term_months: number;
  territory: string;
  field: string;
  portfolio: Portfolio;
  portfolio_days: number;
  nda_version: number;
  decline_reason: string;
  cancel_reason: string;
  /** Who terminated a terminated contract, and the reason code; "" otherwise. */
  terminated_by: PartyRole | '';
  termination_reason: string;
  sent_at: string | null;
  signed_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** One version's terms as the server stored them (contract_versions.terms). */
export interface ContractTerms extends Omit<ContractInput, 'rights_kind' | 'portfolio'> {
  rights_kind: string;
  portfolio: string;
  parties: { role: PartyRole; legal_name: string; address: string; background: BackgroundItem[] | null }[] | null;
  nda: { version: number; hash: string } | null;
}

export interface ContractView {
  contract: Contract;
  contract_hash: string;
  milestones: Milestone[];
  parties: ContractParty[];
  /** Signatures on the current version only. */
  signatures: ContractSignature[];
  terms: ContractTerms;
  doc_text: string;
  nda: { version: number; hash: string } | null;
  previous: { version: number; terms: ContractTerms } | null;
  job_title: string;
  my_role: PartyRole | 'moderator';
  /** How a terminated contract ended; null for any other status. */
  termination: TerminationView | null;
  /** Start plans, progress updates and reminders of a signed or terminated contract; null otherwise. */
  progress: ProgressView | null;
  /** Deliveries and acceptance of a contract that was signed; null before signing. */
  deliveries: DeliveriesView | null;
}

/** The freelancer's progress on a signed contract (Đợt 3 C1–C7), newest first. */
export interface ProgressView {
  plans: StartPlan[];
  updates: ProgressUpdate[];
  reminders: ContractReminder[];
  /** The highest unanswered reminder level, 0–3; 2 and 3 show "Overdue". */
  level: number;
  /** The range a start date may take (today in Vietnam to the first milestone's due date). */
  start_min: string;
  start_max: string;
}

export interface StartPlan {
  start_date: string;
  note: string;
  at: string;
}

export interface ProgressUpdate {
  note: string;
  /** Information only: never moves a milestone. */
  expected_date: string | null;
  /** Up to 3 https links (O6, delivery Phase 4); [] or absent without. */
  links?: string[];
  at: string;
}

export type ReminderKind =
  | 'plan_missing'
  | 'start_due'
  | 'start_overdue'
  | 'start_final'
  | 'milestone_due_soon'
  | 'milestone_overdue'
  | 'review_due_soon'
  | 'review_overdue'
  | 'payment_due_soon'
  | 'payment_overdue';

export interface ContractReminder {
  kind: ReminderKind;
  level: number;
  /** 0 when no milestone is meant. */
  milestone_seq: number;
  at: string;
}

/** The termination of a contract and the other party's one reply (Đợt 3 B3–B5). */
export interface TerminationView {
  by_role: PartyRole;
  reason_code: string;
  explanation: string;
  at: string;
  response: { role: PartyRole; text: string; at: string } | null;
}

export interface ContractListItem {
  contract: Contract;
  job_title: string;
  my_role: PartyRole;
  /** Progress of the task board; null until the freelancer creates one. */
  board: { percent: number; overdue: number } | null;
  /** The current reminder level of a signed contract (0–3); 0 for any other status. */
  progress_level: number;
}

export interface ProofEvent {
  seq: number;
  kind: string;
  payload_hash: string;
  created_at: string;
  event_hash: string;
  anchor: { status: 'PENDING' | 'FAILED' | 'ANCHORED'; tx_hash?: string; explorer_url?: string; merkle_root: string } | null;
}

export interface ContractProof {
  subject_type: 'contract';
  subject_id: string;
  scheme: string;
  events: ProofEvent[];
}

/** Must be shown on every contract screen: [vi, en]. */
export const CONTRACT_NOTICES: [vn: string, en: string][] = [
  ['Bản demo: Prova chưa thu, giữ hay chi tiền cho hợp đồng này.', 'Demo: Prova does not collect, hold or pay out money for this contract.'],
  ['Mẫu hợp đồng chưa được luật sư xem.', 'The contract template has not been reviewed by a lawyer.'],
];

// --- field rules (D5)

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
const FORMAT = /\p{Cf}/u;
const runes = (s: string) => [...s.trim()].length;

function validDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === s;
}

/** Field rules shared with lib/deliveries.ts: the first message per field wins. */
export function checker(lang: Lang) {
  const e: Record<string, string> = {};
  const fail = (k: string, vn: string, en: string) => {
    e[k] ??= lang === 'VN' ? vn : en;
  };
  // text that goes into the signed document: no control or invisible formatting characters
  const signed = (k: string, v: string, lo: number, hi: number) => {
    const n = runes(v);
    if (CONTROL.test(v) || FORMAT.test(v)) fail(k, 'Chứa ký tự điều khiển hoặc ký tự định dạng ẩn', 'Contains control or invisible formatting characters');
    else if (n < lo) fail(k, 'Bắt buộc', 'Required');
    else if (n > hi) fail(k, `Tối đa ${hi} ký tự`, `At most ${hi} characters`);
  };
  const range = (k: string, v: number, lo: number, hi: number) => {
    if (!Number.isInteger(v) || v < lo || v > hi) fail(k, `Từ ${lo.toLocaleString('vi-VN')} đến ${hi.toLocaleString('vi-VN')}`, `Must be ${lo} to ${hi}`);
  };
  return { e, fail, signed, range };
}

export function validateContract(c: ContractInput, now: Date, lang: Lang): Record<string, string> {
  const { e, fail, signed, range } = checker(lang);
  if (c.rights_kind !== 'assignment') range('license_term_months', c.license_term_months, 1, 120);
  signed('territory', c.territory, 1, 100);
  signed('field', c.field, 0, 200);
  if (c.portfolio === 'after_days') range('portfolio_days', c.portfolio_days, 1, 365);
  if (c.milestones.length < 1 || c.milestones.length > 5) fail('milestones', 'Từ 1 đến 5 milestone', '1 to 5 milestones');
  const today = vnToday(now);
  const last = addDays(today, 730);
  let prev = '';
  c.milestones.forEach((m, i) => {
    const k = (f: string) => `milestones.${i}.${f}`;
    signed(k('title'), m.title, 1, 120);
    range(k('amount_vnd'), m.amount_vnd, 100_000, 2_000_000_000);
    if (!validDate(m.due_date)) fail(k('due_date'), 'Ngày không hợp lệ', 'Not a valid date');
    else if (m.due_date < today || m.due_date > last) fail(k('due_date'), 'Từ hôm nay đến 730 ngày tới', 'From today to 730 days ahead');
    else if (m.due_date < prev) fail(k('due_date'), 'Không được sớm hơn milestone trước', 'Must not be before the previous milestone');
    else prev = m.due_date;
    range(k('review_days'), m.review_days, 3, 14);
    range(k('max_revisions'), m.max_revisions, 0, 3);
  });
  return e;
}

export function validateParty(p: PartyInput, role: PartyRole, lang: Lang): Record<string, string> {
  const { e, fail, signed } = checker(lang);
  signed('legal_name', p.legal_name, 1, 200);
  signed('address', p.address, 1, 300);
  const bg = p.background ?? [];
  if (role !== 'freelancer' && bg.length > 0) fail('background', 'Chỉ freelancer khai thành phần có sẵn', 'Only the freelancer lists background components');
  else if (bg.length > 30) fail('background', 'Tối đa 30 mục', 'At most 30 items');
  else bg.forEach((b) => (signed('background', b.name, 1, 120), signed('background', b.license_or_owner, 1, 120)));
  return e;
}

/** The terms of a view as the editor sends them back. */
/** Whether a legal identity form holds exactly what is saved (spec Đợt 3 A4); no background equals an empty one. */
export function samePartyInput(a: PartyInput, b: PartyInput): boolean {
  const bgA = a.background ?? [];
  const bgB = b.background ?? [];
  return (
    a.legal_name === b.legal_name &&
    a.address === b.address &&
    bgA.length === bgB.length &&
    bgA.every((x, i) => x.name === bgB[i].name && x.license_or_owner === bgB[i].license_or_owner)
  );
}

/** Whether the editor's terms are exactly the saved ones, milestones in order. */
export function sameContractInput(a: ContractInput, b: ContractInput): boolean {
  const scalars = ['rights_kind', 'license_term_months', 'territory', 'field', 'portfolio', 'portfolio_days'] as const;
  const fields = ['title', 'amount_vnd', 'due_date', 'review_days', 'max_revisions'] as const;
  return (
    scalars.every((k) => a[k] === b[k]) &&
    a.milestones.length === b.milestones.length &&
    a.milestones.every((m, i) => fields.every((k) => m[k] === b.milestones[i][k]))
  );
}

export function contractInputOf(v: ContractView): ContractInput {
  const c = v.contract;
  return {
    rights_kind: c.rights_kind,
    license_term_months: c.license_term_months,
    territory: c.territory,
    field: c.field,
    portfolio: c.portfolio,
    portfolio_days: c.portfolio_days,
    milestones: v.milestones.map(({ title, amount_vnd, due_date, review_days, max_revisions }) => ({ title, amount_vnd, due_date, review_days, max_revisions })),
  };
}

// --- what changed between two versions

export interface TermChange {
  field: string;
  before: string;
  after: string;
}

const MILESTONE_FIELDS = ['title', 'amount_vnd', 'due_date', 'review_days', 'max_revisions'] as const;

function milestoneText(m: MilestoneInput): string {
  return `${m.title} · ${formatVND(m.amount_vnd)} · ${m.due_date}`;
}

/** Each term that differs between prev and cur, in document order. */
export function termsChanges(prev: ContractTerms, cur: ContractTerms, lang: Lang): TermChange[] {
  const out: TermChange[] = [];
  const push = (field: string, a: unknown, b: unknown, show: (v: unknown) => string = (v) => (v === '' || v == null ? '—' : String(v))) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ field, before: show(a), after: show(b) });
  };
  push('rights_kind', prev.rights_kind, cur.rights_kind, (v) => rightsLabel(String(v), lang));
  push('license_term_months', prev.license_term_months || '', cur.license_term_months || '');
  push('territory', prev.territory, cur.territory);
  push('field', prev.field, cur.field);
  push('portfolio', prev.portfolio, cur.portfolio, (v) => portfolioLabel(String(v), lang));
  push('portfolio_days', prev.portfolio_days || '', cur.portfolio_days || '');
  const a = prev.milestones ?? [];
  const b = cur.milestones ?? [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (!a[i] || !b[i]) {
      out.push({ field: `milestones.${i}`, before: a[i] ? milestoneText(a[i]) : '—', after: b[i] ? milestoneText(b[i]) : '—' });
      continue;
    }
    for (const f of MILESTONE_FIELDS) push(`milestones.${i}.${f}`, a[i][f], b[i][f], f === 'amount_vnd' ? (v) => formatVND(Number(v)) : undefined);
  }
  for (const role of ['client', 'freelancer'] as const) {
    const p = (prev.parties ?? []).find((x) => x.role === role);
    const q = (cur.parties ?? []).find((x) => x.role === role);
    push(`parties.${role}.legal_name`, p?.legal_name ?? '', q?.legal_name ?? '');
    push(`parties.${role}.address`, p?.address ?? '', q?.address ?? '');
    push(`parties.${role}.background`, p?.background ?? [], q?.background ?? [], (v) =>
      (v as BackgroundItem[]).map((x) => `${x.name} (${x.license_or_owner})`).join(', ') || '—',
    );
  }
  push('nda', prev.nda, cur.nda, (v) => {
    const n = v as ContractTerms['nda'];
    return n ? `${lang === 'VN' ? 'phiên bản' : 'version'} ${n.version}` : '—';
  });
  return out;
}

const LABELS: Record<string, [string, string]> = {
  rights_kind: ['Quyền', 'Rights'],
  license_term_months: ['Thời hạn license (tháng)', 'License term (months)'],
  territory: ['Lãnh thổ', 'Territory'],
  field: ['Lĩnh vực', 'Field'],
  portfolio: ['Portfolio', 'Portfolio'],
  portfolio_days: ['Portfolio sau (ngày)', 'Portfolio after (days)'],
  title: ['tiêu đề', 'title'],
  amount_vnd: ['giá trị', 'amount'],
  due_date: ['hạn', 'due date'],
  review_days: ['ngày nghiệm thu', 'review days'],
  max_revisions: ['số lần sửa', 'revisions'],
  legal_name: ['tên pháp lý', 'legal name'],
  address: ['địa chỉ', 'address'],
  background: ['thành phần có sẵn', 'background components'],
  nda: ['NDA áp dụng', 'NDA'],
};

export function termLabel(field: string, lang: Lang): string {
  const pick = (k: string) => (LABELS[k] ? LABELS[k][lang === 'VN' ? 0 : 1] : k);
  const parts = field.split('.');
  if (parts[0] === 'milestones') {
    const head = `Milestone ${Number(parts[1]) + 1}`;
    return parts[2] ? `${head}: ${pick(parts[2])}` : head;
  }
  if (parts[0] === 'parties') return `${parts[1] === 'client' ? 'Client' : 'Freelancer'}: ${pick(parts[2])}`;
  return pick(field);
}

export function rightsLabel(kind: string, lang: Lang): string {
  const m: Record<string, [string, string]> = {
    assignment: ['Chuyển nhượng quyền tài sản', 'Assignment of economic rights'],
    exclusive_license: ['License độc quyền', 'Exclusive license'],
    non_exclusive_license: ['License không độc quyền', 'Non-exclusive license'],
  };
  return m[kind] ? m[kind][lang === 'VN' ? 0 : 1] : kind || '—';
}

export function portfolioLabel(p: string, lang: Lang): string {
  const m: Record<string, [string, string]> = {
    none: ['Không được đưa vào portfolio', 'No portfolio use'],
    after_days: ['Được đưa vào sau một số ngày', 'Allowed after some days'],
    allowed: ['Được đưa vào portfolio', 'Portfolio use allowed'],
  };
  return m[p] ? m[p][lang === 'VN' ? 0 : 1] : p || '—';
}

export function contractStatusLabel(s: ContractStatus, lang: Lang): string {
  const m: Record<ContractStatus, [string, string]> = {
    draft: ['Nháp', 'Draft'],
    sent: ['Chờ ký', 'Awaiting signatures'],
    signed: ['Đã ký', 'Signed'],
    declined: ['Bị từ chối', 'Declined'],
    cancelled: ['Đã huỷ', 'Cancelled'],
    terminated: ['Đã chấm dứt', 'Terminated'],
    completed: ['Hoàn tất', 'Completed'],
  };
  return m[s][lang === 'VN' ? 0 : 1];
}

// --- terminating a signed contract (Đợt 3 B4, B12; mirrors services/job-service/internal/usecase/termination.go)

export const MAX_TERMINATION_TEXT = 500;

export interface TerminationReason {
  code: string;
  label: [vn: string, en: string];
  /** Filled into an empty explanation when the reason is picked (A9). */
  sample: [vn: string, en: string];
  roles: PartyRole[];
}

const BOTH: PartyRole[] = ['client', 'freelancer'];

/** In the order the form lists them; late and quality are the client's only. */
export const TERMINATION_REASONS: TerminationReason[] = [
  {
    code: 'personal',
    label: ['Lý do cá nhân / quá tải', 'Personal reasons / overloaded'],
    sample: ['Vì lý do cá nhân, tôi không thể tiếp tục thực hiện hợp đồng này.', 'For personal reasons I cannot continue with this contract.'],
    roles: BOTH,
  },
  {
    code: 'out_of_scope',
    label: ['Yêu cầu ngoài phạm vi', 'Requests outside the scope'],
    sample: ['Các yêu cầu mới nằm ngoài phạm vi đã thoả thuận trong hợp đồng.', 'The new requests are outside the scope agreed in the contract.'],
    roles: BOTH,
  },
  {
    code: 'unreachable',
    label: ['Không liên lạc được bên kia', 'Cannot reach the other party'],
    sample: ['Tôi đã nhiều lần liên lạc nhưng không nhận được phản hồi từ bên kia.', 'I tried to reach the other party several times without an answer.'],
    roles: BOTH,
  },
  {
    code: 'late',
    label: ['Freelancer không bắt đầu hoặc trễ hạn', 'The freelancer did not start or is late'],
    sample: ['Freelancer chưa bắt đầu hoặc đã trễ hạn so với kế hoạch đã thoả thuận.', 'The freelancer has not started or is late against the agreed plan.'],
    roles: ['client'],
  },
  {
    code: 'quality',
    label: ['Chất lượng không đạt tiêu chí', 'Quality does not meet the criteria'],
    sample: ['Sản phẩm bàn giao chưa đạt tiêu chí nghiệm thu đã thoả thuận.', 'The delivered work does not meet the agreed acceptance criteria.'],
    roles: ['client'],
  },
  {
    code: 'other',
    label: ['Khác', 'Other'],
    sample: ['Tôi cần chấm dứt hợp đồng vì lý do sau:', 'I need to end the contract for this reason:'],
    roles: BOTH,
  },
];

/** The reasons a party may give. */
export function reasonsFor(role: PartyRole): TerminationReason[] {
  return TERMINATION_REASONS.filter((r) => r.roles.includes(role));
}

export function terminationReasonLabel(code: string, lang: Lang): string {
  const r = TERMINATION_REASONS.find((x) => x.code === code);
  return r ? r.label[lang === 'VN' ? 0 : 1] : code;
}

/** The explanation after picking `code`: the reason's sample when nothing was typed yet, else unchanged. */
export function withSample(explanation: string, code: string, lang: Lang): string {
  if (explanation.trim() !== '') return explanation;
  const r = TERMINATION_REASONS.find((x) => x.code === code);
  return r ? r.sample[lang === 'VN' ? 0 : 1] : explanation;
}

export function validateTermination(role: PartyRole, code: string, explanation: string, lang: Lang): Record<string, string> {
  const { e, fail, signed } = checker(lang);
  if (!reasonsFor(role).some((r) => r.code === code)) fail('reason_code', 'Chọn một lý do', 'Choose a reason');
  signed('explanation', explanation, 1, MAX_TERMINATION_TEXT);
  return e;
}

/** The other party's one reply to a termination: 1 to 500 characters, as the server checks it. */
export function validateTerminationReply(text: string, lang: Lang): Record<string, string> {
  const { e, signed } = checker(lang);
  signed('text', text, 1, MAX_TERMINATION_TEXT);
  return e;
}

// --- start plan, progress updates and reminders (Đợt 3 C1–C7; mirrors services/job-service/internal/usecase/progress.go)

export const MAX_PROGRESS_NOTE = 500;
/** A progress update carries at most this many links (O6). */
export const MAX_PROGRESS_LINKS = 3;
const MAX_LINK = 500;

/** A link a party may attach: https with a host, no user:password, at most 500 characters. Never fetched (D19). */
export function httpsLinkOk(l: string): boolean {
  if (!l || l.length > MAX_LINK) return false;
  try {
    const u = new URL(l);
    return u.protocol === 'https:' && u.hostname !== '' && !u.username && !u.password;
  } catch {
    return false;
  }
}
const MAX_EXPECTED_DAYS = 365;

export interface StartChip {
  key: 'today' | 'tomorrow' | 'next_monday';
  date: string;
  /** Outside [start_min, start_max]: the chip is off. */
  disabled: boolean;
}

/**
 * Today, tomorrow and next Monday on the calendar in Vietnam (a Monday points to the one after). On a Sunday
 * tomorrow is that Monday, so there is no third chip for the same day.
 */
export function startPlanChips(now: Date, min: string, max: string): StartChip[] {
  const today = vnToday(now);
  const [y, m, d] = today.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const chip = (key: StartChip['key'], date: string): StartChip => ({ key, date, disabled: date < min || date > max });
  const chips = [chip('today', today), chip('tomorrow', addDays(today, 1))];
  return weekday === 0 ? chips : [...chips, chip('next_monday', addDays(today, (8 - weekday) % 7 || 7))];
}

export function startChipLabel(key: StartChip['key'], lang: Lang): string {
  const m = { today: ['Hôm nay', 'Today'], tomorrow: ['Ngày mai', 'Tomorrow'], next_monday: ['Thứ Hai tới', 'Next Monday'] } as const;
  return m[key][lang === 'VN' ? 0 : 1];
}

/** The start date the form opens on: tomorrow, else the first chip still allowed, else the first allowed day. */
export function defaultStartDate(chips: StartChip[], min: string): string {
  const tomorrow = chips.find((c) => c.key === 'tomorrow' && !c.disabled);
  return (tomorrow ?? chips.find((c) => !c.disabled))?.date ?? min;
}

export interface ProgressChip {
  code: 'on_track' | 'late' | 'needs_client';
  label: [vn: string, en: string];
  /** Put into an empty note when picked. */
  text: [vn: string, en: string];
  /** "Late" shows the expected date, filled with today + this many days. */
  expectedDays?: number;
}

export const PROGRESS_CHIPS: ProgressChip[] = [
  { code: 'on_track', label: ['Đúng tiến độ', 'On track'], text: ['Công việc đang đúng tiến độ.', 'The work is on track.'] },
  {
    code: 'late',
    label: ['Chậm 1–2 ngày', '1–2 days late'],
    text: ['Công việc chậm khoảng 1–2 ngày so với kế hoạch.', 'The work is about 1–2 days behind the plan.'],
    expectedDays: 2,
  },
  {
    code: 'needs_client',
    label: ['Cần client phản hồi', 'Waiting on the client'],
    text: ['Tôi cần client phản hồi để tiếp tục.', 'I need an answer from the client to go on.'],
  },
];

/** The note after picking `chip`: its sentence when nothing was typed yet, else unchanged. */
export function withChipText(note: string, chip: ProgressChip, lang: Lang): string {
  return note.trim() === '' ? chip.text[lang === 'VN' ? 0 : 1] : note;
}

export function validateStartPlan(date: string, note: string, min: string, max: string, lang: Lang): Record<string, string> {
  const { e, fail, signed } = checker(lang);
  if (!validDate(date) || date < min || date > max) fail('start_date', `Chọn ngày từ ${min} đến ${max}`, `Choose a day from ${min} to ${max}`);
  signed('note', note, 0, MAX_PROGRESS_NOTE);
  return e;
}

export function validateProgress(note: string, expected: string | null, today: string, lang: Lang, links: string[] = []): Record<string, string> {
  const { e, fail, signed } = checker(lang);
  signed('note', note, 1, MAX_PROGRESS_NOTE);
  if (links.length > MAX_PROGRESS_LINKS) fail('links', `Tối đa ${MAX_PROGRESS_LINKS} link`, `At most ${MAX_PROGRESS_LINKS} links`);
  links.forEach((l, i) => {
    if (!httpsLinkOk(l)) fail(`links[${i}]`, 'Phải là link https có tên miền', 'Must be an https link with a host');
  });
  if (expected !== null && (!validDate(expected) || expected < today || expected > addDays(today, MAX_EXPECTED_DAYS))) {
    fail('expected_date', 'Chọn ngày từ hôm nay tới một năm nữa', 'Choose a day from today to a year from now');
  }
  return e;
}

/** One line for a reminder in the progress panel. */
export function reminderText(r: Pick<ContractReminder, 'kind' | 'level' | 'milestone_seq'>, lang: Lang): string {
  const n = r.milestone_seq;
  const m: Record<ReminderKind, [string, string]> = {
    plan_missing: ['Chưa xác nhận ngày bắt đầu', 'No start day confirmed yet'],
    start_due: ['Đã tới ngày bắt đầu mà chưa có cập nhật', 'The start day came with no update'],
    start_overdue: ['Quá ngày bắt đầu mà chưa có cập nhật', 'Past the start day with no update'],
    start_final: ['Vẫn chưa phản hồi sau cảnh báo', 'Still no response after the warning'],
    milestone_due_soon: [`Milestone ${n} sắp đến hạn`, `Milestone ${n} is due soon`],
    milestone_overdue: [`Milestone ${n} đã quá hạn`, `Milestone ${n} is overdue`],
    review_due_soon: [`Milestone ${n} sắp hết hạn nghiệm thu`, `Milestone ${n}: the review period ends soon`],
    review_overdue: [`Milestone ${n} đã quá hạn nghiệm thu`, `Milestone ${n}: past the review period`],
    payment_due_soon: [`Milestone ${n} sắp đến hạn thanh toán`, `Milestone ${n}: payment due soon`],
    payment_overdue: [`Milestone ${n} quá hạn thanh toán`, `Milestone ${n}: payment overdue`],
  };
  const [vn, en] = m[r.kind] ?? [r.kind, r.kind];
  return lang === 'VN' ? `${vn} (cấp ${r.level})` : `${en} (level ${r.level})`;
}

/** The badge of a reminder level: "Overdue" at 2 and 3 (C7), nothing below. */
export function progressLevelLabel(level: number, lang: Lang): string | null {
  return level >= 2 ? (lang === 'VN' ? 'Quá hạn' : 'Overdue') : null;
}

// --- queries and mutations

export const contractKeys = {
  all: ['contracts'] as const,
  detail: (id: string) => ['contracts', 'detail', id] as const,
  mine: (role: PartyRole) => ['contracts', 'mine', role] as const,
  job: (jobId: string) => ['contracts', 'job', jobId] as const,
  proof: (id: string) => ['contracts', 'proof', id] as const,
};

export function useContract(id?: string) {
  return useQuery({ queryKey: contractKeys.detail(id ?? ''), enabled: !!id, queryFn: () => api<ContractView>(`/contracts/${id}`) });
}

export function useMyContracts(role: PartyRole) {
  return useQuery({
    queryKey: contractKeys.mine(role),
    queryFn: () => api<{ items: ContractListItem[] }>(`/me/contracts?role=${role}`).then((r) => r.items ?? []),
  });
}

export function useJobContracts(jobId?: string) {
  return useQuery({
    queryKey: contractKeys.job(jobId ?? ''),
    enabled: !!jobId,
    queryFn: () => api<{ items: Contract[] }>(`/jobs/${jobId}/contracts`).then((r) => r.items ?? []),
  });
}

export function useContractProof(id?: string) {
  return useQuery({ queryKey: contractKeys.proof(id ?? ''), enabled: !!id, queryFn: () => api<ContractProof>(`/contracts/${id}/proof`) });
}

/** Every write refreshes the contract caches and the jobs (signing closes the job as hired). */
export function useContractMutations() {
  const qc = useQueryClient();
  const onSuccess = () => Promise.all([qc.invalidateQueries({ queryKey: contractKeys.all }), qc.invalidateQueries({ queryKey: jobKeys.all })]);
  return {
    // copyFrom starts a replacement draft from the job's terminated contract (Đợt 3 B11)
    create: useMutation({
      mutationFn: (v: { jobId: string; proposalId: string; copyFrom?: { contractId: string; milestoneSeqs: number[] } }) =>
        api<ContractView>(`/jobs/${v.jobId}/contracts`, {
          body: {
            proposal_id: v.proposalId,
            ...(v.copyFrom && { copy_from: { contract_id: v.copyFrom.contractId, milestone_seqs: v.copyFrom.milestoneSeqs } }),
          },
        }),
      onSuccess,
    }),
    update: useMutation({
      mutationFn: (v: { id: string; input: ContractInput }) => api<ContractView>(`/contracts/${v.id}`, { method: 'PUT', body: v.input }),
      onSuccess,
    }),
    setParty: useMutation({
      mutationFn: (v: { id: string; input: PartyInput }) => api<ContractView>(`/contracts/${v.id}/party`, { method: 'PUT', body: v.input }),
      onSuccess,
    }),
    send: useMutation({ mutationFn: (id: string) => api<ContractView>(`/contracts/${id}/send`, { method: 'POST' }), onSuccess }),
    // version and hash are the ones on screen; a newer version is 409 CONTRACT_CHANGED
    sign: useMutation({
      mutationFn: (v: { id: string; version: number; hash: string }) =>
        api<ContractView>(`/contracts/${v.id}/sign`, { body: { version: v.version, contract_hash: v.hash } }),
      onSuccess,
    }),
    decline: useMutation({
      mutationFn: (v: { id: string; reason: string }) => api<ContractView>(`/contracts/${v.id}/decline`, { body: { reason: v.reason } }),
      onSuccess,
    }),
    cancel: useMutation({
      mutationFn: (v: { id: string; reason: string }) => api<ContractView>(`/contracts/${v.id}/cancel`, { body: { reason: v.reason } }),
      onSuccess,
    }),
    // terminating locks the task board too: ['boards'] is boardKeys.all (boards.ts imports this file)
    // 409 CONTRACT_COMPLETED: overdue deliveries were accepted first and that completed the contract (D2c);
    // nothing was terminated, but the contract changed, so it is read again
    terminate: useMutation({
      mutationFn: (v: { id: string; reasonCode: string; explanation: string }) =>
        api<ContractView>(`/contracts/${v.id}/terminate`, { body: { reason_code: v.reasonCode, explanation: v.explanation } }),
      onSuccess: () => Promise.all([onSuccess(), qc.invalidateQueries({ queryKey: ['boards'] })]),
      onError: (err) => {
        if (err instanceof ApiError && err.code === 'CONTRACT_COMPLETED') void Promise.all([onSuccess(), qc.invalidateQueries({ queryKey: ['boards'] })]);
      },
    }),
    respond: useMutation({
      mutationFn: (v: { id: string; text: string }) => api<ContractView>(`/contracts/${v.id}/termination-response`, { body: { text: v.text } }),
      onSuccess,
    }),
    startPlan: useMutation({
      mutationFn: (v: { id: string; startDate: string; note: string }) =>
        api<ContractView>(`/contracts/${v.id}/start-plan`, { body: { start_date: v.startDate, note: v.note } }),
      onSuccess,
    }),
    progress: useMutation({
      mutationFn: (v: { id: string; note: string; expectedDate: string | null; links?: string[] }) =>
        api<ContractView>(`/contracts/${v.id}/progress`, {
          body: { note: v.note, ...(v.expectedDate && { expected_date: v.expectedDate }), ...(v.links?.length && { links: v.links }) },
        }),
      onSuccess,
    }),
  };
}
