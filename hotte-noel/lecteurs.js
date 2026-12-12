"use strict";
(() => {
  const panel = document.querySelector("#hotte-readers");
  const forms = document.querySelector("#hotte-readers-forms");
  const status = document.querySelector("#hotte-readers-status");
  const register = document.getElementById("hotte-readers-register");
  const confirm = document.getElementById("hotte-readers-confirm");
  const success = document.getElementById("hotte-readers-success");
  const step = document.getElementById("hotte-readers-step");
  const feedback = document.getElementById("hotte-readers-feedback");
  const already = document.getElementById("hotte-readers-already");
  const back = document.getElementById("hotte-readers-back");
  if (![panel, forms, status, register, confirm, success, step, feedback, already, back].every(Boolean)) return;
  const terms = "hotte-lecteurs-2026-v2";
  const config = window.DEDICALIVRES_CONFIG;
  if (!config?.supabaseUrl) {
    status.textContent = "Le formulaire est momentanément indisponible.";
    return;
  }
  const base = new URL("/functions/v1/hotte-lecteurs/", config.supabaseUrl);
  let isOpen = false;
  let busy = false;
  let stage = "register";
  let revision = 0;

  function render() {
    forms.hidden = !isOpen || stage === "success";
    register.hidden = stage !== "register";
    confirm.hidden = stage !== "confirm";
    already.hidden = stage !== "register";
    back.hidden = stage !== "confirm";
    success.hidden = stage !== "success";
    step.textContent = stage === "confirm" ? "Étape 2 sur 2 — Confirmer mon inscription" : "Étape 1 sur 2 — Demander mon code";
  }

  function showState(open, message, unavailable = false) {
    isOpen = open;
    status.textContent = message;
    document.querySelectorAll("[data-hotte-reader-state]").forEach((label) => {
      label.textContent = unavailable ? "Inscriptions : disponibilité à vérifier." : open ? "Inscriptions lecteurs ouvertes." : "Inscriptions des lecteurs fermées.";
    });
    render();
  }

  function tell(message, kind = "info") {
    feedback.dataset.kind = kind;
    feedback.textContent = message;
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
    return { ...(await response.json()), status: response.status };
  }

  async function refresh() {
    if (busy) return;
    const token = ++revision;
    try {
      const result = await request("state");
      if (busy || token !== revision) return;
      if (result.status !== 200 || typeof result.open !== "boolean") throw Error();
      showState(result.open, result.open ? "Les inscriptions sont ouvertes."
        : result.closed ? "Les inscriptions sont terminées." : "Les inscriptions ne sont pas ouvertes.");
    } catch {
      if (!busy && token === revision) showState(false, "Le formulaire est momentanément indisponible.", true);
    }
  }

  function go(next) {
    if (busy || !isOpen || stage === "success") return;
    stage = next;
    tell("");
    render();
    document.getElementById(next === "confirm" ? "hotte-reader-code" : "hotte-reader-email").focus();
  }
  already.addEventListener("click", () => go("confirm"));
  back.addEventListener("click", () => go("register"));

  function bind(form, action, collect) {
    const button = form.querySelector('button[type="submit"]');
    const original = button.textContent;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!isOpen || busy || stage !== (action === "register" ? "register" : "confirm")) return;
      busy = true;
      ++revision;
      button.disabled = true;
      already.disabled = back.disabled = true;
      form.setAttribute("aria-busy", "true");
      button.textContent = action === "register" ? "Demande en cours…" : "Vérification en cours…";
      tell("");
      try {
        const result = await request(action, collect(new FormData(form)));
        if (result.status === 409) {
          showState(false, "Les inscriptions sont fermées.");
        } else if (result.status === 202) {
          if (action === "register") {
            stage = "confirm";
            register.reset();
            tell("Si votre demande est recevable, un code vous sera envoyé. Patientez quelques minutes et vérifiez aussi les courriers indésirables. Si vous êtes déjà inscrit, recherchez le mail contenant votre numéro de participation.");
            render();
            document.getElementById("hotte-reader-code").focus();
          } else {
            stage = "success";
            register.reset();
            confirm.reset();
            tell("");
            render();
            success.focus();
          }
        } else {
          tell(result.status === 400 && action === "confirm"
            ? "Ce code est invalide, expiré ou déjà utilisé. Vérifiez le code reçu. Si vous l’avez déjà validé, recherchez votre numéro de participation dans vos e-mails, y compris les indésirables."
            : result.message ?? "Le formulaire est momentanément indisponible.", "error");
        }
      } catch {
        tell(action === "confirm"
          ? "Nous n’avons pas pu vérifier le résultat de votre demande. Consultez vos e-mails et les indésirables avant de réessayer avec le même code."
          : "Nous n’avons pas pu vérifier le résultat de votre demande. Consultez vos e-mails et les indésirables avant de réessayer.", "error");
      } finally {
        busy = false;
        button.disabled = false;
        already.disabled = back.disabled = false;
        button.textContent = original;
        form.removeAttribute("aria-busy");
      }
    });
  }

  bind(register, "register", (data) => ({
    email: data.get("email"), terms: data.get("terms") ? terms : null, website: data.get("website"),
  }));
  bind(confirm, "confirm", (data) => ({ code: data.get("code") }));
  window.addEventListener("pageshow", refresh);
  window.addEventListener("hashchange", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  render();
  refresh();
})();
