import {buildWatchCandidatePersistencePayload} from './identite.mjs';
import {ouvrirVeille, appelerVeille} from './session.mjs';
const $=s=>document.querySelector(s), root=$('#travail');
const client=window.getDedicalivresSupabaseClient?.();
if(location.protocol!=='https:'||location.host!=='dedicalivres.fr') throw Error('Cible non conforme');
const pages={imports:'Veille / Import',file:'File privée'};
const etats={transfere:'Brouillon privé transféré',attente:'À relire',validee:'Validée',refusee:'Refusée'};
const day=v=>v.split('-').reverse().join('/');
const stamp=v=>new Date(v).toLocaleString('fr-FR',{timeZone:'Europe/Paris'});
const heure=v=>v?.slice(0,5)||'Horaire à venir';
let expiration=0,data=null,page='imports',filtre='tous',numero=0,ordre=1,busy=false,epoch=0,timeout,identity=null;
function el(p,t,v='',attrs={}){
 const x=document.createElement(t);x.textContent=v;
 for(const [k,val] of Object.entries(attrs))x.setAttribute(k,val);
 p.append(x);return x;
}
function btn(p,v,action,style='secondaire'){
 const b=el(p,'button',v,{type:'button',class:style});b.onclick=action;return b;
}
function label(p,t,type='text',value=''){
 const l=el(p,'label',t);const x=type==='area'?el(l,'textarea'):el(l,'input','',{type});x.value=value;return x;
}
function select(p,t,items){
 const x=el(el(p,'label',t),'select');
 for(const [value,name] of items)el(x,'option',name,{value});return x;
}
function notice(text='',error=false){
 const n=$('#statut');n.textContent=text;n.className=error?'erreur':'';
 if(text)n.scrollIntoView({block:'nearest'});
}
function close(msg){
 ++epoch;clearTimeout(timeout);identity=null;expiration=0;data=null;
 root.replaceChildren();$('#nav').replaceChildren();$('#qui').textContent='';
 $('#session').hidden=true;$('#entree').hidden=false;page='imports';numero=0;filtre='tous';notice(msg);
}
async function parcours(op,p={}){
 if(!identity||Date.now()>=expiration)throw Error('expire');
 return appelerVeille(client,identity,op,p);
}
async function reload(message=''){
 const id=epoch;
 const rows=await parcours('file');
 if(id!==epoch)return;
 const fichePrivees=rows.map(({lecture,...d})=>{
  const b=lecture.brouillon;
  if(lecture.revision!==d.revision)throw Error('conflit');
  return {...d,etat:b?'transfere':'attente',texte:b?.texte_editorial,decide_le:b?.transfere_le,
   transfert:b?.revision,heure:lecture.preuve?.heure};
 });
 data={fichePrivees,dossiers:[]};
 clearTimeout(timeout);
 timeout=setTimeout(()=>close('Session expirée. Reconnectez-vous.'),Math.max(0,expiration-Date.now()));
 $('#qui').textContent='Administration · Registre privé';
 $('#entree').hidden=true;$('#session').hidden=false;render();notice(message);
}
async function run(action){
 if(busy)return;busy=true;const id=epoch;
 root.inert=$('#nav').inert=true;$('#actualiser').disabled=true;
 try{await action()}catch(e){
  if(id!==epoch)return;
  if(e.message==='expire')return close('Session expirée ou accès fermé. Reconnectez-vous.');
  if(e.message==='conflit'){
   try{await reload();notice('Fiche modifiée ou déjà transférée. Relisez la version actualisée avant de confirmer.',true);return}catch{close('Session à vérifier. Reconnectez-vous.');return}
  }
  if(e.message==='interdit')return close('Accès refusé. Un compte administrateur est requis.');
  if(!data)return close(e.message==='ferme'?'Veille reste fermée. Continuez dans l’ADMIN V11.':'Accès indisponible. Aucun dossier n’est affiché.');
  notice(e instanceof TypeError||e.name==='TimeoutError'?'Réponse non reçue. Actualisez avant de réessayer.':e.message,true);
 }finally{busy=false;root.inert=$('#nav').inert=false;$('#actualiser').disabled=false}
}
function move(k){
 page=k;filtre='tous';numero=0;notice('');
 if(k==='file')run(()=>reload());else render();
}
function render(){
 const nav=$('#nav');nav.replaceChildren();root.replaceChildren();
 for(const [k,name] of Object.entries(pages)){
  const b=btn(nav,name,()=>move(k));if(page===k)b.setAttribute('aria-current','page');
 }
 el(root,'h1',pages[page]);
 if(page==='imports')imports();
 if(page==='file')liste();
}
function imports(){
 el(root,'p','Saisie manuelle uniquement. Collez l’adresse officielle d’une annonce de L’Estive, sans paramètres. Aucune publication automatique.');
 const zone=el(root,'div','',{class:'carte'});
 const choix=select(zone,'Source à importer',[['url','Coller une URL']]);
 const bloc=el(zone,'div'),link=label(bloc,'URL de l’annonce','url');
 link.placeholder='https://www.lestive.com/evenement/…';
 link.maxLength=240;
 const valide=()=>/^https:\/\/www\.lestive\.com\/evenement\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(link.value.trim());
 const reset=()=>{preview.replaceChildren();notice();bloc.hidden=manuel.hidden=choix.value!=='url'};
 choix.onchange=link.oninput=reset;
 const manuel=el(zone,'details');
 el(manuel,'summary','Saisie manuelle en brouillon');manuel.open=true;
 el(manuel,'p','Pour une URL autorisée non lisible. Vérifiez vous-même la date et le lieu. Aucun téléchargement.');
 const champs=[['titre','Titre'],['date','Date','date'],['ville','Ville'],['lieu','Lieu'],['heure','Heure facultative','time'],['note','Justification privée','area']].map(([k,n,t])=>[k,label(manuel,n,t)]);
 manuel.oninput=reset;
 btn(manuel,'Prévisualiser la saisie',()=>run(async()=>{
  reset();
  if(!valide())throw Error('URL hors périmètre. Aucun brouillon enregistré.');
  const {note,...fiche}=Object.fromEntries(champs.map(([k,x])=>[k,x.value.trim()]));
  if(!note||note.length>400)throw Error('Justification privée requise (400 caractères maximum).');
  await afficher({fiche,details:{},statut:'a_relire',preuvePrivee:{sourceUrl:link.value.trim().replace(/\/?$/,'/'),texte:'Saisie manuelle · '+note}},'url');
 }));
 const preview=el(zone,'div');
 async function afficher(info,id){
  if(!preview.isConnected||choix.value!==id)return;
  el(preview,'p',info.preuvePrivee.sourceUrl);

  const f=info.fiche, url=info.preuvePrivee.sourceUrl;
  if(!f.titre||!f.ville||!f.date||!f.lieu||info.statut!=='a_relire')throw Error('Annonce incomplète.');
  const identite=await buildWatchCandidatePersistencePayload({sourceUrl:url,title:f.titre,startDate:f.date,city:f.ville},'review');
  if(!identite)throw Error('Identité de la source incomplète.');
  const row={identity_key:identite.identity_key,canonical:identite.canonical_origin_url,fin:info.details.endDate||null,titre:f.titre,jour:f.date,ville:f.ville,lieu:f.lieu,heure:f.heure||null,url,note:info.preuvePrivee.texte};
  el(preview,'p',[row.titre,day(row.jour)+(row.fin&&row.fin!==row.jour?' au '+day(row.fin):''),row.ville,row.lieu,heure(row.heure)].join(' · '));
  if(info.preuvePrivee.texte)el(preview,'p',info.preuvePrivee.texte);
  btn(preview,'Importer en file privée',()=>run(async()=>{
   if(!preview.isConnected||choix.value!==id)return;
   const r=await parcours('import',row);
   page='file';filtre='tous';numero=0;
   await reload(r.crees+' création(s) · '+r.doublons+' doublon(s). Aucune validation automatique.');
  }),'accepter');
 }
}

