import assert from 'node:assert/strict';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {assertBase,plan,verify,supplement,checkedPlan} from './project-dedi27-targeted.mjs';
import {renderEvent} from './author-static-page.mjs';
import {FIELDS} from './publication-source-reader.mjs';
import {hash} from './targeted-source-isolation.mjs';

const catalog='docs/territoires/catalogue-public.json', canonical='docs/territoires/event-canonical-map.json';
const geo='dedi27/cartographie/localities.json', live='dedi27/catalogue-public.json';
const paths=['index.html',catalog,canonical,'docs/territoires/event-canonical-historical.json',
  'scripts/event-publisher/legacy-enriched-events.json','scripts/event-publisher/verified-event-status.json','dedi27/donnees',geo,live,
  'dedi27/catalogue-index.json','dedi27/adresses-publiques.json','auteurs/*/index.html'];
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
assert.equal(git('status','--porcelain','--',...paths),'','Données de départ modifiées');
const base=new Map(git('ls-files','--',...paths).trim().split('\n').map(p=>[p,fs.readFileSync(p)]));
const json=(m,p)=>JSON.parse(m.get(p));
const pages=new Map([...base].filter(([p])=>p.startsWith('auteurs/')).map(([p,b])=>[p,b.toString()]));
const authors=[...pages.keys()].map(p=>({author:{slug:p.split('/')[1],validated:true,published:true,merged_into:null},events:[]}));
const shards=m=>new Map([...m].filter(([p])=>p.startsWith('dedi27/donnees/fiches/')).flatMap(([p])=>Object.entries(json(m,p).events)));
assertBase(base,'HEAD');
const tampered=new Map(base);tampered.set(geo,Buffer.from('{}'));
assert.throws(()=>assertBase(tampered,'HEAD'),/base altérée/);
const original=shards(base);
assert.equal(original.size,Object.keys(json(base,canonical)).length);
assert.deepEqual([...original.keys()].sort(),Object.keys(json(base,canonical)).sort());
const day=json(base,live).today;
const stamp=(delta)=>new Date(Date.parse(json(base,live).asOf)+delta*1000).toISOString();
const relativeDay=(delta)=>new Date(Date.parse(day+'T00:00:00Z')+delta*86400000).toISOString().slice(0,10);
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', job='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const row={id,title:'Rencontre FICTIVE hors ligne',type:'Autre',country_code:'FR',region:'Bretagne',city:'Rennes',
  start_date:relativeDay(1),end_date:null,validated:true,rejected:false,registration_force_status:null,website:null};
