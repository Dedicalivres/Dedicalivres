"use strict";
(function(){
 const TABLE="hotte_author_offers", COLUMNS="id,ref,author,email,title,quantity,medium,state_text,cover_url,proposed_delivery,status,reason,delivery,rights_ok,visual_ok,revision";
 const STATUS={a_revoir:"À examiner",complement:"Complément demandé",refuse:"Refusée",valide:"Validée"};
 const active=()=>{const s=window.DEDICALIVRES_ADMIN_CONTEXT?.getState?.();return s?.authenticated===true&&s?.status==="ready"};
 const db=()=>window.getDedicalivresSupabaseClient?.();
 const fields=["author","email","title","quantity","medium","state_text","cover_url","proposed_delivery"];
 function normalize(v){return {ref:String(v.ref||"").trim(),author:String(v.author||"").trim(),email:String(v.email||"").trim().toLowerCase(),title:String(v.title||"").trim(),quantity:Number(v.quantity),medium:String(v.medium||""),state_text:String(v.state_text||"").trim(),cover_url:String(v.cover_url||"").trim(),proposed_delivery:String(v.proposed_delivery||"").trim()}}
 function eligible(row,decision){if(!["complement","refuse","valide"].includes(decision.status)||!decision.reason.trim())return false;if(decision.status!=="valide")return true;return row.medium==="numerique"&&(!row.cover_url||decision.visual_ok)&&decision.rights_ok&&decision.delivery==="numerique_autorise"}
 function mount(panel){
  if(!active()||!panel)return;
  panel.innerHTML='<section id="hotte-offers-real" class="v11-hotte-box"><h4>Registre privé des propositions auteurs</h4><p>Hotte exclusivement numérique. Inscriptions lecteurs et tirage fermés. Une validation crée les exemplaires dans le registre privé, sans publication automatique.</p><p role="status" aria-live="polite">Chargement…</p><button type="button" class="v11-button secondary" data-refresh>Actualiser</button><div data-private hidden><div class="v11-hotte-kpis"><article><span>Propositions</span><strong id="v11-hotte-total-lots">0</strong></article><article><span>Exemplaires confirmés</span><strong id="v11-hotte-accepted-lots">0</strong></article></div><form data-receive class="hotte-offer-fields"><h4>Enregistrer ou compléter</h4><label>Référence unique (courriel/DM)<input name="ref" maxlength="160" required></label><label>Nom d’auteur<input name="author" minlength="2" maxlength="100" required></label><label>Contact privé<input type="email" name="email" maxlength="254" required></label><label>Titre<input name="title" minlength="3" maxlength="120" required></label><label>Quantité<input name="quantity" type="number" min="1" max="100" step="1" value="1" required></label><input type="hidden" name="medium" value="numerique"><label>Format du livre numérique<select name="state_text" required><option value="EPUB">EPUB</option><option value="PDF">PDF</option><option value="EPUB et PDF">EPUB et PDF</option><option value="Autre format numérique">Autre format numérique</option></select></label><label>Lien HTTPS de couverture (facultatif)<input name="cover_url" type="url" maxlength="1000"></label><label>Remise électronique gratuite, territoires et protection éventuelle (privés)<textarea name="proposed_delivery" maxlength="400"></textarea></label><button type="submit" class="v11-button secondary">Enregistrer la proposition</button><button type="button" data-cancel class="v11-button secondary">Nouvelle proposition</button></form><h4>Propositions reçues</h4><div data-list></div><form data-review class="hotte-offer-fields"><h4>Décision humaine</h4><label>Proposition<select name="id" required></select></label><label>Décision<select name="status"><option value="complement">Demander un complément</option><option value="refuse">Refuser</option><option value="valide">Valider</option></select></label><label>Motif<textarea name="reason" maxlength="400" required></textarea></label><label>Remise confirmée<select name="delivery"><option value="">À préciser</option><option value="numerique_autorise">Remise numérique gratuite confirmée</option></select></label><label><input type="checkbox" name="rights_ok"> Droits de diffusion numérique et territoires confirmés</label><label><input type="checkbox" name="visual_ok"> Visuel vérifié</label><button type="submit" class="v11-button secondary">Enregistrer la décision</button></form><h4>Exemplaires confirmés (ordre privé)</h4><ol data-units></ol><section data-catalogue></section></div></section>';
  const root=panel.querySelector("#hotte-offers-real"), feedback=root.querySelector("[role=status]"), area=root.querySelector("[data-private]"), receive=root.querySelector("[data-receive]"), review=root.querySelector("[data-review]");
  let rows=[],units=[],editing=null,busy=false;
  const alive=()=>active()&&root.isConnected;
  function reset(){editing=null;receive.reset();receive.elements.ref.readOnly=false;}
  function lock(){rows=[];units=[];editing=null;area.replaceChildren();area.hidden=true;feedback.textContent="Session ADMIN requise.";}
  function state(){root.querySelectorAll("button,input,textarea,select").forEach(el=>el.disabled=busy);review.querySelector("button").disabled=busy||!review.elements.id.options.length;}
  function render(){
    root.querySelector("#v11-hotte-total-lots").textContent=String(rows.length);root.querySelector("#v11-hotte-accepted-lots").textContent=String(units.length);
    const list=root.querySelector("[data-list]");list.replaceChildren();
    for(const row of rows){const p=document.createElement("p");const t=document.createElement("span");t.textContent=row.title+" · "+row.author+" · "+row.quantity+" ex. · "+STATUS[row.status];p.append(t);if(["a_revoir","complement"].includes(row.status)){const b=document.createElement("button");b.type="button";b.className="v11-button secondary";b.textContent="Compléter";b.addEventListener("click",()=>{if(!alive()||busy)return;editing=row;for(const k of ["ref",...fields])receive.elements[k].value=row[k];receive.elements.ref.readOnly=true;receive.elements.title.focus()});p.append(b)}list.append(p)}
    if(!rows.length)list.textContent="Aucune proposition.";
    review.elements.id.replaceChildren(...rows.filter(r=>["a_revoir","complement"].includes(r.status)).map(r=>{const e=document.createElement("option");e.value=String(r.id);e.textContent=r.title+" · "+r.author;return e}));
    const ol=root.querySelector("[data-units]");ol.replaceChildren(...units.map(u=>{const e=document.createElement("li"),row=rows.find(r=>r.id===u.offer_id);e.textContent="#"+u.position+" · "+(row?row.title+" · "+row.author:"Proposition à rapprocher")+" · exemplaire "+u.unit;return e}));
    area.hidden=false;
    window.DEDICALIVRES_HOTTE_CATALOGUE_ADMIN?.mount(root.querySelector("[data-catalogue]"),rows);
  }
  async function load(){
   const client=db();if(!client)throw Error("Registre indisponible");
   // Deliberately refuse truncated lists rather than showing incorrect counts.
   const [a,b]=await Promise.all([client.from(TABLE).select(COLUMNS,{count:"exact"}).order("id").range(0,999),client.from("hotte_gift_units").select("position,offer_id,unit",{count:"exact"}).order("position").range(0,999)]);
   if(!alive()){lock();throw Error("Session expirée")}
   if(a.error||b.error||!Array.isArray(a.data)||!Array.isArray(b.data)||a.count!==a.data.length||b.count!==b.data.length)throw Error("Registre indisponible ou incomplet");
   rows=a.data;units=b.data;render();
  }
  async function run(action){if(busy||!alive())return;busy=true;state();feedback.textContent="En cours…";
   try{if(action)await action();if(!alive()){lock();return}await load();feedback.textContent=action?"Action enregistrée.":"Registre à jour.";}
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
 window.DEDICALIVRES_HOTTE_OFFERS=Object.freeze({mount,normalize,eligible});
 window.addEventListener("dedicalivres:v11-state",event=>{if(!event.detail?.authenticated)document.getElementById("v11-hotte-dashboard")?.remove()});
})();
