import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id);
const client=window.getDedicalivresSupabaseClient?.();
const add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const fields={pseudo:'Nom public',profile_type:'Type de profil',bio:'Biographie',location:'Localisation',website:'Site officiel',shop_url:'Boutique'};
const checks={identity:'Identité',photo:'Visuel',profile:'Type de profil',bio:'Biographie',location:'Localisation',website:'Site officiel',shop:'Boutique',history:'Historique de présence validé',no_duplicate:'Pas de doublon exact',validated:'Identité validée'};
let gen=0,sel=0,page=0,queuePage=0,queueGen=0,filter='',extended=false;
function clear(){++gen;++sel;q('fiches').replaceChildren();q('edition').replaceChildren();q('dossiers').replaceChildren();q('corrections').hidden=true;q('precedent').hidden=q('suivant').hidden=true;}
async function admin(){
 if(!client)throw Error('Registre indisponible.');
 const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Ouvre ta session ADMIN habituelle.');
 const r=await client.rpc('v12_auteurs_fiches_mode',{});if(r.error||r.data!==true)throw Error('Édition V12 fermée ou accès non autorisé.');
}
async function rpc(name,args){await admin();const r=await client.rpc(name,args);
 if(r.error?.code==='PT409'||r.error?.code==='55P03')throw Error('Conflit, identité ambiguë ou fiche modifiée : actualise le dossier.');
 if(r.error?.code==='PT422')throw Error('Preuve, données ou checklist non conformes. Vérifie les champs et les manques.');
 if(r.error)throw Error('Action non confirmée.');return r.data;
}
async function queue(g){
 if(!extended||g!==gen)return;const request=++queueGen,requested=queuePage;
 try{
  const ds=await rpc('v12_author_editorial_list',{p_page:queuePage});
  if(g!==gen||request!==queueGen||requested!==queuePage)return;if(!Array.isArray(ds))throw Error('File indisponible.');
  if(!ds.length&&queuePage>0){queuePage--;return queue(g);}
  q('corrections').hidden=false;q('dossiers').replaceChildren();q('queue-prev').hidden=queuePage===0;q('queue-next').hidden=ds.length<=20;
  q('queue-page').textContent='Page '+(queuePage+1);
  if(!ds.length)add(q('dossiers'),'p','Aucun dossier de correction.');
  const labels={pending:'À relire',approved:'Correction enregistrée',refused:'Refusé',restored:'Référence antérieure restaurée'};
  for(const d of ds.slice(0,20)){const card=add(q('dossiers'),'article');card.className='fiche';add(card,'h3',d.pseudo||'Profil auteur');add(card,'p',labels[d.state]||'État inconnu');if(d.published&&(d.state==='approved'||d.state==='restored'))add(card,'p','Diffusion publique à contrôler séparément.');const b=add(card,'button',d.state==='pending'?'Relire la correction':'Ouvrir le journal');b.type='button';b.onclick=()=>ouvrirDossier(d.id,g);}
 }catch(e){if(g===gen&&request===queueGen){q('corrections').hidden=false;q('dossiers').replaceChildren();add(q('dossiers'),'p',e.message);}}
}
async function charger(i=0,query=filter,msg=''){
 clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{
  await admin();if(g!==gen)return;
  const mode=await client.rpc('v12_author_editorial_mode',{});if(g!==gen)return;
  extended=!mode.error&&mode.data===true;
  let p=client.from('authors').select('id,pseudo,slug,profile_type,bio,location,website,shop_url,updated_at,created_at,published,publication_ready,validated,editorial_status').is('merged_into',null);
  if(!extended)p=p.eq('published',false).eq('publication_ready',false);
  if(query)p=p.ilike('pseudo','%'+query.replace(/[%_\\]/g,'')+'%');
  const {data,error}=await p.order('pseudo').order('id').range(i*20,i*20+20);if(g!==gen)return;
  if(error||!Array.isArray(data))throw Error('Liste indisponible.');
  if(!data.length&&i>0)return charger(i-1,query);
  page=i;filter=query;q('statut').textContent=msg||(data.length?(extended?'Fiches auteurs':'Fiches en préparation (corrections publiques non activées)')+' · page '+(i+1):'Aucune fiche correspondante.');
  q('precedent').hidden=!i;q('suivant').hidden=data.length<=20;
  for(const row of data.slice(0,20)){const card=add(q('fiches'),'article');card.className='fiche';add(card,'h2',row.pseudo||'Sans nom');add(card,'p',[row.location||'Localisation non renseignée',row.published?'Publié':row.publication_ready?'Prêt':'En préparation'].join(' · '));const b=add(card,'button',row.published||row.publication_ready?'Préparer une correction':'Modifier la fiche');b.type='button';b.onclick=()=>ouvrir(row,g);}
  await queue(g);
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
function ouvrir(row,g){
 if(g!==gen)return;const s=++sel,alive=()=>g===gen&&s===sel;const panel=q('edition');panel.replaceChildren();add(panel,'h2',row.pseudo);
 const established=row.published||row.publication_ready;
 add(panel,'p',established?'La version actuelle reste intacte jusqu’à la validation explicite du dossier. Adresse canonique, visuel et historique inchangés.':'La fiche restera non publiée et reviendra à relire si tu la modifies.');
 const form=add(panel,'form');form.className='fiche';
 function field(label,name,max,tag='input'){const el=add(add(form,'label',label),tag);el.maxLength=max;el.value=row[name]??'';return el}
 let pseudo,type,source,ref,date,reason,identity;
 if(established){
  if(!extended||row.validated!==true||row.editorial_status!=='READY'){add(panel,'p','Ce profil nécessite d’abord un contrôle d’identité ou de publication.');return;}
  pseudo=field('Nom public / pseudonyme confirmé','pseudo',160);pseudo.required=true;
  const slug=field('Adresse canonique (inchangée)','slug',160);slug.readOnly=true;
  type=add(add(form,'label','Type de profil'),'select');const choices=[['','Non défini'],['author','Auteur/autrice'],['artist_author','Artiste-auteur'],['hybrid','Hybride']];if(row.profile_type&&!choices.some(([v])=>v===row.profile_type))choices.push([row.profile_type,'Type historique']);for(const [v,t] of choices){const opt=add(type,'option',t);opt.value=v;opt.selected=(row.profile_type||'')===v;}
 }
 const bio=field('Biographie','bio',5000,'textarea');bio.rows=6;const location=field('Localisation','location',200);const website=field('Site officiel','website',500);website.type='url';const shop=field('Boutique','shop_url',500);shop.type='url';
 if(established){
  source=field('Origine de la preuve (courriel, site officiel…)','',160);source.required=true;
  ref=field('Référence interne de preuve (jamais publique)','',500);ref.required=true;
  date=field('Date de la preuve','',0);date.type='date';date.required=true;date.max=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'});
  reason=field('Motif de la correction','',500,'textarea');reason.rows=3;reason.required=true;
  identity=add(add(form,'label','Je confirme avoir vérifié que ces informations concernent la même personne ou identité publique.'),'input');identity.type='checkbox';identity.required=true;
 }
 const status=add(form,'p');status.setAttribute('role','status');const save=add(form,'button',established?'Préparer le dossier privé':'Enregistrer en préparation');save.type='submit';
 if(established){const controls=()=>{save.disabled=!identity.checked||!source.value.trim()||!ref.value.trim()||!date.value||!reason.value.trim();};form.addEventListener('input',controls);form.addEventListener('change',controls);controls();}
 form.onsubmit=async ev=>{ev.preventDefault();if(!alive()||save.disabled)return;
  if(!confirm(established?'Préparer la correction sans toucher au profil actuel ?':'Enregistrer uniquement ces informations, sans publier ?'))return;
  save.disabled=true;status.textContent='Enregistrement…';try{
   if(established){
    const id=await rpc('v12_author_editorial_prepare',{p_auteur:row.id,p_revision:row.updated_at||row.created_at,p_pseudo:pseudo.value,p_type:type.value,p_bio:bio.value,p_location:location.value,p_website:website.value,p_shop:shop.value,p_source:source.value.trim(),p_reference:ref.value.trim(),p_date:date.value,p_reason:reason.value.trim(),p_same_identity:identity.checked});
    if(!alive())return;if(typeof id!=='string')throw Error('Dossier non confirmé.');
    if(alive()){const next=gen+1;await charger(page,filter);if(gen===next)await ouvrirDossier(id,next);}
   }else{
    const r=await rpc('v12_auteurs_fiche_modifier',{p_id:row.id,p_lu:row.updated_at||row.created_at,p_bio:bio.value,p_location:location.value,p_website:website.value,p_shop_url:shop.value});
    if(!alive())return;if(typeof r!=='boolean')throw Error('Enregistrement non confirmé.');
    await charger(page,filter,r?'Fiche enregistrée ; à relire.':'Aucun changement.');
   }
  }catch(e){if(alive())status.textContent=e.message;}finally{if(alive())save.disabled=false;}
 };
 panel.scrollIntoView({block:'nearest'});
}
async function ouvrirDossier(id,g){
 if(g!==gen)return;const s=++sel,alive=()=>g===gen&&s===sel,panel=q('edition');panel.replaceChildren();add(panel,'h2','Dossier de correction');const status=add(panel,'p','Lecture…');status.setAttribute('role','status');
 try{
  const d=await rpc('v12_author_editorial_detail',{p_id:id});if(!alive())return;if(!d||d.id!==id||!d.before||!d.proposed||!d.checks_before||!d.checks_after)throw Error('Dossier incomplet.');
  add(panel,'h3',d.pseudo);add(panel,'p','Adresse conservée : /auteurs/'+d.slug+'/');
  const stateLabel={pending:'Proposition privée à relire, fiche actuelle intacte.',approved:'Correction enregistrée dans le registre.',refused:'Dossier refusé, fiche inchangée.',restored:'Version antérieure restaurée dans le registre.'};
  status.textContent=(stateLabel[d.state]||'État inconnu')+(d.changed?' Le registre a changé depuis ce dossier.':'');
  if(d.published&&['approved','restored'].includes(d.state))add(panel,'p','La diffusion de cette correction sur le site reste à vérifier séparément.');
  add(panel,'h3','Comparer et relire');
  for(const [key,label] of Object.entries(fields)){
   const changed=d.before[key]!==d.proposed[key];const card=add(panel,'article');card.className='fiche';add(card,'h4',label+(changed?' · Modifié':' · Inchangé'));
   if(changed){add(card,'b','Actuel / avant');add(card,'p',d.before[key]||'Non renseigné');add(card,'b','Proposé');add(card,'p',d.proposed[key]||'Non renseigné');}
   else add(card,'p',d.before[key]||'Non renseigné');
  }
  add(panel,'h3','Preuve privée');add(panel,'p',[d.source,d.date,d.reference].filter(Boolean).join(' · '));add(panel,'p',d.reason||'');
  add(panel,'h3','Checklist générale (actuel → proposé)');
  const ul=add(panel,'ul');let missing=false,regression=false;
  for(const [key,label] of Object.entries(checks)){
   const b=d.checks_before[key]===true,c=d.checks_after[key]===true;missing||=!c;regression||=b&&!c;
   add(ul,'li',(b?'✓':'✗')+' → '+(c?'✓':'✗')+' '+label+(!b&&!c?' (manque préexistant)':''));
  }
  if(missing)add(panel,'p','Les manques historiques ne sont pas inventés. Le dossier ne peut pas rendre public un profil privé, ni autoriser un nouveau profil.');
  if(d.state==='pending'){
   const reviewed=add(add(panel,'label','J’ai relu les changements, leurs preuves et la checklist générale.'),'input');reviewed.type='checkbox';
   const identity=add(add(panel,'label','Je vérifie la continuité de la même identité, sans changement d’adresse ni fusion.'),'input');identity.type='checkbox';
   const legacy=add(add(panel,'label','Je reconnais les manques historiques non aggravés et n’invente aucune présence.'),'input');legacy.type='checkbox';legacy.parentElement.hidden=!missing;
   const note=add(add(panel,'label','Motif en cas de refus'),'textarea');note.maxLength=500;
   const approve=add(panel,'button','Valider la correction'),refuse=add(panel,'button','Refuser le dossier');approve.type=refuse.type='button';
   let busy=false;const controls=()=>{approve.disabled=busy||d.changed||regression||!reviewed.checked||!identity.checked||(missing&&!legacy.checked);refuse.disabled=busy||!reviewed.checked||!note.value.trim();};for(const el of [reviewed,identity,legacy,note]){el.oninput=controls;el.onchange=controls;}controls();
   const decide=async action=>{if(!alive()||busy||((action==='approve'?approve:refuse).disabled))return;if(!confirm(action==='approve'?'Valider cette correction sans modifier l’état de publication existant ?':'Refuser ce dossier, sans modifier la fiche ?'))return;
    busy=true;controls();status.textContent='Décision…';try{const ok=await rpc('v12_author_editorial_decide',{p_id:id,p_action:action,p_reviewed:reviewed.checked,p_same_identity:identity.checked,p_ack_legacy:legacy.checked,p_note:action==='refuse'?note.value.trim():null});if(!alive())return;if(ok!==true)throw Error('Décision non confirmée.');
     if(alive()){const next=gen+1;await charger(page,filter);if(gen===next)await ouvrirDossier(id,next);}
    }catch(e){if(alive())status.textContent=e.message+' En cas de doute, rouvre le journal.';}finally{if(alive()){busy=false;controls();}}};
   approve.onclick=()=>decide('approve');refuse.onclick=()=>decide('refuse');
  }else if(d.state==='approved'&&!d.changed){
   const confirmBox=add(add(panel,'label','Je confirme restaurer exactement les informations antérieures, toujours valides.'),'input');confirmBox.type='checkbox';
   const note=add(add(panel,'label','Motif de restauration'),'textarea');note.maxLength=500;
   let busy=false;const restore=add(panel,'button','Restaurer les informations antérieures');restore.type='button';const controls=()=>{restore.disabled=busy||!confirmBox.checked||!note.value.trim();};confirmBox.onchange=note.oninput=controls;controls();
   restore.onclick=async()=>{if(!alive()||restore.disabled||!confirm('Restaurer les seules informations de ce dossier ?'))return;busy=true;controls();try{const res=await rpc('v12_author_editorial_restore',{p_id:id,p_confirm:confirmBox.checked,p_note:note.value.trim()});if(!alive())return;if(res!==true)throw Error('Restauration non confirmée.');if(alive()){const next=gen+1;await charger(page,filter);if(gen===next)await ouvrirDossier(id,next);}}catch(e){if(alive())status.textContent=e.message;}finally{if(alive()){busy=false;controls();}}};
  }
  panel.scrollIntoView({block:'nearest'});
 }catch(e){if(alive())status.textContent=e.message;}
}
q('actualiser').onclick=()=>{queuePage=0;void charger(0,q('recherche').value.trim());};q('recherche').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();queuePage=0;void charger(0,q('recherche').value.trim());}};
q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
q('queue-prev').onclick=()=>{if(queuePage>0){queuePage--;void queue(gen);}};q('queue-next').onclick=()=>{queuePage++;void queue(gen);};
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else clear()});void charger();
