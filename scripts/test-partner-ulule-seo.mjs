import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createGauge,gaugePayload} from '../supabase/functions/partner-ulule-gauge/gauge.mjs';
import {generate,reconcile,anonymousConfig} from './refresh-partner-seo.mjs';

const now = new Date('2026-12-06T21:00:00Z');
const approved = {id:1,revision:7, title:'Test <roman> & suite',author:'Porteuse',description:'Un projet de roman.',kind:'ulule', campaign_url:'https://fr.ulule.com/un-roman/',image_url:'',enabled:true,voluntary:true,starts_on:'2026-12-06',ends_on:'2026-12-07'};
const flags = {slug:'un-roman',percent:125,goal:100,is_online:true,is_cancelled:false,finished:false,visible:true};
const target = 'partenaires/campagne-1/index.html';
test('une seule page canonique, OG statiques, preuve de révision et contenu échappé',()=>{
 const out=generate([approved,{...approved,id:2,enabled:false}],now);
 assert.match(out.get(target),/<link rel="canonical" href="https:\/\/dedicalivres\.fr\/partenaires\/campagne-1\/"\s*>/);
 assert.match(out.get(target),/og:image/);
 assert.match(out.get(target),/campagnes-config\.js/);
 assert.match(out.get(target),/Test &lt;roman&gt; &amp; suite/);
 assert.match(out.get(target),/data-dpw-campaign="1" data-revision="7" hidden/);
 assert.deepEqual(JSON.parse(out.get('partenaires/campagnes-index.json')),{'1':7});
 assert.match(out.get('sitemap-partenaires.xml'),/campagne-1/);
 assert.doesNotMatch(out.get('sitemap-partenaires.xml'),/campagne-2/);
});
test('bascule horaire Paris, retrait, non bénévole et début futur',()=>{
 for(const r of [{...approved,voluntary:false},{...approved,enabled:false},{...approved,starts_on:'2026-12-07'}])assert(!generate([r],now).has(target));
 assert(!generate([{...approved,ends_on:'2026-12-06'}],new Date('2026-12-06T23:00:00Z')).has(target));
});
test('identités, doublons, liens externes et volume bornés',()=>{
 assert.throws(()=>generate([approved,{...approved,id:2,campaign_url:'https://fr.ulule.com/un--roman/'}],now),/doublon/);
 assert.throws(()=>generate([approved,approved],now));
 assert.throws(()=>generate([{...approved,campaign_url:'https://fr.ulule.com.evil.test/titre/'}],now));
 assert.throws(()=>generate(Array.from({length:21},(_,i)=>({...approved,id:i+1})),now));
});
test('ajout puis retrait physique, sans toucher un dossier non géré',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'dd-partners-fixture-'));
 try{
 await mkdir(path.join(root,'partenaires'));
 await reconcile(root,generate([approved],now));
 await access(path.join(root,target));
 assert(await reconcile(root,generate([approved],now),true));
 await reconcile(root,generate([],now));
 await assert.rejects(access(path.join(root,target)));
 assert.doesNotMatch(await readFile(path.join(root,'sitemap-partenaires.xml'),'utf8'),/campagne-1/);
 await mkdir(path.join(root,'partenaires/campagne-8'));
 await writeFile(path.join(root,'partenaires/campagne-8/index.html'),'humain');
 await assert.rejects(reconcile(root,generate([],now)),/non géré/);
 assert.equal(await readFile(path.join(root,'partenaires/campagne-8/index.html'),'utf8'),'humain');
 }finally{await rm(root,{recursive:true,force:true})}
});
test('si le registre évolue pendant l’exécution, aucun fichier ne change',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'dd-partners-race-'));
 try{
 await mkdir(path.join(root,'partenaires'));
 await assert.rejects(reconcile(root,generate([approved],now),false,async()=>{throw Error('révision changée')}));
 await assert.rejects(access(path.join(root,target)));
 }finally{await rm(root,{recursive:true,force:true})}
});
test('progression fidèle au-dessus de 100 %, aucune jauge pour un projet clos ou incohérent',()=>{
 assert.deepEqual(gaugePayload(flags,'un-roman'),{percent:125});
 assert.deepEqual(gaugePayload(flags,'un--roman'),{percent:125});
 for(const d of [{...flags,visible:false},{...flags,finished:true},{...flags,is_cancelled:true},{...flags,percent:'125'},{...flags,goal:0},{...flags,slug:'autre'}])assert.equal(gaugePayload(d,'un-roman'),null);
});
test('jauge : identité et version strictes, cache 30 min, retrait immédiat, cas d’erreur',async()=>{
 let t=1000, row=approved, calls=0, failed=false;const f=createGauge({url:'https://db.example.test',anonKey:'cle-test',allowedClientKeys:['cle-test'],now:()=>t,network:async u=>{
 if(String(u).includes('db.example.test'))return Response.json(row?[row]:[]);
 assert.equal(String(u),'https://api.ulule.com/v1/projects/un-roman');++calls;
 return failed?new Response(null,{status:503}):Response.json(flags);
 }});
 const req=(s='',opt={})=>new Request('https://api.example.test/?id=1&revision=7'+s,{...opt,headers:{apikey:'cle-test',...opt.headers}});
 assert.equal((await f(new Request('https://api.example.test/?id=1&revision=7'))).status,401);
 assert.equal((await f(req('&target=ailleurs'))).status,400);
 assert.equal((await f(req('',{method:'POST'}))).status,405);
 assert.equal((await f(req('',{headers:{origin:'https://autre.example'}}))).status,403);
 assert.deepEqual(await (await f(req())).json(),{id:'1',revision:'7',checked_at:1000,percent:125});
 await f(req());assert.equal(calls,1);
 row={...approved,revision:8};assert.equal((await f(req())).status,404);
 row=null;assert.equal((await f(req())).status,404);
 row=approved;t+=1800001;failed=true;assert.equal(await (await f(req())).json(),null);assert.equal(calls,2);
});

