import {assertEvidence as assertBriveEvidence} from './brive-edit-policy.mjs';
import {readPulse} from './territorial-pulse.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {businessFingerprint, normalizeMetadata, sitemapEntries, temporalStatus} from './project-p0-publication.mjs';
import {excludedIds, guardRetiredJobs, ID as RETIRED_ID} from './retired-test-policy.mjs';
import {verifyFrozenLorientRetirement} from './preview-lorient-test-retirement.mjs';
import {isolatedRows,hash,readIsolation} from './targeted-source-isolation.mjs';
import {verifiedLocation,authorizedOrganizerOmission} from './verified-event-locations.mjs';

const MAP = 'docs/territoires/event-canonical-map.json';
const SNAPSHOT = 'docs/territoires/catalogue-public.json';
const INDEX = 'evenement/index.html';
const SITEMAP = 'sitemap-evenements.xml';
const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));
const baseline = file => execFileSync('git', ['show', `HEAD:${file}`], {encoding:'utf8'});
const stop = message => { throw new Error(`STOP projection ciblée : ${message}`); };
const sameSet = (a, b) => a.size === b.size && [...a].every(value => b.has(value));
const validPath = value => /^evenement\/[^/]+\.html$/.test(value) && value !== INDEX;
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '')
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const cardLinks = html => [...html.matchAll(/<a\s+class="card"\s+href="([^"]+\.html)"/g)].map(match => match[1]);
const pageItems = html => [...html.matchAll(/<li data-event-id="([^"]+)" data-status="([^"]+)">([\s\S]*?)<\/li>/g)]
  .map(match => [match[1], match[2], match[0]]);
const previewIds = html => [...html.matchAll(/<article[^>]*data-event-id="([^"]+)"[^>]*data-static-event-preview="true"/g)]
  .map(match => match[1]);
export const metadataOnlyAggregate = (old, fresh) =>
  JSON.stringify(pageItems(old)) === JSON.stringify(pageItems(fresh))
  && JSON.stringify(previewIds(old)) === JSON.stringify(previewIds(fresh))
  && normalizeMetadata(old) === normalizeMetadata(fresh);


// A locale-only completion may change a city preview's visible place label
// while keeping its selected event IDs and territorial list exactly unchanged.
// This permits only adding the sealed French region to an authorized card.
// Every other byte (apart from the existing normalized capture metadata) must match.
export function selectedCityRegionCompletion(old, fresh, before, after, allowed) {
  const city = field(old, /data-city="([^"]+)"/);
  if (!city || field(fresh, /data-city="([^"]+)"/) !== city
      || JSON.stringify(pageItems(old)) !== JSON.stringify(pageItems(fresh))
      || JSON.stringify(previewIds(old)) !== JSON.stringify(previewIds(fresh))) return false;
  const ids = previewIds(old);
  if (!ids.length || new Set(ids).size !== ids.length) return false;
  const regions = new Set(['Auvergne-Rhône-Alpes','Bourgogne-Franche-Comté','Bretagne','Centre-Val de Loire','Corse','Grand Est','Hauts-de-France','Île-de-France','Normandie','Nouvelle-Aquitaine','Occitanie','Pays de la Loire','Provence-Alpes-Côte d’Azur']);
  const escape = value => String(value).trim().replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const normCity = value => String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim();
  let edits = 0;
  const expected = old.replace(/<article\b[^>]*data-event-id="([^"]+)"[^>]*data-static-event-preview="true"[^>]*>[\s\S]*?<\/article>/g,(card,id)=>{
    if (!allowed.has(id)) return card;
    const a=before.get(id), b=after.get(id);
    if (!a || !b || a.country_code!=='FR' || b.country_code!=='FR'
        || a.validated!==true || b.validated!==true || a.rejected!==false || b.rejected!==false
        || String(a.region||'').trim() || !regions.has(b.region)
        || normCity(a.city)!==normCity(city) || ['city','title','type','start_date','end_date'].some(k=>a[k]!==b[k])) return card;
    const oldPlace='<span>📍 '+escape(a.city)+' · France</span>';
    const newPlace='<span>📍 '+escape(b.city)+' · '+escape(b.region)+' · France</span>';
    if (card.split(oldPlace).length!==2) return card;
    edits++;
    return card.replace(oldPlace,newPlace);
  });
  return edits>0 && normalizeMetadata(expected)===normalizeMetadata(fresh);
}

