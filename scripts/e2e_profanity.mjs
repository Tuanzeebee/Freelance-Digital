// Local-only check of ADR-067 through the real gateway: offensive words typed into a job, a proposal,
// a profile, a skill proposal, an asset and a chat message come back masked, and ordinary text does not.
// Creates two clearly named test accounts via registration/Mailhog (the backend's script-only password
// API, ADR-005) and links a throwaway wallet to the seller. Prints no password, OTP or token.
//   node scripts/e2e_profanity.mjs        (needs the local compose stack with the gateway and Mailhog)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { privateKeyToAccount } from 'viem/accounts';

const base = process.env.E2E_GATEWAY || 'http://127.0.0.1:8080/api/v1';
const mail = process.env.E2E_MAILHOG || 'http://127.0.0.1:8025';
const run = randomUUID().slice(0, 8);

async function call(method, path, token, body, expected, cookie) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'web', ...(token && { Authorization: `Bearer ${token}` }), ...(cookie && { Cookie: cookie }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const json = await res.json().catch(() => ({}));
  if (expected !== undefined) assert.equal(res.status, expected, `${method} ${path}: ${json.error?.code || res.status} ${json.error?.message || ''}`);
  return { status: res.status, data: json.data, cookie: res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
}

async function account(label, role) {
  const email = `profanity-test-${run}-${label}@example.com`;
  const password = `Profanity-Test-${randomUUID()}!9`;
  await call('POST', '/auth/register', null, { email, password, display_name: `Profanity Test ${run} ${label}` }, 202);
  let otp;
  for (let i = 0; i < 30 && !otp; i++) {
    const box = await (await fetch(`${mail}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`)).json();
    otp = box.items?.[0]?.Content?.Body?.match(/:\s*(\d{6})\b/)?.[1];
    if (!otp) await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(otp, 'local verification mail missing');
  await call('POST', '/auth/verify-email', null, { email, otp }, 200);
  const login = await call('POST', '/auth/login', null, { email, password }, 200);
  const me = { token: login.data.access_token, cookie: login.cookie };
  me.id = JSON.parse(Buffer.from(me.token.split('.')[1], 'base64url')).sub;
  await call('PUT', '/me/role', me.token, { role }, 200);
  await refresh(me);
  return me;
}

// New roles and a linked wallet reach the JWT only on refresh.
async function refresh(me) {
  const r = await call('POST', '/auth/refresh', null, undefined, 200, me.cookie);
  me.token = r.data.access_token;
  if (r.cookie) me.cookie = r.cookie;
}

const client = await account('client', 'CLIENT');
const seller = await account('freelancer', 'FREELANCER');
const checks = [];
const check = (what, got, want) => { assert.equal(got, want, what); checks.push(what); };

// Job: create, publish, read as a guest.
const deadline = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const created = await call('POST', '/jobs', client.token, {
  title: `Thiết kế logo vcl ${run}`, category: 'design', project_type: 'one_time', level: 'intermediate',
  description: 'Brief đéo rõ lắm. Cần logo cho các shop, dành cho bố mẹ và người cao lớn.', target_audience: 'đồ ngu',
  figma_url: '', budget_type: 'range', skills: ['Figma'], deliverables: ['File fuck', 'PNG'],
  budget_min_vnd: 1_000_000, budget_max_vnd: 2_000_000, duration_days: 10, deadline,
}, 201);
const job = created.data.job ?? created.data;
check('job title', job.title, `Thiết kế logo *** ${run}`);
check('job description (ordinary words kept)', job.description, 'Brief *** rõ lắm. Cần logo cho các shop, dành cho bố mẹ và người cao lớn.');
check('job target audience', job.target_audience, '** ***');
check('job deliverables', job.deliverables.join('|'), 'File ****|PNG');
await call('POST', `/jobs/${job.id}/publish`, client.token, undefined, 200);
const guest = await call('GET', `/jobs/${job.id}`, null, undefined, 200);
check('job as a guest sees', (guest.data.job ?? guest.data).title, `Thiết kế logo *** ${run}`);

// Proposal cover letter.
const proposal = await call('POST', `/jobs/${job.id}/proposals`, seller.token, {
  price_vnd: 1_500_000, days: 8, cover_letter: 'Brief này đéo rõ nhưng tôi đã làm nhiều logo cho các shop nhỏ, có thể bắt đầu ngay tuần này.',
}, 201);
check('proposal cover letter', proposal.data.cover_letter, 'Brief này *** rõ nhưng tôi đã làm nhiều logo cho các shop nhỏ, có thể bắt đầu ngay tuần này.');

// Profile and skill proposal.
const profile = await call('PATCH', '/profiles/me', seller.token, { display_name: `Seller vcl ${run}`, headline: 'Designer fuck yeah', bio: 'Đeo kính, làm đéo ngừng' }, 200);
check('profile display name', profile.data.display_name, `Seller *** ${run}`);
check('profile headline', profile.data.headline, 'Designer **** yeah');
check('profile bio', profile.data.bio, 'Đeo kính, làm *** ngừng');
const catalog = await call('GET', '/skills', null, undefined, 200);
const category = catalog.data.find((s) => s.category)?.category;
const skill = await call('POST', '/profiles/me/skills/proposals', seller.token, { name: 'Fuck', category });
check('skill proposal that is only an offensive word', skill.status, 400);

// Asset: the seller needs a linked wallet (signed into the JWT).
const wallet = privateKeyToAccount(`0x${randomBytes(32).toString('hex')}`);
const nonce = await call('POST', '/auth/wallets/nonce', seller.token, { address: wallet.address, chainId: 43113 }, 200);
await call('POST', '/auth/wallets', seller.token, { message: nonce.data.message, signature: await wallet.signMessage({ message: nonce.data.message }) });
await refresh(seller);
const categories = await call('GET', '/categories', null, undefined, 200);
const assetCategory = (Array.isArray(categories.data) ? categories.data : categories.data.items)[0].slug;
const asset = await call('POST', '/assets', seller.token, {
  title: `Template đéo đẹp ${run}`, description: 'Source code vcl, chạy cho các shop', category: assetCategory,
  asset_type: 'source_code', tags: ['react', 'FUCK'], license: 'personal',
  file_name: 'bundle.zip', file_size: 1024, sha256: randomBytes(32).toString('hex'),
}, 201);
check('asset title', asset.data.asset.title, `Template *** đẹp ${run}`);
check('asset description', asset.data.asset.description, 'Source code ***, chạy cho các shop');
check('asset tags', asset.data.asset.tags.join('|'), 'react|****');

// Chat: the client writes, the freelancer reads.
const conv = await call('POST', '/chat/conversations', client.token, { peer_id: seller.id }, 201);
await call('POST', `/chat/conversations/${conv.data.id}/messages`, client.token, { body: 'Đ.M sao chưa gửi file, DM mình các bản nháp', client_id: randomUUID() }, 201);
const history = await call('GET', `/chat/conversations/${conv.data.id}/messages?before=0`, seller.token, undefined, 200);
check('chat message as the reader sees it', history.data.at(-1).body, '*** sao chưa gửi file, DM mình các bản nháp');

console.log(`ADR-067 e2e: ${checks.length} checks passed (run ${run}, job ${job.id})`);
