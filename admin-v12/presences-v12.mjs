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
   for(const row of data.slice(0,limite)){
    const c=add(liste,'article');c.className='fiche';add(c,'h2',row.nom);
    add(c,'p',[row.rencontre,row.a_partir,row.passee?'Rencontre passée':'Rencontre à venir ou sans date'].filter(Boolean).join(' · '));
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
