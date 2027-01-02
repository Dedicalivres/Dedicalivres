import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
export function projectCatalogue(doc){
 assert.equal(doc.schema,'dedi27.live/1');
 assert(Array.isArray(doc.events)&&doc.events.length>0&&doc.events.length<=10000);
 const ids=new Set();
 const events=doc.events.map(row=>{
  assert(typeof row.id==='string'&&!ids.has(row.id));ids.add(row.id);
  assert(row.eventStatus===undefined||['scheduled','cancelled','rescheduled','postponed'].includes(row.eventStatus),'statut invalide');
  if(['cancelled','postponed'].includes(row.eventStatus))assert(row.registration===false&&!Object.hasOwn(row,'registrationOpen')&&!Object.hasOwn(row,'registrationEnd'),'inscription incohérente');
  const {description,practical,...summary}=row;
  return summary;
 });
 return {...doc,schema:'dedi27.index/1',events};
}
export function generate(root='.'){
 const source=root+'/dedi27/catalogue-public.json';
 const target=root+'/dedi27/catalogue-index.json';
 const doc=JSON.parse(fs.readFileSync(source,'utf8'));
 const index=projectCatalogue(doc);
 fs.writeFileSync(target,JSON.stringify(index)+'\n');
 return {events:index.events.length,full:fs.statSync(source).size,index:fs.statSync(target).size,asOf:index.asOf};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)console.log(JSON.stringify(generate(process.argv[2]||'.')));
