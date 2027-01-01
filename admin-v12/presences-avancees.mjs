import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
let gen=0,page=0;
function clear(){++gen;q('fiches').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;}
async function charger(i=0,msg=''){
 clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{
  const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');if(g!==gen)return;
  const r=await client.rpc('v12_presences_anciennes_file',{p_offset:i*20});if(g!==gen)return;
  if(r.error){if(['PT403','42501','PGRST202'].includes(r.error.code))throw Error('Parcours fermé ou rôle administrateur requis.');throw Error('File indisponible.');}
  const latest=await client.auth.getUser();if(g!==gen)return;if(latest.data?.user?.id!==u.data.user.id)throw Error('Session changée.');
  if(!Array.isArray(r.data)||r.data.length>21)throw Error('File indisponible.');if(!r.data.length&&i>0)return charger(i-1,msg);
  page=i;q('statut').textContent=msg||(r.data.length?'Demandes · page '+(i+1):'Aucune demande à rattacher ni ancienne demande non traitée.');q('precedent').hidden=!i;q('suivant').hidden=r.data.length<=20;
  for(const row of r.data.slice(0,20)){
    const card=add(q('fiches'),'article');card.className='fiche';add(card,'h2',row.nom);add(card,'p',[row.rencontre,row.a_partir,row.passee?'Rencontre passée':'Rencontre à venir ou sans date'].filter(Boolean).join(' · '));
    const correction=add(card,'a','Corriger la présence');correction.href='./presences-correction.html?'+new URLSearchParams({id:row.id,revision:row.revision});
    const status=add(card,'p');status.setAttribute('role','status');let locked=false;
    const run=async(name,args,confirmation)=>{if(g!==gen||locked||!confirm(confirmation))return;locked=true;for(const b of card.querySelectorAll('button'))b.disabled=true;status.textContent='Enregistrement…';try{const result=await client.rpc(name,args);if(g!==gen)return;if(result.error||result.data!==row.id){status.textContent=result.error?.code==='PT409'?'Conflit ou dossier modifié : actualise avant de réessayer.':'Écriture non confirmée. Actualise avant de réessayer.';return;}await charger(page,name==='v12_presences_rattacher'?'Auteur rattaché. Demande toujours en attente.':'Décision ancienne enregistrée.');}catch{if(g===gen)status.textContent='Connexion interrompue ; actualise avant de réessayer.';}};
    if(!row.auteur_lie&&!row.eligible_retro){
      const candidates=Array.isArray(row.candidats)?row.candidats:[];
      if(candidates.length===1&&candidates[0].valide===true){const a=candidates[0];add(card,'p','Identité concordante : '+a.nom+' · '+a.adresse);const b=add(card,'button','Rattacher sans valider');b.type='button';b.onclick=()=>run('v12_presences_rattacher',{p_id:row.id,p_revision:row.revision,p_auteur:a.id},'Rattacher cette demande à '+a.nom+' sans la valider ?');}
      else {add(card,'p',candidates.length>1?'Plusieurs identités concordantes : aucun rattachement automatique.':'Aucune identité unique déjà validée.');const a=add(card,'a','Vérifier ou créer un profil auteur');a.href='/admin-v12/auteurs-identite.html';}
    }
    if(row.eligible_retro){const check=add(add(card,'label','Je confirme avoir vérifié une preuve de participation à cette rencontre passée.'),'input');check.type='checkbox';const v=add(card,'button','Valider la présence passée'),r=add(card,'button','Refuser la présence passée');v.type=r.type='button';v.disabled=true;check.onchange=()=>{if(!locked)v.disabled=!check.checked};
      v.onclick=()=>run('v12_presences_retrospective',{p_id:row.id,p_revision:row.revision,p_valider:true,p_preuve_confirmee:check.checked},'Valider cette présence passée et l’ajouter à l’historique ?');
      r.onclick=()=>run('v12_presences_retrospective',{p_id:row.id,p_revision:row.revision,p_valider:false,p_preuve_confirmee:false},'Refuser cette ancienne demande ?');
    }
    if(row.auteur_lie&&!row.passee){const a=add(card,'a','Traiter dans les présences à venir');a.href='/admin-v12/presences.html';}
    if(row.passee&&row.auteur_lie&&!row.eligible_retro)add(card,'p','Rencontre ou identité à vérifier avant toute décision.');
  }
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
q('actualiser').onclick=()=>charger(page);q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else clear()});void charger();
