"""Download City of Vancouver peak-hour reports. Use only unique street-name joins."""
from collections import defaultdict, Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from subprocess import run
import re, json, sys, zipfile, xml.etree.ElementTree as ET

cache = Path('data/raw/traffic')
cache.mkdir(exist_ok=True,parents=True)
base = 'https://maps.vancouver.ca/server/rest/services/VanMapViewer/Traffic_and_Transportation/MapServer'
def fetch(url, name):
    file=cache/name
    if not file.exists():
        part=file.with_suffix('.part')
        run(['curl','--max-time','65','--retry','2','-fsSL',url,'-o',str(part)],check=True)
        part.replace(file)
    return file
def key(name):
    return tuple(sorted(re.split(r'\s+(?:AND|&)\s+',name.upper().strip().replace(' AVE',' AV').replace(' HWY',' HIGHWAY'))))
def features(url,name):
    return json.loads(fetch(url,name).read_text())['features']
def reports():
    index=defaultdict(list)
    for row in features('https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/street-intersections/exports/geojson','intersections.json'):
        name=row['properties']['xstreet']
        if name and row['geometry']:
            index[key(name)].append((name,row['geometry']['coordinates']))
    for layer in [413,409,217,20,21,23,211]:
        url=f'{base}/{layer}'
        rows=features(url+'/query?where=1%3D1&outFields=*&outSR=4326&f=geojson',f'{layer}.json')
        attachments=json.loads(fetch(url+'/queryAttachments?definitionExpression=1%3D1&f=json',f'att{layer}.json').read_text())
        files={g['parentObjectId']:g['attachmentInfos'] for g in attachments['attachmentGroups']}
        for row in rows:
            p=row['properties']
            if not p.get('Intersection') or len(index[key(p['Intersection'])])!=1:continue
            name,coords=index[key(p['Intersection'])][0]
            oid=p['OBJECTID']
            books=[a['id'] for a in files.get(oid,[]) if a['name'].lower().endswith('.xlsx')]
            if len(books)!=1:continue
            location=f'{url}/{oid}/attachments/{books[0]}'
            yield (name,coords,p['Study_Date'],location,f'{layer}_{oid}_{books[0]}.xlsx')
def download(row):
    try:fetch(row[3],row[4])
    except Exception as e:print('Download failed',e)
if __name__=='__main__' and '--fetch' in sys.argv:
    rows=list(reports())
    print(Counter(r[2][:4] for r in rows),flush=True)
    with ThreadPoolExecutor(max_workers=5) as workers:
        for i,_ in enumerate(workers.map(download,rows)):
            if i%100==0:print(i,'of',len(rows),flush=True)
    sys.exit()

from datetime import date, timedelta

def summary(file):
    # Read cached results only, never execute embedded formulas.
    with zipfile.ZipFile(file) as book:
        if ET.fromstring(book.read('xl/workbook.xml')).find('{*}sheets')[0].get('name').lower()!='summary':
            return {}
        strings=[''.join(n.itertext()).replace('_x000D_','').replace('\r','') for n in ET.fromstring(book.read('xl/sharedStrings.xml'))]
        cells={}
        for row in ET.fromstring(book.read('xl/worksheets/sheet1.xml')).find('{*}sheetData'):
            if int(row.get('r'))>26:break
            for cell in row:
                value=cell.findtext('{*}v')
                if value:
                    cells[cell.get('r')]=strings[int(value)] if cell.get('t')=='s' else value
        return cells

def minutes(value):
    h,m=map(int,value.split(':'))
    return h*60+m

def peaks(row):
    name,coords,day,url,filename=row
    sheet=summary(cache/filename)
    if sheet.get('Y25')!='pedestrians' or sheet.get('AA25')!='vehicles' or sheet.get('M17')!='Peak Hour:':
        return {}
    if (date(1899,12,30)+timedelta(days=int(float(sheet['N15'])))).isoformat()!=day:return {}
    modes=sheet.get('V10','').lower()
    if modes and ('pedestrian' not in modes or 'vehicle' not in modes):return {}
    cols=[sheet[k].split('\n') for k in ['N17','P17','Y26','AA26']]
    if any(len(col)!=3 for col in cols):return {}
    result={}
    for i,(start,end,ped,veh) in enumerate(zip(*cols)):
        if not start or not end or not ped.isdigit() or not veh.isdigit():continue
        if minutes(end)-minutes(start)!=60 or int(ped)+int(veh)==0:continue
        # Several nonstandard reports repeat a midday or PM peak in the AM slot.
        # Only keep full hours inside the corresponding survey window.
        lo,hi=[(5,9),(12,16),(16,24)][i]
        if minutes(start)<lo*60 or minutes(end)>hi*60:continue
        period=['Morning','Afternoon','Evening'][i]
        result[period]=dict(date=day,time=start+'–'+end,pedestrians=int(ped),vehicles=int(veh),url=url)
    return result

def extract():
    rows=list(reports())
    stations={}
    skipped=Counter()
    for row in sorted(rows,key=lambda r:(r[2],r[3])):
        name,(lon,lat),day,url,filename=row
        try: hours=peaks(row)
        except (KeyError,ValueError,zipfile.BadZipFile,FileNotFoundError,ET.ParseError) as e:
            skipped[type(e).__name__]+=1
            continue
        if not hours:
            skipped['unsupported']+=1
            continue
        station=stations.setdefault(name,dict(name=name,lon=round(lon,7),lat=round(lat,7),periods={}))
        station['periods'].update(hours)
    print('Input workbooks',len(rows),'skipped',skipped)
    print('Junctions',len(stations),Counter(k for s in stations.values() for k in s['periods']))
    if skipped['FileNotFoundError']:
        raise SystemExit('Incomplete cache. Run python3 scripts/traffic.py --fetch first.')
    assert stations
    Path('data/raw/traffic/measured.json').write_text(json.dumps(list(stations.values()),ensure_ascii=False))
if __name__=='__main__':extract()
