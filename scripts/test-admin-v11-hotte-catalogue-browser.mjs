import assert from "node:assert/strict";import fs from "node:fs";
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE||"playwright");
const engine=process.env.BROWSER_ENGINE==="webkit"?webkit:chromium;
const browser=await engine.launch({headless:true,executablePath:engine===chromium?(process.env.CHROMIUM_EXECUTABLE||undefined):undefined});
const js=fs.readFileSync("hotte-noel/catalogue.js","utf8"),css=fs.readFileSync("hotte-noel/catalogue.css","utf8"),admin=fs.readFileSync("admin-v11-hotte-catalogue.js","utf8");
const fixture={title:"<img src=x onerror=alert(1)>",author:"Auteur fictif",medium:"numerique",quantity:2,condition_code:"numerique",file_format:"EPUB",cover_url:""};
try{for(const width of [1440,390]){
 const context=await browser.newContext({viewport:{width,height:844}});const page=await context.newPage();await page.route("**/*",route=>route.abort());const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.setContent('<style>'+css+'</style><p id="hotte-catalogue-status"></p><div id="hotte-catalogue-public" hidden></div><div id="hotte-catalogue-empty">Vide</div><div id="admin"></div><script>'+js+'</script><script>'+admin+'</script>');
 await page.evaluate(row=>{window.DEDICALIVRES_CONFIG={supabaseUrl:"https://fake.example.test",supabaseAnonKey:"fake"};window.__rows=[row];window.__failed=false;window.__url="";window.fetch=async(u)=>{window.__url=String(u);if(window.__failed)throw Error("offline");return new Response(JSON.stringify(window.__rows),{headers:{"Content-Range":"0-0/"+window.__rows.length}})}},fixture);
 await page.evaluate(()=>window.DEDICALIVRES_HOTTE_CATALOGUE_PUBLIC.start());assert.equal(await page.locator(".hotte-public-gift").count(),1);assert.equal(await page.locator(".hotte-public-gift h3").innerText(),fixture.title);assert.equal(await page.locator(".hotte-public-gift img").count(),0);
 assert((await page.evaluate(()=>window.__url)).includes("visible=eq.true"));assert(!(await page.evaluate(()=>window.__url)).includes("email"));
 const bounds=await page.locator(".hotte-public-gift").boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=width);
 await page.evaluate(()=>{window.__rows=[];return window.DEDICALIVRES_HOTTE_CATALOGUE_PUBLIC.start()});assert(await page.locator("#hotte-catalogue-empty").isVisible());
 await page.evaluate(()=>{window.__failed=true;return window.DEDICALIVRES_HOTTE_CATALOGUE_PUBLIC.start()});assert((await page.locator("#hotte-catalogue-status").innerText()).includes("indisponible"));
 await page.evaluate(()=>{window.__published=[];window.__auth=true;window.DEDICALIVRES_ADMIN_CONTEXT={getState:()=>({authenticated:window.__auth,status:"ready"})};window.getDedicalivresSupabaseClient=()=>({from(){let payload=null;const q={select(){return q},order(){return q},range(){return Promise.resolve({data:window.__published,count:window.__published.length})},insert(p){payload=p;return q},update(p){payload=p;return q},eq(){return q},maybeSingle(){window.__published=[{offer_id:1,revision:1,...payload}];return Promise.resolve({data:window.__published[0]})}};return q}});window.confirm=()=>true;window.DEDICALIVRES_HOTTE_CATALOGUE_ADMIN.mount(document.getElementById("admin"),[{id:1,status:"valide",title:"Titre",author:"Auteur",medium:"numerique",quantity:2,state_text:"EPUB",cover_url:"",visual_ok:false},{id:2,status:"a_revoir"}])});
 await page.getByRole("button",{name:"Autoriser la publication"}).waitFor();await page.locator("#admin select").selectOption("numerique");await page.getByRole("button",{name:"Autoriser la publication"}).click();await page.getByRole("button",{name:"Masquer la fiche"}).waitFor();assert.equal(await page.evaluate(()=>window.__published[0].visible),true);
 await page.getByRole("button",{name:"Masquer la fiche"}).click();await page.getByRole("button",{name:"Autoriser la publication"}).waitFor();assert.equal(await page.evaluate(()=>window.__published[0].visible),false);assert.deepEqual(errors,[]);
 console.log("PASS Hotte catalogue browser "+width);await context.close();
}

 // HOTTE-VISUELS-01: isolated browser, no production requests.
 const visualContext=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const vp=await visualContext.newPage();await vp.route("**/*",r=>r.abort());
  await vp.setContent('<div id="admin"></div><script>'+admin+'</script>');
  await vp.evaluate(()=>{
   const row={status:"valide",author:"Auteur fictif",medium:"numerique",quantity:2,state_text:"EPUB",cover_url:"https://fixture.test/cover.jpg",visual_ok:true};
   window.__published=[{offer_id:2,revision:1,visible:true,condition_code:"numerique",include_cover:false}];window.__writes=[];
   window.DEDICALIVRES_ADMIN_CONTEXT={getState:()=>({authenticated:true,status:"ready"})};
   window.getDedicalivresSupabaseClient=()=>({from(){let payload,id,revision;const q={select(){return q},order(){return q},range(){return Promise.resolve({data:window.__published,count:window.__published.length})},update(p){payload=p;return q},eq(k,v){if(k==="offer_id")id=v;else if(k==="revision")revision=v;return q},maybeSingle(){const r=window.__published.find(x=>x.offer_id===id&&x.revision===revision);if(!r)return Promise.resolve({data:null});window.__writes.push(payload);Object.assign(r,payload,{revision:revision+1});return Promise.resolve({data:r})}};return q}});
   window.confirm=()=>true;
   window.DEDICALIVRES_HOTTE_CATALOGUE_ADMIN.mount(document.getElementById("admin"),[{...row,id:1,title:"Nouveau"},{...row,id:2,title:"Exclusion existante"},{...row,id:3,title:"Sans couverture",visual_ok:false,cover_url:""}]);
  });
  const checks=vp.locator('#admin input[type="checkbox"]');await checks.first().waitFor();
  assert(await checks.nth(0).isChecked());assert(!(await checks.nth(1).isChecked()));assert(await checks.nth(2).isDisabled());
  assert.equal(await vp.evaluate(()=>window.__writes.length),0);
  await checks.nth(0).uncheck();assert(!(await checks.nth(0).isChecked()));
  await vp.getByRole("button",{name:"Réintégrer les couvertures validées (1)",exact:true}).click();
  await vp.getByText("1 couverture(s) réintégrée(s).",{exact:true}).waitFor();
  assert.deepEqual(await vp.evaluate(()=>window.__writes),[{include_cover:true}]);
  assert(await checks.nth(1).isChecked());assert(await checks.nth(2).isDisabled());
  console.log("PASS Hotte visual defaults, manual exclusions and recovery");
 }finally{await visualContext.close();}

 // Unified ADMIN inbox: all data mocked, no live database or storage.
 const ucontext=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const up=await ucontext.newPage();await up.route("**/*",r=>r.abort());
  const offersJs=fs.readFileSync("admin-v11-hotte-offers.js","utf8");
  await up.setContent('<div id="v11-hotte-dashboard"></div><script>'+offersJs+'</script>');
  await up.evaluate(()=>{
   window.__pending=["Test ancien","Test nouveau"].map((title,i)=>({id:"test-"+i,title,author:"Auteur fictif",email:"fixture@example.test",quantity:1,file_format:"EPUB",territories:"France",delivery_details:"E-mail",protection:"Oui",rights_confirmed:true,direct_free_confirmed:true,consent:true}));
   window.__offers=[];window.__fail=false;window.__rpc=0;window.__auth=true;
   window.DEDICALIVRES_ADMIN_CONTEXT={getState:()=>({authenticated:window.__auth,status:"ready"})};
   window.getDedicalivresSupabaseClient=()=>({from(table){const q={select(){return q},is(){return q},order(){return q},eq(){return q},maybeSingle(){return Promise.resolve({data:{cover_jpeg:""}})},range(){const data=table==="hotte_author_intake"?window.__pending:table==="hotte_author_offers"?window.__offers:[];return Promise.resolve(window.__fail&&table==="hotte_author_intake"?{error:"fixture failure"}:{data,count:data.length})}};return q},rpc(name,{p_id}){window.__rpc++;const r=window.__pending.find(x=>x.id===p_id);window.__pending=window.__pending.filter(x=>x.id!==p_id);window.__offers.push({...r,id:1,ref:"WEB-"+p_id,status:"a_revoir"});return Promise.resolve({data:1})}});
   window.confirm=()=>true;
   window.DEDICALIVRES_HOTTE_OFFERS.mount(document.getElementById("v11-hotte-dashboard"));
  });
  await up.getByText("Registre à jour.",{exact:true}).waitFor();
  const total=up.locator("#v11-hotte-total-lots"),pending=up.locator("#v11-hotte-pending-intake"),confirmed=up.locator("#v11-hotte-accepted-lots");
  assert.equal(await total.innerText(),"2");assert.equal(await pending.innerText(),"2");assert.equal(await confirmed.innerText(),"0");
  assert.equal(await up.locator("[data-manual]").evaluate(e=>e.open),false);
  assert.equal(await up.getByRole("button",{name:"Ouvrir le dossier"}).count(),2);
  assert.equal(await up.evaluate(()=>window.__rpc),0);
  await up.getByRole("button",{name:"Ouvrir le dossier"}).first().click();
  await up.getByText("Action enregistrée.",{exact:true}).waitFor();
  assert.equal(await total.innerText(),"2");assert.equal(await pending.innerText(),"1");assert.equal(await confirmed.innerText(),"0");
  assert.equal(await up.evaluate(()=>window.__rpc),1);
  await up.evaluate(()=>{window.__fail=true});
  await up.getByRole("button",{name:"Actualiser",exact:true}).click();
  await up.getByText("Réception en ligne à actualiser.",{exact:true}).waitFor();
  assert.equal(await total.innerText(),"—");assert.equal(await pending.innerText(),"—");
  await up.evaluate(()=>{window.__auth=false;window.dispatchEvent(new CustomEvent("dedicalivres:v11-state",{detail:{authenticated:false}}))});
  assert.equal(await up.locator("#v11-hotte-dashboard").count(),0);
  console.log("PASS Hotte unified ADMIN inbox, counts, explicit transfer, failure and session guards");
 }finally{await ucontext.close()}

 // Author-only submission in a secure isolated browser; no live database access.
 const acontext=await browser.newContext({viewport:{width:390,height:844}});
 try{
 const ap=await acontext.newPage(),aErrors=[],requests=[];
 ap.on("pageerror",e=>aErrors.push(e.message));
 const formHtml=fs.readFileSync("hotte-noel/index.html","utf8").match(/<button[^>]+id="hotte-author-open"[\s\S]*?<\/form>/)?.[0];
 assert(formHtml);
 const ajs=fs.readFileSync("hotte-noel/author-intake.js","utf8"),acss=fs.readFileSync("hotte-noel/author-intake.css","utf8");
 await acontext.route("**/*",async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin==="https://hotte-fixture.test"&&u.pathname==="/")return route.fulfill({contentType:"text/html; charset=utf-8",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px Arial;margin:8px}'+acss+'</style>'+formHtml+'<script>window.DEDICALIVRES_CONFIG={supabaseUrl:"https://hotte-fixture.test",supabaseAnonKey:"fixture"};</script><script>'+ajs+'</script>'});
   if(u.origin==="https://hotte-fixture.test"&&u.pathname==="/rest/v1/hotte_author_intake"&&req.method()==="POST"){requests.push(req.postDataJSON());return route.fulfill({status:201,body:""});}
   return route.abort();
 });
 await ap.goto("https://hotte-fixture.test/");
 assert(!(await ap.locator("#hotte-author-form").isVisible()));
 await ap.locator("#hotte-author-open").click();
 const af=ap.locator("#hotte-author-form");
 assert(await af.isVisible());
 await af.locator('[name="author"]').fill("Auteur recette");
 await af.locator('[name="email"]').fill("recette@example.test");
 await af.locator('[name="title"]').fill("Roman fictif");
 await af.locator('[name="quantity"]').fill("2");
 await af.locator('[name="file_format"]').selectOption("EPUB");
 const territory=af.locator('select[name="territories"]'), protection=af.locator('select[name="protection"]');
 assert.deepEqual(await territory.locator("option").evaluateAll(opts=>opts.map(o=>o.value)),["","France métropolitaine","Tous les territoires francophones"]);
 assert.deepEqual(await protection.locator("option").evaluateAll(opts=>opts.map(o=>o.value)),["","Oui","Non"]);
 assert.equal(await af.locator('[name="delivery_details"]').count(),0);
 assert.equal(await territory.evaluate(el=>el.checkValidity()),false);
 assert.equal(await protection.evaluate(el=>el.checkValidity()),false);
 await territory.selectOption("France métropolitaine");
 await protection.selectOption("Oui");
 await territory.selectOption("Tous les territoires francophones");
 await protection.selectOption("Non");
 await af.locator('[name="rights_confirmed"]').check();
 await af.locator('[name="direct_free_confirmed"]').check();
 await af.locator('[name="consent"]').check();
 await af.locator('button[type="submit"]').click();
 try{await ap.waitForFunction(()=>document.querySelector("#hotte-author-form [role=status]").textContent.includes("proposition est reçue"),null,{timeout:60000});}catch(e){throw Error("Formulaire: "+await af.locator("[role=status]").innerText()+"; requêtes="+requests.length+"; erreurs="+aErrors.join("; "));}
 assert.equal(requests.length,1);const r=requests[0];
 assert.equal(r.title,"Roman fictif");assert.equal(r.quantity,2);assert.equal(r.territories,"Tous les territoires francophones");assert.equal(r.delivery_details,"Envoi direct et gratuit par e-mail au gagnant");assert.equal(r.protection,"Non");assert(!("status" in r));assert(!("rights_ok" in r));assert(Number.isInteger(r.work_nonce));
 const proofValid=await ap.evaluate(async row=>{const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(row.id+":"+row.work_day+":"+row.work_nonce)));return bytes[0]===0&&bytes[1]<4},r);
 assert(proofValid);assert.deepEqual(aErrors,[]);
 assert.equal(await territory.inputValue(),"");assert.equal(await protection.inputValue(),"");
 await af.locator('[name="author"]').fill("Auteur recette");
 await af.locator('[name="email"]').fill("recette@example.test");
 await af.locator('[name="title"]').fill("Second roman fictif");
 await af.locator('[name="file_format"]').selectOption("PDF");
 await territory.selectOption("France métropolitaine");await protection.selectOption("Oui");
 await af.locator('[name="rights_confirmed"]').check();await af.locator('[name="direct_free_confirmed"]').check();await af.locator('[name="consent"]').check();
 await af.locator('button[type="submit"]').click();
 await ap.waitForFunction(()=>document.querySelector("#hotte-author-form [role=status]").textContent.includes("proposition est reçue"),null,{timeout:60000});
 assert.equal(requests.length,2);assert.equal(requests[1].territories,"France métropolitaine");assert.equal(requests[1].protection,"Oui");assert.equal(requests[1].delivery_details,r.delivery_details);assert.notEqual(requests[1].id,r.id);assert.deepEqual(aErrors,[]);
 assert(await ap.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 console.log("PASS Hotte author submission mobile browser, proof, private data and no ADMIN status");
 }finally{await acontext.close()}

}finally{await browser.close()}
