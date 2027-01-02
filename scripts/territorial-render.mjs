import {pulseIds,regionalHighlights,serializePulse} from './territorial-pulse.mjs';
import {qualify,validDate,eventHref} from './territorial-catalog.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=s=>new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'UTC'}).format(new Date(s));
import {territories} from './territorial-directory.mjs';
export {territories};
const territoryHref=p=>new URL(p.canonical).pathname;
const countryHref=p=>territoryHref(territories.find(t=>t.kind==='country'&&t.code===p.code));
export const pilots=territories.filter(p=>['FR-BRE','BE-WAL'].includes(p.id));
export function countryLinks(){return territories.filter(p=>p.kind==='country').map(p=>`<a href="${territoryHref(p)}">${esc(p.label)}</a>`).join(' · ');}
function territoryIntro(p){
 if(p.intro)return p.intro;
 const pilots={
  'FR-BRE':'Dédicalivres rassemble ici les salons du livre, festivals, dédicaces et rencontres littéraires annoncés en Bretagne, en France. Consultez les événements à venir puis les archives régionales.',
  'BE-WAL':'Retrouvez avec Dédicalivres les salons du livre, festivals, dédicaces et rencontres littéraires annoncés en Wallonie, en Belgique. Parcourez les prochains rendez-vous puis les archives du territoire.'
 };
 if(pilots[p.id])return pilots[p.id];
 if(p.kind==='country'){
  const location=({FR:'en France',BE:'en Belgique',CH:'en Suisse',LU:'au Luxembourg',MC:'à Monaco'}[p.code]||`en ${p.country}`);
  return `Dédicalivres rassemble les événements littéraires annoncés ${location} : rendez-vous à venir et archives nationales.`;
 }
 return `Dédicalivres rassemble les événements littéraires annoncés en ${p.label}, ${p.country} : rendez-vous à venir et archives du territoire.`;
}
function navigation(p){
 const siblings=territories.filter(t=>t.kind==='region'&&t.code===p.code);
 return `<nav class="territory-navigation" aria-label="Navigation territoriale"><h2>${p.kind==='country'?'Explorer les régions':'Explorer '+esc(p.country)}</h2>${p.kind==='country'?`<p>${siblings.length?'Sélectionnez une région pour découvrir ses rendez-vous littéraires à venir et ses archives.':'Consultez les rendez-vous littéraires à venir et les archives de ce pays, sans étape régionale supplémentaire.'}</p>`:''}<p>${p.kind==='region'?`<a href="${countryHref(p)}">${esc(p.country)}</a> · `:''}<a href="index.html#agenda">Voir tout l’agenda</a></p><ul>${siblings.map(t=>`<li><a href="${territoryHref(t)}"${t.id===p.id?' aria-current="page"':''}>${esc(t.label)}</a></li>`).join('')}</ul>${p.code==='BE'&&p.kind==='country'?'<p>Les annonces de Flandre sont également accessibles dans l’agenda Belgique, lorsqu’elles sont référencées.</p>':''}${p.kind==='country'?`<p>Autres pays : ${countryLinks()}</p>`:''}</nav>`;
}


export function renderTerritory({p,events,registry,verified={},capturedAt,referenceDate,live=false,archivePageCount,pulseState=null,observePulse=false}){
 const captureDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date(capturedAt));
 const today=referenceDate||captureDate;
 const {accepted}=qualify(events,registry,[],today);
