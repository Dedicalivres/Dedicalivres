const q=id=>document.getElementById(id);
const client=window.getDedicalivresSupabaseClient?.();
const form=q('connexion'),status=q('statut'),email=q('email'),password=q('password'),submit=q('submit'),logout=q('logout'),accueil=q('accueil'),retry=q('retry');
let busy=false,generation=0;
function afficher(etat,message=''){
 const notes={connexion:'Connecte-toi avec ton compte administrateur habituel.',autorise:'Session administrateur vérifiée.',refuse:'Ce compte ne possède pas de droit administrateur.',indisponible:'Vérification indisponible. Réessaie sans modifier tes identifiants.',attente:'Vérification de la session…'};
 status.textContent=message||notes[etat];status.classList.toggle('erreur',etat==='refuse'||etat==='indisponible');
 form.hidden=etat!=='connexion';accueil.hidden=etat!=='autorise';logout.hidden=!(etat==='autorise'||etat==='refuse');
 submit.disabled=retry.disabled=logout.disabled=busy;
 if(etat!=='connexion')password.value='';
}
async function verifier(){
 if(!client?.auth)return 'indisponible';
 try{
  const a=await client.auth.getSession();if(a.error)return 'indisponible';const s=a.data?.session;
  if(!s?.user?.id||!s.access_token||!Number.isFinite(s.expires_at)||s.expires_at*1000<=Date.now())return 'connexion';
  const u=await client.auth.getUser();if(u.error)return [401,403].includes(u.error.status)?'connexion':'indisponible';
  if(u.data?.user?.id!==s.user.id)return 'connexion';
  const r=await client.from('admin_users').select('user_id').eq('user_id',s.user.id).limit(1);
  if(r.error)return 'indisponible';const b=await client.auth.getSession();const latest=b.data?.session;
  if(b.error)return 'indisponible';if(latest?.user?.id!==s.user.id||latest?.access_token!==s.access_token||latest.expires_at*1000<=Date.now())return 'connexion';
  return r.data?.some(row=>row.user_id===s.user.id)?'autorise':'refuse';
 }catch{return 'indisponible';}
}
async function charger(){
 if(busy)return;const g=++generation;afficher('attente');const r=await verifier();if(g===generation)afficher(r);
}
form.addEventListener('submit',async e=>{
 e.preventDefault();if(busy||form.hidden||!client?.auth)return;
 const eMail=email.value.trim(),p=password.value;if(!eMail||!p)return;
 busy=true;const g=++generation;password.value='';afficher('attente');
 try{const r=await client.auth.signInWithPassword({email:eMail,password:p});if(g!==generation)return;
  if(r.error){afficher('connexion','Connexion refusée ou momentanément indisponible. Vérifie tes identifiants.');return;}
  email.value='';const etat=await verifier();if(g===generation)afficher(etat);
 }catch{if(g===generation)afficher('connexion','Connexion momentanément indisponible. Réessaie.');}
 finally{busy=false;submit.disabled=retry.disabled=logout.disabled=false;}
});
logout.addEventListener('click',async()=>{
 if(busy||logout.hidden)return;busy=true;const g=++generation;afficher('attente');
 try{const r=await client.auth.signOut({scope:'local'});if(g!==generation)return;if(r.error)afficher('indisponible','Déconnexion non confirmée. Actualise la session.');else{email.value='';afficher('connexion','Déconnexion effectuée sur ce navigateur.');}}
 catch{if(g===generation)afficher('indisponible','Déconnexion non confirmée.');}finally{busy=false;submit.disabled=retry.disabled=logout.disabled=false;}
});
retry.onclick=()=>charger();
client?.auth.onAuthStateChange?.((_ev,_session)=>{if(!busy)setTimeout(()=>{if(!busy)void charger();},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!busy)void charger()});
void charger();
