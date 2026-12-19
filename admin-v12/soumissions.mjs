import {creerRelecture} from './relecture.mjs';
import {suivreIdentite} from './session-events.mjs';
import {controlerEntree} from './controle.mjs';
import {pageSoumissions} from './file.mjs';
function demarrer(){
 const q=s=>document.querySelector(s), form=q('#file'), status=q('#etat'), actualiser=q('#actualiser'), prev=q('#avant'), next=q('#apres');
 const client=window.getDedicalivresSupabaseClient?.(), mode=q('#mode');
 const msg={connexion:'Ouvre ta session habituelle dans la V11.',refusee:'Cette session ne donne pas accès à l’administration.',indisponible:'Lecture indisponible. Aucun résultat n’est affiché.'};
 let generation=0, pile=[null];
 const clear=()=>{form.replaceChildren();if(mode)mode.textContent='';prev.hidden=next.hidden=true;prev.onclick=next.onclick=null;};
 const show=(parent,tag,value)=>{const a=document.createElement(tag);a.textContent=value;parent.append(a);};
 async function load(pages){
  const n=++generation;clear();actualiser.disabled=true;status.textContent='Chargement…';
  try {
   const auth=await controlerEntree(client);
   if(n!==generation)return;
   if(auth.status!=='lecture'){status.textContent=msg[auth.status];return;}
   const p=await pageSoumissions(client,pages.at(-1));
   if(n!==generation)return;
   let ouverte=false;
   if(mode){try{const m=await client.rpc('v12_soumissions_mode',{});ouverte=!m.error&&m.data===true;}catch{}
    if(n!==generation)return;
    mode.textContent=ouverte?'Modération V12 active. Chaque décision demande une confirmation.':'Lecture seule : la validation et le refus restent dans l’ADMIN V11.';
   }
   if(!p.rows.length&&pages.length>1)return load(pages.slice(0,-1));
   pile=pages;
   status.textContent='Soumissions en attente : '+auth.count+' · Page '+pile.length;
   if(!p.rows.length)show(form,'p','Aucune soumission visible.');
   for(const row of p.rows){
    const c=document.createElement('article');
    show(c,'h2',row.titre||'Sans titre');
    show(c,'p',[row.type_fiche,row.commune,row.debut,row.fin&&row.fin!==row.debut?row.fin:null].filter(Boolean).join(' · '));
    if(ouverte)creerRelecture({client,parent:c,row,etantActif:()=>n===generation,status,apres:()=>load([null])});
    form.append(c);
   }
   if(pile.length>1){prev.hidden=false;prev.onclick=()=>load(pile.slice(0,-1));}
   if(p.suivant){next.hidden=false;next.onclick=()=>load([...pile,p.suivant]);}
  } catch {if(n===generation)status.textContent=msg.indisponible;}
  finally{if(n===generation)actualiser.disabled=false;}
 }
 actualiser.onclick=()=>load([null]);
 const suivre=suivreIdentite();
 client?.auth.onAuthStateChange?.((ev,session)=>{
  const action=suivre(ev,session);
  if(action==='ignorer')return;
  const n=++generation;pile=[null];clear();actualiser.disabled=false;
  status.textContent=action==='fermer'?msg.connexion:'Vérification de la nouvelle session…';
  // Ne pas appeler le client Supabase à l'intérieur de son propre callback.
  if(action==='recharger')setTimeout(()=>{if(n===generation&&document.visibilityState==='visible')void load([null]);},0);
 });
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible')void load([null]);
  else {++generation;clear();actualiser.disabled=false;}
 });
 void load([null]);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',demarrer,{once:true});else demarrer();
