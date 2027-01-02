#!/usr/bin/env python3
"""Regenerate DEDI27 private candidate projection from validated public source only."""
import datetime as dt, json, re, urllib.parse, urllib.request, collections, hashlib
from pathlib import Path
from zoneinfo import ZoneInfo
ROOT=Path(__file__).resolve().parents[2]
def read(p):return json.loads(Path(p).read_text())
def dump(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2,sort_keys=True)+'\n')
def public_rows():
    c=(ROOT/'config.js').read_text()
    url=re.search(r'supabaseUrl:\s*["\']([^"\']+)',c)[1]
    key=re.search(r'supabaseAnonKey:\s*["\']([^"\']+)',c)[1]
    assert url=='https://pwyetrqyiaxpzjrafpvb.supabase.co'
    fields='id,title,type,region,city,country_code,start_date,end_date,description,lat,lng,validated,rejected,registration_enabled,registration_open_date,registration_deadline,registration_force_status,website'
    out=[];cursor=None;seen=set()
    for _ in range(100):
        p={'select':fields,'validated':'eq.true','rejected':'eq.false','order':'id.asc','limit':'500'}
        if cursor:p['id']='gt.'+cursor
        req=urllib.request.Request(url+'/rest/v1/events?'+urllib.parse.urlencode(p),headers={'apikey':key})
        with urllib.request.urlopen(req,timeout=25) as f: rows=json.load(f)
        if not rows:return out
        for r in rows:
            assert r['validated'] is True and r['rejected'] is False and r['id'] not in seen
            seen.add(r['id']);out.append(r)
        cursor=rows[-1]['id']
    raise RuntimeError('pagination incomplete')
def status_manifest(root):
    p=root/'scripts/event-publisher/verified-event-status.json'
    if not p.is_file():return {}
    d=read(p)
    if d.get('version')!=1 or not isinstance(d.get('events'),dict):raise ValueError('manifeste statut invalide')
    return d['events']
def apply_verified_status(x,old,proofs,canonical):
    i=x['id']
    if i in proofs:
        p=proofs[i]
        if not (isinstance(p,dict) and p.get('status')=='EventCancelled' and p.get('title')==x['title']
            and x['title'].startswith('Annulé :') and p.get('city')==x['town']
            and p.get('date_start')==x['date'] and p.get('date_end')==x['end']
            and p.get('canonical')==canonical and isinstance(canonical,str) and re.fullmatch(r'evenement/[a-z0-9-]+\.html',canonical)
            and isinstance(p.get('description_evidence'),list) and p['description_evidence']
            and all(isinstance(t,str) and t and t in x.get('description','') for t in p['description_evidence'])
            and isinstance(p.get('source'),str) and p['source'].startswith('https://')):
            raise ValueError('preuve statut à requalifier '+i)
        x['eventStatus']='cancelled'
    elif 'eventStatus' in old:
        if old['eventStatus'] not in ('scheduled','rescheduled','postponed') or not all(old.get(k)==x.get(k) for k in ('title','town','date','end','description')):
            raise ValueError('statut à requalifier '+i)
        x['eventStatus']=old['eventStatus']
    if x.get('eventStatus') in ('cancelled','postponed'):
        x['registration']=False
        x.pop('registrationOpen',None);x.pop('registrationEnd',None)
    return x

def project(r,old,day,proofs=None,canonical=None):
    i=r['id']
    x={'id':i,'title':r['title'],'type':r['type'],'area':r['region'] or '','country':r['country_code'],'town':r['city'] or '','date':r['start_date'],'end':r['end_date'] or r['start_date'],'registration':r['registration_enabled'] is True and r['registration_force_status'] not in ('annule','cloture','complet','closed','cancelled')}
    if r['description']:x['description']=r['description']
    if x['registration']:
        for k,v in [('registration_deadline','registrationEnd'),('registration_open_date','registrationOpen')]:
            if r[k]:x[v]=r[k]
    if isinstance(r['lat'],(int,float)) and isinstance(r['lng'],(int,float)) and abs(r['lat'])<=90 and abs(r['lng'])<=180:x['point']=[r['lat'],r['lng']]
    if all(x[k]==old.get(k) for k in ('date','end','town')):
        for k in ('time','venue','practical'):
            if old.get(k):x[k]=old[k]
    if x['end']>=day:
        d=r['description'] or ''
        places=list(dict.fromkeys(m.strip() for m in re.findall(r'(?im)^Lieu\s*:\s*([^\r\n]+)',d) if 3<=len(m.strip())<=250))
        if not x.get('venue') and len(places)==1:x['venue']=places[0]
        times=list(dict.fromkeys(re.findall(r'(?im)^Horaire annoncé\s*:\s*([0-2]\d:[0-5]\d)\s*$',d)))
        if not x.get('time') and len(times)==1 and int(times[0][:2])<24:x['time']=times[0]
    return apply_verified_status(x,old,proofs or {},canonical)
