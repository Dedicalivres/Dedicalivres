const SITE="https://dedicalivres.fr";
const MAX_AGE=600_000;
const RELEASE_END=Date.parse('2026-12-06T07:15:00Z');
const HEX_32=/^[a-f0-9]{32}$/;
const HEX_64=/^[a-f0-9]{64}$/;
const ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const off="Concordance non vérifiable.";
const on="Concordance confirmée pour la lecture seule.";
export function parseChallenge(fragment,now=Date.now()){
 if(now>=RELEASE_END||!fragment||fragment.length>180)return null;
 const v=new URLSearchParams(fragment.replace(/^#/,""));
 const nonce=v.get("n"),proof=v.get("p"),exp=Number(v.get("e"));
 if([...v.keys()].length!==3||!HEX_32.test(nonce??"")||!HEX_64.test(proof??"")||
    !Number.isSafeInteger(exp)||exp<=now||exp-now>MAX_AGE||exp>RELEASE_END)return null;
 return Object.freeze({nonce,proof,exp});
}
async function hash(nonce,id){
 const x=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(nonce+":"+id));
 return Array.from(new Uint8Array(x),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function verify({origin,challenge,client,now=Date.now}){
 if(origin!==SITE||!challenge||challenge.exp<=now()||challenge.exp>RELEASE_END||!client)return off;
 try{
  const timeOk=()=>now()<challenge.exp;
  const session=await client.auth.getSession();
  const local=session?.data?.session;
  if(session?.error||!ID.test(local?.user?.id??"")||!Number.isFinite(local.expires_at)||local.expires_at*1000<=now()||!timeOk())return off;
  const first=await client.auth.getUser();
  const id=first?.data?.user?.id;
  if(first?.error||id!==local.user.id||await hash(challenge.nonce,id)!==challenge.proof||!timeOk())return off;
  const mem=await client.from("admin_users").select("user_id").eq("user_id",id).limit(2);
  if(mem?.error||!Array.isArray(mem?.data)||mem.data.length!==1||mem.data[0]?.user_id!==id||!timeOk())return off;
  const last=await client.auth.getUser();
  return !last?.error&&last?.data?.user?.id===id&&timeOk()&&local.expires_at*1000>now()?on:off;
 }catch{return off;}
}
if(typeof window!=="undefined"){
 const btn=document.getElementById("check"),result=document.getElementById("result");
 const challenge=window.location.origin===SITE?parseChallenge(window.location.hash):null;
 if(challenge){
  // Remove the challenge from the history immediately. It never leaves this page.
  window.history.replaceState(null,"",window.location.pathname);
  btn.disabled=false;result.textContent="Prêt pour une vérification.";
  btn.addEventListener("click",async()=>{
    btn.disabled=true;result.textContent="Vérification en cours…";
    result.textContent=await verify({origin:window.location.origin,challenge,client:window.getDedicalivresSupabaseClient?.()});
  },{once:true});
 }
}
