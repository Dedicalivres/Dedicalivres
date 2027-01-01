// Hosted author correction publisher. Source journal read-only; state checkpoints are a separate RPC.
// No automatic event publication and no REL04 arming. Pure projection and injectable orchestration.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {publicVisual} from './author-static-page.mjs';
import {projectAuthorVisual} from './project-author-visual.mjs';
import {projectAuthorEditorial} from './project-author-editorial.mjs';
import {verifyPagesFiles} from './verify-publication-deployment.mjs';

const sha=x=>createHash('sha256').update(x).digest('hex');
const isSha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validSlug=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,119}$/.test(x);
const isUuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const eql=(a,b)=>same(stable(a),stable(b));
const halt=(code)=>{const e=new Error(code);e.code=code;throw e;};
const filesFor=slug=>{if(!validSlug(slug))halt('generation');return ['auteurs/'+slug+'/index.html','auteurs/index.html','dedi27/decouvrir-public.json']};
const fingerprint=(claim,files)=>sha(JSON.stringify(stable({ticket:claim.ticket,source_hash:claim.source_hash,base_sha:claim.base_sha,files})));

export function planAuthorSync({claim,readFile,referenceDate}){
 if(!isUuid(claim?.ticket)||!isUuid(claim.auteur)||!isSha(claim.base_sha)||!isHash(claim.source_hash)||!Array.isArray(claim.steps)||claim.steps.length<1||claim.steps.length>5||!same(claim.keys,claim.steps.map(x=>x.key)))halt('generation');
 const paths=filesFor(claim.slug),initial=Object.fromEntries(paths.map(p=>[p,readFile(p)]));
 if(paths.some(p=>typeof initial[p]!=='string'))halt('generation');
 let projected={...initial},previous=null;
 for(const step of claim.steps){
  const b=step.before,a=step.after;
  if(!b||!a||b.id!==claim.auteur||a.id!==claim.auteur||b.slug!==claim.slug||a.slug!==claim.slug||b.published!==true||a.published!==true||b.validated!==true||a.validated!==true||b.merged_into||a.merged_into||!['apply','restore'].includes(step.step)||previous&&!eql(previous,b))halt('generation');
  const shared={canonicalHtml:projected[paths[0]],indexHtml:projected[paths[1]],discoveryJson:projected[paths[2]]};
  if(step.kind==='visual'){
   const v=publicVisual(b);
   projected=projectAuthorVisual({...shared,author:a,before:{slug:b.slug,url:v.url||null,label:v.label||null,kind:v.kind},operation:step.step==='restore'?'restore':step.action,approvedRef:step.step==='restore'?a.avatar_url:undefined});
  }else if(step.kind==='editorial'&&step.action==='edit'){
   projected=projectAuthorEditorial({...shared,baseHtml:readFile('author.html'),before:b,after:a,referenceDate});
  }else halt('generation');
  if(!eql(Object.keys(projected).sort(),paths.slice().sort())||paths.some(p=>typeof projected[p]!=='string'))halt('generation');previous=a;
 }
 // If an approved correction was itself restored before any publication, preserve the original
 // bytes (including legacy harmless formatting); the full intermediate chain was still checked.
 const net=x=>Object.fromEntries(Object.entries(x).filter(([k])=>k!=='updated_at'));
 if(eql(net(claim.steps[0].before),net(previous)))projected=initial;
 const files=paths.map(p=>({path:p,before:sha(initial[p]),after:sha(projected[p])}));
 return {files,changed:files.filter(f=>f.before!==f.after).map(f=>f.path),contents:projected,fingerprint:fingerprint(claim,files)};
}
export function validateManifest(claim){
 if(!isSha(claim?.base_sha)||!isSha(claim.commit_sha)||!isHash(claim.fingerprint)||!Array.isArray(claim.files)||claim.files.length!==3||!same(claim.files.map(f=>f.path),filesFor(claim.slug))||claim.files.some(f=>!isHash(f.before)||!isHash(f.after))||fingerprint(claim,claim.files)!==claim.fingerprint)halt('proof_conflict');
 const changed=claim.files.filter(f=>f.before!==f.after).map(f=>f.path);
 if((changed.length>0)===(claim.commit_sha===claim.base_sha))halt('proof_conflict');
 return changed;
}
export function verifyCommitScope(claim,git){
 const changed=validateManifest(claim);
 if(git.head()!==claim.commit_sha||git.remoteHead()!==claim.commit_sha||!git.clean())halt('remote_conflict');
 if(changed.length){
  if(git.parent(claim.commit_sha)!==claim.base_sha||!same(git.changed(claim.base_sha,claim.commit_sha).sort(),changed.slice().sort()))halt('proof_conflict');
  git.checkDiff(claim.base_sha,claim.commit_sha);
 }
 for(const f of claim.files)if(sha(git.blob(claim.base_sha,f.path))!==f.before||sha(git.blob(claim.commit_sha,f.path))!==f.after||sha(git.read(f.path))!==f.after)halt('proof_conflict');
 return true;
}
const assertTrue=v=>{if(v!==true)halt('source_conflict');};

