import { describe, expect, it } from 'vitest';
import { hashTypedData, recoverTypedDataAddress } from 'viem';

import { b64ToHex, newNonce, signActionFor, signatureDeadline, toSignable, type ServerTypedData } from './disputes';

// The same vector services/dispute-service/internal/eip712/eip712_test.go pins
// (digest and Anvil #1 signature produced with viem outside the repo).
const decisionTD: ServerTypedData = {
  domain: { name: 'Prova dispute-service', version: '1', chainId: 43113 },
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
    expect(hashTypedData(td as never)).toBe('0x0749a5a70dbaa874758c1d8058c2afddcab6ee5f365897e9cb0f5cabc08f7230');
    const signer = await recoverTypedDataAddress({
      ...td,
      signature: '0xfa6568a9156e7757b68428f2aeb92cb550f38a23fa068f7eaf788c1f17a9097467fc00791d6210053590bacbcac1b40047dd529b46a59c26752bc757f5a6e9021b',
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
