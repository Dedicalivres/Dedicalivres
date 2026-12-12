const BOX = "dedicalivres@gmail.com";
const SCOPE = "https://www.googleapis.com/auth/gmail.send";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

export function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function gmailRelay({ clientId, clientSecret, refreshToken }, http = fetch) {
  let cached;
  let refreshing;

  async function refresh() {
    const response = await http(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      redirect: "error", signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw Error("Autorisation Gmail indisponible");
    const result = await response.json();
    if (result.scope?.trim() !== SCOPE || !/^[\w.~+/-]+=*$/.test(result.access_token ?? "") ||
        !(result.expires_in > 60)) throw Error("Autorisation Gmail incompatible");
    cached = { token: result.access_token, until: Date.now() + (result.expires_in - 60) * 1000 };
    return cached.token;
  }

  return {
    async authorize() {
      if (cached?.until > Date.now()) return cached.token;
      refreshing ??= refresh().finally(() => { refreshing = undefined; });
      return refreshing;
    },
    async send({ token, id, kind, email, value, recipe }) {
      if (recipe && email !== BOX) throw Error("Destinataire hors recette");
      const subject = (kind === "code") ? "Votre code de confirmation" : "Votre numero de participation";
      const purpose = kind === "code"
        ? "Copiez ce code dans le formulaire Hotte pour confirmer votre adresse. Il est valable 24 h au maximum, jusqu’à la clôture."
        : "Votre adresse est confirmée. Voici votre numéro de participation à la Hotte de Noël.";
      const body = `${recipe ? "Recette interne Dédicalivres. Inscription fictive.\n\n" : ""}${purpose}\n\n${value}\n`;
      const raw = [
        `From: ${BOX}`, `To: ${email}`, `Reply-To: ${BOX}`,
        `Subject: [HOTTE-LECTEURS]${recipe ? " [RECETTE]" : ""} ${subject}`,
        `Message-ID: <hotte-lecteurs-${id}@dedicalivres.fr>`,
        "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: base64", "",
        btoa(String.fromCharCode(...new TextEncoder().encode(body))).match(/.{1,76}/g).join("\r\n"),
      ].join("\r\n");
      const response = await http(SEND_URL, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw: base64url(new TextEncoder().encode(raw)) }),
      });
      if (response.status === 401) cached = undefined;
      if (!response.ok) throw Error("Envoi Gmail à vérifier");
      const result = await response.json();
      if (!/^[\w-]{1,128}$/.test(result.id ?? "")) throw Error("Envoi Gmail à vérifier");
      return result.id;
    },
  };
}
