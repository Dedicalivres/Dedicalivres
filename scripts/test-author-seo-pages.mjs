import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { authorIndexUrl, classifyEvents, eventCanonicalHref, fetchPublicAuthorCatalog, renderAuthorIndexPage, renderAuthorStaticPage, seoDescription } from "./author-static-page.mjs";

const baseHtml = fs.readFileSync("author.html", "utf8");
const author = {
  id: "published-1",
  pseudo: "Aline Exemple",
  slug: "aline-exemple",
  bio: "Aline Exemple écrit des romans et participe à des rencontres littéraires.",
  avatar_url: "https://images.example/aline.jpg",
  location: "Bretagne, France",
  website: "https://aline.example",
  shop_url: "https://shop.example/aline",
  profile_type: "author",
  validated: true,
  published: true,
  merged_into: null
};
const dominique = { ...author, id: "b2b51db5-14a8-45ba-95df-9cef84597281", slug: "dominique-jallon", pseudo: "Dominique JALLON" };
const dominiquePage = renderAuthorStaticPage({ baseHtml, author: dominique, events: [], generatedAt: "2026-12-29" });
assert.ok(dominiquePage.html.includes('class="author-kicker">Auteure</p>'));
assert.ok(!dominiquePage.html.includes("Autrices et auteurs"));
assert.ok(renderAuthorStaticPage({ baseHtml, author: { ...dominique, id: "different" }, events: [], generatedAt: "2026-12-29" }).html.includes('class="author-kicker">Autrice ou auteur</p>'));
const norbert = {
  ...author,
  slug: "norbert-lafond-kempf",
  avatar_url: "https://pub-45a59368068e48578d3b1a1bb519c543.r2.dev/author-portraits/2026/10/1793005416066-75952d3e-4c45-4607-88b8-dd63664e05f3.jpg"
};
const suppliedPortrait = "https://dedicalivres.fr/images/author-portraits/norbert-lafond-kempf.png";
for (const fixture of [norbert, { ...norbert, avatar_url: "https://images.example/new.jpg" }]) {
  const expected = fixture === norbert ? suppliedPortrait : fixture.avatar_url;
  const profile = renderAuthorStaticPage({ baseHtml, author: fixture, events: [], generatedAt: "2026-12-03T00:00:00Z" });
  assert.ok(profile.html.includes(`class="author-avatar" src="${expected}"`));
  assert.ok(profile.html.includes(`property="og:image" content="${expected}"`));
  assert.ok(renderAuthorIndexPage({ baseHtml, authors: [fixture] }).html.includes(`class="card-image" src="${expected}"`));
}

const event = (id, start_date, end_date = start_date) => ({
  id, title: `Événement ${id}`, city: "Rennes", region: "Bretagne", country_code: "FR",
  start_date, end_date, type: "Dédicace", image_url: "", validated: true, rejected: false
});
assert.equal(
  eventCanonicalHref({ id: "54f89147-8cd4-4abc-b883-cca26c5e31a2" }),
  "/evenement/katell-poquet-quimper-54f89147-8cd4-4abc-b883-cca26c5e31a2.html"
);
assert.equal(
  eventCanonicalHref({ id: "unknown-event" }),
  "/event.html?id=unknown-event"
);

const events = [
  event("past", "2026-09-01"),
  event("ongoing", "2026-10-01", "2026-10-02"),
  event("future", "2026-10-10"),
  event("future", "2026-10-10"),
  { ...event("private", "2026-10-11"), validated: false },
  { ...event("rejected", "2026-10-12"), rejected: true }
];
const groups = classifyEvents(events, "2026-10-01T12:00:00Z");
assert.deepEqual(Object.fromEntries(Object.entries(groups).map(([key, rows]) => [key, rows.map((row) => row.id)])), {
  ongoing: ["ongoing"], upcoming: ["future"], past: ["past"]
});