function liste(){
 const tous=data.fichePrivees.slice();
 const bar=el(root,'div','',{class:'ligne'});
 const f=select(bar,'État',[['attente','À relire'],['transfere','Brouillons transférés'],['tous','Tous']]);f.value=filtre;
 f.onchange=()=>{filtre=f.value;numero=0;render()};
 const rows=tous.filter(x=>filtre==='tous'||x.etat===filtre);
 {
  rows.sort((a,b)=>ordre*a.jour.localeCompare(b.jour)||a.id.localeCompare(b.id));
  btn(bar,ordre===1?'Dates décroissantes':'Dates croissantes',()=>{ordre*=-1;numero=0;render()});
 }
 const taille=20;
 numero=Math.min(numero,Math.max(0,Math.ceil(rows.length/taille)-1));
 el(bar,'span',rows.length+' résultat(s) · Page '+(numero+1));
 if(!rows.length)el(root,'p','Aucun dossier dans cette file.',{class:'vide'});
 for(const x of rows.slice(taille*numero,taille*(numero+1))){
  const box=el(root,'article');const d=x;
  el(box,'p',etats[x.etat],{class:'etat'});
  el(box,'h2',d.titre);
  {
   el(box,'p','Version '+d.revision);
   if(d.etat==='transfere'){
    if(d.transfert!==d.revision)el(box,'p','Fiche modifiée depuis le transfert. La preuve correspond à la version transférée.',{class:'alerte'});
    el(box,'p',d.texte);
    el(box,'p','Transfert v'+d.transfert+' · '+stamp(d.decide_le));
   }
  }
  el(box,'p',[day(d.jour)+(d.fin&&d.fin!==d.jour?' au '+day(d.fin):''),d.ville,d.lieu].join(' · ')+' · '+heure(d.heure));
  {
   const details=el(box,'details');el(details,'summary','Lire la preuve privée');
   const pane=el(details,'div','',{class:'preuve'});
   details.ontoggle=()=>{pane.replaceChildren();if(!details.open)return;run(async()=>{
    const lu=await parcours('relire',{p_id:d.id});
    if(!details.isConnected||!details.open)return;
    if(lu.revision!==d.revision||lu.brouillon?.revision!==d.transfert)throw Error('conflit');
    const item=lu.preuve;
    if(!item){pane.textContent='Preuve indisponible.';return}
    el(pane,'p',['Preuve v'+item.revision,heure(item.heure),item.source_url].join(' · '));
    if(item.note_interne)el(pane,'p',item.note_interne);
    if(lu.brouillon)return;
    if(item.revision!==d.revision)throw Error('conflit');
    const edit=el(pane,'details');
    el(edit,'summary','Corriger les champs');
    const fields=[
     ['titre','Titre','text',d.titre],['jour','Date','date',d.jour],['ville','Ville','text',d.ville],
     ['lieu','Lieu','text',d.lieu],['heure','Heure facultative','time',item.heure?.slice(0,5)||'']
    ].map(([key,name,type,value])=>[key,label(edit,name,type,value)]);
    const valider=btn(edit,'Enregistrer la correction',()=>run(async()=>{
     const patch=Object.fromEntries(fields.map(([k,input])=>[k,input.value.trim()]));
     await parcours('corriger',{id:d.id,revision:d.revision,...patch});
     await reload('Correction enregistrée. Relisez la nouvelle version.');
    }));
    valider.disabled=true;
    const texte=label(pane,'Texte éditorial du brouillon','area');
    const actions=el(pane,'div');
    texte.oninput=()=>{notice();actions.replaceChildren()};
    edit.oninput=()=>{actions.replaceChildren();valider.disabled=false;review.disabled=true;notice('Enregistrez la correction avant de relire.')};
    const review=btn(pane,'Relire le brouillon',()=>{
     actions.replaceChildren();
     const prose=texte.value.trim();
     if(!prose || prose.length>6000 || /https?:|@|preuve privée|note interne/i.test(prose))
      return notice('Vérifiez le texte éditorial et retirez les informations privées.',true);
     el(actions,'p',prose);
     btn(actions,'Confirmer le transfert privé',()=>run(async()=>{
      if(!details.open || !actions.isConnected || texte.value.trim()!==prose)return;
      const r=await parcours('transferer',{p_id:d.id,p_revision:item.revision,p_texte:prose,p_confirme:true});
      if(r.etat!=='transfere'||r.id!==d.id||r.revision!==item.revision)throw Error('Transfert non confirmé.');
      filtre='tous';await reload('Brouillon privé enregistré. Aucune publication.');
     }),'accepter');
    });
   })};
   
  }

 }
 const actions=el(root,'div','',{class:'actions'});
 if(numero)btn(actions,'Page précédente',()=>{--numero;render()});
 if(rows.length>(numero+1)*taille)btn(actions,'Page suivante',()=>{++numero;render()});
}
async function demarrer(){
 const id=epoch;
 try{
  const verified=await ouvrirVeille(client);
  if(id!==epoch||document.visibilityState!=='visible')return;
  identity=verified.id;expiration=verified.expiresAt;
  await reload('Connexion administrateur vérifiée.');
 }catch(e){if(id===epoch)close(e.message==='expire'?'Ouvre ta session habituelle dans la V11.':e.message==='interdit'?'Cette session ne donne pas accès à Veille.':e.message==='ferme'?'Veille reste fermée. La V11 reste disponible.':'Veille indisponible. Aucun dossier affiché.');}
}
$('#actualiser').onclick=()=>run(()=>reload('Données actualisées.'));
client?.auth.onAuthStateChange?.((ev,session)=>{
  if(ev==='SIGNED_OUT')close('Session fermée. La V11 reste disponible.');
  else if(identity&&session?.user?.id!==identity){close('Nouvelle session à vérifier.');setTimeout(()=>void demarrer(),0);}
});
window.addEventListener('pagehide',()=>close('Session à vérifier.'));
window.addEventListener('pageshow',e=>{if(e.persisted)void demarrer()});
void demarrer();
