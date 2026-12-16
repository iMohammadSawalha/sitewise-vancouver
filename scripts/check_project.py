import os, json, math
from pathlib import Path
from qgis.core import QgsApplication, QgsProject, QgsGeometry, QgsSpatialIndex
if 'QGIS_PREFIX_PATH' in os.environ:
    QgsApplication.setPrefixPath(os.environ['QGIS_PREFIX_PATH'],True)
app=QgsApplication([],False)
app.initQgis()
project=QgsProject.instance()
assert project.read(str(Path('gis/Sitewise.qgz').resolve()))
layers={layer.name():layer for layer in project.mapLayers().values()}
assert len(layers)==18,len(layers)
for key,l in layers.items():
    print(key,l.featureCount(),l.crs().authid())
    assert l.isValid() and l.featureCount()>0 and l.crs().authid()=='EPSG:26910'
assert layers['osm_places'].featureCount()>0
peaks=json.load(open('public/data/traffic-peaks.json'))
assert layers['traffic_peaks'].featureCount()==sum(len(s['periods']) for s in peaks)
assert all(f['pedestrians']>=0 and f['vehicles']>=0 for f in layers['traffic_peaks'].getFeatures())
rows=json.load(open('data/sites.json'))
assert len(rows)==layers['catchments_500m'].featureCount()
assert layers['commercial_lots'].featureCount()==layers['redevelopment'].featureCount()
assert len(rows)==layers['survey_vacancies'].featureCount()+layers['redevelopment'].featureCount()
samples={f['site']:f for f in layers['catchments_500m'].getFeatures()}
for r in rows[::100]:
    ft=samples[r['id']]
    assert abs(ft.geometry().area()-math.pi*500**2)<350
    assert ft['pop500']==r['people'] and ft['shops500']==len(r['nearby'])
    assert int(ft['rail_m'])==round(r['transit']) or abs(ft['rail_m']-r['transit'])<=.51
print('Project checks passed')
project.clear()
