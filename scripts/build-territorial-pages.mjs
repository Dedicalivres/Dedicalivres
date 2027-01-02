import {territories,renderTerritory,countryLinks} from './territorial-render.mjs';
import {analyzeQuality} from './territorial-quality.mjs';
import {readPulse,pulseIds} from './territorial-pulse.mjs';
import {canonicalGeoMap,normalizeTerritorialAnchors} from './territorial-canonical-links.mjs';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {qualify,duplicateGroups,territoryFor} from './territorial-catalog.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const snapshot=read('docs/territoires/catalogue-public.json');
const canonicalLinks=canonicalGeoMap(fs.readFileSync('sitemap.xml','utf8'));
const registry=read('docs/territoires/referentiel.json');
const observations=read('docs/territoires/signalements.json');
const verified=read('docs/territoires/verifications-organisateurs.json');
const referenceDate=process.env.PUBLICATION_REFERENCE_DATE||new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());
if(!/^\d{4}-\d{2}-\d{2}$/.test(referenceDate)||new Date(`${referenceDate}T00:00:00Z`).toISOString().slice(0,10)!==referenceDate)throw Error('PUBLICATION_REFERENCE_DATE invalide');
const modifiedOn=referenceDate;
const countryLocation=p=>({FR:'en France',BE:'en Belgique',CH:'en Suisse',LU:'au Luxembourg',MC:'à Monaco'}[p.code]||`en ${p.country}`);
const seoTitle=p=>p.kind==='country'?`Événements littéraires ${countryLocation(p)} — Dédicalivres`:`Événements littéraires en ${p.label}, ${p.country} — Dédicalivres`;
const ogTitle=p=>p.kind==='country'?`Événements littéraires ${countryLocation(p)}`:`Événements littéraires en ${p.label} — ${p.country}`;
const seoDescription=p=>p.kind==='country'
 ?`Agenda Dédicalivres des salons du livre, festivals, dédicaces et rencontres littéraires à venir ${countryLocation(p)}, avec archives nationales.`
 :`Agenda Dédicalivres des salons du livre, festivals, dédicaces et rencontres littéraires à venir en ${p.label}, ${p.country==='France'?'en France':'en '+p.country}, avec archives régionales.`;
