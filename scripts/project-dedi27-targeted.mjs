// Plan only. Never write into a checkout or accept a caller-supplied scope.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {readIsolation,hash} from './targeted-source-isolation.mjs';
import {FIELDS} from './publication-source-reader.mjs';
import {PUBLIC_EVENT_FIELDS,validDate} from './territorial-catalog.mjs';
import {assertCatalog,assertManifest,parseJobs} from './project-targeted-publication.mjs';
import {projectCatalogue} from './build-dedi27-catalogue-index.mjs';
import {projectSelectedAuthorEvents} from './project-selected-author-events.mjs';
import {renderEvent} from './author-static-page.mjs';

const check=(ok,message)=>{if(!ok)throw Error('STOP DEDI27 : '+message);};
const extra=['lat','lng','registration_enabled','registration_open_date','registration_deadline'];
const fields=FIELDS.split(',');
export const selectedFields=[...fields,...extra];
const pick=(row,keys)=>Object.fromEntries(keys.map(k=>[k,row[k]]));
const order=(a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id);
const prefix='dedi27/donnees/';
const full='dedi27/catalogue-public.json', index='dedi27/catalogue-index.json';
const address='dedi27/adresses-publiques.json', geo='dedi27/cartographie/localities.json';
const profile=(slug,period)=>prefix+'profils/'+slug+'-'+period+'.json';

// Independent supplement. A trusted reader must return one fresh public row per
// selected UUID, including FIELDS to detect a race between the two captures.
export async function supplement(proof,readOne) {
  check(proof && typeof readOne==='function','lecture supplémentaire indisponible');
  const rows=[];
  for(const {event_id:id} of proof.selected) {
    const result=await readOne(id,[...selectedFields]);
    check(Array.isArray(result)&&result.length===1 && result[0]?.id===id,'lecture sélectionnée ambiguë');
    rows.push(result[0]);
  }
  return {isolation:hash(proof),rows};
}

export function statusManifest(doc={version:1,events:{}}) {
  check(doc?.version===1&&doc.events&&typeof doc.events==='object'&&!Array.isArray(doc.events),'manifeste statut invalide');
  return doc.events;
}
export function applyVerifiedStatus(event,old,proofs,canonical) {
  const p=proofs[event.id];
  if(p!==undefined){
    check(p&&p.status==='EventCancelled'&&p.title===event.title&&event.title.startsWith('Annulé :')&&
      p.city===event.town&&p.date_start===event.date&&p.date_end===event.end&&p.canonical===canonical&&
      /^evenement\/[a-z0-9-]+\.html$/.test(canonical)&&Array.isArray(p.description_evidence)&&p.description_evidence.length>0&&
      p.description_evidence.every(t=>typeof t==='string'&&t.length>0&&(event.description||'').includes(t))&&
      typeof p.source==='string'&&p.source.startsWith('https://'),'preuve statut à requalifier '+event.id);
    event.eventStatus='cancelled';
  } else if(old&&Object.hasOwn(old,'eventStatus')){
    check(['scheduled','rescheduled','postponed'].includes(old.eventStatus)&&
      ['title','town','date','end','description'].every(k=>old[k]===event[k]),'statut à requalifier '+event.id);
    event.eventStatus=old.eventStatus;
  }
  if(['cancelled','postponed'].includes(event.eventStatus)){
    event.registration=false;delete event.registrationOpen;delete event.registrationEnd;
  }
  return event;
}

