// Two-sided milestone payment record (ADR-062 G6-G10). Prova never receives, holds or pays money: the client
// records that it paid a milestone in full, the freelancer confirms or contests it, or records with evidence a
// receipt the client never declared (only the freelancer, who gives the rights up, can make it confirmed).
// Rights pass to the client only once the milestone is accepted and its payment confirmed.
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api, fetchRaw } from './api';
import { checker, contractKeys, type ContractView } from './contracts';
import type { DeliveryFile } from './deliveries';
import { uploadFile, vnToday } from './jobs';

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
  /** The transfer screenshot of an evidence row (G15). */
  proof_file_id?: string;
  at: string;
}

export interface PaymentInput {
  method: PaymentMethod;
  reference: string;
  paid_on: string;
  note: string;
  /** A payment_proof image of the recorder; it stands for the reference (G15). */
  proof_file_id?: string | null;
}

/** Where the freelancer asks to be paid (G16): a bank account, a bank QR image, or both; the newest one. */
export interface Payee {
  bank_bin?: string;
  account_no?: string;
  account_name?: string;
  qr_file_id?: string;
  at: string;
}

export interface PayeeInput {
  bank_bin: string;
  account_no: string;
  account_name: string;
  qr_file_id: string | null;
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
  signed('reference', p.reference.trim(), p.proof_file_id ? 0 : 1, MAX_PAYMENT_REFERENCE);
  signed('note', p.note.trim(), 0, MAX_PAYMENT_TEXT);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.paid_on)) fail('paid_on', 'Chọn ngày thanh toán', 'Choose the payment date');
  else if (p.paid_on > vnToday(now)) fail('paid_on', 'Ngày thanh toán không được ở tương lai', 'The payment date cannot be in the future');
  else if (signedAt && p.paid_on < vnToday(new Date(signedAt)))
    fail('paid_on', 'Ngày thanh toán không được trước ngày ký hợp đồng', 'The payment date cannot be before the contract was signed');
  return e;
}

/** The same rules as job-service validatePayee: the three account fields together, or a QR image, or both. */
export function validatePayee(p: PayeeInput, lang: Lang): Record<string, string> {
  const { e, fail, signed } = checker(lang);
  const bank = !!(p.bank_bin || p.account_no.trim() || p.account_name.trim());
  if (bank) {
    if (!/^\d{6}$/.test(p.bank_bin)) fail('bank_bin', 'Chọn ngân hàng', 'Choose a bank');
    if (!/^[0-9A-Za-z]{4,19}$/.test(p.account_no.replace(/\s/g, ''))) fail('account_no', 'Số tài khoản gồm 4–19 chữ số hoặc chữ cái', 'The account number is 4–19 letters or digits');
    signed('account_name', p.account_name.trim(), 1, MAX_PAYEE_NAME);
  } else if (!p.qr_file_id) fail('account_no', 'Nhập số tài khoản hoặc tải ảnh QR lên', 'Give an account number or upload a QR image');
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

// --- where to be paid (G16)

export const MAX_PAYEE_NAME = 50;

/** VietQR banks by BIN (napas.com.vn); another bank: upload its QR image. */
export const BANKS: [bin: string, name: string][] = [
  ['970436', 'Vietcombank'],
  ['970415', 'VietinBank'],
  ['970418', 'BIDV'],
  ['970405', 'Agribank'],
  ['970407', 'Techcombank'],
  ['970422', 'MB Bank'],
  ['970416', 'ACB'],
  ['970432', 'VPBank'],
  ['970423', 'TPBank'],
  ['970403', 'Sacombank'],
  ['970437', 'HDBank'],
  ['970441', 'VIB'],
  ['970443', 'SHB'],
  ['970431', 'Eximbank'],
  ['970426', 'MSB'],
  ['970448', 'OCB'],
  ['970440', 'SeABank'],
  ['970449', 'LPBank'],
  ['970428', 'Nam A Bank'],
  ['970425', 'ABBANK'],
  ['970454', 'BVBank'],
  ['970412', 'PVcomBank'],
  ['970419', 'NCB'],
  ['970409', 'Bac A Bank'],
  ['970452', 'KienlongBank'],
  ['970433', 'VietBank'],
  ['970400', 'Saigonbank'],
  ['970438', 'BaoViet Bank'],
  ['970427', 'VietABank'],
  ['970430', 'PGBank'],
  ['546034', 'CAKE by VPBank'],
  ['546035', 'Ubank by VPBank'],
  ['963388', 'Timo'],
];

export function bankName(bin: string | undefined): string {
  return BANKS.find(([b]) => b === bin)?.[1] ?? bin ?? '';
}

/** The transfer note: short ASCII every bank keeps (≤ 25 characters). */
export function transferNote(contractId: string, seq: number): string {
  return `Prova ${contractId.slice(0, 8)} M${seq}`;
}

/** A VietQR Quick Link image with the amount and note filled in (img.vietqr.io, as escrow's checkout). */
export function vietQrUrl(p: Payee, amountVnd: number, note: string): string | null {
  if (!p.bank_bin || !p.account_no) return null;
  const q = new URLSearchParams({ amount: String(amountVnd), addInfo: note, accountName: p.account_name ?? '' });
  return `https://img.vietqr.io/image/${p.bank_bin}-${encodeURIComponent(p.account_no)}-compact2.png?${q}`;
}

const filesPath = (contractId: string) => `/contracts/${contractId}/payment-files`;

/** Declare, PUT and complete a transfer screenshot (proof, one milestone) or the payee's QR image. */
export function uploadPaymentFile(
  contractId: string,
  file: File,
  kind: 'proof' | 'payee_qr',
  seq: number,
  onState: (f: Partial<DeliveryFile> & { progress?: number }) => void,
  sleep?: (ms: number) => Promise<void>,
): Promise<DeliveryFile> {
  return uploadFile<DeliveryFile>(filesPath(contractId), file, onState, sleep, kind === 'proof' ? { kind, milestone_seq: seq } : { kind });
}

/** An object URL of a payment image the viewer may read (the API needs the token, so no plain src). */
export function usePaymentImage(contractId: string, fileId: string | undefined | null): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({ url: null, failed: false });
  useEffect(() => {
    if (!fileId) return;
    let url: string | null = null;
    let live = true;
    fetchRaw(`${filesPath(contractId)}/${fileId}/content`)
      .then((r) => r.blob())
      .then((b) => {
        url = URL.createObjectURL(b);
        if (live) setState({ url, failed: false });
      })
      .catch(() => live && setState({ url: null, failed: true }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [contractId, fileId]);
  return fileId ? state : { url: null, failed: false };
}

export function useSetPayee(contractId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PayeeInput) => api<ContractView>(`/contracts/${contractId}/payee`, { method: 'PUT', body: input }),
    onSettled: () => qc.invalidateQueries({ queryKey: contractKeys.all }),
  });
}
