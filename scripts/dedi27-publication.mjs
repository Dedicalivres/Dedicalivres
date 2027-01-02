import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual as same} from 'node:util';
import {hash,readIsolation} from './targeted-source-isolation.mjs';
import {gitBlobs} from './publication-git-blobs.mjs';
import {plan,verify,supplement,selectedFields} from './project-dedi27-targeted.mjs';
import {buildPreviews} from './build-static-agenda-previews.mjs';

const env=process.env, catalog='docs/territoires/catalogue-public.json', canonical='docs/territoires/event-canonical-map.json';
const homes=['index.html','agenda-classique.html'];
const sourceHashes='docs/territoires/public-page-source-hashes.json';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16777216});
function check(ok,msg){if(!ok)throw Error('STOP DEDI27 : '+msg);}
function bytes(file){
  const stat=fs.lstatSync(file);
  check(stat.isFile()&&!(stat.mode&0o111)&&fs.realpathSync(file)===path.resolve(file),'mode ou lien '+file);
  return fs.readFileSync(file);
}
const active=html=>/<html(?:\s[^>]*)?\sdata-dedi27-release="1"(?:\s|>)/.test(html);
export function enabled(){
  if(env.PUBLICATION_TARGETED!=='true'||env.PUBLICATION_P0_TARGETED==='true'||
    env.PUBLICATION_BRIVE_EDIT_AUTHORIZATION||env.PUBLICATION_TEST_UNPUBLISH_AUTHORIZATION)return false;
  const captured=env.PUBLICATION_SOURCE_ISOLATION&&fs.existsSync(path.join(path.dirname(env.PUBLICATION_SOURCE_ISOLATION),'dedi27-manifest.json.capture'));
  if(!git('ls-tree','HEAD','--','index.html')){
    check(!captured&&!env.DEDI27_APPROVED,'accueil absent');
    return false;
  }
  const on=active(git('show','HEAD:index.html'));
  check(on||(!captured&&!env.DEDI27_APPROVED),'marqueur absent après approbation');
  check(on===active(bytes('index.html')),'marqueur modifié');
  return on;
}
export function approval(events){
  return hash(events.map(r=>selectedFields.map(k=>{
    check(Object.hasOwn(r,k),'champ approuvé absent '+k);
    return r[k];
  })).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
}
async function readOne(id,fields){
  const url=env.DEDICALIVRES_SUPABASE_URL,apikey=env.DEDICALIVRES_SUPABASE_PUBLISHABLE_KEY;
  check(url&&apikey,'configuration publique absente');
  const query=new URLSearchParams({select:fields.join(','),id:'eq.'+id,validated:'eq.true',rejected:'eq.false'});
  const response=await fetch(url+'/rest/v1/events?'+query,{headers:{apikey},redirect:'error',signal:AbortSignal.timeout(20000)});
  check(response.ok,'lecture publique HTTP '+response.status);
  return response.json();
}
function evidence(){
  const file=fs.realpathSync(env.PUBLICATION_SOURCE_ISOLATION),dir=path.dirname(file);
  const external=path.relative(fs.realpathSync(git('rev-parse','--show-toplevel').trim()),dir);
  check(external.startsWith('../')&&!(fs.statSync(dir).mode&0o077),'dossier privé hors dépôt requis');
  return path.join(dir,'dedi27-manifest.json');
}
function baseline(commit){
  const paths=['dedi27',...homes,catalog,canonical,sourceHashes,'docs/territoires/event-canonical-historical.json',
    'scripts/event-publisher/legacy-enriched-events.json','scripts/event-publisher/verified-event-status.json','auteurs'];
  const files=git('ls-tree','-rz',commit,'--',...paths).split('\0').filter(Boolean).map(line=>{
    const m=line.match(/^100644 blob [a-f0-9]{40}\t([^\t\n]+)$/);
    check(m,'mode Git inattendu');
    return m[1];
  });
  return gitBlobs(process.cwd(),commit,files);
}
function inventory(base){
  const actual=new Map(),remaining=new Set([...base.keys()].filter(p=>p.startsWith('dedi27/')));
  function scan(dir){
    check(fs.lstatSync(dir).isDirectory(),'répertoire inattendu '+dir);
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const p=dir+'/'+entry.name;
      if(entry.isDirectory()){scan(p);continue;}
      const value=bytes(p);
      if(!base.get(p)?.equals(value))actual.set(p,value);
      remaining.delete(p);
    }
  }
  scan('dedi27');
  check(!remaining.size,'suppression DEDI27');
  return actual;
}
function previews(base,day){
  const files=new Map(homes.map(p=>[p,base.get(p).toString()]));
  for(const p of [catalog,canonical])files.set(p,bytes(p).toString());
  const marks=['<div id="current-events-grid" class="events-grid" aria-live="polite">',
    '<p id="results-count" data-static-event-preview-count="true">',
    '<!-- STATIC-EVENT-PREVIEW:home:START -->','<!-- STATIC-EVENT-PREVIEW:home:END -->'];
  for(const p of homes)for(const token of marks)check(files.get(p).split(token).length===2,'marqueur ambigu '+p);
  buildPreviews({readFileSync:p=>files.get(p),writeFileSync:(p,v)=>files.set(p,v)},day,true);
  const result={};
  for(const p of homes){
    const value=bytes(p);
    check(value.equals(Buffer.from(files.get(p))),'aperçu divergent '+p);
    if(!value.equals(base.get(p)))result[p]=hash(value);
  }
  return result;
}
function checkIndex(commit,mode){
  if(mode==='staged'||mode==='committed'){
    git('diff','--quiet','--');
    check(!git('ls-files','--others','--exclude-standard','-z'),'non indexé');
  }
  if(mode!=='staged')git('diff','--cached','--quiet','HEAD','--');
  if(mode==='committed'){
    git('diff','--quiet','HEAD','--');
    check(!env.PUBLICATION_SHA||git('rev-parse','HEAD').trim()===env.PUBLICATION_SHA,'commit inattendu');
  }
  else check(git('rev-parse','HEAD').trim()===commit,'base différente de HEAD');
}
export async function publication(mode){
  const proof=readIsolation();
  check(['capture','--apply','verify','staged','committed'].includes(mode)&&proof,'mode ou isolation absent');
  check(proof.selected.every(j=>j.batch_id&&['validation','edit'].includes(j.reason)),'lot hors périmètre');
  checkIndex(proof.base,mode);
  const manifest=evidence(),seal=manifest+'.capture';
  const details=await supplement(proof,readOne);
  if(env.PUBLICATION_MANUAL_MODE==='execute')check(approval(details.rows)===env.DEDI27_APPROVED,'sélection différente de PREVIEW');
  const digest=hash(details);
  if(mode==='capture'){
    fs.writeFileSync(seal,digest,{flag:'wx',mode:0o600});
    return new Set();
  }
  check(bytes(seal).toString()===digest,'complément modifié');
  const base=baseline(proof.base);
  check(active(base.get('index.html')),'base inactive');
  const snapshot=JSON.parse(bytes(catalog)),mapping=JSON.parse(bytes(canonical));
  const day=JSON.parse(bytes('docs/territoires/audit.json')).today;
  check(!env.PUBLICATION_REFERENCE_DATE||day===env.PUBLICATION_REFERENCE_DATE,'jour incohérent');
  const pages=new Map([...base.keys()].filter(p=>/^auteurs\/[^/]+\/index\.html$/.test(p)).map(p=>[p,bytes(p).toString()]));
  const input={base,snapshot,mapping,day,pages,proof,details};
  const changes=plan(input);
  const hashes=JSON.parse(base.get(sourceHashes));
  for(const {event_id:id} of proof.selected){
    hashes[id]=hash(proof.source.find(r=>r.id===id));
    const page=bytes(mapping[id]).toString();
    check(page.includes('data-event-id="'+id+'"')&&page.includes('<link rel="canonical" href="https://dedicalivres.fr/'+mapping[id]+'">'),'fiche canonique incohérente');
  }
  check(same(hashes,JSON.parse(bytes(sourceHashes))),'empreintes publiques divergentes');
  const preview=previews(base,day);
  let actual=inventory(base);
  if(mode==='--apply'){
    check(!actual.size&&!fs.existsSync(manifest),'projection préalable');
    for(const [p,b] of changes){
      check(fs.realpathSync(path.dirname(p))===path.resolve(path.dirname(p)),'répertoire invalide');
      const tmp=p+'.dedi27-tmp';
      fs.writeFileSync(tmp,b,{flag:'wx',mode:0o644});
      fs.renameSync(tmp,p);
    }
    actual=inventory(base);
  }
  const record={capture:digest,day,preview,files:verify(input,actual)};
  // Bind the entire generated diff across git add and commit, including new paths.
  const paths=new Set([...git('diff','--no-renames','--name-only','-z',proof.base,'--').split('\0'),
    ...git('ls-files','--others','--exclude-standard','-z').split('\0')].filter(Boolean));
  if(mode==='staged'||mode==='committed'){
    // Compare the actual Git blobs as well, even with clean/smudge filters.
    const tree=gitBlobs(process.cwd(),mode==='staged'?'':'HEAD',[...paths].filter(p=>fs.existsSync(p)));
    for(const [p,b] of tree)check(b.equals(bytes(p)),'blob différent '+p);
  }
  record.scope=hash([...paths].sort().map(p=>[p,fs.existsSync(p)?hash(bytes(p)):null]));
  if(mode==='--apply')fs.writeFileSync(manifest,JSON.stringify(record),{flag:'wx',mode:0o600});
  check(same(JSON.parse(bytes(manifest)),record),'manifest altéré');
  return new Set([...actual.keys(),...Object.keys(preview)]);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url&&enabled()){
  const paths=await publication(process.argv[2]);
  console.log('PASS DEDI27',process.argv[2],paths.size,'chemins');
}
