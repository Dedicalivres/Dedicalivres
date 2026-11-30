"use strict";
(function(){
 const conditions={neuf:"Neuf",neuf_dedicace:"Neuf et dédicacé",occasion:"D’occasion",occasion_dedicace:"D’occasion et dédicacé",abime:"Abîmé",abime_dedicace:"Abîmé et dédicacé",numerique:"Numérique"};
 function cover(value){try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash&&/^https:\/\/[^/@?#\s]+(?:\/[^@?#\s]*)?$/.test(value)?u.href:""}catch(_){return ""}}
 function valid(r){return !!r&&typeof r.title==="string"&&r.title.trim().length>0&&typeof r.author==="string"&&r.author.trim().length>0&&Number.isInteger(r.quantity)&&r.quantity>=1&&r.quantity<=100&&Object.prototype.hasOwnProperty.call(conditions,r.condition_code)&&["papier","numerique"].includes(r.medium)&&((r.medium==="numerique")===(r.condition_code==="numerique"))&&typeof r.cover_url==="string"&&(!r.cover_url||!!cover(r.cover_url))}
 function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e}
 function card(r){
   const item=el("article","hotte-public-gift"),art=el("div","hotte-public-cover"),fallback=el("span","hotte-public-cover-fallback","Couverture à venir");
   art.append(fallback);
   if(r.cover_url){const image=el("img");image.alt="";image.loading="lazy";image.decoding="async";image.referrerPolicy="no-referrer";image.addEventListener("load",()=>{fallback.hidden=true});image.addEventListener("error",()=>{image.remove();fallback.hidden=false});image.src=cover(r.cover_url);art.append(image)}
   const copy=el("div","hotte-public-gift-copy");
   copy.append(el("span","hotte-public-gift-tag",conditions[r.condition_code]),el("h3",null,r.title),el("p","hotte-public-gift-author",r.author),el("p","hotte-public-gift-quantity",r.quantity+" exemplaire"+(r.quantity>1?"s":"")+" offert"+(r.quantity>1?"s":"")));
   item.append(art,copy);return item;
 }
 async function start(){
   const root=document.getElementById("hotte-catalogue-public");if(!root)return;
   const empty=document.getElementById("hotte-catalogue-empty"),status=document.getElementById("hotte-catalogue-status");
   try{
    const c=window.DEDICALIVRES_CONFIG;if(!c?.supabaseUrl||!c?.supabaseAnonKey)throw Error("Configuration indisponible");
    const u=new URL("/rest/v1/hotte_catalogue",c.supabaseUrl);
    u.searchParams.set("select","title,author,medium,quantity,condition_code,cover_url");u.searchParams.set("visible","eq.true");u.searchParams.set("order","published_at.asc,offer_id.asc");u.searchParams.set("limit","1000");
    const response=await fetch(u,{headers:{apikey:c.supabaseAnonKey,Prefer:"count=exact"},credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer"});
    if(!response.ok)throw Error("Catalogue indisponible");
    const rows=await response.json(),count=response.headers.get("Content-Range")?.split("/").pop();
    if(!Array.isArray(rows)||!rows.every(valid)||count!==String(rows.length))throw Error("Catalogue incomplet");
    root.replaceChildren(...rows.map(card));root.hidden=!rows.length;empty.hidden=!!rows.length;
    const total=rows.reduce((n,r)=>n+r.quantity,0);status.textContent=rows.length?rows.length+" ouvrage"+(rows.length>1?"s":"")+" · "+total+" exemplaire"+(total>1?"s":"")+" annoncé"+(total>1?"s":""):"";
   }catch(_){root.replaceChildren();root.hidden=true;empty.hidden=false;status.textContent="Le catalogue est momentanément indisponible. Merci de revenir ultérieurement."}
 }
 window.DEDICALIVRES_HOTTE_CATALOGUE_PUBLIC=Object.freeze({valid,cover,start});
 if(document.currentScript?.hasAttribute("data-hotte-catalogue"))start();
})();
