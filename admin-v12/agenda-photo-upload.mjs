import {suivreIdentite} from './session-events.mjs';
import {eventId,eventPage,eventNav} from './event-selection.mjs';
const WORKER='https://dedicalivres-v12-photo.dedicalivres.workers.dev';
const MAX=4*1024*1024;
const q=id=>document.getElementById(id);
const client=window.getDedicalivresSupabaseClient?.();
const add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el;};
let gen=0,selection=0,page=0,preview=null;
const clearPreview=()=>{if(preview){URL.revokeObjectURL(preview);preview=null;}};
const clear=()=>{++gen;++selection;clearPreview();q('fiches').replaceChildren();q('edition').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;};
async function admin(){
 const user=await client.auth.getUser();if(!user.data?.user?.id)throw Error('Ouvre ta session ADMIN habituelle.');
 const mode=await client.rpc('v12_photo_mode',{});if(mode.error||mode.data!==true)throw Error('Dépôt V12 fermé. Utilise V11.');
 const {data}=await client.auth.getSession();
 if(!data?.session?.access_token||data.session.user.id!==user.data.user.id)throw Error('Session expirée.');
 return data.session.access_token;
}
async function request(path,body,headers={}){
 const token=await admin();
 const response=await fetch(WORKER+path,{method:'POST',headers:{Authorization:'Bearer '+token,...headers},body,credentials:'omit',cache:'no-store',redirect:'error'});
 const data=await response.json();
 if(!response.ok)throw Error(response.status===409?'La fiche a changé. Actualise avant une nouvelle tentative.':data.error||'Dépôt non confirmé.');
 return data;
}
async function charger(i=0){
 clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{
  if(!client)throw Error('Service indisponible.');
  await admin();if(g!==gen)return;let archives=false;try{const m=await client.rpc('v12_agenda_parite_mode',{});archives=!m.error&&m.data===true;}catch{}if(g!==gen)return;
  const cible=eventId();
   const {data,error}=await eventPage(client.from('events').select('id,title,type,city,start_date,end_date,image_url,updated_at,created_at').eq('validated',true).eq('rejected',false).order('start_date',{ascending:false}).order('id',{ascending:true}),i,20,cible);
  if(g!==gen)return;if(error)throw Error('Liste inaccessible.');
  if(!data.length&&cible){q('statut').textContent='Rencontre absente ou non éditable dans ce parcours.';return;}
  if(!data.length&&i>0)return charger(i-1);
  page=i;q('statut').textContent='Fiches validées · page '+(i+1);
  q('precedent').hidden=!!cible||!i;q('suivant').hidden=!!cible||data.length<=20;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  for(const row of data.slice(0,20)){
   const c=add(q('fiches'),'article');c.className='fiche';add(c,'h2',row.title||'Sans titre');add(c,'p',[row.type,row.city,row.start_date].filter(Boolean).join(' · '));
   const b=add(c,'button',row.image_url?'Remplacer la photo':'Ajouter une photo');b.type='button';const historique=!!row.start_date&&(row.end_date||row.start_date)<today;b.disabled=!row.start_date||(historique&&!archives);b.onclick=()=>ouvrir(row,g,historique);if(cible){eventNav(q('fiches'),row);if(!b.disabled)ouvrir(row,g,historique);}
  }
 }catch(e){if(g===gen)q('statut').textContent=e.message;}finally{if(g===gen)q('actualiser').disabled=false;}
}
function ouvrir(row,g,historique=false){
 if(g!==gen)return;const s=++selection,alive=()=>g===gen&&s===selection;clearPreview();
 const panel=q('edition');panel.replaceChildren();add(panel,'h2',row.title);add(panel,'p',row.image_url?'Une photo existe déjà. Elle restera conservée.':'Pas encore de photo.');
 let preuve=null,note=null,droit=null;if(historique){add(panel,'p','Archive : le dépôt ne modifie ni les dates ni l’état de publication. Justificatif privé obligatoire.');preuve=add(add(panel,'label','Lien de preuve (privé)'),'input');preuve.type='url';preuve.maxLength=2000;note=add(add(panel,'label','Provenance du visuel (privée)'),'textarea');note.maxLength=1200;droit=add(add(panel,'label','Je confirme le droit de diffuser ce visuel.'),'input');droit.type='checkbox';}
 const input=add(add(panel,'label','Image à déposer'),'input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
 const image=add(panel,'img');image.hidden=true;image.width=220;image.alt='Aperçu local du fichier choisi';
 const status=add(panel,'p');status.setAttribute('role','status');
 const stage=add(panel,'button','Préparer le dépôt privé'),attach=add(panel,'button','Confirmer le remplacement public'),undo=add(panel,'button','Restaurer la référence précédente');
 for(const b of [stage,attach,undo])b.type='button';stage.disabled=true;attach.hidden=undo.hidden=true;
 let receipt=null,busy=false;
 input.onchange=()=>{clearPreview();receipt=null;if(historique)preuve.disabled=note.disabled=droit.disabled=false;attach.hidden=true;undo.hidden=true;const f=input.files[0];image.hidden=true;stage.disabled=!f||f.size>MAX||!f.size||busy;status.textContent=stage.disabled?'Choisis un fichier valide de 4 Mio maximum.':'';if(!stage.disabled){preview=URL.createObjectURL(f);image.src=preview;image.hidden=false;}};
 stage.onclick=async()=>{if(busy||!input.files[0]||!alive())return;busy=true;stage.disabled=input.disabled=true;status.textContent='Préparation privée…';
  try{if(historique){if(!droit.checked||!preuve.value||!note.value.trim())throw Error('Complète la preuve et l’autorisation du visuel.');const p=await client.rpc('v12_agenda_parite_photo_autoriser',{p_event:row.id,p_revision:row.updated_at||row.created_at,p_preuve:preuve.value,p_note:note.value.trim(),p_autorisee:droit.checked});if(!alive())return;if(p.error||p.data!==true)throw Error('Autorisation du dépôt historique non confirmée.');}const r=await request('/stage',input.files[0],{'Content-Type':'application/octet-stream','X-V12-Event':row.id,'X-V12-Revision':row.updated_at||row.created_at});if(!alive())return;receipt=r.id;if(historique)preuve.disabled=note.disabled=droit.disabled=true;attach.hidden=false;attach.disabled=false;status.textContent='Image vérifiée et déposée en privé. Confirme pour la publier.';}
  catch(e){if(alive())status.textContent=e.message;}finally{if(alive()){busy=false;input.disabled=false;stage.disabled=!!receipt;}}};
 attach.onclick=async()=>{if(busy||!receipt||!alive()||!confirm('Rattacher cette nouvelle photo à la fiche publique ?'))return;busy=true;stage.disabled=input.disabled=attach.disabled=true;status.textContent='Validation…';
  try{const r=await request('/attach',JSON.stringify({id:receipt}),{'Content-Type':'application/json'});if(!alive())return;if(r.applied!==true)throw Error('Rattachement non confirmé.');status.textContent='Photo rattachée. Ancienne image conservée.';attach.hidden=true;undo.hidden=false;}
  catch(e){if(alive())status.textContent=e.message+' Vérifie la fiche avant de réessayer.';}finally{if(alive()){busy=false;input.disabled=false;}}};
 undo.onclick=async()=>{if(busy||!receipt||!alive()||!confirm('Restaurer la référence précédente sans supprimer aucun fichier ?'))return;busy=true;undo.disabled=true;
  try{await admin();const r=await client.rpc('v12_photo_restaurer2',{p_id:receipt});if(!alive())return;if(r.error||r.data!==true)throw Error('Restauration refusée : la fiche a peut-être changé.');status.textContent='Référence précédente restaurée.';undo.hidden=true;}catch(e){if(alive())status.textContent=e.message;}finally{if(alive()){busy=false;undo.disabled=false;}}};
 panel.scrollIntoView({block:'nearest'});
}
q('actualiser').onclick=()=>charger(page);q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent='Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0);else q('statut').textContent='Ouvre ta session habituelle.';});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else clear();});
void charger();
