import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
let gen=0,comparison=0,busy=false;
function clear(){++gen;++comparison;q('contenu').hidden=true;q('comparaison').replaceChildren();q('journal').replaceChildren();for(const id of ['principal','secondaire'])while(q(id).options.length>1)q(id).remove(1);}
async function admin(g){
 if(!client)throw Error('Registre indisponible.');const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Connexion ADMIN requise.');const id=u.data.user.id;
 const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1),latest=await client.auth.getUser();if(g!==gen)return false;if(r.error||!r.data?.some(row=>row.user_id===id)||latest.data?.user?.id!==id)throw Error('Rôle administrateur requis.');return true;
}
async function charger(msg=''){
 if(busy)return;clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{if(!await admin(g)||g!==gen)return;
 const [a,j]=await Promise.all([client.from('authors').select('id,pseudo,slug,published,publication_ready').is('merged_into',null).order('pseudo').order('id').limit(501),client.rpc('v12_auteurs_fusions_journal',{})]);if(g!==gen)return;
 if(a.error||j.error||!Array.isArray(a.data)||!Array.isArray(j.data)||a.data.length>500)throw Error('Registre indisponible ou parcours fermé. Utilise V11.');
 for(const r of a.data){for(const id of ['principal','secondaire']){const o=add(q(id),'option',(r.pseudo||'Sans nom')+' · '+r.slug+(r.published?' · Public':r.publication_ready?' · Prêt':''));o.value=r.id;}}
 if(!j.data.length)add(q('journal'),'p','Aucune fusion V12 enregistrée.');
 for(const r of j.data){const a=add(q('journal'),'article');add(a,'h3',r.secondaire+' → '+r.principal);add(a,'p',r.presences+' présence(s) · '+(r.annule?'Annulée':r.retour_possible?'Retour possible':'Retour bloqué après modification'));if(r.retour_possible&&!r.annule){const b=add(a,'button','Annuler cette fusion');b.type='button';b.onclick=()=>annuler(r,g,b);}}
 q('contenu').hidden=false;q('statut').textContent=msg||'Registre disponible. Sélectionne les deux profils.';
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
function invalider(){++comparison;q('comparaison').replaceChildren();}
async function comparer(){
 if(busy)return;invalider();const g=gen,s=comparison,p=q('principal').value,b=q('secondaire').value,panel=q('comparaison'),alive=()=>g===gen&&s===comparison;
 const status=add(panel,'p','Comparaison…');status.setAttribute('role','status');
 if(!p||!b||p===b){status.textContent='Sélectionne deux profils différents.';return;}
 try{if(!await admin(g)||!alive())return;const r=await client.rpc('v12_auteurs_fusion_simuler',{p_primary:p,p_secondary:b});if(!alive())return;if(r.error||!r.data||typeof r.data.version!=='string')throw Error('Comparaison indisponible. Recommence.');
 const d=r.data;status.textContent=d.presences+' présence(s) à déplacer · '+d.conflits+' conflit(s) · '+d.propositions+' proposition(s) en attente.';
 for(const [label,row] of [['À conserver',d.principal],['À archiver',d.secondaire]]){const card=add(panel,'article');add(card,'h3',label+' : '+row.nom);for(const v of [row.adresse,row.type,row.lieu,row.site,row.publique?'Public':row.prete?'Prêt':'Privé',row.validee?'Identité validée':'Identité non validée'])if(v)add(card,'p',v);}
 if(!d.eligible){add(panel,'p','Fusion bloquée : fiche secondaire protégée, conflit ou proposition en attente.');return;}
 const form=add(panel,'form'),source=add(add(form,'label','Source HTTPS établissant qu’il s’agit de la même personne'),'input');source.type='url';source.required=true;source.maxLength=1000;
 const check=add(add(form,'label','J’ai vérifié la preuve et confirme que les deux fiches concernent la même personne.'),'input');check.type='checkbox';check.required=true;
 const save=add(form,'button','Confirmer la fusion et archiver le doublon');save.type='submit';save.disabled=true;const note=add(form,'p');note.setAttribute('role','status');const maj=()=>{save.disabled=busy||!check.checked||!/^https:\/\/[^\s]+$/i.test(source.value.trim())};check.onchange=source.oninput=maj;
 form.onsubmit=async ev=>{ev.preventDefault();if(!alive()||busy||save.disabled||!confirm('Fusionner « '+d.secondaire.nom+' » dans « '+d.principal.nom+' » et transférer '+d.presences+' présence(s) ?'))return;busy=true;save.disabled=true;for(const id of ['principal','secondaire','comparer','actualiser'])q(id).disabled=true;
 try{if(!await admin(g)||!alive())return;const x=await client.rpc('v12_auteurs_fusion_confirmer',{p_primary:p,p_secondary:b,p_version:d.version,p_source:source.value.trim(),p_identite_confirmee:check.checked});if(!alive())return;if(x.error||!x.data?.audit_id){note.textContent='Fusion non confirmée. Recompare et vérifie le journal avant toute tentative.';return;}busy=false;await charger('Fusion enregistrée. '+x.data.presences+' présence(s) transférée(s).');}
 catch(e){if(alive())note.textContent=e.message;}finally{busy=false;for(const id of ['principal','secondaire','comparer','actualiser'])q(id).disabled=false;if(alive())maj();}};
 }catch(e){if(alive())status.textContent=e.message;}
}
async function annuler(row,g,btn){if(g!==gen||busy||!confirm('Annuler la fusion de « '+row.secondaire+' » ? Les liens sauvegardés seront restaurés si aucun état n’a changé.'))return;busy=true;btn.disabled=true;try{if(!await admin(g)||g!==gen)return;const r=await client.rpc('v12_auteurs_fusion_annuler',{p_audit:row.id});if(g!==gen)return;if(r.error||r.data?.audit_id!==row.id){q('statut').textContent='Retour non confirmé ou bloqué : actualise le journal.';return;}busy=false;await charger('Fusion annulée ; '+r.data.presences+' présence(s) restaurée(s).');}catch(e){if(g===gen)q('statut').textContent=e.message;}finally{busy=false;if(g===gen)btn.disabled=false;}}
q('actualiser').onclick=()=>charger();q('comparer').onclick=comparer;q('principal').onchange=q('secondaire').onchange=invalider;
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger();},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!busy)void charger();});void charger();
