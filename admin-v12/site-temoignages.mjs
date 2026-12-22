import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const labels={attente:'En attente',valide:'Public',refuse:'Refusé',archive:'Archivé'};
const dates=x=>x&&Number.isFinite(Date.parse(x))?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(x)):'—';
let gen=0,sel=0,page=0,mode='tous',busy=false;
function clear(){++gen;++sel;q('fiches').replaceChildren();q('historique').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;}
async function charger(i=0,scope=mode,msg=''){
 if(busy)return;clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');if(g!==gen)return;
 const r=await client.rpc('v12_temoignages_file',{p_etat:scope,p_offset:i*20});if(g!==gen)return;if(r.error){if(['PT403','42501','PGRST202'].includes(r.error.code))throw Error('Parcours fermé ou rôle administrateur requis.');throw Error('Liste indisponible.');}
 if(!Array.isArray(r.data)||r.data.length>21)throw Error('Liste indisponible.');if(!r.data.length&&i>0)return charger(i-1,scope,msg);
 page=i;mode=scope;q('statut').textContent=msg||(r.data.length?'Témoignages · page '+(i+1):'Aucun témoignage correspondant.');q('precedent').hidden=!i;q('suivant').hidden=r.data.length<=20;
 for(const row of r.data.slice(0,20)){const card=add(q('fiches'),'article');card.className='fiche';add(card,'h2',row.pseudo||'Sans pseudonyme');add(card,'p',labels[row.etat]||'État inconnu');if(row.rencontre)add(card,'p',row.rencontre);add(card,'p',row.message);if(row.archive_motif)add(card,'p','Motif privé de l’archive : '+row.archive_motif);
 if(row.image_url&&/^https:\/\/(dedicalivres\.fr|pub-45a59368068e48578d3b1a1bb519c543\.r2\.dev|pwyetrqyiaxpzjrafpvb\.supabase\.co)\/[^\s<>@]+$/.test(row.image_url)){const a=add(card,'a','Voir la photo');a.href=row.image_url;a.target='_blank';a.rel='noopener noreferrer';}else if(row.image_url)add(card,'p','Photo liée à une source non autorisée : vérifier avant publication.');
 const j=add(card,'button','Journal des décisions');j.type='button';j.onclick=()=>journal(row,g);
 const buttons=add(card,'div');const mk=(label,action)=>{const b=add(buttons,'button',label);b.type='button';b.onclick=()=>decider(row,g,b,action);};
 if(row.etat==='archive')mk('Restaurer le témoignage','restore');else{if(row.etat!=='valide')mk('Rendre public','validate');if(row.etat!=='attente')mk('Remettre en attente','pending');if(row.etat!=='refuse')mk('Refuser','reject');mk('Archiver sans supprimer','archive');}
 }
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
async function journal(row,g){const s=++sel,alive=()=>g===gen&&s===sel,panel=q('historique');panel.replaceChildren();add(panel,'h2','Journal · '+row.pseudo);const status=add(panel,'p','Chargement…');try{const r=await client.rpc('v12_temoignage_journal',{p_id:row.id});if(!alive())return;if(r.error||!Array.isArray(r.data))throw Error('Journal indisponible.');status.textContent=r.data.length?r.data.length+' décision(s) V12.':'Aucune décision enregistrée en V12.';for(const entry of r.data)add(panel,'p',dates(entry.cree)+' · '+(labels[entry.avant]||entry.avant)+' → '+(labels[entry.apres]||entry.apres));}catch(e){if(alive())status.textContent=e.message;}}
async function decider(row,g,b,action){
 if(busy||g!==gen)return;let motif=null,confirme=false;
 if(action==='archive'){motif=prompt('Motif privé de l’archivage (3 à 500 caractères) :');if(motif===null)return;motif=motif.trim();if(motif.length<3||motif.length>500){q('statut').textContent='Motif de 3 à 500 caractères requis.';return;}}
 const question={validate:'Rendre ce témoignage public ? Vérifie notamment le message et le droit d’utiliser sa photo.',pending:'Retirer ce témoignage du public et le remettre en attente ?',reject:'Refuser ce témoignage ?',archive:'Archiver ce témoignage sans le supprimer ?',restore:'Restaurer ce témoignage avec son état précédent, y compris sa visibilité publique si elle était active ?'}[action];
 if(!confirm(question))return;confirme=action==='validate'||action==='restore';busy=true;b.disabled=true;q('actualiser').disabled=q('mode').disabled=true;q('statut').textContent='Enregistrement…';
 try{const r=await client.rpc('v12_temoignages_decider',{p_id:row.id,p_revision:row.revision,p_action:action,p_motif:motif,p_confirme_public:confirme});if(g!==gen)return;if(r.error||r.data!==row.id){q('statut').textContent=r.error?.code==='PT409'?'Témoignage modifié : actualise avant de réessayer.':r.error?.message||'Décision non confirmée. Actualise.';return;}busy=false;await charger(page,mode,'Décision enregistrée et journalisée.');}
 catch(e){if(g===gen)q('statut').textContent=e.message;}finally{busy=false;q('actualiser').disabled=q('mode').disabled=false;if(g===gen)b.disabled=false;}
}
q('actualiser').onclick=()=>charger(0,q('mode').value);q('mode').onchange=()=>charger(0,q('mode').value);q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!busy)void charger(page);else if(document.visibilityState!=='visible')clear()});void charger();
