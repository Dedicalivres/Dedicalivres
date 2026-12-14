import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parcours } from "./parcours.mjs";
import { test } from "node:test";
import { createHandler, TERMS } from "../../supabase/functions/hotte-lecteurs/handler.mjs";
import { base64url, gmailRelay } from "../../supabase/functions/hotte-lecteurs/relay.mjs";

const source = new URL("../../", import.meta.url);
const dependencies = createRequire(resolve(process.env.HOTTE_RECETTE_DEPS ?? ".", "package.json"));
const { PGlite } = dependencies("@electric-sql/pglite");
const { chromium } = dependencies("playwright");
const sql = await readFile(new URL("supabase/migrations/20261211194456_hotte_lecteurs_2026.sql", source), "utf8");
const preview = process.argv.includes("--apercu");
const fixture = { email: "lecteur@example.invalid", terms: TERMS };
const scope = "https://www.googleapis.com/auth/gmail.send";
const recipeKey = "recette-locale-sans-autorisation-reelle";
const workerKey = "worker-local-sans-autorisation-reelle";
const relayOptions = { clientId: "fake-client", clientSecret: "fake-secret", refreshToken: "fake-refresh" };

async function setup(dir, migration = sql) {
  const db = new PGlite(dir);
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(migration);
  return db;
}

function environment(db, origin, realGmail, scheduledOnly = false) {
  const messages = [];
  const background = [];
  const secret = base64url(new Uint8Array(32).fill(17));
  let tokens = 0;
  let failed = false;

  async function rpc(action, data = {}) {
    return db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      const result = await tx.query("select public.hotte_lecteurs_2026_rpc($1, $2) as value", [action, data]);
      return result.rows[0].value;
    });
  }

  function handlers() {
    const relay = realGmail ? gmailRelay(realGmail) : gmailRelay(relayOptions, async (url, options) => {
      if (url === "https://oauth2.googleapis.com/token") {
        assert.equal(options.body.get("grant_type"), "refresh_token");
        assert.equal(options.body.get("refresh_token"), relayOptions.refreshToken);
        tokens += 1;
        return Response.json({ access_token: "mock-123", expires_in: 3600, scope });
      }
      assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
      assert.equal(options.headers.Authorization, "Bearer mock-123");
      const raw = Buffer.from(JSON.parse(options.body).raw, "base64url").toString("utf8");
      const [headers, b64] = raw.split("\r\n\r\n");
      const content = Buffer.from(b64, "base64").toString("utf8");
      assert.match(headers, /From: dedicalivres@gmail\.com\r\nTo: dedicalivres@gmail\.com\r\nReply-To: dedicalivres@gmail\.com/);
      assert.match(headers, /Subject: \[HOTTE-LECTEURS\] \[RECETTE\]/);
      messages.push({ kind: headers.includes("Votre code") ? "code" : "number", value: content.trim().split("\n").at(-1) });
      if (failed) throw Error("Acceptation ambiguë de recette");
      return Response.json({ id: "fake-" + messages.length });
    });
    return createHandler({ rpc, relay, secret, origin, recipeKey, workerKey, scheduledOnly, cycle: "actif",
      waitUntil: (promise) => background.push(promise) });
  }

  return { messages, rpc, handlers, get tokens() { return tokens; }, fail: () => { failed = true; },
    finish: async () => { while (background.length) await Promise.all(background.splice(0)); } };
}

async function windowIn(db, state) {
  const [start, end] = {
    before: ["1 hour", "2 hours"], open: ["-1 hour", "1 hour"], after: ["-2 hours", "-1 hour"],
  }[state];
  await db.query("update hotte_lecteurs_2026.control set enabled = true, opens_at = now() + $1::interval, closes_at = now() + $2::interval", [start, end]);
}

