"""Rebuild the QGIS teaching project, map overlays and indexed site observations."""
import os, json, gzip
from pathlib import Path
from qgis.core import (QgsApplication, QgsProject, QgsVectorLayer, QgsVectorFileWriter,
    QgsGeometry, QgsFeature, QgsField, QgsCoordinateReferenceSystem, QgsCoordinateTransform,
    QgsSpatialIndex, QgsPointXY, Qgis)
from qgis.PyQt.QtCore import QVariant
from qgis.PyQt.QtGui import QColor

if 'QGIS_PREFIX_PATH' in os.environ:
    QgsApplication.setPrefixPath(os.environ['QGIS_PREFIX_PATH'], True)
app = QgsApplication([], False)
app.initQgis()
import processing
from processing.core.Processing import Processing
Processing.initialize()
p = QgsProject.instance()
crs = QgsCoordinateReferenceSystem('EPSG:26910')
p.setCrs(crs)
to_web = QgsCoordinateTransform(crs, QgsCoordinateReferenceSystem('EPSG:4326'), p)
raw, web = Path('data/raw'), Path('public/data')
web.mkdir(exist_ok=True,parents=True)
gpkg = str(Path('gis/Vancouver.gpkg').resolve())
counts = {}

def run(name, layer, **kwargs):
    return processing.run('native:'+name, dict(INPUT=layer, OUTPUT='memory:', **kwargs))['OUTPUT']

def load(name, fix=False):
    src = QgsVectorLayer(str(raw/(name+'.geojson')),name,'ogr')
    assert src.isValid() and src.featureCount()>0, name
    counts[name] = src.featureCount()
    print('Reproject',name,src.featureCount())
    dst = run('reprojectlayer',src,TARGET_CRS=crs)
    return run('fixgeometries',dst) if fix else dst

def save(layer,name,color,visible=True,opacity=1):
    opts=QgsVectorFileWriter.SaveVectorOptions()
    opts.layerName=name
    opts.driverName='GPKG'
    if name!='areas': opts.actionOnExistingFile=QgsVectorFileWriter.CreateOrOverwriteLayer
    result=QgsVectorFileWriter.writeAsVectorFormatV3(layer,gpkg,p.transformContext(),opts)
    assert result[0]==0, result
    out=QgsVectorLayer(gpkg+'|layername='+name,name,'ogr')
    assert out.isValid() and out.featureCount()==layer.featureCount(),name
    sym=out.renderer().symbol()
    sym.setColor(QColor(color))
    if out.geometryType()==2: sym.symbolLayer(0).setStrokeColor(QColor('#8496ab'))
    if out.geometryType()==0: sym.setSize(2.6 if visible else 1.45)
    out.setOpacity(opacity)
    p.addMapLayer(out)
    p.layerTreeRoot().findLayer(out.id()).setItemVisibilityChecked(visible)
    return out

def write(path,data):
    path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))

def feature(g,props):
    geom=QgsGeometry(g)
    geom.transform(to_web)
    return dict(type='Feature',geometry=json.loads(geom.asJson(6)),properties=props)

def export(name,layer,fields,tol=0):
    write(web/(name+'.json'),dict(type='FeatureCollection',features=[
        feature(f.geometry().simplify(tol) if tol else f.geometry(),
            {k:str(f[k]) for k in fields}) for f in layer.getFeatures() if f.hasGeometry()]))

class Index:
    def __init__(self,layer):
        self.idx=QgsSpatialIndex(layer.getFeatures())
        self.features={f.id():f for f in layer.getFeatures() if f.hasGeometry()}
    def window(self,geom):
        return [self.features[i] for i in self.idx.intersects(geom.boundingBox())]
    def join(self,geom,key):
        return next((str(f[key]) for f in self.window(geom) if f.geometry().intersects(geom)), 'Unmapped')
    def nearest(self,point):
        f=self.features[self.idx.nearestNeighbor(point,1)[0]]
        return f,point.distance(f.geometry().asPoint())

