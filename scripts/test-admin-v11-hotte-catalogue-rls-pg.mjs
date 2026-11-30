import assert from "node:assert/strict";import fs from "node:fs";import pg from "pg";
if(process.env.PR278_DISPOSABLE_PG!=="YES"||process.env.PGHOST!=="127.0.0.1"||process.env.PGPORT!=="55432"||process.env.PGDATABASE!=="postgres")throw Error("Disposable only");
const pool=new pg.Pool({host:"127.0.0.1",port:55432,database:"postgres",user:"postgres",password:"disposable-test-only",max:1});
const admin="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333",c=await pool.connect();
async function role(name,uid){await c.query("RESET ROLE");await c.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[uid||""]);await c.query("SET LOCAL ROLE "+name)}
async function deny(sql,params,code){await c.query("SAVEPOINT denied");await assert.rejects(c.query(sql,params),{code});await c.query("ROLLBACK TO denied")}
try{
 await c.query(fs.readFileSync("docs/HOTTE_CATALOGUE_01_SCHEMA_PROPOSE.sql","utf8"));await c.query("BEGIN");await role("authenticated",admin);
 await deny("INSERT INTO public.hotte_author_offers(ref,author,email,title,quantity,medium,state_text) VALUES('PAPER-REJECT','Auteur de recette','a@example.test','Papier interdit',1,'papier','Neuf')",[],"23514");
 const id=(await c.query("INSERT INTO public.hotte_author_offers(ref,author,email,title,quantity,medium,state_text,cover_url,proposed_delivery) VALUES('CAT-FIXTURE','Auteur fictif','private@example.test','Livre fictif',2,'numerique','EPUB','https://example.test/cover.jpg','PRIVATE REMARK') RETURNING id")).rows[0].id;
 await deny("INSERT INTO public.hotte_catalogue(offer_id,visible,condition_code) VALUES($1,true,'numerique')",[id],"23514");
 await c.query("UPDATE public.hotte_author_offers SET status='valide',reason='Vérifié',delivery='numerique_autorise',rights_ok=true,visual_ok=true WHERE id=$1",[id]);
 await role("anon",null);await deny("INSERT INTO public.hotte_catalogue(offer_id,visible,condition_code) VALUES($1,true,'numerique')",[id],"42501");assert.equal((await c.query("SELECT * FROM public.hotte_catalogue")).rowCount,0);
 await role("authenticated",other);await deny("INSERT INTO public.hotte_catalogue(offer_id,visible,condition_code) VALUES($1,true,'numerique')",[id],"42501");
 await role("authenticated",admin);await deny("INSERT INTO public.hotte_catalogue(offer_id,visible,condition_code,title) VALUES($1,true,'numerique','Forged')",[id],"42501");
 await deny("INSERT INTO public.hotte_catalogue(offer_id,visible,condition_code) VALUES($1,true,'neuf')",[id],"23514");
 await c.query("INSERT INTO public.hotte_catalogue(offer_id,visible,condition_code,include_cover) VALUES($1,true,'numerique',true)",[id]);
 const cat=(await c.query("SELECT * FROM public.hotte_catalogue WHERE offer_id=$1",[id])).rows[0];assert.equal(cat.title,"Livre fictif");assert.equal(cat.quantity,2);assert.equal(cat.file_format,"EPUB");assert.equal(cat.cover_url,"https://example.test/cover.jpg");assert(!JSON.stringify(cat).includes("PRIVATE REMARK"));assert(!JSON.stringify(cat).includes("private@example.test"));
 await role("anon",null);const afterStart=(await c.query("SELECT (now() AT TIME ZONE 'Europe/Paris')::date >= DATE '2026-12-01' AS allowed")).rows[0].allowed;
 assert.equal((await c.query("SELECT * FROM public.hotte_catalogue")).rowCount,afterStart?1:0);await deny("SELECT * FROM public.hotte_author_offers",[],"42501");
 await role("authenticated",other);assert.equal((await c.query("UPDATE public.hotte_catalogue SET visible=false WHERE offer_id=$1",[id])).rowCount,0);
 await role("authenticated",admin);assert.equal((await c.query("UPDATE public.hotte_catalogue SET visible=false WHERE offer_id=$1 AND revision=0",[id])).rowCount,0);assert.equal((await c.query("UPDATE public.hotte_catalogue SET visible=false WHERE offer_id=$1 AND revision=1",[id])).rowCount,1);
 assert.equal((await c.query("SELECT * FROM public.hotte_gift_units WHERE offer_id=$1",[id])).rowCount,2);assert.equal((await c.query("SELECT * FROM public.hotte_offer_history WHERE offer_id=$1 AND action IN ('catalogue_publication','catalogue_retrait')",[id])).rowCount,2);
 await role("anon",null);assert.equal((await c.query("SELECT * FROM public.hotte_catalogue")).rowCount,0);await c.query("ROLLBACK");assert.equal((await c.query("SELECT * FROM public.hotte_catalogue")).rowCount,0);
 console.log("PASS Hotte catalogue RLS: validation, anonymous projection/date guard, private fields absent, manual withdrawal, audit, rollback");
}finally{await c.query("ROLLBACK");c.release();await pool.end()}
