import fs from 'node:fs';
import assert from 'node:assert/strict';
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
for(const [id,path] of Object.entries(historical)){assert(!Object.hasOwn(map,id));assert(fs.existsSync(path));assert(fs.readFileSync(path,'utf8').includes('noindex'));}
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
console.log(JSON.stringify({...verified,archive:archives.length,shards:shards.length,legacyHistorical:Object.keys(historical).length,futureJsonLd:due.length,indexExact:true},null,2));
