import {suivreIdentite} from './session-events.mjs';
const client=window.getDedicalivresSupabaseClient?.();
const INTERVALLE=30000, unit={soumissions:'à valider',presences:'à modérer',veille:'à relire',auteurs:'à relire',temoignages:'à modérer',file:'à traiter',communaute:'à traiter'};
let generation=0, running=false, relance=false, values=null, checkedAt=0, message='Connexion administrateur requise pour les compteurs.';
const now=()=>Date.now(), visible=()=>document.visibilityState==='visible';
function parisDay(){const p=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(x=>p.find(y=>y.type===x)?.value).join('-')}
function valid(session){return typeof session?.user?.id==='string'&&typeof session.access_token==='string'&&Number.isFinite(session.expires_at)&&session.expires_at*1000>now()}
function count(r){return !r?.error&&Number.isSafeInteger(r?.count)&&r.count>=0?r.count:null}
function sum(...xs){return xs.every(Number.isSafeInteger)?xs.reduce((a,b)=>a+b,0):null}
function paint(){
 const s=values||{};
 const all={...s,file:sum(s.soumissions,s.presences),communaute:sum(s.auteurs,s.temoignages)};
 for(const b of document.querySelectorAll('[data-dash-count]')){
  const k=b.dataset.dashCount,n=all[k],ok=Number.isSafeInteger(n),small=b.classList.contains('dash-count-small');
  b.textContent=ok?String(n)+(small?'':' '+unit[k]):'—';
  b.dataset.state=ok?(n?'active':'empty'):'unknown';
  b.setAttribute('aria-label',ok?n+' '+unit[k]:'Compteur non disponible');
  b.title=k==='file'?'Total des soumissions et présences en attente (veille séparée)':k==='veille'?'Candidatures futures de veille à relire (pas les événements soumis)':'';
 }
 const el=document.getElementById('dash-soumissions-count');
 if(el){
  const at=checkedAt?new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Europe/Paris'}).format(new Date(checkedAt)):null;
  el.textContent=at?'Compteurs actualisés à '+at+' (Paris) · Actualisation automatique toutes les 30 s. La veille est comptée séparément.':message;
 }
}
function clear(msg='Connexion administrateur requise pour les compteurs.'){++generation;values=null;checkedAt=0;message=msg;paint();}
async function refresh(){
 if(!visible()||!client?.auth)return;
 if(running){relance=true;return}
 running=true;const g=generation;
 try{
  const a=await client.auth.getSession(),session=a.data?.session;
  if(g!==generation)return;
  if(a.error||!valid(session)){clear();return}
  const u=await client.auth.getUser();
  if(g!==generation)return;
  if(u.error||u.data?.user?.id!==session.user.id){clear();return}
  const role=await client.from('admin_users').select('user_id').eq('user_id',session.user.id).limit(1);
  if(g!==generation)return;
  if(role.error||!role.data?.some(r=>r.user_id===session.user.id)){clear('Rôle administrateur requis.');return}
  const day=parisDay(), head=(table,cols='id')=>client.from(table).select(cols,{count:'exact',head:true});
  const queries={
   soumissions:head('events').eq('validated',false).eq('rejected',false),
   presences:head('event_authors_presence','id,events!inner(id)').not('validated','is',true).not('rejected','is',true).is('archived_at',null),
   veille:head('admin_watch_candidates').in('workflow_status',['review','ready']).or('start_date.gte.'+day+',end_date.gte.'+day),
   auteurs:head('author_profile_submissions').eq('status','pending'),
   temoignages:head('testimonials').not('validated','is',true).not('rejected','is',true).is('archived_at',null)
  };
  const entries=await Promise.all(Object.entries(queries).map(async([k,q])=>{try{return [k,count(await q)]}catch{return [k,null]}}));
  if(g!==generation||!visible())return;
  const again=await client.from('admin_users').select('user_id').eq('user_id',session.user.id).limit(1),latest=await client.auth.getSession(),active=latest.data?.session;
  if(g!==generation||!visible())return;
  if(again.error||!again.data?.some(r=>r.user_id===session.user.id)||latest.error||!valid(active)||active.user.id!==session.user.id||active.access_token!==session.access_token){clear();return}
  values=Object.fromEntries(entries);checkedAt=now();paint();
 }catch{if(g===generation)clear('Compteurs indisponibles. Nouvelle tentative automatique.')}
 finally{running=false;if(relance){relance=false;setTimeout(()=>{if(visible())void refresh()},0)}}
}
const suivre=suivreIdentite();
client?.auth.onAuthStateChange?.((ev,session)=>{const a=suivre(ev,session);if(a==='ignorer')return;clear();if(a==='recharger')setTimeout(()=>void refresh(),0)});
document.addEventListener('visibilitychange',()=>visible()?void refresh():clear());
document.addEventListener('v12-dashboard-render',()=>{paint();if(visible()&&!running&&(!checkedAt||now()-checkedAt>INTERVALLE))void refresh()});
document.addEventListener('v12-dashboard-badges',paint);
window.addEventListener('focus',()=>{if(visible()&&!running&&(!checkedAt||now()-checkedAt>5000))void refresh()});
setInterval(()=>{if(visible())void refresh()},INTERVALLE);
paint();void refresh();