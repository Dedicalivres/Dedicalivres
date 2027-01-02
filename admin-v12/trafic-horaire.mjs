import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('fr-FR');
const int=n=>Number.isSafeInteger(n)&&n>=0;
const labels=new Set(['Administration','Mon Radar','Fiches rencontres','Auteurs','Partenaires','Candidatures','Contribuer','Territoires','Salons / festivals','Dédicaces','Agenda / territoires','Accueil','Hotte','Carte / calendrier','Archives','Mes repères','Association','Témoignages','Autres pages']);
const sources=new Set(['Instagram','Facebook','Google','Dédicalivres (interne)','Autres moteurs','Autres sites / sources','Source inconnue','Radar · notification (marqueur)','Radar · application installée','Radar · site web','Radar · provenance non détaillée','Radar · référent']);
const RADAR_SOURCES=new Set([...sources].filter(s=>s.startsWith('Radar · ')));
const add=(el,tag,txt,cls='')=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;el.append(n);return n};
export function verify(d){
 if(!d||d.version!=='horaire-v1'||!int(d.ouvertures)||!int(d.robots_separes)||!Array.isArray(d.heures)||d.heures.length>169)throw Error('Mesures horaires indisponibles.');
 let prev=-Infinity,total=0,bots=0;const byDest=new Map();
 for(const h of d.heures){
  const at=Date.parse(h.heure_utc);
  if(!Number.isFinite(at)||at<=prev||(!Number.isFinite(prev)?false:at-prev!==3600000)||typeof h.heure_locale!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(h.heure_locale)||![60,120].includes(h.offset_minutes)||typeof h.complete!=='boolean'||!int(h.ouvertures)||!int(h.robots_separes)||!Array.isArray(h.matrice))throw Error('Heures non concordantes.');
  prev=at;let n=0;
  for(const x of h.matrice){if(!labels.has(x.destination)||!sources.has(x.source)||!int(x.count))throw Error('Rubrique inconnue.');n+=x.count;byDest.set(x.destination,(byDest.get(x.destination)||0)+x.count)}
  if(n!==h.ouvertures)throw Error('Totaux horaires non concordants.');total+=n;bots+=h.robots_separes;
 }
 if(total!==d.ouvertures||bots!==d.robots_separes)throw Error('Totaux de fenêtre non concordants.');
 return [...byDest].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'fr'));
}
export function render(d,root){
 const dest=verify(d);root.replaceChildren();
 add(root,'p',fmt.format(d.ouvertures)+' ouvertures · '+fmt.format(d.robots_separes)+' traces robots séparées','trafic-subtitle');
 const controls=add(root,'div',undefined,'trafic-controls');const label=add(controls,'label','Rubrique observée ');const select=add(label,'select');select.setAttribute('aria-label','Rubrique observée');
 for(const [text,value] of [['Toutes les rubriques',''],...dest.map(([s,n])=>[s+' ('+fmt.format(n)+')',s])]){const opt=add(select,'option',text);opt.value=value}
 const sourceTotals=new Map();for(const h of d.heures)for(const x of h.matrice)sourceTotals.set(x.source,(sourceTotals.get(x.source)||0)+x.count);
 const radarCount=[...sourceTotals].reduce((n,[s,c])=>n+(RADAR_SOURCES.has(s)?c:0),0);
 add(root,'p','Arrivées identifiées depuis Mon Radar : '+fmt.format(radarCount)+' · Ouvertures, pas utilisateurs uniques.','trafic-subtitle');
 const sourceLabel=add(controls,'label','Provenance observée ');const sourceSelect=add(sourceLabel,'select');sourceSelect.setAttribute('aria-label','Provenance observée');
 for(const [text,value] of [['Toutes les provenances',''],['Mon Radar (toutes origines) ('+fmt.format(radarCount)+')','radar_all'],...[...sourceTotals].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'fr')).map(([s,n])=>[s+' ('+fmt.format(n)+')',s])]){const opt=add(sourceSelect,'option',text);opt.value=value}
 const region=add(root,'div',undefined,'trafic-matrix-wrap');region.tabIndex=0;region.setAttribute('role','region');region.setAttribute('aria-label','Tableau horaire, défilement horizontal possible');
 const table=add(region,'table',undefined,'trafic-matrix');const head=add(table,'thead'),tr=add(head,'tr');
 for(const v of ['Heure de Paris','Ouvertures','Robots séparés','Provenance dominante'])add(tr,'th',v).scope='col';
 const body=add(table,'tbody');
 const refresh=()=>{body.replaceChildren();let filtered=0;for(const h of d.heures){const m=new Map();let n=0;
 for(const x of h.matrice){if(select.value&&x.destination!==select.value)continue;if(sourceSelect.value==='radar_all'?!RADAR_SOURCES.has(x.source):sourceSelect.value&&x.source!==sourceSelect.value)continue;n+=x.count;m.set(x.source,(m.get(x.source)||0)+x.count)}filtered+=n;const r=add(body,'tr');const time=add(r,'th',h.heure_locale+' UTC+'+h.offset_minutes/60+(h.complete?'':' · en cours'));time.scope='row';add(r,'td',fmt.format(n));add(r,'td',fmt.format(h.robots_separes));const lead=[...m].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'fr'))[0];add(r,'td',lead?lead[0]+' · '+fmt.format(lead[1]):'—');
 }total.textContent='Ouvertures de cette sélection : '+fmt.format(filtered)+' · Les robots ne sont pas filtrés par rubrique ni par provenance.'};
 const total=add(root,'p','','trafic-subtitle');select.addEventListener('change',refresh);sourceSelect.addEventListener('change',refresh);refresh();
}
const root=q('horaire-resultats'),stat=q('horaire-statut'),button=q('horaire-actualiser'),period=q('horaire-periode');
if(root&&stat&&button&&period){
 const client=window.getDedicalivresSupabaseClient?.();let gen=0;const clear=()=>{gen++;root.replaceChildren();button.disabled=false};
 const load=async()=>{clear();const g=gen;button.disabled=true;stat.textContent='Vérification…';try{
 const u=await client?.auth.getUser();if(g!==gen)return;if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');
 const r=await client.rpc('v12_trafic_horaire',{p_periode:period.value});if(g!==gen)return;if(r.error)throw Error('Mesures horaires indisponibles.');render(r.data,root);stat.textContent='Lecture seule · aucune collecte supplémentaire.';
 }catch(e){if(g===gen){root.replaceChildren();stat.textContent=e.message;}}finally{if(g===gen)button.disabled=false}};
 button.onclick=load;period.onchange=load;const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();stat.textContent='Connexion requise.';if(change==='recharger'){const g=gen;setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void load()},0)}});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void load();else clear()});void load();
}
