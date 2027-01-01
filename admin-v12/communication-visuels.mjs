import {fetchOriginal,filename,manifestEntry,sha256} from './communication-media.mjs';
export const formats=Object.freeze({feed:{label:'Carrousel 4:5',width:1080,height:1350},story:{label:'Story 9:16',width:1080,height:1920},square:{label:'Carré 1:1',width:1080,height:1080},wide:{label:'Paysage',width:1600,height:900}});
const C={ink:'#472754',cream:'#fff9ef',light:'#f2e8de',orange:'#cf541f',prune:'#542760'};
const clean=x=>String(x??'').replace(/\s+/gu,' ').trim();
function category(value){const t=clean(value).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();if(t.includes('dedicace'))return {ink:'#43206f',pale:'#f0e7fa'};if(t.includes('festival'))return {ink:'#a83d16',pale:'#fff0e8'};if(t.includes('salon'))return {ink:'#155580',pale:'#e7f4fc'};return {ink:'#155e49',pale:'#e6f7f1'};}

const fr=new Intl.DateTimeFormat('fr-FR',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
function dateLabel(r){const fmt=v=>fr.format(new Date(v+'T00:00:00Z'));return r.end_date&&r.start_date!==r.end_date?fmt(r.start_date)+' – '+fmt(r.end_date):fmt(r.start_date);}
function font(ctx,size,face='Atkinson',weight='400'){ctx.font=`${weight} ${size}px "Dedi ${face}"`;}
function wrap(ctx,text,width){
 const result=[];let line='';for(const word of clean(text).split(' ')){
  if(!word)continue;
  if(ctx.measureText(line?line+' '+word:word).width<=width){line=line?line+' '+word:word;continue;}
  if(line){result.push(line);line='';}
  if(ctx.measureText(word).width<=width){line=word;continue;}
  for(const char of Array.from(word)){if(line&&ctx.measureText(line+char).width>width){result.push(line);line='';}line+=char;}
 }if(line)result.push(line);return result;
}
function fit(ctx,text,x,y,w,h,{max=62,min=26,face='Atkinson',weight='400',color=C.ink}={}){
 if(!clean(text))return 0;
 for(let s=max;s>=min;s-=2){font(ctx,s,face,weight);const lines=wrap(ctx,text,w),lh=s*1.14;if(lines.length*lh<=h&&lines.every(line=>ctx.measureText(line).width<=w)){
  ctx.fillStyle=color;for(const [i,line] of lines.entries())ctx.fillText(line,x,y+i*lh);return lines.length*lh;
 }}throw Error('Texte trop long pour ce format : utiliser Canva pour l’adapter.');
}
function contain(ctx,img,x,y,w,h){const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;if(!iw||!ih||iw*ih>40e6)throw Error('Dimensions d’image non exploitables.');const scale=Math.min(w/iw,h/ih),rw=iw*scale,rh=ih*scale;ctx.drawImage(img,x+(w-rw)/2,y+(h-rh)/2,rw,rh);}
async function image(src){return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Décodage image impossible.'));i.src=src;});}
async function imageFromBytes(data,type){const u=URL.createObjectURL(new Blob([data],{type}));try{return await image(u);}finally{URL.revokeObjectURL(u);}}
async function brand(){
 if(!document.fonts)throw Error('Polices de la charte indisponibles.');
 const rs=await Promise.all([document.fonts.load('400 40px "Dedi Garamond"'),document.fonts.load('400 28px "Dedi Atkinson"'),document.fonts.load('700 28px "Dedi Atkinson"')]);if(rs.some(x=>!x.length))throw Error('Polices de la charte indisponibles.');return image('/assets/brand/logo-3d-clair.webp');
}
export async function renderVisual(row,img,logo,format){
 const f=formats[format];if(!f)throw Error('Format inconnu.');const {width:w,height:h}=f,wide=w>h,story=format==='story',theme=category(row.type);if(/^annul[ée]/i.test(clean(row.title)))throw Error('Rencontre annoncée annulée : vérifier la fiche avant communication.');
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Rendu local indisponible.');ctx.textBaseline='top';
 const m=Math.round(w*(wide?.04:.065)),safeTop=story?190:m,safeBottom=h-(story?220:m),logoSize=wide?96:110,headerBottom=safeTop+logoSize+24;
 ctx.fillStyle=C.cream;ctx.fillRect(0,0,w,h);ctx.fillStyle=C.prune;ctx.fillRect(0,0,20,h);ctx.fillStyle=C.orange;ctx.fillRect(20,0,8,h);ctx.fillStyle=C.prune;ctx.fillRect(w-20,0,20,h);
 contain(ctx,logo,m,safeTop,logoSize,logoSize);
 fit(ctx,'Dédicalivres',m+logoSize+22,safeTop+8,w-2*m-logoSize-22,60,{max:58,min:38,face:'Garamond'});
 fit(ctx,'AGENDA LITTÉRAIRE FRANCOPHONE',m+logoSize+22,safeTop+72,w-2*m-logoSize-22,32,{max:24,min:18,weight:'700'});
 ctx.fillStyle=C.orange;ctx.fillRect(m,headerBottom-8,w-2*m,4);
 const footY=safeBottom-38;const contentBottom=footY-25;const x=wide?m+660:m,y=wide?headerBottom+22:(format==='square'?headerBottom+410:format==='story'?headerBottom+820:headerBottom+620),tw=w-m-x;
 const frame={x:m,y:headerBottom+18,w:wide?610:w-2*m,h:wide?contentBottom-headerBottom-36:y-headerBottom-38};
 ctx.fillStyle=theme.pale;ctx.fillRect(frame.x,frame.y,frame.w,frame.h);contain(ctx,img,frame.x+12,frame.y+12,frame.w-24,frame.h-24);
 const end=contentBottom;let cur=y;
 const type=clean(row.type)||'Rencontre littéraire';
 cur+=fit(ctx,type.toUpperCase(),x,cur,tw,48,{max:28,min:20,weight:'700',color:theme.ink})+12;
 const titleHeight=end-cur-(story?180:125);if(titleHeight<36)throw Error('Espace insuffisant pour le titre.');
 cur+=fit(ctx,row.title,x,cur,tw,titleHeight,{max:wide?60:64,min:30,face:'Garamond'})+12;
 const dateH=fit(ctx,dateLabel(row),x,cur,tw,story?86:64,{max:story?38:32,min:24,weight:'700'});cur+=dateH+7;
 const pays={FR:'France',BE:'Belgique',CH:'Suisse',LU:'Luxembourg',MC:'Monaco'};const location=[row.city,row.region,pays[row.country_code]||row.country_code].map(clean).filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(' · ');
 cur+=fit(ctx,location,x,cur,tw,Math.max(28,end-cur-(row.registration_force_status==='annule'?62:0)),{max:story?35:30,min:21})+6;
 if(row.registration_force_status==='annule')fit(ctx,'Inscriptions annulées : vérifier la fiche',x,cur,tw,Math.max(25,end-cur),{max:26,min:20,weight:'700',color:C.orange});
 ctx.fillStyle=C.prune;ctx.fillRect(m,footY-15,w-2*m,2);fit(ctx,'dedicalivres.fr · Informations à vérifier sur la fiche',m,footY,w-2*m,38,{max:26,min:19,weight:'700'});
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG non produit.')),'image/png'));
 if(blob.type!=='image/png'||!blob.size)throw Error('PNG non produit.');return blob;
}
export async function composeVisuals(rows,choices,{signal,progress=()=>{},fetcher=globalThis.fetch}={}){
 if(!rows.length||!choices.length||new Set(choices).size!==choices.length||choices.some(c=>!formats[c])||rows.length*choices.length>32)throw Error('Choisir au plus 32 visuels (rencontres × formats).');
 const logo=await brand(),entries=[],files=[];let volume=0;
 for(const [index,row] of rows.entries()){
  if(signal?.aborted)throw Error('Composition interrompue.');const entry=manifestEntry(row,index);entry.exports=[];entries.push(entry);let source,img,error;
  try{source=await fetchOriginal(row,{signal,fetcher});img=await imageFromBytes(source.bytes,source.type);entry.original_sha256=source.sha256;entry.original_mime=source.type;entry.original_octets=source.bytes.length;}
  catch(err){error=err.message;}
  for(const [fIndex,format] of choices.entries()){
   if(signal?.aborted)throw Error('Composition interrompue.');progress(index*choices.length+fIndex+1,rows.length*choices.length);
   const f=formats[format],result={format,largeur:f.width,hauteur:f.height};entry.exports.push(result);
   try{if(error)throw Error(error);const blob=await renderVisual(row,img,logo,format);if(blob.size+volume>140*1024*1024)throw Error('Volume maximal atteint. Réduire la sélection.');volume+=blob.size;
    const data=new Uint8Array(await blob.arrayBuffer()),name=filename(row,index,format+'.png');files.push({name,data,blob,title:row.title,format});Object.assign(result,{statut:'ok',fichier:name,octets:data.length,sha256:await sha256(data)});
   }catch(err){Object.assign(result,{statut:'echec',raison:err.message});}
  }
 }
 return {entries,files};
}