test("la configuration crawlable ne contient que les deux champs publics",async()=>{
 const root=await mkdtemp(path.join(tmpdir(),"dd-partners-crawl-"));
 try{
  const supabaseUrl="https://pwyetrqyiaxpzjrafpvb.supabase.co";
  await writeFile(path.join(root,"config.js"),"window.DEDICALIVRES_CONFIG = "+JSON.stringify({supabaseUrl,supabaseAnonKey:"sb_publishable_fake",unrelated:"intrus"}));
  assert.deepEqual(await anonymousConfig(root),{supabaseUrl,supabaseAnonKey:"sb_publishable_fake"});
  await writeFile(path.join(root,"config.js"),"window.DEDICALIVRES_CONFIG = "+JSON.stringify({supabaseUrl,supabaseAnonKey:"sb_secret_wrong"}));
  await assert.rejects(anonymousConfig(root));
 }finally{await rm(root,{recursive:true,force:true})}
});

test('annuaire : bouton vitrine en premier, sinon fiche interne vérifiée, jamais Ulule direct',async()=>{
 const vm=await import('node:vm');
 const make=tag=>({tag,kids:[],append(...v){this.kids.push(...v)},setAttribute(){},addEventListener(){}});
 const sandbox={window:{},URL,document:{createElement:make}};
 for (const f of ['../partenaires/vitrines-links.js','../partner-widgets.js'])
  vm.runInNewContext(await readFile(new URL(f,import.meta.url),'utf8'),sandbox);
 const dest=sandbox.window.DPW.directoryDestination;
 const katell={...approved,campaign_url:'https://fr.ulule.com/le-chien-du-forgeron/?source=test'};
 const el={...approved,id:2,revision:3,campaign_url:'https://fr.ulule.com/orpheus-down-broche-jaspage/'};
 assert.equal(dest(katell,{'1':7}).href,'/partenaires/le-chien-du-forgeron/');
 assert.equal(dest(katell,{}).label,'Découvrir la vitrine');
 assert.equal(dest(el,{'2':3}).href,'/partenaires/orpheus-down/');
 assert.equal(dest({...el,campaign_url:'https://fr.ulule.com/orpheus-down--broche-jaspage/'},{}).href,'/partenaires/orpheus-down/');
 const unknown={...el,campaign_url:'https://fr.ulule.com/autre-projet/'};
 assert.equal(dest(unknown,{'2':3}).href,'/partenaires/campagne-2/');
 assert.equal(dest(unknown,{'2':2}),null);
 const imageHome=sandbox.window.DPW.promotionCard(katell,false,dest(katell,{}));
 assert.equal(imageHome.href,'/partenaires/le-chien-du-forgeron/');
 assert.equal(imageHome.target,'_blank');
 const imageEl=sandbox.window.DPW.promotionCard(el,false,dest(el,{'2':3}));
 assert.equal(imageEl.href,'/partenaires/orpheus-down/');
 assert.equal(imageEl.target,'_blank');
 assert.equal(sandbox.window.DPW.promotionCard(unknown,false,dest(unknown,{})).href,undefined);
 assert.equal(dest({...approved,kind:'card'},{}),undefined);
 const html=await readFile(new URL('../partenaires/le-chien-du-forgeron/index.html',import.meta.url),'utf8');
 assert.match(html,/<p class="eyebrow">L’autrice<\/p><img[^>]+><h2[^>]+>Katell Poquet<\/h2><p data-field="bio">/u);
 assert.equal((html.match(/<details class="reward(?: |")/g)||[]).length,8);
 assert.doesNotMatch(html,/Aperçu privé|noindex|reference\.html/);
});


