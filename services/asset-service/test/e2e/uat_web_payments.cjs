// Web UAT U89-U92 of the milestone payment record (ADR-062 G6-G9) on the real p3e2e stack: real accounts
// (register -> Mailhog OTP -> login, refresh cookie handed to the browser like uat_web_licenses.cjs), two
// signed contracts made through the API (A: milestone 1 delivered with a link and accepted; B: nothing
// delivered), then the client and the freelancer in a real Chromium on the contract's deliveries tab.
//
// Needs: postgres rabbitmq redis mailhog + user-service, job-service, notification-service, api-gateway;
// playwright-core (root devDependency) + Chromium (CHROME=..., default Playwright's chromium-1248); the web on :3100:
//   cd apps/web && API_PROXY_URL=http://localhost:28080 npx next dev -p 3100
// Run: node uat_web_payments.cjs   (screenshots in $TMPDIR/prova-uat-payments)
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path');

const WEB = process.env.WEB || 'http://localhost:3100';
const GW = 'http://localhost:28080/api/v1';
const MAILHOG = 'http://localhost:28025';
const PW = 'Correct-Horse-Battery-9';
const RUN = crypto.randomBytes(4).toString('hex');
const OUT = path.join(require('os').tmpdir(), 'prova-uat-payments');
require('fs').mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  -> ${info}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vnDay = (offsetDays = 0) => new Date(Date.now() + 7 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);

