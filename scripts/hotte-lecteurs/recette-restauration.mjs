import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createHandler, TERMS } from "../../supabase/functions/hotte-lecteurs/handler.mjs";
import { base64url } from "../../supabase/functions/hotte-lecteurs/relay.mjs";

const origin = "https://hotte-restauration.example.test";
const fixtureAddress = "restauration-interne@example.test";
const workerKey = "recette-worker-sans-relais-externe";
const image = "postgres:17-alpine";
const prep = "create role anon; create role authenticated; create role service_role bypassrls;";
const path = fileURLToPath(new URL("../../supabase/migrations/20261211194456_hotte_lecteurs_2026.sql", import.meta.url));

function docker(args, input) {
  return execFileSync("docker", args, { input, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 8 * 1024 * 1024 });
}

function sql(container, text) {
  return docker(["exec", "-i", container, "psql", "-X", "-qAt", "-U", "postgres", "-d", "postgres",
    "-v", "ON_ERROR_STOP=1"], text).toString().trim();
}

function counts(container) {
  return JSON.parse(sql(container, `select jsonb_build_object(
    'readers',(select count(*) from hotte_lecteurs_2026.readers),
    'outbox',(select count(*) from hotte_lecteurs_2026.outbox),
    'confirmed',(select aggregate_confirmed from hotte_lecteurs_2026.control where id)
  );`));
}

function actions(container, cycle, secret) {
  let paused = false;
  const messages = [];
  const calls = [];
  const jobs = [];
  const handle = createHandler({
    origin, workerKey, cycle, secret,
    rpc: async (action, data = {}) => {
      assert(/^[a-z]+$/.test(action));
      calls.push(action);
      const encoded = Buffer.from(JSON.stringify(data)).toString("base64");
      const output = sql(container, `set role service_role;
        select public.hotte_lecteurs_2026_rpc('${action}', convert_from(decode('${encoded}','base64'),'UTF8')::jsonb);`);
      return JSON.parse(output);
    },
    relay: {
      authorize: async () => {
        if (paused) throw Error("Relais simulé momentanément interrompu.");
        return "recette";
      },
      send: async (message) => {
        messages.push(message);
        return "recette-" + messages.length;
      },
    },
    waitUntil: (promise) => jobs.push(promise),
  });
  return { messages, calls, pause: () => { paused = true; }, finish: () => Promise.all(jobs.splice(0)),
    request: (action, data) => handle(new Request(origin + "/" + action, {
      method: data === undefined ? "GET" : "POST",
      body: data === undefined ? undefined : JSON.stringify(data),
      headers: { origin, authorization: "Bearer " + workerKey, "content-type": "application/json" },
    })) };
}

async function start(container) {
  docker(["run", "-d", "--pull", "never", "--network", "none", "--name", container,
    "-e", "POSTGRES_HOST_AUTH_METHOD=trust", image, "postgres", "-c", "listen_addresses="]);
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      sql(container, "select 1;");
      return;
    } catch { await delay(350); }
  }
  throw Error("PostgreSQL local ne démarre pas.");
}

function restore(container, dump) {
  docker(["exec", "-i", container, "pg_restore", "--clean", "--if-exists", "--exit-on-error",
    "-U", "postgres", "-d", "postgres"], dump);
}

async function restoredProcess(container, outside) {
  const values = JSON.parse(await readFile(join(outside, "cycle.json"), "utf8"));
  assert.equal(values.cycle, "purge");
  await assert.rejects(readFile(join(outside, "key"), "utf8"), { code: "ENOENT" });
  assert.deepEqual(counts(container), { readers: 2, outbox: 3, confirmed: null });

  const quarantined = actions(container, values.cycle);
  assert.deepEqual(await (await quarantined.request("state")).json(), { open: false, closed: true });
  assert.equal((await quarantined.request("register", { email: fixtureAddress, terms: TERMS })).status, 409);
  assert.equal((await quarantined.request("confirm", { code: "A".repeat(43) })).status, 409);
  assert.equal((await quarantined.request("worker", {})).status, 404);
  assert.deepEqual(quarantined.calls, []);
  assert.deepEqual(quarantined.messages, []);
  assert.throws(() => sql(container, "set role anon; select email_box from hotte_lecteurs_2026.readers;"),
    /permission denied/);

  const missingKey = actions(container, "actif");
  assert.deepEqual(await (await missingKey.request("state")).json(), { open: false, closed: false });
  assert.equal((await missingKey.request("worker", {})).status, 404);
  assert.deepEqual(missingKey.calls, []);

  // Le contrôle a lieu sur cette copie isolée. La date de clôture est attestée hors sauvegarde.
  const wrongKey = actions(container, "actif", base64url(crypto.getRandomValues(new Uint8Array(32))));
  assert.equal((await wrongKey.request("worker", {})).status, 200);
  assert.deepEqual(wrongKey.messages, []);
  assert.equal(sql(container, "select count(*) from hotte_lecteurs_2026.outbox where state='review';"), "2");

  const date = (value) => {
    assert(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value));
    return "'"+value+"'::timestamptz";
  };
  sql(container,`update hotte_lecteurs_2026.control set enabled=false,
    opens_at=${date(values.opens)}, closes_at=${date(values.closes)},
    last_notice_at=${date(values.lastNotice)}, fulfillment_ended_at=${date(values.fulfillmentEnded)}
    where id;
    set role service_role;
    select public.hotte_lecteurs_2026_rpc('maintain','{}');`);
  assert.deepEqual(counts(container), { readers: 0, outbox: 0, confirmed: 1 });
  assert.equal((await quarantined.request("worker", {})).status, 404);
  console.log("Restauration : deux lignes et trois entrées de file reviennent physiquement dans la copie isolée.");
  console.log("Verrou hors sauvegarde : formulaire fermé, confirmation refusée, worker bloqué, zéro appel au registre.");
  console.log("Clé absente : blocage même avec le mode actif. Clé distincte : aucun des deux messages restaurés ne part.");
  console.log("Assainissement avant remise en service : zéro lecteur, zéro message en base, bilan agrégé seul.");
}

