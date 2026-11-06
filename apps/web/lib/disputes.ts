// Staff side of dispute-service (Module 06, ADR-006) with EIP-712 signed
// rulings and the arbiter wallet registry (docs/escrow/01_DESIGN.md §6).
// The server builds the typed data from its own rows; the client adds only a
// random nonce and a deadline, signs with the staff wallet, and sends both back.
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAccount, useConnect, useSignTypedData, useSwitchChain } from 'wagmi';

import { api } from './api';
import { CHAIN } from './wagmi';

export type CaseStatus =
  | 'AWAITING_SELLER' | 'NEGOTIATING' | 'ANALYZING' | 'IN_REVIEW' | 'AWAITING_APPROVAL' | 'AWAITING_INFO'
  | 'CONFIRMED' | 'ENFORCED' | 'REJECTED' | 'WITHDRAWN' | 'APPEAL_WINDOW' | 'APPEALED' | 'IN_APPEAL_REVIEW'
  | 'CLOSED' | 'FINAL';
export type CaseKind = 'order_dispute' | 'system_dispute' | 'violation';
export type Outcome = 'favor_buyer' | 'favor_seller';
export type ViolationOutcome = 'confirm_violation' | 'reject_violation';
export type SignAction = 'decide' | 'approve' | 'appeal_decide';

/** Statuses GET /staff/queue accepts (one per call). */
export const QUEUE_STATUSES = ['IN_REVIEW', 'AWAITING_APPROVAL', 'IN_APPEAL_REVIEW', 'APPEAL_WINDOW', 'AWAITING_INFO', 'ANALYZING', 'APPEALED', 'CONFIRMED'] as const;
export type QueueStatus = (typeof QUEUE_STATUSES)[number];

export interface StaffCase {
  case_no: string;
  kind: CaseKind;
  status: CaseStatus;
  order_id?: string;
  asset_id: string;
  buyer_id?: string;
  seller_id: string;
  category: string;
  currency?: 'VND' | 'AVAX_WEI';
  amount?: string;
  deadline_at?: string;
  seller_silent: boolean;
  buyer_accepted_at?: string;
  seller_accepted_at?: string;
  awaiting_party?: string;
  policy_version: string;
  created_at: string;
  updated_at: string;
  assigned_to?: string;
  assigned_at?: string;
  proposed_outcome?: Outcome;
  proposed_rationale?: string;
  proposed_by?: string;
  proposed_at?: string;
}

export interface Evidence {
  id: string;
  party: string;
  kind: 'file' | 'screenshot' | 'text' | 'link';
  url?: string;
  text?: string;
  filename?: string;
  content_hash: string; // base64 (Go []byte)
  size_bytes?: number;
  mime_type?: string;
  scan_status: string;
  visibility: string;
  created_at: string;
}

export interface CaseMessage { id: string; author_id: string; party: string; body: string; created_at: string }
export interface Decision {
  stage: string; decided_via: string; outcome: string; rationale: string; policy_version: string; created_at: string;
  decided_by?: string; second_approver?: string;
}
export interface Analysis { id: string; source: string; model_version: string; recommendation: string; confidence?: number; created_at: string }

export interface CaseDetail {
  case: StaffCase;
  your_role: string;
  messages: CaseMessage[] | null;
  evidence: Evidence[] | null;
  decisions: Decision[] | null;
  analyses?: Analysis[] | null;
  /** The server's business clock when it answered (demo clock in development/test). */
  now?: string;
}

export interface TimelineEvent {
  seq: number;
  from_status: string;
  to_status: string;
  action: string;
  actor_role: string;
  payload_hash: string;
  public_summary: string;
  created_at: string;
  event_hash: string;
  anchor: { batch_id: string; status: string; tx_hash?: string; explorer_url?: string } | null;
}

export interface SignatureCheck {
  id: string;
  action: 1 | 2 | 3;
  signer_address: string;
  typed_data_hash: string;
  signed_at: string;
  valid: boolean;
  reason?: string;
}

export type WalletState = 'pending' | 'active' | 'revoked';
export interface ArbiterWallet {
  id: string;
  account_id: string;
  address: string;
  registered_at: string;
  approved_by?: string;
  valid_from?: string;
  revoked_by?: string;
  revoked_at?: string;
  state: WalletState;
}

