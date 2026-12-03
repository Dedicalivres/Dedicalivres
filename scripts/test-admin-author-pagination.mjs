import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { pathToFileURL } from "node:url";

export async function assertAuthorPagination(v11ContextSource) {
  // Exercise the real read-only cockpit module with an isolated Supabase double.
  // More than 500 profiles catches the old fixed limit and verifies page stitching.
  const authors = Array.from({ length: 620 }, (_, index) => ({
    id: String(620 - index).padStart(4, "0"),
    created_at: "2026-01-01T00:00:00Z",
    ...(index === 0 ? { merged_into: "0001" } : {})
  }));
  const session = {
    access_token: "pagination-fixture",
    user: { id: "local-admin" },
    expires_at: Math.floor(Date.now() / 1000) + 60
  };
  let drift = false;
  const authorOrders = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session } }),
      getUser: async () => ({ data: { user: session.user } })
    },
    from(table) {
      let bounds, head = false, limit;
      const orders = [];
      const query = {
        select(_columns, options = {}) { head = options.head; return query; },
        eq() { return query; },
        order(column) { orders.push(column); return query; },
        range(from, to) { bounds = [from, to]; return query; },
        limit(value) { limit = value; return query; },
        then(resolve, reject) {
          if (table === "authors" && !head) authorOrders.push(orders);
          const base = table === "authors" ? authors : table === "admin_users" ? [{ user_id: session.user.id }] : [];
          const data = head ? null : bounds ? base.slice(bounds[0], bounds[1] + 1) : base.slice(0, limit);
          const count = base.length + (table === "authors" && head && drift ? 1 : 0);
          return Promise.resolve({ data, count, error: null }).then(resolve, reject);
        }
      };
      return query;
    }
  };
  const window = {
    getDedicalivresSupabaseClient: () => client,
    dispatchEvent() {},
    setTimeout(callback, ms) { const timer = setTimeout(callback, ms); timer.unref(); return timer; },
    clearTimeout
  };
  class CustomEvent { constructor(type, options) { this.type = type; this.detail = options.detail; } }
  vm.runInNewContext(v11ContextSource, { window, CustomEvent, console }, { filename: "admin-context.js" });
  const cockpit = window.DEDICALIVRES_ADMIN_CONTEXT;
  assert.equal((await cockpit.restoreSession()).authenticated, true);

  const full = await cockpit.ensureModule("community");
  assert.equal(full.modules.community.status, "ready");
  assert.deepEqual(Array.from(full.community.authors, (row) => row.id), authors.map((row) => row.id),
    "20K.1 : l’ADMIN charge toutes les fiches sans perte ni doublon au-delà de 500");
  assert.equal(full.communityMetrics.authorsTotal, 619, "les fiches fusionnées sont exclues du compteur");
  assert.ok(authorOrders.length > 1, "plus d’une page de fiches a été lue");
  assert.ok(authorOrders.every((columns) => columns.join(",") === "created_at,id"),
    "les fiches de même date sont départagées par leur identifiant");

  drift = true;
  const stale = await cockpit.ensureModule("community", true);
  assert.equal(stale.modules.community.stale, true);
  assert.match(stale.modules.community.error.message, /Communauté modifiée pendant la pagination/);
  assert.deepEqual(Array.from(stale.community.authors, (row) => row.id), authors.map((row) => row.id),
    "un résultat incohérent ne remplace pas le dernier état complet");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await assertAuthorPagination(fs.readFileSync(new URL("../admin-context.js", import.meta.url), "utf8"));
  console.log("PASS : 620 fiches chargées sans perte ni doublon ; si le total change, la dernière liste complète reste affichée.");
}
