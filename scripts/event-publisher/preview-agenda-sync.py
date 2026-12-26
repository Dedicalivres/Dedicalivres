#!/usr/bin/env python3
"""Public catalogue sync candidate. Run only on a disposable checkout, never writes Supabase."""
import datetime as dt
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location('generator', HERE/'generate-events.py')
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)
BASE = 'https://dedicalivres.fr'
FIELDS = 'id,title,type,country_code,region,city,start_date,end_date,validated,rejected,registration_force_status,website'.split(',')
SNAP = ROOT/'docs/territoires/catalogue-public.json'
MAP = ROOT/'docs/territoires/event-canonical-map.json'
HASH = ROOT/'docs/territoires/public-page-source-hashes.json'
NS = {'s':'http://www.sitemaps.org/schemas/sitemap/0.9'}
def read(path): return json.loads(path.read_text())
def dump(path, obj): path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n')
def digest(row): return hashlib.sha256(json.dumps(row, ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def rows_by_id(rows):
    if any(r.get('validated') is not True or r.get('rejected') is not False or not re.fullmatch(r'[0-9a-f-]{36}',r.get('id','')) for r in rows):
        raise ValueError('Non-public or invalid record: stop')
    result={r['id']:r for r in rows}
    if not result or len(result)!=len(rows): raise ValueError('Empty or duplicate catalogue: stop')
    return result
def guard(old, current, previous_hashes, hashes):
    removed=set(old)-set(current)
    changed={i for i in old.keys() & current.keys() if old[i]!=current[i]}
    changed |= {i for i in previous_hashes.keys() & hashes.keys() if previous_hashes[i]!=hashes[i]}
    if removed or changed:
        raise ValueError(f'Human review required: {len(removed)} removals, {len(changed)} edits; no deployment. IDs={sorted(removed|changed)}')
    return set(current)-set(old)
def credentials():
    c=(ROOT/'config.js').read_text()
    url=re.search(r'supabaseUrl:\s*["\']([^"\']+)',c)[1]
    key=re.search(r'supabaseAnonKey:\s*["\']([^"\']+)',c)[1]
    if url!='https://pwyetrqyiaxpzjrafpvb.supabase.co': raise ValueError('Unexpected public origin')
    return url,key
def material_markup(text):
    text=re.sub(r'data-as-of="[^"]+"','data-as-of=""',text)
    text=re.sub(r'"dateModified"\s*:\s*"[^"]+"','"dateModified":""',text)
    return re.sub(r'Dernière actualisation de ce catalogue : <time[^>]*>.*?</time> \(capture publique à [^)]*\)', 'CATALOGUE_CAPTURE',text)
def preserve_unchanged_territories(before):
    sitemap=ROOT/'sitemap.xml'
    xml=sitemap.read_text()
    for path,old in before.items():
        if not path.exists(): continue
        new=path.read_text()
        if old!=new and material_markup(old)==material_markup(new):
            path.write_text(old)
            can=re.search(r'<link rel="canonical" href="([^"]+)"',old)
            last=re.search(r'"dateModified"\s*:\s*"([^"]+)"',old)
            if can and last:
                pattern=r'(<url>\s*<loc>'+re.escape(can[1])+r'</loc>\s*<lastmod>)[^<]+(</lastmod>)'
                xml,count=re.subn(pattern,lambda m:m[1]+last[1]+m[2],xml)
                if count!=1: raise ValueError('Missing canonical sitemap entry')
    sitemap.write_text(xml)
def main():
    report=Path(os.environ['AGENDA_REPORT']).resolve()
    day=dt.datetime.now(ZoneInfo('Europe/Paris')).date()
    os.environ['PUBLICATION_REFERENCE_DATE']=day.isoformat()
    url,key=credentials()
    raw=rows_by_id(gen.charger_evenements_publics(url,key))
    if set(raw)&gen.excluded_ids(): raise ValueError('Retired test in catalogue')
    current={i:{f:r[f] for f in FIELDS} for i,r in raw.items()}
    snapshot=read(SNAP)
    old=rows_by_id(snapshot['events'])
    mapping=read(MAP)
    if set(mapping)!=set(old) or len(set(mapping.values()))!=len(mapping):
        raise ValueError('Published map and snapshot disagree')
    for i,p in mapping.items():
        if not re.fullmatch(r'evenement/[a-z0-9-]+\.html',p) or p=='evenement/index.html':
            raise ValueError('Invalid canonical path')
        page=(ROOT/p).read_text()
        if f'data-event-id="{i}"' not in page or re.findall(r'<link rel="canonical" href="([^"]+)">',page)!=[BASE+'/'+p]:
            raise ValueError('Published identity disagrees')
    hashes={i:digest(r) for i,r in raw.items()}
    prev=read(HASH) if HASH.exists() else {}
    if set(prev)-set(old): raise ValueError('Invalid previous fingerprint index')
    new=guard(old,current,prev,hashes)
    if len(new)>250: raise ValueError('Unexpectedly large batch: review needed')
    events=[gen.normaliser_evenement_public(r) for r in raw.values()]
    # Preserve historical duplicates already public, but reject every new collision.
    groups={}
    for e in events:
        k=gen.cle_doublon_exact(e)
        if k: groups.setdefault(k,set()).add(e['id'])
    if any(len(ids)>1 and ids & new for ids in groups.values()):
        raise ValueError('New exact duplicate: human review required')
    for e in events:
        if e['id'] in mapping: e['_slug_override']=Path(mapping[e['id']]).stem
    gen.attribuer_slugs(events)
    newpaths=set()
    for e in sorted(events,key=lambda e:e['id']):
        if e['id'] not in new: continue
        p=f'evenement/{e["_slug"]}.html'
        if (ROOT/p).exists(): raise ValueError('New URL collides with existing file')
        data=gen.page_event(e,BASE)
        if f'data-event-id="{e["id"]}"' not in data or f'<link rel="canonical" href="{BASE}/{p}">' not in data:
            raise ValueError('Generated identity invalid')
        (ROOT/p).write_text(data)
        mapping[e['id']]=p
        newpaths.add(p)
    prior=(ROOT/'sitemap-evenements.xml').read_text()
    tree=ET.fromstring(prior)
    old_dates={e.findtext('s:loc',namespaces=NS):e.findtext('s:lastmod',namespaces=NS) for e in tree.findall('s:url',NS)}
    if set(old_dates)!={BASE+'/'+p for p in set(mapping.values())-newpaths}|{BASE+'/evenement/index.html'}:
        raise ValueError('Previous public sitemap and map disagree')
    events.sort(key=lambda e:(e['date_debut'] or '9999',e['id']))
    for e in events:
        e['derniere_maj']=old_dates.get(BASE+'/'+mapping[e['id']]) or day.isoformat()
    index=gen.page_index(events,BASE,day)
    indexpath=ROOT/'evenement/index.html'
    index_changed=indexpath.read_text()!=index
    indexpath.write_text(index)
    sitemap=gen.sitemap(events,BASE,day)
    if not index_changed:
        sitemap=sitemap.replace(f'<lastmod>{day.isoformat()}</lastmod>',f'<lastmod>{old_dates[BASE+"/evenement/index.html"]}</lastmod>',1)
    (ROOT/'sitemap-evenements.xml').write_text(sitemap)
    dump(MAP,mapping)
    snapshot['events']=list(current.values())
    if new: snapshot['capturedAt']=dt.datetime.now(dt.timezone.utc).isoformat()
    dump(SNAP,snapshot)
    dump(HASH,hashes)
    before={p:p.read_text() for p in ROOT.glob('evenements-litteraires*.html')}
    for script in ('build-event-canonical-client.mjs','build-territorial-pages.mjs','build-static-agenda-previews.mjs'):
        subprocess.run(['node','scripts/'+script],cwd=ROOT,check=True,stdout=subprocess.DEVNULL)
    preserve_unchanged_territories(before)
    for script in ('test-audit-public-diffusion.mjs','test-event-canonical-client.mjs','test-event-legacy-compat.mjs','test-public-event-canonical-links.mjs','test-static-agenda-previews.mjs','test-territorial-pages.mjs','audit-public-diffusion.mjs'):
        args=['node','scripts/'+script]
        if script=='audit-public-diffusion.mjs':args.append(str(SNAP))
        subprocess.run(args,cwd=ROOT,check=True)
    again=rows_by_id(gen.charger_evenements_publics(url,key))
    if raw!=again: raise ValueError('Catalogue changed during generation; retry another run')
    status=subprocess.check_output(['git','status','--porcelain','--untracked-files=all'],cwd=ROOT,text=True).splitlines()
    if any(line.startswith(' D') for line in status):raise ValueError('Unexpected deletion')
    allowed={'index.html','salons-du-livre.html','dedicaces.html','evenement/index.html','sitemap.xml','sitemap-evenements.xml','event-canonical.js','docs/territoires/catalogue-public.json','docs/territoires/event-canonical-map.json','docs/territoires/audit.json','docs/territoires/public-page-source-hashes.json'}
    changes={line[3:] for line in status}
    unexpected={p for p in changes if p not in allowed and p not in newpaths and not re.fullmatch(r'evenements-litteraires[a-z0-9-]*\.html',p)}
    if unexpected: raise ValueError('Out of scope: '+str(sorted(unexpected)))
    if len(changes)>250: raise ValueError('Too many files for deployment verification')
    summary={'status':'preview_pass','public_events':len(raw),'new_event_pages':len(new),'existing_event_pages_preserved':len(old),'changed_files':sorted(changes),'date':day.isoformat(),'source_fingerprint':digest(hashes),'base':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()}
    dump(report,summary)
    print(json.dumps({k:v for k,v in summary.items() if k!='changed_files'},ensure_ascii=False))
if __name__=='__main__':
    try:
        if sys.argv[1:]==['--verify-source']:
            url,key=credentials()
            raw=rows_by_id(gen.charger_evenements_publics(url,key))
            if digest({i:digest(r) for i,r in raw.items()})!=read(Path(os.environ['AGENDA_REPORT']))['source_fingerprint']:
                raise ValueError('Public catalogue changed: stop before push')
            print('PASS fresh public source')
        else: main()
    except Exception as exc:
        dump(Path(os.environ['AGENDA_REPORT']),{'status':'blocked','reason':str(exc)[:4000]})
        raise
