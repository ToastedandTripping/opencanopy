#!/usr/bin/env python3
"""Build the valley data for the scroll-cinema spike: the polygons the frames
are drawn from and the hectare series the on-screen number is read from, from
the same inputs in one pass, so picture and number cannot drift apart.

Classes follow /map's forest-age classify() (scripts/lib/extractors.ts):
harvested if HARVEST_DATE is set, else old growth at PROJ_AGE_1 >= 250, mature
at >= 80, young below. Through time:
  - a stand with an inventory harvest date is drawn logged from that year;
  - an FTEN cutblock is drawn logged from its DISTURBANCE_START_DATE year,
    dropped when max(recorded, drawn) area >= 2,000 ha (the MEASURE cap);
    undated FTEN blocks are not drawn (DECISIONS 2026-10-02 ruling B);
  - old growth (250+ today) is drawn throughout, under any logging;
  - young stands appear in their origin year, REF_YEAR - PROJ_AGE_1;
  - everything else is land.
Logged hectares in year Y = area of the union of every logged polygon dated
<= Y, inside the count boundary, in BC Albers (EPSG:3005). No stand counts
twice, whichever record it comes from.

usage: valley_series.py VRI.ndjson FTEN.ndjson OUTDIR --name NAME
           --render W S E N [--count W S E N | --boundary boundary.geojson]
"""
import argparse, json, math, subprocess, sys
from pathlib import Path
from shapely.geometry import shape, box, mapping
from shapely.ops import transform, unary_union
from shapely import set_precision
from pyproj import Transformer

REF_YEAR = 2025  # VRI projects PROJ_AGE_1 to the inventory's current year; one-year slack
CAP_HA = 2000.0
alb = Transformer.from_crs(4326, 3005, always_xy=True).transform

ap = argparse.ArgumentParser()
ap.add_argument('vri'); ap.add_argument('ften'); ap.add_argument('out')
ap.add_argument('--name', required=True)
ap.add_argument('--render', nargs=4, type=float, required=True)
ap.add_argument('--count', nargs=4, type=float)
ap.add_argument('--boundary')
ap.add_argument('--clock-start', type=int, default=None,
                help='first year on the clock; defaults to the first dated year inside the count area')
a = ap.parse_args()
R = box(*a.render)
if a.boundary:
    gj = json.load(open(a.boundary))
    feats = gj['features'] if 'features' in gj else [gj]
    C = unary_union([shape(f['geometry']) for f in feats])
else:
    C = box(*(a.count or a.render))
C_alb = transform(alb, C)

def yr(v):
    if v in (None, '', 'null'): return None
    try: return int(str(v)[:4])
    except ValueError: return None

def clean(g):
    g = g.buffer(0) if not g.is_valid else g
    return g.intersection(R)

stands, logged = [], []   # (geom, props)
n = dict(vri_harvested=0, vri_og=0, vri_young=0, vri_mature=0, vri_noage=0,
         ften_dated=0, ften_undated=0, ften_capped=0)
for line in open(a.vri):
    f = json.loads(line); p = f['properties']; g = shape(f['geometry'])
    if not g.intersects(R): continue
    g = clean(g)
    if g.is_empty: continue
    hy = yr(p.get('HARVEST_DATE')); age = p.get('PROJ_AGE_1')
    if hy:
        logged.append((g, {'y': hy, 'src': 'vri'})); n['vri_harvested'] += 1
    elif not isinstance(age, (int, float)) or age <= 0:
        n['vri_noage'] += 1
    elif age >= 250:
        stands.append((g, {'c': 'og', 'y0': None})); n['vri_og'] += 1
    elif age >= 80:
        n['vri_mature'] += 1
    else:
        stands.append((g, {'c': 'young', 'y0': int(REF_YEAR - age)})); n['vri_young'] += 1
for line in open(a.ften):
    f = json.loads(line); p = f['properties']; g = shape(f['geometry'])
    if not g.intersects(R): continue
    y = yr(p.get('DISTURBANCE_START_DATE'))
    if not y: n['ften_undated'] += 1; continue
    drawn = transform(alb, g).area / 1e4
    if max(drawn, p.get('PLANNED_GROSS_BLOCK_AREA') or 0) >= CAP_HA: n['ften_capped'] += 1; continue
    g = clean(g)
    if g.is_empty: continue
    logged.append((g, {'y': y, 'src': 'ften'})); n['ften_dated'] += 1

# the dated record's start is measured inside the count area, not the render area
dated_in = sorted({p['y'] for g, p in logged if transform(alb, g).intersects(C_alb)})
record_start = dated_in[0]
y0, y1 = (a.clock_start or record_start), 2025
# cumulative union inside the count boundary, year by year
by_year = {}
for g, p in logged:
    by_year.setdefault(p['y'], []).append(transform(alb, g))
