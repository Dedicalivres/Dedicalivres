import {createHash} from "node:crypto";import assert from "node:assert/strict";import fs from "node:fs";import pg from "pg";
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

 await c.query(fs.readFileSync("docs/HOTTE_FORMULAIRE_AUTEURS_01_SCHEMA_PROPOSE.sql","utf8"));await c.query("BEGIN");
 await role("anon",null);
 await deny("SELECT * FROM public.hotte_author_intake",[],"42501");
 await deny("UPDATE public.hotte_author_intake SET imported_at=now()",[],"42501");
 await deny("DELETE FROM public.hotte_author_intake",[],"42501");
 await deny("SELECT public.hotte_import_intake('11111111-1111-4111-8111-111111111111','')",[],"42501");
 const idWeb="11111111-1111-4111-8111-111111111111";
 const day=(await c.query("SELECT (now() at time zone 'UTC')::date::text AS day")).rows[0].day;
 function proof(id){for(let i=0;i<16777216;i++){const b=createHash("sha256").update(id+":"+day+":"+i).digest();if(b[0]===0&&b[1]===0&&b[2]<128)return [id,i,day];}throw Error("Proof fixture not found");}
 const intake="INSERT INTO public.hotte_author_intake(id,work_nonce,work_day,author,email,title,quantity,file_format,territories,delivery_details,rights_confirmed,direct_free_confirmed,consent) VALUES($1,$2,$3,'Auteur recette','recette@example.test','Roman recette',2,'EPUB','France','Remise gratuite',true,true,true)";
 const open=(await c.query("SELECT (now() AT TIME ZONE 'Europe/Paris')::date between DATE '2026-12-01' and DATE '2026-12-24' AS allowed")).rows[0].allowed;
 if(open){
  await deny(intake,[idWeb,proof(idWeb)[1], "2020-01-01"],"23514");
  await c.query(intake,proof(idWeb));
  await deny(intake,proof(idWeb),"23505");
  await deny(intake.replace("2,'EPUB'","101,'EPUB'"),proof("11111111-1111-4111-8111-111111111112"),"23514");
  await deny(intake.replace("true,true,true","false,true,true"),proof("11111111-1111-4111-8111-111111111113"),"23514");
  await deny("INSERT INTO public.hotte_author_intake(id,imported_at) VALUES($1,now())",["11111111-1111-4111-8111-111111111114"],"42501");
  await role("authenticated",other);
  assert.equal((await c.query("SELECT * FROM public.hotte_author_intake")).rowCount,0);
  await deny("SELECT public.hotte_import_intake($1,'')",[idWeb],"42501");
  await role("authenticated",admin);
  assert.equal((await c.query("SELECT * FROM public.hotte_author_intake WHERE id=$1",[idWeb])).rowCount,1);
  await deny("SELECT public.hotte_import_intake($1,'https://unexpected.example.test/cover.jpg')",[idWeb],"P0001");
  const offer=(await c.query("SELECT public.hotte_import_intake($1,'') AS id",[idWeb])).rows[0].id;
  assert.equal((await c.query("SELECT public.hotte_import_intake($1,'') AS id",[idWeb])).rows[0].id,offer);
  const received=(await c.query("SELECT * FROM public.hotte_author_offers WHERE id=$1",[offer])).rows[0];
  assert.equal(received.status,"a_revoir");assert.equal(received.quantity,2);assert.equal(received.rights_ok,false);assert.equal(received.visual_ok,false);
  assert.equal((await c.query("SELECT * FROM public.hotte_gift_units WHERE offer_id=$1",[offer])).rowCount,0);
  assert.equal((await c.query("SELECT * FROM public.hotte_catalogue WHERE offer_id=$1",[offer])).rowCount,0);
  assert.equal((await c.query("SELECT * FROM public.hotte_offer_history WHERE offer_id=$1 AND action='reception'",[offer])).rowCount,1);
 }else{await deny(intake,proof(idWeb),"42501");}
 await c.query("ROLLBACK");
 assert.equal((await c.query("SELECT * FROM public.hotte_author_intake")).rowCount,0);
 console.log("PASS Hotte intake RLS: write-only, privacy, restrictions, human import idempotence, no publication, rollback; open-window="+open);

}finally{await c.query("ROLLBACK");c.release();await pool.end()}
