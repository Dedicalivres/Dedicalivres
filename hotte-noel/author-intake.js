"use strict";
(()=> {
 const form=document.getElementById("hotte-author-form"), button=document.getElementById("hotte-author-open");
 if(!form||!button)return;
 const status=form.querySelector("[role=status]"), submit=form.querySelector('[type=submit]');
 let id=null,busy=false,proof=null;
 button.disabled=false;
 button.addEventListener("click",()=>{form.hidden=false;button.setAttribute("aria-expanded","true");form.elements.author.focus();form.scrollIntoView({block:"start",behavior:"auto"});});
 const trim=(f,k)=>String(f.get(k)||"").trim();
 const validUrl=v=>!v||(/^https:\/\/[^/@\s]+(?:\/[^\s]*)?$/.test(v)&&v.length<=1000);
 async function jpeg(file){
  if(!file||!file.size)return "";
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>8*1024*1024)throw Error("Choisis une couverture JPG, PNG ou WebP de 8 Mo maximum.");
  const url=URL.createObjectURL(file),img=new Image();
  try{
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("Couverture illisible."));img.src=url;});
   if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw Error("Dimensions de couverture non acceptées.");
   const c=document.createElement("canvas"), scale=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight));
   c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=c.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
   for(const q of [.85,.7,.55,.4]){const data=c.toDataURL("image/jpeg",q).split(",")[1];if(data&&data.startsWith("/9j/")&&data.length<=400000)return data;}
   throw Error("La couverture reste trop volumineuse. Choisis une image plus légère.");
  }finally{URL.revokeObjectURL(url);}
 }
 async function work(ref){
  if(!globalThis.crypto?.subtle)throw Error("La vérification nécessite une connexion HTTPS sécurisée.");
  const day=new Date().toISOString().slice(0,10);
  if(proof?.id===ref&&proof.work_day===day)return proof;
  const enc=new TextEncoder(),prefix=ref+":"+day+":";
  for(let start=0;start<16777216;start+=128){
   if(start%2048===0)status.textContent="Vérification anti-robot en cours…";
   const hashes=await Promise.all(Array.from({length:128},(_,i)=>crypto.subtle.digest("SHA-256",enc.encode(prefix+(start+i)))));
   const hit=hashes.findIndex(h=>{const b=new Uint8Array(h);return b[0]===0&&b[1]<4;});
   if(hit>=0){proof={id:ref,work_day:day,work_nonce:start+hit};return proof;}
  }
  throw Error("Vérification anti-robot non aboutie. Réessaie.");
 }
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(busy||!form.reportValidity())return;
  const f=new FormData(form);
  if(trim(f,"website")){status.textContent="Envoi non confirmé.";return;}
  const territories="Tous les territoires francophones", protection=trim(f,"protection");
  if(f.get("rights_confirmed")!=="on"){status.textContent="Confirme que tu peux offrir cet ebook dans tous les territoires francophones, ou contacte Dédicalivres avant le dépôt.";return;}
  if(!["Oui","Non"].includes(protection)){status.textContent="Indique si ton livre comporte une protection.";return;}
  const cover=trim(f,"cover_url"), book=trim(f,"book_url"), file=f.get("cover");
  if(!validUrl(cover)||!validUrl(book)){status.textContent="Utilise des liens HTTPS valides.";return;}
  if(cover&&file&&file.size){status.textContent="Choisis un fichier de couverture ou un lien, pas les deux.";return;}
  busy=true;submit.disabled=true;status.textContent="Transmission en cours…";
  try{
   const c=window.DEDICALIVRES_CONFIG;
   if(!c?.supabaseUrl||!c?.supabaseAnonKey)throw Error("Le service de participation est momentanément indisponible.");
   const ref=id||(id=crypto.randomUUID());const verification=await work(ref);status.textContent="Transmission en cours…";
   const payload={...verification,author:trim(f,"author"),email:trim(f,"email").toLowerCase(),title:trim(f,"title"),quantity:Number(f.get("quantity")),file_format:trim(f,"file_format"),territories,delivery_details:"Envoi direct et gratuit par e-mail au gagnant",protection,book_url:book,cover_url:cover,cover_jpeg:await jpeg(file),rights_confirmed:f.get("rights_confirmed")==="on",direct_free_confirmed:f.get("direct_free_confirmed")==="on",consent:f.get("consent")==="on"};
   const url=new URL("/rest/v1/hotte_author_intake",c.supabaseUrl);
   const res=await fetch(url,{method:"POST",headers:{apikey:c.supabaseAnonKey,Authorization:"Bearer "+c.supabaseAnonKey,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify(payload),credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer"});
   if(res.status===409){status.textContent="Cette référence existe déjà. Ne renvoie pas la proposition sans nous contacter : "+id;return;}
   if(!res.ok)throw Error("La réception n’a pas pu être confirmée. Réessaie plus tard sans fermer cette page.");
   const confirmedRef=id;id=null;proof=null;form.reset();status.textContent="Merci ! Ta proposition est reçue et sera examinée avant toute publication. Référence : "+confirmedRef;
  }catch(err){status.textContent=err instanceof Error?err.message:"Réception non confirmée.";}
  finally{busy=false;submit.disabled=false;}
 });
})();
