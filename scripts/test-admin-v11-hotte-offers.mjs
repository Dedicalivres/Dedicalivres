import assert from "node:assert/strict";import fs from "node:fs";import vm from "node:vm";
const w={addEventListener(){}};vm.runInNewContext(fs.readFileSync("admin-v11-hotte-offers.js","utf8"),{window:w});const a=w.DEDICALIVRES_HOTTE_OFFERS;
const p=a.normalize({ref:" REF ",email:" A@EXAMPLE.TEST ",quantity:"2"});assert.equal(p.ref,"REF");assert.equal(p.email,"a@example.test");assert.equal(p.quantity,2);
const d={status:"valide",reason:"Contrôlé",delivery:"papier_port_offert",rights_ok:false,visual_ok:false};
assert(!a.eligible({medium:"papier",cover_url:""},d));assert(!a.eligible({medium:"papier",cover_url:"https://example.test/x"},d));assert(!a.eligible({medium:"numerique",cover_url:""},d));assert(a.eligible({medium:"numerique",cover_url:""},{...d,delivery:"numerique_autorise",rights_ok:true}));assert(!a.eligible({medium:"papier",cover_url:""},{...d,delivery:"papier_port_gagnant"}));assert(!a.eligible({medium:"papier",cover_url:""},{...d,reason:" "}));
const sql=fs.readFileSync("docs/HOTTE_CADEAUX_01_SCHEMA_PROPOSE.sql","utf8");assert.equal((sql.match(/ENABLE ROW LEVEL SECURITY/g)||[]).length,3);assert.match(sql,/SECURITY DEFINER SET search_path=''/);assert.match(sql,/generate_series\(1,NEW.quantity\)/);assert.doesNotMatch(sql,/GRANT SELECT[^;]+TO anon/);
assert.doesNotMatch(fs.readFileSync("admin-v11-hotte-tools.js","utf8"),/Auteur fictif A|Inventaire fictif/);
console.log("PASS Hotte author registry: normalization, review gates, static isolation");
