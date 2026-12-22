import {suivreIdentite} from './session-events.mjs';
import {eventId,eventPage,eventNav} from './event-selection.mjs';
export function lireCoordonnee(texte) {
 const s=texte.trim().replace(',','.');
 if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s))return null;
 const n=Number(s);
 return Number.isFinite(n)?n:null;
}
export function formatLieu(row,{ville,region,pays,mode,lat,lng,verifie}){
 return {p_id:row.id,p_lu:row.updated_at??row.created_at,p_ville:ville.trim(),
         p_region:region.trim()||null,p_pays:pays,p_carte:mode,
         p_lat:mode==='remplacer'&&verifie?lireCoordonnee(lat):null,
         p_lng:mode==='remplacer'&&verifie?lireCoordonnee(lng):null};
}
const dateParis=()=>{
 const parts=Object.fromEntries(new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts().map(x=>[x.type,x.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
};
export async function verifierEdition(client){
 if(!client)return 'indisponible';
 try {
  const {data,error}=await client.auth.getUser();
  if(!data?.user?.id)return !error||[401,403].includes(error.status)||error.name==='AuthSessionMissingError'?'connexion':'indisponible';
  const p=await client.rpc('v12_agenda_lieux_mode',{});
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
   const {data,error}=await eventPage(client.from('events').select('id,title,city,region,country_code,lat,lng,type,start_date,created_at,updated_at')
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
    const b=add(c,'button','Modifier le lieu');b.type='button';b.onclick=()=>ouvrir(row,g);if(cible)eventNav(liste,row);if(row.id===(cible||selected))ouvrir(row,g);
   }
  }catch{if(g===gen)statut.textContent=msgs.indisponible;}
  finally{if(g===gen)reload.disabled=false;}
 }
 function ouvrir(row,g){
  if(g!==gen||!(row.updated_at??row.created_at))return;
  edition.replaceChildren();const s=++sel;add(edition,'h2',row.title||'Sans titre');
  const f=add(edition,'form');f.className='fiche';

  function input(label,value,max=160){const e=add(add(f,'label',label),'input');e.value=value??'';e.maxLength=max;return e;}
  const ville=input('Commune',row.city);ville.required=true;
  const region=input('Région ou subdivision (facultative)',row.region);
  const paysLabel=add(f,'label','Pays');paysLabel.htmlFor='pays-lieu';
  const pays=add(f,'select');pays.id='pays-lieu';
  for(const [code,nom] of Object.entries({FR:'France',BE:'Belgique',LU:'Luxembourg',CH:'Suisse',MC:'Monaco'})){
   const o=add(pays,'option',nom);o.value=code;
  }
  pays.value=row.country_code; pays.required=true;
  const aUnPoint=Number.isFinite(row.lat)&&Number.isFinite(row.lng);
  add(f,'p',aUnPoint?'Point actuel : '+row.lat+' / '+row.lng+'.':'Pas de point complet enregistré.');
  const pointLabel=add(f,'label','Point sur la carte');pointLabel.htmlFor='point-lieu';
  const point=add(f,'select');point.id='point-lieu';
  for(const [code,texte] of Object.entries({conserver:'Conserver (lieu inchangé seulement)',retirer:'Retirer / enregistrer sans point',remplacer:'Indiquer un point vérifié'})){
   const o=add(point,'option',texte);o.value=code;
  }
  point.value='conserver';
  const coord=add(f,'fieldset');coord.hidden=true;coord.disabled=true;
  add(coord,'legend','Coordonnées provenant d’une source vérifiée');
  function nombre(label){const e=add(add(coord,'label',label),'input');e.inputMode='decimal';e.required=true;e.maxLength=32;return e;}
  const lat=nombre('Latitude'),lng=nombre('Longitude');
  const verif=add(add(coord,'label','J’ai vérifié que ces coordonnées correspondent au lieu.'),'input');verif.type='checkbox';verif.required=true;
  point.onchange=()=>{coord.disabled=coord.hidden=point.value!=='remplacer';};
  add(f,'p','Aucune coordonnée n’est déduite automatiquement. Les dates, le texte, les inscriptions et la photo ne changent pas.');
  const msg=add(f,'p');msg.setAttribute('role','status');
  const save=add(f,'button','Enregistrer le lieu');save.type='submit';
  f.onsubmit=async ev=>{
   ev.preventDefault();if(g!==gen||s!==sel||save.disabled)return;

   const args=formatLieu(row,{ville:ville.value,region:region.value,pays:pays.value,mode:point.value,lat:lat.value,lng:lng.value,verifie:verif.checked});
   if(!args.p_ville||!args.p_pays){msg.textContent='Vérifie la commune et le pays.';return;}
   if(args.p_carte==='remplacer'&&(!verif.checked||args.p_lat===null||args.p_lng===null||
       Math.abs(args.p_lat)>90||Math.abs(args.p_lng)>180||(args.p_lat===0&&args.p_lng===0))){msg.textContent='Vérifie les deux coordonnées.';return;}
   const change=args.p_ville!==row.city||args.p_region!==(row.region?.trim()||null)||args.p_pays!==row.country_code;
   if(change&&args.p_carte==='conserver'){msg.textContent='Choisis un nouveau point vérifié ou enregistre sans point.';return;}
   if(!change&&args.p_carte==='conserver'){msg.textContent='Aucun changement à enregistrer.';return;}
   const mention={conserver:'point conservé',retirer:'sans point sur la carte',remplacer:'nouveau point sur la carte'}[args.p_carte];
   if(!confirm('Enregistrer '+args.p_ville+', '+args.p_pays+' ('+mention+') sur la fiche publique ?'))return;
   save.disabled=true;msg.textContent='Enregistrement…';
   try{
    const {data,error}=await client.rpc('v12_agenda_lieux_modifier',args);if(g!==gen||s!==sel)return;
    if(error?.code==='PT409'){msg.textContent='La fiche a changé. Ta saisie n’a pas été envoyée de nouveau : copie-la avant d’actualiser.';return;}
    if(error?.code==='PT422'){msg.textContent=error.message;return;}
    if(error||typeof data!=='boolean')throw Error();
    await charger(page,row.id,data?'Lieu enregistré.':'Aucun changement.');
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

