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
 const messages={connexion:'Ouvre ta session habituelle dans la V11.',refuse:'Cette session ne donne pas accès aux présences.',ferme:'Les décisions V12 sont fermées. Utilise V11.',indisponible:'Les présences sont indisponibles.'};
 let page=0,gen=0;
 function add(parent,t,text){
  const n=document.createElement(t);n.textContent=text;parent.append(n);return n;
 }
 function fermer(){gen++;liste.replaceChildren();prev.hidden=next.hidden=true;reload.disabled=false;}
 async function charger(index=0,confirmation=''){
  fermer();const loc=gen;reload.disabled=true;etat.textContent='Vérification…';
  try{
   const mode=await verifierPresences(client);if(loc!==gen)return;
   if(mode!=='ouvert'){etat.textContent=messages[mode];return;}
   const {data,error}=await client.rpc('v12_presences_file',{p_offset:index*limite});
   if(loc!==gen)return;
   if(error||!Array.isArray(data)||data.length>limite+1)throw Error();
   if(!data.length&&index>0)return charger(index-1,confirmation);
   page=index;etat.textContent=confirmation||(data.length?'Présences · page '+(page+1):'Aucune demande en attente.');
   prev.hidden=!page;next.hidden=data.length<=limite;
   for(const row of data.slice(0,limite)){
    const c=add(liste,'article','');c.className='fiche';add(c,'h2',row.nom);add(c,'p',[row.rencontre,row.a_partir].filter(Boolean).join(' · '));
    if(!row.eligible){const a=add(c,'a','Traiter dans V11 : rencontre passée ou identité à vérifier');a.href='/admin-v11.html';continue;}
    const v=add(c,'button','Valider'),r=add(c,'button','Refuser'),msg=add(c,'p','');msg.setAttribute('role','status');v.type=r.type='button';
    const action=async valider=>{
     if(loc!==gen||v.disabled||!confirm((valider?'Valider':'Refuser')+' cette demande ?'))return;
     v.disabled=r.disabled=true;msg.textContent='Enregistrement…';
     try{
      const res=await client.rpc('v12_presences_decider',{p_id:row.id,p_revision:row.revision,p_valider:valider});
      if(loc!==gen)return;
      if(!res.error&&res.data===row.id)return charger(page,'Décision enregistrée et ajoutée au journal.');
      msg.textContent=res.error?.code==='PT409'?'Demande déjà traitée, modifiée ou en double. Actualise la liste.':'Décision non confirmée. Actualise avant de réessayer.';
     }catch{if(loc===gen)msg.textContent='Connexion interrompue. Actualise avant de réessayer.';}
     // Après une réponse incertaine, pas de réémission automatique.
    };
    v.onclick=()=>action(true);r.onclick=()=>action(false);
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
