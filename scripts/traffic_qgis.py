"""Reproject traffic points, join neighbourhoods, and add observed peak periods to QGIS."""
import json, os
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
crs=QgsCoordinateReferenceSystem('EPSG:26910')
wgs=QgsCoordinateReferenceSystem('EPSG:4326')
metric=QgsCoordinateTransform(wgs,crs,p)
areas=list(p.mapLayersByName('areas')[0].getFeatures())
idx=QgsSpatialIndex()
for area in areas: idx.addFeature(area)
byid={a.id():(str(a['name']),a.geometry()) for a in areas}
def district(g):
    return next((byid[i][0] for i in idx.intersects(g.boundingBox()) if byid[i][1].intersects(g)),'')
source=Path('data/raw/traffic/measured.json')
records=json.loads((source if source.exists() else Path('public/data/traffic-peaks.json')).read_text())
for s in records:
    pt=metric.transform(QgsPointXY(s['lon'],s['lat']))
    s.update(x=round(pt.x(),2),y=round(pt.y(),2),area=district(QgsGeometry.fromPointXY(pt)))
records=[s for s in records if s['area']]
assert len(records)>100
Path('public/data/traffic-peaks.json').write_text(json.dumps(records,separators=(',',':'),ensure_ascii=False))
if '--export-only' not in __import__('sys').argv:
    from qgis.core import QgsGraduatedSymbolRenderer,QgsRendererRange,QgsSymbol
    key='traffic_peaks'
    for old in p.mapLayersByName(key):p.removeMapLayer(old.id())
    mem=QgsVectorLayer('Point?crs=EPSG:26910',key,'memory')
    provider=mem.dataProvider()
    provider.addAttributes([QgsField(k,QVariant.Int if k in ('pedestrians','vehicles') else QVariant.String)
        for k in ['intersection','area','period','study_date','peak_hour','pedestrians','vehicles','report']])
    mem.updateFields()
    batch=[]
    for s in records:
        for period,h in s['periods'].items():
            f=QgsFeature(mem.fields())
            f.setGeometry(QgsGeometry.fromPointXY(QgsPointXY(s['x'],s['y'])))
            f.setAttributes([s['name'],s['area'],period,h['date'],h['time'],h['pedestrians'],h['vehicles'],h['url']])
            batch.append(f)
    assert provider.addFeatures(batch)[0]
    mem.updateExtents()
    opts=QgsVectorFileWriter.SaveVectorOptions()
    opts.layerName=key
    opts.driverName='GPKG'
    opts.actionOnExistingFile=QgsVectorFileWriter.CreateOrOverwriteLayer
    res=QgsVectorFileWriter.writeAsVectorFormatV3(mem,path,p.transformContext(),opts)
    assert res[0]==0,res
    out=QgsVectorLayer(path+'|layername='+key,key,'ogr')
    assert out.featureCount()==len(batch)
    classes=[]
    for lo,hi,color,size in [(0,49,'#2775bf',2),(50,149,'#129d98',3),(150,399,'#ffac32',4),(400,999,'#f26332',5),(1000,100000,'#bd2552',6)]:
        symbol=QgsSymbol.defaultSymbol(out.geometryType())
        symbol.setColor(QColor(color))
        symbol.setSize(size)
        classes.append(QgsRendererRange(lo,hi,symbol,str(lo)+'–'+str(hi)))
    out.setRenderer(QgsGraduatedSymbolRenderer('pedestrians',classes))
    p.addMapLayer(out)
    p.layerTreeRoot().findLayer(out.id()).setItemVisibilityChecked(False)
    assert p.write()
    print(len(batch),'measured peak hours')
print(len(records),'intersections joined')
p.clear()
