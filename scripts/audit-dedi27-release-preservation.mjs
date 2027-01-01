import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {projectCatalogue} from './build-dedi27-catalogue-index.mjs';
import {audit} from './audit-public-diffusion.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const sameIds=(actual,expected)=>{assert.equal(actual.length,new Set(actual).size,'doublon');assert.deepEqual([...actual].sort(),[...expected].sort());};
const snapshot=read('docs/territoires/catalogue-public.json');
const map=read('docs/territoires/event-canonical-map.json');
const historical=read('docs/territoires/event-canonical-historical.json');
const full=read('dedi27/catalogue-public.json'),index=read('dedi27/catalogue-index.json');
const address=read('dedi27/adresses-publiques.json');
const date=full.today;
assert.equal(full.asOf,snapshot.capturedAt);
assert.deepEqual(index,projectCatalogue(full));
const due=snapshot.events.filter(e=>(e.end_date||e.start_date)>=date&&e.event_status!=='cancelled');
const past=snapshot.events.filter(e=>(e.end_date||e.start_date)<date);
sameIds(full.events.map(e=>e.id),due.map(e=>e.id));
sameIds(Object.keys(map),snapshot.events.map(e=>e.id));
sameIds(Object.keys(address.events),Object.keys(map));
for(const [id,path] of Object.entries(map)){assert.equal(address.events[id],'/'+path);assert(fs.existsSync(path));}
// Historical URLs have two explicit policies. The default retains the original
// noindex requirement. A data-preserving release may instead keep their exact
// published state: no content, robots or canonical change, and no sitemap entry.
// The caller supplies the last observed published commit; this is never inferred
// from the candidate itself. An unproven baseline or a changed byte fails.
const retainBase=process.env.DEDI27_HISTORICAL_PUBLISHED_BASE;
const historicalPaths=new Set(Object.values(historical));
assert.equal(historicalPaths.size,Object.keys(historical).length);
let preserved=0;
if(retainBase) {
 assert.match(retainBase,/^[0-9a-f]{40}$/);
 assert.equal(execFileSync('git',['rev-parse',retainBase+'^{commit}'],{encoding:'utf8'}).trim(),retainBase);
 const oldMap=JSON.parse(execFileSync('git',['show',retainBase+':docs/territoires/event-canonical-map.json'],{encoding:'utf8'}));
 const published=execFileSync('git',['ls-tree','-r','--name-only',retainBase,'evenement'],{encoding:'utf8'}).split('\n').filter(p=>/^evenement\/[^/]+\.html$/.test(p)&&p!=='evenement/index.html');
 const extras=published.filter(p=>!Object.values(oldMap).includes(p));
 assert.deepEqual([...historicalPaths].sort(),extras.sort(),'anciennes URL hors catalogue incomplètes');
}
for(const [id,path] of Object.entries(historical)){
 assert(!Object.hasOwn(map,id));assert(!Object.values(map).includes(path));
 assert(/^evenement\/[^/]+\.html$/.test(path)&&path!=='evenement/index.html');assert(fs.existsSync(path));
 assert(!fs.readFileSync('sitemap-evenements.xml','utf8').includes('<loc>https://dedicalivres.fr/'+path+'</loc>'),'ancienne URL ajoutée au sitemap');
 if(retainBase){assert(fs.readFileSync(path).equals(execFileSync('git',['show',retainBase+':'+path])),'ancienne URL modifiée');preserved++;}
 else assert(fs.readFileSync(path,'utf8').includes('noindex'));
}

const shards=fs.readdirSync('dedi27/donnees/fiches').filter(f=>f.endsWith('.json')).flatMap(f=>Object.entries(read('dedi27/donnees/fiches/'+f).events));
sameIds(shards.map(x=>x[0]),Object.keys(map));
const shardMap=new Map(shards);
for(const e of full.events)assert.deepEqual(shardMap.get(e.id),e);
const archives=fs.readdirSync('dedi27/donnees/archives').filter(f=>f.endsWith('.json')).flatMap(f=>read('dedi27/donnees/archives/'+f).events);
sameIds(archives.map(e=>e.id),past.map(e=>e.id));
for(const e of due){
 const html=fs.readFileSync(map[e.id],'utf8');
 const ev=[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(x=>JSON.parse(x[1])).find(x=>x['@type']==='Event');
 assert(ev,'Event JSON-LD absent '+e.id);assert.equal(ev.startDate.slice(0,10),e.start_date);assert.equal(ev.url,'https://dedicalivres.fr/'+map[e.id]);
}
const classic=fs.readFileSync('agenda-classique.html','utf8');
assert(classic.includes('name="robots" content="noindex,follow"'));
const previews={};
for(const [page,key] of [['agenda-classique.html','home'],['salons-du-livre.html','salons'],['dedicaces.html','dedicaces']]){
 const s=fs.readFileSync(page,'utf8');const block=s.match(new RegExp('<!-- STATIC-EVENT-PREVIEW:'+key+':START -->([\\s\\S]*?)<!-- STATIC-EVENT-PREVIEW:'+key+':END -->'));assert(block);
 previews[page]=[...block[1].matchAll(/data-event-id="([^"]+)"/g)].map(m=>m[1]);
}
const verified=audit({events:snapshot.events,map,sitemap:fs.readFileSync('sitemap-evenements.xml','utf8'),previews,day:date});
assert(verified.ok);
console.log(JSON.stringify({...verified,archive:archives.length,shards:shards.length,legacyHistorical:Object.keys(historical).length,historicalPolicy:retainBase?'published-state-preserved':'noindex',historicalPreserved:preserved,futureJsonLd:due.length,indexExact:true},null,2));
