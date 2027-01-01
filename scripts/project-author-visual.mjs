// Offline, targeted visual projection. This module never fetches, writes or publishes.
// A caller must first read back the approved author and seal the exact old visual.
// The authority to publish the three returned files is a separate human decision.
import {publicVisual,canonicalUrl} from './author-static-page.mjs';
const esc=value=>String(value??'').replace(/\s+/g,' ').trim().replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const stop=m=>{throw Error('STOP projection du visuel auteur : '+m)};
const one=(source,re,change)=>{const all=[...source.matchAll(re)];if(all.length!==1)stop('zone absente ou ambiguë');return source.slice(0,all[0].index)+change(all[0])+source.slice(all[0].index+all[0][0].length);};
const initials=name=>String(name).split(/\s+/).slice(0,2).map(p=>p[0]||'').join('').toUpperCase();
const validRef=ref=>{if(!ref)return false;try{const u=new URL(ref);return u.protocol==='https:'&&u.hostname==='pub-45a59368068e48578d3b1a1bb519c543.r2.dev'&&/^\/author-portraits\//.test(u.pathname)&&!u.username&&!u.password&&!u.search&&!u.hash}catch{return false}};
export function projectAuthorVisual({canonicalHtml,indexHtml,discoveryJson,author,before,operation='replace',approvedRef}){
 if(author?.validated!==true||author?.published!==true||author.merged_into||!(/^[a-z0-9][a-z0-9-]{0,119}$/.test(author.slug||''))||!author.pseudo)stop('profil non public ou identité invalide');
 const visual=publicVisual(author),name=author.pseudo,slug=author.slug,canonical=canonicalUrl(slug);
 // The new image must be a validated R2 reference with explicit metadata.
 if(!['replace','remove','restore'].includes(operation))stop('opération inconnue');
 if(operation==='replace'&&(!validRef(visual.url)||!visual.label||author.avatar_visual_ref!==author.avatar_url))stop('visuel non documenté');
 if(operation==='remove'&&visual.url!==null)stop('retrait non confirmé');
 if(operation==='restore'&&(approvedRef!==author.avatar_url||visual.url&&(!/^https:\/\//.test(visual.url))))stop('restauration non scellée');
 if(!before||before.slug!==slug||!Object.hasOwn(before,'url')||!Object.hasOwn(before,'label')||before.url!==null&&typeof before.url!=='string')stop('ancienne référence non scellée');
 const old=before.url?esc(before.url):null,oldImage=old||'https://dedicalivres.fr/logo.png';
 const image=visual.url||'https://dedicalivres.fr/logo.png';
 const i=initials(name),oldName=esc(name),newLabel=visual.label?esc(visual.label):esc(name);const cardLabel=visual.label?esc(visual.label):esc('Portrait de '+name);
 if(!canonicalHtml.includes('data-author-slug="'+slug+'"')||!canonicalHtml.includes('rel="canonical" href="'+canonical+'"'))stop('canonical inattendu');
 let fiche=one(canonicalHtml,/<div class="author-visual">(<img class="author-avatar" src="([^"]*)" alt="[^"]*"\s*\/?>|<div class="author-avatar-placeholder">[^<]*<\/div>)(<div class="author-visual-wash" aria-hidden="true"><\/div><\/div>)/g,m=>{
   if((m[2]||null)!==old)stop('ancienne photo de fiche différente');
   return '<div class="author-visual">'+(visual.url?'<img class="author-avatar" src="'+esc(visual.url)+'" alt="'+newLabel+'" />':'<div class="author-avatar-placeholder">'+esc(i)+'</div>')+m[3];
 });
 // Dedicated note, never alter bio, presence history or unrelated author notes.
 if(before.label){
  const legacy='<p class="author-note">'+esc(before.label)+'</p>';
  const typed='<p class="author-note" data-author-visual-label="true">'+esc(before.label)+'</p>';
  if((fiche.split(legacy).length-1)+(fiche.split(typed).length-1)!==1 && before.kind==='oeuvre')stop('légende précédente introuvable');
  fiche=fiche.replace(legacy,'').replace(typed,'');
 }
 if(visual.url&&visual.kind==='oeuvre'){
  fiche=one(fiche,/(<div class="author-editorial-heading">[\s\S]*?<\/div>)(\s*<div class="author-bio">)/g,m=>m[1]+'<p class="author-note" data-author-visual-label="true">'+newLabel+'</p>'+m[2]);
 }
 for(const [key,attr] of [['og:image','property'],['twitter:image','name']]){
  const re=new RegExp('(<meta '+attr+'="'+key+'" content=")([^"]+)("\\s*\\/?>)','g');
  fiche=one(fiche,re,m=>{if(m[2]!==oldImage)stop('ancienne image de partage différente');return m[1]+esc(image)+m[3];});
 }
 const persons=[...fiche.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].filter(m=>{try{return JSON.parse(m[1])['@type']==='Person'}catch{return false;}});
 if(persons.length!==1)stop('Person ambigu');
 const pm=persons[0],person=JSON.parse(pm[1]);
 if(person.url!==canonical||(person.image!==undefined&&person.image!==before.url&&person.image!=='https://dedicalivres.fr/logo.png'))stop('Person ancien incohérent');
 if(visual.kind==='oeuvre'||!visual.url)delete person.image;else person.image=visual.url;
 fiche=fiche.slice(0,pm.index)+'<script type="application/ld+json">'+JSON.stringify(person).replace(/</g,'\\u003c')+'</script>'+fiche.slice(pm.index+pm[0].length);
 const cards=[...indexHtml.matchAll(/<article class="event-card author-index-card">[\s\S]*?<\/article>/g)].filter(m=>m[0].includes('href="'+canonical+'"'));
 if(cards.length!==1)stop('carte auteur ambiguë');
 const cm=cards[0];
 const card=one(cm[0],/(<img class="card-image" src="([^"]*)" alt="[^"]*" loading="lazy"\s*\/?>|<div class="card-image author-avatar-placeholder" aria-hidden="true">[^<]*<\/div>)/g,m=>{
   if((m[2]||null)!==old)stop('ancienne photo index différente');
   return visual.url?'<img class="card-image" src="'+esc(visual.url)+'" alt="'+cardLabel+'" loading="lazy" />':'<div class="card-image author-avatar-placeholder" aria-hidden="true">'+esc(i)+'</div>';
 });
 const index=indexHtml.slice(0,cm.index)+card+indexHtml.slice(cm.index+cm[0].length);
 const catalogue=JSON.parse(discoveryJson);
 if(catalogue.schema!=='dedi27.decouvrir/1'||!Array.isArray(catalogue.authors))stop('catalogue découverte inattendu');
 const matches=catalogue.authors.filter(x=>x.slug===slug);
 if(matches.length!==1||matches[0].name!==name||(matches[0].portrait||null)!==before.url||(matches[0].visualLabel||null)!==before.label)stop('ancienne découverte différente');
 const target=matches[0];target.portrait=visual.url||null;
 if(visual.label&&visual.url)target.visualLabel=visual.label;else delete target.visualLabel;
 const updated=JSON.stringify(catalogue,null,2)+(discoveryJson.endsWith('\n')?'\n':'');
 // The file is deliberately maintained in its established pretty JSON format.
 if(JSON.stringify(JSON.parse(discoveryJson),null,2)+(discoveryJson.endsWith('\n')?'\n':'')!==discoveryJson)stop('format découverte non canonique');
 return {['auteurs/'+slug+'/index.html']:fiche,'auteurs/index.html':index,'dedi27/decouvrir-public.json':updated};
}
