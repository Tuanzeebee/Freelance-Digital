import { describe, expect, it } from 'vitest';

import orderDoc from './__fixtures__/order-proof.json';
import caseDoc from './__fixtures__/case-proof.json';
import { goJSON, verifyProof, type Proof, type Rpc } from './verifyProof';

// Real proofs served by the p3e2e stack (built by the Go services, verified by
// scripts/verify_proof.py on 2026-11-05). The RPC below answers like the chain
// did for their anchor txs: data = Merkle root, sender = the anchor key.
const order = orderDoc.data as unknown as Proof;
const kase = caseDoc.data as unknown as Proof;

function chainFor(p: Proof, patch: { status?: string; input?: string; from?: string; chainId?: string } = {}): Rpc {
  const txs = new Map(p.events.filter((e) => e.anchor).map((e) => [e.anchor!.tx_hash, e.anchor!]));
  return async (method, params) => {
    if (method === 'eth_chainId') return patch.chainId ?? '0xa869';
    const a = txs.get(params[0] as string);
    if (!a) return null;
    if (method === 'eth_getTransactionByHash') return { input: patch.input ?? `0x${a.merkle_root}`, from: patch.from ?? a.anchored_by };
    return { status: patch.status ?? '0x1' };
  };
}
const clone = (p: Proof): Proof => JSON.parse(JSON.stringify(p));

describe('verifyProof', () => {
  it('verifyProof_RealOrderProof_Verified', async () => {
    const v = await verifyProof(order, chainFor(order));
    expect(v.verdict).toBe('verified');
    expect(v.events).toHaveLength(order.events.length);
  });

  it('verifyProof_RealCaseProof_Verified', async () => {
    expect((await verifyProof(kase, chainFor(kase))).verdict).toBe('verified');
  });

  it('verifyProof_EditedEvent_FailsAtThatEvent', async () => {
    const p = clone(kase);
    p.events[2].public_summary += ' (edited)';
    const v = await verifyProof(p, chainFor(kase));
    expect(v.verdict).toBe('failed');
    expect(v.events[2]).toMatchObject({ state: 'bad', reason: expect.stringMatching(/history edited/) });
    expect(v.events[1].state).toBe('ok');
  });

  it('verifyProof_TxWithOtherDataOrSender_Fails', async () => {
    expect((await verifyProof(order, chainFor(order, { input: '0x' + '00'.repeat(32) }))).verdict).toBe('failed');
    expect((await verifyProof(order, chainFor(order, { from: '0x' + '11'.repeat(20) }))).verdict).toBe('failed');
    expect((await verifyProof(order, chainFor(order, { status: '0x0' }))).verdict).toBe('failed');
    expect((await verifyProof(order, chainFor(order, { chainId: '0x1' }))).verdict).toBe('failed');
  });

  it('verifyProof_PublishedAnchorAddressMismatch_Fails', async () => {
    const v = await verifyProof(order, chainFor(order), '0x' + '22'.repeat(20));
    expect(v.events[0].reason).toMatch(/published anchor address/);
  });

  it('verifyProof_NotAnchoredYet_Pending', async () => {
    const p = clone(order);
    p.events[p.events.length - 1].anchor = null;
    expect((await verifyProof(p, chainFor(order))).verdict).toBe('pending');
  });

  it('goJSON_HtmlCharacters_EscapedLikeGo', () => {
    expect(goJSON({ s: '<a&b> ', v: 'Tiếng Việt' })).toBe('{"s":"\\u003ca\\u0026b\\u003e\\u2028","v":"Tiếng Việt"}');
  });
});
