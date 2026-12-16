"""Count Wikipedia language editions as an optional coverage measure, using batched API requests."""
import json, time, urllib.parse, urllib.request
from pathlib import Path
root=Path('data/raw')
data=json.loads((root/'extracted.json').read_text())
# Crosswalk differently named or untagged City parks to their own articles.
parks={**data['parks'], 'Stanley Park':'Stanley Park','Vandusen Botanical Garden':'VanDusen Botanical Garden',
       'John Hendry (Trout Lake) Park':'John Hendry Park','Kitsilano Beach Park':'Kitsilano Beach',
       'Jericho Beach Park':'Jericho Beach','Spanish Banks Beach Park':'Spanish Banks',
       'Park Site On South East False Creek (Hinge Park)':'Hinge Park'}
titles=sorted(set(parks.values())|{p['article'] for p in data['places'] if p['article']})
counts={}
for i in range(0,len(titles),40):
    batch=titles[i:i+40]
    names={t:t.replace('_',' ') for t in batch}
    continuation={}
    while True:
        params=dict(action='query',format='json',prop='langlinks',titles='|'.join(batch),
                    redirects=1,lllimit='max',**continuation)
        url='https://en.wikipedia.org/w/api.php?'+urllib.parse.urlencode(params)
        time.sleep(1.1)
        req=urllib.request.Request(url,headers={'User-Agent':'SitewiseGIS/1.0 (Vancouver educational GIS; project-local)'})
        with urllib.request.urlopen(req,timeout=30) as r: data=json.load(r)
        q=data['query']
        for pair in q.get('normalized',[])+q.get('redirects',[]):
            names={t:pair['to'] if name==pair['from'] else name for t,name in names.items()}
        for p in q['pages'].values():
            if 'missing' in p: continue
            for t,name in names.items():
                if name==p['title']: counts[t]=counts.get(t,1)+len(p.get('langlinks',[]))
        if 'continue' not in data: break
        continuation=data['continue']
    print(len(counts),flush=True)
assert counts.get('Stanley Park',0)>1
Path('data/languages.json').write_text(json.dumps(dict(parks=parks,counts=counts),ensure_ascii=False,sort_keys=True))