function item(e,featured=false){
 const note=verified[e.id];
 const evidence=note&&['start_date','end_date','city','title'].every(k=>note[k]===e[k])?note:null;
 const venue=evidence?`<p>Lieu : ${esc(evidence.venue)} · <a href="${esc(evidence.source)}">Source organisatrice</a></p>`:'';

 const dates=e.status!=='invalid'&&validDate(e.start_date)?(e.end_date&&e.end_date!==e.start_date?`Du <time datetime="${esc(e.start_date)}">${date(e.start_date)}</time> au <time datetime="${esc(e.end_date)}">${date(e.end_date)}</time>`:`<time datetime="${esc(e.start_date)}">${date(e.start_date)}</time>`):'Dates à confirmer';
 return `<li ${featured?'data-featured-event-id':'data-event-id'}="${esc(e.id)}" data-status="${e.status}"><p class="event-date">${dates}${e.status==='ongoing'?' · En cours':''}${e.status==='registration-cancelled'?' · Inscriptions annulées':''}</p><h3><a href="${eventHref(e)}">${esc(String(e.title||'Événement sans titre').trim())}</a></h3><p>${esc(e.city)} · ${esc(e.type)}</p>${venue}<a href="${eventHref(e)}">Voir la fiche et les options d’agenda</a></li>`;
}
function list(rows,featured=false){return rows.length?`<ul class="territory-list">${rows.map(e=>item(e,featured)).join('\n')}</ul>`:'<p>Aucun événement dans cette catégorie au jour de l’actualisation.</p>';}
 const rows=accepted.filter(e=>p.kind==='country'?e.country_code===p.code:e.territoryId===p.id).sort((a,b)=>(a.start_date||'9999').localeCompare(b.start_date||'9999')||String(a.title||'').localeCompare(String(b.title||''),'fr')||String(a.id).localeCompare(String(b.id)));
 const future=rows.filter(e=>['future','ongoing'].includes(e.status));
 const pulse=pulseIds.has(p.id)&&(observePulse||pulseState)?regionalHighlights(rows,today,pulseState,observePulse):null;
 const spotlight=pulse?.top.length?`<section class="territory-pulse" aria-labelledby="territory-pulse-title"><h2 id="territory-pulse-title">${pulse.weekend?'Ce week-end':'Prochaines rencontres'}</h2>${list(pulse.top,true)}<p><a href="#a-venir">Toutes les rencontres à venir</a></p></section>`:'';
 const dateRange=values=>values[1]&&values[1]!==values[0]?`du ${date(values[0])} au ${date(values[1])}`:date(values[0]);
 const changes=pulse?.changes.length?`<section class="territory-pulse" aria-labelledby="territory-changes-title"><h2 id="territory-changes-title">Nouveautés et changements</h2><ul class="territory-list">${pulse.changes.map(c=>`<li><p><time datetime="${c.on}">${date(c.on)}</time> · ${c.kind==='added'?'Ajouté à l’agenda':c.kind==='dates'?'Dates modifiées':'Ville modifiée'}</p><h3><a href="${eventHref(c.event)}">${esc(c.event.title)}</a></h3>${c.kind==='dates'?`<p><del>${dateRange(c.before)}</del> → ${dateRange(c.after)}</p>`:c.kind==='city'?`<p>${c.before[2]?`<del>${esc(c.before[2])}</del> → `:''}${esc(c.after[2])}</p>`:''}</li>`).join('')}</ul></section>`:'';
 const pulseData=pulse?.state?`<script type="application/json" id="territory-pulse-data">${serializePulse(pulse.state)}</script>`:'';
 const past=rows.filter(e=>e.status==='past');
 const undated=rows.filter(e=>['undated','invalid'].includes(e.status));
 const cancelled=rows.filter(e=>e.status==='registration-cancelled');
 const years=[...new Set(past.map(e=>e.start_date.slice(0,4)))].sort().reverse();
 const archiveRows=p.id==='FR'?[...past].reverse():[];
 const archiveTotal=Math.ceil(archiveRows.length/50);
 const archiveCount=archivePageCount??archiveTotal;
 const archiveFile=n=>`evenements-litteraires-france-archives-${n}.html`;
 const archivePages=p.id==='FR'&&!live?Array.from({length:archiveTotal},(_,index)=>{
  const number=index+1;
  const slice=archiveRows.slice(index*50,number*50);
  const main=`<main id="archive-content" class="container seo-content" data-archive-page="${number}">
 <nav class="territory-breadcrumb" aria-label="Fil d’Ariane"><a href="index.html">Accueil</a><span aria-hidden="true">›</span><a href="/evenements-litteraires-france">France</a><span aria-hidden="true">›</span><span aria-current="page">Archives ${number}</span></nav>
 <h1>Archives des événements littéraires en France — page ${number}</h1><p>Archives du catalogue France, capture du <time datetime="${capturedAt}">${date(captureDate)}</time>. Page ${number} sur ${archiveTotal}.</p>
 <section id="archives" aria-labelledby="archive-title"><h2 id="archive-title">Événements passés</h2>${list(slice)}</section>
 <nav aria-label="Pagination des archives"><p>${number>1?`<a href="${archiveFile(number-1)}">Archives précédentes</a> · `:''}<a href="/evenements-litteraires-france">Retour à l’agenda France</a>${number<archiveTotal?` · <a href="${archiveFile(number+1)}">Archives suivantes</a>`:''}</p></nav></main>`;
  return {file:archiveFile(number),main,ids:slice.map(e=>e.id)};
 }):[];
 const stats={total:rows.length,upcoming:future.length,ongoing:future.filter(e=>e.status==='ongoing').length,past:past.length,undated:undated.length,cancelled:cancelled.length,excluded:0};
 const scopeNote=p.id==='FR'?'Ce total comprend les événements affichés ici et les archives réparties sur les pages liées ci-dessus. Les pages d’archives correspondent à la capture statique indiquée ; une actualisation avec JavaScript peut afficher des compteurs plus récents. Les contrôles de qualité ne retirent aucune annonce publique.':'Ce total correspond exactement aux événements listés sur cette page : à venir ou en cours, passés, sans date et avec inscriptions annulées. Il ne représente pas tous les événements du territoire. Toutes les annonces publiques rattachées à ce territoire dans le catalogue sont reprises ; les contrôles de qualité ne les retirent pas.';
 const main=`<main id="territory-content" class="container seo-content" data-territory-id="${p.id}" data-as-of="${today}">
 <nav class="territory-breadcrumb" aria-label="Fil d’Ariane"><a href="index.html">Accueil</a><span aria-hidden="true">›</span>${p.kind==='region'?`<a href="${countryHref(p)}">${p.country}</a><span aria-hidden="true">›</span>`:''}<span aria-current="page">${p.label}</span></nav>
 ${p.image?`${p.imageWebp?`<picture style="display:block"><source type="image/webp" srcset="${esc(p.imageWebp)}" sizes="(max-width: 1152px) calc(100vw - 32px), 1120px">`:''}<img class="territory-banner" src="${esc(p.image)}" width="${p.imageWidth}" height="${p.imageHeight}" alt="${esc(p.country)} · ${esc(p.label)}" fetchpriority="high">${p.imageWebp?'</picture>':''}`:''}
 <section class="territory-hero"><p class="territory-kicker">Explorer les régions · ${p.country}</p><h1>${esc(p.heading || `Les rendez-vous du livre en ${p.label}`)}</h1><p>${territoryIntro(p)}</p>${pulse?`<p>Catalogue consulté le <time datetime="${capturedAt}">${date(captureDate)}</time>.</p>`:`<p>${p.creation}<br>Dernière actualisation de ce catalogue : <time datetime="${capturedAt}">${date(captureDate)}</time> (capture publique à ${capturedAt.slice(11,16)} UTC).</p>`}</section>
 ${pulse?pulseData+spotlight+changes:navigation(p)}
 ${!pulse&&p.editorial?`<div class="territory-editorial">${p.editorial}</div>`:''}
 <p id="territory-refresh-status" role="status">${live?"Catalogue public actualisé.":"Catalogue enregistré à la date indiquée ci-dessus."}</p><button id="territory-refresh" class="btn-secondary" type="button" hidden>Actualiser le catalogue</button>
 <dl class="territory-stats"><div><dt>Événements référencés ici</dt><dd data-count="total">${stats.total}</dd></div><div><dt>À venir ou en cours</dt><dd data-count="upcoming">${stats.upcoming}</dd></div><div><dt>Dont en cours</dt><dd data-count="ongoing">${stats.ongoing}</dd></div><div><dt>Événements passés</dt><dd data-count="past">${stats.past}</dd></div></dl>
 <nav class="territory-jumps" aria-label="Sections du catalogue"><a href="#a-venir">À venir et en cours</a><a href="#archives">Archives</a><a href="#perimetre">Périmètre et dates</a><a href="index.html#territoires-pilotes">Explorer les pays</a></nav>
 <section id="a-venir" aria-labelledby="upcoming-title"><h2 id="upcoming-title">À venir et en cours</h2>${list(future)}</section>
 <section id="archives" aria-labelledby="archive-title"${p.id==='FR'?` data-archive-pages="${archiveCount}"`:''}><h2 id="archive-title">Archives</h2>${p.id==='FR'?archiveCount?`<p>${stats.past} événements passés. <a href="${archiveFile(1)}">Consulter les archives France (page 1 sur ${archiveCount})</a>.</p>`:'<p>Aucune archive référencée.</p>':years.length?years.map(year=>`<h3>${year}</h3>${list(past.filter(e=>e.start_date.startsWith(year)).reverse())}`).join('\n'):'<p>Aucune archive référencée.</p>'}</section>
 <section id="sans-date"><h2>Dates à confirmer (${stats.undated})</h2>${list(undated)}</section>
 <section id="annules"><h2>Inscriptions annulées (${stats.cancelled})</h2>${list(cancelled)}</section>
 <aside id="perimetre" class="territory-note"><h2>Comprendre ce catalogue</h2>${pulse?`<p>Les rendez-vous terminés passent en archives. Les nouveautés et changements sont signalés lorsqu’ils sont constatés dans l’agenda public. Consultez la fiche avant de vous déplacer.</p>`:`<p>${scopeNote}</p><p>Classement arrêté au ${date(today)}. Un événement reste en cours jusqu’à sa date de fin incluse ; sans date de fin, sa date de début sert de dernier jour. Les inscriptions signalées comme annulées sont isolées. L’annulation de l’événement lui-même n’est pas renseignée par cet extrait : aucun statut « confirmé » n’est déduit de cette absence. Le lieu précis est affiché lorsqu’une source organisatrice a pu être vérifiée ; il n’est pas fourni par cet extrait public. Consultez la fiche et le site de l’organisateur avant de vous déplacer.</p><p>La date d’actualisation correspond à la capture du catalogue, pas à une modification de chaque événement. Avec JavaScript, le catalogue public est relu à l’ouverture et peut être actualisé avec le bouton ci-dessus. Sans JavaScript, les données datées ci-dessus restent consultables. Les listes et les compteurs restent consultables sans JavaScript ; les favoris et les choix d’agenda existants se trouvent sur la fiche de l’événement et nécessitent JavaScript.</p>`}</aside>${pulse?`\n ${navigation(p)}`:''}
 <p><a href="index.html#territoires-pilotes">Explorer les régions</a> · <a href="soumettre.html">Proposer un événement</a></p></main>`;
 return {main,stats,rows,archivePages};
}
