import assert from "node:assert/strict";import fs from "node:fs";import pg from "pg";
if(process.env.PR278_DISPOSABLE_PG!=="YES"||process.env.PGHOST!=="127.0.0.1"||process.env.PGPORT!=="55432"||process.env.PGDATABASE!=="postgres")throw Error("Disposable only");
const pool=new pg.Pool({host:"127.0.0.1",port:55432,database:"postgres",user:"postgres",password:"disposable-test-only",max:1});
const admin="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333";
async function as(role,uid,run){const c=await pool.connect();try{await c.query("BEGIN");await c.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[uid||""]);await c.query("SET LOCAL ROLE "+role);return await run(c)}finally{await c.query("ROLLBACK");c.release()}}
const insert="INSERT INTO public.hotte_author_offers(ref,author,email,title,quantity,medium,state_text) VALUES('REF-FIXTURE','Auteur de recette','author@example.test','Livre de recette',2,'papier','Neuf') RETURNING id,revision";
try{
 await pool.query(fs.readFileSync("docs/HOTTE_CADEAUX_01_SCHEMA_PROPOSE.sql","utf8"));
 for(const t of ["hotte_author_offers","hotte_gift_units","hotte_offer_history"])await as("anon",null,c=>assert.rejects(c.query("SELECT * FROM public."+t),{code:"42501"}));
 await as("authenticated",other,async c=>{for(const t of ["hotte_author_offers","hotte_gift_units","hotte_offer_history"])assert.equal((await c.query("SELECT * FROM public."+t)).rowCount,0);await assert.rejects(c.query(insert),{code:"42501"})});
 await as("authenticated",admin,async c=>{
   const r=(await c.query(insert)).rows[0];assert.equal(r.revision,1);
   await c.query("SAVEPOINT duplicate");await assert.rejects(c.query(insert),{code:"23505"});await c.query("ROLLBACK TO duplicate");
   await c.query("SAVEPOINT invalid");await assert.rejects(c.query("UPDATE public.hotte_author_offers SET status='valide',reason='Vérifié' WHERE id=$1",[r.id]),{code:"23514"});await c.query("ROLLBACK TO invalid");
   let q=await c.query("UPDATE public.hotte_author_offers SET status='complement',reason='À vérifier' WHERE id=$1 AND revision=1 RETURNING revision",[r.id]);assert.equal(q.rows[0].revision,2);
   q=await c.query("UPDATE public.hotte_author_offers SET status='valide',reason='Confirmé',delivery='papier_port_offert' WHERE id=$1 AND revision=1",[r.id]);assert.equal(q.rowCount,0);
   q=await c.query("UPDATE public.hotte_author_offers SET status='valide',reason='Confirmé',delivery='papier_port_offert' WHERE id=$1 AND revision=2 RETURNING revision",[r.id]);assert.equal(q.rows[0].revision,3);
   assert.equal((await c.query("SELECT * FROM public.hotte_gift_units WHERE offer_id=$1",[r.id])).rowCount,2);assert.equal((await c.query("SELECT * FROM public.hotte_offer_history WHERE offer_id=$1",[r.id])).rowCount,3);
   await c.query("SAVEPOINT frozen");await assert.rejects(c.query("UPDATE public.hotte_author_offers SET quantity=3 WHERE id=$1",[r.id]),{code:"23514"});await c.query("ROLLBACK TO frozen");
   await c.query("SAVEPOINT forged");await assert.rejects(c.query("INSERT INTO public.hotte_gift_units(offer_id,unit) VALUES($1,3)",[r.id]),{code:"42501"});await c.query("ROLLBACK TO forged");
 });
 assert.equal((await pool.query("SELECT * FROM public.hotte_author_offers")).rowCount,0);assert.equal((await pool.query("SELECT * FROM public.hotte_gift_units")).rowCount,0);
 console.log("PASS Hotte offers RLS: no anon/nonadmin, dedup, delivery guard, revision, atomic units/history, immutable validation, rollback");
}finally{await pool.end()}
