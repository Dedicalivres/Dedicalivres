import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {fetchPublicEvents,validDate} from './territorial-catalog.mjs';
import {readPulse,pulseIds,parisDay} from './territorial-pulse.mjs';
import {renderTerritory,territories} from './territorial-render.mjs';
import {retirementIds} from '../event-retirements.js';

const readJSON=path=>JSON.parse(fs.readFileSync(path,'utf8'));
export const pages=territories.filter(p=>pulseIds.has(p.id));
const mainPattern=/<main\b[^>]*id="territory-content"[\s\S]*?<\/main>/g;
const stable=html=>html.replace(/<script type="application\/json" id="territory-pulse-data">[^<]+<\/script>/g,'')
 .replace(/data-as-of="[^"]+"/g,'')
 .replace(/<p>Catalogue consulté le <time[^>]*>[^<]+<\/time>\.<\/p>/g,'');

export function planRegionalPulse({events,registry,verified,retired,today,read}){
 if(!validDate(today)||!events.length||events.some(e=>e.validated!==true||e.rejected!==false))throw Error('Catalogue public incomplet ou non conforme');
 const publicEvents=events.filter(e=>!retired.has(String(e.id)));
 let sitemap=read('sitemap.xml');
 const out=new Map();
 for(const p of pages){
  const html=read(p.file), matches=[...html.matchAll(mainPattern)];
  if(matches.length!==1||!matches[0][0].includes('data-territory-id="'+p.id+'"')
    ||!html.includes('rel="canonical" href="'+p.canonical+'"'))throw Error('Page territoriale inattendue : '+p.file);
  const old=matches[0][0], pulseState=readPulse(old);
  const rendered=renderTerritory({p,events:publicEvents,registry,verified,capturedAt:today,referenceDate:today,pulseState,observePulse:true});
  if(!rendered.stats.total)throw Error('Catalogue régional vide : '+p.label);
  let main=rendered.main.replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n');
  const changed=stable(old)!==stable(main);
  if(!changed){
   main=main.replace(/data-as-of="[^"]+"/,old.match(/data-as-of="[^"]+"/)?.[0]??'');
   const previousDate=old.match(/<p>Catalogue consulté le <time[^>]*>[^<]+<\/time>\.<\/p>/)?.[0];
   if(previousDate)main=main.replace(/<p>Catalogue consulté le <time[^>]*>[^<]+<\/time>\.<\/p>/,previousDate);
  }
  let result=html.replace(mainPattern,()=>main);
  if(changed){
   result=result.replace(/("dateModified":")[0-9-]+"/,(_m,prefix)=>prefix+today+'"');
   const url=p.canonical.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
   const entry=new RegExp('<url>\\s*<loc>'+url+'<\\/loc>[\\s\\S]*?<\\/url>','g');
   const hits=[...sitemap.matchAll(entry)];
   if(hits.length!==1||!/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(hits[0][0]))throw Error('Sitemap territorial inattendu');
   sitemap=sitemap.replace(entry,node=>node.replace(/<lastmod>[^<]+<\/lastmod>/,'<lastmod>'+today+'</lastmod>'));
  }
  if(result!==html)out.set(p.file,result);
 }
 if(sitemap!==read('sitemap.xml'))out.set('sitemap.xml',sitemap);
 return out;
}

async function cli(){
 const src=fs.readFileSync('config.js','utf8');
 const config=Object.fromEntries(['supabaseUrl','supabaseAnonKey'].map(k=>[k,src.match(new RegExp(k+String.raw`\s*:\s*["']([^"']+)`))?.[1]]));
 if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.supabaseUrl||'')||!config.supabaseAnonKey)throw Error('Configuration publique invalide');
 const events=await fetchPublicEvents(config);
 const retired=retirementIds(readJSON('event-retirements.json'));
 const out=planRegionalPulse({events,retired,today:parisDay(),registry:readJSON('docs/territoires/referentiel.json'),
  verified:readJSON('docs/territoires/verifications-organisateurs.json'),read:p=>fs.readFileSync(p,'utf8')});
 for(const [path,html] of out)fs.writeFileSync(path,html);
 console.log('Agendas régionaux : '+(out.size?[...out.keys()].join(', '):'inchangés'));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await cli();
