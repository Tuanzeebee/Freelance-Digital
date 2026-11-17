import { describe, expect, it } from 'vitest';
import { hashTypedData, recoverTypedDataAddress } from 'viem';

import { appealStep, b64ToHex, canAskReporter, violationStep, newNonce, signActionFor, signatureDeadline, toSignable, type ServerTypedData } from './disputes';

// The same vector services/dispute-service/internal/eip712/eip712_test.go pins
// (chain 43113, the "test" environment salt; digest and Anvil #1 signature produced with viem outside the repo).
const decisionTD: ServerTypedData = {
  domain: { name: 'Prova dispute-service', version: '1', chainId: 43113, salt: '0x1b2d0b1e1e1f92535058c26c3a6dd7a699ab7341a7e919be2e81711d0760722a' },
  types: {
    DisputeDecision: [
      { name: 'caseId', type: 'bytes32' }, { name: 'action', type: 'uint8' }, { name: 'outcome', type: 'uint8' },
      { name: 'amount', type: 'uint256' }, { name: 'currency', type: 'string' }, { name: 'evidenceHash', type: 'bytes32' },
      { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' },
    ],
  },
  primaryType: 'DisputeDecision',
  message: {
    caseId: '0x0000000000000000000000000000000001234567' + '89abcdef0123456789abcdef',
    action: 1,
    outcome: 1,
    amount: '150000', // the server sends uint256 as a decimal string
    currency: 'VND',
    evidenceHash: '0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  },
};

describe('toSignable', () => {
  it('toSignable_GoVector_HashesToTheServerDigest', async () => {
    const td = toSignable(decisionTD, '123456789012345678901234567890', 1793851200);
    expect(hashTypedData(td as never)).toBe('0x196d95c50f1f382b472a40bfff7c018a34172641d7b8ab7eab22421511510aa8');
    const signer = await recoverTypedDataAddress({
      ...td,
      signature: '0x55ecb6be60bdafc27a867b0ea1454bc38f0a525a4741ac8b528c441cc23dd9b9096ebdb71e7002faba441c2c13581737afa4c006c8431b9a95761dfbcf3bbfbd1b',
    });
    expect(signer).toBe('0x70997970C51812dc3A010C7d01b50e0d17dc79C8');
  });

  it('toSignable_MissingField_Throws', () => {
    const message = { ...decisionTD.message };
    delete message.amount;
    expect(() => toSignable({ ...decisionTD, message }, '1', 1)).toThrow(/amount/);
  });

  it('toSignable_ChangedAmount_ChangesTheDigest', () => {
    const base = hashTypedData(toSignable(decisionTD, '1', 1) as never);
    const other = hashTypedData(toSignable({ ...decisionTD, message: { ...decisionTD.message, amount: '150001' } }, '1', 1) as never);
    expect(other).not.toBe(base);
  });
});

describe('helpers', () => {
  it('newNonce_16RandomBytes_Is128BitDecimal', () => {
    expect(newNonce((a) => a.fill(0xff))).toBe((BigInt(2) ** BigInt(128) - BigInt(1)).toString());
    expect(newNonce((a) => a.fill(0))).toBe('0');
    expect(newNonce()).toMatch(/^\d+$/);
  });

  it('signatureDeadline_RealClock_IsTenMinutesAhead', () => {
    expect(signatureDeadline(1_000_000)).toBe(1000 + 600);
  });

  it('signActionFor_Status_PicksTheSignedAction', () => {
    expect(signActionFor('IN_REVIEW')).toBe('decide');
    expect(signActionFor('IN_APPEAL_REVIEW')).toBe('appeal_decide');
    expect(signActionFor('AWAITING_APPROVAL')).toBe('approve');
    expect(signActionFor('APPEAL_WINDOW')).toBeNull();
  });

  it('b64ToHex_GoBytes_BecomeHex', () => {
    expect(b64ToHex('AAH/')).toBe('0x0001ff');
    expect(b64ToHex('')).toBe('');
  });
});

describe('bad-faith record helpers (B4.3)', () => {
  const ev = (action: string) => ({ action }) as unknown as import('./disputes').TimelineEvent;
  it('AbuseRecord_TheLastOfTheTwoActionsWins', async () => {
    const { abuseRecord } = await import('./disputes');
    expect(abuseRecord(undefined)).toBe('none');
    expect(abuseRecord([ev('opened'), ev('decided')])).toBe('none');
    expect(abuseRecord([ev('decided'), ev('buyer_abuse_recorded')])).toBe('recorded');
    expect(abuseRecord([ev('buyer_abuse_recorded'), ev('message'), ev('buyer_abuse_revoked')])).toBe('revoked');
  });

  it('CanRecordAbuse_OnlyAdminsOnAClosedRulingForTheSeller', async () => {
    const { canRecordAbuse } = await import('./disputes');
    const ruling = { stage: 'appeal', decided_via: 'admin', outcome: 'favor_seller', rationale: 'r', policy_version: 'v1', created_at: '' };
    const d = (over: Record<string, unknown> = {}, decisions = [ruling]) =>
      ({ your_role: 'admin', case: { kind: 'order_dispute', status: 'FINAL' }, decisions, ...over }) as never;
    expect(canRecordAbuse(d())).toBe(true);
    expect(canRecordAbuse(d({ your_role: 'moderator' }))).toBe(false);
    expect(canRecordAbuse(d({ case: { kind: 'violation', status: 'CLOSED' } }))).toBe(false);
    expect(canRecordAbuse(d({ case: { kind: 'order_dispute', status: 'APPEALED' } }))).toBe(false);
    // the ruling in force is the last one: an appeal that turned it to the buyer wins
    expect(canRecordAbuse(d({}, [ruling, { ...ruling, outcome: 'favor_buyer' }]))).toBe(false);
    expect(canRecordAbuse(d({}, [{ ...ruling, decided_via: 'agreement' }]))).toBe(false);
    expect(canRecordAbuse(d({}, []))).toBe(false);
  });
});

describe('appealStep (C1)', () => {
  const at = (status: string, extra: Record<string, unknown> = {}) => ({
    case: { status, assigned_to: undefined, ...extra } as never,
    decisions: [{ stage: 'initial', decided_by: 'first', second_approver: 'second' }] as never,
    your_role: 'admin',
  });
  it('AppealStep_NotAnAppeal_IsNull', () => {
    expect(appealStep(at('IN_REVIEW'), 'me')).toBeNull();
    expect(appealStep(at('APPEAL_WINDOW'), 'me')).toBeNull();
  });
  it('AppealStep_OnlyAdminsAndNeverTheFirstDeciders', () => {
    expect(appealStep({ ...at('APPEALED'), your_role: 'moderator' }, 'me')).toBe('admin_only');
    expect(appealStep(at('APPEALED'), 'first')).toBe('ruled_first');
    expect(appealStep(at('IN_APPEAL_REVIEW', { assigned_to: 'second' }), 'second')).toBe('ruled_first');
  });
  it('AppealStep_ClaimThenMineOrHeld', () => {
    expect(appealStep(at('APPEALED', { assigned_to: 'old-moderator' }), 'me')).toBe('claim');
    expect(appealStep(at('IN_APPEAL_REVIEW', { assigned_to: 'me' }), 'me')).toBe('mine');
    expect(appealStep(at('IN_APPEAL_REVIEW', { assigned_to: 'other' }), 'me')).toBe('held');
  });
  it('AppealStep_NoSession_NeverMatchesAMissingDecider', () => {
    expect(appealStep({ ...at('APPEALED'), decisions: [{ stage: 'initial' }] as never }, undefined)).toBe('claim');
  });
});

describe('violationStep (C2)', () => {
  const v = (status: string, extra: Record<string, unknown> = {}, role = 'admin') => ({ case: { kind: 'violation', status, ...extra } as never, your_role: role });
  it('ViolationStep_OrderDisputeOrReview_IsNull', () => {
    expect(violationStep({ case: { kind: 'order_dispute', status: 'CONFIRMED' } as never, your_role: 'admin' }, 'me')).toBeNull();
    expect(violationStep(v('IN_REVIEW'), 'me')).toBeNull();
  });
  it('ViolationStep_Confirmed_TwoDifferentAdmins', () => {
    expect(violationStep(v('CONFIRMED'), 'me')).toBe('propose');
    expect(violationStep(v('CONFIRMED', { proposed_by: 'me' }), 'me')).toBe('own_proposal');
    expect(violationStep(v('CONFIRMED', { proposed_by: 'other' }), 'me')).toBe('approve');
    expect(violationStep(v('CONFIRMED', {}, 'moderator'), 'me')).toBe('admin_only');
  });
  it('ViolationStep_AwaitingInfo', () => {
    expect(violationStep(v('AWAITING_INFO', {}, 'moderator'), 'me')).toBe('awaiting_info');
  });
  it('CanAskReporter_OnlyWhenSomeReporterHasAnAccount', () => {
    const r = (guest?: boolean) => ({ guest, claim_type: 'copyright', is_rights_holder: true, statement: 's', created_at: '' });
    expect(canAskReporter([r(true)])).toBe(false);
    expect(canAskReporter([r(true), r(false)])).toBe(true);
    expect(canAskReporter([r(undefined)])).toBe(false);
    expect(canAskReporter(null)).toBe(false);
  });
});