const backofficeContext = {};
vm.createContext(backofficeContext);
vm.runInContext(fs.readFileSync("author-backoffice.js", "utf8"), backofficeContext);
assert.equal(backofficeContext.DEDICALIVRES_AUTHOR_BACKOFFICE.buildAuthorDraft({ author: dominique, presences: [] }).profileLabel, "Auteure");
const dynamicDraft = backofficeContext.DEDICALIVRES_AUTHOR_BACKOFFICE.buildAuthorDraft({
  author,
  presences: events.slice(0, 4).map((linkedEvent) => ({ validated: true, rejected: false, events: linkedEvent })),
  now: new Date("2026-10-01T12:00:00Z")
});
assert.deepEqual(Array.from(dynamicDraft.ongoingEvents, (row) => row.id), ["ongoing"]);
assert.deepEqual(Array.from(dynamicDraft.upcomingEvents, (row) => row.id), ["future"]);
assert.deepEqual(Array.from(dynamicDraft.pastEvents, (row) => row.id), ["past"]);

const rendered = renderAuthorStaticPage({ baseHtml, author, events, generatedAt: "2026-10-01T12:00:00Z" });
assert.equal((rendered.html.match(/<h1\b/g) || []).length, 1, "Une fiche publiée doit avoir un seul H1.");
assert.match(rendered.html, /<meta name="robots" content="index,follow"/);
assert.match(rendered.html, /<title>Aline Exemple — dédicaces, salons et rencontres \| Dédicalivres<\/title>/);
assert.match(rendered.html, /rel="canonical" href="https:\/\/dedicalivres\.fr\/auteurs\/aline-exemple\/"/);
assert.equal(rendered.person["@type"], "Person");
assert.equal(rendered.person.description, seoDescription(author, 3));
assert.deepEqual(rendered.person.sameAs, [author.website, author.shop_url]);
assert.equal(rendered.breadcrumb["@type"], "BreadcrumbList");
assert.match(rendered.html, /Événements en cours/);
assert.match(rendered.html, /Événements à venir/);
assert.match(rendered.html, /Événements passés/);
assert.match(rendered.html, /event\.html\?id=ongoing/);
// Le HTML reste autonome : seuls trois scripts différés de lecture publique sont autorisés.
const externalScripts = [...rendered.html.matchAll(/<script\b([^>]*\bsrc="([^"]+)"[^>]*)><\/script>/g)];
assert.deepEqual(externalScripts.map(m => m[2].split("?")[0]), ["/config.js", "/event-canonical.js", "/author-presences-live.js"]);
assert.ok(externalScripts.every(m => /\bdefer\b/.test(m[1]) && !/\basync\b/.test(m[1])));
assert.doesNotMatch(rendered.html, /supabase-js|author\.js/);
const initialHtml = rendered.html.replace(/<script\b[\s\S]*?<\/script>/g, "");
assert.match(initialHtml, /<h1[^>]*>Aline Exemple<\/h1>/);
assert.match(initialHtml, /Aline Exemple écrit des romans/);
for (const eventId of ["ongoing", "future", "past"]) {
  assert.match(initialHtml, new RegExp('data-event-id="' + eventId + '"'));
  assert.ok(initialHtml.includes("Événement " + eventId));
}
assert.doesNotMatch(initialHtml, /data-event-id="(?:private|rejected)"/);
assert.match(rendered.html, /href="\/auteurs\/">Autrices et auteurs<\/a>/);
assert.equal(rendered.breadcrumb.itemListElement[1].item, authorIndexUrl());

const indexPage = renderAuthorIndexPage({
  baseHtml,
  authors: [
    { ...author, id: "unpublished", pseudo: "Invisible", slug: "invisible", published: false },
    { ...author, id: "published-2", pseudo: "Zoé Exemple", slug: "zoe-exemple", avatar_url: "" },
    author
  ]
});
assert.equal(indexPage.canonical, "https://dedicalivres.fr/auteurs/");
assert.equal(indexPage.authors.length, 2);
assert.deepEqual(indexPage.authors.map((row) => row.slug), ["aline-exemple", "zoe-exemple"]);
assert.equal((indexPage.html.match(/<h1\b/g) || []).length, 1);
assert.match(indexPage.html, /<meta name="robots" content="index,follow"/);
assert.match(indexPage.html, /rel="canonical" href="https:\/\/dedicalivres\.fr\/auteurs\/"/);
assert.match(indexPage.html, /name="twitter:title" content="Autrices et auteurs publiés — Dédicalivres"/);
assert.match(indexPage.html, /href="https:\/\/dedicalivres\.fr\/auteurs\/aline-exemple\/"/);
assert.doesNotMatch(indexPage.html, /Invisible/);
assert.doesNotMatch(indexPage.html, /supabase-js|config\.js|author\.js/);

const sparse = renderAuthorStaticPage({
  baseHtml,
  author: { ...author, pseudo: "Nom Minimal", slug: "nom-minimal", bio: "", avatar_url: "", location: "", website: "", shop_url: "" },
  events: [],
  generatedAt: "2026-10-01T12:00:00Z"
});
assert.equal(sparse.description, "Fiche de Nom Minimal sur Dédicalivres.");
assert.doesNotMatch(JSON.stringify(sparse.person), /nationality|birthDate|award|publisher/);

let calls = 0;
const catalog = await fetchPublicAuthorCatalog({
  supabaseUrl: "https://public.example",
  supabaseAnonKey: "public-test",
  fetchImpl: async (url) => {
    calls += 1;
    if (calls === 1) {
      assert.equal(new URL(url).searchParams.get("published"), "eq.true");
      assert.equal(new URL(url).searchParams.get("validated"), "eq.true");
      return { ok: true, json: async () => [author] };
    }
    assert.equal(new URL(url).searchParams.get("author_id"), `eq.${author.id}`);
    return { ok: true, json: async () => [{ events: event("linked", "2026-10-10") }] };
  }
});
assert.equal(catalog.length, 1);
assert.equal(catalog[0].events[0].id, "linked");
assert.equal(calls, 2);

const publicationContext = { window: {} };
vm.createContext(publicationContext);
vm.runInContext(fs.readFileSync("author-publication.js", "utf8"), publicationContext);
const availability = publicationContext.window.DEDICALIVRES_AUTHOR_PUBLICATION.isPubliclyAvailable;
assert.equal(availability({ validated: true, published: true, merged_into: null }), true, "La ligne publique filtrée par RLS doit être lisible sans champs admin.");
assert.equal(availability({ validated: true, published: true, publication_ready: false, editorial_status: "READY", merged_into: null }), false);

const dynamicHtml = fs.readFileSync("author.html", "utf8");
const headers = fs.readFileSync("_headers", "utf8");
assert.match(dynamicHtml, /noindex,nofollow,noarchive,nosnippet/);
assert.match(headers, /\/author\.html[\s\S]*X-Robots-Tag: noindex/);
assert.match(dynamicHtml, /author-ongoing-section/);
assert.equal((dynamicHtml.match(/<h1\b/g) || []).length, 0, "Le H1 dynamique ne doit pas être dupliqué dans le squelette.");

const sitemap = fs.readFileSync("sitemap-seo-auteurs.xml", "utf8");
assert.match(sitemap, /https:\/\/dedicalivres\.fr\/auteurs\//);
assert.doesNotMatch(sitemap, /https:\/\/dedicalivres\.fr\/auteurs-independants/);
assert.match(sitemap, /https:\/\/dedicalivres\.fr\/auteurs\/katell-poquet\//);
assert.doesNotMatch(sitemap, /TEST CODEX|bda8dae7-a1bd-49b2-9e1d-4717f4bd9624/);
const generated = fs.readFileSync("auteurs/katell-poquet/index.html", "utf8");
assert.equal((generated.match(/<h1\b/g) || []).length, 1);
assert.match(generated, /application\/ld\+json/);
assert.match(generated, /"@type":"Person"/);
assert.match(generated, /"@type":"BreadcrumbList"/);
assert.doesNotMatch(generated, /noindex/);
const generatedIndex = fs.readFileSync("auteurs/index.html", "utf8");
assert.match(generatedIndex, /rel="canonical" href="https:\/\/dedicalivres\.fr\/auteurs\/"/);
assert.match(generatedIndex, /href="https:\/\/dedicalivres\.fr\/auteurs\/katell-poquet\/"/);
assert.match(generatedIndex, /href="\/author-contribute\.html">Créer ou proposer ma fiche<\/a>/);
assert.equal((generatedIndex.match(/data-generated-author-index=/g) || []).length, 2);
assert.doesNotMatch(generatedIndex, /supabase-js|config\.js|author\.js/);
const presenceSource = fs.readFileSync("authors-presence.js", "utf8");
assert.match(presenceSource, /`\/auteurs\/\$\{encodeURIComponent\(participant\.public_author_slug\)\}\/`/);
assert.doesNotMatch(presenceSource, /`author\.html\?slug=\$\{encodeURIComponent\(participant\.public_author_slug\)\}`/);
const currentHome = fs.readFileSync("index.html", "utf8");
const dedi27 = /<html\s[^>]*data-dedi27-release="1"(?:\s|>)/.test(currentHome);
// DEDI27 uses its own accessible in-page author route. Keep the legacy
// route and guide assertions against the retained classic page as well.
if (dedi27) {
  const directory = currentHome.match(/<a\b[^>]*\bhref="#autrices-auteurs"[^>]*>([^<]+)<\/a>/);
  assert.ok(directory && /Autrices et auteurs/.test(directory[1]), "DEDI27 conserve un accès libellé à l’annuaire.");
  assert.match(currentHome, /else if\(next==='autrices-auteurs'\)authorsPage\(\)/);
  assert.match(currentHome, /function authorsPage\(\)[\s\S]*?id="author-grid"[\s\S]*?authorRows\(authorQuery\)/);
  assert.match(currentHome, /href="#autrice-auteur\//);
  assert.match(currentHome, /const officialAuthors='https:\/\/dedicalivres\.fr\/auteurs\/';/);
  assert.match(currentHome, /officialAuthors\+encodeURIComponent\(a\.slug\)/);
}
const home = dedi27 ? fs.readFileSync("agenda-classique.html", "utf8") : currentHome;
// This route contract also runs against the pinned historical publication
// fixture. The current visible label is checked by test-inclusive-public-labels.
const homeDirectoryLink = home.match(/<a\b[^>]*\bhref="\/auteurs\/"[^>]*>([\s\S]*?)<\/a>/);
assert.ok(homeDirectoryLink, "L’accueil conserve un accès à l’annuaire.");
assert.match(homeDirectoryLink[1], /<span>\s*[^<\s][^<]*<\/span>/, "Le lien est libellé.");
assert.match(home, /mascot-guide\.js\?v=guide-7/);
const guide = fs.readFileSync("mascot-guide.js", "utf8");
assert.match(guide, /label: "Créer ou proposer ma fiche"[\s\S]*?goTo\("author-contribute\.html"\)/);
assert.match(guide, /label: "Consulter l’annuaire des autrices et auteurs"[\s\S]*?goTo\("\/auteurs\/"\)/);
assert.match(guide, /label: "Je participe à un événement déjà inscrit"/);
assert.match(guide, /label: "Proposer mon événement"/);
assert.match(guide, /label: "Voir les dédicaces"/);
assert.match(guide, /label: "Lire les témoignages"/);
const legacyIndex = fs.readFileSync("auteurs-independants.html", "utf8");
assert.match(legacyIndex, /http-equiv="refresh" content="0; url=\/auteurs\/"/);
assert.match(legacyIndex, /rel="canonical" href="https:\/\/dedicalivres\.fr\/auteurs\/"/);
console.log("PASS SEO auteur : publication seule, HTML initial, H1, métadonnées, Person, breadcrumb, dates, liens et sitemap");
