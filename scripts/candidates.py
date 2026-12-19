"""Candidate universe, premises evidence and the opportunity grid.

Run after prepare.py and units.py with the place catalogue environment:

    data/raw/osm-env/bin/python scripts/candidates.py

Every operation is planar in NAD83 / UTM zone 10N (EPSG:26910). Sources are the
City of Vancouver downloads in data/raw (download.sh, collected 16 December
2026), the 2021 census extract and the BBBike OpenStreetMap snapshot of
12 December 2026. docs/SEARCH.md lists the equivalent QGIS tools.

The script never infers that a unit is available, occupied, on a given floor or
of a given size from a footprint or a parcel. It records what each layer says,
what was measured and what remains unknown.
"""
import gzip
import json
import re
import subprocess
import tempfile
from collections import Counter, defaultdict
from pathlib import Path

import osmium
import shapely
from pyproj import Transformer
from shapely.geometry import shape

raw = Path('data/raw')
web = Path('public/data')
P = Transformer.from_crs(4326, 26910, always_xy=True)
W = Transformer.from_crs(26910, 4326, always_xy=True)
REVIEWED = ('C-1', 'C-2', 'C-2A', 'C-2C1')
OPEN_CLASSES = ('Commercial', 'Historical Area')
CELL = 250
# Break points in the measured distributions: centreline to building edge for
# surveyed premises, centreline to property line for parcels. Wider arterials
# put a street-facing wall further from the centreline.
FRONT_BUILDING = 25
FRONT_PARCEL = 20
QUAD = 32  # QGIS buffer segments per quarter circle


def project(geoms):
    return shapely.transform(geoms, P.transform, interleaved=False)


def to_web(geom, digits=6):
    g = shapely.transform(geom, W.transform, interleaved=False)
    return json.loads(shapely.to_geojson(shapely.set_precision(g, 10 ** -digits)))


def features(name):
    return json.loads((raw / (name + '.geojson')).read_text())['features']


def valid(geom):
    g = shapely.make_valid(geom)
    if g.geom_type == 'GeometryCollection':
        polys = [p for p in g.geoms if p.geom_type in ('Polygon', 'MultiPolygon')]
        g = shapely.union_all(polys) if polys else shapely.Polygon()
    return g


def street_key(name):
    s = re.sub(r'\s+', ' ', (name or '').upper()).strip()
    s = re.sub(r'^\d+(?:-\d+)?\s+', '', s)
    return s


print('Load City layers')
area_feats = features('local-area-boundary')
areas = project([valid(shape(f['geometry'])) for f in area_feats])
area_names = [f['properties']['name'] for f in area_feats]
area_tree = shapely.STRtree(areas)
boundary = shapely.union_all(areas)
shapely.prepare(boundary)

zone_feats = features('zoning-districts-and-labels')
zones = project([valid(shape(f['geometry'])) for f in zone_feats])
zone_tree = shapely.STRtree(zones)
zone_props = [f['properties'] for f in zone_feats]

survey_feats = features('storefronts-inventory')
survey_pts = project(shapely.points([f['geometry']['coordinates'] for f in survey_feats]))
survey_props = [f['properties'] for f in survey_feats]
survey_tree = shapely.STRtree(survey_pts)
category = [p['general_business_category'] for p in survey_props]
ACTIVE = [c not in ('Vacant', 'Vacant UC') for c in category]

census = features('census')
census_geoms = project([valid(shape(f['geometry'])) for f in census])
census_pop = [f['properties']['Population2021'] or 0 for f in census]
census_tree = shapely.STRtree(census_geoms)

def point_layer(name, key, extra=None):
    feats = features(name)
    pts = project(shapely.points([f['geometry']['coordinates'] for f in feats]))
    return pts, [f['properties'][key] for f in feats], [f['properties'].get(extra) for f in feats] if extra else None, shapely.STRtree(pts)

stations, station_names, _, station_tree = point_layer('rapid-transit-stations', 'station')
schools, school_names, _, school_tree = point_layer('schools', 'school_name')
studies, study_names, study_urls, study_tree = point_layer('intersection-traffic-movement-counts', 'intersection', 'url')

