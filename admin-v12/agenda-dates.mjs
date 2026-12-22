import {suivreIdentite} from './session-events.mjs';
import {eventId,eventPage,eventNav} from './event-selection.mjs';
export const formatDates=(row,debut,fin)=>({
 p_id:row.id,p_lu:row.updated_at??row.created_at,p_debut:debut||null,p_fin:fin||null
});
const dateParis=()=>{
 const parts=Object.fromEntries(new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts().map(x=>[x.type,x.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
};
export async function verifierEdition(client){
 if(!client)return 'indisponible';
 try {
  const {data,error}=await client.auth.getUser();
  if(!data?.user?.id)return !error||[401,403].includes(error.status)||error.name==='AuthSessionMissingError'?'connexion':'indisponible';
  const p=await client.rpc('v12_agenda_dates_mode',{});
  if(p.error)return ['42501','PGRST202'].includes(p.error.code)?'ferme':'indisponible';
  return p.data===true?'ouvert':'refuse';
 }catch{return 'indisponible';}
}
function demarrer(){
 const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.();
 const statut=q('statut'),liste=q('fiches'),edition=q('edition'),reload=q('actualiser'),prev=q('precedent'),next=q('suivant');
 const msgs={connexion:'Ouvre ta session habituelle dans la V11.',refuse:'Cette session ne donne pas accès à l’édition.',ferme:'L’édition V12 est fermée. Utilise V11.',indisponible:'Registre indisponible. Utilise V11 si nécessaire.'};
 let page=0,gen=0,sel=0;
 function add(p,t,str=''){const e=document.createElement(t);e.textContent=str;p.append(e);return e;}
 function clear(){++gen;++sel;liste.replaceChildren();edition.replaceChildren();prev.hidden=next.hidden=true;reload.disabled=false;}
 async function charger(i=0,selected=null,message=null){
  clear();const g=gen;reload.disabled=true;statut.textContent='Vérification…';
  try{
   const mode=await verifierEdition(client);if(g!==gen)return;
   if(mode!=='ouvert'){statut.textContent=msgs[mode];return;}
   const cible=eventId();
   const {data,error}=await eventPage(client.from('events').select('id,title,city,type,start_date,end_date,created_at,updated_at')
    .eq('validated',true).eq('rejected',false).or('start_date.gte.'+dateParis()+',end_date.gte.'+dateParis())
    .order('start_date',{ascending:false}).order('id',{ascending:true}),i,20,cible);
   if(g!==gen)return;
   if(error||!Array.isArray(data)||data.length>21)throw Error();
   if(!data.length&&cible){statut.textContent='Rencontre absente ou non éditable dans ce parcours.';return;}
   if(!data.length&&i>0)return charger(i-1);
   page=i;statut.textContent=message||(data.length?'Fiches validées · page '+(i+1):'Aucune fiche.');
   prev.hidden=!!cible||!i;next.hidden=!!cible||data.length<=20;
   for(const row of data.slice(0,20)){
    const c=add(liste,'article');c.className='fiche';add(c,'h2',row.title||'Sans titre');add(c,'p',[row.type,row.city,row.start_date].filter(Boolean).join(' · '));
    const b=add(c,'button','Modifier les dates');b.type='button';b.onclick=()=>ouvrir(row,g);if(cible)eventNav(liste,row);if(row.id===(cible||selected))ouvrir(row,g);
   }
  }catch{if(g===gen)statut.textContent=msgs.indisponible;}
  finally{if(g===gen)reload.disabled=false;}
 }
 function ouvrir(row,g){
  if(g!==gen||!(row.updated_at??row.created_at))return;
  edition.replaceChildren();const s=++sel;add(edition,'h2',row.title||'Sans titre');
  const f=add(edition,'div');f.className='fiche';
  const debut=add(add(f,'label','Date de début'),'input');debut.type='date';debut.required=true;debut.value=row.start_date??'';
  const fin=add(add(f,'label','Date de fin (facultative)'),'input');fin.type='date';fin.value=row.end_date??'';
  add(f,'p','La photo, le lieu et les inscriptions ne changent pas. Une modification peut se répercuter sur l’agenda public.');
  const msg=add(f,'p');msg.setAttribute('role','status');
  const save=add(f,'button','Enregistrer les dates');save.type='button';
  const annuler=add(f,'button','Revenir aux dates');annuler.type='button';annuler.hidden=true;
  let confirme=null;
  function repartir(){confirme=null;save.textContent='Enregistrer les dates';annuler.hidden=true;}
  annuler.onclick=()=>{repartir();msg.textContent='Confirmation annulée.';};
  for(const champ of [debut,fin])champ.addEventListener('input',()=>{if(confirme){repartir();msg.textContent='';}});
  save.onclick=async ev=>{
   ev.preventDefault();if(g!==gen||s!==sel||save.disabled)return;
   const args=formatDates(row,debut.value,fin.value);
   if(!args.p_debut||(args.p_fin&&args.p_fin<args.p_debut)){msg.textContent='Vérifie les dates de début et de fin.';return;}
   if(args.p_debut===row.start_date&&args.p_fin===row.end_date){msg.textContent='Aucun changement à enregistrer.';return;}
   const selection=JSON.stringify(args);
   if(confirme!==selection){
    confirme=selection;save.textContent='Confirmer les dates';annuler.hidden=false;
    const ancienne=[row.start_date,row.end_date].filter(Boolean).join(' au ');
    const nouvelle=[args.p_debut,args.p_fin].filter(Boolean).join(' au ');
    msg.textContent='Dates actuelles : '+ancienne+' · Nouvelles dates : '+nouvelle+'.';
    return;
   }
   repartir();
   save.disabled=true;msg.textContent='Enregistrement…';
   try{
    const {data,error}=await client.rpc('v12_agenda_dates_modifier',args);if(g!==gen||s!==sel)return;
    if(error?.code==='PT409'){msg.textContent='La fiche a changé. Ta saisie n’a pas été envoyée de nouveau : copie-la avant d’actualiser.';return;}
    if(error?.code==='PT422'){msg.textContent=error.message;return;}
    if(error||typeof data!=='boolean')throw Error();
    await charger(page,row.id,data?'Dates enregistrées.':'Aucun changement.');
   }catch{if(g===gen&&s===sel)msg.textContent='Enregistrement non confirmé. Vérifie la fiche avant de réessayer.';}
   finally{if(g===gen&&s===sel)save.disabled=false;}
  };
  edition.scrollIntoView({block:'nearest'});
 }
 reload.onclick=()=>charger(page);prev.onclick=()=>charger(page-1);next.onclick=()=>charger(page+1);
 const identite=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{
  const change=identite(ev,session);if(change==='ignorer')return;
  clear();const g=gen;statut.textContent=change==='fermer'?msgs.connexion:'Vérification…';
  if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger();},0);
 });
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else clear();});
 void charger();
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',demarrer,{once:true});else demarrer();
}

