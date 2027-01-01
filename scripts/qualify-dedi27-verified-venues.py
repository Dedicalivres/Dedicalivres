#!/usr/bin/env python3
"""Qualify repeated public venues once; bind each result to exact event identity.
Official venue/organizer + government geocoding. Append-only; no database or deployment."""
import collections, json, re, time, unicodedata, urllib.parse, urllib.request, html
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def norm(s):return re.sub(r'[^a-z0-9]','',unicodedata.normalize('NFKD',s.casefold()).encode('ascii','ignore').decode())
# Each source establishes the public venue and address. Match only named venue and town.
# Explicit approximation for alternative entrance or multi-number venue.
FR=[
 ('Paris','Librairie Nouvel Équipage','104 rue Alexandre Dumas','75020','https://nouvelequipage.fr/informations-pratiques/','address'),
 ('Paris','Librairie L’Atelier','2B rue du Jourdain','75020','https://acceslibre.beta.gouv.fr/app/75-paris/a/librairie/erp/librairie-latelier/','address'),
 ('Paris','Librairie Le Genre urbain','60 rue de Belleville','75020','https://www.legenreurbain.com/','address'),
 ('Paris','Librairie Atout Livre','203B avenue Daumesnil','75012','https://acceslibre.beta.gouv.fr/app/75-paris/a/librairie/erp/atout-livre-daumesnil/','address'),
 ('Rennes','Espace Ouest-France','38 rue du Pré Botté','35000','https://www.ouest-france.fr/bretagne/rennes-35000/espace-ouest-france/','address'),
 ('Rennes','Librairie Le Failler','8 rue Saint-Georges','35000','https://www.tourisme-rennes.com/sortir/librairie-le-failler/','place'),
 ('Trouville-sur-Mer','Librairie L’Usage du Papier','76 rue des Bains','14360','https://www.trouvillesurmer.org/commerces-et-services/lusage-du-papier/','address'),
 ('Cosne-Cours-sur-Loire','Librairie Évadez-vous','1 rue du 14 Juillet','58200','https://acceslibre.beta.gouv.fr/app/58-cosne-cours-sur-loire/a/librairie/erp/evadez-vous/','address'),
 ('Paimpont','Office de tourisme de Brocéliande','1 place du Roi Saint-Judicaël','35380','https://www.destination-broceliande.com/officedetourisme-broceliande/contact-broceliande-paimpont/','address'),
 ('Saint-Pol-de-Léon','Librairie Livres in Room','29 rue du Général Leclerc','29250','https://livresinroom.wordpress.com/a-propos-2/','address'),
 ('Aiguilles','Café-librairie Une petite histoire','3 place Jean Léa','05470','https://lequeyras.com/agenda/rencontre-avec-lautrice-berenice-pichat-aiguilles-fr-6882308/','address'),
 ('Lagny-sur-Marne','Librairie Rose-May','17 rue des Marchés','77400','https://www.librairie-rosemay.fr/','address'),
 ('Strasbourg','Librairie Oberlin','22 rue de la Division Leclerc','67000','https://www.oberlin.fr/page/contact','address'),
 ('Brest','Librairie Dialogues','3 square Monseigneur Roull','29200','https://www.tourismebretagne.com/preparer-mon-sejour/agenda/la-librairie-dialogues-brest-fr-5899462/','place'),
]
BE=[
 ('Bruxelles','Maison CFC','14 Place des Martyrs','1000','Bruxelles','https://www.maisoncfc.be/fr/pages/552-une-librairie-au-coeur-de-bruxelles'),
 ('Saint-Gilles','Maison poème',"30 Rue d'Ecosse",'1060','Saint-Gilles','https://maisonpoeme.be/a-propos/'),
 ('Bruxelles','Skull BD','336 Chaussée de Waterloo','1060','Saint-Gilles','https://www.skullbd.com/index.php/fr/infos'),
]
CH=[
 ('Genève','Maison Dufour','Rue de Contamines 9a','1206','https://www.maison-dufour.ch/contact.php'),
 ('Genève','Librairie du Boulevard','Rue de Carouge 34','1205','https://librairieduboulevard.ch/contact/'),
]
def get(url,params):
 time.sleep(.25)
 with urllib.request.urlopen(url+'?'+urllib.parse.urlencode(params),timeout=10) as f:return json.load(f)
