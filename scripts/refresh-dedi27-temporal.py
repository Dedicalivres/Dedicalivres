"""DEDI27 rotation temporelle hors réseau, sans modification métier.
Le mode publication sélectionnée est séparé et doit fournir une nouvelle preuve.
"""
import argparse, datetime as dt, json, pathlib, re, subprocess
from collections import defaultdict
def read(p): return json.loads(p.read_text())
def encode(v): return (json.dumps(v,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode()
def load(root):
    d=root/'dedi27'
    snap=read(root/'docs/territoires/catalogue-public.json')
    mapping=read(root/'docs/territoires/event-canonical-map.json')
    source={e['id']:e for e in snap['events']}
    if len(source)!=len(snap['events']) or set(source)!=set(mapping): raise ValueError('snapshot public incomplet')
    shards={}
    for p in (d/'donnees/fiches').glob('*.json'):
        for i,e in read(p)['events'].items():
            if i in shards or i!=e['id']:raise ValueError('doublon ou ID de fiche incohérent')
            shards[i]=e
    if set(shards)!=set(source):raise ValueError('nouvelle publication ou retrait : preuve sélectionnée requise')
    for i,e in shards.items():
        r=source[i]
        expected=(r['title'],r['type'],r['country_code'],r['region'] or '',r['city'] or '',r['start_date'],r['end_date'] or r['start_date'])
        if tuple(e[k] for k in ('title','type','country','area','town','date','end'))!=expected:
            raise ValueError('divergence métier : '+i)
    return d,snap,mapping,shards
def plan(root,day):
    d,snapshot,mapping,all_events=load(root)
    cat=read(d/'catalogue-public.json')
    if day<cat['today']:raise ValueError('retour temporel interdit')
    if day>=cat['before']:raise ValueError('horizon dépassé : qualification explicite nécessaire')
    future=sorted((e for e in all_events.values() if e['end']>=day),key=lambda e:(e['date'],e['id']))
    past=sorted((e for e in all_events.values() if e['end']<day),key=lambda e:(e['date'],e['id']),reverse=True)
    if {e['id'] for e in future}|{e['id'] for e in past}!=set(all_events):raise ValueError('perte de données')
    cat.update(today=day,**{'from':day},events=future)
    # The compact reader is defined by the JS projector; use it for byte-exact
    # serialization as well as schema validation (Python and JS encode floats differently).
    full_bytes=encode(cat)
    index_bytes=subprocess.run(
        ['node','--input-type=module','-e',
         'import fs from "node:fs"; import {pathToFileURL} from "node:url"; '
         'const {projectCatalogue}=await import(pathToFileURL(process.argv[2]).href); '
         'process.stdout.write(JSON.stringify(projectCatalogue(JSON.parse(fs.readFileSync(0,"utf8"))))+"\\n");',
         'projection-only', str(root.resolve()/'scripts/build-dedi27-catalogue-index.mjs')],
        input=full_bytes,stdout=subprocess.PIPE,check=True).stdout
    # Reuse the existing payload and schemas; do not modify any full detail shard.
    planned={d/'catalogue-public.json':full_bytes,d/'catalogue-index.json':index_bytes}
    af=d/'donnees/archives'
    by_month=defaultdict(list)
    for e in past:by_month[e['date'][:7]].append(e)
    offsets=defaultdict(set)
    for p in af.glob('*.json'):
        if not re.fullmatch(r'\d{4}-\d{2}-\d+\.json',p.name):raise ValueError('archive inattendue')
        offsets[p.name[:7]].add(int(p.stem.rsplit('-',1)[1]))
    for month in set(by_month)|set(offsets):
        rows=by_month[month]
        for offset in offsets[month]|set(range(0,max(1,len(rows)),60)):
            planned[af/f'{month}-{offset}.json']=encode({'schema':'dedi27.archives/1','period':month,'events':rows[offset:offset+60],'next':offset+60 if offset+60<len(rows) else None})
    pf=d/'donnees/profils'
    for slug in sorted({p.stem.rsplit('-',1)[0] for p in pf.glob('*.json')}):
        old={}; docs={}
        for suffix in ('avenir','passes'):
            p=pf/f'{slug}-{suffix}.json'
            if not p.exists(): raise ValueError('profil incomplet : '+slug)
            docs[suffix]=read(p)
            for e in docs[suffix]['events']:
                if e['id'] in old or e['id'] not in all_events:raise ValueError('présence incohérente : '+slug)
                # Retain exact profile card, including verification flag. Never synthesize a proof.
                old[e['id']]=e
        for suffix in ('avenir','passes'):
            doc=docs[suffix]
            doc['events']=sorted((e for e in old.values() if (e['end']>=day)==(suffix=='avenir')),key=lambda e:e['date'],reverse=suffix=='passes')
            planned[pf/f'{slug}-{suffix}.json']=encode(doc)
        if sum(len(x['events']) for x in docs.values())!=len(old):raise ValueError('présence perdue')
    # Only update altered data; compare semantically to preserve byte-identical old files.
    changes={}
    for p,b in planned.items():
        if not p.exists() or (p==d/'catalogue-index.json' and p.read_bytes()!=b) or read(p)!=json.loads(b):
            changes[p]=b
    return changes,{'future':len(future),'past':len(past),'total':len(all_events),'date':day,'files':len(changes),'new_files':sum(not p.exists() for p in changes)}
def apply(root,day):
    changes,report=plan(root,day)
    for p,b in changes.items():p.write_bytes(b)
    if plan(root,day)[0]:raise ValueError('projection non idempotente')
    return report
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=pathlib.Path,default=pathlib.Path.cwd());p.add_argument('--day',required=True,type=dt.date.fromisoformat);p.add_argument('--apply',action='store_true'); a=p.parse_args()
    print(json.dumps(apply(a.root,a.day.isoformat()) if a.apply else plan(a.root,a.day.isoformat())[1],ensure_ascii=False))
