import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const origin = "https://hotte.test";
const api = "https://service.test";
const home = origin + "/hotte-noel/";
const direct = home + "#inscription";

export function parcours({ setup, sql, windowIn, scheduled, source, staticPaths, types,
  browsers, fixture, invoke, workerKey, recipeKey }) {
  test("Bornes de Paris à la milliseconde, horloge SQL simulée", async () => {
    // Seule la source de l'heure change dans la copie en mémoire.
    assert.equal(sql.split("clock_timestamp()").length, 2);
    const db = await setup(undefined, sql.replace("clock_timestamp()", "current_setting('test.instant')::timestamptz"));
    try {
      await db.exec("update hotte_lecteurs_2026.control set enabled = true");
      const env = scheduled(db, origin);
      const handle = env.handlers();
      const tick = time => db.query("select set_config('test.instant', $1, false)", [time]);
      for (const [time, open, closed] of [
        ["2026-12-12T06:59:59.999Z", false, false], ["2026-12-12T07:00:00Z", true, false],
        ["2026-12-24T18:59:59.999Z", true, false], ["2026-12-24T19:00:00Z", false, true],
        ["2026-12-24T19:00:00.001Z", false, true],
      ]) {
        await tick(time);
        assert.deepEqual(await env.rpc("state"), { open, closed });
        assert.equal((await invoke(handle, origin, "register", fixture)).status, open ? 202 : 409);
        if (open) await invoke(handle, origin, "worker", {}, workerKey);
        const code = env.messages.at(-1)?.value ?? "X".repeat(43);
        assert.equal((await invoke(handle, origin, "confirm", { code })).status, open ? 202 : 409);
        if (open) await db.exec("delete from hotte_lecteurs_2026.readers");
      }
      assert.equal((await invoke(handle, "https://autre.test", "state")).status, 403);
    } finally { await db.close(); }
  });

  for (const name of ["chromium", "firefox", "webkit"]) test(name + " · parcours lecteurs isolé", async t => {
    const browser = await browsers[name].launch();
    const db = await setup();
    t.after(async () => { await browser.close(); await db.close(); });
    await windowIn(db, "open");
    t.diagnostic(browser.version());
    for (const scenario of ["direct", "Instagram", "Facebook", "réponse perdue", "expiration", "numéro saisi", "indisponibilité"]) {
      await t.test(scenario, async () => {
        await db.exec("delete from hotte_lecteurs_2026.readers");
        const env = scheduled(db, origin);
        const handle = env.handlers();
        const worker = async () => assert.equal((await invoke(handle, origin, "worker", {}, workerKey)).status, 200);
        const width = scenario === "direct" ? 1440 : 390;
        const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: "block" });
        page.setDefaultTimeout(5000);
        const forms = page.locator("#hotte-readers-forms");
        const status = page.locator("#hotte-readers-status");
        const input = page.locator("#hotte-reader-code");
        const submit = page.locator("#hotte-readers-confirm button");
        const retry = page.locator("#hotte-readers-retry");
        const posts = [];
        let fault = scenario === "indisponibilité" ? 403 : 0;
        let lost = scenario === "réponse perdue";
        // Toutes les requêtes se terminent ici. Seule la clé fictive de recette est ajoutée.
        await page.route("**/*", async route => {
          const req = route.request();
          const url = new URL(req.url());
          if (url.origin === api) {
            const action = url.pathname.split("/").pop();
            if (action === "state" && fault) return route.fulfill({ status: fault, json: {} });
            if (action === "state" && scenario === "Facebook") await delay(350);
            const headers = { ...req.headers(), authorization: "Bearer " + recipeKey };
            const response = await handle(new Request(url, { method: req.method(), headers, body: req.postData() }));
            if (req.method() === "POST") posts.push([action, response.status]);
            if (action === "confirm" && lost && response.status === 202) {
              lost = false;
              return route.abort("connectionreset");
            }
            return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
              body: Buffer.from(await response.arrayBuffer()) });
          }
          if (url.origin !== origin) return route.abort();
          if (url.pathname === "/config.js") return route.fulfill({ contentType: types.js,
            body: 'window.DEDICALIVRES_CONFIG = {supabaseUrl:"' + api + '"};' });
          const file = staticPaths.get(url.pathname);
          if (!file || /author-intake\.js|catalogue\.js/.test(file)) return route.abort();
          return route.fulfill({ contentType: types[file.split(".").at(-1)] + "; charset=utf-8",
            body: await readFile(new URL(file, source)) });
        });
        const send = async (button, double = false) => {
          const n = posts.length;
          if (double) await button.dblclick();
          else await button.click();
          await page.waitForFunction(() => !document.querySelector("#hotte-readers-forms button:disabled"));
          assert.equal(posts.length, n + 1);
          return posts.at(-1)[1];
        };
        const register = async () => {
          await page.locator("#hotte-reader-email").fill(fixture.email);
          await page.locator('[name="terms"]').check();
          assert.equal(await send(page.locator("#hotte-readers-register button"), true), 202);
        };
        try {
          if (scenario === "Instagram" || scenario === "Facebook") {
            const ig = scenario === "Instagram";
            await page.goto(home + (ig ? "?igsh=test#inscription" : "?fbclid=test"),
              { referer: ig ? "https://l.instagram.com/" : "https://l.facebook.com/" });
            if (!ig) await page.locator("[data-hotte-reader-cta]").click();
          } else await page.goto(direct);
          if (fault) {
            await retry.waitFor();
            assert.match(await status.innerText(), /Impossible/);
            assert.doesNotMatch(await page.locator("[data-hotte-reader-state]").first().textContent(), /fermées/);
            fault = 503;
            await retry.click();
            await page.waitForFunction(() => !document.querySelector("#hotte-readers-retry").disabled);
            assert(await forms.isHidden());
            fault = 0;
            await retry.click();
            await forms.waitFor();
            await page.context().setOffline(true);
            // Les routes interceptées peuvent ignorer setOffline, forcer aussi l'échec réseau.
            await page.route("**/state", route => route.abort("internetdisconnected"));
            await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
            await retry.waitFor();
            await page.context().setOffline(false);
            await page.unroute("**/state");
            await retry.click();
            await forms.waitFor();
            return;
          }
          await forms.waitFor();
          if (scenario === "numéro saisi") {
            await input.fill("0".repeat(8));
            await submit.click();
            await page.waitForFunction(() => !document.querySelector("#hotte-readers-confirm button").disabled);
            assert.equal(posts.length, 0);
            assert.match(await status.innerText(), /8 chiffres.*rien à ressaisir/i);
            return;
          }
          await register();
          assert.equal(env.messages.length, 0);
          const first = await status.innerText();
          await worker();
          const code = env.messages[0].value;
          if (scenario === "expiration") {
            await input.fill("Z".repeat(43));
            assert.equal(await send(submit), 400);
            const wrong = await status.innerText();
            await db.exec("update hotte_lecteurs_2026.readers set code_expires_at = now() - interval '1 second'");
            await input.fill(code);
            assert.equal(await send(submit), 400);
            assert.equal(await status.innerText(), wrong);
            assert.match(wrong, /expiré.*déjà utilisé.*indésirables/i);
            assert.equal(env.messages.length, 1);
            return;
          }
          if (scenario === "Facebook") {
            await page.reload();
            await forms.waitFor();
            await page.locator('.main-nav a[href="#accueil"]').click();
            await page.goBack();
            await forms.waitFor();
          }
          if (scenario === "Instagram") {
            // Insertion en un bloc par le moteur, sans utiliser le presse-papiers du Mac.
            await input.focus();
            await page.keyboard.insertText(" " + code + " ");
            assert.ok((await input.inputValue()).trim() === code, "Collage complet");
          } else if (scenario === "direct") await input.pressSequentially(code);
          else await input.fill(code);
          assert.equal(await send(submit, scenario === "direct"), 202);
          const result = await status.innerText();
          assert.equal(env.messages.length, 1);
          await worker();
          await worker();
          assert.deepEqual(env.messages.map(m => m.kind), ["code", "number"]);
          const rows = (await db.query("select number from hotte_lecteurs_2026.readers")).rows;
          assert.equal(rows.length, 1);
          assert.ok(/^\d{8}$/.test(rows[0].number) && rows[0].number === env.messages[1].value);
          assert.ok(!result.includes(code) && !result.includes(rows[0].number));
          if (scenario === "réponse perdue") {
            assert.doesNotMatch(result, /inscription confirmée/i);
            await input.fill(code);
            assert.equal(await send(submit), 400);
            const refused = await status.innerText();
            await register();
            await worker();
            assert.equal(env.messages.length, 2);
            assert.match(result, /impossible.*vérifier.*indésirables/i);
            assert.match(refused, /déjà utilisé.*indésirables/i);
            assert.equal((await db.query("select count(number)::int as n from hotte_lecteurs_2026.readers")).rows[0].n, 1);
          } else {
            assert.match(result, /inscription confirmée.*8 chiffres.*conserver.*rien à ressaisir/i);
            assert.ok(await forms.isHidden());
            // Vérifier la position stabilisée après le masquage et le retour arrière.
            await page.evaluate(() => new Promise(resolve =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
            await page.waitForFunction(() => {
              const el = document.getElementById("hotte-readers-status");
              const rect = el.getBoundingClientRect();
              return document.activeElement === el && rect.top >= document.querySelector(".site-header").getBoundingClientRect().bottom
                && rect.bottom <= document.querySelector(".holiday-wishes").getBoundingClientRect().top;
            });
            // Le retour arrière peut encore avoir un GET en cours. Laisser finir
            // sa réponse obsolète avant de déclencher une nouvelle vérification.
            await page.waitForFunction(() => !document.getElementById("hotte-readers-retry").disabled);
            assert.equal(await status.innerText(), result);
            fault = 503;
            await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
            await page.waitForFunction(() => document.querySelector("[data-hotte-reader-state]").textContent.includes("indisponibles"));
            assert(await retry.isHidden());
            assert.equal(await status.innerText(), result);
            fault = 0;
            await page.reload();
            await forms.waitFor();
            assert.doesNotMatch(await status.innerText(), /inscription confirmée/i);
            assert.match(await forms.innerText(), /second e-mail.*8 chiffres.*rien à ressaisir/i);
            assert.equal(posts.length, 2);
            assert.match(first, /premier e-mail.*code.*indésirables/i);
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          }
        } finally { await page.close(); }
      });
    }
  });
}
