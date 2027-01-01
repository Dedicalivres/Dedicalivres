import {suivreIdentite} from './session-events.mjs';
export const limite=20;
export async function verifierPresences(client){
 if(!client)return 'indisponible';
 try{
  const {data,error}=await client.auth.getUser();
  if(!data?.user?.id)return !error||[401,403].includes(error.status)||error.name==='AuthSessionMissingError'?'connexion':'indisponible';
  const rep=await client.rpc('v12_presences_mode',{});
  if(rep.error)return ['42501','PGRST202'].includes(rep.error.code)?'ferme':'indisponible';
  return rep.data===true?'ouvert':'refuse';
 }catch{return 'indisponible';}
}
function demarrer(){
 const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.();
 const liste=q('file-presences'),etat=q('etat-presences'),reload=q('reload-presences'),prev=q('prev-presences'),next=q('next-presences');
 const messages={connexion:'Ouvre ta session habituelle dans la V11.',refuse:'Cette session ne donne pas accès aux présences.',ferme:'Les décisions V12 sont fermées. Utilise V11.',indisponible:'Les présences sont indisponibles. Actualise avant de réessayer.'};
 let page=0,gen=0;
 function add(parent,t,text=''){const n=document.createElement(t);n.textContent=text;parent.append(n);return n;}
 function lien(parent,text,href){const a=add(parent,'a',text);a.href=href;return a;}
 function bouton(parent,text,action){const b=add(parent,'button',text);b.type='button';b.onclick=action;return b;}

 // The dossier only proposes a grouping; the human checks each declaration and the public identity.
 const direct=v=>{try{const u=new URL(String(v).trim());return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname.includes('.')&&u.pathname.length>1&&!/[<>\s]/.test(String(v));}catch{return false;}};
 const slugify=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,160);
 const portraitOk=v=>/^https:\/\/pub-45a59368068e48578d3b1a1bb519c543\.r2\.dev\/author-portraits\/[a-z0-9/_.-]+\.(jpg|jpeg|png|webp)$/i.test(v||'');
 function dossierCard(row,dossier,loc){
  const c=add(liste,'article');c.className='fiche dossier-identite';
  add(c,'h2',row.nom+' · identité à vérifier');
  const lignes=dossier.lignes, pending=lignes.filter(x=>!x.deja_validee&&!x.auteur_lie&&x.evenement_valide);
  add(c,'p',pending.length+' demande'+(pending.length===1?'':'s')+' à rattacher · '+lignes.length+' déclaration'+(lignes.length===1?'':'s')+' rapprochée'+(lignes.length===1?'':'s')+'. Aucun rattachement automatique.');
  const editor=[...new Set(lignes.map(x=>x.publisher_name).filter(Boolean))].join(' · ');
  if(editor)add(c,'p','Éditeur déclaré : '+editor);
  const links=[...new Set(lignes.map(x=>x.author_profile_url||x.website).filter(Boolean))];
  const types=[...new Set(lignes.map(x=>x.author_profile_url_type).filter(Boolean))];
  for(const raw of links){const info=add(c,'p','Profil déclaré'+(types.length?' ('+types.join(' / ')+')':'')+' : '+raw);if(direct(raw)){add(info,'span',' · ');const a=lien(info,'Ouvrir pour vérifier',raw);a.target='_blank';a.rel='noopener noreferrer';}else add(info,'span',' · lien à corriger.');}
  for(const raw of [...new Set(lignes.map(x=>x.book_or_publisher_url).filter(Boolean))]){const p=add(c,'p','Livre / éditeur déclaré : '+raw);if(direct(raw)){const a=lien(p,' · Consulter',raw);a.target='_blank';a.rel='noopener noreferrer';}}
  if(dossier.tronque||pending.length>20){add(c,'p','Dossier trop volumineux : vérification manuelle nécessaire. Aucune écriture proposée.');lien(c,'Gérer les identités auteurs','./auteurs-identite.html');return;}
  const group=add(c,'fieldset');add(group,'legend','Choisir les présences à rattacher');
  const selected=new Map(), photos=[];
  for(const item of lignes){
   const line=add(group,'p');const label=add(line,'label');
   const edit=lien(line,'Corriger cette déclaration','./presences-correction.html?'+new URLSearchParams({id:item.id,revision:item.revision}));
   if(pending.includes(item)){const check=add(label,'input');check.type='checkbox';check.checked=false;selected.set(item.id,{check,row:item});}
   add(label,'span', [item.rencontre,item.a_partir,item.deja_validee?'Déjà validée (historique conservé)':item.auteur_lie?'Déjà rattachée':item.evenement_valide?'À valider après rattachement':'Rencontre à vérifier'].filter(Boolean).join(' · '));
   if(portraitOk(item.author_portrait_url)){const im=add(line,'img');im.src=item.author_portrait_url;im.alt='Portrait transmis pour cette déclaration';im.width=72;im.height=72;im.loading='lazy';im.referrerPolicy='no-referrer';if(pending.includes(item))photos.push(item);}
  }
  if(!pending.length)return;
  const form=add(c,'form');add(form,'h3','Une seule identité pour ces demandes');
  const field=(title,value='',type='text',max=160)=>{const label=add(form,'label',title);const input=add(label,'input');input.type=type;input.maxLength=max;input.value=value;input.required=true;return input;};
  const nom=field('Nom public complet ou pseudonyme d’auteur attesté',/\S\s+\S/.test(row.nom)?row.nom:'');
  const url=field('Lien direct vérifié du profil auteur',links.length===1&&direct(links[0])?links[0]:'','url',500);
  const preuve=field('Source attestant le nom public (lien HTTPS)','','url',1000);
  bouton(form,'Utiliser le lien direct comme preuve',()=>{preuve.value=url.value;refresh();});
  const check=(text)=>{const l=add(form,'label');const i=add(l,'input');i.type='checkbox';add(l,'span',text);return i;};
  const pseudo=check('Je confirme un pseudonyme distinctif d’un seul mot, attesté par cette source (pas un prénom seul).');
  const ident=check('J’ai vérifié le nom public, le lien et la concordance des demandes sélectionnées.');
  const photo=add(add(form,'label','Portrait à utiliser pour un nouveau profil (facultatif)'),'select');
  const aucun=add(photo,'option','Ne pas utiliser de portrait');aucun.value='';
  for(const item of photos){const o=add(photo,'option','Portrait transmis pour '+item.rencontre);o.value=item.id;}
  const droit=check('Je confirme le droit de diffuser le portrait sélectionné.');
  const info=add(form,'p');info.setAttribute('role','status');
  const save=add(form,'button','Vérifier l’identité et rattacher');save.type='submit';let locked=false;
  const chosen=()=>[...selected.values()].filter(x=>x.check.checked).map(x=>({id:x.row.id,revision:x.row.revision}));
  function refresh(){
   const name=nom.value.trim().replace(/\s+/g,' '),single=!name.includes(' ');
   const invalidName=name.length<3||!slugify(name)||/[<>@/]/.test(name)||(single&&(!pseudo.checked||name.toLocaleLowerCase()===row.nom.trim().toLocaleLowerCase()));
   droit.disabled=!photo.value;
   if(!photo.value)droit.checked=false;
   const photoOk=!photo.value||(droit.checked&&selected.get(photo.value)?.check.checked);
   save.disabled=locked||invalidName||!direct(url.value)||!direct(preuve.value)||!ident.checked||!chosen().length||!photoOk;
   save.textContent='Vérifier l’identité et rattacher'+(chosen().length?' '+chosen().length+' demande'+(chosen().length===1?'':'s'):'');
  }
  for(const el of c.querySelectorAll('input,select')){el.addEventListener('input',refresh);el.addEventListener('change',refresh);}
  form.onsubmit=async ev=>{
   ev.preventDefault();refresh();if(loc!==gen||save.disabled||!confirm('Vérifier l’identité '+nom.value.trim()+' et rattacher '+chosen().length+' demande(s) sans les valider ni publier le profil ?'))return;
   const args={p_id:row.id,p_revision:row.revision,p_lignes:chosen(),p_nom:nom.value.trim(),p_slug:slugify(nom.value),p_lien:url.value.trim(),p_preuve:preuve.value.trim(),p_identite_confirmee:ident.checked,p_pseudo_atteste:pseudo.checked,p_photo_id:photo.value||null,p_droit_photo:droit.checked};
   locked=true;for(const e of c.querySelectorAll('button,input,select'))e.disabled=true;info.textContent='Rattachement en cours…';
   try{const res=await client.rpc('v12_presences_dossier_rattacher',args);
    if(loc!==gen)return;
    const ids=res.data?.rattachees;
    if(!res.error&&typeof res.data?.auteur==='string'&&Array.isArray(ids)&&ids.length===args.p_lignes.length&&args.p_lignes.every(x=>ids.includes(x.id)))return charger(page,'Identité vérifiée et '+ids.length+' demande(s) rattachée(s). Chacune reste à valider.');
    info.textContent=res.error?.code==='PT422'?'Identité, lien ou droit du portrait incomplet. Actualise avant de corriger.':res.error?.code==='PT409'?'Conflit d’identité, demande modifiée ou doublon : aucune écriture confirmée. Actualise le registre.':'Résultat non confirmé. Actualise le registre avant toute nouvelle tentative.';
   }catch{if(loc===gen)info.textContent='Connexion interrompue. Actualise avant de réessayer.';}
  };
  refresh();
 }
 function fermer(){gen++;liste.replaceChildren();prev.hidden=next.hidden=true;reload.disabled=false;}
 async function charger(index=0,confirmation=''){
  fermer();const loc=gen;reload.disabled=true;etat.textContent='Vérification…';
  try{
   const mode=await verifierPresences(client);if(loc!==gen)return;
   if(mode!=='ouvert'){etat.textContent=messages[mode];return;}
   const {data,error}=await client.rpc('v12_presences_file_integrale',{p_offset:index*limite});
   if(loc!==gen)return;
   if(error||!Array.isArray(data)||data.length>limite+1)throw Error();
   if(!data.length&&index>0)return charger(index-1,confirmation);
   page=index;etat.textContent=confirmation||(data.length?'Présences · page '+(page+1):'Aucune demande en attente.');
   prev.hidden=!page;next.hidden=data.length<=limite;
   const vues=new Set();
   for(const row of data.slice(0,limite)){
    if(vues.has(row.id))continue;
    if(row.evenement_valide&&!row.auteur_lie&&row.type_participant!=='publisher'&&(!Array.isArray(row.candidats)||row.candidats.length===0)){
     try{const dr=await client.rpc('v12_presences_dossier_identite',{p_id:row.id,p_revision:row.revision});if(loc!==gen)return;
      if(!dr.error&&Array.isArray(dr.data?.lignes)&&dr.data.lignes.some(x=>x.id===row.id)){
       for(const x of dr.data.lignes)if(!x.deja_validee&&!x.auteur_lie&&x.evenement_valide)vues.add(x.id);
       dossierCard(row,dr.data,loc);continue;
      }
     }catch{if(loc!==gen)return;}
    }
    const c=add(liste,'article');c.className='fiche';add(c,'h2',row.nom);
    add(c,'p',[row.rencontre,row.a_partir,row.passee?'Rencontre passée':'Rencontre à venir ou sans date'].filter(Boolean).join(' · '));
    lien(c,'Corriger la présence','./presences-correction.html?'+new URLSearchParams({id:row.id,revision:row.revision}));
    const msg=add(c,'p');msg.setAttribute('role','status');let locked=false;
    const run=async(name,args,ask,success)=>{
     if(loc!==gen||locked||!confirm(ask))return;
     locked=true;for(const b of c.querySelectorAll('button,input'))b.disabled=true;msg.textContent='Enregistrement…';
     try{
      const res=await client.rpc(name,args);
      if(loc!==gen)return;
      if(!res.error&&res.data===row.id)return charger(page,success);
      msg.textContent=res.error?.code==='PT409'?'Demande déjà traitée, modifiée, ambiguë ou en double. Actualise la liste.':'Écriture non confirmée. Actualise avant de réessayer.';
     }catch{if(loc===gen)msg.textContent='Connexion interrompue. Actualise avant de réessayer.';}
    };
    const base={p_id:row.id,p_revision:row.revision};
    if(!row.evenement_valide){add(c,'p','Rencontre non validée : contrôler sa fiche avant toute décision.');continue;}
    if(row.eligible){
     add(c,'p','Identité rattachée ou organisation reconnue. Décision de présence à prendre.');
     for(const [label,yes] of [['Valider',true],['Refuser',false]])bouton(c,label,()=>run('v12_presences_decider',{...base,p_valider:yes},label+' cette demande ?', 'Décision enregistrée et ajoutée au journal.'));
    }else if(row.eligible_retro){
     const label=add(c,'label','Je confirme avoir vérifié une preuve de participation à cette rencontre passée. ');
     const check=add(label,'input');check.type='checkbox';
     const v=bouton(c,'Valider la présence passée',()=>run('v12_presences_retrospective',{...base,p_valider:true,p_preuve_confirmee:check.checked},'Valider cette présence passée et l’ajouter à l’historique ?', 'Décision ancienne enregistrée.'));
     v.disabled=true;check.onchange=()=>{if(!locked)v.disabled=!check.checked;};
     bouton(c,'Refuser la présence passée',()=>run('v12_presences_retrospective',{...base,p_valider:false,p_preuve_confirmee:false},'Refuser cette ancienne demande ?', 'Décision ancienne enregistrée.'));
    }else if(row.type_participant==='publisher'){
     add(c,'p','Organisation à vérifier avant toute décision.');
    }else if(!row.auteur_lie){
     const candidates=Array.isArray(row.candidats)?row.candidats:[];
     if(candidates.length===1&&candidates[0].valide===true){
      const a=candidates[0];add(c,'p','Profil auteur : '+a.nom+' · '+a.adresse);
      if(a.correspondance==='exacte'){
       bouton(c,'Rattacher au profil',()=>run('v12_presences_rattacher',{...base,p_auteur:a.id},'Rattacher cette demande à '+a.nom+' sans la valider ?', 'Auteur rattaché. Tu peux maintenant décider de sa présence.'));
      }else if(a.correspondance==='inverse'){
       add(c,'p','Nom et prénom inversés : vérifie que c’est réellement la même personne.');
       const label=add(c,'label','Je confirme cette identité après vérification. ');
       const check=add(label,'input');check.type='checkbox';
       const b=bouton(c,'Rattacher après vérification',()=>run('v12_presences_rattacher_inverse',{...base,p_auteur:a.id,p_identite_confirmee:check.checked},'Rattacher cette demande à '+a.nom+' sans la valider ?', 'Auteur rattaché. Tu peux maintenant décider de sa présence.'));
       b.disabled=true;check.onchange=()=>{if(!locked)b.disabled=!check.checked;};
      }
     }else{
      add(c,'p',candidates.length>1?'Plusieurs profils concordants : vérifier l’identité, aucun rattachement automatique.':'Aucun profil unique déjà validé. Vérifier ou créer une identité avant de rattacher.');
      lien(c,'Vérifier ou créer un profil auteur','./auteurs-identite.html');
     }
    }else{
     add(c,'p','Identité ou date à contrôler avant de prendre une décision.');
     lien(c,'Vérifier le profil auteur','./auteurs-identite.html');
    }
   }
  }catch{if(loc===gen)etat.textContent=messages.indisponible;}
  finally{if(loc===gen)reload.disabled=false;}
 }
 prev.onclick=()=>charger(page-1);next.onclick=()=>charger(page+1);reload.onclick=()=>charger(page);
 const suivre=suivreIdentite();
 client?.auth.onAuthStateChange?.((ev,session)=>{
  const change=suivre(ev,session);if(change==='ignorer')return;
  fermer();const loc=gen;etat.textContent=change==='fermer'?messages.connexion:'Vérification de la session…';
  if(change==='recharger')setTimeout(()=>{if(loc===gen&&document.visibilityState==='visible')void charger();},0);
 });
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else fermer();});
 void charger();
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',demarrer,{once:true});else demarrer();
}
