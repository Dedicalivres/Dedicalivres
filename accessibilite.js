/* =========================================================
   DÉDICALIVRES — ACCESSIBILITÉ (script)
   Panneau à deux bascules :
   - Confort daltonien (palette Okabe-Ito)
   - Confort dyslexie (police et espacement adaptés)
   Le choix est mémorisé (localStorage) et s'applique
   sur toutes les pages qui incluent cette couche.
========================================================= */
(function () {
  "use strict";

  var KEY = "dedicalivres-a11y";
  var state = { daltonien: false, dyslexie: false, soir: false, ambiance: "aquarelle" };

  /* ---------- Lire et appliquer le choix mémorisé au plus tôt ---------- */
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    state.daltonien = Boolean(saved.daltonien);
    state.dyslexie = Boolean(saved.dyslexie);
    state.soir = Boolean(saved.soir);
    if (["aquarelle", "papier"].indexOf(saved.ambiance) !== -1) {
      state.ambiance = saved.ambiance;
    }
  } catch (e) { /* stockage indisponible : modes non mémorisés */ }
  // DEDI27 canonical event pages. Do not alter unrelated or historical routes.
  var event = document.querySelector('article#event-detail[data-event-id]');
  var canonical = document.querySelector('link[rel="canonical"]');
  var legacyHeader = document.querySelector('body > header.site');
  var historical = ['006b3ed2-a845-44d7-8c07-df47ff5e908d','87b344f6-f500-4b87-b19f-5b9e49e4b7f4','db6a095b-b493-4493-bbd8-4e389f48d09b','e4b829d4-5ba5-4082-b16f-5bfaffad5dbe'];
  var dediEvent = Boolean(event && legacyHeader && canonical && /^\/evenement\/[^/]+\.html$/.test(location.pathname)
    && new URL(canonical.href).pathname === location.pathname && !historical.includes(event.dataset.eventId));
  var sharedKey = 'dedi27-13:prefs';
  var shared = {};
  var nightQuery = dediEvent && matchMedia('(prefers-color-scheme: dark)');
  function readShared() {
    try {
      var value = JSON.parse(localStorage.getItem(sharedKey) || '{}');
      if (value && typeof value === 'object' && !Array.isArray(value)) shared = value;
    } catch (e) {}
  }
  function applyShared() {
    var theme = ['day','night','auto'].includes(shared.theme) ? shared.theme : 'auto';
    var text = ['normal','large','larger'].includes(shared.text) ? shared.text : 'normal';
    var tone = theme === 'auto' ? (nightQuery.matches ? 'night' : 'day') : theme;
    state.soir = tone === 'night';
    state.dyslexie = shared.reading === true;
    state.daltonien = shared.contrast === true;
    Object.assign(document.documentElement.dataset, {tone:tone,text:text,reading:state.dyslexie?'1':'0',contrast:state.daltonien?'1':'0'});
  }
  function updateShared(key, value) {
    shared[key] = value;
    try { localStorage.setItem(sharedKey, JSON.stringify(shared)); } catch (e) {}
  }
  if (dediEvent) {
    readShared(); applyShared();
    document.documentElement.classList.add('dedi27-event');
    // Keep the content and the canonical markup intact. Reuse the live shared navigation CSS.
    for (var href of ['/dedi27/visuels/canva/menu-vignette.css?v=menu-unifie-01','/dedi27/event-theme.css?v=1']) {
      var styleLink = document.createElement('link');styleLink.rel='stylesheet';styleLink.href=href;document.head.appendChild(styleLink);
    }
    legacyHeader.className = 'mast menu-canva dedi-unified';
    legacyHeader.innerHTML = "<p class=\"dedi-site-notice\"><strong>Agenda littéraire associatif</strong> · France et francophonie</p><div class=\"wrap mast-in\"><a class=\"brand\" href=\"/#agenda\" aria-label=\"Dédicalivres, accueil\"><img class=\"dedi-brand-logo\" src=\"/assets/brand/logo-3d-clair.webp\" width=\"93\" height=\"76\" alt=\"\" decoding=\"async\"><span>Dédicalivres</span></a><nav aria-label=\"Navigation principale\"><a class=\"mast-action\" data-nav=\"agenda\" aria-current=\"page\" href=\"/#agenda\">Agenda</a><a class=\"mast-action radar-nav\" href=\"/radar/?vue=site\" aria-label=\"Mon Radar\"><svg class=\"radar-target\" viewBox=\"0 0 24 24\" width=\"24\" height=\"24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 12L19.1 4.9A10 10 0 0 1 22 12Z\" fill=\"currentColor\" fill-opacity=\".12\" stroke=\"none\"/><circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"6.4\"/><circle cx=\"12\" cy=\"12\" r=\"2.6\"/><path d=\"M12 12L19.1 4.9\"/><circle cx=\"16.9\" cy=\"14.9\" r=\"1.3\" fill=\"currentColor\" stroke=\"none\"/></svg>Mon Radar</a><a class=\"optional\" data-nav=\"candidatures\" href=\"/#candidatures\">Candidater à un salon</a><a class=\"mast-action\" data-nav=\"contribuer\" href=\"/#contribuer\">Contribuer</a><a data-nav=\"autrices-auteurs\" data-nav-discover href=\"/#autrices-auteurs\">Autrices et auteurs</a><a data-nav=\"partenaires\" data-nav-discover href=\"/#partenaires\">Partenaires</a><button type=\"button\" class=\"access-button mast-action a11y-nav-btn\" aria-controls=\"a11y-menu\" aria-expanded=\"false\">Accessibilité</button></nav></div><div class=\"wrap discover-mobile\"><a href=\"/#reperes\">Mes repères</a><a href=\"/#archives\">Archives 2026</a></div>";
    // The local Radar receives the same theme but its existing installer links are retained.
    document.addEventListener('click', function(e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      var u = new URL(a.href, location.href);
      if (u.origin===location.origin && u.pathname.startsWith('/radar/')) {
        u.searchParams.set('dtheme', shared.theme||'auto');
        a.href = u.href;
      }
    });
  }
  applyState();

  function applyState() {
    var root = document.documentElement;
    root.classList.toggle("a11y-daltonien", state.daltonien);
    root.classList.toggle("a11y-dyslexie", state.dyslexie);
    root.classList.toggle("a11y-soir", state.soir);
    if (state.soir) {
      var darkLogo = document.querySelector(".brand-logo--sombre[data-src]");
      if (darkLogo) {
        darkLogo.src = darkLogo.dataset.src;
        darkLogo.removeAttribute("data-src");
      }
    }
    root.dataset.ambiance = state.ambiance;
    window.dispatchEvent(new CustomEvent("dedicalivres:comfort", { detail: { ...state } }));
    window.dispatchEvent(new CustomEvent("dedicalivres:ambiance", { detail: { ambiance: state.ambiance } }));
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------- Construire le panneau ---------- */
  document.addEventListener("DOMContentLoaded", function () {
    if (document.querySelector(".a11y-panel")) return;

    var panel = document.createElement("div");
    panel.className = "a11y-panel";
    panel.innerHTML =
      '<button type="button" class="a11y-toggle" aria-expanded="false" aria-controls="a11y-menu" ' +
      'aria-label="Options d\u2019accessibilit\u00e9 et d\u2019ambiance" title="Confort">' +
        /* pictogramme accessibilité universelle */
        '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
        '<circle cx="12" cy="4.4" r="2.1"/>' +
        '<path d="M12 7.2c-2.8 0-5.2-.5-6.9-1l-.5 1.9c1.5.5 3.4.9 5.4 1v3.2l-2.5 7.2 1.9.7 2.3-6.4h.6l2.3 6.4 1.9-.7-2.5-7.2V9.1c2-.1 3.9-.5 5.4-1l-.5-1.9c-1.7.5-4.1 1-6.9 1z"/>' +
        '</svg>' +
      '</button>' +
      '<div class="a11y-menu" id="a11y-menu" role="group" aria-label="Modes de confort visuel">' +
        '<h2>Confort &amp; ambiance</h2>' +
        '<p>Ces r\u00e9glages s\u2019appliquent \u00e0 tout le site et sont m\u00e9moris\u00e9s pour vos prochaines visites.</p>' +
        '<button type="button" class="a11y-option" data-mode="daltonien" aria-pressed="false">' +
          '<span class="a11y-ico" aria-hidden="true">' +
            '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
            '<circle cx="12" cy="12" r="3.2"/>' +
            '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/></svg>' +
          '</span>' +
          '<span><strong>Confort daltonien</strong>' +
          '<small>Palette adapt\u00e9e, types d\u2019\u00e9v\u00e9nements distinguables sans la couleur d\u2019origine.</small></span>' +
          '<span class="a11y-state" aria-hidden="true"></span>' +
        '</button>' +
        '<button type="button" class="a11y-option" data-mode="dyslexie" aria-pressed="false">' +
          '<span class="a11y-ico" aria-hidden="true">Aa</span>' +
          '<span><strong>Confort dyslexie</strong>' +
          '<small>Police d\u00e9di\u00e9e, espacement \u00e9largi, textes immobiles et non justifi\u00e9s.</small></span>' +
          '<span class="a11y-state" aria-hidden="true"></span>' +
        '</button>' +
        '<button type="button" class="a11y-option" data-mode="soir" aria-pressed="false">' +
          '<span class="a11y-ico" aria-hidden="true">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">' +
            '<path d="M20.4 15.3A8.6 8.6 0 0 1 8.7 3.6a.7.7 0 0 0-.9-.9 10 10 0 1 0 13.5 13.5.7.7 0 0 0-.9-.9z"/></svg>' +
          '</span>' +
          '<span><strong>Mode soir</strong>' +
          '<small>Papier encre, texte cr\u00e8me : lecture reposante en faible lumi\u00e8re.</small></span>' +
          '<span class="a11y-state" aria-hidden="true"></span>' +
        '</button>' +
        '<p class="a11y-group-label" id="a11y-ambiance-label">Ambiance de fond</p>' +
        '<div class="a11y-chips" role="group" aria-labelledby="a11y-ambiance-label">' +
          '<button type="button" class="a11y-chip" data-ambiance="aquarelle" aria-pressed="false">Aquarelle</button>' +
          '<button type="button" class="a11y-chip" data-ambiance="papier" aria-pressed="false">Papier \u00e0 lettres</button>' +
        '</div>' +
      '</div>' +
      '<span class="a11y-live" role="status" aria-live="polite"></span>';

    document.body.appendChild(panel);
    var menu = panel.querySelector(".a11y-menu");
    menu.hidden = true;

    /* Entr\u00e9e \u00ab Confort \u00bb dans le menu du header ; le bouton
       flottant ne sert que de repli si le header est absent. */
    var header = dediEvent ? legacyHeader : document.querySelector(".header");
    var nav = header && header.querySelector("nav");
    var navBtn = nav && nav.querySelector(".a11y-nav-btn");
    if (nav) {
      panel.classList.add("a11y-panel--nav");
      if (!navBtn) {
        navBtn = document.createElement("button");
        navBtn.type = "button";
        navBtn.className = "a11y-nav-btn";
        navBtn.setAttribute("aria-label", "Options d’accessibilit\u00e9 et d’ambiance");
        navBtn.innerHTML =
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
          '<circle cx="12" cy="4.4" r="2.1"/>' +
          '<path d="M12 7.2c-2.8 0-5.2-.5-6.9-1l-.5 1.9c1.5.5 3.4.9 5.4 1v3.2l-2.5 7.2 1.9.7 2.3-6.4h.6l2.3 6.4 1.9-.7-2.5-7.2V9.1c2-.1 3.9-.5 5.4-1l-.5-1.9c-1.7.5-4.1 1-6.9 1z"/></svg>' +
          '<span>Confort</span>';
        var submit = nav.querySelector(".nav-submit-link");
        nav.insertBefore(navBtn, submit || null);
      }
      navBtn.disabled = false;
      navBtn.setAttribute("aria-expanded", "false");
      navBtn.setAttribute("aria-controls", "a11y-menu");
      navBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        flip();
      });
    }


    var toggle = panel.querySelector(".a11y-toggle");
    var menu = panel.querySelector(".a11y-menu");
    var live = panel.querySelector(".a11y-live");
    var options = panel.querySelectorAll(".a11y-option");

    var chips = panel.querySelectorAll(".a11y-chip");
    function refreshButtons() {
      options.forEach(function (btn) {
        var mode = btn.dataset.mode;
        btn.setAttribute("aria-pressed", state[mode] ? "true" : "false");
      });
      chips.forEach(function (chip) {
        chip.setAttribute("aria-pressed", chip.dataset.ambiance === state.ambiance ? "true" : "false");
      });
    }
    var themeSelect, textSelect, syncEventPrefs;
    if (dediEvent) {
      var selectors = document.createElement('div');
      selectors.className = 'dedi-event-pref-selects';
      selectors.innerHTML = '<label>Ambiance<select id="dedi-event-theme"><option value="auto">Automatique (appareil)</option><option value="day">Jour</option><option value="night">Nuit</option></select></label><label>Taille du texte<select id="dedi-event-text"><option value="normal">Normale</option><option value="large">Agrandie</option><option value="larger">Très grande</option></select></label>';
      menu.insertBefore(selectors,menu.querySelector('.a11y-option'));
      themeSelect = selectors.querySelector('#dedi-event-theme');
      textSelect = selectors.querySelector('#dedi-event-text');
      // Keep the older comfort modes, and align their stored equivalents with DEDI27.
      themeSelect.addEventListener('change', function(){updateShared('theme',themeSelect.value);syncEventPrefs();});
      textSelect.addEventListener('change', function(){updateShared('text',textSelect.value);syncEventPrefs();});
      syncEventPrefs = function(){
        applyShared();applyState();refreshButtons();
        themeSelect.value = ['auto','day','night'].includes(shared.theme)?shared.theme:'auto';
        textSelect.value = ['normal','large','larger'].includes(shared.text)?shared.text:'normal';
      };
      nightQuery.addEventListener && nightQuery.addEventListener('change',syncEventPrefs);
      window.addEventListener('storage',function(e){if(e.key===sharedKey||e.key===null){readShared();syncEventPrefs();}});
      window.addEventListener('pageshow',function(){readShared();syncEventPrefs();});
      syncEventPrefs();
    }
    refreshButtons();

    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        state.ambiance = chip.dataset.ambiance;
        applyState();
        save();
        refreshButtons();
        live.textContent = "Ambiance " + chip.textContent + " activ\u00e9e";
      });
    });

    /* Ouverture / fermeture du panneau */
    function setOpen(open) {
      menu.hidden = !open;
      panel.classList.toggle("is-open", open);
      if (open) { positionMenu(); menu.querySelector("button")?.focus(); }
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (navBtn) navBtn.setAttribute("aria-expanded", open ? "true" : "false");

    }
    function positionMenu() {
      if (!navBtn) return;
      var bottom = header.getBoundingClientRect().bottom;
      var top = Math.max(8, bottom + 8);
      panel.style.top = top + "px";
      menu.style.maxHeight = Math.max(80, window.innerHeight - top - 12) + "px";
    }
    if (navBtn && "ResizeObserver" in window) new ResizeObserver(function () { if (!menu.hidden) positionMenu(); }).observe(header);
    window.addEventListener("resize", function () { if (!menu.hidden) positionMenu(); });
    window.addEventListener("scroll", function () { if (!menu.hidden) positionMenu(); }, { passive: true });
    function flip() { setOpen(!panel.classList.contains("is-open")); }
    toggle.addEventListener("click", flip);

    document.addEventListener("click", function (e) {
      if (!panel.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel.classList.contains("is-open")) {
        setOpen(false);
        (navBtn || toggle).focus();
      }
    });

    /* Canonical event pages only: remove redundant disabled presentation,
       once the working comfort control has been installed. Preserve the source
       URL and all form contents. The four historic URLs retain their presentation. */
    function simplifyCanonicalEventFooter() {
      var event = document.querySelector('article#event-detail[data-event-id]');
      if (!event || !/^\/evenement\/[^/]+\.html$/.test(location.pathname)) return;
      if (['006b3ed2-a845-44d7-8c07-df47ff5e908d', '87b344f6-f500-4b87-b19f-5b9e49e4b7f4', 'db6a095b-b493-4493-bbd8-4e389f48d09b', 'e4b829d4-5ba5-4082-b16f-5bfaffad5dbe'].includes(event.dataset.eventId)) return;
      var parent = event.parentElement;
      if (!parent || !panel.isConnected || toggle.disabled || !options.length) return;
      var presentation = event.nextElementSibling;
      if (presentation && presentation.matches('section[aria-label="Confort de lecture et ambiance"]')) {
        var legacyButtons = Array.from(presentation.querySelectorAll('button'));
        if (legacyButtons.length && legacyButtons.every(function (button) { return button.disabled; })) presentation.hidden = true;
      }
      var footer = parent.querySelector(':scope > footer');
      if (!footer) return;
      var original = "Fiche publiée par l'association Dédicalivres. Vérifiez toujours les informations sur le site de l'organisateur.";
      var replacement = "Informations relayées par Dédicalivres. Vérifiez-les auprès de l’organisateur.";
      var note = Array.from(footer.childNodes).find(function (node) { return node.nodeType === Node.TEXT_NODE && node.textContent.includes(original); });
      if (!note) return; // Any other footer structure is deliberately untouched.
      note.textContent = note.textContent.replace(original, replacement);
      var source = footer.querySelector(':scope > a[href]');
      if (source && /^https?:/.test(source.href) && /^https?:\/\//i.test(source.textContent.trim())) {
        source.textContent = 'Voir le site source';
      }
      footer.classList.add('event-footer-simple');
      parent.classList.add('event-footer-wrap');
      document.body.classList.add('event-footer-clean');
    }

    /* Bascules */
    options.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var mode = btn.dataset.mode;
        state[mode] = !state[mode];
        if (dediEvent) {
          if (mode === 'soir') updateShared('theme',state.soir?'night':'day');
          if (mode === 'dyslexie') updateShared('reading',state.dyslexie);
          if (mode === 'daltonien') updateShared('contrast',state.daltonien);
          syncEventPrefs();
        }
        applyState();
        save();
        refreshButtons();
        positionMenu();
        var labels = {
          daltonien: "Confort daltonien",
          dyslexie: "Confort dyslexie",
          soir: "Mode soir"
        };
        live.textContent = labels[mode] + (state[mode] ? " activ\u00e9" : " d\u00e9sactiv\u00e9");
      });
    });
    simplifyCanonicalEventFooter();
  });


})();
