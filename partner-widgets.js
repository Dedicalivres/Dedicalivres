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
 function card(r,preview=false){
 const a=el("article","dpw-card "+(r.kind==="banner"?"dpw-banner":""));
 if(r.image_url&&safeImage(r.image_url)){const im=el("img","dpw-image");im.alt="";im.loading="lazy";im.referrerPolicy="no-referrer";im.src=r.image_url;im.addEventListener("error",()=>im.remove());a.append(im)}
 const b=el("div","dpw-copy");b.append(el("span","dpw-kicker",r.kind==="ulule"?"FINANCEMENT PARTICIPATIF":"INITIATIVE LITTÉRAIRE"),el("h3",null,r.title),el("p","dpw-author",r.author),el("p","dpw-description",r.description),el("p","dpw-disclosure",r.voluntary?"Soutien associatif bénévole · non rémunéré":"Partenariat · conditions à vérifier"));
 const link=el("a","dpw-link","Découvrir le projet");link.href=preview?"#":r.campaign_url;link.target="_blank";link.rel="noopener noreferrer";link.referrerPolicy="no-referrer";if(preview)link.addEventListener("click",e=>e.preventDefault());b.append(link);
 if(r.embed_url&&embed.test(r.embed_url)){const details=el("div","dpw-embed");const note=el("p",null,"Contenu externe Ulule : le chargement transmet votre adresse IP à Ulule et peut utiliser des traceurs.");const button=el("button","dpw-secondary","Autoriser et afficher le widget Ulule");button.type="button";button.addEventListener("click",()=>{if(preview)return;const frame=el("iframe","dpw-frame");frame.title="Collecte Ulule : "+r.title;frame.sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";frame.referrerPolicy="no-referrer";frame.loading="lazy";frame.src=r.embed_url;const close=el("button","dpw-secondary","Fermer le widget externe");close.type="button";close.addEventListener("click",()=>{frame.remove();close.remove();button.hidden=false;button.focus()});button.hidden=true;details.append(frame,close);close.focus()});details.append(note,button);b.append(details)}
 a.append(b);return a;
 }
 function choose(rows,slot){const sorted=rows.slice().sort((a,b)=>b.priority-a.priority||String(a.ends_on).localeCompare(b.ends_on)||Number(a.id)-Number(b.id));const vedette=sorted.find(r=>r.featured);return slot==="featured"?(vedette?[vedette]:[]):slot==="home"?sorted.filter(r=>r.home_list&&r!==vedette).slice(0,4):sorted}
 async function start(){const roots=[...document.querySelectorAll("[data-dpw-slot]")];if(!roots.length)return;
 const c=window.DEDICALIVRES_CONFIG;if(!c?.supabaseUrl||!c?.supabaseAnonKey)return;
 try{const u=new URL("/rest/v1/partner_widgets",c.supabaseUrl);u.searchParams.set("select",fields);u.searchParams.set("limit","1000");const r=await fetch(u,{headers:{apikey:c.supabaseAnonKey,Prefer:"count=exact"},credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer"});if(!r.ok)throw Error("backend");const rows=await r.json();if(!Array.isArray(rows)||r.headers.get("Content-Range")?.split("/").pop()!==String(rows.length)||!rows.every(valid))throw Error("incomplete");
 for(const root of roots){const list=root.querySelector("[data-dpw-list]");const selected=choose(rows,root.dataset.dpwSlot);if(!list)continue;list.replaceChildren(...selected.map(x=>card(x)));root.hidden=!selected.length;if(root.dataset.dpwSlot==="directory"){root.hidden=false;root.querySelector("[data-dpw-empty]").hidden=!!selected.length}}
 }catch(_){for(const root of roots){root.querySelector("[data-dpw-list]")?.replaceChildren();root.hidden=true;if(root.dataset.dpwSlot==="directory"){root.hidden=false;const msg=root.querySelector("[data-dpw-empty]");msg.hidden=false;msg.textContent="Les projets sont momentanément indisponibles."}}}}
 window.DPW=Object.freeze({fields,valid,extract,card,choose,safeImage,embed});
 if(typeof document!=="undefined"&&document.currentScript?.hasAttribute("data-dpw-public"))start();
})();