areas=load('local-area-boundary',True)
zones=load('zoning-districts-and-labels',True)
pop=load('census',True)
assert counts['census'] < 2000, 'Check service pagination'
shops=load('storefronts-inventory')
rail=load('rapid-transit-lines')
stations=load('rapid-transit-stations')
schools=load('schools')
traffic=load('intersection-traffic-movement-counts')
parks=load('parks-polygon-representation',True)
roads=run('promotetomulti',load('public-streets'))
area_idx,zone_idx,pop_idx,station_idx,school_idx,traffic_idx=map(Index,[areas,zones,pop,stations,schools,traffic])
classes=['C-1','C-2','C-2A','C-2C1']
commercial=run('extractbyexpression',zones,EXPRESSION="zoning_district IN ('C-1','C-2','C-2A','C-2C1')")
parcels=load('property-parcel-polygons')
lots=run('extractbylocation',parcels,PREDICATE=[0],INTERSECT=commercial)
lots=run('fixgeometries',lots)
print('Commercial parcel intersections',lots.featureCount())
save(areas,'areas','#ebeae4')
save(pop,'population_2021','#5889ea',False,.35)
save(zones,'zoning','#b598e8',False,.5)
save(parks,'parks','#9acc9e')
save(roads,'streets','#ffffff',True,.85)
save(rail,'rapid_transit','#7453c9')
save(stations,'stations','#7429c3')
save(traffic,'traffic_studies','#e88323',False)
save(schools,'schools','#ee7843',False)
save(shops,'storefronts_2026','#537778',False)
export('areas',areas,['name'])
export('zoning',zones,['zoning_district','zoning_classification'],1)
export('population',pop,['DAUID','Population2021','PopPerSqKm2021'],2)
export('rail',rail,['line'])
export('stations',stations,['station'])
export('traffic',traffic,['intersection','url'])
export('schools',schools,['school_name'])
export('parks',parks,['park_name'],2)
export('streets',roads,['hblock','streetuse'],1)
businesses=[]
vacancies=[]
shop_idx=Index(shops)
for i,f in shop_idx.features.items():
    cat=str(f['general_business_category'])
    if cat=='Vacant': vacancies.append(f)
    elif cat!='Vacant UC':
        xy=to_web.transform(f.geometry().asPoint())
        businesses.append([i,str(f['business_name']),cat,round(xy.x(),6),round(xy.y(),6),str(f['address'])])
write(web/'businesses.json',businesses)
active={row[0] for row in businesses}
rows=[]
polys=[]
points=QgsVectorLayer('Point?crs=EPSG:26910','sites','memory')
points.dataProvider().addAttributes([QgsField(key,typ) for key,typ in [
    ('site',QVariant.String),('address',QVariant.String),('mode',QVariant.String),
    ('zone',QVariant.String),('area',QVariant.String),('pop500',QVariant.Int),
    ('shops500',QVariant.Int),('rail_m',QVariant.Int),('school_m',QVariant.Int),('lot_m2',QVariant.Double)]])
points.updateFields()
features=[]
def add(g,site,address,mode,zone,lot=None):
    pt=g.asPoint()
    pos=to_web.transform(pt)
    area=area_idx.join(g,'name')
    ring=g.buffer(500,32)
    people=0
    for f in pop_idx.window(ring):
        poly=f.geometry()
        if poly.area()>0 and f['Population2021']:
            people+=int(f['Population2021'])*poly.intersection(ring).area()/poly.area()
    nearby=[f.id() for f in shop_idx.window(ring) if f.id() in active and pt.distance(f.geometry().asPoint())<=500]
    station,dist=station_idx.nearest(pt)
    school,school_dist=school_idx.nearest(pt)
    study,study_dist=traffic_idx.nearest(pt)
    row=dict(id=site,address=address,mode=mode,zone=zone,area=area,people=round(people),
        nearby=nearby,station=str(station['station']),transit=round(dist,2),school=round(school_dist,2),
        schoolName=str(school['school_name']),traffic=str(study['intersection']),trafficUrl=str(study['url']),
        trafficDistance=round(study_dist),lot=lot,x=round(pt.x(),2),y=round(pt.y(),2),
        lon=round(pos.x(),6),lat=round(pos.y(),6))
    rows.append(row)
    ft=QgsFeature(points.fields())
    ft.setGeometry(g)
    ft.setAttributes([site,address,mode,zone,area,round(people),len(nearby),round(dist),round(school_dist),lot])
    features.append(ft)
    if len(rows)%500==0: print('Calculated buffers',len(rows))