street_feats = features('public-streets')
streets = project([shape(f['geometry']) for f in street_feats])
street_props = [f['properties'] for f in street_feats]
street_tree = shapely.STRtree(streets)
street_names = [street_key(p['hblock']) for p in street_props]
by_street = defaultdict(list)
for i, name in enumerate(street_names):
    by_street[name].append(i)
arterial_idx = [i for i, p in enumerate(street_props) if p['streetuse'] in ('Arterial', 'Secondary Arterial')]
arterial_tree = shapely.STRtree([streets[i] for i in arterial_idx])

print('Load parcels')
parcel_feats = features('property-parcel-polygons')
parcels = project([valid(shape(f['geometry'])) if f['geometry'] else shapely.Polygon() for f in parcel_feats])
parcel_props = [f['properties'] for f in parcel_feats]
parcel_tree = shapely.STRtree(parcels)

print('Load buildings')
city_feats = features('building-footprints-2015')
city_buildings = project([valid(shape(f['geometry'])) for f in city_feats])
city_ids = [str(f['properties'].get('object_id') or i) for i, f in enumerate(city_feats)]

factory = osmium.geom.WKBFactory()
osm_buildings, osm_meta = [], []
malls, mall_meta = [], []
precincts, precinct_meta = [], []
construction = []
entrances = []
bbox = shapely.box(*shapely.bounds(boundary)).buffer(500)
processor = (osmium.FileProcessor(str(raw / 'Vancouver.osm.pbf')).with_locations().with_areas()
             .with_filter(osmium.filter.KeyFilter('building', 'shop', 'amenity', 'landuse', 'entrance')))
for obj in processor:
    t = obj.tags
    if obj.is_node():
        if t.get('entrance') in ('main', 'yes', 'shop', 'secondary', 'entrance'):
            x, y = P.transform(obj.lon, obj.lat)
            entrances.append(shapely.Point(x, y))
        continue
    if not obj.is_area():
        continue
    ident = ('way/' if obj.from_way() else 'relation/') + str(obj.orig_id())
    kind = None
    if t.get('shop') == 'mall' or t.get('amenity') == 'marketplace':
        kind = 'mall'
    elif t.get('landuse') == 'retail' and t.get('name'):
        kind = 'precinct'
    elif t.get('building') == 'construction' or t.get('landuse') == 'construction':
        kind = 'construction'
    building = t.get('building')
    if not kind and not (building and building not in ('no', 'construction', 'roof')):
        continue
    try:
        g = shapely.from_wkb(factory.create_multipolygon(obj))
    except (RuntimeError, shapely.errors.GEOSException):
        continue
    g = valid(project(g))
    if g.is_empty or not bbox.intersects(g):
        continue
    if kind == 'mall':
        malls.append(g)
        mall_meta.append(dict(osm=ident, name=t.get('name') or 'Unnamed shopping centre',
                              tag='shop=mall' if t.get('shop') == 'mall' else 'amenity=marketplace'))
    elif kind == 'precinct':
        precincts.append(g)
        precinct_meta.append(dict(osm=ident, name=t.get('name')))
    elif kind == 'construction':
        construction.append(g)
    if building and building not in ('no', 'construction', 'roof'):
        levels = re.fullmatch(r'\d+(?:\.\d+)?', t.get('building:levels', ''))
        osm_buildings.append(g)
        osm_meta.append(dict(id='osm:' + ident, source='OpenStreetMap', use=building,
                             levels=float(levels[0]) if levels else None, name=t.get('name') or None,
                             shop=t.get('shop') or None))
print('OSM buildings', len(osm_buildings), 'shopping centres', len(malls), 'retail precincts', len(precincts),
      'construction sites', len(construction), 'entrances', len(entrances))
osm_tree = shapely.STRtree(osm_buildings)
# Use a historical City outline only where no mapped building covers its interior point.
city_keep = [i for i, g in enumerate(city_buildings)
             if not osm_tree.query(g.representative_point(), predicate='within').size]
