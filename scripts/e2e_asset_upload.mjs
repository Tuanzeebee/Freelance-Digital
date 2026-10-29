// Isolated visual fixtures: no real wallet, authentication, or upload requests.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const base = process.env.ASSET_UPLOAD_TEST_URL || 'http://127.0.0.1:3000';
const step4 = process.env.ASSET_UPLOAD_STEP4 === '1';
const step2 = step4 || process.env.ASSET_UPLOAD_STEP2 === '1';
const output = step4 ? 'artifacts/asset-upload-step4' : step2 ? 'artifacts/asset-upload-step2' : 'artifacts/asset-upload';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
console.log('Chromium started');
const context = await browser.newContext({ viewport: { width: 1672, height: 941 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.route('https://api.coingecko.com/**', route => route.fulfill({ json: { 'avalanche-2': { vnd: 900000, last_updated_at: 1793206800 } } }));
const address = '0x1111111111111111111111111111111111111111';
await context.addInitScript(({ address }) => {
  localStorage.setItem('theme', 'light');
  localStorage.setItem('wagmi.injected.connected', 'true');
  const provider = {
    isMetaMask: true,
    on() {}, removeListener() {},
    async request({ method }) {
      if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [address];
      if (method === 'eth_chainId') return '0xa869';
      if (method === 'wallet_getPermissions') return [{ parentCapability: 'eth_accounts' }];
      if (method === 'eth_sendTransaction') {
        window.uploadTestWalletRequests = (window.uploadTestWalletRequests || 0) + 1;
        return new Promise((resolve, reject) => {
          window.resolveUploadTestTransaction = () => resolve('0x' + '22'.repeat(32));
          window.rejectUploadTestTransaction = () => reject(Object.assign(new Error('User rejected the request.'), { code: 4001 }));
        });
      }
      return null;
    },
  };
  window.ethereum = provider;
}, { address });
const token = `fixture.${Buffer.from(JSON.stringify({ sub: 'upload-ui', roles: ['FREELANCER'], wallet: address, exp: 4000000000 })).toString('base64url')}.fixture`;
let assetStatus = step4 ? 'PASSED' : 'DETECTING';
let metadata = {};
let submittedTransactions = 0;
const uploadedAt = new Date().toISOString();
const progressAsset = () => ({ id: 'upload-ui-asset', owner_id: 'upload-ui', title: 'Inventory command dashboard for Next.js 14', status: assetStatus, sale_status: 'DRAFT', size_bytes: 10, content_hash: '3f6a7b9c2e1d4f8a0c5b9e7d2a1c6f8e4b7d9a3c2e1f6b8d0a4e5c7b9d2f1a6c', updated_at: uploadedAt, created_at: uploadedAt, tags: [], asset_type: 'source_code', category: 'web', license: 'commercial', ...metadata });
await page.route(`${base}/upload-ui-part`, route => route.fulfill({ status: 200, headers: { ETag: 'ui-part' }, body: '' }));
await page.route('**/api/v1/**', async route => {
  const path = new URL(route.request().url()).pathname;
  if (step2 && path.endsWith('/assets') && route.request().method() === 'POST') {
    metadata = route.request().postDataJSON();
    await route.fulfill({ json: { success: true, data: { asset: progressAsset(), upload: { part_size: 1024, parts: [{ n: 1, url: `${base}/upload-ui-part` }] } }, error: null, meta: {} } });
    return;
  }
  if (step2 && path.endsWith('/assets/upload-ui-asset')) {
    if (route.request().method() === 'PATCH') Object.assign(metadata, route.request().postDataJSON());
    await route.fulfill({ headers: { ETag: 'ui-v1' }, json: { success: true, data: progressAsset(), error: null, meta: {} } });
    return;
  }
  if (step4 && path.endsWith('/register-params')) {
    const bytes32 = '0x' + '11'.repeat(32);
    await route.fulfill({ json: { success: true, data: { chain_id: 43113, expected_signer: address, contract: '0x2222222222222222222222222222222222222222', explorer_base: 'https://testnet.snowtrace.io', args: { assetId: bytes32, owner: address, contentHash: bytes32, fingerprintRoot: bytes32, cid: 'bafy-ui-fixture', salt: bytes32, nonce: '1', deadline: '4000000000', attestation: '0x' + '11'.repeat(65) } }, error: null, meta: {} } });
    return;
  }
  if (step4 && path.endsWith('/register-tx')) { assetStatus = 'REGISTERING'; submittedTransactions++; }
  const data = path.endsWith('/auth/refresh') ? { access_token: token }
    : path.endsWith('/me') && !path.includes('/profiles/') ? { account: { id: 'upload-ui', email: 'seller@example.com', display_name: 'Upload UI Test', onboarding_completed_at: '2026-01-01T00:00:00Z' }, roles: ['FREELANCER'], wallets: [{ wallet_address: address }] }
    : path.endsWith('/categories') ? [{ slug: 'web', name_vi: 'Lập trình web', name_en: 'Web Development' }]
    : path.includes('/tags') ? []
    : path.includes('/chat/conversations') ? []
    : path.includes('/notifications') ? { notifications: [], unread_count: 0, items: [] }
    : path.includes('/rate') ? { vnd_per_avax: 900000, source: 'UI fixture', at: new Date().toISOString() }
    : {};
  await route.fulfill({ json: { success: true, data, error: null, meta: {} } });
});
try {
  await page.goto(`${base}/?v=dashboard&role=freelancer&tab=asset-upload`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  console.log('Page loaded');
  await page.getByRole('heading', { name: 'Đăng bán tài sản số', exact: true }).waitFor({ timeout: 30000 });
  await page.locator('.cursor-progress').waitFor({ state: 'hidden', timeout: 120000 });
  await page.getByRole('button', { name: 'VN', exact: true }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByLabel('Title', { exact: false }).fill('Inventory command dashboard for Next.js 14');
  const category = page.getByRole('combobox', { name: 'Category' });
  await category.fill('Web');
  await category.press('Enter');
  await page.getByLabel('Description', { exact: true }).fill('A modern inventory management dashboard built with Next.js 14, TypeScript, and Tailwind CSS. Includes product tracking, stock alerts, analytics, and a clean, responsive UI. Perfect for SaaS founders and eCommerce businesses.');
  await page.getByLabel(/^Price \(VND\)/).fill('1,290,000');
  const link = page.locator('form button[aria-pressed]');
  if (await link.getAttribute('aria-pressed') === 'true') await link.click();
  await page.getByLabel(/^Price \(AVAX\)/).fill('1.45');
  const tags = page.getByRole('textbox', { name: 'Tags', exact: true });
  for (const tag of ['Next.js', 'Dashboard', 'Inventory', 'UI Kit', 'TypeScript']) { await tags.fill(tag); await tags.press('Enter'); }
  await page.getByLabel('ZIP source bundle').setInputFiles({ name: 'warehouse-dashboard-v3.zip', mimeType: 'application/zip', buffer: Buffer.from('UI fixture') });
  assert.equal(await page.getByRole('radio', { name: /^Commercial/ }).isChecked(), true);
  await page.locator('label').filter({ has: page.getByRole('radio', { name: /^Personal/ }) }).click();
  assert.equal(await page.getByRole('radio', { name: /^Personal/ }).isChecked(), true);
  await page.locator('label').filter({ has: page.getByRole('radio', { name: /^Commercial/ }) }).click();
  await page.getByRole('button', { name: 'Remove selected file' }).click();
  assert.equal(await page.getByText('warehouse-dashboard-v3.zip', { exact: true }).count(), 0);
  await page.getByLabel('ZIP source bundle').setInputFiles({ name: 'warehouse-dashboard-v3.zip', mimeType: 'application/zip', buffer: Buffer.from('UI fixture') });
  await page.getByRole('heading', { name: 'Asset details', exact: true }).click();
  if (step2) {
    await page.getByRole('button', { name: 'Upload & verify', exact: true }).click();
    await page.getByRole('heading', { name: step4 ? 'Register Asset on Blockchain' : 'Verifying Your Asset', exact: true }).waitFor();
    if (step4) {
      assert.equal(await page.getByText('Waiting for confirmation…', { exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Register on-chain', exact: true }).click();
      await page.getByText('Waiting for confirmation…', { exact: true }).waitFor();
      await page.waitForFunction(() => typeof window.resolveUploadTestTransaction === 'function');
    } else {
    await page.getByText('warehouse-dashboard-v3.zip', { exact: true }).waitFor();
    assert.equal(await page.getByText('68%', { exact: true }).count(), 0);
    const scan = page.locator('[class*="scanOverview"][data-scanning="true"]');
    const scanningAnimations = () => scan.evaluate(element => element.getAnimations({ subtree: true }).filter(animation => /ringRotate|scanSweep/.test(animation.animationName)).length);
    assert.equal(await scanningAnimations(), 2, 'The ring must rotate and the scanning light must sweep');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await scanningAnimations(), 0, 'Reduced motion must disable scanning effects');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
  }
  const measurements = [];
  for (const [width, height, theme] of [[1672, 941, 'light'], [1366, 900, 'light'], [390, 844, 'light'], [1672, 941, 'dark']]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(theme => document.documentElement.classList.toggle('dark', theme === 'dark'), theme);
    await page.evaluate(() => document.activeElement?.blur());
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(700);
    const surface = step2 ? page.locator('[class*="upload-progress_page"]') : page.locator('form');
    const layout = await surface.evaluate(form => {
      const columns = form.querySelector('[class*="_columns"]');
      const main = columns.firstElementChild.getBoundingClientRect();
      const side = columns.lastElementChild.getBoundingClientRect();
      return { viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth, formWidth: form.getBoundingClientRect().width, mainX: main.x, sideX: side.x, sideY: side.y, mainBottom: main.bottom };
    });
    assert.ok(layout.scrollWidth <= width + 1, `Horizontal overflow: ${JSON.stringify(layout)}`);
    if (width >= 1300) assert.ok(layout.sideX > layout.mainX, 'Desktop needs two columns');
    else assert.ok(layout.sideY >= layout.mainBottom - 1, 'Mobile sale settings must follow asset details');
    measurements.push({ width, theme, ...layout });
    await page.screenshot({ path: `${output}/${width}-${theme}.png`, fullPage: true });
  }
  if (step2) {
    await page.setViewportSize({ width: 1672, height: 941 });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    if (step4) {
      await page.evaluate(() => window.rejectUploadTestTransaction());
      await page.getByRole('button', { name: 'Register on-chain', exact: true }).waitFor();
      assert.equal(submittedTransactions, 0, 'A rejected wallet request must never be reported as a submitted transaction');
      assert.equal(await page.evaluate(() => window.uploadTestWalletRequests), 1, 'Wallet requests must not retry automatically');
      await page.getByRole('button', { name: 'Register on-chain', exact: true }).click();
      await page.waitForFunction(() => window.uploadTestWalletRequests === 2);
      await page.evaluate(() => window.resolveUploadTestTransaction());
    }
    for (const status of ['REGISTERING', 'REGISTERED']) {
      assetStatus = status;
      const marker = status === 'REGISTERED' ? 'Ownership registered on-chain to your wallet.' : 'Waiting for the transaction to be confirmed…';
      await page.getByText(marker, { exact: true }).waitFor({ timeout: 15000 });
      assert.equal(await page.locator('[data-scanning="true"]').count(), 0, 'Scanning effects must stop once verification finishes');
      if (status === 'REGISTERED') await page.getByRole('button', { name: 'List on marketplace', exact: true }).waitFor();
      await page.screenshot({ path: `${output}/${status.toLowerCase()}.png`, fullPage: true });
    }
  }
  if (step4) assert.equal(submittedTransactions, 1, 'Exactly one confirmed wallet hash must be reported');
  assert.deepEqual(errors, [], 'Browser runtime errors');
  await writeFile(`${output}/results.json`, JSON.stringify({ errors, measurements }, null, 2));
  console.log(JSON.stringify({ passed: true, screenshots: output, measurements }, null, 2));
} catch (error) {
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true });
  console.error((await page.locator('body').innerText()).slice(0, 6000));
  throw error;
} finally {
  await browser.close();
}