def main():
 target=ROOT/'dedi27/cartographie/localities.json';doc=json.loads(target.read_text())
 catalogue=json.loads((ROOT/'dedi27/catalogue-public.json').read_text()); rows=catalogue['events']
 verified=doc['verifiedEvents'];old=dict(verified);proof=[]
 def apply(cc,town,venue,entry,query,source):
  # Same venue + town, exact current catalogue snapshot, no future dates guessed.
  matched=[r for r in rows if r['country']==cc and r['town']==town and norm(venue) in norm(r.get('venue','')) and r['id'] not in verified and r['date']<='2027-03-26']
  # Require the known address text for dense-city repeat venues, avoiding stale venue-name-only matches.
  expected={'Librairie Nouvel Équipage':'104 rue Alexandre Dumas','Librairie L’Atelier':'2 bis rue du Jourdain','Librairie Atout Livre':'203 bis avenue Daumesnil'}
  if venue in expected:matched=[r for r in matched if norm(expected[venue]) in norm(r.get('venue',''))]
  # Evidence plus a public venue field must agree; never replace existing proofs.
  for r in matched:
   verified[r['id']]={**entry,'country':cc,'area':r['area'],'town':town,'venue':r.get('venue',''),'date':r['date'],'description':r.get('description',''),'query':query,'evidence':source}
  return len(matched)
 for town,venue,street,postal,source,precision in FR:
  if not any(r['country']=='FR' and r['town']==town and norm(venue) in norm(r.get('venue','')) and r['id'] not in verified and r['date']<='2027-03-26' for r in rows):continue
  query=f'{street} {postal}'
  try:
   url='https://data.geopf.fr/geocodage/search'
   d=get(url,{'q':query,'limit':5})
   accepted=[]
   for f in d.get('features',[]):
    p=f['properties']; x=f['geometry']['coordinates'][::-1]
    if p.get('type')=='housenumber' and p.get('postcode')==postal and p.get('score',0)>=.85 and norm(p.get('name',''))==norm(street) and norm(p.get('city',''))==norm(town) and 41<=x[0]<=52 and -6<=x[1]<=10:
     accepted.append({'point':x,'precision':precision,'label':p['label'],'source':url,'score':p['score']})
   n=apply('FR',town,venue,accepted[0],query,source) if len(accepted)==1 else 0
   proof.append({'venue':venue,'query':query,'official':source,'result':accepted[0] if len(accepted)==1 else None,'added':n,'state':'match' if len(accepted)==1 else 'review'})
  except Exception as e:proof.append({'venue':venue,'state':'error','detail':type(e).__name__,'added':0})
 for town,venue,address,postal,municipality,source in BE:
  if not any(r['country']=='BE' and r['town']==town and norm(venue) in norm(r.get('venue','')) and r['id'] not in verified and r['date']<='2027-03-26' for r in rows):continue
  query=f'{address} {postal} {municipality}'
  try:
   url='https://geo.api.vlaanderen.be/geolocation/v4/Location'
   d=get(url,{'q':query,'c':5})
   accepted=[]
   for f in d.get('LocationResult',[]):
    if f.get('LocationType')=='urbis_huisnummer' and f.get('Zipcode')==postal and norm(f.get('FormattedAddress',''))==norm(query):
     x=[f['Location']['Lat_WGS84'],f['Location']['Lon_WGS84']]
     if 49<=x[0]<=52 and 2<=x[1]<=7:accepted.append({'point':x,'precision':'address','label':f['FormattedAddress'],'source':url,'referenceId':f['ID']})
   n=apply('BE',town,venue,accepted[0],query,source) if len(accepted)==1 else 0
   proof.append({'venue':venue,'query':query,'official':source,'result':accepted[0] if len(accepted)==1 else None,'added':n,'state':'match' if len(accepted)==1 else 'review'})
  except Exception as e:proof.append({'venue':venue,'state':'error','detail':type(e).__name__,'added':0})
 for town,venue,address,postal,source in CH:
  if not any(r['country']=='CH' and r['town']==town and norm(venue) in norm(r.get('venue','')) and r['id'] not in verified and r['date']<='2027-03-26' for r in rows):continue
  query=f'{address} {postal} {town}'
  try:
   url='https://api3.geo.admin.ch/rest/services/ech/SearchServer'
   d=get(url,{'searchText':query,'type':'locations','origins':'address','lang':'fr','sr':4326,'limit':5})
   accepted=[]
   for f in d.get('results',[]):
    a=f['attrs'];label=html.unescape(re.sub(r'<[^>]+>','',a.get('label','')))
    if a.get('origin')=='address' and norm(label)==norm(query):
     x=[a['lat'],a['lon']]
     if 45<=x[0]<=48 and 5<=x[1]<=11:accepted.append({'point':x,'precision':'address','label':label,'source':url})
   n=apply('CH',town,venue,accepted[0],query,source) if len(accepted)==1 else 0
   proof.append({'venue':venue,'query':query,'official':source,'result':accepted[0] if len(accepted)==1 else None,'added':n,'state':'match' if len(accepted)==1 else 'review'})
  except Exception as e:proof.append({'venue':venue,'state':'error','detail':type(e).__name__,'added':0})
 # Bondues: use a public official named complex point, not an assumed door.
 try:
  url='https://equipements.sports.gouv.fr/api/explore/v2.1/catalog/datasets/data-es/records/'
  query='Espace sportif Alain Poher, chemin saint Georges, 59910 Bondues'
  d=get(url,{'where':'search(inst_nom,"Poher") AND inst_cp="59910"','limit':30,'select':'inst_nom,inst_adresse,inst_cp,equip_nom,equip_coordonnees,equip_numero,inst_hs_bool'})
  matches=[r for r in d['results'] if norm(r['inst_nom'])==norm('Espace sportif Alain Poher') and norm(r['inst_adresse'])==norm('chemin saint Georges') and r['inst_cp']=='59910' and r['inst_hs_bool']=='Non']
  points=collections.Counter((r['equip_coordonnees']['lat'],r['equip_coordonnees']['lon']) for r in matches)
  point,count=points.most_common(1)[0]
  assert count>=3 and len(matches)==4
  b=next(r for r in rows if r['id']=='0a17538a-2f3a-4d11-b7a1-e32d228a91f2')
  assert b['town']=='Bondues' and 'Espace Poher' in b['venue']
  e={'point':list(point),'precision':'place','label':'Espace sportif Alain Poher, chemin Saint-Georges, Bondues (repère du complexe)','source':url,'referenceId':'I590900007','evidence':'https://www.salondulivrebondues.fr/plan-dacces-transports','query':query,'country':b['country'],'area':b['area'],'town':b['town'],'venue':b['venue'],'date':b['date'],'description':b.get('description','')}
  if b['id'] not in verified:verified[b['id']]=e;n=1
  else:n=0
  proof.append({'venue':'Espace Poher','official':e['evidence'],'state':'match','result':e,'added':n})
 except Exception as e:proof.append({'venue':'Espace Poher','state':'error','detail':type(e).__name__,'added':0})
 assert all(verified[k]==v for k,v in old.items())
 assert doc['catalogueAsOf']==catalogue['asOf']
 report={'before':len(old),'after':len(verified),'new':len(verified)-len(old),'venues':proof}
 (ROOT.parent/('AUDIT-LIEUX-'+time.strftime('%Y%m%d-%H%M%S')+'.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
 if len(verified)>len(old):target.write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':'))+'\n')
 print('before',len(old),'after',len(verified),'added',len(verified)-len(old))
 for x in proof:print(x['venue'],x['state'],x['added'],(x.get('result') or {}).get('label'))
if __name__=='__main__':main()
