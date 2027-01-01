import {suivreIdentite} from './session-events.mjs';
import {eventId,eventPage,eventNav} from './event-selection.mjs';
export const modificationPhoto=(row,action)=>({
 p_id:row.id,p_lu:row.updated_at??row.created_at,p_action:action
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
  const p=await client.rpc('v12_agenda_photo_mode',{});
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
   const {data,error}=await eventPage(client.from('events').select('id,title,city,type,start_date,created_at,updated_at,image_url')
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
    const b=add(c,'button','Gérer la photo associée');b.type='button';b.onclick=()=>ouvrir(row,g);if(cible)eventNav(liste,row);if(row.id===(cible||selected))ouvrir(row,g);
   }
  }catch{if(g===gen)statut.textContent=msgs.indisponible;}
  finally{if(g===gen)reload.disabled=false;}
 }
 function ouvrir(row,g){
  if(g!==gen||!(row.updated_at??row.created_at))return;
  edition.replaceChildren();const s=++sel;add(edition,'h2',row.title||'Sans titre');
  const zone=add(edition,'div');zone.className='fiche';
  const action=row.image_url?.trim()?'detacher':'restaurer';
  const retrait=action==='detacher';
  const actionTxt=retrait?'Retirer la photo de la fiche':'Restaurer le dernier retrait V12';
  add(zone,'p',retrait?'Une photo est associée. Le fichier sera conservé.':'Aucune photo n’est associée. Seul un retrait V12 sur la version actuelle peut être restauré.');
  add(zone,'p','Pour ajouter ou remplacer un fichier, ouvre le dépôt image V12.');
  const msg=add(zone,'p');msg.setAttribute('role','status');
  const debut=add(zone,'button',actionTxt);debut.type='button';
  const save=add(zone,'button',retrait?'Confirmer le retrait':'Confirmer la restauration');save.type='button';save.hidden=true;
  const annule=add(zone,'button','Annuler');annule.type='button';annule.hidden=true;
  debut.onclick=()=>{debut.hidden=true;save.hidden=annule.hidden=false;msg.textContent='Ce changement peut se répercuter sur la fiche publique.';save.focus();};
  annule.onclick=()=>{debut.hidden=false;save.hidden=annule.hidden=true;msg.textContent='';debut.focus();};
  save.onclick=async()=>{
   if(g!==gen||s!==sel||save.disabled||save.hidden)return;
   const args=modificationPhoto(row,action);
   save.disabled=annule.disabled=true;msg.textContent='Enregistrement…';
   try{
    const {data,error}=await client.rpc('v12_agenda_photo_reference',args);if(g!==gen||s!==sel)return;
    if(['PT409','PT422','PT404'].includes(error?.code)){msg.textContent=error.message;return;}
    if(error||typeof data!=='boolean')throw Error();
    await charger(page,row.id,data?(retrait?'Photo retirée de la fiche.':'Photo restaurée sur la fiche.'):'Aucun changement.');
   }catch{if(g===gen&&s===sel)msg.textContent='Enregistrement non confirmé. Vérifie la fiche avant de réessayer.';}
   finally{if(g===gen&&s===sel)save.disabled=annule.disabled=false;}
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

