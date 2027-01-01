import {suivreIdentite} from './session-events.mjs';
import {eventId,eventPage,eventNav} from './event-selection.mjs';
export const TYPES=['Autre','Dédicace','Festival','Rencontre','Salon'];
const PAYS={FR:'France',BE:'Belgique',LU:'Luxembourg',CH:'Suisse',MC:'Monaco'};
const champs={title:'Titre',description:'Description',type:'Type',website:'Site officiel ou source',city:'Commune',region:'Région',country_code:'Pays',start_date:'Date de début',end_date:'Date de fin',price:'Tarif',lat:'Latitude',lng:'Longitude',image_url:'Lien du visuel'};
const cols='id,title,description,type,website,city,region,country_code,start_date,end_date,price,lat,lng,image_url,validated,rejected,updated_at,created_at';
const dateParis=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function lienValide(v,https=false){
 try{const u=new URL(v);return typeof v==='string'&&v.length<=2000&&v===v.trim()&&/^https?:\/\//.test(v)&&(!https||u.protocol==='https:')&&u.username===''&&u.password===''&&/\.[A-Za-z][A-Za-z0-9-]*$/.test(u.hostname)&&!/(?:^|\.)(localhost|local|internal|test)$/i.test(u.hostname)&&!/[\s\\]/.test(v);}catch{return false;}
}
const vide=v=>v===''?null:v;
function coord(texte){const s=texte.trim().replace(',','.');if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s))return null;const n=Number(s);return Number.isFinite(n)?n:null;}
export function construirePatch(row,values,pointMode,latTxt,lngTxt,pointVerified){
 const patch={};
 for(const k of Object.keys(champs)){
  if(['lat','lng'].includes(k))continue;
  const valeur=vide(values[k]); const ancien=row[k]??null;
  if(valeur===(ancien===''?null:ancien))continue;
  patch[k]=valeur;
 }
 const lieu=['city','region','country_code'].some(k=>Object.hasOwn(patch,k));
 if(lieu&&pointMode==='conserver')throw Error('Le lieu change : choisir un autre point vérifié ou retirer le point.');
 if(pointMode==='retirer'){patch.lat=null;patch.lng=null;}
 else if(pointMode==='remplacer'){
  const lat=coord(latTxt),lng=coord(lngTxt);
  if(!pointVerified||lat==null||lng==null||Math.abs(lat)>90||Math.abs(lng)>180||(lat===0&&lng===0))throw Error('Deux coordonnées vérifiées et valides sont requises.');
  if(lieu&&lat===row.lat&&lng===row.lng)throw Error('Le point précédent ne peut pas suivre le nouveau lieu.');
  patch.lat=lat;patch.lng=lng;
 }
 if(!lieu&&Object.hasOwn(patch,'lat')&&patch.lat===(row.lat??null)&&patch.lng===(row.lng??null)){delete patch.lat;delete patch.lng;}
 if(Object.hasOwn(patch,'title')&&!patch.title?.trim())throw Error('Le titre est requis.');
 if(Object.hasOwn(patch,'city')&&!patch.city?.trim())throw Error('La commune est requise.');
 if(Object.hasOwn(patch,'type')&&!TYPES.includes(patch.type))throw Error('Type de rencontre invalide.');
 if(Object.hasOwn(patch,'country_code')&&!Object.hasOwn(PAYS,patch.country_code))throw Error('Pays invalide.');
 if(patch.website&&!lienValide(patch.website))throw Error('Le site officiel doit être un lien HTTP/HTTPS public.');
 if(patch.image_url&&!lienValide(patch.image_url,true))throw Error('La référence du visuel doit être un lien HTTPS public.');
 if(('start_date' in patch||'end_date' in patch)&&(!(patch.start_date??('start_date' in patch?null:row.start_date))||(values.end_date&&values.end_date<values.start_date)))throw Error('Dates invalides.');
 return patch;
}
export async function verifierMode(client){
 if(!client)return false;const {data,error}=await client.auth.getUser();if(error||!data?.user?.id)return false;
 const mode=await client.rpc('v12_agenda_parite_mode',{});return !mode.error&&mode.data===true;
}
function demarrer(){
 const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),statut=q('statut'),liste=q('fiches'),edition=q('edition'),reload=q('actualiser'),prev=q('precedent'),next=q('suivant'),search=q('recherche');
 let page=0,gen=0,sel=0;
 const add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el;};
 function clear(){++gen;++sel;liste.replaceChildren();edition.replaceChildren();prev.hidden=next.hidden=true;search.hidden=true;}
 async function charger(i=0,selected=null,message=null){
  clear();const g=gen;reload.disabled=true;statut.textContent='Vérification…';
  try{
   if(!await verifierMode(client)){if(g===gen)statut.textContent='Correction complète fermée ou session non autorisée. Les autres écrans V12 restent disponibles.';return;}
   if(g!==gen)return;
   const cible=eventId(),scope=q('scope').value,txt=q('mot').value.trim(),today=dateParis();
   let request=client.from('events').select(cols).eq('rejected',false);
   if(!cible){request=request.eq('validated',scope!=='pending');
    if(scope==='current')request=request.or('end_date.gte.'+today+',and(end_date.is.null,start_date.gte.'+today+')');
    if(scope==='past')request=request.or('end_date.lt.'+today+',and(end_date.is.null,start_date.lt.'+today+')');
    if(txt)request=request.ilike('title','%'+txt.replace(/[%_\\]/g,'')+'%');
   }
   const {data,error}=await eventPage(request.order('start_date',{ascending:scope==='current',nullsFirst:false}).order('id'),i,20,cible);
   if(g!==gen)return;if(error||!Array.isArray(data)||data.length>21)throw Error('Liste inaccessible.');
   if(!data.length&&i>0)return charger(i-1);
   search.hidden=!!cible;page=i;statut.textContent=message||(data.length?'Rencontres · page '+(i+1):'Aucune rencontre correspondante.');
   prev.hidden=!!cible||!i;next.hidden=!!cible||data.length<=20;
   for(const row of data.slice(0,20)){const card=add(liste,'article');card.className='fiche';add(card,'h2',row.title||'Sans titre');add(card,'p',[row.type,row.city,row.start_date,row.validated?'Validée':'En attente de validation'].filter(Boolean).join(' · '));
    const b=add(card,'button','Corriger cette fiche');b.type='button';b.onclick=()=>ouvrir(row,g);
    if(cible&&row.validated)eventNav(card,row);
    if(row.id===(cible||selected))ouvrir(row,g);
   }
  }catch(e){if(g===gen)statut.textContent='Liste indisponible. Aucun changement effectué.';}finally{if(g===gen)reload.disabled=false;}
 }
 function ouvrir(row,g){
  if(g!==gen||!row.id||!(row.updated_at??row.created_at)||typeof row.validated!=='boolean'||row.rejected)return;
  edition.replaceChildren();const s=++sel,alive=()=>g===gen&&s===sel;
  add(edition,'h2','Correction · '+row.title);
  add(edition,'p',row.validated?'Fiche publique validée : la synchronisation statique suivra le circuit habituel.':'Soumission privée : aucune validation ou publication dans cet écran.');
  const f=add(edition,'form');f.className='fiche';const inputs={};
  function field(k,type,max){
   const el=add(add(f,'label',champs[k]),type==='textarea'?'textarea':'input');if(type!=='textarea')el.type=type;if(max)el.maxLength=max;el.value=row[k]??'';inputs[k]=el;return el;
  }
  function select(k,opts){
   const label=add(f,'label',champs[k]);label.htmlFor='correction-'+k;const el=add(f,'select');el.id=label.htmlFor;const vide=add(el,'option','Non renseigné');vide.value='';
   if(row[k]&&!Object.hasOwn(opts,row[k])){const old=add(el,'option',row[k]+' (valeur historique)');old.value=row[k];}
   for(const [v,t] of Object.entries(opts)){const o=add(el,'option',t);o.value=v;}
   el.value=row[k]??'';inputs[k]=el;
  }
  field('title','text',200);field('description','textarea',12000);select('type',Object.fromEntries(TYPES.map(x=>[x,x])));field('website','text',2000).inputMode='url';
  field('start_date','date');field('end_date','date');field('city','text',160);field('region','text',160);select('country_code',PAYS);field('price','text',300);
  add(f,'p',row.lat!=null&&row.lng!=null?'Point actuel : '+row.lat+' / '+row.lng:'Aucun point complet.');
  const modeLabel=add(f,'label','Point sur la carte');modeLabel.htmlFor='correction-point';const mode=add(f,'select');mode.id=modeLabel.htmlFor;
  for(const [v,t] of Object.entries({conserver:'Conserver (lieu inchangé)',retirer:'Retirer le point',remplacer:'Remplacer par un point vérifié'})){const o=add(mode,'option',t);o.value=v;}
  const geo=add(f,'fieldset');geo.hidden=geo.disabled=true;add(geo,'legend','Coordonnées vérifiées');
  const lat=add(add(geo,'label','Latitude'),'input'),lng=add(add(geo,'label','Longitude'),'input');lat.inputMode=lng.inputMode='decimal';lat.maxLength=lng.maxLength=32;
  const verif=add(add(geo,'label','Ces coordonnées ont été vérifiées.'),'input');verif.type='checkbox';
  mode.onchange=()=>{geo.hidden=geo.disabled=mode.value!=='remplacer';};
  field('image_url','text',2000).inputMode='url';add(f,'p','Ne renseigner qu’un lien public HTTPS déjà autorisé. Effacer le lien retire l’affichage sans supprimer le fichier. Pour téléverser une nouvelle image, utiliser le dépôt dédié.');
  if(row.validated){const l=add(f,'a','Ouvrir le dépôt image V12');l.href='/admin-v12/agenda-photo-upload.html?id='+encodeURIComponent(row.id);}
  const rights=add(add(f,'label','J’ai vérifié le droit de diffuser le nouveau visuel.'),'input');rights.type='checkbox';
  const proof=add(add(f,'label','Lien de preuve (privé)'),'input');proof.type='url';proof.maxLength=2000;
  const note=add(add(f,'label','Constat et provenance de la correction (privés)'),'textarea');note.maxLength=1200;
  const prep=add(f,'button','Prévisualiser la correction');prep.type='submit';const status=add(f,'p');status.setAttribute('role','status');
  const preview=add(f,'section');let busy=false;
  f.addEventListener('input',()=>{if(!busy)preview.replaceChildren();});
  f.addEventListener('change',()=>{if(!busy)preview.replaceChildren();});
  f.onsubmit=ev=>{
   ev.preventDefault();if(!alive()||busy)return;preview.replaceChildren();status.textContent='';
   let patch;try{patch=construirePatch(row,Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value])),mode.value,lat.value,lng.value,verif.checked);
    if(!Object.keys(patch).length)throw Error('Aucun changement à enregistrer.');
    if(!lienValide(proof.value)||!note.value.trim())throw Error('Lien de preuve et constat privé requis.');
    if(patch.image_url&&!rights.checked)throw Error('Le droit de diffusion du visuel doit être vérifié.');
   }catch(e){status.textContent=e.message;return;}
   const args={p_id:row.id,p_lu:row.updated_at??row.created_at,p_public:row.validated,p_patch:patch,p_preuve:proof.value,p_note:note.value.trim(),p_photo_autorisee:rights.checked};
   add(preview,'h3','Vérifier les changements');for(const [k,v] of Object.entries(patch)){add(preview,'p',(champs[k]??k)+' : '+(row[k]??'non renseigné')+' → '+(v??'non renseigné'));}
   add(preview,'p',row.validated?'Cette correction ne confirme pas la publication statique.':'La soumission restera privée et devra être validée séparément.');
   const annuler=add(preview,'button','Annuler');annuler.type='button';annuler.onclick=()=>preview.replaceChildren();
   const conf=add(preview,'button','Confirmer la correction');conf.type='button';
   conf.onclick=async()=>{if(!alive()||busy||!preview.contains(conf))return;busy=true;conf.disabled=annuler.disabled=prep.disabled=true;status.textContent='Enregistrement…';
    try{const {data,error}=await client.rpc('v12_agenda_parite_modifier',args);if(!alive())return;
     if(error){status.textContent=error.code==='PT409'?'Fiche modifiée : recharge avant de réessayer.':error.code==='PT422'?error.message:'Correction refusée ou indisponible.';return;}
     if(typeof data!=='boolean')throw Error();
     await charger(page,row.id,data?(row.validated?'Correction enregistrée ; synchronisation non confirmée.':'Correction enregistrée ; soumission toujours privée.'):'Aucun changement.');
    }catch{if(alive())status.textContent='Enregistrement non confirmé. Actualise avant une nouvelle tentative.';}
    finally{if(alive()){busy=false;preview.replaceChildren();prep.disabled=false;}}
   };conf.focus();
  };
  if(!row.validated){const l=add(f,'a','Retour aux soumissions pour décision humaine');l.href='/admin-v12/soumissions.html';}
  edition.scrollIntoView({block:'nearest'});
 }
 search.onsubmit=e=>{e.preventDefault();void charger(0);};reload.onclick=()=>charger(page);prev.onclick=()=>charger(page-1);next.onclick=()=>charger(page+1);
 const identite=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identite(ev,session);if(change==='ignorer')return;clear();const g=gen;statut.textContent='Vérification de session…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger();},0);else statut.textContent='Connexion ADMIN requise.';});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else clear();});
 void charger();
}
if(typeof document!=='undefined'){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',demarrer,{once:true});else demarrer();}
