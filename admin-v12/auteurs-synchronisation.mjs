import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const phases={reserved:'Préparation privée',planned:'Projection contrôlée',pushed:'Commit transmis',pages_dispatching:'Construction à vérifier',pages_requested:'Vérification des fichiers publics en attente',confirmed:'Vérifié en ligne',halted:'Arrêt · contrôle nécessaire'};
const reasons={preflight:'Contrôle préalable incomplet',generation:'Projection à revoir',source_conflict:'Le registre a changé pendant le traitement',chain_conflict:'Les corrections ne forment pas une chaîne concordante',remote_conflict:'Une autre publication a modifié le site',ambiguous_push:'Transmission du commit à vérifier',pages_config:'Configuration de diffusion incompatible',pages_request:'Construction non confirmée',proof_conflict:'Les fichiers publics ne concordent pas',unexpected:'Vérification nécessaire',interrupted:'Traitement interrompu'};
let gen=0,busy=false;function clear(){++gen;q("commande").replaceChildren();q('compteurs').replaceChildren();q('historique').replaceChildren();}
async function charger(){
 clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{
  const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');
  const r=await client.rpc('v12_author_sync_admin_status',{});if(g!==gen)return;if(r.error||!r.data||!Array.isArray(r.data.recent))throw Error('Service de suivi non disponible ou accès non autorisé.');
  const x=r.data;
  q('statut').textContent=x.halted?'Pilote arrêté : '+(reasons[x.halted]||'contrôle requis'):x.armed?'Registre armé. L’exécution hébergée reste à vérifier ; les décisions restent humaines.':'Pilote non armé. Aucun envoi automatique.';
  if(!x.armed&&!x.ever_armed&&!x.halted&&x.pending===0){
   const panel=add(q('commande'),'article');panel.className='fiche';add(panel,'h2','Armer la diffusion des futures corrections');add(panel,'p','Action unique : les dossiers déjà existants sont exclus. Aucun profil n’est modifié, aucun envoi GitHub n’est activé par ce bouton.');
   const label=add(panel,'label','Motif de mise en service (20 caractères minimum)');const note=add(label,'textarea');note.maxLength=500;note.minLength=20;note.rows=3;
   const confirmation=add(panel,'label');const cb=add(confirmation,'input');cb.type='checkbox';confirmation.append(document.createTextNode(' Je confirme que seules les futures corrections validées seront admissibles à la diffusion.'));
   const arm=add(panel,'button','Armer le registre');arm.type='button';arm.disabled=true;
   const message=add(panel,'p');message.setAttribute('role','status');const update=()=>{arm.disabled=busy||!cb.checked||note.value.trim().length<20;};cb.onchange=note.oninput=update;
   arm.onclick=async()=>{if(busy||g!==gen||arm.disabled)return;busy=true;update();message.textContent='Contrôle de la session et de la frontière…';try{
    const user=await client.auth.getUser();if(g!==gen||user.data?.user?.id!==u.data.user.id)throw Error('Session changée.');
    const check=await client.rpc('v12_author_sync_admin_status',{});if(g!==gen)return;if(check.error||check.data?.armed||check.data?.ever_armed||check.data?.halted||check.data?.pending!==0)throw Error('État modifié : actualise avant une nouvelle décision.');
    const answer=await client.rpc('v12_author_sync_arm',{p_note:note.value.trim()});if(g!==gen)return;if(answer.error||answer.data!==true)throw Error('Armement non confirmé : actualise le statut avant de réessayer.');await charger();
   }catch(e){if(g===gen)message.textContent=e.message;}finally{busy=false;if(g===gen)update();}};
  }
  if(x.armed){const panel=add(q('commande'),'article');panel.className='fiche';add(panel,'h2','Arrêter les nouveaux passages');add(panel,'p','L’arrêt ne revient pas sur les décisions déjà enregistrées. Une diffusion en cours devra être vérifiée. La reprise reste contrôlée séparément.');const label=add(panel,'label','Motif de l’arrêt (20 caractères minimum)');const note=add(label,'textarea');note.maxLength=500;note.minLength=20;note.rows=3;const stop=add(panel,'button','Désarmer le registre');stop.type='button';stop.disabled=true;const m=add(panel,'p');m.setAttribute('role','status');const update=()=>{stop.disabled=busy||note.value.trim().length<20;};note.oninput=update;stop.onclick=async()=>{if(busy||g!==gen||stop.disabled)return;busy=true;update();try{const user=await client.auth.getUser();if(g!==gen||user.data?.user?.id!==u.data.user.id)throw Error('Session changée.');const result=await client.rpc('v12_author_sync_disarm',{p_note:note.value.trim()});if(g!==gen)return;if(result.error||result.data!==true)throw Error('Arrêt non confirmé : actualise le statut.');await charger();}catch(e){if(g===gen)m.textContent=e.message;}finally{busy=false;if(g===gen)update();}};}
  for(const [label,value] of [['Décisions en attente',x.pending],['Décisions vérifiées en ligne',x.confirmed]]){const c=add(q('compteurs'),'article');c.className='fiche';add(c,'h2',label);add(c,'p',Number.isSafeInteger(Number(value))&&Number(value)>=0?String(value):'Non disponible');}
  add(q('historique'),'h2','Derniers dossiers');if(!x.recent.length)add(q('historique'),'p','Aucun dossier traité.');
  for(const d of x.recent){const card=add(q('historique'),'article');card.className='fiche';add(card,'h3',d.slug||'Profil auteur');add(card,'p',phases[d.phase]||'État en cours de contrôle');
   if(d.decisions)add(card,'p',String(d.decisions)+' décision(s) dans le dossier');
   if(d.date){const dt=new Date(d.date);if(Number.isFinite(dt.getTime()))add(card,'p',dt.toLocaleString('fr-FR',{timeZone:'Europe/Paris'}));}
   if(d.phase==='confirmed'&&/^[a-z0-9][a-z0-9-]{0,119}$/.test(d.slug||'')){const a=add(card,'a','Voir la fiche publique');a.href='/auteurs/'+d.slug+'/';}
   if(d.phase==='halted')add(card,'p',reasons[d.reason]||'Contrôle nécessaire.');
  }
 }catch(e){if(g===gen)q('statut').textContent=e.message;}finally{if(g===gen)q('actualiser').disabled=false;}
}
q('actualiser').onclick=charger;const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent='Connexion requise.';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger()},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger();else clear()});void charger();