U = None; series = []
for Y in range(y0, y1 + 1):
    if Y in by_year:
        add = unary_union(by_year[Y]).intersection(C_alb)
        U = add if U is None else unary_union([U, add])
    series.append(0.0 if U is None else U.area / 1e4)
# young stands (no harvest date) by origin year, inside the count area: drawn grey, never counted as logged
young_by_y0 = {}
for g, p in stands:
    if p['c'] == 'young':
        young_by_y0.setdefault(p['y0'], []).append(transform(alb, g))
pre = [g for y, gs in young_by_y0.items() if y < y0 for g in gs]
Yg = unary_union(pre).intersection(C_alb) if pre else None; young_series = []
for Y in range(y0, y1 + 1):
    if Y in young_by_y0:
        add = unary_union(young_by_y0[Y]).intersection(C_alb)
        Yg = add if Yg is None else unary_union([Yg, add])
    young_series.append(0.0 if Yg is None else Yg.area / 1e4)
young_before = [y for y in young_by_y0 if y < y0]
og_alb = unary_union([transform(alb, g) for g, p in stands if p['c'] == 'og']).intersection(C_alb)
og_standing = og_alb.difference(U) if U is not None else og_alb
# how much each record adds that the other does not, for the honesty notes
vri_u = unary_union([transform(alb, g) for g, p in logged if p['src'] == 'vri']).intersection(C_alb)
ften_u = unary_union([transform(alb, g) for g, p in logged if p['src'] == 'ften']).intersection(C_alb)
first_year_ha = {}
for Y in sorted(by_year):
    first_year_ha[Y] = round(unary_union(by_year[Y]).intersection(C_alb).area / 1e4, 1)

out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
def fc(items):
    feats = []
    for g, p in items:
        g = set_precision(g.simplify(0.00003, preserve_topology=True), 1e-6)
        if not g.is_empty: feats.append({'type': 'Feature', 'properties': p, 'geometry': mapping(g)})
    return {'type': 'FeatureCollection', 'features': feats}
json.dump(fc(stands), open(out / 'stands.geojson', 'w'), separators=(',', ':'))
json.dump(fc(logged), open(out / 'logged.geojson', 'w'), separators=(',', ':'))
try:
    sha = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=Path(__file__).parent, text=True).strip()
except Exception:
    sha = None
countArea = C_alb.area / 1e4
s = {
    '_note': 'Generated by research/scroll-cinema-2026-11/scripts/valley_series.py. Spike only, not a shipped figure.',
    'valley': {'name': a.name, 'render_bbox': a.render, 'count_area_ha': round(countArea, 1),
               'count': 'boundary file ' + a.boundary if a.boundary else 'bbox ' + json.dumps(a.count or a.render)},
    'years': list(range(y0, y1 + 1)),
    'loggedHa': [round(v, 1) for v in series],
    'recordStart': record_start,
    'clockStart': y0,
    'youngHaByOrigin': [round(v, 1) for v in young_series],
    'youngOriginBeforeClock': len(young_before),
    'ogHaToday': round(og_standing.area / 1e4, 1),
    'ogHaInventory': round(og_alb.area / 1e4, 1),
    'datedLoggedByRecord': {'inventory_only_ha': round(vri_u.difference(ften_u).area / 1e4, 1),
                            'ften_only_ha': round(ften_u.difference(vri_u).area / 1e4, 1),
                            'both_ha': round(vri_u.intersection(ften_u).area / 1e4, 1)},
    'firstYearHa': first_year_ha,
    'counts': n,
    'definitions': {'logged': 'union of VRI HARVEST_DATE stands and FTEN dated cutblocks (cap 2,000 ha on max(recorded, drawn)), dated <= year',
                    'oldGrowth': 'VRI PROJ_AGE_1 >= 250 with no harvest date, minus any dated logging',
                    'youngOrigin': f'{REF_YEAR} - PROJ_AGE_1'},
    'source': {'vri': a.vri, 'ften': a.ften, 'commit': sha},
}
json.dump(s, open(out / 'series.json', 'w'), indent=1)
print(json.dumps({k: s[k] for k in ('valley', 'recordStart', 'clockStart', 'youngOriginBeforeClock', 'ogHaToday', 'ogHaInventory', 'datedLoggedByRecord', 'counts')}, indent=1))
print('logged at', {Y: round(series[Y - y0]) for Y in (1950, 1970, 1990, 2000, 2010, 2025) if Y >= y0})
