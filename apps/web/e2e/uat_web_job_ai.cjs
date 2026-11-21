// Web UAT of AI Smart Job Posting (ADR-059) in a real Chromium on the p3e2e stack, with the real
// OpenAI model from .env (synthetic text only). A fresh client account (register -> Mailhog OTP ->
// login, refresh cookie handed to the browser like uat_web_tour.cjs) gets 300 Credits, then
// (FAKE_AI=1 answers each generation itself when no OpenAI key is usable):
// the "?" help opens and closes; Smart Assist stays disabled until a description exists, costs 50
// after the confirm, and its suggestions change nothing until Apply; a filled field is kept unless
// Replace; Job Import reads a .docx template for free, analyses a .txt brief for 50, shows the
// badges, applies only on Apply and never publishes; a .xls is refused with no charge.
//
// Needs: postgres rabbitmq redis mailhog minio + user-service, notification-service, job-service,
// billing-service, api-gateway (rebuilt: /ai/job-import/extract), ai-service with this branch's code
// and OPENAI_API_KEY/OPENAI_MODEL (README in services/asset-service/test/e2e).
// The web:  cd apps/web && API_PROXY_URL=http://localhost:28080 npx next dev -p 3108
// Run: WEB=http://localhost:3108 node apps/web/e2e/uat_web_job_ai.cjs   (screenshots in $TMPDIR/prova-uat-job-ai)
const { chromium } = require('playwright-core');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const WEB = process.env.WEB || 'http://localhost:3108';
const GW = 'http://localhost:28080/api/v1';
const MAILHOG = 'http://localhost:28025';
const PW = 'Correct-Horse-Battery-9';
const RUN = crypto.randomBytes(4).toString('hex');
const OUT = process.env.OUT || path.join(require('os').tmpdir(), 'prova-uat-job-ai');
fs.mkdirSync(OUT, { recursive: true });
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  -> ${info}`}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, body, token) {
  const h = { 'X-Client-Type': 'web' };
  if (body) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = 'Bearer ' + token;
  const res = await fetch(GW + p, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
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
const login = async (email) => {
  const r = await api('POST', '/auth/login', { email, password: PW });
  return { token: r.j.data?.access_token, cookie: r.cookie };
};
const psql = (sql) => execFileSync('docker', ['exec', '-i', 'p3e2e-postgres-1', 'psql', '-U', 'freelance', '-d', 'freelance', '-tAc', sql]).toString().trim();

// FAKE_AI=1: no OpenAI (ai-service started with OPENAI_API_KEY=""), so this script plays
// ai-service for this account: each pending generation gets ai.generate.completed with an output
// already in the shape ai-service's schema.py returns (evidence rule applied for import).
const F = (value, status, reason) => ({ value, status, reason });
const FAKE = {
  job_smart_assist: {
    level: F('intermediate', 'inferred', 'Landing page một trang, không cần chuyên gia.'),
    skills: F(['Figma', 'UI Design', 'Responsive Design'], 'inferred', 'Cần thiết kế giao diện xem tốt trên điện thoại.'),
    deliverables: [
      { name: 'Wireframe trang chủ', explanation: 'Khung bố cục các khu vực trước khi lên màu.', expected_result: 'File Figma wireframe desktop và mobile', status: 'inferred' },
      { name: 'Thiết kế UI hoàn chỉnh', explanation: 'Giao diện cuối cùng theo tông xanh lá.', expected_result: 'File Figma có đủ màn hình desktop và mobile', status: 'inferred' },
      { name: 'Hướng dẫn style', explanation: 'Bảng màu, font, nút dùng lại khi lập trình.', expected_result: 'Trang style guide trong Figma', status: 'inferred' },
    ],
    target_audience: F('Phụ nữ 25–45 tuổi ở Đà Nẵng tìm dịch vụ massage, chăm sóc da và đặt lịch qua điện thoại.', 'inferred', 'Mô tả nhắc tới spa và đặt lịch trên điện thoại.'),
    effort_days: F(6, 'inferred', 'Một landing page có form và bảng giá.'),
    duration_days: F(14, 'inferred', 'Cộng thời gian bạn duyệt 2 vòng.'),
    missing: ['Ảnh thật của spa', 'Bảng giá dịch vụ'],
  },
  job_import: {
    title: F('Thiết kế bộ nhận diện thương hiệu cho tiệm bánh Mây Bakery', 'found', 'Ghi ở dòng "Tên dự án".'),
    category: F('design', 'inferred', 'Logo, bảng màu, bao bì là việc thiết kế.'),
    project_type: F(null, 'unclear', 'Tài liệu không nói làm một lần hay dài hạn.'),
    description: F('Tiệm bánh mới ở Huế cần logo, bảng màu, font chữ và mẫu bao bì hộp bánh.', 'found', ''),
    budget_min_vnd: F(null, 'unclear', 'Tài liệu không ghi ngân sách.'),
    budget_max_vnd: F(null, 'unclear', 'Tài liệu không ghi ngân sách.'),
    nda_required: F(false, 'inferred', 'Không có thông tin mật.'),
    level: F(null, 'unclear', 'Tài liệu không nói cấp độ.'),
    skills: F(['Branding', 'Logo Design', 'Packaging Design'], 'inferred', ''),
    deliverables: [
      { name: 'Logo (AI, SVG, PNG)', explanation: 'Biểu tượng chính của tiệm.', expected_result: 'Bộ file logo các định dạng', status: 'found' },
      { name: 'Hướng dẫn thương hiệu PDF', explanation: 'Quy tắc dùng logo, màu, font.', expected_result: 'File PDF', status: 'found' },
      { name: '2 mẫu hộp bánh', explanation: 'Thiết kế bao bì in được.', expected_result: 'File in dieline cho 2 mẫu', status: 'found' },
    ],
    target_audience: F('Sinh viên và gia đình trẻ', 'found', ''),
    effort_days: F(8, 'inferred', 'Logo + guideline + 2 bao bì.'),
    duration_days: F(21, 'found', '"khoảng 3 tuần".'),
    missing: ['budget_min_vnd', 'budget_max_vnd', 'level', 'project_type'],
  },
};
async function publish(key, payload) {
  const body = { properties: { delivery_mode: 2, content_type: 'application/json' }, routing_key: key, payload: JSON.stringify(payload), payload_encoding: 'string' };
  const r = await fetch('http://localhost:25673/api/exchanges/%2F/fdasmart.events/publish', {
    method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from('guest:guest').toString('base64'), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return r.ok;
}
async function fakeAi(acct, action) {
  if (process.env.FAKE_AI !== '1') return;
  const id = await until(async () => psql(`SELECT id FROM billing.ai_generations WHERE account_id='${acct}' AND action='${action}' AND status='pending' LIMIT 1`), 20000, 500);
  if (id) await publish('ai.generate.completed', { generation_id: id, ok: true, output: JSON.stringify(FAKE[action]), error_code: '' });
}

(async () => {
  const email = `uat-jobai-${RUN}@example.com`;
  await api('POST', '/auth/register', { email, password: PW, display_name: `UAT job AI ${RUN}` });
  await api('POST', '/auth/verify-email', { email, otp: await otp(email) });
  const s = await login(email);
  check('account ready', s.token && s.cookie, JSON.stringify(s));
  // One token for the whole run (15 min): logging in on every poll hits the login rate limit.
  const wallet = async () => (await api('GET', '/billing/me', undefined, s.token)).j.data?.wallet;
  check('billing wallet exists', await until(wallet, 30000));
  const acct = JSON.parse(Buffer.from(s.token.split('.')[1], 'base64url').toString()).sub;
  psql(`UPDATE billing.credit_wallets SET balance = 300 WHERE account_id = '${acct}'`);
  check('300 Credits for the run', (await wallet()).balance === 300);

  const browser = await chromium.launch({ executablePath: exe });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addCookies([{ name: s.cookie.split('=')[0], value: s.cookie.split('=').slice(1).join('='), domain: 'localhost', path: '/api/v1/auth', httpOnly: true, sameSite: 'Strict' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('lang', 'VN'); } catch { /* sandboxed frames */ } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`  [pageerror] ${e.message}`));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n), fullPage: false });
  const skipTour = async () => {
    const skip = page.getByRole('button', { name: 'Bỏ qua' });
    if (await skip.waitFor({ timeout: 4000 }).then(() => true, () => false)) { await skip.click(); await sleep(400); }
  };

  // Onboarding survey, profile dialog, main tour.
  await page.goto(`${WEB}/?v=dashboard`, { timeout: 180000 });
  await page.getByText('Bạn tham gia Prova với tư cách nào?').waitFor({ timeout: 90000 });
  for (let step = 1; step <= 4; step++) {
    await page.locator('button[aria-pressed]').first().click();
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    await sleep(400);
  }
  await page.getByRole('button', { name: 'Hoàn tất thiết lập' }).click();
  await page.getByRole('button', { name: 'Để sau' }).click({ timeout: 20000 });
  await skipTour();

  // Wizard.
  await page.goto(`${WEB}/?v=dashboard&role=client&tab=manage-jobs`, { timeout: 120000 });
  await skipTour();
  await page.locator('[data-tour="jobs-post"]').click();
  await skipTour();
  const bar = page.locator('[data-tour="postjob-ai-import"]');
  check('import row above the wizard', await bar.waitFor({ timeout: 20000 }).then(() => true, () => false));
  check('import button shows its price', /Tạo job từ tài liệu\s*50 Credit/.test(await bar.getByRole('button').textContent()));
  const assist = page.locator('[data-tour="postjob-ai-assist"]').getByRole('button', { name: /^Trợ lý AI/ });

  // 1. Field help.
  await page.getByRole('button', { name: 'Giải thích: Tiêu đề công việc' }).click();
  const helpBox = page.getByRole('dialog', { name: 'Tiêu đề công việc' });
  check('? opens the field help', await helpBox.isVisible() && (await helpBox.textContent()).includes('Vì sao cần?'));
  await sleep(300); await shot('1-field-help.png');
  await page.keyboard.press('Escape');
  check('Escape closes the help', !(await helpBox.isVisible()));

  // 2. Step 1 + 2 by hand, then Smart Assist.
  await page.locator('#job-step-1 input[type="text"]').first().fill(`Thiết kế landing page cho app đặt lịch spa ${RUN}`);
  await page.locator('#job-step-1 select').first().selectOption('design');
  await page.locator('[data-tour="postjob-skills"] input').first().fill('Figma');
  await page.locator('[data-tour="postjob-skills"] input').first().press('Enter');
  await page.locator('[data-tour="postjob-skills"] input').first().press('Escape');
  await page.getByRole('button', { name: /^Tiếp tục/ }).click();
  await skipTour();
  check('Smart Assist (step 2) disabled before a description', await assist.isDisabled());
  await page.locator('[data-tour="postjob-description"] textarea').fill(
    'Spa nhỏ ở Đà Nẵng cần landing page giới thiệu dịch vụ massage và chăm sóc da, có bảng giá, form đặt lịch hẹn và bản đồ. Giao diện nhẹ nhàng, tông xanh lá, xem tốt trên điện thoại.');
  await page.locator('[data-tour="postjob-deliverables"] input').first().fill('File thiết kế Figma');
  await page.locator('[data-tour="postjob-deliverables"] input').first().press('Enter');
  await page.locator('[data-tour="postjob-deliverables"] input').first().press('Escape');
  check('Smart Assist enabled with 50 Credit price', await assist.isEnabled() && /50 Credit/.test(await assist.textContent()), await assist.textContent());
  await assist.click();
  const confirm = page.getByRole('dialog', { name: 'Dùng Trợ lý AI?' });
  await confirm.getByText('300 còn 250').waitFor({ timeout: 15000 });
  await shot('2-assist-confirm.png');
  await confirm.getByRole('button', { name: 'Dùng 50 Credit' }).click();
  await fakeAi(acct, 'job_smart_assist');
  const panel = page.getByRole('region', { name: 'Gợi ý của Trợ lý AI' });
  const gotPanel = await panel.waitFor({ timeout: 180000 }).then(() => true, () => false);
  check('Smart Assist returns the suggestions panel', gotPanel, await page.locator('[role=status]').allTextContents().catch(() => ''));
  if (gotPanel) {
    await sleep(500); await panel.screenshot({ path: path.join(OUT, '3-assist-panel.png') });
    const boxes = panel.locator('input[type=checkbox]');
    const n = await boxes.count();
    let ticked = 0;
    for (let i = 0; i < n; i++) if (await boxes.nth(i).isChecked()) ticked++;
    check('assist: nothing ticked', n > 0 && ticked === 0, `n=${n} ticked=${ticked}`);
    const audienceBefore = await page.locator('[data-tour="postjob-deliverables"]').locator('xpath=following::textarea[1]').inputValue().catch(() => '');
    check('form unchanged before Apply', audienceBefore === '', audienceBefore);
    const audience = panel.getByLabel('Đối tượng người dùng mục tiêu', { exact: true }).first();
    if (await audience.count()) await audience.check();
    const firstDeliverable = panel.locator('li').filter({ hasText: 'Là gì:' }).first().locator('input[type=checkbox]');
    if (await firstDeliverable.count()) await firstDeliverable.check();
    await panel.getByRole('button', { name: /^Áp dụng \d+ mục đã chọn$/ }).click();
    check('Apply closes the panel', await panel.waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false));
    await sleep(500); await shot('4-assist-applied.png');
  }
  const w1 = await until(async () => { const w = await wallet(); return w.held === 0 && w; }, 20000);
  check('assist charged 50 once', w1 && w1.balance === 250, JSON.stringify(w1));

  // 3. Job Import: template .docx is read for free; a .txt brief is analysed for 50.
  // The row's button opens the file picker; the picked file goes straight to the import panel.
  await bar.locator('input[type=file]').setInputFiles(path.join(__dirname, '..', 'public', 'templates', 'prova-job-template.docx'));
  const imp = page.getByRole('region', { name: 'Tạo job từ tài liệu' });
  const file = imp.locator('input[type=file]');
  check('template .docx read for free', await imp.getByText(/Đọc được [\d.]+ ký tự từ prova-job-template\.docx/).waitFor({ timeout: 20000 }).then(() => true, () => false));
  check('reading charged nothing', (await wallet()).balance === 250);
  await file.setInputFiles({ name: 'brief.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]) });
  check('.xls refused with the save-as hint', await imp.getByText(/Hãy lưu lại thành \.xlsx\/\.docx/).waitFor({ timeout: 5000 }).then(() => true, () => false));
  const brief = [
    'YÊU CẦU DỰ ÁN',
    'Tên dự án: Thiết kế bộ nhận diện thương hiệu cho tiệm bánh "Mây Bakery".',
    'Chúng tôi là tiệm bánh mới ở Huế, cần logo, bảng màu, font chữ và mẫu bao bì hộp bánh.',
    'Sản phẩm cần giao: logo (AI, SVG, PNG), hướng dẫn sử dụng thương hiệu dạng PDF, thiết kế 2 mẫu hộp bánh.',
    'Khách hàng chính là sinh viên và gia đình trẻ.',
    'Thời gian mong muốn: khoảng 3 tuần.',
  ].join('\n');
  await file.setInputFiles({ name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from(brief, 'utf8') });
  await imp.getByText(/Đọc được [\d.]+ ký tự từ brief\.txt/).waitFor({ timeout: 20000 });
  await imp.screenshot({ path: path.join(OUT, '5-import-read.png') });
  await imp.getByRole('button', { name: /^Phân tích bằng AI, 50 Credit$/ }).click();
  const confirm2 = page.getByRole('dialog', { name: 'Phân tích tài liệu bằng AI?' });
  await confirm2.getByText('250 còn 200').waitFor({ timeout: 15000 });
  await confirm2.getByRole('button', { name: 'Dùng 50 Credit' }).click();
  await fakeAi(acct, 'job_import');
  const panel2 = page.getByRole('region', { name: 'Kết quả đọc tài liệu' });
  const gotPanel2 = await panel2.waitFor({ timeout: 180000 }).then(() => true, () => false);
  check('import returns the review panel', gotPanel2);
  if (gotPanel2) {
    await sleep(500); await panel2.screenshot({ path: path.join(OUT, '6-import-panel.png') });
    const text = await panel2.textContent();
    check('import shows "from the document" badges', text.includes('Từ tài liệu'));
    check('budget not invented: listed as to fill in', /Bạn cần tự điền/.test(text), text.slice(0, 300));
    const title = panel2.getByLabel('Tiêu đề công việc', { exact: true }).first();
    check('title already filled: Keep is selected', await panel2.getByRole('radio', { name: 'Giữ nguyên' }).first().isChecked().catch(() => false));
    void title;
    await panel2.getByRole('button', { name: /^Áp dụng \d+ mục đã chọn$/ }).click();
    check('import Apply closes the panel', await panel2.waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false));
    await sleep(600); await shot('7-import-applied.png');
  }
  const w2 = await until(async () => { const w = await wallet(); return w.held === 0 && w; }, 20000);
  check('import charged 50 once', w2 && w2.balance === 200, JSON.stringify(w2));
  const open = psql(`SELECT count(*) FROM job.jobs WHERE client_id = '${acct}' AND status = 'open'`);
  check('nothing was published', open === '0', open);

  // 4. Phone width.
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(600); await bar.screenshot({ path: path.join(OUT, '8-bar-390.png') });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal scroll at 390px', overflow <= 1, `overflow=${overflow}`);

  await browser.close();
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} passed  (screenshots: ${OUT})`);
  process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