async function api(method, p, body, token) {
  const h = { 'X-Client-Type': 'web' };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = 'Bearer ' + token;
  const send = () => fetch(GW + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  // a kept-alive socket the gateway already closed resets once; send again on a fresh one
  const res = await send().catch(() => sleep(500).then(send));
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
async function account(label, persona) {
  const email = `uat-pay-${label}-${RUN}@example.com`;
  await api('POST', '/auth/register', { email, password: PW, display_name: `UAT ${label} ${RUN}` });
  await api('POST', '/auth/verify-email', { email, otp: await otp(email) });
  let s = await login(email);
  await api('PUT', '/me/onboarding', { persona, source: 'other', domains: ['fullstack_dev'], primary_goal: 'smart_escrow' }, s.token);
  // the guided tours (ADR-052) would cover the screens under test
  for (const tour of ['main', 'contracts']) await api('PUT', `/me/tours/${tour}`, undefined, s.token);
  s = await login(email);
  return { label, email, ...s };
}

const TERMS = (rights) => ({
  rights_kind: rights, ...(rights !== 'assignment' && { license_term_months: 24 }), territory: 'Việt Nam', field: 'thương mại điện tử',
  portfolio: 'allowed', milestones: [{ title: 'Thiết kế trang chủ', amount_vnd: 4000000, due_date: vnDay(10), review_days: 3, max_revisions: 1 }],
});

/** A job opened by C, a proposal by F, a contract both signed; with deliver, milestone 1 delivered and accepted. */
async function signedContract(C, F, title, deliver) {
  const job = await api('POST', '/jobs', {
    title: `${title} ${RUN}`, category: 'design', project_type: 'one_time', level: 'intermediate',
    description: 'Thiết kế lại trang chủ của một cửa hàng online nhỏ: hero mới, bảng giá và bố cục mobile. Bàn giao file Figma.',
    target_audience: 'Người mua online 18-35 tuổi', figma_url: '', budget_type: 'range', skills: ['figma'], deliverables: ['Figma file'],
    budget_min_vnd: 3000000, budget_max_vnd: 6000000, duration_days: 14, deadline: vnDay(30),
  }, C.token);
  const jid = job.j.data?.id;
  await api('POST', `/jobs/${jid}/publish`, undefined, C.token);
  const pid = (await api('POST', `/jobs/${jid}/proposals`, { price_vnd: 4000000, days: 10, cover_letter: 'Tôi đã làm nhiều trang chủ cửa hàng online với Figma, giao trong hai tuần.' }, F.token)).j.data?.id;
  const kid = (await api('POST', `/jobs/${jid}/contracts`, { proposal_id: pid }, C.token)).j.data?.contract?.id;
  await api('PUT', `/contracts/${kid}`, TERMS('assignment'), C.token);
  await api('PUT', `/contracts/${kid}/party`, { legal_name: `Công ty UAT ${RUN}`, address: `1 Lê Lợi, Quận 1, TP.HCM ${RUN}` }, C.token);
  await api('POST', `/contracts/${kid}/send`, undefined, C.token);
  const cv = (await api('PUT', `/contracts/${kid}/party`, { legal_name: `Nguyễn Văn UAT ${RUN}`, address: `2 Trần Phú, Huế ${RUN}`, background: [] }, F.token)).j.data;
  for (const u of [F, C]) await api('POST', `/contracts/${kid}/sign`, { version: cv.contract.version, contract_hash: cv.contract_hash }, u.token);
  if (deliver) {
    const d = await api('POST', `/contracts/${kid}/milestones/1/deliveries`, { note: 'Bản thiết kế trang chủ', links: ['https://www.figma.com/file/uat'] }, F.token);
    const did = d.j.data?.deliveries?.milestones?.[0]?.deliveries?.[0]?.id;
    await api('POST', `/contracts/${kid}/deliveries/${did}/accept`, undefined, C.token);
  }
  const v = (await api('GET', `/contracts/${kid}`, undefined, C.token)).j.data;
  return { kid, status: v?.contract?.status, state: v?.deliveries?.milestones?.[0]?.state };
}

async function pageFor(browser, user, viewport = { width: 1440, height: 1000 }) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addCookies([{ name: user.cookie.split('=')[0], value: user.cookie.split('=').slice(1).join('='), domain: 'localhost', path: '/api/v1/auth', httpOnly: true, sameSite: 'Strict' }]);
  await ctx.addInitScript(() => localStorage.setItem('lang', 'VN'));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [${user.label} pageerror] ${e.message}`));
  return page;
}
const shot = (page, n) => page.screenshot({ path: path.join(OUT, `${n}.png`), fullPage: true });
const has = (page, re, t = 30000) => page.getByText(re).first().waitFor({ timeout: t }).then(() => true, () => false);
const contractUrl = (role, kid) => `${WEB}/?v=dashboard&role=${role}&tab=contracts&contract=${kid}&ctab=deliveries`;
async function open(page, role, kid) {
  await page.goto(contractUrl(role, kid), { waitUntil: 'load', timeout: 180000 });
  return has(page, /Thanh toán/, 90000);
}

(async () => {
  execFileSync('docker', ['exec', 'p3e2e-redis-1', 'redis-cli', '-n', '0', 'EVAL', "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", '0']);
  execFileSync('docker', ['exec', 'p3e2e-redis-1', 'redis-cli', '-n', '4', 'EVAL', "for _,k in ipairs(redis.call('keys','job:rl:*')) do redis.call('del',k) end", '0']);
  const C = await account('client', 'client');
  const F = await account('freelancer', 'freelancer');
  const A = await signedContract(C, F, 'UAT payment A', true);
  const B = await signedContract(C, F, 'UAT payment B', false);
  check('setup: contract A completed (milestone 1 accepted), contract B signed and open', A.status === 'completed' && A.state === 'accepted'
    && B.status === 'signed' && B.state === 'open', JSON.stringify([A, B]));

  const browser = await chromium.launch({ executablePath: exe, headless: true });
  const pc = await pageFor(browser, C);
  const pf = await pageFor(browser, F);
  const REF = `FT${RUN}`.toUpperCase();

  // ---------------- U89: the client records a payment ----------------
  check('U89 client opens A on the deliveries tab and sees the payment block', await open(pc, 'client', A.kid));
  check('U89 copy says Prova only records and the rights stay with the freelancer', await has(pc, /Prova chỉ ghi nhận việc thanh toán/) && await has(pc, 'Quyền vẫn thuộc Bên B'));
  await pc.getByRole('button', { name: 'Ghi nhận đã thanh toán' }).click();
  await pc.getByLabel(/Mã giao dịch/).fill(REF);
  await pc.getByLabel(/Ngày thanh toán/).fill(vnDay(1));
  const send = pc.getByRole('button', { name: 'Gửi ghi nhận', exact: true });
  check('U89 a payment date tomorrow is refused before sending', await has(pc, /không được ở tương lai/) && await send.isDisabled());
  await pc.getByLabel(/Ngày thanh toán/).fill(vnDay(0));
  await shot(pc, 'u89-1-form');
  await send.click();
  check('U89 after sending: "Client báo đã thanh toán", rights still with the freelancer, waiting for the freelancer',
    await has(pc, 'Client báo đã thanh toán') && await has(pc, 'Quyền vẫn thuộc Bên B') && await has(pc, /Đang chờ freelancer xác nhận/));
  await shot(pc, 'u89-2-declared');
  const note = await until(async () => {
    const r = await api('GET', '/me/notifications?limit=20', undefined, F.token);
    return r.j.data?.items?.find((n) => n.kind === 'job.payment_declared' && n.data.contract_id === A.kid);
  });
  check('U89 the freelancer is told (job.payment_declared, milestone only)', note && note.data.milestone_seq === '1' && !JSON.stringify(note).includes(REF), JSON.stringify(note));

  // ---------------- U90: the freelancer contests, the client records again ----------------
  check('U90 freelancer opens A and sees the client\'s record with its reference', await open(pf, 'freelancer', A.kid) && await has(pf, REF));
  await pf.getByRole('button', { name: 'Chưa nhận được' }).click();
  const answer = pf.getByRole('button', { name: 'Gửi phản hồi' });
  check('U90 an empty reason cannot be sent', await answer.isDisabled());
  await pf.getByLabel(/Lý do chưa nhận được/).fill('Chưa thấy tiền về tài khoản Techcombank');
  await answer.click();
  check('U90 after contesting: "Freelancer chưa nhận được"', await has(pf, 'Freelancer chưa nhận được'));
  await shot(pf, 'u90-1-contested');
  await pc.reload({ waitUntil: 'load' });
  const sawContest = await has(pc, 'Freelancer chưa nhận được', 60000) && await has(pc, /Chưa thấy tiền về tài khoản/);
  if (!sawContest) await shot(pc, 'u90-fail');
  check('U90 the client sees the contest and its reason', sawContest);
  await pc.getByRole('button', { name: 'Ghi nhận đã thanh toán' }).click();
  await pc.getByLabel(/Mã giao dịch/).fill(`${REF}2`);
  await pc.getByRole('button', { name: 'Gửi ghi nhận', exact: true }).click();
  check('U90 the client records again', await has(pc, /Đang chờ freelancer xác nhận/));
  await shot(pc, 'u90-2-redeclared');

  // ---------------- U91: the freelancer confirms; rights pass ----------------
  await pf.reload({ waitUntil: 'load' });
  await has(pf, `${REF}2`, 60000);
  await pf.getByRole('button', { name: 'Đã nhận tiền' }).click();
  const dialog = pf.getByRole('dialog');
  check('U91 the confirm dialog says it cannot be undone and the rights pass now', await dialog.getByText(/không hoàn tác/).isVisible()
    && await dialog.getByText(/quyền với sản phẩm chuyển cho client ngay/).isVisible());
  await shot(pf, 'u91-1-dialog');
  await dialog.getByRole('button', { name: 'Xác nhận đã nhận' }).click();
  check('U91 after confirming: payment confirmed and rights transferred to the client', await has(pf, 'Đã xác nhận thanh toán') && await has(pf, 'Đã chuyển quyền cho Bên A'));
  await pc.reload({ waitUntil: 'load' });
  check('U91 the client reads the same state, the history keeps both references, and no record button is left',
    await has(pc, 'Đã chuyển quyền cho Bên A', 60000) && await has(pc, REF) && await has(pc, `${REF}2`)
    && (await pc.getByRole('button', { name: 'Ghi nhận đã thanh toán' }).count()) === 0);
  await shot(pc, 'u91-2-client');

  // ---------------- U92: a receipt the client never declared, on B (not accepted) ----------------
  check('U92 freelancer opens B', await open(pf, 'freelancer', B.kid));
  await pf.getByRole('button', { name: 'Ghi nhận đã nhận tiền' }).click();
  const rec = pf.getByRole('button', { name: 'Gửi ghi nhận đã nhận' });
  check('U92 without a reference it cannot be sent', await rec.isDisabled());
  await pf.getByLabel(/Mã giao dịch/).fill('BN-UAT-92');
  check('U92 with a reference but the statement unticked it still cannot be sent', await rec.isDisabled());
  await pf.getByRole('checkbox', { name: /Tôi đã nhận đủ tiền milestone 1/ }).check();
  check('U92 the statement says rights pass only once the milestone is accepted', await has(pf, /quyền chuyển cho client khi milestone được nghiệm thu/));
  await shot(pf, 'u92-1-form');
  await rec.click();
  check('U92 after sending: confirmed, recorded as the freelancer\'s receipt with its reference, rights still with the freelancer',
    await has(pf, 'Đã xác nhận thanh toán') && await has(pf, 'Freelancer ghi nhận đã nhận tiền') && await has(pf, 'BN-UAT-92') && await has(pf, 'Quyền vẫn thuộc Bên B'));
  await shot(pf, 'u92-2-recorded');

  // ---------------- look: phone width and dark theme ----------------
  // a refresh cookie is rotated on use: every further browser context signs in again
  const phone = await pageFor(browser, { ...C, ...(await login(C.email)) }, { width: 390, height: 844 });
  const phoneOpen = await open(phone, 'client', A.kid);
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('look: at 390 px the deliveries tab loads with no horizontal scroll', phoneOpen && !overflow);
  await phone.getByRole('heading', { name: 'Thanh toán', exact: true }).first().scrollIntoViewIfNeeded();
  await phone.screenshot({ path: path.join(OUT, 'look-phone.png') });
  const dark = await pageFor(browser, { ...F, ...(await login(F.email)) });
  await dark.addInitScript(() => localStorage.setItem('theme', 'dark'));
  check('look: dark theme loads the deliveries tab', await open(dark, 'freelancer', B.kid));
  await dark.getByRole('heading', { name: 'Thanh toán', exact: true }).first().scrollIntoViewIfNeeded();
  await dark.screenshot({ path: path.join(OUT, 'look-dark.png') });

  await browser.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed  (screenshots: ${OUT})`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