buildings = osm_buildings + [city_buildings[i] for i in city_keep]
building_meta = osm_meta + [dict(id='city:' + city_ids[i], source='City 2015 outline', use=None, levels=None,
                                 name=None, shop=None) for i in city_keep]
building_tree = shapely.STRtree(buildings)
mall_tree = shapely.STRtree(malls)
precinct_tree = shapely.STRtree(precincts)
entrance_tree = shapely.STRtree(entrances)
construction_tree = shapely.STRtree(construction)
print('Buildings used', len(buildings))

# ---------------------------------------------------------------- helpers

def covering(tree, geoms, point):
    return [int(i) for i in tree.query(point, predicate='within')] if point is not None else []


def zone_of(geom, require_share=None):
    """Largest overlapping district and its share of the geometry area."""
    best, share = None, 0.0
    if geom.geom_type == 'Point':
        hit = covering(zone_tree, zones, geom)
        return (hit[0], 1.0) if hit else (None, 0.0)
    area = geom.area or 1
    for j in zone_tree.query(geom):
        a = geom.intersection(zones[j]).area / area
        if a > share:
            best, share = int(j), a
    return best, share


def area_of(point):
    hit = area_tree.query(point, predicate='within')
    return area_names[int(hit[0])] if len(hit) else 'Unmapped'


def nearest(tree, geoms, names, point, extra=None):
    i = int(tree.nearest(point))
    return i, float(point.distance(geoms[i]))


def people_at(point, radius=500):
    ring = point.buffer(radius, quad_segs=QUAD)
    total = 0.0
    for j in census_tree.query(ring):
        poly = census_geoms[j]
        if poly.area > 0 and census_pop[j]:
            total += census_pop[j] * poly.intersection(ring).area / poly.area
    return round(total)


def active_nearby(point, radius=500):
    hits = survey_tree.query(point.buffer(radius + 1))
    return sorted(int(i) + 1 for i in hits
                  if ACTIVE[i] and point.distance(survey_pts[i]) <= radius)


def base_row(cid, address, mode, zone, point, lot=None):
    """The same attributes prepare.py exports for each QGIS candidate."""
    s, sd = nearest(station_tree, stations, station_names, point)
    c, cd = nearest(school_tree, schools, school_names, point)
    t, td = nearest(study_tree, studies, study_names, point)
    lon, lat = W.transform(point.x, point.y)
    return dict(id=cid, address=address, mode=mode, zone=zone, area=area_of(point), people=people_at(point),
                nearby=active_nearby(point), station=str(station_names[s]), transit=round(sd, 2),
                school=round(cd, 2), schoolName=str(school_names[c]), traffic=str(study_names[t]),
                trafficUrl=str(study_urls[t]), trafficDistance=round(td), lot=lot, x=round(point.x, 2),
                y=round(point.y, 2), lon=round(lon, 6), lat=round(lat, 6))


def addressed_distance(geom, street):
    ids = by_street.get(street_key(street))
    if not ids:
        return None, None
    best, cls = None, None
    for i in ids:
        d = geom.distance(streets[i])
        if best is None or d < best:
            best, cls = d, street_props[i]['streetuse']
    return round(best, 1), cls


def arterial_distance(geom):
    i = int(arterial_tree.nearest(geom))
    j = arterial_idx[i]
    return round(float(geom.distance(streets[j])), 1), street_props[j]['hblock'], street_props[j]['streetuse']


def nearest_street(geom):
    i = int(street_tree.nearest(geom))
    return dict(block=street_props[i]['hblock'], streetuse=street_props[i]['streetuse'],
                metres=round(float(geom.distance(streets[i])), 1))


def survey_records(geom):
    rows = [int(i) for i in survey_tree.query(geom, predicate='contains')] if geom.geom_type != 'Point' else []
    return rows


