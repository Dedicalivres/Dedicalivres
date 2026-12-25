"use strict";
(function(){
 const fields="id,title,author,description,kind,campaign_url,embed_url,image_url,voluntary,enabled,featured,home_list,priority,starts_on,ends_on,revision";
 const ulule=/^https:\/\/(?:(?:fr|www|en|es|de|it)\.)?ulule\.com\/[a-zA-Z0-9_-]+\/?$/;
 const embed=/^https:\/\/(?:(?:fr|www|en|es|de|it)\.)?ulule\.com\/(?:[a-zA-Z0-9_-]+\/)*widget(?:\/[a-zA-Z0-9_-]+)*\/?$/;
 const image=/^https:\/\/(?:dedicalivres\.fr|pub-45a59368068e48578d3b1a1bb519c543\.r2\.dev)\/[a-zA-Z0-9_./%-]+$/;
 const url=/^https:\/\/[a-zA-Z0-9.-]+(?:\/[^\s<>@?#]*)?$/;
 function extract(v){v=String(v||"").trim();if(v.startsWith("<")){const m=v.match(/^<iframe\b[^>]*\bsrc\s*=\s*(["'])([^"']+)\1[^>]*>\s*<\/iframe>$/i);return m?m[2]:""}return v}
 function safeImage(v){return v===""||(image.test(v)&&!v.includes("..")&& !/%(?:2e|2f|5c)/i.test(v))}
 function valid(r){return r&&["ulule","card","banner"].includes(r.kind)&&["title","author","description"].every((k,i)=>typeof r[k]==="string"&&r[k].trim().length>0&&r[k].length<=[100,100,450][i])&&typeof r.campaign_url==="string"&&r.campaign_url.length<=500&&url.test(r.campaign_url)&&!/[\\%]/.test(r.campaign_url)&&(r.kind!=="ulule"||ulule.test(r.campaign_url))&&typeof r.embed_url==="string"&&(r.embed_url===""||(r.kind==="ulule"&&embed.test(r.embed_url)))&&typeof r.image_url==="string"&&safeImage(r.image_url)&&["voluntary","enabled","featured","home_list"].every(k=>typeof r[k]==="boolean")&&Number.isInteger(r.priority)&&r.priority>=0&&r.priority<=100&&/^\d{4}-\d{2}-\d{2}$/.test(r.starts_on)&&/^\d{4}-\d{2}-\d{2}$/.test(r.ends_on)&&r.starts_on<=r.ends_on}
 function el(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e}
 function gauge(r,parent){
 if(r.kind!=="ulule"||!Number.isSafeInteger(r.id)||!Number.isSafeInteger(r.revision))return;
 const container=el("div","dpw-gauge");container.hidden=true;parent.append(container);
 const interval=1800000;
 let timer, sequence=0;
 const schedule=delay=>{clearTimeout(timer);timer=setTimeout(()=>void reload(),Math.max(1000,delay))};
 const focus=()=>{clearTimeout(timer);if(document.hidden){++sequence;container.hidden=true}else void reload()};
 async function reload(){
 if(!container.isConnected){document.removeEventListener("visibilitychange",focus);return}
 if(document.hidden)return;
 const generation=++sequence;
 container.hidden=true;
 const c=window.DEDICALIVRES_CONFIG;
 try{
 const u=new URL("/functions/v1/partner-ulule-gauge",c.supabaseUrl);
 u.search=new URLSearchParams({id:String(r.id),revision:String(r.revision)}).toString();
 const result=await fetch(u,{headers:{apikey:c.supabaseAnonKey},credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(6000)});
 const d=result.ok?await result.json():null;const age=Date.now()-d?.checked_at;
 if(generation!==sequence||!container.isConnected)return;
 if(!d||d.id!==String(r.id)||d.revision!==String(r.revision)||!Number.isSafeInteger(d.percent)||d.percent<0||d.percent>100000||!(age>=-60000&&age<interval)){schedule(interval);return}
 const label=el("div","dpw-gauge-label","Collecte Ulule · "+new Intl.NumberFormat("fr-FR").format(d.percent)+" % de l’objectif");
 const bar=el("progress","dpw-gauge-track");bar.max=100;bar.value=Math.min(d.percent,100);bar.setAttribute("aria-label",label.textContent);
 const at=new Intl.DateTimeFormat("fr-FR",{timeZone:"Europe/Paris",hour:"2-digit",minute:"2-digit"}).format(new Date(d.checked_at));
 container.replaceChildren(label,bar,el("small",null,"Vérifié à "+at));container.hidden=false;
 schedule(interval-Math.max(0,age)+50);
 }catch(_){if(generation===sequence&&container.isConnected)schedule(interval)}
 }
 // No calls in ADMIN preview.
 document.addEventListener("visibilitychange",focus);queueMicrotask(()=>void reload());
 }
 function directoryDestination(r,seo){
 const vitrine=window.DEDICALIVRES_VITRINES?.get(r.campaign_url);
 if(vitrine)return {href:vitrine,label:"Découvrir la vitrine",vitrine:true};
 if(Number.isSafeInteger(r.id)&&seo?.[String(r.id)]===r.revision)return {href:"/partenaires/campagne-"+r.id+"/",label:"Découvrir le projet sur Dédicalivres"};
 return r.kind==="ulule"?null:undefined;
 }
 function trackedCampaignUrl(r,medium="widget"){
 const raw=r?.campaign_url;if(r?.kind!=="ulule"||!['widget','page-campagne'].includes(medium)||typeof raw!=="string")return raw;
 const hit=raw.match(/^https:\/\/fr\.ulule\.com\/([a-z0-9_-]+)\/?$/i);if(!hit)return raw;
 const slug=hit[1].toLowerCase().replace(/-+/g,"-");
 const campaign={"1:le-chien-du-forgeron":241123,"2:orpheus-down-broche-jaspage":240849}[r.id+":"+slug];
 if(!campaign)return raw;
 const u=new URL(raw);u.pathname="/"+slug+"/";u.searchParams.set("ul_campaign","presale_"+campaign);u.searchParams.set("ul_source","dedicalivres");u.searchParams.set("ul_medium",medium);return u.href;
 }
 // Display-only derivatives of these two exact, approved original images.
 const partnerImages=Object.freeze({
  "https://pub-45a59368068e48578d3b1a1bb519c543.r2.dev/event-images/2026/12/1796148955863-b37f99c3-f9bf-4a04-9e72-8f41aaaac358.png":"katell",
  "https://pub-45a59368068e48578d3b1a1bb519c543.r2.dev/event-images/2026/12/1796148956477-f61c8013-9f32-48b0-a15a-209c14b91a63.png":"elesia"
 });
 function displayImage(im,original,preview,onFailure){
  const key=!preview&&Object.hasOwn(partnerImages,original)?partnerImages[original]:null;
  let usingDerivative=!!key;
  im.addEventListener("error",()=>{
   if(usingDerivative){usingDerivative=false;im.removeAttribute("srcset");im.removeAttribute("sizes");im.src=original;return}
   onFailure();
  });
  if(key){
   const base="/assets/partners/"+key;
   im.width=1280;im.height=720;
   im.sizes="(max-width: 680px) 100vw, 580px";
   im.srcset=base+"-640.webp 640w, "+base+"-1280.webp 1280w";
   im.src=base+"-1280.webp";
  }else im.src=original;
 }
 function card(r,preview=false,destination=undefined,eager=false){
 const a=el("article","dpw-card "+(r.kind==="banner"?"dpw-banner":""));
 if(r.image_url&&safeImage(r.image_url)){const media=el(destination===null?"div":"a","dpw-media");if(destination!==null){media.href=preview?"#":(destination?.href||trackedCampaignUrl(r));media.target="_blank";media.rel="noopener noreferrer";media.referrerPolicy="no-referrer";media.setAttribute("aria-label",(destination?.label||"Découvrir")+" : "+r.title+" (nouvel onglet)");if(preview)media.addEventListener("click",e=>e.preventDefault())}const im=el("img","dpw-image");im.alt="";im.loading=eager&&!preview?"eager":"lazy";im.decoding="async";im.referrerPolicy="no-referrer";displayImage(im,r.image_url,preview,()=>media.remove());media.append(im);a.append(media)}
 const b=el("div","dpw-copy");b.append(el("span","dpw-kicker",r.kind==="ulule"?"FINANCEMENT PARTICIPATIF":"INITIATIVE LITTÉRAIRE"),el("h3",null,r.title),el("p","dpw-author",r.author));
 if(!preview)gauge(r,b);
 b.append(el("p","dpw-description",r.description),el("p","dpw-disclosure",r.voluntary?"Soutien associatif bénévole · non rémunéré":"Partenariat · conditions à vérifier"));
 if(destination!==null){const link=el("a","dpw-link",destination?.label||(r.kind==="ulule"?"Découvrir la campagne Ulule":"Découvrir le projet"));link.href=preview?"#":(destination?.href||trackedCampaignUrl(r));link.target="_blank";link.rel="noopener noreferrer";link.referrerPolicy="no-referrer";if(destination?.vitrine)link.setAttribute("aria-label","Découvrir la vitrine : "+r.title+" (nouvel onglet)");if(preview)link.addEventListener("click",e=>e.preventDefault());b.append(link)}
 if(destination===undefined&&r.embed_url&&embed.test(r.embed_url)){const details=el("div","dpw-embed");const note=el("p",null,"Contenu externe Ulule : le chargement transmet votre adresse IP à Ulule et peut utiliser des traceurs.");const button=el("button","dpw-secondary","Autoriser et afficher le widget Ulule");button.type="button";button.addEventListener("click",()=>{if(preview)return;const frame=el("iframe","dpw-frame");frame.title="Collecte Ulule : "+r.title;frame.sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";frame.referrerPolicy="no-referrer";frame.loading="lazy";frame.src=r.embed_url;const close=el("button","dpw-secondary","Fermer le widget externe");close.type="button";close.addEventListener("click",()=>{frame.remove();close.remove();button.hidden=false;button.focus()});button.hidden=true;details.append(frame,close);close.focus()});details.append(note,button);b.append(details)}
 a.append(b);return a;
 }
 function promotionCard(r,preview=false,destination=undefined){
 const link=el(destination===null?"div":"a","dpw-promotion-link");if(destination!==null){link.href=preview?"#":(destination?.href||trackedCampaignUrl(r));link.target="_blank";link.rel="noopener noreferrer";link.referrerPolicy="no-referrer";link.setAttribute("aria-label",(destination?.label||"Découvrir")+" : "+r.title+" — "+r.author+" (nouvel onglet)");if(preview)link.addEventListener("click",e=>e.preventDefault())}
 const fallback=el("span","dpw-promotion-fallback",r.title+" — "+r.author);
 if(r.image_url&&safeImage(r.image_url)){const im=el("img","dpw-promotion-image");im.alt="";im.width=1280;im.height=720;if(!preview)im.loading="lazy";im.decoding="async";im.referrerPolicy="no-referrer";displayImage(im,r.image_url,preview,()=>link.replaceChildren(fallback));link.append(im)}else link.append(fallback);
 return link;
 }
 function activeRows(rows,now){const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);return rows.filter(r=>r.enabled&&r.voluntary&&r.starts_on<=day&&r.ends_on>=day)}
 function choose(rows,slot){const sorted=rows.slice().sort((a,b)=>b.priority-a.priority||String(a.ends_on).localeCompare(b.ends_on)||Number(a.id)-Number(b.id));if(slot==="promotion")return sorted.filter(r=>r.home_list||r.featured).slice(0,5);const vedette=sorted.find(r=>r.featured);return slot==="featured"?(vedette?[vedette]:[]):slot==="home"?sorted.filter(r=>r.home_list&&r!==vedette).slice(0,4):sorted}
 async function start(){const roots=[...document.querySelectorAll("[data-dpw-slot]")];if(!roots.length)return;
 const c=window.DEDICALIVRES_CONFIG;if(!c?.supabaseUrl||!c?.supabaseAnonKey)return;
 const discover=roots.some(root=>["directory","promotion"].includes(root.dataset.dpwSlot))
  ?fetch("/partenaires/campagnes-index.json",{credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(2500)}).then(r=>r.ok?r.json():{}).catch(()=>({}))
  :Promise.resolve({});

 try{const u=new URL("/rest/v1/partner_widgets",c.supabaseUrl);u.searchParams.set("select",fields);u.searchParams.set("limit","1000");const r=await fetch(u,{headers:{apikey:c.supabaseAnonKey,Prefer:"count=exact"},credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer"});if(!r.ok)throw Error("backend");const rows=await r.json();if(!Array.isArray(rows)||r.headers.get("Content-Range")?.split("/").pop()!==String(rows.length)||!rows.every(valid))throw Error("incomplete");
 const seo=await discover;
 for(const root of roots){const list=root.querySelector("[data-dpw-list]");const eligible=activeRows(rows,new Date());if(root.dataset.dpwSlot==="directory-link"){root.hidden=!eligible.length;continue}const selected=choose(eligible,root.dataset.dpwSlot);if(!list)continue;list.replaceChildren(...selected.map((x,index)=>{
 if(root.dataset.dpwSlot==="promotion"){const a=promotionCard(x,false,directoryDestination(x,seo));a.dataset.pmId=x.id;a.dataset.pmPlacement="accueil";a.dataset.pmTarget=x.campaign_url;return a;}
 const destination=root.dataset.dpwSlot==="directory"?directoryDestination(x,seo):undefined;
 const a=card(x,false,destination,root.dataset.dpwSlot==="directory"&&index===0);a.dataset.pmId=x.id;a.dataset.pmPlacement=root.dataset.dpwSlot==="directory"?"partenaires":"widget";a.dataset.pmTarget=x.campaign_url;
 if(destination?.vitrine){
  const name=destination.href.split("/").filter(Boolean).at(-1);
  const fallback=root.querySelector('[data-vitrine-fallback="'+name+'"]');
  if(fallback)fallback.remove();
 }
 return a;
 }));root.hidden=!selected.length;if(root.dataset.dpwSlot==="directory"){root.hidden=false;root.querySelector("[data-dpw-empty]").hidden=!!selected.length||!!root.querySelector("[data-vitrine-fallback]:not([hidden])")}}
 }catch(_){for(const root of roots){root.querySelector("[data-dpw-list]")?.replaceChildren();root.hidden=true;if(root.dataset.dpwSlot==="directory"){root.hidden=false;const msg=root.querySelector("[data-dpw-empty]");msg.hidden=!!root.querySelector("[data-vitrine-fallback]:not([hidden])");msg.textContent="Les projets sont momentanément indisponibles."}}}}
 window.DPW=Object.freeze({trackedCampaignUrl,fields,valid,extract,card,directoryDestination,promotionCard,choose,safeImage,embed,activeRows,gauge,start});
 if(typeof document!=="undefined"&&document.currentScript?.hasAttribute("data-dpw-public"))start();
})();
