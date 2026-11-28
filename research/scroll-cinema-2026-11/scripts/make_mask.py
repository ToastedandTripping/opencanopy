#!/usr/bin/env python3
"""The film's pool of light: everything outside the area the frames have data
for is drawn in the page's own dark, through a soft edge, so no frame ever shows
land the data says nothing about as if it were unlogged forest. The lit area is
an ellipse around the valley that stays inside the render extent; the edge
falls off over FALLOFF_KM through stacked rings (each ring a fill at alpha A;
where n rings overlap the dark reads 1 - (1 - A)^n). The renderer multiplies
every ring by the per-frame global state 'mask' (frames.json), which goes to 0
by the hand-over so the last frames match /map.

usage: make_mask.py FRAMES.json OUT.geojson --extent W S E N [--ax-km 37 --ay-km 31]
"""
import argparse, json, math
from shapely.geometry import Point, box, mapping
from shapely.affinity import scale
from shapely.ops import transform
from pyproj import Transformer

ap = argparse.ArgumentParser()
ap.add_argument('frames'); ap.add_argument('out')
ap.add_argument('--extent', nargs=4, type=float, required=True)
ap.add_argument('--ax-km', type=float, default=37.0)
ap.add_argument('--ay-km', type=float, default=31.0)
ap.add_argument('--falloff-km', type=float, default=10.0)
ap.add_argument('--rings', type=int, default=10)
ap.add_argument('--alpha', type=float, default=0.25)
ap.add_argument('--dim-boundary', help='count area (watershed); outside it, inside the lit ellipse, is dimmed, not hidden')
ap.add_argument('--dim', type=float, default=0.70, help='darkness of the dimmed context')
ap.add_argument('--dim-falloff-km', type=float, default=2.0)
ap.add_argument('--dim-rings', type=int, default=16)
a = ap.parse_args()

fw = json.load(open(a.frames)); cx, cy = fw['Cf']
to_alb = Transformer.from_crs(4326, 3005, always_xy=True).transform
to_geo = Transformer.from_crs(3005, 4326, always_xy=True).transform
c = Point(*to_alb(cx, cy))
ext = transform(to_alb, box(*a.extent))
ell = scale(c.buffer(1000.0, 128), xfact=a.ax_km, yfact=a.ay_km, origin=c)
assert ext.contains(ell), 'lit ellipse must sit inside the data extent'
world = transform(to_alb, box(-140, 40, -110, 60))
feats = [{'type': 'Feature', 'properties': {'k': -1, 'a': 1.0}, 'geometry': mapping(transform(to_geo, world.difference(ell.buffer(-50, 128))))}]  # overlaps ring 1 by 50 m (Jen N1)
step = a.falloff_km * 1000.0 / a.rings
for k in range(1, a.rings + 1):
    inner = ell.buffer(-k * step, 128)
    ring = ell.difference(inner)
    feats.append({'type': 'Feature', 'properties': {'k': k, 'a': a.alpha}, 'geometry': mapping(transform(to_geo, ring))})
if a.dim_boundary:
    from shapely.geometry import shape
    wsd = transform(to_alb, shape(json.load(open(a.dim_boundary))['features'][0]['geometry'])).buffer(0)  # dim starts hard at the line the figures count (Jen F1)
    al = 1 - (1 - a.dim) ** (1 / a.dim_rings)
    dstep = a.dim_falloff_km * 1000.0 / a.dim_rings
    for k in range(1, a.dim_rings + 1):
        piece = ell.difference(wsd.buffer(k * dstep, 64))
        feats.append({'type': 'Feature', 'properties': {'k': 100 + k, 'a': round(al, 5)}, 'geometry': mapping(transform(to_geo, piece))})
json.dump({'type': 'FeatureCollection', 'features': feats}, open(a.out, 'w'), separators=(',', ':'))
print('lit ellipse %.0f x %.0f km around %s, falloff %.0f km in %d rings' % (2 * a.ax_km, 2 * a.ay_km, fw['Cf'], a.falloff_km, a.rings))
