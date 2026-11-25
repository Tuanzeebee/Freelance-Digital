#!/usr/bin/env node
// x402 demo agent (ADR-063 §x402): buys one Prova similarity check for
// 0.01 testnet USDC on Avalanche Fuji, without a Prova account.
//
//   AGENT_PRIVATE_KEY=0x… node scripts/x402-agent/agent.mjs <file> <lang> [url] [--replay]
//
// --replay sends the same payment a second time; it must come back 402 nonce_used.
// The key and the signature are never printed.
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { privateKeyToAccount } from 'viem/accounts';

const args = process.argv.slice(2).filter((a) => a !== '--replay');
const replay = process.argv.includes('--replay');
const [file, lang, url = process.env.X402_URL || 'http://localhost:8080/api/v1/x402/similarity/check'] = args;
if (!file || !lang || !process.env.AGENT_PRIVATE_KEY) {
  console.error('usage: AGENT_PRIVATE_KEY=0x… node scripts/x402-agent/agent.mjs <file> <lang> [url] [--replay]');
  process.exit(2);
}
const account = privateKeyToAccount(process.env.AGENT_PRIVATE_KEY);
const body = JSON.stringify({ text: readFileSync(file, 'utf8'), lang });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const unb64 = (s) => JSON.parse(Buffer.from(s, 'base64').toString('utf8'));
const post = (headers = {}) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });

console.log(`agent ${account.address} → ${url}`);
const first = await post();
if (first.status !== 402) {
  console.error(`expected 402, got ${first.status}: ${await first.text()}`);
  process.exit(1);
}
const required = unb64(first.headers.get('PAYMENT-REQUIRED'));
const req = required.accepts.find((a) => a.scheme === 'exact' && a.network === 'eip155:43113');
if (!req) {
  console.error('no Fuji testnet "exact" offer; refusing to pay anywhere else');
  process.exit(1);
}
console.log(`402: pay ${Number(req.amount) / 1e6} testnet USDC to ${req.payTo} (${req.network})`);

const now = Math.floor(Date.now() / 1000);
const authorization = {
  from: account.address,
  to: req.payTo,
  value: req.amount,
  validAfter: String(now - 60),
  validBefore: String(now + req.maxTimeoutSeconds),
  nonce: `0x${randomBytes(32).toString('hex')}`,
};
const signature = await account.signTypedData({
  domain: { name: req.extra.name, version: req.extra.version, chainId: 43113, verifyingContract: req.asset },
  types: {
    TransferWithAuthorization: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'validAfter', type: 'uint256' },
      { name: 'validBefore', type: 'uint256' },
      { name: 'nonce', type: 'bytes32' },
    ],
  },
  primaryType: 'TransferWithAuthorization',
  message: {
    ...authorization,
    value: BigInt(authorization.value),
    validAfter: BigInt(authorization.validAfter),
    validBefore: BigInt(authorization.validBefore),
  },
});
const payment = b64({ x402Version: 2, resource: required.resource, accepted: req, payload: { signature, authorization } });

const paid = await post({ 'PAYMENT-SIGNATURE': payment });
const text = await paid.text();
console.log(`paid request: ${paid.status}`);
console.log(text);
const settled = paid.headers.get('PAYMENT-RESPONSE');
if (settled) {
  const r = unb64(settled);
  console.log(`settled by ${r.payer}: https://testnet.snowtrace.io/tx/${r.transaction}`);
}
if (!paid.ok) process.exit(1);

if (replay) {
  const again = await post({ 'PAYMENT-SIGNATURE': payment });
  const reason = again.headers.get('PAYMENT-REQUIRED') ? unb64(again.headers.get('PAYMENT-REQUIRED')).error : '';
  console.log(`replay of the same payment: ${again.status} ${reason}`);
  if (again.status !== 402 || reason !== 'nonce_used') process.exit(1);
}
