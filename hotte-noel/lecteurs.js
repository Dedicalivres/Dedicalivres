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

  function showState(open, message) {
    isOpen = open;
    forms.hidden = !open;
    if (readerCta) readerCta.hidden = !open;
    if (projectCta) {
      projectCta.classList.toggle("primary", !open);
      projectCta.classList.toggle("ghost", open);
    }
    status.textContent = message;
    document.querySelectorAll("[data-hotte-reader-state]").forEach((label) => {
      label.textContent = open ? "Inscriptions lecteurs ouvertes." : "Inscriptions des lecteurs fermées.";
    });
  }

  async function request(action, data) {
    const response = await fetch(new URL(action, base), {
      method: data ? "POST" : "GET",
      headers: data ? { "Content-Type": "application/json" } : {},
      body: data ? JSON.stringify(data) : undefined,
      cache: "no-store", credentials: base.origin === location.origin ? "same-origin" : "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(12000),
    });
    return { status: response.status, ...(await response.json()) };
  }

  async function refresh() {
    if (busy) return;
    try {
      const result = await request("state");
      if (busy) return;
      if (result.status !== 200 || typeof result.open !== "boolean") throw Error();
      if (result.open && isOpen) return;
      showState(result.open, result.open ? "Les inscriptions sont ouvertes."
        : result.closed ? "Les inscriptions sont terminées." : "Les inscriptions ne sont pas ouvertes.");
    } catch {
      if (!busy) showState(false, "Le formulaire est momentanément indisponible.");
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
  window.addEventListener("pageshow", refresh);
  window.addEventListener("hashchange", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  refresh();
})();
