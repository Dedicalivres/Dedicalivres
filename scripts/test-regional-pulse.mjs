import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {planRegionalPulse,pages} from './refresh-regional-pulse.mjs';
import {regionalHighlights,readPulse,serializePulse,parisDay} from './territorial-pulse.mjs';
import {renderTerritory} from './territorial-render.mjs';
const date='2026-12-07';
const registry=JSON.parse(fs.readFileSync('docs/territoires/referentiel.json'));
const fixture=(id,start,end=start,region='Bretagne',extra={})=>({id,start_date:start,end_date:end,city:'Ville',title:'Rencontre '+id,type:'Salon',country_code:'FR',region,validated:true,rejected:false,...extra});
const rows=[fixture('a','2026-12-06','2026-12-07'),fixture('b','2026-12-12','2026-12-13'),fixture('c','2026-12-08'),fixture('d','2026-12-06')];
const p=pages.find(p=>p.id==='FR-BRE');
const simulate=(events,day=date,pulseState=null)=>renderTerritory({p,registry,events,referenceDate:day,capturedAt:day+'T12:00:00Z',pulseState,observePulse:true});
test('dates civiles Paris, fin incluse, week-end puis repli',()=>{
 assert.equal(parisDay(new Date('2026-12-06T23:10:00Z')),date);
 const monday=simulate(rows);assert.match(monday.main,/Ce week-end/);
 const upcoming=monday.main.split('id="a-venir"')[1].split('id="archives"')[0];
 assert.match(upcoming,/Rencontre a/);assert.doesNotMatch(upcoming,/Rencontre d/);
 const next=simulate(rows,'2026-12-08');assert.doesNotMatch(next.main.split('id="a-venir"')[1].split('id="archives"')[0],/Rencontre a/);
 const sunday=simulate(rows,'2026-12-13');assert.match(sunday.main,/Ce week-end/);
 assert.match(simulate(rows.filter(e=>e.id!=='b')).main,/Prochaines rencontres/);
});
test('premier état silencieux, seuls les changements utiles remontent',()=>{
 const first=simulate(rows);assert.doesNotMatch(first.main,/Nouveautés et changements/);
 const changed=rows.map(e=>e.id==='b'?{...e,start_date:'2026-12-19',end_date:'2026-12-20'}:{...e,updated_at:'2026-12-08T09:00:00Z'});
 changed.push(fixture('e','2026-12-14'),fixture('non-public','2026-12-14','2026-12-14','Bretagne',{validated:false}));
 const second=simulate(changed,'2026-12-08',readPulse(first.main));
 assert.match(second.main,/Dates modifiées/);assert.match(second.main,/<del>/);assert.match(second.main,/Ajouté à l’agenda/);
 assert.doesNotMatch(second.main,/non-public/);assert.equal(readPulse(second.main).changes.length,2);
 assert.doesNotMatch(simulate(changed,'2026-12-16',readPulse(second.main)).main,/Nouveautés et changements/);
});
test('données affichées et état HTML échappés',()=>{
 assert.doesNotMatch(serializePulse({a:'</script>&'}),/[<>&]/);
 assert.match(simulate([fixture('unsafe','2026-12-12','2026-12-12','Bretagne',{title:'<img onerror=alert(1)>'})]).main,/&lt;img/);
});
test('le rafraîchissement ne touche que deux pages et deux entrées sitemap',()=>{
 const files=Object.fromEntries([...pages.map(p=>p.file),'sitemap.xml'].map(k=>[k,fs.readFileSync(k,'utf8')]));
 const args={events:[fixture('one','2026-12-19'),fixture('two','2026-12-19','2026-12-19','Nouvelle-Aquitaine')],registry,verified:{},retired:new Set(),today:date};
 const first=planRegionalPulse({...args,read:k=>files[k]});
 assert.ok(first.size>=2&&first.size<=3);
 const output={...files,...Object.fromEntries(first)};
 assert.equal(planRegionalPulse({...args,today:'2026-12-08',read:k=>output[k]}).size,0);
 assert.throws(()=>planRegionalPulse({...args,events:[],read:k=>files[k]}),/incomplet/);
 assert.throws(()=>planRegionalPulse({...args,retired:new Set(['one']),read:k=>files[k]}),/vide/);
 assert.match(output[pages[0].file],new RegExp('rel="canonical" href="'+pages[0].canonical+'"'));
});
