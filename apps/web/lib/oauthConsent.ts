// Consent for MCP apps (Claude, ChatGPT, …) and the connected-apps list (ADR-060).
import { api } from './api';

export type Lang = 'VN' | 'EN';
export type McpScope = 'search' | 'credits' | 'ai.generate' | 'drafts.create';

export interface ConsentView {
  client_name: string;
  verified_host: string | null;
  redirect_host: string;
  scopes: McpScope[];
  expires_at: string;
  mfa_required: boolean;
}

export interface ConnectedApp {
  grant_id: string;
  client_name: string;
  verified_host: string | null;
  scopes: McpScope[];
  created_at: string;
  last_used_at: string | null;
}

export const SCOPE_TEXT: Record<McpScope, { VN: [string, string]; EN: [string, string] }> = {
  search: {
    VN: ['Tìm job và freelancer', 'Đọc job đang mở, hồ sơ công khai và kỹ năng trên hồ sơ của bạn.'],
    EN: ['Search jobs and freelancers', 'Read open jobs, public profiles and the skills on your profile.'],
  },
  credits: {
    VN: ['Xem số dư và lịch sử Credit', 'Chỉ xem, không mua hay chuyển Credit.'],
    EN: ['See your Credit balance and history', 'Read only: no buying or moving Credits.'],
  },
  'ai.generate': {
    VN: ['Yêu cầu AI Prova xử lý nội dung', 'Mỗi lần tốn Credit, Prova hỏi bạn xác nhận giá trước khi chạy.'],
    EN: ['Ask Prova AI to work on your content', 'Every run that costs Credits asks you to confirm the price first.'],
  },
  'drafts.create': {
    VN: ['Tạo bản nháp job hoặc tài sản', 'Chỉ từ kết quả AI Prova. Bạn xem lại, sửa và tự đăng trên Prova.'],
    EN: ['Create job or asset drafts', 'Only from Prova AI results. You review, edit and publish them on Prova.'],
  },
};

export const scopeTitle = (lang: Lang, s: McpScope) => SCOPE_TEXT[s]?.[lang][0] ?? s;

/** The approve body: the ticked scopes (at least one), plus the authenticator code when asked. */
export function buildApproveBody(selected: McpScope[], mfaCode?: string) {
  const scopes = [...new Set(selected)];
  if (scopes.length === 0) throw new Error('choose at least one permission');
  const body: { decision: 'approve'; scopes: McpScope[]; mfa_code?: string } = { decision: 'approve', scopes };
  const code = mfaCode?.replace(/\s+/g, '');
  if (code) body.mfa_code = code;
  return body;
}

export const getConsent = (id: string) => api<ConsentView>(`/oauth/consent/${encodeURIComponent(id)}`);

export const decideConsent = (id: string, body: ReturnType<typeof buildApproveBody> | { decision: 'deny' }) =>
  api<{ redirect_url: string }>(`/oauth/consent/${encodeURIComponent(id)}`, { method: 'POST', body });

export const listConnectedApps = () => api<ConnectedApp[]>('/me/connected-apps');

export const revokeConnectedApp = (grantId: string) =>
  api<{ revoked: boolean }>(`/me/connected-apps/${encodeURIComponent(grantId)}`, { method: 'DELETE' });

// Where to come back after signing in. Only these two page shapes are ever stored, never an
// arbitrary URL (an open redirect) nor anything about the account.
const RETURN_KEY = 'prova_return_to';
const RETURN_RE = /^\/(connect\/authorize\?id=[0-9a-f-]{36}|ai\/confirm\/[0-9a-f-]{36})$/;

export const isReturnPath = (p: string) => RETURN_RE.test(p);

export function rememberReturnTo(path: string) {
  if (!isReturnPath(path)) return;
  try { sessionStorage.setItem(RETURN_KEY, path); } catch { /* storage blocked: the user can reopen the link */ }
}

/** Reads and clears the stored page; null when there is none or it is not an allowed shape. */
export function takeReturnTo(): string | null {
  try {
    const p = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return p && isReturnPath(p) ? p : null;
  } catch { return null; }
}
