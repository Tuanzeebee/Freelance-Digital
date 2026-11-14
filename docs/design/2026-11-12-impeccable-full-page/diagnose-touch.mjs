import { chromium } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
const dir = new URL('./', import.meta.url);
const browser = await chromium.launch({ executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
const context = await browser.newContext({viewport:{width:390,height:900},isMobile:true,hasTouch:true});
await context.route('**/api/v1/**', r=>r.fulfill({status:401,contentType:'application/json',body:'{}'}));
const page = await context.newPage();
await page.goto('http://127.0.0.1:3100/',{waitUntil:'domcontentloaded'});
await page.waitForSelector('[data-gallery-mode="webgl"]',{timeout:60000});
await page.locator('[data-gallery-mode]').scrollIntoViewIfNeeded();
await page.evaluate(()=>{window.gestures=[]; for(const type of ['pointerdown','pointermove','pointerup','pointercancel']) document.addEventListener(type,e=>window.gestures.push({type,x:e.clientX,y:e.clientY,target:e.target.className}));});
const canvas = page.locator('[data-gallery-mode] canvas');
const bounds = await canvas.boundingBox();
const before = await canvas.screenshot({path:new URL('touch-before.png',dir).pathname.slice(1)});
const afterScreenshotBounds = await canvas.boundingBox();
const cdp=await context.newCDPSession(page);
const y=Math.min(740,bounds.y+bounds.height/2);
await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:100,y}]});
for(let x=115;x<=220;x+=15) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});
await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
await page.waitForTimeout(650);
const after=await canvas.screenshot({path:new URL('touch-after.png',dir).pathname.slice(1)});
const report={bounds,afterScreenshotBounds,changed:!before.equals(after),events:await page.evaluate(()=>window.gestures),mode:await page.locator('[data-gallery-mode]').getAttribute('data-gallery-mode')};
console.log(JSON.stringify(report,null,2));
await writeFile(new URL('touch-diagnostic.json',dir),JSON.stringify(report,null,2));
} finally { await browser.close(); }
