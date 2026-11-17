// Buyer and seller side of dispute-service (ADR-006): my cases, the thread,
// evidence, the seller's answer, offers, accepting or appealing a ruling.
// Staff actions live in ./disputes.
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './api';
import { downloadFrom } from './jobs';
import { sha256Hex } from './assets';
import { disputeKeys, type CaseStatus, type Evidence, type StaffCase } from './disputes';

export type PartyRole = 'buyer' | 'seller' | 'reporter' | string;

/** Steps a party sees, in order; a case jumps straight to the end when withdrawn or settled. */
export const PARTY_STEPS: { key: string; statuses: CaseStatus[]; vn: string; en: string }[] = [
  { key: 'seller', statuses: ['AWAITING_SELLER', 'NEGOTIATING'], vn: 'Người bán trả lời', en: 'Seller answers' },
  { key: 'review', statuses: ['ANALYZING', 'IN_REVIEW', 'AWAITING_INFO', 'AWAITING_APPROVAL'], vn: 'Xét xử', en: 'Review' },
  { key: 'appeal', statuses: ['APPEAL_WINDOW', 'APPEALED', 'IN_APPEAL_REVIEW'], vn: 'Hạn kháng nghị', en: 'Appeal window' },
  { key: 'closed', statuses: ['CLOSED', 'FINAL', 'WITHDRAWN', 'REJECTED', 'ENFORCED', 'CONFIRMED'], vn: 'Kết thúc', en: 'Closed' },
];
export const partyStep = (s: CaseStatus) => Math.max(0, PARTY_STEPS.findIndex((p) => p.statuses.includes(s)));

const CLOSED: CaseStatus[] = ['CLOSED', 'FINAL', 'WITHDRAWN', 'REJECTED', 'ENFORCED'];
export const isClosed = (s: CaseStatus) => CLOSED.includes(s);

/** What the viewer may do now; the server re-checks every call. */
export function partyActions(role: PartyRole, c: Pick<StaffCase, 'status'>, opts: { loserRole?: string; accepted?: boolean; appealed?: boolean } = {}) {
  const s = c.status;
  return {
    withdraw: role === 'buyer' && s === 'AWAITING_SELLER',
    sellerRespond: role === 'seller' && s === 'AWAITING_SELLER',
    offerResponse: role === 'buyer' && s === 'NEGOTIATING',
    acceptDecision: (role === 'buyer' || role === 'seller') && s === 'APPEAL_WINDOW' && !opts.accepted,
    appeal: (role === 'buyer' || role === 'seller') && s === 'APPEAL_WINDOW' && opts.loserRole === role && !opts.appealed,
    message: !isClosed(s),
    evidence: !isClosed(s),
  };
}

/** The side a ruling went against (it may appeal). */
export const loserOf = (outcome: string | undefined) =>
  outcome === 'favor_buyer' || outcome === 'confirm_violation' ? 'seller' : outcome === 'favor_seller' ? 'buyer' : undefined;

/** A moderator asked this party for more (AWAITING_INFO): their next message returns the case to review. */
export const askedForInfo = (role: string, c: Pick<StaffCase, 'status' | 'awaiting_party'>) =>
  c.status === 'AWAITING_INFO' && !!c.awaiting_party && c.awaiting_party === role;

/** Files the server serves: uploaded files and screenshots that passed the virus scan. */
export const canDownload = (e: Pick<Evidence, 'kind' | 'scan_status'>) => (e.kind === 'file' || e.kind === 'screenshot') && e.scan_status === 'clean';

/** Saves a piece of evidence (served as an attachment, never rendered inline; every read is logged server-side). */
export const downloadEvidence = (caseNo: string, e: Pick<Evidence, 'id' | 'filename'>) =>
  downloadFrom(`/cases/${caseNo}/evidence/${e.id}/content`, e.filename || 'evidence');

/** Seconds from the server's business clock to a deadline (the demo clock may run ahead of the browser). */
export function secondsLeft(deadline: string | undefined, serverNow: string | undefined, fetchedAt: number, nowMs = Date.now()): number | null {
  if (!deadline) return null;
  const base = serverNow ? new Date(serverNow).getTime() + (nowMs - fetchedAt) : nowMs;
  return Math.round((new Date(deadline).getTime() - base) / 1000);
}

/** `waitForCase`: the order is DISPUTED but escrow's event has not opened the case yet, so ask again every 3 s. */
export function useMyCases(orderId?: string, waitForCase = false) {
  return useQuery({
    queryKey: ['disputes', 'mine', orderId ?? ''],
    queryFn: () => api<{ cases: StaffCase[] | null }>(`/me/cases${orderId ? `?order_id=${orderId}` : ''}`).then((r) => r.cases ?? []),
    refetchInterval: (q) => (waitForCase && !q.state.data?.length ? 3000 : false),
  });
}

const SCAN_RETRY_MS = [2000, 4000, 8000];

/** Evidence the problem form takes (ADR-053); the server still sniffs the real type and scans every file. */
export const EVIDENCE_ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.mp4,.webm,.mov,.pdf,.txt,.log,.zip';
export const EVIDENCE_MAX_FILES = 10;
export const EVIDENCE_MAX_BYTES = 50 << 20;
const EVIDENCE_EXT = new Set(EVIDENCE_ACCEPT.split(',').map((e) => e.slice(1)));