export function project(row,old,proofs={},canonical) {
  const {id,title,type,city,region,country_code:country,start_date:date,description,lat,lng}=row;
  const end=row.end_date??date;
  check(validDate(date)&&validDate(end)&&end>=date&&[title,type,country,city].every(s=>typeof s==='string'&&s.trim())
    && (description===null||typeof description==='string'),'fiche incomplète '+id);
  const event={id,title,type,area:region||'',country,town:city,date,end};
  if(description)event.description=description;
  check(typeof row.registration_enabled==='boolean','inscription inconnue');
  check([null,'annule','cloture','complet','closed','cancelled'].includes(row.registration_force_status),'statut non qualifié');
  event.registration=row.registration_enabled && row.registration_force_status===null;
  const open=row.registration_open_date, close=row.registration_deadline;
  check([open,close].every(v=>v===null||validDate(v))&&(!open||!close||open<=close),'dates inscription');
  if(event.registration&&open)event.registrationOpen=open;
  if(event.registration&&close)event.registrationEnd=close;
  if(lat!==null||lng!==null){
    check(Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180&&(lat||lng),'coordonnées invalides');
    event.point=[lat,lng];
  }
  applyVerifiedStatus(event,old,proofs,canonical);
  if(old){
    check(!old.description||description,'description perdue');
    check(!old.point||event.point,'position perdue');
    for(const k of ['time','venue','practical'])if(Object.hasOwn(old,k)){
      check(['country','area','town','date','end','description'].every(f=>old[f]===event[f]),'enrichissement à requalifier '+id);
      event[k]=old[k];
    }
    check(Object.keys(old).every(k=>Object.hasOwn(event,k)||['registrationOpen','registrationEnd'].includes(k)),'champ perdu');
  }
  for(const [key,re] of [['venue',/^Lieu[ \t]*:[ \t]*(.{3,250})$/gmi],['time',/^Horaire annoncé[ \t]*:[ \t]*((?:[01]\d|2[0-3]):[0-5]\d)[ \t]*$/gmi]]){
    const values=new Set([...(description||'').matchAll(re)].map(m=>m[1].trim()));
    if(!event[key]&&values.size===1)event[key]=[...values][0];
  }
  return event;
}

