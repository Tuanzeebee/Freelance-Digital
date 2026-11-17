// Web UAT of the product tours (ADR-051) in a real Chromium on the p3e2e stack.
// A fresh account (register -> Mailhog OTP -> login, refresh cookie handed to the
// browser like services/asset-service/test/e2e/uat_web_licenses.cjs) takes the real
// onboarding survey, skips the profile dialog with "Để sau", and then:
// the main tour starts by itself and runs to "Xong"; a reload does not bring it back;
// the first visit to Hợp đồng starts the contracts tour (skipped); the ? button opens it
// again; Settings -> Hướng dẫn sử dụng -> Xem lại on Ví lands on the wallet screen with
// its tour; as client, Quản lý Job then Đăng Job mới shows the 5-step post-job tour;
// GET /me lists the seen tours; on a 390px screen the main tour skips the
// hidden sidebar and its card is a bottom sheet; dark theme screenshot.
//
// Needs: postgres rabbitmq redis mailhog minio + user-service (migration 0020),
// notification-service, job-service, api-gateway (README in services/asset-service/test/e2e);
// playwright-core (root devDependency) + Chromium (CHROME=..., default Playwright's chromium-1248);
// the web:  cd apps/web && API_PROXY_URL=http://localhost:28080 npx next dev -p 3108
// Run: WEB=http://localhost:3108 node apps/web/e2e/uat_web_tour.cjs   (screenshots in $TMPDIR/prova-uat-tour)
const { chromium } = require('playwright-core');
const crypto = require('crypto');
const path = require('path');

