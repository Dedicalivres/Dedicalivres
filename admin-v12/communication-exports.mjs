import {mediaRef,extractOriginals,zipStore} from './communication-media.mjs';
import {composeVisuals,formats} from './communication-visuels.mjs';
export function bindMediaExports($,{authorize,range}){
 let rows=[],revision=0,controller=null,result=null,objectURLs=[],busy=false;
 const panel=$('media-exports'),info=$('media-statut'),previews=$('media-previews'),errors=$('media-errors');
 const buttons=['media-originals','media-render','media-zip','media-manifest'];
 const chosen=()=>[...panel.querySelectorAll('input[data-format]:checked')].map(e=>e.value);
 function clearOutput(){
  ++revision;controller?.abort();controller=null;busy=false;result=null;for(const u of objectURLs)URL.revokeObjectURL(u);objectURLs=[];previews.replaceChildren();errors.replaceChildren();
  info.textContent='';controls();
 }
 function controls(){
  const n=rows.length,choices=chosen();$('media-count').textContent=`${n} rencontre(s) sélectionnée(s), ${rows.filter(r=>mediaRef(r.image_url)).length} référence(s) d’image exploitable(s).`;
  $('media-originals').disabled=busy||!n||n>150;
  $('media-render').disabled=busy||!n||!choices.length||n*choices.length>32||!$('media-rights').checked;
  $('media-zip').disabled=busy||!result?.files?.length;$('media-manifest').disabled=busy||!result;
  for(const b of previews.querySelectorAll('button'))b.disabled=busy||!result;
  $('media-render-limit').textContent=n*choices.length>32?'Réduire la sélection ou les formats (32 PNG maximum).':'';
 }
 function reset(){rows=[];$('media-rights').checked=false;clearOutput();}
 function update(items){rows=items.slice();$('media-rights').checked=false;clearOutput();}
 async function check(rev){if(rev!==revision||!await authorize()||rev!==revision)throw Error('Session ADMIN ou sélection changée.');}
 function showError(text){const li=document.createElement('li');li.textContent=text;errors.append(li);}
 function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),15000);}
 async function deliver(kind,item){
  const rev=revision,r=result;if(!r||busy)return;busy=true;controls();
  try{await check(rev);if(result!==r)throw Error('Sélection modifiée.');const date=r.manifest.periode.du;
   if(kind==='manifest')download(new Blob([r.json],{type:'application/json;charset=utf-8'}),`DedicA-${r.mode}-${date}-manifest.json`);
   else if(kind==='file')download(item.blob,item.name);
   else{const zip=zipStore([...r.files.map(({name,data})=>({name,data})),{name:'manifest.json',data:r.json}]);await check(rev);download(zip,`DedicA-${r.mode}-${date}${r.failures?'-partiel':''}.zip`);}
   if(rev===revision)info.textContent='Téléchargement local demandé. Aucun envoi.';
  }catch(e){if(rev===revision){clearOutput();info.textContent=e.message;}}
  finally{if(rev===revision){busy=false;controls();}}
 }
 async function prepare(mode){
  if(busy||!rows.length)return;const selected=rows.slice(),choices=chosen(),period=range(),rights=$('media-rights').checked;
  if(mode==='visuels'&&(!rights||!choices.length||selected.length*choices.length>32))return;
  clearOutput();const rev=revision,active=new AbortController();controller=active;busy=true;controls();
  try{
   await check(rev);
   const progress=(n,total)=>{if(rev===revision)info.textContent=`Préparation locale ${n}/${total}…`;};
   const data=mode==='photos'?await extractOriginals(selected,{signal:active.signal,progress}):await composeVisuals(selected,choices,{signal:active.signal,progress});
   await check(rev);if(active.signal.aborted)return;
   let failures=0;for(const row of data.entries){
    const candidates=mode==='photos'?[row]:row.exports;
    for(const entry of candidates)if(entry.statut==='echec'){++failures;showError(row.titre+(entry.format?` (${formats[entry.format].label})`:'')+' : '+entry.raison);}
   }
   const manifest={schema:'dedicalivres-communication-v12-1',cree_le:new Date().toISOString(),mode,periode:period,selection:'Rencontres validées non rejetées ; critère de période indiqué ; sélection explicite.',droits:mode==='photos'?'Archive de travail ; droits de réutilisation à vérifier avant diffusion.':'Contrôle humain déclaré sur les visuels sélectionnés avant composition ; conserver la preuve séparément.',origine:mode==='photos'?'Images originales référencées dans l’agenda, octets conservés.':'Composition locale déterministe à partir des images originales, du logo officiel et des polices intégrées. Aucun visuel généré par IA.',fichiers_reussis:data.files.length,echecs:failures,rencontres:data.entries};
   result={mode,manifest,json:JSON.stringify(manifest,null,2)+'\n',files:data.files,failures};
   if(mode==='visuels')for(const file of data.files){const article=document.createElement('article'),title=document.createElement('b'),img=document.createElement('img'),button=document.createElement('button');title.textContent=file.title+' · '+formats[file.format].label;img.src=URL.createObjectURL(file.blob);objectURLs.push(img.src);img.alt='Aperçu de '+file.title+' · '+formats[file.format].label;img.loading='lazy';button.type='button';button.textContent='Télécharger PNG';button.addEventListener('click',()=>void deliver('file',file));article.append(title,img,button);previews.append(article);}
   info.textContent=data.files.length?`${failures?'Préparation partielle':'Préparation terminée'} : ${data.files.length} fichier(s), ${failures} échec(s). Téléchargement local disponible.`:`Aucun fichier produit (${failures} échec(s)). Le manifeste explique les erreurs.`;
  }catch(e){if(rev===revision){clearOutput();info.textContent=e.message;}}
  finally{if(rev===revision){busy=false;controller=null;controls();}}
 }
 $('media-originals').addEventListener('click',()=>void prepare('photos'));$('media-render').addEventListener('click',()=>void prepare('visuels'));
 $('media-zip').addEventListener('click',()=>void deliver('zip'));$('media-manifest').addEventListener('click',()=>void deliver('manifest'));
 $('media-rights').addEventListener('change',clearOutput);for(const box of panel.querySelectorAll('input[data-format]'))box.addEventListener('change',clearOutput);
 reset();return {reset,update};
}
