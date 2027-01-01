import fs from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {hash,sealIsolation} from './targeted-source-isolation.mjs';
import {buildPreviews} from './build-static-agenda-previews.mjs';
import {approval} from './dedi27-publication.mjs';

export function exercise(add,pending,changes){
  const job={...pending.selected[0],status:'RUNNING',attempt_count:1,batch_id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'};
  const queue=pending.queue.map(j=>j.id===job.id?job:j);
  const sealed=sealIsolation(pending.source,queue,[job],process.cwd(),pending.base,pending.captured_at,pending.author_source);
  const root=fs.realpathSync(fs.mkdtempSync(tmpdir()+'/dedi27-cli-')),cwd=root+'/site';
  try{
    const commitMode=process.argv.includes('--committed');
    if(commitMode){execFileSync('git',['clone','--quiet','--no-hardlinks','--no-checkout',process.cwd(),cwd]);execFileSync('git',['remote','remove','origin'],{cwd});}
    else fs.mkdirSync(cwd);
    fs.mkdirSync(root+'/private',{mode:0o700});
    const row=add.details.rows[0];
    if(!commitMode)fs.mkdirSync(root+'/objects');
    const storage=commitMode?{GIT_DIR:cwd+'/.git'}:{GIT_OBJECT_DIRECTORY:root+'/objects',GIT_ALTERNATE_OBJECT_DIRECTORIES:path.resolve('.git/objects'),GIT_DIR:path.resolve('.git'),GIT_INDEX_FILE:root+'/index'};
    const env={...storage,TMPDIR:root,PATH:process.env.PATH,GIT_WORK_TREE:cwd,
      PUBLICATION_TARGETED:'true',PUBLICATION_JOBS:JSON.stringify(sealed.selected),PUBLICATION_SOURCE_ISOLATION:root+'/private/proof.json',
      DEDICALIVRES_SUPABASE_URL:'https://fixture.invalid',DEDICALIVRES_SUPABASE_PUBLISHABLE_KEY:'mock',
      PUBLICATION_MANUAL_MODE:'execute',DEDI27_APPROVED:approval([row]),FIXTURE_EVENT:JSON.stringify(row)};
    const git=(...args)=>execFileSync('git',args,{cwd,env});
    git('read-tree','HEAD');
    git('checkout-index','--all');
    const write=(p,v)=>fs.writeFileSync(cwd+'/'+p,typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v));
    fs.writeFileSync(env.PUBLICATION_SOURCE_ISOLATION,JSON.stringify(sealed),{mode:0o600});
    const cli=(mode,error,script='dedi27-publication.mjs')=>{
      const r=spawnSync(process.execPath,['--import',path.resolve('scripts/test-dedi27-reader.mjs'),path.resolve('scripts/'+script),mode],
        {cwd,env,encoding:'utf8',maxBuffer:1048576});
      if(error){assert.notEqual(r.status,0);assert.match(r.stderr,error);}
      else assert.equal(r.status,0,r.stderr.slice(-1100));
    };
    cli('capture');
    write('docs/territoires/catalogue-public.json',add.snapshot);
    write('docs/territoires/event-canonical-map.json',add.mapping);
    for(const [p,html] of add.pages)write(p,html);
    const file='docs/territoires/public-page-source-hashes.json';
    write(file,{...JSON.parse(fs.readFileSync(cwd+'/'+file)),[row.id]:hash(sealed.source.find(e=>e.id===row.id))});
    if(job.reason==='validation'){
    write(add.mapping[row.id],'<link rel="canonical" href="https://dedicalivres.fr/'+add.mapping[row.id]+'"><article data-event-id="'+row.id+'">');
    const index='evenement/index.html',sitemap='sitemap-evenements.xml';
    write(index,fs.readFileSync(cwd+'/'+index,'utf8').replace('</body>','<a class="card" href="'+path.basename(add.mapping[row.id])+'">Fixture</a></body>'));
    write(sitemap,fs.readFileSync(cwd+'/'+sitemap,'utf8').replace('</urlset>','  <url><loc>https://dedicalivres.fr/'+add.mapping[row.id]+'</loc><lastmod>'+add.day+'</lastmod></url>\n</urlset>'));
    }
    buildPreviews({readFileSync:p=>fs.readFileSync(cwd+'/'+p,'utf8'),writeFileSync:write},add.day,true);
    cli('--apply');
    for(const [p,b] of changes)assert.ok(fs.readFileSync(cwd+'/'+p).equals(b),p);
    cli('verify');
    cli('verify',null,'check-publication-diff.mjs');
    if(job.reason==='edit'){
      if(commitMode){git('add','-A');cli('staged');git('-c','user.name=Recette DEDI27','-c','user.email=recette@invalid.local','commit','--quiet','-m','Fixture édition isolée');env.PUBLICATION_SHA=git('rev-parse','HEAD').toString().trim();cli('committed');assert.notEqual(env.PUBLICATION_SHA,sealed.base);}
      console.log('PASS CLI edit sur fiche Git et garde du diff');return;}
    const manifest=root+'/private/dedi27-manifest.json',saved=fs.readFileSync(manifest);
    assert.ok(JSON.parse(saved).preview['agenda-classique.html']);
    assert.equal(fs.statSync(manifest).mode&0o777,0o600);
    fs.writeFileSync(manifest,'{}');cli('verify',/manifest altéré/);fs.writeFileSync(manifest,saved);
    const alias='agenda-classique.html',html=fs.readFileSync(cwd+'/'+alias);
    write(alias,html+' ');cli('verify',/aperçu divergent/);write(alias,html);
    write('dedi27/intrus.json','{}');cli('verify',/périmètre différent/);
    cli('verify',/périmètre différent/,'check-publication-diff.mjs');
    fs.unlinkSync(cwd+'/dedi27/intrus.json');
    env.FIXTURE_EVENT=JSON.stringify({...row,registration_enabled:true});
    cli('verify',/PREVIEW/);
    env.DEDI27_APPROVED=approval([JSON.parse(env.FIXTURE_EVENT)]);
    cli('verify',/complément modifié/);
    env.FIXTURE_EVENT=JSON.stringify(row);env.DEDI27_APPROVED=approval([row]);
    git('add','-A');cli('staged');
    if(commitMode){git('-c','user.name=Recette DEDI27','-c','user.email=recette@invalid.local','commit','--quiet','-m','Fixture ajout isolée');env.PUBLICATION_SHA=git('rev-parse','HEAD').toString().trim();assert.notEqual(env.PUBLICATION_SHA,sealed.base);cli('committed');const valid=env.PUBLICATION_SHA;env.PUBLICATION_SHA='0'.repeat(40);cli('committed',/commit inattendu/);env.PUBLICATION_SHA=valid;console.log('PASS HEAD^ local distinct, commit exact et SHA divergent refusé');}
    console.log('PASS CLI capture, --apply, verify, index isolé, manifest, agenda, intrus et relecture');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
