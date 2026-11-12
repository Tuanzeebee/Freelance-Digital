import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const origin = process.env.LANDING_URL || 'http://127.0.0.1:3100';
const output = path.resolve(process.env.LANDING_REVIEW_DIR || 'output/landing-review');
const executablePath = process.env.BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
].find(existsSync);
assert(executablePath, 'Set BROWSER_PATH to a Chromium executable');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = { viewports: [], interactions: {}, contrast: {}, errors: [] };
const waitForMenu = (page, selector) => page.waitForFunction((selector) => {
  const menu = document.querySelector(selector);
  return menu && [menu, ...menu.querySelectorAll('*')].every(element => Number(getComputedStyle(element).opacity) >= .999);
}, selector, { timeout: 15_000 });
const auditTextContrast = (page) => page.evaluate(() => {
  const buffer = document.createElement('canvas'); buffer.width = buffer.height = 1;
  const ctx = buffer.getContext('2d', { willReadFrequently: true });
  const cache = new Map();
  const rgba = (color) => {
    if (!cache.has(color)) {
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1);
      cache.set(color, Array.from(ctx.getImageData(0, 0, 1, 1).data));
    }
    return cache.get(color);
  };
  const blend = (fg, bg) => fg.slice(0, 3).map((c, i) => c * fg[3] / 255 + bg[i] * (1 - fg[3] / 255));
  const luminance = (rgb) => rgb.map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
  const failures = []; let checked = 0;
  for (const element of document.querySelectorAll('body *')) {
    if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || element.closest('[aria-hidden="true"],.sr-only')) continue;
    const text = Array.from(element.childNodes).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent.trim()).join(' ').trim();
    const rect = element.getBoundingClientRect(); const style = getComputedStyle(element);
    if (!text || !rect.width || !rect.height || style.visibility === 'hidden' || style.display === 'none') continue;
    const ancestors = []; let node = element;
    while (node) { ancestors.unshift(node); node = node.parentElement; }
    let background = [255, 255, 255]; let opacity = 1;
    for (const ancestor of ancestors) {
      const css = getComputedStyle(ancestor); opacity *= Number(css.opacity);
      background = blend(rgba(css.backgroundColor), background);
    }
    if (opacity === 0) continue;
    const color = [...rgba(style.color)]; color[3] *= opacity;
    const foreground = blend(color, background);
    const a = luminance(foreground), b = luminance(background);
    const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const minimum = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && parseInt(style.fontWeight) >= 700) ? 3 : 4.5;
    checked++;
    if (ratio + .01 < minimum) failures.push({ text: text.slice(0, 100), ratio: +ratio.toFixed(2), minimum, color: style.color, background: background.map(Math.round), selector: `${element.tagName.toLowerCase()}.${String(element.className).trim().replaceAll(' ', '.')}` });
  }
  return { checked, failures };
});
const anonymous = async (context) => {
  context.on('page', (page) => {
    page.on('pageerror', (error) => report.errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && /WebGLProgram|VALIDATE_STATUS|shader error/i.test(message.text())) report.errors.push(message.text());
    });
  });
  await context.route('**/api/v1/**', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, data: null, error: { message: 'Unauthenticated' }, meta: {} }) }));
};
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await anonymous(context);
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(120_000);
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-gallery-mode="webgl"]', { timeout: 90_000 });
  assert(await page.evaluate(() => document.querySelector('#aimatching')?.nextElementSibling === document.querySelector('#technology-title')?.closest('section')), 'Technologies must follow the hero directly');
  report.interactions.technologyAfterHero = true;
  await page.waitForTimeout(1500);
  report.contrast.light = await auditTextContrast(page);
  await page.getByRole('button', { name: 'Select language' }).click();
  await waitForMenu(page, '#lang-selector-options');
  report.contrast.lightLanguageMenu = await auditTextContrast(page);
  await page.getByRole('button', { name: 'Tiếng Việt', exact: true }).click();
  const canvas = page.locator('[data-gallery-mode] canvas');
  const initial = await canvas.screenshot();
  await page.screenshot({ path: path.join(output, 'desktop-1440.png') });
  const bounds = await canvas.boundingBox();
  assert(bounds && bounds.width > 1000 && bounds.height > 300);
  await page.mouse.move(bounds.x + 140, bounds.y + 340);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 280, bounds.y + 370, { steps: 16 });
  await page.mouse.up();
  await page.waitForTimeout(750);
  const dragged = await canvas.screenshot();
  assert(!initial.equals(dragged), 'Dragging must change actual rendered pixels');
  report.interactions.drag = true;
  assert.equal(await page.locator('#btn-nav-get-started').count(), 0, 'The redundant header CTA must be removed');
  assert.equal(await page.locator('[data-gallery-mode] button').count(), 0, 'The gallery control toolbar must be removed');
  report.interactions.redundantControlsRemoved = true;
  const stage = page.getByRole('group', { name: 'Trưng bày Asset 3D tương tác' });
  await stage.focus();
  await page.keyboard.press('Home');
  await page.waitForTimeout(600);
  const reset = await canvas.screenshot();
  assert(!reset.equals(dragged), 'Reset must change the rotated scene');
  report.interactions.reset = true;
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(600);
  assert(!reset.equals(await canvas.screenshot()), 'Keyboard arrows must rotate actual meshes');
  await page.keyboard.press('Home');
  report.interactions.keyboard = true;
  await page.evaluate(() => window.scrollTo(0, 650));
  await page.waitForTimeout(1100);
  const scrolled = await canvas.screenshot();
  assert(!reset.equals(scrolled), 'Scroll must change actual scene placement');
  await page.screenshot({ path: path.join(output, 'desktop-scrolled.png') });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1100);
  assert(!scrolled.equals(await canvas.screenshot()), 'Scroll reversal must restore spatial placement');
  report.interactions.scrollAndReverse = true;
  await stage.evaluate((element) => element.blur());
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width < 800 ? 900 : 1000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(900);
    const beforeTop = await page.evaluate(() => ({ width: innerWidth, scrollY, mode: document.querySelector('[data-gallery-mode]')?.getAttribute('data-gallery-mode'), rect: document.querySelector('[data-gallery-mode]')?.getBoundingClientRect().toJSON(), hidden: document.hidden }));
    console.log('viewport settling', beforeTop);
    // ScrollTrigger refresh and browser scroll anchoring settle asynchronously.
    await page.evaluate(() => window.scrollTo(0, 0));
    try { await page.waitForSelector('[data-gallery-mode="webgl"]', { timeout: 30_000 }); }
    catch (error) {
      console.log('gallery readiness failure', await page.evaluate(() => ({ scrollY, mode: document.querySelector('[data-gallery-mode]')?.getAttribute('data-gallery-mode'), rect: document.querySelector('[data-gallery-mode]')?.getBoundingClientRect().toJSON(), hidden: document.hidden })));
      await page.screenshot({ path: path.join(output, `failure-${width}.png`) });
      throw error;
    }
    const metrics = await page.evaluate(() => ({ width: innerWidth, contentWidth: document.documentElement.scrollWidth, headings: document.querySelectorAll('h1').length, mode: document.querySelector('[data-gallery-mode]')?.getAttribute('data-gallery-mode') }));
    assert(metrics.contentWidth <= width + 1, `Horizontal overflow at ${width}: ${metrics.contentWidth}`);
    assert.equal(metrics.headings, 1);
    assert.equal(metrics.mode, 'webgl');
    report.viewports.push(metrics);
    // Capture the on-screen GPU frame before Chromium's beyond-viewport capture.
    if (width <= 390) {
      const snapshot = await page.screenshot({ path: path.join(output, `mobile-${width}.png`) });
      const visibleArt = await page.evaluate(async (data) => {
        const picture = new Image(); picture.src = `data:image/png;base64,${data}`; await picture.decode();
        const buffer = document.createElement('canvas'); buffer.width = picture.width; buffer.height = picture.height;
        const ctx = buffer.getContext('2d'); ctx.drawImage(picture, 0, 0);
        const rect = document.querySelector('[data-gallery-mode]').getBoundingClientRect();
        const y = Math.max(0, Math.ceil(rect.top)); const height = Math.min(innerHeight, Math.floor(rect.bottom)) - y;
        const pixels = ctx.getImageData(0, y, innerWidth, height).data;
        let bright = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 2] > 120 && pixels[i] + pixels[i + 1] + pixels[i + 2] > 240) bright++;
        return bright;
      }, snapshot.toString('base64'));
      assert(visibleArt > 1500, `Actual mobile gallery artwork must be visible at ${width}, got ${visibleArt} bright pixels`);
    }
    await page.screenshot({ path: path.join(output, `viewport-${width}.png`), fullPage: true });
  }
  await canvas.evaluate((element) => {
    const extension = element.getContext('webgl2').getExtension('WEBGL_lose_context');
    // getExtension returns null while a context is lost; retain the handle.
    element.restoreGalleryContext = () => extension.restoreContext();
    extension.loseContext();
  });
  await page.waitForSelector('[data-gallery-mode="fallback"]');
  await canvas.evaluate((element) => { element.restoreGalleryContext(); delete element.restoreGalleryContext; });
  await page.waitForSelector('[data-gallery-mode="webgl"]');
  report.interactions.contextRecovery = true;
  await page.getByRole('button', { name: 'Open Mobile Menu' }).click();
  await waitForMenu(page, '#prova-mobile-menu');
  report.contrast.lightMobileMenu = await auditTextContrast(page);
  await page.getByRole('button', { name: 'Close Mobile Menu' }).click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Select language' }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  assert(await page.getByRole('heading', { name: /Hire freelancers\.\s*Trade digital assets\./ }).isVisible());
  await page.getByRole('button', { name: 'Toggle Global Theme' }).click();
  await page.waitForTimeout(400);
  report.contrast.dark = await auditTextContrast(page);
  await page.screenshot({ path: path.join(output, 'english-dark.png'), fullPage: true });
  await page.getByRole('button', { name: 'Select language' }).click();
  await waitForMenu(page, '#lang-selector-options');
  report.contrast.darkLanguageMenu = await auditTextContrast(page);
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 900 });
  await page.getByRole('button', { name: 'Open Mobile Menu' }).click();
  await waitForMenu(page, '#prova-mobile-menu');
  report.contrast.darkMobileMenu = await auditTextContrast(page);
  await page.getByRole('button', { name: 'Close Mobile Menu' }).click();
  report.interactions.languageThemeAndMenu = true;
  await context.close();
  const touch = await browser.newContext({ viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true });
  await anonymous(touch);
  const touchPage = await touch.newPage();
  await touchPage.goto(origin, { waitUntil: 'domcontentloaded' });
  await touchPage.waitForSelector('[data-gallery-mode="webgl"]');
  await touchPage.locator('[data-gallery-mode]').scrollIntoViewIfNeeded();
  const touchCanvas = touchPage.locator('[data-gallery-mode] canvas');
  const touchBounds = await touchCanvas.boundingBox();
  assert(touchBounds);
  const cdp = await touch.newCDPSession(touchPage);
  const y = Math.min(740, touchBounds.y + touchBounds.height / 2);
  const touchFrame = await touchCanvas.screenshot();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y }] });
  for (let x = 115; x <= 220; x += 15) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await touchPage.evaluate(() => new Promise(requestAnimationFrame));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // Software WebGL can finish a frame later than pointer dispatch under load.
  let touchChanged = false;
  const touchDeadline = Date.now() + 5000;
  while (!touchChanged && Date.now() < touchDeadline) {
    await touchPage.waitForTimeout(100);
    touchChanged = !touchFrame.equals(await touchCanvas.screenshot());
  }
  assert(touchChanged, 'Horizontal native touch must rotate meshes');
  const beforeScroll = await touchPage.evaluate(() => scrollY);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 170, y }] });
  for (let dy = 20; dy <= 140; dy += 20) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 170, y: y - dy }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touchPage.waitForTimeout(350);
  assert(await touchPage.evaluate(() => scrollY) > beforeScroll + 25, 'Vertical native touch must scroll the page');
  report.interactions.nativeTouch = true;
  await touch.close();
  const reduced = await browser.newContext({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
  await anonymous(reduced);
  const reducedPage = await reduced.newPage();
  await reducedPage.goto(origin, { waitUntil: 'domcontentloaded' });
  await reducedPage.waitForSelector('[data-gallery-mode="static"]');
  assert(await reducedPage.getByRole('link', { name: 'Khám phá Marketplace', exact: true }).first().isVisible());
  await reducedPage.screenshot({ path: path.join(output, 'reduced-motion.png'), fullPage: true });
  report.interactions.reducedMotion = true;
  await reduced.close();
  const fallback = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await anonymous(fallback);
  await fallback.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (String(type).includes('webgl')) return null;
      return getContext.call(this, type, ...args);
    };
  });
  const fallbackPage = await fallback.newPage();
  await fallbackPage.goto(origin, { waitUntil: 'domcontentloaded' });
  await fallbackPage.waitForSelector('[data-gallery-mode="fallback"]');
  assert(await fallbackPage.getByRole('link', { name: 'Khám phá Marketplace', exact: true }).first().isVisible());
  await fallbackPage.screenshot({ path: path.join(output, 'webgl-fallback.png') });
  report.interactions.webglFallback = true;
  await fallback.close();
  for (const [state, result] of Object.entries(report.contrast)) assert.deepEqual(result.failures, [], `${state} text must meet its contrast threshold`);
  assert.deepEqual(report.errors, [], 'No uncaught browser errors');
  console.log(JSON.stringify(report, null, 2));
} finally {
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
