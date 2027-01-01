import {suivreIdentite} from './session-events.mjs';
const WORKER='https://dedicalivres-v12-photo.dedicalivres.workers.dev';
const MAX=4*1024*1024;
const MIME=new Set(['image/jpeg','image/png','image/webp']);
const q=id=>document.getElementById(id);
const client=window.getDedicalivresSupabaseClient?.();
const add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el;};
let gen=0,selection=0,page=0,preview=null,filter='',extended=false;
const clearPreview=()=>{if(preview){URL.revokeObjectURL(preview);preview=null;}};
const clear=()=>{++gen;++selection;clearPreview();q('fiches').replaceChildren();q('edition').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;};
async function admin(){
 const user=await client.auth.getUser();if(!user.data?.user?.id)throw Error('Ouvre ta session ADMIN habituelle.');
 const mode=await client.rpc('v12_portrait_mode',{});if(mode.error||mode.data!==true)throw Error('Dépôt V12 fermé. Aucun changement possible.');
 const {data}=await client.auth.getSession();
 if(!data?.session?.access_token||data.session.user.id!==user.data.user.id)throw Error('Session expirée.');
 return data.session.access_token;
}
async function rpc(name,args){
 await admin();const r=await client.rpc(name,args);
 if(r.error){if(r.error.code==='PT409')throw Error('La fiche a changé. Actualise avant une nouvelle tentative.');throw Error('Opération non confirmée.');}
 return r.data;
}
async function request(path,body,headers={}){
 const token=await admin();
 const response=await fetch(WORKER+path,{method:'POST',headers:{Authorization:'Bearer '+token,...headers},body,credentials:'omit',cache:'no-store',redirect:'error'});
 const data=await response.json();
 if(!response.ok)throw Error(response.status===409?'La fiche a changé. Actualise avant une nouvelle tentative.':data.error||'Dépôt non confirmé.');
 return data;
}
async function charger(i=0,query=filter){
 clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{
  if(!client)throw Error('Service indisponible.');
  await admin();if(g!==gen)return;
  const mode=await client.rpc('v12_author_visual_mode',{});if(g!==gen)return;
  extended=!mode.error&&mode.data===true;
  let p=client.from('authors').select('id,pseudo,profile_type,location,avatar_url,updated_at,created_at,published,publication_ready'+(extended?',avatar_visual_kind,avatar_visual_alt,avatar_visual_ref':'')).is('merged_into',null);
  if(!extended)p=p.eq('published',false).eq('publication_ready',false);
  if(query)p=p.ilike('pseudo','%'+query.replace(/[%_\\]/g,'')+'%');
  const {data,error}=await p.order('pseudo').order('id').range(i*20,i*20+20);
  if(g!==gen)return;if(error||!Array.isArray(data))throw Error('Liste inaccessible.');
  if(!data.length&&i>0)return charger(i-1,query);
  page=i;filter=query;q('statut').textContent=(extended?'Tous les profils':'Profils en préparation (corrections publiques non activées)')+' · page '+(i+1);
  q('precedent').hidden=!i;q('suivant').hidden=data.length<=20;
  for(const row of data.slice(0,20)){
   const c=add(q('fiches'),'article');c.className='fiche';add(c,'h2',row.pseudo||'Sans titre');add(c,'p',[row.profile_type,row.location,row.published?'Publié':row.publication_ready?'Prêt':'En préparation'].filter(Boolean).join(' · '));
   const b=add(c,'button',row.avatar_url?'Modifier le visuel':'Ajouter un visuel');b.type='button';b.onclick=()=>ouvrir(row,g,extended);
  }
  if(!data.length)add(q('fiches'),'p','Aucun profil correspondant.');
 }catch(e){if(g===gen)q('statut').textContent=e.message;}finally{if(g===gen)q('actualiser').disabled=false;}
}
function safeImage(url){
 try{const u=new URL(url,location.origin);return ((u.origin==='https://pub-45a59368068e48578d3b1a1bb519c543.r2.dev'||u.origin==='https://dedicalivres.fr')&&u.protocol==='https:')?u.href:null;}catch{return null;}
}
function ouvrir(row,g,documented){
 if(g!==gen)return;const s=++selection,alive=()=>g===gen&&s===selection;clearPreview();
 const panel=q('edition');panel.replaceChildren();add(panel,'h2',row.pseudo);add(panel,'p',row.published?'Profil publié : la décision visuelle ne modifie pas son état de publication.':row.publication_ready?'Profil prêt : son état sera conservé.':'Profil privé : aucune publication nouvelle.');
 const previews=add(panel,'section');previews.className='ligne';
 const previous=add(previews,'div');add(previous,'h3','Visuel actuel');
 const old=safeImage(row.avatar_url);if(old){const im=add(previous,'img');im.src=old;im.alt=row.avatar_visual_ref===row.avatar_url&&row.avatar_visual_alt?row.avatar_visual_alt:'Visuel actuel';im.width=160;im.referrerPolicy='no-referrer';}else add(previous,'p',row.avatar_url?'Référence externe : aperçu non chargé.':'Aucun visuel.');
 const next=add(previews,'div');add(next,'h3','Nouveau visuel');const image=add(next,'img');image.hidden=true;image.width=160;image.alt='Aperçu local du fichier choisi';
 const form=add(panel,'fieldset');const field=(label,max,type='text')=>{const el=add(add(form,'label',label),'input');el.maxLength=max;el.type=type;return el;};
 const input=field('Image à déposer',0,'file');input.accept='image/jpeg,image/png,image/webp';
 let action,kind,alt,source,evidenceDate,holder,scope,reference;
 if(documented){
  action=add(add(form,'label','Action'),'select');const o=add(action,'option','Remplacer ou ajouter');o.value='replace';if(row.avatar_url){const opt=add(action,'option','Retirer de l’affichage');opt.value='remove';}
  kind=add(add(form,'label','Type du nouveau visuel'),'select');for(const [v,t] of [['','Choisir…'],['portrait','Portrait'],['oeuvre','Couverture / illustration d’une œuvre']]){const opt=add(kind,'option',t);opt.value=v;}
  alt=field('Texte alternatif public décrivant le visuel',200);
  source=field('Origine de l’autorisation ou du retrait (ex. courriel)',160);
  evidenceDate=field('Date de la preuve',0,'date');evidenceDate.max=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
  holder=field('Identité de la personne autorisant / demandant le retrait',200);
  scope=field('Portée de l’autorisation / demande de retrait',300);
  reference=field('Référence interne de preuve (jamais publique)',500);
 }
 const droit=field(documented?'Je confirme avoir vérifié l’autorisation de ce visuel ou la preuve de retrait.':'Je confirme disposer du droit d’utiliser ce nouveau portrait.',0,'checkbox');
 const status=add(panel,'p');status.setAttribute('role','status');
 const stage=add(panel,'button',documented?'Préparer la décision privée':'Préparer le dépôt privé'),attach=add(panel,'button','Confirmer la correction'),undo=add(panel,'button','Restaurer la référence précédente');
 for(const b of [stage,attach,undo])b.type='button';stage.disabled=true;attach.hidden=undo.hidden=true;
 let receipt=null,intent=null,busy=false,prepared=false,applied=false,locked=false,stageError='';
 const validFile=()=>{const f=input.files[0];return f&&MIME.has(f.type)&&f.size<=MAX&&f.size>0;};
 const proofValid=()=>!documented||!!(source.value.trim()&&evidenceDate.value&&evidenceDate.value<=evidenceDate.max&&holder.value.trim()&&scope.value.trim()&&reference.value.trim());
 const remove=()=>documented&&action.value==='remove';
 const choose=()=>{
  if(locked)return;clearPreview();image.hidden=true;input.disabled=remove();if(documented){kind.disabled=remove();alt.disabled=remove();}
  if(!remove()&&validFile()){preview=URL.createObjectURL(input.files[0]);image.src=preview;image.hidden=false;}
  stage.disabled=busy||!droit.checked||!proofValid()||(!remove()&&(!validFile()||(documented&&(!kind.value||!alt.value.trim()))));
  status.textContent=stage.disabled?'Choisis un fichier valide de 4 Mio maximum et renseigne les autorisations demandées.':'';
 };
 form.addEventListener('change',choose);form.addEventListener('input',choose);
 const controls=()=>{form.disabled=busy||locked;stage.disabled=busy||locked||applied;attach.disabled=busy||!prepared||applied;undo.disabled=busy||!applied;attach.hidden=!prepared||applied;undo.hidden=!applied;};
 const recovered=async()=>{
  if(!documented||!intent)return false;
  try{return (await rpc('v12_author_visual_status',{p_id:intent}))==='applied';}catch{return false;}
 };
 const success=()=>{
  prepared=false;applied=true;locked=true;controls();
  status.textContent=row.published?'Correction enregistrée dans le registre ; état publié conservé. Synchronisation de la fiche publique à vérifier séparément.':'Correction enregistrée ; état du profil conservé.';
 };
 stage.onclick=async()=>{
  if(busy||locked||stage.disabled||!alive())return;
  busy=true;locked=true;controls();status.textContent='Préparation privée…';
  try{
   if(documented){intent=await rpc('v12_author_visual_intent',{p_auteur:row.id,p_revision:row.updated_at||row.created_at,p_action:remove()?'remove':'replace',p_kind:remove()?null:kind.value,p_alt:remove()?null:alt.value.trim(),p_source:source.value.trim(),p_date:evidenceDate.value,p_holder:holder.value.trim(),p_scope:scope.value.trim(),p_reference:reference.value.trim(),p_rights:droit.checked});if(typeof intent!=='string')throw Error('Preuve non confirmée.');}
   if(!alive())return;
   if(!remove()){const r=await request('/author/stage',input.files[0],{'Content-Type':'application/octet-stream','X-V12-Author':row.id,'X-V12-Revision':row.updated_at||row.created_at,'X-V12-Droit':'oui'});receipt=r.id;if(typeof receipt!=='string')throw Error('Dépôt non confirmé.');}
   if(!alive())return;prepared=true;
   status.textContent=remove()?'Retrait préparé. Confirme pour retirer uniquement la référence publique.':'Visuel vérifié et déposé en privé. Confirme pour le rattacher.';
  }catch(e){if(alive()){locked=false;stageError=e.message+' Actualise avant une reprise en cas de doute.';}}
  finally{if(alive()){busy=false;controls();if(!locked){choose();if(stageError)status.textContent=stageError;stageError='';}}}
 };
 attach.onclick=async()=>{
  if(busy||!prepared||!alive()||!confirm(remove()?'Retirer la référence du visuel, sans supprimer le fichier original ?':'Confirmer le nouveau visuel ? L’ancienne image reste conservée.'))return;
  busy=true;controls();status.textContent='Validation…';
  try{
   let ok;
   if(remove())ok=await rpc('v12_author_visual_remove',{p_id:intent});
   else{const r=await request('/author/attach',JSON.stringify({id:receipt}),{'Content-Type':'application/json'});ok=r.applied;}
   if(!alive())return;if(ok!==true)throw Error('Rattachement non confirmé.');success();
  }catch(e){const already=await recovered();if(alive()){if(already)success();else{status.textContent=e.message+' Vérifie le registre avant toute reprise.';prepared=false;}}}
  finally{if(alive()){busy=false;controls();}}
 };
 undo.onclick=async()=>{
  if(busy||!applied||!alive()||!confirm('Confirme que tu disposes toujours du droit d’afficher l’ancienne image et veux restaurer sa référence, sans supprimer de fichier.'))return;
  busy=true;controls();
  try{
   const r=documented?await rpc('v12_author_visual_restore',{p_id:intent,p_rights:true}):await rpc('v12_portrait_restaurer',{p_id:receipt});
   if(!alive())return;if(r!==true)throw Error('Restauration refusée : la fiche a peut-être changé.');
   status.textContent='Référence précédente restaurée dans le registre. '+(row.published?'Synchronisation publique à vérifier.':'');applied=false;
  }catch(e){let restored=false;if(documented&&intent){try{restored=await rpc('v12_author_visual_status',{p_id:intent})==='restored';}catch{}}if(alive()){if(restored){status.textContent='Référence précédente restaurée dans le registre. '+(row.published?'Synchronisation publique à vérifier.':'');applied=false;}else status.textContent=e.message;}}finally{if(alive()){busy=false;controls();}}
 };
 panel.scrollIntoView({block:'nearest'});
}
q('actualiser').onclick=()=>charger(0,q('recherche').value.trim());q('recherche').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();void charger(0,q('recherche').value.trim());}};q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent='Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0);else q('statut').textContent='Ouvre ta session habituelle.';});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else clear();});
void charger();
