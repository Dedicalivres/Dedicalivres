const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=p.resolve(__dirname,'..'),origin='https://dedicalivres.fr';
(async()=>{
 const cat=JSON.parse(await fs.readFile(p.join(root,'docs/territoires/catalogue-public.json'))),doc=JSON.parse(await fs.readFile(p.join(root,'dedi27/cartographie/localities.json')));
 const bon=cat.events.find(e=>e.city==='Bondues'), lyon=cat.events.find(e=>e.id==='cab86d8f-7e1b-4000-91e9-3d388a863ba1');
 const raw=(r,patch={})=>({...r,description:doc.verifiedEvents[r.id]?.description||'',lat:null,lng:null,...patch});
 const tests=[
  ['Bondues null',raw(bon),[50.7062,3.1002],true],
  ['Bondues ancien zéro',raw(bon,{lat:0,lng:0}),[50.7062,3.1002],true],
  ['Montchat lieu qualifié',raw(lyon),[45.749848,4.88764],false],
  ['Montchat preuve obsolète',raw(lyon,{description:'Lieu modifié'}),null,false],
  ['coordonnée invalide et commune inconnue',raw(bon,{city:'Inconnue',lat:null,lng:null}),null,false],
  ['registre indisponible',raw(bon),null,false,true]
 ];
 const b=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--disable-background-networking']});
 try{for(const [label,event,expected,approx,fail] of tests){
  const c=await b.newContext({viewport:{width:390,height:844},locale:'fr-FR'});
  try{
   await c.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==origin)return r.abort();
    if(url.pathname==='/fixture'){
     const eventJSON=JSON.stringify(event).replace(/</g,'\\u003c');
     return r.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><article id="event-detail" data-event-id="${event.id}"></article><script>
     window.DEDICALIVRES_CONFIG={supabaseUrl:"mock",supabaseAnonKey:"mock"};
     const q={from(){return this},select(){return this},eq(){return this},maybeSingle(){return Promise.resolve({data:${eventJSON},error:null})}};
     window.supabase={createClient:()=>q};
     window.L={map(){return {setView(a){window.markerView=a;return this}}},tileLayer(){return {addTo(){return this}}},marker(a){window.markerPoint=a;return {addTo(){return this},bindPopup(){return this},openPopup(){return this}}}};
     </script><script src="/event.js"></script>`});
    }
    if(fail&&url.pathname.endsWith('localities.json'))return r.fulfill({status:404,body:''});
    try{return r.fulfill({body:await fs.readFile(p.join(root,url.pathname)),contentType:url.pathname.endsWith('.js')?'text/javascript':'application/json'})}catch{return r.fulfill({status:404,body:''})}
   });
   const page=await c.newPage();await page.goto(origin+'/fixture');await page.locator('.detail-map-block').waitFor();
   if(expected){
    await page.waitForFunction(()=>window.markerPoint!==undefined);
    assert.deepEqual(await page.evaluate(()=>window.markerPoint),expected);
    assert.equal((await page.locator('.detail-map-block').textContent()).includes('approximatif'),approx);
   }else{
    assert.equal(await page.locator('#detail-map').count(),0);
    assert((await page.locator('.detail-map-block').textContent()).includes('non vérifiées'));
   }
   console.log('PASS',label);
  }finally{await c.close()}
 }}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