const map={...json(base,canonical),[id]:'evenement/rencontre-fictive-'+id+'.html'};
const authorPath=[...pages.keys()][0];
async function fixture(initial,reason,event,stamp){
  const snapshot=json(initial,catalog);
  snapshot.capturedAt=stamp;
  snapshot.events=snapshot.events.filter(e=>e.id!==id).concat(event);
  const source={...event,description:'Lieu : Salle fictive\nHoraire annoncé : 16:00',image_url:null};
  assert.deepEqual(Object.keys(source).sort(),FIELDS.split(',').sort());
  const third=snapshot.events[0];
  const proof={selected:[{id:job,event_id:id,reason}],deferred:{[third.id]:{job_id:'pending'}},
    source:[source,{...third,title:'Modification tierce en attente'}],author_source:structuredClone(authors)};
  const link={...source};
  for(const k of ['website','description','registration_force_status'])delete link[k];
  proof.author_source[0].events.push(link);
  const generated=new Map(pages);
  const period=event.start_date<day?'past':'upcoming';
  const section='<div id="author-events-'+period+'" class="events-grid">';
  const previous=initial.get(authorPath).toString();
  const card=renderEvent(link,'/'+map[id]);
  const empty='<article class="empty-state"><p>Aucun événement '+(period==='past'?'passé':'à venir')+' indiqué.</p></article>';
  const updated=previous.includes('data-event-id="'+id+'"')
    ? previous.replace(new RegExp('<article class="event-card" data-event-id="'+id+'">[\\s\\S]*?</article>'),()=>card)
    : previous.replace(section+empty,section).replace(section,()=>section+card);
  generated.set(authorPath,updated);
  const details=await supplement(proof,async (selected,fields)=>{
    assert.equal(selected,id);
    const fresh={...source,lat:null,lng:null,registration_enabled:false,registration_open_date:null,registration_deadline:null};
    assert.deepEqual(Object.keys(fresh).sort(),fields.sort());
    return [fresh];
  });
  return {base:initial,snapshot,mapping:map,day,proof,details,pages:generated};
}
function run(input){
  const changes=plan(input), manifest=verify(input,changes);
  const next=new Map([...input.base,...changes]);
  next.set(authorPath,Buffer.from(input.pages.get(authorPath)));
  next.set(catalog,Buffer.from(JSON.stringify(input.snapshot)));
  next.set(canonical,Buffer.from(JSON.stringify(input.mapping)));
  const result=shards(next);
  assert.equal(result.size,original.size+1);
  for(const [key,e] of original)assert.deepEqual(result.get(key),e);
  assert.equal(result.get(id).title,input.snapshot.events.at(-1).title);
  assert.equal(result.get(id).time,'16:00');
  assert.equal(result.get(id).point,undefined);
  assert.equal(json(next,geo).catalogueAsOf,input.snapshot.capturedAt);
  assert.equal(json(next,'dedi27/adresses-publiques.json').events[id],'/'+map[id]);
  const archived=[...next.keys()].filter(p=>p.startsWith('dedi27/donnees/archives/')).flatMap(p=>json(next,p).events);
  const all=[...json(next,live).events,...archived];
  assert.equal(all.length,original.size+1);
  assert.deepEqual(new Map(all.map(e=>[e.id,e])),result);
  console.log(input.proof.selected[0].reason,all.length,`dont ${original.size} objets identiques`,Object.keys(manifest));
  return {next,changes};
}
const add=await fixture(base,'validation',row,stamp(1));
const {next,changes}=run(add);
const edit=await fixture(next,'edit',{...row,title:'Correction FICTIVE',start_date:relativeDay(1)},stamp(2));
run(edit);
const past=await fixture(base,'validation',{...row,start_date:relativeDay(-28)},stamp(3));
const archived=run(past);
assert.ok([...archived.changes.keys()].some(p=>p.includes('/archives/2026-12-')));
const alteredPages=new Map(add.pages);
alteredPages.set(authorPath,alteredPages.get(authorPath).replace('<main','<!-- altération --><main'));
assert.throws(()=>plan({...add,pages:alteredPages}),/profil éditorial/);
const off=new Map(base);off.set('index.html',Buffer.from('<html lang="fr">'));
assert.throws(()=>plan({...add,base:off}),/inactive/);
const profile=[...changes.keys()].find(p=>p.includes('/profils/'));
assert.equal(json(next,profile).events.find(e=>e.id===id).presenceVerified,false);
for(const p of [geo,profile,live,[...changes.keys()].find(p=>p.includes('/fiches/'))]){
  const altered=new Map(changes);
  altered.set(p,Buffer.concat([changes.get(p),Buffer.from(' ')]));
  assert.throws(()=>verify(add,altered),/octets différents/);
}
const missing=new Map(changes);missing.delete(geo);
assert.throws(()=>verify(add,missing),/périmètre/);
assert.throws(()=>verify(add,new Map([...changes,['dedi27/non-autorise.json',Buffer.alloc(0)]])),/périmètre/);
const bad=structuredClone(add.snapshot);bad.events[0].title='tiers';
assert.throws(()=>plan({...add,snapshot:bad}),/tierce/);
assert.throws(()=>plan({...add,details:null}),/supplémentaire/);
assert.throws(()=>plan({...add,details:{...add.details,isolation:'faux'}}),/incohérente/);
assert.throws(()=>plan({...add,pages}),/présence/);
const raw=structuredClone(add);
raw.base=base;
raw.snapshot.events.at(-1).city=raw.proof.source[0].city=raw.details.rows[0].city='Localité FICTIVE';
raw.details.isolation=hash(raw.proof);
Object.assign(raw.details.rows[0],{lat:48,lng:-1});
assert.throws(()=>plan(raw),/point brut insuffisant/);
const fake=structuredClone(add.details);fake.rows[0].lat=42;
assert.throws(()=>plan({...add,details:fake}),/coordonnées/);
const changed=structuredClone(add.proof);changed.source[0].title='altération';
assert.throws(()=>plan({...add,proof:changed,details:{...add.details,isolation:hash(changed)}}),/divergent/);
delete process.env.PUBLICATION_SOURCE_ISOLATION;
await assert.rejects(checkedPlan(add),/isolation absente/);
console.log('PASS hors ligne — périmètre, octets, tiers, preuve, carte et profil');