export async function runHosted({rpc,git,pages,now=()=>Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),referenceDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date()),verifyAttempts=8,waitMs=10000}){
 let claim,ticket,phase,reason='preflight';
 try{
  const head=git.head();if(!isSha(head)||git.remoteHead()!==head||!git.clean())halt('remote_conflict');
  claim=await rpc('v12_author_sync_claim',{p_head:head});
  if(!claim||typeof claim.phase!=='string')halt('preflight');
  if(['disabled','waiting','idle','halted'].includes(claim.phase))return {phase:claim.phase};
  ticket=claim.ticket;phase=claim.phase;
  if(!isUuid(ticket)||!isHash(claim.source_hash)||!isSha(claim.base_sha))halt('preflight');
  const recheck=async current=>assertTrue(await rpc('v12_author_sync_recheck',{p_id:ticket,p_source:claim.source_hash,p_phase:current}));
  const step=async next=>{assertTrue(await rpc('v12_author_sync_step',{p_id:ticket,p_source:claim.source_hash,p_from:phase,p_to:next,p_commit:claim.commit_sha}));phase=next;};
  if(phase==='reserved'){
   reason='generation';if(head!==claim.base_sha)halt('remote_conflict');await recheck('reserved');
   const p=planAuthorSync({claim,readFile:f=>git.read(f).toString('utf8'),referenceDate});
   for(const name of p.changed)git.write(name,p.contents[name]);
   if(!same(git.workChanges().sort(),p.changed.slice().sort()))halt('proof_conflict');
   let commit=head;
   if(p.changed.length){git.checkWork();git.stage(p.changed);if(!same(git.stagedChanges().sort(),p.changed.slice().sort()))halt('proof_conflict');git.commit();commit=git.head();}
   claim={...claim,commit_sha:commit,files:p.files,fingerprint:p.fingerprint};validateManifest(claim);
   if(!isSha(commit)||!git.clean()||git.remoteHead()!==head)halt('remote_conflict');
   if(p.changed.length){if(git.parent(commit)!==head||!same(git.changed(head,commit).sort(),p.changed.slice().sort()))halt('proof_conflict');git.checkDiff(head,commit);}
   for(const f of p.files)if(sha(git.blob(head,f.path))!==f.before||sha(git.blob(commit,f.path))!==f.after)halt('proof_conflict');
   reason='source_conflict';assertTrue(await rpc('v12_author_sync_plan',{p_id:ticket,p_source:claim.source_hash,p_base:head,p_commit:commit,p_fingerprint:p.fingerprint,p_files:p.files}));
   phase='planned';await recheck(phase);
   if(git.remoteHead()!==head)halt('remote_conflict');
   if(commit!==head){
    reason='ambiguous_push';
    try{git.push();}catch{if(git.remoteHead()!==commit)halt('ambiguous_push');}
   }
   if(git.remoteHead()!==commit)halt('remote_conflict');
   verifyCommitScope(claim,git);reason='source_conflict';await step('pushed');
  }else if(phase==='planned'){
   // An interrupted push is never attempted twice. Exact remote commit => resume proof only.
   reason='ambiguous_push';validateManifest(claim);
   if(head!==claim.commit_sha)halt('ambiguous_push');
   verifyCommitScope(claim,git);await recheck(phase);reason='source_conflict';await step('pushed');
  }
  if(phase==='pushed'){
   reason='proof_conflict';verifyCommitScope(claim,git);await recheck(phase);
   if(claim.commit_sha===claim.base_sha){await step('pages_requested');}
   else{
    reason='pages_config';if(await pages.config()!==true)halt('pages_config');
    if(git.remoteHead()!==claim.commit_sha)halt('remote_conflict');
    await step('pages_dispatching');
    // Durable checkpoint BEFORE network call. No automatic re-request on lost response.
    let response;try{response=await pages.request();}catch{return {phase:'pages_dispatching',ticket};}
    if(response!==201){reason='pages_request';halt('pages_request');}
    reason='source_conflict';await step('pages_requested');
   }
  }
  if(!['pages_requested','pages_dispatching'].includes(phase))halt('unexpected');
  reason='proof_conflict';verifyCommitScope(claim,git);
  const started=Date.parse(claim.updated_at||'');
  let proof=null;
  for(let i=0;i<verifyAttempts;i++){
   if(git.remoteHead()!==claim.commit_sha)halt('remote_conflict');
   await recheck(phase);
   try{proof=await pages.verify(claim.commit_sha,claim.files.map(f=>f.path));break;}catch{if(i+1<verifyAttempts)await sleep(waitMs);}
  }
  if(!proof){
   if(Number.isFinite(started)&&now()-started>2*60*60*1000)halt('pages_request');
   return {phase,ticket};
  }
  if(proof.sha!==claim.commit_sha||proof.verified!==true||proof.file_count!==3||!Number.isSafeInteger(proof.pages_run_id)||proof.pages_run_id<1)halt('proof_conflict');
  // Fourth gate: exact source and exact Git/files again after online proof.
  verifyCommitScope(claim,git);reason='source_conflict';await recheck(phase);
  assertTrue(await rpc('v12_author_sync_finish',{p_id:ticket,p_source:claim.source_hash,p_commit:claim.commit_sha,p_fingerprint:claim.fingerprint,p_pages_run:proof.pages_run_id,p_files:claim.files}));
  return {phase:'confirmed',ticket,commit:claim.commit_sha,pages_run:proof.pages_run_id};
 }catch(e){
  const codes=new Set(['preflight','generation','source_conflict','remote_conflict','ambiguous_push','pages_config','pages_request','proof_conflict','unexpected','interrupted']);
  const code=codes.has(e?.code)?e.code:reason;
  if(ticket)try{await rpc('v12_author_sync_halt',{p_id:ticket,p_reason:code});}catch{/* Durable reservation/plan prevents duplicate pushes; no raw response/log. */}
  return {phase:'halted',ticket:ticket||null,reason:code};
 }
}
export function hostGit(root){
 const run=(args,encoding='utf8')=>execFileSync('git',args,{cwd:root,encoding,stdio:['ignore','pipe','pipe']});
 const abs=p=>{if(!/^[a-zA-Z0-9_./-]+$/.test(p)||p.startsWith('/')||p.split('/').includes('..'))halt('generation');
  const dest=path.join(root,p);if(!fs.lstatSync(dest).isFile()||fs.lstatSync(dest).isSymbolicLink()||!fs.realpathSync(dest).startsWith(root+path.sep))halt('generation');return dest;};
 const split=x=>x.split('\0').filter(Boolean);
 return {head:()=>run(['rev-parse','HEAD']).trim(),remoteHead:()=>{const x=run(['ls-remote','origin','refs/heads/main']).trim().split(/\s+/);if(x.length!==2||x[1]!=='refs/heads/main'||!isSha(x[0]))halt('remote_conflict');return x[0];},
  clean:()=>!run(['status','--porcelain=v1','--untracked-files=all']).trim(),
  read:p=>fs.readFileSync(abs(p)),write:(p,v)=>fs.writeFileSync(abs(p),v),
  workChanges:()=>split(run(['status','--porcelain=v1','-z','--untracked-files=all'])).map(s=>{if(!/^ M /.test(s))halt('proof_conflict');return s.slice(3);}),
  stagedChanges:()=>split(run(['diff','--cached','--name-only','-z'])),stage:ps=>run(['add','--',...ps]),
  checkWork:()=>run(['diff','--check']),commit:()=>{run(['config','user.name','github-actions[bot]']);run(['config','user.email','41898282+github-actions[bot]@users.noreply.github.com']);run(['commit','-m','chore(auteur): synchroniser correction validée']);},
  parent:s=>{const parts=run(['rev-list','--parents','-n1',s]).trim().split(' ');if(parts.length!==2)halt('proof_conflict');return parts[1];},
  changed:(a,b)=>split(run(['diff','--name-only','-z',a,b])),checkDiff:(a,b)=>run(['diff','--check',a,b]),blob:(s,p)=>run(['show',s+':'+p],null),
  push:()=>run(['push','origin','HEAD:main'])};
}
async function hostMain(){
 if(process.env.AUTHOR_SYNC_ENABLED!=='true')return {phase:'disabled'};
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!=='Dedicalivres/Dedicalivres'||process.env.GITHUB_REF!=='refs/heads/main'||process.env.SUPABASE_URL!=='https://pwyetrqyiaxpzjrafpvb.supabase.co'||!process.env.SUPABASE_SECRET_KEY||!process.env.GITHUB_TOKEN)halt('preflight');
 const secret=process.env.SUPABASE_SECRET_KEY,token=process.env.GITHUB_TOKEN,repository=process.env.GITHUB_REPOSITORY;
 const rpc=async(name,args)=>{
  const headers={apikey:secret,'Content-Type':'application/json'};if(!secret.startsWith('sb_secret_'))headers.Authorization='Bearer '+secret;
  const r=await fetch(process.env.SUPABASE_URL+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),signal:AbortSignal.timeout(20000),redirect:'error'});if(!r.ok)halt('source_conflict');return r.json();
 };
 const gh=async(endpoint,method='GET')=>fetch('https://api.github.com/repos/'+repository+endpoint,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(20000),redirect:'error'});
 const pages={config:async()=>{const r=await gh('/pages');if(!r.ok)return false;const j=await r.json();return j.build_type==='legacy'&&j.source?.branch==='main'&&j.source?.path==='/';},request:async()=>{const r=await gh('/pages/builds','POST');return r.status;},verify:(sha,paths)=>verifyPagesFiles({sha,paths,repository,token})};
 return runHosted({rpc,git:hostGit(fs.realpathSync(process.cwd())),pages});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const r=await hostMain();console.log(JSON.stringify(r));if(r.phase==='halted')process.exitCode=1;}catch{console.error('AUTHOR_SYNC_STOP');process.exitCode=1;}
}