const WEB = process.env.WEB || 'http://localhost:3108';
const GW = 'http://localhost:28080/api/v1';
const MAILHOG = 'http://localhost:28025';
const PW = 'Correct-Horse-Battery-9';
const RUN = crypto.randomBytes(4).toString('hex');
const OUT = path.join(require('os').tmpdir(), 'prova-uat-tour');
require('fs').mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  -> ${info}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, body, token) {
  const h = { 'X-Client-Type': 'web' };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = 'Bearer ' + token;
  const res = await fetch(GW + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  return { st: res.status, j, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}
async function until(fn, ms = 30000, step = 1000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await sleep(step); }
}
async function otp(email) {
  return until(async () => {
    const r = await (await fetch(`${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`)).json();
    return r.items?.[0] && (r.items[0].Content.Body.match(/:\s*(\d{6})\b/) || [])[1];
  });
}
async function login(email) {
  const r = await api('POST', '/auth/login', { email, password: PW });
  return { token: r.j.data?.access_token, cookie: r.cookie };
}

const overlay = (page) => page.locator('[data-tour-overlay]');
const heading = (page) => overlay(page).getByRole('heading');
async function waitTour(page, ms = 8000) {
  return overlay(page).waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
}

(async () => {
  const email = `uat-tour-${RUN}@example.com`;
  await api('POST', '/auth/register', { email, password: PW, display_name: `UAT tour ${RUN}` });
  await api('POST', '/auth/verify-email', { email, otp: await otp(email) });
  const s = await login(email);
  check('account ready', s.token && s.cookie, JSON.stringify(s));

  const browser = await chromium.launch({ executablePath: exe });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([{ name: s.cookie.split('=')[0], value: s.cookie.split('=').slice(1).join('='), domain: 'localhost', path: '/api/v1/auth', httpOnly: true, sameSite: 'Strict' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('lang', 'VN'); } catch { /* sandboxed frames */ } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [pageerror] ${e.message}`));

  // 1. Real onboarding survey: pick the first option of each step.
  await page.goto(`${WEB}/?v=dashboard`);
  await page.getByText('Bạn tham gia Prova với tư cách nào?').waitFor({ timeout: 60000 });
  for (let step = 1; step <= 4; step++) {
    await page.locator('button[aria-pressed]').first().click();
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    await sleep(400);
  }
  await page.getByRole('button', { name: 'Hoàn tất thiết lập' }).click();

  // 2. Profile dialog first; no tour behind it.
  const later = page.getByRole('button', { name: 'Để sau' });
  check('profile dialog after the survey', await later.waitFor({ timeout: 20000 }).then(() => true, () => false));
  await sleep(1500);
  check('no tour while the profile dialog is open', !(await overlay(page).isVisible()));
  await later.click();

  // 3. Main tour starts by itself and runs to the end.
  check('main tour starts after "Để sau"', await waitTour(page));
  check('main tour opens on the sidebar', (await heading(page).textContent()) === 'Menu chức năng', await heading(page).textContent());
  await sleep(600); await page.screenshot({ path: path.join(OUT, '1-main-tour.png') });
  let steps = 1;
  while (await page.getByRole('button', { name: 'Tiếp', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();
    steps++;
    await sleep(250);
  }
  check('main tour shows its 6 steps on desktop', steps === 6, `steps=${steps}`);
  check('last step introduces the ? button', (await heading(page).textContent()) === 'Xem lại hướng dẫn');
  await page.getByRole('button', { name: 'Xong' }).click();
  check('Xong closes the tour', await overlay(page).waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false));

  const t1 = await login(email);
  const me1 = await until(async () => {
    const r = await api('GET', '/me', undefined, t1.token);
    return r.j.data?.account?.tours_seen?.includes('main') && r.j.data.account.tours_seen;
  }, 5000, 500);
  check('GET /me tours_seen has main', !!me1, JSON.stringify(me1));

  // 4. Reload: not again.
  await page.reload();
  await page.locator('[data-tour="sidebar"]').waitFor({ timeout: 30000 });
  check('reload does not start the main tour again', !(await waitTour(page, 3000)));

  // 5. First visit to Hợp đồng: its tour; Skip.
  const role = new URL(page.url()).searchParams.get('role') || 'client';
  await page.locator('[data-tour="sidebar"]').getByRole('button', { name: 'Hợp đồng' }).click();
  check('contracts tour on first visit', await waitTour(page));
  check('contracts tour content', (await heading(page).textContent()) === 'Hai phía của hợp đồng', await heading(page).textContent());
  await sleep(600); await page.screenshot({ path: path.join(OUT, '2-contracts-tour.png') });
  await page.getByRole('button', { name: 'Bỏ qua' }).click();
  check('Bỏ qua closes it', await overlay(page).waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false));

  // 6. ? opens this page's tour again; Esc closes it.
  await page.getByRole('button', { name: 'Xem hướng dẫn trang này' }).click();
  check('? reopens the contracts tour', await waitTour(page) && (await heading(page).textContent()) === 'Hai phía của hợp đồng');
  await page.keyboard.press('Escape');
  check('Esc closes it', await overlay(page).waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false));

  // 7. Settings -> Hướng dẫn sử dụng -> Xem lại Ví.
  await page.goto(`${WEB}/?v=dashboard&role=${role}&tab=settings`);
  await page.getByRole('button', { name: 'Hướng dẫn sử dụng' }).click();
  const walletRow = page.locator('li', { hasText: 'Ví' }).filter({ has: page.getByRole('button', { name: 'Xem lại' }) }).first();
  check('settings lists the main tour as seen', (await page.locator('li', { hasText: 'Làm quen với workspace' }).textContent()).includes('Đã xem'));
  await sleep(600); await page.screenshot({ path: path.join(OUT, '3-settings-tours.png') });
  await walletRow.getByRole('button', { name: 'Xem lại' }).click();
  check('replay opens the wallet tour', await waitTour(page, 10000) && (await heading(page).textContent()) === 'Ví của bạn', await heading(page).textContent().catch(() => ''));
  check('replay moved to the wallet screen', new URL(page.url()).searchParams.get('tab') === 'wallet', page.url());
  await sleep(600); await page.screenshot({ path: path.join(OUT, '4-wallet-tour.png') });
  await page.keyboard.press('Escape');

  const t2 = await login(email);
  const seen = (await api('GET', '/me', undefined, t2.token)).j.data?.account?.tours_seen ?? [];
  check('GET /me tours_seen has main and contracts', seen.includes('main') && seen.includes('contracts'), JSON.stringify(seen));

  // 7b. As client: Quản lý Job tour (skipped), then Đăng Job mới starts the post-job tour (5 steps).
  await page.goto(`${WEB}/?v=dashboard&role=client&tab=manage-jobs`);
  check('manage-jobs tour on first visit', await waitTour(page, 15000) && (await heading(page).textContent()) === 'Đăng job mới', await heading(page).textContent().catch(() => ''));
  await page.getByRole('button', { name: 'Bỏ qua' }).click();
  await overlay(page).waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  await page.locator('[data-tour="jobs-post"]').click();
  check('post-job tour on the wizard', await waitTour(page, 15000) && (await heading(page).textContent()) === 'Năm bước đăng job', await heading(page).textContent().catch(() => ''));
  let pj = 1;
  while (await page.getByRole('button', { name: 'Tiếp', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Tiếp', exact: true }).click();
    pj++;
    if (pj === 3) { await sleep(900); await page.screenshot({ path: path.join(OUT, '4b-post-job-visibility.png') }); }
    await sleep(400);
  }
  check('post-job tour has 5 steps', pj === 5, `steps=${pj}`);
  await page.getByRole('button', { name: 'Xong' }).click();
  await overlay(page).waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  const t3 = await login(email);
  const seen3 = (await api('GET', '/me', undefined, t3.token)).j.data?.account?.tours_seen ?? [];
  check('GET /me tours_seen has post-job', seen3.includes('post-job'), JSON.stringify(seen3));

  // 8. Phone width: sidebar hidden -> skipped; bottom sheet. Dark theme.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { localStorage.setItem('theme', 'dark'); });
  await page.goto(`${WEB}/?v=dashboard&role=${role}&tab=settings`);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.getByRole('button', { name: 'Xem hướng dẫn trang này' }).click();
  check('main tour on a phone', await waitTour(page));
  check('phone skips the hidden sidebar step', (await heading(page).textContent()) !== 'Menu chức năng', await heading(page).textContent());
  const card = await overlay(page).getByRole('dialog').boundingBox();
  check('phone card is a bottom sheet', card && card.y + card.height > 844 - 40 && card.width > 340, JSON.stringify(card));
  await sleep(600); await page.screenshot({ path: path.join(OUT, '5-phone-dark.png') });

  await browser.close();
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} passed (screenshots: ${OUT})`);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
