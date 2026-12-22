import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),root=q('pm-resultat'),client=window.getDedicalivresSupabaseClient?.(),fr=new Intl.NumberFormat('fr-FR');
const add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const num=n=>fr.format(n);
let data=null,generation=0;
function clear(){generation++;data=null;root.replaceChildren();q('pm-csv').disabled=q('pm-print').disabled=true;q('pm-campagne').replaceChildren(new Option('Tous les partenaires',''));}
const nval=x=>Number.isSafeInteger(x)&&x>=0;
function check(d){return d&&typeof d.active==='boolean'&&Array.isArray(d.campagnes)&&Array.isArray(d.jours)&&Array.isArray(d.espace)
&&d.campagnes.every(x=>Number.isSafeInteger(x.id)&&typeof x.titre==='string'&&typeof x.auteur==='string')&&d.jours.every(x=>Number.isSafeInteger(x.id)&&nval(x.nombre)&&['impression','ouverture','clic'].includes(x.mesure)&&typeof x.source==='string'&&typeof x.jour==='string'&&typeof x.emplacement==='string')
&&d.espace.every(x=>nval(x.nombre)&&typeof x.source==='string'&&typeof x.jour==='string');}
function counts(rows){return {impressions:rows.filter(x=>x.mesure==='impression').reduce((n,x)=>n+x.nombre,0),ouvertures:rows.filter(x=>x.mesure==='ouverture').reduce((n,x)=>n+x.nombre,0),clics:rows.filter(x=>x.mesure==='clic').reduce((n,x)=>n+x.nombre,0),clicsV:rows.filter(x=>x.mesure==='clic'&&x.emplacement==='vitrine').reduce((n,x)=>n+x.nombre,0)};}
function table(parent,heading,cols,rows){add(parent,'h3',heading);const wrap=add(parent,'div');wrap.className='pm-table';const t=add(wrap,'table'),head=add(t,'thead'),tr=add(head,'tr');for(const c of cols)add(tr,'th',c).scope='col';const body=add(t,'tbody');for(const r of rows){const line=add(body,'tr');for(const v of r)add(line,'td',String(v));}if(!rows.length)add(parent,'p','Aucune mesure enregistrée sur cette période.');}
function selection(){const id=q('pm-campagne').value;return {campaigns:data.campagnes.filter(x=>!id||String(x.id)===id),rows:data.jours.filter(x=>!id||String(x.id)===id),id};}
function svgEl(parent,type,attrs){const el=document.createElementNS('http://www.w3.org/2000/svg',type);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));parent.append(el);return el;}
function graphs(parent,rows,campaigns,id){
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});const today=fmt.format(new Date());const ms=d=>Date.parse(d+'T00:00:00Z'),day=t=>new Date(t).toISOString().slice(0,10),period=q('pm-periode').value;
 let from=ms(fmt.format(new Date(data.depuis))),to=ms(today);
 if(period!=='all'){const n={today:1,'7d':7,'30d':30,'60d':60}[period]||1;from=Math.max(from,to-(n-1)*86400000);}
 if(id&&campaigns[0]){from=Math.max(from,ms(campaigns[0].debut));to=Math.min(to,ms(campaigns[0].fin));}
 if(!Number.isFinite(from)||!Number.isFinite(to)||from>to){add(parent,'p','Période mesurée indisponible.');return;}
 const min=from; if(to-from>365*86400000)from=to-365*86400000;
 add(parent,'h3','Évolution cumulée pendant la campagne');
 if(from>min)add(parent,'p','Graphique : 366 derniers jours ; totaux et export couvrent toute la période choisie.');
 const dates=[];for(let t=from;t<=to;t+=86400000)dates.push(day(t));
 const base=counts(rows.filter(x=>x.jour<day(from))),acc=[base.impressions,base.ouvertures,base.clics],series=[[],[],[]];if(!id){acc.push(data.espace.filter(x=>x.jour<day(from)).reduce((n,x)=>n+x.nombre,0));series.push([]);}
 for(const d of dates){const z=counts(rows.filter(x=>x.jour===d));const ds=[z.impressions,z.ouvertures,z.clics];if(!id)ds.push(data.espace.filter(x=>x.jour===d).reduce((n,x)=>n+x.nombre,0));ds.forEach((n,i)=>{acc[i]+=n;series[i].push(acc[i]);});}
 const max=Math.max(1,...acc),chart=svgEl(parent,'svg',{viewBox:'0 0 640 290',role:'img','aria-label':'Cumul des cartes visibles, vitrines ouvertes et clics vers Ulule',class:'pm-chart'});
 const colors=['#a860c7','#318e76','#e58b36','#4f83cf'];const labels=['Cartes visibles','Vitrines ouvertes','Clics Ulule'];if(!id)labels.push('Espace partenaires');
 for(let i=0;i<5;i++){const y=225-i*48;svgEl(chart,'line',{x1:55,y1:y,x2:615,y2:y,stroke:'currentColor','stroke-opacity':'.18'});const t=svgEl(chart,'text',{x:48,y:y+4,'text-anchor':'end',fill:'currentColor','font-size':16});t.textContent=num(Math.round(max*i/4));}
 series.forEach((xs,i)=>{const pts=xs.map((v,k)=>(55+k*560/Math.max(1,xs.length-1))+','+(225-v*192/max));svgEl(chart,'polyline',{points:pts.join(' '),fill:'none',stroke:colors[i],'stroke-width':4,'stroke-linecap':'round','stroke-linejoin':'round'});if(xs.length===1)svgEl(chart,'circle',{cx:55,cy:225-xs[0]*192/max,r:5,fill:colors[i]});});
 for(const [x,txt,anchor] of [[55,dates[0],'start'],[615,dates.at(-1),'end']]){const e=svgEl(chart,'text',{x,y:252,'text-anchor':anchor,fill:'currentColor','font-size':16});e.textContent=txt;}
 const legend=add(parent,'ul');legend.className='pm-legend';labels.forEach((l,i)=>{const li=add(legend,'li',l+' : '+num(acc[i]));li.className='pm-series-'+i;});
 if(!id){const ss=[...new Set(data.espace.map(x=>x.source))];table(parent,'Sources des ouvertures de l’espace partenaires',['Source','Ouvertures'],ss.map(s=>[s,num(data.espace.filter(x=>x.source===s).reduce((n,x)=>n+x.nombre,0))]));}
 add(parent,'h3','Répartition des ouvertures de vitrines par source');
 const sources=[...new Set(rows.map(x=>x.source))].map(s=>[s,counts(rows.filter(x=>x.source===s)).ouvertures]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);const total=sources.reduce((n,x)=>n+x[1],0);
 if(!total)add(parent,'p','Aucune ouverture de vitrine sur la période.');
 for(const [source,n] of sources){const wrap=add(parent,'div');wrap.className='pm-source';add(wrap,'span',source+' · '+num(n)+' ('+Math.round(n/total*100)+' %)');const bar=add(wrap,'meter');bar.min=0;bar.max=total;bar.value=n;bar.setAttribute('aria-label',source);}
}

