"""Pack 500 m blocks of footprints. Index the full extents to include crossing polygons."""
from collections import defaultdict
import gzip
import json
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import shape
from pyproj import Transformer
from site_distances import housing

project = Transformer.from_crs(4326,26910,always_xy=True)
back = Transformer.from_crs(26910,4326,always_xy=True)
districts = json.loads(Path('public/data/areas.json').read_text())['features']
bounds = shapely.STRtree([shape(f['geometry']) for f in districts])
counts = {f['properties']['name']: {} for f in districts}
def rounded(g, digits):
    return json.loads(shapely.to_geojson(shapely.transform(g, lambda coords: np.round(coords, digits))))
def pack(kind, features):
    blocks = defaultdict(list)
    for geom, ident in features:
        if geom.is_empty: continue
        g = shapely.transform(geom,project.transform,interleaved=False)
        p = g.representative_point()
        lon,lat = back.transform(p.x,p.y)
        match = bounds.query(shapely.Point(lon,lat),predicate='intersects')
        if len(match):
            area=counts[districts[match[0]]['properties']['name']]
            area[kind]=area.get(kind,0)+1
        if not len(match) and kind=='housing':
            # Retain neighbours for queries near the boundary, mark them outside Vancouver.
            ident='outside:'+ident
        blocks[int(p.x//500),int(p.y//500)].append([ident,round(g.area),round(lon,7),round(lat,7),g])
    index = []
    with open(f'data/{kind}.blocks','wb') as out:
        for key, rows in sorted(blocks.items()):
            x,y,X,Y = shapely.total_bounds([row[4] for row in rows])
            data=[]
            for ident,sqm,lon,lat,g in rows:
                # Save projected cm coordinates for measurement and display geometry separately.
                web=shapely.transform(g,back.transform,interleaved=False)
                data.append([ident,sqm,lon,lat,rounded(g,2),rounded(web,7)])
            raw=json.dumps(data,separators=(',',':'))
            blob=gzip.compress(raw.encode(),compresslevel=5,mtime=0)
            index.append([x,y,X,Y,out.tell(),len(blob),len(rows)])
            out.write(blob)
    Path(f'data/{kind}-index.json').write_text(json.dumps(index,separators=(',',':')))
    print(kind, sum(r[-1] for r in index),len(index))

def historical():
    for f in json.loads(Path('data/raw/building-footprints-2015.geojson').read_text())['features']:
        yield shape(f['geometry']), f['properties']['object_id']

pack('building',historical())
pack('housing',housing())
Path('data/footprint-counts.json').write_text(json.dumps(counts,indent=2))
