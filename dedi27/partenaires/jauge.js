window.DediOeuf=(()=>{
'use strict';
let seq=0, pinned=null;
const tx=v=>String(v).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const fm=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const eur=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',minimumFractionDigits:0,maximumFractionDigits:2});
const money=cents=>eur.format(cents/100);
const when=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
function phase(number,tiers){
 if(!Number.isFinite(number)||number<0)return {stage:0,level:null,title:'Financement du roman',hint:'Relevé indisponible',label:'Collecte Ulule'};
 if(number<100)return {stage:0,level:number,title:'Le roman prend forme',hint:'Objectif : financer le livre',label:'Financement du roman'};
 const passed=tiers.filter(t=>number>=t.at), next=tiers.find(t=>number<t.at), prev=passed.at(-1), min=prev?.at??100;
 if(!next)return {stage:prev?2:1,level:100,title:'Le roman prend vie',hint:prev?'Dernier super-pouvoir acquis':'Livre financé',label:'Financement du roman',prev};
 return {stage:number===100?1:2,level:number===100?100:Math.max(0,Math.min(100,Math.round((number-min)/(next.at-min)*100))),title:number===100?'Le roman prend vie':'Super-pouvoir en cours',hint:'Prochain palier : '+fm.format(next.at)+' %',label:number===100?'Financement du roman':'Vers le palier de '+fm.format(next.at)+' %',next,prev};
}
const shape='M48 9C33 10 18 30 14 53C9 74 23 90 48 90S87 73 82 53C77 30 63 10 48 9Z';
function egg(i,p,uid,unknown){
 const z=i===0?'#b18af7':i===1?'#98ddaf':'#ffce72';
 const defs='<defs><linearGradient id="l'+uid+'" x2=".8" y2="1"><stop stop-color="'+z+'"/><stop offset="1" stop-color="#533177"/></linearGradient><clipPath id="e'+uid+'"><path d="'+shape+'"/></clipPath><pattern id="s'+uid+'" width="18" height="13" patternUnits="userSpaceOnUse"><path d="M0 0Q9 18 18 0M-9 7Q0 25 9 7Q18 25 27 7" fill="none" stroke="#f8dfff" stroke-opacity=".33" stroke-width=".8"/></pattern></defs>';
 const halo='<ellipse cx="48" cy="90" rx="34" ry="5" fill="#120a1d" opacity=".8"/>';
 const shells=i===0?'<path d="'+shape+'" fill="#473757"/><g clip-path="url(#e'+uid+')"><path d="M0 '+(89-p*.8)+' Q25 '+(80-p*.8)+' 51 '+(89-p*.8)+'T100 '+(89-p*.8)+'V94H0Z" fill="'+(unknown?'#473757':'url(#l'+uid+')')+'"/><path d="'+shape+'" fill="url(#s'+uid+')"/></g><path d="'+shape+'" fill="none" stroke="#d7bbf0" stroke-width="2"/><path d="M38 22Q29 28 24 40" fill="none" stroke="#fff1ff" stroke-width="2" opacity=".58" stroke-linecap="round"/>':
 '<path d="M12 58L24 48L34 59L46 50L54 61L67 49L84 59C85 79 71 91 48 91S11 80 12 58Z" fill="url(#l'+uid+')" stroke="'+z+'" stroke-width="1.7"/><path d="M12 58L24 48L34 59L46 50L54 61L67 49L84 59C85 79 71 91 48 91S11 80 12 58Z" fill="url(#s'+uid+')"/><path d="M47 54Q40 44 26 44V23Q40 20 48 29Q56 20 70 23V44Q56 44 48 54Z" fill="#fff2ca" stroke="#89646f" stroke-width="1.4"/><path d="M48 29V53M30 30Q39 29 44 35M52 35Q57 30 66 30M29 36Q39 35 44 41M52 41Q57 37 66 36" fill="none" stroke="#89646f" stroke-width="1.1"/>'+
 (i===2?'<path class="spark" fill="#ffdb8d" d="M75 5l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM20 6l1.5 4.5L26 12l-4.5 1.5L20 18l-1.5-4.5L14 12l4.5-1.5z"/><circle cx="48" cy="13" r="3" fill="#ffe5ab"/>':'<path class="spark" stroke="#c9f8c9" stroke-width="1.8" stroke-linecap="round" d="M49 8v7M24 13l4 4M73 13l-4 4"/>');
 return '<svg aria-hidden="true" focusable="false" viewBox="0 0 96 98">'+defs+halo+shells+'</svg>';
}

function markup(slug, data=window.DediOeufDonnees){
 const row=data?.[slug]||{}, collected=row.collectedCents, target=row.targetCents, stamp=row.checkedAt&&new Date(row.checkedAt);
 const date=stamp&&!Number.isNaN(stamp.getTime())?when.format(stamp)+' (Paris)':typeof row.checkedDay==='string'?row.checkedDay:'';
 const valid=!!date&&Number.isSafeInteger(collected)&&collected>=0&&Number.isSafeInteger(target)&&target>0;
 const pct=valid?collected/target*100:null;
 const ts=Array.isArray(row.tiers)?row.tiers.filter(t=>Number.isFinite(t.at)&&t.at>100&&typeof t.name==='string'&&t.name.trim()).slice().sort((a,b)=>a.at-b.at):[];
 const s=phase(pct,ts),id='oeuf-'+(++seq);
 const acquired=valid?ts.filter(t=>pct>=t.at):[];
 const earned=acquired.length?fm.format(acquired.length)+' super-pouvoir'+(acquired.length===1?' débloqué':'s débloqués'):'';
 let details='';
 if(!valid)details='<p>Les montants Ulule n’ont pas pu être vérifiés. Aucun chiffre n’est affiché.</p>';
 else details='<p>'+money(collected)+' collectés sur '+money(target)+'.</p>';
 if(valid&&collected<target)details+='<p>Encore <strong>'+money(target-collected)+'</strong> pour financer le livre.</p>';
 else if(valid){
  details+='<p class="oeuf-acquis">Livre financé.</p>';
  if(acquired.length){
   details+='<p class="oeuf-acquis"><strong>Super-pouvoir'+(acquired.length===1?' débloqué':'s débloqués')+'</strong></p><ul class="oeuf-acquis-list">'+acquired.map(t=>'<li><span class="oeuf-acquis-check" aria-hidden="true">✓</span><strong>'+fm.format(t.at)+' %</strong><span>'+tx(t.name)+'</span></li>').join('')+'</ul>';
  }
  if(s.next)details+='<p class="oeuf-next"><strong>Super-pouvoir en cours :</strong> '+tx(s.next.name)+' à '+fm.format(s.next.at)+' %.</p>';
  if(s.next)details+='<p>Encore <strong>'+money(Math.max(0,Math.ceil(target*s.next.at/100-1e-8)-collected))+'</strong> pour débloquer ce bonus.</p>';
  else details+='<p>Aucun prochain palier vérifié.</p>';
  if(row.scope&&(s.next||s.prev))details+='<p class="oeuf-releve">'+tx(row.scope)+'</p>';
 }
 const percent=valid?fm.format(pct)+' %':'';
 return '<div class="dedi-oeuf" data-oeuf><button type="button" class="oeuf-toggle" aria-expanded="false" aria-controls="'+id+'">'+egg(s.stage,pct??0,id,!valid)+'<span><strong>'+tx(s.title)+'</strong><small>'+tx(s.hint)+'</small>'+(earned?'<small class="oeuf-earn-count">'+tx(earned)+'</small>':'')+'</span><i aria-hidden="true">i</i></button><div class="oeuf-bulle" hidden id="'+id+'"><div class="oeuf-metric"><strong>'+tx(s.label)+'</strong>'+(valid?'<b>'+percent+'</b>':'')+'</div>'+
 (valid?'<div class="oeuf-piste phase-'+s.stage+'" role="progressbar" aria-label="'+tx(s.label)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+s.level+'"><span style="width:'+s.level+'%"></span></div>':'')+details+
 (valid?'<p class="oeuf-releve">Relevé Ulule du '+tx(date)+' · Pas en direct.</p>':'')+'</div></div>';
}
const media=matchMedia('(hover:hover) and (pointer:fine)');
const bound=e=>e instanceof Element?e.closest('[data-oeuf]'):null;
function flip(w,on){if(!w)return;const b=w.querySelector('button'),p=w.querySelector('.oeuf-bulle');if(!b||!p)return;p.hidden=!on;b.setAttribute('aria-expanded',on?'true':'false');}
function closeOther(w){for(const x of document.querySelectorAll('[data-oeuf]'))if(x!==w)flip(x,false);if(pinned!==w)pinned=null;}
document.addEventListener('pointerover',e=>{const w=bound(e.target);if(media.matches&&e.pointerType==='mouse'&&w&&!w.contains(e.relatedTarget)){closeOther(w);flip(w,true);}});
document.addEventListener('pointerout',e=>{const w=bound(e.target);if(media.matches&&e.pointerType==='mouse'&&w&&pinned!==w&&!w.contains(e.relatedTarget))flip(w,false);});
document.addEventListener('click',e=>{const b=e.target instanceof Element?e.target.closest('.oeuf-toggle'):null;if(!b)return;const w=bound(b),open=pinned!==w;closeOther(w);pinned=open?w:null;flip(w,open);});
document.addEventListener('keydown',e=>{const w=bound(e.target);if(w&&e.key==='Escape'){pinned=null;flip(w,false);w.querySelector('button').focus();}});
return {markup,phase};
})();
