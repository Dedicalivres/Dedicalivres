import {controlerEntree} from './controle.mjs';
import {suivreIdentite} from './session-events.mjs';
const client=window.getDedicalivresSupabaseClient?.();
let gen=0;const get=()=>document.getElementById('dash-soumissions-count');
function clear(message='Connexion requise pour le compteur des soumissions.'){++gen;const e=get();if(e)e.textContent=message;}
async function refresh(){
 if(document.visibilityState!=='visible'||!get())return;
 clear('Vérification du compteur…');const g=gen,el=get();
 const r=await controlerEntree(client);
 if(g!==gen||el!==get()||document.visibilityState!=='visible')return;
 el.textContent=r.status==='lecture'?'Soumissions en attente : '+r.count:r.status==='indisponible'?'Compteur indisponible.':'Connexion administrateur requise.';
}
const suivre=suivreIdentite();
client?.auth.onAuthStateChange?.((ev,session)=>{const a=suivre(ev,session);if(a==='ignorer')return;clear();const g=gen;if(a==='recharger')setTimeout(()=>{if(g===gen)void refresh()},0);});
document.addEventListener('visibilitychange',()=>document.visibilityState==='visible'?void refresh():clear());
document.addEventListener('v12-dashboard-render',()=>void refresh());
void refresh();