// base is an immutable Map of Git paths to bytes from proof.base. Author HTML
// comes from the already generated public pages, never from a DB-only join.
export function plan({base,snapshot,mapping,proof,details,pages,day}) {
  const read=p=>JSON.parse(base.get(p).toString());
  check(/<html\s[^>]*data-dedi27-release="1"(?:\s|>)/.test(base.get('index.html').toString()),'version inactive');
  check(proof&&details?.isolation===hash(proof),'preuve supplémentaire absente ou incohérente');
  const {allowed,rows}=parseJobs(JSON.stringify(proof.selected));
  check(allowed.size===rows.length&&rows.every(j=>['edit','validation'].includes(j.reason)),'lot hors périmètre');
  const before=read('docs/territoires/catalogue-public.json');
  const previous=read('docs/territoires/event-canonical-map.json');
  const statusProofs=statusManifest(base.has('scripts/event-publisher/verified-event-status.json')?read('scripts/event-publisher/verified-event-status.json'):undefined);
  const historical=read('docs/territoires/event-canonical-historical.json');
  const legacy=new Set(Object.keys(read('scripts/event-publisher/legacy-enriched-events.json').events));
  const {after}=assertCatalog(before,snapshot,allowed);
  check(same(Object.keys(mapping).sort(),[...after.keys()].sort()),'canonical incomplet');
  check(Object.values(mapping).every(p=>/^evenement\/[a-z0-9-]+\.html$/.test(p)&&p!=='evenement/index.html'&&!Object.values(historical).includes(p)),'URL interdite');
  assertManifest(previous,Object.fromEntries(Object.entries(mapping).map(([id,p])=>[id,p.slice(10,-5)])),allowed,legacy);
  const cat=read(full), addresses=read(address), registry=read(geo);
  check(validDate(day)&&day===cat.today&&day<cat.before,'rotation séparée requise');
  check(Number.isFinite(Date.parse(snapshot.capturedAt))&&Date.parse(snapshot.capturedAt)>=Date.parse(cat.asOf),'capture invalide');
  check(same(addresses.events,Object.fromEntries(Object.entries(previous).map(([id,p])=>[id,'/'+p]))),'adresses initiales');
  const events=new Map(), changes=new Map();
  function put(path,doc,compact=false){
    if(!base.has(path)||!same(read(path),doc))changes.set(path,Buffer.from(JSON.stringify(doc,null,compact?0:2)+'\n'));
  }
  for(const path of base.keys())if(path.startsWith(prefix+'fiches/')){
    for(const [id,e] of Object.entries(read(path).events)){
      check(id===e.id&&!events.has(id)&&path===prefix+'fiches/'+id.slice(0,2)+'.json','shard incohérent');
      events.set(id,e);
    }
  }
  check(same([...events.keys()].sort(),Object.keys(previous).sort()),'corpus initial incomplet');
  check(details.rows.length===allowed.size,'nombre de compléments');
  for(const {event_id:id,reason} of rows){
    check(!legacy.has(id)&&!Object.hasOwn(historical,id)&&!proof.deferred[id]&&(events.has(id)||reason==='validation'),'sélection protégée ou ajout interdit');
    const source=proof.source.filter(r=>r.id===id), selected=details.rows.filter(r=>r.id===id);
    check(source.length===1&&selected.length===1,'source sélectionnée ambiguë');
    const r=selected[0];
    check([...fields,...extra].every(k=>Object.hasOwn(r,k)),'complément incomplet');
    check(r.validated===true&&r.rejected===false&&same(pick(r,fields),source[0])&&same(pick(r,PUBLIC_EVENT_FIELDS.split(',')),after.get(id)),'source et snapshot divergent');
    const e=project(r,events.get(id),statusProofs,mapping[id]), verified=registry.verifiedEvents[id];
    if(verified)check(e.end>=day&&['country','area','town','date','venue','description'].every(k=>(e[k]??'')===(verified[k]??''))&&(!e.point||same(e.point,verified.point)),'position vérifiée à requalifier');
    check(verified||registry.localities[JSON.stringify([e.country,e.area,e.town])],'localité sans preuve communale ni lieu vérifié exact, point brut insuffisant');
    events.set(id,e);
    addresses.events[id]='/'+mapping[id];
  }
  for(const key of new Set([...allowed].map(id=>id.slice(0,2)))){
    const path=prefix+'fiches/'+key+'.json';
    const doc=base.has(path)?read(path):{schema:'dedi27.fiches/1',events:{}};
    for(const id of allowed)if(id.startsWith(key))doc.events[id]=events.get(id);
    put(path,doc);
  }
  cat.asOf=registry.catalogueAsOf=snapshot.capturedAt;
  cat.events=[...events.values()].filter(e=>e.end>=day).sort(order);
  put(full,cat);put(index,projectCatalogue(cat),true);put(address,addresses);put(geo,registry,true);
  const months=new Map();
  for(const e of [...events.values()].filter(e=>e.end<day).sort(order).reverse()){
    const month=e.date.slice(0,7);
    if(!months.has(month))months.set(month,[]);
    months.get(month).push(e);
  }
  const archives=new Set([...base.keys()].filter(p=>p.startsWith(prefix+'archives/')));
  for(const [month,list] of months)for(let n=0;n<list.length;n+=60)archives.add(prefix+'archives/'+month+'-'+n+'.json');
  for(const path of archives){
    const [,period,offset]=path.match(/\/(\d{4}-\d\d)-(\d+)\.json$/), n=Number(offset), list=months.get(period)||[];
    put(path,{schema:'dedi27.archives/1',period,events:list.slice(n,n+60),next:n+60<list.length?n+60:null});
  }
  check(Array.isArray(proof.author_source),'preuve auteur absente');
  const slugs=new Set([...base.keys()].filter(p=>p.startsWith(prefix+'profils/')).map(p=>p.match(/\/([a-z0-9-]+)-(?:avenir|passes)\.json$/)[1]));
  check(same([...slugs].sort(),proof.author_source.map(a=>a.author.slug).sort()),'catalogue auteur incomplet');
  for(const {author,events:links} of proof.author_source){
    const slug=author.slug, html=pages.get('auteurs/'+slug+'/index.html');
    check(author.validated===true&&author.published===true&&!author.merged_into&&html?.includes('data-author-slug="'+slug+'"'),'profil public incohérent');
    const previousHtml=base.get('auteurs/'+slug+'/index.html').toString();
    if(html!==previousHtml)check(projectSelectedAuthorEvents(previousHtml,html,allowed,mapping)===html,'profil éditorial ou carte tierce modifié');
    const docs=['avenir','passes'].map(period=>read(profile(slug,period)));
    for(const id of allowed){
      const linked=links.filter(e=>e.id===id), old=docs.flatMap(d=>d.events.filter(e=>e.id===id));
      const cards=[...html.matchAll(/<article class="event-card" data-event-id="([^"]+)">[\s\S]*?<\/article>/g)].filter(m=>m[1]===id);
      check(old.length<=1&&linked.length===cards.length&&linked.length<=1&&(!old.length||linked.length),'présence absente ou ambiguë');
      if(!linked.length)continue;
      check(html.split('data-event-id="'+id+'"').length===2,'identité de carte ambiguë');
      const keys='id,title,city,country_code,region,start_date,end_date,type,image_url,validated,rejected'.split(',');
      check(same(linked[0],pick(details.rows.find(r=>r.id===id),keys))&&cards[0][0]===renderEvent(linked[0],'/'+mapping[id])&&cards[0][0].includes('href="/'+mapping[id]+'"'),'carte non prouvée');
      const e=events.get(id);
      if(old.length){
        const {presenceVerified,...previousCard}=old[0];
        const initial=read(prefix+'fiches/'+id.slice(0,2)+'.json').events[id];
        check(typeof presenceVerified==='boolean'&&same(previousCard,initial),'enrichissement propre au profil à requalifier');
      }
      for(const doc of docs){
        const position=doc.events.findIndex(x=>x.id===id);
        if((doc.period==='avenir')===(e.end>=day)){
          const card={...e,presenceVerified:old[0]?.presenceVerified??false};
          if(position<0)doc.events.push(card);
          else doc.events[position]=card;
        }else if(position>=0)doc.events.splice(position,1);
        doc.events.sort((a,b)=>(doc.period==='avenir'?1:-1)*a.date.localeCompare(b.date));
        put(profile(slug,doc.period),doc);
      }
    }
  }
  return changes;
}