/** What the server returns from a typed-data endpoint: everything but nonce and deadline. */
export interface ServerTypedData {
  domain: { name: string; version: string; chainId: number; salt: `0x${string}` };
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, string | number>;
}

/** The body decide/approve take beside the ruling. */
export interface SignedBody { nonce: string; deadline: number; signature: `0x${string}`; evidence_hash: string }

/* ---------- pure helpers (tested) ---------- */

/** A random 128-bit nonce as a decimal string (the server keeps (signer, nonce) unique). */
export function newNonce(rand: (a: Uint8Array) => Uint8Array = (a) => crypto.getRandomValues(a)): string {
  const b = rand(new Uint8Array(16));
  return BigInt('0x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')).toString();
}

/** Unix seconds 10 minutes from now, on the real clock: the server allows at most 15 (§6, never the demo clock). */
export const signatureDeadline = (nowMs = Date.now()) => Math.floor(nowMs / 1000) + 600;

const UINTS = /^uint\d*$/;

/**
 * Server payload + nonce + deadline → the object viem's signTypedData takes.
 * uint256 values become bigint (the server sends amount as a decimal string).
 */
export function toSignable(td: ServerTypedData, nonce: string, deadline: number) {
  const fields = td.types[td.primaryType] ?? [];
  const raw: Record<string, string | number> = { ...td.message, nonce, deadline };
  const message: Record<string, unknown> = {};
  for (const f of fields) {
    const v = raw[f.name];
    if (v === undefined) throw new Error(`typed data is missing ${f.name}`);
    message[f.name] = UINTS.test(f.type) && f.type !== 'uint8' ? BigInt(v) : f.type === 'uint8' ? Number(v) : v;
  }
  return {
    domain: { ...td.domain, chainId: BigInt(td.domain.chainId) },
    types: { [td.primaryType]: fields },
    primaryType: td.primaryType,
    message,
  } as const;
}

/** Which signed action a ruling on a case in this status is. */
export function signActionFor(status: CaseStatus): SignAction | null {
  if (status === 'IN_REVIEW') return 'decide';
  if (status === 'IN_APPEAL_REVIEW') return 'appeal_decide';
  if (status === 'AWAITING_APPROVAL') return 'approve';
  return null;
}

/** Disputes are signed; violations follow their own (unsigned) flow. */
export const isSignedKind = (k: CaseKind) => k !== 'violation';

