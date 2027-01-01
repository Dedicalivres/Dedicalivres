import {createOperationsPanel} from './veille-operations.mjs';
import {createReportsPanel} from './veille-rapports.mjs?v=20270101-automatte-dispatch';
import {createTransferPanel} from './veille-transfert.mjs';
import {suivreIdentite} from './session-events.mjs';
export const SOURCE_FIELDS='id,version,title,canonical_url,is_active,last_seen_at,analyses_count,observed_count,complete_count,review_count,rejected_count,duplicate_certain_count,duplicate_probable_count';
export const CANDIDATE_FIELDS='id,title,type,city,country,venue,start_date,end_date,workflow_status,source_id,canonical_origin_url';
export const labels={review:'À relire',ready:'Prête',submitted:'Soumise',handled:'Traitée',rejected:'Refusée',duplicate:'Doublon'};
export const norm=x=>String(x??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export function safeUrl(s){try{const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)return null;return u.href}catch{return null}}
export const host=s=>{try{return new URL(safeUrl(s)||'').hostname}catch{return ''}};
export const actionable=x=>['review','ready'].includes(x.workflow_status);
export const summary=(sources,candidates)=>({sources:sources.length,active:sources.filter(x=>x.is_active===true).length,aRelire:candidates.filter(actionable).length,sansLien:candidates.filter(x=>actionable(x)&&!x.source_id).length,lieuManquant:candidates.filter(x=>actionable(x)&&!String(x.venue??'').trim()).length});
export function filterRows(sources,candidates,{query='',active='',status='',link=''}={}){
 const q=norm(query), index=new Map(sources.map(s=>[s.id,s]));
 return {
  sources:sources.filter(s=>(!active||(active==='active'?s.is_active===true:s.is_active!==true))&&(!q||norm([s.title,host(s.canonical_url)].join(' ')).includes(q))),
  candidates:candidates.filter(c=>(!status||c.workflow_status===status)&&(!link||(link==='liee'?!!c.source_id:!c.source_id))&&(!q||norm([c.title,c.city,c.country,c.venue,c.type,host(c.canonical_origin_url),index.get(c.source_id)?.title].join(' ')).includes(q)))
 }
}
export async function readAll(client,table,fields,configure=() => {},stillActive=()=>true){
 const size=250,max=10000,rows=[];let total;
 for(let offset=0;offset<max;offset+=size){
  if(!stillActive())throw Error('Lecture interrompue.');
  let query=client.from(table).select(fields,{count:'exact'}).order('id',{ascending:true});
  query=configure(query)||query;const r=await query.range(offset,offset+size-1);
  if(!stillActive())throw Error('Lecture interrompue.');
  if(r.error||!Array.isArray(r.data)||!Number.isInteger(r.count)||r.count<0||r.count>max)throw Error('Registre indisponible ou volume hors limite.');
  if(total===undefined)total=r.count;if(total!==r.count)throw Error('Le registre a changé pendant la lecture. Actualisez.');
  rows.push(...r.data);if(rows.length>=total){if(rows.length!==total||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('Lecture incohérente. Actualisez.');return rows}
  if(r.data.length!==size)throw Error('Lecture incomplète. Actualisez.');
 }
 throw Error('Limite de lecture atteinte.');
}
const dateParis=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
function formatDate(s){return s&&Number.isFinite(Date.parse(s))?dateParis.format(new Date(s)):'—'}
function parisDay(){const parts=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(x=>parts.find(p=>p.type===x)?.value).join('-')}
function init(){
 const $=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.();
 const el=(tag,value='')=>{const e=document.createElement(tag);e.textContent=String(value);return e};
 let verifiedIdentity=null,generation=0,sources=[],candidates=[],sourceLimit=30,candidateLimit=30;
 const reports=createReportsPanel({client,mount:$('contenu'),stillActive:()=>!$('contenu').hidden&&document.visibilityState==='visible'});
 const operations=createOperationsPanel({client,mount:$('contenu'),readAll,stillActive:()=>!$('contenu').hidden&&document.visibilityState==='visible',currentIdentity:()=>verifiedIdentity,reload:load});
 const transfer=createTransferPanel({client,stillActive:()=>!$('contenu').hidden&&document.visibilityState==='visible',onSuccess:async result=>{await load();if(!$('contenu').hidden) $('statut').textContent='Brouillon privé créé : '+result.titre+'. Retrouvez-le dans Événements soumis.'}});
 function clear(message){verifiedIdentity=null;operations.clear();reports.clear();transfer.clear();++generation;sources=[];candidates=[];$('contenu').hidden=true;$('liste-sources').replaceChildren();$('liste-candidats').replaceChildren();$('compteurs').replaceChildren();$('etat').replaceChildren(option('','Tous les statuts'));$('recherche').value='';$('source').value='';$('liaison').value='';$('statut').textContent=message;$('actualiser').disabled=false}
 function option(v,t){const o=el('option',t);o.value=v;return o}
 function link(parent,raw){const p=el('p'),s=safeUrl(raw);if(s){const a=el('a',host(s));a.href=s;a.target='_blank';a.rel='noopener noreferrer';p.append(a)}else p.textContent='Lien de source à vérifier';parent.append(p)}
 function pair(label,value){return el('p',label+' : '+(value??'—'))}
 function count(label,value){const li=el('li');li.append(el('strong',value),el('span',label));return li}
 function display(){
  const data=filterRows(sources,candidates,{query:$('recherche').value,active:$('source').value,status:$('etat').value,link:$('liaison').value}),index=new Map(sources.map(x=>[x.id,x]));
  $('resultats-sources').textContent=data.sources.length+' source(s) correspondant aux filtres.';
  $('resultats-candidats').textContent=data.candidates.length+' candidature(s) correspondant aux filtres.';
  $('liste-sources').replaceChildren(...data.sources.slice(0,sourceLimit).map(s=>{const a=el('article');a.append(el('h3',s.title||host(s.canonical_url)||'Source sans titre'),el('p',s.is_active===true?'Active dans V12':'Inactive dans V12'),pair(Number(s.analyses_count)>0?'Dernière observation du registre':'Inscription au registre',formatDate(s.last_seen_at)),pair('Analyses enregistrées',s.analyses_count),pair('Observées / complètes / à relire',[s.observed_count,s.complete_count,s.review_count].map(x=>x??'—').join(' / ')),pair('Refusées / doublons certains / probables',[s.rejected_count,s.duplicate_certain_count,s.duplicate_probable_count].map(x=>x??'—').join(' / ')));link(a,s.canonical_url);a.append(operations.sourceAction(s));return a}));
  $('liste-candidats').replaceChildren(...data.candidates.slice(0,candidateLimit).map(c=>{const a=el('article');a.append(el('h3',c.title||'Sans titre'),el('p',[labels[c.workflow_status]||c.workflow_status||'État inconnu',c.type,c.city,c.country].filter(Boolean).join(' · ')),pair('Dates',[c.start_date,c.end_date].filter(Boolean).join(' → ')),pair('Lieu',c.venue||'À compléter'),pair('Catalogue',c.source_id?(index.get(c.source_id)?.title||'Source liée'):'Non liée'));link(a,c.canonical_origin_url);if(actionable(c)){const b=el('button','Préparer un brouillon');b.type='button';b.onclick=()=>transfer.open(c);a.append(b)}return a}));
  $('plus-sources').hidden=data.sources.length<=sourceLimit;$('plus-candidats').hidden=data.candidates.length<=candidateLimit;
 }
 function reset(){sourceLimit=candidateLimit=30;display()}
 async function load(message=''){
  clear('Vérification…');const g=generation,active=()=>g===generation&&document.visibilityState==='visible';$('actualiser').disabled=true;
  try{
   const u=await client?.auth.getUser();if(!active())return;const id=u?.data?.user?.id;if(!id)throw Error('Connexion ADMIN requise.');
   const admin=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1);if(!active())return;if(admin.error||!admin.data?.some(r=>r.user_id===id))throw Error('Rôle administrateur requis.');
   const day=parisDay();
   const [s,c]=await Promise.all([readAll(client,'admin_watch_sources',SOURCE_FIELDS,undefined,active),readAll(client,'admin_watch_candidates',CANDIDATE_FIELDS,q=>q.or('start_date.gte.'+day+',end_date.gte.'+day),active)]);
   const latest=await client.auth.getUser();if(!active())return;if(latest?.data?.user?.id!==id)throw Error('Session changée.');
   const again=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1);if(!active())return;if(again.error||!again.data?.some(r=>r.user_id===id))throw Error('Rôle administrateur requis.');
   const final=await client.auth.getUser();if(!active())return;if(final?.data?.user?.id!==id)throw Error('Session changée.');
   sources=s;candidates=c.sort((a,b)=>String(a.start_date||'').localeCompare(String(b.start_date||''))||String(a.title||'').localeCompare(String(b.title||''),'fr'));
   $('etat').replaceChildren(option('','Tous les statuts'),...[...new Set(candidates.map(x=>x.workflow_status).filter(Boolean))].sort().map(x=>option(x,labels[x]||x)));
   const k=summary(sources,candidates);$('compteurs').replaceChildren(count('Sources au registre',k.sources),count('Actives dans V12',k.active),count('Candidatures à traiter',k.aRelire),count('Sans lien au catalogue',k.sansLien),count('Lieu à compléter',k.lieuManquant));
   verifiedIdentity=id;reset();$('contenu').hidden=false;void reports.load();void operations.load(sources,candidates);$('statut').textContent=(typeof message==='string'&&message?message+' ':'')+'Registre privé consulté à '+dateParis.format(new Date())+' (Paris).';
  }catch(e){if(g===generation)clear(e.message)}finally{if(g===generation)$('actualiser').disabled=false}
 }
 $('actualiser').onclick=load;$('recherche').oninput=reset;for(const id of ['source','etat','liaison'])$(id).onchange=reset;
 $('plus-sources').onclick=()=>{sourceLimit+=30;display()};$('plus-candidats').onclick=()=>{candidateLimit+=30;display()};
 const identity=suivreIdentite();client?.auth.onAuthStateChange?.((event,session)=>{const change=identity(event,session);if(change==='ignorer')return;clear(change==='fermer'?'Connexion requise.':'Vérification de la session…');const g=generation;if(change==='recharger')setTimeout(()=>{if(g===generation&&document.visibilityState==='visible')void load()},0)});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void load();else clear('Session à revérifier…')});
 if(document.visibilityState==='visible')void load();
}
if(typeof window!=='undefined')init();
