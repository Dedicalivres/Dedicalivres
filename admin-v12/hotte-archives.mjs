import {suivreIdentite} from './session-events.mjs';
const root=document.querySelector('#archive'),status=document.querySelector('#statut'),btn=document.querySelector('#refresh'),client=window.getDedicalivresSupabaseClient?.();
let gen=0;function fermer(message){++gen;root.replaceChildren();root.hidden=true;status.textContent=message;}
function node(tag,text){const el=document.createElement(tag);el.textContent=String(text);return el;}
function ajouter(parent,tag,text){const e=node(tag,text);parent.append(e);return e;}
function entier(x){if(!Number.isSafeInteger(x)||x<0)throw Error('Données invalides');return x;}
function render(d){
 if(!d||!d.counts||!Array.isArray(d.catalogue)||!Array.isArray(d.offers))throw Error('Archive indisponible.');
 const c=d.counts;
 const dl=document.createElement('dl');
 for(const [label,key] of [['Offres enregistrées','offres'],['Offres validées','validees'],['Exemplaires confirmés','exemplaires'],['Fiches catalogue visibles','catalogue'],['Participations confirmées','lecteurs']]){ajouter(dl,'dt',label);ajouter(dl,'dd',entier(c[key]));}
 root.replaceChildren(node('h2','Bilan de l’édition 2026'),dl);
 const table=(title,rows,cols)=>{
  ajouter(root,'h2',title);const t=document.createElement('table'),thead=document.createElement('thead'),tr=document.createElement('tr');cols.forEach(([label])=>ajouter(tr,'th',label));thead.append(tr);t.append(thead);const body=document.createElement('tbody');
  for(const row of rows){const line=document.createElement('tr');for(const [,key] of cols)ajouter(line,'td',row[key]??'');body.append(line);}t.append(body);root.append(t);if(!rows.length)ajouter(root,'p','Aucun dossier.');
 };
 table('Catalogue historique',d.catalogue,[['Titre','titre'],['Auteur','auteur'],['Quantité','quantite'],['Format','format']]);
 table('Propositions du registre privé',d.offers,[['Titre','titre'],['Auteur','auteur'],['Quantité','quantite'],['Statut','statut']]);
 if(d.truncated===true)ajouter(root,'p','L’affichage est limité à 100 dossiers par liste. Les compteurs restent globaux.');
 root.hidden=false;
}
async function verifier(){const g=++gen;root.hidden=true;root.replaceChildren();btn.disabled=true;status.textContent='Vérification…';try{
 if(!client)throw Error('Session ADMIN indisponible.');
 const u=await client.auth.getUser();if(g!==gen)return;if(!u.data?.user?.id)throw Error('Connexion requise.');const id=u.data.user.id;
 const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1);if(g!==gen)return;if(r.error||!r.data?.some(row=>row.user_id===id))throw Error('Rôle administrateur requis.');
 const d=await client.rpc('v12_hotte_archive_resume');if(g!==gen)return;if(d.error)throw Error('Archive non ouverte ou indisponible.');const latest=await client.auth.getUser();if(g!==gen)return;if(latest.data?.user?.id!==id)throw Error('Session changée.');render(d.data);status.textContent='Archives privées · lecture seule.';
 }catch(e){if(g===gen)fermer(e.message);}finally{btn.disabled=false;}}
btn.onclick=verifier;const identite=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identite(ev,session);if(change==='ignorer')return;fermer('Vérification de la session…');if(change==='recharger')setTimeout(()=>{if(document.visibilityState==='visible')void verifier()},0);});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void verifier()});void verifier();
