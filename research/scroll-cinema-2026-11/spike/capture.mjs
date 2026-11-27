// Captures every frame in frames.json through render/index.html. HEADLESS ONLY.
// usage: node capture.mjs [--set sample] [--base http://127.0.0.1:8787] [--from N] [--to N]
// Contract: a frame PNG is written only after the map reported idle with every tile loaded.
// A frame that misses the gate is retried once; a second miss fails the whole run.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire('/home/leesalo/Projects/opencanopy/node_modules/');
const { chromium } = require('playwright');

const HERE = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const SET = arg('--set', 'real');
const BASE = arg('--base', 'http://127.0.0.1:8787');
const prefix = SET === 'sample' ? 'sample-' : '';
const frames = JSON.parse(fs.readFileSync(path.join(HERE, 'data', prefix + 'frames.json'), 'utf8'));
const FROM = Number(arg('--from', 0));
const TO = Number(arg('--to', frames.length - 1));
const OUT = path.join(HERE, 'out', 'frames');
const LOG = path.join(HERE, 'out', 'capture-log.json');
const WORKLOG = path.join(HERE, 'WORKLOG.md');
const TIMEOUT = 120_000;

const wl = (s) => { fs.appendFileSync(WORKLOG, s + '\n'); console.log(s); };
const now = () => new Date().toISOString();

function load1() {
  const s = execFileSync('uptime', { encoding: 'utf8' });
  const m = s.match(/load averages?:\s*([\d.]+)/);
  return m ? Number(m[1]) : NaN;
}
async function waitForLoad() {
  let l = load1();
  if (!(l > 8)) { wl(`- ${now()} capture load gate: 1-min load ${l}, under 8, starting.`); return; }
  wl(`- ${now()} capture load gate: 1-min load ${l} > 8, waiting (polling every 60 s).`);
  while ((l = load1()) > 8) {
    console.log(`[capture] load ${l} > 8, waiting 60 s`);
    await new Promise((r) => setTimeout(r, 60_000));
  }
  wl(`- ${now()} capture load gate: 1-min load ${l}, under 8, starting.`);
}

await waitForLoad();
fs.mkdirSync(OUT, { recursive: true });

if (FROM === 0) { for (const f of fs.readdirSync(OUT)) if (/^f\d{4}\.png$/.test(f)) fs.unlinkSync(path.join(OUT, f)); }

const t0 = Date.now();
const GPU_ARGS = ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'];
const URL_ = `${BASE}/render/index.html${SET === 'sample' ? '?set=sample' : ''}`;
const log = { set: SET, started: now(), viewport: '360x640@2', launchArgs: null, gpuAttempt: null, renderer: null, frames: [], totalMs: null, ok: false, failure: null };
const writeLog = () => fs.writeFileSync(LOG, JSON.stringify(log, null, 1));

// Opens the renderer and warms it on the first frame. Returns the page errors seen while doing so.
async function open(launchArgs) {
  const browser = await chromium.launch({ headless: true, args: launchArgs });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(URL_, { waitUntil: 'load' });
  await page.waitForFunction(() => window.mapReady, null, { timeout: 60_000 });
  await page.evaluate(() => window.mapReady);
  await page.evaluate((fr) => window.setFrame(fr), frames[FROM]);
  await Promise.race([page.evaluate(() => window.frameReady()), new Promise((r) => setTimeout(r, TIMEOUT))]);
  const renderer = await page.evaluate(() => window.rendererInfo());
  return { browser, page, errs, renderer };
}

// GPU flags first. If they throw a WebGL error during warm-up (seen: "Could not compile fragment
// shader" in the terrain depth pass, then a lost context), relaunch with Chromium's defaults.
let r = await open(GPU_ARGS);
log.gpuAttempt = { args: GPU_ARGS, renderer: r.renderer, warmupErrors: r.errs.slice(0, 10) };
if (r.errs.some((e) => /pageerror|context|shader/i.test(e))) {
  wl(`- ${now()} GPU flags ${GPU_ARGS.join(' ')} raised during warm-up: ${JSON.stringify(r.errs.slice(0, 3))}; renderer ${r.renderer.renderer}. Relaunching with default flags.`);
  await r.browser.close();
  r = await open([]);
  log.launchArgs = [];
} else {
  log.launchArgs = GPU_ARGS;
}
const { browser, page } = r;
const consoleErrs = r.errs;
if (consoleErrs.length) wl(`- ${now()} warm-up errors on the capture browser: ${JSON.stringify(consoleErrs.slice(0, 3))}`);

try {
  log.renderer = r.renderer;
  wl(`- ${now()} WebGL renderer: ${JSON.stringify(log.renderer)} (launch args: ${JSON.stringify(log.launchArgs)})`);
  if (/swiftshader|llvmpipe|software/i.test(JSON.stringify(log.renderer))) wl('  (software rasteriser: acceptable for pre-rendering, logged as such)');

  for (let k = FROM; k <= TO; k++) {
    const f = frames[k];
    if (f.i !== k) throw new Error(`frames.json entry ${k} has i=${f.i}; refusing to guess`);
    let ok = false, waitMs = 0, timedOut = 0;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      const s = Date.now();
      const errsBefore = consoleErrs.length;
      await page.evaluate((fr) => window.setFrame(fr), f);
      const res = await Promise.race([
        page.evaluate(() => window.frameReady()).then(() => 'ready'),
        new Promise((r) => setTimeout(() => r('timeout'), TIMEOUT)),
      ]);
      waitMs = Date.now() - s;
      const newPageErr = consoleErrs.slice(errsBefore).find((e) => e.startsWith('pageerror'));
      if (res === 'ready' && newPageErr) { console.log(`[capture] frame ${k} attempt ${attempt + 1}: page error during render (${newPageErr}); treated as a miss`); timedOut++; continue; }
      if (res === 'ready') ok = true; else { timedOut++; console.log(`[capture] frame ${k} attempt ${attempt + 1} timed out after ${waitMs} ms`); }
    }
    if (!ok) {
      log.frames.push({ i: k, waitMs, timedOut: true, attempts: 2, written: false });
      throw new Error(`frame ${k} missed the idle+tiles gate twice; no partial frame written`);
    }
    // two further animation frames, then grab the canvas
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const file = path.join(OUT, `f${String(k).padStart(4, '0')}.png`);
    await page.locator('#map canvas').screenshot({ path: file, animations: 'disabled' });
    log.frames.push({ i: k, year: f.year, waitMs, timedOut: timedOut > 0, attempts: 1 + timedOut, written: true });
    console.log(`[capture] f${k} year ${f.year} wait ${waitMs} ms`);
    writeLog();
  }
  log.ok = true;
} catch (e) {
  log.failure = String(e && e.stack || e);
  console.error('[capture] FAILED:', log.failure);
  process.exitCode = 1;
} finally {
  log.totalMs = Date.now() - t0;
  const waits = log.frames.filter((x) => x.written).map((x) => x.waitMs);
  log.meanWaitMs = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : null;
  log.maxWaitMs = waits.length ? Math.max(...waits) : null;
  log.mapErrors = await page.evaluate(() => window.__errors || []).catch(() => []);
  log.consoleErrors = consoleErrs.slice(0, 50);
  log.finished = now();
  writeLog();
  await browser.close();
  wl(`- ${now()} capture ${log.ok ? 'OK' : 'FAILED'}: ${log.frames.filter((x) => x.written).length} frames, total ${log.totalMs} ms, mean wait ${log.meanWaitMs} ms, max ${log.maxWaitMs} ms, map errors ${log.mapErrors.length}.`);
}
