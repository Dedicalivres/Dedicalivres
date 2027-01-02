/* RADAR-001 lot C — contrat commun, sans stockage ni accès réseau. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DediPerimeter=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const VERSION=1, TYPES=Object.freeze(['Dédicace','Salon','Festival','Rencontre','Autre']), RADII=Object.freeze([25,50,80,100]), COUNTRIES=Object.freeze(['FR','BE','CH','LU','MC']);
const STORAGE_KEY='dedi-perimeter-v1';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const safeText=(x,max,empty=false)=>typeof x==='string'&&x.length<=max&&(empty||!!x.trim())&&!/[\u0000-\u001f\u007f<>]/.test(x)&&x===x.trim();
const areaText=x=>typeof x==='string'?x.normalize('NFC').replace(/'/g,'’'):'';
function regionKey(country,area){if(typeof country==='object'){area=country.rawArea??country.area;country=country.country;}return COUNTRIES.includes(country)&&safeText(area??'',80,true)?country+'|'+areaText(area):'';}
function regionParts(key){if(typeof key!=='string'||key.length>83)return null;const idx=key.indexOf('|');if(idx!==2)return null;const country=key.slice(0,2),area=key.slice(3);if(area.includes('|')||!COUNTRIES.includes(country)||!safeText(area,80,true))return null;return {country,area:areaText(area)};}
function townParts(id){if(typeof id!=='string'||id.length>280)return null;try{const x=JSON.parse(id);if(!Array.isArray(x)||x.length!==3||!COUNTRIES.includes(x[0])||!safeText(x[1],80,true)||!safeText(x[2],100))return null;return {country:x[0],area:x[1],town:x[2]};}catch{return null;}}
function townId(country,area,town){const parts=[country,area,town],id=JSON.stringify(parts);return townParts(id)?id:'';}
function normalize(prefs){
 if(!prefs||typeof prefs!=='object'||Array.isArray(prefs)||(prefs.v!==undefined&&prefs.v!==VERSION)||!['region','city'].includes(prefs.mode))return null;
 const radius=typeof prefs.radius==='number'?prefs.radius:typeof prefs.radius==='string'&&/^\d+$/.test(prefs.radius)?Number(prefs.radius):NaN;
 if(!RADII.includes(radius)||!Array.isArray(prefs.types)||prefs.types.length>TYPES.length||prefs.types.some(x=>!TYPES.includes(x)))return null;
 const types=TYPES.filter(x=>prefs.types.includes(x));if(types.length!==prefs.types.length)return null;
 const rp=regionParts(prefs.region),tp=townParts(prefs.town);
 if(prefs.mode==='region'&&!rp||prefs.mode==='city'&&!tp)return null;
 const region=prefs.mode==='city'?regionKey(tp.country,tp.area):regionKey(rp.country,rp.area);
 const town=prefs.mode==='city'?townId(tp.country,tp.area,tp.town):'';
 return {v:VERSION,mode:prefs.mode,region,town,radius,types};
}
function writeURL(target,prefs,base){
 const p=normalize(prefs);if(!p)throw Error('Périmètre invalide');
 const u=new URL(target,base||undefined);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('URL invalide');
 const install=u.searchParams.get('installer')==='1', filter=u.searchParams.get('filtres')==='1', source=u.searchParams.get('utm_source');
 u.search='';u.hash=u.hash==='#agenda'?'#agenda':'';
 if(install)u.searchParams.set('installer','1');if(filter)u.searchParams.set('filtres','1');if(['radar','radar_push','radar_app','radar_web'].includes(source))u.searchParams.set('utm_source',source);
 u.searchParams.set('radar','1');u.searchParams.set('rmode',p.mode);u.searchParams.set(p.mode==='region'?'rregion':'rtown',p.mode==='region'?p.region:p.town);
 u.searchParams.set('rradius',String(p.radius));u.searchParams.set('rtypes',p.types.join(','));
 return u.href;
}
function readURL(input,base){
 let p;try{p=input instanceof URLSearchParams?input:input instanceof URL?input.searchParams:typeof input==='string'&&input.startsWith('?')?new URLSearchParams(input):new URL(input,base||undefined).searchParams;}catch{return null;}
 if(p.get('radar')!=='1'||['radar','rmode','rregion','rtown','rradius','rtypes'].some(k=>p.getAll(k).length>1)||!p.has('rtypes'))return null;
 const mode=p.get('rmode');if((mode==='city'&&p.has('rregion'))||(mode==='region'&&p.has('rtown')))return null;
 return normalize({v:VERSION,mode,region:p.get('rregion'),town:p.get('rtown'),radius:p.get('rradius'),types:p.get('rtypes')?p.get('rtypes').split(','):[]});
}
function isPoint(p){return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;}
function distance(a,b){if(!isPoint(a)||!isPoint(b))return null;const rad=Math.PI/180;const dlat=(b[0]-a[0])*rad,dlon=(b[1]-a[1])*rad;const h=Math.sin(dlat/2)**2+Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin(dlon/2)**2;return 12742*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));}
const goodPoint=p=>isPoint(p)&&p[0]>=41&&p[0]<=52&&p[1]>=-6&&p[1]<=10;
function precisionKey(value){return ['address','adresse'].includes(value)?'address':['place','complex'].includes(value)?'place':['commune','locality'].includes(value)?'commune':'unknown';}
function registryPoint(row,registry,asOf){
 const k=townId(row.country,row.area,row.town),v=registry?.verifiedEvents?.[row.id],l=registry?.localities?.[k];
 if(v&&v.country===row.country&&v.area===row.area&&v.town===row.town&&v.date===row.date&&v.venue===(row.venue||'')&&registry.catalogueAsOf===asOf&&(!row.description||v.description===row.description)&&goodPoint(v.point))return {point:v.point.slice(),precision:precisionKey(v.precision)};
 if(goodPoint(l?.point))return {point:l.point.slice(),precision:'commune'};
 return {point:null,precision:'unknown'};
}
function townsFromRegistry(registry){return Object.entries(registry?.localities||{}).flatMap(([id,entry])=>{const p=townParts(id);return p&&goodPoint(entry?.point)?[{id,...p,point:entry.point.slice()}]:[];}).sort((a,b)=>a.town.localeCompare(b.town,'fr')||a.country.localeCompare(b.country)||a.area.localeCompare(b.area,'fr')||a.id.localeCompare(b.id));}
function findTown(towns,id){const p=townParts(id);if(!p||!Array.isArray(towns))return null;return towns.find(t=>t.id===id&&t.country===p.country&&t.area===p.area&&t.town===p.town&&goodPoint(t.point))||null;}
function nearestTown(towns,position,{maxKm=15}={}){if(!isPoint(position)||!Array.isArray(towns)||!Number.isFinite(maxKm)||maxKm<0)return null;let best=null;for(const t of towns){if(!findTown([t],t.id))continue;const km=distance(position,t.point);if(km<=maxKm&&(!best||km<best.km||km===best.km&&t.id<best.town.id))best={town:t,km};}return best;}
function eventDate(e){return e.date??e.startISO??''}
function eventEnd(e){return e.end??e.endISO??eventDate(e)}
function eventTime(e){return String(e.time??'').replace(/\s*h\s*/i,':')}
function eventCompare(a,b){return eventDate(a).localeCompare(eventDate(b))||eventTime(a).localeCompare(eventTime(b))||String(a.title??'').localeCompare(String(b.title??''),'fr')||String(a.id).localeCompare(String(b.id));}
const goodDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
function activeEvent(e){return !!e&&(e.eventStatus===undefined||e.eventStatus==='scheduled'||e.eventStatus==='rescheduled');}
function select(events,prefs,{towns=[],position=null,today='',points=null,precisions=null}={}){
 const p=normalize(prefs),distances=new Map(),precision=new Map();
 if(!p||!Array.isArray(events)||today&&!goodDate(today)||(position!==null&&!isPoint(position)))return {rows:[],distances,precision,missing:0,approximate:0,mode:'invalid',reason:'invalid-preference',center:null};
 const city=p.mode==='city'?findTown(towns,p.town):null;
 if(!position&&p.mode==='city'&&!city)return {rows:[],distances,precision,missing:0,approximate:0,mode:'invalid',reason:'unknown-town',center:null};
 const center=position??city?.point??null,mode=position?'position':p.mode;
 const subset=events.filter(e=>activeEvent(e)&&typeof e.id==='string'&&p.types.includes(e.type)&&(!today||goodDate(eventEnd(e))&&eventEnd(e)>=today));
 let missing=0,approximate=0;
 const rows=subset.filter(e=>{
  if(!center)return regionKey(e)===p.region;
  const point=points&&own(points,e.id)?points[e.id]:e.point;
  if(!goodPoint(point)){missing++;return false;}
  const km=distance(center,point);if(km>p.radius)return false;
  const pr=precisionKey(precisions&&own(precisions,e.id)?precisions[e.id]:e.precision);if(pr!=='address')approximate++;
  distances.set(e.id,km);precision.set(e.id,pr);return true;
 }).sort(eventCompare);
 // Position réelle n'est volontairement pas retournée (pas de centre GPS transmissible).
 return {rows,distances,precision,missing,approximate,mode,reason:null,center:city?city.id:null};
}
return Object.freeze({VERSION,TYPES,RADII,COUNTRIES,STORAGE_KEY,normalize,readURL,writeURL,regionKey,regionParts,townId,townParts,isPoint,distance,goodPoint,precisionKey,registryPoint,townsFromRegistry,findTown,nearestTown,eventCompare,activeEvent,select});
});