def survey_summary(rows, exclude=None):
    active = [i for i in rows if ACTIVE[i] and i != exclude]
    vacant = [i for i in rows if category[i] == 'Vacant' and i != exclude]
    building = [i for i in rows if category[i] == 'Vacant UC' and i != exclude]
    return dict(active=len(active), vacant=len(vacant), underConstruction=len(building),
                categories=dict(Counter(category[i] for i in active).most_common()))


def mall_of(point, geom=None):
    hits = covering(mall_tree, malls, point)
    if not hits and geom is not None and geom.geom_type != 'Point':
        hits = [int(j) for j in mall_tree.query(geom) if geom.intersection(malls[j]).area >= .5 * geom.area]
    if not hits:
        return None
    j = min(hits, key=lambda j: malls[j].area)
    return dict(mall_meta[j], index=j, sqm=round(malls[j].area))


def precinct_of(point):
    hits = covering(precinct_tree, precincts, point)
    if not hits:
        return None
    j = min(hits, key=lambda j: precincts[j].area)
    return precinct_meta[j]['name']


UNIT_UPPER = re.compile(r'^(?:#|UNIT\s*)?([2-9]\d{2}|[1-9]\d{3})[A-Z]?$', re.I)


def lease_evidence(i, cid):
    """Premises evidence for a surveyed vacant storefront."""
    p = survey_props[i]
    point = survey_pts[i]
    unit = None if str(p['unit']).strip() in ('N/A', 'NULL', 'None', '') else str(p['unit']).strip()
    hits = covering(building_tree, buildings, point)
    # Prefer a mapped OSM building over a historical outline, then the smallest.
    hits.sort(key=lambda j: (building_meta[j]['source'] != 'OpenStreetMap', buildings[j].area))
    b = hits[0] if hits else None
    bgeom = buildings[b] if b is not None else None
    parcel_hits = covering(parcel_tree, parcels, point)
    parcel = min(parcel_hits, key=lambda j: parcels[j].area) if parcel_hits else None
    mall = mall_of(point)
    precinct = precinct_of(point)
    shape_geom = bgeom if bgeom is not None else (parcels[parcel] if parcel is not None else point)
    addr_d, addr_cls = addressed_distance(shape_geom, p['street'])
    point_d, _ = addressed_distance(point, p['street'])
    art = arterial_distance(shape_geom)
    near = nearest_street(point)
    others = survey_summary(survey_records(bgeom), exclude=i) if bgeom is not None else None
    doors = 0
    if bgeom is not None:
        ring = bgeom.boundary
        doors = sum(1 for k in entrance_tree.query(ring.buffer(2)) if ring.distance(entrances[k]) <= 2)
    reasons, confidence = [], 'low'
    # Street-facing or interior. Survey points are often at parcel centres, so
    # the best result from geometry alone is "likely", never verified.
    if bgeom is None:
        frontage = 'unknown'
        reasons.append('noBuilding')
    elif addr_d is None:
        frontage = 'unknown'
        reasons.append('streetUnmatched')
    elif addr_d <= FRONT_BUILDING:
        big = bgeom.area >= 4000
        if mall and big:
            frontage, confidence = 'unknown', 'low'
            reasons += ['buildingFrontsStreet', 'insideShoppingCentre']
        elif big and others and others['active'] + others['vacant'] >= 8:
            frontage, confidence = 'interiorPossible', 'low'
            reasons += ['buildingFrontsStreet', 'largeMultiTenant']
        else:
            frontage, confidence = 'streetLikely', 'medium'
            reasons.append('buildingFrontsStreet')
    else:
        frontage, confidence = 'interiorPossible', 'low'
        reasons.append('buildingSetBack')
    if unit and UNIT_UPPER.match(unit):
        reasons.append('unitNumbering')
        if frontage == 'streetLikely':
            frontage, confidence = 'conflicting', 'low'
    if p['address_above_door'] and p['address_above_door'] != 'N/A':
        reasons.append('doorAddress')
    incoming = p['business_name'] if category[i] == 'Vacant UC' and p['business_name'] not in (
        'Vacant UC', 'Vacant', 'Construction', 'Renovations') else None
    return dict(
        kind='lease', status=category[i], survey=dict(year=int(p['year_recorded']), storeId=p['store_id'], unit=unit,
                                                    doorAddress=p['address_above_door'], bia=None if p['bia_name'] == 'N/A' else p['bia_name'],
                                                    incoming=incoming),
        building=None if b is None else dict(
            id=building_meta[b]['id'], source=building_meta[b]['source'], use=building_meta[b]['use'],
            levels=building_meta[b]['levels'], name=building_meta[b]['name'], sqm=round(bgeom.area),
            others=others, entrances=doors, candidates=len(hits)),
        parcel=None if parcel is None else dict(id=parcel_props[parcel]['site_id'], sqm=round(parcels[parcel].area)),
        mall=None if not mall else {k: v for k, v in mall.items() if k != 'index'}, precinct=precinct,
        street=dict(addressed=p['street'], addressedMetres=addr_d, addressedClass=addr_cls, pointMetres=point_d,
                    arterialMetres=art[0], arterial=art[1], nearest=near),
        frontage=dict(value=frontage, confidence=confidence, reasons=reasons),
    )