for f in vacancies:
    g=f.geometry()
    address=str(f['address'])
    if str(f['unit']) not in ['N/A','NULL','None','']: address=str(f['unit'])+' – '+address
    add(g,'S'+str(f['store_id']),address,'lease',zone_idx.join(g,'zoning_district'))
for f in lots.getFeatures():
    poly=f.geometry()
    if not f['site_id'] or not f['civic_number'] or not f['streetname'] or poly.area()<1: continue
    # Only retain lots contained in one supported district. Allow 1% for slivers.
    for zone in zone_idx.window(poly):
        code=str(zone['zoning_district'])
        if code in classes and poly.intersection(zone.geometry()).area()>=.99*poly.area():
            site='P'+str(f['site_id'])
            address=str(f['civic_number'])+' '+str(f['streetname'])
            polys.append(feature(poly,dict(id=site,address=address,zone=code)))
            add(poly.pointOnSurface(),site,address,'build',code,round(poly.area(),2))
            break
assert len({r['id'] for r in rows})==len(rows),'Duplicate site identifiers'
points.dataProvider().addFeatures(features)
points.updateExtents()
write(web/'lots.json',dict(type='FeatureCollection',features=polys))
save(run('extractbyexpression',lots,EXPRESSION='"site_id" IN ('+','.join("'"+f['properties']['id'][1:]+"'" for f in polys)+')'),'commercial_lots','#e7b65a',False,.75)
buffers=run('buffer',points,DISTANCE=500,SEGMENTS=32,DISSOLVE=False)
save(buffers,'catchments_500m','#407ae9',False,.15)
save(run('extractbyexpression',points,EXPRESSION="mode='build'"),'redevelopment','#d38b0c',False)
save(run('extractbyexpression',points,EXPRESSION="mode='lease'"),'survey_vacancies','#214fe1')
p.viewSettings().setDefaultViewExtent(__import__('qgis.core',fromlist=['QgsReferencedRectangle']).QgsReferencedRectangle(areas.extent(),crs))
# Build compact, indexed context for each candidate. Store each geometry only once.
buildings=run('promotetomulti',load('building-footprints-2015'))
building_idx,street_idx,parcel_idx=map(Index,[buildings,roads,parcels])
context=dict(buildings={},streets={},parcels={},sites={})
for n,row in enumerate(rows):
    g=QgsGeometry.fromPointXY(QgsPointXY(row['x'],row['y']))
    roi=g.buffer(250,8)
    def close_by(index,limit,key,attrs):
        hits=[]
        for f in index.window(roi):
            shape=f.geometry()
            dist=shape.distance(g)
            if dist>limit: continue
            if f.id() not in context[key]:
                context[key][f.id()]=feature(shape,attrs(f,shape))
            hits.append([f.id(),round(dist)])
        return sorted(hits,key=lambda item:item[1])
    footprints=close_by(building_idx,200,'buildings',lambda f,geom:dict(id=str(f['object_id']),sqm=round(geom.area())))
    streets=close_by(street_idx,250,'streets',lambda f,geom:dict(block=str(f['hblock']),roadClass=str(f['streetuse']),length=round(geom.length())))
    plots=close_by(parcel_idx,.05,'parcels',lambda f,geom:dict(id=str(f['site_id']),address=str(f['civic_number'])+' '+str(f['streetname']),sqm=round(geom.area())))
    context['sites'][row['id']]=dict(buildings=footprints,streets=streets,parcels=plots)
    if n%500==0:print('Context',n)
for key,layer,name,color in [('buildings',buildings,'footprints_2015','#bba59e'),('parcels',parcels,'site_parcels','#6243ea')]:
    layer.selectByIds(list(context[key].keys()))
    save(run('saveselectedfeatures',layer),name,color,False,.65)
with gzip.open('data/nearby.json.gz','wt',encoding='utf8') as stream:
    json.dump(context,stream,separators=(',',':'))
assert p.write(str(Path('gis/Sitewise.qgz').resolve()))
write(Path('data/sites.json'),rows)
counts.update(lease=len(vacancies),build=len(polys),active=len(active),qgis=Qgis.QGIS_VERSION)
write(web/'counts.json',counts)
print(counts)
p.clear()
import sqlite3
with sqlite3.connect(gpkg) as db:
    print("Checkpoint",db.execute("pragma wal_checkpoint(truncate)").fetchone())
