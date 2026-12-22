import {suivreIdentite} from './session-events.mjs';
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
 const mode=await client.rpc('v12_portrait_mode',{});if(mode.error||mode.data!==true)throw Error('Dépôt V12 fermé. Utilise V11.');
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
  await admin();if(g!==gen)return;
  const {data,error}=await client.from('authors').select('id,pseudo,profile_type,location,avatar_url,updated_at,created_at').is('merged_into',null).eq('published',false).eq('publication_ready',false).order('pseudo',{ascending:true}).order('id',{ascending:true}).range(i*20,i*20+20);
  if(g!==gen)return;if(error)throw Error('Liste inaccessible.');
  if(!data.length&&i>0)return charger(i-1);
  page=i;q('statut').textContent='Profils en préparation · page '+(i+1);
  q('precedent').hidden=!i;q('suivant').hidden=data.length<=20;
  
  for(const row of data.slice(0,20)){
   const c=add(q('fiches'),'article');c.className='fiche';add(c,'h2',row.pseudo||'Sans titre');add(c,'p',[row.profile_type,row.location].filter(Boolean).join(' · '));
   const b=add(c,'button',row.avatar_url?'Remplacer le portrait':'Ajouter un portrait');b.type='button';b.onclick=()=>ouvrir(row,g);
  }
 }catch(e){if(g===gen)q('statut').textContent=e.message;}finally{if(g===gen)q('actualiser').disabled=false;}
}
function ouvrir(row,g){
 if(g!==gen)return;const s=++selection,alive=()=>g===gen&&s===selection;clearPreview();
 const panel=q('edition');panel.replaceChildren();add(panel,'h2',row.pseudo);add(panel,'p',row.avatar_url?'Un portrait existe déjà. Il restera conservé.':'Pas encore de portrait.');
 const input=add(add(panel,'label','Image à déposer'),'input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
 const droit=add(add(panel,'label','Je confirme disposer du droit d’utiliser ce nouveau portrait.'),'input');droit.type='checkbox';
 const image=add(panel,'img');image.hidden=true;image.width=220;image.alt='Aperçu local du fichier choisi';
 const status=add(panel,'p');status.setAttribute('role','status');
 const stage=add(panel,'button','Préparer le dépôt privé'),attach=add(panel,'button','Confirmer le rattachement au profil privé'),undo=add(panel,'button','Restaurer la référence précédente');
 for(const b of [stage,attach,undo])b.type='button';stage.disabled=true;attach.hidden=undo.hidden=true;
 let receipt=null,busy=false;
 const choisir=()=>{clearPreview();receipt=null;attach.hidden=true;undo.hidden=true;const f=input.files[0];image.hidden=true;stage.disabled=!droit.checked||!f||f.size>MAX||!f.size||busy;status.textContent=stage.disabled?'Choisis un fichier valide de 4 Mio maximum et confirme le droit du portrait.':'';if(!stage.disabled){preview=URL.createObjectURL(f);image.src=preview;image.hidden=false;}};input.onchange=droit.onchange=choisir;
 stage.onclick=async()=>{if(busy||!droit.checked||!input.files[0]||!alive())return;busy=true;stage.disabled=input.disabled=droit.disabled=true;status.textContent='Préparation privée…';
  try{const r=await request('/author/stage',input.files[0],{'Content-Type':'application/octet-stream','X-V12-Author':row.id,'X-V12-Revision':row.updated_at||row.created_at,'X-V12-Droit':'oui'});if(!alive())return;receipt=r.id;attach.hidden=false;attach.disabled=false;status.textContent='Portrait vérifié et déposé en privé. Confirme pour le rattacher au profil en préparation.';}
  catch(e){if(alive())status.textContent=e.message;}finally{if(alive()){busy=false;input.disabled=droit.disabled=false;stage.disabled=!!receipt;}}};
 attach.onclick=async()=>{if(busy||!receipt||!droit.checked||!alive()||!confirm('Rattacher ce nouveau portrait au profil en préparation, sans publier le profil ?'))return;busy=true;stage.disabled=input.disabled=droit.disabled=attach.disabled=true;status.textContent='Validation…';
  try{const r=await request('/author/attach',JSON.stringify({id:receipt}),{'Content-Type':'application/json'});if(!alive())return;if(r.applied!==true)throw Error('Rattachement non confirmé.');status.textContent='Portrait rattaché. Profil toujours privé et ancienne image conservée.';attach.hidden=true;undo.hidden=false;}
  catch(e){if(alive())status.textContent=e.message+' Vérifie la fiche avant de réessayer.';}finally{if(alive()){busy=false;input.disabled=droit.disabled=false;}}};
 undo.onclick=async()=>{if(busy||!receipt||!alive()||!confirm('Restaurer la référence précédente sans supprimer aucun fichier ?'))return;busy=true;undo.disabled=true;
  try{await admin();const r=await client.rpc('v12_portrait_restaurer',{p_id:receipt});if(!alive())return;if(r.error||r.data!==true)throw Error('Restauration refusée : la fiche a peut-être changé.');status.textContent='Référence précédente restaurée.';undo.hidden=true;}catch(e){if(alive())status.textContent=e.message;}finally{if(alive()){busy=false;undo.disabled=false;}}};
 panel.scrollIntoView({block:'nearest'});
}
q('actualiser').onclick=()=>charger(page);q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent='Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0);else q('statut').textContent='Ouvre ta session habituelle.';});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else clear();});
void charger();