/** Early check of picked files; null when they can all be sent. */
export function checkEvidenceFiles(files: File[]): 'too_many' | 'too_big' | 'type' | null {
  if (files.length > EVIDENCE_MAX_FILES) return 'too_many';
  if (files.some((f) => f.size > EVIDENCE_MAX_BYTES)) return 'too_big';
  const ext = (f: File) => (f.name.includes('.') ? f.name.split('.').pop()!.toLowerCase() : '');
  if (files.some((f) => !EVIDENCE_EXT.has(ext(f)))) return 'type';
  return null;
}

export type UploadStatus = 'waiting' | 'uploading' | 'done' | 'failed';

/** The open case of this kind on the order, if escrow's event has opened it yet. */
async function openCaseOf(orderId: string, kind: StaffCase['kind']): Promise<string | undefined> {
  const r = await api<{ cases: StaffCase[] | null }>(`/me/cases?order_id=${orderId}`);
  return (r.cases ?? []).find((c) => c.kind === kind && !isClosed(c.status))?.case_no;
}

/**
 * After a problem report: wait for the case escrow's event opens (every waitMs, `tries` times),
 * then upload the picked files one by one. Never throws: a file that could not be sent is
 * `failed` and the buyer adds it again on the case page. The report itself is already in.
 */
export async function uploadAfterOpen(
  orderId: string, kind: StaffCase['kind'], files: File[], onStatus: (i: number, s: UploadStatus) => void,
  opts: { findCase?: (orderId: string, kind: StaffCase['kind']) => Promise<string | undefined>; tries?: number; waitMs?: number;
    upload?: (caseNo: string, file: File) => Promise<unknown> } = {},
): Promise<{ caseNo?: string; failed: number }> {
  const { findCase = openCaseOf, tries = 20, waitMs = 1000, upload = uploadEvidenceFile } = opts;
  let caseNo: string | undefined;
  for (let i = 0; i < tries && !caseNo; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, waitMs));
    caseNo = await findCase(orderId, kind).catch(() => undefined);
  }
  if (!caseNo) {
    files.forEach((_, i) => onStatus(i, 'failed'));
    return { caseNo, failed: files.length };
  }
  let failed = 0;
  for (const [i, f] of files.entries()) {
    onStatus(i, 'uploading');
    try {
      await upload(caseNo, f);
      onStatus(i, 'done');
    } catch {
      failed++;
      onStatus(i, 'failed');
    }
  }
  return { caseNo, failed };
}

/** Declare → PUT bytes straight to storage → complete (virus scan; 503 retried). */
export async function uploadEvidenceFile(caseNo: string, file: File, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<Evidence> {
  const sha256 = await sha256Hex(file, 50 << 20);
  if (!sha256) throw new Error('Cannot hash this file in the browser');
  const kind = file.type.startsWith('image/') ? 'screenshot' : 'file';
  const plan = await api<{ evidence: Evidence; upload_url: string }>(`/cases/${caseNo}/evidence`, { body: { kind, filename: file.name, size: file.size, sha256 } });
  const put = await fetch(plan.upload_url, { method: 'PUT', body: file, credentials: 'omit' });
  if (!put.ok) throw new Error(`Upload failed (${put.status})`);
  for (let attempt = 0; ; attempt++) {
    try {
      return await api<Evidence>(`/cases/${caseNo}/evidence/${plan.evidence.id}/complete`, { method: 'POST' });
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 503) || attempt >= SCAN_RETRY_MS.length) throw err;
      await sleep(SCAN_RETRY_MS[attempt]);
    }
  }
}

export function usePartyActions(no: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: disputeKeys.all });
  const post = <T,>(path: string, body?: unknown) => api<T>(`/cases/${no}${path}`, body === undefined ? { method: 'POST' } : { body });
  return {
    message: useMutation({ mutationFn: (body: string) => post('/messages', { body }), onSuccess: done }),
    sellerRespond: useMutation({
      mutationFn: (v: { action: 'accept_refund' | 'offer' | 'contest'; message?: string; fix_due_at?: string }) => post('/seller-response', v),
      onSuccess: done,
    }),
    offerResponse: useMutation({ mutationFn: (v: { decision: 'accept' | 'reject'; message?: string }) => post('/offer-response', v), onSuccess: done }),
    withdraw: useMutation({ mutationFn: () => post('/withdraw'), onSuccess: done }),
    acceptDecision: useMutation({ mutationFn: () => post('/accept-decision'), onSuccess: done }),
    appeal: useMutation({ mutationFn: (v: { reason: string; evidence_ids: string[] }) => post('/appeals', v), onSuccess: done }),
    evidence: useMutation({
      mutationFn: (v: { kind: 'text'; text: string } | { kind: 'link'; url: string } | { kind: 'file'; file: File }) =>
        v.kind === 'file' ? uploadEvidenceFile(no, v.file) : post<{ evidence: Evidence }>('/evidence', v).then((r) => r.evidence),
      onSuccess: done,
    }),
  };
}
