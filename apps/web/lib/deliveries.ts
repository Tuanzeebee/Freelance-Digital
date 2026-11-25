'use client';
// Deliveries and acceptance of a contract's milestones (docs/planning/delivery-milestone, Phase 3).
// Shapes follow services/job-service/internal/usecase/delivery.go; the rules mirror validateDelivery and
// delivery_files.go there, with the same field keys, so a 400 from the server lands on the same input.
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import { checker, contractKeys, httpsLinkOk, type ContractView } from './contracts';
import { downloadFrom, uploadFile, type Attachment } from './jobs';
import type { MilestonePayment, Payee, PaymentState, RightsState } from './payments';

type Lang = 'VN' | 'EN';

export type MilestoneState = 'open' | 'in_review' | 'revision_requested' | 'accepted' | 'auto_accepted';
export type Decision = 'accepted' | 'revision_requested' | 'auto_accepted';

/** A delivery file: a job attachment placed on a milestone; delivery_id once it went into a submission. */
export interface DeliveryFile extends Attachment {
  milestone_seq?: number;
  delivery_id?: string;
  /** The object was purged at the end of retention (D13): 12 months after the contract closed. */
  expired?: boolean;
}

export interface DeliveryReview {
  decision: Decision;
  reason: string;
  at: string;
}

export interface Delivery {
  id: string;
  version: number;
  note: string;
  links: string[];
  at: string;
  /** SHA-256 of the submission's manifest (note, links, file hashes), hex. */
  manifest_hash: string;
  files: DeliveryFile[];
  review: DeliveryReview | null;
}

export interface MilestoneDelivery {
  seq: number;
  title: string;
  state: MilestoneState;
  revisions_used: number;
  max_revisions: number;
  /** In review only: 00:00 in Vietnam on the day after submission day + review days (D23). */
  review_due_at: string | null;
  /** The client may decide now. */
  review_open: boolean;
  /** In review past the deadline. */
  review_overdue: boolean;
  /** The first version came after the end of the due date (D11). */
  late: boolean;
  contract_ended: boolean;
  /** Newest first. */
  deliveries: Delivery[];
  /** Payment record (ADR-062 G6-G9); absent from an older job-service, read as unpaid. */
  payment?: PaymentState;
  payment_confirmed_at?: string | null;
  /** Oldest first. */
  payments?: MilestonePayment[];
  rights?: RightsState;
}

export interface DeliveriesView {
  /** The signed template has an auto-acceptance clause (none does today: contract-v1 has none). */
  auto_accept: boolean;
  milestones: MilestoneDelivery[];
  /** The freelancer's uploaded files not submitted yet; [] for everyone else. */
  pending_files: DeliveryFile[];
  /** Where the freelancer asks to be paid (ADR-062 G16); null when none, absent from an older job-service. */
  payee?: Payee | null;
}

// --- rules (mirror the server)

export const MAX_DELIVERY_NOTE = 2000;
export const MAX_DELIVERY_LINKS = 5;
export const MAX_DELIVERY_FILES = 10;
export const MAX_REVISION_REASON = 1000;
const MAX_FILE_BYTES = 50 << 20; // ATTACH_MAX_BYTES
/** go-imaging decodes images up to 5 MB and 4096 px a side (D26); a bigger one is rejected after upload. */
export const MAX_IMAGE_BYTES = 5 << 20;
/** The brief allowlist without .zip (D22); `accept` of the file input. */
export const DELIVERY_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.docx';

const ext = (name: string) => (/\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? '');
const isImage = (name: string) => ['.png', '.jpg', '.jpeg', '.webp'].includes(ext(name));

/** Why a picked file cannot be uploaded, or null. Checked before hashing, so nothing big is read for nothing. */
export function fileProblem(file: File, lang: Lang): string | null {
  const t = (vn: string, en: string) => (lang === 'VN' ? vn : en);
  const e = ext(file.name);
  if (e === '.zip') return t('Không nhận file .zip: hãy tải lên từng file, hoặc gửi link.', 'A .zip is not accepted: upload the files themselves, or send a link.');
  if (!DELIVERY_ACCEPT.split(',').includes(e)) return t('Chỉ nhận PDF, PNG, JPG, WebP hoặc DOCX; định dạng khác hãy gửi link.', 'Only PDF, PNG, JPG, WebP or DOCX; send a link for other formats.');
  if (file.size < 1 || file.size > MAX_FILE_BYTES) return t('File phải từ 1 byte đến 50 MB.', 'A file must be 1 byte to 50 MB.');
  if (isImage(file.name) && file.size > MAX_IMAGE_BYTES)
    return t('Ảnh tối đa 5 MB và 4096 px mỗi cạnh: hãy xuất PDF hoặc gửi link.', 'Images are at most 5 MB and 4096 px a side: export a PDF or send a link.');
  return null;
}

/** The host a link points to, shown next to it ("figma.com"); "" when it is not a URL. */
export function linkHost(l: string): string {
  try {
    return new URL(l).hostname;
  } catch {
    return '';
  }
}

export function validateDelivery(note: string, links: string[], fileIds: string[], lang: Lang): Record<string, string> {
  const { e, fail, signed } = checker(lang);
  signed('note', note, 1, MAX_DELIVERY_NOTE);
  if (links.length > MAX_DELIVERY_LINKS) fail('links', `Tối đa ${MAX_DELIVERY_LINKS} link`, `At most ${MAX_DELIVERY_LINKS} links`);
  links.forEach((l, i) => {
    if (!httpsLinkOk(l.trim())) fail(`links[${i}]`, 'Phải là link https có tên miền', 'Must be an https link with a host');
  });
  if (fileIds.length > MAX_DELIVERY_FILES) fail('file_ids', `Tối đa ${MAX_DELIVERY_FILES} file`, `At most ${MAX_DELIVERY_FILES} files`);
  if (links.length === 0 && fileIds.length === 0) fail('file_ids', 'Thêm ít nhất một file hoặc một link', 'Add at least one file or link');
  return e;
}

