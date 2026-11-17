import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import DisputeConsoleView, { BuyerHistoryNote } from './DisputeConsoleView';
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
  if (path === `/cases/${NO}`) return { case: theCase, your_role: 'admin', messages: null, evidence: null, decisions: null, ...detailExtra };
  if (path === `/cases/${NO}/timeline`) return { events: timeline };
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

let detailExtra: Record<string, unknown> = {};
let timeline: { seq: number; action: string }[] = [];

beforeEach(() => {
  detailExtra = {};
  timeline = [];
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

describe('BuyerHistoryNote (B4.2)', () => {
  const history = { since: '2025-11-15T00:00:00Z', opened: 4, upheld: 1, rejected: 2, withdrawn: 1, open: 0, abusive_strikes: 1 };

  it('BuyerHistory_ShownToStaffInTheCase_WithItsCounts', async () => {
    detailExtra = { buyer_history: history };
    mount();
    await open();
    expect(await screen.findByText("The buyer's other disputes")).toBeTruthy();
    expect(screen.getByText('4 opened · 1 upheld · 2 rejected · 1 withdrawn · 0 running')).toBeTruthy();
    expect(screen.getByText('1 active bad-faith dispute strike(s).')).toBeTruthy();
    expect(screen.getByText('For context only; decide this case on its own evidence.')).toBeTruthy();
  });

  it('BuyerHistory_FirstDispute_SaysSo', () => {
    render(<BuyerHistoryNote lang="VN" h={{ ...history, opened: 0, upheld: 0, rejected: 0, withdrawn: 0, abusive_strikes: 0 }} />);
    expect(screen.getByText('Đây là khiếu nại đầu tiên của người mua này.')).toBeTruthy();
    expect(screen.queryByText(/khiếu nại ác ý/)).toBeNull();
  });

  it('BuyerHistory_Absent_NothingRendered', async () => {
    mount(); // a violation case, or a server that does not send it
    await open();
    await screen.findByText(new RegExp(NO));
    expect(screen.queryByText("The buyer's other disputes")).toBeNull();
  });
});

describe('Bad-faith record (B4.3)', () => {
  const rulingForSeller = [{ stage: 'initial', decided_via: 'moderator', outcome: 'favor_seller', rationale: 'r', policy_version: 'v1', created_at: '2026-11-05T00:00:00Z' }];
  const ABUSE = 'The buyer used the bundle for a week and then disputed it as broken without any evidence.';

  it('BadFaith_ClosedRulingForSeller_AdminRecordsWithARationale', async () => {
    theCase = { ...baseCase, status: 'CLOSED' };
    detailExtra = { decisions: rulingForSeller };
    mount();
    await open();
    const record = await screen.findByRole('button', { name: 'Record as bad faith' });
    expect((record as HTMLButtonElement).disabled).toBe(true); // no rationale yet
    fireEvent.change(screen.getByPlaceholderText('Rationale (at least 50 characters)'), { target: { value: `  ${ABUSE}  ` } });
    fireEvent.click(record);
    await waitFor(() => expect(api).toHaveBeenCalledWith(`/staff/cases/${NO}/buyer-abuse`, { body: { rationale: ABUSE } }));
  });

  it('BadFaith_AlreadyRecorded_OffersTheRevoke', async () => {
    theCase = { ...baseCase, status: 'FINAL' };
    detailExtra = { decisions: rulingForSeller };
    timeline = [{ seq: 1, action: 'decided' }, { seq: 2, action: 'buyer_abuse_recorded' }];
    mount();
    await open();
    fireEvent.change(await screen.findByPlaceholderText('Rationale (at least 50 characters)'), { target: { value: ABUSE } });
    fireEvent.click(screen.getByRole('button', { name: 'Revoke the record' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith(`/staff/cases/${NO}/buyer-abuse/revoke`, { body: { rationale: ABUSE } }));
  });

  it('BadFaith_NotOffered_ForAnOpenCaseOrABuyerWinOrAnAgreement', async () => {
    for (const [status, decisions] of [
      ['APPEAL_WINDOW', rulingForSeller],
      ['CLOSED', [{ ...rulingForSeller[0], outcome: 'favor_buyer' }]],
      ['CLOSED', [{ ...rulingForSeller[0], decided_via: 'agreement' }]],
    ] as const) {
      theCase = { ...baseCase, status };
      detailExtra = { decisions };
      mount();
      await open();
      await screen.findByRole('heading', { name: NO }); // the case has loaded
      expect(screen.queryByRole('region', { name: 'Bad-faith dispute' }), `${status}/${decisions[0].outcome}/${decisions[0].decided_via}`).toBeNull();
      cleanup();
    }
  });
});

describe('Open by case number', () => {
  it('OpenByNumber_OpensAnyCase_ClosedOnesIncluded', async () => {
    theCase = { ...baseCase, status: 'CLOSED' };
    mount();
    const box = screen.getByLabelText('Case number');
    const go = screen.getByRole('button', { name: 'Open' });
    fireEvent.change(box, { target: { value: 'not-a-case' } });
    expect((go as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(box, { target: { value: ` ${NO.toLowerCase()} ` } });
    fireEvent.click(go);
    expect(await screen.findByRole('heading', { name: NO })).toBeTruthy();
  });
});

describe('Appeal review (C1)', () => {
  const appealed = {
    evidence: [{ id: 'ev-new', party: 'seller', kind: 'file', filename: 'build-log.txt', content_hash: '', scan_status: 'clean', visibility: 'parties', created_at: '2026-11-07T00:00:00Z' }],
    decisions: [{ stage: 'initial', decided_via: 'moderator', outcome: 'favor_buyer', rationale: 'r'.repeat(60), policy_version: 'v1', created_at: '2026-11-06T00:00:00Z', decided_by: 'mod' }],
    appeals: [{ party: 'seller', reason: 'The ruling ignored the build log that shows the bundle runs.', new_evidence_ids: ['ev-new'], created_at: '2026-11-07T01:00:00Z' }],
  };
  const openStatus = async (status: string) => {
    mount();
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: status } });
    await open();
    await screen.findByRole('heading', { name: NO });
  };

  it('Appeal_Appealed_AdminReadsTheAppealAndTakesIt', async () => {
    theCase = { ...baseCase, status: 'APPEALED', assigned_to: 'mod' };
    detailExtra = appealed;
    vi.mocked(api).mockImplementation((async (p: string, o?: { body?: unknown }) =>
      p === `/staff/cases/${NO}/claim` ? { ...theCase, status: 'IN_APPEAL_REVIEW', assigned_to: 'me' } : route(p, o)) as never);
    await openStatus('APPEALED');
    const list = screen.getByRole('region', { name: 'Appeals' });
    expect(list.textContent).toContain('The ruling ignored the build log');
    expect(list.textContent).toContain('build-log.txt');
    fireEvent.click(screen.getByRole('button', { name: 'Take the appeal' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith(`/staff/cases/${NO}/claim`, { method: 'POST' }));
  });

  it('Appeal_FirstDecider_CannotTakeIt', async () => {
    theCase = { ...baseCase, status: 'APPEALED' };
    detailExtra = { ...appealed, decisions: [{ ...appealed.decisions[0], decided_by: 'mod', second_approver: 'me' }] };
    await openStatus('APPEALED');
    expect(screen.getByText(/You made or approved the first ruling/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take the appeal' })).toBeNull();
  });

  it('Appeal_Moderator_IsToldOnlyAdminsReview', async () => {
    theCase = { ...baseCase, status: 'APPEALED' };
    detailExtra = { ...appealed, your_role: 'moderator' };
    await openStatus('APPEALED');
    expect(screen.getByText(/Only admins review appeals/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take the appeal' })).toBeNull();
  });

  it('Appeal_HeldByAnotherAdmin_NoRulingForm', async () => {
    theCase = { ...baseCase, status: 'IN_APPEAL_REVIEW', assigned_to: 'other' };
    detailExtra = appealed;
    await openStatus('IN_APPEAL_REVIEW');
    expect(screen.getByText(/Another admin holds this appeal/)).toBeTruthy();
    expect(screen.queryByLabelText(/Refund the buyer/)).toBeNull();
  });

  it('Appeal_Mine_ShowsTheRulingForm', async () => {
    theCase = { ...baseCase, status: 'IN_APPEAL_REVIEW', assigned_to: 'me' };
    detailExtra = appealed;
    await openStatus('IN_APPEAL_REVIEW');
    expect(await screen.findByLabelText(/Refund the buyer/)).toBeTruthy();
  });
});

describe('Violation flow (C2)', () => {
  const VIO = { ...baseCase, kind: 'violation', category: 'copyright', currency: undefined, amount: undefined, buyer_id: undefined };
  const report = (id: string, guest: boolean, extra: Record<string, unknown> = {}) => ({
    id, guest, reporter_id: guest ? undefined : 'rep', claim_type: 'copyright', is_rights_holder: true,
    original_url: 'https://example.com/original', statement: `Statement of ${id}: this bundle copies my published theme.`, created_at: '2026-11-05T00:00:00Z', ...extra,
  });
  const posts: Record<string, unknown> = {};
  const openStatus = async (status: string) => {
    vi.mocked(api).mockImplementation((async (p: string, o?: { body?: unknown }) => {
      if (p.startsWith(`/staff/cases/${NO}/`) && !p.includes('typed-data') && !p.includes('signatures')) { posts[p] = o?.body; return theCase; }
      return route(p, o);
    }) as never);
    mount();
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: status } });
    await open();
    await screen.findByRole('heading', { name: NO });
  };
  beforeEach(() => { for (const k of Object.keys(posts)) delete posts[k]; });

  it('Violation_InReview_ShowsTheReportsToTheModerator', async () => {
    theCase = { ...VIO };
    detailExtra = { reports: [report('r1', false), report('r2', true, { original_url: 'javascript:alert(1)' })] };
    await openStatus('IN_REVIEW');
    const list = screen.getByRole('region', { name: 'Reports' });
    expect(list.textContent).toContain('Statement of r1');
    expect(list.textContent).toContain('Copyright infringement');
    expect(list.textContent).toContain('rights holder');
    const links = list.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://example.com/original');
    expect(links[0].getAttribute('rel')).toContain('noreferrer');
    expect(list.textContent).toContain('javascript:alert(1)');
  });

  it('Violation_Reject_MarksChosenReportsAsBadFaith', async () => {
    theCase = { ...VIO };
    detailExtra = { reports: [report('r1', false), report('r2', true), report('r3', false, { bad_faith_at: '2026-11-06T00:00:00Z' })] };
    await openStatus('IN_REVIEW');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm violation' }));
    expect(screen.queryByText(/Reports filed in bad faith/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reject report' }));
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    fireEvent.click(screen.getByLabelText(/Report 2/));
    fireEvent.change(screen.getByLabelText('Rationale'), { target: { value: RATIONALE } });
    fireEvent.click(screen.getByRole('button', { name: 'Send ruling' }));
    await waitFor(() => expect(posts[`/staff/cases/${NO}/decide`]).toEqual({ outcome: 'reject_violation', rationale: RATIONALE, bad_faith_reports: ['r2'] }));
  });

  it('Violation_Confirm_SendsNoBadFaithList', async () => {
    theCase = { ...VIO };
    detailExtra = { reports: [report('r1', false)] };
    await openStatus('IN_REVIEW');
    fireEvent.click(screen.getByRole('button', { name: 'Reject report' }));
    fireEvent.click(screen.getByLabelText(/Report 1/));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm violation' }));
    fireEvent.change(screen.getByLabelText('Rationale'), { target: { value: RATIONALE } });
    fireEvent.click(screen.getByRole('button', { name: 'Send ruling' }));
    await waitFor(() => expect(posts[`/staff/cases/${NO}/decide`]).toEqual({ outcome: 'confirm_violation', rationale: RATIONALE }));
  });

  it('Violation_RequestInfo_GuestReporterCannotBeAsked', async () => {
    theCase = { ...VIO };
    detailExtra = { reports: [report('r1', true)] };
    await openStatus('IN_REVIEW');
    expect((screen.getByRole('radio', { name: 'Reporter' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('radio', { name: 'Seller' }).getAttribute('aria-checked')).toBe('true');
    const send = screen.getByRole('button', { name: 'Send question' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Question'), { target: { value: '  Do you hold a licence for the icons?  ' } });
    fireEvent.click(send);
    await waitFor(() => expect(posts[`/staff/cases/${NO}/request-info`]).toEqual({ party: 'seller', message: 'Do you hold a licence for the icons?' }));
    expect(await screen.findByText(/Question sent/)).toBeTruthy();
  });

  it('Violation_RequestInfo_RegisteredReporterIsTheDefault', async () => {
    theCase = { ...VIO };
    detailExtra = { reports: [report('r1', true), report('r2', false)] };
    await openStatus('IN_REVIEW');
    expect(screen.getByRole('radio', { name: 'Reporter' }).getAttribute('aria-checked')).toBe('true');
  });

  it('Violation_AwaitingInfo_SaysWhoIsAsked', async () => {
    theCase = { ...VIO, status: 'AWAITING_INFO', awaiting_party: 'reporter' };
    await openStatus('AWAITING_INFO');
    expect(screen.getByText(/Waiting for the reporter to answer/)).toBeTruthy();
  });

  it('Violation_Confirmed_AdminProposesRemoval', async () => {
    theCase = { ...VIO, status: 'CONFIRMED', assigned_to: 'mod' };
    await openStatus('CONFIRMED');
    fireEvent.click(screen.getByRole('button', { name: 'Propose removal' }));
    fireEvent.change(screen.getByLabelText('Rationale'), { target: { value: RATIONALE } });
    fireEvent.click(screen.getByRole('button', { name: 'Send proposal' }));
    await waitFor(() => expect(posts[`/staff/cases/${NO}/enforce`]).toEqual({ rationale: RATIONALE }));
    expect(await screen.findByText(/Removal proposed/)).toBeTruthy();
  });

  it('Violation_Confirmed_AdminMayOverruleWithAReject', async () => {
    theCase = { ...VIO, status: 'CONFIRMED' };
    await openStatus('CONFIRMED');
    fireEvent.click(screen.getByRole('button', { name: 'Reject report' }));
    fireEvent.change(screen.getByLabelText('Rationale'), { target: { value: RATIONALE } });
    fireEvent.click(screen.getByRole('button', { name: 'Send ruling' }));
    await waitFor(() => expect(posts[`/staff/cases/${NO}/decide`]).toEqual({ outcome: 'reject_violation', rationale: RATIONALE }));
  });

  it('Violation_OtherAdminsProposal_ApproveOrDeclineWithANote', async () => {
    theCase = { ...VIO, status: 'CONFIRMED', proposed_by: 'other', proposed_outcome: 'confirm_violation', proposed_rationale: 'The theme is copied file for file from the reporter.', proposed_at: '2026-11-06T00:00:00Z' };
    await openStatus('CONFIRMED');
    expect(screen.getByText('The theme is copied file for file from the reporter.')).toBeTruthy();
    const decline = screen.getByRole('button', { name: 'Decline' }) as HTMLButtonElement;
    expect(decline.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'short' } });
    expect(decline.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: 'The licence the seller sent covers it.' } });
    fireEvent.click(decline);
    await waitFor(() => expect(posts[`/staff/cases/${NO}/approve`]).toEqual({ decision: 'reject', note: 'The licence the seller sent covers it.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve removal' }));
    await waitFor(() => expect(posts[`/staff/cases/${NO}/approve`]).toEqual({ decision: 'approve' }));
  });

  it('Violation_OwnProposal_WaitsForAnotherAdmin', async () => {
    theCase = { ...VIO, status: 'CONFIRMED', proposed_by: 'me', proposed_rationale: 'Copied file for file.' };
    await openStatus('CONFIRMED');
    expect(screen.getByText(/You proposed the removal/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve removal' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Propose removal' })).toBeNull();
  });

  it('Violation_Confirmed_ModeratorOnlyWatches', async () => {
    theCase = { ...VIO, status: 'CONFIRMED' };
    detailExtra = { your_role: 'moderator' };
    await openStatus('CONFIRMED');
    expect(screen.getByText(/Removal takes two admins/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Propose removal' })).toBeNull();
  });
});

describe('Post-release claim ruling (ADR-053)', () => {
  const pr = { ...baseCase, kind: 'post_release', category: 'not_working', amount: '8000', max_amount: '13800' };
  const pick = async (name: RegExp) => fireEvent.click(await screen.findByLabelText(name));

  it('PostRelease_FavorBuyer_AmountDefaultsToTheRequestAndIsSentAndSigned', async () => {
    theCase = { ...pr };
    let body: Record<string, unknown> = {};
    decide = (b) => { body = b as Record<string, unknown>; return { ...pr, status: 'AWAITING_APPROVAL' }; };
    mount();
    await open();
    expect((await screen.findAllByText(/Post-release claim/)).length).toBeGreaterThan(0);
    await pick(/Refund the buyer/);
    const box = screen.getByLabelText('Amount to refund') as HTMLInputElement;
    expect(box.value).toBe('8000');
    expect(screen.getByText(/1 to 13[.,]800/)).toBeTruthy();
    fireEvent.change(box, { target: { value: '6900' } });
    await waitFor(() => expect(api).toHaveBeenCalledWith(`/staff/cases/${NO}/typed-data?action=decide&outcome=favor_buyer&amount=6900`));
    fireEvent.change(screen.getByLabelText(/Rationale/), { target: { value: RATIONALE } });
    fireEvent.click(screen.getByRole('button', { name: /Sign and send ruling/ }));
    await waitFor(() => expect(body.amount).toBe('6900'));
  });

  it('PostRelease_AmountAboveTheCeiling_BlocksSigning', async () => {
    theCase = { ...pr };
    mount();
    await open();
    await screen.findAllByText(/Post-release claim/);
    await pick(/Refund the buyer/);
    fireEvent.change(screen.getByLabelText('Amount to refund'), { target: { value: '20000' } });
    fireEvent.change(screen.getByLabelText(/Rationale/), { target: { value: RATIONALE } });
    expect((screen.getByRole('button', { name: /Sign and send ruling/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('PostRelease_FavorSeller_NoAmountField_NoAmountSent', async () => {
    theCase = { ...pr };
    let body: Record<string, unknown> = {};
    decide = (b) => { body = b as Record<string, unknown>; return { ...pr, status: 'AWAITING_APPROVAL' }; };
    mount();
    await open();
    await screen.findAllByText(/Post-release claim/);
    await pick(/Release to the seller/);
    expect(screen.queryByLabelText('Amount to refund')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Rationale/), { target: { value: RATIONALE } });
    await screen.findByText('What your wallet will sign (EIP-712)');
    fireEvent.click(screen.getByRole('button', { name: /Sign and send ruling/ }));
    await waitFor(() => expect(body.outcome).toBe('favor_seller'));
    expect(body.amount).toBeUndefined();
  });

  it('OrderDispute_FavorBuyer_HasNoAmountField', async () => {
    mount();
    await open();
    await pick(/Refund the buyer/);
    expect(screen.queryByLabelText('Amount to refund')).toBeNull();
  });

  it('PostRelease_Approval_ShowsAndSignsTheProposedAmount', async () => {
    theCase = { ...pr, status: 'AWAITING_APPROVAL', proposed_outcome: 'favor_buyer', proposed_amount: '6900', proposed_by: 'other', proposed_rationale: 'x'.repeat(60) };
    mount();
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'AWAITING_APPROVAL' } });
    await open();
    expect(await screen.findByText(/Refund 6[.,]900/)).toBeTruthy();
    await waitFor(() => expect(api).toHaveBeenCalledWith(`/staff/cases/${NO}/typed-data?action=approve&outcome=favor_buyer&amount=6900`));
  });
});
