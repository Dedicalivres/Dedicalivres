import {suivreIdentite} from './session-events.mjs';
import {eventHref} from './event-selection.mjs';
export const COLS='id,title,type,city,region,country_code,start_date,end_date,website,image_url,lat,lng,description,price,validated,rejected';
export const ALERTES={source:'Source absente ou lien mal formé',visuel:'Visuel absent ou lien mal formé',point:'Coordonnées absentes ou invalides',lieu:'Commune ou territoire incomplet',date:'Date manquante ou incohérente',texte:'Description absente',tarif:'Tarif non renseigné',type:'Type absent ou non reconnu',doublon:'Doublon potentiel'};
const types=new Set(['Autre','Dédicace','Festival','Rencontre','Salon']),pays=new Set(['FR','BE','CH','LU','MC']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const present=v=>typeof v==='string'&&v.trim().length>0;
const norm=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const dateOk=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const urlOk=(v,https=false)=>{try {const u=new URL(v);return typeof v==='string'&&v===v.trim()&&/^https?:\/\//i.test(v)&&(!https||u.protocol==='https:')&&!u.username&&!u.password&&u.hostname.includes('.')&&!/(?:^|\.)(localhost|local|internal|test)$/i.test(u.hostname)&&!/[\s\\]/.test(v);}catch{return false;}};
const pointOk=(lat,lng)=>typeof lat==='number'&&typeof lng==='number'&&Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180&&(lat!==0||lng!==0);
export const territoireLabel=r=>r.country_code==='FR'?(present(r.region)?'FR · '+r.region:'FR · région inconnue'):(pays.has(r.country_code)?r.country_code:'Territoire inconnu');
export function analyser(rows){const ids=new Set(),dupes=new Map(),items=[];
 for(const r of rows){
  if(!r||!uuid.test(r.id)||ids.has(r.id)||r.validated!==true||r.rejected!==false)throw Error('Inventaire non fiable.');
  ids.add(r.id);const flags=[];
  if(!urlOk(r.website))flags.push('source');if(!urlOk(r.image_url,true))flags.push('visuel');if(!pointOk(r.lat,r.lng))flags.push('point');
  if(!present(r.city)||!pays.has(r.country_code)||(r.country_code==='FR'&&!present(r.region)))flags.push('lieu');
  if(!dateOk(r.start_date)||(r.end_date!=null&&(!dateOk(r.end_date)||r.end_date<r.start_date)))flags.push('date');
  if(!present(r.description))flags.push('texte');if(!present(r.price))flags.push('tarif');if(!types.has(r.type))flags.push('type');
  const item={id:r.id,title:r.title||'Sans titre',city:r.city||'',date:r.start_date||'',type:r.type||'',territoire:territoireLabel(r),flags};items.push(item);
  if(norm(r.title)&&norm(r.city)&&pays.has(r.country_code)&&dateOk(r.start_date)){const k=JSON.stringify([norm(r.title),norm(r.city),r.country_code,r.start_date]);const list=dupes.get(k)||[];list.push(item);dupes.set(k,list);}
 }
 for(const list of dupes.values())if(list.length>1)for(const item of list)item.flags.push('doublon');
 const counts=Object.fromEntries(Object.keys(ALERTES).map(k=>[k,items.filter(r=>r.flags.includes(k)).length]));
 return {items:items.sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title,'fr')||a.id.localeCompare(b.id)),counts,total:items.length,alerted:items.filter(i=>i.flags.length).length};
}
export function filtrer(items,flag,territoire,mot){const q=norm(mot);return items.filter(i=>i.flags.length&&(flag==='all'||i.flags.includes(flag))&&(territoire==='all'||i.territoire===territoire)&&(!q||norm(i.title+' '+i.city).includes(q)));}
export async function collecter(client,scope,today,alive=()=>true){
 if(!['current','past','all'].includes(scope)||!dateOk(today))throw Error('Périmètre invalide.');
 const rows=[],size=200,max=5000;let cursor=null,total=null;
 for(let page=0;page<=Math.ceil(max/size);page++){
  if(!alive())throw Error('Contrôle interrompu.');
  let query=client.from('events').select(COLS,{count:'exact'}).eq('validated',true).eq('rejected',false);
  if(scope==='current')query=query.or('end_date.gte.'+today+',and(end_date.is.null,start_date.gte.'+today+')');
  if(scope==='past')query=query.or('end_date.lt.'+today+',and(end_date.is.null,start_date.lt.'+today+')');
  if(cursor)query=query.gt('id',cursor);
  const r=await query.order('id',{ascending:true}).limit(size);
  if(!alive())throw Error('Contrôle interrompu.');
  if(r.error||!Array.isArray(r.data)||!Number.isInteger(r.count)||r.count<0||r.data.length>size)throw Error('Inventaire inaccessible.');
  if(total===null){total=r.count;if(total>max)throw Error('Périmètre trop volumineux : réduire la période.');}
  if(r.count!==total-rows.length||r.data.length!==Math.min(size,r.count))throw Error('Le catalogue a changé ou un lot manque. Actualise le contrôle.');
  for(const row of r.data){if(!uuid.test(row?.id)||cursor&&row.id<=cursor)throw Error('Ordre ou identifiant inattendu.');cursor=row.id;rows.push(row);}
  if(rows.length===total)return analyser(rows);
 }
 throw Error('Contrôle incomplet, actualise.');
}
function demarrer(){
 const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
 let gen=0,page=0,result=null;
 const clear=()=>{gen++;result=null;q('resultats').hidden=true;q('controle').hidden=true;q('compteurs').replaceChildren();q('fiches').replaceChildren();q('nombre').textContent='';};
 async function admin(g){
  if(!client)return null;const token=await client.auth.getUser(),id=token.data?.user?.id;if(g!==gen||token.error||!id)return null;
  const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1),latest=await client.auth.getUser();
  return g===gen&&!r.error&&!latest.error&&latest.data?.user?.id===id&&r.data?.length===1&&r.data[0].user_id===id?id:null;
 }
 function option(el,val,label){const o=add(el,'option',label);o.value=val;}
 function render(){
  if(!result)return;const filtered=filtrer(result.items,q('filtre').value,q('territoire').value,q('mot').value),last=Math.max(0,Math.ceil(filtered.length/20)-1);page=Math.min(page,last);const start=page*20;
  q('nombre').textContent=filtered.length+' fiche(s) · page '+(page+1)+' / '+(last+1);q('fiches').replaceChildren();
  for(const it of filtered.slice(start,start+20)){const card=add(q('fiches'),'article');add(card,'h3',it.title);add(card,'p',[it.date,it.city,it.territoire,it.type].filter(Boolean).join(' · '));add(card,'p',it.flags.map(f=>ALERTES[f]).join(' · '));const l=add(card,'a','Ouvrir la correction V12');l.href=eventHref('agenda-correction',it.id);}
  if(!filtered.length)add(q('fiches'),'p','Aucune fiche correspondant à ce filtre.');
  q('precedent').disabled=page===0;q('suivant').disabled=page>=last;
 }
 async function charger(){
  clear();const g=gen,scope=q('scope').value;q('actualiser').disabled=true;q('statut').textContent='Vérification…';
  try{
   const id=await admin(g);if(!id)throw Error('Connexion ADMIN requise.');if(g!==gen)return;
   q('controle').hidden=false;
   const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const data=await collecter(client,scope,today,()=>g===gen);
   if(await admin(g)!==id||g!==gen)throw Error('Session non confirmée.');
   result=data;page=0;const div=q('compteurs');const count=(label,n,key)=>{const a=add(div,'article');add(a,'h3',String(n));add(a,'p',label);if(key){const b=add(a,'button','Voir les fiches');b.type='button';b.disabled=n===0;b.onclick=()=>{q('filtre').value=key;q('territoire').value='all';q('mot').value='';page=0;render();q('filtre').focus();};}};
   count('Rencontres examinées',data.total);count('Avec au moins un signalement',data.alerted,'all');for(const [k,v] of Object.entries(ALERTES))count(v,data.counts[k],k);
   const f=q('filtre'),t=q('territoire');f.replaceChildren();t.replaceChildren();option(f,'all','Tous les signalements');for(const [k,v] of Object.entries(ALERTES))option(f,k,v);option(t,'all','Tous les territoires');for(const v of [...new Set(data.items.map(x=>x.territoire))].sort((a,b)=>a.localeCompare(b,'fr')))option(t,v,v);
   q('resultats').hidden=false;q('statut').textContent='Contrôle terminé · '+today+' · '+data.total+' fiches examinées ; aucune modification.';render();
  }catch(e){if(gen===g){result=null;q('resultats').hidden=true;q('compteurs').replaceChildren();q('fiches').replaceChildren();q('statut').textContent=e.message;}}finally{if(g===gen)q('actualiser').disabled=false;}
 }
 q('actualiser').onclick=charger;q('scope').onchange=charger;
 for(const k of ['filtre','territoire','mot'])q(k).addEventListener(k==='mot'?'input':'change',()=>{page=0;render();});
 q('precedent').onclick=()=>{page--;render();};q('suivant').onclick=()=>{page++;render();};
 const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();q('statut').textContent=change==='fermer'?'Connexion ADMIN requise.':'Vérification…';if(change==='recharger')setTimeout(charger,0);});
 void charger();
}
if(typeof document!=='undefined')demarrer();
