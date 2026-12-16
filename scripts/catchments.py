"""Export full precision metric geometries and QGIS reference values for custom buffers."""
import gzip, json, os
from pathlib import Path
from qgis.core import QgsApplication, QgsVectorLayer

if 'QGIS_PREFIX_PATH' in os.environ:
    QgsApplication.setPrefixPath(os.environ['QGIS_PREFIX_PATH'], True)
app = QgsApplication([], False)
app.initQgis()

def layer(name):
    source = QgsVectorLayer('gis/Vancouver.gpkg|layername=' + name, name, 'ogr')
    assert source.isValid() and source.crs().authid() == 'EPSG:26910', name
    return list(source.getFeatures())

def point(f):
    p = f.geometry().asPoint()
    return [p.x(), p.y()]

sites = {f['site']: f for name in ['survey_vacancies', 'redevelopment'] for f in layer(name)}
active = {r[0]: r[1] for r in json.loads(Path('public/data/businesses.json').read_text())}
shops = {}
for f in layer('storefronts_2026'):
    if f.id() in active:
        assert str(f['business_name']) == active[f.id()], f.id()
        shops[f.id()] = point(f)
assert shops.keys() == active.keys()
census = [f for f in layer('population_2021') if f['Population2021'] and f.geometry().area() > 0]
polys = []
for f in census:
    geom = f.geometry()
    density = int(f['Population2021']) / geom.area()
    for poly in geom.asMultiPolygon() if geom.isMultipart() else [geom.asPolygon()]:
        polys.append([density, [[[v.x(), v.y()] for v in ring] for ring in poly]])
data = dict(polygons=polys, sites={key: point(f) for key, f in sites.items()},
            shops=[[key, *p] for key, p in shops.items()],
            services={name: [point(f) for f in layer(name)] for name in ('stations', 'schools')})
with open('data/catchments.json.gz', 'wb') as out:
    out.write(gzip.compress(json.dumps(data, separators=(',', ':')).encode(), mtime=0))
print('Exported', len(polys), 'census polygons and', len(shops), 'storefronts')

# Independent reference from GEOS, including a parcel, a storefront and a small buffer.
samples = []
for key, radius in [('S3888', 2000), (list(sites)[910], 1375), (list(sites)[11], 125), (list(sites)[-1], 2000)]:
    g = sites[key].geometry()
    buf = g.buffer(radius, 32)
    people = sum(int(f['Population2021']) * f.geometry().intersection(buf).area() / f.geometry().area()
                 for f in census if f.geometry().boundingBox().intersects(buf.boundingBox()))
    x, y = point(sites[key])
    count = sum((a-x)**2 + (b-y)**2 <= radius**2 for a, b in shops.values())
    samples.append(dict(id=key, radius=radius, people=round(people), shops=count))
Path('tests/qgis-buffers.json').write_text(json.dumps(samples, indent=2) + '\n')
print(samples)