def fingerprint(rows):return hashlib.sha256(json.dumps(rows,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()).hexdigest()
def main():
    day=dt.datetime.now(ZoneInfo('Europe/Paris')).date().isoformat()
    raw=public_rows();snapshot=read(ROOT/'docs/territoires/catalogue-public.json')
    mapping=read(ROOT/'docs/territoires/event-canonical-map.json')
    status_proofs=status_manifest(ROOT)
    by={r['id']:r for r in raw}; sr={r['id']:r for r in snapshot['events']}
    assert set(by)==set(mapping)==set(sr)
    for i,r in by.items():
        assert all(r[k]==sr[i][k] for k in sr[i] if k in r)
    d=ROOT/'dedi27';old={}
    for p in (d/'donnees/fiches').glob('*.json'):old.update(read(p)['events'])
    projected={i:project(r,old.get(i,{}),day,status_proofs,mapping[i]) for i,r in by.items()}
    future=sorted((r for r in projected.values() if r['end']>=day),key=lambda r:(r['date'],r['id']))
    past=sorted((r for r in projected.values() if r['end']<day),key=lambda r:(r['date'],r['id']),reverse=True)
    cat=read(d/'catalogue-public.json');cat.update(asOf=snapshot['capturedAt'],today=day,**{'from':day},events=future);dump(d/'catalogue-public.json',cat)
    folder=d/'donnees/fiches'
    for prefix in sorted({i[:2] for i in projected}|{p.stem for p in folder.glob('*.json')}):
        dump(folder/(prefix+'.json'),{'schema':'dedi27.fiches/1','events':{i:x for i,x in projected.items() if i.startswith(prefix)}})
    folder=d/'donnees/archives'
    for month in sorted({x['date'][:7] for x in past}|{p.name[:7] for p in folder.glob('*.json')}):
        matches=[x for x in past if x['date'].startswith(month)]
        offsets={int(p.stem.split('-')[-1]) for p in folder.glob(month+'-*.json')}|set(range(0,max(1,len(matches)),60))
        for offset in sorted(offsets):dump(folder/f'{month}-{offset}.json',{'schema':'dedi27.archives/1','period':month,'events':matches[offset:offset+60],'next':offset+60 if offset+60<len(matches) else None})
    folder=d/'donnees/profils'
    for slug in sorted({p.stem.rsplit('-',1)[0] for p in folder.glob('*.json')}):
        previous=set()
        for suffix in ('avenir','passes'):
            p=folder/f'{slug}-{suffix}.json'
            if p.exists():previous|={e['id'] for e in read(p)['events']}
        for suffix in ('avenir','passes'):
            p=folder/f'{slug}-{suffix}.json'
            if p.exists():
                doc=read(p);doc['events']=sorted((projected[i] for i in previous if i in projected and (projected[i]['end']>=day)==(suffix=='avenir')),key=lambda r:r['date']);dump(p,doc)
    address=read(d/'adresses-publiques.json');address['events']={i:'/'+path for i,path in mapping.items()};dump(d/'adresses-publiques.json',address)
    assert raw==public_rows(), 'source changed during projection'
    print(json.dumps({'public':len(raw),'future':len(future),'past':len(past),'venues':sum(bool(x.get('venue')) for x in future),'hours':sum(bool(x.get('time')) for x in future),'projection_fingerprint':fingerprint(raw)}))
if __name__=='__main__':main()
