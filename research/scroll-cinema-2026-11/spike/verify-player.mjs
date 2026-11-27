// Headless check of the player: Pixel-like viewport, 10 scroll steps, screenshots + canvas snapshots.
// usage: node verify-player.mjs [--base http://127.0.0.1:8787] [--tier hi|lo] [--reduced]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire('/home/leesalo/Projects/opencanopy/node_modules/');
const { chromium } = require('playwright');

const HERE = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const BASE = arg('--base', 'http://127.0.0.1:8787');
const TIER = arg('--tier', 'hi');
const REDUCED = args.includes('--reduced');
const OUT = path.join(HERE, 'out', 'player-shots');
fs.mkdirSync(OUT, { recursive: true });
const tag = REDUCED ? 'reduced' : TIER;

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
if (REDUCED) await page.emulateMedia({ reducedMotion: 'reduce' });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
let netBytes = 0;
page.on('response', async (r) => { try { const b = await r.body(); netBytes += b.length; } catch {} });

const result = { tier: tag, steps: [] };
await page.goto(`${BASE}/player/index.html?debug=1&tier=${TIER}`, { waitUntil: 'load' });
await page.waitForTimeout(4000); // let the pre-scroll ladder settle; nothing has scrolled yet
result.beforeFirstScroll = await page.evaluate(() => window.__player && window.__player.state());
result.netBytesBeforeFirstScroll = netBytes;

if (REDUCED) {
  await page.evaluate(() => document.querySelectorAll('.still img').forEach((i) => { i.loading = 'eager'; }));
  await page.waitForTimeout(2000);
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  result.stills = await page.evaluate(() => [...document.querySelectorAll('.still')].map((f) => ({ src: f.querySelector('img').getAttribute('src'), cap: f.querySelector('figcaption').textContent, ok: f.querySelector('img').complete && f.querySelector('img').naturalWidth > 0 })));
  result.final = await page.evaluate(() => document.getElementById('final').textContent);
  result.actHidden = await page.evaluate(() => document.getElementById('act').hidden);
  await page.screenshot({ path: path.join(OUT, `reduced-full.png`), fullPage: true });
  result.pageHeight = h;
} else {
  const geo = await page.evaluate(() => { const a = document.getElementById('act'); const r = a.getBoundingClientRect(); return { top: r.top + scrollY, height: r.height, vh: innerHeight }; });
  result.geometry = geo;
  for (let k = 0; k < 10; k++) {
    const y = Math.round(geo.top + (k / 9) * (geo.height - geo.vh));
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ ...window.__player.state(), year: document.getElementById('year').textContent, ha: document.getElementById('ha').textContent, beats: [...document.querySelectorAll('.beat')].map((b) => b.style.opacity) }));
    const name = `${tag}-step${String(k).padStart(2, '0')}`;
    await page.screenshot({ path: path.join(OUT, name + '.png') });
    const data = await page.evaluate(() => window.__player.snapshot());
    fs.writeFileSync(path.join(OUT, name + '-canvas.png'), Buffer.from(data.split(',')[1], 'base64'));
    result.steps.push({ k, scrollY: y, ...st });
  }
  // end: CTA
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, `${tag}-end.png`) });
  result.cta = await page.evaluate(() => document.getElementById('cta').href);
}
result.netBytesTotal = netBytes;
result.console = errs;
fs.writeFileSync(path.join(OUT, `${tag}-result.json`), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
