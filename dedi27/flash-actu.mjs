export const DAYS=8;
const dateParser = new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit'});
const day = str => {
 if (typeof str!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return NaN;
 const t=Date.parse(str+'T00:00:00Z');
 return Number.isFinite(t) && new Date(t).toISOString().slice(0,10)===str ? t/86400000 : NaN;
};
export function parisDate(now) {
 const p=Object.fromEntries(dateParser.formatToParts(now).map(({type,value})=>[type,value]));
 return p.year+'-'+p.month+'-'+p.day;
}
function fiche(path){
 if(typeof path!=='string'|| !/^\/(?:evenement\/[a-z\d][a-z\d-]*\.html|event\.html\?id=[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(path))return null;
 return path;
}
export function flash(records,now=new Date()) {
 if(!Array.isArray(records))return [];
 const today=day(parisDate(now));
 const latest=new Map();
 for(const r of records){
  if(!r || r.verifie!==true || typeof r.id!=='string' || !r.id || typeof r.titre!=='string' || !r.titre.trim())continue;
  const avis=day(r.date_avis), initial=day(r.date_initiale), fin=day(r.date_fin_initiale ?? r.date_initiale);
  if(!Number.isFinite(avis)||!Number.isFinite(initial)||!Number.isFinite(fin)||avis>today||fin<initial)continue;
  if((latest.get(r.id)?.avis??-Infinity)>avis)continue;
  latest.set(r.id,{r,avis,initial,fin});
 }
 return [...latest.values()].flatMap(({r,avis,initial,fin})=>{
  const lien=fiche(r.lien), prochaine=day(r.nouvelle_date);
  if(!lien||!['annule','reporte'].includes(r.statut)||initial-avis>DAYS||avis>initial||today>initial||initial-today>DAYS||today-avis>DAYS||
     (r.statut==='reporte'&&r.nouvelle_date!=null&&(!Number.isFinite(prochaine)||prochaine<=initial)))return [];
  return [{titre:r.titre.trim(),statut:r.statut,lien,date_initiale:r.date_initiale,nouvelle_date:r.statut==='reporte'?(r.nouvelle_date??null):null,fin_a_confirmer:r.fin_a_confirmer===true,initial,avis}];
 }).sort((a,b)=>a.initial-b.initial || b.avis-a.avis || a.titre.localeCompare(b.titre,'fr'));
}

const main=globalThis.document?.getElementById('contenu');
if(main){
 const source=fetch(new URL('./flash-actu.json',import.meta.url),{cache:'no-store'}).then(r=>r.ok?r.json():[]).catch(()=>[]);
 const fr=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',timeZone:'UTC'});
 const label=d=>fr.format(new Date(d+'T00:00:00Z'));
 async function draw(){
  const slot=main.querySelector('[data-dedi-flash]');
  if(!slot || slot.dataset.ready)return;
  slot.dataset.ready='1';
  const avis=flash(await source);
  if(!slot.isConnected || !avis.length)return;
  const list=slot.querySelector('ul');
  for(const a of avis){
   const li=document.createElement('li'), tag=document.createElement('span'), link=document.createElement('a'), date=document.createElement('span');
   tag.className='flash-actu__tag';tag.dataset.statut=a.statut;
   tag.textContent=a.statut==='annule'?'Annulé':'Reporté';
   link.href=a.lien;link.textContent=a.titre;
   date.className='flash-actu__date';
   date.textContent='Prévu le '+label(a.date_initiale)+(a.statut==='reporte'?(a.nouvelle_date?(a.fin_a_confirmer?' · début annoncé : ':' · nouvelle date : ')+label(a.nouvelle_date)+(a.fin_a_confirmer?' (fin à confirmer)':''):' · nouvelle date à confirmer'):'');
   li.append(tag,link,date);list.append(li);
  }
  slot.hidden=false;
 }
 new MutationObserver(draw).observe(main,{childList:true});
 draw();
 // Si l’agenda reste ouvert, le bandeau est recalculé après minuit à Paris.
 let shownDay=parisDate(new Date());
 setInterval(()=>{const d=parisDate(new Date());if(d===shownDay)return;shownDay=d;
  const slot=main.querySelector('[data-dedi-flash]');if(slot){slot.hidden=true;slot.querySelector('ul').replaceChildren();delete slot.dataset.ready;draw();}
 },60000);
}
