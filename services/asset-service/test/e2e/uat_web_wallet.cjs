// Web UAT of the testnet wallet (ADR-054) in a real Chromium on the p3e2e stack with Anvil:
// real accounts, an injected EIP-1193 wallet that forwards to Anvil, the seller picks a payout
// wallet, the buyer tops up through the QR link on a phone-sized Sandbox Bank page, pays a demo
// asset into ProvaEscrow and confirms; the release shows in both wallets.
//
// Needs the services of e2e_wallet_escrow.py, playwright-core + Chromium (CHROME=...), and the web
// on :3000, the SIWE domain of the stack:
//   cd apps/web && API_PROXY_URL=http://localhost:28080 NEXT_PUBLIC_FUJI_RPC=http://localhost:8545 npx next dev -p 3000
// Run from this directory: node uat_web_wallet.cjs   (screenshots in $UAT_OUT or $TMPDIR/prova-uat-wallet)
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path');

const WEB = process.env.WEB || 'http://localhost:3000';
const GW = 'http://localhost:28080/api/v1';
const MAILHOG = 'http://localhost:28025';
const RPC = 'http://localhost:8545';
const PW = 'Correct-Horse-Battery-9';
const PRICE = '10000000000000000';
const RUN = crypto.randomBytes(4).toString('hex');
const OUT = process.env.UAT_OUT || path.join(require('os').tmpdir(), 'prova-uat-wallet');
require('fs').mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  -> ${info}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const psql = (sql) => execFileSync('docker', ['exec', 'p3e2e-postgres-1', 'psql', '-U', 'freelance', '-d', 'freelance', '-tAc', sql]).toString().trim();
const wallet = () => '0x' + crypto.randomBytes(20).toString('hex');

