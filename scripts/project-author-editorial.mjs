// Offline projection of one explicitly reviewed author correction. Never publishes,
// never changes the canonical slug, visual, proof, presence cards or any other author.
import {canonicalUrl,renderAuthorStaticPage,renderAuthorIndexPage,seoDescription} from './author-static-page.mjs';
const stop=m=>{throw Error('STOP projection correction auteur : '+m)};
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const esc=s=>clean(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const validSlug=s=>/^[a-z0-9][a-z0-9-]{0,119}$/.test(s||'');
const eql=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const editable=new Set(['pseudo','profile_type','bio','location','website','shop_url','updated_at']);
function one(s,re){const a=[...s.matchAll(re)];if(a.length!==1)stop('zone absente ou ambiguë : '+re.source);return a[0];}
function replace(s,re,expected,next){const m=one(s,re);if(m[0]!==expected)stop('ancien contenu inattendu : '+re.source);return s.slice(0,m.index)+next+s.slice(m.index+m[0].length);}
const sameReplace=(s,re,oldHtml,newHtml)=>replace(s,re,one(oldHtml,re)[0],one(newHtml,re)[0]);
const cmp=(a,b)=>clean(a).localeCompare(clean(b),'fr',{sensitivity:'base'});
const cardRe=/<article class="event-card author-index-card">[\s\S]*?<\/article>/g;
const indexBody=/<div class="card-body">[\s\S]*?<div class="card-footer">[\s\S]*?<\/div>\s*<\/div>/g;
const heading=/<div class="author-editorial-heading">[\s\S]*?<\/div>/g;
const bio=/<div class="author-bio">[\s\S]*?<\/div>/g;
const actions=/<div class="author-actions">[\s\S]*?<\/div>/g;
const crumbs=/<nav class="detail-back-link" aria-label="Fil d’Ariane">[\s\S]*?<\/nav>/g;
const initials=n=>clean(n).split(/\s+/).slice(0,2).map(p=>p[0]||'').join('').toUpperCase();
function addSort(rows,entry,name){
 const index=rows.findIndex(x=>cmp(name(x),name(entry))>0);return [...rows.slice(0,index<0?rows.length:index),entry,...rows.slice(index<0?rows.length:index)];
}
function replaceJsonScript(html,type,mutate){
 const scripts=[...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].filter(m=>{try{return JSON.parse(m[1])['@type']===type}catch{return false;}});
 if(scripts.length!==1)stop('JSON-LD ambigu : '+type);
 const m=scripts[0],value=JSON.parse(m[1]);mutate(value);
 return html.slice(0,m.index)+'<script type="application/ld+json">'+JSON.stringify(value).replace(/</g,'\\u003c')+'</script>'+html.slice(m.index+m[0].length);
}
function defaultAltOrInitials(html,before,after,card=false){
 if(before.pseudo===after.pseudo)return html;
 const oldName=esc(before.pseudo),newName=esc(after.pseudo),explicit=before.avatar_visual_ref&&before.avatar_visual_ref===before.avatar_url&&before.avatar_visual_alt;
 if(!explicit){
  const needle=card?'alt="Portrait de '+oldName+'"':'alt="'+oldName+'"';
  const next=card?'alt="Portrait de '+newName+'"':'alt="'+newName+'"';
  // Only within the exact author visual element/card image, never an event card.
  const re=card?/<img class="card-image"[^>]+>/g:/<img class="author-avatar"[^>]+>/g;
  const imgs=[...html.matchAll(re)];
  if(imgs.length>1&&card)stop('carte visuelle ambiguë');
  if(imgs.length===1&&imgs[0][0].includes(needle))html=html.slice(0,imgs[0].index)+imgs[0][0].replace(needle,next)+html.slice(imgs[0].index+imgs[0][0].length);
 }
 const oldBadge=card?'<div class="card-image author-avatar-placeholder" aria-hidden="true">'+esc(initials(before.pseudo))+'</div>':'<div class="author-avatar-placeholder">'+esc(initials(before.pseudo))+'</div>';
 const newBadge=card?'<div class="card-image author-avatar-placeholder" aria-hidden="true">'+esc(initials(after.pseudo))+'</div>':'<div class="author-avatar-placeholder">'+esc(initials(after.pseudo))+'</div>';
 if(html.includes(oldBadge)){if(html.split(oldBadge).length!==2)stop('initiales ambiguës');html=html.replace(oldBadge,newBadge);}
 return html;
}
export function projectAuthorEditorial({baseHtml,canonicalHtml,indexHtml,discoveryJson,before,after,referenceDate}){
 if(!before||!after||!(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(before.id||''))||before.id!==after.id||!clean(before.pseudo)||!clean(after.pseudo)||!validSlug(before.slug)||before.slug!==after.slug||before.validated!==true||after.validated!==true||before.published!==true||after.published!==true||before.merged_into||after.merged_into)stop('identité ou publication non conservée');
 for(const k of new Set([...Object.keys(before),...Object.keys(after)]))if(!editable.has(k)&&!eql(before[k],after[k]))stop('champ hors portée : '+k);
 if(!referenceDate||!/^\d{4}-\d{2}-\d{2}$/.test(referenceDate))stop('date de référence requise');
 const slug=before.slug,canonical=canonicalUrl(slug);
 if(!canonicalHtml.includes('data-author-slug="'+slug+'"')||!canonicalHtml.includes('rel="canonical" href="'+canonical+'"'))stop('canonical inattendu');
 // Count only existing distinct public presence cards. They are never regenerated.
 const ids=[...canonicalHtml.matchAll(/<article class="event-card" data-event-id="([^"]+)">/g)].map(m=>m[1]);if(new Set(ids).size!==ids.length)stop('présences dupliquées');
 const events=ids.map(id=>({id,validated:true,rejected:false,start_date:referenceDate,title:'Référence de présence'}));
 const o=renderAuthorStaticPage({baseHtml,author:before,events,generatedAt:referenceDate}),n=renderAuthorStaticPage({baseHtml,author:after,events,generatedAt:referenceDate});
 let fiche=canonicalHtml;
 for(const re of [/<title>[\s\S]*?<\/title>/g,/<meta name="description"[^>]*>/g,/<meta property="og:title"[^>]*>/g,/<meta property="og:description"[^>]*>/g,/<meta name="twitter:title"[^>]*>/g,/<meta name="twitter:description"[^>]*>/g,crumbs,heading,bio,actions])fiche=sameReplace(fiche,re,o.html,n.html);
 fiche=replaceJsonScript(fiche,'Person',person=>{
  if(person.url!==canonical||person['@id']!==canonical+'#person')stop('Person identité incohérente');
  for(const key of ['name','description','homeLocation','sameAs']){
   if(!eql(person[key],o.person[key]))stop('Person ancienne donnée différente : '+key);
   if(n.person[key]===undefined)delete person[key];else person[key]=n.person[key];
  }
 });
 fiche=replaceJsonScript(fiche,'BreadcrumbList',bread=>{
  if(!eql(bread,o.breadcrumb))stop('ancien fil d’Ariane différent');
  bread.itemListElement[2].name=n.breadcrumb.itemListElement[2].name;
 });
 fiche=defaultAltOrInitials(fiche,before,after);
 // Annexed visual caption and presence history remain exactly as read.
 const discovery=JSON.parse(discoveryJson);
 if(discovery.schema!=='dedi27.decouvrir/1'||!Array.isArray(discovery.authors))stop('catalogue découverte invalide');
 if(JSON.stringify(discovery,null,2)+(discoveryJson.endsWith('\n')?'\n':'')!==discoveryJson)stop('catalogue non canonique');
 const oldAuthors=discovery.authors;
 const target=oldAuthors.filter(x=>x.slug===slug);
 if(target.length!==1||target[0].name!==before.pseudo||(target[0].bio||'')!==(before.bio||''))stop('ancienne découverte différente');
 const bySlug=new Map(oldAuthors.map(x=>[x.slug,x]));if(bySlug.size!==oldAuthors.length)stop('annuaire ambigu');
 const cards=[...indexHtml.matchAll(cardRe)];
 if(cards.length!==bySlug.size||cards.map(m=>m[0]).join('\n')!==indexHtml.slice(cards[0].index,cards.at(-1).index+cards.at(-1)[0].length))stop('index auteur incohérent');
 const catalogCards=cards.map(m=>{const link=one(m[0],/<a class="card-link" href="https:\/\/dedicalivres[.]fr\/auteurs\/([a-z0-9-]+)\/">/g),entry=bySlug.get(link[1]);if(!entry||!m[0].includes('<h2 class="card-title">'+esc(entry.name)+'</h2>'))stop('carte/annuaire différents');return {slug:link[1],name:entry.name,html:m[0]};});
 if(new Set(catalogCards.map(c=>c.slug)).size!==cards.length)stop('carte dupliquée');
 const current=catalogCards.find(c=>c.slug===slug);if(!current)stop('carte manquante');
 const oldCard=one(renderAuthorIndexPage({baseHtml,authors:[before]}).html,cardRe)[0],newCard=one(renderAuthorIndexPage({baseHtml,authors:[after]}).html,cardRe)[0];
 let nextCard=sameReplace(current.html,indexBody,oldCard,newCard);nextCard=defaultAltOrInitials(nextCard,before,after,true);
 const nextEntry={...target[0],name:after.pseudo,bio:after.bio||''};
 const nextCards=before.pseudo===after.pseudo?catalogCards.map(c=>c.slug===slug?{...c,html:nextCard}:c):
 addSort(catalogCards.filter(c=>c.slug!==slug),{slug,name:after.pseudo,html:nextCard},c=>c.name);
 const index=indexHtml.slice(0,cards[0].index)+nextCards.map(c=>c.html).join('\n')+indexHtml.slice(cards.at(-1).index+cards.at(-1)[0].length);
 discovery.authors=before.pseudo===after.pseudo?oldAuthors.map(a=>a.slug===slug?nextEntry:a):
 addSort(oldAuthors.filter(a=>a.slug!==slug),nextEntry,a=>a.name);
 const json=JSON.stringify(discovery,null,2)+(discoveryJson.endsWith('\n')?'\n':'');
 return {['auteurs/'+slug+'/index.html']:fiche,'auteurs/index.html':index,'dedi27/decouvrir-public.json':json};
}
