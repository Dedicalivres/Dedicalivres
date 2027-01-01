import {createDispatchPanel} from './veille-dispatch.mjs';
// Reports of Auto-Matte: aggregate-only, independent of catalogue counters.
const date=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
const el=(tag,text='')=>{let e=document.createElement(tag);e.textContent=String(text);return e};
const btn=text=>{let e=el('button',text);e.type='button';return e};
const count=x=>Number.isSafeInteger(x)&&x>=0?String(x):'—';
function when(s){return Number.isFinite(Date.parse(s))?date.format(new Date(s)):'Date indisponible'}
function host(s){try{return new URL(s).hostname}catch{return 'Source'}} 
export function reportHealth(rows,now=Date.now()){if(!Array.isArray(rows)||!rows.length)return {text:'Aucune preuve de scan hébergé dans le registre.'};const times=rows.map(x=>Date.parse(x.scanned_at)).filter(Number.isFinite);if(times.length!==rows.length||times.some(t=>t>now+5*60e3))return {text:'Dates de scan incohérentes : santé non établie.'};const stale=times.filter(t=>now-t>48*3600e3).length;const errors=rows.filter(x=>x.metrics?.status!=='ok'||!Number.isSafeInteger(x.metrics?.errors)||x.metrics.errors!==0||!Number.isSafeInteger(x.metrics?.http_requests)||x.metrics.http_requests<1||x.metrics.http_success!==x.metrics.http_requests).length;return {text:'Derniers rapports enregistrés : '+rows.length+' source(s), '+stale+' antérieure(s) à 48 h, '+errors+' avec erreurs ou compteurs incomplets. Ne préjuge pas de l’état GitHub actuel.'}}
export function createReportsPanel({client,stillActive,mount}){
 const section=el('section');section.className='watch-reports';section.setAttribute('aria-labelledby','watch-reports-title');
 const h=el('h2','Scans Auto-Matte');h.id='watch-reports-title';
 const intro=el('p','Rapports réellement exécutés en pilote privé. Ces compteurs ne remplacent pas ceux du catalogue et n’activent aucune source. Le rapprochement affiché est celui enregistré lors du scan ; une relecture ultérieure peut le préciser.');
 const status=el('p','Rapports non chargés.');status.setAttribute('role','status');
 const health=el('p');health.setAttribute('role','status');const launch=el('a','Consulter / relancer le pilote hébergé (GitHub)');launch.href='https://github.com/Dedicalivres/automatte-veille/actions/workflows/veille.yml';launch.target='_blank';launch.rel='noopener noreferrer';const handoff=el('p','Secours GitHub : authentification GitHub requise. Téléchargez l’artefact automatte-scan et utilisez le rapprochement avant d’importer des compteurs ; aucune publication.');
 const list=el('div');list.className='watch-report-grid';
 const history=el('details');const histList=el('div');history.append(el('summary','Historique des rapports (100 dernières lignes)'),histList);
 const file=el('input');file.type='file';file.accept='.json,application/json';file.id='watch-report-file';
 const label=el('label','Importer un rapport agrégé JSON');label.htmlFor=file.id;
 const area=el('textarea');area.id='watch-report-json';area.rows=4;area.maxLength=25000;area.placeholder='Ou coller le rapport agrégé ici.';
 const areaLabel=el('label','Rapport JSON');areaLabel.htmlFor=area.id;
 const previewBtn=btn('Prévisualiser le rapport'),commit=btn('Enregistrer uniquement les compteurs');commit.disabled=true;
 const preview=el('div');preview.hidden=true;preview.setAttribute('aria-live','polite');
 const actions=el('div');actions.className='watch-transfer-actions';actions.append(previewBtn,commit);
 const form=el('details');form.append(el('summary','Importer un rapport manuel'),label,file,areaLabel,area,actions,preview);
 section.append(h,intro,status,health,launch,handoff,list,history,form);const dispatch=createDispatchPanel({client,mount:section,stillActive});mount.prepend(section);let generation=0,staged=null,busy=false;
 const active=g=>g===generation&&stillActive();
 function invalidate(){staged=null;commit.disabled=true;preview.replaceChildren();preview.hidden=true}
 function clear(){dispatch.clear();generation++;busy=false;invalidate();list.replaceChildren();histList.replaceChildren();area.value='';file.value='';file.disabled=area.disabled=previewBtn.disabled=false;status.textContent='Rapports non chargés.';health.textContent='';form.open=false;history.open=false;}
 function card(row){const m=row.metrics||{};let a=el('article');
  a.append(el('h3',row.title||host(row.canonical_url||row.source_url)),el('p','Scan : '+when(row.scanned_at)+' · '+(m.status||'État absent')),
   el('p',count(m.http_success)+' / '+count(m.http_requests)+' requêtes réussies · '+count(m.errors)+' erreurs'),
   el('p',count(m.observed)+' annonces observées · '+count(m.useful)+' utiles · '+count(m.rejected)+' refusées'),
   el('p',m.reconciled===true?count(m.known)+' déjà connues · '+count(m.review)+' à distinguer · '+count(m.unmatched)+' sans concordance (à contrôler)':'Rapprochement V12 indisponible'));
  return a
 }
 const error=e=>e?.code==='PT403'||e?.code==='42501'?'Session administrateur requise.':e?.code==='PT409'?'Rapport modifié ou contradictoire : aucun écrasement.':e?.code==='PT422'?'Rapport invalide ou source absente du registre.':'Rapports indisponibles. Actualisez.';
 async function load(){
  const g=generation;if(!active(g))return;
  status.textContent='Lecture des rapports…';
  try{const r=await client.rpc('v12_automatte_rapports_lire');if(!active(g))return;if(r.error)throw r.error;if(!Array.isArray(r.data?.latest)||!Array.isArray(r.data?.history))throw Error('format');
   health.textContent=reportHealth(r.data.latest).text;list.replaceChildren(...r.data.latest.map(card));histList.replaceChildren(...r.data.history.map(card));history.hidden=r.data.history.length===0;
   status.textContent=r.data.latest.length?r.data.latest.length+' source(s) avec rapport enregistré. Historique : '+r.data.history.length+' ligne(s) récente(s).':'Aucun rapport Auto-Matte enregistré à ce jour.';
  }catch(e){if(active(g)){health.textContent='Santé indisponible : aucune conclusion.';list.replaceChildren();histList.replaceChildren();status.textContent=error(e)}}
 }
 function toggle(on){busy=on;file.disabled=area.disabled=previewBtn.disabled=on;commit.disabled=on||!staged;}
 file.addEventListener('change',async()=>{const f=file.files?.[0],g=generation;invalidate();if(!f)return;if(f.size>25000){status.textContent='Rapport trop grand (25 Ko maximum).';return}const v=await f.text();if(active(g)){area.value=v;invalidate()}});
 area.addEventListener('input',invalidate);
 previewBtn.onclick=async()=>{const g=generation;if(busy||!active(g))return;invalidate();let p;try{p=JSON.parse(area.value);if(!Array.isArray(p?.rows)||p.rows.length<1||p.rows.length>20)throw Error('format')}catch{status.textContent='JSON agrégé invalide.';return}
  toggle(true);status.textContent='Prévisualisation du rapport…';
  try{let r=await client.rpc('v12_automatte_rapport_importer',{p_rapport:p,p_confirme:false,p_empreinte:null});if(!active(g))return;if(r.error)throw r.error;const x=r.data;if(x?.confirme!==false||typeof x.empreinte!=='string'||!Array.isArray(x.rows))throw Error('format');
   staged={payload:p,raw:area.value,hash:x.empreinte};preview.replaceChildren(el('p',count(x.a_enregistrer)+' nouvelle(s) ligne(s), '+count(x.deja_enregistres)+' déjà enregistrée(s). Aucun événement ne sera créé.'),...x.rows.map(row=>card({...row,scanned_at:x.scanned_at})));preview.hidden=false;status.textContent='Rapport prêt : confirmer uniquement les compteurs.';
  }catch(e){if(active(g)){invalidate();status.textContent=error(e)}}finally{if(active(g))toggle(false)}
 };
 commit.onclick=async()=>{const g=generation;if(busy||!active(g)||!staged||area.value!==staged.raw){invalidate();return}const p=staged;toggle(true);
  try{let r=await client.rpc('v12_automatte_rapport_importer',{p_rapport:p.payload,p_confirme:true,p_empreinte:p.hash});if(!active(g))return;if(r.error)throw r.error;if(r.data?.confirme!==true)throw Error('format');invalidate();area.value='';file.value='';form.open=false;await load();if(active(g))status.textContent=count(r.data.a_enregistrer)+' ligne(s) enregistrée(s), '+count(r.data.deja_enregistres)+' déjà présente(s). Aucun événement créé.';
  }catch(e){if(active(g)){invalidate();status.textContent=error(e)}}finally{if(active(g))toggle(false)}
 };
 return {load:()=>{dispatch.load();return load()},clear};
}
