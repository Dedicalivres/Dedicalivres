"use strict";
(() => {
  const panel = document.querySelector("#hotte-readers");
  const forms = document.querySelector("#hotte-readers-forms");
  const status = document.querySelector("#hotte-readers-status");
  if (!panel || !forms || !status) return;
  const terms = "hotte-lecteurs-2026-v2";
  const config = window.DEDICALIVRES_CONFIG;
  if (!config?.supabaseUrl) return;
  const base = new URL("/functions/v1/hotte-lecteurs/", config.supabaseUrl);
  const closed = "Les inscriptions sont fermées.";
  const readerCta = document.querySelector("[data-hotte-reader-cta]");
  const projectCta = document.querySelector("[data-hotte-project-cta]");
  let isOpen = false;
  let busy = false;
  let checking = false;
  const retry = document.getElementById("hotte-readers-retry");

  function showState(open, message, unavailable = false) {
    isOpen = open;
    forms.hidden = !open;
    if (readerCta) readerCta.hidden = !open;
    if (projectCta) {
      projectCta.classList.toggle("primary", !open);
      projectCta.classList.toggle("ghost", open);
    }
    status.textContent = message;
    document.querySelectorAll("[data-hotte-reader-state]").forEach((label) => {
      label.textContent = unavailable ? "Inscriptions momentanément indisponibles." : open ? "Inscriptions lecteurs ouvertes." : "Inscriptions des lecteurs fermées.";
    });
  }

  async function request(action, data) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(new URL(action, base), {
        method: data ? "POST" : "GET",
        headers: data ? { "Content-Type": "application/json" } : {},
        body: data ? JSON.stringify(data) : undefined,
        cache: "no-store", credentials: base.origin === location.origin ? "same-origin" : "omit",
        referrerPolicy: "no-referrer",
        signal: controller.signal,
      });
      return { status: response.status, ...(await response.json()) };
    } finally {
      clearTimeout(timer);
    }
  }

  async function refresh() {
    if (busy || checking) return;
    checking = true;
    if (retry) retry.disabled = true;
    try {
      const result = await request("state");
      if (busy) return;
      if (result.status !== 200 || typeof result.open !== "boolean") throw Error();
      if (retry) retry.hidden = true;
      if (result.open && isOpen) return;
      showState(result.open, result.open ? "Les inscriptions sont ouvertes."
        : result.closed ? "Les inscriptions sont terminées." : "Les inscriptions ne sont pas ouvertes.");
    } catch {
      if (!busy) {
        showState(false, "Impossible de vérifier l’ouverture des inscriptions. Réessayez. Si le lien a été ouvert dans une application, ouvrez-le dans Safari ou Chrome.", true);
        if (retry) retry.hidden = false;
      }
    } finally {
      checking = false;
      if (retry) retry.disabled = false;
    }
  }

  function bind(id, action, collect) {
    const form = document.getElementById(id);
    const button = form.querySelector("button");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!isOpen || busy) return;
      busy = true;
      button.disabled = true;
      try {
        const result = await request(action, collect(new FormData(form)));
        if (result.status === 409) showState(false, closed);
        else status.textContent = result.message ?? "Le formulaire est momentanément indisponible.";
        if (result.status === 202) form.reset();
      } catch {
        status.textContent = "Le formulaire est momentanément indisponible.";
      } finally {
        busy = false;
        button.disabled = false;
      }
    });
  }

  bind("hotte-readers-register", "register", (data) => ({
    email: data.get("email"), terms: data.get("terms") ? terms : null, website: data.get("website"),
  }));
  bind("hotte-readers-confirm", "confirm", (data) => ({ code: data.get("code") }));
  if (retry) retry.addEventListener("click", refresh);
  window.addEventListener("pageshow", refresh);
  window.addEventListener("hashchange", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  refresh();
})();
