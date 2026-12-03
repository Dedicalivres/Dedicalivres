"use strict";
(function(){
 const TABLE="hotte_author_offers", COLUMNS="id,ref,author,email,title,quantity,medium,state_text,cover_url,proposed_delivery,status,reason,delivery,rights_ok,visual_ok,revision";
 const STATUS={a_revoir:"À examiner",complement:"Complément demandé",refuse:"Refusée",valide:"Validée"};
 const active=()=>{const s=window.DEDICALIVRES_ADMIN_CONTEXT?.getState?.();return s?.authenticated===true&&s?.status==="ready"};
 const db=()=>window.getDedicalivresSupabaseClient?.();
 const fields=["author","email","title","quantity","medium","state_text","cover_url","proposed_delivery"];
 function normalize(v){return {ref:String(v.ref||"").trim(),author:String(v.author||"").trim(),email:String(v.email||"").trim().toLowerCase(),title:String(v.title||"").trim(),quantity:Number(v.quantity),medium:String(v.medium||""),state_text:String(v.state_text||"").trim(),cover_url:String(v.cover_url||"").trim(),proposed_delivery:String(v.proposed_delivery||"").trim()}}
 function eligible(row,decision){if(!["complement","refuse","valide"].includes(decision.status)||!decision.reason.trim())return false;if(decision.status!=="valide")return true;return row.medium==="numerique"&&(!row.cover_url||decision.visual_ok)&&decision.rights_ok&&decision.delivery==="numerique_autorise"}
 function replacementPath(id,uuid){if(!/^[1-9][0-9]*$/.test(String(id))||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid))throw Error("Identifiant invalide");return "hotte-replacements/"+id+"/"+uuid+".jpg"}
 async function replacementImage(file){
  if(!file||!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024)throw Error("Image JPEG, PNG ou WebP de 12 Mo maximum");
  const url=URL.createObjectURL(file);
  try{
   const img=new Image();await new Promise((ok,ko)=>{img.onload=ok;img.onerror=ko;img.src=url});
   if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>50000000)throw Error("Dimensions invalides");
   const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const blob=await new Promise(ok=>canvas.toBlob(ok,"image/jpeg",.92));if(!blob)throw Error("Conversion impossible");return blob;
  }finally{URL.revokeObjectURL(url)}
 }
 function mount(panel){
  if(!active()||!panel)return;
  panel.innerHTML='<section id="hotte-offers-real" class="v11-hotte-box"><h4>Registre privé des propositions auteurs</h4><p>Hotte exclusivement numérique. Inscriptions lecteurs et tirage fermés. Une validation crée les exemplaires dans le registre privé, sans publication automatique.</p><p role="status" aria-live="polite">Chargement…</p><button type="button" class="v11-button secondary" data-refresh>Actualiser</button><div data-private hidden><div class="v11-hotte-kpis"><article><span>Propositions reçues (total)</span><strong id="v11-hotte-total-lots">—</strong></article><article><span>Nouvelles à examiner</span><strong id="v11-hotte-pending-intake">—</strong></article><article><span>Exemplaires confirmés</span><strong id="v11-hotte-accepted-lots">0</strong></article></div><h4>Toutes les propositions</h4><p>Les demandes du site apparaissent directement ici. Examinez leur couverture et ouvrez leur dossier avant de prendre une décision.</p><div data-intake-list role="status" aria-live="polite">Chargement…</div><div data-list></div><details data-manual><summary>Enregistrer manuellement ou compléter une proposition</summary><form data-receive class="hotte-offer-fields"><h4>Enregistrer ou compléter</h4><label>Référence unique (courriel/DM)<input name="ref" maxlength="160" required></label><label>Nom d’auteur<input name="author" minlength="2" maxlength="100" required></label><label>Contact privé<input type="email" name="email" maxlength="254" required></label><label>Titre<input name="title" minlength="3" maxlength="120" required></label><label>Quantité<input name="quantity" type="number" min="1" max="100" step="1" value="1" required></label><input type="hidden" name="medium" value="numerique"><label>Format du livre numérique<select name="state_text" required><option value="EPUB">EPUB</option><option value="PDF">PDF</option><option value="EPUB et PDF">EPUB et PDF</option><option value="Autre format numérique">Autre format numérique</option></select></label><label>Lien HTTPS de couverture (facultatif)<input name="cover_url" type="url" maxlength="1000"></label><label>Remise électronique gratuite, territoires et protection éventuelle (privés)<textarea name="proposed_delivery" maxlength="400"></textarea></label><button type="submit" class="v11-button secondary">Enregistrer la proposition</button><button type="button" data-cancel class="v11-button secondary">Nouvelle proposition</button></form></details><form data-review class="hotte-offer-fields"><h4>Décision humaine</h4><label>Proposition<select name="id" required></select></label><label>Décision<select name="status"><option value="complement">Demander un complément</option><option value="refuse">Refuser</option><option value="valide">Valider</option></select></label><label>Motif<textarea name="reason" maxlength="400" required></textarea></label><label>Remise confirmée<select name="delivery"><option value="">À préciser</option><option value="numerique_autorise">Remise numérique gratuite confirmée</option></select></label><label><input type="checkbox" name="rights_ok"> Droits de diffusion numérique et territoires confirmés</label><label><input type="checkbox" name="visual_ok"> Visuel vérifié</label><button type="submit" class="v11-button secondary">Enregistrer la décision</button></form><h4>Exemplaires confirmés (ordre privé)</h4><ol data-units></ol><section data-catalogue></section></div></section>';
  const root=panel.querySelector("#hotte-offers-real"), feedback=root.querySelector("[role=status]"), area=root.querySelector("[data-private]"), receive=root.querySelector("[data-receive]"), review=root.querySelector("[data-review]");
  let rows=[],units=[],editing=null,busy=false;
  const alive=()=>active()&&root.isConnected;
  function reset(){editing=null;receive.reset();receive.elements.ref.readOnly=false;}
  function lock(){rows=[];units=[];editing=null;area.replaceChildren();area.hidden=true;feedback.textContent="Session ADMIN requise.";}
  function state(){root.querySelectorAll("button,input,textarea,select").forEach(el=>el.disabled=busy);review.querySelector("button").disabled=busy||!review.elements.id.options.length;}
  function render(){
    root.querySelector("#v11-hotte-total-lots").textContent="—";root.querySelector("#v11-hotte-pending-intake").textContent="—";root.querySelector("#v11-hotte-accepted-lots").textContent=String(units.length);
    const list=root.querySelector("[data-list]");list.replaceChildren();
    for(const row of rows){const p=document.createElement("p");const t=document.createElement("span");t.textContent=row.title+" · "+row.author+" · "+row.quantity+" ex. · "+STATUS[row.status];p.append(t);if(["a_revoir","complement"].includes(row.status)){const b=document.createElement("button");b.type="button";b.className="v11-button secondary";b.textContent="Compléter";b.addEventListener("click",()=>{if(!alive()||busy)return;editing=row;root.querySelector("[data-manual]").open=true;for(const k of ["ref",...fields])receive.elements[k].value=row[k];receive.elements.ref.readOnly=true;receive.elements.title.focus()});p.append(b)}
    if(row.status!=="refuse"){
     const choose=document.createElement("button");choose.type="button";choose.className="v11-button secondary";choose.textContent=row.cover_url?"Remplacer le visuel":"Ajouter un visuel";
     const input=document.createElement("input");input.type="file";input.accept="image/jpeg,image/png,image/webp";input.hidden=true;
     choose.addEventListener("click",()=>{if(alive()&&!busy){input.value="";input.click()}});
     input.addEventListener("change",()=>{const file=input.files?.[0];if(!file||!alive()||busy)return;
      if(!window.confirm("Confirmer le visuel "+file.name+" pour « "+row.title+" » ? Vérifiez que vous êtes autorisé à le diffuser. Le fichier image sera accessible par son URL technique ; aucune validation de lot ni nouvelle publication ne sera créée."))return;
      void run(async()=>{
       const blob=await replacementImage(file);if(!alive())throw Error("Session expirée");
       const path=replacementPath(row.id,crypto.randomUUID()),bucket=db().storage.from("event-images");
       const uploaded=await bucket.upload(path,blob,{contentType:"image/jpeg",upsert:false});if(uploaded.error||!alive())throw Error("Image non transférée");
       const cover=bucket.getPublicUrl(path).data.publicUrl;if(!cover||!alive())throw Error("Lien absent");
       await write(db().from(TABLE).update({cover_url:cover,visual_ok:true}).eq("id",row.id).eq("revision",row.revision));
      });
     });p.append(choose,input);
    }
    list.append(p)}
    if(!rows.length)list.textContent="";
    review.elements.id.replaceChildren(...rows.filter(r=>["a_revoir","complement"].includes(r.status)).map(r=>{const e=document.createElement("option");e.value=String(r.id);e.textContent=r.title+" · "+r.author;return e}));
    const ol=root.querySelector("[data-units]");ol.replaceChildren(...units.map(u=>{const e=document.createElement("li"),row=rows.find(r=>r.id===u.offer_id);e.textContent="#"+u.position+" · "+(row?row.title+" · "+row.author:"Proposition à rapprocher")+" · exemplaire "+u.unit;return e}));
    area.hidden=false;
    window.DEDICALIVRES_HOTTE_CATALOGUE_ADMIN?.mount(root.querySelector("[data-catalogue]"),rows);
  }

  async function intakeImage(id){
   const r=await db().from("hotte_author_intake").select("cover_jpeg").eq("id",id).maybeSingle();
   if(r.error||!r.data)throw Error("Couverture indisponible");
   const b64=r.data.cover_jpeg;if(!b64)return null;
   if(b64.length>400000||!b64.startsWith("/9j/")||! /^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw Error("Image invalide");
   const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
   const raw=new Blob([bytes],{type:"image/jpeg"}),url=URL.createObjectURL(raw),img=new Image();
   try{
    await new Promise((ok,ko)=>{img.onload=ok;img.onerror=()=>ko(Error("Couverture illisible"));img.src=url;});
    if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>1000000)throw Error("Dimensions invalides");
    const canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext("2d").drawImage(img,0,0);
    return await new Promise((ok,ko)=>canvas.toBlob(b=>b?ok(b):ko(Error("Conversion impossible")),"image/jpeg",0.88));
   }finally{URL.revokeObjectURL(url);}
  }
  async function loadIntake(){
   const list=root.querySelector("[data-intake-list]");if(!list||!alive())return;
   try{
    const r=await db().from("hotte_author_intake").select("id,author,email,title,quantity,file_format,territories,delivery_details,protection,book_url,cover_url,rights_confirmed,direct_free_confirmed,consent,received_at",{count:"exact"}).is("imported_at",null).order("received_at").range(0,249);
    if(!alive())return;
    if(r.error||!Array.isArray(r.data)||r.count!==r.data.length)throw Error("Réception indisponible ou incomplète");
    const pending=r.data.filter(row=>!rows.some(offer=>offer.ref==="WEB-"+row.id));
    root.querySelector("#v11-hotte-total-lots").textContent=String(rows.length+pending.length);
    root.querySelector("#v11-hotte-pending-intake").textContent=String(pending.length);
    list.replaceChildren();if(!pending.length){if(!rows.length)list.textContent="Aucune proposition reçue.";return true;}
    for(const row of pending){
     const card=document.createElement("article"),head=document.createElement("p"),details=document.createElement("p"),preview=document.createElement("div"),view=document.createElement("button"),transfer=document.createElement("button");
     head.textContent=row.title+" · "+row.author+" · "+row.quantity+" ex. · "+row.file_format+" · Nouvelle à examiner";
     details.textContent="Contact privé : "+row.email+" · Territoires : "+row.territories+" · Remise : "+row.delivery_details+" · Protection : "+(row.protection||"non indiquée");
     card.append(head,details);
     for(const [label,value] of [["Fiche ouvrage",row.book_url],["Couverture (lien)",row.cover_url]]){if(value){const line=document.createElement("p");line.textContent=label+" : "+value;card.append(line);}}
     view.type="button";view.className="v11-button secondary";view.textContent="Examiner la couverture jointe";
     transfer.type="button";transfer.className="v11-button secondary";transfer.textContent="Ouvrir le dossier";
     view.addEventListener("click",async()=>{
      if(!alive()||busy)return;view.disabled=true;preview.textContent="Chargement…";
      try{
       const image=await intakeImage(row.id);if(!alive())return;
       if(!image){preview.textContent="Aucun fichier de couverture joint.";return;}
       const url=URL.createObjectURL(image),el=document.createElement("img");
       el.alt="Couverture proposée, non validée";el.style.maxWidth="160px";el.style.maxHeight="220px";
       el.onload=el.onerror=()=>URL.revokeObjectURL(url);el.src=url;preview.replaceChildren(el);
      }catch{if(alive())preview.textContent="Impossible de lire la couverture.";}finally{if(alive())view.disabled=false;}
     });
     transfer.addEventListener("click",()=>{
      if(!alive()||busy)return;
      if(!row.rights_confirmed||!row.direct_free_confirmed||!row.consent){feedback.textContent="Confirmations manquantes.";return;}
      if(!window.confirm("Transférer cette proposition sans la valider ? Si une couverture est jointe, son URL technique deviendra publique après votre contrôle. Aucun lot ne sera publié."))return;
      void run(async()=>{
       let cover=row.cover_url||"";const image=await intakeImage(row.id);
       if(!alive())throw Error("Session expirée");
       if(image){
        const path="hotte-intake/"+row.id+".jpg",bucket=db().storage.from("event-images");
        const uploaded=await bucket.upload(path,image,{contentType:"image/jpeg",upsert:true});
        if(uploaded.error||!alive())throw Error("Couverture non transférée");
        cover=bucket.getPublicUrl(path).data.publicUrl;if(!cover)throw Error("Lien de couverture absent");
       }
       const result=await db().rpc("hotte_import_intake",{p_id:row.id,p_cover_url:cover});
       if(result.error||result.data==null)throw Error("Transfert non confirmé");
      });
     });
     card.append(view,preview,transfer);list.append(card);
    }
    return true;
   }catch{if(alive()){root.querySelector("#v11-hotte-total-lots").textContent="—";root.querySelector("#v11-hotte-pending-intake").textContent="—";list.textContent="Réception en ligne indisponible. Total non confirmé ; les dossiers déjà ouverts restent utilisables.";}return false;}
  }
  async function load(){
   const client=db();if(!client)throw Error("Registre indisponible");
   // Deliberately refuse truncated lists rather than showing incorrect counts.
   const [a,b]=await Promise.all([client.from(TABLE).select(COLUMNS,{count:"exact"}).order("id").range(0,999),client.from("hotte_gift_units").select("position,offer_id,unit",{count:"exact"}).order("position").range(0,999)]);
   if(!alive()){lock();throw Error("Session expirée")}
   if(a.error||b.error||!Array.isArray(a.data)||!Array.isArray(b.data)||a.count!==a.data.length||b.count!==b.data.length)throw Error("Registre indisponible ou incomplet");
   rows=a.data;units=b.data;render();return await loadIntake();
  }
  async function run(action){if(busy||!alive())return;busy=true;state();feedback.textContent="En cours…";
   try{if(action)await action();if(!alive()){lock();return}const complete=await load();if(!alive())return;feedback.textContent=complete?(action?"Action enregistrée.":"Registre à jour."):(action?"Action enregistrée ; réception en ligne à actualiser.":"Réception en ligne à actualiser.");}
   catch(e){if(alive()){area.hidden=true;feedback.textContent="Action non confirmée ou registre indisponible. Actualisez avant de réessayer.";}else lock();}
   finally{busy=false;if(alive())state();}
  }
  async function write(q){const r=await q.select("id,revision").maybeSingle();if(r.error||!r.data)throw Error("Écriture refusée ou concurrente")}
  receive.addEventListener("submit",e=>{e.preventDefault();if(!alive()||busy||!receive.reportValidity())return;const payload=normalize(Object.fromEntries(new FormData(receive)));const old=editing;
   void run(async()=>{if(old){const patch=Object.fromEntries(fields.map(k=>[k,payload[k]]));await write(db().from(TABLE).update(patch).eq("id",old.id).eq("revision",old.revision))}else await write(db().from(TABLE).insert(payload));reset()});
  });
  review.addEventListener("submit",e=>{e.preventDefault();if(!alive()||busy||!review.reportValidity())return;const v=Object.fromEntries(new FormData(review)),row=rows.find(r=>String(r.id)===v.id);
   const patch={status:v.status,reason:String(v.reason||"").trim(),delivery:v.delivery,rights_ok:v.rights_ok==="on",visual_ok:v.visual_ok==="on"};
   if(!row||!eligible(row,patch)){feedback.textContent="Remise numérique gratuite, droits de diffusion, territoires, visuel ou motif à compléter.";return}
   if(!window.confirm("Enregistrer cette décision dans le registre privé ? Aucun cadeau ne sera publié automatiquement."))return;
   void run(async()=>{await write(db().from(TABLE).update(patch).eq("id",row.id).eq("revision",row.revision));review.reset();reset()});
  });
  root.querySelector("[data-refresh]").addEventListener("click",()=>{reset();void run()});root.querySelector("[data-cancel]").addEventListener("click",reset);
  void run();
 }
 window.DEDICALIVRES_HOTTE_OFFERS=Object.freeze({mount,normalize,eligible,replacementPath});
 window.addEventListener("dedicalivres:v11-state",event=>{if(!event.detail?.authenticated)document.getElementById("v11-hotte-dashboard")?.remove()});
})();
