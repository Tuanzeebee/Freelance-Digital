// Plans, AI Credits and project limits (ADR-048). Every price, limit and cost comes from
// billing-service; nothing here decides what a user may do, it only shows what the server says.
'use client';

import { useEffect, useRef } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './api';
import { useSession } from './session';

export type PlanCode = 'free' | 'plus' | 'pro';
export type Rail = 'vietqr' | 'stripe';
/** How a plan is paid: a rail, or 'manual' when an admin granted it (no invoice). */
export type SubRail = Rail | 'manual';
export type AiActionCode =
  | 'asset_description_optimize' | 'job_brief_optimize' | 'job_import' | 'job_suggest_deliverables' | 'job_suggest_skills' | 'asset_draft_fill';

export interface Plan {
  code: PlanCode;
  price_vnd: number;
  intro_price_vnd: number | null;
  period_days: number;
  /** null = unlimited */
  project_limit: number | null;
  kyc_bonus_slots: number;
  profile_bonus_slots: number;
  period_credits: number;
}

export interface AiAction {
  code: AiActionCode;
  short_cost: number;
  long_cost: number;
  long_threshold_chars: number;
  max_input_chars: number;
}

export interface Catalog {
  plans: Plan[];
  ai_actions: AiAction[];
  rails: Rail[];
}

export interface Wallet {
  balance: number;
  held: number;
  period_granted: number;
  period_used: number;
  period_start: string;
  period_end: string;
}

export interface Subscription {
  id: string;
  plan: PlanCode;
  rail: SubRail;
  status: 'active' | 'grace' | 'expired';
  current_period_start: string;
  current_period_end: string;
  grace_ends_at: string | null;
  renew: boolean;
}

export interface BillingMe {
  plan: PlanCode;
  subscription: Subscription | null;
  project_limit: number | null;
  wallet: Wallet;
  intro_available: boolean;
}

export type InvoiceKind = 'new' | 'renewal' | 'upgrade';

export interface Invoice {
  id: string;
  number: string;
  subscription_id: string | null;
  kind: InvoiceKind;
  plan: PlanCode;
  rail: Rail;
  amount_vnd: number;
  is_intro: boolean;
  payment_code?: string;
  status: 'open' | 'paid' | 'expired' | 'void';
  expires_at: string;
  paid_at: string | null;
  buyer_name?: string;
  buyer_tax_code?: string;
  buyer_address?: string;
  created_at: string;
}

export interface PaymentQRData {
  image_url: string;
  bank_bin: string;
  account_no: string;
  account_name: string;
  amount_vnd: number;
  content: string;
}

export interface CheckoutResult {
  invoice: Invoice;
  qr: PaymentQRData | null;
  checkout_url?: string;
}

export interface CreditTx {
  id: number;
  kind: 'grant' | 'hold' | 'commit' | 'release' | 'expire' | 'adjust';
  amount: number;
  generation_id: string | null;
  reason: string;
  created_at: string;
}

export interface HistoryItem {
  id: number;
  invoice_id: string | null;
  kind: string;
  amount_vnd: number | null;
  plan_from: string;
  plan_to: string;
  actor: string;
  created_at: string;
}

export interface Generation {
  id: string;
  action: AiActionCode;
  cost: number;
  status: 'pending' | 'succeeded' | 'failed';
  output?: string;
  error_code?: string;
  created_at: string;
  finished_at: string | null;
}

/** Listed assets or open jobs against the plan limit (null = unlimited). */
export interface ProjectLimit {
  active: number;
  limit: number | null;
}

export const billingKeys = {
  all: ['billing'] as const,
  plans: ['billing', 'plans'] as const,
  me: (id: string) => ['billing', 'me', id] as const,
  invoices: (id: string) => ['billing', 'invoices', id] as const,
  invoice: (id: string) => ['billing', 'invoice', id] as const,
  credits: (id: string) => ['billing', 'credits', id] as const,
  history: (id: string) => ['billing', 'history', id] as const,
  generation: (id: string) => ['billing', 'generation', id] as const,
  limit: (kind: 'assets' | 'jobs', id: string) => ['billing', 'limit', kind, id] as const,
};

/** The public catalog: plans, AI prices and the payment rails this deployment takes. */
export function usePlans() {
  return useQuery({ queryKey: billingKeys.plans, queryFn: () => api<Catalog>('/billing/plans'), staleTime: 5 * 60_000 });
}

