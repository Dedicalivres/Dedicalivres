"use strict";
(function () {
  const TABLE = "hotte_widget_settings";
  const COLUMNS = "id,enabled,title,description,starts_on,ends_on,initial_mode,revision";
  const DEST = "/hotte-noel/";
  const parisDate = (now = new Date()) => {
    const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
    const get = type => parts.find(p => p.type === type).value;
    return get("year")+"-"+get("month")+"-"+get("day");
  };
  function valid(c) {
    return !!c && c.id === 1 && typeof c.enabled === "boolean" &&
      typeof c.title === "string" && c.title.trim().length > 0 && c.title.length <= 100 &&
      typeof c.description === "string" && c.description.trim().length > 0 && c.description.length <= 280 &&
      /^\d{4}-\d{2}-\d{2}$/.test(c.starts_on) && /^\d{4}-\d{2}-\d{2}$/.test(c.ends_on) &&
      c.starts_on >= "2026-12-01" && c.starts_on <= c.ends_on &&
      ["expanded","compact"].includes(c.initial_mode) && Number.isSafeInteger(c.revision) && c.revision >= 1;
  }
  function visible(c, now = new Date()) {
    if (!valid(c) || !c.enabled) return false;
    const day = parisDate(now);
    return day >= c.starts_on && day <= c.ends_on;
  }
  function client() { return window.getDedicalivresSupabaseClient?.(); }
  function authorized() {
    const s = window.DEDICALIVRES_ADMIN_CONTEXT?.getState?.();
    return s?.authenticated === true && s?.status === "ready";
  }
  async function load() {
    const db = client();
    if (!db) throw Error("Client indisponible");
    const {data,error} = await db.from(TABLE).select(COLUMNS).eq("id",1).maybeSingle();
    if (error || !valid(data)) throw Error("Configuration indisponible");
    return data;
  }
  function element(tag, cls, value) {
    const el = document.createElement(tag); if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value; return el;
  }
  function seal() {
    const s = element("span","hotte-widget-seal");
    s.setAttribute("aria-hidden","true");
    s.append(element("small",null,"LA HOTTE"),element("strong",null,"NOËL"),element("small",null,"2026")); return s;
  }
  function mountPublic(c) {
    document.getElementById("hotte-public-widget")?.remove();
    if (!visible(c)) return;
    const root = element("aside","hotte-public-widget");
    root.id = "hotte-public-widget"; root.setAttribute("aria-label","La Hotte de Noël");
    const expanded = element("div","hotte-widget-expanded");
    const minus = element("button","hotte-widget-minus","−"); minus.type="button"; minus.setAttribute("aria-label","Réduire le widget Hotte");
    const head = element("div","hotte-widget-head");
    const copy = element("div");
    copy.append(element("strong",null,c.title),element("p",null,c.description));
    head.append(seal(),copy);
    const link = element("a","hotte-widget-link","Découvrir la Hotte"); link.href=DEST;
    expanded.append(minus,head,link);
    const compact = element("button","hotte-widget-compact"); compact.type="button"; compact.setAttribute("aria-label","Déployer le widget Hotte"); compact.append(seal());
    function reduce(on, focus) {
      expanded.hidden=on; compact.hidden=!on; compact.setAttribute("aria-expanded",String(!on));
      if (focus) (on?compact:minus).focus();
    }
    minus.addEventListener("click",()=>reduce(true,true)); compact.addEventListener("click",()=>reduce(false,true));
    root.append(expanded,compact); document.body.append(root);
    reduce(c.initial_mode==="compact",false);
  }
  async function publicStart() {
    // A single read on arrival; fail closed if the table, connection or record is unavailable.
    try { mountPublic(await load()); } catch (_) { document.getElementById("hotte-public-widget")?.remove(); }
  }
  function openAdmin(panel) {
    if (!authorized() || !panel || panel.querySelector("#hotte-widget-settings")) return;
    const section = element("section","v11-hotte-box");
    section.id="hotte-widget-settings";
    section.innerHTML='<h4>Publication du widget sur l’accueil</h4><p>Indépendante des inscriptions et du tirage. Les changements ne sont appliqués qu’après enregistrement.</p><form class="v11-hotte-settings-form"><label><input name="enabled" type="checkbox"> Autoriser l’affichage public</label><label>Titre<input name="title" type="text" maxlength="100" required></label><label>Texte<textarea name="description" maxlength="280" rows="3" required></textarea></label><label>Début (Paris)<input name="starts_on" type="date" min="2026-12-01" required></label><label>Fin incluse (Paris)<input name="ends_on" type="date" min="2026-12-01" required></label><label>Affichage initial<select name="initial_mode"><option value="expanded">Déployé</option><option value="compact">Logo seul</option></select></label><button type="submit" class="v11-button secondary" disabled>Enregistrer les réglages</button><button type="button" class="v11-button secondary" data-reload>Relire les réglages</button></form><p role="status" aria-live="polite"></p>';
    panel.append(section);
    const form=section.querySelector("form"), status=section.querySelector('[role="status"]'), save=form.querySelector('[type="submit"]'), reload=form.querySelector("[data-reload]");
    const fields=form.elements; let current=null, busy=false;
    const previewTitle=panel.querySelector(".v11-hotte-float-head div > strong"), previewText=panel.querySelector(".v11-hotte-float-head div > p");
    function preview() { if(previewTitle)previewTitle.textContent=fields.title.value; if(previewText)previewText.textContent=fields.description.value; }
    function sync(c) {
      current=c; fields.enabled.checked=c.enabled;
      for(const key of ["title","description","starts_on","ends_on","initial_mode"])fields[key].value=c[key];
      preview(); status.textContent=c.enabled?(visible(c)?"Widget autorisé · période en cours.":"Widget autorisé · hors période."):"Widget désactivé.";
    }
    async function read() {
      if(busy||!authorized())return; busy=true; save.disabled=true; reload.disabled=true;
      try {const c=await load(); if(authorized())sync(c);}
      catch(_){current=null;status.textContent="Configuration indisponible : aucune activation possible.";}
      finally{busy=false;reload.disabled=false;save.disabled=!current||!authorized();}
    }
    form.addEventListener("input",preview);
    reload.addEventListener("click",read);
    form.addEventListener("submit",async event=>{
      event.preventDefault(); if(busy||!current||!authorized()||!form.reportValidity())return;
      const next={id:1,enabled:fields.enabled.checked,title:fields.title.value.trim(),description:fields.description.value.trim(),starts_on:fields.starts_on.value,ends_on:fields.ends_on.value,initial_mode:fields.initial_mode.value,revision:current.revision+1};
      if(!valid(next)){status.textContent="Réglages invalides : vérifier les dates et le texte.";return;}
      if(next.enabled&&!current.enabled&&!window.confirm("Autoriser l’affichage du widget sur l’accueil pendant les dates choisies ? Les inscriptions restent fermées."))return;
      busy=true;save.disabled=true;reload.disabled=true;
      try {
        const {id,...payload}=next;
        const {data,error}=await client().from(TABLE).update(payload).eq("id",1).eq("revision",current.revision).select(COLUMNS).maybeSingle();
        if(error||!valid(data))throw Error("Échec ou modification concurrente");
        if(authorized())sync(data);
      } catch(_) {current=null;status.textContent="Enregistrement non confirmé. Relire les réglages avant toute nouvelle tentative.";}
      finally {busy=false;reload.disabled=false;save.disabled=!current||!authorized();}
    });
    read();
  }
  window.DEDICALIVRES_HOTTE_WIDGET=Object.freeze({parisDate,valid,visible,openAdmin});
  if(document.currentScript?.hasAttribute("data-hotte-public"))publicStart();
})();
