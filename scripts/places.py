"""Append an indexed POI layer and export metric points and full park rings."""
import gzip, json, os
from pathlib import Path
from qgis.core import (QgsApplication,QgsProject,QgsVectorLayer,QgsVectorFileWriter,QgsField,QgsFeature,
    QgsGeometry,QgsPointXY,QgsCoordinateReferenceSystem,QgsCoordinateTransform,QgsSpatialIndex)
from qgis.PyQt.QtCore import QVariant
from qgis.PyQt.QtGui import QColor
if 'QGIS_PREFIX_PATH' in os.environ:
    QgsApplication.setPrefixPath(os.environ['QGIS_PREFIX_PATH'],True)
app=QgsApplication([],False)
app.initQgis()
p=QgsProject.instance()
assert p.read(str(Path('gis/Sitewise.qgz').resolve()))
path=str(Path('gis/Vancouver.gpkg').resolve())
osm=json.loads(gzip.decompress(Path('data/osm-places.json.gz').read_bytes()))
wiki=json.loads(Path('data/languages.json').read_text())
crs=QgsCoordinateReferenceSystem('EPSG:26910')
wgs=QgsCoordinateReferenceSystem('EPSG:4326')
metric=QgsCoordinateTransform(wgs,crs,p)
web=QgsCoordinateTransform(crs,wgs,p)
areas=list(p.mapLayersByName('areas')[0].getFeatures())
idx=QgsSpatialIndex()
for area in areas: idx.addFeature(area)
byid={a.id():(str(a['name']),a.geometry()) for a in areas}
def district(g):
    return next((byid[i][0] for i in idx.intersects(g.boundingBox()) if byid[i][1].intersects(g)),'')
def metrics(g):
    pt=g.asPoint()
    return dict(x=round(pt.x(),3),y=round(pt.y(),3),area=district(g))
def coverage(article):
    return dict(article=article,languages=wiki['counts'][article]) if article in wiki['counts'] else {}
key='osm_places'
for old in p.mapLayersByName(key): p.removeMapLayer(old.id())
mem=QgsVectorLayer('Point?crs=EPSG:26910',key,'memory')
fields=['osm','kind','name','detail','height_m','article','languages','area']
provider=mem.dataProvider()
provider.addAttributes([QgsField(k, QVariant.Double if k=='height_m' else QVariant.Int if k=='languages' else QVariant.String) for k in fields])
mem.updateFields()
records=[]
batch=[]
known={}
for row in sorted(osm['places'],key=lambda r:-(r['height_m'] or 0)):
    g=QgsGeometry.fromPointXY(metric.transform(QgsPointXY(row['lon'],row['lat'])))
    # Nearby parts of a single named tower may each have their own height tag.
    if row['kind']=='tower' and row['name']!='Tower':
        others=known.setdefault(row['name'],[])
        if any(g.distance(previous)<30 for previous in others): continue
        others.append(g)
    item={**row,**metrics(g),**coverage(row['article'])}
    f=QgsFeature(mem.fields())
    f.setGeometry(g)
    f.setAttributes([item.get(k) for k in fields])
    batch.append(f)
    records.append({k:v for k,v in item.items() if v not in ('',None)})
    if len(batch)>=2000:
        assert provider.addFeatures(batch)[0]
        batch=[]
if batch: assert provider.addFeatures(batch)[0]
mem.updateExtents()
opts=QgsVectorFileWriter.SaveVectorOptions()
opts.layerName=key
opts.driverName='GPKG'
opts.actionOnExistingFile=QgsVectorFileWriter.CreateOrOverwriteLayer
res=QgsVectorFileWriter.writeAsVectorFormatV3(mem,path,p.transformContext(),opts)
assert res[0]==0,res
out=QgsVectorLayer(path+'|layername='+key,key,'ogr')
assert out.featureCount()==len(records)
out.renderer().symbol().setColor(QColor('#117e97'))
out.renderer().symbol().setSize(2)
p.addMapLayer(out)
p.layerTreeRoot().findLayer(out.id()).setItemVisibilityChecked(False)
parks=[]
for f in p.mapLayersByName('parks')[0].getFeatures():
    g=f.geometry()
    point=g.pointOnSurface()
    ll=web.transform(point.asPoint())
    name=str(f['park_name'])
    entry=dict(kind='park',name=name if name!='NULL' else 'Unnamed park',parkId=int(f['object_id']),lon=round(ll.x(),7),
               lat=round(ll.y(),7),sqm=round(g.area()),geometry=json.loads(g.asJson(3)),**metrics(point),**coverage(wiki['parks'].get(name)))
    parks.append(entry)
result=dict(stamp=osm['stamp'],points=records,parks=parks)
Path('data/places.json.gz').write_bytes(gzip.compress(json.dumps(result,separators=(',',':'),ensure_ascii=False).encode(),mtime=0))
assert p.write()
print(len(records),'places',len(parks),'parks',sum(1 for r in records if (r.get('height_m') or 0)>=150),'skyscraper matches')
p.clear()
