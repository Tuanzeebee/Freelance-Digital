import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const output = path.resolve(process.env.LANDING_PROFILE_DIR || 'output/landing-scroll');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--enable-unsafe-swiftshader'],
});
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 });
  await context.route('**/api/v1/**', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }));
  await context.addInitScript(() => {
    window.scrollProbe = { draws: 0, targets: 0, longTasks: [], frames: [], shaderCalls: 0, slowGL: [], active: false };
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      const gl = original.call(this, type, ...args);
      if (!gl || !String(type).includes('webgl') || gl.probed || !this.closest('[data-gallery-mode]')) return gl;
      gl.probed = true;
      for (const name of ['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter', 'getUniformLocation', 'texImage2D', 'renderbufferStorageMultisample']) {
        const method = gl[name];
        gl[name] = function(...args) {
          const start = performance.now(); const value = method.apply(this, args);
          if (window.scrollProbe.active) {
            if (name === 'compileShader' || name === 'linkProgram') window.scrollProbe.shaderCalls++;
            if (performance.now() - start > 8) window.scrollProbe.slowGL.push({ name, ms: +(performance.now()-start).toFixed(1), y: scrollY });
          }
          return value;
        };
      }
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const draw = gl[name]; if (!draw) continue;
        gl[name] = function(...args) { if (window.scrollProbe.active) window.scrollProbe.draws++; return draw.apply(this, args); };
      }
      const bind = gl.bindFramebuffer;
      gl.bindFramebuffer = function(...args) { if (window.scrollProbe.active) window.scrollProbe.targets++; return bind.apply(this, args); };
      return gl;
    };
    new PerformanceObserver(list => {
      if (window.scrollProbe.active) window.scrollProbe.longTasks.push(...list.getEntries().map(e => e.duration));
    }).observe({ type: 'longtask', buffered: false });
  });
  const page = await context.newPage();
  await page.goto(process.env.LANDING_URL || 'http://127.0.0.1:3100/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-gallery-mode="webgl"]', { timeout: 90_000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => { window.scrollProbe.active = true; window.scrollProbe.draws = 0; });
  const stage = page.getByRole('group', { name: 'Trưng bày Asset 3D tương tác' });
  await stage.focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(500);
  const inputProbe = await page.evaluate(() => { window.scrollProbe.active = false; return { draws: window.scrollProbe.draws, triggers: window.gsap?.core.globals().ScrollTrigger?.getAll().length ?? null }; });
  await page.keyboard.press('Home'); await stage.evaluate(element => element.blur()); await page.waitForTimeout(500);
  const version = await page.evaluate(() => {
    const canvas = document.querySelector('[data-gallery-mode] canvas');
    const gl = canvas.getContext('webgl2'); const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return { gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), canvas: [canvas.width, canvas.height], previewFont: getComputedStyle(document.querySelector('[class*="miniCategories"] span')).fontSize, previewBorder: getComputedStyle(document.querySelector('[class*="illustration"]')).borderWidth };
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const phases = [];
  for (const [name, top, distance] of [['rotate', 0, 0], ['hero', 0, -950], ['content', 1950, -950], ['reverse', 900, 800]]) {
    await page.evaluate(top => scrollTo(0, top), top); await page.waitForTimeout(1000);
    const before = await cdp.send('Performance.getMetrics');
    await page.evaluate(() => {
      const probe = window.scrollProbe;
      Object.assign(probe, { draws: 0, targets: 0, frames: [], longTasks: [], shaderCalls: 0, slowGL: [], active: true });
      let last = 0, draws = 0, targets = 0;
      const tick = time => {
        if (!probe.active) return;
        if (last) probe.frames.push({ ms: time - last, draws: probe.draws - draws, targets: probe.targets - targets });
        last = time; draws = probe.draws; targets = probe.targets; requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    if (name === 'rotate') {
      await stage.focus(); await page.keyboard.press('ArrowRight');
    } else await cdp.send('Input.synthesizeScrollGesture', { x: 720, y: 650, yDistance: distance, speed: 300, gestureSourceType: 'mouse' });
    await page.waitForTimeout(800);
    const after = await cdp.send('Performance.getMetrics');
    const sample = await page.evaluate(() => { window.scrollProbe.active = false; return { ...window.scrollProbe, scrollY }; });
    const percentile = (values, p) => values.length ? values.sort((a,b) => a-b)[Math.min(values.length-1, Math.floor(values.length*p))] : 0;
    const timings = sample.frames.map(f => f.ms), rendered = sample.frames.filter(f => f.draws);
    const metrics = Object.fromEntries(after.metrics.filter(m => ['TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration'].includes(m.name)).map(m => [m.name, +(m.value - before.metrics.find(b => b.name === m.name).value).toFixed(4)]));
    phases.push({ name, frames: timings.length, frameMedianMs: +percentile(timings,.5).toFixed(2), frameP95Ms: +percentile(timings,.95).toFixed(2), over33Ms: timings.filter(t=>t>34).length, drawCalls: sample.draws, drawsPerRenderedFrame: percentile(rendered.map(f=>f.draws),.5), framebufferBinds: sample.targets, longTasks: sample.longTasks.length, maxLongTaskMs: Math.max(0,...sample.longTasks), shaderCalls: sample.shaderCalls, slowGL: sample.slowGL, metrics, scrollY: sample.scrollY });
    if (name === 'rotate') { await page.keyboard.press('Home'); await stage.evaluate(element => element.blur()); }
  }
  await page.evaluate(() => scrollTo(0, 600)); await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(output, 'scroll-600.png') });
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(output, 'hero.png') });
  const report = { version, inputProbe, phases };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await browser.close(); }
