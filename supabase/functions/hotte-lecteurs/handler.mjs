import { base64url } from "./relay.mjs";

export const TERMS = "hotte-lecteurs-2026-v2";
const CODE = /^[A-Za-z0-9_-]{43}$/;
const EMAIL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function decode(value) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (byte) => byte.charCodeAt(0));
}

async function makeCrypto(secret) {
  const material = decode(secret);
  if (material.length !== 32) throw Error("Secret Hotte indisponible");
  const base = await crypto.subtle.importKey("raw", material, "HKDF", false, ["deriveKey"]);
  const derive = (info, algorithm, usage) => crypto.subtle.deriveKey({
    name: "HKDF", hash: "SHA-256", salt: encoder.encode("hotte-lecteurs-2026"), info: encoder.encode(info),
  }, base, algorithm, false, usage);
  const mac = await derive("index", { name: "HMAC", hash: "SHA-256" }, ["sign"]);
  const box = await derive("registre", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]);
  return {
    async hash(value) {
      return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", mac, encoder.encode(value))));
    },
    async seal(value, context) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt({
        name: "AES-GCM", iv, additionalData: encoder.encode(context),
      }, box, encoder.encode(value));
      return base64url(iv) + "." + base64url(new Uint8Array(encrypted));
    },
    async open(sealed, context) {
      const [iv, encrypted] = sealed.split(".");
      return decoder.decode(await crypto.subtle.decrypt({
        name: "AES-GCM", iv: decode(iv), additionalData: encoder.encode(context),
      }, box, decode(encrypted)));
    },
  };
}

async function readJson(request) {
  const stream = request.body?.getReader();
  if (!stream || request.headers.get("content-type")?.split(";")[0] !== "application/json") return null;
  let buf = "";
  let size = 0;
  const reader = new TextDecoder();
  while (true) {
    const { value, done } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2048) {
      await stream.cancel();
      return null;
    }
    buf += reader.decode(value, { stream: true });
  }
  try {
    const parsed = JSON.parse(buf + reader.decode());
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function createHandler({ rpc, relay, secret, origin, workerKey, recipeKey, waitUntil, cycle, scheduledOnly = false }) {
  const recipe = Boolean(recipeKey);
  const active = cycle === "actif" && /^[A-Za-z0-9_-]{43}$/.test(secret ?? "");
  const box = active ? makeCrypto(secret) : null;
  const reply = (status, data, cors = true) => new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      ...(cors ? {
        "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "content-type, authorization", Vary: "Origin",
      } : {}),
    },
  });

  async function drain(limit) {
    if (!await rpc("pending")) return;
    // Un échec OAuth laisse les messages en attente. Un envoi ambigu exige une revue.
    const token = await relay.authorize();
    const keys = await box;
    for (let count = 0; count < limit; count += 1) {
      const job = await rpc("claim");
      if (!job) return;
      let id;
      try {
        const input = {
          token, id: job.id, recipe, kind: job.kind,
          email: await keys.open(job.email_box, "email"),
          value: job.kind === "code" ? await keys.open(job.code_box, "code") : job.number,
        };
        id = await relay.send(input);
      } catch {
        // Les données des messages et les erreurs distantes ne vont pas dans les logs.
      }
      await rpc("settle", { id: job.id, provider_id: id ?? null });
    }
  }

  return async (request) => {
    const url = new URL(request.url);
    const action = url.pathname.split("/").at(-1);
    if (url.search) return reply(404, {}, false);
    try {
      if (request.method === "POST" && action === "worker") {
        if (!active || !workerKey || request.headers.get("authorization") !== `Bearer ${workerKey}`) return reply(404, {}, false);
        await rpc("maintain");
        await drain(5);
        return reply(200, { ok: true }, false);
      }
      if (request.headers.get("origin") !== origin) return reply(403, {}, false);
      if (request.method === "OPTIONS") return reply(204, null);
      // Le lien de recette n'ouvre pas le service aux lecteurs.
      if (recipe && request.headers.get("authorization") !== `Bearer ${recipeKey}`) return reply(403, {});
      if (request.method === "GET" && action === "state") {
        return reply(200, active ? await rpc("state") : { open: false, closed: cycle === "purge" });
      }
      if (request.method !== "POST" || !["register", "confirm"].includes(action)) return reply(404, {});
      if (!active || !(await rpc("state")).open) return reply(409, { message: "Les inscriptions sont fermées." });
      const data = await readJson(request);
      if (!data) return reply(400, { message: "Demande invalide." });
      const keys = await box;
      let result;
      if (action === "register") {
        const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
        if (email.length > 254 || email.indexOf("@") > 64 || !EMAIL.test(email) || data.terms !== TERMS ||
            (recipe && email !== "lecteur@example.invalid") || (!recipe && email.endsWith(".invalid"))) {
          return reply(400, { message: "Vérifiez l’adresse et l’acceptation du règlement." });
        }
        if (data.website) return reply(202, { message: "Si la demande est recevable, vous recevrez un code." });
        const code = base64url(crypto.getRandomValues(new Uint8Array(32)));
        result = await rpc("register", {
          email_hash: await keys.hash("email:" + email),
          email_box: await keys.seal(recipe ? "dedicalivres@gmail.com" : email, "email"),
          terms: data.terms, code_hash: await keys.hash("code:" + code), code_box: await keys.seal(code, "code"),
        });
      } else {
        const code = typeof data.code === "string" ? data.code.trim() : "";
        if (!CODE.test(code)) return reply(400, { message: "Code invalide, expiré ou déjà utilisé." });
        result = await rpc("confirm", { code_hash: await keys.hash("code:" + code) });
      }
      if (result === "closed") return reply(409, { message: "Les inscriptions sont fermées." });
      if (result === "limited") return reply(429, { message: "Réessayez dans quelques minutes." });
      if (result !== "accepted") return reply(400, { message: "Code invalide, expiré ou déjà utilisé." });
      if (!scheduledOnly) waitUntil(drain(2).catch(() => {}));
      return reply(202, { message: action === "register" ? "Si la demande est recevable, vous recevrez un code."
        : "Adresse confirmée. Votre numéro sera envoyé par e-mail." });
    } catch {
      return reply(503, { message: "Service momentanément indisponible." });
    }
  };
}
