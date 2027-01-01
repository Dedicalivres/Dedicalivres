#!/usr/bin/env python3
"""Offline locality-centre projection from public validated catalogue only. Never replaces event coordinates."""
import collections, json, pathlib, re, sys, unicodedata, zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
def norm(s): return re.sub(r'[^a-z0-9]+','',unicodedata.normalize('NFKD',s.casefold()).encode('ascii','ignore').decode())
FR={norm(k):v for k,v in {'Île-de-France':'11','Centre-Val de Loire':'24','Bourgogne-Franche-Comté':'27','Normandie':'28','Hauts-de-France':'32','Grand Est':'44','Pays de la Loire':'52','Bretagne':'53','Nouvelle-Aquitaine':'75','Occitanie':'76','Auvergne-Rhône-Alpes':'84','Provence-Alpes-Côte d’Azur':'93','Corse':'94'}.items()}
REGIONS={'BE':{'bruxellescapitale':'BRU','wallonie':'WAL','brabantwallon':'WAL'},'CH':{'geneve':'GE','vaud':'VD','jura':'JU','neuchatel':'NE','berne':'BE','fribourg':'FR','valais':'VS'},'LU':{},'MC':{}}
def key(row): return json.dumps([row['country'],row['area'],row['town']],ensure_ascii=False,separators=(',',':'))
def valid(p):return len(p)==2 and 41<=p[0]<=52 and -6<=p[1]<=10
def build(data_dir):
 fr=collections.defaultdict(list); foreign={}; reference_codes={}
 for r in json.loads((data_dir/'communes-fr.json').read_text()):
  p=list(reversed((r.get('centre') or {}).get('coordinates',[])))
  if valid(p):
   entry={'point':p,'code':r['code'],'region':r.get('codeRegion'),'name':r['nom'],'source':'geo.api.gouv.fr'}
   fr[norm(r['nom'])].append(entry);reference_codes[('FR',r['code'])]=entry
 for cc in REGIONS:
  by=collections.defaultdict(list)
  with zipfile.ZipFile(data_dir/(cc+'.zip')) as z:
   for line in z.read(cc+'.txt').decode().splitlines():
    r=line.split('\t'); p=[float(r[4]),float(r[5])]
    if not valid(p) or r[8]!=cc:continue
    entry={'point':p,'code':r[0],'region':r[10],'name':r[1],'source':'GeoNames'}
    reference_codes[(cc,r[0])]=entry
    if r[6]!='P' or r[7] in ('PPLQ','PPLH','PPLX'):continue
    for n in {norm(v) for v in [r[1],r[2],*r[3].split(',')] if v}:by[n].append(entry)
  foreign[cc]=by
 rows={}
 for f in (ROOT/'dedi27/donnees/fiches').glob('*.json'):rows.update(json.loads(f.read_text())['events'])
 out={};missing=[]
 override_path=ROOT/'dedi27/cartographie/locality-overrides.json'
 overrides=json.loads(override_path.read_text()) if override_path.exists() else {}
 for r in rows.values():
  k=key(r);cc=r['country'];area=norm(r['area']);town=norm(r['town']);matches=(fr if cc=='FR' else foreign[cc]).get(town,[])
  region=(FR if cc=='FR' else REGIONS[cc]).get(area)
  if region:matches=[m for m in matches if m['region']==region]
  elif cc=='FR' and area: matches=[] # unknown explicit region: never guess
  if len(matches)>1:
   primary=[m for m in matches if norm(m['name'])==town]
   if len(primary)==1:matches=primary
  if k in overrides and (cc,overrides[k]['code']) in reference_codes:
   out[k]={**reference_codes[(cc,overrides[k]['code'])],'evidence':overrides[k]['source']}
  elif len(matches)==1:out[k]=matches[0]
  elif not r.get('point'):missing.append((r['id'],cc,r['area'],r['town'],len(matches)))
 target=ROOT/'dedi27/cartographie/localities.json'
 previous=json.loads(target.read_text()) if target.exists() else {}
 future_doc=json.loads((ROOT/'dedi27/catalogue-public.json').read_text())
 current={r['id']:r for r in future_doc['events']}
 verified={i:p for i,p in previous.get('verifiedEvents',{}).items() if i in current and all(current[i].get(k,'')==p.get(k,'') for k in ('country','area','town','date','venue','description')) and valid(p.get('point',[]))}
 doc={'catalogueAsOf':future_doc['asOf'],'verifiedEvents':verified,'schema':'dedi27.localities/1','sources':{'FR':'https://geo.api.gouv.fr/decoupage-administratif/communes','others':'https://www.geonames.org/export/'},'localities':dict(sorted(out.items()))}
 (ROOT/'dedi27/cartographie/localities.json').write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':'))+'\n')
 future=json.loads((ROOT/'dedi27/catalogue-public.json').read_text())['events']; counts=collections.Counter(); remaining=[]
 for e in future:
  state='existing' if e.get('point') else 'locality' if key(e) in out else 'missing';counts[(e['country'],state)]+=1
  if state=='missing':remaining.append((e['country'],e['area'],e['town']))
 print('localities',len(out),'future counts',dict(counts));print('unplaced:',sorted(set(remaining)))
if __name__=='__main__':build(pathlib.Path(sys.argv[1]))
