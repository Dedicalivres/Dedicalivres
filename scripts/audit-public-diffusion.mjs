import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {classify,fetchPublicEvents,validDate} from './territorial-catalog.mjs';
export function audit({events,map,sitemap,previews,day}) {
  if(!validDate(day)||!Array.isArray(events)||events.some(e=>!e.id||e.validated!==true||e.rejected!==false))throw Error('Catalogue public invalide');
  const ids=new Map(events.map(e=>[String(e.id),e]));
  if(ids.size!==events.length)throw Error('ID public dupliqué');
  const known=Object.keys(map), paths=Object.values(map);
  if(new Set(paths).size!==paths.length||paths.some(p=>!/^evenement\/[^/]+\.html$/.test(p)||p==='evenement/index.html'))throw Error('Carte canonique invalide');
  const urls=[...sitemap.matchAll(/<loc>https:\/\/dedicalivres\.fr\/([^<]+)<\/loc>/g)].map(m=>m[1]);
  if(new Set(urls).size!==urls.length||urls.length!==paths.length+1||!urls.includes('evenement/index.html')||paths.some(p=>!urls.includes(p)))throw Error('Sitemap et carte canonique incohérents');
  const future=e=>['ongoing','future'].includes(classify(e,day));
  const missing=events.filter(e=>!Object.hasOwn(map,e.id));
  const stale=[];for(const [page,list] of Object.entries(previews))for(const id of list){const e=ids.get(id);if(!e||!future(e)||!Object.hasOwn(map,id))stale.push({page,id});}
  return {date:day,public:events.length,future:events.filter(future).length,canonical:known.length,missing:missing.length,missingFuture:missing.filter(future).length,absent:known.filter(id=>!ids.has(id)).length,stale,ok:!missing.length&&!stale.length&&!known.some(id=>!ids.has(id))};
}
async function main(){
 const config=fs.readFileSync('config.js','utf8');const vals=Object.fromEntries(['supabaseUrl','supabaseAnonKey'].map(k=>[k,config.match(new RegExp(k+String.raw`\s*:\s*["']([^"']+)`))?.[1]]));
 const input=process.argv[2];const events=input?JSON.parse(fs.readFileSync(input)).events:await fetchPublicEvents(vals);const map=JSON.parse(fs.readFileSync('docs/territoires/event-canonical-map.json'));const sitemap=fs.readFileSync('sitemap-evenements.xml','utf8');const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());const previews={};for(const [file,key] of [['index.html','home'],['salons-du-livre.html','salons'],['dedicaces.html','dedicaces']]){const html=fs.readFileSync(file,'utf8');const matched=html.match(new RegExp('<!-- STATIC-EVENT-PREVIEW:'+key+':START -->([\\s\\S]*?)<!-- STATIC-EVENT-PREVIEW:'+key+':END -->'));if(!matched)throw Error('Bloc statique absent: '+file);previews[file]=[...matched[1].matchAll(/data-event-id="([^"]+)"/g)].map(m=>m[1]);}const result=audit({events,map,sitemap,previews,day});console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=2;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
