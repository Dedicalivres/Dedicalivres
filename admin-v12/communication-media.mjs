/* Lecture seule : images référencées par les événements validés, aucune génération IA. */
const MAX_IMAGE=25*1024*1024,MAX_ARCHIVE=150*1024*1024;
const GATEWAY='https://dedicalivres-daily-export.dedicalivres.workers.dev/media';
const R2='https://pub-45a59368068e48578d3b1a1bb519c543.r2.dev';
const enc=new TextEncoder();
const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'};
const ascii=(b,i,n)=>String.fromCharCode(...b.subarray(i,i+n));
const pathOK=p=>/^event-images\/[A-Za-z0-9._/-]+$/.test(p)&&p.split('/').every(v=>v&&v!=='.'&&v!=='..');
export function mediaRef(value){
 const s=String(value??'').trim();if(!s||s.length>2048)return null;
 if(pathOK(s))return {url:GATEWAY+'/'+s,source:s};
 try{
  const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||u.port||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname)||/\.(local|internal|localhost)$/i.test(u.hostname))return null;
  const source=u.origin+u.pathname;
  if(u.origin===R2){const p=u.pathname.slice(1);return pathOK(p)?{url:GATEWAY+'/'+p,source}:null;}
  if(u.origin===new URL(GATEWAY).origin){const p=u.pathname.slice('/media/'.length);return u.pathname.startsWith('/media/')&&pathOK(p)?{url:GATEWAY+'/'+p,source}:null;}
  // Reprend uniquement le proxy public déjà employé par le module V11.
  u.hash='';return {url:GATEWAY+'/remote?url='+encodeURIComponent(u.href),source};
 }catch{return null;}
}
export function sniffType(b){
 if(b.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x))return 'image/png';
 if(b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
 if(b.length>=12&&ascii(b,0,4)==='RIFF'&&ascii(b,8,4)==='WEBP')return 'image/webp';
 if(b.length>=6&&['GIF87a','GIF89a'].includes(ascii(b,0,6)))return 'image/gif';
 if(b.length>=16&&ascii(b,4,4)==='ftyp'&&['avif','avis'].includes(ascii(b,8,4)))return 'image/avif';
 return null;
}
export function filename(row,index,extension){
 const slug=String(row.title||'evenement').normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,75)||'evenement';
 const id=String(row.id||'').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,60)||'id';
 const date=/^\d{4}-\d{2}-\d{2}$/.test(row.start_date)?row.start_date:'date';
 return `${date}-${slug}-${id}-${index+1}.${extension}`;
}
export async function fetchOriginal(row,{signal,fetcher=globalThis.fetch,maxBytes=MAX_IMAGE}={}){
 const ref=mediaRef(row.image_url);if(!ref)throw Error('Image absente ou référence non exploitable.');
 const abort=new AbortController(),cancel=()=>abort.abort();signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
 const timeout=setTimeout(cancel,30000);
 try{
  const res=await fetcher(ref.url,{credentials:'omit',referrerPolicy:'no-referrer',signal:abort.signal,redirect:'error'});
  if(!res.ok)throw Error('HTTP '+res.status);
  const type=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(!extensions[type])throw Error('Format non accepté : JPEG, PNG, WebP, GIF ou AVIF uniquement.');
  const limit=Math.min(MAX_IMAGE,maxBytes);if(limit<=0||Number(res.headers.get('content-length'))>limit)throw Error('Volume maximal atteint. Réduire la sélection.');
  let bytes;
  if(res.body?.getReader){const reader=res.body.getReader(),pieces=[];let total=0;try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error('Volume maximal atteint. Réduire la sélection.');}pieces.push(value);}bytes=new Uint8Array(total);let off=0;for(const p of pieces){bytes.set(p,off);off+=p.byteLength;}}finally{reader.releaseLock();}}
  else{bytes=new Uint8Array(await res.arrayBuffer());if(bytes.length>limit)throw Error('Volume maximal atteint. Réduire la sélection.');}
  if(abort.signal.aborted)throw Error('Extraction interrompue.');
  if(!bytes.length||sniffType(bytes)!==type)throw Error('Le contenu ne correspond pas au format annoncé.');
  return {bytes,type,extension:extensions[type],source:ref.source,sha256:await sha256(bytes)};
 }finally{clearTimeout(timeout);signal?.removeEventListener('abort',cancel);}
}
export async function sha256(bytes){return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let n=0;n<8;n++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
// ZIP STORE : chaque fichier est conservé octet pour octet. Sans script CDN ni compression d’images.
export function zipStore(files){
 if(!Array.isArray(files)||files.length<1||files.length>250)throw Error('Nombre de fichiers ZIP invalide.');
 const local=[],central=[],used=new Set();let offset=0,centralSize=0,total=0;
 function block(length){const a=new Uint8Array(length);return [a,new DataView(a.buffer)];}
 for(const f of files){
  const name=String(f.name);if(!/^[A-Za-z0-9._-]+$/.test(name)||name==='.'||name==='..'||used.has(name))throw Error('Nom de fichier ZIP non sûr ou déjà utilisé.');used.add(name);
  const n=enc.encode(name),data=typeof f.data==='string'?enc.encode(f.data):f.data;if(!(data instanceof Uint8Array))throw Error('Fichier ZIP invalide.');total+=data.length;if(total>MAX_ARCHIVE)throw Error('Archive supérieure à 150 Mio.');
  const crc=crc32(data),[lh,lv]=block(30);lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(12,0x21,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,n.length,true);local.push(lh,n,data);
  const [ch,cv]=block(46);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,0x21,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);central.push(ch,n);centralSize+=ch.length+n.length;offset+=lh.length+n.length+data.length;
 }
 const [end,ev]=block(22);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);return new Blob([...local,...central,end],{type:'application/zip'});
}
export function manifestEntry(row,index){return {id:String(row.id),titre:String(row.title||''),type:String(row.type||''),date_debut:row.start_date,date_fin:row.end_date||null,ville:row.city||'',region:row.region||'',pays:row.country_code||'',fiche:'https://dedicalivres.fr/event.html?id='+encodeURIComponent(row.id),source_image:mediaRef(row.image_url)?.source||null,index:index+1};}
export async function extractOriginals(rows,{signal,progress=()=>{},fetcher=globalThis.fetch}={}){
 if(!rows.length||rows.length>150)throw Error('Choisir de 1 à 150 rencontres par extraction.');
 const entries=[],files=[];let volume=0;
 for(const [index,row] of rows.entries()){
  if(signal?.aborted)throw Error('Extraction interrompue.');progress(index+1,rows.length);
  const entry=manifestEntry(row,index);entries.push(entry);
  try{const img=await fetchOriginal(row,{signal,fetcher,maxBytes:MAX_ARCHIVE-1024*1024-volume});volume+=img.bytes.length;const name=filename(row,index,img.extension);files.push({name,data:img.bytes});Object.assign(entry,{statut:'ok',fichier:name,mime:img.type,octets:img.bytes.length,sha256:img.sha256});}
  catch(err){if(signal?.aborted)throw Error('Extraction interrompue.');Object.assign(entry,{statut:'echec',raison:err.message});}
 }
 return {entries,files};
}
