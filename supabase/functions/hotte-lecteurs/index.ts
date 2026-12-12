import { createHandler } from "./handler.mjs";
import { gmailRelay } from "./relay.mjs";

function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw Error("Configuration Hotte manquante");
  return value;
}

const serviceKey = required("SUPABASE_SERVICE_ROLE_KEY");
const rpcUrl = new URL("/rest/v1/rpc/hotte_lecteurs_2026_rpc", required("SUPABASE_URL"));
async function rpc(action: string, data = {}) {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action, data }),
    redirect: "error", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    const code = typeof details.code === "string" && /^[A-Z0-9]{5,10}$/.test(details.code) ? details.code : "UNKNOWN";
    console.error("hotte-rpc", action, response.status, code);
    throw Error("Registre Hotte indisponible");
  }
  return response.json();
}

const mode = required("HOTTE_LECTEURS_MODE");
if (mode !== "recette" && mode !== "public") throw Error("Mode Hotte invalide");
const origin = required("HOTTE_LECTEURS_ORIGIN");
if (mode === "public" && origin !== "https://dedicalivres.fr") throw Error("Origine publique invalide");

const cycle = Deno.env.get("HOTTE_LECTEURS_CYCLE");
const secret = Deno.env.get("HOTTE_LECTEURS_KEY");
const handle = createHandler({
  rpc, origin, cycle, secret,
  relay: cycle === "actif" && secret ? gmailRelay({
    clientId: required("HOTTE_GMAIL_CLIENT_ID"),
    clientSecret: required("HOTTE_GMAIL_CLIENT_SECRET"),
    refreshToken: required("HOTTE_GMAIL_REFRESH_TOKEN"),
  }) : undefined,
  workerKey: required("HOTTE_LECTEURS_WORKER_KEY"),
  recipeKey: mode === "recette" ? required("HOTTE_LECTEURS_RECIPE_KEY") : undefined,
  waitUntil: (promise) => EdgeRuntime.waitUntil(promise),
  scheduledOnly: true,
});


// La vérification à usage unique se fait en base. La clé de signature ne quitte pas Vault.
Deno.serve(async (request) => {
  if (!new URL(request.url).pathname.endsWith("/worker")) return handle(request);
  if (cycle !== "actif" || !secret || request.method !== "POST") return new Response(null, { status: 404 });
  const slot = request.headers.get("x-hotte-slot") ?? "";
  const signature = request.headers.get("x-hotte-signature") ?? "";
  if (!/^[0-9]{7,10}$/.test(slot) || !/^[0-9a-f]{64}$/.test(signature)) return new Response(null, { status: 404 });
  const target = new URL("/rest/v1/rpc/hotte_lecteurs_2026_check_cron", required("SUPABASE_URL"));
  const response = await fetch(target, {
    method: "POST",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ slot_utc: Number(slot), signature }),
    redirect: "error", signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) return new Response(null, { status: 503 });
  if (!await response.json()) return new Response(null, { status: 404 });
  const headers = new Headers(request.headers);
  headers.set("authorization", "Bearer " + required("HOTTE_LECTEURS_WORKER_KEY"));
  return handle(new Request(request, { headers }));
});