// Exercise the actual Git-backed isolation reader without changing any commit.
// Every original row has a synthetic pending job. Evidence stays in a private temporary directory.
if(process.argv.includes('--isolation')||process.argv.includes('--cli')){
  const {sealIsolation}=await import('./targeted-source-isolation.mjs');
  const {randomUUID}=await import('node:crypto');
  const tmp=fs.mkdtempSync(tmpdir()+'/dedi27-fixture-');
  try{
    const source=json(base,catalog).events.map(e=>({...e,description:null,image_url:null}));
    source[0].title='En attente FICTIVE';
    const queue=[...source,add.proof.source[0]].map(e=>({id:randomUUID(),event_id:e.id,target_event_id:e.id,
      reason:e.id===id?'validation':'edit',status:'PENDING',batch_id:null,attempt_count:0,commit_sha:null,requested_at:add.snapshot.capturedAt}));
    const selected=queue.slice(-1);
    const sealed=sealIsolation([...source,add.proof.source[0]],queue,selected,process.cwd(),undefined,add.snapshot.capturedAt,add.proof.author_source);
    process.env.PUBLICATION_SOURCE_ISOLATION=tmp+'/proof.json';
    process.env.PUBLICATION_JOBS=JSON.stringify(selected);
    fs.writeFileSync(process.env.PUBLICATION_SOURCE_ISOLATION,JSON.stringify(sealed),{flag:'wx',mode:0o600});
    const details={...add.details,isolation:hash(sealed)};
    assert.deepEqual(await checkedPlan({...add,details},async selectedId=>{
      assert.equal(selectedId,id);return details.rows;
    }),changes);
    if(process.argv.includes('--cli')){
      const {exercise}=await import('./test-dedi27-cli.mjs');
      exercise(add,sealed,changes);
      const target='cfb9e58d-3d7e-470b-83f8-9d57868650df';
      const snapshot=json(base,catalog),existing=original.get(target);
      snapshot.capturedAt=stamp(2);
      const event=snapshot.events.find(e=>e.id===target);
      event.title='Correction FICTIVE hors ligne';
      const row={...event,description:existing.description,image_url:null};
      const jobs=queue.slice(0,-1),claim=jobs.filter(j=>j.event_id===target);
      const proof=sealIsolation(source.map(r=>r.id===target?row:r),jobs,claim,process.cwd(),undefined,snapshot.capturedAt,authors);
      const details=await supplement(proof,async()=>[{...row,lat:null,lng:null,registration_enabled:existing.registration,
        registration_open_date:null,registration_deadline:null}]);
      const input={base,pages,snapshot,mapping:json(base,canonical),day,proof,details};
      const projected=plan(input);
      const edited=shards(new Map([...base,...projected]));
      assert.deepEqual(edited.get(target),{...existing,title:event.title});
      for(const [key,value] of original)if(key!==target)assert.deepEqual(edited.get(key),value);
      exercise(input,proof,projected);
    }
    console.log(`PASS readIsolation sur HEAD, ${original.size} tiers différés, un seul ID relu`);
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
