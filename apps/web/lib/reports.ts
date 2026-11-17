// Violation reports (ADR-006 Phase 5, dispute-service).
import { api, ApiError } from '@/lib/api';

/** What POST /reports/verify-email returns once a guest's report is triaged. */
export interface ReportReceipt {
  report_id: string;
  status: 'received' | 'awaiting_email_confirmation';
  case_no?: string;
}

/** Claim types dispute-service accepts (violation_usecase.go claimTypes). */
export const CLAIM_TYPES = ['copyright', 'trademark', 'malware', 'illegal_content', 'fraud', 'other'] as const;
export type ClaimType = (typeof CLAIM_TYPES)[number];

export const CLAIM_LABEL: Record<ClaimType, [string, string]> = {
  copyright: ['Vi phạm bản quyền', 'Copyright infringement'],
  trademark: ['Vi phạm nhãn hiệu', 'Trademark infringement'],
  malware: ['Chứa mã độc', 'Contains malware'],
  illegal_content: ['Nội dung bất hợp pháp', 'Illegal content'],
  fraud: ['Lừa đảo, mô tả sai sự thật', 'Fraud or a false description'],
  other: ['Khác', 'Other'],
};

/** A claim type's label; an unknown value (newer server) shows as is. */
export const claimLabel = (lang: 'VN' | 'EN', c: string) => {
  const l = CLAIM_LABEL[c as ClaimType];
  return l ? (lang === 'VN' ? l[0] : l[1]) : c;
};

/** Server bounds (violation_usecase.go cleanStatement, report_usecase.go cleanOriginalURL). */
export const STATEMENT_MIN = 30;
export const STATEMENT_MAX = 5000;
export const URL_MAX = 2000;

export interface ReportInput {
  claim_type: ClaimType;
  is_rights_holder: boolean;
  original_url: string;
  statement: string;
  good_faith_ack: boolean;
  /** Guests only: where the one-time confirmation link goes. */
  email?: string;
}

/** What is wrong with a draft before it is sent, or null when the server would accept its shape. */
export type ReportDraftError = 'statement' | 'url' | 'email' | 'good_faith';

export function checkReport(r: ReportInput, guest: boolean): ReportDraftError | null {
  const n = [...r.statement.trim()].length; // runes, as the server counts
  if (n < STATEMENT_MIN || n > STATEMENT_MAX) return 'statement';
  const url = r.original_url.trim();
  if (url) {
    try {
      const u = new URL(url);
      if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.host || url.length > URL_MAX) return 'url';
    } catch {
      return 'url';
    }
  }
  if (guest && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((r.email ?? '').trim())) return 'email';
  if (!r.good_faith_ack) return 'good_faith';
  return null;
}

/**
 * Files a violation report on an asset (gateway: optional auth). Signed in, it is triaged at once
 * (201, case_no); a guest gets 202 and a one-time link by email.
 */
export function submitReport(assetId: string, r: ReportInput, guest: boolean): Promise<ReportReceipt> {
  const body: ReportInput = { ...r, statement: r.statement.trim(), original_url: r.original_url.trim() };
  if (guest) body.email = (r.email ?? '').trim();
  else delete body.email;
  return api<ReportReceipt>(`/assets/${encodeURIComponent(assetId)}/reports`, { body });
}

/** Why a report was refused, as the dialog explains it. */
export type SubmitFailure = 'own_asset' | 'use_dispute' | 'rate_limited' | 'not_found' | 'invalid' | 'error';

export function submitFailure(err: unknown): SubmitFailure {
  if (err instanceof ApiError) {
    if (err.status === 403) return 'own_asset';
    if (err.code === 'USE_DISPUTE') return 'use_dispute';
    if (err.status === 429) return 'rate_limited';
    if (err.status === 404) return 'not_found';
    if (err.status === 400) return 'invalid';
  }
  return 'error';
}

/** Why a guest's one-time link could not be redeemed. */
export type VerifyFailure = 'missing' | 'expired' | 'rate_limited' | 'error';

// The emailed token is 32 random bytes, base64url without padding (report_usecase.go).
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** The token from a link like /reports/verify?token=…, or null when absent or malformed. */
export function tokenFromSearch(search: string): string | null {
  const t = new URLSearchParams(search).get('token')?.trim() ?? '';
  return TOKEN_RE.test(t) ? t : null;
}

/**
 * Redeems the link with a POST: a mail scanner that prefetches the GET link
 * must never confirm a report on the guest's behalf (ADR-006 Phase 5).
 */
export function verifyReportEmail(token: string): Promise<ReportReceipt> {
  return api<ReportReceipt>('/reports/verify-email', { body: { token }, noRefresh: true });
}

/** Maps a failed redeem to what the page tells the guest. */
export function verifyFailure(err: unknown): VerifyFailure {
  if (err instanceof ApiError) {
    if (err.status === 404) return 'expired'; // expired, already used or unknown: the server does not say which
    if (err.status === 429) return 'rate_limited';
  }
  return 'error';
}
