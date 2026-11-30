"use strict";
(function(){
 const TABLE="hotte_catalogue", COLUMNS="offer_id,visible,condition_code,include_cover,title,author,medium,quantity,cover_url,revision";
 const labels={neuf:"Neuf",neuf_dedicace:"Neuf et dédicacé",occasion:"D’occasion",occasion_dedicace:"D’occasion et dédicacé",abime:"Abîmé",abime_dedicace:"Abîmé et dédicacé",numerique:"Numérique"};
 const active=()=>{const s=window.DEDICALIVRES_ADMIN_CONTEXT?.getState?.();return s?.authenticated===true&&s?.status==="ready"};
 const db=()=>window.getDedicalivresSupabaseClient?.();
 const safeCover=v=>typeof v==="string"&&/^https:\/\/[^/@?#\s]+(?:\/[^@?#\s]*)?$/.test(v);
 function allowed(row){return row.medium==="numerique"?["numerique"]:["neuf","neuf_dedicace","occasion","occasion_dedicace","abime","abime_dedicace"]}
 function mount(root,offers){
  if(!active()||!root)return;
  root.replaceChildren();
  const heading=document.createElement("h4");heading.textContent="Catalogue public · publication manuelle";root.append(heading);
  const note=document.createElement("p");note.textContent="Seuls le titre et le nom d’auteur destinés au public, le format, l’état sélectionné, la quantité et une couverture vérifiée sont copiés. Masquer un cadeau n’annule pas ses exemplaires privés.";root.append(note);
  const status=document.createElement("p");status.setAttribute("role","status");status.setAttribute("aria-live","polite");status.textContent="Chargement du catalogue…";root.append(status);
  const list=document.createElement("div");root.append(list);
  let busy=false;
  const alive=()=>active()&&root.isConnected&&root.contains(status);
  function button(text,fn){const b=document.createElement("button");b.type="button";b.className="v11-button secondary";b.textContent=text;b.addEventListener("click",fn);return b}
  const refresh=button("Relire le catalogue",()=>void load());root.append(refresh);
  const validOffers=offers.filter(o=>o.status==="valide");
  async function load(){
   if(!alive()||busy)return;busy=true;refresh.disabled=true;list.replaceChildren();
   try{
    const r=await db().from(TABLE).select(COLUMNS,{count:"exact"}).order("offer_id").range(0,999);
    if(!alive())return;
    if(r.error||!Array.isArray(r.data)||r.data.length!==r.count)throw Error("Incomplete");
    status.textContent=r.data.filter(x=>x.visible).length+" fiche(s) autorisée(s). Affichage public à partir du 1er décembre.";
    for(const row of validOffers){
     const old=r.data.find(x=>String(x.offer_id)===String(row.id));
     const article=document.createElement("article");article.className="v11-hotte-box";
     const title=document.createElement("strong");title.textContent=row.title+" · "+row.author+" · "+row.quantity+" ex.";article.append(title);
     const state=document.createElement("p");state.textContent=old?.visible?"Fiche autorisée":"Non publiée";article.append(state);
     const label=document.createElement("label");label.textContent="État public";const select=document.createElement("select");
     for(const code of allowed(row)){const option=document.createElement("option");option.value=code;option.textContent=labels[code];select.append(option)}
     if(row.medium==="papier"&&!old){const p=document.createElement("option");p.value="";p.textContent="Choisir l’état exact";p.selected=true;select.prepend(p)}else if(old)select.value=old.condition_code;
     label.append(select);article.append(label);
     const coverLabel=document.createElement("label");const check=document.createElement("input");check.type="checkbox";check.checked=!!old?.include_cover;check.disabled=!(row.visual_ok&&safeCover(row.cover_url));coverLabel.append(check,document.createTextNode(" Publier aussi la couverture (lien public vérifié, sans jeton ni donnée privée)"));article.append(coverLabel);
     article.append(button(old?.visible?"Mettre à jour la fiche":"Autoriser la publication",()=>void write(row,old,{visible:true,condition_code:select.value,include_cover:check.checked})));
     if(old?.visible)article.append(button("Masquer la fiche",()=>void write(row,old,{visible:false,condition_code:old.condition_code,include_cover:old.include_cover})));
     list.append(article);
    }
    if(!validOffers.length)list.textContent="Aucun ouvrage validé à publier.";
   }catch(_){if(alive())status.textContent="Catalogue indisponible. Aucune publication possible."}
   finally{busy=false;if(alive())refresh.disabled=false;}
  }
  async function write(row,old,patch){
   if(busy||!alive()||!allowed(row).includes(patch.condition_code)){status.textContent="Sélectionner un état public valide.";return}
   if(patch.include_cover&&!(row.visual_ok&&safeCover(row.cover_url))){status.textContent="Couverture non qualifiée.";return}
   const verb=patch.visible?"Autoriser la publication":"Masquer la fiche";
   if(!window.confirm(verb+" : "+row.title+" · "+row.author+" · "+labels[patch.condition_code]+" · "+row.quantity+" ex. ? "+(patch.visible?"Vérifiez que le nom et le titre sont destinés au public.":"Les exemplaires privés sont conservés.")))return;
   busy=true;refresh.disabled=true;list.querySelectorAll("button").forEach(b=>b.disabled=true);
   try{
    const q=old?db().from(TABLE).update(patch).eq("offer_id",row.id).eq("revision",old.revision):db().from(TABLE).insert({offer_id:row.id,...patch});
    const result=await q.select("offer_id,revision").maybeSingle();if(result.error||!result.data)throw Error("Refus");
    if(!alive())return;busy=false;await load();
   }catch(_){if(alive()){list.replaceChildren();status.textContent="Écriture non confirmée. Relisez le catalogue avant de réessayer."}}
   finally{busy=false;if(alive())refresh.disabled=false}
  }
  void load();
 }
 window.DEDICALIVRES_HOTTE_CATALOGUE_ADMIN=Object.freeze({mount,allowed,safeCover});
})();