export function verify(input,actual){
  const expected=plan(input);
  check(same([...expected.keys()].sort(),[...actual.keys()].sort()),'périmètre différent');
  for(const [path,bytes] of expected)check(bytes.equals(actual.get(path)),'octets différents '+path);
  return Object.fromEntries([...expected].sort(([a],[b])=>a.localeCompare(b)).map(([p,b])=>[p,{bytes:b.length,sha256:hash(b)}]));
}

// Bind every consumed baseline byte to the commit validated by readIsolation.
export function assertBase(base,commit){
  const paths=['index.html','docs/territoires/catalogue-public.json','docs/territoires/event-canonical-map.json',
    'docs/territoires/event-canonical-historical.json','scripts/event-publisher/legacy-enriched-events.json','scripts/event-publisher/verified-event-status.json',
    'dedi27/donnees',geo,full,index,address,'auteurs'];
  const records=execFileSync('git',['ls-tree','-r','-z',commit,'--',...paths],{encoding:'utf8'}).split('\0').filter(Boolean);
  const seen=new Set();
  for(const record of records){
    const [meta,path]=record.split('\t');
    if(path.startsWith('auteurs/')&&!/^auteurs\/[^/]+\/index\.html$/.test(path))continue;
    const bytes=base.get(path);
    check(Buffer.isBuffer(bytes)&&meta.startsWith('100644 blob '),'base absente ou mode inattendu '+path);
    const oid=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    check(oid===meta.split(' ')[2],'base altérée '+path);
    seen.add(path);
  }
  check(seen.size===base.size,'fichier hors base');
}

// No fallback to unsealed rows. The caller must supply a fresh independent read.
export async function checkedPlan(input,readOne){
  const proof=readIsolation();
  check(proof,'isolation absente');
  assertBase(input.base,proof.base);
  const details=await supplement(proof,readOne);
  check(same(details,input.details),'complément modifié');
  return plan({...input,proof,details});
}
