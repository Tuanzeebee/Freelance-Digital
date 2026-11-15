'use client';
// Prova Admin's billing writes (docs/superpowers/specs/2026-11-15-billing-admin-design.md §3.2).
// The server checks every permission; hiding a button here is only interface.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './api';
import type { AiAction, BillingMe, Plan, PlanCode } from './billing';

type Lang = 'VN' | 'EN';

export interface Mismatch {
  id: number;
  account_id: string | null;
  invoice_id: string | null;
  provider: string;
  provider_txn_id: string;
  amount_vnd: number | null;
  note: string;
  created_at: string;
}

export interface AuditEntry {
  id: number;
  admin_id: string;
  action: 'update_plan' | 'update_ai_action' | string;
  target: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string;
  created_at: string;
}

export interface AdminAiAction extends AiAction { enabled: boolean }

export interface AdminPlans {
  plans: Plan[];
  ai_actions: AdminAiAction[];
  accounts: Record<PlanCode, number>;
  audit: AuditEntry[];
}

export interface PlanInput {
  price_vnd: number;
  intro_price_vnd: number | null;
  project_limit: number | null;
  period_credits: number;
}

export interface AiActionInput {
  short_cost: number;
  long_cost: number;
  long_threshold_chars: number;
  max_input_chars: number;
  enabled: boolean;
}

export const billingAdminKeys = {
  all: ['billing-admin'] as const,
  account: (id: string) => ['billing-admin', 'account', id] as const,
  mismatches: ['billing-admin', 'mismatches'] as const,
  plans: ['billing-admin', 'plans'] as const,
};

export function useAdminAccount(id: string) {
  return useQuery({
    queryKey: billingAdminKeys.account(id),
    queryFn: () => api<BillingMe>(`/billing/admin/accounts/${id}`),
  });
}

/** Grant, credits and renew-off answer the account's new state; it replaces the cached one. */
export function useAccountWrite(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ op, body }: { op: 'grant' | 'credits' | 'renew-off'; body: Record<string, unknown> }) =>
      api<BillingMe>(`/billing/admin/accounts/${id}/${op}`, { method: 'POST', body }),
    onSuccess: (me) => {
      qc.setQueryData(billingAdminKeys.account(id), me);
      qc.invalidateQueries({ queryKey: ['admin-query'] });
    },
  });
}

export function useMismatches() {
  return useQuery({
    queryKey: billingAdminKeys.mismatches,
    queryFn: async () => (await api<{ items: Mismatch[] }>('/billing/admin/mismatches')).items,
    refetchInterval: 60_000,
  });
}

export function useResolveMismatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note }: { id: number; note: string }) =>
      api<{ resolved: boolean }>(`/billing/admin/mismatches/${id}/resolve`, { method: 'POST', body: { note } }),
    onSettled: () => qc.invalidateQueries({ queryKey: billingAdminKeys.mismatches }),
  });
}

export function useAdminPlans() {
  return useQuery({ queryKey: billingAdminKeys.plans, queryFn: () => api<AdminPlans>('/billing/admin/plans') });
}

export function useUpdatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, input, reason }: { code: PlanCode; input: PlanInput; reason: string }) =>
      api<{ plan: Plan; republished: number }>(`/billing/admin/plans/${code}`, { method: 'PUT', body: { ...input, reason } }),
    onSettled: () => qc.invalidateQueries({ queryKey: billingAdminKeys.plans }),
  });
}

export function useUpdateAiAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, input, reason }: { code: string; input: AiActionInput; reason: string }) =>
      api<{ updated: boolean }>(`/billing/admin/ai-actions/${code}`, { method: 'PUT', body: { ...input, reason } }),
    onSettled: () => qc.invalidateQueries({ queryKey: billingAdminKeys.plans }),
  });
}

const ERRORS: Record<string, [string, string]> = {
  CANNOT_ACT_ON_SELF: ['Không thể thay đổi tài khoản của chính bạn.', 'You cannot change your own account.'],
  STRIPE_MANAGED: ['Gói này do Stripe tính tiền và tự gia hạn, nên không gia hạn tay được. Tắt gia hạn hoặc xử lý trên Stripe.', 'Stripe bills and renews this plan, so it cannot be extended by hand. Turn renewal off or handle it in Stripe.'],
  PLAN_CONFLICT: ['Người này đang dùng gói khác. Chỉ gia hạn được đúng gói đang dùng.', 'This person is on another plan. Only the current plan can be extended.'],
  INSUFFICIENT_CREDITS: ['Số dư không đủ để trừ. Credit đang giữ cho lượt AI chưa xong không trừ được.', 'Not enough balance to take. Credits held for an unfinished AI run cannot be taken.'],
  NO_LIVE_PLAN: ['Người này đang ở gói Miễn phí, không có gì để tắt gia hạn.', 'This person is on the Free plan; there is no renewal to turn off.'],
  ALREADY_RESOLVED: ['Admin khác vừa xử lý khoản này. Danh sách đã tải lại.', 'Another admin just resolved this payment. The list was reloaded.'],
  FORBIDDEN: ['Bạn không có quyền làm việc này.', 'You are not allowed to do this.'],
  NOT_FOUND: ['Không tìm thấy.', 'Not found.'],
};

/** The server's error as a sentence for the admin; validation keeps the server's detail. */
export function billingAdminError(err: unknown, lang: Lang): string {
  const vn = lang === 'VN';
  if (err instanceof ApiError) {
    const known = ERRORS[err.code];
    if (known) return known[vn ? 0 : 1];
    if (err.code === 'VALIDATION_ERROR') return vn ? `Dữ liệu chưa hợp lệ: ${err.message}` : `Invalid input: ${err.message}`;
  }
  return vn ? 'Không lưu được. Thử lại sau ít phút.' : 'Could not save. Try again in a few minutes.';
}

export const REASON_MAX = 500;
export const MaxCreditAdjust = 10000;
