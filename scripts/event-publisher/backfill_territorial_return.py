import sys,json,hashlib,re,collections
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"scripts/event-publisher"))
from territorial_return import targets,target_for,nav,patch_page,BLOCK,MARKER,PROTECTED
from datetime import date
reference="2027-01-02"
data=json.loads((ROOT/"docs/territoires/catalogue-public.json").read_text())["events"]
mapping=json.loads((ROOT/"docs/territoires/event-canonical-map.json").read_text())
selected=[e for e in data if e["validated"] is True and e["rejected"] is False and (e.get("end_date") or e.get("start_date") or "")>=reference]
fields=["id","country_code","region","start_date","end_date","registration_force_status"]
finger=hashlib.md5(chr(30).join(chr(31).join(str(e.get(k) or "") for k in fields) for e in sorted(selected,key=lambda e:e["id"])).encode()).hexdigest()
assert len(data)==1656 and len(mapping)==1656 and len(selected)==694 and finger=="65c453ceda0f3940798be4e4da507fcf"
assert len({e["id"] for e in selected})==len(selected) and not ({e["id"] for e in selected}&PROTECTED)
d=targets(ROOT);manifest=[];coverage=collections.Counter();fallbacks=[];samples={}
sha=lambda x:hashlib.sha256(x.encode("utf-8")).hexdigest()
for e in selected:
 p=mapping[e["id"]];assert re.fullmatch(r"evenement/[^/]+\.html",p)
 path=ROOT/p;before=path.read_text(encoding="utf-8")
 assert '<link rel="canonical" href="https://dedicalivres.fr/'+p+'">' in before
 target=target_for(d,e["country_code"],e["region"]);assert target
 block=nav(target);after=patch_page(before,e["id"],block)
 assert after.count(MARKER)==1 and patch_page(after,e["id"],block)==after
 assert BLOCK.sub("",after)==(BLOCK.sub("",before) if MARKER in before else before)
 if target==d.get((e["country_code"],"")):fallbacks.append(e["id"])
 coverage[target[0]]+=1;samples.setdefault(target[0],p)
 manifest.append({"id":e["id"],"path":p,"target":target[1],"before":sha(before),"after":sha(after)})
 if after!=before:path.write_text(after,encoding="utf-8")
print(json.dumps({"count":len(manifest),"region":len(manifest)-len(fallbacks),"country":len(fallbacks),"coverage":coverage,"future_fingerprint":finger,"samples":samples},ensure_ascii=False))
Path(sys.argv[1]).write_text(json.dumps({"schema":1,"base":"1aa6496e44fdeadcd3987cb1e979816b5917556b","reference":reference,"future_fingerprint":finger,"files":manifest},ensure_ascii=False,indent=2))
