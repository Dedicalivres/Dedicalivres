/* Dédicalivres — Metricool Web, pilote accueil uniquement.
   Aucun appel tiers sans consentement explicite. Aucun changement du tracking interne. */
(function () {
  "use strict";
  if (location.origin !== "https://dedicalivres.fr" ||
      !["/", "/index.html"].includes(location.pathname) ||
      location.search || location.hash) return;
  const panel = document.getElementById("metricool-consent");
  if (!panel) return;
  const yes = document.getElementById("metricool-accept");
  const no = document.getElementById("metricool-refuse");
  const status = document.getElementById("metricool-status");
  if (!yes || !no || !status) return;
  const key = "dedicalivres_metricool_consent_v1";
  let choice = null, started = false, sent = false;
  try { choice = sessionStorage.getItem(key); } catch (_) {}
  function remember(value) {
    choice = value;
    try { sessionStorage.setItem(key, value); } catch (_) {}
  }
  function show(message) {
    status.textContent = message;
  }
  function start() {
    if (choice !== "yes" || started) return;
    started = true;
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://tracker.metricool.com/resources/be.js";
    script.referrerPolicy = "no-referrer";
    script.onload = function () {
      if (choice !== "yes" || sent) return;
      if (!window.beTracker || typeof window.beTracker.t !== "function") {
        show("Statistiques externes indisponibles.");
        return;
      }
      try {
        sent = true;
        window.beTracker.t({hash:"74d703d3a24a0a4f97f684e51f9327a5"});
        show("Statistiques externes autorisées pour cet onglet.");
      } catch (_) { show("Statistiques externes indisponibles."); }
    };
    script.onerror = function () { show("Statistiques externes indisponibles."); };
    document.head.appendChild(script);
  }
  yes.addEventListener("click", function () {
    remember("yes");
    show("Statistiques externes autorisées pour cet onglet.");
    start();
  });
  no.addEventListener("click", function () {
    remember("no");
    show("Statistiques externes refusées.");
    // Un script tiers déjà exécuté ne peut pas être déchargé de manière fiable.
    if (started) location.reload();
  });
  panel.hidden = false;
  if (choice === "yes") { show("Statistiques externes autorisées pour cet onglet."); start(); }
  else if (choice === "no") show("Statistiques externes refusées.");
  else show("Aucun suivi Metricool activé.");
})();
