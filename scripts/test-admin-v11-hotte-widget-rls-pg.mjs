// HOTTE-WIDGET-02: actual RLS checks on the already-running disposable PR278 fixture only.
import assert from "node:assert/strict";
import fs from "node:fs";
import pg from "pg";
if(process.env.PR278_DISPOSABLE_PG!=="YES"||process.env.PGHOST!=="127.0.0.1"||process.env.PGPORT!=="55432"||process.env.PGDATABASE!=="postgres") throw Error("REFUSED: disposable fixture required");
const pool=new pg.Pool({host:"127.0.0.1",port:55432,database:"postgres",user:"postgres",password:"disposable-test-only",max:1});
const admin="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333";
const checks=[];
async function as(role,uid,run){
 const c=await pool.connect();try{
  await c.query("BEGIN");
  await c.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[uid||""]);
  await c.query("SET LOCAL ROLE "+role);
  return await run(c);
 }finally{await c.query("ROLLBACK");c.release()}
}
function pass(label){checks.push(label);console.log("PASS Hotte RLS "+label)}
try {
 await pool.query(fs.readFileSync("docs/HOTTE_WIDGET_02_SCHEMA_PROPOSE.sql","utf8"));
 await as("anon",null,async c=>{const r=await c.query("SELECT enabled,revision FROM public.hotte_widget_settings WHERE id=1");assert.deepEqual(r.rows,[{enabled:false,revision:1}])});pass("anon sees default OFF");
 await as("anon",null,async c=>{await assert.rejects(c.query("UPDATE public.hotte_widget_settings SET enabled=true WHERE id=1"),{code:"42501"})});pass("anon cannot update");
 await as("authenticated",other,async c=>{const r=await c.query("UPDATE public.hotte_widget_settings SET enabled=true,revision=2 WHERE id=1 RETURNING id");assert.equal(r.rowCount,0)});pass("non-admin update blocked by RLS");
 await as("authenticated",admin,async c=>{
   const r=await c.query("UPDATE public.hotte_widget_settings SET enabled=true,revision=2 WHERE id=1 AND revision=1 RETURNING enabled,revision");
   assert.deepEqual(r.rows,[{enabled:true,revision:2}]);const stale=await c.query("UPDATE public.hotte_widget_settings SET enabled=false WHERE id=1 AND revision=1");assert.equal(stale.rowCount,0);
 });pass("admin update succeeds and stale revision cannot overwrite");
 for(const [label,statement] of [["delete","DELETE FROM public.hotte_widget_settings WHERE id=1"],["insert","INSERT INTO public.hotte_widget_settings(id,title,description) VALUES(2,'x','y')"],["id change","UPDATE public.hotte_widget_settings SET id=2 WHERE id=1"]]){
   await as("authenticated",admin,async c=>assert.rejects(c.query(statement),{code:"42501"}));pass("admin client cannot "+label);
 }
 await as("authenticated",admin,async c=>assert.rejects(c.query("UPDATE public.hotte_widget_settings SET starts_on='2026-11-30' WHERE id=1"),{code:"23514"}));pass("server rejects premature start");
 const r=await pool.query("SELECT enabled,revision FROM public.hotte_widget_settings");assert.deepEqual(r.rows,[{enabled:false,revision:1}]);pass("all fixture mutations rolled back");
 fs.mkdirSync("pr278-disposable-pg-evidence",{recursive:true});fs.writeFileSync("pr278-disposable-pg-evidence/hotte-widget-rls.json",JSON.stringify({checks,production_requests:0},null,2));
}finally{await pool.end()}
