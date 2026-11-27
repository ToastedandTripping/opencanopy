// Builds SAMPLE data for the spike (never the real files).
// Source: FTEN cutblocks ndjson (props DISTURBANCE_START_DATE, PLANNED_GROSS_BLOCK_AREA).
// Output: data/sample-stands.geojson (empty: the sample carries no og/young),
//         data/sample-logged.geojson, data/sample-series.json, data/sample-frames.json.
//
// usage: node build-sample.mjs <cut_sw.ndjson>
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { createRequire } from 'node:module';

const require = createRequire('/home/leesalo/Projects/opencanopy/node_modules/');
const polyclip = require('polyclip-ts');

const HERE = path.dirname(new URL(import.meta.url).pathname);
const SRC = process.argv[2];
if (!SRC) { console.error('usage: node build-sample.mjs <cut_sw.ndjson>'); process.exit(2); }

const BOX = [-124.75, 48.55, -124.35, 48.75]; // w s e n, Port Renfrew area
const [W, S, E, N] = BOX;
const boxPoly = [[[W, S], [E, S], [E, N], [W, N], [W, S]]];

function bboxOf(coords) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; return; }
    for (const x of c) walk(x);
  };
  walk(coords);
  return [w, s, e, n];
}

const stats = { read: 0, undated: 0, big: 0, outside: 0, clippedEmpty: 0, kept: 0, badGeom: 0 };
const feats = [];
const rl = readline.createInterface({ input: fs.createReadStream(SRC), crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  stats.read++;
  const f = JSON.parse(line);
  const p = f.properties || {};
  const d = p.DISTURBANCE_START_DATE;
  if (!d) { stats.undated++; continue; }
  const area = Number(p.PLANNED_GROSS_BLOCK_AREA);
  if (Number.isFinite(area) && area >= 2000) { stats.big++; continue; }
  const g = f.geometry;
  if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) { stats.badGeom++; continue; }
  const [bw, bs, be, bn] = bboxOf(g.coordinates);
  if (be < W || bw > E || bn < S || bs > N) { stats.outside++; continue; }
  let clipped;
  try {
    clipped = polyclip.intersection(g.type === 'Polygon' ? [g.coordinates] : g.coordinates, [boxPoly]);
  } catch (err) { stats.badGeom++; continue; }
  if (!clipped || clipped.length === 0) { stats.clippedEmpty++; continue; }
  const y = Number(String(d).slice(0, 4));
  feats.push({
    type: 'Feature',
    geometry: clipped.length === 1 ? { type: 'Polygon', coordinates: clipped[0] } : { type: 'MultiPolygon', coordinates: clipped },
    properties: { y, src: 'ften', _ha: Number.isFinite(area) ? area : null },
  });
  stats.kept++;
}

// series: cumulative PLANNED_GROSS_BLOCK_AREA by year. SAMPLE ONLY: planned area, not
// dissolved, not clipped to the box. The orchestrator's real series replaces this.
const years = [];
for (let y = 1990; y <= 2025; y++) years.push(y);
const recordStart = Math.min(...feats.map((f) => f.properties.y));
let before = 0;
const byYear = new Map();
for (const f of feats) {
  const y = f.properties.y;
  const ha = f.properties._ha || 0;
  if (y < years[0]) before += ha; else byYear.set(y, (byYear.get(y) || 0) + ha);
}
let acc = before;
const loggedHa = years.map((y) => { acc += byYear.get(y) || 0; return Math.round(acc * 100) / 100; });
for (const f of feats) delete f.properties._ha;

const series = {
  years, loggedHa, recordStart,
  valley: { name: 'SAMPLE: Port Renfrew box', bbox: BOX },
  ogHaToday: null,
  source: {
    note: 'SAMPLE. Cumulative FTEN PLANNED_GROSS_BLOCK_AREA of cutblocks whose geometry intersects the box, undated and >= 2000 ha skipped. Not dissolved, not clipped area. Do not publish.',
    cutblocks: path.basename(SRC),
    built: new Date().toISOString(),
  },
};

// frames: 24, smoothstep descent; year linear 1990 -> 2025 rounded to integer.
const cx = (W + E) / 2, cy = (S + N) / 2;
const frames = [];
const n = 24;
for (let i = 0; i < n; i++) {
  const t = i / (n - 1);
  const e = t * t * (3 - 2 * t);
  frames.push({
    i,
    center: [Math.round(cx * 1e6) / 1e6, Math.round(cy * 1e6) / 1e6],
    zoom: Math.round((10.2 + e * 1.0) * 1000) / 1000,
    pitch: Math.round((70 - e * 70) * 100) / 100,
    bearing: Math.round((-30 + e * 30) * 100) / 100,
    year: Math.round(1990 + t * 35),
  });
}

const out = (name, obj) => fs.writeFileSync(path.join(HERE, 'data', name), JSON.stringify(obj));
out('sample-stands.geojson', { type: 'FeatureCollection', features: [] });
out('sample-logged.geojson', { type: 'FeatureCollection', features: feats });
out('sample-series.json', series);
out('sample-frames.json', frames);
console.log(JSON.stringify({ stats, recordStart, finalHa: loggedHa.at(-1), frames: frames.length }, null, 1));
