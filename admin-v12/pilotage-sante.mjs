import {suivreIdentite} from './session-events.mjs';
const result=(status,rows=[])=>({status,rows});
const safeCount=n=>Number.isSafeInteger(n)&&n>=0;
const sessionOK=s=>typeof s?.user?.id==='string'&&typeof s.access_token==='string'&&s.access_token.length>0&&Number.isFinite(s.expires_at)&&s.expires_at*1000>Date.now();
async function lireIdentite(client){
 if(!client?.auth||typeof client.from!=='function')return {status:'indisponible'};
 const s=await client.auth.getSession();
 if(s.error)return {status:'indisponible'};
 const session=s.data?.session;
 if(!sessionOK(session))return {status:'connexion'};
 const u=await client.auth.getUser();
 if(u.error)return {status:[401,403].includes(u.error.status)?'connexion':'indisponible'};
 if(u.data?.user?.id!==session.user.id)return {status:'connexion'};
 const a=await client.from('admin_users').select('user_id').eq('user_id',session.user.id).limit(1);
 if(a.error)return {status:'indisponible'};
 if(!a.data?.some(row=>row.user_id===session.user.id))return {status:'refusee'};
 return {status:'lecture',session};
}
const unavailable=label=>({label,status:'indisponible',detail:'Lecture non confirmée'});
const ok=(label,detail,status='lecture')=>({label,status,detail});
async function probe(label,reader){
 try{return await reader()}catch{return unavailable(label);}
}
async function count(client,table,label){
 const r=await client.from(table).select('id',{count:'exact',head:true});
 return !r.error&&safeCount(r.count)?ok(label,r.count+' enregistrements (registre lisible ; total, tous statuts)'):unavailable(label);
}
function decodePilot(label,data,author){
 if(typeof data?.armed!=='boolean'||(author?(data.halted!==null&&typeof data.halted!=='string'):typeof data.halted!=='boolean'))return unavailable(label);
 const value=author?data.pending:data.eligible;
 if(!safeCount(value))return unavailable(label);
 return ok(label,(data.halted?'Arrêt à contrôler':data.armed?'Armé':'Désarmé')+' · '+value+' admissible(s). Registre uniquement ; exécution hébergée non testée ici.',data.halted?'attention':data.armed?'lecture':'inactif');
}
async function pilot(client,rpc,label,author=false){
 const r=await client.rpc(rpc,{});
 return !r.error?decodePilot(label,r.data,author):unavailable(label);
}
async function reports(client){
 const r=await client.rpc('v12_automatte_rapports_lire',{});
 if(r.error||!Array.isArray(r.data?.latest)||!Array.isArray(r.data?.history))return unavailable('Auto-Matte · rapports');
 return ok('Auto-Matte · rapports',r.data.latest.length+' sources avec rapport disponible (dernier enregistré par source) ; '+r.data.history.length+' rapports dans la liste récente (pas le total).');
}
/** Aucun changement de données, aucune relance, aucun jeton ni identité retournés. */
export async function lireSante(client){
 try{
  const first=await lireIdentite(client);
  if(first.status!=='lecture')return result(first.status);
  const rows=await Promise.all([
   probe('Catalogue · toutes fiches',()=>count(client,'events','Catalogue · toutes fiches')),
   probe('File de publication · total des tâches',()=>count(client,'event_publication_jobs','File de publication · total des tâches')),
   probe('Veille · sources',()=>count(client,'admin_watch_sources','Veille · sources')),
   probe('Event Watch · alertes',()=>count(client,'admin_event_watch_alerts','Event Watch · alertes')),
   probe('Auto-Matte · rapports',()=>reports(client)),
   probe('Pilote événements REL04',()=>pilot(client,'rel04_admin_status','Pilote événements REL04')),
   probe('Pilote auteurs',()=>pilot(client,'v12_author_sync_admin_status','Pilote auteurs',true))
  ]);
  const last=await lireIdentite(client);
  if(last.status!=='lecture')return result(last.status);
  const {session:before}=first,{session:after}=last;
  if(!sessionOK(before)||!sessionOK(after)||after.user.id!==before.user.id||after.access_token!==before.access_token)return result('connexion');
  return result('lecture',rows);
 }catch{return result('indisponible');}
}
export function monterSante(client,doc=document){
 const root=doc.getElementById('sante-v12'),out=doc.getElementById('sante-v12-liste'),status=doc.getElementById('sante-v12-statut'),btn=doc.getElementById('sante-v12-actualiser');
 if(!root||!out||!status||!btn)return;
 const time=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
 let generation=0;
 const clear=message=>{++generation;out.replaceChildren();out.hidden=true;status.textContent=message;btn.disabled=false;};
 async function charger(){
  clear('Contrôle en cours…');const g=generation;btn.disabled=true;
  const r=await lireSante(client);
  if(g!==generation)return;
  if(r.status!=='lecture'){clear({indisponible:'Contrôle indisponible.',connexion:'Connexion ADMIN requise.',refusee:'Rôle administrateur requis.'}[r.status]||'Contrôle indisponible.');return;}
  for(const x of r.rows){
   const li=doc.createElement('li'),b=doc.createElement('strong');
   b.textContent=x.label+' — '+({lecture:'Lecture confirmée',indisponible:'Non vérifié',attention:'À contrôler',inactif:'Inactif'}[x.status]||'Non vérifié');
   li.append(b,doc.createTextNode(' : '+x.detail));out.append(li);
  }
  out.hidden=false;status.textContent='Contrôle de session ADMIN et des lectures à '+time.format(new Date())+' (Paris). Aucun test d’écriture ni de service hébergé.';btn.disabled=false;
 }
 btn.onclick=charger;
 const identity=suivreIdentite();
 client?.auth?.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer'&&ev!=='TOKEN_REFRESHED')return;clear('Session à revérifier.');if(change==='recharger'||ev==='TOKEN_REFRESHED')setTimeout(()=>{if(doc.visibilityState==='visible')void charger()},0)});
 doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')void charger();else clear('Contrôle suspendu.');});
 void charger();
}
if(typeof document!=='undefined'&&typeof window!=='undefined')monterSante(window.getDedicalivresSupabaseClient?.(),document);
