// Isolated API fixtures: exercises the real workspace and preview without transactions.
// Run against a dev server with NEXT_PUBLIC_PRIVY_APP_ID='' to isolate external authentication.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const base = process.env.ASSET_DETAILS_TEST_URL || 'http://127.0.0.1:3000';
const output = 'artifacts/asset-details';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1672, height: 941 } });
const page = await context.newPage();
page.setDefaultTimeout(30000);
console.log('Chromium ready');
const errors = [];
page.on('pageerror', error => { errors.push(error.message); console.error('pageerror:', error.stack); });
await context.addInitScript(() => {
  localStorage.setItem('theme', 'light');
  window.ethereum = {
    isMetaMask: true, on() {}, removeListener() {},
    async request({ method }) {
      if (method === 'eth_accounts' || method === 'eth_requestAccounts') return ['0x1111111111111111111111111111111111111111'];
      if (method === 'eth_chainId') return '0xa869';
      if (method === 'wallet_getPermissions') return [{ parentCapability: 'eth_accounts' }];
      return null;
    },
  };
});
const wallet = '0x1111111111111111111111111111111111111111';
const token = `fixture.${Buffer.from(JSON.stringify({ sub: 'details-ui', roles: ['CLIENT'], wallet, exp: 4000000000 })).toString('base64url')}.fixture`;
const asset = {
  id: 'details-ui', title: 'Aster Ledger — Fintech Dashboard Kit',
  description: 'A production-ready fintech dashboard template with modern UI, fully responsive layouts, design files, and reusable components. Verified ownership on Avalanche for a safe and transparent purchase.',
  category: 'fintech', asset_type: 'template_web', tags: ['React', 'Next.js', 'Figma', 'Dashboard', 'TypeScript'],
  version: 2, license: 'commercial', price_vnd: 2400000, price_avax_wei: '22000000000000000000',
  file_count: 128, size_bytes: 245000000, seller_id: 'seller-ui', seller_wallet: wallet,
  onchain_asset_id: '0x1287', listed_at: '2026-01-12T00:00:00Z',
  preview: {
    tree: ['app/layout.tsx', 'app/page.tsx', 'components/Dashboard.tsx', 'components/BalanceChart.tsx', 'components/TransactionList.tsx', 'styles/globals.css', 'README.md'].map(path => ({ path, size: 2048 })),
    languages: { tsx: 80, css: 20 }, readme: { path: 'README.md', text: '# Aster Ledger\n\nSetup instructions\n\nnpm install\nnpm run dev' },
  },
};
await page.route('https://api.coingecko.com/**', route => route.fulfill({ json: { 'avalanche-2': { vnd: 109090, last_updated_at: 1793206800 } } }));
await page.route('**/api/v1/**', async route => {
  const path = new URL(route.request().url()).pathname;
  const data = path.endsWith('/auth/refresh') ? { access_token: token }
    : path.endsWith('/me') && !path.includes('/profiles/') ? { account: { id: 'details-ui', email: 'buyer@example.com', display_name: 'Details UI Buyer', onboarding_completed_at: '2026-01-01T00:00:00Z' }, roles: ['CLIENT'], wallets: [{ wallet_address: wallet }] }
    : path.endsWith('/categories') ? [{ slug: 'fintech', name_vi: 'Fintech', name_en: 'Fintech' }]
    : path.endsWith('/assets/details-ui/ownership') ? { registered: false }
    : path.endsWith('/assets/details-ui') ? asset
    : path.endsWith('/assets') ? { items: [asset] }
    : path.includes('/orders') ? { items: [] }
    : path.includes('/chat/conversations') ? []
    : path.includes('/notifications') ? { notifications: [], unread_count: 0, items: [] }
    : path.includes('/payment-methods') ? []
    : path.includes('/rate') ? { vnd_per_avax: 109090, source: 'UI fixture', at: new Date().toISOString() }
    : {};
  await route.fulfill({ json: { success: true, data, error: null, meta: {} } });
});
try {
  await page.goto(`${base}/?v=dashboard&role=client&tab=asset-marketplace`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  console.log('Workspace loaded');
  await page.getByText(asset.title, { exact: true }).first().waitFor({ timeout: 30000 });
  console.log('Catalogue ready');
  await page.locator('.cursor-progress').waitFor({ state: 'hidden', timeout: 120000 });
  await page.getByRole('button', { name: 'VN', exact: true }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByText(asset.title, { exact: true }).first().click();
  await page.getByRole('heading', { name: 'Verification report' }).waitFor();
  console.log('Details opened');
  await page.getByRole('tab', { name: /Files/ }).waitFor();
  await page.screenshot({ path: `${output}/desktop.png`, fullPage: true });
  await page.getByRole('tab', { name: /README/ }).click();
  assert.ok(await page.getByText(/Setup instructions/).isVisible());
  await page.getByRole('button', { name: 'Preview files', exact: true }).click();
  await page.getByRole('tab', { name: /Files/ }).click();
  assert.ok(await page.getByText('Dashboard.tsx', { exact: true }).isVisible());
  const layout = await page.getByRole('complementary', { name: 'Purchase and asset information' }).boundingBox();
  const title = await page.getByRole('heading', { name: asset.title }).boundingBox();
  assert.ok(layout.x > title.x + title.width, 'Desktop purchase column must sit beside the content');
  for (const [name, width, height] of [['tablet', 900, 1100], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.getByRole('heading', { name: asset.title }).scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no horizontal page overflow`);
    await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.getByRole('button', { name: 'Marketplace', exact: true }).last().click();
  await page.getByRole('heading', { name: 'Verification report' }).waitFor({ state: 'hidden' });
  await page.getByText(asset.title, { exact: true }).first().waitFor();
  assert.deepEqual(errors, [], 'No uncaught browser errors');
  await writeFile(`${output}/results.json`, JSON.stringify({ passed: true, viewports: ['1672x941', '900x1100', '390x844'], errors }, null, 2));
  console.log('PASS: desktop/tablet/mobile, preview tabs, preview scroll, back navigation, no browser errors');
} catch (error) {
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true });
  console.error('Browser errors:', errors);
  throw error;
} finally { await browser.close(); }
