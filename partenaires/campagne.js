"use strict";
(async () => {
 const detail=document.querySelector("[data-dpw-campaign]");if(!detail)return;
 const status=document.querySelector("[data-dpw-status]");
 const fail=()=>{
  detail.hidden=true;detail.replaceChildren();
  status.textContent="Cette campagne n’est pas actuellement affichée. Retrouvez les projets actifs sur la page Partenaires.";
  const robots=document.querySelector('meta[name="robots"]');if(robots)robots.content="noindex,follow";
 };
 const confirm=async () => {
  const c=window.DEDICALIVRES_CONFIG;
  const u=new URL("/rest/v1/partner_widgets",c.supabaseUrl);
  u.search=new URLSearchParams({select:DPW.fields,id:"eq."+detail.dataset.dpwCampaign}).toString();
  const response=await fetch(u,{headers:{apikey:c.supabaseAnonKey},credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error("unavailable");
  const b=await response.json();
  if(!Array.isArray(b)||b.length!==1||!DPW.valid(b[0])||b[0].kind!=="ulule"||
    String(b[0].id)!==detail.dataset.dpwCampaign||String(b[0].revision)!==detail.dataset.revision||
    !DPW.activeRows(b,new Date()).length)throw Error("not active");
  return b[0];
 };
 try{
 const row=await confirm();detail.hidden=false;status.textContent="";DPW.gauge(row,detail.querySelector("[data-gauge-target]"));
 addEventListener("pageshow",e=>{if(e.persisted){detail.hidden=true;confirm().then(()=>{detail.hidden=false},fail)}});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden){detail.hidden=true;confirm().then(()=>{detail.hidden=false},fail)}});
 setInterval(()=>{if(!document.hidden)void confirm().catch(fail)},60000);
 }catch{fail()}
})();
