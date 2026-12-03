// Web UAT of the license buy flow (ADR-050) on the real p3e2e stack: real accounts
// (register -> Mailhog OTP -> login, refresh cookie handed to the browser like
// uat_web_escrow.cjs), a seller asset with three licenses listed through the API,
// then the buyer in a real Chromium: picks Commercial on the asset page, reads its
// terms, names the project, accepts the terms, pays by QR (the dev "simulate payment"
// button), sees the license in My orders, opens the certificate (with their own name)
// and the public verify page. The seller sees the sale with the same code.
//
// Needs: postgres rabbitmq redis minio meilisearch mailhog + user-service, asset-service,
// asset-worker, escrow-service, escrow-worker, api-gateway; playwright-core (root
// devDependency) + Chromium (CHROME=..., default Playwright's chromium-1248); the web on :3100:
//   cd apps/web && API_PROXY_URL=http://localhost:28080 npx next dev -p 3100
// Run: node uat_web_licenses.cjs   (screenshots in $TMPDIR/prova-uat-licenses)
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path');

const WEB = process.env.WEB || 'http://localhost:3100';
const GW = 'http://localhost:28080/api/v1';
const MAILHOG = 'http://localhost:28025';
const PW = 'Correct-Horse-Battery-9';
const RUN = crypto.randomBytes(4).toString('hex');
const OUT = path.join(require('os').tmpdir(), 'prova-uat-licenses');
require('fs').mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  -> ${info}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const psql = (sql) => execFileSync('docker', ['exec', 'p3e2e-postgres-1', 'psql', '-U', 'freelance', '-tAc', sql]).toString().trim();

