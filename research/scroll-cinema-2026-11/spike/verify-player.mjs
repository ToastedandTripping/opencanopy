// Headless check of the player: Pixel-like viewport, scroll steps, screenshots + canvas snapshots.
// usage: node verify-player.mjs [--base http://127.0.0.1:8787] [--tier hi|lo] [--reduced] [--steps 12]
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
const STEPS = Number(arg('--steps', 12));
const REDUCED = args.includes('--reduced');
const OUT = path.join(HERE, 'out', 'player-shots');
fs.mkdirSync(OUT, { recursive: true });
const tag = REDUCED ? 'reduced' : TIER;
for (const f of fs.readdirSync(OUT)) if (f.startsWith(tag + '-')) fs.unlinkSync(path.join(OUT, f));

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
if (REDUCED) await page.emulateMedia({ reducedMotion: 'reduce' });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
let netBytes = 0, frameNet = 0;
const byType = {};
page.on('response', async (r) => { try { const b = await r.body(); netBytes += b.length; const u = r.url(); const k = /\/(hi|lo)\/f\d+\.webp$/.test(u) ? 'frames' : /fonts\.(googleapis|gstatic)/.test(u) ? 'fonts' : 'page'; byType[k] = (byType[k] || 0) + b.length; if (k === 'frames') frameNet += b.length; } catch {} });

const result = { tier: tag, steps: [] };
await page.goto(`${BASE}/player/index.html?debug=1&tier=${TIER}`, { waitUntil: 'load' });
await page.waitForTimeout(4000); // let the pre-scroll ladder settle; nothing has scrolled yet
result.beforeFirstScroll = await page.evaluate(() => window.__player && window.__player.state());
result.netBytesBeforeFirstScroll = netBytes;
result.netByTypeBeforeFirstScroll = { ...byType };
result.fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family + ' ' + f.weight));

const overlayState = () => page.evaluate(() => ({
  year: document.getElementById('year').textContent, yearOpacity: document.getElementById('year').style.opacity,
  red: document.getElementById('red').textContent, redOpacity: document.getElementById('fig-red').style.opacity,
  green: document.getElementById('green').textContent, greenOpacity: document.getElementById('fig-green').style.opacity,
  gradTop: document.getElementById('grad-top').style.opacity,
  link: document.getElementById('maplink').style.opacity,
  beats: [...document.querySelectorAll('.beat')].map((b) => ({ o: b.style.opacity, lines: Math.round(b.getBoundingClientRect().height / (17 * 1.45)), text: b.textContent.slice(0, 40) })),
}));

if (REDUCED) {
  await page.evaluate(() => document.querySelectorAll('.still img').forEach((i) => { i.loading = 'eager'; }));
  await page.waitForTimeout(2500);
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  result.stills = await page.evaluate(() => [...document.querySelectorAll('.still')].map((f) => ({
    src: f.querySelector('img').getAttribute('src'),
    year: (f.querySelector('.year') || {}).textContent, yearShown: !f.querySelector('.year.off'),
    red: (f.querySelector('.figure-red .num') || {}).textContent, redShown: !f.querySelector('.figure-red.off'),
    green: (f.querySelector('.figure-green .num') || {}).textContent, greenShown: !f.querySelector('.figure-green.off'),
    copy: (f.querySelector('.copy p') || {}).textContent, link: (f.querySelector('.maplink') || {}).href,
    ok: f.querySelector('img').complete && f.querySelector('img').naturalWidth > 0,
  })));
  result.actHidden = await page.evaluate(() => document.getElementById('act').hidden);
  await page.screenshot({ path: path.join(OUT, `reduced-full.png`), fullPage: true });
  const stills = await page.$$('.still');
  for (let k = 0; k < stills.length; k++) await stills[k].screenshot({ path: path.join(OUT, `reduced-still${k}.png`) });
  result.pageHeight = h;
} else {
  const geo = await page.evaluate(() => { const a = document.getElementById('act'); const r = a.getBoundingClientRect(); return { top: r.top + scrollY, height: r.height, vh: innerHeight }; });
  result.geometry = geo;
  for (let k = 0; k < STEPS; k++) {
    const y = Math.round(geo.top + (k / (STEPS - 1)) * (geo.height - geo.vh));
    await page.evaluate((yy) => window.scrollTo(0, yy), y);
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => window.__player.state());
    const ov = await overlayState();
    const name = `${tag}-step${String(k).padStart(2, '0')}`;
    await page.screenshot({ path: path.join(OUT, name + '.png') });
    const data = await page.evaluate(() => window.__player.snapshot());
    fs.writeFileSync(path.join(OUT, name + '-canvas.png'), Buffer.from(data.split(',')[1], 'base64'));
    result.steps.push({ k, scrollY: y, ...st, ...ov });
  }
  // beat line counts at full opacity: force each beat visible in turn and measure
  result.beatLines = await page.evaluate(() => [...document.querySelectorAll('.beat')].map((b) => { b.style.opacity = 1; const h = b.getBoundingClientRect().height; b.style.opacity = ''; return { lines: Math.round(h / (17 * 1.45)), height: Math.round(h), text: b.textContent }; }));
  // end: CTA
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, `${tag}-end.png`), fullPage: false });
  result.cta = await page.evaluate(() => document.getElementById('cta').href);
  result.sources = await page.evaluate(() => [...document.querySelectorAll('#sources-list dt')].map((d) => d.textContent));
}
result.netBytesTotal = netBytes;
result.netByTypeTotal = byType;
result.console = errs;
fs.writeFileSync(path.join(OUT, `${tag}-result.json`), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
