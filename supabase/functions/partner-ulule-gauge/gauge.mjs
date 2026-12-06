const TTL = 30 * 60 * 1000;
const allowed = new Set(["https://dedicalivres.fr", "https://www.dedicalivres.fr"]);
const ululeSlug = /^https:\/\/(?:(?:fr|www|en|es|de|it)\.)?ulule\.com\/([a-z0-9_-]{1,120})\/?$/i;
export function gaugePayload(d, slug) {
  if (!d || typeof d.slug !== "string" || d.slug.replace(/-+/g,"-") !== slug.replace(/-+/g,"-") || d.is_online !== true || d.is_cancelled !== false || d.finished !== false || d.visible === false ||
      !Number.isSafeInteger(d.percent) || d.percent < 0 || d.percent > 100000 || !Number.isFinite(d.goal) || d.goal <= 0) return null;
  return { percent: d.percent };
}
export function createGauge({ url, anonKey, allowedClientKeys, network = fetch, now = Date.now }) {
  // Cache only Ulule figures; authorisation is read afresh for every request.
  const cache = new Map(), pending = new Map();
  return async request => {
    const origin = request.headers.get("origin");
    const headers = {"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey",
      "Vary":"Origin","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"};
    if (allowed.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
    const json = (v,status = 200) => Response.json(v,{status,headers});
    if (origin && !allowed.has(origin)) return json(null,403);
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (request.method !== "GET") return json(null,405);
    const params = new URL(request.url).searchParams;
    const id = params.get("id"), revision = params.get("revision");
    if (params.size !== 2 || !/^\d{1,15}$/.test(id ?? "") || !/^\d{1,9}$/.test(revision ?? "")) return json(null,400);
    if (!url || !anonKey) return json(null,503);
    if (!allowedClientKeys?.includes(request.headers.get("apikey"))) return json(null,401);
    try {
      const rowUrl = new URL("/rest/v1/partner_widgets",url);
      for (const [k,v] of Object.entries({select:"id,revision,campaign_url,kind,enabled,voluntary",id:"eq."+id})) rowUrl.searchParams.set(k,v);
      const opts = {redirect:"error",signal:AbortSignal.timeout(3500),cache:"no-store"};
      const response = await network(rowUrl,{...opts,headers:{apikey:anonKey}});
      if (!response.ok) return json(null,503);
      const rows = await response.json();
      const row = Array.isArray(rows) && rows.length === 1 && rows[0];
      if (!row || String(row.id)!==id || String(row.revision)!==revision || row.enabled!==true || row.voluntary!==true || row.kind!=="ulule") return json(null,404);
      const slug = ululeSlug.exec(row.campaign_url)?.[1]?.toLowerCase();
      if (!slug) return json(null,404);
      const key = id + ":" + revision + ":" + slug, hit = cache.get(key);
      if (hit && now() - hit.checked_at < TTL) return json(hit);
      if (!pending.has(key)) {
        const job = (async () => {
          try {
            const answer = await network("https://api.ulule.com/v1/projects/"+slug,{...opts,signal:AbortSignal.timeout(4000),headers:{Accept:"application/json"}});
            const data = answer.ok ? gaugePayload(await answer.json(),slug) : null;
            if (!data) return null;
            if (cache.size >= 64) cache.delete(cache.keys().next().value);
            const value = {...data,id,revision,checked_at:now()};cache.set(key,value);return value;
          } catch { return null; }
        })().finally(() => pending.delete(key));
        pending.set(key,job);
      }
      return json(await pending.get(key));
    } catch { return json(null,503); }
  };
}
