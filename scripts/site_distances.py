"""Nearest mapped housing, residential zoning and arterials in EPSG:26910."""
import gzip
import json
from pathlib import Path

import osmium
import shapely
from pyproj import Transformer
from shapely.geometry import shape

project = Transformer.from_crs(4326, 26910, always_xy=True)

def candidate_points():
    """QGIS candidates, the expanded candidate universe and opportunity cells."""
    rows = json.loads(Path('data/sites.json').read_text())
    extra = Path('data/candidates.json.gz')
    if extra.exists():
        data = json.loads(gzip.decompress(extra.read_bytes()))
        rows += data['sites'] + data['cells']
    return rows


sites = candidate_points()
points = shapely.points([(s['x'], s['y']) for s in sites])
rows = {s['id']: [] for s in sites}


def join(features):
    geometries, names = zip(*features)
    projected = shapely.transform(geometries, project.transform, interleaved=False)
    tree = shapely.STRtree(projected)
    indices = tree.nearest(points)
    distances = shapely.distance(points, projected[indices])
    for row, index, distance in zip(rows.values(), indices, distances, strict=True):
        row.append([round(float(distance), 3), names[index]])
    print(len(names), 'features joined to', len(points), 'sites')


def city(layer, label, include):
    data = json.loads(Path(f'public/data/{layer}.json').read_text())
    for f in data['features']:
        props = f['properties']
        if include(props):
            yield shapely.make_valid(shape(f['geometry'])), props[label]


def housing():
    # Include nearby homes outside the municipal boundary in the regional extract.
    types = {'house', 'apartments', 'residential', 'detached', 'semidetached_house',
             'terrace', 'bungalow', 'dormitory', 'duplex', 'townhouse'}
    reader = osmium.FileProcessor('data/raw/Vancouver.osm.pbf').with_locations().with_areas()
    factory = osmium.geom.WKBFactory()
    for area in reader.with_filter(osmium.filter.KeyFilter('building')):
        if not area.is_area() or area.tags.get('building') not in types:
            continue
        try:
            geom = shapely.from_wkb(factory.create_multipolygon(area))
        except (RuntimeError, shapely.errors.GEOSException):
            continue
        if geom.intersects(shapely.box(-123.3, 49.15, -122.95, 49.34)):
            yield shapely.make_valid(geom), ('way/' if area.from_way() else 'relation/') + str(area.orig_id())


if __name__ == '__main__':
    join(housing())
    join(city('zoning', 'zoning_district', lambda p: p['zoning_classification'].startswith('Residential')))
    join(city('streets', 'hblock', lambda p: p['streetuse'] in {'Arterial', 'Secondary Arterial'}))
    Path('data/site-distances.json.gz').write_bytes(gzip.compress(json.dumps(rows, separators=(',', ':')).encode(), mtime=0))
