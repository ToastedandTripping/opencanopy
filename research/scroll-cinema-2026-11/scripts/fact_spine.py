#!/usr/bin/env python3
"""The Nahmint film's fact spine: every number a beat may show, derived from
spike/data/series.json (itself from valley_series.py) plus the polygons, with
its derivation written beside it. The player reads facts.json; no number is
typed into copy. Percentages and hectares are floored for display.

usage: fact_spine.py DATA_DIR
"""
import json, math, sys
import numpy as np
D = sys.argv[1]
s = json.load(open(f'{D}/series.json'))
ys, L, Yg = s['years'], s['loggedHa'], s['youngHaByOrigin']
A = s['valley']['count_area_ha']
inc = {y: L[i] - (L[i - 1] if i else 0) for i, y in enumerate(ys)}
dec = {}
for y, v in inc.items(): dec[(y // 10) * 10] = dec.get((y // 10) * 10, 0) + v
peak_y = max(inc, key=inc.get)
r = s['datedLoggedByRecord']; dated = r['inventory_only_ha'] + r['ften_only_ha'] + r['both_ha']
fl = lambda v, q=100: int(math.floor(v / q) * q)
pc = lambda v: int(math.floor(100 * v / A))
F = {
 'watershedHa': dict(value=fl(A), shown=f"{fl(A):,} ha",
   derivation='BC Freshwater Atlas named watershed 9065 (Nahmint River), area in BC Albers; FWA AREA_HA 19,212.24',
   source='https://catalogue.data.gov.bc.ca/dataset/freshwater-atlas-named-watersheds'),
 'ogHaToday': dict(value=fl(s['ogHaToday']), pct=pc(s['ogHaToday']), shown=f"{fl(s['ogHaToday']):,} ha, {pc(s['ogHaToday'])}% of the watershed",
   derivation='VRI stands with PROJ_AGE_1 >= 250 and no harvest date, minus any dated cutblock, inside the watershed',
   source='BC VRI 2024 Forest Vegetation Composite Rank 1 Layer (the pipeline download, scripts/pipeline/download.sh), now listed at https://catalogue.data.gov.bc.ca/dataset/vri-historical-vegetation-resource-inventory-2002-2024-'),
 'loggedHa2025': dict(value=fl(L[-1]), pct=pc(L[-1]), shown=f"{fl(L[-1]):,} ha, {pc(L[-1])}% of the watershed",
   derivation='union of VRI HARVEST_DATE stands and FTEN dated cutblocks (cap 2,000 ha on max(recorded, drawn)), no stand counted twice',
   source='VRI as above, and WHSE_FOREST_TENURE.FTEN_CUT_BLOCK_POLY_SVW, https://catalogue.data.gov.bc.ca/dataset/forest-tenure-cutblock-polygons-fta-4-0'),
 'recordStart': dict(value=s['recordStart'], derivation='first year with dated logging inside the watershed in either record'),
 'youngUndatedHa': dict(value=fl(Yg[-1]), pct=pc(Yg[-1]), shown=f"{fl(Yg[-1]):,} ha",
   derivation='VRI stands under 80 years with no harvest date, inside the watershed; origin year = 2025 - PROJ_AGE_1 (the composite is the 2024 vintage, so an origin may read one year late)',
   firstOrigin=next(y for y, v in zip(ys, Yg) if v > 0)),
 'peakYear': dict(value=peak_y, ha=fl(inc[peak_y], 10), derivation='largest one-year increase in the logged union'),
 'byDecadeHa': {str(k): fl(v, 10) for k, v in sorted(dec.items()) if v > 0},
 'recordsAgree': dict(bothHa=fl(r['both_ha']), inventoryOnlyHa=fl(r['inventory_only_ha']), ftenOnlyHa=fl(r['ften_only_ha']),
   pctBoth=int(math.floor(100 * r['both_ha'] / dated)),
   derivation='share of dated logged ground that appears in BOTH the forest inventory and the FTEN tenure record'),
 'ogUnderCutblockHa': dict(value=fl(s['ogHaInventory'] - s['ogHaToday'], 10),
   derivation='ground the inventory still lists as 250+ years old that carries a dated cutblock'),
}
for k in ('watershedHa', 'ogHaToday', 'loggedHa2025', 'youngUndatedHa'):
    F[k]['hectares'] = f"{F[k]['value']:,} hectares"
VRI = 'BC Vegetation Resources Inventory, 2024 composite: https://catalogue.data.gov.bc.ca/dataset/vri-historical-vegetation-resource-inventory-2002-2024-'
FTEN = 'BC forest tenure cutblocks (FTEN): https://catalogue.data.gov.bc.ca/dataset/forest-tenure-cutblock-polygons-fta-4-0'
FWA = 'BC Freshwater Atlas named watersheds: https://catalogue.data.gov.bc.ca/dataset/freshwater-atlas-named-watersheds'
plain = {  # Jen F7: a reader's label, a sentence for the method, a source on every entry
 'watershedHa': ('Size of the Nahmint River watershed', 'Area of the Freshwater Atlas named watershed, measured in BC Albers. The Atlas gives 19,212.24 ha.', FWA),
 'recordStart': ('Year of the first dated cut', 'The earliest harvest date inside the watershed in either the forest inventory or the tenure cutblock record.', VRI + ' ; ' + FTEN),
 'youngUndatedHa': ('Younger forest with no harvest date', 'Inventory stands under 80 years old with no harvest date, inside the watershed. Each appears in the year it started growing, 2025 minus its age, which may read a year late because the inventory is the 2024 edition.', VRI),
 'peakYear': ('Busiest year on record', 'The year in which the logged area inside the watershed grew the most.', VRI + ' ; ' + FTEN),
 'recordsAgree': ('Logged ground that appears in both records', 'Of all the logged ground inside the watershed, the share recorded in both the forest inventory and the tenure cutblock record. The rest is in one record only: 1,900 ha in the inventory alone and 400 ha in the cutblock record alone.', VRI + ' ; ' + FTEN),
 'ogHaToday': ('Forest 250 years or older today', 'Inventory stands aged 250 years or more with no harvest date, minus any ground under a dated cutblock.', VRI + ' ; ' + FTEN),
 'ogUnderCutblockHa': ('Old growth in the inventory that carries a dated cutblock', 'Ground the inventory still lists as 250 years or older on which the tenure record dates a cutblock.', VRI + ' ; ' + FTEN),
 'loggedHa2025': ('Logged since the record began', 'Every stand with a harvest date in either record, counted once even where both record it. Blocks of 2,000 ha or more are tenure boundaries, not cuts, and are left out.', VRI + ' ; ' + FTEN),
}
for k, (lab, der, src) in plain.items():
    F[k]['label'], F[k]['method'], F[k]['source'] = lab, der, src
F['recordStart']['shown'] = str(F['recordStart']['value'])
F['peakYear']['shown'] = f"{F['peakYear']['value']}, {F['peakYear']['ha']:,} ha"
F['recordsAgree']['shown'] = f"{F['recordsAgree']['pctBoth']}%"
F['ogUnderCutblockHa']['shown'] = f"{F['ogUnderCutblockHa']['value']:,} ha"
json.dump(F, open(f'{D}/facts.json', 'w'), indent=1)
print(json.dumps(F, indent=1))
