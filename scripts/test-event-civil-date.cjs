const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=p.resolve(__dirname,'..'),origin='https://dedicalivres.fr';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css'};
const cases=[{start_date:'2027-02-06',end_date:'2027-02-07',expect:'6 février 2027 → 7 février 2027'},{start_date:'2027-02-06',end_date:'2027-02-06',expect:'6 février 2027'}];
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--disable-background-networking']});let failed=0;try{
 for(const timezoneId of ['Europe/Paris','America/Toronto'])for(const item of cases){
  const c=await b.newContext({timezoneId,locale:'fr-FR'});
  try{const data={...item,id:'c856084b-7052-40a9-8fab-6e64a6a2ff13',title:'Fixture civile',type:'Salon',city:'Thiberville',region:'Normandie',country_code:'FR',validated:true,registration_enabled:true,registration_deadline:'2027-02-05',registration_force_status:'cloture',lat:null,lng:null};
   await c.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname==='/fixture.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:'<article id="event-detail" data-event-id="'+data.id+'"></article><script>window.supabase={createClient:()=>({from:()=>({select(){return this},eq(){return this},maybeSingle(){return Promise.resolve({data:'+JSON.stringify(data)+',error:null})}})})}</script><script src="/config.js"></script><script src="/event.js"></script>'});try{return r.fulfill({body:await fs.readFile(p.join(root,u.pathname)),contentType:mime[p.extname(u.pathname)]||'application/octet-stream'})}catch{return r.fulfill({status:404,body:''})}});
   const page=await c.newPage();await page.goto(origin+'/fixture.html');await page.locator('.detail-title').waitFor({timeout:5000});
   const actual=await page.locator('.detail-meta').textContent(), limit=await page.locator('.registration-detail-date').textContent();
   try{assert(actual.includes(item.expect),actual);assert(limit.includes('5 février 2027'),limit);console.log('PASS',timezoneId,item.expect,limit)}catch(e){failed++;console.error('FAIL',timezoneId,item.expect,actual,limit)}
  }finally{await c.close()}
 }
}finally{await b.close()}if(failed)process.exitCode=1})().catch(e=>{console.error(e);process.exitCode=1});