/** Go marshals []byte as base64; show hashes as 0x-hex like everywhere else. */
export function b64ToHex(b64: string): string {
  if (!b64) return '';
  const bin = atob(b64);
  return '0x' + Array.from(bin, (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
}

const ACTION_CODE: Record<SignAction, 1 | 2 | 3> = { decide: 1, approve: 2, appeal_decide: 3 };
export const actionCode = (a: SignAction) => ACTION_CODE[a];

/* ---------- labels ---------- */

type L = 'VN' | 'EN';
type Tone = 'neutral' | 'progress' | 'info' | 'warn' | 'danger' | 'success';

export function caseStatusLabel(lang: L, s: CaseStatus): { text: string; tone: Tone } {
  const vn = lang === 'VN';
  const m: Record<CaseStatus, [string, string, Tone]> = {
    AWAITING_SELLER: ['Chờ người bán trả lời', 'Awaiting seller', 'progress'],
    NEGOTIATING: ['Đang thương lượng', 'Negotiating', 'progress'],
    ANALYZING: ['Đang phân tích', 'Analyzing', 'progress'],
    IN_REVIEW: ['Chờ xét xử', 'In review', 'info'],
    AWAITING_APPROVAL: ['Chờ admin thứ hai', 'Awaiting second admin', 'warn'],
    AWAITING_INFO: ['Chờ bổ sung', 'Awaiting info', 'progress'],
    CONFIRMED: ['Đã xác nhận vi phạm', 'Violation confirmed', 'warn'],
    ENFORCED: ['Đã xử lý vi phạm', 'Enforced', 'success'],
    REJECTED: ['Đã bác', 'Rejected', 'neutral'],
    WITHDRAWN: ['Đã rút', 'Withdrawn', 'neutral'],
    APPEAL_WINDOW: ['Trong hạn kháng nghị', 'Appeal window', 'info'],
    APPEALED: ['Đã kháng nghị', 'Appealed', 'warn'],
    IN_APPEAL_REVIEW: ['Xét kháng nghị', 'Appeal review', 'info'],
    CLOSED: ['Đã đóng', 'Closed', 'success'],
    FINAL: ['Chung thẩm', 'Final', 'success'],
  };
  const [a, b, tone] = m[s] ?? [s, s, 'neutral'];
  return { text: vn ? a : b, tone };
}

export const outcomeLabel = (lang: L, o: string) =>
  ({
    favor_buyer: lang === 'VN' ? 'Hoàn tiền cho người mua' : 'Refund the buyer',
    favor_seller: lang === 'VN' ? 'Giải ngân cho người bán' : 'Release to the seller',
    confirm_violation: lang === 'VN' ? 'Xác nhận vi phạm' : 'Confirm violation',
    reject_violation: lang === 'VN' ? 'Bác báo cáo' : 'Reject report',
  })[o] ?? o;

export const actionLabel = (lang: L, a: 1 | 2 | 3) =>
  ({ 1: lang === 'VN' ? 'Quyết định' : 'Decision', 2: lang === 'VN' ? 'Duyệt (người thứ hai)' : 'Second approval', 3: lang === 'VN' ? 'Quyết định kháng nghị' : 'Appeal ruling' })[a];

export const walletStateLabel = (lang: L, s: WalletState): { text: string; tone: Tone } =>
  ({
    pending: { text: lang === 'VN' ? 'Chờ duyệt' : 'Pending', tone: 'warn' as Tone },
    active: { text: lang === 'VN' ? 'Đang hiệu lực' : 'Active', tone: 'success' as Tone },
    revoked: { text: lang === 'VN' ? 'Đã thu hồi' : 'Revoked', tone: 'neutral' as Tone },
  })[s];

/* ---------- queries ---------- */

export const disputeKeys = {
  all: ['disputes'] as const,
  queue: (status: string) => ['disputes', 'queue', status] as const,
  detail: (no: string) => ['disputes', 'case', no] as const,
  timeline: (no: string) => ['disputes', 'timeline', no] as const,
  signatures: (no: string) => ['disputes', 'signatures', no] as const,
  wallets: ['disputes', 'wallets'] as const,
};

export function useStaffQueue(status: QueueStatus) {
  return useQuery({
    queryKey: disputeKeys.queue(status),
    queryFn: () => api<{ cases: StaffCase[] | null }>(`/staff/queue?status=${status}`).then((r) => r.cases ?? []),
    refetchInterval: 30_000,
  });
}

export function useCaseDetail(no: string | undefined) {
  return useQuery({
    queryKey: disputeKeys.detail(no ?? ''),
    queryFn: () => api<CaseDetail>(`/cases/${no}`),
    enabled: !!no,
  });
}

export function useCaseTimeline(no: string | undefined) {
  return useQuery({
    queryKey: disputeKeys.timeline(no ?? ''),
    queryFn: () => api<{ events: TimelineEvent[] | null }>(`/cases/${no}/timeline`).then((r) => r.events ?? []),
    enabled: !!no,
  });
}

export function useCaseSignatures(no: string | undefined) {
  return useQuery({
    queryKey: disputeKeys.signatures(no ?? ''),
    queryFn: () => api<{ signatures: SignatureCheck[] | null }>(`/staff/cases/${no}/signatures`).then((r) => r.signatures ?? []),
    enabled: !!no,
  });
}

export function useArbiterWallets() {
  return useQuery({
    queryKey: disputeKeys.wallets,
    queryFn: () => api<{ wallets: ArbiterWallet[] | null }>('/staff/arbiter-wallets').then((r) => r.wallets ?? []),
  });
}

/* ---------- signing ---------- */

/**
 * Connects a browser wallet if needed, moves it to Fuji (wallets refuse to
 * sign typed data whose chainId is not the active chain) and signs.
 * Any wallet the staff member holds works: the registry, not the login, says which one counts.
 */
export function useTypedDataSigner() {
  const { address, chainId, isConnected } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const { signTypedDataAsync } = useSignTypedData();

  async function account(): Promise<`0x${string}`> {
    if (isConnected && address) {
      if (chainId !== CHAIN.id) await switchChainAsync({ chainId: CHAIN.id });
      return address;
    }
    const connector = connectors[0];
    if (!connector) throw new Error('No browser wallet found. Install MetaMask.');
    return (await connectAsync({ connector, chainId: CHAIN.id })).accounts[0];
  }

  async function sign(td: ServerTypedData, nonce: string, deadline: number) {
    const from = await account();
    const args = { ...toSignable(td, nonce, deadline), account: from };
    const signature = await signTypedDataAsync(args as unknown as Parameters<typeof signTypedDataAsync>[0]);
    return { from, signature };
  }
  return { address, account, sign };
}

/* ---------- mutations ---------- */

export function useStaffActions(no: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: disputeKeys.all });
  return {
    claim: useMutation({ mutationFn: () => api<StaffCase>(`/staff/cases/${no}/claim`, { method: 'POST' }), onSuccess: done }),
    decide: useMutation({
      mutationFn: (v: { outcome: Outcome | ViolationOutcome; rationale: string; signature?: SignedBody }) =>
        api<StaffCase>(`/staff/cases/${no}/decide`, { body: v }),
      onSuccess: done,
    }),
    approve: useMutation({
      mutationFn: (v: { decision: 'approve' | 'reject'; note?: string; signature?: SignedBody }) =>
        api<StaffCase>(`/staff/cases/${no}/approve`, { body: v }),
      onSuccess: done,
    }),
  };
}

