import {test} from 'node:test';import assert from 'node:assert/strict';
import {collectFreshness,inWindow} from '../admin-v12/agenda-fraicheur-liste.mjs';
const rows=Array.from({length:367},(_,i)=>({id:String(i),start_date:'2027-01-02'}));
const get=(a,b)=>({data:rows.slice(a,b+1),count:rows.length,error:null});
test('367 rencontres : deux pages, liste complète et sans doublon',async()=>{let calls=0;const r=await collectFreshness((a,b)=>{calls++;return get(a,b)});assert.equal(calls,2);assert.deepEqual(r,rows)});
test('registre vide valable',async()=>assert.deepEqual(await collectFreshness(()=>({data:[],count:0})),[]));
test('changement du total, doublon, réponse tronquée et erreur bloquent',async()=>{
 await assert.rejects(collectFreshness((a,b)=>({...get(a,b),count:a?368:367})));
 await assert.rejects(collectFreshness((a,b)=>a?{data:[rows[0],...rows.slice(a+1,b+1)],count:367}:get(a,b)));
 await assert.rejects(collectFreshness(()=>({data:rows.slice(0,100),count:367})));
 await assert.rejects(collectFreshness(()=>({error:true,data:[],count:0})));
});
test('J8 inclusif Paris, événement sur plusieurs jours inclus, date passée exclue',()=>{
 assert(inWindow({start_date:'2027-01-02'},'2026-12-25'));assert(!inWindow({start_date:'2027-01-03'},'2026-12-25'));
 assert(inWindow({start_date:'2026-12-23',end_date:'2026-12-26'},'2026-12-25'));
 assert(!inWindow({start_date:'2026-12-20'},'2026-12-25'));
});
