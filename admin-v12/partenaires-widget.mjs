import {suivreIdentite} from './session-events.mjs';
const root=document.getElementById('v11-partner-widget-panel'),status=document.getElementById('statut'),btn=document.getElementById('controle'),client=window.getDedicalivresSupabaseClient?.();
let gen=0,user=null,mounted=false,closed=false;
function fermer(message){++gen;user=null;root.hidden=true;root.replaceChildren();if(mounted)closed=true;status.textContent=message;}
async function verifier(){
 const g=++gen;root.hidden=true;btn.disabled=true;status.textContent='Vérification…';
 try{
  if(!client||!window.DEDICALIVRES_V11_PARTNER_WIDGET||!window.DedicalivresWidget)throw Error('Module indisponible. Utilise V11.');
  const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Ouvre ta session ADMIN habituelle dans V11.');
  const id=u.data.user.id;
  const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1);
  if(g!==gen)return;if(r.error||!r.data?.some(row=>row.user_id===id))throw Error('Rôle administrateur requis.');
  const latest=await client.auth.getUser();if(g!==gen)return;if(latest.data?.user?.id!==id)throw Error('Session changée.');
  if(closed||(user&&user!==id)){fermer('Session vérifiée. Recharge la page pour ouvrir le configurateur.');btn.textContent='Recharger la page';return;}
  user=id;root.hidden=false;
  if(!mounted){mounted=true;await window.DEDICALIVRES_V11_PARTNER_WIDGET.open();if(g!==gen)return;}
  if(!root.querySelector('.v11-partner-widget-shell'))throw Error('Configurateur indisponible. Utilise V11.');
  status.textContent='Configurateur accessible depuis la session ADMIN.';
 }catch(e){if(g===gen)fermer(e.message);}finally{btn.disabled=false;}
}
btn.onclick=()=>{if(closed)location.reload();else void verifier()};
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;fermer(change==='fermer'?'Connexion requise.':'Vérification de la session…');if(change==='recharger')setTimeout(()=>{if(document.visibilityState==='visible')void verifier()},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void verifier()});void verifier();
