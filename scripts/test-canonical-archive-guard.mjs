import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const script=path.resolve('scripts/build-event-canonical-map.mjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'canonical-archives-'));
const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:'pipe'});
const run=()=>execFileSync(process.execPath,[script],{cwd:root,stdio:'pipe'});
const page=(id,name)=>`<link rel="canonical" href="https://dedicalivres.fr/evenement/${name}.html"><main data-event-id="${id}"></main>`;
try {
 fs.mkdirSync(path.join(root,'evenement'));
 fs.mkdirSync(path.join(root,'docs/territoires'),{recursive:true});
 const write=(f,v)=>fs.writeFileSync(path.join(root,f),v);
 write('evenement/a.html',page('a','a'));
 write('evenement/archive.html',page('b','archive'));
 write('docs/territoires/event-canonical-map.json',JSON.stringify({a:'evenement/a.html'}));
 write('docs/territoires/catalogue-public.json',JSON.stringify({events:[{id:'a'}]}));
 git('init','-q');git('add','.');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture');
 run();assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'docs/territoires/event-canonical-map.json'))),{a:'evenement/a.html'});
 write('evenement/archive.html',page('b','archive')+'mutation');
 assert.throws(run);write('evenement/archive.html',page('b','archive'));
 write('evenement/new.html',page('c','new'));assert.throws(run);fs.unlinkSync(path.join(root,'evenement/new.html'));
 write('docs/territoires/catalogue-public.json',JSON.stringify({events:[{id:'a'},{id:'missing'}]}));assert.throws(run);
 console.log('PASS 4 contrôles canonique/archive');
} finally {fs.rmSync(root,{recursive:true,force:true});}
