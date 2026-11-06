import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import DisputeConsoleView from './DisputeConsoleView';
import { api, ApiError } from '../../../lib/api';

const w = vi.hoisted(() => ({ sign: vi.fn(), address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' }));
vi.mock('wagmi', () => ({
  useAccount: () => ({ address: w.address, chainId: 43113, isConnected: true }),
  useConnect: () => ({ connectAsync: vi.fn(), connectors: [] }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
  useSignTypedData: () => ({ signTypedDataAsync: w.sign }),
  useSignMessage: () => ({ signMessageAsync: vi.fn() }),
  useSwitchAccount: () => ({ switchAccountAsync: vi.fn() }),
  useWaitForTransactionReceipt: () => ({}),
  useWriteContract: () => ({}),
}));
vi.mock('../../../lib/wagmi', () => ({ CHAIN: { id: 43113, name: 'Avalanche Fuji' } }));
vi.mock('../../../lib/session', () => ({ useSession: () => ({ accountId: 'me', roles: ['ADMIN'] }), ensureWalletSession: vi.fn() }));
vi.mock('../../../lib/api', async (original) => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));

const NO = 'DSP-2026-000001';
const baseCase = {
  case_no: NO, kind: 'order_dispute', status: 'IN_REVIEW', asset_id: 'a', seller_id: 's', buyer_id: 'b', category: 'not_as_described',
  currency: 'VND', amount: '150000', seller_silent: false, policy_version: 'v1', created_at: '2026-11-05T00:00:00Z',
  updated_at: '2026-11-05T00:00:00Z', assigned_to: 'me',
};
const td = {
  domain: { name: 'Prova dispute-service', version: '1', chainId: 43113, salt: '0x1b2d0b1e1e1f92535058c26c3a6dd7a699ab7341a7e919be2e81711d0760722a' },
  types: { DisputeDecision: [
    { name: 'caseId', type: 'bytes32' }, { name: 'action', type: 'uint8' }, { name: 'outcome', type: 'uint8' },
    { name: 'amount', type: 'uint256' }, { name: 'currency', type: 'string' }, { name: 'evidenceHash', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' },
  ] },
  primaryType: 'DisputeDecision',
  message: { caseId: '0x' + '0'.repeat(64), action: 1, outcome: 1, amount: '150000', currency: 'VND', evidenceHash: '0x' + 'e3'.repeat(32) },
};
let theCase: Record<string, unknown>;
let decide: (body: unknown) => unknown;

function route(path: string, opts?: { body?: unknown }) {
  if (path.startsWith('/staff/queue')) return { cases: [theCase] };
  if (path === `/cases/${NO}`) return { case: theCase, your_role: 'admin', messages: null, evidence: null, decisions: null };
  if (path === `/cases/${NO}/timeline`) return { events: [] };
  if (path === `/staff/cases/${NO}/signatures`) return { signatures: [] };
  if (path === '/staff/arbiter-wallets') return { wallets: [{ id: 'w1', account_id: 'me', address: w.address.toLowerCase(), registered_at: '2026-11-05T00:00:00Z', state: 'active' }] };
  if (path.startsWith(`/staff/cases/${NO}/typed-data`)) return td;
  if (path === `/staff/cases/${NO}/decide`) return decide(opts?.body);
  if (path === '/dev/clock') throw new ApiError(404, 'NOT_FOUND', 'not found');
  if (path === '/orders/payment-methods') return { methods: ['vietqr'], sandbox: true };
  throw new Error('unexpected ' + path);
}

const mount = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <DisputeConsoleView lang="EN" onOpenWallets={() => {}} />
  </QueryClientProvider>,
);
const open = async () => fireEvent.click(await screen.findByRole('button', { name: new RegExp(NO) }));
const RATIONALE = 'The delivered files do not match the listing: the buyer showed the archive is empty.';

beforeEach(() => {
  theCase = { ...baseCase };
  decide = () => ({ ...baseCase, status: 'APPEAL_WINDOW' });
  w.sign.mockReset();
  w.sign.mockResolvedValue('0x' + 'ab'.repeat(65));
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (p: string, o?: { body?: unknown }) => route(p, o)) as never);
});
afterEach(cleanup);

describe('DisputeConsoleView', () => {
  it('DisputeConsole_SignedRuling_SignsTheServerPayloadAndPostsTheSignature', async () => {
    mount();
    expect(await screen.findByText(/simulated transactions, no real money/)).toBeTruthy();
    await open();
    fireEvent.click(await screen.findByLabelText(/Refund the buyer/));
    expect(await screen.findByText('What your wallet will sign (EIP-712)')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Rationale/), { target: { value: RATIONALE } });
    fireEvent.click(screen.getByRole('button', { name: /Sign and send ruling/ }));

    await waitFor(() => expect(api).toHaveBeenCalledWith(`/staff/cases/${NO}/decide`, expect.anything()));
    const signed = w.sign.mock.calls[0][0];
    expect(signed.account).toBe(w.address);
    expect(signed.domain.chainId).toBe(BigInt(43113));
    expect(signed.message.amount).toBe(BigInt(150000));
    expect(typeof signed.message.nonce).toBe('bigint');
    const body = vi.mocked(api).mock.calls.find((c) => c[0] === `/staff/cases/${NO}/decide`)![1] as { body: { outcome: string; signature: Record<string, unknown> } };
    expect(body.body.outcome).toBe('favor_buyer');
    expect(body.body.signature.signature).toBe('0x' + 'ab'.repeat(65));
    expect(body.body.signature.evidence_hash).toBe(td.message.evidenceHash);
    expect(body.body.signature.nonce).toBe(signed.message.nonce.toString());
    expect(body.body.signature.deadline).toBe(Number(signed.message.deadline));
    expect(await screen.findByText(/Ruling recorded/)).toBeTruthy();
  });

  it('DisputeConsole_ShortRationale_KeepsSignDisabled', async () => {
    mount();
    await open();
    fireEvent.click(await screen.findByLabelText(/Refund the buyer/));
    fireEvent.change(screen.getByLabelText(/Rationale/), { target: { value: 'too short' } });
    await screen.findByText('What your wallet will sign (EIP-712)');
    expect((screen.getByRole('button', { name: /Sign and send ruling/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('DisputeConsole_StaleCase_ShowsTheServerReason', async () => {
    decide = () => { throw new ApiError(409, 'STALE_CASE', 'the evidence changed since you signed: reload the case and sign again'); };
    mount();
    await open();
    fireEvent.click(await screen.findByLabelText(/Refund the buyer/));
    fireEvent.change(screen.getByLabelText(/Rationale/), { target: { value: RATIONALE } });
    await screen.findByText('What your wallet will sign (EIP-712)');
    fireEvent.click(screen.getByRole('button', { name: /Sign and send ruling/ }));
    expect(await screen.findByText(/evidence changed since you signed/)).toBeTruthy();
  });

  it('DisputeConsole_OwnProposal_CannotApproveIt', async () => {
    theCase = { ...baseCase, status: 'AWAITING_APPROVAL', amount: '5000000', proposed_outcome: 'favor_seller', proposed_by: 'me', proposed_rationale: 'x'.repeat(60) };
    mount();
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'AWAITING_APPROVAL' } });
    await open();
    expect(await screen.findByText(/Four-eyes needs a different admin/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Approve and sign/ })).toBeNull();
  });

  it('DisputeConsole_OtherAdminsProposal_ApprovesWithTheProposedOutcome', async () => {
    theCase = { ...baseCase, status: 'AWAITING_APPROVAL', amount: '5000000', proposed_outcome: 'favor_seller', proposed_by: 'other', proposed_rationale: 'x'.repeat(60) };
    vi.mocked(api).mockImplementation((async (p: string, o?: { body?: unknown }) =>
      p === `/staff/cases/${NO}/approve` ? { ...theCase, status: 'APPEAL_WINDOW' } : route(p, o)) as never);
    mount();
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'AWAITING_APPROVAL' } });
    await open();
    await screen.findByText('What your wallet will sign (EIP-712)');
    expect(api).toHaveBeenCalledWith(`/staff/cases/${NO}/typed-data?action=approve&outcome=favor_seller`);
    fireEvent.click(screen.getByRole('button', { name: /Approve and sign/ }));
    await waitFor(() => expect(api).toHaveBeenCalledWith(`/staff/cases/${NO}/approve`, expect.objectContaining({
      body: expect.objectContaining({ decision: 'approve', signature: expect.objectContaining({ evidence_hash: td.message.evidenceHash }) }),
    })));
  });
});
