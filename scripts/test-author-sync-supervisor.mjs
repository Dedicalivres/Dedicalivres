import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import os from 'node:os';import {execFileSync} from 'node:child_process';
import {planAuthorSync,runHosted,validateManifest,hostGit} from './author-sync-supervisor.mjs';
import {verifyPagesFiles} from './verify-publication-deployment.mjs';
const read=p=>fs.readFileSync(p,'utf8'),head='a'.repeat(40),next='b'.repeat(40),other='c'.repeat(40),h=x=>createHash('sha256').update(x).digest('hex');
const cat=JSON.parse(read('dedi27/decouvrir-public.json')),old=cat.authors.find(a=>a.slug==='melissa-van');
const author={id:'72000000-0000-4000-8000-000000000010',slug:old.slug,pseudo:old.name,bio:old.bio,location:'Cholet',website:'https://www.lelivre-et-laplume.com/product-page/chronique-dune-survivante',shop_url:null,profile_type:'author',avatar_url:old.portrait,avatar_visual_kind:null,avatar_visual_alt:null,avatar_visual_ref:null,validated:true,publication_ready:true,published:true,merged_into:null,published_at:'2026-12-01T10:00:00Z',updated_at:'2027-01-01T10:00:00Z'};
const visual={...author,avatar_url:'https://pub-45a59368068e48578d3b1a1bb519c543.r2.dev/author-portraits/v12/fictif/fixture.webp',avatar_visual_kind:'oeuvre',avatar_visual_alt:'Illustration fictive',updated_at:'2027-01-01T11:00:00Z'};visual.avatar_visual_ref=visual.avatar_url;
const editorial={...visual,pseudo:'Zelda Test Fictif',bio:'Texte fictif',location:'Ville fictive',website:'https://auteur.example/nouveau',shop_url:'https://shop.example/',profile_type:'hybrid',updated_at:'2027-01-01T12:00:00Z'};
const restored={...author,updated_at:'2027-01-01T12:00:00Z'};
const make=(steps)=>({ticket:'72000000-0000-4000-8000-000000000011',auteur:author.id,slug:author.slug,base_sha:head,source_hash:'d'.repeat(64),phase:'reserved',keys:steps.map(s=>s.key),steps,updated_at:new Date().toISOString()});
const visualStep={key:'visual:fictif:apply',kind:'visual',action:'replace',step:'apply',before:author,after:visual};
const editorialStep={key:'editorial:fictif:apply',kind:'editorial',action:'edit',step:'apply',before:visual,after:editorial};
const restoreStep={key:'visual:fictif:restore',kind:'visual',action:'replace',step:'restore',before:visual,after:restored};
const plan=make([visualStep,editorialStep]),noOp=make([visualStep,restoreStep]);
const paths=['auteurs/'+author.slug+'/index.html','auteurs/index.html','dedi27/decouvrir-public.json'];
const base=Object.fromEntries([...paths,'author.html','index.html'].map(p=>[p,read(p)]));
const date='2027-01-01';
const p=planAuthorSync({claim:plan,readFile:read,referenceDate:date});assert.equal(p.files.length,3);assert.equal(p.changed.length,3);assert.ok(p.contents[paths[0]].includes('Zelda Test Fictif'));assert.ok(p.contents[paths[0]].includes('Illustration fictive'));assert.ok(!p.contents[paths[0]].includes(old.portrait));assert.equal(JSON.parse(p.contents[paths[2]]).authors.at(-1).slug,author.slug);
assert.throws(()=>planAuthorSync({claim:make([visualStep,{...editorialStep,before:author}]),readFile:read,referenceDate:date}));
assert.throws(()=>planAuthorSync({claim:{...plan,slug:'../x'},readFile:read,referenceDate:date}));
console.log('PASS chaîne ciblée visuel+éditorial, trois fichiers, incohérences bloquées');
const nop=planAuthorSync({claim:noOp,readFile:read,referenceDate:date});assert.deepEqual(nop.changed,[]);for(const n of paths)assert.equal(nop.contents[n],base[n]);console.log('PASS correction restaurée avant diffusion : zéro changement statique');
const setup=(claim=plan)=>{
 let local=head,remote=head,work={...base},staged=[],pushes=0,requests=0,verified=0,finishes=0,phase='reserved',state={...claim},sourceConflict=false,third=false,losePush=false,loseRequest=false,failVerify=false,remoteDrift=false,failPlan=false,halted=null,events=[];
 const trees=new Map([[head,{...base}]]);const parents=new Map();
 const ensureTree=k=>{const t=trees.get(k);assert.ok(t);return t;};
 const diff=(a,b)=>Object.keys({...a,...b}).filter(k=>a[k]!==b[k]);
 const git={head:()=>local,remoteHead:()=>remote,clean:()=>diff(work,ensureTree(local)).length===0,
 read:p=>Buffer.from(work[p]),write:(p,v)=>{work[p]=v;if(third)work['index.html']+='tiers';},
 workChanges:()=>diff(work,ensureTree(local)),stage:ps=>{staged=ps.slice()},stagedChanges:()=>staged.slice(),checkWork:()=>{},commit:()=>{trees.set(next,{...work});parents.set(next,local);local=next;staged=[];},
 parent:k=>parents.get(k),changed:(a,b)=>diff(ensureTree(a),ensureTree(b)),checkDiff:()=>{},blob:(k,p)=>Buffer.from(ensureTree(k)[p]),
 push:()=>{pushes++;remote=local;if(losePush)throw Error('réponse push perdue');}};
 const rpc=async(n,a)=>{events.push([n,a]);
  if(n==='v12_author_sync_claim')return {...state,phase};
  if(n==='v12_author_sync_recheck')return !sourceConflict&&a.p_phase===phase;
  if(n==='v12_author_sync_plan'){assert.equal(phase,'reserved');state={...state,commit_sha:a.p_commit,fingerprint:a.p_fingerprint,files:a.p_files};phase='planned';if(remoteDrift)remote=other;if(failPlan)sourceConflict=true;return true;}
  if(n==='v12_author_sync_step'){assert.equal(a.p_from,phase);if(sourceConflict)throw Error('source');phase=a.p_to;return true;}
  if(n==='v12_author_sync_finish'){assert.equal(phase==='pages_requested'||phase==='pages_dispatching',true);assert.equal(a.p_commit,state.commit_sha);assert.equal(a.p_fingerprint,state.fingerprint);assert.deepEqual(a.p_files,state.files);finishes++;phase='confirmed';return true;}
  if(n==='v12_author_sync_halt'){halted=a.p_reason;phase='halted';return true;}throw Error(n);
 };
 const pages={config:async()=>true,request:async()=>{requests++;if(loseRequest)throw Error('réponse perdue');return 201;},verify:async(sha,ps)=>{verified++;assert.deepEqual(ps,paths);if(failVerify)throw Error('Pages non confirmé');return {sha,file_count:3,pages_run_id:42,verified:true};}};
 const run=()=>runHosted({rpc,git,pages,referenceDate:date,verifyAttempts:1,waitMs:0});
 return {run,git,rpc,pages,events,stats:()=>({pushes,requests,verified,finishes,phase,halted}),
 flags:o=>{if('third'in o)third=o.third;if('losePush'in o)losePush=o.losePush;if('loseRequest'in o)loseRequest=o.loseRequest;if('failVerify'in o)failVerify=o.failVerify;if('remoteDrift'in o)remoteDrift=o.remoteDrift;if('failPlan'in o)failPlan=o.failPlan;if('sourceConflict'in o)sourceConflict=o.sourceConflict;},
 forcePhase:(p)=>{phase=p;},setPlanned:({published=false}={})=>{state={...state,commit_sha:next,fingerprint:p.fingerprint,files:p.files};phase='planned';trees.set(next,{...base,...p.contents});parents.set(next,head);if(published){remote=next;local=next;work={...trees.get(next)};}}
 };
};
let x=setup();assert.equal((await x.run()).phase,'confirmed');assert.deepEqual(x.stats(),{pushes:1,requests:1,verified:1,finishes:1,phase:'confirmed',halted:null});console.log('PASS flux hébergé complet simulé, un push et une construction Pages, preuve exacte');
x=setup();x.flags({loseRequest:true});assert.equal((await x.run()).phase,'pages_dispatching');assert.equal(x.stats().finishes,0);assert.equal((await x.run()).phase,'confirmed');assert.equal(x.stats().requests,1);assert.equal(x.stats().pushes,1);console.log('PASS reprise réponse Pages perdue : aucun renvoi ni push supplémentaire');
x=setup();x.flags({losePush:true});assert.equal((await x.run()).phase,'confirmed');assert.equal(x.stats().pushes,1);console.log('PASS réponse push perdue, vérification SHA distant au lieu de recommencer');
x=setup();x.setPlanned({published:false});assert.equal((await x.run()).phase,'halted');assert.equal(x.stats().pushes,0);assert.equal(x.stats().halted,'ambiguous_push');x=setup();x.setPlanned({published:true});assert.equal((await x.run()).phase,'confirmed');assert.equal(x.stats().pushes,0);console.log('PASS reprise checkpoint planifié : distant exact ou arrêt');
x=setup();x.flags({failPlan:true});assert.equal((await x.run()).phase,'halted');assert.equal(x.stats().pushes,0);x=setup();x.flags({remoteDrift:true});assert.equal((await x.run()).phase,'halted');assert.equal(x.stats().pushes,0);console.log('PASS source révisée ou main concurrent avant push : arrêt sans écriture distante');
x=setup();x.flags({third:true});assert.equal((await x.run()).phase,'halted');assert.equal(x.stats().pushes,0);console.log('PASS modification extérieure au périmètre : aucun push');
x=setup();x.flags({failVerify:true});assert.equal((await x.run()).phase,'pages_requested');assert.equal(x.stats().finishes,0);x.flags({failVerify:false});assert.equal((await x.run()).phase,'confirmed');assert.equal(x.stats().requests,1);console.log('PASS Pages non confirmé : reste en attente puis confirme sans nouveau build');
x=setup();const verify=x.pages.verify;x.pages.verify=async(...a)=>{const y=await verify(...a);x.flags({sourceConflict:true});return y;};assert.equal((await x.run()).phase,'halted');assert.equal(x.stats().finishes,0);console.log('PASS source modifiée après preuve : jamais confirmée');
x=setup(noOp);assert.equal((await x.run()).phase,'confirmed');assert.equal(x.stats().pushes,0);assert.equal(x.stats().requests,0);assert.equal(x.stats().verified,1);console.log('PASS annulation avant diffusion : preuve du main courant sans commit ni build');
x=setup();x.forcePhase('disabled');assert.equal((await x.run()).phase,'disabled');assert.equal(x.stats().pushes,0);console.log('PASS OFF : aucune action');
const fetcher=async url=>{
 if(url.startsWith('https://api.github.com/'))return {ok:true,json:async()=>({workflow_runs:[{head_sha:next,workflow_id:264484297,name:'pages build and deployment',status:'completed',conclusion:'success',id:42}]})};
 const rel=new URL(url).pathname.slice(1),buf=Buffer.from(p.contents[rel]);return {status:200,arrayBuffer:async()=>buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)};
};
const proof=await verifyPagesFiles({sha:next,paths,repository:'fixture/test',token:'fake',fetcher,readFile:f=>Buffer.from(p.contents[f])});assert.equal(proof.file_count,3);
await assert.rejects(()=>verifyPagesFiles({sha:next,paths,repository:'fixture/test',token:'fake',fetcher,readFile:f=>Buffer.from(f===paths[1]?'mismatch':p.contents[f])}));
console.log('PASS véritable vérificateur Pages : SHA/workflow exact et trois octets HTTP, écart refusé');