test('vitrine publique Orpheus Down : visuels locaux, offre dépliable, sans code privé',async()=>{
 const folder=new URL('../partenaires/orpheus-down/',import.meta.url);
 const html=await readFile(new URL('index.html',folder),'utf8');
 assert.match(html,/href="https:\/\/dedicalivres\.fr\/partenaires\/orpheus-down\/"/);
 assert.match(html,/<p class="eyebrow">L’autrice<\/p><img[^>]+><h2[^>]+>Elésia JLM<\/h2><p data-field="bio">/u);
 assert.equal((html.match(/<details class="reward(?: |")/g)||[]).length,7);
 assert.doesNotMatch(html,/chatgpt\.site|comparer\.html|noindex|challenge-platform|page\.js|Brouillon de l’atelier/u);
 for(const f of ['banniere','portrait',...Array.from({length:7},(_,i)=>'pack-'+(i+1))]){
  const buf=await readFile(new URL('media/'+f+'.webp',folder));
  assert.equal(buf.toString('ascii',0,4),'RIFF');
  assert.equal(buf.toString('ascii',8,12),'WEBP');
 }
});


test("vitrines : indexation durable uniquement pour les deux campagnes approuvées et actives",()=>{
 const a={...approved,campaign_url:"https://fr.ulule.com/le-chien-du-forgeron/"};
 const b={...approved,id:2,campaign_url:"https://fr.ulule.com/orpheus-down--broche-jaspage/"};
 const map=rows=>generate(rows,now).get("sitemap-partenaires.xml");
 const live=map([a,b]);
 assert.match(live,/partenaires\/le-chien-du-forgeron\//);
 assert.match(live,/partenaires\/orpheus-down\//);
 assert.equal((live.match(/<loc>/g)||[]).length,5);
 assert.doesNotMatch(map([{...a,enabled:false},b]),/le-chien-du-forgeron/);
 assert.doesNotMatch(map([a,{...b,starts_on:"2026-12-04",ends_on:"2026-12-05"}]),/orpheus-down/);
 assert.doesNotMatch(map([{...a,id:9},b]),/le-chien-du-forgeron/);
 assert.doesNotMatch(map([{...a,campaign_url:"https://fr.ulule.com/different/"},b]),/le-chien-du-forgeron/);
 assert(!generate([a,b],now).has("partenaires/le-chien-du-forgeron/index.html"));
});
