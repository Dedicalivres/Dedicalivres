import {suivreIdentite} from './session-events.mjs';
const $=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.();
const labels={PENDING:'En attente',RUNNING:'En cours',SUCCESS:'Réussies',FAILED:'Échecs',BLOCKED:'Bloquées'},motifs={validation:'Validation',edit:'Modification',unpublish:'Dépublication',delete:'Suppression',manual:'Manuel'};
const format=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
const date=x=>x&&Number.isFinite(Date.parse(x))?format.format(new Date(x)):'—';
let generation=0,rows=[];
function node(tag,text){const e=document.createElement(tag);e.textContent=String(text);return e}
function fermer(message){++generation;rows=[];$('contenu').hidden=true;$('liste').replaceChildren();$('compteurs').replaceChildren();$('statut').textContent=message;}
function afficher(){
 const s=$('filtre').value,r=rows.filter(x=>!s||x.status===s);$('resultats').textContent=r.length+' tâche(s) affichée(s).';
 $('liste').replaceChildren(...r.map(x=>{const a=document.createElement('article');a.append(node('h3',x.events?.title||'Événement supprimé ou non rattaché'),node('p',(labels[x.status]||'État inconnu')+' · '+(motifs[x.reason]||'Motif inconnu')),node('p','Demandée : '+date(x.requested_at)+' · terminée : '+date(x.finished_at)),node('p','Tentatives : '+Number(x.attempt_count||0)));return a}));
}
async function charger(){
 const g=++generation;rows=[];$('contenu').hidden=true;$('liste').replaceChildren();$('compteurs').replaceChildren();$('actualiser').disabled=true;$('statut').textContent='Vérification…';
 try{
  const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');
  const id=u.data.user.id;
  const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1);
  if(g!==generation)return;if(r.error||!r.data?.some(x=>x.user_id===id))throw Error('Rôle administrateur requis.');
  const [results,list]=await Promise.all([Promise.all(Object.keys(labels).map(status=>client.from('event_publication_jobs').select('id',{count:'exact',head:true}).eq('status',status))),client.from('event_publication_jobs').select('reason,status,requested_at,finished_at,attempt_count,events(title)').order('requested_at',{ascending:false}).limit(100)]);
  const latest=await client.auth.getUser();if(g!==generation)return;if(latest.data?.user?.id!==id)throw Error('Session changée.');
  if(list.error||results.some(x=>x.error||!Number.isInteger(x.count)))throw Error('Registre indisponible. Aucun compteur supposé.');
  rows=Array.isArray(list.data)?list.data:[];
  $('compteurs').replaceChildren(...Object.entries(labels).map(([k,v],i)=>node('li',v+' : '+results[i].count)));
  afficher();$('contenu').hidden=false;$('statut').textContent='File consultée à '+format.format(new Date())+' (Paris).';
 }catch(e){if(g===generation)fermer(e.message);}finally{if(g===generation||$('contenu').hidden)$('actualiser').disabled=false;}
}
$('actualiser').onclick=charger;$('filtre').onchange=afficher;
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;fermer(change==='fermer'?'Connexion requise.':'Vérification de la session…');if(change==='recharger')setTimeout(()=>{if(document.visibilityState==='visible')void charger()},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger()});void charger();
