import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const dates=x=>x&&Number.isFinite(Date.parse(x))?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(x)):'—';
let gen=0,sel=0,page=0,mode='venir',filter='',busy=false;
function clear(){++gen;++sel;q('fiches').replaceChildren();q('historique').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;}
async function charger(i=0,scope=mode,search=filter,msg=''){
 if(busy)return;clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');if(g!==gen)return;
 const r=await client.rpc('v12_event_retrait_file',{p_mode:scope,p_recherche:search,p_offset:i*20});if(g!==gen)return;if(r.error){if(['PT403','42501','PGRST202'].includes(r.error.code))throw Error('Parcours fermé ou rôle administrateur requis.');throw Error('Liste indisponible.');}
 if(!Array.isArray(r.data)||r.data.length>21)throw Error('Liste indisponible.');if(!r.data.length&&i>0)return charger(i-1,scope,search,msg);
 page=i;mode=scope;filter=search;q('statut').textContent=msg||(r.data.length?'Rencontres · page '+(i+1):'Aucune rencontre correspondante.');q('precedent').hidden=!i;q('suivant').hidden=r.data.length<=20;
 for(const row of r.data.slice(0,20)){const card=add(q('fiches'),'article');card.className='fiche';add(card,'h2',row.titre||'Sans titre');add(card,'p',[row.ville,row.debut,row.fin!==row.debut?row.fin:null].filter(Boolean).join(' · '));add(card,'p',row.etat==='public'?'Publiée':'Retirée / refusée');
 const j=add(card,'button','Journal V12');j.type='button';j.onclick=()=>journal(row,g);
 const a=add(card,'button',row.etat==='public'?'Retirer du public':'Remettre en relecture');a.type='button';a.onclick=()=>decider(row,g,a,row.etat==='public'?'retirer':'rouvrir');
 }
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
async function journal(row,g){const s=++sel,alive=()=>g===gen&&s===sel,panel=q('historique');panel.replaceChildren();add(panel,'h2','Journal · '+row.titre);const status=add(panel,'p','Chargement…');try{const r=await client.rpc('v12_event_retrait_historique',{p_id:row.id});if(!alive())return;if(r.error||!Array.isArray(r.data))throw Error('Journal indisponible.');status.textContent=r.data.length?r.data.length+' décision(s) V12.':'Aucune décision enregistrée en V12.';for(const entry of r.data)add(panel,'p',dates(entry.cree)+' · '+(entry.action==='retirer'?'Retrait':'Relecture')+' · Motif privé : '+entry.motif);}catch(e){if(alive())status.textContent=e.message;}}
async function decider(row,g,b,action){
 if(busy||g!==gen)return;let motif=prompt('Motif privé (3 à 500 caractères) :');if(motif===null)return;motif=motif.trim();if(motif.length<3||motif.length>500){q('statut').textContent='Motif de 3 à 500 caractères requis.';return;}
 if(!confirm(action==='retirer'?'Retirer « '+row.titre+' » du registre public ? Une tâche de retrait sera créée ; la fiche et ses données seront conservées.':'Remettre « '+row.titre+' » en relecture, sans la republier ?'))return;
 busy=true;b.disabled=true;q('actualiser').disabled=q('mode').disabled=q('recherche').disabled=true;q('statut').textContent='Enregistrement…';
 try{const r=await client.rpc('v12_event_retrait_decider',{p_id:row.id,p_revision:row.revision,p_action:action,p_motif:motif,p_confirme:true});if(g!==gen)return;if(r.error||r.data!==row.id){q('statut').textContent=r.error?.code==='PT409'?'Fiche modifiée : actualise avant de réessayer.':'Décision non confirmée. Actualise.';return;}busy=false;await charger(page,mode,filter,action==='retirer'?'Retrait enregistré. Consulte la file technique pour la mise à jour publique.':'Fiche remise en relecture, sans publication.');}
 catch(e){if(g===gen)q('statut').textContent='Décision non confirmée. Actualise.';}finally{busy=false;q('actualiser').disabled=q('mode').disabled=q('recherche').disabled=false;if(g===gen)b.disabled=false;}
}
const search=()=>charger(0,q('mode').value,q('recherche').value.trim());q('actualiser').onclick=search;q('mode').onchange=search;q('recherche').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();void search();}};q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!busy)void charger(page);else if(document.visibilityState!=='visible')clear()});void charger();