const structuredName=p=>p.kind==='country'?`Agenda des événements littéraires ${countryLocation(p)}`:`Agenda des événements littéraires en ${p.label}, ${p.country}`;
const structuredAbout=p=>p.kind==='country'?{'@type':'Country',name:p.country}:{'@type':'Place',name:p.label,containedInPlace:{'@type':'Country',name:p.country}};
const breadcrumbItems=p=>{
 if(p.kind==='country')return [{name:p.country,item:p.canonical}];
 const countryTerritory=territories.find(candidate=>candidate.kind==='country'&&candidate.code===p.code);
 if(!countryTerritory)throw new Error(`Territoire pays absent pour ${p.label} (${p.code})`);
 return [{name:p.country,item:countryTerritory.canonical},{name:p.label,item:p.canonical}];
};
const issues=analyzeQuality(snapshot.events,registry,observations,referenceDate);
const today=referenceDate;
const {accepted,rejected}=qualify(snapshot.events,registry,observations,today);
// Reuse the existing regional page shell (header, footer, site styles and navigation).
const base=fs.readFileSync('evenements-litteraires-bretagne.html','utf8');
const results=[];
const archiveFiles=new Map();
const liveRegionalFiles=new Set();
const selected=process.argv.includes('--sample')?territories.filter(p=>p.kind==='country'||['FR-BRE','BE-WAL','CH-local-24'].includes(p.id)):territories;
for(const p of selected){
 const pulseState=pulseIds.has(p.id)&&fs.existsSync(p.file)?readPulse(fs.readFileSync(p.file,'utf8')):null;
 const {main,stats,rows,archivePages}=renderTerritory({p,events:snapshot.events,registry,verified,capturedAt:snapshot.capturedAt,referenceDate,pulseState});
 let html=base.replace('href="index.html?country=FR#agenda">France</a>', 'href="evenements-litteraires-france.html">France</a>').replace(/<main[\s\S]*?<\/main>/,main)
 .replace(/<title>[\s\S]*?<\/title>/,`<title>${seoTitle(p)}</title>`)
 .replace(/<meta name="description"[^>]*>/,`<meta name="description" content="${seoDescription(p)}" />`)
 .replace(/<link rel="canonical"[^>]*>/,`<link rel="canonical" href="${p.canonical}" />`)
 .replace(/<meta property="og:(title|description|url)"[^>]*>/g,'')
 .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g,'')
 .replace(/<script\b[^>]*src="(?:https:[^"]*|config\.js[^" ]*|geography\.js[^" ]*|seo-pages\.js[^" ]*|tracking-v4\.js[^" ]*)"[^>]*><\/script>/g,'')
 .replace(/<body[^>]*>/,`<body class="seo-page territorial-page" data-region="${p.label}" data-country-code="${p.code}">`)
 .replace(/\s*<link rel="stylesheet" href="territorial-pages.css"\s*\/>/g,'')
 .replace('</head>',`<link rel="stylesheet" href="territorial-pages.css" />\n<meta property="og:title" content="${ogTitle(p)}" />\n<meta property="og:description" content="${seoDescription(p)}" />\n<meta property="og:url" content="${p.canonical}" />\n<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org','@type':'CollectionPage',name:structuredName(p),description:seoDescription(p),url:p.canonical,inLanguage:'fr-FR',dateModified:modifiedOn,isPartOf:{'@type':'WebSite',name:'Dédicalivres',url:'https://dedicalivres.fr/'},about:structuredAbout(p),breadcrumb:{'@type':'BreadcrumbList',itemListElement:breadcrumbItems(p).map((x,i)=>({'@type':'ListItem',position:i+1,...x}))}})}</script>\n</head>`);
 html=html.replace(/<script[^>]*src="territorial-pages.js"[^>]*><\/script>/g,'').replace('</body>','<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>\n<script src="config.js?v=territorial-live-1"></script>\n<script src="tracking-v4.js?v=p1-static-1"></script>\n<script type="module" src="territorial-pages.js"></script>\n</body>');
 html=html.replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n');
 // Live pilot pages have their own bounded, public-only refresh; never overwrite
 // them with an older Git snapshot during an unrelated event publication.
 if(pulseState) liveRegionalFiles.add(p.file);
 else fs.writeFileSync(p.file,normalizeTerritorialAnchors(html,canonicalLinks,p.file).html);
 for(const archive of archivePages){
  const canonical=`https://dedicalivres.fr/${archive.file}`;
  const title=`Archives des événements littéraires en France — page ${archive.file.match(/\d+(?=\.html$)/)[0]} | Dédicalivres`;
  const description=`Archives des salons du livre, festivals, dédicaces et rencontres littéraires en France. ${title}`;
  const structured={'@context':'https://schema.org','@type':'CollectionPage',name:title,description,url:canonical,inLanguage:'fr-FR',dateModified:modifiedOn,isPartOf:{'@type':'WebSite',name:'Dédicalivres',url:'https://dedicalivres.fr/'}};
  const archiveHtml=html.replace(/<main[\s\S]*?<\/main>/,archive.main)
   .replace(/<title>[\s\S]*?<\/title>/,`<title>${title}</title>`)
   .replace(/<meta name="description"[^>]*>/,`<meta name="description" content="${description}" />`)
   .replace(/<link rel="canonical"[^>]*>/,`<link rel="canonical" href="${canonical}" />`)
   .replace(/<meta property="og:title"[^>]*>/,`<meta property="og:title" content="${title}" />`)
   .replace(/<meta property="og:description"[^>]*>/,`<meta property="og:description" content="${description}" />`)
   .replace(/<meta property="og:url"[^>]*>/,`<meta property="og:url" content="${canonical}" />`)
   .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,`<script type="application/ld+json">${JSON.stringify(structured)}</script>`)
   .replace(/<script[^>]*src="territorial-pages\.js"[^>]*><\/script>\n?/g,'');
  fs.writeFileSync(archive.file,normalizeTerritorialAnchors(archiveHtml,canonicalLinks,archive.file).html);
  archiveFiles.set(archive.file,canonical);
 }
 results.push({...p,...stats,ids:rows.map(e=>e.id)});
}
for(const file of fs.readdirSync('.').filter(f=>/^evenements-litteraires-france-archives-\d+\.html$/.test(f))){
 if(!archiveFiles.has(file))fs.unlinkSync(file);
}
const pages=fs.readdirSync('.').filter(f=>/^evenements-litteraires.*\.html$/.test(f)&&!/^evenements-litteraires-france-archives-\d+\.html$/.test(f)).map(file=>{
 const h=fs.readFileSync(file,'utf8');return {file,region:h.match(/data-region="([^"]*)"/)?.[1]||null,country:h.match(/data-country-code="([^"]*)"/)?.[1]||null,city:h.match(/data-city="([^"]*)"/)?.[1]||null,canonical:h.match(/rel="canonical" href="([^"]*)"/)?.[1]||null};
});
// Keep the earlier historical collision audit; do not scan evenement/.
const previousAudit=read('docs/territoires/audit.json');
const staticIdCollisions=previousAudit.staticIdCollisions;