function useAccountId() {
  return useSession()?.accountId ?? '';
}

export function useBillingMe() {
  const id = useAccountId();
  return useQuery({ queryKey: billingKeys.me(id), enabled: !!id, queryFn: () => api<BillingMe>('/billing/me') });
}


/** One invoice; polls every 5 s while it is open so the page shows the payment as billing sees it. */
export function useInvoice(invoiceId: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: billingKeys.invoice(invoiceId ?? ''),
    enabled: !!invoiceId,
    queryFn: async () => {
      const inv = await api<Invoice>(`/billing/invoices/${invoiceId}`);
      if (inv.status === 'paid') void qc.invalidateQueries({ queryKey: ['billing', 'me'] });
      return inv;
    },
    refetchInterval: (q) => (q.state.data?.status === 'open' ? 5000 : false),
  });
}

/** Rows on one page of every billing list. */
export const LIST_PAGE_SIZE = 7;

/** A list's date range and order; from/to are inclusive calendar days (YYYY-MM-DD, Vietnam time). */
export interface ListFilter {
  from?: string;
  to?: string;
  order: 'desc' | 'asc';
}

export interface ListPage<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

function usePagedList<T>(key: readonly unknown[], path: string, page: number, f: ListFilter, enabled: boolean) {
  const qs = new URLSearchParams({ page: String(page), size: String(LIST_PAGE_SIZE), order: f.order });
  if (f.from) qs.set('from', f.from);
  if (f.to) qs.set('to', f.to);
  return useQuery({
    queryKey: key,
    enabled,
    queryFn: () => api<ListPage<T>>(`${path}?${qs}`),
    placeholderData: keepPreviousData, // the old page stays on screen while the next one loads
  });
}

export function useCreditTransactions(page: number, f: ListFilter, enabled = true) {
  const id = useAccountId();
  return usePagedList<CreditTx>([...billingKeys.credits(id), page, f], '/billing/credits/transactions', page, f, !!id && enabled);
}

export function useInvoices(page: number, f: ListFilter, enabled = true) {
  const id = useAccountId();
  return usePagedList<Invoice>([...billingKeys.invoices(id), page, f], '/billing/invoices', page, f, !!id && enabled);
}

export function useBillingHistory(page: number, f: ListFilter, enabled = true) {
  const id = useAccountId();
  return usePagedList<HistoryItem>([...billingKeys.history(id), page, f], '/billing/history', page, f, !!id && enabled);
}

export function useAssetLimit(enabled = true) {
  const id = useAccountId();
  return useQuery({
    queryKey: billingKeys.limit('assets', id),
    enabled: !!id && enabled,
    queryFn: () => api<ProjectLimit>('/me/assets/limit'),
  });
}

export function useJobLimit(enabled = true) {
  const id = useAccountId();
  return useQuery({
    queryKey: billingKeys.limit('jobs', id),
    enabled: !!id && enabled,
    queryFn: () => api<ProjectLimit>('/me/jobs/limit'),
  });
}

export interface CheckoutInput {
  plan: PlanCode;
  kind: InvoiceKind;
  rail: Rail;
  buyer_name?: string;
  buyer_tax_code?: string;
  buyer_address?: string;
  /** One per opened checkout (newIdempotencyKey), so a double click opens one invoice. */
  key: string;
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

/** A confirmed AI run, remembered so a reload or a closed tab finds it again (ADR-059 D9). */
export interface SavedRun {
  id: string;
  cost: number;
  at: number;
}

const RUN_TTL_MS = 24 * 60 * 60 * 1000;
const runKey = (accountId: string, key: string) => `prova.ai.run.${accountId}.${key}`;

// Per browser only (ponytail: another device does not see the run; add a "my pending runs" API if needed).
export function loadRun(accountId: string | undefined, key: string | undefined): SavedRun | null {
  if (!accountId || !key) return null;
  try {
    const r = JSON.parse(localStorage.getItem(runKey(accountId, key)) ?? 'null') as SavedRun | null;
    if (r && typeof r.id === 'string' && Date.now() - r.at < RUN_TTL_MS) return r;
  } catch { /* storage off or bad JSON: nothing to resume */ }
  return null;
}

export function saveRun(accountId: string | undefined, key: string | undefined, run: SavedRun | null) {
  if (!accountId || !key) return;
  try {
    if (run) localStorage.setItem(runKey(accountId, key), JSON.stringify(run));
    else localStorage.removeItem(runKey(accountId, key));
  } catch { /* storage off: the run still works, it just is not resumable */ }
}

export function useCheckout() {
  return useMutation({
    mutationFn: ({ key, ...body }: CheckoutInput) =>
      api<CheckoutResult>('/billing/checkout', { body, headers: { 'Idempotency-Key': key } }),
  });
}

/** A new payment code for an expired invoice (same amount, new expiry). */
export function useRefreshInvoice() {
  return useMutation({
    mutationFn: (invoiceId: string) => api<CheckoutResult>(`/billing/invoices/${invoiceId}/refresh`, { method: 'POST' }),
  });
}

export function useSetRenew() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (renew: boolean) => api<{ renew: boolean }>('/billing/subscription/renew', { body: { renew } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['billing', 'me'] }),
  });
}

