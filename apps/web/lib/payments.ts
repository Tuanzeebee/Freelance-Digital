// Two-sided milestone payment record (ADR-062 G6-G10). Prova never receives, holds or pays money: the client
// records that it paid a milestone in full, the freelancer confirms or contests it, or records with evidence a
// receipt the client never declared (only the freelancer, who gives the rights up, can make it confirmed).
// Rights pass to the client only once the milestone is accepted and its payment confirmed.
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api } from './api';
import { checker, contractKeys, type ContractView } from './contracts';
import { vnToday } from './jobs';

type Lang = 'VN' | 'EN';

export type PaymentState = 'unpaid' | 'declared' | 'confirmed' | 'contested';
export type RightsState = 'with_freelancer' | 'transferred' | 'licensed';
export type PaymentMethod = 'bank_transfer' | 'cash' | 'other';

export interface MilestonePayment {
  id: string;
  milestone_seq: number;
  kind: 'declared' | 'confirmed' | 'contested';
  account_id: string;
  declaration_id: string | null;
  method?: PaymentMethod;
  reference?: string;
  paid_on?: string;
  amount_vnd?: number;
  note?: string;
  reason?: string;
  at: string;
}

export interface PaymentInput {
  method: PaymentMethod;
  reference: string;
  paid_on: string;
  note: string;
}

export const MAX_PAYMENT_REFERENCE = 64;
export const MAX_PAYMENT_TEXT = 500;

export const PAYMENT_METHODS: [PaymentMethod, string, string][] = [
  ['bank_transfer', 'Chuyển khoản ngân hàng', 'Bank transfer'],
  ['cash', 'Tiền mặt', 'Cash'],
  ['other', 'Cách khác', 'Other'],
];

/** The same rules as job-service validatePayment: paid on a day between signing and today in Vietnam. */
export function validatePayment(p: PaymentInput, signedAt: string | null, now: Date, lang: Lang): Record<string, string> {
  const { e, fail, signed } = checker(lang);
  if (!PAYMENT_METHODS.some(([m]) => m === p.method)) fail('method', 'Chọn cách thanh toán', 'Choose how you paid');
  signed('reference', p.reference.trim(), 1, MAX_PAYMENT_REFERENCE);
  signed('note', p.note.trim(), 0, MAX_PAYMENT_TEXT);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.paid_on)) fail('paid_on', 'Chọn ngày thanh toán', 'Choose the payment date');
  else if (p.paid_on > vnToday(now)) fail('paid_on', 'Ngày thanh toán không được ở tương lai', 'The payment date cannot be in the future');
  else if (signedAt && p.paid_on < vnToday(new Date(signedAt)))
    fail('paid_on', 'Ngày thanh toán không được trước ngày ký hợp đồng', 'The payment date cannot be before the contract was signed');
  return e;
}

export function validateContest(reason: string, lang: Lang): Record<string, string> {
  const { e, signed } = checker(lang);
  signed('reason', reason.trim(), 1, MAX_PAYMENT_TEXT);
  return e;
}

export function paymentLabel(s: PaymentState | undefined, lang: Lang): string {
  const m: Record<PaymentState, [string, string]> = {
    unpaid: ['Chưa thanh toán', 'Not paid'],
    declared: ['Client báo đã thanh toán', 'Client reports paid'],
    confirmed: ['Đã xác nhận thanh toán', 'Payment confirmed'],
    contested: ['Freelancer chưa nhận được', 'Freelancer has not received it'],
  };
  return m[s ?? 'unpaid'][lang === 'VN' ? 0 : 1];
}

export function rightsLabel(r: RightsState | undefined, lang: Lang): string {
  const m: Record<RightsState, [string, string]> = {
    with_freelancer: ['Quyền vẫn thuộc Bên B', 'Rights stay with the freelancer'],
    transferred: ['Đã chuyển quyền cho Bên A', 'Rights transferred to the client'],
    licensed: ['Bên A có giấy phép sử dụng', 'Client holds a licence'],
  };
  return m[r ?? 'with_freelancer'][lang === 'VN' ? 0 : 1];
}

export function methodLabel(m: PaymentMethod | undefined, lang: Lang): string {
  const row = PAYMENT_METHODS.find(([k]) => k === m);
  return row ? row[lang === 'VN' ? 1 : 2] : '';
}

export function usePaymentMutations(contractId: string) {
  const qc = useQueryClient();
  const onSettled = () => qc.invalidateQueries({ queryKey: contractKeys.all });
  const path = (seq: number) => `/contracts/${contractId}/milestones/${seq}/payments`;
  return {
    declare: useMutation({
      mutationFn: (v: { seq: number; input: PaymentInput }) => api<ContractView>(path(v.seq), { body: v.input }),
      onSettled,
    }),
    confirm: useMutation({
      mutationFn: (v: { seq: number; declarationId: string }) => api<ContractView>(`${path(v.seq)}/confirm`, { body: { declaration_id: v.declarationId } }),
      onSettled,
    }),
    // the freelancer stating, with evidence, a payment the client never declared
    receipt: useMutation({
      mutationFn: (v: { seq: number; input: PaymentInput }) => api<ContractView>(`${path(v.seq)}/receipt`, { body: v.input }),
      onSettled,
    }),
    contest: useMutation({
      mutationFn: (v: { seq: number; declarationId: string; reason: string }) =>
        api<ContractView>(`${path(v.seq)}/${v.declarationId}/contest`, { body: { reason: v.reason } }),
      onSettled,
    }),
  };
}
