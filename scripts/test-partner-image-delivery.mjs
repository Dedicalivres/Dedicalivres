import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx={window:{},URL,document:{createElement:tag=>({tag,kids:[],handlers:{},append(...v){this.kids.push(...v)},setAttribute(){},addEventListener(k,f){this.handlers[k]=f},removeAttribute(k){delete this[k]},remove(){this.removed=true},replaceChildren(...v){this.kids=v}})}};
vm.runInNewContext(fs.readFileSync('partner-widgets.js','utf8'),ctx);
const DPW=ctx.window.DPW;
const original='https://pub-45a59368068e48578d3b1a1bb519c543.r2.dev/event-images/2026/12/1796148955863-b37f99c3-f9bf-4a04-9e72-8f41aaaac358.png';
const r={id:1,kind:'ulule',title:'Roman',author:'Auteur',description:'Projet',image_url:original,campaign_url:'https://fr.ulule.com/le-chien-du-forgeron/'};
test('promotion: responsive WebP, lazy loading, lien tracé inchangé',()=>{
 const card=DPW.promotionCard(r), im=card.kids[0];
 assert.equal(im.src,'/assets/partners/katell-1280.webp');assert.match(im.srcset,/katell-640.webp 640w/);assert.equal(im.loading,'lazy');assert.equal(im.width,1280);assert.equal(im.height,720);assert.equal(card.href,DPW.trackedCampaignUrl(r));assert.equal(r.image_url,original);
 im.handlers.error();assert.equal(im.src,original);assert.equal(im.srcset,undefined);im.handlers.error();assert.equal(card.kids[0].tag,'span');
});
test('preview et nouvelle image: originaux intacts',()=>{
 const preview=DPW.promotionCard(r,true);assert.equal(preview.kids[0].src,original);assert.equal(preview.kids[0].srcset,undefined);
 const changed={...r,image_url:original.replace('1796148955863','1796148955864')};assert.equal(DPW.promotionCard(changed).kids[0].src,changed.image_url);
});
test('les quatre dérivés WebP existent',()=>{for(const key of ['katell','elesia'])for(const width of [640,1280]){const data=fs.readFileSync('assets/partners/'+key+'-'+width+'.webp');assert.equal(data.toString('ascii',8,12),'WEBP');assert(data.length<200000)}});
