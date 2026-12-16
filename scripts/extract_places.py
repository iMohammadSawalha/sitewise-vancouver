"""Prepare a clipped point catalogue for the PyQGIS import. See docs/CLASS.md."""
import json, re, osmium, shapely
from collections import Counter
from pathlib import Path
from shapely.geometry import shape, Point, LineString
from shapely.ops import unary_union

root = Path('data/raw')
boundary = unary_union([shape(f['geometry']).buffer(0) for f in json.load(open(root/'local-area-boundary.geojson'))['features']])
shapely.prepare(boundary)
wkb = osmium.geom.WKBFactory()
pbf = str(root/'Vancouver.osm.pbf')
types = ['amenity','leisure','shop','tourism','healthcare','sport','historic','office','craft']
keys = types + ['building','height','wikipedia','junction','highway','railway','natural','aeroway']
places, roads, towers, parts = [], [], [], []
wiki_parks = {}
named_buildings = []
def wiki(t):
    link = t.get('wikipedia','')
    return link[3:] if link.startswith('en:') else ''
def add(ident, pt, kind, name, article='', height=None, subtype=''):
    places.append(dict(osm=ident, lon=round(pt.x,7), lat=round(pt.y,7), kind=kind,
                       name=name or kind.replace('_',' ').title(), article=article,
                       height_m=height,detail=subtype))
def height(t):
    match = re.fullmatch(r'(\d+(?:\.\d+)?)\s*m?', t.get('height',''))
    return float(match[1]) if match else 0
def process(ident,g,t):
    pt = g.representative_point()
    if not boundary.covers(pt): return
    name=t.get('name:en') or t.get('name') or t.get('brand') or ''
    article=wiki(t)
    if t.get('leisure')=='park' and article and name: wiki_parks[name]=article
    if t.get('building') and name and g.geom_type=='MultiPolygon':
        named_buildings.append((g,name,article))
    h=height(t)
    if h>=50 and (t.get('building') or t.get('building:part')) and not (t.get('construction') or t.get('building')=='construction'):
        (towers if t.get('building') else parts).append([ident,g,h,name,article])
    if t.get('highway')=='mini_roundabout' or t.get('junction')=='roundabout':
        add(ident,pt,'roundabout',name,article,subtype='Mini roundabout' if t.get('highway')=='mini_roundabout' else 'Roundabout')
        return
    categories={t.get(k) for k in types}
    if t.get('highway') in ('bus_stop','traffic_signals','crossing'): categories.add(t['highway'])
    if t.get('railway') in ('tram_stop','subway_entrance'): categories.add(t['railway'])
    if t.get('natural') in ('beach','peak','bay'): categories.add(t['natural'])
    if t.get('aeroway') in ('helipad','aerodrome'): categories.add(t['aeroway'])
    if article: categories.add('landmark')
    for kind in sorted(c for c in categories if c):
        if kind in ('building','no','yes','vacant','park','construction','school','disused','bench','waste_basket','parking_space','bicycle_parking','vending_machine'): continue
        if not re.fullmatch('[a-z0-9_]+',kind): continue
        add(ident,pt,kind,name,article,subtype=t.get('cuisine',''))

processor=osmium.FileProcessor(pbf).with_locations().with_areas().with_filter(osmium.filter.KeyFilter(*keys))
for o in processor:
    t=o.tags
    if o.is_node():
        if o.location.valid(): process('node/'+str(o.id),Point(o.lon,o.lat),t)
    elif o.is_way() and t.get('junction')=='roundabout':
        if all(n.location.valid() for n in o.nodes) and len(o.nodes)>1:
            roads.append((o.id,[(n.ref,(n.lon,n.lat)) for n in o.nodes],t.get('name','')))
    elif o.is_area() and t.get('junction')!='roundabout':
        try: g=shapely.from_wkb(wkb.create_multipolygon(o))
        except (RuntimeError,shapely.errors.GEOSException): continue
        if not g.is_empty: process(('way/' if o.from_way() else 'relation/')+str(o.orig_id()),g,t)

# Unite split junction segments by shared OSM node before computing a centre.
components={}
for wid,nodes,name in roads:
    group={i:p for i,p in nodes}
    for i,_ in nodes:
        if i in components: group.update(components[i][0])
    for i in group: components[i]=(group,wid,name)
seen=set()
for coords,wid,name in components.values():
    if wid in seen: continue
    seen.add(wid)
    point=shapely.MultiPoint(list(coords.values())).convex_hull.centroid
    if boundary.covers(point): add('way/'+str(wid),point,'roundabout', name,subtype='Roundabout')

# Combine a tagged tower part with its containing building. Keep the tallest tag.
for part in sorted(parts,key=lambda p:-p[2]):
    match=next((row for row in towers if row[1].covers(part[1].representative_point())),None)
    if match:
        match[2]=max(match[2],part[2])
    else: towers.append(part)
index=shapely.STRtree([row[0] for row in named_buildings])
for ident,g,h,name,article in towers:
    pt=g.representative_point()
    for i in index.query(pt,predicate='within'):
        _,label,link=named_buildings[i]
        name=name or label
        article=article or link
    add(ident,pt,'tower',name,article,h,'Mapped building or tower part')
places.sort(key=lambda p:(p['kind'],p['osm']))
stamp=osmium.io.Reader(pbf).header().get('osmosis_replication_timestamp')
(root/'extracted.json').write_text(json.dumps(dict(places=places,parks=wiki_parks,stamp=stamp),ensure_ascii=False))
print(len(places),'records',len(Counter(r['kind'] for r in places)),'types',len(towers),'towers',len(seen),'regional junctions',len(set(p['article'] for p in places if p['article'])),'articles')
# Store the source subset separately so the QGIS workflow also runs offline.
import gzip
Path('data/osm-places.json.gz').write_bytes(gzip.compress((root/'extracted.json').read_bytes(),mtime=0))
