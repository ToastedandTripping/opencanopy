#!/usr/bin/env python3
"""Stream an ndjson FeatureCollection dump and keep features whose first
coordinate falls inside a lon/lat box (with a margin), so a valley-scale
render never has to read the province again.

usage: extract_bbox.py IN.ndjson OUT.ndjson W S E N
"""
import json, re, sys
src, dst = sys.argv[1], sys.argv[2]
W, S, E, N = map(float, sys.argv[3:7])
pair = re.compile(rb'\[\s*(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)\s*\]')
kept = seen = 0
with open(src, 'rb') as f, open(dst, 'wb') as out:
    for line in f:
        seen += 1
        m = pair.search(line)
        if not m:
            continue
        x, y = float(m.group(1)), float(m.group(2))
        if W - 0.05 <= x <= E + 0.05 and S - 0.05 <= y <= N + 0.05:
            out.write(line); kept += 1
print(json.dumps({"src": src, "seen": seen, "kept": kept, "bbox": [W, S, E, N]}))