function render(){if(!data)return;root.replaceChildren();const {campaigns,rows,id}=selection(),c=counts(rows);
add(root,'h3',id?campaigns[0]?.titre||'Campagne':'Vue globale');const date=data.depuis?new Date(data.depuis).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'}):'non démarrée';
add(root,'p','Période : '+q('pm-periode').selectedOptions[0].text+' · Mesures depuis : '+date);
if(!data.depuis){add(root,'p','Mesure non démarrée : aucun historique chiffré disponible.');return;}
if(!id)add(root,'p','Ouvertures de l’espace partenaires : '+num(data.espace.reduce((n,x)=>n+x.nombre,0)));
const tiles=add(root,'div');tiles.className='pm-kpis';for(const [label,value] of [['Cartes visibles',c.impressions],['Vitrines ouvertes',c.ouvertures],['Clics sortants Ulule',c.clics]]){const box=add(tiles,'div');add(box,'strong',num(value));add(box,'span',label);}
add(root,'p','Ratio clics Ulule depuis une vitrine / ouvertures visibles : '+(c.ouvertures?(100*c.clicsV/c.ouvertures).toFixed(1)+' %':'—')+'. Ce ratio n’est pas un taux de conversion.');
if(!id)table(root,'Comparaison des campagnes',['Campagne','Affichages','Ouvertures','Clics Ulule'],campaigns.map(x=>{const z=counts(rows.filter(y=>y.id===x.id));return[x.titre,num(z.impressions),num(z.ouvertures),num(z.clics)]}));
else if(campaigns[0])add(root,'p',campaigns[0].auteur+' · '+campaigns[0].debut+' au '+campaigns[0].fin+' · '+(campaigns[0].active?'active':'hors période'));
graphs(root,rows,campaigns,id);
const sources=[...new Set(rows.map(x=>x.source))];table(root,'Sources',['Source','Cartes','Vitrines','Clics'],sources.map(s=>{const z=counts(rows.filter(x=>x.source===s));return[s,num(z.impressions),num(z.ouvertures),num(z.clics)]}));
const positions=[...new Set(rows.map(x=>x.emplacement))];table(root,'Emplacements',['Emplacement','Cartes','Vitrines','Clics'],positions.map(s=>{const z=counts(rows.filter(x=>x.emplacement===s));return[s,num(z.impressions),num(z.ouvertures),num(z.clics)]}));
const days=[...new Set(rows.map(x=>x.jour))].sort().reverse();table(root,'Évolution quotidienne',['Jour','Cartes','Vitrines','Clics'],days.map(s=>{const z=counts(rows.filter(x=>x.jour===s));return[s,num(z.impressions),num(z.ouvertures),num(z.clics)]}));q('pm-csv').disabled=q('pm-print').disabled=false;
}
async function load(){const selected=q('pm-campagne').value;clear();const g=generation;q('pm-statut').textContent='Vérification…';q('pm-charge').disabled=true;
try{const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');const r=await client.rpc('v12_partner_metrics_resume',{p_periode:q('pm-periode').value});if(g!==generation)return;if(r.error||!check(r.data))throw Error('Mesures indisponibles ou accès refusé.');data=r.data;for(const x of data.campagnes)q('pm-campagne').append(new Option(x.titre,String(x.id)));if(data.campagnes.some(x=>String(x.id)===selected))q('pm-campagne').value=selected;q('pm-statut').textContent=data.active?'Mesure active · résultats agrégés':data.depuis?'Mesure interrompue · historique conservé':'Mesure non activée';render();}catch(e){if(g===generation){clear();q('pm-statut').textContent=e.message;}}finally{q('pm-charge').disabled=false;}}
q('pm-charge').onclick=load;q('pm-periode').onchange=load;q('pm-campagne').onchange=render;
const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
q('pm-csv').onclick=()=>{if(!data?.depuis)return;const {campaigns,rows,id}=selection(),by=new Map(campaigns.map(x=>[x.id,x.titre])),lines=[['Jour Paris','Campagne','Source','Emplacement','Mesure','Nombre']];for(const x of rows)lines.push([x.jour,by.get(x.id)||'Campagne '+x.id,x.source,x.emplacement,x.mesure,x.nombre]);if(!id)for(const x of data.espace)lines.push([x.jour,'Espace partenaires',x.source,'partenaires','ouverture',x.nombre]);const url=URL.createObjectURL(new Blob(['\ufeff'+lines.map(l=>l.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='DedicALivres-partenaires-'+(id||'global')+'-'+q('pm-periode').value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
q('pm-print').onclick=()=>{if(!data?.depuis)return;document.body.classList.add('pm-print');window.print();};window.addEventListener('afterprint',()=>document.body.classList.remove('pm-print'));
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();q('pm-statut').textContent='Connexion requise.';const n=generation;if(change==='recharger')setTimeout(()=>{if(n===generation&&document.visibilityState==='visible')void load()},0);});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void load();else clear();});void load();