export function validateRevisionReason(reason: string, lang: Lang): Record<string, string> {
  const { e, signed } = checker(lang);
  signed('reason', reason, 1, MAX_REVISION_REASON);
  return e;
}

/** Where a delivery file is in its checks. */
export type FileStatus = 'scanning' | 'moderating' | 'ready' | 'rejected';

export function fileStatus(f: Pick<DeliveryFile, 'scan_status' | 'moderation'>): FileStatus {
  if (f.scan_status === 'rejected' || f.moderation === 'rejected') return 'rejected';
  if (f.scan_status !== 'clean') return 'scanning';
  if (f.moderation && f.moderation !== 'approved') return 'moderating'; // never passed on its own (D4)
  return 'ready';
}

export function fileStatusLabel(s: FileStatus, lang: Lang): string {
  const m: Record<FileStatus, [string, string]> = {
    scanning: ['Đang quét', 'Scanning'],
    moderating: ['Đang kiểm duyệt ảnh', 'Image under review'],
    ready: ['Sẵn sàng', 'Ready'],
    rejected: ['Bị từ chối', 'Rejected'],
  };
  return m[s][lang === 'VN' ? 0 : 1];
}

export function milestoneStateLabel(s: MilestoneState, lang: Lang): string {
  const m: Record<MilestoneState, [string, string]> = {
    open: ['Chưa nộp', 'Not delivered'],
    in_review: ['Chờ nghiệm thu', 'In review'],
    revision_requested: ['Yêu cầu sửa', 'Revision requested'],
    accepted: ['Đã nghiệm thu', 'Accepted'],
    auto_accepted: ['Tự nghiệm thu (hết hạn)', 'Auto-accepted (review period ended)'],
  };
  return m[s][lang === 'VN' ? 0 : 1];
}

/** Moderator download reasons (D6b); "other" needs a 1-200 character text. */
export const DOWNLOAD_REASONS: [code: string, vn: string, en: string][] = [
  ['dispute_review', 'Xem xét tranh chấp', 'Dispute review'],
  ['abuse_report', 'Báo cáo vi phạm', 'Abuse report'],
  ['legal_request', 'Yêu cầu pháp lý', 'Legal request'],
  ['other', 'Khác', 'Other'],
];

export function validateDownloadReason(code: string, text: string, lang: Lang): Record<string, string> {
  const { e, fail, signed } = checker(lang);
  if (!DOWNLOAD_REASONS.some(([c]) => c === code)) fail('reason_code', 'Chọn một lý do', 'Choose a reason');
  signed('reason_text', text, code === 'other' ? 1 : 0, 200);
  return e;
}

// --- server calls

const filesPath = (contractId: string, seq: number) => `/contracts/${contractId}/milestones/${seq}/files`;

/** Declare, PUT and complete one delivery file (the steps of uploadAttachment). */
export function uploadDeliveryFile(
  contractId: string,
  seq: number,
  file: File,
  onState: (f: Partial<DeliveryFile> & { progress?: number }) => void,
  sleep?: (ms: number) => Promise<void>,
): Promise<DeliveryFile> {
  return uploadFile<DeliveryFile>(filesPath(contractId, seq), file, onState, sleep);
}

/** Download a delivery file; a moderator passes the reason, which the server logs (D6b). */
export function downloadDeliveryFile(contractId: string, seq: number, f: DeliveryFile, reason?: { code: string; text: string }): Promise<void> {
  const q = reason ? `?reason_code=${encodeURIComponent(reason.code)}&reason_text=${encodeURIComponent(reason.text)}` : '';
  return downloadFrom(`${filesPath(contractId, seq)}/${f.id}/content${q}`, f.filename);
}

/** Every write refreshes the contract (the deliveries ride on its view) and the lists (completed). */
export function useDeliveryMutations(contractId: string) {
  const qc = useQueryClient();
  const onSettled = () => qc.invalidateQueries({ queryKey: contractKeys.all });
  return {
    removeFile: useMutation({
      mutationFn: (v: { seq: number; fileId: string }) => api<void>(`${filesPath(contractId, v.seq)}/${v.fileId}`, { method: 'DELETE' }),
      onSettled,
    }),
    deliver: useMutation({
      mutationFn: (v: { seq: number; note: string; links: string[]; fileIds: string[] }) =>
        api<ContractView>(`/contracts/${contractId}/milestones/${v.seq}/deliveries`, { body: { note: v.note, links: v.links, file_ids: v.fileIds } }),
      onSettled,
    }),
    accept: useMutation({
      mutationFn: (deliveryId: string) => api<ContractView>(`/contracts/${contractId}/deliveries/${deliveryId}/accept`, { method: 'POST' }),
      // completing the contract locks the board: ['boards'] is boardKeys.all
      onSettled: () => Promise.all([onSettled(), qc.invalidateQueries({ queryKey: ['boards'] })]),
    }),
    requestRevision: useMutation({
      mutationFn: (v: { deliveryId: string; reason: string }) =>
        api<ContractView>(`/contracts/${contractId}/deliveries/${v.deliveryId}/request-revision`, { body: { reason: v.reason } }),
      onSettled,
    }),
  };
}
