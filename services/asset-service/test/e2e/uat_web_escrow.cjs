// Web UAT of the verified escrow workflow on the real p3e2e stack (P9a).
// Real gateway, services, accounts (register -> Mailhog OTP -> login; staff roles
// via account_roles like e2e_admin.py) and the production web build. Wallets are
// EIP-1193 providers injected into the page that sign eth_signTypedData_v4 with a
// fresh random key per run, which is what MetaMask does after the user clicks Sign.
//
// Needs:
//   playwright-core: a root devDependency (`npm install` at the repo root)
//   a Chromium (CHROME=<path to chrome.exe>, default: Playwright's chromium-1248;
//     `npx playwright-core install chromium` fetches one)
//   the web built against the stack and served on :3100:
//     cd apps/web && NEXT_DIST_DIR=.next-uat API_PROXY_URL=http://localhost:28080 //       NEXT_PUBLIC_FUJI_RPC=http://localhost:8545 npm run build && NEXT_DIST_DIR=.next-uat npx next start -p 3100
//   optional, the strict mode: dispute-service with DISPUTE_DECISION_SIGNATURE=required
// Run: node uat_web_escrow.cjs   (screenshots in $TMPDIR/prova-uat)
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = 'http://localhost:3100';
const GW = 'http://localhost:28080/api/v1';
const MAILHOG = 'http://localhost:28025';
const PW = 'Correct-Horse-Battery-9';
const RUN = crypto.randomBytes(4).toString('hex');
const OUT = path.join(require('os').tmpdir(), 'prova-uat');
require('fs').mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  -> ${info}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const psql = (sql) => execFileSync('docker', ['exec', 'p3e2e-postgres-1', 'psql', '-U', 'freelance', '-tAc', sql]).toString().trim();

