import assert from "node:assert/strict";import fs from "node:fs";import vm from "node:vm";
const w={};vm.runInNewContext(fs.readFileSync("hotte-noel/catalogue.js","utf8"),{window:w,document:{currentScript:null},URL});
const p=w.DEDICALIVRES_HOTTE_CATALOGUE_PUBLIC;
const row={title:"Livre fictif",author:"Auteur fictif",medium:"numerique",condition_code:"numerique",file_format:"EPUB",quantity:2,cover_url:""};
assert(p.valid(row));assert(!p.valid({...row,quantity:0}));assert(!p.valid({...row,medium:"papier"}));assert(!p.valid({...row,file_format:"invalide"}));assert(!p.valid({...row,condition_code:"__proto__"}));assert(!p.valid({...row,cover_url:"javascript:alert(1)"}));assert(!p.cover("https://example.test/cover?token=secret"));assert(p.cover("https://example.test/cover.jpg"));
vm.runInNewContext(fs.readFileSync("admin-v11-hotte-catalogue.js","utf8"),{window:w});
const a=w.DEDICALIVRES_HOTTE_CATALOGUE_ADMIN;assert.equal(a.allowed({medium:"numerique"}).join(","),"numerique");assert.equal(a.allowed({medium:"papier"}).length,0);assert(!a.safeCover("https://user@example.test/a.jpg"));assert(!a.safeCover("https://example.test/a.jpg?secret=1"));
const sql=fs.readFileSync("docs/HOTTE_CATALOGUE_01_SCHEMA_PROPOSE.sql","utf8");assert.match(sql,/ENABLE ROW LEVEL SECURITY/);assert.match(sql,/status='valide'/);assert.match(sql,/hotte_offers_digital_only/);assert.match(sql,/DATE '2026-12-01'/);assert.doesNotMatch(sql.slice(sql.indexOf("CREATE TABLE"),sql.indexOf("ALTER TABLE public.hotte_catalogue")),/email|proposed_delivery|state_text|reason|ref text/);
const html=fs.readFileSync("hotte-noel/index.html","utf8");assert.match(html,/INSCRIPTIONS LECTEURS NON OUVERTES/);assert.match(html,/Tirage non ouvert/);assert.deepEqual([...html.matchAll(/<form\b[^>]*>/gi)].map(m=>m[0].match(/id="([^"]+)"/)?.[1]),["hotte-author-form"]);assert.match(html,/id="hotte-author-open"/);assert.match(html,/<select name="territories" required>/);assert.match(html,/<select name="protection" required>/);assert.doesNotMatch(html,/name="delivery_details"/);assert.match(html,/author-intake\.js\?v=3/);const intakeJs=fs.readFileSync("hotte-noel/author-intake.js","utf8");assert.match(intakeJs,/delivery_details:"Envoi direct et gratuit par e-mail au gagnant"/);assert.match(html,/name="rights_confirmed"/);assert.match(html,/name="direct_free_confirmed"/);assert.doesNotMatch(html,/href="mailto:dedicalivres@gmail\.com\?subject=%5BHOTTE/i);assert.equal((html.match(/<img[^>]+images\.unsplash\.com/gi)||[]).length,5);
assert.match(html,/100 % NUMÉRIQUE/);assert.match(html,/id="droits-auteur"/);assert.match(html,/lecteurs francophones du monde entier/);assert.doesNotMatch(html,/<li>Livres papier|livre neuf, dédicacé/);assert.doesNotMatch(html.replace(/<form\b[\s\S]*?<\/form>/i,""),/France métropolitaine/);console.log("PASS Hotte catalogue: digital only, projection, public rendering guards, date and closed contest");

// HOTTE-VISUELS-01: default only for qualified new offers; explicit previous choice retained.
const qualified={visual_ok:true,cover_url:"https://example.test/cover.jpg"};
assert.equal(a.defaultCover(qualified,undefined),true);
assert.equal(a.defaultCover(qualified,{include_cover:false}),false);
assert.equal(a.defaultCover(qualified,{include_cover:true}),true);
assert.equal(a.defaultCover({...qualified,visual_ok:false},undefined),false);
assert.equal(a.defaultCover({...qualified,cover_url:""},undefined),false);
assert.equal(a.defaultCover({...qualified,cover_url:"https://example.test/cover.jpg?token=secret"},undefined),false);
assert.equal(a.defaultCover({...qualified,visual_ok:false},{include_cover:true}),false);
console.log("PASS Hotte visual defaults and explicit exclusions");
