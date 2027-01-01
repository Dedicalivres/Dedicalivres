import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.();
const add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const phases={reserved:'Lot réservé',preview_dispatching:'Prévisualisation en préparation',preview_running:'Prévisualisation en cours',preview_passed:'Prévisualisation vérifiée',execute_dispatching:'Publication en préparation',execute_running:'Publication en cours',complete:'Publication vérifiée',halted:'Arrêt · contrôle nécessaire'};
let gen=0,busy=false;
function clear(){++gen;q('rel04-details').replaceChildren();q('rel04-commande').replaceChildren();}
function valid(s){return s&&['armed','ever_armed','halted','canary_clear'].every(k=>typeof s[k]==='boolean')&&['eligible','previous_jobs','running','excluded_jobs','excluded_events','completed','batch_limit'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)};
function armable(s){return valid(s)&&!s.armed&&!s.ever_armed&&!s.halted&&s.canary_clear&&s.running===0&&s.active_phase===null;}
async function charger(){
 clear();const g=gen;q('rel04-statut').textContent='Vérification…';q('rel04-actualiser').disabled=true;
 try{
  const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');
  const r=await client.rpc('rel04_admin_status',{});if(g!==gen)return;if(r.error||!valid(r.data))throw Error('Service indisponible ou accès non autorisé.');const x=r.data;
  q('rel04-statut').textContent=x.halted?'Pilote arrêté. Vérification technique nécessaire avant toute reprise.':x.armed?'Registre armé. Les validations restent humaines ; la diffusion hébergée doit être vérifiée.':'Pilote non armé. Aucun lancement automatique.';
  const list=add(q('rel04-details'),'ul');for(const [k,v] of [['Travaux existants',x.previous_jobs],['Travaux historiques exclus',x.excluded_jobs],['Événements déjà publics exclus',x.excluded_events],['Validations nouvelles admissibles',x.eligible],['Lots vérifiés',x.completed],['Plafond du lot',x.batch_limit],['Publications en cours',x.running]])add(list,'li',k+' : '+v);
  if(x.active_phase)add(q('rel04-details'),'p',phases[x.active_phase]||'État à vérifier');
  for(const [label,id] of [['Prévisualisation',x.preview_run],['Publication',x.execute_run]])if(Number.isSafeInteger(id)&&id>0){const a=add(q('rel04-details'),'a',label+' · exécution '+id);a.href='https://github.com/Dedicalivres/Dedicalivres/actions/runs/'+id;}
  if(armable(x)||x.armed){const arming=!x.armed;const card=add(q('rel04-commande'),'article');card.className='fiche';add(card,'h3',arming?'Armer les futures validations':'Désarmer le pilote');add(card,'p',arming?'Tous les travaux précédents et toutes les fiches publiques existantes sont exclus. Un seul événement par lot ; aucune ancienne tâche ne sera relancée. Le déclenchement hébergé est activé séparément.':'L’arrêt bloque les prochains lancements. Une publication déjà réservée nécessite un contrôle avant toute reprise.');
   const l=add(card,'label','Motif (20 caractères minimum)');const note=add(l,'textarea');note.minLength=20;note.maxLength=500;note.rows=3;
   const cl=add(card,'label');const cb=add(cl,'input');cb.type='checkbox';cl.append(document.createTextNode(arming?' Je confirme le périmètre : uniquement les nouvelles validations humaines.':' Je confirme l’arrêt des nouveaux lancements.'));
   const btn=add(card,'button',arming?'Armer le registre':'Désarmer le registre');btn.type='button';const m=add(card,'p');m.setAttribute('role','status');const update=()=>{btn.disabled=busy||!cb.checked||note.value.trim().length<20;};cb.onchange=note.oninput=update;update();
   btn.onclick=async()=>{if(busy||g!==gen||btn.disabled)return;busy=true;update();try{const u2=await client.auth.getUser();if(g!==gen||u2.data?.user?.id!==u.data.user.id)throw Error('Session changée.');const check=await client.rpc('rel04_admin_status',{});if(g!==gen)return;if(check.error||!valid(check.data)||(arming?!armable(check.data):!check.data.armed))throw Error('État modifié : actualise le pilote.');const result=await client.rpc(arming?'rel04_arm':'rel04_disarm',arming?{p_note:note.value.trim(),p_limit:1}:{p_note:note.value.trim()});if(g!==gen)return;if(result.error)throw Error('Action non confirmée. Actualise avant toute nouvelle décision.');await charger();}catch(e){if(g===gen)m.textContent=e.message;}finally{busy=false;if(g===gen)update();}};
  }
 }catch(e){if(g===gen)q('rel04-statut').textContent=e.message;}finally{if(g===gen)q('rel04-actualiser').disabled=false;}
}
q('rel04-actualiser').onclick=charger;const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('rel04-statut').textContent='Connexion requise.';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger()},0)});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger();else clear()});void charger();