export function temporalArchivePreview(old, fresh, before, after, oldDay, day) {
  const label = '<p class="static-event-preview-label">Événements récemment référencés</p>\n';
  const opening = '<div id="seo-events" class="events-grid">\n';
  const ids = previewIds(old);
  const city = field(old, /data-city="([^"]+)"/);
  const normalizeCity = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').trim();
  return validDate(oldDay) && validDate(day) && day > oldDay && Boolean(city) && ids.length > 0
    && !old.includes(label) && fresh.split(label).length === 2
    && normalizeMetadata(old.replace(opening, opening + label)) === normalizeMetadata(fresh)
    && ids.every(id => before.has(id) && after.has(id) && temporalStatus(after.get(id), day) === 'past')
    && ids.some(id => ['future', 'ongoing'].includes(temporalStatus(before.get(id), oldDay)))
    && [...after.values()].filter(event => normalizeCity(event.city) === normalizeCity(city))
      .every(event => temporalStatus(event, day) === 'past');
}

export function parseJobs(raw) {
  let rows;
  try { rows = JSON.parse(raw); } catch { stop('PUBLICATION_JOBS invalide'); }
  if (!Array.isArray(rows) || rows.length === 0) stop('liste de jobs absente');
  const jobIds = new Set();
  const allowed = new Set();
  const removals = new Set();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !/^[0-9a-f-]{36}$/.test(row.id)
        || jobIds.has(row.id) || !['validation', 'edit', 'unpublish', 'delete', 'manual'].includes(row.reason)
        || (row.reason === 'manual' ? row.event_id !== null : !/^[0-9a-f-]{36}$/.test(row.event_id || ''))) {
      stop('job ou identité non autorisé');
    }
    jobIds.add(row.id);
    if (row.event_id) allowed.add(row.event_id);
    if (row.reason === 'unpublish' || row.reason === 'delete') removals.add(row.event_id);
  }
  guardRetiredJobs(rows);
  return {allowed, removals, rows};
}

export function assertCatalog(previous, current, allowed) {
  if (!Array.isArray(previous.events) || !Array.isArray(current.events)) stop('snapshot public invalide');
  const before = new Map(previous.events.map(event => [event.id, event]));
  const after = new Map(current.events.map(event => [event.id, event]));
  if (before.size !== previous.events.length || after.size !== current.events.length) stop('UUID public dupliqué');
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    if (!allowed.has(id) && JSON.stringify(before.get(id)) !== JSON.stringify(after.get(id))) {
      stop(`modification métier tierce : ${id}`);
    }
  }
  return {before, after};
}

export function assertManifest(old, manifest, allowed, legacy) {
  const oldPaths = Object.values(old);
  const newPaths = Object.values(manifest).map(slug => `evenement/${slug}.html`);
  if (oldPaths.some(value => !validPath(value)) || newPaths.some(value => !validPath(value))
      || new Set(oldPaths).size !== oldPaths.length || new Set(newPaths).size !== newPaths.length) {
    stop('URL canonique invalide ou dupliquée');
  }
  for (const id of new Set([...Object.keys(old), ...Object.keys(manifest)])) {
    const next = manifest[id] ? `evenement/${manifest[id]}.html` : undefined;
    if (!allowed.has(id) && old[id] !== next) stop(`URL tierce modifiée : ${id}`);
    const retiredRemoval = id === RETIRED_ID && next === undefined && allowed.has(id)
      && excludedIds().has(id) && guardRetiredJobs(JSON.parse(process.env.PUBLICATION_JOBS || '[]'));
    if (legacy.has(id) && old[id] !== next && !retiredRemoval) stop(`fiche legacy modifiée : ${id}`);
  }
}

export function selectPublishedRows(rows, canonical, jobs) {
  if (!Array.isArray(rows) || !canonical || Array.isArray(canonical)
      || typeof canonical !== 'object' || !jobs || !Array.isArray(jobs.rows)) {
    stop('sélection publique invalide');
  }
  const selectedJobs = parseJobs(JSON.stringify(jobs.rows));
  const canonicalIds = new Set(Object.keys(canonical));
  const canonicalPaths = Object.values(canonical);
  if (canonicalPaths.some(value => typeof value !== 'string' || !validPath(value))
      || new Set(canonicalPaths).size !== canonicalPaths.length) stop('canonical publié invalide');
  const sourceIds = new Set();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !/^[0-9a-f-]{36}$/.test(row.id)
        || sourceIds.has(row.id)) stop('source publique incomplète ou dupliquée');
    sourceIds.add(row.id);
  }
  const expected = new Set(canonicalIds);
  const selectedIds = new Set();
  for (const job of selectedJobs.rows) {
    if (!job.event_id) continue;
    if (selectedIds.has(job.event_id)) stop('job sélectionné dupliqué');
    selectedIds.add(job.event_id);
    if (selectedJobs.removals.has(job.event_id)) {
      if (!canonicalIds.has(job.event_id)) stop('dépublication sans canonical publié');
      expected.delete(job.event_id);
    } else if (!canonicalIds.has(job.event_id)) {
      if (job.reason !== 'validation') stop('nouvelle publication non autorisée');
      expected.add(job.event_id);
    }
  }
  if ([...expected].some(id => !sourceIds.has(id))) stop('source publique incomplète');
  return isolatedRows(rows.filter(row => expected.has(row.id)));
}

