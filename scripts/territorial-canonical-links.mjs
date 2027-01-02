const ORIGIN='https://dedicalivres.fr';
export function canonicalGeoMap(sitemap){
 const paths=[...sitemap.matchAll(/<loc>https:\/\/dedicalivres\.fr\/(evenements-litteraires-[a-z-]+)<\/loc>/g)].map(m=>m[1]);
 if(!paths.length||new Set(paths).size!==paths.length)throw Error('Sitemap territorial absent ou doublon');
 return new Map(paths.map(path=>['/'+path+'.html','/'+path]));
}
function canonicalHref(href,map,pagePath){
 if(!/\.html(?:[?#]|$)/i.test(href))return href;
 let resolved;
 try{resolved=new URL(href,ORIGIN+'/'+pagePath);}catch{return href;}
 if(resolved.origin!==ORIGIN||resolved.username||resolved.password||!map.has(resolved.pathname))return href;
 const suffix=href.match(/([?#][\s\S]*)$/)?.[1]||'';
 return map.get(resolved.pathname)+suffix;
}
export function normalizeTerritorialAnchors(html,map,pagePath){
 let changes=0;
 // Do not touch scripts, comments, styles, canonical links, JSON-LD or ordinary text.
 const output=html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<a\b[^>]*>/gi,tag=>{
  if(!/^<a\b/i.test(tag))return tag;
  return tag.replace(/(\s+href\s*=\s*)(["'])(.*?)\2/i,(all,prefix,quote,href)=>{
   const next=canonicalHref(href,map,pagePath);if(next===href)return all;
   changes++;return prefix+quote+next+quote;
  });
 });
 return {html:output,changes};
}
