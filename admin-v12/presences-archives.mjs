import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const labels={attente:'En attente',validee:'Validée',refusee:'Refusée',archivee:'Archivée'};
const dates=x=>x&&Number.isFinite(Date.parse(x))?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(x)):'—';
let gen=0,sel=0,page=0,mode='tous',busy=false;
function clear(){++gen;++sel;q('fiches').replaceChildren();q('historique').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;}
async function charger(i=0,scope=mode,msg=''){
 if(busy)return;clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');if(g!==gen)return;
 const r=await client.rpc('v12_presences_archives_file',{p_etat:scope,p_offset:i*20});if(g!==gen)return;if(r.error){if(['PT403','42501','PGRST202'].includes(r.error.code))throw Error('Parcours fermé ou rôle administrateur requis.');throw Error('Liste indisponible.');}
 if(!Array.isArray(r.data)||r.data.length>21)throw Error('Liste indisponible.');if(!r.data.length&&i>0)return charger(i-1,scope,msg);
 page=i;mode=scope;q('statut').textContent=msg||(r.data.length?'Présences · page '+(i+1):'Aucune présence correspondante.');q('precedent').hidden=!i;q('suivant').hidden=r.data.length<=20;
 for(const row of r.data.slice(0,20)){const card=add(q('fiches'),'article');card.className='fiche';add(card,'h2',row.pseudo||'Sans pseudonyme');add(card,'p',labels[row.etat]||'État inconnu');if(row.rencontre)add(card,'p',[row.rencontre,row.jour].filter(Boolean).join(' · '));if(row.archive_motif)add(card,'p','Motif privé de l’archive : '+row.archive_motif);
 const buttons=add(card,'div');const correction=add(buttons,'a',row.etat==='archivee'||row.etat==='refusee'?'Consulter la déclaration':'Corriger la présence');correction.href='./presences-correction.html?'+new URLSearchParams({id:row.id,revision:row.revision});const mk=(label,action)=>{const b=add(buttons,'button',label);b.type='button';b.onclick=()=>decider(row,g,b,action);};
 if(row.etat==='archivee')mk('Restaurer la présence','restore');else mk('Archiver sans supprimer','archive');
 }
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
async function decider(row,g,b,action){
 if(busy||g!==gen)return;let motif=null,confirme=false;
 if(action==='archive'){motif=prompt('Motif privé de l’archivage (3 à 500 caractères) :');if(motif===null)return;motif=motif.trim();if(motif.length<3||motif.length>500){q('statut').textContent='Motif de 3 à 500 caractères requis.';return;}}
 const question={archive:'Retirer cette présence sans la supprimer, y compris du public si elle y figure ?',restore:'Restaurer cette présence avec son état précédent, y compris sa visibilité publique si elle était active ?'}[action];
 if(!confirm(question))return;confirme=true;busy=true;b.disabled=true;q('actualiser').disabled=q('mode').disabled=true;q('statut').textContent='Enregistrement…';
 try{const r=await client.rpc('v12_presences_archives_decider',{p_id:row.id,p_revision:row.revision,p_action:action,p_motif:motif,p_confirme:confirme});if(g!==gen)return;if(r.error||r.data!==row.id){q('statut').textContent=r.error?.code==='PT409'?'Présence modifiée : actualise avant de réessayer.':r.error?.code==='23505'?'Restauration refusée : une présence active existe déjà.':r.error?.message||'Décision non confirmée. Actualise.';return;}busy=false;await charger(page,mode,'Décision enregistrée et journalisée.');}
 catch(e){if(g===gen)q('statut').textContent=e.message;}finally{busy=false;q('actualiser').disabled=q('mode').disabled=false;if(g===gen)b.disabled=false;}
}
q('actualiser').onclick=()=>charger(0,q('mode').value);q('mode').onchange=()=>charger(0,q('mode').value);q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!busy)void charger(page);else if(document.visibilityState!=='visible')clear()});void charger();
