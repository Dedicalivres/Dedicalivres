const num=new Intl.NumberFormat('fr-FR');
const pct=(n,total)=>total?Math.round(n/total*100):0;
const add=(p,tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;p.append(e);return e};
const sorted=m=>[...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'fr'));
export function aggregate(d){
 if(!d||!Number.isSafeInteger(d.ouvertures)||d.ouvertures<0||!Number.isSafeInteger(d.robots_separes)||d.robots_separes<0||!Array.isArray(d.matrice))throw Error('Compteurs indisponibles ou accès refusé.');
 const s=new Map(),t=new Map(),pairs=new Map();let total=0;
 for(const r of d.matrice){if(!Number.isSafeInteger(r.count)||r.count<0||typeof r.source!=='string'||typeof r.destination!=='string'||!r.source.trim()||!r.destination.trim())throw Error('Données agrégées incomplètes.');total+=r.count;if(!Number.isSafeInteger(total))throw Error('Compteurs trop élevés.');s.set(r.source,(s.get(r.source)||0)+r.count);t.set(r.destination,(t.get(r.destination)||0)+r.count);if(!pairs.has(r.source))pairs.set(r.source,new Map());const pm=pairs.get(r.source);pm.set(r.destination,(pm.get(r.destination)||0)+r.count)}
 if(total!==d.ouvertures)throw Error('Compteurs non concordants.');
 return {total,sources:sorted(s),destinations:sorted(t),pairs};
}
function card(p,label,value,meta,cls=''){let c=add(p,'article','trafic-kpi '+cls);add(c,'span','trafic-kpi-label',label);add(c,'strong','trafic-kpi-value',value);add(c,'p','trafic-kpi-meta',meta);}
function bars(p,title,subtitle,rows,total,kind){
 add(p,'h2','trafic-section-title',title);add(p,'p','trafic-subtitle',subtitle);
 if(!rows.length){add(p,'p','trafic-empty','Aucune ouverture enregistrée sur cette période.');return}
 let list=add(p,'div','trafic-bars');
 for(const [label,n] of rows){let line=add(list,'div','trafic-bar-row '+(kind==='source'&&/inconnue/i.test(label)?'trafic-unknown':''));let top=add(line,'div','trafic-bar-top');add(top,'span','trafic-bar-label',label);let value=add(top,'span','trafic-bar-value',num.format(n)+' · '+pct(n,total)+' %');let bar=add(line,'meter','trafic-meter');bar.min=0;bar.max=Math.max(total,1);bar.value=n;bar.setAttribute('aria-label',label+' : '+num.format(n)+' ouvertures, '+pct(n,total)+' %');}
}
export function renderTraffic(d,root){
 const a=aggregate(d),{total,sources,destinations,pairs}=a;
 for(const p of Object.values(root))p.replaceChildren();
 let grid=add(root.resume,'div','trafic-kpis');
 card(grid,'Ouvertures enregistrées',num.format(total),'Pas de visiteurs uniques','trafic-kpi-primary');
 card(grid,'Robots séparés',num.format(d.robots_separes),'Comptés hors total des ouvertures');
 card(grid,'Source principale',sources[0]?.[0]??'—',sources[0]?num.format(sources[0][1])+' · '+pct(sources[0][1],total)+' % des ouvertures':'Aucune ouverture');
 card(grid,'Destination principale',destinations[0]?.[0]??'—',destinations[0]?num.format(destinations[0][1])+' · '+pct(destinations[0][1],total)+' % des ouvertures':'Aucune ouverture');
 bars(root.sources,'D’où viennent les ouvertures ?','Répartition des provenances déclarées',sources,total,'source');
 bars(root.destinations,'Quelles pages sont consultées ?','Répartition des destinations',destinations,total,'destination');
 add(root.matrice,'h2','trafic-section-title','Provenance × destination');
 add(root.matrice,'p','trafic-subtitle','Chaque cellule représente un nombre d’ouvertures. Les zones plus marquées indiquent les flux les plus importants.');
 if(!total){add(root.matrice,'p','trafic-empty','Aucune ouverture enregistrée sur cette période.');return}
 const max=Math.max(1,...d.matrice.map(r=>r.count));let sc=add(root.matrice,'div','trafic-matrix-wrap');sc.tabIndex=0;sc.setAttribute('role','region');sc.setAttribute('aria-label','Tableau des ouvertures par provenance et destination, défilement horizontal possible');let table=add(sc,'table','trafic-matrix');let cap=add(table,'caption','trafic-sr','Nombre d’ouvertures enregistrées, avec les totaux de ligne et de colonne.');let head=add(table,'thead'),hr=add(head,'tr');let th=add(hr,'th','','Sources');th.scope='col';for(const [label] of destinations){let t=add(hr,'th','',label);t.scope='col'}add(hr,'th','trafic-total','Total').scope='col';let body=add(table,'tbody');
 for(const [source,n] of sources){let tr=add(body,'tr');add(tr,'th','',source).scope='row';for(const [dest] of destinations){const v=pairs.get(source)?.get(dest)||0;const level=v===0?0:Math.min(4,Math.max(1,Math.ceil(v/max*4)));let td=add(tr,'td','trafic-heat-'+level,num.format(v));td.setAttribute('aria-label',source+' vers '+dest+' : '+v+' ouvertures');}add(tr,'td','trafic-total',num.format(n));}
 let foot=add(table,'tfoot'),tr=add(foot,'tr');add(tr,'th','trafic-total','Total').scope='row';for(const [,n] of destinations)add(tr,'td','trafic-total',num.format(n));add(tr,'td','trafic-total',num.format(total));
 let legend=add(root.matrice,'div','trafic-legend');add(legend,'span','','Faible');for(let i=0;i<5;i++)add(legend,'i','trafic-heat-'+i).setAttribute('aria-hidden','true');add(legend,'span','','Élevé'); 
}
