import {suivreIdentite} from './session-events.mjs';
import {eventId,eventPage,eventNav,eventHref} from './event-selection.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const fmt=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric'});const today=()=>{const p=Object.fromEntries(fmt.formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const date=x=>x&&Number.isFinite(Date.parse(x))?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(x)):'—';
let gen=0,sel=0,page=0,filter='',mode='current',busy=false;
function clear(){++gen;++sel;q('fiches').replaceChildren();q('historique').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;}
async function admin(g){
 if(!client)throw Error('Registre indisponible.');const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Connexion ADMIN requise.');const id=u.data.user.id;
 const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1),latest=await client.auth.getUser();if(g!==gen)return false;if(r.error||!r.data?.some(row=>row.user_id===id)||latest.data?.user?.id!==id)throw Error('Rôle administrateur requis.');return true;
}
async function charger(i=0,query=filter,scope=mode,msg=''){
 if(busy)return;clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{
  if(!await admin(g)||g!==gen)return;const cible=eventId();let p=client.from('events').select('id,title,type,city,region,country_code,start_date,end_date,validated,rejected,featured,verified,updated_at,created_at');
  const t=today();
  if(!cible&&scope==='current')p=p.eq('validated',true).eq('rejected',false).or('end_date.gte.'+t+',and(end_date.is.null,start_date.gte.'+t+')');
  if(!cible&&scope==='past')p=p.eq('validated',true).eq('rejected',false).or('end_date.lt.'+t+',and(end_date.is.null,start_date.lt.'+t+')');
  if(!cible&&scope==='pending')p=p.eq('validated',false).eq('rejected',false);
  if(!cible&&scope==='rejected')p=p.eq('rejected',true);
  if(!cible&&query)p=p.ilike('title','%'+query.replace(/[%_\\]/g,'')+'%');
  const {data,error}=await eventPage(p.order('start_date',{ascending:scope==='current',nullsFirst:false}).order('id'),i,20,cible);if(g!==gen)return;
  if(error||!Array.isArray(data))throw Error('Liste indisponible.');if(!data.length&&i>0)return charger(i-1,query,scope);
  page=i;filter=query;mode=scope;q('statut').textContent=msg||(data.length?'Inventaire · page '+(i+1):'Aucune fiche correspondante.');
  q('precedent').hidden=!!cible||!i;q('suivant').hidden=!!cible||data.length<=20;
  for(const row of data.slice(0,20)){const card=add(q('fiches'),'article');card.className='fiche';add(card,'h2',row.title||'Sans titre');add(card,'p',[row.start_date,row.end_date!==row.start_date?row.end_date:'',row.city,row.country_code].filter(Boolean).join(' · '));add(card,'p',(row.rejected?'Refusée':row.validated?'Validée':'En attente')+(row.featured?' · Mise en avant':''));
  const hub=add(card,'a','Ouvrir la fiche V12');hub.href=eventHref('agenda-archives',row.id);if(cible)eventNav(q('fiches'),row);
  const b=add(card,'button','Historique des décisions');b.type='button';b.onclick=()=>historique(row,g);if(cible)void historique(row,g);
  if(row.validated&&!row.rejected&&(row.end_date||row.start_date||'')>=t){const a=add(card,'button',row.featured?'Retirer la mise en avant':'Mettre en avant');a.type='button';a.onclick=()=>changer(row,g,a);}
  const l=add(card,'a','Voir la fiche');l.href='/event.html?id='+encodeURIComponent(row.id);l.target='_blank';l.rel='noopener noreferrer';
  }
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
async function historique(row,g){const s=++sel,alive=()=>g===gen&&s===sel,panel=q('historique');panel.replaceChildren();add(panel,'h2','Historique · '+row.title);const status=add(panel,'p','Chargement…');status.setAttribute('role','status');try{if(!await admin(g)||!alive())return;const r=await client.rpc('get_event_moderation_history',{p_event_id:row.id});if(!alive())return;if(r.error||!Array.isArray(r.data))throw Error('Historique indisponible.');status.textContent=r.data.length?r.data.length+' décision(s) enregistrée(s).':'Aucune décision enregistrée.';for(const entry of r.data){const a=add(panel,'article');add(a,'h3',(entry.decision==='reject'?'Refus':entry.decision==='validate'?'Validation':'Décision')+' · '+date(entry.decided_at));if(entry.reason)add(a,'p','Motif privé : '+entry.reason);}}catch(e){if(alive())status.textContent=e.message;}}
async function changer(row,g,btn){
 if(busy||g!==gen||!confirm((row.featured?'Retirer la mise en avant de':'Mettre en avant')+' « '+row.title+' » ? Une tâche de mise à jour sera créée par le moteur existant.'))return;
 busy=true;btn.disabled=true;q('mode').disabled=true;q('recherche').disabled=true;const original=row.updated_at;if(!original){busy=false;btn.disabled=false;q('mode').disabled=false;q('recherche').disabled=false;q('statut').textContent='Version absente : traitement dans V11.';return;}
 try{if(!await admin(g)||g!==gen)return;const t=today();const r=await client.from('events').update({featured:!row.featured}).eq('id',row.id).eq('updated_at',original).eq('validated',true).eq('rejected',false).eq('featured',row.featured).or('end_date.gte.'+t+',and(end_date.is.null,start_date.gte.'+t+')').select('id');if(g!==gen)return;if(r.error||r.data?.length!==1){q('statut').textContent='Modification non confirmée. Actualise avant une nouvelle tentative.';return;}busy=false;await charger(page,filter,mode,'Mise en avant mise à jour ; consulte la file technique.');}
 catch(e){if(g===gen)q('statut').textContent=e.message;}finally{busy=false;q('mode').disabled=false;q('recherche').disabled=false;if(g===gen)btn.disabled=false;}
}
q('actualiser').onclick=()=>charger(0,q('recherche').value.trim(),q('mode').value);q('mode').onchange=()=>charger(0,q('recherche').value.trim(),q('mode').value);q('recherche').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();void charger(0,q('recherche').value.trim(),q('mode').value);}};
q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);});void charger();
