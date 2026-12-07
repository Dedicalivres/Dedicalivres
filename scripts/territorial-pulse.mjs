import {validDate} from './territorial-catalog.mjs';

export const pulseIds=new Set(['FR-BRE','FR-local-10']);
export const parisDay=(time=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(time);
const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const signature=e=>[e.start_date,e.end_date||e.start_date,String(e.city||'').trim()];
const current=(e,today)=>validDate(e.start_date)&&validDate(e.end_date||e.start_date)
 && (e.end_date||e.start_date)>=today && ['ongoing','future'].includes(e.status);

export function readPulse(html=''){
 const match=html.match(/<script type="application\/json" id="territory-pulse-data">([^<]+)<\/script>/);
 if(!match)return null;
 const state=JSON.parse(match[1]);
 if(state.version!==1||!Array.isArray(state.seen)||!Array.isArray(state.changes))throw Error('État territorial invalide');
 return state;
}
export function serializePulse(state){
 return JSON.stringify(state).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
}

export function regionalHighlights(rows,today,previous=null,observe=false){
 if(!validDate(today))throw Error('Date territoriale invalide');
 const candidates=rows.filter(e=>current(e,today));
 const byId=new Map(candidates.map(e=>[String(e.id),e]));
 const weekday=new Date(today+'T00:00:00Z').getUTCDay();
 const sat=shift(today,weekday===0?-1:6-weekday),sun=shift(sat,1);
 const weekend=candidates.filter(e=>e.start_date<=sun&&(e.end_date||e.start_date)>=sat);
 const seen=candidates.map(e=>[String(e.id),signature(e)]).sort((a,b)=>a[0].localeCompare(b[0]));
 const prior=new Map(previous?.seen??[]);
 const changes=new Map((previous?.changes??[]).filter(c=>byId.has(c.id)&&c.on>=shift(today,-7)&&c.on<=today
   && JSON.stringify(c.after)===JSON.stringify(signature(byId.get(c.id)))).map(c=>[c.id,c]));
 if(observe&&previous)for(const [id,after] of seen){
  const before=prior.get(id);
  if(!before||JSON.stringify(before)!==JSON.stringify(after)){
   changes.set(id,{id,on:today,kind:!before?'added':before[0]!==after[0]||before[1]!==after[1]?'dates':'city',before:before??null,after});
  }
 }
 const ordered=[...changes.values()].sort((a,b)=>b.on.localeCompare(a.on)||a.id.localeCompare(b.id));
 return {weekend:weekend.length>0,top:(weekend.length?weekend:candidates).slice(0,5),
  changes:ordered.slice(0,4).map(c=>({...c,event:byId.get(c.id)})),
  state:observe?{version:1,seen,changes:ordered}:previous};
}
