// Static server for spike/ plus two caching, same-origin tile proxies. No dependencies.
//   /dem/{z}/{x}/{y}.png  -> https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
//   /ofm/planet           -> https://tiles.openfreemap.org/planet (TileJSON, tile URLs rewritten to /ofm/)
//   /ofm/<anything>       -> https://tiles.openfreemap.org/<anything>
// Cache: spike/.cache/ (gitignored). After the first run a render is reproducible offline.
// Polite: at most 6 concurrent upstream fetches.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const CACHE = path.join(ROOT, '.cache');
const PORT = Number(process.env.PORT || 8787);
const HOST = '127.0.0.1';
const OFFLINE = process.env.OFFLINE === '1';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.geojson': 'application/geo+json',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.pbf': 'application/x-protobuf',
  '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml',
};

// ---- concurrency gate (max 6 upstream) ----
let active = 0;
const queue = [];
const stats = { upstream: 0, cacheHit: 0, upstreamErr: 0 };
function gate() {
  return new Promise((res) => {
    const go = () => { active++; res(() => { active--; const n = queue.shift(); if (n) n(); }); };
    if (active < 6) go(); else queue.push(go);
  });
}
const inflight = new Map(); // dedupe concurrent misses on the same key

async function cachedFetch(key, url) {
  const file = path.join(CACHE, key);
  const miss = file + '.404';
  if (fs.existsSync(file)) { stats.cacheHit++; return { status: 200, body: await fsp.readFile(file) }; }
  if (fs.existsSync(miss)) { stats.cacheHit++; return { status: 404, body: Buffer.alloc(0) }; }
  if (OFFLINE) return { status: 504, body: Buffer.from('offline, not cached') };
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    const release = await gate();
    try {
      stats.upstream++;
      let lastErr;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await fetch(url, { headers: { 'User-Agent': 'opencanopy-scroll-spike/0.1 (pre-render, cached)' } });
          if (r.status === 404 || r.status === 204) {
            await fsp.mkdir(path.dirname(miss), { recursive: true });
            await fsp.writeFile(miss, '');
            return { status: 404, body: Buffer.alloc(0) };
          }
          if (!r.ok) throw new Error('upstream ' + r.status);
          const body = Buffer.from(await r.arrayBuffer());
          await fsp.mkdir(path.dirname(file), { recursive: true });
          const tmp = file + '.tmp' + process.pid;
          await fsp.writeFile(tmp, body);
          await fsp.rename(tmp, file);
          return { status: 200, body };
        } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 500 * (attempt + 1))); }
      }
      stats.upstreamErr++;
      console.error('[serve] upstream failed', url, String(lastErr));
      return { status: 502, body: Buffer.from(String(lastErr)) };
    } finally { release(); }
  })();
  inflight.set(key, p);
  try { return await p; } finally { inflight.delete(key); }
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://${req.headers.host || HOST + ':' + PORT}`);
    const p = decodeURIComponent(u.pathname);

    let m;
    if ((m = p.match(/^\/dem\/(\d+)\/(\d+)\/(\d+)\.png$/))) {
      const [, z, x, y] = m;
      const r = await cachedFetch(`dem/${z}/${x}/${y}.png`, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`);
      res.writeHead(r.status, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      return res.end(r.body);
    }
    if (p === '/ofm/planet') {
      const r = await cachedFetch('ofm/planet.json', 'https://tiles.openfreemap.org/planet');
      if (r.status !== 200) { res.writeHead(r.status); return res.end(r.body); }
      const tj = JSON.parse(r.body.toString('utf8'));
      const origin = `http://${req.headers.host}`;
      tj.tiles = tj.tiles.map((t) => t.replace('https://tiles.openfreemap.org/', origin + '/ofm/'));
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(tj));
    }
    if ((m = p.match(/^\/ofm\/(.+\.pbf)$/)) && !p.includes('..')) {
      const r = await cachedFetch(`ofm/${m[1]}`, `https://tiles.openfreemap.org/${m[1]}`);
      res.writeHead(r.status, { 'Content-Type': 'application/x-protobuf', 'Cache-Control': 'no-store' });
      return res.end(r.body);
    }
    if (p === '/__stats') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ...stats, active, queued: queue.length })); }

    // static
    let rel = path.normalize(p).replace(/^(\.\.[/\\])+/, '');
    let file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (rel.split(path.sep).includes('.cache')) { res.writeHead(403); return res.end(); }
    let st = await fsp.stat(file).catch(() => null);
    if (st && st.isDirectory()) { file = path.join(file, 'index.html'); st = await fsp.stat(file).catch(() => null); }
    if (!st) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error('[serve] error', req.url, e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});

server.listen(PORT, HOST, () => console.log(`[serve] http://${HOST}:${PORT}/ pid=${process.pid} root=${ROOT}${OFFLINE ? ' OFFLINE' : ''}`));
