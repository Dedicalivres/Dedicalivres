import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{40}$/;
const FINGERPRINT=/^[0-9a-f]{64}$/;
export const GATES=['Validate generated scope','Verify production deployment','Recheck source after deployment','Mark jobs successful'];
const safeRun=id=>Number.isSafeInteger(id)&&id>0;
const ensure=(x,msg)=>{if(!x)throw Error(msg)};
function validBatch(b){
 ensure(b&&UUID.test(b.ticket)&&Array.isArray(b.ids)&&b.ids.length>=1&&b.ids.length<=3&&new Set(b.ids).size===b.ids.length&&b.ids.every(id=>UUID.test(id))&&SHA.test(b.head_sha),'REL04 état invalide');
 return b;
}
export function previewFingerprint(log,ids){
 const lines=log.split(/\r?\n/).map(x=>x.replace(/^\d{4}-\d{2}-\d{2}T[^ ]+Z\s+/, '').trim());
 const lots=lines.filter(x=>x.startsWith('Lot manuel : '));
 const prints=lines.filter(x=>x.startsWith('Empreinte PREVIEW : '));
 ensure(lots.length===1&&prints.length===1&&lines.filter(x=>x==='PREVIEW lecture seule : aucune réservation ni publication').length===1,'REL04 attestation PREVIEW absente ou ambiguë');
 const proof=lots[0].slice('Lot manuel : '.length).split(' | ').map(line=>line.split(' '));
 ensure(proof.length===ids.length&&proof.every((x,i)=>x.length===4&&x[0]===ids[i]&&x[1]==='validation'&&x[2]==='PENDING'&&UUID.test(x[3]))&&new Set(proof.map(x=>x[3])).size===ids.length,'REL04 périmètre PREVIEW incompatible');
 const fingerprint=prints[0].slice('Empreinte PREVIEW : '.length);
 ensure(FINGERPRINT.test(fingerprint),'REL04 empreinte invalide');
 return fingerprint;
}
export function assertRun(run,id){
 ensure(run?.id===id&&run.event==='workflow_dispatch'&&run.head_branch==='main'&&run.run_attempt===1&&run.path?.split('@')[0]==='.github/workflows/publish-events.yml','REL04 run non corrélé');
 if(run.status!=='completed')return false;
 ensure(run.conclusion==='success','REL04 run en échec');
 return true;
}
export function assertJobs(jobs,preview){
 ensure(Array.isArray(jobs)&&jobs.length===2,'REL04 jobs inattendus');
 const active=jobs.filter(j=>j.name===(preview?'manual-preview':'publish'));
 const skipped=jobs.filter(j=>j.name===(preview?'publish':'manual-preview'));
 ensure(active.length===1&&skipped.length===1&&active[0].conclusion==='success'&&skipped[0].conclusion==='skipped','REL04 mauvais job');
 for(const name of preview?['Preview selected publication jobs (read-only)']:GATES){
  const steps=active[0].steps?.filter(x=>x.name===name)??[];
  ensure(steps.length===1&&steps[0].conclusion==='success','REL04 gate manquante : '+name);
 }
 return active[0];
}
// One bounded action per wake, no polling loop. A persisted dispatching phase is ambiguous and must STOP,
// whereas persisted run IDs permit deterministic resumption. No auto retry, no cancel, no new job after completion in same run.
export async function tick({db,gh,excluded,now=()=>Date.now()}){
 let state=await db('rel04_status',{});
 ensure(state&&typeof state.armed==='boolean','REL04 état indisponible');
 if(!state.armed)return state.halted?'HALTED':'DISARMED';
 let b=state.active;
 try {
  if(!b){
   if(await gh.concurrent())return 'WAIT concurrent publication';
   state=await db('rel04_reserve',{p_head:await gh.head(),p_excluded_events:excluded});
   b=state.active;
   if(!b)return 'EMPTY';
  }
  validBatch(b);
  if(['preview_dispatching','execute_dispatching'].includes(b.phase))throw Error('REL04 dispatch incertain, revue humaine obligatoire');
  if(['reserved','preview_passed'].includes(b.phase)){
   ensure(await gh.head()===b.head_sha,'REL04 HEAD a changé');
   if(await gh.concurrent())return 'WAIT concurrent publication';
   const preview=b.phase==='reserved';
   if(!preview)ensure(FINGERPRINT.test(b.fingerprint)&&safeRun(b.preview_run),'REL04 preuve PREVIEW manquante');
   const stage=preview?'preview':'execute';
   state=await db('rel04_step',{p_ticket:b.ticket,p_from:b.phase,p_to:stage+'_dispatching'});
   ensure(state.active?.phase===stage+'_dispatching'&&state.active.ticket===b.ticket,'REL04 checkpoint non confirmé');
   const inputs={manual_mode:stage,manual_job_ids:b.ids.join(',')};
   if(!preview){inputs.manual_preview_fingerprint=b.fingerprint;inputs.manual_confirmation='EXECUTE';inputs.rel04_ticket=b.ticket;}
   const runId=await gh.dispatch(inputs);
   ensure(safeRun(runId),'REL04 dispatch sans identifiant certain');
   state=await db('rel04_step',{p_ticket:b.ticket,p_from:stage+'_dispatching',p_to:stage+'_running',p_run:runId});
   ensure(state.active?.phase===stage+'_running'&&state.active[stage+'_run']===runId,'REL04 run non enregistré');
   return 'DISPATCH '+stage+' '+runId;
  }
  if(['preview_running','execute_running'].includes(b.phase)){
   const preview=b.phase==='preview_running',runId=preview?b.preview_run:b.execute_run;
   ensure(safeRun(runId),'REL04 run absent');
   const run=await gh.run(runId);
   if(!assertRun(run,runId)){
    ensure(now()-Date.parse(b.updated_at)<2*60*60*1000,'REL04 run non terminé après 2h');
    return 'WAIT '+runId;
   }
   const job=assertJobs(await gh.jobs(runId),preview);
   if(preview){
    ensure(run.head_sha===b.head_sha&&await gh.head()===b.head_sha,'REL04 HEAD a changé depuis PREVIEW');
    const fp=previewFingerprint(await gh.logs(job.id),b.ids);
    state=await db('rel04_step',{p_ticket:b.ticket,p_from:b.phase,p_to:'preview_passed',p_fingerprint:fp});
    ensure(state.active?.fingerprint===fp&&state.active.phase==='preview_passed','REL04 preuve PREVIEW non persistée');
    return 'PREVIEW PASS';
   }
   ensure(run.head_sha===b.head_sha,'REL04 départ EXECUTE incorrect');
   const head=await gh.head();
   ensure(SHA.test(head),'REL04 HEAD illisible');
   state=await db('rel04_finish',{p_ticket:b.ticket,p_run:runId,p_sha:head});
   ensure(state.active===null&&state.armed===true,'REL04 readback non confirmé');
   return 'SUCCESS '+b.ids.length;
  }
  throw Error('REL04 phase inconnue');
 }catch(error){
  // If a concurrent run has already changed DB state, never overwrite its checkpoint.
  try{
   const fresh=await db('rel04_status',{});
   if(fresh.armed&&fresh.active?.ticket===b?.ticket)
    await db('rel04_halt',{p_ticket:b?.ticket??null,p_reason:String(error.message).slice(0,200)});
  }catch{ /* durable phase still protects against re-dispatch; next run checks */ }
  throw error;
 }
}
export function githubAdapter(token,repo,fetcher=fetch){
 ensure(token&&/^[\w.-]+\/[\w.-]+$/.test(repo),'REL04 configuration GitHub invalide');
 const base='https://api.github.com/repos/'+repo;
 const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10'};
 async function req(path,opts={}){
  const r=await fetcher(base+path,{...opts,headers:{...headers,...opts.headers},signal:AbortSignal.timeout(30000)});
  ensure(r.ok,'REL04 GitHub HTTP '+r.status); return r;
 }
 const json=async path=>(await req(path)).json();
 return {
  async concurrent(){
   const data=await json('/actions/workflows/publish-events.yml/runs?event=workflow_dispatch&per_page=100');
   ensure(Array.isArray(data.workflow_runs),'REL04 liste runs invalide');
   // Fail closed on incomplete first page containing active runs; older running runs also checked by status filters.
   for(const status of ['queued','in_progress','requested','waiting','pending','action_required']){
    const x=await json('/actions/workflows/publish-events.yml/runs?event=workflow_dispatch&status='+status+'&per_page=1');
    ensure(Number.isInteger(x.total_count),'REL04 statut illisible');
    if(x.total_count>0)return true;
   }
   return data.workflow_runs.some(r=>r.status!=='completed');
  },
  async head(){const x=await json('/git/ref/heads/main');ensure(SHA.test(x.object?.sha),'REL04 main inaccessible');return x.object.sha;},
  async dispatch(inputs){
   const r=await req('/actions/workflows/publish-events.yml/dispatches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs})});
   ensure(r.status===200,'REL04 aucun identifiant de dispatch fiable');
   const x=await r.json();ensure(safeRun(x.workflow_run_id),'REL04 dispatch sans run ID');return x.workflow_run_id;
  },
  run:id=>json('/actions/runs/'+id),
  async jobs(id){const x=await json('/actions/runs/'+id+'/attempts/1/jobs?per_page=100');ensure(x.total_count===x.jobs?.length,'REL04 jobs incomplets');return x.jobs;},
  async logs(id){ensure(safeRun(id),'REL04 job ID invalide');const r=await req('/actions/jobs/'+id+'/logs');return r.text();}
 };
}
export function supabaseAdapter(url,key,fetcher=fetch){
 ensure(url==='https://pwyetrqyiaxpzjrafpvb.supabase.co'&&key,'REL04 configuration Supabase invalide');
 return async (name,payload)=>{
  ensure(/^rel04_[a-z]+$/.test(name),'REL04 RPC interdite');
  const r=await fetcher(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
  ensure(r.ok,'REL04 Supabase HTTP '+r.status+' ('+name+')');
  return r.json();
 };
}
async function main(){
 ensure(process.env.REL04_ENABLED==='true'&&process.env.PUBLICATION_AUTOMATION_ENABLED==='false','REL04 variable de sécurité incorrecte');
 ensure(process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_REF==='refs/heads/main'&&['schedule','workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME),'REL04 contexte non autorisé');
 const legacy=JSON.parse(fs.readFileSync('scripts/event-publisher/legacy-enriched-events.json','utf8')).events;
 ensure(Object.keys(legacy).length===282,'REL04 manifeste legacy invalide');
 const {excludedIds}=await import('./retired-test-policy.mjs');
 const excluded=[...new Set([...Object.keys(legacy),...excludedIds()])];
 ensure(excluded.every(x=>UUID.test(x)),'REL04 exclusion invalide');
 const result=await tick({db:supabaseAdapter(process.env.SUPABASE_URL,process.env.SUPABASE_SECRET_KEY),gh:githubAdapter(process.env.GITHUB_TOKEN,process.env.GITHUB_REPOSITORY),excluded});
 console.log('REL04 '+result);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(e=>{console.error(e.message);process.exitCode=1;});

