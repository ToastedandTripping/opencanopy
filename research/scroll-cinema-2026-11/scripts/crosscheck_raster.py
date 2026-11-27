#!/usr/bin/env python3
"""Second method for the spike's two figures: rasterise in BC Albers at 10 m
and count cells inside the watershed, instead of polygon unions. If this and
valley_series.py disagree by more than ~0.5%, the figure is not shown.

usage: crosscheck_raster.py DATA_DIR
"""
import json, sys
import numpy as np
from shapely.geometry import shape, mapping
from shapely.ops import transform
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_origin
D = sys.argv[1]
alb = Transformer.from_crs(4326, 3005, always_xy=True).transform
ws = transform(alb, shape(json.load(open(f'{D}/nahmint-watershed.geojson'))['features'][0]['geometry']))
minx, miny, maxx, maxy = ws.bounds; R = 10.0
W, H = int((maxx - minx) / R) + 1, int((maxy - miny) / R) + 1
T = from_origin(minx, maxy, R, R)
def burn(geoms):
    return rasterize(((mapping(g), 1) for g in geoms), out_shape=(H, W), transform=T, fill=0, dtype='uint8') > 0
inside = burn([ws])
lg = [(transform(alb, shape(f['geometry'])), f['properties']['y']) for f in json.load(open(f'{D}/logged.geojson'))['features']]
og = [transform(alb, shape(f['geometry'])) for f in json.load(open(f'{D}/stands.geojson'))['features'] if f['properties']['c'] == 'og']
s = json.load(open(f'{D}/series.json'))
res = {'watershed_ha': {'raster': round(inside.sum() * R * R / 1e4, 1), 'series': s['valley']['count_area_ha']}}
for Y in (1990, 2000, 2010, 2025):
    m = burn([g for g, y in lg if y <= Y]) & inside
    res[f'logged_{Y}'] = {'raster': round(m.sum() * R * R / 1e4, 1), 'series': s['loggedHa'][s['years'].index(Y)]}
cut = burn([g for g, y in lg]) & inside
o = burn(og) & inside & ~cut
res['og_today'] = {'raster': round(o.sum() * R * R / 1e4, 1), 'series': s['ogHaToday']}
for k, v in res.items():
    v['diff_pct'] = round(100 * (v['raster'] / v['series'] - 1), 3) if v['series'] else None
print(json.dumps(res, indent=1))
json.dump(res, open(f'{D}/crosscheck.json', 'w'), indent=1)
