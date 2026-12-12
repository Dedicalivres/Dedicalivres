import { createServer } from "node:http";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { base64url } from "../../supabase/functions/hotte-lecteurs/relay.mjs";

const scope = "https://www.googleapis.com/auth/gmail.send";
const box = "dedicalivres@gmail.com";
const googleToken = "https://oauth2.googleapis.com/token";

async function authorize() {
  const [clientFile, outDir] = process.argv.slice(2);
  if (!clientFile || !outDir) throw Error();
  const client = JSON.parse(await readFile(clientFile, "utf8")).installed;
  if (!client || !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(client.client_id) ||
      !client.client_secret || !client.redirect_uris?.includes("http://localhost")) throw Error();

  // Le dossier doit être privé et neuf ou réservé à cette recette.
  process.umask(0o077);
  const target = resolve(outDir, "gmail-envoi.json");
  const authPage = resolve(outDir, "ouvrir-google.html");
  await mkdir(dirname(target), { mode: 0o700, recursive: true });
  if ((await stat(outDir)).mode & 0o077) throw Error();
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  let callback;
  let received = false;
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    const address = new URL(req.url, callback);
    const code = address.searchParams.get("code");
    if (req.method !== "GET" || address.pathname !== "/retour" || req.headers.host !== new URL(callback).host ||
        received || address.searchParams.get("state") !== state || !code) {
      res.writeHead(400).end("Retour Google non accepté.");
      return;
    }
    received = true;
    try {
      const result = await fetch(googleToken, {
        method: "POST",
        body: new URLSearchParams({
          client_id: client.client_id, client_secret: client.client_secret, code, code_verifier: verifier,
          grant_type: "authorization_code", redirect_uri: callback,
        }),
        redirect: "error", signal: AbortSignal.timeout(10000),
      });
      if (!result.ok) throw Error();
      const tokens = await result.json();
      if (tokens.scope?.trim() !== scope || !tokens.refresh_token) throw Error();
      await writeFile(target, JSON.stringify({
        clientId: client.client_id, clientSecret: client.client_secret, refreshToken: tokens.refresh_token,
      }), { flag: "wx", mode: 0o600 });
      res.end("Autorisation d’envoi Gmail enregistrée localement. Vous pouvez fermer cet onglet.");
      console.log("Autorisation d’envoi enregistrée dans le dossier privé.");
    } catch {
      res.writeHead(500).end("Autorisation non enregistrée. Revenez dans Codex.");
      process.exitCode = 1;
    } finally {
      clearTimeout(expire);
      server.close();
    }
  });
  const expire = setTimeout(() => { server.close(); process.exitCode = 1; }, 10 * 60 * 1000);
  try {
    await new Promise((ok, fail) => server.on("error", fail).listen(0, "127.0.0.1", ok));
    callback = "http://127.0.0.1:" + server.address().port + "/retour";
    const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    google.search = new URLSearchParams({
      client_id: client.client_id, redirect_uri: callback, response_type: "code",
      access_type: "offline", prompt: "consent", login_hint: box, state, scope,
      code_challenge: challenge, code_challenge_method: "S256",
    }).toString();
    // L'écran est ouvert par navigateur. Les adresses de retour et les secrets restent hors du chat.
    const link = google.href.replaceAll("&", "&amp;");
    await writeFile(authPage, `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">
      <title>Autorisation Gmail · La Hotte</title><p><a href="${link}">Autoriser l’envoi dans Google</a></p>`,
    { flag: "wx", mode: 0o600 });
    console.log("Écran officiel prêt dans ouvrir-google.html. Seul l’envoi Gmail est demandé.");
  } catch {
    clearTimeout(expire);
    server.close();
    throw Error();
  }
}

authorize().catch(() => {
  console.error("Autorisation impossible. Vérifiez le client de bureau Hotte et le dossier privé neuf.");
  process.exitCode = 1;
});