def build_evidence(j, point):
    geom = parcels[j]
    pp = parcel_props[j]
    rows = survey_records(geom)
    occ = survey_summary(rows)
    addr_d, addr_cls = addressed_distance(geom, pp['streetname'])
    art = arterial_distance(geom)
    fronting = sorted({street_names[k] for k in street_tree.query(geom.buffer(FRONT_PARCEL))
                       if geom.distance(streets[k]) <= FRONT_PARCEL})
    covered = 0.0
    count = 0
    pieces = []
    for k in building_tree.query(geom):
        inter = geom.intersection(buildings[k])
        if inter.area >= .5 * buildings[k].area:
            covered += inter.area
            count += 1
        if inter.area > 0:
            pieces.append(inter)
    # Any building over the parcel, including one mostly on a neighbour, and
    # mapped construction sites. Used to tell potentially vacant land from a
    # built parcel without a storefront.
    touched = shapely.union_all(pieces).area if pieces else 0.0
    works = [geom.intersection(construction[k]) for k in construction_tree.query(geom)]
    works = shapely.union_all(works).area if works else 0.0
    share = lambda a: round(a / geom.area, 3) if geom.area else None
    mall = mall_of(point, geom)
    return dict(
        kind='build', occupancy=occ,
        buildings=dict(count=count, coveredSqm=round(covered), coverage=share(covered), anyCoverage=share(touched),
                       construction=share(works)),
        mall=None if not mall else {k: v for k, v in mall.items() if k != 'index'}, precinct=precinct_of(point),
        street=dict(addressed=pp['streetname'], addressedMetres=addr_d, addressedClass=addr_cls,
                    fronts=addr_d is not None and addr_d <= FRONT_PARCEL,
                    arterialMetres=art[0], arterial=art[1], fronting=fronting[:6], corner=len(fronting) >= 2,
                    nearest=nearest_street(point)),
        lot=round(geom.area, 2),
    )


# ---------------------------------------------------------------- universe
sites = json.loads(Path('data/sites.json').read_text())
existing = {s['id']: s for s in sites}
ledger = dict(survey={}, parcels={}, grid={})
ledger['survey']['records'] = len(survey_feats)
ledger['survey']['byCategory'] = dict(Counter(category).most_common())

new_sites, premises = [], {}
print('Survey premises')
for i, p in enumerate(survey_props):
    if category[i] not in ('Vacant', 'Vacant UC'):
        continue
    cid = 'S' + str(p['store_id'])
    if category[i] == 'Vacant UC':
        address = p['address']
        unit = str(p['unit']).strip()
        if unit not in ('N/A', 'NULL', 'None', ''):
            address = unit + ' – ' + address
        z, _ = zone_of(survey_pts[i])
        row = base_row(cid, address, 'lease', zone_props[z]['zoning_district'] if z is not None else 'Unmapped', survey_pts[i])
        row['status'] = 'Vacant UC'
        new_sites.append(row)
    elif cid not in existing:
        raise SystemExit('Survey vacancy missing from sites.json: ' + cid)
    premises[cid] = lease_evidence(i, cid)
