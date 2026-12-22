import {suivreIdentite} from './session-events.mjs';
const root=document.getElementById('tab-exports'),status=document.getElementById('statut'),btn=document.getElementById('controle'),client=window.getDedicalivresSupabaseClient?.();
let gen=0,user=null,mounted=false,closed=false;
window.DEDICALIVRES_ADMIN_AUTHENTICATED=false;
window.DEDICALIVRES_ADMIN_CONTEXT=Object.freeze({getClient:()=>window.DEDICALIVRES_ADMIN_AUTHENTICATED?client:null,getState:()=>({authenticated:window.DEDICALIVRES_ADMIN_AUTHENTICATED})});
function fermer(message){++gen;user=null;window.DEDICALIVRES_ADMIN_AUTHENTICATED=false;root.hidden=true;root.replaceChildren();if(mounted)closed=true;status.textContent=message;}
async function verifier(){
 const g=++gen;window.DEDICALIVRES_ADMIN_AUTHENTICATED=false;root.hidden=true;btn.disabled=true;status.textContent='Vérification…';
 try{
  if(!client)throw Error('Module indisponible. Utilise V11.');
  const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Ouvre ta session ADMIN habituelle dans V11.');
  const id=u.data.user.id;
  const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1);
  if(g!==gen)return;if(r.error||!r.data?.some(row=>row.user_id===id))throw Error('Rôle administrateur requis.');
  const latest=await client.auth.getUser();if(g!==gen)return;if(latest.data?.user?.id!==id)throw Error('Session changée.');
  if(closed||(user&&user!==id)){fermer('Session vérifiée. Recharge la page pour ouvrir les exports.');btn.textContent='Recharger la page';return;}
  user=id;window.DEDICALIVRES_ADMIN_AUTHENTICATED=true;root.hidden=false;
  if(!mounted){window.dispatchEvent(new Event('dedicalivres:admin-authenticated'));mounted=true;}
  if(!root.querySelector('.v11-export-shell'))throw Error('Module exports indisponible. Utilise V11.');
  status.textContent='Exports disponibles depuis la session ADMIN.';
 }catch(e){if(g===gen)fermer(e.message);}finally{btn.disabled=false;}
}
btn.onclick=()=>{if(closed)location.reload();else void verifier()};
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;fermer(change==='fermer'?'Connexion requise.':'Vérification de la session…');if(change==='recharger')setTimeout(()=>{if(document.visibilityState==='visible')void verifier()},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void verifier()});void verifier();