export interface GenerateInput {
  action: AiActionCode;
  input: string;
  lang: 'vi' | 'en';
  expected_cost: number;
  /** Made once per click on "Use N Credits"; a retry of that click sends the same key. */
  key: string;
}

export function useGenerate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, ...body }: GenerateInput) =>
      api<{ generation_id: string; status: Generation['status']; cost: number }>('/billing/ai/generations', {
        body,
        headers: { 'Idempotency-Key': key },
      }),
    // Only a lost connection is retried, with the same key, so the server holds Credits once.
    retry: (n, err) => n < 2 && !(err instanceof ApiError),
    retryDelay: 800,
    onSettled: () => qc.invalidateQueries({ queryKey: ['billing', 'me'] }),
  });
}

/** Polls a generation every 1.5 s until it succeeds or fails. */
export function useGenerationPoll(generationId: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: billingKeys.generation(generationId ?? ''),
    enabled: !!generationId,
    queryFn: async () => {
      const g = await api<Generation>(`/billing/ai/generations/${generationId}`);
      if (g.status !== 'pending') void qc.invalidateQueries({ queryKey: ['billing', 'me'] });
      return g;
    },
    refetchInterval: (q) => (q.state.data && q.state.data.status !== 'pending' ? false : 1500),
  });
}

/** The cost to show before confirming; the server decides the real one (expected_cost). */
export function creditCostFor(action: AiAction, text: string): number {
  return Array.from(text).length > action.long_threshold_chars ? action.long_cost : action.short_cost;
}

export function charCount(text: string): number {
  return Array.from(text).length;
}

export function planLabel(lang: 'VN' | 'EN', code: PlanCode): string {
  return code === 'free' ? (lang === 'VN' ? 'Miễn phí' : 'Free') : code === 'plus' ? 'Plus' : 'Pro';
}

/** The 403 PROJECT_LIMIT_REACHED details, or null for any other error. */
export function projectLimitError(err: unknown): ProjectLimit | null {
  if (!(err instanceof ApiError) || err.code !== 'PROJECT_LIMIT_REACHED') return null;
  const d = err.details as { limit?: number | null; active?: number } | undefined;
  return { active: d?.active ?? 0, limit: d?.limit ?? null };
}

/** Over the limit after a downgrade or expiry: projects stay open, only new ones are refused (D12). */
export function isOverLimit(l: ProjectLimit | undefined): boolean {
  return !!l && l.limit != null && l.active > l.limit;
}

export function isAtLimit(l: ProjectLimit | undefined): boolean {
  return !!l && l.limit != null && l.active >= l.limit;
}

const LIMIT_EVENT = 'prova:project-limit';

/** Called for every failed mutation (app/providers): a 403 PROJECT_LIMIT_REACHED opens the limit dialog. */
export function announceProjectLimit(err: unknown): void {
  const l = projectLimitError(err);
  if (l && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<ProjectLimit>(LIMIT_EVENT, { detail: l }));
}

/** The dialog's side: hears each refused post, wherever in the workspace it happened. */
export function useProjectLimitEvents(handler: (l: ProjectLimit) => void): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const listen = (e: Event) => ref.current((e as CustomEvent<ProjectLimit>).detail);
    window.addEventListener(LIMIT_EVENT, listen);
    return () => window.removeEventListener(LIMIT_EVENT, listen);
  }, []);
}