ledger['survey']['candidates'] = dict(vacant=sum(c == 'Vacant' for c in category),
                                      underConstruction=sum(c == 'Vacant UC' for c in category))
ledger['survey']['occupancyEvidence'] = sum(ACTIVE)

print('Parcels')
parcel_reason = Counter()
parcel_tier = Counter()
reviewed_rule = set()
seen_shapes = {}
lots_extra = []
parcel_has_survey = Counter()
fresh_ids = set()
idx = parcel_tree.query(survey_pts, predicate='within')
for s_i, p_i in zip(*idx):
    parcel_has_survey[int(p_i)] += 1
for j, (geom, pp) in enumerate(zip(parcels, parcel_props)):
    pid = 'P' + str(pp['site_id']) if pp['site_id'] else None
    if not pp['site_id'] or not pp['civic_number'] or not pp['streetname'] or geom.area < 1:
        parcel_reason['incompleteRecord'] += 1
        continue
    z, share = zone_of(geom)
    if z is None:
        parcel_reason['outsideZoning'] += 1
        continue
    district = zone_props[z]['zoning_district']
    cls = zone_props[z]['zoning_classification']
    if share < .99:
        parcel_reason['splitZoning'] += 1
        continue
    if district in REVIEWED:
        reviewed_rule.add(pid)
        if pid not in existing:
            parcel_reason['reviewedNotInQgisExport'] += 1
            continue
        parcel_tier['reviewed'] += 1
        premises[pid] = build_evidence(j, shapely.Point(existing[pid]['x'], existing[pid]['y']))
        continue
    if cls in OPEN_CLASSES:
        tier = 'district'
    elif parcel_has_survey[j]:
        tier = 'storefront'
    else:
        parcel_reason['noCommercialEvidence:' + cls] += 1
        continue
    key = shapely.to_wkb(shapely.normalize(shapely.set_precision(geom, .01)))
    if key in seen_shapes:
        parcel_reason['duplicateGeometry'] += 1
        continue
    seen_shapes[key] = pid
    if pid in existing or pid in fresh_ids:
        # 29 parcel IDs repeat in the source with different polygons.
        parcel_reason['duplicateId'] += 1
        continue
    fresh_ids.add(pid)
    point = geom.point_on_surface()
    row = base_row(pid, str(pp['civic_number']) + ' ' + str(pp['streetname']), 'build', district, point,
                   round(geom.area, 2))
    row['tier'] = tier
    row['classification'] = cls
    new_sites.append(row)
    premises[pid] = build_evidence(j, point)
    parcel_tier[tier] += 1
    lots_extra.append(dict(type='Feature', geometry=to_web(geom),
                           properties=dict(id=pid, address=row['address'], zone=district, tier=tier)))
existing_build = {k for k, s in existing.items() if s['mode'] == 'build'}
ledger['parcels'] = dict(records=len(parcel_feats), candidates=dict(parcel_tier), excluded=dict(parcel_reason),
                         reviewedRuleMatches=len(reviewed_rule),
                         qgisExportOnly=len(existing_build - reviewed_rule))
for pid in existing_build - reviewed_rule:
    s = existing[pid]
    j = next(iter(covering(parcel_tree, parcels, shapely.Point(s['x'], s['y']))), None)
    if j is not None:
        premises[pid] = build_evidence(j, shapely.Point(s['x'], s['y']))
print('Parcel tiers', dict(parcel_tier), 'excluded', dict(parcel_reason))