async function master() {
  const suffix = randomUUID().slice(0,8);
  const source = `hotte-restore-source-${suffix}`, clone = `hotte-restore-clone-${suffix}`;
  const created = new Set();
  const outside = await mkdtemp(join(tmpdir(), "hotte-restore-"));
  try {
    for (const container of [source,clone]) {
      await start(container).catch((err) => {
        try { docker(["container", "inspect", container]); created.add(container); } catch {}
        throw err;
      });
      created.add(container);
      sql(container, prep);
    }
    const version = sql(source, "show server_version;");
    sql(source, await readFile(path, "utf8"));
    sql(source, "update hotte_lecteurs_2026.control set enabled=true,opens_at=now()-interval '1 hour',closes_at=now()+interval '1 hour' where id;");
    const key = base64url(crypto.getRandomValues(new Uint8Array(32)));
    await writeFile(join(outside,"key"), key, { mode: 0o600 });
    const main = actions(source,"actif",key);
    assert.equal((await main.request("register",{email:fixtureAddress,terms:TERMS})).status,202);
    await main.finish();
    assert.equal(main.messages.length,1);
    assert.equal(main.messages[0].email,fixtureAddress);
    main.pause();
    assert.equal((await main.request("confirm",{code:main.messages[0].value})).status,202);
    await main.finish();
    sql(source, "update hotte_lecteurs_2026.readers set terms='hotte-lecteurs-2026-v1' where confirmed_at is not null;");
    assert.equal((await main.request("register",{email:"deuxieme-fictive@example.test",terms:TERMS})).status,202);
    await main.finish();
    assert.deepEqual(counts(source), { readers: 2, outbox: 3, confirmed: null });

    const dump = docker(["exec", source, "pg_dump", "--format=custom", "-U", "postgres", "-d", "postgres"]);
    const readableDump = docker(["exec", "-i", clone, "pg_restore", "--data-only", "--file=-"], dump).toString();
    assert(!readableDump.includes(fixtureAddress));
    assert(!readableDump.includes(key));
    restore(clone, dump);
    const negative = actions(clone, "actif", key);
    assert.deepEqual(await (await negative.request("state")).json(), { open: true, closed: false });
    assert.equal((await negative.request("worker",{})).status,200);
    assert.equal(negative.messages.length, 2);
    assert(negative.messages.some((message) => message.email === fixtureAddress));

    const lifecycle = JSON.parse(sql(source, `select jsonb_build_object(
      'cycle','purge',
      'opens',to_char((now()-interval '55 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'closes',to_char((now()-interval '49 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'lastNotice',to_char((now()-interval '47 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'fulfillmentEnded',to_char((now()-interval '31 days') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')); `));
    await writeFile(join(outside,"cycle.json"), JSON.stringify(lifecycle), { mode: 0o600 });
    sql(source, `update hotte_lecteurs_2026.control
      set enabled=false,opens_at=now()-interval '55 days',closes_at=now()-interval '49 days',
          last_notice_at=now()-interval '47 days',fulfillment_ended_at=now()-interval '31 days' where id;
      set role service_role; select public.hotte_lecteurs_2026_rpc('maintain','{}');`);
    assert.deepEqual(counts(source), { readers: 0, outbox: 0, confirmed: 1 });
    await unlink(join(outside,"key"));

    // Restauration à neuf du même fichier, dans un nouveau processus sans accès à l'ancienne clé.
    restore(clone, dump);
    const result = execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--clone", clone, outside], {
      stdio: ["ignore", "pipe", "pipe"], encoding: "utf8",
    });
    console.log("PostgreSQL " + version + " : pg_dump et pg_restore hors réseau, exclusivement sur des fixtures.");
    console.log("Témoin : une copie rouverte avec l'ancienne clé peut relancer deux messages fictifs.");
    console.log(result.trim());
  } finally {
    for (const container of created) docker(["rm", "-f", "-v", container]);
    await rm(outside,{ recursive:true, force:true });
  }
}

if (process.argv[2] === "--clone") {
  await restoredProcess(process.argv[3], process.argv[4]);
} else {
  await master();
}