async function rpc(method, params = []) {
  const res = await fetch(RPC, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await res.json();
  if (j.error) throw Object.assign(new Error(j.error.message), { code: j.error.code, data: j.error.data });
  return j.result;
}
const balance = async (a) => BigInt(await rpc('eth_getBalance', [a, 'latest']));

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
const otp = (email) => until(async () => {
  const r = await (await fetch(`${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`)).json();
  return r.items?.[0] && (r.items[0].Content.Body.match(/:\s*(\d{6})\b/) || [])[1];
}, 30000);
async function login(email) {
  const r = await api('POST', '/auth/login', { email, password: PW });
  return { token: r.j.data?.access_token, cookie: r.cookie };
}
async function account(label, persona, sandbox) {
  const email = `uat-wallet-${label}-${RUN}@example.com`;
  await api('POST', '/auth/register', { email, password: PW, display_name: `UAT ${label}` });
  await api('POST', '/auth/verify-email', { email, otp: await otp(email) });
  let s = await login(email);
  const id = JSON.parse(Buffer.from(s.token.split('.')[1], 'base64url').toString()).sub;
  await api('PUT', '/me/onboarding', { persona, source: 'other', domains: ['fullstack_dev'], primary_goal: 'smart_escrow' }, s.token);
  const address = wallet();
  // The guided tours would cover the screens under test.
  psql(`UPDATE accounts SET tours_seen = ARRAY['main','wallet','asset-marketplace','asset-upload','contracts','messages'] WHERE id = '${id}'`);
  if (sandbox) {
    psql(`INSERT INTO account_wallets (account_id, wallet_address, wallet_type, is_primary, verified_at) VALUES ('${id}', '${address}', 'metamask', true, now());
      UPDATE accounts SET primary_wallet = '${address}' WHERE id = '${id}';
      INSERT INTO account_roles (account_id, role_id) SELECT '${id}', id FROM roles WHERE code = 'SANDBOX' ON CONFLICT DO NOTHING;
      INSERT INTO escrow.sandbox_accounts (account_id, sandbox, updated_at) VALUES ('${id}', true, now());
      INSERT INTO sandbox_accounts (account_id, sandbox, updated_at) VALUES ('${id}', true, now());`);
  }
  s = await login(email);
  return { label, email, id, address, ...s };
}
function seedListing(seller, title) {
  const a = crypto.randomUUID();
  psql(`INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count, seller_wallet, category, asset_type, tags,
      license, price_vnd, price_avax_wei, sale_status, listed_at, registered_at, onchain_asset_id)
    VALUES ('${a}', '${seller.id}', encode(sha256('${a}'::bytea), 'hex'), '${title}', 'REGISTERED', 1, 1000, 3, '${seller.address}', 'ui-kit', 'template_web',
      ARRAY['demo'], 'personal', 150000, ${PRICE}, 'LISTED', now(), now(), '0x' || encode(sha256('oc${a}'::bytea), 'hex'));
    INSERT INTO escrow.offers (asset_id, seller_id, asset_version, title, price_vnd, price_avax_wei, listed, occurred_at)
    VALUES ('${a}', '${seller.id}', 1, '${title}', 150000, ${PRICE}, true, now());`);
  return a;
}
async function pageFor(browser, user) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([{ name: user.cookie.split('=')[0], value: user.cookie.split('=').slice(1).join('='), domain: 'localhost', path: '/api/v1/auth', httpOnly: true }]);
  await ctx.addInitScript(() => localStorage.setItem('lang', 'VN'));
  await ctx.exposeFunction('__uatWallet', async (method, params) => {
    switch (method) {
      case 'eth_requestAccounts': case 'eth_accounts': return [user.address];
      case 'eth_chainId': return '0xa869';
      case 'net_version': return '43113';
      case 'wallet_switchEthereumChain': case 'wallet_addEthereumChain': return null;
      case 'eth_sendTransaction':
        await rpc('anvil_impersonateAccount', [user.address]);
        return rpc(method, params);
      default: return rpc(method, params);
    }
  });
  await ctx.addInitScript(() => {
    const provider = { isMetaMask: true, request: ({ method, params }) => window.__uatWallet(method, params || []), on() {}, removeListener() {} };
    Object.defineProperty(window, 'ethereum', { value: provider, configurable: true });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [${user.label} pageerror] ${e.message}`));
  return page;
}
const shot = (page, n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });
const has = (page, re, t = 30000) => page.getByText(re).first().waitFor({ timeout: t }).then(() => true, () => false);
const walletTab = (page) => page.goto(`${WEB}/?v=dashboard&role=client&tab=wallet`, { waitUntil: 'load', timeout: 180000 });

(async () => {
  execFileSync('python', ['-c', 'from e2e_wallet_lib import *; ensure_contract()'], { cwd: __dirname });
  execFileSync('docker', ['exec', 'p3e2e-redis-1', 'redis-cli', '-n', '0', 'EVAL', "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", '0']);
  execFileSync('docker', ['exec', 'p3e2e-redis-1', 'redis-cli', '-n', '2', 'EVAL', "for _,k in ipairs(redis.call('keys','escrow:rl:*')) do redis.call('del',k) end", '0']);
  const miner = setInterval(() => rpc('evm_mine').catch(() => {}), 1000);
  const buyer = await account('buyer', 'client', true);
  const seller = await account('seller', 'freelancer', true);
  const plain = await account('plain', 'client', false);
  check('setup: sandbox buyer and seller, one regular account', buyer.token && seller.token && plain.token);
  const title = `Bộ giao diện demo ${RUN}`;
  const aid = seedListing(seller, title);
  const browser = await chromium.launch({ executablePath: exe });

  // ---- a regular account keeps the old screen
  const pp = await pageFor(browser, plain);
  await walletTab(pp);
  check('regular account: no testnet wallet', await has(pp, /Nạp tiền \(Deposit\)/, 90000) && (await pp.getByText('Lịch sử testnet').count()) === 0);
  await pp.context().close();

  // ---- seller picks the payout wallet
  const ps = await pageFor(browser, seller);
  await walletTab(ps);
  check('seller: testnet wallet opens with the demo label', await has(ps, /Bản demo: token testnet không có giá trị/, 90000));
  check('seller: the wording on Prova\'s power is shown verbatim', await has(ps, /Prova không có quyền chuyển tài sản trong escrow đến một địa chỉ tuỳ ý\./));
  await ps.getByRole('button', { name: 'Dùng ví chính' }).click();
  check('seller: primary wallet becomes the payout wallet', await until(async () => psql(
    `SELECT count(*) FROM escrow.payout_accounts WHERE seller_id='${seller.id}' AND kind='EVM' AND wallet_address='${seller.address}'`) === '1', 20000));
  await shot(ps, '01-seller-wallet');

  // ---- buyer tops up through the QR link
  const pb = await pageFor(browser, buyer);
  await walletTab(pb);
  check('buyer: wallet opens at zero', await has(pb, /Số dư trên Avalanche Fuji/, 90000));
  check('buyer: the demo catalogue lists the asset', await has(pb, new RegExp(title)));
  await pb.getByRole('button', { name: /Nạp testnet/ }).click();
  check('dialog: packs in testnet tokens, no money', await has(pb, /0\.1 AVAX testnet/) && !/VND|₫/.test(await pb.getByRole('dialog').innerText()));
  await shot(pb, '02-topup-packs');
  await pb.getByRole('button', { name: '0.1 AVAX testnet' }).click();
  const qr = pb.getByRole('img', { name: /Sandbox Bank/ });
  check('dialog: QR drawn', await qr.waitFor({ timeout: 30000 }).then(() => true, () => false));
  await shot(pb, '03-topup-qr');
  const link = await pb.getByRole('link', { name: /Xác nhận trên máy này/ }).getAttribute('href');
  check('dialog: the link carries the token only in the fragment', /\/sandbox\/topup\/[0-9a-f-]{36}#.{20,}$/.test(link), link);

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const bank = await phone.newPage();
  await bank.goto(link, { waitUntil: 'load', timeout: 120000 });
  check('Sandbox Bank: works without a session, shows the amount', await has(bank, /^0\.1 AVAX$/, 60000));
  check('Sandbox Bank: says it is a demo', await has(bank, /không có tiền thật/));
  check('Sandbox Bank: no horizontal scroll on a phone', await bank.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await shot(bank, '04-bank-phone');
  await bank.getByRole('button', { name: 'Xác nhận nhận token' }).click();
  check('Sandbox Bank: confirmed', await has(bank, /Đã xác nhận/));
  await shot(bank, '05-bank-done');
  await bank.reload({ waitUntil: 'load' });
  check('Sandbox Bank: the link cannot be used twice', await has(bank, /Mã nạp không hợp lệ hoặc đã hết hạn/, 30000));
  await phone.close();

  check('dialog: follows the top-up until sent', await has(pb, /Đã gửi 0\.1 AVAX testnet/, 60000));
  check('chain: buyer received 0.1', (await balance(buyer.address)) === 100000000000000000n);
  await shot(pb, '06-topup-sent');
  await pb.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  check('wallet: balance updates from the chain', await pb.getByRole('region', { name: 'Số dư' }).getByText('0.1 AVAX').waitFor({ timeout: 30000 }).then(() => true, () => false));

  // ---- buyer pays into the contract
  await pb.getByRole('button', { name: new RegExp(title) }).click();
  check('asset page: testnet price for a sandbox account', await has(pb, /0\.01 AVAX testnet/, 60000));
  check('asset page: no VND next to the testnet price', (await pb.getByText(/150\.000/).count()) === 0);
  check('asset page: a demo asset cannot go in the cart', (await pb.getByRole('button', { name: /Thêm vào giỏ/ }).count()) === 0);
  await pb.getByRole('checkbox', { name: /điều khoản giấy phép/ }).check();
  const rail = pb.getByRole('button', { name: /Trả bằng ví \(testnet\)/ });
  check('checkout: the demo asset has no bank QR rail', await rail.waitFor({ timeout: 30000 }).then(() => true, () => false) && (await pb.getByRole('button', { name: /Chuyển khoản QR/ }).count()) === 0);
  await shot(pb, '07-checkout-rail');
  await rail.click();
  const pay = pb.getByRole('button', { name: 'Trả bằng ví (testnet)' });
  check('checkout: quote signed, payment ready', await until(async () => pay.isEnabled(), 60000));
  await shot(pb, '08-checkout-pay');
  const held = await balance(buyer.address);
  await pay.click();
  check('checkout: wallet deposit accepted, waiting for the chain', await has(pb, /Đang xác minh trên chain/, 40000));
  check('chain: the price left the buyer wallet', (await until(async () => (await balance(buyer.address)) <= held - BigInt(PRICE), 20000)) === true);
  check('order: paid after the confirmations', await has(pb, /Đã thanh toán/, 90000));
  await shot(pb, '09-order-paid');

  // ---- confirm -> release
  await pb.getByRole('button', { name: 'Xác nhận hoàn tất' }).first().click();
  const dialog = pb.getByRole('dialog');
  await dialog.getByRole('checkbox').check();
  await sleep(3500);
  await dialog.getByRole('button', { name: 'Xác nhận hoàn tất' }).click();
  check('order: completed', await has(pb, /Hoàn tất/, 30000));
  const released = await until(async () => psql(
    `SELECT count(*) FROM escrow.chain_dispatches d JOIN escrow.orders o ON o.id = d.order_id WHERE o.buyer_id='${buyer.id}' AND d.kind='release' AND d.status='SUCCEEDED'`) === '1', 90000);
  check('chain: the release was executed', released);
  check('chain: the seller wallet received its share', (await balance(seller.address)) > 0n);

  await walletTab(pb);
  check('buyer wallet: history shows top-up, payment and release', await has(pb, 'Giải ngân cho người bán', 90000)
    && await has(pb, 'Trả vào ký quỹ') && await has(pb, 'Nạp testnet'));
  await shot(pb, '10-buyer-history');
  await pb.setViewportSize({ width: 390, height: 844 });
  await sleep(500);
  check('buyer wallet: no horizontal scroll on a phone', await pb.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await shot(pb, '11-buyer-phone');
  await pb.setViewportSize({ width: 1440, height: 1000 });
  await pb.evaluate(() => document.documentElement.classList.add('dark'));
  await sleep(300);
  await shot(pb, '12-buyer-dark');

  await walletTab(ps);
  check('seller wallet: history shows the release', await has(ps, 'Giải ngân cho người bán', 60000));
  await shot(ps, '13-seller-history');

  clearInterval(miner);
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed; asset ${aid}; screenshots in ${OUT}`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
