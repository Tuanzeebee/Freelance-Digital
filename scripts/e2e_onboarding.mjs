// PLAYWRIGHT_MODULE may point to an existing Playwright installation; no app dependency needed.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser = await chromium.launch({ headless: true });
const output = process.env.ONBOARDING_SCREENSHOTS || 'artifacts/onboarding';
await mkdir(output, { recursive: true });
const errors = [];
const measurements = [];
const context = await browser.newContext({ viewport: { width: 1672, height: 941 } });
const page = await context.newPage();
async function checkViewportFit(step) {
  const viewport = page.viewportSize();
  if (step === 5 || viewport.width < 768 || viewport.height < 700) return;
  await page.evaluate(() => scrollTo(0, 0));
  const layout = await page.evaluate(() => {
    const footer = document.querySelector('[class*="_footer__"]').getBoundingClientRect();
    return { height: document.documentElement.scrollHeight, viewport: innerHeight, footerBottom: footer.bottom };
  });
  assert.ok(layout.height <= layout.viewport + 1, `Step ${step} must fit one viewport at ${viewport.width}x${viewport.height}: ${JSON.stringify(layout)}`);
  assert.ok(layout.footerBottom <= layout.viewport, `Step ${step} navigation must be visible without scrolling`);
}
async function checkSelectionOverlap() {
  const overlaps = await page.locator('button[aria-pressed]').evaluateAll(cards => cards.flatMap(card => {
    const selection = card.querySelector('[class*="_selection__"]');
    if (!selection) return [];
    const marker = selection.getBoundingClientRect();
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.textContent.trim() || selection.contains(node)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some(rect => rect.left < marker.right && rect.right > marker.left && rect.top < marker.bottom && rect.bottom > marker.top)) {
        return [card.innerText];
      }
    }
    return [];
  }));
  assert.deepEqual(overlaps, [], 'Selection indicator must never cover card text');
}
async function checkAllSelectionStates() {
  const cards = page.locator('button[aria-pressed]');
  const original = await cards.evaluateAll(elements => elements.map(element => element.getAttribute('aria-pressed') === 'true'));
  for (let i = 0; i < original.length; i++) {
    await cards.nth(i).click();
    await checkSelectionOverlap();
  }
  // Restore both single-select and multi-select preferences after exercising every card.
  for (const selected of [true, false]) {
    for (let i = 0; i < original.length; i++) {
      if (original[i] === selected && (await cards.nth(i).getAttribute('aria-pressed') === 'true') !== selected) await cards.nth(i).click();
    }
  }
}
async function recordLayout(step, width) {
  measurements.push({ step, width, ...await page.evaluate(() => {
    const size = selector => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`Missing layout element: ${selector}`);
      const { width, height } = element.getBoundingClientRect();
      return { width, height };
    };
    return {
      header: size('[class*="onboarding_header__"]'),
      panel: size('[class*="onboarding_panel__"]'),
      pass: size('section[aria-label="Genesis Pass"]'),
    };
  }) });
}
page.on('pageerror', error => { errors.push(error.message); console.error('Browser runtime error:', error.stack); });
page.on('console', message => { if (message.type() === 'error' && /hydration|did not match|server html/i.test(message.text())) errors.push(message.text()); });
// Isolated UI fixtures: no real account, wallet, cookie or backend writes.
const base = process.env.ONBOARDING_TEST_URL || 'http://127.0.0.1:3000';
await page.route(`${base}/api/v1/**`, async route => {
  const path = new URL(route.request().url()).pathname;
  const data = path.endsWith('/auth/refresh') ? { access_token: 'ui-test-only' }
    : path.endsWith('/me') && !path.includes('/profiles/') ? { account: { id: 'onboarding-ui-test', email: 'member@example.com', display_name: 'Test Member' }, roles: ['FREELANCER'], wallets: [] }
    : {};
  await route.fulfill({ json: { success: true, data, error: null, meta: {} } });
});
try {
  await page.goto(`${base}/?v=onboarding`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('section[aria-label="Genesis Pass"]').waitFor({ timeout: 120000 });
  await page.locator('.cursor-progress').waitFor({ state: 'hidden', timeout: 120000 });
  await page.locator('#lang-menu-btn').click();
  await page.getByRole('button', { name: 'English' }).click();
  await page.locator('#lang-selector-options').waitFor({ state: 'hidden' });
  await page.getByRole('heading', { name: 'What brings you to Prova today?' }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${output}/desktop.png`, fullPage: true });
  for (const [width, height] of [[1672, 941], [1440, 700], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width, height });
    await checkSelectionOverlap();
    await recordLayout(1, width);
    await checkViewportFit(1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Horizontal overflow at ${width}px`);
    const next = page.getByRole('button', { name: 'Continue', exact: true });
    await next.scrollIntoViewIfNeeded();
    assert.equal(await next.isVisible(), true);
    await page.screenshot({ path: `${output}/${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
  await page.screenshot({ path: `${output}/mobile-dark.png`, fullPage: true });
  await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
  assert.equal(await page.getByRole('button', { name: /Freelancer \/ Talent/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const discovery = page.getByRole('group', { name: 'How did you hear about Prova?' });
  await discovery.waitFor();
  assert.equal(await discovery.getByRole('button').count(), 7);
  for (const [width, height] of [[1672, 941], [1440, 700], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width, height });
    await page.getByRole('heading', { name: 'How did you hear about Prova?' }).scrollIntoViewIfNeeded();
    await checkSelectionOverlap();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Step 2 horizontal overflow at ${width}px`);
    await checkViewportFit(2);
    const cards = await discovery.getByRole('button').evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, width: rect.width, clipped: element.scrollHeight > element.clientHeight + 1 };
    }));
    assert.ok(cards.every(card => !card.clipped), `Step 2 clipped card at ${width}px`);
    if (width > 1100) {
      assert.ok(cards.slice(0, 4).every(card => Math.abs(card.top - cards[0].top) < 1), 'Expected four cards in the first row');
      assert.ok(cards.slice(4).every(card => Math.abs(card.top - cards[4].top) < 1), 'Expected three cards in the second row');
      assert.ok(cards[4].width > cards[0].width, 'Second-row cards should be wider');
    }
    await page.screenshot({ path: `${output}/step2-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
  await page.screenshot({ path: `${output}/step2-mobile-dark.png`, fullPage: true });
  await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
  const other = discovery.getByRole('button', { name: /Other/ });
  await other.focus();
  await other.press('Space');
  assert.equal(await other.getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('heading', { name: 'What domains do you work in?' }).waitFor();
  const expertise = page.getByRole('group', { name: 'What domains do you work in?' });
  assert.equal(await expertise.getByRole('button').count(), 12);
  assert.equal(await expertise.getByRole('button', { pressed: true }).count(), 2);
  for (const [width, height] of [[1672, 941], [1440, 700], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width, height });
    await page.getByRole('heading', { name: 'What domains do you work in?' }).scrollIntoViewIfNeeded();
    await checkSelectionOverlap();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Step 3 horizontal overflow at ${width}px`);
    await checkViewportFit(3);
    const cards = await expertise.getByRole('button').evaluateAll(elements => elements.map(element => ({ top: element.getBoundingClientRect().top, clipped: element.scrollHeight > element.clientHeight + 1 })));
    assert.ok(cards.every(card => !card.clipped), `Step 3 clipped domain at ${width}px`);
    if (width > 1100) {
      for (let row = 0; row < 3; row++) assert.ok(cards.slice(row * 4, row * 4 + 4).every(card => Math.abs(card.top - cards[row * 4].top) < 1), 'Expected Step 3 four-column rows');
    }
    await page.screenshot({ path: `${output}/step3-${width}.png`, fullPage: true });
    if (width === 1672 || width === 390) {
      await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
      await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => {})));
      });
      await page.screenshot({ path: `${output}/step3-${width}-dark.png`, fullPage: true });
      await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
      await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
    }
  }
  const designDomain = expertise.getByRole('button', { name: /UI\/UX & Product Design/ });
  await designDomain.focus();
  await designDomain.press('Space');
  const web3Domain = expertise.getByRole('button', { name: /Web3 & Blockchain/ });
  await web3Domain.click();
  assert.equal(await web3Domain.getAttribute('aria-pressed'), 'true', 'Last selected domain must remain selected');
  assert.equal(await expertise.getByRole('button', { pressed: true }).count(), 1);
  await expertise.getByRole('button', { name: /Mobile App/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('heading', { name: 'What matters most to you on Prova?' }).waitFor();
  const objectives = page.getByRole('group', { name: 'What matters most to you on Prova?' });
  assert.equal(await objectives.getByRole('button').count(), 4);
  assert.equal(await objectives.getByRole('button', { pressed: true }).count(), 1);
  for (const [width, height] of [[1672, 941], [1440, 700], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width, height });
    await page.getByRole('heading', { name: 'What matters most to you on Prova?' }).scrollIntoViewIfNeeded();
    await checkSelectionOverlap();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Step 4 horizontal overflow at ${width}px`);
    await checkViewportFit(4);
    const cards = await objectives.getByRole('button').evaluateAll(elements => elements.map(element => ({ top: element.getBoundingClientRect().top, clipped: element.scrollHeight > element.clientHeight + 1 })));
    assert.ok(cards.every(card => !card.clipped), `Step 4 clipped goal at ${width}px`);
    if (width > 1100) {
      assert.ok(Math.abs(cards[0].top - cards[1].top) < 1 && Math.abs(cards[2].top - cards[3].top) < 1 && cards[2].top > cards[0].top, 'Expected Step 4 two-column grid');
    }
    await page.screenshot({ path: `${output}/step4-${width}.png`, fullPage: true });
    if (width === 1672 || width === 390) {
      await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
      await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter(animation => animation.effect?.getComputedTiming().iterations !== Infinity).map(animation => animation.finished.catch(() => {})));
      });
      await page.screenshot({ path: `${output}/step4-${width}-dark.png`, fullPage: true });
      await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
      await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
    }
  }
  const matching = objectives.getByRole('button', { name: /Instant AI Skill Matching/ });
  await matching.focus();
  await matching.press('Space');
  assert.equal(await objectives.getByRole('button', { pressed: true }).count(), 1);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('heading', { name: 'Preferred settlement channel' }).waitFor();
  for (const [width, height] of [[1672, 941], [1440, 700], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width, height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Step 5 horizontal overflow at ${width}px`);
    await page.screenshot({ path: `${output}/step5-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await objectives.getByRole('button', { name: /Instant AI Skill Matching/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await expertise.getByRole('button', { name: /Mobile App/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await discovery.getByRole('button', { name: /Other/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: /TikTok/ }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: /Freelancer \/ Talent/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: /Digital Creator/ }).click();
  assert.equal(await page.getByRole('button', { name: /Digital Creator/ }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: /Freelancer \/ Talent/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  for (const title of ['How did you hear about Prova?', 'What domains do you work in?', 'What matters most to you on Prova?', 'Preferred settlement channel']) {
    await page.getByRole('heading', { name: title, exact: true }).waitFor();
    if (title === 'How did you hear about Prova?') await discovery.getByRole('button', { name: /YouTube/ }).click();
    if (title === 'What domains do you work in?') {
      await expertise.getByRole('button', { name: /Mobile App/ }).click();
      await expertise.getByRole('button', { name: /UI\/UX & Product Design/ }).click();
    }
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  await page.getByRole('button', { name: /Complete Onboarding/ }).waitFor();
  assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuenow'), '100');
  await page.screenshot({ path: `${output}/launch-mobile.png`, fullPage: true });
  const summary = page.getByRole('region', { name: 'Your Prova Profile' });
  await summary.waitFor();
  assert.equal(await summary.getByRole('button', { name: /^Edit / }).count(), 5);
  await page.waitForFunction(() => Array.from(document.images).some(img => img.src.includes('genesis-member') && img.complete && img.naturalWidth > 0));
  assert.equal(await page.evaluate(() => localStorage.getItem('prova_onboarding_completed')), null, 'Reviewing the summary must not mark onboarding complete');
  for (const [width, height] of [[1672, 941], [1440, 700], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]]) {
    await page.setViewportSize({ width, height });
    await page.getByRole('heading', { name: /You’re all set, Test Member!/ }).scrollIntoViewIfNeeded();
    await recordLayout(6, width);
    await checkViewportFit(6);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Step 6 horizontal overflow at ${width}px`);
    await page.screenshot({ path: `${output}/step6-${width}.png`, fullPage: true });
    if (width === 1672 || width === 390) {
      await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
      await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
      await page.evaluate(async () => { await Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))); });
      await page.screenshot({ path: `${output}/step6-${width}-dark.png`, fullPage: true });
      await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
      await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
    }
  }
  await summary.getByRole('button', { name: 'Edit Source', exact: true }).click();
  await discovery.getByRole('button', { name: /Other/ }).click();
  for (const title of ['How did you hear about Prova?', 'What domains do you work in?', 'What matters most to you on Prova?', 'Preferred settlement channel']) {
    await page.getByRole('heading', { name: title, exact: true }).waitFor();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  await summary.getByText('Other', { exact: true }).waitFor();
  await summary.getByRole('button', { name: 'Edit Settlement Preference', exact: true }).click();
  await page.getByRole('button', { name: /Vietnam Local Banks/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await summary.getByText('VietQR (VNĐ)', { exact: true }).waitFor();
  await page.locator('#lang-menu-btn').click();
  await page.getByRole('button', { name: 'Tiếng Việt', exact: true }).click();
  await page.locator('#lang-selector-options').waitFor({ state: 'hidden' });
  for (let step = 6; step >= 1; step--) {
    await page.waitForFunction(step => [...document.querySelectorAll('span')].some(span => span.textContent.startsWith(`BƯỚC ${step}/6`)), step);
    for (const [width, height] of [[1672, 941], [1440, 700], [1366, 768], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 800]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Vietnamese Step ${step} overflow at ${width}px`);
      await checkAllSelectionStates();
      await checkViewportFit(step);
      if (width === 1672 || width === 390) await page.screenshot({ path: `${output}/step${step}-${width}-vn.png`, fullPage: true });
    }
    if (step > 1) await page.locator('[class*="_backButton__"]').click();
  }
  await page.locator('#lang-menu-btn').click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.locator('#lang-selector-options').waitFor({ state: 'hidden' });
  for (const title of ['What brings you to Prova today?', 'How did you hear about Prova?', 'What domains do you work in?', 'What matters most to you on Prova?', 'Preferred settlement channel']) {
    await page.getByRole('heading', { name: title, exact: true }).waitFor();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Complete Onboarding', exact: true }).click();
  const saved = await page.evaluate(() => ({ complete: localStorage.getItem('prova_onboarding_completed'), preferences: JSON.parse(localStorage.getItem('prova_user_preferences')) }));
  assert.equal(saved.complete, 'true');
  assert.deepEqual(saved.preferences, { role: 'freelancer', source: 'other', domains: ['web3_blockchain', 'ui_ux_design'], primaryGoal: 'ai_matching', walletPreference: 'vietnam_bank' });
  assert.deepEqual(errors, []);
  await writeFile(`${output}/layout-metrics.json`, JSON.stringify(measurements, null, 2));
  console.log('PASS: eight viewport sizes, EN/VN, light/dark; Steps 1-4 and 6 fit a desktop/tablet viewport with visible navigation; Steps 1-6; every card selected without text overlap; completion persists edited choices; no overflow or runtime/hydration errors.');
} catch (error) {
  await page.screenshot({ path: `${output}/failure.png`, fullPage: true });
  console.error({ errors, url: page.url(), body: (await page.locator('body').innerText()).slice(0, 1200) });
  throw error;
} finally {
  await browser.close();
}