async function api(method, p, body, token, extra = {}) {
  const h = { 'X-Client-Type': 'web', ...extra };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = 'Bearer ' + token;
  const res = await fetch(GW + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  return { st: res.status, j, headers: res.headers, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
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
async function account(label, persona) {
  const email = `uat-lic-${label}-${RUN}@example.com`;
  await api('POST', '/auth/register', { email, password: PW, display_name: `UAT ${label} ${RUN}` });
  await api('POST', '/auth/verify-email', { email, otp: await otp(email) });
  let s = await login(email);
  const id = JSON.parse(Buffer.from(s.token.split('.')[1], 'base64url').toString()).sub;
  await api('PUT', '/me/onboarding', { persona, source: 'other', domains: ['fullstack_dev'], primary_goal: 'smart_escrow' }, s.token);
  s = await login(email);
  return { label, email, id, name: `UAT ${label} ${RUN}`, ...s };
}
async function pageFor(browser, user) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([{ name: user.cookie.split('=')[0], value: user.cookie.split('=').slice(1).join('='), domain: 'localhost', path: '/api/v1/auth', httpOnly: true, sameSite: 'Strict' }]);
  await ctx.addInitScript(() => localStorage.setItem('lang', 'VN'));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [${user.label} pageerror] ${e.message}`));
  return page;
}
const shot = (page, n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });
const has = (page, re, t = 30000) => page.getByText(re).first().waitFor({ timeout: t }).then(() => true, () => false);
const dash = (tab, extra = '') => `${WEB}/?v=dashboard&role=client&tab=${tab}${extra}`;

(async () => {
  execFileSync('docker', ['exec', 'p3e2e-redis-1', 'redis-cli', '-n', '0', 'EVAL', "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", '0']);
  const buyer = await account('buyer', 'client');
  const seller = await account('seller', 'freelancer');
  // the guided tours (ADR-052, after this test was written) would cover the screens under test
  for (const who of [buyer, seller]) for (const tour of ['main', 'asset-marketplace', 'asset-upload', 'wallet']) await api('PUT', `/me/tours/${tour}`, undefined, who.token);
  check('setup: buyer and seller accounts through the gateway', buyer.token && seller.token && buyer.cookie);

  // Seller: a registered asset (seeded: no upload pipeline needed), three licenses, listed.
  const aid = crypto.randomUUID();
  const title = `UAT license kit ${RUN}`;
  psql(`INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count, seller_wallet, category,
    asset_type, tags, license, price_vnd, price_avax_wei, sale_status, registered_at, onchain_asset_id)
    VALUES ('${aid}', '${seller.id}', encode(sha256('${aid}'::bytea), 'hex'), '${title}', 'REGISTERED', 1, 1000, 3,
    '0x${'ab'.repeat(20)}', 'ui-kit', 'template_web', ARRAY['uat'], 'personal', 100000, 1000000000000000, 'DRAFT', NOW(),
    '0x' || encode(sha256('oc${aid}'::bytea), 'hex'))`);
  const etag = (await api('GET', `/assets/${aid}`, undefined, seller.token)).headers.get('etag');
  const AVAX = '1000000000000000';
  const patch = await api('PATCH', `/assets/${aid}`, { rights_warranty: true, licenses: [
    { tier: 'personal', price_vnd: 100000, price_avax_wei: AVAX },
    { tier: 'commercial', price_vnd: 250000, price_avax_wei: AVAX, attribution_required: true },
    { tier: 'extended', price_vnd: 900000, price_avax_wei: AVAX, slots: 3 },
  ] }, seller.token, { 'If-Match': etag });
  const listed = await api('POST', `/assets/${aid}/list`, undefined, seller.token);
  const projected = await until(async () => psql(`SELECT jsonb_array_length(licenses) FROM escrow.offers WHERE asset_id='${aid}' AND listed`) === '3');
  check('setup: seller sets three licenses and lists through the gateway; escrow projects them', patch.st === 200 && listed.st === 200 && projected,
    JSON.stringify([patch.st, patch.j.error, listed.st, listed.j.error]));

  const browser = await chromium.launch({ executablePath: exe, headless: true });
  const page = await pageFor(browser, buyer);

  // ---------------- asset page: pick a license ----------------
  await page.goto(dash('asset-details', `&asset=${aid}`), { waitUntil: 'load', timeout: 180000 });
  check('buyer (signed in) opens the asset page', await has(page, title, 90000));
  // only the license group: the payment method picker (18/11) has radios of its own
  const licenseGroup = page.getByRole('radiogroup', { name: /Chọn giấy phép/ });
  const radios = licenseGroup.getByRole('radio');
  check('three licenses offered as a radio group, cheapest picked', await has(page, /Chọn giấy phép/) && (await radios.count()) === 3
    && (await radios.nth(0).getAttribute('aria-checked')) === 'true');
  check('Extended shows its slots left', await has(page, /Còn 3\/3 suất/));
  await licenseGroup.getByRole('radio', { name: /Thương mại/ }).click();
  check('picking Commercial shows its price', await has(page, /250\.000/));
  await page.getByRole('button', { name: /Xem quyền & điều khoản/ }).nth(1).click();
  check('Commercial terms dialog: rights, five clauses, NFT note', await has(page, /Dùng cho sản phẩm thứ hai/) && await has(page, /Thanh toán và luật áp dụng/)
    && await has(page, /không xác lập quyền tác giả/));
  await shot(page, '1-terms');
  await page.getByRole('button', { name: 'Đã hiểu' }).click();

  // ---------------- checkout ----------------
  const qr = page.getByRole('button', { name: /Chuyển khoản QR/ });
  check('QR rail disabled before terms + project name', await qr.isDisabled());
  check('project name field warns it is public', await has(page, /hiện công khai trên trang xác minh/));
  await page.getByRole('checkbox', { name: /điều khoản giấy phép Thương mại/ }).check();
  check('accepting the terms alone keeps it disabled (Commercial names one product)', await qr.isDisabled());
  await page.getByLabel(/Tên sản phẩm \/ dự án/).fill('Shop UAT storefront');
  check('with a project name the QR rail opens', await qr.isEnabled());
  await shot(page, '2-checkout');
  await qr.click();
  check('QR order created for the Commercial license', await has(page, /Chờ chuyển khoản/, 30000));
  const order = await until(async () => {
    const r = await api('GET', `/me/orders?role=buyer&asset_id=${aid}`, undefined, buyer.token);
    return r.j.data?.items?.[0]?.order;
  });
  check('the order carries tier, project, terms version and the Commercial price', order && order.license_tier === 'commercial'
    && order.project_name === 'Shop UAT storefront' && order.terms_version === '2026-11' && order.amount_vnd === 250000, JSON.stringify(order));
  await shot(page, '3-qr');
  await page.getByRole('button', { name: /Giả lập đã thanh toán/ }).click();
  check('after payment the panel names the license and project', await has(page, /Shop UAT storefront/, 40000) && await has(page, /Tải xuống/));
  await shot(page, '4-paid');

  // ---------------- My orders: code, certificate, verify ----------------
  const lic = await until(async () => (await api('GET', '/me/licenses?role=buyer', undefined, buyer.token)).j.data?.items?.find((l) => l.asset_id === aid));
  check('license issued (asset-service)', lic && /^PRV-/.test(lic.code), JSON.stringify(lic));
  await page.goto(dash('escrow'), { waitUntil: 'load', timeout: 180000 });
  check('My orders shows the license code', await has(page, lic.code, 60000));
  await page.getByRole('button', { name: /Chứng nhận/ }).first().click();
  const cert = page.getByRole('dialog', { name: /Chứng nhận giấy phép/ });
  check('certificate: code, licensee = the buyer by name, project, attribution line', await cert.getByText(lic.code).first().isVisible()
    && await cert.getByText(new RegExp(buyer.name)).first().isVisible() && await cert.getByText('Shop UAT storefront').first().isVisible()
    && await cert.getByText(/cấp phép qua Prova/).first().isVisible());
  await shot(page, '5-certificate');
  await page.emulateMedia({ media: 'print' });
  const sidebarHidden = await page.evaluate(() => [...document.body.children].filter((el) => !el.classList.contains('prova-cert'))
    .every((el) => getComputedStyle(el).display === 'none'));
  check('printing shows only the certificate', sidebarHidden);
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: 'Đóng' }).click();

  const pv = await (await browser.newContext()).newPage();
  await pv.goto(`${WEB}/verify?code=${lic.code}`, { waitUntil: 'load', timeout: 180000 });
  check('public verify (signed out): Verified, project shown', await has(pv, 'Verified', 60000) && await has(pv, 'Shop UAT storefront'));
  const body = await pv.locator('main').innerText();
  check('public verify shows no buyer name, email or id', !body.includes(buyer.name) && !body.includes(buyer.email) && !body.includes(buyer.id));
  await pv.screenshot({ path: path.join(OUT, '6-verify.png') });

  // ---------------- seller: the sale carries the same code ----------------
  const sp = await pageFor(browser, seller);
  await sp.goto(dash('escrow'), { waitUntil: 'load', timeout: 180000 });
  await sp.getByRole('radio', { name: 'Đã bán' }).or(sp.getByRole('tab', { name: 'Đã bán' })).or(sp.getByRole('button', { name: 'Đã bán' })).first().click();
  check('seller sees the sale with the same license code', await has(sp, lic.code, 60000));
  await shot(sp, '7-seller');

  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed  (screenshots: ${OUT})`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
