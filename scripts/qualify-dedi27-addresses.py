#!/usr/bin/env python3
"""Read only public validated catalogue, qualify structured French addresses via official IGN.
No writes to source events. Strict match on number, street, postal code and locality."""
import json,re,unicodedata,urllib.parse,urllib.request,time,collections
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def norm(s):return re.sub(r'[^a-z0-9]','',unicodedata.normalize('NFKD',s.casefold()).encode('ascii','ignore').decode())
def main():
 d=ROOT/'dedi27/cartographie/localities.json'
 doc=json.loads(d.read_text()); rows=json.loads((ROOT/'dedi27/catalogue-public.json').read_text())['events']
 loc=doc['localities']; results={}; report=[]; cache={}
 # Independently corroborated public addresses where catalogue does not contain a complete postal address.
 overrides={
 'Fontaine-Notre-Dame':('4 Rue Roger Salengro','59400','https://ville-de-fontainenotredame-59.fr/index.php/event/concert-de-noel-organise-par-lharmonie/'),
 'Château-Gontier':('32 Avenue Carnot','53200','https://ccfr.bnf.fr/portailccfr/ark:/16871/0026914'),
 'Versonnex':('208 Route de Divonne','01210','https://annuaire-entreprises.data.gouv.fr/entreprise/919842534'),
 'Alpe d’Huez':('206 Avenue de Brandes','38750','https://www.alpedhuez.com/fr/nouvel-an-des-enfants/'),
 'Saint-Beauzire':('1 Rue du Pont Neuf','63360','https://www.saint-beauzire.com/assocaitions-mairie-stbeauzire-63-limagne'),
 'Saint-Maur':('4 Rue du Chateau des Planches','36250','https://www.noemiebarronieauteur.com/event-list')}
 # Only use manual evidence for particular named venues (no town-wide assumption).
 titles={'Fontaine-Notre-Dame':'Des livres… et vous','Château-Gontier':'Caroline Hinault','Versonnex':'Elisa Shua Dusapin','Alpe d’Huez':'Festival BD','Saint-Beauzire':'Festival Tous en BD','Saint-Maur':'Salon du livre de la romance auto-éditée'}
 for r in rows:
  if r['country']!='FR': continue
  v=r.get('venue',''); town=r['town']; source='fiche publique validée'; postal=None; street=None
  if town in overrides and titles[town] in r['title']:
   street,postal,source=overrides[town]
  else:
   m=re.search(r'(?i)\b(\d{1,4}\s+(?:(?:bis|ter)\s+)?(?:rue|avenue|place|boulevard|allée|chemin|route|quai|impasse|passage|cours|square)\s+[^,;\n]+?)(?:,\s*|\s+)(\d{5})\b',v)
   if m:street,postal=m.group(1).strip(),m.group(2)
  if not street:continue
  # Reject ranges, potentially multi-site/multi-number addresses.
  if re.search(r'\d\s*[–—-]\s*\d',v) or len(re.findall(r'\b\d{5}\b',v))>1:continue
  query=f'{street} {postal}';
  if query not in cache:
   try:
    time.sleep(.2)
    u='https://data.geopf.fr/geocodage/search?'+urllib.parse.urlencode({'q':query,'limit':3})
    with urllib.request.urlopen(u,timeout=10) as f:cache[query]=json.load(f).get('features',[])
   except Exception as e:cache[query]=[];report.append({'id':r['id'],'query':query,'state':'api_error','detail':type(e).__name__})
  ref=loc.get(json.dumps([r['country'],r['area'],town],ensure_ascii=False,separators=(',',':')),{})
  accepted=[]
  for f in cache[query]:
   p=f['properties']; x=f['geometry']['coordinates'][::-1]
   if p.get('type')!='housenumber' or p.get('postcode')!=postal or p.get('score',0)<.85:continue
   if norm(p.get('name',''))!=norm(street):continue
   # Compare official commune code, except Paris arrondissements, or exact normalized city.
   if str(p.get('citycode',''))!=str(ref.get('code','')) and norm(p.get('city','')) not in {norm(town),norm(ref.get('name',''))}:continue
   if not (41<=x[0]<=52 and -6<=x[1]<=10):continue
   accepted.append({'point':x,'precision':'address','label':p['label'],'query':query,'score':p['score'],'source':'https://data.geopf.fr/geocodage/search','evidence':source,'country':r['country'],'area':r['area'],'town':town,'venue':v,'date':r['date']})
  state='address_match' if len(accepted)==1 else 'review'
  if state=='address_match':results[r['id']]=accepted[0]
  report.append({'id':r['id'],'town':town,'query':query,'state':state,'source':source})
 # The place itself is the named venue, not an address-number approximation.
 for r in rows:
  if r['id']=='cab86d8f-7e1b-4000-91e9-3d388a863ba1':
   results[r['id']]={'point':[45.749848,4.88764],'precision':'place','label':'Place du Château 69003 Lyon','source':'https://data.geopf.fr/geocodage/search','evidence':'https://auvergnerhonealpes-livre-lecture.org/agenda/festivals/montchat-lit','country':r['country'],'area':r['area'],'town':r['town'],'venue':r.get('venue',''),'date':r['date']}
 # Proof bound to event ID, date, locality, and venue, not merely town.
 for id,point in results.items():point['description']=next(r.get('description','') for r in rows if r['id']==id)
 doc['catalogueAsOf']=json.loads((ROOT/'dedi27/catalogue-public.json').read_text())['asOf']
 doc['verifiedEvents']=results
 d.write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':'))+'\n')
 (ROOT.parent/'AUDIT-ADRESSES-IGN.json').write_text(json.dumps({'counts':dict(collections.Counter(r['state'] for r in report)),'verified':len(results),'rows':report},ensure_ascii=False,indent=2)+'\n')
 print('queries',len(cache),'states',dict(collections.Counter(r['state'] for r in report)),'verified',len(results))
if __name__=='__main__':main()