async function api(method, p, body, token) {
  const h = { 'X-Client-Type': 'web' };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = 'Bearer ' + token;
  const res = await fetch(GW + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  return { st: res.status, j, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}
async function until(fn, ms = 40000, step = 1000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await sleep(step); }
}
async function otp(email) {
  return until(async () => {
    const r = await (await fetch(`${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`)).json();
    return r.items?.[0] && (r.items[0].Content.Body.match(/:\s*(\d{6})\b/) || [])[1];
  }, 30000);
}
async function login(email) {
  const r = await api('POST', '/auth/login', { email, password: PW });
  return { token: r.j.data?.access_token, cookie: r.cookie };
}
async function account(label, persona, role) {
  const email = `uat-${label}-${RUN}@example.com`;
  await api('POST', '/auth/register', { email, password: PW, display_name: `UAT ${label}` });
  const code = await otp(email);
  await api('POST', '/auth/verify-email', { email, otp: code });
  let s = await login(email);
  const id = JSON.parse(Buffer.from(s.token.split('.')[1], 'base64url').toString()).sub;
  await api('PUT', '/me/onboarding', { persona, source: 'other', domains: ['fullstack_dev'], primary_goal: 'smart_escrow' }, s.token);
  if (role) psql(`INSERT INTO account_roles(account_id, role_id) SELECT '${id}', id FROM roles WHERE code='${role}' ON CONFLICT DO NOTHING`);
  s = await login(email);
  return { label, email, id, ...s };
}
function offer(seller, price) {
  const a = crypto.randomUUID();
  psql(`INSERT INTO escrow.offers (asset_id, seller_id, asset_version, title, price_vnd, price_avax_wei, verification_level, listed, occurred_at)
        VALUES ('${a}', '${seller}', 1, 'UAT bundle ${RUN}', ${price}, 1000000000000000, 'none', true, now())`);
  return a;
}
async function paidOrder(buyer, asset) {
  const o = (await api('POST', '/orders', { asset_id: asset, payment_method: 'vietqr' }, buyer.token)).j.data;
  await api('POST', '/dev/simulate-payment', { order_id: o.order_id }, buyer.token);
  return until(async () => ((await api('GET', `/orders/${o.order_id}`, undefined, buyer.token)).j.data?.status === 'CLAIM_WINDOW' ? o.order_id : null), 20000);
}
const caseOf = (u, oid) => until(async () => (await api('GET', `/me/cases?order_id=${oid}`, undefined, u.token)).j.data?.cases?.[0], 30000);
// ANALYSIS_TIMEOUT of the running dispute-worker (Go duration: 60s, 2m, 1m30s) + 60 s for its deadline tick.
function analysisGuardMs() {
  const env = execFileSync('docker', ['inspect', 'p3e2e-dispute-worker-1', '--format', '{{range .Config.Env}}{{println .}}{{end}}']).toString();
  const v = (env.match(/^ANALYSIS_TIMEOUT=(.+)$/m) || [, '30m'])[1].trim();
  const ms = [...v.matchAll(/(\d+)(h|m|s)/g)].reduce((t, [, n, u]) => t + n * { h: 3600e3, m: 60e3, s: 1e3 }[u], 0);
  return ms + 60000;
}
const caseStatus = async (u, no) =>(await api('GET', `/cases/${no}`, undefined, u.token)).j.data?.case?.status;

let viem;
async function browserFor(browser, user, key) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([{ name: user.cookie.split('=')[0], value: user.cookie.split('=').slice(1).join('='), domain: 'localhost', path: '/api/v1/auth', httpOnly: true, sameSite: 'Strict' }]);
  await ctx.addInitScript(() => localStorage.setItem('lang', 'VN'));
  if (key) {
    const acct = viem.privateKeyToAccount(key);
    user.address = acct.address;
    user.signed = 0;
    await ctx.exposeFunction('__uatWallet', async (method, params) => {
      switch (method) {
        case 'eth_requestAccounts': case 'eth_accounts': return [acct.address];
        case 'eth_chainId': return '0xa869';
        case 'net_version': return '43113';
        case 'wallet_switchEthereumChain': case 'wallet_addEthereumChain': return null;
        case 'eth_signTypedData_v4': {
          const td = JSON.parse(params[1]);
          const { EIP712Domain, ...types } = td.types;
          const fields = types[td.primaryType];
          const message = Object.fromEntries(fields.map((f) => [f.name, /^uint/.test(f.type) && f.type !== 'uint8' ? BigInt(td.message[f.name]) : td.message[f.name]]));
          user.signed++;
          // JSON-RPC carries uint256 as decimal strings (domain.chainId too); a wallet parses them as numbers.
          const domain = { ...td.domain, chainId: Number(td.domain.chainId) };
          return acct.signTypedData({ domain, types, primaryType: td.primaryType, message });
        }
        default: throw Object.assign(new Error(`unsupported ${method}`), { code: 4200 });
      }
    });
    await ctx.addInitScript(() => {
      const provider = { isMetaMask: true, request: ({ method, params }) => window.__uatWallet(method, params || []), on() {}, removeListener() {} };
      Object.defineProperty(window, 'ethereum', { value: provider, configurable: true });
    });
  }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [${user.label} pageerror] ${e.message}`));
  return page;
}
const shot = (page, n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });
const nav = async (page, label) => { await page.getByText(label, { exact: true }).first().click(); await page.waitForTimeout(1200); };
async function open(page, v) { await page.goto(`${WEB}/?v=${v}`, { waitUntil: 'load', timeout: 120000 }); await page.waitForTimeout(5000); }
const has = (page, re, t = 20000) => page.getByText(re).first().waitFor({ timeout: t }).then(() => true, () => false);

(async () => {
  viem = await import(pathToFileURL(require.resolve('viem/accounts', { paths: [path.resolve(__dirname, '../../../../apps/web')] })).href);
  execFileSync('docker', ['exec', 'p3e2e-redis-1', 'redis-cli', '-n', '0', 'EVAL', "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", '0']);
  const buyer = await account('buyer', 'client');
  const seller = await account('seller', 'freelancer');
  const adminA = await account('admina', 'client', 'ADMIN');
  const adminB = await account('adminb', 'client', 'ADMIN');
  execFileSync('docker', ['exec', 'p3e2e-redis-1', 'redis-cli', '-n', '0', 'EVAL', "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", '0']);
  const mod = await account('mod', 'client', 'MODERATOR');
  check('setup: five real accounts through the gateway (buyer, seller, two admins, moderator)', [buyer, seller, adminA, adminB, mod].every((u) => u.token && u.cookie));
  const small = offer(seller.id, 150000);
  const big = offer(seller.id, 3000000);
  const oid = await paidOrder(buyer, small);
  check('setup: buyer order paid through /dev/simulate-payment -> CLAIM_WINDOW', !!oid);

  const browser = await chromium.launch({ executablePath: exe });
  const keyA = viem.generatePrivateKey(), keyB = viem.generatePrivateKey(), keyM = viem.generatePrivateKey();

  // 1. buyer: my orders -> escrow details -> dispute
  const pb = await browserFor(browser, buyer);
  await open(pb, 'dashboard');
  check('buyer: sandbox banner (N5) on the dashboard orders view', await nav(pb, 'Đơn hàng của tôi').then(() => has(pb, /giao dịch mô phỏng, không có tiền thật/)));
  await pb.getByRole('button', { name: /^(Chi tiết và báo vấn đề|Xem chi tiết)$/ }).first().click();
  check('buyer: escrow details count the claim window down from the business clock', await has(pb, /Hết hạn khiếu nại/));
  check('buyer: order history comes from GET /orders/:id/timeline', await has(pb, /AWAITING_PAYMENT → CLAIM_WINDOW|→ CLAIM_WINDOW/));
  await shot(pb, '01-buyer-order-escrow');
  await pb.getByRole('button', { name: /Khiếu nại/ }).first().click();
  await pb.getByLabel(/Vấn đề với gói đã nhận/).fill('Gói tải về thiếu thư mục src, chỉ có README và bản build.');
  await pb.getByRole('button', { name: /Gửi khiếu nại/ }).click();
  const c1 = await caseOf(buyer, oid);
  check('buyer: dispute from the UI opens a case in dispute-service', !!c1, 'no case');
  const no1 = c1?.case_no;
  check('buyer: the order row links to the case', await has(pb, new RegExp(no1 ?? 'x'), 30000));

  // 2. seller: my disputes -> contest
  const ps = await browserFor(browser, seller);
  await open(ps, 'dashboard');
  await nav(ps, 'Tranh chấp & Bản quyền');
  await ps.getByRole('button', { name: new RegExp(no1) }).first().click();
  check('seller: case page shows the answer deadline (business clock)', await has(ps, /còn \d/));
  await shot(ps, '02-seller-case');
  await ps.getByRole('button', { name: /Phản đối khiếu nại/ }).click();
  await ps.getByLabel(/Vì sao gói đúng mô tả/).fill('Thư mục src nằm trong archive thứ hai, đúng như mô tả listing.');
  await ps.getByRole('button', { name: /Gửi trả lời/ }).click();
  // Poll until the case leaves analysis, then require IN_REVIEW. The analysis re-check usually moves it
  // within seconds; without it the worker's ANALYSIS_TIMEOUT does, so that (plus a tick) is only the hang guard.
  const left = await until(async () => { const s = await caseStatus(seller, no1); return s && !['AWAITING_SELLER', 'ANALYZING'].includes(s) && s; }, analysisGuardMs());
  check('seller: contest from the UI -> the case reaches IN_REVIEW', left === 'IN_REVIEW', left || await caseStatus(seller, no1));

  // 3. arbiter wallets: A and B register by signing, each approves the other
  const pa = await browserFor(browser, adminA, keyA);
  const pB = await browserFor(browser, adminB, keyB);
  for (const [p, u] of [[pa, adminA], [pB, adminB]]) {
    await open(p, 'admin');
    await nav(p, 'Ví trọng tài');
    await p.getByRole('button', { name: /Ký và đăng ký ví/ }).click();
    const ok = await has(p, /Chờ một admin khác duyệt\./, 30000) && u.signed === 1;
    const alert = ok ? '' : await p.getByRole('alert').allInnerTexts().catch(() => []);
    if (!ok) await shot(p, `err-${u.label}-register`);
    check(`${u.label}: registers the arbiter wallet by signing ArbiterRegistration`, ok, `signed ${u.signed} ${JSON.stringify(alert)}`);
    if (!ok) process.exit(3);
  }
  await shot(pB, '03-adminB-wallets-pending');
  for (const [p, other] of [[pa, adminB], [pB, adminA]]) {
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(2000);
    await nav(p, 'Ví trọng tài');
    const row = p.getByRole('row').filter({ hasText: other.id.slice(0, 8) });
    await row.getByRole('button', { name: /^Duyệt$/ }).click();
    await p.waitForTimeout(1500);
  }
  const states = psql(`SELECT string_agg(address || ':' || (approved_by IS NOT NULL)::text, ',') FROM dispute.arbiter_wallets WHERE account_id IN ('${adminA.id}','${adminB.id}')`);
  check('wallets: each admin approved the other one (four-eyes on the registry)', (states.match(/true/g) || []).length === 2, states);

  // 4. admin A: claim + signed ruling (signature REQUIRED on this stack)
  await pa.reload({ waitUntil: 'load' }); await pa.waitForTimeout(2000);
  await nav(pa, 'Xét xử tranh chấp');
  await pa.getByRole('button', { name: new RegExp(no1) }).first().click();
  await pa.getByRole('button', { name: 'Nhận xử lý' }).click();
  await pa.getByLabel(/Hoàn tiền cho người mua/).first().click({ timeout: 20000 });
  await pa.getByLabel(/Lý do \(cả hai bên sẽ đọc\)/).fill('Listing ghi rõ kèm toàn bộ mã nguồn; bằng chứng cho thấy gói tải về chỉ có README và bản build. Người bán không chỉ ra được archive thứ hai.');
  await has(pa, /Nội dung ví sẽ ký/);
  await shot(pa, '04-adminA-signing-sheet');
  await pa.getByRole('button', { name: /Ký và gửi quyết định/ }).click();
  check('adminA: signed ruling accepted by the server -> APPEAL_WINDOW', !!(await until(async () => (await caseStatus(adminA, no1)) === 'APPEAL_WINDOW', 20000)), await caseStatus(adminA, no1));
  check('adminA: the wallet signed exactly once more (DisputeDecision)', adminA.signed === 2, adminA.signed);
  await pa.getByRole('button', { name: /Kiểm lại/ }).click();
  check('adminA: stored signature re-verified as valid', await has(pa, /^Hợp lệ$/));
  await shot(pa, '05-adminA-signed');
  const sig = psql(`SELECT signer_address FROM dispute.decision_signatures s JOIN dispute.cases c ON c.id=s.case_id WHERE c.case_no='${no1}'`);
  check('db: decision_signatures holds admin A\'s wallet', sig === adminA.address.toLowerCase(), sig);

  // 5. four-eyes on a 3.000.000 VND case: A proposes signed, B approves signed
  const oid2 = await paidOrder(buyer, big);
  await api('POST', `/orders/${oid2}/dispute`, { reason: 'Gói lớn thiếu tài liệu triển khai đã hứa.', category: 'not_as_described' }, buyer.token);
  const no2 = (await caseOf(buyer, oid2))?.case_no;
  await api('POST', `/cases/${no2}/seller-response`, { action: 'contest', message: 'Tài liệu nằm trong docs/.' }, seller.token);
  await until(async () => (await caseStatus(seller, no2)) === 'IN_REVIEW', 50000);
  await pa.reload({ waitUntil: 'load' }); await pa.waitForTimeout(2000);
  await nav(pa, 'Xét xử tranh chấp');
  await pa.getByRole('button', { name: new RegExp(no2) }).first().click();
  await pa.getByRole('button', { name: 'Nhận xử lý' }).click();
  await pa.getByLabel(/Giải ngân cho người bán/).first().click({ timeout: 20000 });
  await pa.getByLabel(/Lý do \(cả hai bên sẽ đọc\)/).fill('Thư mục docs/ trong gói có đủ hướng dẫn triển khai như listing mô tả; người mua chưa mở thư mục này. Giữ giao dịch.');
  await has(pa, /Nội dung ví sẽ ký/);
  await pa.getByRole('button', { name: /Ký và gửi quyết định/ }).click();
  check('adminA: above the moderator limit the signed ruling becomes a proposal (AWAITING_APPROVAL)', !!(await until(async () => (await caseStatus(adminA, no2)) === 'AWAITING_APPROVAL', 20000)), await caseStatus(adminA, no2));
  await pB.reload({ waitUntil: 'load' }); await pB.waitForTimeout(2000);
  await nav(pB, 'Xét xử tranh chấp');
  await pB.getByLabel('Trạng thái').selectOption('AWAITING_APPROVAL');
  await pB.getByRole('button', { name: new RegExp(no2) }).first().click();
  await has(pB, /Nội dung ví sẽ ký/);
  await shot(pB, '06-adminB-approve');
  await pB.getByRole('button', { name: /Duyệt và ký/ }).click();
  check('adminB: second signed approval -> APPEAL_WINDOW', !!(await until(async () => (await caseStatus(adminB, no2)) === 'APPEAL_WINDOW', 20000)), await caseStatus(adminB, no2));
  const n2 = psql(`SELECT count(*) FROM dispute.decision_signatures s JOIN dispute.cases c ON c.id=s.case_id WHERE c.case_no='${no2}'`);
  check('db: the four-eyes ruling carries two signatures', n2 === '2', n2);
  await pB.getByRole('button', { name: /Kiểm lại/ }).click();
  check('adminB: both stored signatures re-verify', await pB.getByText(/^Hợp lệ$/).nth(1).waitFor({ timeout: 15000 }).then(() => true, () => false));
  await shot(pB, '07-adminB-two-signatures');

  // 6. moderator reaches the console from the dashboard
  const pm = await browserFor(browser, mod, keyM);
  await open(pm, 'dashboard');
  check('moderator: "Xét xử tranh chấp" in the dashboard sidebar', await has(pm, /^Xét xử tranh chấp$/));
  await nav(pm, 'Xét xử tranh chấp');
  check('moderator: the staff queue loads (GET /staff/queue as MODERATOR)', await has(pm, /Hàng chờ/) && !(await has(pm, /Bạn không có quyền/, 3000)));
  await shot(pm, '08-moderator-console');

  // 7. parties after the rulings: loser may appeal, both may accept; verify page
  await pb.reload({ waitUntil: 'load' }); await pb.waitForTimeout(2000);
  await nav(pb, 'Tranh chấp & Bản quyền');
  await pb.getByRole('button', { name: new RegExp(no2) }).first().click();
  check('buyer (lost the 3M case): sees the ruling and the appeal form', await has(pb, /Giải ngân cho người bán/) && await has(pb, /Kháng nghị \(một lần\)/));
  await shot(pb, '09-buyer-ruling-appeal');
  await pb.getByRole('button', { name: /Chấp nhận quyết định/ }).click();
  await pb.getByRole('button', { name: /^Xác nhận$/ }).click();
  check('buyer: accepting the ruling is recorded', !!(await until(async () => (await api('GET', `/cases/${no2}`, undefined, buyer.token)).j.data?.case?.buyer_accepted_at, 15000)));

  const pv = await browserFor(browser, { label: 'guest', cookie: 'none=1' });
  await pv.goto(`${WEB}/verify?case=${no1}`, { waitUntil: 'load' });
  check('verify page (guest): case history intact against the chain (verified or awaiting anchoring)', await has(pv, /Đã kiểm chứng|Nguyên vẹn, còn sự kiện chưa neo/, 30000));
  await shot(pv, '10-verify-case');
  await pv.goto(`${WEB}/verify?order=${oid}`, { waitUntil: 'load' });
  check('verify page (guest): order history intact against the chain', await has(pv, /Đã kiểm chứng|Nguyên vẹn, còn sự kiện chưa neo/, 30000));
  await shot(pv, '11-verify-order');

  await browser.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed  (run ${RUN}, cases ${no1} ${no2})`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
