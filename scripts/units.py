"""Keep unit evidence alongside the QGIS survey snapshot, keyed by stable store IDs."""
import json
from pathlib import Path
from collections import defaultdict

features = json.loads(Path('data/raw/storefronts-inventory.geojson').read_text())['features']
active = {r[0]:r for r in json.loads(Path('public/data/businesses.json').read_text())}
units, vacant, occupants = {}, {}, defaultdict(list)
for fid, record in enumerate(features, 1):
    p = record['properties']
    unit = str(p['unit'] or '').strip()
    unit = None if unit in ('N/A','NULL','None','') else unit
    address = p['address']
    if p['general_business_category'] in ('Vacant', 'Vacant UC'):
        # Spaces under construction are candidates too. See candidates.py.
        vacant['S'+str(p['store_id'])] = (address,unit)
    elif p['general_business_category'] != 'Vacant UC':
        # Stop on any change in the QGIS provider's feature order.
        assert active[fid][1] == p['business_name'] and active[fid][5] == address, fid
        if unit:
            units[fid] = unit
        occupants[address].append([fid,unit])
leases = {s['id'] for s in json.loads(Path('data/sites.json').read_text()) if s['mode']=='lease'}
assert leases <= vacant.keys() and len(leases) == sum(p['properties']['general_business_category']=='Vacant' for p in features)
survey = {key: [address,unit,occupants[address]] for key,(address,unit) in vacant.items()}
Path('data/survey-units.json').write_text(json.dumps(dict(units=units, survey=survey),ensure_ascii=False,separators=(',',':'))+'\n')
