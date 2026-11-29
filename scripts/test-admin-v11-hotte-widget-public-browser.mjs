import assert from "node:assert/strict";
import fs from "node:fs";
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE||"playwright");
const engine=process.env.BROWSER_ENGINE==="webkit"?webkit:chromium;
const browser=await engine.launch({headless:true,executablePath:engine===chromium?(process.env.CHROMIUM_EXECUTABLE||undefined):undefined});
const js=fs.readFileSync("hotte-widget-runtime.js","utf8");
const css=fs.readFileSync("hotte-widget-public.css","utf8");
const mock=`<script>
 window.__cfg={id:1,enabled:true,title:"La Hotte",description:"Des livres",starts_on:"2026-12-01",ends_on:"2026-12-26",initial_mode:"expanded",revision:1};
 const fixed=new Date("2026-12-01T10:00:00Z");
 const RealDate=Date;window.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[fixed.getTime()]))}static now(){return fixed.getTime()}};
 window.__calls=[];window.__authorized=true;window.__fail=false;
 window.DEDICALIVRES_ADMIN_CONTEXT={getState(){return {authenticated:window.__authorized,status:"ready"}}};
 window.getDedicalivresSupabaseClient=()=>({from(table){let payload=null,revision=null;const b={select(){return b},eq(k,v){if(k==="revision")revision=v;return b},update(p){payload=p;return b},async maybeSingle(){window.__calls.push({table,payload,revision});if(window.__fail)return {error:{message:"offline"}};if(payload){if(!window.__authorized||revision!==window.__cfg.revision)return {data:null};window.__cfg={...window.__cfg,...payload}}return {data:{...window.__cfg}}}};return b}});
 </script>`;
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:844}});
  const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>route.abort());
  await page.setContent('<style>'+css+'</style>'+mock+'<script>'+js+'</script>');
  // Public startup is triggered by its script marker, not by opening Admin.
  await page.evaluate(source=>{const el=document.createElement("script");el.setAttribute("data-hotte-public","");el.textContent=source;document.body.append(el)},js);
  const root=page.locator("#hotte-public-widget");
  await root.waitFor();
  assert.equal(await root.locator("a").getAttribute("href"),"/hotte-noel/");
  const bounds=await root.boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=width);
  await root.locator(".hotte-widget-minus").click();assert(await root.locator(".hotte-widget-compact").isVisible());
  await root.locator(".hotte-widget-compact").click();assert(await root.locator(".hotte-widget-expanded").isVisible());
  await page.evaluate(source=>{window.__cfg.enabled=false;const el=document.createElement("script");el.setAttribute("data-hotte-public","");el.textContent=source;document.body.append(el)},js);
  await root.waitFor({state:"detached"});
  await page.evaluate(()=>{const panel=document.createElement("div");panel.id="test-admin";document.body.append(panel);window.__authorized=false;window.DEDICALIVRES_HOTTE_WIDGET.openAdmin(panel)});
  assert.equal(await page.locator("#hotte-widget-settings").count(),0);
  await page.evaluate(()=>{window.__authorized=true;window.DEDICALIVRES_HOTTE_WIDGET.openAdmin(document.getElementById("test-admin"))});
  const settings=page.locator("#hotte-widget-settings");await settings.locator('button[type="submit"]').waitFor();await page.waitForFunction(()=>!document.querySelector("#hotte-widget-settings button[type=submit]").disabled);
  await settings.locator('[name="title"]').fill("Titre de recette");
  await settings.locator('button[type="submit"]').click();await page.waitForFunction(()=>window.__cfg.title==="Titre de recette");
  assert.equal(await page.evaluate(()=>window.__cfg.revision),2);
  assert.equal(await page.evaluate(()=>window.__cfg.enabled),false);
  await page.evaluate(()=>{window.__fail=true});
  await settings.locator('[data-reload]').click();await page.waitForFunction(()=>document.querySelector("#hotte-widget-settings [role=status]").textContent.includes("indisponible"));
  assert(await settings.locator('button[type="submit"]').isDisabled());
  assert.deepEqual(errors,[]);
  console.log("PASS Hotte public/admin mocked runtime "+width);
  await context.close();
 }
}finally{await browser.close()}