const currentBase=execFileSync(
 'git',
 ['rev-parse','HEAD'],
 {encoding:'utf8'}
).trim();

const auditBase=
 previousAudit.capturedAt===snapshot.capturedAt
 && previousAudit.base
  ? previousAudit.base
  : currentBase;

const audit={base:auditBase,capturedAt:snapshot.capturedAt,today,total:snapshot.events.length,registryCountries:registry.map(c=>({code:c.code,name:c.name,type:c.subdivisionLabel,territories:c.territories.length})),territoryCounts:registry.flatMap(c=>c.territories.map(t=>({...t,country:c.code,count:snapshot.events.filter(e=>e.country_code===c.code&&e.region===t.label).length}))),pages,duplicateEvents:duplicateGroups(snapshot.events),staticIdCollisions,unknownTerritories:accepted.filter(e=>!territoryFor(e,registry)),notPublic:rejected,qualityIssues:issues,pilots:results.filter(p=>['FR-BRE','BE-WAL'].includes(p.id)),territorialPages:results};
fs.writeFileSync('docs/territoires/audit.json',JSON.stringify(audit,null,2)+'\n');
console.log(JSON.stringify(results.map(({label,total,upcoming,past,excluded})=>({label,total,upcoming,past,excluded})),null,2));

const index=fs.readFileSync('index.html','utf8');
fs.writeFileSync('index.html',index.replace(/<section id="territoires-pilotes"[\s\S]*?<\/section>/,`<section id="territoires-pilotes" class="container seo-text-block" aria-labelledby="territoires-pilotes-title"><h2 id="territoires-pilotes-title">Explorer les régions</h2><p>Pour naviguer par région, sélectionnez d’abord le pays concerné.</p><nav aria-label="Agendas par pays"><p>${countryLinks()}</p></nav></section>`));

const sitemapPath='sitemap.xml';
const sitemapDate=referenceDate;
let sitemap=fs.readFileSync(sitemapPath,'utf8');
for(const p of territories){
 if(liveRegionalFiles.has(p.file))continue;
 const escaped=p.canonical.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const entryPattern=new RegExp(`<url>\\s*<loc>${escaped}<\\/loc>[\\s\\S]*?<\\/url>`);
 const entry=sitemap.match(entryPattern)?.[0];
 if(entry){
  const updated=entry.replace(/<lastmod>[^<]*<\/lastmod>/,`<lastmod>${sitemapDate}</lastmod>`);
  if(updated===entry&&!entry.includes(`<lastmod>${sitemapDate}</lastmod>`))throw new Error(`Entrée territoriale sans lastmod: ${p.canonical}`);
  sitemap=sitemap.replace(entry,updated);
 }else{
  const priority=p.kind==='country'?'0.80':'0.75';
  const added=`  <url>\n    <loc>${p.canonical}</loc>\n    <lastmod>${sitemapDate}</lastmod>\n    <priority>${priority}</priority>\n  </url>\n`;
  sitemap=sitemap.replace('</urlset>',`${added}</urlset>`);
 }
}
// Replace only generated France archive entries; no other sitemap URL changes.
sitemap=sitemap.replace(/  <url>\s*<loc>https:\/\/dedicalivres\.fr\/evenements-litteraires-france-archives-\d+\.html<\/loc>[\s\S]*?<\/url>\n/g,'');
for(const canonical of archiveFiles.values()){
 sitemap=sitemap.replace('</urlset>',`  <url>\n    <loc>${canonical}</loc>\n    <lastmod>${sitemapDate}</lastmod>\n    <priority>0.70</priority>\n  </url>\n</urlset>`);
}
fs.writeFileSync(sitemapPath,sitemap);
