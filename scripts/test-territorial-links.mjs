import fs from 'node:fs';
import assert from 'node:assert/strict';
import {readPulse,pulseIds} from './territorial-pulse.mjs';
import {territories} from './territorial-render.mjs';
const images=JSON.parse(fs.readFileSync('docs/territoires/images-r2.json'));
for(const p of territories){
 const html=fs.readFileSync(p.file,'utf8');
 assert(html.includes(`href="${p.canonical}"`));assert(html.includes('href="index.html#agenda"'));
 assert.equal((html.match(/<h1>/g)||[]).length,1);
 if(p.kind==='region'){const country=territories.find(x=>x.kind==='country'&&x.code===p.code);assert(country);assert(fs.readFileSync(country.file,'utf8').includes(`href="${new URL(p.canonical).pathname}"`));assert(html.includes(`href="${new URL(country.canonical).pathname}"`));}
 if(p.editorial && !(pulseIds.has(p.id)&&readPulse(html)))assert(html.includes(p.editorial));
 if(p.image)assert(images.some(i=>i.url===p.image&&i.verified));
 else assert(!html.includes('class="territory-banner"'));
 for(const match of html.matchAll(/href="(evenements-litteraires-[^"]+\.html)"/g))assert(fs.existsSync(match[1]),match[1]);
}
assert.equal(territories.filter(p=>p.kind==='country').length,5);
assert.equal(territories.filter(p=>p.kind==='region').length,21);
console.log('PASS 26 pages : maillage, H1, canonical, contenu éditorial et inventaire R2');

const canonicalMap = JSON.parse(
  fs.readFileSync('docs/territoires/event-canonical-map.json', 'utf8')
);

const canonicalMissing = JSON.parse(
  fs.readFileSync('docs/territoires/event-canonical-missing.json', 'utf8')
);

const allTerritorialHtml = territories
  .map(p => fs.readFileSync(p.file, 'utf8'))
  .concat(fs.readdirSync('.').filter(f => /^evenements-litteraires-france-archives-\d+\.html$/.test(f)).map(f => fs.readFileSync(f, 'utf8')))
  .join('\n');

const staticLinks = new Set(
  [...allTerritorialHtml.matchAll(/href="(evenement\/[^"]+\.html)"/g)]
    .map(m => m[1])
);

const pulsePages = territories.filter(p => pulseIds.has(p.id) && readPulse(fs.readFileSync(p.file, 'utf8')));
const dynamicSource = territories.filter(p => !pulsePages.some(x => x.id===p.id)).map(p=>fs.readFileSync(p.file, 'utf8')).concat(fs.readdirSync('.').filter(f => /^evenements-litteraires-france-archives-\d+\.html$/.test(f)).map(f=>fs.readFileSync(f, 'utf8'))).join('\n');
const dynamicIds = new Set([...dynamicSource.matchAll(/event\.html\?id=([0-9a-fA-F-]{36})/g)].map(m=>m[1]));
for(const p of pulsePages)for(const m of fs.readFileSync(p.file, 'utf8').matchAll(/event\.html\?id=([0-9a-fA-F-]{36})/g))assert(canonicalMap[m[1]]||canonicalMissing.some(e=>e.id===m[1]), `Lien dynamique pilote non reconnu : ${m[1]}`);

assert.equal(
  staticLinks.size,
  Object.keys(canonicalMap).length,
  'Chaque mapping canonical doit être utilisé dans les pages territoriales'
);

assert.deepEqual(
  [...dynamicIds].sort(),
  canonicalMissing.map(e => e.id).sort(),
  'Les fallbacks dynamiques doivent correspondre exactement aux événements sans fiche statique'
);

for (const href of staticLinks) {
  assert(
    fs.existsSync(href.replace(/^\//, '')),
    `Fiche statique absente : ${href}`
  );
}

console.log(
  `PASS canonical événements : ${staticLinks.size} statiques, ${dynamicIds.size} fallbacks`
);
