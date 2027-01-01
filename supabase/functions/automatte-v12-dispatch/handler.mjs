// Pure Edge handler. Dependencies injectable for offline tests; no API tokens in source.
const ORIGIN='https://dedicalivres.fr';
const SUPABASE='https://pwyetrqyiaxpzjrafpvb.supabase.co';
const REPO='Dedicalivres/automatte-veille';
const GH='https://api.github.com/repos/'+REPO+'/actions';
const WF=GH+'/workflows/veille.yml';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const runId=n=>Number.isSafeInteger(n)&&n>0;
const running=['queued','in_progress','requested','waiting','pending'];
const conclusions=['success','failure','cancelled','skipped','timed_out','action_required','neutral','stale','startup_failure'];
const knownCodes=new Set(['admin_required','gate_closed','flight_in_progress','budget_exhausted','preview_limit','ticket_absent','preview_expired','phase_changed','transition_denied','github_active','github_budget','github_precheck_unavailable','github_http_rejected','dispatch_ambiguous','github_confirmed','github_complete']);
const err=(code,status)=>Object.assign(new Error(code),{code,status});
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':ORIGIN,'Vary':'Origin'}})}
function validUrl(raw,kind,id){try{const u=new URL(raw);const host=kind==='api'?'https://api.github.com':'https://github.com';const p=(kind==='api'?'/repos/':'/')+REPO+'/actions/runs/'+id;return u.origin===host&&u.pathname.toLowerCase()===p.toLowerCase()&&!u.search&&!u.hash&&!u.username&&!u.password}catch{return false}}
function redactJob(j){if(j===null)return null;if(!j||!uuid.test(j.ticket)||!['reserved','submitted','unknown','blocked','completed'].includes(j.phase))throw err('invalid_journal',503);if(['submitted','completed'].includes(j.phase)&&!runId(j.run_id))throw err('invalid_journal',503);if(!['submitted','completed'].includes(j.phase)&&j.run_id!==null)throw err('invalid_journal',503);if(j.phase==='completed'&&!conclusions.includes(j.conclusion))throw err('invalid_journal',503);return {ticket:j.ticket,phase:j.phase,claimed_at:typeof j.claimed_at==='string'?j.claimed_at:null,changed_at:typeof j.changed_at==='string'?j.changed_at:null,run_id:j.run_id,code:knownCodes.has(j.code)?j.code:null,conclusion:conclusions.includes(j.conclusion)?j.conclusion:null}}
const int0=n=>Number.isSafeInteger(n)&&n>=0;
function redactStatus(s,gate){if(!s||typeof s.enabled!=='boolean'||![s.daily_cap,s.monthly_cap,s.daily_claims,s.monthly_claims].every(int0)||s.daily_cap<1||s.daily_cap>2||s.monthly_cap<1||s.monthly_cap>12)throw err('invalid_journal',503);return {enabled:gate&&s.enabled,daily_cap:s.daily_cap,monthly_cap:s.monthly_cap,daily_claims:s.daily_claims,monthly_claims:s.monthly_claims,job:redactJob(s.job)}}
export function createHandler({getEnv,fetcher=globalThis.fetch,now=()=>new Date()}){
 const call=(url,options={})=>fetcher(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 async function body(r){try{const t=await r.text();if(t.length>512000)throw Error();return JSON.parse(t)}catch{throw err('invalid_response',503)}}
 async function authenticate(req,anon){const header=req.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(header))throw err('admin_required',401);const r=await call(SUPABASE+'/auth/v1/user',{headers:{authorization:header,apikey:anon}});if(!r.ok)throw err('admin_required',401);const j=await body(r);if(!uuid.test(j.id))throw err('admin_required',401);return j.id;}
 async function rpc(key,name,p){const r=await call(SUPABASE+'/rest/v1/rpc/v12_automatte_dispatch_'+name,{method:'POST',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(p)});const j=await body(r);if(!r.ok){const code=knownCodes.has(j?.message)?j.message:r.status===403?'admin_required':r.status===404?'ticket_absent':r.status===409?'phase_changed':r.status===429?'budget_exhausted':'journal_unavailable';throw err(code,[400,401,403,404,409,422,429,503].includes(r.status)?r.status:503)}return j}
 const githubHeaders=token=>({accept:'application/vnd.github+json',authorization:'Bearer '+token,'X-GitHub-Api-Version':'2026-03-10'});
 async function githubGet(token,url){const response=await call(url,{headers:githubHeaders(token)});if(!response.ok)throw err('github_precheck_unavailable',503);return body(response)}
 function monthStart(){const d=now();return d.toISOString().slice(0,7)+'-01T00:00:00Z'}
 async function precheck(token,cap){
  // Read only: check allowlisted workflow, five nonterminal queues, and manual dispatch count observed on GitHub.
  const workflow=await githubGet(token,WF);if(workflow.path!=='.github/workflows/veille.yml'||workflow.state!=='active'||!runId(workflow.id))throw err('github_precheck_unavailable',503);
  const count=async params=>{const r=await githubGet(token,WF+'/runs?'+new URLSearchParams({...params,per_page:'1'}));if(!int0(r.total_count))throw err('github_precheck_unavailable',503);return r.total_count};
  const reads=await Promise.all(running.map(status=>count({status})));if(reads.some(n=>n>0))throw err('github_active',409);
  if(await count({event:'workflow_dispatch',created:'>='+monthStart()})>=cap)throw err('github_budget',429);
 }
 const finish=(key,actor,ticket,expected,phase,code,run_id=null,conclusion=null)=>rpc(key,'finish',{p_actor:actor,p_ticket:ticket,p_expected:expected,p_phase:phase,p_code:code,p_run_id:run_id,p_conclusion:conclusion});
 async function finalPhase(key,actor,ticket,phase,code,id=null){try{return {job:redactJob(await finish(key,actor,ticket,'reserved',phase,code,id))}}catch{return {journal_unconfirmed:true,job:null,run_id:id,error:'journal_unconfirmed'}}}
 async function status(key,actor,token,envGate){const local=redactStatus(await rpc(key,'status',{p_actor:actor}),envGate&&!!token);if(!local.enabled||!local.job||local.job.phase!=='submitted')return local;
  try{const j=local.job;const gh=await githubGet(token,GH+'/runs/'+j.run_id);const same=gh.id===j.run_id&&gh.event==='workflow_dispatch'&&gh.head_branch==='main'&&['.github/workflows/veille.yml','.github/workflows/veille.yml@refs/heads/main'].includes(gh.path)&&String(gh.repository?.full_name||'').toLowerCase()===REPO.toLowerCase();if(!same)throw Error('wrong run');
   if(gh.status==='completed'&&conclusions.includes(gh.conclusion)){try{await finish(key,actor,j.ticket,'submitted','completed','github_complete',j.run_id,gh.conclusion)}catch{/* a simultaneous read may have finalized; no retry */}return {...redactStatus(await rpc(key,'status',{p_actor:actor}),envGate),github_status:'completed'};}
   if(!running.includes(gh.status))throw Error('unknown state');return {...local,github_status:gh.status};
  }catch{return {...local,github_status:'unavailable'}}
 }
 return async function handler(req){
  if(req.headers.get('origin')!==ORIGIN)return new Response('Forbidden',{status:403,headers:{'Cache-Control':'no-store'}});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Max-Age':'300','Vary':'Origin','Cache-Control':'no-store'}});
  if(req.method!=='POST')return json({error:'method_not_allowed'},405);
  try{
   if(Number(req.headers.get('content-length')||0)>2048)throw err('invalid_request',400);const raw=await req.text();if(raw.length>2048)throw err('invalid_request',400);let q;try{q=JSON.parse(raw)}catch{throw err('invalid_request',400)}
   if(!q||typeof q!=='object'||Array.isArray(q)||!['status','preview','confirm'].includes(q.action)||Object.keys(q).some(k=>!['action','ticket'].includes(k))||(q.action==='confirm'?!uuid.test(q.ticket):Object.hasOwn(q,'ticket')))throw err('invalid_request',400);
   const sb=getEnv('SUPABASE_URL'),anon=getEnv('SUPABASE_ANON_KEY'),key=getEnv('SUPABASE_SERVICE_ROLE_KEY');if(sb!==SUPABASE||!anon||!key)throw err('service_unavailable',503);
   const actor=await authenticate(req,anon); // no trusted UI-supplied actor
   const envGate=getEnv('AUTOMATTE_V12_DISPATCH_ENABLED')==='true';
   // Only consult the GitHub credential after membership check via service-only SQL.
   const local=redactStatus(await rpc(key,'status',{p_actor:actor}),envGate);
   const token=envGate&&local.enabled?getEnv('AUTOMATTE_V12_GITHUB_TOKEN'):null;
   if(q.action==='status')return json(await status(key,actor,token,envGate));
   if(!envGate||!local.enabled||!token)throw err('gate_closed',503);
   if(q.action==='preview'){const p=await rpc(key,'preview',{p_actor:actor});if(!uuid.test(p?.ticket)||!int0(p.daily_remaining)||!int0(p.monthly_remaining)||typeof p.expires_at!=='string')throw err('invalid_journal',503);return json({ticket:p.ticket,expires_at:p.expires_at,daily_remaining:p.daily_remaining,monthly_remaining:p.monthly_remaining});}
   const c=await rpc(key,'claim',{p_actor:actor,p_ticket:q.ticket});if(c?.claimed===false)return json({claimed:false,job:redactJob(c.job)});if(c?.claimed!==true||c.job?.phase!=='reserved'||c.job.ticket!==q.ticket||!int0(c.monthly_cap)||c.monthly_cap<1||c.monthly_cap>12)throw err('invalid_journal',503);
   // Reservation durable before any GitHub calls; an ambiguous state is never retried automatically.
   try{await precheck(token,c.monthly_cap)}catch(e){const code=['github_active','github_budget'].includes(e?.code)?e.code:'github_precheck_unavailable';return json(await finalPhase(key,actor,q.ticket,'blocked',code));}
   try{const check=redactStatus(await rpc(key,'status',{p_actor:actor}),getEnv('AUTOMATTE_V12_DISPATCH_ENABLED')==='true');if(!check.enabled||check.job?.ticket!==q.ticket||check.job.phase!=='reserved')return json(await finalPhase(key,actor,q.ticket,'blocked','gate_closed'))}catch{return json(await finalPhase(key,actor,q.ticket,'blocked','github_precheck_unavailable'))}
   let response;try{response=await call(WF+'/dispatches',{method:'POST',headers:{...githubHeaders(token),'content-type':'application/json'},body:JSON.stringify({ref:'main'})})}catch{return json(await finalPhase(key,actor,q.ticket,'unknown','dispatch_ambiguous'))}
   if(response.status!==200){const rejected=[400,401,403,404,409,422,429].includes(response.status);return json(await finalPhase(key,actor,q.ticket,rejected?'blocked':'unknown',rejected?'github_http_rejected':'dispatch_ambiguous'))}
   let result;try{result=await body(response);if(!runId(result.workflow_run_id)||!validUrl(result.run_url,'api',result.workflow_run_id)||!validUrl(result.html_url,'html',result.workflow_run_id))throw Error();}catch{return json(await finalPhase(key,actor,q.ticket,'unknown','dispatch_ambiguous'))}
   return json(await finalPhase(key,actor,q.ticket,'submitted','github_confirmed',result.workflow_run_id));
  }catch(e){return json({error:typeof e?.code==='string'&&(knownCodes.has(e.code)||['invalid_request','service_unavailable','invalid_journal','journal_unavailable','invalid_response'].includes(e.code))?e.code:'service_unavailable'},Number.isInteger(e?.status)&&e.status>=400&&e.status<=599?e.status:503)}
 }
}
