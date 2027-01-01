/* Recette locale par navigateur. Aucun appel de dépôt ou de modification de données. */
window.DediVisuels = (() => {
 'use strict';
 const scopedId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
 const dbName = 'dedi27-visuels-recette-v1';
 const maxBytes = 5 * 1024 * 1024;
 const allowed = new Set(['image/jpeg','image/png','image/webp']);
 const categories = new Map([
  ['Dédicace',['Dedicaces','Dédicaces']],
  ['Salon',['Salons-Festivals','Salons et festivals']],
  ['Festival',['Salons-Festivals','Salons et festivals']]
 ]);
 const category = type => categories.get(type) || ['Autres','Autres'];
 function imagePath(type) { return '/dedi27/visuels/DEDI27-'+category(type)[0]+'-aquarelle-titree.webp'; }
 let registry;
 function verifieAffiche(id,p) {
  if(!scopedId.test(id)||!p||p.eventId!==id||p.officielle!==true||p.reemploiAutorise!==true) return null;
  if(!['autorisation-explicite','licence-ouverte'].includes(p.base)) return null;
  if(![p.credit,p.reference].every(s=>typeof s==='string'&&s.trim().length>0)) return null;
  try {
   const local=/^\/dedi27\/visuels\/affiches\/[a-z0-9][a-z0-9.-]*\.(jpg|jpeg|png|webp)$/.test(p.src);
   const url=local?new URL(p.src,location.origin):new URL(p.src), source=new URL(p.source);
   if([url,source].some(u=>u.protocol!=='https:'||u.username||u.password)) return null;
   return {src:url.href,source:source.href,credit:p.credit,reference:p.reference};
  } catch{return null}
 }
 async function afficheAutorisee(id){
  if(!scopedId.test(id))return null;
  try{
   registry ||= fetch('/dedi27/visuels/affiches-autorisees.json').then(r=>r.ok?r.json():null).catch(()=>null);
   const v=await registry;
   return v?.schema==='dedi27.affiches.1'&&Object.hasOwn(v.events||{},id)?verifieAffiche(id,v.events[id]):null;
  }catch{return null}
 }
 function open() {
  return new Promise((ok,fail)=>{
   const q=indexedDB.open(dbName,1);
   q.onupgradeneeded=()=>q.result.createObjectStore('propositions',{keyPath:'key'});
   q.onsuccess=()=>ok(q.result); q.onerror=()=>fail(q.error);
  });
 }
 async function store(op,mode) {
  const d=await open();
  try{return await new Promise((ok,fail)=>{
   const t=d.transaction('propositions',mode); let value;
   const q=op(t.objectStore('propositions'));
   q.onsuccess=()=>{value=q.result};
   t.oncomplete=()=>ok(value); t.onabort=t.onerror=()=>fail(t.error||q.error);
  });}finally{d.close()}
 }
 function validHexHeader(type,b) {
  return type==='image/png'?b.slice(0,8).join(',')==='137,80,78,71,13,10,26,10':
   type==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:
   type==='image/webp'&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP';
 }
 async function proposer(id,title,file,confirm,source) {
  if(!scopedId.test(id))throw Error('Rencontre non reconnue.');
  if(confirm!==true)throw Error('Confirme que tu peux autoriser la réutilisation de cette affiche.');
  if(!file||!allowed.has(file.type)||file.size<12||file.size>maxBytes)throw Error('Choisis une image JPG, PNG ou WebP de 5 Mo maximum.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(!validHexHeader(file.type,bytes))throw Error('Le contenu du fichier ne correspond pas au format annoncé.');
  let s=''; if(source){try{const u=new URL(source);if(u.protocol!=='https:'||u.username||u.password)throw Error();s=u.href}catch{throw Error('Le lien source doit être une adresse HTTPS.');}}
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const key=id+':'+hash;
  try{await store(o=>o.add({key,eventId:id,title,file,source:s,autorisationDeclaree:true,status:'À vérifier',date:new Date().toISOString()}),'readwrite')}
  catch(e){if(e?.name==='ConstraintError')return {doublon:true};throw e;}
  return {doublon:false};
 }
 return {imagePath,category,verifieAffiche,afficheAutorisee,proposer,lister:()=>store(o=>o.getAll(),'readonly')};
})();
