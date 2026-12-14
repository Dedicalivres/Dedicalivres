"use strict";
(() => {
  const panel = document.querySelector("#hotte-readers");
  const forms = document.querySelector("#hotte-readers-forms");
  const status = document.querySelector("#hotte-readers-status");
  if (!panel || !forms || !status) return;
  const terms = "hotte-lecteurs-2026-v2";
  const config = window.DEDICALIVRES_CONFIG;
  if (!config?.supabaseUrl) {
    status.textContent = "Formulaire momentanément indisponible. Actualisez la page ou ouvrez le lien dans Safari ou Chrome.";
    return;
  }
  const base = new URL("/functions/v1/hotte-lecteurs/", config.supabaseUrl);
  const closed = "Les inscriptions sont fermées.";
  const readerCta = document.querySelector("[data-hotte-reader-cta]");
  const projectCta = document.querySelector("[data-hotte-project-cta]");
  let isOpen = false;
  let busy = false;
  let confirmed = false;
  // Une vérification lancée avant un envoi ne doit pas écraser sa réponse.
  let revision = 0;
  const checkMail = "Attendez quelques minutes et vérifiez vos indésirables. Si le second e-mail contient un numéro de participation à 8 chiffres, conservez-le. Rien à ressaisir.";
  const refused = "Code refusé. Il peut être incorrect, expiré ou déjà utilisé. " + checkMail +
    " Sinon, vérifiez le code du premier e-mail et sa validité (24 h maximum, avant la clôture). Demandez un nouveau code seulement après expiration.";
  const uncertain = "Impossible de vérifier si votre confirmation a abouti. " + checkMail +
    " Sans second e-mail, réessayez avec le code du premier e-mail une fois la connexion rétablie, avant la clôture.";
  let checking = false;
  const retry = document.getElementById("hotte-readers-retry");

  function showState(open, message, unavailable = false) {
    isOpen = open;
    forms.hidden = !open || confirmed;
    if (readerCta) readerCta.hidden = !open;
    if (projectCta) {
      projectCta.classList.toggle("primary", !open);
      projectCta.classList.toggle("ghost", open);
    }
    if (!confirmed) {
      delete status.dataset.feedback;
      status.textContent = message;
    }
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
      const payload = await response.json();
      return { status: response.status, open: payload.open, closed: payload.closed };
    } finally {
      clearTimeout(timer);
    }
  }

  async function refresh() {
    if (busy || checking) return;
    checking = true;
    const started = revision;
    if (retry) retry.disabled = true;
    try {
      const result = await request("state");
      if (busy || started !== revision) return;
      if (result.status !== 200 || typeof result.open !== "boolean") throw Error();
      if (retry) retry.hidden = true;
      if (result.open && isOpen) return;
      showState(result.open, result.open ? "Les inscriptions sont ouvertes."
        : result.closed ? "Les inscriptions sont terminées." : "Les inscriptions ne sont pas ouvertes.");
    } catch {
      if (!busy && started === revision) {
        showState(false, "Impossible de vérifier l’ouverture des inscriptions. Réessayez. Si le lien a été ouvert dans une application, ouvrez-le dans Safari ou Chrome.", true);
        if (retry) retry.hidden = confirmed;
      }
    } finally {
      checking = false;
      if (retry) retry.disabled = false;
    }
  }

  function feedback(message, success = false) {
    status.textContent = message;
    status.dataset.feedback = success ? "success" : "notice";
    if (!panel.closest("[hidden]")) {
      status.focus({ preventScroll: true });
      const reveal = () => status.scrollIntoView({ block: "center", behavior: "instant" });
      reveal();
      // Au retour arrière, WebKit peut rétablir le défilement après le premier
      // rendu. Recentrer après la mise en page si le message garde le focus.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (document.activeElement === status && !panel.closest("[hidden]")) reveal();
      }));
    }
  }

  function bind(id, action, collect) {
    const form = document.getElementById(id);
    const button = form.querySelector("button");
    const confirming = action === "confirm";
    const failure = confirming ? uncertain :
      "Impossible de vérifier la demande. Vérifiez vos e-mails et vos indésirables avant de réessayer.";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!isOpen || busy || confirmed) return;
      const data = collect(new FormData(form));
      if (confirming && /^\d{8}$/.test(data.code)) {
        feedback("Un numéro à 8 chiffres ne se saisit pas ici. " + checkMail);
        return;
      }
      if (confirming && !/^[A-Za-z0-9_-]{43}$/.test(data.code)) {
        feedback(refused);
        return;
      }
      busy = true;
      revision++;
      button.disabled = true;
      status.textContent = confirming ? "Confirmation en cours…" : "Demande en cours…";
      try {
        const result = await request(action, data);
        if (result.status === 409) {
          showState(false, closed);
          feedback(closed);
        } else if (result.status === 202 && confirming) {
          confirmed = true;
          forms.hidden = true;
          form.reset();
          feedback("Inscription confirmée. Le second e-mail contiendra votre numéro de participation à 8 chiffres, à conserver. Rien à ressaisir. Si le message tarde, vérifiez vos indésirables.", true);
        } else if (result.status === 202) {
          form.reset();
          feedback("Si la demande est recevable, le premier e-mail contient le code à saisir ci-dessous. Attendez quelques minutes et vérifiez vos indésirables. Ce code est valable 24 h maximum, jusqu’à la clôture.");
        } else if (result.status === 400) {
          feedback(confirming ? refused : "Vérifiez votre adresse et l’acceptation du règlement.");
        } else if (result.status === 429) {
          feedback("Réessayez dans quelques minutes. Vérifiez d’abord vos e-mails et vos indésirables.");
        } else {
          feedback(failure);
        }
      } catch {
        feedback(failure);
      } finally {
        busy = false;
        button.disabled = false;
      }
    });
  }

  bind("hotte-readers-register", "register", (data) => ({
    email: data.get("email"), terms: data.get("terms") ? terms : null, website: data.get("website"),
  }));
  bind("hotte-readers-confirm", "confirm", (data) => ({ code: data.get("code").trim() }));
  if (retry) retry.addEventListener("click", refresh);
  window.addEventListener("pageshow", refresh);
  window.addEventListener("hashchange", refresh);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  refresh();
})();
