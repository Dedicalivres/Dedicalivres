import {suivreIdentite} from './session-events.mjs';
const root=document.getElementById('v11-widget-external'),status=document.getElementById('statut'),btn=document.getElementById('controle'),client=window.getDedicalivresSupabaseClient?.();
let gen=0,user=null,state={authenticated:false,status:'closed'};
window.DEDICALIVRES_ADMIN_CONTEXT=Object.freeze({getState:()=>state});
function fermer(message){++gen;user=null;state={authenticated:false,status:'closed'};root.replaceChildren();status.textContent=message;}
async function verifier(){
 const g=++gen;state={authenticated:false,status:'checking'};root.replaceChildren();btn.disabled=true;status.textContent='Vérification…';
 try{
  if(!client||!window.DPW_ADMIN||!window.DPW)throw Error('Module indisponible. Utilise V11.');
  const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Ouvre ta session ADMIN habituelle dans V11.');
  const id=u.data.user.id;
  const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1);
  if(g!==gen)return;if(r.error||!r.data?.some(row=>row.user_id===id))throw Error('Rôle administrateur requis.');
  const latest=await client.auth.getUser();if(g!==gen)return;if(latest.data?.user?.id!==id)throw Error('Session changée.');
  const remount=user!==id||!root.childElementCount;user=id;state={authenticated:true,status:'ready'};
  status.textContent='Gestion des campagnes active.';
  if(remount){root.replaceChildren();window.DPW_ADMIN.mount(root)}
 }catch(e){if(g===gen)fermer(e.message);}finally{btn.disabled=false;}
}
btn.onclick=verifier;
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;fermer(change==='fermer'?'Connexion requise.':'Vérification de la session…');if(change==='recharger')setTimeout(()=>{if(document.visibilityState==='visible')void verifier()},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void verifier()});void verifier();
