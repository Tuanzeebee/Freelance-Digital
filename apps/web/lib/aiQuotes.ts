// MCP AI quotes (ADR-060): the user confirms the Credit cost on Prova before an AI app runs it.
import { api } from './api';

export type QuoteStatus = 'pending' | 'confirmed' | 'consumed' | 'expired' | 'cancelled';

export interface AiQuote {
  quote_id: string;
  action: string;
  lang: string;
  cost: number;
  balance: number;
  client_id: string;
  status: QuoteStatus;
  expires_at: string;
  input: string;
}

/** Balance once the run is charged; negative means not enough Credits. */
export const balanceAfter = (cost: number, balance: number) => balance - cost;

/** How long the input preview is before "show all". */
export const PREVIEW_CHARS = 2000;

const ACTION_TEXT: Record<string, { VN: string; EN: string }> = {
  job_import: { VN: 'Tạo job từ tài liệu', EN: 'Create a job from a document' },
  job_suggest_skills: { VN: 'Gợi ý kỹ năng cho job', EN: 'Suggest skills for a job' },
  job_suggest_deliverables: { VN: 'Gợi ý sản phẩm bàn giao', EN: 'Suggest deliverables' },
  asset_draft_fill: { VN: 'Điền bản nháp tài sản số', EN: 'Fill a digital asset draft' },
};

export const actionText = (action: string, lang: 'VN' | 'EN') => ACTION_TEXT[action]?.[lang] ?? action;

/** A readable name for the requesting app: the host of a CIMD client id, else a generic name. */
export function clientLabel(clientID: string, lang: 'VN' | 'EN') {
  try {
    if (clientID.startsWith('https://')) return new URL(clientID).host;
  } catch { /* not a URL */ }
  return lang === 'VN' ? 'Ứng dụng AI' : 'An AI app';
}

const path = (id: string) => `/billing/ai/quotes/${encodeURIComponent(id)}`;

export const getQuote = (id: string) => api<AiQuote>(path(id));
export const confirmQuote = (id: string) => api<{ status: QuoteStatus }>(`${path(id)}/confirm`, { method: 'POST' });
export const cancelQuote = (id: string) => api<{ status: QuoteStatus }>(`${path(id)}/cancel`, { method: 'POST' });