/**
 * The payload a ruling would sign, built by the server from the case as it
 * stands (read-only). The console shows this exact object, then signs it, so
 * what staff read is what the wallet signs; evidence added in between makes
 * the server answer STALE_CASE.
 */
export function useRulingTypedData(no: string, action: SignAction | null, outcome: Outcome | null) {
  return useQuery({
    queryKey: ['disputes', 'typed-data', no, action, outcome],
    queryFn: () => api<ServerTypedData>(`/staff/cases/${no}/typed-data?action=${action}&outcome=${outcome}`),
    enabled: !!action && !!outcome,
    staleTime: 0,
  });
}

/** Signs a previewed ruling payload → the body decide/approve expect. */
export function useSignRuling() {
  const signer = useTypedDataSigner();
  return useMutation({
    mutationFn: async (td: ServerTypedData): Promise<SignedBody & { from: string }> => {
      const nonce = newNonce();
      const deadline = signatureDeadline();
      const { from, signature } = await signer.sign(td, nonce, deadline);
      return { nonce, deadline, signature, evidence_hash: String(td.message.evidenceHash), from };
    },
  });
}

/** Staff opens a file through a signed 60 s link (every opening is audited). */
export const evidenceLink = (no: string, id: string) =>
  api<{ url: string; expires_at: string }>(`/staff/cases/${no}/evidence/${id}/url`).then((r) => r.url);

export function useWalletActions() {
  const qc = useQueryClient();
  const signer = useTypedDataSigner();
  const done = () => qc.invalidateQueries({ queryKey: disputeKeys.wallets });
  return {
    register: useMutation({
      mutationFn: async () => {
        const wallet = await signer.account();
        const td = await api<ServerTypedData>(`/staff/arbiter-wallets/typed-data?wallet=${wallet}`);
        const nonce = newNonce();
        const deadline = signatureDeadline();
        const { signature } = await signer.sign(td, nonce, deadline);
        return api<ArbiterWallet>('/staff/arbiter-wallets', { body: { wallet, nonce, deadline, signature } });
      },
      onSuccess: done,
    }),
    approve: useMutation({ mutationFn: (id: string) => api<ArbiterWallet>(`/staff/arbiter-wallets/${id}/approve`, { method: 'POST' }), onSuccess: done }),
    revoke: useMutation({ mutationFn: (id: string) => api<ArbiterWallet>(`/staff/arbiter-wallets/${id}/revoke`, { method: 'POST' }), onSuccess: done }),
  };
}
