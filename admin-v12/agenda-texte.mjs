import {suivreIdentite} from './session-events.mjs';
import {eventId,eventPage,eventNav} from './event-selection.mjs';
export const formatTexte=(row,titre,description)=>({
 p_id:row.id,p_lu:row.updated_at,p_titre:titre,
 p_description:description===''&&row.description==null?null:description
});
export async function verifierEdition(client){
 if(!client)return 'indisponible';
 try {
  const {data,error}=await client.auth.getUser();
  if(!data?.user?.id)return !error||[401,403].includes(error.status)||error.name==='AuthSessionMissingError'?'connexion':'indisponible';
  const p=await client.rpc('v12_agenda_texte_mode',{});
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
   const {data,error}=await eventPage(client.from('events').select('id,title,description,city,type,start_date,updated_at')
    .eq('validated',true).or('rejected.is.null,rejected.eq.false')
    .order('start_date',{ascending:false}).order('id',{ascending:true}),i,20,cible);
   if(g!==gen)return;
   if(error||!Array.isArray(data)||data.length>21)throw Error();
   if(!data.length&&cible){statut.textContent='Rencontre absente ou non éditable dans ce parcours.';return;}
   if(!data.length&&i>0)return charger(i-1);
   page=i;statut.textContent=message||(data.length?'Fiches validées · page '+(i+1):'Aucune fiche.');
   prev.hidden=!!cible||!i;next.hidden=!!cible||data.length<=20;
   for(const row of data.slice(0,20)){
    const c=add(liste,'article');c.className='fiche';add(c,'h2',row.title||'Sans titre');add(c,'p',[row.type,row.city,row.start_date].filter(Boolean).join(' · '));
    const b=add(c,'button','Modifier le texte');b.type='button';b.onclick=()=>ouvrir(row,g);if(cible)eventNav(liste,row);if(row.id===(cible||selected))ouvrir(row,g);
   }
  }catch{if(g===gen)statut.textContent=msgs.indisponible;}
  finally{if(g===gen)reload.disabled=false;}
 }
 function ouvrir(row,g){
  if(g!==gen||!row.updated_at)return;
  edition.replaceChildren();const s=++sel;add(edition,'h2',row.title||'Sans titre');
  const f=add(edition,'form');f.className='fiche';
  const titre=add(add(f,'label','Titre public'),'input');titre.value=row.title??'';titre.required=true;titre.maxLength=200;
  const desc=add(add(f,'label','Description publique'),'textarea');desc.value=row.description??'';desc.maxLength=12000;desc.rows=8;
  add(f,'p','N’ajoute pas de coordonnées privées ni de notes de vérification à ce texte public.');
  const msg=add(f,'p');msg.setAttribute('role','status');
  const save=add(f,'button','Enregistrer le texte public');save.type='submit';
  f.onsubmit=async ev=>{
   ev.preventDefault();if(g!==gen||s!==sel||save.disabled)return;
   const args=formatTexte(row,titre.value,desc.value);
   if(!args.p_titre.trim()){msg.textContent='Le titre est requis.';return;}
   if(args.p_titre===row.title&&args.p_description===row.description){msg.textContent='Aucun changement à enregistrer.';return;}
   if(!confirm('Enregistrer ce texte sur la fiche publique ?'))return;
   save.disabled=true;msg.textContent='Enregistrement…';
   try{
    const {data,error}=await client.rpc('v12_agenda_texte_modifier',args);if(g!==gen||s!==sel)return;
    if(error?.code==='PT409'){msg.textContent='La fiche a changé. Ta saisie n’a pas été envoyée de nouveau : copie-la avant d’actualiser.';return;}
    if(error||typeof data!=='boolean')throw Error();
    await charger(page,row.id,data?'Texte enregistré.':'Aucun changement.');
   }catch{if(g===gen&&s===sel)msg.textContent='Enregistrement non confirmé. Vérifie la fiche avant de réessayer.';}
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
