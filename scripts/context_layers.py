"""Build reusable geometry layers and point-to-geometry nearest joins for Sitewise."""
import gzip
import json
from pathlib import Path
import osmium
import shapely
from shapely.geometry import shape
from pyproj import Transformer

public = Path('public/data')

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
project = Transformer.from_crs(4326, 26910, always_xy=True)
output = {}
def features(key):
    return json.loads((public / (key + '.json')).read_text())['features']

def write(key, rows):
    print(key, len(rows))
    data = dict(type='FeatureCollection', features=rows)
    (public / (key+'.json')).write_text(json.dumps(data, separators=(',', ':')))
    projected = shapely.transform([shape(f['geometry']) for f in rows], project.transform, interleaved=False)
    indices = shapely.STRtree(projected).nearest(points)
    distances = shapely.distance(points, projected[indices])
    output[key] = {s['id']: [round(float(d), 3), next(iter(rows[i]['properties'].values())) or key]
                   for s, d, i in zip(sites, distances, indices, strict=True)}

streets = features('streets')
zones = features('zoning')
for key, classes in {'arterials':['Arterial','Secondary Arterial'], 'collectors':['Collector'],
                     'quietStreets':['Residential']}.items():
    write(key, [f for f in streets if f['properties']['streetuse'] in classes])
for key, prefix in [('housingZones','Residential'), ('industrial','Industrial'), ('commercial','Commercial'),
                    ('development','Comprehensive Development')]:
    write(key, [f for f in zones if f['properties']['zoning_classification'].startswith(prefix)])

boundary = shapely.union_all([shapely.make_valid(shape(f['geometry'])) for f in features('areas')])
shapely.prepare(boundary)
factory = osmium.geom.WKBFactory()
paths = {'cycleway':'cycleways','pedestrian':'pedestrianWays','steps':'stairs','motorway':'highways','trunk':'highways'}
lines = {k:[] for k in [*paths.values(), 'railways','streams','bridges']}
homes = {}
joins = json.loads(gzip.decompress(Path('data/site-distances.json.gz').read_bytes()))
needed = {row[0][1] for row in joins.values()}
reader = osmium.FileProcessor('data/raw/Vancouver.osm.pbf').with_locations().with_areas()
for obj in reader.with_filter(osmium.filter.KeyFilter('building','highway','waterway','railway')):
    if obj.is_area():
        id = ('way/' if obj.from_way() else 'relation/') + str(obj.orig_id())
        if id in needed:
            homes[id] = json.loads(shapely.to_geojson(shapely.from_wkb(factory.create_multipolygon(obj))))
        continue
    if not obj.is_way(): continue
    t = obj.tags
    keys = []
    if t.get('highway') in paths: keys.append(paths[t['highway']])
    if t.get('waterway') in ('river','stream','canal') and not t.get('tunnel'): keys.append('streams')
    if t.get('railway') in ('rail','light_rail','subway'): keys.append('railways')
    if t.get('bridge') in ('yes','viaduct') and t.get('highway'): keys.append('bridges')
    if not keys or len(obj.nodes)<2 or not all(n.location.valid() for n in obj.nodes): continue
    geom = shapely.LineString([(n.lon,n.lat) for n in obj.nodes])
    if not boundary.intersects(geom): continue
    for key in keys:
        lines[key].append(dict(type='Feature', geometry=json.loads(shapely.to_geojson(geom)),
            properties=dict(name=t.get('name') or t.get('highway') or t.get('railway') or t.get('waterway'), osm='way/'+str(obj.id))))
for key, rows in lines.items(): write(key, rows)
assert needed == homes.keys()
for name, data in [('linear-distances',output), ('nearest-homes',homes)]:
    Path('data/'+name+'.json.gz').write_bytes(gzip.compress(json.dumps(data,separators=(',',':')).encode(),mtime=0))
