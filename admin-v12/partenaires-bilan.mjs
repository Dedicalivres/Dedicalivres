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

function block(parent,title){const card=add(parent,'section');card.className='pb-card';add(card,'h2',title);return card}
function kpi(parent,label,value,detail,highlight=false){const box=add(parent,'div');box.className='pb-card pb-kpi'+(highlight?' pb-highlight':'');add(box,'span',label).className='pb-label';add(box,'strong',value);add(box,'small',detail);}
const cat=s=>{const t=s.toLowerCase();return t.includes('facebook')?0:t.includes('instagram')?1:t.includes('google')?2:t.includes('interne')||t.includes('dedicalivres')?3:4};
const palette=['#456c9e','#b85989','#c56b35','#78578e','#91828f'];
function chart(parent,dates,values,labels,colors,bars=false){
 if(!dates.length){add(parent,'p','Période mesurée indisponible.');return}
 const W=640,H=185,L=49,R=43,T=15,B=32,w=W-L-R,h=H-T-B,max=Math.max(1,...values.flat()),step=Math.max(1,Math.ceil(max/3)),ceiling=step*3;
 const x=k=>L+w*(dates.length===1?.5:k/(dates.length-1)),y=v=>T+h*(1-v/ceiling);
 const svg=svgEl(parent,'svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':labels.join(', '),class:'pb-chart'});
 for(let k=0;k<=3;k++){const yy=y(k*step);svgEl(svg,'line',{x1:L,x2:W-R,y1:yy,y2:yy,stroke:'currentColor','stroke-opacity':'.18'});const txt=svgEl(svg,'text',{x:L-6,y:yy+4,'text-anchor':'end',fill:'currentColor','font-size':14});txt.textContent=num(k*step)}
 values.forEach((v,j)=>{if(bars){v.forEach((n,i)=>{const bw=Math.min(22,w/Math.max(1,dates.length)*.64);const e=svgEl(svg,'rect',{x:x(i)-bw/2,y:y(n),width:bw,height:T+h-y(n),rx:3,fill:colors[j]});svgEl(e,'title',{}).textContent=dates[i]+' : '+num(n)});}else{svgEl(svg,'polyline',{points:v.map((n,i)=>x(i)+','+y(n)).join(' '),fill:'none',stroke:colors[j],'stroke-width':3.5,'stroke-linecap':'round','stroke-linejoin':'round'});v.forEach((n,i)=>{const e=svgEl(svg,'circle',{cx:x(i),cy:y(n),r:dates.length>35?1.4:3,fill:colors[j]});svgEl(e,'title',{}).textContent=dates[i]+' : '+num(n)})}});
 for(const i of new Set([0,Math.floor((dates.length-1)/2),dates.length-1])){const t=svgEl(svg,'text',{x:x(i),y:H-6,'text-anchor':i===0?'start':i===dates.length-1?'end':'middle',fill:'currentColor','font-size':12});t.textContent=dates[i].slice(8)+'/'+dates[i].slice(5,7)+'/'+dates[i].slice(0,4)}
 const legend=add(parent,'ul');legend.className='pb-legend';labels.forEach((l,i)=>{const li=add(legend,'li',l);li.className='pb-legend-'+i});
}
function dateRange(id,campaigns){
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}),ms=d=>Date.parse(d+'T00:00:00Z'),day=t=>new Date(t).toISOString().slice(0,10),period=q('pm-periode').value;
 let from=ms(fmt.format(new Date(data.depuis))),to=ms(fmt.format(new Date()));
 if(period!=='all'){const n={today:1,'7d':7,'30d':30,'60d':60}[period]||1;from=Math.max(from,to-(n-1)*86400000);}
 if(id&&campaigns[0]){from=Math.max(from,ms(campaigns[0].debut));to=Math.min(to,ms(campaigns[0].fin));}
 if(!Number.isFinite(from)||!Number.isFinite(to)||from>to)return [];
 from=Math.max(from,to-365*86400000);const ds=[];for(let t=from;t<=to;t+=86400000)ds.push(day(t));return ds;
}
function render(){
 if(!data)return;root.replaceChildren();const {campaigns,rows,id}=selection(),c=counts(rows),date=data.depuis?new Date(data.depuis).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'}):'non démarrée';
 const hero=add(root,'div');hero.className='pb-hero';const name=add(hero,'div');add(name,'span','DÉDICALIVRES · RAPPORT PARTENAIRE').className='pb-eyebrow';add(name,'h2',id?campaigns[0]?.titre||'Campagne':'Vue globale des campagnes');add(name,'p',id&&campaigns[0]?campaigns[0].auteur+' · '+campaigns[0].debut+' au '+campaigns[0].fin:'Toutes les campagnes enregistrées');add(name,'small','Période : '+q('pm-periode').selectedOptions[0].text+' · Mesures depuis : '+date);
 const funding=add(hero,'div');funding.className='pb-finance';add(funding,'span','COLLECTE GLOBALE · ULULE').className='pb-eyebrow';add(funding,'strong','Export attendu');add(funding,'p','Progression, objectif et paliers non disponibles ici. Aucun montant présumé.');
 if(!data.depuis){add(root,'p','Mesure non démarrée : aucun historique chiffré disponible.');return}
 const tiles=add(root,'div');tiles.className='pb-grid';kpi(tiles,'Impressions des mises en avant',num(c.impressions),'Affichages visibles');kpi(tiles,'Ouvertures de vitrine',num(c.ouvertures),'Toutes sources');kpi(tiles,'Clics sortants Ulule',num(c.clics),'Sorties enregistrées');kpi(tiles,'Montant attribué à Dédicalivres','—','Export Ulule attendu',true);
 if(!id){const compare=block(root,'Comparaison des campagnes');add(compare,'p','Ouvertures de l’espace partenaires : '+num(data.espace.reduce((n,x)=>n+x.nombre,0)));table(compare,'Indicateurs',['Campagne','Affichages','Ouvertures','Clics Ulule'],campaigns.map(x=>{const z=counts(rows.filter(y=>y.id===x.id));return[x.titre,num(z.impressions),num(z.ouvertures),num(z.clics)]}));}
 const duo=add(root,'div');duo.className='pb-two';const graph=block(duo,'Évolution de la campagne');add(graph,'p','Financement cumulé : export Ulule attendu.').className='pb-empty';
 add(graph,'h3','Activité Dédicalivres · cumul');const dates=dateRange(id,campaigns),base=counts(rows.filter(x=>dates.length&&x.jour<dates[0])),acc=[base.impressions,base.ouvertures,base.clics],series=[[],[],[]],daily=[];
 for(const d of dates){const z=counts(rows.filter(x=>x.jour===d));[z.impressions,z.ouvertures,z.clics].forEach((n,i)=>{acc[i]+=n;series[i].push(acc[i])});daily.push(z.clics)}
 chart(graph,dates,series,['Impressions','Ouvertures','Clics'],['#78578e','#316951','#ca6c34']);add(graph,'h3','Clics vers Ulule / jour');chart(graph,dates,[daily],['Clics sortants'],['#ca6c34'],true);add(graph,'small','Une coïncidence temporelle ne démontre pas une contribution.');
 const source=block(duo,'Origine des visites'),sources=[...new Set(rows.map(x=>x.source))].map(s=>[s,counts(rows.filter(x=>x.source===s)).ouvertures]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
 if(!c.ouvertures)add(source,'p','Aucune ouverture enregistrée sur cette période.').className='pb-empty';
 for(const [s,n] of sources){const row=add(source,'div');row.className='pb-source';add(row,'span',s);const svg=svgEl(row,'svg',{viewBox:'0 0 100 8',role:'img','aria-label':s+' '+num(n)+' ouvertures',preserveAspectRatio:'none'});svgEl(svg,'rect',{width:100,height:8,rx:3,fill:'#d9cddd'});svgEl(svg,'rect',{width:100*n/c.ouvertures,height:8,rx:3,fill:palette[cat(s)]});add(row,'b',num(n)+' · '+num(Math.round(100*n/c.ouvertures))+' %')}
 add(source,'h3','Où se font les clics ?');const positions=[...new Set(rows.map(x=>x.emplacement))];for(const s of positions){const n=counts(rows.filter(x=>x.emplacement===s)).clics;if(!n)continue;const line=add(source,'div');line.className='pb-place';add(line,'span',s);add(line,'b',num(n)+' clics')};if(!c.clics)add(source,'p','Aucun clic sortant enregistré.');
 add(source,'h3','Part du financement global');add(source,'p','Part financière non disponible.').className='pb-empty';add(source,'small','Une source inconnue reste inconnue.');
 const bottom=add(root,'div');bottom.className='pb-two';const funnel=block(bottom,'Du site à la campagne');for(const [l,n] of [['Mises en avant',num(c.impressions)],['Ouvertures',num(c.ouvertures)],['Clics vers Ulule',num(c.clics)],['Contributions attribuées','Non raccordé']]){const e=add(funnel,'div');e.className='pb-step';add(e,'span',l);add(e,'strong',n)}add(funnel,'small','Indicateurs distincts : ni personnes uniques, ni parcours individuel, ni taux de conversion.');
 const ulule=block(bottom,'Contribution par canal');add(ulule,'p','Export Ulule attendu : aucune attribution financière ni estimation de vente.').className='pb-empty';add(ulule,'p','Le bilan utilisera les balises Ulule reconnues et distinguera les montants non attribués. Aucun nom ni adresse de contributeur nécessaire.');
 const detail=block(root,'Détail des mesures');const det=add(detail,'details');add(det,'summary','Voir les sources, emplacements et jours');
 const ss=[...new Set(rows.map(x=>x.source))];table(det,'Sources',['Source','Cartes','Vitrines','Clics'],ss.map(s=>{const z=counts(rows.filter(x=>x.source===s));return[s,num(z.impressions),num(z.ouvertures),num(z.clics)]}));
 table(det,'Emplacements',['Emplacement','Cartes','Vitrines','Clics'],positions.map(s=>{const z=counts(rows.filter(x=>x.emplacement===s));return[s,num(z.impressions),num(z.ouvertures),num(z.clics)]}));
 const ds=[...new Set(rows.map(x=>x.jour))].sort().reverse();table(det,'Évolution quotidienne',['Jour','Cartes','Vitrines','Clics'],ds.map(s=>{const z=counts(rows.filter(x=>x.jour===s));return[s,num(z.impressions),num(z.ouvertures),num(z.clics)]}));
 if(!id){const ss=[...new Set(data.espace.map(x=>x.source))];table(det,'Sources des ouvertures de l’espace partenaires',['Source','Ouvertures'],ss.map(s=>[s,num(data.espace.filter(x=>x.source===s).reduce((n,x)=>n+x.nombre,0))]));}
 q('pm-csv').disabled=q('pm-print').disabled=false;
}
async function load(){const selected=q('pm-campagne').value;clear();const g=generation;q('pm-statut').textContent='Vérification…';q('pm-charge').disabled=true;
try{const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');const r=await client.rpc('v12_partner_metrics_resume',{p_periode:q('pm-periode').value});if(g!==generation)return;if(r.error||!check(r.data))throw Error('Mesures indisponibles ou accès refusé.');data=r.data;for(const x of data.campagnes)q('pm-campagne').append(new Option(x.titre,String(x.id)));if(data.campagnes.some(x=>String(x.id)===selected))q('pm-campagne').value=selected;q('pm-statut').textContent=data.active?'Mesure active · résultats agrégés':data.depuis?'Mesure interrompue · historique conservé':'Mesure non activée';render();}catch(e){if(g===generation){clear();q('pm-statut').textContent=e.message;}}finally{q('pm-charge').disabled=false;}}
q('pm-charge').onclick=load;q('pm-periode').onchange=load;q('pm-campagne').onchange=render;
const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
q('pm-csv').onclick=()=>{if(!data?.depuis)return;const {campaigns,rows,id}=selection(),by=new Map(campaigns.map(x=>[x.id,x.titre])),lines=[['Jour Paris','Campagne','Source','Emplacement','Mesure','Nombre']];for(const x of rows)lines.push([x.jour,by.get(x.id)||'Campagne '+x.id,x.source,x.emplacement,x.mesure,x.nombre]);if(!id)for(const x of data.espace)lines.push([x.jour,'Espace partenaires',x.source,'partenaires','ouverture',x.nombre]);const url=URL.createObjectURL(new Blob(['\ufeff'+lines.map(l=>l.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='DedicALivres-partenaires-'+(id||'global')+'-'+q('pm-periode').value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
q('pm-print').onclick=()=>{if(!data?.depuis)return;document.body.classList.add('pm-print');window.print();};window.addEventListener('afterprint',()=>document.body.classList.remove('pm-print'));
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();q('pm-statut').textContent='Connexion requise.';const n=generation;if(change==='recharger')setTimeout(()=>{if(n===generation&&document.visibilityState==='visible')void load()},0);});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void load();else clear();});void load();