function invoke(handle, origin, action, body, key = recipeKey) {
  return handle(new Request(origin + "/functions/v1/hotte-lecteurs/" + action, {
    method: body === undefined ? "GET" : "POST",
    headers: { origin, authorization: "Bearer " + key, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

if (!preview) test("PostgreSQL : droits, heure, double soumission et reprise après redémarrage", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hotte-registre-"));
  let db = await setup(dir);
  const origin = "http://127.0.0.1:8790";
  try {
    assert.deepEqual((await db.query("select opens_at::text as start, closes_at::text as finish from hotte_lecteurs_2026.control")).rows,
      [{ start: "2026-12-12 07:00:00+00", finish: "2026-12-24 19:00:00+00" }]);
    await assert.rejects(db.exec("set role anon; select * from hotte_lecteurs_2026.readers;"), /permission denied/);
    await assert.rejects(db.exec("set role anon; select public.hotte_lecteurs_2026_rpc('state', '{}');"), /permission denied/);
    await db.exec("reset role");
    let env = environment(db, origin);
    let handle = env.handlers();
    await windowIn(db, "before");
    assert.equal((await invoke(handle, origin, "register", fixture)).status, 409);
    assert.equal((await invoke(handle, origin, "confirm", { code: "A".repeat(43) })).status, 409);
    await windowIn(db, "open");
    assert.equal((await invoke(handle, origin, "register", fixture, "incorrect")).status, 403);
    assert.equal((await invoke(handle, origin, "register", { ...fixture, email: "autre@example.invalid" })).status, 400);
    const requests = await Promise.all(Array.from({ length: 5 }, () => invoke(handle, origin, "register", fixture)));
    assert(requests.every((res) => res.status === 202));
    await env.finish();
    const [code] = env.messages;
    assert.equal(env.messages.length, 1);
    assert.equal(env.tokens, 1);
    assert.match(code.value, /^[a-zA-Z0-9_-]{43}$/);
    const [{ email_box, email_hash, code_hash }] = (await db.query("select * from hotte_lecteurs_2026.readers")).rows;
    assert(!JSON.stringify({ email_box, email_hash, code_hash }).includes(code.value));
    assert(!email_box.includes("@"));
    await db.close();
    db = new PGlite(dir);
    env = environment(db, origin);
    handle = env.handlers();
    const checks = await Promise.all(Array.from({ length: 5 }, () => invoke(handle, origin, "confirm", { code: code.value })));
    assert.deepEqual(checks.map((res) => res.status).sort(), [202, 400, 400, 400, 400]);
    await env.finish();
    assert.equal(env.messages.length, 1);
    assert.equal(env.messages[0].kind, "number");
    assert.match(env.messages[0].value, /^\d{8}$/);
    const [{ number }] = (await db.query("select number from hotte_lecteurs_2026.readers")).rows;
    assert.equal(env.messages[0].value, number);
    await windowIn(db, "after");
    assert.equal((await invoke(handle, origin, "register", fixture)).status, 409);
    assert.equal((await invoke(handle, origin, "confirm", { code: code.value })).status, 409);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

if (!preview) test("PostgreSQL : expiration, limites, envoi ambigu et purge", async () => {
  const db = await setup();
  const origin = "http://127.0.0.1:8790";
  const env = environment(db, origin);
  const handle = env.handlers();
  try {
    await windowIn(db, "open");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      assert.equal((await invoke(handle, origin, "register", fixture)).status, 202);
      await env.finish();
      const last = env.messages.at(-1);
      await db.exec("update hotte_lecteurs_2026.readers set code_expires_at = now() - interval '1 second';");
      assert.equal((await invoke(handle, origin, "confirm", { code: last.value })).status, 400);
    }
    await invoke(handle, origin, "register", fixture);
    await env.finish();
    assert.equal(env.messages.length, 3);

    await db.exec("delete from hotte_lecteurs_2026.readers");
    await db.exec(`insert into hotte_lecteurs_2026.readers(email_hash,email_box,terms,code_expires_at)
      select n::text,'fictif','hotte-lecteurs-2026-v1',now() + interval '1 hour' from generate_series(1,30) n;
      insert into hotte_lecteurs_2026.outbox(email_hash,kind,created_at,state)
      select email_hash,'code',now(),'expired' from hotte_lecteurs_2026.readers;`);
    assert.equal((await invoke(handle, origin, "register", fixture)).status, 429);
    await db.exec("delete from hotte_lecteurs_2026.readers");
    env.fail();
    await invoke(handle, origin, "register", fixture);
    await env.finish();
    const [{ state, sealed_code }] = (await db.query("select state, sealed_code from hotte_lecteurs_2026.outbox")).rows;
    assert.equal(state, "review");
    assert.equal(sealed_code, null);
    const restarted = env.handlers();
    await invoke(restarted, origin, "worker", {}, workerKey);
    assert.equal(env.messages.length, 4);
    await db.exec(`update hotte_lecteurs_2026.control set opens_at=now()-interval '61 days', closes_at=now()-interval '48 days',
      last_notice_at=now()-interval '47 days', fulfillment_ended_at=now()-interval '29 days';`);
    await invoke(restarted, origin, "worker", {}, workerKey);
    assert.equal((await db.query("select count(*)::int as n from hotte_lecteurs_2026.readers")).rows[0].n, 1);
    await db.exec("update hotte_lecteurs_2026.control set fulfillment_ended_at=now()-interval '31 days';");
    await invoke(restarted, origin, "worker", {}, workerKey);
    assert.equal((await db.query("select count(*)::int as n from hotte_lecteurs_2026.readers")).rows[0].n, 0);
    assert.equal((await db.query("select count(*)::int as n from hotte_lecteurs_2026.outbox")).rows[0].n, 0);
  } finally {
    await db.close();
  }
});

const staticPaths = new Map([
  ["/hotte-noel/", "hotte-noel/index.html"], ["/hotte-noel/lecteurs.css", "hotte-noel/lecteurs.css"],
  ["/hotte-noel/lecteurs.js", "hotte-noel/lecteurs.js"], ["/hotte-noel/reglement.html", "hotte-noel/reglement.html"],
  ["/hotte-noel/notice.html", "hotte-noel/notice.html"], ["/hotte-noel/catalogue.js", "hotte-noel/catalogue.js"],
  ["/hotte-noel/catalogue.css", "hotte-noel/catalogue.css"], ["/hotte-noel/author-intake.js", "hotte-noel/author-intake.js"],
  ["/hotte-noel/author-intake.css", "hotte-noel/author-intake.css"], ["/confidentialite.html", "confidentialite.html"],
]);
const types = { html: "text/html", css: "text/css", js: "application/javascript" };

async function serveRecipe(db, port = 0, realGmail) {
  let origin;
  let env;
  let handle;
  const server = createServer(async (req, res) => {
    try {
      if (!origin || req.headers.host !== new URL(origin).host ||
          req.headers.origin && req.headers.origin !== origin) {
        res.writeHead(403).end();
        return;
      }
      const path = new URL(req.url, origin).pathname;
      if (path === "/config.js") {
        // La vitrine est copiée, et ses intégrations de production ne sont pas contactées.
        res.writeHead(200, { "Content-Type": "application/javascript" })
          .end("window.DEDICALIVRES_CONFIG = { supabaseUrl: location.origin };");
        return;
      }
      if (!realGmail && path === "/boite-fictive" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" })
          .end(JSON.stringify(env.messages));
        return;
      }
      if (/^\/functions\/v1\/hotte-lecteurs\/(state|register|confirm)$/.test(path)) {
        const response = await handle(new Request(origin + path, {
          method: req.method,
          headers: { origin, authorization: "Bearer " + recipeKey, "content-type": "application/json" },
          ...(req.method === "GET" ? {} : { body: req, duplex: "half" }),
        }));
        res.writeHead(response.status, Object.fromEntries(response.headers))
          .end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      if (req.method !== "GET" || !staticPaths.has(path)) {
        res.writeHead(404).end();
        return;
      }
      const filename = staticPaths.get(path);
      res.writeHead(200, { "Content-Type": types[filename.split(".").at(-1)] + "; charset=utf-8",
        "Content-Security-Policy": "connect-src 'self'; img-src 'self' data:; frame-src 'none'; form-action 'self'" })
        .end(await readFile(new URL(filename, source)));
    } catch {
      res.writeHead(503).end();
    }
  });
  await new Promise((ok, fail) => server.on("error", fail).listen(port, "127.0.0.1", ok));
  origin = "http://127.0.0.1:" + server.address().port;
  env = environment(db, origin, realGmail);
  handle = env.handlers();
  return { server, origin, env };
}

if (!preview) parcours({
  setup, sql, windowIn, source, staticPaths, types, fixture, invoke, workerKey,
  browsers: dependencies("playwright"),
  scheduled: (db, origin) => environment(db, origin, undefined, true),
  recipeKey,
});

if (!preview) for (const width of [390, 1440]) {
  test(`Chromium ${width} px : avant, pendant, après, documents et onglet resté ouvert`, async () => {
    const db = await setup();
    const { server, env, origin } = await serveRecipe(db);
    const browser = await chromium.launch({ executablePath: process.env.HOTTE_CHROME, args: ["--no-sandbox"] });
    try {
      const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width === 390, hasTouch: width === 390 });
      await page.route("**/*", (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
      const status = page.locator("#hotte-readers-status");
      const forms = page.locator("#hotte-readers-forms");
      await windowIn(db, "before");
      const before = page.waitForResponse((response) => response.url().endsWith("/state"));
      await page.goto(origin + "/hotte-noel/#inscription");
      assert.equal((await (await before).json()).open, false);
      await status.waitFor();
      assert(await forms.isHidden());
      await page.getByRole("link", { name: "Règlement", exact: true }).click();
      await page.getByRole("heading", { name: "Règlement de la Hotte de Noël 2026" }).waitFor();
      assert.match(await page.locator("main").innerText(), /15 ouvrages numériques et 25 exemplaires/);
      await page.getByRole("link", { name: "Consulter la notice de confidentialité" }).click();
      await page.getByRole("heading", { name: "Confidentialité des inscriptions à la Hotte" }).waitFor();
      assert.match(await page.locator("main").innerText(), /30 jours après la fin des remises et des réclamations/);
      await windowIn(db, "open");
      await page.getByRole("link", { name: "Retour aux inscriptions" }).click();
      await forms.waitFor();
      await page.getByLabel("Votre adresse e-mail").fill(fixture.email);
      await page.getByLabel("J’accepte le règlement de la Hotte.").check();
      const codeResponse = page.waitForResponse((response) => response.url().endsWith("/register"));
      await page.getByRole("button", { name: "Demander un code" }).click();
      assert.equal((await codeResponse).status(), 202);
      await env.finish();
      assert.equal(env.messages.length, 1);
      const code = env.messages[0].value;
      await page.getByLabel("Le code reçu par e-mail").fill(code);
      const numberResponse = page.waitForResponse((response) => response.url().endsWith("/confirm"));
      await page.getByRole("button", { name: "Confirmer mon adresse" }).click();
      assert.equal((await numberResponse).status(), 202);
      await env.finish();
      assert.equal(env.messages.length, 2);
      assert.match(env.messages[1].value, /^\d{8}$/);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      // Repartir avec une page ouverte pour tester un formulaire devenu périmé.
      await page.reload();
      await forms.waitFor();
      await windowIn(db, "after");
      await page.getByLabel("Votre adresse e-mail").fill(fixture.email);
      await page.getByLabel("J’accepte le règlement de la Hotte.").check();
      const staleResponse = page.waitForResponse((response) => response.url().endsWith("/register"));
      await page.getByRole("button", { name: "Demander un code" }).click();
      assert.equal((await staleResponse).status(), 409);
      await forms.waitFor({ state: "hidden" });
      await page.reload();
      await page.getByText("Les inscriptions sont terminées.").waitFor();
      assert.equal(env.messages.length, 2);
    } finally {
      await browser.close();
      await new Promise((done) => server.close(done));
      await db.close();
    }
  });
}


if (preview) {
  const credentialPath = process.env.HOTTE_RECETTE_GMAIL_FILE;
  const realGmail = credentialPath ? JSON.parse(await readFile(credentialPath, "utf8")) : undefined;
  if (realGmail) {
    await gmailRelay(realGmail).authorize();
  }
  const db = await setup();
  // L'horloge de la machine décide. Seules les bornes, dans cette base locale fictive, sont décalées.
  await windowIn(db, "open");
  const { server, origin } = await serveRecipe(db, Number(process.env.HOTTE_RECETTE_PORT ?? 8790), realGmail);
  console.log(origin + "/hotte-noel/#inscription");
  console.log("Adresse fictive à saisir : " + fixture.email);
  console.log(realGmail ? "Gmail réel : un seul destinataire interne." : "Boîte fictive : " + origin + "/boite-fictive");
  process.on("SIGINT", () => server.close(async () => { await db.close(); }));
}
