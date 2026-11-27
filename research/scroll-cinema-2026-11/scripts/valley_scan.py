#!/usr/bin/env python3
"""Score candidate valley windows for the scroll-cinema spike: how much dated
logging they hold (VRI HARVEST_DATE and FTEN DISTURBANCE_START_DATE, unioned
per window so no stand counts twice), spread over how many decades, and how
much 250+ year forest (VRI PROJ_AGE_1) still stands. Prints the top windows.

usage: valley_scan.py VRI_SUBSET.ndjson FTEN_SUBSET.ndjson
"""
import json, sys, collections
import numpy as np
from shapely.geometry import shape, box
from shapely.ops import transform
from pyproj import Transformer

to_albers = Transformer.from_crs(4326, 3005, always_xy=True).transform
CAP_HA = 2000.0

def year_of(v):
    if v is None: return None
    s = str(v)
    try: return int(s[:4])
    except ValueError: return None

rec = []  # (lon, lat, ha, kind, year)
for line in open(sys.argv[1]):
    f = json.loads(line); p = f['properties']; g = shape(f['geometry'])
    if g.is_empty: continue
    c = g.representative_point(); ha = transform(to_albers, g).area / 1e4
    hy = year_of(p.get('HARVEST_DATE')); age = p.get('PROJ_AGE_1')
    if hy: rec.append((c.x, c.y, ha, 'vri_cut', hy))
    elif age is not None and age >= 250: rec.append((c.x, c.y, ha, 'og', None))
for line in open(sys.argv[2]):
    f = json.loads(line); p = f['properties']; y = year_of(p.get('DISTURBANCE_START_DATE'))
    if not y: continue
    g = shape(f['geometry']); ha = transform(to_albers, g).area / 1e4
    if max(ha, p.get('PLANNED_GROSS_BLOCK_AREA') or 0) >= CAP_HA: continue
    c = g.representative_point(); rec.append((c.x, c.y, ha, 'ften', y))
a = np.array([(r[0], r[1], r[2]) for r in rec]); kinds = [r[3] for r in rec]; yrs = [r[4] for r in rec]
print('records', len(rec), collections.Counter(kinds))
W, H = 0.30, 0.18
out = []
for x0 in np.arange(-126.2, -124.0 - W + 1e-9, 0.05):
    for y0 in np.arange(48.3, 49.6 - H + 1e-9, 0.05):
        m = (a[:, 0] >= x0) & (a[:, 0] < x0 + W) & (a[:, 1] >= y0) & (a[:, 1] < y0 + H)
        idx = np.nonzero(m)[0]
        if len(idx) == 0: continue
        og = sum(a[i, 2] for i in idx if kinds[i] == 'og')
        cut = collections.Counter()
        for i in idx:
            if kinds[i] in ('vri_cut', 'ften'): cut[(yrs[i] // 10) * 10] += a[i, 2]
        tot = sum(cut.values()); decades = sum(1 for d, v in cut.items() if v > 300)
        out.append((x0, y0, og, tot, decades, dict(sorted((d, int(v)) for d, v in cut.items()))))
# balanced: lots of both, many decades
out.sort(key=lambda r: -(min(r[2], r[3]) * r[4]))
for r in out[:12]:
    print('x0 %.2f y0 %.2f  og %6d ha  logged(sum, not union) %6d ha  decades %d  %s' % (r[0], r[1], r[2], r[3], r[4], r[5]))
