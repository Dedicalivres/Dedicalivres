import {optionsAgenda} from './options-inscriptions-cible.mjs';
import {suivreIdentite} from './session-events.mjs';
import {eventId,eventPage,eventNav} from './event-selection.mjs';
const columns='id,title,type,city,start_date,end_date,updated_at,registration_enabled,registration_url,registration_audience,registration_open_date,registration_deadline,registration_force_status,registration_note';
const PAGE=20;
export async function verifierAgenda(client){
 if(!client?.auth)return 'hors-ligne';
 try{
  const fresh=await client.auth.getUser();
  if(!fresh.data?.user?.id)return fresh.error&&fresh.error.name!=='AuthSessionMissingError'&&![401,403].includes(fresh.error.status)?'hors-ligne':'connexion';
  const reply=await client.rpc('v12_agenda_mode',{});
  if(reply.error)return reply.error.code==='42501'||reply.error.code==='PGRST202'?'ferme':'hors-ligne';
  return reply.data===true?'ouvert':'refuse';
 }catch{return 'hors-ligne';}
}
export async function pageAgenda(client,page,cible=null){
 if(!Number.isSafeInteger(page)||page<0)throw Error('Page invalide');
 const start=page*PAGE;
 const {data,error}=await eventPage(client.from('events').select(columns).eq('validated',true)
  .or('rejected.is.null,rejected.eq.false').in('type',['Salon','Festival'])
  .order('start_date',{ascending:false}).order('id',{ascending:true}),page,PAGE,cible);
 if(error||!Array.isArray(data)||data.length>PAGE+1)throw Error('Lecture indisponible');
 return {rows:data.slice(0,PAGE),next:data.length>PAGE};
}
function demarrer(){
 const q=id=>document.getElementById(id);
 const client=window.getDedicalivresSupabaseClient?.(), etat=q('etat-agenda'), liste=q('agenda-liste'), edition=q('agenda-edition');
 const prev=q('agenda-prev'),next=q('agenda-next'),reload=q('reload-agenda');
 const messages={connexion:'Ouvre ta session habituelle dans la V11.',refuse:'Cette session ne donne pas accès à Agenda.',ferme:'Les inscriptions V12 ne sont pas ouvertes. Utilise V11.', 'hors-ligne':'Le registre est indisponible. Aucun changement appliqué.'};
 let page=0, generation=0, selection=0;
 function el(parent,tag,text='',attributes={}){
  const n=document.createElement(tag);n.textContent=text;
  for(const [k,v] of Object.entries(attributes)) n.setAttribute(k,v);
  parent.append(n);return n;
 }
 function fermer(){
  ++generation;++selection;liste.replaceChildren();edition.replaceChildren();prev.hidden=next.hidden=true;
 }
 async function load(index=0,selected=null,message=null){
  fermer(); const n=generation; etat.textContent='Vérification de la session…';reload.disabled=true;
  try{
   const mode=await verifierAgenda(client);
   if(n!==generation)return;
   if(mode!=='ouvert'){etat.textContent=messages[mode];return;}
   const cible=eventId();const {rows,next:more}=await pageAgenda(client,index,cible);
   if(n!==generation)return;
   if(!rows.length&&index>0)return load(index-1);
   page=index;etat.textContent=message||('Agenda · page '+(page+1));prev.hidden=!!cible||page===0;next.hidden=!!cible||!more;
   if(!rows.length)el(liste,'p','Aucun salon ou festival validé.');
   for(const row of rows){
    const article=el(liste,'article','',{class:'fiche'});
    el(article,'h2',row.title||'Sans titre');el(article,'p',[row.type,row.city,row.start_date].filter(Boolean).join(' · '));
    const b=el(article,'button','Modifier les inscriptions',{type:'button'});
    b.onclick=()=>ouvrir(row,n);
    if(cible)eventNav(liste,row);if(row.id===(cible||selected))ouvrir(row,n);
   }
  }catch{if(n===generation)etat.textContent=messages['hors-ligne'];}
  finally{if(n===generation)reload.disabled=false;}
 }
 function ouvrir(row,n){
  if(n!==generation||!row.updated_at)return;
  edition.replaceChildren();const e=++selection;
  el(edition,'h2',row.title||'Fiche');
  const box=el(edition,'div','',{class:'fiche'});
  optionsAgenda({el,row,box,client:{rpc:(name,p)=>{
   if(n!==generation||e!==selection||name!=='v12_agenda_inscription')return Promise.resolve({error:{code:'PT409'}});
   return client.rpc(name,p);
  }},load:async()=>{if(n===generation&&e===selection)await load(page,row.id,'Inscriptions enregistrées. Vérifie la fiche avant de quitter.');}});
  const d=box.querySelector('details'); if(d)d.open=true;
  edition.scrollIntoView({block:'nearest'});
 }
 reload.onclick=()=>load(page);prev.onclick=()=>load(page-1);next.onclick=()=>load(page+1);
 const identite=suivreIdentite();
 client?.auth.onAuthStateChange?.((ev,session)=>{
  const change=identite(ev,session);if(change==='ignorer')return;
  fermer();reload.disabled=false;const n=generation;
  if(change==='fermer'){etat.textContent=messages.connexion;return;}
  setTimeout(()=>{if(n===generation&&document.visibilityState==='visible')void load(0);},0);
 });
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible')void load(page);
  else {fermer();reload.disabled=false;}
 });
 void load(0);
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',demarrer,{once:true});else demarrer();
}
