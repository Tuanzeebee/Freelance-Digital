// Web UAT of interactive site previews (PE-2 Part B, ADR-065) on the real p3e2e stack.
// Real gateway and accounts (register -> Mailhog OTP -> login, as uat_web_escrow.cjs), a listed asset
// whose site is packaged and published (uat_site_seed.py), the web on :3100, the session origin
// <label>.preview.localhost:28096 through compose.e2e.yml's preview-proxy.
//
// Needs:
//   playwright-core (root devDependency) and a Chromium (CHROME=<path>, default Playwright's chromium-1248)
//   PREVIEW_SITE_ENABLED=true on the stack, preview-gateway with PREVIEW_PARENT_ORIGIN=http://localhost:3100
//   the web on :3100 against the stack: cd apps/web && API_PROXY_URL=http://localhost:28080 npx next dev -p 3100
//   Internet for the browser (the site loads Be Vietnam Pro from Google Fonts: "CDN font")
// Run from this directory: node uat_web_site.cjs   (screenshots in $TMPDIR/prova-uat-site)
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path');

const WEB = 'http://localhost:3100';
const GW = 'http://localhost:28080/api/v1';
const MAILHOG = 'http://localhost:28025';
const PW = 'Correct-Horse-Battery-9';
const RUN = crypto.randomBytes(4).toString('hex');
const OUT = path.join(require('os').tmpdir(), 'prova-uat-site');
require('fs').mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  -> ${typeof info === 'string' ? info : JSON.stringify(info)}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
async function account(label, persona) {
  const email = `uat-site-${label}-${RUN}@example.com`;
  await api('POST', '/auth/register', { email, password: PW, display_name: `UAT ${label}` });
  await api('POST', '/auth/verify-email', { email, otp: await otp(email) });
  let s = await login(email);
  const id = JSON.parse(Buffer.from(s.token.split('.')[1], 'base64url').toString()).sub;
  await api('PUT', '/me/onboarding', { persona, source: 'other', domains: ['fullstack_dev'], primary_goal: 'smart_escrow' }, s.token);
  s = await login(email);
  return { label, email, id, ...s };
}
async function browserFor(browser, user, { width = 1280, height = 900, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
  if (user) await ctx.addCookies([{ name: user.cookie.split('=')[0], value: user.cookie.split('=').slice(1).join('='), domain: 'localhost', path: '/api/v1/auth', httpOnly: true, sameSite: 'Strict' }]);
  await ctx.addInitScript((d) => { localStorage.setItem('lang', 'VN'); if (d) localStorage.setItem('theme', 'dark'); }, dark);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [${user ? user.label : 'guest'} pageerror] ${e.message}`));
  return page;
}
const shot = (page, n) => page.screenshot({ path: path.join(OUT, `${n}.png`), fullPage: false });
async function openAsset(page, asset, role = 'client') {
  const url = role === 'guest' ? `${WEB}/?v=products&tab=assets&asset=${asset}` : `${WEB}/?v=dashboard&role=${role}&tab=asset-details&asset=${asset}`;
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(4000);
  // a fresh account gets the product tour (ADR-052) over the page: skip it
  for (let i = 0; i < 3; i++) {
    const skip = page.getByRole('button', { name: /^Bỏ qua$/ });
    if (!(await skip.isVisible().catch(() => false))) break;
    await skip.click();
    await page.waitForTimeout(800);
  }
}
async function liveTab(page) {
  const tab = page.getByRole('tab', { name: /Chạy thử/ });
  try {
    await tab.waitFor({ timeout: 30000 });
    await tab.scrollIntoViewIfNeeded();
    await tab.click({ timeout: 15000 });
  } catch (e) {
    await shot(page, 'zz-live-tab-failed');
    console.log('  live tab count', await tab.count(), 'url', page.url());
    throw e;
  }
}

(async () => {
  execFileSync('docker', ['exec', 'p3e2e-redis-1', 'redis-cli', '-n', '0', 'EVAL', "for _,k in ipairs(redis.call('keys','auth:rl:*')) do redis.call('del',k) end", '0']);
  const seller = await account('seller', 'freelancer');
  const buyer = await account('buyer', 'client');
  check('setup: a seller and a buyer through the gateway', seller.token && buyer.token && seller.cookie && buyer.cookie);
  const seed = JSON.parse(execFileSync('python', ['uat_site_seed.py', seller.id], { cwd: __dirname, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).toString().trim().split('\n').pop());
  const { asset, preview } = seed.published;
  check('setup: a listed asset with a published site preview', asset && preview);

  const browser = await chromium.launch({ executablePath: exe });

  // ------------------------------------------------------------ guest
  const guest = await browserFor(browser, null);
  await openAsset(guest, asset, 'guest');
  await liveTab(guest);
  check('guest: the Live preview tab asks to sign in, opens no frame', await guest.getByRole('link', { name: /Đăng nhập để chạy thử/ }).isVisible()
    && (await guest.locator('iframe').count()) === 0);
  await shot(guest, '01-guest-live-tab');

  // ------------------------------------------------------------ buyer, 1280 light
  const page = await browserFor(browser, buyer);
  const external = [];
  page.on('request', (r) => { if (/example\.com/.test(r.url())) external.push(r.url()); });
  const violations = [];
  await openAsset(page, asset);
  await liveTab(page);
  await page.getByRole('button', { name: /Mở bản chạy thử/ }).click();
  const frameEl = page.locator('iframe[title="Bản chạy thử của seller"]');
  await frameEl.waitFor({ timeout: 30000 });
  check('buyer: the iframe carries the sandbox, no referrer, no permissions', (await frameEl.getAttribute('sandbox')) === 'allow-scripts allow-same-origin'
    && (await frameEl.getAttribute('referrerpolicy')) === 'no-referrer' && (await frameEl.getAttribute('allow')) === '', await frameEl.evaluate((e) => e.outerHTML.slice(0, 300)));
  const src = await frameEl.getAttribute('src');
  check('buyer: the session runs on its own origin <58-char label>.preview.localhost:28096', /^http:\/\/[a-z2-7]{58}\.preview\.localhost:28096\/$/.test(src || ''), src);
  const frame = await until(async () => page.frames().find((f) => f.url().startsWith(src) && f !== page.mainFrame()), 20000, 500);
  await until(async () => (await frame.evaluate(() => document.body.dataset.ready)) === '1', 20000, 500);
  check('site: index.html, style.css and app.js run in the frame (the canvas script set ready)', await frame.evaluate(() => document.body.dataset.ready === '1' && /Mẫu landing page/.test(document.querySelector('h1').textContent)));
  const font = await until(async () => frame.evaluate(async () => { await document.fonts.ready; return document.fonts.check('800 40px "Be Vietnam Pro"') && getComputedStyle(document.querySelector('h1')).fontFamily.includes('Be Vietnam Pro'); }), 20000, 1000);
  check('site: a CDN font (Google Fonts, https:) loads', !!font);
  await frame.evaluate(() => { window.__v = []; document.addEventListener('securitypolicyviolation', (e) => window.__v.push(e.violatedDirective + ' ' + e.blockedURI)); });
  const fetchOut = await frame.evaluate(() => fetch('https://example.com/steal?x=1').then(() => 'sent', (e) => 'blocked: ' + e.name));
  await sleep(300);
  const v1 = await frame.evaluate(() => window.__v);
  check('site: fetch to another origin is blocked by connect-src, with a CSP violation event', fetchOut.startsWith('blocked') && v1.some((v) => v.startsWith('connect-src')), { fetchOut, v1 });
  const xhr = await frame.evaluate(() => new Promise((r) => { const x = new XMLHttpRequest(); x.onerror = () => r('blocked'); x.onload = () => r('sent'); try { x.open('GET', 'https://example.com/x'); x.send(); } catch (e) { r('blocked'); } }));
  const ws = await frame.evaluate(() => { try { new WebSocket('wss://example.com/s'); return 'opened'; } catch (e) { return 'blocked'; } });
  await sleep(300);
  const v2 = await frame.evaluate(() => window.__v);
  check('site: XHR and WebSocket to another origin are blocked too', xhr === 'blocked' && (ws === 'blocked' || v2.filter((v) => v.startsWith('connect-src')).length >= 3), { xhr, ws, v2 });
  const before = frame.url();
  await frame.evaluate(() => { try { document.getElementById('lead').submit(); } catch (e) { /* sandbox */ } });
  await sleep(1500);
  check('site: form submission is blocked (no allow-forms; form-action none), nothing sent', frame.url() === before && !external.some((u) => /collect/.test(u)), { url: frame.url(), external });
  const popup = await frame.evaluate(() => { try { return window.open('https://example.com/pop') === null ? 'blocked' : 'opened'; } catch (e) { return 'blocked'; } });
  check('site: window.open is blocked (no allow-popups)', popup === 'blocked' && page.context().pages().length === 1, popup);
  const top = await frame.evaluate(() => { try { window.top.location.href = 'https://example.com/top'; return 'navigated'; } catch (e) { return 'blocked: ' + e.name; } });
  await sleep(1500);
  check('site: top navigation is blocked (no allow-top-navigation), the parent stays on Prova', page.url().startsWith(WEB) && !external.some((u) => /\/top/.test(u)), { top, url: page.url() });
  await frame.click('#out').catch(() => {});
  await sleep(1500);
  check('site: a target=_top link does not take the parent away', page.url().startsWith(WEB), page.url());
  const parentRead = await frame.evaluate(() => { try { return String(window.parent.localStorage.length); } catch (e) { return 'blocked: ' + e.name; } });
  const cookieRead = await frame.evaluate(() => document.cookie);
  check('site: the parent page (Prova session) cannot be read from the frame', parentRead.startsWith('blocked') && cookieRead === '', { parentRead, cookieRead });
  const crawl = await frame.evaluate(async () => {
    const out = {};
    for (const p of ['/', '/app.js', '/style.css', '/.env', '/app.js.map', '/style.css.map', '/src/main.ts', '/../src/main.ts', '/README.md']) {
      const r = await fetch(p);
      out[p] = r.status + ' ' + (await r.text()).slice(0, 40).replace(/\s+/g, ' ');
    }
    return out;
  });
  check('crawl (Review Focus 5): only the shipped files answer; secrets, maps, sources and the README are 404',
    crawl['/'].startsWith('200') && crawl['/app.js'].startsWith('200') && crawl['/style.css'].startsWith('200')
    && ['/.env', '/app.js.map', '/style.css.map', '/src/main.ts', '/../src/main.ts', '/README.md'].every((p) => crawl[p].startsWith('404'))
    && !Object.values(crawl).some((v) => v.includes('planted') || v.includes('sourceMappingURL')), crawl);
  const overlay = page.locator('[data-overlay]');
  const code = buyer.id.replace(/-/g, '').slice(0, 8).toUpperCase();
  check('overlay: drawn by Prova over the frame, names the viewer, lets clicks through', await overlay.isVisible()
    && (await overlay.textContent()).includes(code) && /đừng nhập mật khẩu/.test(await overlay.textContent())
    && (await overlay.evaluate((e) => getComputedStyle(e).pointerEvents)) === 'none', await overlay.textContent());
  check('note: the honest limits are shown next to the frame', await page.getByText(/không ngăn được chụp màn hình/).isVisible());
  check('report: buyers get the violation report link', await page.getByRole('button', { name: /Báo cáo vi phạm/ }).last().isVisible());
  check('timer: the session counts down from 15 minutes', /1[45]:\d\d/.test(await page.locator('figcaption').filter({ has: page.locator('svg') }).last().textContent()));
  await frameEl.scrollIntoViewIfNeeded();
  await shot(page, '02-buyer-live-1280-light');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  check('layout: no horizontal scroll at 1280', wide <= 1280, wide);

  // the frame cannot be opened as a page of its own
  const direct = await browser.newPage();
  const resp = await direct.goto(src).catch((e) => ({ status: () => 0, e }));
  check('gateway: opening the session URL as a page is refused (403)', resp.status() === 403, resp.status());
  await direct.close();

  // ------------------------------------------------------------ buyer, 390 dark
  // refresh tokens rotate: every browser context signs in again
  const small = await browserFor(browser, { ...buyer, ...(await login(buyer.email)) }, { width: 390, height: 844, dark: true });
  await openAsset(small, asset);
  await liveTab(small);
  await small.getByRole('button', { name: /Mở bản chạy thử/ }).click();
  await small.locator('iframe').waitFor({ timeout: 30000 });
  await small.waitForTimeout(2500);
  await small.locator('iframe').scrollIntoViewIfNeeded();
  await shot(small, '03-buyer-live-390-dark');
  const sw = await small.evaluate(() => document.documentElement.scrollWidth);
  check('layout: no horizontal scroll at 390 (dark)', sw <= 390, sw);

  // ------------------------------------------------------------ seller
  const sp = await browserFor(browser, { ...seller, ...(await login(seller.email)) });
  const manage = async (id) => {
    await openAsset(sp, id, 'freelancer');
    await sp.getByText('Sửa thông tin & giá', { exact: true }).first().click({ timeout: 20000 }).catch(async (e) => { // sidebar item: keeps the open asset
      await shot(sp, 'zz-seller-details');
      console.log('  seller url', sp.url());
      throw e;
    });
    await sp.waitForTimeout(2500);
  };
  await manage(asset);
  const mgr = sp.locator('#preview-manager-title');
  await mgr.waitFor({ timeout: 30000 });
  await sp.getByText(/sẽ tới trình duyệt người xem/).first().scrollIntoViewIfNeeded();
  check('seller: the review names the shipped files and what was left out', await sp.getByText(/sẽ tới trình duyệt người xem/).first().isVisible()
    && await sp.getByText('.env', { exact: true }).isVisible());
  await shot(sp, '04-seller-review');
  await manage(seed.fresh.asset);
  await sp.getByRole('button', { name: /Đóng gói bản chạy thử/ }).click();
  const dialog = sp.getByRole('dialog');
  await dialog.waitFor();
  const pkg = dialog.getByRole('button', { name: /^Đóng gói$/ });
  check('seller: the opt-in dialog shows the exact text, Package waits for the tick',
    await dialog.getByText('Mọi file trong thư mục này sẽ được gửi nguyên vẹn tới trình duyệt người xem; người xem có thể sao chép mã nguồn đó.').isVisible()
    && await pkg.isDisabled());
  await shot(sp, '05-seller-consent');
  await dialog.getByRole('checkbox').check();
  check('seller: ticking enables Package', await pkg.isEnabled());

  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} passed  (screenshots: ${OUT})`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