# ---------------------------------------------------------------- grid
print('Opportunity grid')
minx, miny, maxx, maxy = boundary.bounds
cells = []
grid_features = []
all_build = [s for s in sites if s['mode'] == 'build'] + [s for s in new_sites if s['mode'] == 'build']
all_lease = [s for s in sites if s['mode'] == 'lease'] + [s for s in new_sites if s['mode'] == 'lease']
cand_pts = shapely.points([(s['x'], s['y']) for s in all_build + all_lease])
cand_tree = shapely.STRtree(cand_pts)
n_build = len(all_build)
skipped = Counter()
for gx in range(int(minx // CELL), int(maxx // CELL) + 1):
    for gy in range(int(miny // CELL), int(maxy // CELL) + 1):
        square = shapely.box(gx * CELL, gy * CELL, (gx + 1) * CELL, (gy + 1) * CELL)
        land = boundary.intersection(square)
        if land.area < .2 * CELL * CELL:
            skipped['lessThan20PercentLand' if land.area > 0 else 'outsideCity'] += 1
            continue
        uses = Counter()
        for k in zone_tree.query(land):
            a = land.intersection(zones[k]).area
            if a > 0:
                uses[zone_props[k]['zoning_classification']] += a
        total = land.area
        centre = square.centroid
        point = centre if land.covers(centre) else land.point_on_surface()
        recs = [int(i) for i in survey_tree.query(square, predicate='contains')]
        inside = [int(i) for i in cand_tree.query(square, predicate='contains')]
        cid = 'G%d_%d' % (gx, gy)
        lon, lat = W.transform(point.x, point.y)
        cell = dict(id=cid, mode='area', x=round(point.x, 2), y=round(point.y, 2), lon=round(lon, 6), lat=round(lat, 6),
                    area=area_of(point), landSqm=round(total),
                    landUse={k: round(v / total, 3) for k, v in uses.most_common()},
                    survey=dict(active=sum(ACTIVE[i] for i in recs), vacant=sum(category[i] == 'Vacant' for i in recs),
                                underConstruction=sum(category[i] == 'Vacant UC' for i in recs)),
                    parcels=sum(1 for i in inside if i < n_build), premises=sum(1 for i in inside if i >= n_build),
                    people=people_at(point), nearby=active_nearby(point))
        s_i, sd = nearest(station_tree, stations, station_names, point)
        c_i, cd = nearest(school_tree, schools, school_names, point)
        t_i, td = nearest(study_tree, studies, study_names, point)
        cell.update(station=str(station_names[s_i]), transit=round(sd, 2), school=round(cd, 2),
                    schoolName=str(school_names[c_i]), traffic=str(study_names[t_i]), trafficUrl=str(study_urls[t_i]),
                    trafficDistance=round(td), address='Grid cell ' + cid[1:], zone=None)
        cells.append(cell)
        grid_features.append(dict(type='Feature', geometry=to_web(square),
                                  properties=dict(id=cid)))
ledger['grid'] = dict(cellMetres=CELL, cells=len(cells), skipped=dict(skipped),
                      landSqm=round(sum(c['landSqm'] for c in cells)), cityLandSqm=round(boundary.area))
print('Cells', len(cells), dict(skipped))

# ---------------------------------------------------------------- outputs
mall_web = [dict(type='Feature', geometry=to_web(g), properties=dict(name=m['name'], osm=m['osm'], tag=m['tag'],
                                                                     sqm=round(g.area)))
            for g, m in zip(malls, mall_meta) if boundary.intersects(g)]
ledger['shoppingCentres'] = len(mall_web)
ledger['sources'] = dict(
    city='City of Vancouver Open Data, downloaded 16 December 2026 (scripts/download.sh)',
    census='Statistics Canada 2021 Census dissemination areas',
    osm='OpenStreetMap contributors via BBBike Vancouver, 12 December 2026',
    crs='EPSG:26910', script='scripts/candidates.py')
data = dict(ledger=ledger, sites=new_sites, cells=cells, premises=premises)
Path('data/candidates.json.gz').write_bytes(
    gzip.compress(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode(), mtime=0))
(web / 'lots-extra.json').write_text(json.dumps(dict(type='FeatureCollection', features=lots_extra),
                                                separators=(',', ':')))
(web / 'shoppingCentres.json').write_text(json.dumps(dict(type='FeatureCollection', features=mall_web),
                                                     ensure_ascii=False, separators=(',', ':')))
# The scored grid is served through the search results. The full grid with
# its land-use shares is in gis/Candidates.gpkg (opportunity_grid).

# Local context for the new candidates in the format of data/nearby.json.gz.
print('Context for new candidates')
context = dict(buildings={}, streets={}, parcels={}, sites={})
for row in new_sites:
    g = shapely.Point(row['x'], row['y'])
    roi = g.buffer(250, quad_segs=8)

    def close_by(tree, geoms, limit, key, attrs, prefix):
        hits = []
        for k in tree.query(roi):
            d = geoms[k].distance(g)
            if d > limit:
                continue
            ident = prefix + str(int(k))
            if ident not in context[key]:
                context[key][ident] = dict(type='Feature', geometry=to_web(geoms[k]), properties=attrs(int(k)))
            hits.append([ident, round(d)])
        return sorted(hits, key=lambda item: item[1])

    context['sites'][row['id']] = dict(
        buildings=close_by(building_tree, buildings, 200, 'buildings',
                           lambda k: dict(id=building_meta[k]['id'], sqm=round(buildings[k].area)), 'x'),
        streets=close_by(street_tree, streets, 250, 'streets',
                         lambda k: dict(block=street_props[k]['hblock'], roadClass=street_props[k]['streetuse'],
                                        length=round(streets[k].length)), 'x'),
        parcels=close_by(parcel_tree, parcels, .05, 'parcels',
                         lambda k: dict(id=parcel_props[k]['site_id'],
                                        address=str(parcel_props[k]['civic_number']) + ' ' + str(parcel_props[k]['streetname']),
                                        sqm=round(parcels[k].area)), 'x'))
Path('data/nearby-extra.json.gz').write_bytes(
    gzip.compress(json.dumps(context, separators=(',', ':')).encode(), mtime=0))

# A separate GeoPackage keeps these layers beside the QGIS project.
fresh = {r['id']: r for r in new_sites}
with tempfile.TemporaryDirectory() as folder:
    folder = Path(folder)
    target = Path('gis/Candidates.gpkg')
    if target.exists():
        target.unlink()
    layers = dict(
        expanded_parcels=lots_extra,
        shopping_centres=mall_web,
        opportunity_grid=[dict(f, properties=dict(c, landUse=json.dumps(c['landUse']), survey=json.dumps(c['survey']),
                                                  nearby=len(c['nearby'])))
                          for f, c in zip(grid_features, cells)],
        premises_evidence=[dict(type='Feature', geometry=dict(type='Point', coordinates=[s['lon'], s['lat']]),
                                properties=dict(id=cid, mode=e['kind'],
                                                frontage=e.get('frontage', {}).get('value'),
                                                confidence=e.get('frontage', {}).get('confidence'),
                                                building=(e.get('building') or {}).get('id'),
                                                mall=(e.get('mall') or {}).get('name'),
                                                addressedMetres=e['street']['addressedMetres'],
                                                arterialMetres=e['street']['arterialMetres'],
                                                buildingCoverage=(e.get('buildings') or {}).get('coverage'),
                                                anyBuildingCoverage=(e.get('buildings') or {}).get('anyCoverage'),
                                                constructionShare=(e.get('buildings') or {}).get('construction')))
                           for cid, e in premises.items()
                           for s in [existing.get(cid) or fresh[cid]]],
    )
    for name, rows in layers.items():
        path = folder / (name + '.geojson')
        path.write_text(json.dumps(dict(type='FeatureCollection', features=rows), ensure_ascii=False))
        subprocess.run(['ogr2ogr', '-f', 'GPKG', '-update', '-append' if target.exists() else '-overwrite',
                        '-t_srs', 'EPSG:26910', '-nln', name, str(target), str(path)] if target.exists() else
                       ['ogr2ogr', '-f', 'GPKG', '-t_srs', 'EPSG:26910', '-nln', name, str(target), str(path)],
                       check=True)
print(json.dumps(ledger, indent=1))