const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'author-sync-fixture-'));
try{
 const local=path.join(scratch,'work'),bare=path.join(scratch,'bare');fs.mkdirSync(local);fs.mkdirSync(bare);
 const gitCommand=(cwd,args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 gitCommand(bare,['init','--bare']);gitCommand(local,['init','-b','main']);
 gitCommand(local,['config','user.name','Fixture']);gitCommand(local,['config','user.email','fixture@example.invalid']);gitCommand(local,['config','commit.gpgsign','false']);
 for(const [rel,content] of Object.entries(base)){const target=path.join(local,rel);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,content);}
 gitCommand(local,['add','--all']);gitCommand(local,['commit','-m','Initial fixture']);
 gitCommand(local,['remote','add','origin',bare]);gitCommand(local,['push','origin','HEAD:main']);
 const real=hostGit(fs.realpathSync(local));const initialHead=real.head();let phase='reserved',state={...plan,base_sha:initialHead},builds=0,finished=0;
 const rpc=async(n,a)=>{if(n==='v12_author_sync_claim')return {...state,phase};if(n==='v12_author_sync_recheck')return a.p_phase===phase;
 if(n==='v12_author_sync_plan'){state={...state,commit_sha:a.p_commit,fingerprint:a.p_fingerprint,files:a.p_files};phase='planned';return true;}
 if(n==='v12_author_sync_step'){assert.equal(a.p_from,phase);phase=a.p_to;return true;}if(n==='v12_author_sync_finish'){phase='confirmed';finished++;assert.deepEqual(a.p_files,state.files);return true;}if(n==='v12_author_sync_halt')throw Error('real fixture halted '+a.p_reason);throw Error(n);};
 const pages={config:async()=>true,request:async()=>{builds++;return 201;},verify:async(sha,ps)=>{assert.equal(sha,real.remoteHead());assert.deepEqual(ps,paths);return {sha,file_count:3,pages_run_id:43,verified:true};}};
 const result=await runHosted({rpc,git:real,pages,referenceDate:date,verifyAttempts:1,waitMs:0});assert.equal(result.phase,'confirmed');assert.equal(real.parent(result.commit),initialHead);assert.deepEqual(real.changed(initialHead,result.commit).sort(),paths.slice().sort());assert.equal(builds,1);assert.equal(finished,1);
 console.log('PASS véritable Git local, remote bare fictif sans réseau : commit, portée, parent et hashes exacts');
}finally{fs.rmSync(scratch,{recursive:true,force:true});}
