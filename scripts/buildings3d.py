"""Build zoom-14 vector tiles for the default 3D view. See README."""
import json
import re
import shutil
import subprocess
import tempfile
import sys
from collections import Counter
from pathlib import Path

import osmium
import shapely
from shapely.geometry import shape

raw = Path('data/raw')
boundary = shapely.union_all([shape(f['geometry']).buffer(0) for f in
                              json.loads((raw/'local-area-boundary.geojson').read_text())['features']])
shapely.prepare(boundary)
factory = osmium.geom.WKBFactory()
processor = (osmium.FileProcessor(str(raw/'Vancouver.osm.pbf')).with_locations()
             .with_areas().with_filter(osmium.filter.KeyFilter('building', 'building:part')))
counts = Counter()
footprints = []
out = Path('public/buildings')
# Match the survey point to geometry before tiling so that a building split by
# a tile seam can still be highlighted in full. Never snap to a neighbour.
leases = [s for s in json.loads(Path('data/sites.json').read_text()) if s['mode']=='lease']
if Path('data/candidates.json.gz').exists():
    import gzip
    leases += [s for s in json.loads(gzip.decompress(Path('data/candidates.json.gz').read_bytes()))['sites']
               if s['mode'] == 'lease']
points = shapely.STRtree(shapely.points([(s['lon'], s['lat']) for s in leases]))
matches = {}

def match(g, kind, height=0, method=None):
    for i in points.query(g, predicate='covers'):
        site = leases[i]['id']
        # Prefer a mapped building over the historical layer and a parcel.
        # Where building parts overlap, retain the highest roof.
        priority = (kind == 'building', method != 'outline', height, -g.area)
        if site not in matches or matches[site][0] < priority:
            matches[site] = (priority, dict(kind=kind, height=height, method=method,
                geometry=json.loads(shapely.to_geojson(g))))

def save_matches():
    for feature in json.loads((raw/'property-parcel-polygons.geojson').read_text())['features']:
        if feature['geometry']:
            match(shape(feature['geometry']), 'parcel')
    index = {site: entry for site, (_, entry) in matches.items()}
    print('Survey matches',Counter(e['kind'] for e in index.values()), 'unmatched',len(leases)-len(index))
    Path('public/data/site-shapes.json').write_text(json.dumps(index, separators=(',',':'))+'\n')

with tempfile.TemporaryDirectory() as folder:
    folder = Path(folder)
    source = folder/'buildings.geojsonl'
    with source.open('w') as stream:
        def write(g, height, method, name='', base=0):
            match(g, 'building', height, method)
            counts[method] += 1
            attrs = {'height': height, 'method': method, 'name': name, 'base': base}
            stream.write(json.dumps(dict(type='Feature', properties=attrs, geometry=g.__geo_interface__))+'\n')

        for obj in processor:
            if not obj.is_area():
                continue
            tags = obj.tags
            if tags.get('building') in ('no', 'construction') or tags.get('construction'):
                continue
            height = re.fullmatch(r'(\d+(?:\.\d+)?)\s*m?', tags.get('height',''))
            levels = re.fullmatch(r'\d+(?:\.\d+)?', tags.get('building:levels',''))
            h = float(height[1]) if height else float(levels[0])*3 if levels else 0
            if not 0 < h < 400:
                continue
            try:
                g = shapely.from_wkb(factory.create_multipolygon(obj)).buffer(0)
            except (RuntimeError, shapely.errors.GEOSException):
                continue
            if g.is_empty or not boundary.covers(g.representative_point()):
                continue
            low = re.fullmatch(r'(\d+(?:\.\d+)?)\s*m?', tags.get('min_height',''))
            base = float(low[1]) if low and float(low[1]) < h else 0
            footprints.append(g)
            write(g, h, 'height' if height else 'levels', tags.get('name',''), base)

        # Avoid stacking the historical outlines under mapped buildings.
        tree = shapely.STRtree(footprints)
        for feature in json.loads((raw/'building-footprints-2015.geojson').read_text())['features']:
            g = shape(feature['geometry'])
            if g.is_empty or tree.query(g.representative_point(), predicate='within').size:
                continue
            write(g, 6, 'outline')

    save_matches()
    if '--index-only' in sys.argv:
        sys.exit(0)
    tiles = folder/'tiles'
    subprocess.run(['ogr2ogr','-f','MVT',str(tiles),str(source),'-nln','buildings',
                    '-dsco','MINZOOM=14','-dsco','MAXZOOM=14','-dsco','COMPRESS=NO',
                    '-dsco','MAX_SIZE=2000000','-dsco','EXTENT=8192','-dsco','BUFFER=0'], check=True)
    out.mkdir(exist_ok=True)
    for existing in out.glob('*.pbf'):
        existing.unlink()
    for tile in tiles.glob('14/*/*.pbf'):
        shutil.copyfile(tile, out/f'{tile.parent.name}-{tile.name}')
    print(dict(counts), len(list(out.glob('*.pbf'))), 'tiles')
