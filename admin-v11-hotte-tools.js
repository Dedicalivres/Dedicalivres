"use strict";
(function installHotteTools() {
  "use strict";

  // Widget hub and routing. Private gift registry delegated to its own module.
  const PUBLIC_PREVIEW = "https://dedicalivres.fr/hotte-noel/";
  const FLOATING_PREVIEW = "https://dedicalivres-hotte-he08-demonstration-25tphmydc.vercel.app/site-widgets.html";


  function authorized() {
    const state = window.DEDICALIVRES_ADMIN_CONTEXT?.getState?.();
    return state?.authenticated === true && state?.status === "ready";
  }

  function openWidgets() {
    if (!authorized()) return;
    const panel = document.getElementById("v11-partner-widget-panel");
    const legacy = panel?.querySelector(".v11-partner-widget-shell");
    if (!panel || !legacy) return;

    if (!panel.querySelector("#v11-widget-hub-nav")) {
      panel.insertAdjacentHTML("afterbegin", `
        <nav class="v11-hotte-tabs" id="v11-widget-hub-nav" aria-label="Choisir un widget">
          <button type="button" data-v11-widget-tab="agenda" aria-selected="true">Agenda · partenaires</button>
          <button type="button" data-v11-widget-tab="hotte" aria-selected="false">Hotte de Noël</button>
          <button type="button" data-v11-widget-tab="helloasso" aria-selected="false">HelloAsso · dons</button>
          <button type="button" data-v11-widget-tab="external" aria-selected="false">Widgets externes</button>
        </nav>
      `);

      panel.insertAdjacentHTML("beforeend", `
        <section class="v11-hotte-addon" id="v11-widget-hotte" hidden aria-label="Widget Hotte de Noël">
          <div class="v11-hotte-intro">
            <div><p class="v11-section-label">ÉVÉNEMENT · NOËL 2026</p><h3>Widget flottant de la Hotte</h3>
              <p>Design approuvé : ouverture déployée, réduction au logo, réouverture au clic. Réglages distincts de la gestion du concours.</p></div>
            <span class="v11-chip neutral">WIDGET</span>
          </div>
          <div class="v11-hotte-widget-stage" aria-label="Aperçu fictif du widget flottant">
            <div class="v11-hotte-stage-site"><strong>Dédicalivres</strong><p>Accueil du site · Aperçu de placement</p></div>
            <div class="v11-hotte-preview-float" id="v11-hotte-widget-float">
              <div class="v11-hotte-float-expanded" id="v11-hotte-float-expanded">
                <button type="button" class="v11-hotte-float-minus" id="v11-hotte-minimize" aria-label="Réduire le widget Hotte">−</button>
                <div class="v11-hotte-float-head"><span class="v11-hotte-seal" aria-hidden="true"><small>LA HOTTE</small><strong>NOËL</strong><em>2026</em></span>
                  <div><strong>La communauté des auteurs de Dédicalivres prend part à l’aventure !</strong>
                    <p>Des auteurs partagent leurs histoires et offrent des livres aux lecteurs.</p></div>
                </div>
                <a class="v11-hotte-float-link" href="${PUBLIC_PREVIEW}" target="_blank" rel="noopener noreferrer">Découvrir la Hotte</a>
              </div>
              <button type="button" class="v11-hotte-float-reduced" id="v11-hotte-expand" aria-label="Déployer le widget Hotte" hidden>
                <span class="v11-hotte-seal" aria-hidden="true"><small>LA HOTTE</small><strong>NOËL</strong><em>2026</em></span>
              </button>
            </div>
          </div>
          <p class="v11-hotte-note">Emplacement prévu : accueil Dédicalivres, en bas à droite. Les commandes ci-dessus ne changent que cet aperçu.</p>
          <p class="v11-hotte-links"><a href="${FLOATING_PREVIEW}" target="_blank" rel="noopener noreferrer">Voir la simulation historique du widget</a>
            <a href="${PUBLIC_PREVIEW}" target="_blank" rel="noopener noreferrer">Voir la Hotte côté visiteur</a></p>
          <div class="v11-hotte-lock">La visibilité du widget est indépendante du concours : aucun effet sur les inscriptions, les lots ou le tirage.</div>
        </section>

        <section class="v11-hotte-addon" id="v11-widget-external" hidden aria-label="Widgets externes"></section>
        <section class="v11-hotte-addon" id="v11-widget-helloasso" hidden aria-label="Widget HelloAsso">
          <div class="v11-hotte-intro">
            <div><p class="v11-section-label">SOUTIEN À L'ASSOCIATION</p><h3>Widget HelloAsso</h3>
              <p>Un module de dons mutualisé, utilisable sur Dédicalivres toute l'année et sur la page de chaque opération.</p></div>
            <span class="v11-chip neutral">EN ATTENTE</span>
          </div>
          <div class="v11-hotte-donation">
            <span class="v11-hotte-donation-mark">✦</span><h4>La lecture se partage. Le soutien reste libre.</h4>
            <p>Un don n'augmente jamais les chances de gagner. Les inscriptions et les données de la Hotte ne sont pas transmises à HelloAsso.</p>
            <div class="v11-hotte-lock">Le code officiel du formulaire de don n'est pas configuré. Aucun paiement n'est accessible dans l'administration.</div>
            <p><a href="https://www.helloasso.com/associations/dedicalivres" target="_blank" rel="noopener noreferrer">Consulter la fiche associative HelloAsso</a></p>
          </div>
          <p class="v11-hotte-note">Emplacements prévus : page Hotte pendant l'opération, accueil Dédicalivres toute l'année. La collecte reste indépendante du tirage.</p>
        </section>
      `);

      panel.querySelector("#v11-widget-hub-nav").addEventListener("click", (event) => {
        const button = event.target.closest("[data-v11-widget-tab]");
        if (button) selectWidgetTab(button.dataset.v11WidgetTab);
      });
      panel.querySelector("#v11-hotte-minimize")?.addEventListener("click", () => setWidgetReduced(true));
      panel.querySelector("#v11-hotte-expand")?.addEventListener("click", () => setWidgetReduced(false));
    }
    selectWidgetTab("agenda");
  }

  function setWidgetReduced(reduced) {
    const expanded = document.getElementById("v11-hotte-float-expanded");
    const compact = document.getElementById("v11-hotte-expand");
    if (!expanded || !compact) return;
    expanded.hidden = reduced;
    compact.hidden = !reduced;
    if (reduced) compact.focus(); else document.getElementById("v11-hotte-minimize")?.focus();
  }

  function selectWidgetTab(name) {
    const panel = document.getElementById("v11-partner-widget-panel");
    if (!panel) return;
    panel.querySelectorAll("[data-v11-widget-tab]").forEach((button) => {
      const selected = button.dataset.v11WidgetTab === name;
      button.setAttribute("aria-selected", String(selected));
      button.classList.toggle("is-selected", selected);
    });
    const agenda = panel.querySelector(".v11-partner-widget-shell");
    if (agenda) agenda.hidden = name !== "agenda";
    for (const value of ["hotte", "helloasso", "external"]) {
      const block = document.getElementById("v11-widget-" + value);
      if (block) { block.hidden = value !== name; if(value === "hotte" && name === "hotte") window.DEDICALIVRES_HOTTE_WIDGET?.openAdmin(block); if(value === "external" && name === "external") window.DPW_ADMIN?.mount(block); }
    }
  }

  function openHotte() {
    if (!authorized()) return;
    const panel = document.getElementById("v11-hotte-panel");
    if (!panel) return;
    panel.innerHTML = `
      <section id="v11-hotte-dashboard" class="v11-hotte-dashboard">
        <div class="v11-hotte-intro"><div><p class="v11-section-label">OUTILS / ÉVÉNEMENTS ASSOCIATIFS</p><h3>Hotte de Noël · Édition 2026</h3></div></div>
        <div class="v11-hotte-tabs" id="v11-hotte-navigation" aria-label="Navigation Hotte">
          <button type="button" data-v11-hotte-tab="gestion" aria-selected="true">Gestion des cadeaux</button>
          <button type="button" data-v11-hotte-tab="visiteur" aria-selected="false">Aperçu visiteur</button>
        </div>
        <div class="v11-hotte-section" id="v11-hotte-gestion"><p>Registre privé indisponible.</p></div>
        <section class="v11-hotte-section" id="v11-hotte-visiteur" hidden>
          <a href="${PUBLIC_PREVIEW}" target="_blank" rel="noopener noreferrer">Ouvrir la vitrine publique</a>
          <div class="v11-hotte-preview-frame"><iframe id="v11-hotte-visitor-iframe" title="Aperçu public de la Hotte" sandbox="allow-scripts" referrerpolicy="no-referrer" loading="lazy"></iframe></div>
        </section>
      </section>`;
    panel.querySelector("#v11-hotte-navigation").addEventListener("click",event=>{
      const trigger=event.target.closest("[data-v11-hotte-tab]");
      if(trigger)selectHotteTab(trigger.dataset.v11HotteTab);
    });
    window.DEDICALIVRES_HOTTE_OFFERS?.mount(panel.querySelector("#v11-hotte-gestion"));
    selectHotteTab("gestion");
  }

  function selectHotteTab(tab) {
    const visible = tab === "visiteur" ? "visiteur" : "gestion";
    document.querySelectorAll("[data-v11-hotte-tab]").forEach((button) => {
      const selected = button.dataset.v11HotteTab === visible;
      button.setAttribute("aria-selected", String(selected));
      button.classList.toggle("is-selected", selected);
    });
    const management = document.getElementById("v11-hotte-gestion");
    const visitor = document.getElementById("v11-hotte-visiteur");
    if (management) management.hidden = visible !== "gestion";
    if (visitor) visitor.hidden = visible !== "visiteur";
    if (visible === "visiteur") {
      const frame = document.getElementById("v11-hotte-visitor-iframe");
      if (frame && !frame.getAttribute("src")) frame.setAttribute("src", PUBLIC_PREVIEW);
    }
  }

  window.DEDICALIVRES_V11_HOTTE_TOOLS = Object.freeze({
    openWidgets,
    openHotte
  });
})();