const field = (html, expression) => html.match(expression)?.[1] || '';
const schema = html => {
  try { return JSON.parse(field(html, /<script type="application\/ld\+json">([^<]*)<\/script>/)); }
  catch { stop('JSON-LD absent ou invalide : enrichissements non vérifiables'); }
};
// Exact editorial correction: the existing R2 image advertises the 2026 edition,
// not the January 2027 event. Preserve asset/proof privately; remove only this reference.
// Proof image SHA-256: 19c432f12cf542df3d4f7d281e1c97132413b72dfcd4163e355bed44e1682e5c
export function authorizedStarsImageOmission(eventId,old,fresh,oldHtml,freshHtml,proof) {
  const id='ae50c535-922b-4022-b798-7d0fe1c1fa62',jobId='08d61a60-e448-44f5-b510-0fda4d1bc658';
  const image='https://pub-45a59368068e48578d3b1a1bb519c543.r2.dev/event-images/2026/12/1797285521152-5a42f220-9d99-4bae-a1d2-685db4684c4e.jpg';
  const canonical='https://dedicalivres.fr/evenement/stars-books-2e-edition-orleans-'+id+'.html';
  if(eventId!==id||!proof||!Array.isArray(proof.selected)||!Array.isArray(proof.queue)||!Array.isArray(proof.source))return false;
  // claimSelected emits the compact selected shape (no target_event_id).
  // Bind the exact target to the independently sealed queue, never infer it.
  const jobs=proof.selected.filter(j=>j.id===jobId&&j.event_id===id&&j.reason==='edit'&&(j.target_event_id===undefined||j.target_event_id===id));
  const queued=proof.queue.filter(j=>j.id===jobId&&j.event_id===id&&j.target_event_id===id&&j.reason==='edit');
  const rows=proof.source.filter(r=>r.id===id);
  if(jobs.length!==1||queued.length!==1||rows.length!==1)return false;
  const j=jobs[0],q=queued[0],r=rows[0];
  if(q.status!=='RUNNING'||!j.batch_id||q.batch_id!==j.batch_id||q.commit_sha!==null||!Number.isInteger(j.attempt_count)||j.attempt_count<1||j.attempt_count>2||q.attempt_count!==j.attempt_count)return false;
  const imgs=html=>[...html.matchAll(/<img\b[^>]*src="([^"]+)"/g)].map(m=>m[1]);
  const og=html=>field(html,/<meta property="og:image" content="([^"]*)"/);
  return r.validated===true&&r.rejected===false&&r.image_url===null&&r.start_date==='2027-01-09'&&r.end_date==='2027-01-10'
    &&old.url===canonical&&fresh.url===canonical&&old.startDate===r.start_date&&fresh.startDate===r.start_date&&old.endDate===r.end_date&&fresh.endDate===r.end_date
    &&old.image===image&&fresh.image===undefined&&og(oldHtml)===image&&!og(freshHtml)
    &&imgs(oldHtml).length===1&&imgs(oldHtml)[0]===image&&imgs(freshHtml).length===0;
}
export function assertEnrichment(oldHtml, freshHtml, eventId) {
  const old = schema(oldHtml), fresh = schema(freshHtml);
  const authorizedImage = eventId==='ae50c535-922b-4022-b798-7d0fe1c1fa62' && authorizedStarsImageOmission(eventId,old,fresh,oldHtml,freshHtml,readIsolation());
  const rich = value => value !== undefined && value !== null && value !== ''
    && !(Array.isArray(value) && value.length === 0);
  const oldAddress = old.location?.address || {};
  const newAddress = fresh.location?.address || {};
  const comparable = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');
  const oldPlace = old.location?.name;
  const freshPlace = fresh.location?.name;
  const oldCity = oldAddress.addressLocality;
  const freshCity = newAddress.addressLocality;
  const verified = verifiedLocation(eventId, old, fresh);
  if (rich(oldPlace) && !rich(freshPlace)) stop("perte d'enrichissement : nom du lieu");
  if (rich(oldPlace) && comparable(oldPlace) !== comparable(freshPlace)
      && !(comparable(oldPlace) === comparable(oldCity)
        && comparable(freshPlace) === comparable(freshCity))
      && !(verified && comparable(oldPlace) === comparable(oldCity))) {
    stop('lieu précis modifié sans preuve : la source publique ne fournit pas de nom de lieu');
  }
  for (const [label, before, after] of [
    ['adresse', oldAddress.streetAddress, newAddress.streetAddress],
    ['code postal', oldAddress.postalCode, newAddress.postalCode],
  ]) if (rich(before) && comparable(before) !== comparable(after)) {
    stop(`${label} enrichi modifié sans preuve : la source publique ne fournit pas cette donnée`);
  }
  for (const [label, before, after] of [
    ['description', old.description, fresh.description],
    ['auteurs', old.performer, fresh.performer],
    ['organisateur', old.organizer, fresh.organizer],
    ['ville', oldCity, freshCity],
    ['région', oldAddress.addressRegion, newAddress.addressRegion],
    ['pays', oldAddress.addressCountry, newAddress.addressCountry],
    ['image JSON-LD', old.image, fresh.image],
    ['source', field(oldHtml, /Source : ([\s\S]*?)<br>/), field(freshHtml, /Source : ([\s\S]*?)<br>/)],
    ['image SEO', field(oldHtml, /<meta property="og:image" content="([^"]*)"/), field(freshHtml, /<meta property="og:image" content="([^"]*)"/)],
  ]) if (rich(before) && !rich(after)
      && !(label === 'organisateur' && authorizedOrganizerOmission(eventId, old, fresh))
      && !(authorizedImage && ['image JSON-LD','image SEO'].includes(label))) stop(`perte d'enrichissement : ${label}`);
  const images = html => new Set([...html.matchAll(/<img\b[^>]*src="([^"]+)"/g)].map(match => match[1]));
  if (images(oldHtml).size && !images(freshHtml).size && !authorizedImage) stop('perte de portrait ou image');
}

export function assertIndex(snapshot, manifest, html, day) {
  if (!validDate(day)) stop('date Europe/Paris invalide');
  const links = cardLinks(html);
  const expected = new Set(snapshot.events.filter(event => {
    const start = event.start_date, end = event.end_date || start;
    return validDate(start) && validDate(end) && end >= start && end >= day;
  }).map(event => path.basename(`evenement/${manifest[event.id]}.html`)));
  if (links.length !== new Set(links).size || !sameSet(new Set(links), expected)) {
    stop('index hors catalogue ou transitions temporelles');
  }
}

export function assertSitemap(oldXml, freshXml, oldMap, manifest, allowed) {
  const before = sitemapEntries(oldXml), after = sitemapEntries(freshXml);
  const indexUrl = `https://dedicalivres.fr/${INDEX}`;
  const expected = new Set([indexUrl, ...Object.values(manifest).map(slug => `https://dedicalivres.fr/evenement/${slug}.html`)]);
  if (!sameSet(new Set(after.keys()), expected)) stop('sitemap généré incohérent');
  const oldUrls = new Set(Object.values(oldMap).map(value => `https://dedicalivres.fr/${value}`));
  for (const url of oldUrls) {
    if (!after.has(url) && ![...allowed].some(id => oldMap[id] && url === `https://dedicalivres.fr/${oldMap[id]}`)) {
      stop(`suppression non autorisée du sitemap : ${url}`);
    }
  }
  if (!before.has(indexUrl)) stop('index historique absent du sitemap');
  return {before, after, expected};
}

export function context() {
  if (process.env.PUBLICATION_TARGETED !== 'true') stop('mode ciblé absent');
  const jobs = parseJobs(process.env.PUBLICATION_JOBS || '');
  const legacyFiles = json('scripts/event-publisher/legacy-enriched-events.json').events;
  const legacy = new Set(Object.keys(legacyFiles));
  const selectedLegacy = [...jobs.allowed].filter(id => legacy.has(id));
  if (legacy.size !== 282 || selectedLegacy.some(id => id !== RETIRED_ID || !jobs.removals.has(id) || !excludedIds().has(id))) stop('protection 282 legacy');
  const day = process.env.PUBLICATION_REFERENCE_DATE;
  if (!validDate(day)) stop('date Europe/Paris invalide');
  return {...jobs, legacy, day};
}

export function publishedEventRows(rows) {
  const jobs = parseJobs(process.env.PUBLICATION_JOBS || '');
  const legacyFiles = json('scripts/event-publisher/legacy-enriched-events.json').events;
  const selectedLegacy = [...jobs.allowed].filter(id => id in legacyFiles);
  if (Object.keys(legacyFiles).length !== 282 || selectedLegacy.some(id => id !== RETIRED_ID || !jobs.removals.has(id) || !excludedIds().has(id))) stop('protection 282 legacy');
  const current = json(MAP);
  let canonical = current;
  if ([...jobs.removals].some(id => !(id in current))) {
    // Source rechecks run both before and after the publication commit.
    // Recover only the immediately preceding canonical map, and only when
    // every difference belongs to the selected jobs.
    for (const ref of [`HEAD:${MAP}`, `HEAD^:${MAP}`]) {
      let previous;
      try { previous = JSON.parse(execFileSync('git', ['show', ref], {encoding:'utf8', stdio:['ignore', 'pipe', 'ignore']})); }
      catch { continue; }
      const ids = new Set([...Object.keys(previous), ...Object.keys(current)]);
      if ([...jobs.removals].every(id => id in previous)
          && [...ids].every(id => jobs.allowed.has(id) || previous[id] === current[id])) {
        canonical = previous;
        break;
      }
    }
  }
  return selectPublishedRows(rows, canonical, jobs);
}

function projectPages(exportRoot) {
  const {allowed, removals, rows, legacy, day} = context();
  const old = JSON.parse(baseline(MAP));
  const manifest = json(path.join(exportRoot, 'event-pages-manifest.json')).events;
  const captured = json(path.join(exportRoot, 'public-events-source.json'));
  if (!Array.isArray(captured)) stop('source publique générée incohérente');
  const source = selectPublishedRows(captured, old, {allowed, removals, rows});
  if (new Set(source.map(event => event.id)).size !== source.length
      || !sameSet(new Set(Object.keys(manifest)), new Set(source.map(event => event.id)))) stop('source publique générée incohérente');
  assertManifest(old, manifest, allowed, legacy);
  for (const id of removals) if (manifest[id]) stop(`dépublication toujours publique : ${id}`);
  const authorizedPaths = new Set([...allowed].flatMap(id => [old[id], manifest[id] && `evenement/${manifest[id]}.html`].filter(Boolean)));
  const changed = execFileSync('git', ['diff', '--name-only', '--', 'evenement'], {encoding:'utf8'}).trim().split('\n').filter(Boolean);
  if (changed.some(file => file !== INDEX && !authorizedPaths.has(file))) stop('fiche tierce déjà modifiée');
  for (const [id, oldPath] of Object.entries(old)) {
    if (allowed.has(id)) continue;
    const fresh = path.join(exportRoot, oldPath);
    if (!fs.existsSync(oldPath) || !fs.existsSync(fresh)
        || businessFingerprint(read(oldPath)) !== businessFingerprint(read(fresh))) {
      stop(`donnée métier tierce différente : ${id}`);
    }
  }
  for (const id of allowed) {
    const oldPath = old[id], freshPath = manifest[id] && `evenement/${manifest[id]}.html`;
    if (oldPath && freshPath) assertEnrichment(read(oldPath), read(path.join(exportRoot, freshPath)), id);
    if (freshPath && !fs.existsSync(path.join(exportRoot, freshPath))) stop(`fiche générée absente : ${id}`);
  }
  const generatedIndex = read(path.join(exportRoot, INDEX));
  assertIndex({events:source}, manifest, generatedIndex, day);
  const oldXml = read(SITEMAP), freshXml = read(path.join(exportRoot, SITEMAP));
  const {before, after, expected} = assertSitemap(oldXml, freshXml, old, manifest, allowed);
  const removalsArg = JSON.parse(process.env.PUBLICATION_DEPUBLISH_PATHS || '[]');
  const idsArg = JSON.parse(process.env.PUBLICATION_DEPUBLISH_EVENT_IDS || '[]');
  if (!Array.isArray(removalsArg) || !Array.isArray(idsArg) || removalsArg.length !== idsArg.length
      || idsArg.some((id, index) => !allowed.has(id) || old[id] !== removalsArg[index])) {
    stop('autorisation des suppressions incohérente');
  }
  const removedPaths = [...allowed].filter(id => old[id] && old[id] !== (manifest[id] && `evenement/${manifest[id]}.html`))
    .map(id => old[id]);
  if (removedPaths.some(value => !removalsArg.includes(value))) stop('suppression non autorisée');

  for (const oldPath of removedPaths) fs.unlinkSync(oldPath);
  for (const id of allowed) {
    if (!manifest[id]) continue;
    const target = `evenement/${manifest[id]}.html`;
    const fresh = path.join(exportRoot, target);
    if (!fs.existsSync(target) || read(target) !== read(fresh)) fs.copyFileSync(fresh, target);
  }
  if (read(INDEX) !== generatedIndex) fs.writeFileSync(INDEX, generatedIndex);
  let projected = oldXml;
  for (const id of allowed) {
    const previousUrl = old[id] && `https://dedicalivres.fr/${old[id]}`;
    const nextUrl = manifest[id] && `https://dedicalivres.fr/evenement/${manifest[id]}.html`;
    if (previousUrl && previousUrl !== nextUrl) projected = projected.replace(`${before.get(previousUrl)}\n`, '');
    if (nextUrl && before.has(nextUrl)) projected = projected.replace(before.get(nextUrl), after.get(nextUrl));
    else if (nextUrl) projected = projected.replace('</urlset>', `${after.get(nextUrl)}\n</urlset>`);
  }
  const indexUrl = `https://dedicalivres.fr/${INDEX}`;
  if (read(INDEX) !== baseline(INDEX)) projected = projected.replace(before.get(indexUrl), after.get(indexUrl));
  if (!sameSet(new Set(sitemapEntries(projected).keys()), expected)) stop('sitemap projeté incohérent');
  if (projected !== oldXml) fs.writeFileSync(SITEMAP, projected);
  const proof=readIsolation();
  if(proof) {
    const hashFile='docs/territoires/public-page-source-hashes.json';
    const hashes=fs.existsSync(hashFile)?json(hashFile):{};
    const sourceById=new Map(proof.source.map(e=>[e.id,e]));
    for(const id of allowed) {
      if(manifest[id]) {
        if(!sourceById.has(id))stop('empreinte source sélectionnée absente : '+id);
        hashes[id]=hash(sourceById.get(id));
      } else delete hashes[id];
    }
    fs.writeFileSync(hashFile,JSON.stringify(Object.fromEntries(Object.entries(hashes).sort()),null,2)+'\n');
  }
  console.log(`PASS projection ciblée : ${allowed.size} événement(s), fiches tierces conservées`);
}

// Only the France archive series may grow without a newly authorized event.
// Check both complete editions, rather than trusting the new page in isolation.
export function assertNewFranceArchives(oldPages, freshPages, before, after, published, oldDay, day, oldXml, freshXml, exactRetiredId = null) {
  const added = new Set([...freshPages.keys()].filter(file => !oldPages.has(file)));
  const archive = /^evenements-litteraires-france-archives-[1-9]\d*\.html$/;
  const france = 'evenements-litteraires-france.html';
  const archiveFile = number => `evenements-litteraires-france-archives-${number}.html`;
  if ([...added].some(file => !archive.test(file))) stop('nouvel agrégat hors archives France');
  if (!added.size) return added;
  // The offline Lorient retirement fixture removes exactly one verified legacy ID.
  // Normal publication and temporal refresh still require an identical corpus.
  const beforeIds = new Set(before.keys()), afterIds = new Set(after.keys());
  const exactHistoricalRetirement = exactRetiredId === RETIRED_ID
    && excludedIds().has(exactRetiredId)
    && before.has(exactRetiredId) && !after.has(exactRetiredId)
    && beforeIds.size === afterIds.size + 1
    && sameSet(new Set([...beforeIds].filter(id => id !== exactRetiredId)), afterIds);
  if (!validDate(oldDay) || !validDate(day) || day <= oldDay
      || !(sameSet(beforeIds, afterIds) || exactHistoricalRetirement)
      || !sameSet(beforeIds, published)) stop('transition archives hors corpus publié ou date');
  const rows = (events, date) => [...events.values()]
    .filter(event => event.validated === true && event.rejected === false && event.country_code === 'FR')
    .sort((a, b) => (a.start_date || '9999').localeCompare(b.start_date || '9999')
      || String(a.title || '').localeCompare(String(b.title || ''), 'fr') || String(a.id).localeCompare(String(b.id)))
    .map(event => [event.id, temporalStatus(event, date)]);
  const pastIds = items => items.filter(([, status]) => status === 'past').map(([id]) => id).reverse();
  const oldRows = rows(before, oldDay), freshRows = rows(after, day);
  const oldPast = pastIds(oldRows), freshPast = pastIds(freshRows);
  const timeOnlyPast = pastIds(rows(before, day))
    .filter(id => !exactHistoricalRetirement || id !== exactRetiredId);
  if (JSON.stringify(timeOnlyPast) !== JSON.stringify(freshPast)
      || freshPast.length <= oldPast.length) stop('archives non issues du seul passage du temps');
  const checkEdition = (pages, items, past) => {
    const count = Math.ceil(past.length / 50);
    const expectedFiles = new Set(Array.from({length:count}, (_, i) => archiveFile(i + 1)));
    const actualFiles = new Set([...pages.keys()].filter(file => file.startsWith('evenements-litteraires-france-archives-')));
    if (!sameSet(actualFiles, expectedFiles) || !pages.has(france)) stop('pagination archives incohérente');
    const national = pages.get(france), nationalItems = pageItems(national);
    const nonPast = new Map(items.filter(([, status]) => status !== 'past'));
    if (field(national, /data-archive-pages="(\d+)"/) !== String(count)
        || nationalItems.length !== nonPast.size
        || nationalItems.some(([id, status]) => nonPast.get(id) !== status)
        || new Set(nationalItems.map(([id]) => id)).size !== nonPast.size
        || (count && !national.includes(`href="${archiveFile(1)}"`))) stop('couverture agenda France incohérente');
    for (let number = 1; number <= count; number++) {
      const file = archiveFile(number), html = pages.get(file), entries = pageItems(html);
      const expected = past.slice((number - 1) * 50, number * 50);
      if (entries.some(([id, status]) => !published.has(id) || status !== 'past')
          || JSON.stringify(entries.map(([id]) => id)) !== JSON.stringify(expected)) {
        stop(`événement inconnu, non passé, dupliqué ou perdu dans les archives : ${file}`);
      }
      const canonical = `https://dedicalivres.fr/${file}`;
      const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(match => match[1]);
      const pagination = field(html, /<nav aria-label="Pagination des archives">([\s\S]*?)<\/nav>/);
      const links = [...pagination.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
      const expectedLinks = [...(number > 1 ? [archiveFile(number - 1)] : []), '/evenements-litteraires-france',
        ...(number < count ? [archiveFile(number + 1)] : [])];
      if (JSON.stringify(canonicals) !== JSON.stringify([canonical])
          || field(html, /data-archive-page="(\d+)"/) !== String(number)
          || !html.includes(`Page ${number} sur ${count}.`)
          || JSON.stringify(links) !== JSON.stringify(expectedLinks)) stop(`pagination ou canonical archives incohérent : ${file}`);
    }
    return count;
  };
  const oldCount = checkEdition(oldPages, oldRows, oldPast);
  const freshCount = checkEdition(freshPages, freshRows, freshPast);
  const expectedAdded = new Set(Array.from({length:Math.max(0, freshCount - oldCount)}, (_, i) => archiveFile(oldCount + i + 1)));
  if (!sameSet(added, expectedAdded)) stop('création archives hors pagination attendue');
  const urls = xml => {
    const entries = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    if (entries.length !== new Set(entries).size) stop('URL sitemap territorial dupliquée');
    return new Set(entries);
  };
  const oldUrls = urls(oldXml), freshUrls = urls(freshXml);
  const archiveUrls = count => Array.from({length:count}, (_, i) => `https://dedicalivres.fr/${archiveFile(i + 1)}`);
  const inSeries = url => url.startsWith('https://dedicalivres.fr/evenements-litteraires-france-archives-');
  if (!sameSet(new Set([...oldUrls].filter(inSeries)), new Set(archiveUrls(oldCount)))
      || !sameSet(new Set([...freshUrls].filter(inSeries)), new Set(archiveUrls(freshCount)))
      || !sameSet(freshUrls, new Set([...oldUrls, ...[...added].map(file => `https://dedicalivres.fr/${file}`)]))) {
    stop('sitemap territorial incohérent avec les archives');
  }
  return added;
}

function projectAggregates(temporalOnly = false, frozenScope = null, exactLorientFixture = false) {
  // A temporal refresh authorizes zero event edits and never consumes a job.
  const {allowed, day} = frozenScope || (temporalOnly
    ? {allowed: new Set(), day: process.env.PUBLICATION_REFERENCE_DATE}
    : context());
  if (!validDate(day)) stop('date Europe/Paris invalide');
  const previous = JSON.parse(baseline(SNAPSHOT)), current = json(SNAPSHOT);
  const {before, after} = assertCatalog(previous, current, allowed);
  const oldDate = JSON.parse(baseline('docs/territoires/audit.json')).today;
  if (!validDate(oldDate)) stop('date historique invalide');
  const aggregatePath = value => /^evenements-litteraires-.*\.html$/.test(value);
  const oldPages = new Map(execFileSync('git', ['ls-tree', '--name-only', 'HEAD'], {encoding:'utf8'})
    .trim().split('\n').filter(aggregatePath).map(file => [file, baseline(file)]));
  const freshPages = new Map(fs.readdirSync('.').filter(aggregatePath).map(file => [file, read(file)]));
  const newArchives = assertNewFranceArchives(oldPages, freshPages, before, after,
    new Set(Object.keys(JSON.parse(baseline(MAP)))), oldDate, day, baseline('sitemap.xml'), read('sitemap.xml'),
    exactLorientFixture ? RETIRED_ID : null);
  const oldCards = new Map(), newCards = new Map();
  const collect = (target, items) => {
    for (const [id, , markup] of items) {
      const normalized = markup.replace(/data-status="[^"]+"/, 'data-status="STATUS"')
        .replace(' · En cours</p>', '</p>');
      if (!target.has(id)) target.set(id, new Set());
      target.get(id).add(normalized);
    }
  };
  const restored = new Set(), changed = new Set();
  for (const [file, fresh] of freshPages) {
    const old = oldPages.get(file) ?? null;
    if (['evenements-litteraires-bretagne.html','evenements-litteraires-nouvelle-aquitaine.html'].includes(file)
        && old && readPulse(old)) {
      if (fresh !== old) stop(`page régionale autonome modifiée hors de son circuit : ${file}`);
      restored.add(file);
      continue;
    }
    const oldItems = old ? pageItems(old) : [], newItems = pageItems(fresh);
    if (old === null && newItems.some(([id]) => !allowed.has(id)) && !newArchives.has(file)) stop(`nouvel agrégat tiers : ${file}`);
    collect(oldCards, oldItems); collect(newCards, newItems);
    for (const [id, status] of oldItems) if (!before.has(id) || temporalStatus(before.get(id), oldDate) !== status) stop(`statut historique incohérent : ${file}/${id}`);
    for (const [id, status] of newItems) if (!after.has(id) || temporalStatus(after.get(id), day) !== status) stop(`statut projeté incohérent : ${file}/${id}`);
    const oldById = new Map(oldItems.map(([id, status, markup]) => [id, {status, markup}]));
    for (const [id, status, markup] of newItems) {
      const prior = oldById.get(id);
      if (!allowed.has(id) && prior?.status === status && prior.markup !== markup) stop(`contenu tiers modifié : ${file}/${id}`);
    }
    if (old === fresh) { restored.add(file); continue; }
    if (old && JSON.stringify(oldItems) === JSON.stringify(newItems)
        && JSON.stringify(previewIds(old)) === JSON.stringify(previewIds(fresh))) {
      if (temporalArchivePreview(old, fresh, before, after, oldDate, day)) { changed.add(file); continue; }
      if (selectedCityRegionCompletion(old, fresh, before, after, allowed)) { changed.add(file); continue; }
      if (!metadataOnlyAggregate(old, fresh)) stop(`agrégat modifié sans événement : ${file}`);
      fs.writeFileSync(file, old); restored.add(file);
    } else changed.add(file);
  }
  if (oldCards.size !== before.size || newCards.size !== after.size) stop('couverture territoriale incomplète');
  for (const id of before.keys()) if (!allowed.has(id)
      && (!newCards.has(id) || !sameSet(oldCards.get(id), newCards.get(id)))) stop(`présentation tierce modifiée : ${id}`);
  const oldSitemap = baseline('sitemap.xml');
  let sitemap = read('sitemap.xml');
  const entryFor = (xml, url) => [...xml.matchAll(/<url>[\s\S]*?<\/url>/g)].map(match => match[0])
    .find(entry => entry.includes(`<loc>${url}</loc>`));
  for (const file of changed) {
    const url = field(read(file), /<link rel="canonical" href="([^"]+)"/);
    const entry = entryFor(sitemap, url);
    if (!url || !entry) stop(`sitemap territorial absent : ${file}`);
    sitemap = sitemap.replace(entry, entry.replace(/<lastmod>[^<]+<\/lastmod>/, `<lastmod>${day}</lastmod>`));
  }
  for (const file of restored) {
    const url = field(baseline(file), /<link rel="canonical" href="([^"]+)"/);
    const oldEntry = entryFor(oldSitemap, url), freshEntry = entryFor(sitemap, url);
    if (!url || !oldEntry || !freshEntry) stop(`sitemap territorial absent : ${file}`);
    sitemap = sitemap.replace(freshEntry, oldEntry);
  }
  if (sitemap !== read('sitemap.xml')) fs.writeFileSync('sitemap.xml', sitemap);
  console.log(`PASS agrégats ciblés : ${changed.size} modifiés, ${restored.size} préservés`);
}

// Dedicated exact-job scope, verified independently; normal legacy controls stay unchanged.
export function projectBriveAggregates(a,evidence,sourceRoot,phase,draft=false){
  projectAggregates(false,assertBriveEvidence(a,evidence,sourceRoot,phase,{draft}));
}

// Offline preview only: the normal job/legacy path above remains unchanged.
export function projectLorientPreviewAggregates(registry,day) {
  projectAggregates(false, verifyFrozenLorientRetirement(process.cwd(), registry,day), true);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [phase, exportRoot] = process.argv.slice(2);
  if (phase === 'pages' && exportRoot) projectPages(exportRoot);
  else if (phase === 'aggregates') projectAggregates();
  else if (phase === 'temporal-aggregates') projectAggregates(true);
  else stop('usage : pages <export> | aggregates | temporal-aggregates');
}
