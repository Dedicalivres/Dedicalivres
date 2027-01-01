import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {projectCatalogue} from './build-dedi27-catalogue-index.mjs';
const full=JSON.parse(fs.readFileSync('dedi27/catalogue-public.json'));
const index=JSON.parse(fs.readFileSync('dedi27/catalogue-index.json'));
test('projection exacte, même instant, mêmes événements et ordre',()=>{
 assert.deepEqual(index,projectCatalogue(full));assert.equal(index.events.length,full.events.length);
 assert.equal(index.asOf,full.asOf);assert.equal(index.today,full.today);
 for(let i=0;i<full.events.length;i++){const {description,practical,...summary}=full.events[i];assert.deepEqual(index.events[i],summary);}
});
test('les descriptions et détails restent intégralement dans le catalogue complet',()=>{
 assert(full.events.some(e=>e.description));assert(full.events.some(e=>e.practical));
 assert(index.events.every(e=>!('description' in e)&&!('practical' in e)));
});
test('refuse schéma incorrect, vide et doublons',()=>{
 assert.throws(()=>projectCatalogue({...full,schema:'bad'}));assert.throws(()=>projectCatalogue({...full,events:[]}));
 assert.throws(()=>projectCatalogue({...full,events:[full.events[0],full.events[0]]}));
});
test('le document compact est déterministe et strictement inférieur au document initial',()=>{
 assert.equal(fs.readFileSync('dedi27/catalogue-index.json','utf8'),JSON.stringify(projectCatalogue(full))+'\n');
 assert(fs.statSync('dedi27/catalogue-index.json').size<fs.statSync('dedi27/catalogue-public.json').size);
});
